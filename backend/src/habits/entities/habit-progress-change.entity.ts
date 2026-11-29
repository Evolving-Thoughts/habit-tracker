import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type {
  ProgressMode,
  ProgressReason,
  StreakLevel,
} from '../progress/progress-rules';
import { HabitEntity } from './habit.entity';

/**
 * One change of a Daily's progress mode or level, with its moment and why
 * (docs/dranbleiben.md › History of modes and levels). The first row marks
 * since when the rules of the levels apply; the series is judged by the
 * level in force on each unit's day.
 */
@Entity({ name: 'habit_progress_changes' })
@Check(
  'CHK_habit_progress_changes_mode',
  `"mode" IN ('streak', 'strength', 'none')`,
)
@Check(
  'CHK_habit_progress_changes_level',
  `"level" IN ('strict', 'normal', 'easy')`,
)
@Check(
  'CHK_habit_progress_changes_reason',
  `"reason" IN ('chosen', 'kept_by_easier', 'new_strict_series', 'ended')`,
)
export class HabitProgressChangeEntity {
  @PrimaryGeneratedColumn({
    primaryKeyConstraintName: 'PK_habit_progress_changes',
  })
  id!: number;

  @Index('IDX_habit_progress_changes_habitId')
  @Column({ type: 'integer' })
  habitId!: number;

  @ManyToOne(() => HabitEntity, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'habitId',
    foreignKeyConstraintName: 'FK_habit_progress_changes_habit',
  })
  habit?: HabitEntity;

  @Column({ type: 'varchar', length: 8 })
  mode!: ProgressMode;

  @Column({ type: 'varchar', length: 6 })
  level!: StreakLevel;

  @Column({ type: 'timestamptz' })
  changedAt!: Date;

  @Column({ type: 'varchar', length: 20 })
  reason!: ProgressReason;
}
