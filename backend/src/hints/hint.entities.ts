import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { UserEntity } from '../auth/auth.entities';

/**
 * Einstellungen › Hinweise: whether hints show at all. One row per person,
 * written on the first change; without one they show.
 */
@Entity('hint_settings')
export class HintSettingsEntity {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'PK_hint_settings' })
  userId!: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'userId',
    foreignKeyConstraintName: 'FK_hint_settings_user',
  })
  user?: UserEntity;

  @Column({ type: 'boolean', default: true })
  enabled!: boolean;
}

/** "Verstanden": this person never sees this hint again, on any device. */
@Entity('hint_acknowledgements')
export class HintAcknowledgementEntity {
  @PrimaryColumn({
    type: 'uuid',
    primaryKeyConstraintName: 'PK_hint_acknowledgements',
  })
  userId!: string;

  @PrimaryColumn({
    type: 'varchar',
    length: 40,
    primaryKeyConstraintName: 'PK_hint_acknowledgements',
  })
  hintId!: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'userId',
    foreignKeyConstraintName: 'FK_hint_acknowledgements_user',
  })
  user?: UserEntity;

  @CreateDateColumn({ type: 'timestamptz' })
  acknowledgedAt!: Date;
}
