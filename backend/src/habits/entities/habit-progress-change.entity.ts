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
  Difficulty,
} from '../progress/progress-rules';
import { HabitEntity } from './habit.entity';

/**
 * One change of a Daily's progress mode or difficulty, with its moment and why
 * (docs/dranbleiben.md › History of modes and difficulties). The first row marks
 * since when the rules of the difficulties apply; the series is judged by the
 * difficulty in force on each unit's day.
 */
@Entity({ name: 'habit_progress_changes' })
@Check(
  'CHK_habit_progress_changes_mode',
  `"mode" IN ('streak', 'level', 'none')`,
)
@Check(
  'CHK_habit_progress_changes_level',
  `"difficulty" IN ('hardcore', 'adventure', 'relaxed')`,
)
@Check(
  'CHK_habit_progress_changes_reason',
  `"reason" IN ('chosen', 'kept_by_easier', 'new_hardcore_series', 'ended')`,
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

  @Column({ type: 'varchar', length: 9 })
  difficulty!: Difficulty;

  @Column({ type: 'timestamptz' })
  changedAt!: Date;

  @Column({ type: 'varchar', length: 20 })
  reason!: ProgressReason;
}
