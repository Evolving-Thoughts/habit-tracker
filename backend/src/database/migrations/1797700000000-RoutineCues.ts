import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * A Daily's "Wann?" as a situation (docs/routine-cues.md): the Daily it
 * follows or the person's own words, never together with a time. Both
 * start empty, so no row needs converting.
 */
export class RoutineCues1797700000000 implements MigrationInterface {
  name = 'RoutineCues1797700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "habits"
            ADD "cueHabitId" integer,
            ADD "cueText" character varying(80),
            ADD CONSTRAINT "CHK_habits_one_when"
              CHECK (num_nonnulls("timeOfDay", "cueHabitId", "cueText") <= 1)
        `);
    await queryRunner.query(
      `CREATE INDEX "IDX_habits_cueHabitId" ON "habits" ("cueHabitId")`,
    );
    await queryRunner.query(
      `ALTER TABLE "habits" ADD CONSTRAINT "FK_habits_cue_habit" FOREIGN KEY ("cueHabitId") REFERENCES "habits"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "habits" DROP CONSTRAINT "FK_habits_cue_habit"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_habits_cueHabitId"`);
    await queryRunner.query(`
            ALTER TABLE "habits"
            DROP CONSTRAINT "CHK_habits_one_when",
            DROP COLUMN "cueText",
            DROP COLUMN "cueHabitId"
        `);
  }
}
