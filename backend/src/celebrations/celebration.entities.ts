import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { UserEntity } from '../auth/auth.entities';
import { TodoEntity } from '../todos/entities/todo.entity';
import type { DayOccasion, WorkGoal } from './celebration-rules';

/**
 * Einstellungen › Feiern und Arbeitsziel (docs/celebrations.md): which
 * moments come and whether the phone says when the work goal is reached.
 * One row per person, written on the first change; without one all are on.
 */
@Entity('celebration_settings')
export class CelebrationSettingsEntity {
  @PrimaryColumn({
    type: 'uuid',
    primaryKeyConstraintName: 'PK_celebration_settings',
  })
  userId!: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'userId',
    foreignKeyConstraintName: 'FK_celebration_settings_user',
  })
  user?: UserEntity;

  @Column({ type: 'boolean', default: true })
  dayDone!: boolean;

  @Column({ type: 'boolean', default: true })
  workGoalReached!: boolean;

  @Column({ type: 'boolean', default: true })
  campaignDone!: boolean;

  @Column({ type: 'boolean', default: true })
  workGoalNotification!: boolean;
}

/**
 * The work goal per weekday over time: each row holds from `validFrom`
 * until the next row, so a change never rewrites the days that are over.
 * No row at all: the goal was never set up.
 */
@Entity('work_goals')
export class WorkGoalEntity {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'PK_work_goals' })
  userId!: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'userId',
    foreignKeyConstraintName: 'FK_work_goals_user',
  })
  user?: UserEntity;

  @PrimaryColumn({ type: 'date', primaryKeyConstraintName: 'PK_work_goals' })
  validFrom!: string;

  /** Monday first, one per weekday at most; a weekday without one is free. */
  @Column({ type: 'jsonb', default: () => "'[]'" })
  goals!: WorkGoal[];
}

/** The moment of a day's occasion came (on any device): never again that day. */
@Entity('celebrated_days')
@Check('CHK_celebrated_days_occasion', `"occasion" IN ('day', 'work-goal')`)
export class CelebratedDayEntity {
  @PrimaryColumn({
    type: 'uuid',
    primaryKeyConstraintName: 'PK_celebrated_days',
  })
  userId!: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'userId',
    foreignKeyConstraintName: 'FK_celebrated_days_user',
  })
  user?: UserEntity;

  @PrimaryColumn({
    type: 'date',
    primaryKeyConstraintName: 'PK_celebrated_days',
  })
  date!: string;

  @PrimaryColumn({
    type: 'varchar',
    length: 16,
    primaryKeyConstraintName: 'PK_celebrated_days',
  })
  occasion!: DayOccasion;

  @CreateDateColumn({ type: 'timestamptz' })
  shownAt!: Date;
}

/** The moment of a completed campaign came: once per campaign. */
@Entity('celebrated_campaigns')
export class CelebratedCampaignEntity {
  @PrimaryColumn({
    type: 'uuid',
    primaryKeyConstraintName: 'PK_celebrated_campaigns',
  })
  userId!: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'userId',
    foreignKeyConstraintName: 'FK_celebrated_campaigns_user',
  })
  user?: UserEntity;

  @PrimaryColumn({
    type: 'integer',
    primaryKeyConstraintName: 'PK_celebrated_campaigns',
  })
  campaignId!: number;

  @ManyToOne(() => TodoEntity, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'campaignId',
    foreignKeyConstraintName: 'FK_celebrated_campaigns_todo',
  })
  campaign?: TodoEntity;

  @CreateDateColumn({ type: 'timestamptz' })
  shownAt!: Date;
}
