import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Nudges against procrastination (docs/dranbleiben.md › 4, nudges.md): a
 * person's work hours with the switch and whether the first nudge was
 * shown, and the days taken off ("Heute frei"). Nobody has work hours yet,
 * so nobody gets a nudge until they set them.
 */
export class Nudges1797500000000 implements MigrationInterface {
  name = 'Nudges1797500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE TABLE "nudge_settings" (
                "userId" uuid NOT NULL,
                "enabled" boolean NOT NULL DEFAULT true,
                "workHours" jsonb NOT NULL DEFAULT '[]',
                "firstNudgeShown" boolean NOT NULL DEFAULT false,
                CONSTRAINT "PK_nudge_settings" PRIMARY KEY ("userId"),
                CONSTRAINT "FK_nudge_settings_user" FOREIGN KEY ("userId")
                    REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
            )
        `);
    await queryRunner.query(`
            CREATE TABLE "nudge_days_off" (
                "userId" uuid NOT NULL,
                "date" date NOT NULL,
                CONSTRAINT "PK_nudge_days_off" PRIMARY KEY ("userId", "date"),
                CONSTRAINT "FK_nudge_days_off_user" FOREIGN KEY ("userId")
                    REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
            )
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "nudge_days_off"`);
    await queryRunner.query(`DROP TABLE "nudge_settings"`);
  }
}
