import { UserEntity } from '../../auth/auth.entities';
import { CategoryEntity } from '../../categories/category.entity';
import { TodoEntity } from '../../todos/entities/todo.entity';
import type { FocusBlockOverride } from '../../focus-blocks/focus-block-rules';
import type { ProgressMode, Difficulty } from '../progress/progress-rules';
import {
  Check,
  Column,
  Index,
  JoinColumn,
  ManyToOne,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity({ name: 'habits' })
@Check(
  'CHK_habits_focus_block',
  `"focusBlock" IN ('default', 'always', 'never')`,
)
@Check(
  'CHK_habits_progress_mode',
  `"progressMode" IN ('streak', 'level', 'none')`,
)
@Check(
  'CHK_habits_one_when',
  `num_nonnulls("timeOfDay", "cueHabitId", "cueText") <= 1`,
)
@Check(
  'CHK_habits_difficulty',
  `"difficulty" IN ('hardcore', 'adventure', 'relaxed')`,
)
@Check('CHK_habits_paused', `"isActive" = ("pausedAt" IS NULL)`)
@Check('CHK_habits_retired', `"retiredAt" IS NULL OR NOT "isActive"`)
export class HabitEntity {
  @Index()
  @Column({ type: 'uuid' })
  userId!: string;

  @ManyToOne(() => UserEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'userId' })
  user?: UserEntity;

  @Column({ type: 'integer', nullable: true })
  plannedDurationMinutes!: number | null;

  /** Fixed start as HH:mm in local time; null when only the day is planned. */
  @Column({ type: 'varchar', length: 5, nullable: true })
  timeOfDay!: string | null;

  /**
   * The Daily this one follows (docs/routine-cues.md). Deleting that Daily
   * turns it into `cueText` first (`releaseFollowers`); the FK only guards
   * hard deletes.
   */
  @Index('IDX_habits_cueHabitId')
  @Column({ type: 'integer', nullable: true })
  cueHabitId!: number | null;

  @ManyToOne(() => HabitEntity, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'cueHabitId',
    foreignKeyConstraintName: 'FK_habits_cue_habit',
  })
  cueHabit?: HabitEntity | null;

  /** The person's own words for when it happens ("nach dem Frühstück"). */
  @Column({ type: 'varchar', length: 80, nullable: true })
  cueText!: string | null;

  /** Fokus-Sperre: the default rule, always or never (focus-block-rules.ts). */
  @Column({ type: 'varchar', length: 8, default: 'default' })
  focusBlock!: FocusBlockOverride;

  /**
   * What its cards show: the series by `difficulty`, a level value or
   * nothing. Changed only with a row in `habit_progress_changes`.
   */
  @Column({ type: 'varchar', length: 8, default: 'streak' })
  progressMode!: ProgressMode;

  @Column({ type: 'varchar', length: 9, default: 'adventure' })
  difficulty!: Difficulty;

  @PrimaryGeneratedColumn()
  id!: number;

  @Index()
  @Column({ type: 'integer', nullable: true })
  categoryId!: number | null;

  @ManyToOne(() => CategoryEntity, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'categoryId' })
  category?: CategoryEntity | null;

  /**
   * The campaign the daily works towards: a top-level todo. Its reason is
   * inherited and the daily's measured time counts as its quest time
   * (`todo-ancestry.ts`). Todos are soft-deleted, so a deleted campaign stays
   * referenced here and simply stops counting; the FK only guards hard deletes.
   */
  @Index('IDX_habits_campaignId')
  @Column({ type: 'integer', nullable: true })
  campaignId!: number | null;

  @ManyToOne(() => TodoEntity, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'campaignId',
    foreignKeyConstraintName: 'FK_habits_campaign',
  })
  campaign?: TodoEntity | null;

  /** The personal reason for this entry. */
  @Column({ type: 'varchar', length: 1000, nullable: true })
  why!: string | null;

  @Column({ type: 'varchar', length: 200 })
  title!: string;

  @Column({ type: 'boolean', default: true })
  isActive!: boolean;

  /**
   * Since when it is paused, exactly while it is not active. Its runs that
   * run out from then on are neutral (docs/streaks.md › Pause).
   */
  @Column({ type: 'timestamptz', nullable: true })
  pausedAt!: Date | null;

  /**
   * A Daily created for a Monats-Challenge and not taken over afterwards:
   * paused and left out of every list; it lives on as the past challenge.
   */
  @Column({ type: 'timestamptz', nullable: true })
  retiredAt!: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;

  @DeleteDateColumn({ type: 'timestamptz', nullable: true })
  deletedAt!: Date | null;
}
