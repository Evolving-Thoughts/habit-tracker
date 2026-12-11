import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Planen per Ziehen (docs/timebox.md): a quest that became an appointment by
 * being dragged into the day calendar carries `timeboxed`; whether such
 * quests stand in Google Kalender too is each person's setting, on until
 * changed. Nobody has dragged one yet.
 */
export class TimeboxedQuests1798960000000 implements MigrationInterface {
  name = 'TimeboxedQuests1798960000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "todos" ADD "timeboxed" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(`
            CREATE TABLE "calendar_settings" (
                "userId" uuid NOT NULL,
                "syncDraggedQuests" boolean NOT NULL DEFAULT true,
                CONSTRAINT "PK_calendar_settings" PRIMARY KEY ("userId"),
                CONSTRAINT "FK_calendar_settings_user" FOREIGN KEY ("userId")
                    REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
            )
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "calendar_settings"`);
    await queryRunner.query(`ALTER TABLE "todos" DROP COLUMN "timeboxed"`);
  }
}
