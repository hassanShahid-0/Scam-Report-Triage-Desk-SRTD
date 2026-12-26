# Version 2, Phase 1: project foundation

> Written for Phase 1. Menus, some component names, test numbers and the demo Super Admin changed in [Phase 5](PHASE5_FINAL.md).

Version 1 (commit `d7845b9`) is extended, not rebuilt. Sections 1 to 3 were written before any code was changed: they
compare Version 1 with the Phase 1 requirements and list what will be built. Sections 4 to 8 describe the result, how to
upgrade and run it, and what was tested.

> Since [Phase 3](PHASE3_INVESTIGATION.md), an officer no longer sees every report of the department, only assigned reports and
> reports in cases they lead. Since [Phase 4](PHASE4_MANAGEMENT.md), the page **To assign** is called **Unassigned reports**. A
> Version 1 database can be upgraded to the newest version directly with the commands in section 6.

## 1. Gap analysis

| Area | Version 1 | Phase 1 needs | Gap |
|---|---|---|---|
| Roles | `REPORTER`, `OFFICER` | + `HEAD`, `ADMIN` | Extend the enum, the guards and the screens |
| Creating staff | Officers only through the demo seed | Heads create officers, the Super Admin creates heads, a secure script creates the Super Admin | New APIs, new script |
| Departments | None: every officer sees every record | `departments`, `department_memberships` (many-to-many) | New tables, API, access rules |
| Assignments | A case has an officer, a report does not | `report_assignments`, `reports.assignedOfficerId`, `assignedAt` | New table, columns, API |
| Status history | Can only be read back from the audit log | `report_status_history`, `case_status_history` | New tables, filled from the audit log |
| Reports | No department, level or resolved time | `departmentId`, `matchLevel`, `resolvedAt` | New columns, backfill |
| Cases | No department or end dates | `departmentId`, `resolvedAt`, `closedAt` | New columns, backfill |
| Audit | Append-only, allow-listed fields | Every entry inside the business transaction | Register and logout are not audited; profile and password entries are written outside the transaction |
| Public routes | Register, login, health, **and Swagger** | Register, login, health only | Swagger off in production by default |
| Login | Generic error message | No account discovery | Unknown emails answer faster than wrong passwords |
| JWT secret | Minimum 8 characters | Strong secret | At least 32 characters in production |
| e2e tests | Write into the developer's own database | Repeatable, safe tests | Use a separate test database |

**Already complete, kept as it is:** 60-minute JWT, bcrypt with 10+ rounds, `tokenVersion` logout, `JwtAuthGuard`,
`RolesGuard`, `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`, `transform`), exception filter, request logging,
response interceptor, pagination, rate limits, helmet, CORS allow-list, environment validation, parameterised SQL, UUID
keys, sequence-based reference numbers, `amountLost >= 0`, migrations with `synchronize: false`, and the password policy
(8+ characters, one letter, one digit).

## 2. Plan

1. **Database:** one migration adds the tables and columns, then fills them for existing records. Nothing is dropped, and
   it can be reverted.
2. **Security:** four roles, a global `DepartmentScopeGuard`, and a second check inside the services on the locked row.
3. **APIs:** departments, members, staff accounts, report assignment. Existing routes keep their paths and responses; new
   fields are only added.
4. **Audit:** `AuditService.record()` only works inside a transaction, and each entry stores its department.
5. **Frontend:** role-aware navigation, department screens, user administration, an assignment panel on reports.
6. **Tests:** unit tests, e2e tests on a separate database (including a Version 1 to Version 2 migration test), Postman.

## 3. Design decisions

| Decision | Reason |
|---|---|
| Existing officers, reports and cases move into a default department, **General Fraud Desk** | Version 1 officers keep exactly the access they had |
| A new report goes to the department of its scam type, otherwise to the default department | Officers only see their own departments, so a report without a department would be invisible |
| A HEAD creates officers only in departments they head. Only an ADMIN creates heads | Stated in the requirements |
| An ADMIN reads everything and manages departments, users and assignments, but does not work on cases | Separation of duties: the person who controls accounts does not also decide investigations |
| A report and its case always belong to the same department | Otherwise linking would leak records across departments |
| Matches from another department show only the reference number, department, score and shared details | Officers learn that a link exists without reading the other department's report |

## 4. Major file changes

**Backend (`backend/src`)**

| Files | What they do |
|---|---|
| `database/migrations/1798020000000-DepartmentsAndRoles.ts` | The one new migration: roles, five tables, new columns, constraints and indexes, and the values for existing records |
| `departments/` | Departments and members: entities, API, rules (a department with open work cannot be switched off, a member with open work cannot be removed) |
| `users/` | Staff accounts: heads create officers, the Super Admin creates heads and disables or enables accounts |
| `reports/report-assignments.*`, `reports/entities/report-assignment.entity.ts` | Assign, reassign with a reason, move to another department, history |
| `history/status-history.service.ts` and two `*-status-history.entity.ts` | One row for each status change of a report or case |
| `common/guards/department-scope.guard.ts`, `common/department-scope.ts`, `common/decorators/department-scoped.decorator.ts` | Department access, before the handler runs and again on the locked row |
| `common/roles.ts`, `common/enums/index.ts` | The four roles and the groups STAFF (officer, head, admin), DEPARTMENT (officer, head) and MANAGER (head, admin) |
| `common/security/password.service.ts`, `common/validators/password-policy.ts` | Hashing and the password rule in one place, used by registration, staff accounts and the admin script |
| `auth/auth.service.ts` | Same answer time for unknown emails and wrong passwords; registration, logout and profile changes are audited in their transaction |
| `audit/audit.service.ts`, `audit/mask-text.ts` | Refuses to write outside a transaction, stores the department, masks account and phone numbers in free text |
| `config/env.validation.ts`, `app.setup.ts` | Strong `JWT_SECRET` and no Swagger in production |
| `database/seeds/seed-admin.ts`, `seed-staff.ts` | Super Admin script; demo departments, heads and officers |

