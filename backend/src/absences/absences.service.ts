import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EntityManager, In } from 'typeorm';
import { Clock } from '../common/clock';
import { UserUnitOfWork } from '../common/user-unit-of-work';
import { HabitEntity } from '../habits/entities/habit.entity';
import { refuseIf } from '../common/refusal';
import { absenceRefusal, deleteRefusal, newEndRefusal } from './absence-rules';
import { AbsenceEntity, AbsenceHabitEntity } from './absence.entities';
import type {
  AbsenceResponse,
  CreateAbsenceDto,
  UpdateAbsenceDto,
} from './absence.dto';

const onHardcore = (habit: HabitEntity) =>
  habit.progressMode === 'streak' && habit.difficulty === 'hardcore';

const hardcoreTitles = (habits: HabitEntity[]) =>
  habits.filter(onHardcore).map((habit) => habit.title);

function response(absence: AbsenceEntity): AbsenceResponse {
  return {
    id: absence.id,
    from: absence.startDate,
    to: absence.endDate,
    habitIds: (absence.habits ?? [])
      .map((link) => link.habitId)
      .sort((a, b) => a - b),
  };
}

/** A person's Auszeiten (docs/dranbleiben.md › 2). */
@Injectable()
export class AbsencesService {
  constructor(
    private readonly clock: Clock,
    private readonly unitOfWork: UserUnitOfWork,
  ) {}

  /** All of them, the latest start first. */
  list(userId: string): Promise<AbsenceResponse[]> {
    return this.unitOfWork.read(async (manager) =>
      (
        await manager.getRepository(AbsenceEntity).find({
          where: { userId },
          relations: { habits: true },
          order: { startDate: 'DESC', id: 'DESC' },
        })
      ).map(response),
    );
  }

  /**
   * A new Auszeit. Without `habitIds` it covers every active Daily, those on
   * Hardcore only when it starts tomorrow or later.
   */
  create(userId: string, dto: CreateAbsenceDto): Promise<AbsenceResponse> {
    return this.unitOfWork.run(userId, async (manager) => {
      const today = this.clock.today();
      const days = { startDate: dto.from, endDate: dto.to };
      const habits = dto.habitIds
        ? await this.ownedHabits(manager, userId, dto.habitIds)
        : (
            await manager.getRepository(HabitEntity).find({
              where: { userId, isActive: true },
              order: { id: 'ASC' },
            })
          ).filter((habit) => dto.from > today || !onHardcore(habit));
      refuseIf(absenceRefusal(days, today, hardcoreTitles(habits)));
      if (!habits.length)
        throw new BadRequestException('Keine Dailies für die Auszeit.');
      const absence = await manager
        .getRepository(AbsenceEntity)
        .save({ userId, ...days });
      await manager
        .getRepository(AbsenceHabitEntity)
        .insert(
          habits.map((habit) => ({ absenceId: absence.id, habitId: habit.id })),
        );
      return response(await this.owned(manager, userId, absence.id));
    });
  }

  /** A new last day: yesterday or later, e.g. to end it early. */
  update(
    userId: string,
    id: number,
    dto: UpdateAbsenceDto,
  ): Promise<AbsenceResponse> {
    return this.unitOfWork.run(userId, async (manager) => {
      const absence = await this.owned(manager, userId, id);
      const habits = await manager.getRepository(HabitEntity).findBy({
        id: In((absence.habits ?? []).map((link) => link.habitId)),
      });
      refuseIf(
        newEndRefusal(
          absence,
          dto.to,
          this.clock.today(),
          hardcoreTitles(habits),
        ),
      );
      await manager
        .getRepository(AbsenceEntity)
        .update(absence.id, { endDate: dto.to });
      return response({ ...absence, endDate: dto.to });
    });
  }

  /** Deletes it while it lies within the last 7 days (or ahead). */
  async remove(userId: string, id: number): Promise<void> {
    await this.unitOfWork.run(userId, async (manager) => {
      const absence = await this.owned(manager, userId, id);
      refuseIf(deleteRefusal(absence, this.clock.today()));
      await manager.getRepository(AbsenceEntity).delete(absence.id);
    });
  }

  private async owned(
    manager: EntityManager,
    userId: string,
    id: number,
  ): Promise<AbsenceEntity> {
    const absence = await manager.getRepository(AbsenceEntity).findOne({
      where: { id, userId },
      relations: { habits: true },
    });
    if (!absence)
      throw new NotFoundException(`Absence with ID ${id} was not found`);
    return absence;
  }

  private async ownedHabits(
    manager: EntityManager,
    userId: string,
    ids: number[],
  ): Promise<HabitEntity[]> {
    const habits = await manager
      .getRepository(HabitEntity)
      .findBy({ userId, id: In(ids) });
    if (habits.length !== ids.length)
      throw new NotFoundException('Daily not found');
    return habits;
  }
}
