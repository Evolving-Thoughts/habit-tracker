import { MigrationInterface, QueryRunner } from 'typeorm';

/** Writes sent again after a lost answer run once (docs/idempotency.md). */
export class IdempotencyKeys1798800000000 implements MigrationInterface {
  name = 'IdempotencyKeys1798800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE TABLE "idempotency_keys" (
                "userId" uuid NOT NULL,
                "key" character varying(100) NOT NULL,
                "fingerprint" character varying(64) NOT NULL,
                "answer" jsonb,
                "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL,
                CONSTRAINT "PK_idempotency_keys" PRIMARY KEY ("userId", "key"),
                CONSTRAINT "FK_idempotency_keys_user" FOREIGN KEY ("userId")
                    REFERENCES "users"("id") ON DELETE CASCADE
            )
        `);
    await queryRunner.query(
      `CREATE INDEX "IDX_idempotency_keys_createdAt" ON "idempotency_keys" ("createdAt")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "idempotency_keys"`);
  }
}
