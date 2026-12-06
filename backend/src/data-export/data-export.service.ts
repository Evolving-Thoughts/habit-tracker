import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { EntityManager, In, QueryFailedError } from 'typeorm';
import { CalendarConnectionEntity } from '../calendar/calendar.entities';
import { Clock } from '../common/clock';
import { UserUnitOfWork } from '../common/user-unit-of-work';
import { TimerEntity } from '../timers/timer.entity';
import type {
  ImportKindCount,
  ImportMode,
  ImportPreviewResponse,
  ImportResultResponse,
} from './data-export.dto';
import { buildCsv, type CsvTable } from './export-csv';
import type { ExportDocument } from './export-format';
import { readExportDocument } from './export-reader';
import {
  checkExportFile,
  describeProblems,
  FOREIGN_FILE_MESSAGE,
} from './export-validation';
import { type ImportPlan, noExistingKeys, planImport } from './import-plan';
import {
  countCurrent,
  loadExistingKeys,
  wipeAccount,
  writePlan,
  writeSettings,
} from './import-writer';

export const STALE_PREVIEW_MESSAGE =
  'Die Datei oder die Wahl passt nicht mehr zur Vorschau. Wähl die Datei noch einmal aus.';

/** Binds a preview to its file and mode. */
export function previewToken(mode: ImportMode, file: unknown): string {
  return createHash('sha256')
    .update(`${mode}\n${JSON.stringify(file)}`)
    .digest('hex');
}

@Injectable()
export class DataExportService {
  constructor(
    private readonly unitOfWork: UserUnitOfWork,
    private readonly clock: Clock,
  ) {}

  exportAll(userId: string): Promise<ExportDocument> {
    return this.unitOfWork.read((manager) =>
      readExportDocument(manager, userId, this.clock.now()),
    );
  }

  exportCsv(userId: string, table: CsvTable): Promise<string> {
    return this.unitOfWork.read((manager) =>
      buildCsv(manager, userId, table, this.clock.today()),
    );
  }

  async preview(
    userId: string,
    mode: ImportMode,
    file: unknown,
  ): Promise<ImportPreviewResponse> {
    const document = checked(file);
    return this.unitOfWork.read(async (manager) => {
      const plan = await this.plan(manager, userId, mode, document);
      return {
        mode,
        token: previewToken(mode, file),
        exportedAt: document.exportedAt,
        kinds: withCurrent(plan, await countCurrent(manager, userId)),
        refusal:
          mode === 'replace' ? await replaceRefusal(manager, userId) : null,
      };
    });
  }

  /**
   * One transaction under the user lock: all or nothing. "Alles ersetzen"
   * deletes the account's data first; "Ergänzen" only adds.
   */
  async import(
    userId: string,
    mode: ImportMode,
    token: string | undefined,
    file: unknown,
  ): Promise<ImportResultResponse> {
    if (token !== previewToken(mode, file))
      throw new ConflictException(STALE_PREVIEW_MESSAGE);
    const document = checked(file);
    try {
      return await this.unitOfWork.run(userId, async (manager) => {
        const current = await countCurrent(manager, userId);
        if (mode === 'replace') {
          const refusal = await replaceRefusal(manager, userId);
          if (refusal) throw new ConflictException(refusal);
          await wipeAccount(manager, userId);
        }
        const plan = await this.plan(manager, userId, mode, document);
        await writePlan(manager, userId, plan);
        if (mode === 'replace')
          await writeSettings(manager, userId, document.data.settings);
        return { mode, kinds: withCurrent(plan, current) };
      });
    } catch (error) {
      if (error instanceof QueryFailedError) {
        const constraint = (error.driverError as { constraint?: string })
          .constraint;
        throw new BadRequestException(
          `Ein Eintrag der Datei verletzt eine Regel der App${constraint ? ` (${constraint})` : ''}. Es wurde nichts geändert.`,
        );
      }
      throw error;
    }
  }

  private async plan(
    manager: EntityManager,
    userId: string,
    mode: ImportMode,
    document: ExportDocument,
  ): Promise<ImportPlan> {
    const existing =
      mode === 'replace'
        ? noExistingKeys()
        : await loadExistingKeys(manager, userId);
    return planImport(document.data, existing);
  }
}

function checked(file: unknown): ExportDocument {
  const check = checkExportFile(file);
  if (check.ok) return check.document;
  throw new BadRequestException(
    check.foreign ? FOREIGN_FILE_MESSAGE : describeProblems(check.problems),
  );
}

function withCurrent(
  plan: ImportPlan,
  current: Record<ImportKindCount['kind'], number>,
): ImportKindCount[] {
  return plan.counts.map((count) => ({
    ...count,
    current: current[count.kind],
  }));
}

/**
 * "Alles ersetzen" would end a running stopwatch and, with Google Calendar
 * connected, bring the calendar's appointments back as new quests.
 */
async function replaceRefusal(
  manager: EntityManager,
  userId: string,
): Promise<string | null> {
  if (
    await manager.exists(TimerEntity, {
      where: { userId, state: In(['running', 'paused']) },
    })
  )
    return 'Beende zuerst die Stoppuhr; „Alles ersetzen“ würde sie mitlöschen.';
  if (await manager.exists(CalendarConnectionEntity, { where: { userId } }))
    return 'Trenn zuerst Google Kalender (weiter oben in den Einstellungen). Sonst kämen die Termine aus dem Kalender als neue Quests zurück.';
  return null;
}
