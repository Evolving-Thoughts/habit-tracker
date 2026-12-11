import { UserEntity } from '../../auth/auth.entities';
import { CategoryEntity } from '../../categories/category.entity';
import type {
  CampaignColor,
  CampaignIcon,
  CampaignTargetKind,
} from '../campaign-style';
import type { NotesDocument } from '../todo-notes';
import type { FocusBlockOverride } from '../../focus-blocks/focus-block-rules';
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

@Entity({ name: 'todos' })
@Check(
  'CHK_todos_time_needs_date',
  '"timeOfDay" IS NULL OR "scheduledDate" IS NOT NULL',
)
@Check(
  'CHK_todos_campaign_fields',
  '"parentId" IS NULL OR ("weeklyTargetMinutes" IS NULL AND "color" IS NULL AND "icon" IS NULL AND "targetDate" IS NULL AND "targetKind" IS NULL)',
)
@Check(
  'CHK_todos_target_date',
  '("targetDate" IS NULL) = ("targetKind" IS NULL)',
)
@Check(
  'CHK_todos_target_kind',
  `"targetKind" IS NULL OR "targetKind" IN ('event', 'deadline')`,
)
@Check(
  'CHK_todos_weekly_target',
  '"weeklyTargetMinutes" IS NULL OR "weeklyTargetMinutes" BETWEEN 1 AND 6000',
)
@Check(
  'CHK_todos_focus_block',
  `"focusBlock" IN ('default', 'always', 'never')`,
)
@Check('CHK_todos_postponed_count', '"postponedCount" >= 0')
@Check('CHK_todos_completed', '"completed" = ("completedAt" IS NOT NULL)')
@Check('CHK_todos_blocked_open', 'NOT ("blocked" AND "completed")')
@Check(
  'CHK_todos_postponed',
  '("postponedCount" = 0) = ("postponedSince" IS NULL) AND ("postponedSince" IS NULL) = ("postponedThrough" IS NULL)',
)
@Check('CHK_todos_postponed_done', 'NOT "completed" OR "postponedCount" = 0')
export class TodoEntity {
  @Index()
  @Column({ type: 'uuid' })
  userId!: string;

