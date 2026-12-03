import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The switch for the phone's reminder 15 minutes into the work hours when
 * nothing is measured yet (docs/native-notifications.md). On by default:
 * it only ever comes to someone who set work hours.
 */
export class WorkStartReminder1798400000000 implements MigrationInterface {
  name = 'WorkStartReminder1798400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "nudge_settings"
            ADD "workStartReminder" boolean NOT NULL DEFAULT true
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "nudge_settings" DROP COLUMN "workStartReminder"
        `);
  }
}
