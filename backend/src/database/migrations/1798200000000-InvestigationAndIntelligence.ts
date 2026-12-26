import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Version 2, Phase 3: investigation notes and scam intelligence.
 *
 *  - internal_notes replaces the single text field reports.officerNotes. Every note keeps its author
 *    and time, and cases can have notes as well. Existing notes are copied first.
 *  - indicators.riskLevel is set by staff; while it is empty the level follows from the number of reports.
 *  - reports.headReviewAt / headReviewReason: an officer asked the head of the department for a decision.
 *  - audit_logs.createdAt is the real time instead of the start of the transaction, so that the steps
 *    of one request (case opened, report linked) appear in the right order in a timeline.
 */
export class InvestigationAndIntelligence1798200000000 implements MigrationInterface {
  name = 'InvestigationAndIntelligence1798200000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE "internal_notes" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "reportId" uuid,
        "caseId" uuid,
        "authorId" uuid,
        "body" text NOT NULL,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT clock_timestamp(),
        CONSTRAINT "PK_internal_notes" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_internal_notes_owner" CHECK (("reportId" IS NULL) <> ("caseId" IS NULL)),
        CONSTRAINT "FK_internal_notes_report" FOREIGN KEY ("reportId") REFERENCES "reports"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_internal_notes_case" FOREIGN KEY ("caseId") REFERENCES "cases"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_internal_notes_author" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE RESTRICT
      )`);
    await q.query(
      `CREATE INDEX "IDX_internal_notes_report" ON "internal_notes" ("reportId", "createdAt")`,
    );
    await q.query(
      `CREATE INDEX "IDX_internal_notes_case" ON "internal_notes" ("caseId", "createdAt")`,
    );
    // The audit log knows who last changed the old text field; without an entry the author stays empty.
    await q.query(`
      INSERT INTO "internal_notes" ("reportId", "authorId", "body", "createdAt")
      SELECT r."id", a."actorId", r."officerNotes", COALESCE(a."createdAt", r."updatedAt")
        FROM "reports" r
        LEFT JOIN LATERAL (
          SELECT l."actorId", l."createdAt" FROM "audit_logs" l
           WHERE l."entityType" = 'Report' AND l."entityId" = r."id" AND l."changes" ? 'officerNotesUpdated'
           ORDER BY l."createdAt" DESC LIMIT 1) a ON true
       WHERE btrim(r."officerNotes") <> ''`);
    await q.query(`ALTER TABLE "reports" DROP COLUMN "officerNotes"`);

    await q.query(`
      ALTER TABLE "reports"
        ADD "headReviewAt" TIMESTAMP WITH TIME ZONE,
        ADD "headReviewReason" text`);
    await q.query(`
      ALTER TABLE "reports" ADD CONSTRAINT "CHK_reports_head_review"
        CHECK (("headReviewAt" IS NULL) = ("headReviewReason" IS NULL))`);

    await q.query(`ALTER TABLE "indicators" ADD "riskLevel" "risk_level_enum"`);
    await q.query(
      `ALTER TABLE "audit_logs" ALTER COLUMN "createdAt" SET DEFAULT clock_timestamp()`,
    );
  }

  /** All notes of a report go back into its text field. Notes on cases have no place in the old schema. */
  public async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "audit_logs" ALTER COLUMN "createdAt" SET DEFAULT now()`);
    await q.query(`ALTER TABLE "indicators" DROP COLUMN "riskLevel"`);
    await q.query(
      `ALTER TABLE "reports" DROP COLUMN "headReviewAt", DROP COLUMN "headReviewReason"`,
    );
    await q.query(`ALTER TABLE "reports" ADD "officerNotes" text`);
    await q.query(`
      UPDATE "reports" r SET "officerNotes" = n."body"
        FROM (SELECT "reportId", string_agg("body", E'\\n\\n' ORDER BY "createdAt") AS "body"
                FROM "internal_notes" WHERE "reportId" IS NOT NULL GROUP BY "reportId") n
       WHERE n."reportId" = r."id"`);
    await q.query(`DROP TABLE "internal_notes"`);
  }
}
