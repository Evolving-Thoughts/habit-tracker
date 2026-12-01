import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Each calendar connection gets a generation, new with every connect: a
 * sync that started on an older one (disconnected or connected anew
 * meanwhile) stores nothing. Existing connections get one of their own.
 */
export class CalendarGeneration1797900000000 implements MigrationInterface {
  name = 'CalendarGeneration1797900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "calendar_connections"
            ADD "generation" uuid NOT NULL DEFAULT gen_random_uuid()
        `);
    await queryRunner.query(
      `ALTER TABLE "calendar_connections" ALTER COLUMN "generation" DROP DEFAULT`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "calendar_connections" DROP COLUMN "generation"`,
    );
  }
}