  @ManyToOne(() => UserEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'userId' })
  user?: UserEntity;

  @PrimaryGeneratedColumn()
  id!: number;

  @Index('IDX_todos_parent')
  @Column({ type: 'integer', nullable: true })
  parentId!: number | null;

  @ManyToOne(() => TodoEntity, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'parentId', foreignKeyConstraintName: 'FK_todos_parent' })
  parent?: TodoEntity | null;

  @Index()
  @Column({ type: 'integer', nullable: true })
  categoryId!: number | null;

  @ManyToOne(() => CategoryEntity, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'categoryId' })
  category?: CategoryEntity | null;

  /** Optional time horizon, such as a month or a quarter. */
  @Column({ type: 'date', nullable: true })
  periodStart!: string | null;

  @Column({ type: 'date', nullable: true })
  periodEnd!: string | null;

  /** A habit whose completions in the period count towards `goalTarget`. */
  @Column({ type: 'integer', nullable: true })
  goalHabitId!: number | null;

  @Column({ type: 'integer', nullable: true })
  goalTarget!: number | null;

  /**
   * Campaign only: minutes of quest time to reach each week, a colour and
   * an icon (keys from campaign-style.ts).
   */
  @Column({ type: 'integer', nullable: true })
  weeklyTargetMinutes!: number | null;

  @Column({ type: 'varchar', length: 16, nullable: true })
  color!: CampaignColor | null;

  @Column({ type: 'varchar', length: 16, nullable: true })
  icon!: CampaignIcon | null;

  /**
   * Campaign only (campaign-target-date.md): the day it works towards and
   * whether that is an event or a deadline; both set or both null.
   */
  @Column({ type: 'date', nullable: true })
  targetDate!: string | null;

  @Column({ type: 'varchar', length: 8, nullable: true })
  targetKind!: CampaignTargetKind | null;

  /** The personal reason for this entry. */
  @Column({ type: 'varchar', length: 1000, nullable: true })
  why!: string | null;

  @Column({
    type: 'varchar',
    length: 200,
  })
  title!: string;

  /**
   * Rich-text notes as an editor document (see todo-notes.ts). Not selected
   * by default: lists of todos never carry everybody's notes along.
   */
  @Column({ type: 'jsonb', nullable: true, select: false })
  notes?: NotesDocument | null;

  @Column({
    type: 'boolean',
    default: false,
  })
  completed!: boolean;

  @Column({
    type: 'timestamptz',
    nullable: true,
  })
  completedAt!: Date | null;

  /** The day the todo is planned for; null while it is in the backlog. */
  @Index('IDX_todos_scheduled_date')
  @Column({ type: 'date', nullable: true })
  scheduledDate!: string | null;

  /**
   * Start as HH:mm in local time. Only an appointment has one: it is fixed
   * to that time, while every other planned todo just has its day.
   */
  @Column({ type: 'varchar', length: 5, nullable: true })
  timeOfDay!: string | null;

  /** Place in the order of its day, set by sorting; null sorts last. */
  @Column({ type: 'integer', nullable: true })
  dayPosition!: number | null;

  /**
   * Place in the Questlog's order while the todo has no day, set when it
   * enters the backlog and by sorting; null sorts last.
   */
  @Column({ type: 'integer', nullable: true })
  backlogPosition!: number | null;

  /**
   * Place among the quests below the same parent, set by sorting them in
   * the editor's "Unter-Quests"; null sorts last, then by id.
   */
  @Column({ type: 'integer', nullable: true })
  siblingPosition!: number | null;

  @Column({
    type: 'integer',
    nullable: true,
  })
  plannedDurationMinutes!: number | null;

  /**
   * Kampagnen-Board (campaign-board.md): when the quest was last put back out
   * of "In Arbeit"; only work after it counts as in progress.
   */
  @Column({ type: 'timestamptz', nullable: true })
  setAsideAt!: Date | null;

  /**
   * When the user last took the quest into "In Arbeit" by hand; it counts
   * like work, until the quest is set aside again.
   */
  @Column({ type: 'timestamptz', nullable: true })
  startedAt!: Date | null;

  /** The user's "Geblockt" marker; starting a stopwatch or completing clears it. */
  @Column({ type: 'boolean', default: false })
  blocked!: boolean;

  /**
   * Often postponed quests (postpone-count.ts): the planned days put off so
   * far, the first of them, the last one counted and the count at which
   * the question was last answered. Done or back in the Questlog clears them.
   */
  @Column({ type: 'integer', default: 0 })
  postponedCount!: number;

  @Column({ type: 'date', nullable: true })
  postponedSince!: string | null;

  @Column({ type: 'date', nullable: true })
  postponedThrough!: string | null;

  @Column({ type: 'integer', nullable: true })
  postponeAskedAt!: number | null;

  /**
   * Became an appointment by being dragged into the day calendar
   * (docs/timebox.md): it stays in Google Kalender only while the person's
   * "Ins Logbuch gezogene Quests" is on. Losing its time clears it.
   */
  @Column({ type: 'boolean', default: false })
  timeboxed!: boolean;

  /** Fokus-Sperre: the default rule, always or never (focus-block-rules.ts). */
  @Column({ type: 'varchar', length: 8, default: 'default' })
  focusBlock!: FocusBlockOverride;

  @CreateDateColumn({
    type: 'timestamptz',
  })
  createdAt!: Date;

  @UpdateDateColumn({
    type: 'timestamptz',
  })
  updatedAt!: Date;

  @DeleteDateColumn({
    type: 'timestamptz',
    nullable: true,
  })
  deletedAt!: Date | null;
}
