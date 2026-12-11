import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Erinnerungen bei Ablenkung get their own hours beside the Arbeitszeit
 * (docs/nudges.md). NULL keeps them on the Arbeitszeit, so every account
 * nudges exactly as before until it sets hours of its own.
 */
export class NudgeHours1798900000000 implements MigrationInterface {
  name = 'NudgeHours1798900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "nudge_settings" ADD "nudgeHours" jsonb
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "nudge_settings" DROP COLUMN "nudgeHours"
        `);
  }
}
