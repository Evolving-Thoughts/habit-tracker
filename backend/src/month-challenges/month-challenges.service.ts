import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { Clock } from '../common/clock';
import { dayOf } from '../common/date/local-day';
import { UserUnitOfWork } from '../common/user-unit-of-work';
import { minutesOfTime } from '../day-bests/day-best-rules';
import { refuseIf } from '../common/refusal';
import type { CreateHabitDto } from '../habits/dto/create-habit.dto';
import { HabitEntity } from '../habits/entities/habit.entity';
import { HabitsService } from '../habits/habits.service';
import { HabitSchedulingService } from '../habits/scheduling/habit-scheduling.service';
import {
  awaitsFreeze,
  challengeResponse,
  countChallenge,
  freezeIfClosed,
} from './challenge-store';
import {
  adoptionRefusal,
  assertChallengeMonth,
  challengeStatus,
  habitStartDate,
  isClosed,
  monthFromKey,
  monthOf,
  nextMonth,
  startDateFor,
  type Adoption,
} from './challenge-rules';
import type {
  MonthChallengeResponse,
  MonthChallengesResponse,
} from './month-challenge.dto';
import {
  DEFAULT_REMINDER_MINUTES,
  MonthChallengeEntity,
} from './month-challenge.entity';

const MONTH_NAMES = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
];

/** "2026-11-01" → "November". */
function monthName(month: string): string {
  return MONTH_NAMES[Number(month.slice(5, 7)) - 1];
}

/** The Monats-Challenges of a person: one Daily per calendar month. */
@Injectable()
export class MonthChallengesService {
  constructor(
    private readonly clock: Clock,
    private readonly unitOfWork: UserUnitOfWork,
    private readonly scheduling: HabitSchedulingService,
    private readonly habits: HabitsService,
  ) {}

  /**
   * This month's challenge with its progress, next month's and the earlier
   * ones, newest first. Closed results are frozen on the way; the running
   * challenge's Daily is brought up to now first, so today's run is there.
   * Both are stores, so it decides in a lock-free read whether one is due;
   * in the common case none is and the read is the answer. Otherwise it
   * does them under the lock and answers from there.
   */
  async overview(userId: string): Promise<MonthChallengesResponse> {
    const now = this.clock.now();
    const asStored = await this.unitOfWork.read(async (manager) => {
      const challenges = await this.challengesOf(manager, userId);
      const running = challenges.filter(
        (challenge) =>
          challengeStatus(challenge, dayOf(now)) === 'running' &&
          challenge.habit?.isActive,
      );
      if (
        challenges.some((challenge) => awaitsFreeze(challenge, now)) ||
        !(await this.scheduling.runsUpToDate(
          manager,
          userId,
          now,
          running.map((challenge) => challenge.habit!.id),
        ))
      )
        return null;
      const responses: MonthChallengeResponse[] = [];
      for (const challenge of challenges)
        responses.push(await this.asStored(manager, challenge, now));
      return this.sorted(responses, now);
    });
    if (asStored) return asStored;
    return this.unitOfWork.run(userId, async (manager) => {
      const lockedNow = this.clock.now();
      const responses: MonthChallengeResponse[] = [];
      for (const challenge of await this.challengesOf(manager, userId))
        responses.push(
          await this.respond(manager, userId, challenge, lockedNow),
        );
      return this.sorted(responses, lockedNow);
    });
  }

  private challengesOf(
    manager: EntityManager,
    userId: string,
  ): Promise<MonthChallengeEntity[]> {
    return manager.getRepository(MonthChallengeEntity).find({
      where: { userId },
      relations: { habit: true },
      order: { month: 'DESC' },
    });
  }

  /** The overview's shape: this month's, next month's and the earlier ones. */
  private sorted(
    responses: MonthChallengeResponse[],
    now: Date,
  ): MonthChallengesResponse {
    const today = dayOf(now);
    const current = monthOf(today);
    return {
      today,
      current: responses.find((item) => `${item.month}-01` === current) ?? null,
      next:
        responses.find((item) => `${item.month}-01` === nextMonth(current)) ??
        null,
      past: responses.filter((item) => `${item.month}-01` < current),
    };
  }

