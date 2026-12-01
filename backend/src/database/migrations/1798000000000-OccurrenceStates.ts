import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The fields of a run follow its status, checked by the database
 * (docs/streaks.md › Units): only a resolved run has a resolution day, only
 * a done one a moment, only a cancelled one a reason, and a skipped one says
 * who skipped it (`skippedBy`) instead of leaving it to be inferred.
 *
 * Existing skips get the cause the old rule inferred from the day: by hand
 * when it happened before the day the run's window closed (or no day was
 * stored), else by the scheduler. Rows that break a rule are brought in
 * line first.
 */
export class OccurrenceStates1798000000000 implements MigrationInterface {
  name = 'OccurrenceStates1798000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "habit_occurrences" ADD "skippedBy" character varying(9)`,
    );
    // The day the run's window closes: the next day, or with "carry over"
    // its next slot (expiresAt in schedule-rules.ts).
    await queryRunner.query(`
            UPDATE "habit_occurrences" o
            SET "skippedBy" = CASE
              WHEN o."resolvedDate" IS NULL OR o."resolvedDate" < (
                CASE
                  WHEN v."type" = 'weekly_target'
                    OR v."missedOccurrencePolicy" = 'skip'
                    THEN o."scheduledDate" + 1
                  WHEN v."type" = 'interval'
                    THEN o."scheduledDate" + COALESCE(v."intervalDays", 1)
                  ELSE COALESCE((
                    SELECT MIN(d::date)
                    FROM generate_series(
                      o."scheduledDate" + 1, o."scheduledDate" + 7,
                      interval '1 day'
                    ) d
                    WHERE to_char(d, 'FMday') = ANY (v."weekdays"::text[])
                  ), o."scheduledDate" + 1)
                END
              ) THEN 'person'
              ELSE 'scheduler'
            END
            FROM "habit_schedule_versions" v
            WHERE v."id" = o."scheduleVersionId" AND o."status" = 'skipped'
        `);
    await queryRunner.query(`
            UPDATE "habit_occurrences"
            SET "resolvedDate" = NULL, "resolvedAt" = NULL,
                "cancellationReason" = NULL, "skippedBy" = NULL
            WHERE "status" = 'pending'
        `);
    await queryRunner.query(`
            UPDATE "habit_occurrences"
            SET "resolvedDate" = COALESCE(
              ("resolvedAt" AT TIME ZONE 'Europe/Berlin')::date,
              "scheduledDate"
            )
            WHERE "status" <> 'pending' AND "resolvedDate" IS NULL
        `);
    await queryRunner.query(`
            UPDATE "habit_occurrences"
            SET "cancellationReason" = 'schedule_changed'
            WHERE "status" = 'cancelled' AND "cancellationReason" IS NULL
        `);
    await queryRunner.query(`
            UPDATE "habit_occurrences" SET "cancellationReason" = NULL
            WHERE "status" <> 'cancelled' AND "cancellationReason" IS NOT NULL
        `);
    await queryRunner.query(`
            ALTER TABLE "habit_occurrences"
            ADD CONSTRAINT "CHK_habit_occurrences_resolved"
              CHECK (("status" = 'pending') = ("resolvedDate" IS NULL)),
            ADD CONSTRAINT "CHK_habit_occurrences_resolved_at"
              CHECK ("status" <> 'pending' OR "resolvedAt" IS NULL),
            ADD CONSTRAINT "CHK_habit_occurrences_cancelled"
              CHECK (("status" = 'cancelled') = ("cancellationReason" IS NOT NULL)),
            ADD CONSTRAINT "CHK_habit_occurrences_skipped"
              CHECK (("status" = 'skipped') = ("skippedBy" IS NOT NULL)),
            ADD CONSTRAINT "CHK_habit_occurrences_skipped_by"
              CHECK ("skippedBy" IN ('person', 'scheduler'))
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "habit_occurrences"
            DROP CONSTRAINT "CHK_habit_occurrences_skipped_by",
            DROP CONSTRAINT "CHK_habit_occurrences_skipped",
            DROP CONSTRAINT "CHK_habit_occurrences_cancelled",
            DROP CONSTRAINT "CHK_habit_occurrences_resolved_at",
            DROP CONSTRAINT "CHK_habit_occurrences_resolved",
            DROP COLUMN "skippedBy"
        `);
  }
}
