import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryColumn,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { UserEntity } from '../auth/auth.entities';
import { HabitEntity } from '../habits/entities/habit.entity';

/**
 * An Auszeit (docs/dranbleiben.md › 2): from–to days in which the due runs
 * of its Dailies are neutral for series and strength and their reminders
 * stay quiet.
 */
@Entity({ name: 'absences' })
@Check('CHK_absences_days', '"startDate" <= "endDate"')
export class AbsenceEntity {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'PK_absences' })
  id!: number;

  @Index('IDX_absences_userId')
  @Column({ type: 'uuid' })
  userId!: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId', foreignKeyConstraintName: 'FK_absences_user' })
  user?: UserEntity;

  /** The first day (YYYY-MM-DD, Berlin). */
  @Column({ type: 'date' })
  startDate!: string;

  /** The last day, inclusive. */
  @Column({ type: 'date' })
  endDate!: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @OneToMany(() => AbsenceHabitEntity, (link) => link.absence)
  habits?: AbsenceHabitEntity[];
}

/** A Daily the Auszeit covers. */
@Entity({ name: 'absence_habits' })
export class AbsenceHabitEntity {
  @PrimaryColumn({
    type: 'integer',
    primaryKeyConstraintName: 'PK_absence_habits',
  })
  absenceId!: number;

  @Index('IDX_absence_habits_habitId')
  @PrimaryColumn({
    type: 'integer',
    primaryKeyConstraintName: 'PK_absence_habits',
  })
  habitId!: number;

  @ManyToOne(() => AbsenceEntity, (absence) => absence.habits, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({
    name: 'absenceId',
    foreignKeyConstraintName: 'FK_absence_habits_absence',
  })
  absence?: AbsenceEntity;

  @ManyToOne(() => HabitEntity, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'habitId',
    foreignKeyConstraintName: 'FK_absence_habits_habit',
  })
  habit?: HabitEntity;
}
