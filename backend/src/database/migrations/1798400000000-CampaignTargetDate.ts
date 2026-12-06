import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Kampagnen mit Zieldatum (docs/campaign-target-date.md): a campaign may
 * carry a date it works towards and whether it is an event or a deadline.
 * Both are set together or not at all, and like the other campaign fields
 * a todo below another one carries neither.
 */
export class CampaignTargetDate1798400000000 implements MigrationInterface {
  name = 'CampaignTargetDate1798400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "todos"
            ADD "targetDate" date,
            ADD "targetKind" character varying(8),
            ADD CONSTRAINT "CHK_todos_target_date"
              CHECK (("targetDate" IS NULL) = ("targetKind" IS NULL)),
            ADD CONSTRAINT "CHK_todos_target_kind"
              CHECK ("targetKind" IS NULL OR "targetKind" IN ('event', 'deadline')),
            DROP CONSTRAINT "CHK_todos_campaign_fields",
            ADD CONSTRAINT "CHK_todos_campaign_fields"
              CHECK ("parentId" IS NULL OR ("weeklyTargetMinutes" IS NULL AND "color" IS NULL AND "icon" IS NULL AND "targetDate" IS NULL AND "targetKind" IS NULL))
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "todos"
            DROP CONSTRAINT "CHK_todos_campaign_fields",
            ADD CONSTRAINT "CHK_todos_campaign_fields"
              CHECK ("parentId" IS NULL OR ("weeklyTargetMinutes" IS NULL AND "color" IS NULL AND "icon" IS NULL)),
            DROP CONSTRAINT "CHK_todos_target_kind",
            DROP CONSTRAINT "CHK_todos_target_date",
            DROP COLUMN "targetKind",
            DROP COLUMN "targetDate"
        `);
  }
}
