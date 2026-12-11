import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { UserEntity } from '../auth/auth.entities';

/** What a write stores for its answer; `body` is missing for an empty answer. */
export type StoredAnswer = { body?: unknown };

/**
 * A write the app sent with an `Idempotency-Key` (docs/idempotency.md):
 * reserved before the write runs (`answer` null), its answer kept once it
 * succeeded, so the same key from the same person gets that answer again
 * instead of a second run. Kept for a day, per person only.
 */
@Entity('idempotency_keys')
export class IdempotencyKeyEntity {
  @PrimaryColumn({
    type: 'uuid',
    primaryKeyConstraintName: 'PK_idempotency_keys',
  })
  userId!: string;

  @PrimaryColumn({
    type: 'varchar',
    length: 100,
    primaryKeyConstraintName: 'PK_idempotency_keys',
  })
  key!: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'userId',
    foreignKeyConstraintName: 'FK_idempotency_keys_user',
  })
  user?: UserEntity;

  /** Method, path and body of the write, hashed: one key, one write. */
  @Column({ type: 'varchar', length: 64 })
  fingerprint!: string;

  @Column({ type: 'jsonb', nullable: true })
  answer!: StoredAnswer | null;

  @Index('IDX_idempotency_keys_createdAt')
  @Column({ type: 'timestamptz' })
  createdAt!: Date;
}
