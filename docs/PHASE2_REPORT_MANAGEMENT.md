# Version 2, Phase 2: report management and automatic assignment

> Written for Phase 2. Menus, some component names, test numbers and the demo Super Admin changed in [Phase 5](PHASE5_FINAL.md).

Phase 2 builds on [Phase 1](PHASE1_FOUNDATION.md). Existing routes, records and screens are kept.

> Since [Phase 3](PHASE3_INVESTIGATION.md), officers only see reports assigned to them or in cases they lead. Since
> [Phase 4](PHASE4_MANAGEMENT.md), the page **To assign** is called **Unassigned reports**. For updating a database, follow
> section 7 of the Phase 4 document: it applies all phases at once.

## 1. What existed and what is new

| Requirement | Before Phase 2 | Added in Phase 2 |
|---|---|---|
| Reporter dashboard | Counts by status, latest updates | Total, open, under investigation, resolved, rejected; recent reports |
| Report form | Everything except the department | Department (required, suggested from the scam type), an empty scammer-detail row no longer blocks submitting |
| Edit and withdraw while SUBMITTED, soft delete | Complete | The department can be corrected too, until a head has decided |
| Validation, evidence, reference numbers, status rules | Complete | `null` for a required field is refused; the reason of a refused file is shown |
| Automatic assignment | Only the database field | Complete, with locking |
| OTHER department, queue, escalation | - | Complete |
| Timeline | Part of the report | Also `GET /api/reports/:id/timeline` |

## 2. How automatic assignment works

It runs on the server, inside the transaction that creates the report:

1. Take the department the reporter chose.
2. Lock its active officers (heads, former members and disabled accounts are not candidates).
3. Count the active reports of each officer, in all their departments.
4. Choose the lowest number. If equal: whoever has waited longest since the last assignment (never assigned comes first),
   then the smallest id.
5. Save the officer, the assignment history (`AUTOMATIC`) and the activity log entry (role `SYSTEM`).

| Counts as active | Does not count |
|---|---|
| SUBMITTED, UNDER_REVIEW, LINKED while the case is OPEN, INVESTIGATING or ESCALATED | CLOSED, REJECTED, withdrawn, LINKED to a RESOLVED or CLOSED case |

**Simultaneous reports:** the lock makes each submission wait until the previous one is saved, so it counts that report too.
Officers are always locked in the same order, which prevents deadlocks.

**Nobody available:** the report stays unassigned and waits in the head's queue (`GET /api/reports/unassigned`, page **To assign**).

## 3. The department "Other / Not sure"

- It is a normal row in `departments` with `isOther = true`. It has no members and cannot be switched off.
- Its reports are never assigned automatically. Every department head and the Super Admin see them in the queue.
- A head assigns such a report to an officer of a department **they head**. The report moves to that department.
- If none of their departments fits, the head **escalates** it with a reason. From then on only the Super Admin can route it.

## 4. Decisions

| Decision | Reason |
|---|---|
| Workload counts all departments of an officer | An officer in two departments would otherwise get twice the work |
| `departmentId` is optional in the API, but required in the form | Version 1 clients keep working: without it, the department of the scam type is used |
| After a head or admin has decided, the reporter cannot change the department (409) | The decision of the staff must not be undone from outside |
| A report that a head moves to another department waits for the head there | A person already looked at it, so a person decides. Automatic assignment is for new reports |
| Changing the scam type or department while SUBMITTED assigns again | The previous officer may not belong to the new department |
| Reporters see the department, never the officer or the reason of an assignment | Reporter privacy |

## 5. Major file changes

**Backend (`backend/src`)**

| Files | What they do |
|---|---|
| `database/migrations/1798120000000-OtherDepartmentAndRouting.ts` | OTHER department, `staffRouted`, `escalatedAt`, `escalationReason`; can be reverted |
| `reports/auto-assignment.service.ts`, `reports/officer-choice.ts` | Locking and counting; the choice itself as a pure, unit-tested function |
| `reports/reports.service.ts`, `reports.controller.ts` | Department choice, queue, timeline |
| `reports/report-assignments.*` | `PATCH assign`, `PATCH escalate`, routing from OTHER |
| `reports/report.mapper.ts` | What each role may see of a report |
| `departments/`, `common/department-scope.ts` | Rules for OTHER; department options for reporters without numbers or members |
| `dashboard/dashboard.service.ts` | Reporter statistics; number of reports to assign, escalated and assigned to me |
| `database/seeds/` | Demo reports are assigned; one waits in the OTHER queue |