  /**
   * A Daily of one's own, still active, for this month or the next; or a
   * new Daily created with it in the same transaction, starting where the
   * challenge begins counting unless it names its own start.
   */
  create(
    userId: string,
    input: {
      habitId?: number;
      newHabit?: CreateHabitDto;
      month: string;
      reminderTime?: string | null;
    },
  ): Promise<MonthChallengeResponse> {
    if ((input.habitId === undefined) === (input.newHabit === undefined))
      throw new BadRequestException(
        'Eine Monats-Challenge braucht ein Daily: ein bestehendes oder ein neues.',
      );
    return this.unitOfWork.run(userId, async (manager) => {
      const now = this.clock.now();
      const today = dayOf(now);
      const month = monthFromKey(input.month);
      assertChallengeMonth(month, today);
      const repository = manager.getRepository(MonthChallengeEntity);
      if (await repository.existsBy({ userId, month }))
        throw new ConflictException(
          `Für ${monthName(month)} gibt es schon eine Monats-Challenge.`,
        );
      const habit = input.newHabit
        ? (
            await this.habits.insert(
              manager,
              userId,
              {
                ...input.newHabit,
                startDate: habitStartDate(
                  month,
                  today,
                  input.newHabit.startDate,
                ),
              },
              now,
            )
          ).habit
        : await manager
            .getRepository(HabitEntity)
            .findOneBy({ id: input.habitId, userId });
      if (!habit) throw new NotFoundException('Das Daily gibt es nicht.');
      if (!habit.isActive)
        throw new BadRequestException(
          'Ein pausiertes Daily kann keine Monats-Challenge tragen.',
        );
      const saved = await repository.save(
        repository.create({
          userId,
          habitId: habit.id,
          month,
          startDate: startDateFor(month, today),
          title: habit.title,
          reminderMinutes:
            input.reminderTime === undefined
              ? DEFAULT_REMINDER_MINUTES
              : input.reminderTime === null
                ? null
                : minutesOfTime(input.reminderTime),
          remindedOn: null,
          doneCount: null,
          dueCount: null,
          endedAt: null,
          createdHabit: input.newHabit !== undefined,
          adoption: null,
        }),
      );
      saved.habit = habit;
      return this.respond(manager, userId, saved, now);
    });
  }

  /** Changes the reminder of a challenge still to come or running. */
  update(
    userId: string,
    id: number,
    reminderTime: string | null,
  ): Promise<MonthChallengeResponse> {
    return this.unitOfWork.run(userId, async (manager) => {
      const now = this.clock.now();
      const challenge = await this.open(manager, userId, id, now);
      challenge.reminderMinutes =
        reminderTime === null ? null : minutesOfTime(reminderTime);
      await manager.update(MonthChallengeEntity, challenge.id, {
        reminderMinutes: challenge.reminderMinutes,
      });
      return this.respond(manager, userId, challenge, now);
    });
  }

  /**
   * Ends the running challenge today: it stays in the history with what
   * was decided by now; a run still open today counts neither way.
   */
  end(userId: string, id: number): Promise<MonthChallengeResponse> {
    return this.unitOfWork.run(userId, async (manager) => {
      const now = this.clock.now();
      const challenge = await this.open(manager, userId, id, now);
      if (challengeStatus(challenge, dayOf(now)) !== 'running')
        throw new ConflictException(
          'Nur eine laufende Monats-Challenge lässt sich beenden.',
        );
      // What was decided by now, with runs that ran out resolved.
      if (challenge.habitId !== null)
        await this.scheduling.openHabit(
          manager,
          userId,
          challenge.habitId,
          now,
        );
      challenge.endedAt = now;
      await manager.update(MonthChallengeEntity, challenge.id, {
        endedAt: now,
      });
      await freezeIfClosed(manager, challenge, now);
      return this.respond(manager, userId, challenge, now);
    });
  }