`reports.service.ts`, `cases.service.ts`, `matching.service.ts` and `dashboard.service.ts` keep their logic and are now limited
to the user's departments.

**Frontend (`frontend/src`)**

| Files | What they do |
|---|---|
| `pages/DepartmentsPage.jsx`, `DepartmentDetailsPage.jsx`, `UsersPage.jsx` | New screens (15 routes instead of 12) |
| `components/AssignmentPanel.jsx` | Assign, reassign, move and history on the report page |
| `components/StaffFormModal.jsx`, `DepartmentFormModal.jsx`, `DepartmentFilter.jsx`, `HandledBy.jsx`, `hooks/useDepartments.js` | Reusable parts of these screens |
| `context/AuthContext.jsx`, `components/RoleRoute.jsx`, `Navbar.jsx` | Role checks for four roles (the API checks again) |

**Everything else:** Postman tests T17-T24, e2e tests on their own database (`backend/test`), CI, Docker, setup scripts, the ER
diagram and `schema.sql`. No npm package was added.

## 5. Rules worth knowing

- **A record that changes department** is closed for the old department at once. Its officer is released, because an
  officer must belong to the department of the report. A report that is part of a case cannot be moved.
- **One open assignment per report** is guaranteed by the database (partial unique index), also when two heads click at the
  same time.
- **"Unassigned"** means the same everywhere: no officer yet, and the status is SUBMITTED or UNDER_REVIEW.
- **Disabling an account** works immediately: the next request with its token gets 401. Records stay with the account until
  a head reassigns them. Removing somebody from a department needs their open work to be handed over first.
- **`AUTOMATIC` assignment** exists in the database and the API. It is used since [Phase 2](PHASE2_REPORT_MANAGEMENT.md).
- **Existing Version 1 columns** `users.tokenVersion`, `users.isActive` and the reference number sequences are used as they were.

## 6. Upgrading a Version 1 database

In PowerShell, in the project folder. Stop the app first.

```powershell
# 1. Backup (asks for DB_PASSWORD from backend/.env; adjust the PostgreSQL version in the path)
& "C:\Program Files\PostgreSQL\19\bin\pg_dump.exe" -h localhost -U srtd -d srtd -F c -f "$HOME\srtd-v1.dump"

# 2. New tables, columns and roles; existing records are kept and filled in
npm --prefix backend run migration:run

# 3. Your Super Admin (asks for name, email and password)
npm run seed:admin

# Optional: the demo departments, heads and officers that are missing. Existing accounts and records are not changed.
npm --prefix backend run seed
```

What happens to existing records:

- Officers, reports, cases and activity log entries join **General Fraud Desk**. Reports that still need a decision wait in
  **To assign** until a head or the Super Admin gives them to an officer.
- `matchLevel` is calculated from `matchScore`. Status history, `resolvedAt` and `closedAt` are read back from the activity log.
- The migration runs in one transaction. If a step fails, the database stays on Version 1.

To go back, use `npm --prefix backend run migration:revert` together with the Version 1 code. All Version 1 records are kept;
departments, assignments and status history are lost, and heads and admins become disabled officer accounts.

## 7. Running and testing it

```powershell
npm run db:create          # once: user srtd, databases srtd and srtd_test (asks for the postgres password)
npm run setup              # packages, migrations, demo data
npm run seed:admin         # your Super Admin
npm run dev                # API on http://localhost:3000/api, web app on http://localhost:5173

npm run check              # lint, unit tests, frontend build
npm run test:e2e           # end-to-end tests in srtd_test, never in your own database

# Postman collection from the terminal, with the app running
npx newman@6 run postman/SRTD.postman_collection.json -e postman/SRTD.local.postman_environment.json
```

## 8. Test results

| Check | Result |
|---|---|
| Unit tests | 97 of 97 passed |
| End-to-end tests on a real database | 150 of 150 passed: login and logout 21, roles and departments 63, staff accounts 20, reports and assignment 16, validation 16, activity log 7, migration 7 |
| Postman collection, development mode | 80 requests, 147 assertions, none failed |
| Postman collection, production mode, started by `docker-entrypoint.sh` on an empty database | 80 requests, 147 assertions, none failed |
| Unchanged Version 1 collection against Version 2 | 91 of 91 assertions passed |
| Migration of Version 1 data (demo data and a copy of the development database) | Every row and column identical after migrating and after reverting; entities and schema match |
| PostgreSQL 16 (development used version 19) | All migrations and the 257 different SQL statements of the end-to-end tests accepted by version 16.4 |
| Lint, formatting, type check, both builds | No errors |
| Web app | Every role's screens used in a browser, at phone and desktop width |

**Not run:** the Docker images themselves and the GitHub Actions workflow. The Compose file is valid and the start script was
tested without a container.

**Version 1 problems found and fixed on the way:** confirmation dialogs moved the cursor to *Cancel* while typing; the
dashboard was wider than the screen on phones; an evidence file refused by the server disappeared without a message;
Postman test T08 stopped with a script error.
