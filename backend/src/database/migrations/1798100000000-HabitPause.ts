import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * A pause is neutral (docs/streaks.md › Pause): a Daily stores since when
 * it is paused, exactly while it is not active, and a run whose window
 * closed during a pause is skipped by the pause (`skippedBy = 'pause'`), not
 * missed. A retired Daily is never active.
 *
 * Paused Dailies get their last change as the start of their pause, the
 * closest moment stored; a retired one that is still active is paused.
 */
export class HabitPause1798100000000 implements MigrationInterface {
  name = 'HabitPause1798100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "habits" ADD "pausedAt" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(`
            UPDATE "habits" SET "isActive" = false
            WHERE "retiredAt" IS NOT NULL AND "isActive"
        `);
    await queryRunner.query(`
            UPDATE "habits" SET "pausedAt" = COALESCE("retiredAt", "updatedAt")
            WHERE NOT "isActive"
        `);
    await queryRunner.query(`
            ALTER TABLE "habits"
            ADD CONSTRAINT "CHK_habits_paused"
              CHECK ("isActive" = ("pausedAt" IS NULL)),
            ADD CONSTRAINT "CHK_habits_retired"
              CHECK ("retiredAt" IS NULL OR NOT "isActive")
        `);
    await queryRunner.query(`
            ALTER TABLE "habit_occurrences"
            DROP CONSTRAINT "CHK_habit_occurrences_skipped_by",
            ADD CONSTRAINT "CHK_habit_occurrences_skipped_by"
              CHECK ("skippedBy" IN ('person', 'scheduler', 'pause'))
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            UPDATE "habit_occurrences" SET "skippedBy" = 'scheduler'
            WHERE "skippedBy" = 'pause'
        `);
    await queryRunner.query(`
            ALTER TABLE "habit_occurrences"
            DROP CONSTRAINT "CHK_habit_occurrences_skipped_by",
            ADD CONSTRAINT "CHK_habit_occurrences_skipped_by"
              CHECK ("skippedBy" IN ('person', 'scheduler'))
        `);
    await queryRunner.query(`
            ALTER TABLE "habits"
            DROP CONSTRAINT "CHK_habits_retired",
            DROP CONSTRAINT "CHK_habits_paused",
            DROP COLUMN "pausedAt"
        `);
  }
}
