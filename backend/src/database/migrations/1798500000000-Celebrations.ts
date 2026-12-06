import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Celebrations and the work goal per day (docs/celebrations.md): the
 * switches, the goal per weekday over time, and the marks that a moment
 * came, per day and occasion or per campaign, so it never comes twice
 * (also not on a second device). Everything starts empty: nobody has a
 * work goal until they set one.
 */
export class Celebrations1798500000000 implements MigrationInterface {
  name = 'Celebrations1798500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE TABLE "celebration_settings" (
                "userId" uuid NOT NULL,
                "dayDone" boolean NOT NULL DEFAULT true,
                "workGoalReached" boolean NOT NULL DEFAULT true,
                "campaignDone" boolean NOT NULL DEFAULT true,
                "workGoalNotification" boolean NOT NULL DEFAULT true,
                CONSTRAINT "PK_celebration_settings" PRIMARY KEY ("userId"),
                CONSTRAINT "FK_celebration_settings_user" FOREIGN KEY ("userId")
                    REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
            )
        `);
    await queryRunner.query(`
            CREATE TABLE "work_goals" (
                "userId" uuid NOT NULL,
                "validFrom" date NOT NULL,
                "goals" jsonb NOT NULL DEFAULT '[]',
                CONSTRAINT "PK_work_goals" PRIMARY KEY ("userId", "validFrom"),
                CONSTRAINT "FK_work_goals_user" FOREIGN KEY ("userId")
                    REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
            )
        `);
    await queryRunner.query(`
            CREATE TABLE "celebrated_days" (
                "userId" uuid NOT NULL,
                "date" date NOT NULL,
                "occasion" character varying(16) NOT NULL,
                "shownAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "CHK_celebrated_days_occasion"
                    CHECK ("occasion" IN ('day', 'work-goal')),
                CONSTRAINT "PK_celebrated_days" PRIMARY KEY ("userId", "date", "occasion"),
                CONSTRAINT "FK_celebrated_days_user" FOREIGN KEY ("userId")
                    REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
            )
        `);
    await queryRunner.query(`
            CREATE TABLE "celebrated_campaigns" (
                "userId" uuid NOT NULL,
                "campaignId" integer NOT NULL,
                "shownAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "PK_celebrated_campaigns" PRIMARY KEY ("userId", "campaignId"),
                CONSTRAINT "FK_celebrated_campaigns_user" FOREIGN KEY ("userId")
                    REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
                CONSTRAINT "FK_celebrated_campaigns_todo" FOREIGN KEY ("campaignId")
                    REFERENCES "todos"("id") ON DELETE CASCADE ON UPDATE NO ACTION
            )
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "celebrated_campaigns"`);
    await queryRunner.query(`DROP TABLE "celebrated_days"`);
    await queryRunner.query(`DROP TABLE "work_goals"`);
    await queryRunner.query(`DROP TABLE "celebration_settings"`);
  }
}
