import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { UserEntity } from '../auth/auth.entities';
import type { WorkHoursRange } from './nudge-rules';

/**
 * Einstellungen › Erinnerungen bei Ablenkung (docs/nudges.md): the work
 * hours, one range per weekday, whether nudges are on (they are once work
 * hours exist, until switched off) and whether the very first nudge was
 * shown, which alone offers "Erinnerungen ausschalten". One row per person,
 * written on the first change; without one there are no work hours.
 */
@Entity('nudge_settings')
export class NudgeSettingsEntity {
  @PrimaryColumn({
    type: 'uuid',
    primaryKeyConstraintName: 'PK_nudge_settings',
  })
  userId!: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'userId',
    foreignKeyConstraintName: 'FK_nudge_settings_user',
  })
  user?: UserEntity;

  @Column({ type: 'boolean', default: true })
  enabled!: boolean;

  @Column({ type: 'jsonb', default: () => "'[]'" })
  workHours!: WorkHoursRange[];

  @Column({ type: 'boolean', default: false })
  firstNudgeShown!: boolean;

  /**
   * „Arbeitsbeginn ohne Stoppuhr“ on the phone (docs/native-notifications.md):
   * on by default, it needs work hours too.
   */
  @Column({ type: 'boolean', default: true })
  workStartReminder!: boolean;
}

/** "Heute frei": no nudge on this day (Berlin) any more. */
@Entity('nudge_days_off')
export class NudgeDayOffEntity {
  @PrimaryColumn({
    type: 'uuid',
    primaryKeyConstraintName: 'PK_nudge_days_off',
  })
  userId!: string;

  @PrimaryColumn({
    type: 'date',
    primaryKeyConstraintName: 'PK_nudge_days_off',
  })
  date!: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'userId',
    foreignKeyConstraintName: 'FK_nudge_days_off_user',
  })
  user?: UserEntity;
}
