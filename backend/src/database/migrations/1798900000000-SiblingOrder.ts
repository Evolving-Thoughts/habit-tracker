import { MigrationInterface, QueryRunner } from 'typeorm';

/** The order of the quests below one quest, set by sorting; null sorts last. */
export class SiblingOrder1798900000000 implements MigrationInterface {
  name = 'SiblingOrder1798900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "todos" ADD "siblingPosition" integer`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "todos" DROP COLUMN "siblingPosition"`,
    );
  }
}