  /**
   * The answer to "in den Alltag übernehmen?" for a closed challenge whose
   * Daily was created for it. Kept, the Daily goes on as it is (and one
   * retired before comes back from today, like un-pausing); retired, it is
   * paused and left out of every list. Its runs and the result stay.
   */
  adopt(
    userId: string,
    id: number,
    answer: Adoption,
  ): Promise<MonthChallengeResponse> {
    return this.unitOfWork.run(userId, async (manager) => {
      const now = this.clock.now();
      const today = dayOf(now);
      const repository = manager.getRepository(MonthChallengeEntity);
      const challenge = await repository.findOne({
        where: { id, userId },
        relations: { habit: true },
      });
      if (!challenge)
        throw new NotFoundException('Die Monats-Challenge gibt es nicht.');
      const carriesOpenChallenge =
        challenge.habitId !== null &&
        (await repository.findBy({ userId, habitId: challenge.habitId })).some(
          (other) => other.id !== challenge.id && !isClosed(other, today),
        );
      refuseIf(adoptionRefusal(challenge, today, answer, carriesOpenChallenge));
      await freezeIfClosed(manager, challenge, now);
      const retire = answer === 'retired';
      if (retire !== ((challenge.habit?.retiredAt ?? null) !== null)) {
        const { habit } = await this.scheduling.editHabit(
          manager,
          userId,
          challenge.habitId!,
          now,
          (habit) => {
            Object.assign(habit, {
              isActive: !retire,
              retiredAt: retire ? now : null,
            });
            return Promise.resolve();
          },
        );
        challenge.habit = habit;
      }
      challenge.adoption = answer;
      await repository.update(challenge.id, { adoption: answer });
      return this.respond(manager, userId, challenge, now);
    });
  }

  /** Removes a challenge, whatever its state; one not there is fine. */
  async remove(userId: string, id: number): Promise<void> {
    await this.unitOfWork.run(userId, (manager) =>
      manager.getRepository(MonthChallengeEntity).delete({ id, userId }),
    );
  }

  /** One's own challenge that is not closed yet. */
  private async open(
    manager: EntityManager,
    userId: string,
    id: number,
    now: Date,
  ): Promise<MonthChallengeEntity> {
    const challenge = await manager
      .getRepository(MonthChallengeEntity)
      .findOne({
        where: { id, userId },
        relations: { habit: true },
      });
    if (!challenge)
      throw new NotFoundException('Die Monats-Challenge gibt es nicht.');
    const status = challengeStatus(challenge, dayOf(now));
    if (status !== 'running' && status !== 'upcoming')
      throw new ConflictException(
        'Eine abgeschlossene Monats-Challenge lässt sich nicht mehr ändern.',
      );
    return challenge;
  }

  /**
   * The response, frozen once closed, counted (Daily brought up to now)
   * while it runs. Under the lock.
   */
  private async respond(
    manager: EntityManager,
    userId: string,
    challenge: MonthChallengeEntity,
    now: Date,
  ): Promise<MonthChallengeResponse> {
    await freezeIfClosed(manager, challenge, now);
    if (
      challengeStatus(challenge, dayOf(now)) === 'running' &&
      challenge.habit?.isActive
    )
      await this.scheduling.openHabit(manager, userId, challenge.habit.id, now);
    return this.asStored(manager, challenge, now);
  }

  /** The response from what is stored: frozen or not, runs as they are. */
  private async asStored(
    manager: EntityManager,
    challenge: MonthChallengeEntity,
    now: Date,
  ): Promise<MonthChallengeResponse> {
    const today = dayOf(now);
    const status = challengeStatus(challenge, today);
    // An upcoming one has nothing stored yet: the Daily's rhythm says what will be due.
    if (status !== 'upcoming' && status !== 'running')
      return challengeResponse(challenge, today);
    return challengeResponse(
      challenge,
      today,
      await countChallenge(manager, challenge, now),
    );
  }
}
