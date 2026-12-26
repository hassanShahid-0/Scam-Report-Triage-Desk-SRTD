import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Version 2, Phase 2: the OTHER department and the data that automatic assignment needs.
 *
 *  - departments.isOther marks the one department for "I do not know who handles this". Its reports
 *    are never assigned automatically; department heads and admins route them.
 *  - reports.staffRouted is true once a head or admin has chosen the department or the officer. From
 *    then on the reporter can no longer change the department.
 *  - reports.escalatedAt / escalationReason: a head handed the decision to an admin.
 *
 * No existing value is changed. Reports that are waiting without an officer stay that way.
 */
export class OtherDepartmentAndRouting1798120000000 implements MigrationInterface {
  name = 'OtherDepartmentAndRouting1798120000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "departments" ADD "isOther" boolean NOT NULL DEFAULT false`);
    await q.query(`
      ALTER TABLE "departments" ADD CONSTRAINT "CHK_departments_default_or_other"
        CHECK (NOT ("isDefault" AND "isOther"))`);
    await q.query(
      `CREATE UNIQUE INDEX "UQ_departments_other" ON "departments" ("isOther") WHERE "isOther"`,
    );
    // The row can already exist when this migration was reverted while reports still used it.
    await q.query(`
      INSERT INTO "departments" ("name", "description", "isOther")
      VALUES ('Other / Not sure',
              'For reports that fit no department. A department head reads each one and sends it to the right team.',
              true)
      ON CONFLICT ("name") DO UPDATE SET "isOther" = true, "isActive" = true`);

    await q.query(`
      ALTER TABLE "reports"
        ADD "staffRouted" boolean NOT NULL DEFAULT false,
        ADD "escalatedAt" TIMESTAMP WITH TIME ZONE,
        ADD "escalationReason" text`);
    await q.query(`
      ALTER TABLE "reports" ADD CONSTRAINT "CHK_reports_escalation"
        CHECK (("escalatedAt" IS NULL) = ("escalationReason" IS NULL))`);
    // Until now every assignment was made by a person, and every move is in the audit log.
    await q.query(`
      UPDATE "reports" r SET "staffRouted" = true
       WHERE r."assignedOfficerId" IS NOT NULL
          OR EXISTS (SELECT 1 FROM "audit_logs" a
                      WHERE a."entityType" = 'Report' AND a."entityId" = r."id" AND a."action" = 'UPDATE'
                        AND a."changes" ? 'departmentId' AND NOT a."changes" ? 'scamTypeId')`);
  }

  /** The OTHER department stays as a normal department when records still refer to it. */
  public async down(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE "reports"
        DROP COLUMN "staffRouted", DROP COLUMN "escalatedAt", DROP COLUMN "escalationReason"`);
    const unused = ['reports', 'cases', 'scam_types', 'audit_logs', 'report_assignments']
      .concat('department_memberships')
      .map((t) => `NOT EXISTS (SELECT 1 FROM "${t}" x WHERE x."departmentId" = d."id")`);
    await q.query(`DELETE FROM "departments" d WHERE d."isOther" AND ${unused.join(' AND ')}`);
    await q.query(`ALTER TABLE "departments" DROP COLUMN "isOther"`);
  }
}
