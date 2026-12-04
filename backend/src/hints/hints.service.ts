import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { UserUnitOfWork } from '../common/user-unit-of-work';
import type { HintsResponse } from './hint.dto';
import { HINT_IDS, isHintId, type HintId } from './hint-ids';
import { HintAcknowledgementEntity, HintSettingsEntity } from './hint.entities';

/**
 * Hints from research (docs/hints.md): the server keeps the switch and,
 * per person and hint, the "Verstanden". Every query names the person.
 */
@Injectable()
export class HintsService {
  constructor(
    private readonly db: DataSource,
    private readonly unitOfWork: UserUnitOfWork,
  ) {}

  state(userId: string): Promise<HintsResponse> {
    return this.stateOf(this.db.manager, userId);
  }

  setEnabled(userId: string, enabled: boolean): Promise<HintsResponse> {
    return this.unitOfWork.run(userId, async (manager) => {
      await manager
        .createQueryBuilder()
        .insert()
        .into(HintSettingsEntity)
        .values({ userId, enabled })
        .orUpdate(['enabled'], ['userId'])
        .execute();
      return this.stateOf(manager, userId);
    });
  }

  /** Idempotent: a second "Verstanden" keeps the first one's time. */
  acknowledge(userId: string, hintId: string): Promise<HintsResponse> {
    const id = known(hintId);
    return this.unitOfWork.run(userId, async (manager) => {
      await manager
        .createQueryBuilder()
        .insert()
        .into(HintAcknowledgementEntity)
        .values({ userId, hintId: id })
        .orIgnore()
        .execute();
      return this.stateOf(manager, userId);
    });
  }

  /** "Wieder zeigen" in Einstellungen. */
  allowAgain(userId: string, hintId: string): Promise<HintsResponse> {
    const id = known(hintId);
    return this.unitOfWork.run(userId, async (manager) => {
      await manager
        .getRepository(HintAcknowledgementEntity)
        .delete({ userId, hintId: id });
      return this.stateOf(manager, userId);
    });
  }

  private async stateOf(
    manager: EntityManager,
    userId: string,
  ): Promise<HintsResponse> {
    const settings = await manager
      .getRepository(HintSettingsEntity)
      .findOneBy({ userId });
    const rows = await manager
      .getRepository(HintAcknowledgementEntity)
      .find({ where: { userId }, select: { hintId: true } });
    const tapped = new Set(rows.map((row) => row.hintId));
    return {
      enabled: settings?.enabled ?? true,
      acknowledged: HINT_IDS.filter((id) => tapped.has(id)),
    };
  }
}

function known(hintId: string): HintId {
  if (!isHintId(hintId))
    throw new BadRequestException('Diesen Hinweis gibt es nicht.');
  return hintId;
}
