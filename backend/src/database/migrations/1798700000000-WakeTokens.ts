import { MigrationInterface, QueryRunner } from 'typeorm';

/** The phones to wake when data changes elsewhere (docs/phone-wake.md). */
export class WakeTokens1798700000000 implements MigrationInterface {
  name = 'WakeTokens1798700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE TABLE "wake_tokens" (
                "id" uuid NOT NULL DEFAULT gen_random_uuid(),
                "userId" uuid NOT NULL,
                "sessionHash" character varying(64) NOT NULL,
                "tokenHash" character varying(64) NOT NULL,
                "token" text NOT NULL,
                "clientId" character varying(64),
                CONSTRAINT "PK_wake_tokens" PRIMARY KEY ("id"),
                CONSTRAINT "FK_wake_tokens_user" FOREIGN KEY ("userId")
                    REFERENCES "users"("id") ON DELETE CASCADE,
                CONSTRAINT "FK_wake_tokens_session" FOREIGN KEY ("sessionHash")
                    REFERENCES "auth_sessions"("hash") ON DELETE CASCADE
            )
        `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_wake_tokens_tokenHash" ON "wake_tokens" ("tokenHash")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_wake_tokens_userId" ON "wake_tokens" ("userId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "wake_tokens"`);
  }
}
