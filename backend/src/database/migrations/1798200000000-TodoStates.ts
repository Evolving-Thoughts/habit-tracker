import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The fields of a quest that follow its completion, checked by the
 * database (quest-commands.ts › saveQuest): done exactly when it has a
 * `completedAt`; a done quest is not "Geblockt" and carries no count of
 * put-off days; the count, its first day and its last counted day are set
 * together (postpone-count.ts).
 *
 * Rows that break a rule are brought in line first: a done quest without a
 * moment gets its last change, an open one loses a stray moment, a done one
 * its marker and count, and a count without its days starts over.
 */
export class TodoStates1798200000000 implements MigrationInterface {
  name = 'TodoStates1798200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            UPDATE "todos" SET "completedAt" = "updatedAt"
            WHERE "completed" AND "completedAt" IS NULL
        `);
    await queryRunner.query(`
            UPDATE "todos" SET "completedAt" = NULL
            WHERE NOT "completed" AND "completedAt" IS NOT NULL
        `);
    await queryRunner.query(`
            UPDATE "todos"
            SET "blocked" = false, "postponedCount" = 0,
                "postponedSince" = NULL, "postponedThrough" = NULL,
                "postponeAskedAt" = NULL
            WHERE "completed"
              AND ("blocked" OR "postponedCount" <> 0
                   OR "postponedSince" IS NOT NULL
                   OR "postponedThrough" IS NOT NULL)
        `);
    await queryRunner.query(`
            UPDATE "todos"
            SET "postponedCount" = 0, "postponedSince" = NULL,
                "postponedThrough" = NULL, "postponeAskedAt" = NULL
            WHERE NOT (
              ("postponedCount" = 0) = ("postponedSince" IS NULL)
              AND ("postponedSince" IS NULL) = ("postponedThrough" IS NULL)
            )
        `);
    await queryRunner.query(`
            ALTER TABLE "todos"
            ADD CONSTRAINT "CHK_todos_completed"
              CHECK ("completed" = ("completedAt" IS NOT NULL)),
            ADD CONSTRAINT "CHK_todos_blocked_open"
              CHECK (NOT ("blocked" AND "completed")),
            ADD CONSTRAINT "CHK_todos_postponed"
              CHECK (("postponedCount" = 0) = ("postponedSince" IS NULL) AND ("postponedSince" IS NULL) = ("postponedThrough" IS NULL)),
            ADD CONSTRAINT "CHK_todos_postponed_done"
              CHECK (NOT "completed" OR "postponedCount" = 0)
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "todos"
            DROP CONSTRAINT "CHK_todos_postponed_done",
            DROP CONSTRAINT "CHK_todos_postponed",
            DROP CONSTRAINT "CHK_todos_blocked_open",
            DROP CONSTRAINT "CHK_todos_completed"
        `);
  }
}
