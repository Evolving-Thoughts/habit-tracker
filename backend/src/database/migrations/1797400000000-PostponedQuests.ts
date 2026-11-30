import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Often postponed quests (docs/dranbleiben.md › 3, postponed-quests.md):
 * each quest counts the planned days it was put off, and a person's
 * settings say whether a move asks first and whether the very first
 * question was answered. Existing quests start at zero; a day already
 * left behind counts on the next read.
 */
export class PostponedQuests1797400000000 implements MigrationInterface {
  name = 'PostponedQuests1797400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "todos"
            ADD "postponedCount" integer NOT NULL DEFAULT '0',
            ADD "postponedSince" date,
            ADD "postponedThrough" date,
            ADD "postponeAskedAt" integer,
            ADD CONSTRAINT "CHK_todos_postponed_count"
              CHECK ("postponedCount" >= 0)
        `);
    await queryRunner.query(`
            CREATE TABLE "postpone_settings" (
                "userId" uuid NOT NULL,
                "askOnPostpone" boolean NOT NULL DEFAULT true,
                "firstQuestionShown" boolean NOT NULL DEFAULT false,
                CONSTRAINT "PK_postpone_settings" PRIMARY KEY ("userId"),
                CONSTRAINT "FK_postpone_settings_user" FOREIGN KEY ("userId")
                    REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
            )
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "postpone_settings"`);
    await queryRunner.query(`
            ALTER TABLE "todos"
            DROP CONSTRAINT "CHK_todos_postponed_count",
            DROP COLUMN "postponeAskedAt",
            DROP COLUMN "postponedThrough",
            DROP COLUMN "postponedSince",
            DROP COLUMN "postponedCount"
        `);
  }
}