**Frontend (`frontend/src`)**

| Files | What they do |
|---|---|
| `pages/ReportFormPage.jsx`, `utils/validation.js` | Department field, optional scammer details |
| `pages/DashboardPage.jsx`, `components/StatStrip.jsx` | Reporter statistics and recent reports |
| `pages/AssignmentQueuePage.jsx` | New page **To assign** for heads and the Super Admin |
| `components/RoutingDialog.jsx`, `AssignmentPanel.jsx` | One dialog for assigning, moving and escalating |
| `pages/ReportsListPage.jsx` | Filters "All open" and "Under investigation" |

No npm package was added.

## 6. Updating your database

Stop the app first. The commands are the same whether your database is on Version 1 or on Phase 1. In PowerShell, in the
project folder:

```powershell
# 1. Backup (asks for DB_PASSWORD from backend/.env; adjust the PostgreSQL version in the path)
& "C:\Program Files\PostgreSQL\19\bin\pg_dump.exe" -h localhost -U srtd -d srtd -F c -f "$HOME\srtd-before-phase2.dump"

# 2. Apply the new migrations
npm --prefix backend run migration:run
```

Existing reports are not assigned automatically; heads find the ones without an officer in **To assign**. To undo
Phase 2, undo the later phases first: `npm --prefix backend run migration:revert` takes back the newest migration each time. If
reports already use the OTHER department, the department itself is kept.

## 7. Testing it

```powershell
npm run check                                      # lint, unit tests, frontend build
npm run test:e2e                                   # all end-to-end tests, in srtd_test
npm --prefix backend run test:e2e -- assignment    # automatic assignment, OTHER queue, simultaneous reports
npm --prefix backend run test:e2e -- reporter      # form, editing, withdrawal, evidence, timeline, dashboard

# Postman collection, with the app running (npm run dev)
npx newman@6 run postman/SRTD.postman_collection.json -e postman/SRTD.local.postman_environment.json
```

By hand, with the demo accounts (password `Demo@1234`):

1. `reporter1`: submit the empty form (field errors), then a report for **Phishing and Website Fraud**.
2. `head1`: open that report. The **Assignment** panel shows the officer and "Lowest workload in the department".
3. `reporter1`: submit a report with **Other / Not sure**. `head1`: it is in **Unassigned reports** and in the
   **OTHER queue**. Assign or escalate it.
4. The assigned officer: **Newly assigned to me** on the dashboard. Start the investigation; `reporter1` can no longer edit or
   withdraw the report and sees the change on the timeline.

| Requirement | Tested in |
|---|---|
| Creation, invalid submissions, ownership, editing, withdrawal | `test/reporter.e2e-spec.ts`, `test/validation.e2e-spec.ts`, Postman T05, T06, T09, T25, T28 |
| Evidence uploads | `test/reporter.e2e-spec.ts` |
| Automatic assignment, equal workload | `test/assignment.e2e-spec.ts`, `src/reports/officer-choice.spec.ts`, Postman T21, T25 |
| OTHER queue and escalation | `test/assignment.e2e-spec.ts`, Postman T26, T27 |
| Simultaneous submissions | `test/assignment.e2e-spec.ts` |
| Status transitions | `test/reports.e2e-spec.ts`, `test/reporter.e2e-spec.ts`, Postman T28 |
| Audit logging | `test/audit.e2e-spec.ts`, `test/assignment.e2e-spec.ts`, Postman T23 |

## 8. Test results

| Check | Result |
|---|---|
| Unit tests | 103 of 103 passed |
| End-to-end tests on a real database | 198 of 198 passed: login 21, roles and departments 69, staff 20, reports 16, validation 16, activity log 7, migration 8, assignment 19, reporter 22 |
| The same assignment tests with the lock removed | 3 of 19 fail, so they do prove the locking |
| Postman collection | 105 requests, 183 assertions, none failed (without a Super Admin: 97 and 172) |
| Unchanged Version 1 collection | 91 of 91 assertions passed. Two of its scripts stop with a syntax error, a known fault of that old collection |
| Version 1 demo data through both migrations and back | Every row and column identical; entities and schema match |
| PostgreSQL 16 (development uses version 19) | Migrations work; 328 of 331 SQL statements of the tests accepted. The other 3 are TypeORM reading its own `migrations` table, which that check does not create |
| Lint, formatting, type check, builds | No errors |
| Web app in a browser | Reporter (also at phone width), officer, head and Super Admin: the flows of section 7, a refused file, withdrawal |

**Not run:** the Docker images and the GitHub Actions workflow.
