# Database

PostgreSQL 16 managed by **TypeORM migrations** (`synchronize` is always `false`).

| File | What it is |
|------|------------|
| `schema.sql` | `pg_dump --schema-only` of the migrated database (for reference and the submission ZIP) |
| `er-diagram.png` / `.svg` | Entity-relationship diagram (rendered from `er-diagram.mmd`) |
| `er-diagram.mmd` | Mermaid source of the ER diagram (renders on GitHub) |
| `../backend/src/database/migrations/` | The migrations that actually build the schema |
| `../backend/src/database/seeds/` | Seed script + synthetic seed data, and the Super Admin script |
| `../backend/.env.example` | Database and app settings (placeholders only) |

## Model: 14 entities + 1 join table

`users`, `scam_types`, `reports`, `indicators`, `evidence`, `cases`, `actions`, `audit_logs`, plus the join table
`report_indicators` (composite primary key `reportId, indicatorId`).

New in Version 2 (migration `1798020000000-DepartmentsAndRoles.ts`): `departments`, `department_memberships` (officers and
heads can belong to several departments), `report_assignments`, `report_status_history`, `case_status_history`.
Phase 2 (migration `1798120000000-OtherDepartmentAndRouting.ts`) adds `departments.isOther` with the department
"Other / Not sure", and `reports.staffRouted`, `escalatedAt` and `escalationReason`.
Phase 3 (migration `1798200000000-InvestigationAndIntelligence.ts`) adds `internal_notes` (it replaces the text column
`reports.officerNotes`), `reports.headReviewAt` and `headReviewReason`, and `indicators.riskLevel` (empty means automatic).
Phase 4 (migration `1798300000000-ManagementAndAnalytics.ts`) adds no table: three indexes for the charts, and the log keeps the id of
a deleted department, so `audit_logs.departmentId` is no longer a foreign key. Phase 5 changes nothing in the schema.

Constraints worth pointing out in the viva:

- **Unique:** `users.email`, `scam_types.name`, `departments.name`, `reports.referenceNo`, `cases.caseNumber`, `(indicators.type, indicators.normalizedValue)`, `(department_memberships.userId, departmentId)`.
- **Partial unique:** one open assignment per report (`report_assignments.reportId WHERE "endedAt" IS NULL`), one default department (`departments."isDefault" WHERE "isDefault"`), one OTHER department (`departments."isOther" WHERE "isOther"`).
- **Check:** `reports.amountLost >= 0`, `reports.matchScore BETWEEN 0 AND 100`, `reports.assignedAt` is set exactly when an officer is assigned, `report_assignments.endedAt >= assignedAt`, `reports.escalatedAt` and `escalationReason` are set together, so are `headReviewAt` and `headReviewReason`, a note belongs to a report or a case and never to both, a department is never default and OTHER at once.
- **Foreign keys:** every `departmentId` RESTRICT (except in `audit_logs`, where it has no foreign key: the log of a deleted department must stay), `reports.scamTypeId` RESTRICT, `reports.assignedOfficerId` RESTRICT, `evidence.reportId` CASCADE, assignments, status history and notes CASCADE with their report or case, `audit_logs.actorId` SET NULL, `reports.caseId` / `suggestedCaseId` SET NULL.
- **Indexes:** `reports(status)`, `reports(reporterId)`, `reports(scamTypeId)`, `reports(createdAt)`, `reports(resolvedAt)`, `reports(caseId)`, `reports(departmentId, status)`, `reports(assignedOfficerId)`, `cases(departmentId, status)`, `cases(assignedOfficerId)`, `cases(createdAt)`, `cases(resolvedAt)`, `report_assignments(reportId, assignedAt)`, `internal_notes(reportId, createdAt)`, `internal_notes(caseId, createdAt)`, `indicators(normalizedValue)`, `audit_logs(createdAt)`, `audit_logs(entityType, entityId)`, `audit_logs(departmentId, createdAt)`, `users(role)`.
- **Sequences:** `report_ref_seq` and `case_ref_seq` generate `SRD-2026-000123` and `CASE-2026-0042` safely under concurrency.
- **Append-only audit log:** a trigger (`trg_audit_logs_append_only`) rejects every `UPDATE`/`DELETE` on `audit_logs`.
- **Soft delete:** withdrawn reports keep their row with `deletedAt` set and disappear from lists, counts and matching.

## Commands (run inside `backend/`)

```bash
npm run migration:run      # apply migrations
npm run migration:show     # list applied / pending migrations
npm run migration:revert   # undo the last migration
npm run seed               # load synthetic demo data (existing accounts and records are never changed)
npm run seed:reset         # wipe all data, every account included, and reseed (refused in production)
npm run seed:admin         # create your own Super Admin (asks for name, email and password)
```

## Seed data (synthetic only)

1 Super Admin (not in production, and only when there is no other one), 9 departments (one is "Other / Not sure"), 4 heads, 7 officers, 5 reporters, 12 scam types, 63 reports (62 with an assigned
officer, 1 waiting in the queue of the heads), 43 indicators, 8 cases, 11 actions, 4 internal notes and 270 audit entries.
The reports are spread over about six months before the day of the seed, so the weekly and monthly charts have something to show.
They form ten clusters that share phone numbers, IBANs, wallets, URLs, emails or handles, written in different formats on
purpose (for example `0311-5550101`, `+92 311 5550101`, `0311 555 0101`) so normalisation and matching are visible straight
away. Phone numbers use the 555 block, IBANs contain `SYNT` and every domain ends in `.example`.

On a database that already has demo data, `npm run seed` only adds the departments and staff accounts that are missing.
