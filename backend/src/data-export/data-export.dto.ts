import { IsIn, IsOptional, IsString, Matches } from 'class-validator';
import { CSV_TABLES, type CsvTable } from './export-csv';
import type { CountedKind } from './export-format';

export const IMPORT_MODES = ['merge', 'replace'] as const;
export type ImportMode = (typeof IMPORT_MODES)[number];

export class CsvQueryDto {
  @IsIn(CSV_TABLES)
  readonly table!: CsvTable;
}

export class ImportQueryDto {
  @IsIn(IMPORT_MODES)
  readonly mode!: ImportMode;

  /** The preview's token: the import runs only for the file it previewed. */
  @IsOptional()
  @IsString()
  @Matches(/^[0-9a-f]{64}$/)
  readonly token?: string;
}

export type ImportKindCount = {
  kind: CountedKind;
  incoming: number;
  added: number;
  present: number;
  left: number;
  /** What the account holds now; "Alles ersetzen" deletes it. */
  current: number;
};

export type ImportPreviewResponse = {
  mode: ImportMode;
  token: string;
  exportedAt: string;
  kinds: ImportKindCount[];
  /** Why "Alles ersetzen" cannot run right now; null when it can. */
  refusal: string | null;
};

export type ImportResultResponse = {
  mode: ImportMode;
  kinds: ImportKindCount[];
};
