import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { HabitEntity } from '../../habits/entities/habit.entity';
import { HabitScheduleVersionEntity } from '../../habits/entities/habit-schedule-version.entity';
import type { NotesDocument } from '../../todos/todo-notes';
import { HabitOccurrenceStatus } from '../enums/habit-occurrence-status.enum';

export type HabitOccurrenceCancellationReason =
  'schedule_changed' | 'already_completed_today' | 'weekly_target_reached';

/** The day a pending occurrence is due: its moved day, else its slot. */
export function occurrenceDueDate(occurrence: {
  scheduledDate: string;
  movedToDate?: string | null;
}): string {
  return occurrence.movedToDate ?? occurrence.scheduledDate;
}

/** Planned minutes of an occurrence, falling back to its habit's default. */
export function effectiveDuration(
  occurrence: { plannedDurationMinutes: number | null },
  habit: { plannedDurationMinutes: number | null },
): number | null {
  return occurrence.plannedDurationMinutes ?? habit.plannedDurationMinutes;
}

/**
 * Who skipped a run: the person by hand ("Überspringen", while it could
 * still be done), the scheduler once its window was over (missed), or the
 * pause of its Daily: its window closed while the Daily was paused (neutral).
 */
export type SkipCause = 'person' | 'scheduler' | 'pause';

@Entity({ name: 'habit_occurrences' })
@Check(
  'CHK_habit_occurrences_resolved',
  `("status" = 'pending') = ("resolvedDate" IS NULL)`,
)
@Check(
  'CHK_habit_occurrences_resolved_at',
  `"status" <> 'pending' OR "resolvedAt" IS NULL`,
)
@Check(
  'CHK_habit_occurrences_cancelled',
  `("status" = 'cancelled') = ("cancellationReason" IS NOT NULL)`,
)
@Check(
  'CHK_habit_occurrences_skipped',
  `("status" = 'skipped') = ("skippedBy" IS NOT NULL)`,
)
@Check(
  'CHK_habit_occurrences_skipped_by',
  `"skippedBy" IN ('person', 'scheduler', 'pause')`,
)
@Index(['scheduleVersionId', 'scheduledDate'], { unique: true })
@Index('UQ_habit_occurrences_pending', ['habitId'], {
  unique: true,
  where: `"status" = 'pending'`,
})
export class HabitOccurrenceEntity {
  @Column({ type: 'integer', nullable: true })
  plannedDurationMinutes!: number | null;

  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'integer' })
  habitId!: number;

  @ManyToOne(() => HabitEntity, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'habitId' })
  habit!: HabitEntity;

  @Column({ type: 'integer' })
  scheduleVersionId!: number;

  @ManyToOne(() => HabitScheduleVersionEntity, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'scheduleVersionId' })
  scheduleVersion!: HabitScheduleVersionEntity;

  @Column({ type: 'date' })
  scheduledDate!: string;

  /** Manually chosen day; the schedule slot stays `scheduledDate`. */
  @Column({ type: 'date', nullable: true })
  movedToDate!: string | null;

  /** Place in the order of its day, set by sorting; null sorts last. */
  @Column({ type: 'integer', nullable: true })
  dayPosition!: number | null;

  @Column({
    type: 'enum',
    enum: HabitOccurrenceStatus,
    default: HabitOccurrenceStatus.PENDING,
  })
  status!: HabitOccurrenceStatus;

  @Column({ type: 'timestamptz', nullable: true })
  resolvedAt!: Date | null;

  @Column({ type: 'date', nullable: true })
  resolvedDate!: string | null;

  @Column({ type: 'varchar', length: 40, nullable: true })
  cancellationReason!: HabitOccurrenceCancellationReason | null;

  /** Set exactly while `status` is skipped: who skipped it. */
  @Column({ type: 'varchar', length: 9, nullable: true })
  skippedBy!: SkipCause | null;

  /**
   * Notes of this one run, the same rich-text document as a todo's notes
   * (see todos/todo-notes.ts). Not selected by default, like todo notes.
   */
  @Column({ type: 'jsonb', nullable: true, select: false })
  notes?: NotesDocument | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
