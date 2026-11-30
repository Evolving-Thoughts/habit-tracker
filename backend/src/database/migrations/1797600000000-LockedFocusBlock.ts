import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The Fokus-Sperre's strict mode is called Locked instead of Hardcore
 * (docs/focus-block.md), since Hardcore now names the strictest difficulty
 * of a Daily's series. Settings and blocks, open or past, move along.
 */
export class LockedFocusBlock1797600000000 implements MigrationInterface {
  name = 'LockedFocusBlock1797600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await this.rename(queryRunner, 'hardcore', 'locked');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await this.rename(queryRunner, 'locked', 'hardcore');
  }

  private async rename(queryRunner: QueryRunner, from: string, to: string) {
    await queryRunner.query(`
            ALTER TABLE "focus_block_settings"
            DROP CONSTRAINT "CHK_focus_block_settings_mode"
        `);
    await queryRunner.query(
      `UPDATE "focus_block_settings" SET "mode" = $1 WHERE "mode" = $2`,
      [to, from],
    );
    await queryRunner.query(`
            ALTER TABLE "focus_block_settings"
            ADD CONSTRAINT "CHK_focus_block_settings_mode"
              CHECK ("mode" IN ('soft', '${to}'))
        `);
    await queryRunner.query(`
            ALTER TABLE "focus_blocks"
            DROP CONSTRAINT "CHK_focus_blocks_mode",
            DROP CONSTRAINT "CHK_focus_blocks_ends_at"
        `);
    await queryRunner.query(
      `UPDATE "focus_blocks" SET "mode" = $1 WHERE "mode" = $2`,
      [to, from],
    );
    await queryRunner.query(`
            ALTER TABLE "focus_blocks"
            ADD CONSTRAINT "CHK_focus_blocks_mode"
              CHECK ("mode" IN ('soft', '${to}')),
            ADD CONSTRAINT "CHK_focus_blocks_ends_at"
              CHECK ("mode" = '${to}' OR "endsAt" IS NULL)
        `);
  }
}
