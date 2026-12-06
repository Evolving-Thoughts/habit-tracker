import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Hints from research (docs/hints.md): the switch "Hinweise zeigen" and,
 * per person and hint, the "Verstanden". Nobody has tapped one yet.
 */
export class Hints1798600000000 implements MigrationInterface {
  name = 'Hints1798600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE TABLE "hint_settings" (
                "userId" uuid NOT NULL,
                "enabled" boolean NOT NULL DEFAULT true,
                CONSTRAINT "PK_hint_settings" PRIMARY KEY ("userId"),
                CONSTRAINT "FK_hint_settings_user" FOREIGN KEY ("userId")
                    REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
            )
        `);
    await queryRunner.query(`
            CREATE TABLE "hint_acknowledgements" (
                "userId" uuid NOT NULL,
                "hintId" character varying(40) NOT NULL,
                "acknowledgedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "PK_hint_acknowledgements" PRIMARY KEY ("userId", "hintId"),
                CONSTRAINT "FK_hint_acknowledgements_user" FOREIGN KEY ("userId")
                    REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
            )
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "hint_acknowledgements"`);
    await queryRunner.query(`DROP TABLE "hint_settings"`);
  }
}
