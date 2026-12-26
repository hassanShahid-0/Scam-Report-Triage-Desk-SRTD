import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Version 2, Phase 4: management and analytics.
 *
 *  - audit_logs.departmentId keeps the id but is no longer a foreign key, like entityId. Otherwise a
 *    department that was created by mistake could never be deleted: its own "created" entry refers to
 *    it, and the log cannot be changed.
 *  - Indexes for the statistics by date.
 */
export class ManagementAndAnalytics1798300000000 implements MigrationInterface {
  name = 'ManagementAndAnalytics1798300000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "audit_logs" DROP CONSTRAINT "FK_9447428828c702bc4896259ed00"`);
    await q.query(`CREATE INDEX "IDX_reports_resolved_at" ON "reports" ("resolvedAt")`);
    await q.query(`CREATE INDEX "IDX_cases_created_at" ON "cases" ("createdAt")`);
    await q.query(`CREATE INDEX "IDX_cases_resolved_at" ON "cases" ("resolvedAt")`);
  }

  /** The foreign key needs existing departments, so entries about a deleted one lose its id. */
  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP INDEX "public"."IDX_cases_resolved_at"`);
    await q.query(`DROP INDEX "public"."IDX_cases_created_at"`);
    await q.query(`DROP INDEX "public"."IDX_reports_resolved_at"`);
    await q.query(`ALTER TABLE "audit_logs" DISABLE TRIGGER "trg_audit_logs_append_only"`);
    await q.query(`
      UPDATE "audit_logs" a SET "departmentId" = NULL
       WHERE a."departmentId" IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM "departments" d WHERE d."id" = a."departmentId")`);
    await q.query(`ALTER TABLE "audit_logs" ENABLE TRIGGER "trg_audit_logs_append_only"`);
    await q.query(`
      ALTER TABLE "audit_logs" ADD CONSTRAINT "FK_9447428828c702bc4896259ed00"
        FOREIGN KEY ("departmentId") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
  }
}
