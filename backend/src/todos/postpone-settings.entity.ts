import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { UserEntity } from '../auth/auth.entities';

/**
 * A person's settings for often postponed quests (postpone-count.ts): whether
 * a move asks first ("Bei oft verschobenen Quests nachfragen") and whether
 * the very first question was answered, which alone offers "Nicht mehr
 * nachfragen". One row per person, written on the first change; without
 * one the defaults hold (ask, first question not yet answered).
 */
@Entity('postpone_settings')
export class PostponeSettingsEntity {
  @PrimaryColumn({
    type: 'uuid',
    primaryKeyConstraintName: 'PK_postpone_settings',
  })
  userId!: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'userId',
    foreignKeyConstraintName: 'FK_postpone_settings_user',
  })
  user?: UserEntity;

  @Column({ type: 'boolean', default: true })
  askOnPostpone!: boolean;

  @Column({ type: 'boolean', default: false })
  firstQuestionShown!: boolean;
}
