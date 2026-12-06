import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { SessionEntity, UserEntity } from '../auth/auth.entities';

/**
 * A phone that wants a wake-up when its person's data changes elsewhere
 * (docs/phone-wake.md). Bound to the session it signed in with: signing
 * out or an expired session ends it, and nothing of the change goes out.
 */
@Entity('wake_tokens')
export class WakeTokenEntity {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Index('IDX_wake_tokens_userId') @Column({ type: 'uuid' }) userId!: string;
  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({
    name: 'userId',
    foreignKeyConstraintName: 'FK_wake_tokens_user',
  })
  user?: UserEntity;
  @Column({ type: 'varchar', length: 64 }) sessionHash!: string;
  @ManyToOne(() => SessionEntity, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({
    name: 'sessionHash',
    referencedColumnName: 'hash',
    foreignKeyConstraintName: 'FK_wake_tokens_session',
  })
  session?: SessionEntity;
  @Index('IDX_wake_tokens_tokenHash', { unique: true })
  @Column({ length: 64 })
  tokenHash!: string;
  @Column({ type: 'text', select: false }) token!: string;
  /** The page on that phone (`X-Client-Id`): its own writes do not wake it. */
  @Column({ type: 'varchar', length: 64, nullable: true }) clientId!:
    string | null;
}
