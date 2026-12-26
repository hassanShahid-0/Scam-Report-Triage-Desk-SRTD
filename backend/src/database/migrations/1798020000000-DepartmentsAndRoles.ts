import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Version 2, Phase 1: four roles, departments, report assignments and status history.
 *
 * Nothing from Version 1 is dropped. New columns are filled for existing records:
 *  - officers, reports, cases and audit entries join a default department, so every
 *    Version 1 officer keeps exactly the access they had;
 *  - matchLevel is worked out from matchScore;
 *  - status history, resolvedAt and closedAt are read back from the audit log.
 *
 * TypeORM runs this in one transaction: if any step fails, the database stays on Version 1.
 */
export class DepartmentsAndRoles1798020000000 implements MigrationInterface {
  name = 'DepartmentsAndRoles1798020000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await this.extendRoles(queryRunner);
    await this.createTables(queryRunner);
    await this.addColumns(queryRunner);

    const departmentId = await this.createDefaultDepartment(queryRunner);
    await this.fillDepartments(queryRunner, departmentId);
    await this.fillStatusHistory(queryRunner);

    await this.addConstraints(queryRunner);
    await this.addIndexes(queryRunner);
    await this.hardenAuditTrigger(queryRunner);
  }

  // ------------------------------------------------------------------ schema
  /**
   * The type is replaced instead of extended with ALTER TYPE ... ADD VALUE, because PostgreSQL
   * does not allow a new enum value to be used in the transaction that added it.
   */
  private async extendRoles(q: QueryRunner): Promise<void> {
    await this.replaceRoleType(q, ['REPORTER', 'OFFICER', 'HEAD', 'ADMIN'], `"role"::text`);
  }

  private async replaceRoleType(q: QueryRunner, values: string[], using: string): Promise<void> {
    await q.query(`ALTER TYPE "public"."user_role_enum" RENAME TO "user_role_enum_old"`);
    await q.query(
      `CREATE TYPE "public"."user_role_enum" AS ENUM(${values.map((v) => `'${v}'`).join(', ')})`,
    );
    await q.query(`ALTER TABLE "users" ALTER COLUMN "role" DROP DEFAULT`);
    await q.query(
      `ALTER TABLE "users" ALTER COLUMN "role" TYPE "public"."user_role_enum"
         USING (${using})::"public"."user_role_enum"`,
    );
    await q.query(`ALTER TABLE "users" ALTER COLUMN "role" SET DEFAULT 'REPORTER'`);
    await q.query(`DROP TYPE "public"."user_role_enum_old"`);
  }

  private async createTables(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TYPE "public"."membership_role_enum" AS ENUM('OFFICER', 'HEAD')`);
    await q.query(
      `CREATE TYPE "public"."assignment_type_enum" AS ENUM('AUTOMATIC', 'MANUAL', 'REASSIGNMENT')`,
    );
    await q.query(`CREATE TYPE "public"."match_level_enum" AS ENUM('HIGH', 'MEDIUM', 'NONE')`);

    await q.query(`
      CREATE TABLE "departments" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "name" character varying(100) NOT NULL,
        "description" text,
        "isActive" boolean NOT NULL DEFAULT true,
        "isDefault" boolean NOT NULL DEFAULT false,
        CONSTRAINT "PK_839517a681a86bb84cbcc6a1e9d" PRIMARY KEY ("id")
      )`);
    await q.query(`
      CREATE TABLE "department_memberships" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "userId" uuid NOT NULL,
        "departmentId" uuid NOT NULL,
        "membershipRole" "public"."membership_role_enum" NOT NULL,
        "isActive" boolean NOT NULL DEFAULT true,
        CONSTRAINT "UQ_department_memberships_user_department" UNIQUE ("userId", "departmentId"),
        CONSTRAINT "PK_6d48f9fc83ce3fccdfb04c1b5de" PRIMARY KEY ("id")
      )`);
    await q.query(`
      CREATE TABLE "report_assignments" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "reportId" uuid NOT NULL,
        "assignedOfficerId" uuid NOT NULL,
        "departmentId" uuid NOT NULL,
        "assignedById" uuid,
        "assignmentType" "public"."assignment_type_enum" NOT NULL,
        "assignmentReason" text,
        "assignedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT clock_timestamp(),
        "endedAt" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "CHK_report_assignments_period" CHECK ("endedAt" IS NULL OR "endedAt" >= "assignedAt"),
        CONSTRAINT "PK_c4b7c8c7584df72048dd794ddbe" PRIMARY KEY ("id")
      )`);
    await q.query(`
      CREATE TABLE "report_status_history" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "reportId" uuid NOT NULL,
        "previousStatus" "public"."report_status_enum",
        "newStatus" "public"."report_status_enum" NOT NULL,
        "changedById" uuid,
        "reason" text,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT clock_timestamp(),
        CONSTRAINT "PK_e9ad2befdc991a63bc35bfe0390" PRIMARY KEY ("id")
      )`);
    await q.query(`
      CREATE TABLE "case_status_history" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "caseId" uuid NOT NULL,
        "previousStatus" "public"."case_status_enum",
        "newStatus" "public"."case_status_enum" NOT NULL,
        "changedById" uuid,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT clock_timestamp(),
        CONSTRAINT "PK_c24330886e348483361ab1edf3a" PRIMARY KEY ("id")
      )`);
  }

  /** departmentId starts nullable here; addConstraints() makes it NOT NULL once it is filled. */
  private async addColumns(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE "reports"
        ADD "departmentId" uuid,
        ADD "assignedOfficerId" uuid,
        ADD "assignedAt" TIMESTAMP WITH TIME ZONE,
        ADD "resolvedAt" TIMESTAMP WITH TIME ZONE,
        ADD "matchLevel" "public"."match_level_enum" NOT NULL DEFAULT 'NONE'`);
    await q.query(`
      ALTER TABLE "cases"
        ADD "departmentId" uuid,
        ADD "resolvedAt" TIMESTAMP WITH TIME ZONE,
        ADD "closedAt" TIMESTAMP WITH TIME ZONE`);
    await q.query(`ALTER TABLE "scam_types" ADD "departmentId" uuid`);
  }

  // ------------------------------------------------------------------ existing data
  private async createDefaultDepartment(q: QueryRunner): Promise<string> {
    const [{ id }] = await q.query(`
      INSERT INTO "departments" ("name", "description", "isDefault")
      VALUES ('General Fraud Desk',
              'Default department. Receives every report whose scam type has no department of its own.',
              true)
      RETURNING "id"`);
    return id;
  }

  private async fillDepartments(q: QueryRunner, departmentId: string): Promise<void> {
    await q.query(
      `INSERT INTO "department_memberships" ("userId", "departmentId", "membershipRole")
       SELECT "id", $1, 'OFFICER' FROM "users" WHERE "role" = 'OFFICER'`,
      [departmentId],
    );
    await q.query(
      `UPDATE "reports"
          SET "departmentId" = $1,
              "matchLevel" = (CASE WHEN "matchScore" >= 50 THEN 'HIGH'
                                   WHEN "matchScore" >= 20 THEN 'MEDIUM'
                                   ELSE 'NONE' END)::"public"."match_level_enum"`,
      [departmentId],
    );
    await q.query(`UPDATE "cases" SET "departmentId" = $1`, [departmentId]);

    // audit_logs is append-only (UPDATE is rejected by a trigger). A column added with a constant
    // default gives the existing rows that value without updating any of them.
    await q.query(`ALTER TABLE "audit_logs" ADD "departmentId" uuid DEFAULT '${departmentId}'`);
    await q.query(`ALTER TABLE "audit_logs" ALTER COLUMN "departmentId" DROP DEFAULT`);
  }

  /** Version 1 wrote every status change to audit_logs as changes.status = { old, new }. */
  private async fillStatusHistory(q: QueryRunner): Promise<void> {
    const fromAudit = (entityType: string, enumName: string, extra = '') => `
       FROM "audit_logs" a
       JOIN "${entityType === 'Report' ? 'reports' : 'cases'}" e ON e."id" = a."entityId"
      CROSS JOIN LATERAL (
            SELECT a."changes"->'status'->>'old' AS old_status,
                   a."changes"->'status'->>'new' AS new_status) s
      WHERE a."entityType" = '${entityType}'
        AND a."action" IN ('CREATE', 'UPDATE')
        AND s.new_status = ANY (enum_range(NULL::"public"."${enumName}")::text[])
        AND s.old_status IS DISTINCT FROM s.new_status ${extra}`;
    const cast = (column: string, enumName: string) =>
      `CASE WHEN ${column} = ANY (enum_range(NULL::"public"."${enumName}")::text[])
            THEN ${column}::"public"."${enumName}" END`;

    await q.query(`
      INSERT INTO "report_status_history"
             ("reportId", "previousStatus", "newStatus", "changedById", "reason", "createdAt")
      SELECT e."id", ${cast('s.old_status', 'report_status_enum')},
             ${cast('s.new_status', 'report_status_enum')},
             a."actorId", a."changes"->'statusReason'->>'new', a."createdAt"
      ${fromAudit('Report', 'report_status_enum')}`);
    await q.query(`
      INSERT INTO "case_status_history" ("caseId", "previousStatus", "newStatus", "changedById", "createdAt")
      SELECT e."id", ${cast('s.old_status', 'case_status_enum')},
             ${cast('s.new_status', 'case_status_enum')}, a."actorId", a."createdAt"
      ${fromAudit('Case', 'case_status_enum')}`);

    // Safety net: a record whose audit trail is missing or ends in another status gets one more
    // row, so the newest history row always equals the current status.
    await q.query(`
      INSERT INTO "report_status_history" ("reportId", "previousStatus", "newStatus", "reason", "createdAt")
      SELECT r."id", h."newStatus", r."status", 'Recorded during the Version 2 upgrade',
             GREATEST(r."updatedAt", h."createdAt")
        FROM "reports" r
        LEFT JOIN LATERAL (SELECT "newStatus", "createdAt" FROM "report_status_history"
                            WHERE "reportId" = r."id" ORDER BY "createdAt" DESC LIMIT 1) h ON true
       WHERE h."newStatus" IS DISTINCT FROM r."status"`);
    await q.query(`
      INSERT INTO "case_status_history" ("caseId", "previousStatus", "newStatus", "createdAt")
      SELECT c."id", h."newStatus", c."status", GREATEST(c."updatedAt", h."createdAt")
        FROM "cases" c
        LEFT JOIN LATERAL (SELECT "newStatus", "createdAt" FROM "case_status_history"
                            WHERE "caseId" = c."id" ORDER BY "createdAt" DESC LIMIT 1) h ON true
       WHERE h."newStatus" IS DISTINCT FROM c."status"`);

    await q.query(`
      UPDATE "reports" r
         SET "resolvedAt" = (SELECT max(h."createdAt") FROM "report_status_history" h
                              WHERE h."reportId" = r."id" AND h."newStatus" = r."status")
       WHERE r."status" IN ('CLOSED', 'REJECTED')`);
    await q.query(`
      UPDATE "cases" c
         SET "resolvedAt" = (SELECT max(h."createdAt") FROM "case_status_history" h
                              WHERE h."caseId" = c."id" AND h."newStatus" = 'RESOLVED'),
             "closedAt" = (SELECT max(h."createdAt") FROM "case_status_history" h
                            WHERE h."caseId" = c."id" AND h."newStatus" = 'CLOSED')
       WHERE c."status" IN ('RESOLVED', 'CLOSED')`);
  }

  // ------------------------------------------------------------------ constraints and indexes
  private async addConstraints(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "reports" ALTER COLUMN "departmentId" SET NOT NULL`);
    await q.query(`ALTER TABLE "cases" ALTER COLUMN "departmentId" SET NOT NULL`);
    await q.query(`
      ALTER TABLE "reports" ADD CONSTRAINT "CHK_reports_assignment"
        CHECK (("assignedOfficerId" IS NULL) = ("assignedAt" IS NULL))`);

    for (const [table, name, column, target, onDelete] of FOREIGN_KEYS) {
      await q.query(`
        ALTER TABLE "${table}" ADD CONSTRAINT "${name}" FOREIGN KEY ("${column}")
          REFERENCES "${target}"("id") ON DELETE ${onDelete} ON UPDATE NO ACTION`);
    }
  }

  private async addIndexes(q: QueryRunner): Promise<void> {
    await q.query(`CREATE UNIQUE INDEX "UQ_departments_name" ON "departments" ("name")`);
    await q.query(
      `CREATE UNIQUE INDEX "UQ_departments_default" ON "departments" ("isDefault") WHERE "isDefault"`,
    );
    await q.query(
      `CREATE UNIQUE INDEX "UQ_report_assignments_active" ON "report_assignments" ("reportId") WHERE "endedAt" IS NULL`,
    );
    for (const [name, table, columns] of INDEXES) {
      await q.query(
        `CREATE INDEX "${name}" ON "${table}" (${columns.map((c) => `"${c}"`).join(', ')})`,
      );
    }
  }

  /**
   * Version 1 allowed the "actorId -> NULL" update without comparing actorRole. Comparing the
   * whole row closes that gap and also covers the new departmentId column.
   */
  private async hardenAuditTrigger(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE OR REPLACE FUNCTION audit_logs_append_only() RETURNS trigger AS $$
      BEGIN
        IF TG_OP = 'UPDATE'
           AND NEW."actorId" IS NULL AND OLD."actorId" IS NOT NULL
           AND (to_jsonb(NEW) - 'actorId') = (to_jsonb(OLD) - 'actorId') THEN
          RETURN NEW;
        END IF;
        RAISE EXCEPTION 'audit_logs is append-only (% is not allowed)', TG_OP;
      END;
      $$ LANGUAGE plpgsql`);
  }

  // ------------------------------------------------------------------ revert
  /**
   * Back to Version 1. Reports, cases, users and audit entries are kept; only the Version 2 tables
   * and columns go. HEAD and ADMIN do not exist in Version 1, so those accounts stay as
   * DEACTIVATED officers: reverting must never give anybody access they did not have.
   */
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION audit_logs_append_only() RETURNS trigger AS $$
      BEGIN
        IF TG_OP = 'UPDATE'
           AND NEW."actorId" IS NULL AND OLD."actorId" IS NOT NULL
           AND NEW."action" = OLD."action" AND NEW."entityType" = OLD."entityType"
           AND NEW."entityId" = OLD."entityId" AND NEW."summary" = OLD."summary"
           AND NEW."changes" IS NOT DISTINCT FROM OLD."changes"
           AND NEW."createdAt" = OLD."createdAt" THEN
          RETURN NEW;
        END IF;
        RAISE EXCEPTION 'audit_logs is append-only (% is not allowed)', TG_OP;
      END;
      $$ LANGUAGE plpgsql`);

    // Dropping a column or table also drops its indexes, checks and foreign keys.
    await queryRunner.query(`ALTER TABLE "audit_logs" DROP COLUMN "departmentId"`);
    await queryRunner.query(`ALTER TABLE "scam_types" DROP COLUMN "departmentId"`);
    await queryRunner.query(`
      ALTER TABLE "cases" DROP COLUMN "departmentId", DROP COLUMN "resolvedAt", DROP COLUMN "closedAt"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_cases_assigned_officer_id"`);
    await queryRunner.query(`
      ALTER TABLE "reports"
        DROP COLUMN "departmentId", DROP COLUMN "assignedOfficerId", DROP COLUMN "assignedAt",
        DROP COLUMN "resolvedAt", DROP COLUMN "matchLevel"`);
    await queryRunner.query(`DROP TABLE "case_status_history"`);
    await queryRunner.query(`DROP TABLE "report_status_history"`);
    await queryRunner.query(`DROP TABLE "report_assignments"`);
    await queryRunner.query(`DROP TABLE "department_memberships"`);
    await queryRunner.query(`DROP TABLE "departments"`);
    await queryRunner.query(`DROP TYPE "public"."match_level_enum"`);
    await queryRunner.query(`DROP TYPE "public"."assignment_type_enum"`);
    await queryRunner.query(`DROP TYPE "public"."membership_role_enum"`);

    await queryRunner.query(`
      UPDATE "users" SET "isActive" = false, "tokenVersion" = "tokenVersion" + 1
       WHERE "role" IN ('HEAD', 'ADMIN')`);
    await queryRunner.query(`DROP INDEX "public"."IDX_users_role"`);
    await this.replaceRoleType(
      queryRunner,
      ['REPORTER', 'OFFICER'],
      `CASE WHEN "role"::text IN ('HEAD', 'ADMIN') THEN 'OFFICER' ELSE "role"::text END`,
    );
  }
}

