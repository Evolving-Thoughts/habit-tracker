import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * A Monats-Challenge's Daily can be taken into everyday life
 * (docs/challenges.md › In den Alltag übernehmen): whether the Daily was
 * created for the challenge, the answer to the question, and when a Daily
 * that was not taken over was retired. Existing challenges count as started
 * on a Daily of its own, so they ask nothing.
 */
export class ChallengeAdoption1797800000000 implements MigrationInterface {
  name = 'ChallengeAdoption1797800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "month_challenges"
            ADD "createdHabit" boolean NOT NULL DEFAULT false,
            ADD "adoption" character varying(7),
            ADD CONSTRAINT "CHK_month_challenges_adoption"
              CHECK ("adoption" IN ('kept', 'retired'))
        `);
    await queryRunner.query(
      `ALTER TABLE "habits" ADD "retiredAt" TIMESTAMP WITH TIME ZONE`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "habits" DROP COLUMN "retiredAt"`);
    await queryRunner.query(`
            ALTER TABLE "month_challenges"
            DROP CONSTRAINT "CHK_month_challenges_adoption",
            DROP COLUMN "adoption",
            DROP COLUMN "createdHabit"
        `);
  }
}
