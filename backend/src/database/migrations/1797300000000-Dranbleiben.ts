import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Dranbleiben (docs/dranbleiben.md › 1 and 2): every Daily's progress mode
 * and series difficulty with their history, and Auszeiten. Existing Dailies keep
 * their series on Abenteuer; their first history row is the moment of this
 * migration, so nothing before it holds a series or changes how a hand
 * skip counted.
 */
export class Dranbleiben1797300000000 implements MigrationInterface {
  name = 'Dranbleiben1797300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "habits"
            ADD "progressMode" character varying(8) NOT NULL DEFAULT 'streak',
            ADD "difficulty" character varying(9) NOT NULL DEFAULT 'adventure',
            ADD CONSTRAINT "CHK_habits_progress_mode"
              CHECK ("progressMode" IN ('streak', 'level', 'none')),
            ADD CONSTRAINT "CHK_habits_difficulty"
              CHECK ("difficulty" IN ('hardcore', 'adventure', 'relaxed'))
        `);
    await queryRunner.query(`
            CREATE TABLE "habit_progress_changes" (
                "id" SERIAL NOT NULL,
                "habitId" integer NOT NULL,
                "mode" character varying(8) NOT NULL,
                "difficulty" character varying(9) NOT NULL,
                "changedAt" TIMESTAMP WITH TIME ZONE NOT NULL,
                "reason" character varying(20) NOT NULL,
                CONSTRAINT "CHK_habit_progress_changes_mode"
                  CHECK ("mode" IN ('streak', 'level', 'none')),
                CONSTRAINT "CHK_habit_progress_changes_level"
                  CHECK ("difficulty" IN ('hardcore', 'adventure', 'relaxed')),
                CONSTRAINT "CHK_habit_progress_changes_reason"
                  CHECK ("reason" IN ('chosen', 'kept_by_easier', 'new_hardcore_series', 'ended')),
                CONSTRAINT "PK_habit_progress_changes" PRIMARY KEY ("id"),
                CONSTRAINT "FK_habit_progress_changes_habit" FOREIGN KEY ("habitId")
                    REFERENCES "habits"("id") ON DELETE CASCADE ON UPDATE NO ACTION
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_habit_progress_changes_habitId"
            ON "habit_progress_changes" ("habitId")
        `);
    await queryRunner.query(`
            INSERT INTO "habit_progress_changes" ("habitId", "mode", "difficulty", "changedAt", "reason")
            SELECT "id", 'streak', 'adventure', now(), 'chosen' FROM "habits"
        `);
    await queryRunner.query(`
            CREATE TABLE "absences" (
                "id" SERIAL NOT NULL,
                "userId" uuid NOT NULL,
                "startDate" date NOT NULL,
                "endDate" date NOT NULL,
                "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "CHK_absences_days" CHECK ("startDate" <= "endDate"),
                CONSTRAINT "PK_absences" PRIMARY KEY ("id"),
                CONSTRAINT "FK_absences_user" FOREIGN KEY ("userId")
                    REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_absences_userId" ON "absences" ("userId")
        `);
    await queryRunner.query(`
            CREATE TABLE "absence_habits" (
                "absenceId" integer NOT NULL,
                "habitId" integer NOT NULL,
                CONSTRAINT "PK_absence_habits" PRIMARY KEY ("absenceId", "habitId"),
                CONSTRAINT "FK_absence_habits_absence" FOREIGN KEY ("absenceId")
                    REFERENCES "absences"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
                CONSTRAINT "FK_absence_habits_habit" FOREIGN KEY ("habitId")
                    REFERENCES "habits"("id") ON DELETE CASCADE ON UPDATE NO ACTION
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_absence_habits_habitId" ON "absence_habits" ("habitId")
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "absence_habits"`);
    await queryRunner.query(`DROP TABLE "absences"`);
    await queryRunner.query(`DROP TABLE "habit_progress_changes"`);
    await queryRunner.query(`
            ALTER TABLE "habits"
            DROP CONSTRAINT "CHK_habits_difficulty",
            DROP CONSTRAINT "CHK_habits_progress_mode",
            DROP COLUMN "difficulty",
            DROP COLUMN "progressMode"
        `);
  }
}
