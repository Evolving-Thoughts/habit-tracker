import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The schedule versions of a Daily that are not cancelled never overlap
 * in time; until now only reading them checked it (`assertNoOverlap`). An
 * exclusion constraint over `[effectiveAt, endsAt)` per habit now refuses
 * an overlapping version when it is written. It needs `btree_gist` for the
 * habit's `=`.
 *
 * A version that overlaps a later one (which made every read of its Daily
 * fail) first ends where the next one begins.
 */
export class ScheduleVersionOverlap1798300000000 implements MigrationInterface {
  name = 'ScheduleVersionOverlap1798300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS btree_gist`);
    await queryRunner.query(`
            UPDATE "habit_schedule_versions" a
            SET "endsAt" = (
              SELECT MIN(b."effectiveAt") FROM "habit_schedule_versions" b
              WHERE b."habitId" = a."habitId" AND b."id" <> a."id"
                AND b."cancelledAt" IS NULL
                AND (b."effectiveAt" > a."effectiveAt"
                     OR (b."effectiveAt" = a."effectiveAt" AND b."id" > a."id"))
            )
            WHERE a."cancelledAt" IS NULL AND EXISTS (
              SELECT 1 FROM "habit_schedule_versions" b
              WHERE b."habitId" = a."habitId" AND b."id" <> a."id"
                AND b."cancelledAt" IS NULL
                AND (b."effectiveAt" > a."effectiveAt"
                     OR (b."effectiveAt" = a."effectiveAt" AND b."id" > a."id"))
                AND (a."endsAt" IS NULL OR a."endsAt" > b."effectiveAt")
            )
        `);
    await queryRunner.query(`
            ALTER TABLE "habit_schedule_versions"
            ADD CONSTRAINT "XCL_habit_schedule_versions_overlap"
            EXCLUDE USING gist ("habitId" WITH =, tstzrange("effectiveAt", "endsAt") WITH &&)
            WHERE ("cancelledAt" IS NULL)
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "habit_schedule_versions"
            DROP CONSTRAINT "XCL_habit_schedule_versions_overlap"
        `);
  }
}