/** [table, constraint name, column, referenced table, ON DELETE]. Names follow TypeORM's convention. */
const FOREIGN_KEYS: [string, string, string, string, 'RESTRICT' | 'CASCADE'][] = [
  ['audit_logs', 'FK_9447428828c702bc4896259ed00', 'departmentId', 'departments', 'RESTRICT'],
  ['case_status_history', 'FK_1ac0f4518c04bb24c7603ab64d4', 'caseId', 'cases', 'CASCADE'],
  ['case_status_history', 'FK_0611326bfec5009fc5110ca44a7', 'changedById', 'users', 'RESTRICT'],
  ['cases', 'FK_0d1c615bbc30ed0e0e5dadc3eb9', 'departmentId', 'departments', 'RESTRICT'],
  ['department_memberships', 'FK_3fd98b2cebe8f1e9405f5368571', 'userId', 'users', 'CASCADE'],
  [
    'department_memberships',
    'FK_8f71c810b66c1a1455c391bf802',
    'departmentId',
    'departments',
    'RESTRICT',
  ],
  ['report_assignments', 'FK_229a77b083e3c81599e6077f9a4', 'reportId', 'reports', 'CASCADE'],
  [
    'report_assignments',
    'FK_2d9c3dfa913c167e06e003698c2',
    'assignedOfficerId',
    'users',
    'RESTRICT',
  ],
  [
    'report_assignments',
    'FK_afc84f03f44e79300e3612784e3',
    'departmentId',
    'departments',
    'RESTRICT',
  ],
  ['report_assignments', 'FK_d53fdfefae83f86a7e830c06d37', 'assignedById', 'users', 'RESTRICT'],
  ['report_status_history', 'FK_e8935eeddc85478a185ae255c27', 'reportId', 'reports', 'CASCADE'],
  ['report_status_history', 'FK_0dba42eeacad2b86c99fd7ce78d', 'changedById', 'users', 'RESTRICT'],
  ['reports', 'FK_c968136539d00a79a03b9a49f2d', 'departmentId', 'departments', 'RESTRICT'],
  ['reports', 'FK_3aa1410a5971a51d0cfdb00544b', 'assignedOfficerId', 'users', 'RESTRICT'],
  ['scam_types', 'FK_75b2f46f6cedddfb401959cb5b2', 'departmentId', 'departments', 'RESTRICT'],
];

const INDEXES: [string, string, string[]][] = [
  ['IDX_users_role', 'users', ['role']],
  ['IDX_department_memberships_department_id', 'department_memberships', ['departmentId']],
  ['IDX_reports_department_status', 'reports', ['departmentId', 'status']],
  ['IDX_reports_assigned_officer_id', 'reports', ['assignedOfficerId']],
  ['IDX_cases_department_status', 'cases', ['departmentId', 'status']],
  ['IDX_cases_assigned_officer_id', 'cases', ['assignedOfficerId']],
  ['IDX_report_assignments_officer_id', 'report_assignments', ['assignedOfficerId']],
  ['IDX_report_assignments_report', 'report_assignments', ['reportId', 'assignedAt']],
  ['IDX_report_status_history_report', 'report_status_history', ['reportId', 'createdAt']],
  ['IDX_case_status_history_case', 'case_status_history', ['caseId', 'createdAt']],
  ['IDX_audit_logs_department', 'audit_logs', ['departmentId', 'createdAt']],
];
