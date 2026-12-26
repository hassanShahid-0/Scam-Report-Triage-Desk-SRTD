# Version 2, Phase 4: department heads and Super Admin

> Written for Phase 4. Menus, some component names, test numbers and the demo Super Admin changed in [Phase 5](PHASE5_FINAL.md).

Phase 4 builds on [Phase 1](PHASE1_FOUNDATION.md), [Phase 2](PHASE2_REPORT_MANAGEMENT.md) and
[Phase 3](PHASE3_INVESTIGATION.md). Roles, departments, manual assignment, the queue and the activity log existed and are
extended, not rebuilt.

## 1. What existed and what is new

| Requirement | Before Phase 4 | Added in Phase 4 |
|---|---|---|
| Dashboard of heads and Super Admin | One shared page | Two pages: all numbers of the specification, reports per week and month, workload, what needs attention |
| Officers | Heads created them and removed them from a department | List with workload and results, a page per officer, edit name, email, password and departments, disable and enable |
| Department heads | The Super Admin created and disabled them | List, a page per head with the departments they are responsible for, edit, choose departments |
| Departments | Create, edit, deactivate, members | Officers, reports and workload of each one; delete one that was never used |
| OTHER queue | Part of the page "To assign" | Own page. The dialog shows the report, the departments and how busy each officer is |
| Reassigning | On the page of the report | Also in the list of open reports of an officer |
| Officer performance | - | Results per officer for any time, for heads, the Super Admin and the officer |
| Analytics | Two charts on the dashboard | Page with interactive charts for all 14 statistics of the specification, 8 filters, six API routes |
| Activity log (the "audit logs" of the specification) | Heads: entries of their departments | Also what other people changed in the accounts of their officers |

## 2. Who can do what

| | Reporter | Officer | Head | Super Admin |
|---|---|---|---|---|
| Submit reports, follow own reports | Yes | - | - | - |
| See reports | Own | Assigned to them, or in a case they lead | Own departments | All |
| Investigate reports, work on cases and actions | - | Yes | Own departments | Read only |
| Similar reports, scam intelligence | - | Yes | Yes | Yes |
| Create officers | - | - | For departments they head | - |
| Edit, disable and enable officers | - | - | If they head every department of the officer | All |
| Choose the departments of an officer | - | - | Among the departments they head | All |
| Create, edit, disable and enable heads | - | - | - | Yes |
| Create, edit, deactivate and delete departments | - | - | - | Yes |
| Assign and reassign reports | - | - | Own departments and the OTHER queue | All |
| Results of officers | - | Only their own | Officers of their departments | All |
| Analytics | - | Totals of their departments | Departments they head | All |
| Activity log | - | Own actions, and records they may open | Own departments and accounts of their officers | All |

The API answers 401 without a login, 403 without the right, 404 for a missing record and 409 for a conflict. Nobody can
disable their own account. No route creates a Super Admin or changes the role of an account.

## 3. How the numbers are calculated

All numbers come from database queries. Each definition exists once in the code, so dashboards, lists and charts always agree.

| Number | Definition |
|---|---|
| Assigned | Reports whose officer this person is now. A reassigned report counts for its new officer |
| Resolved | Status CLOSED only. Rejected reports are not resolved, withdrawn reports never count |
| Resolution rate | Resolved reports as a percentage of all reports, so waiting and rejected ones lower it |
| Average time | Only resolved reports. For an officer from the assignment to the closing, for a department from the submission |
| Workload ("in work now") | Reports that still need a decision, and reports in an active case, in all departments of the officer. Automatic assignment compares exactly this number |
| Resolved per week or month | By the day the report was closed. All other numbers go by the day it was submitted |
| Weeks | Start on Monday. PostgreSQL makes the list of weeks, so a week without reports is 0 and not missing |

The page **Analytics** shows the **14 charts of the specification** in ten interactive charts:

| In the specification | On the page |
|---|---|
| 1-4 Reports created, reports resolved, weekly and monthly | "Reports created and resolved", switch **Weekly / Monthly**. Both are also on the dashboards |
| 5-6 Cases created, cases resolved | "Cases created and resolved" |
| 7-9 Reports by department, scam type, status | Three charts with these names |
| 10 Cases by severity | "Cases by severity", active and resolved |
| 11 Resolution rate per department | "Resolution rate by department" |
| 12 Workload of the officers | "Officer workload" |
| 13 Most repeated details | "Most repeated scammer details", numbers masked |
| 14 Loss per scam type | "Reported loss by scam type" |

Pointing at a chart shows the values. A click on a bar filters the page, or opens the scammer detail. **Show as table** shows the
same numbers as text. Filters: time, department, scam type, officer, report status, case status, severity, weekly or monthly.

## 4. Decisions

| Decision | Reason |
|---|---|
| A head changes name, email, password and status only while heading every department of the officer. Otherwise the Super Admin does it | Whoever sets the password can log in as the officer, and would reach reports of a department that is not theirs |
| A new password ends all sessions of the account | The same as changing it yourself |
| Disabling works at once, even with open reports | It may be urgent. The reports stay with the officer until a head reassigns them, and the officer's page says so |
| An officer with open work cannot leave the department (409) | The work would belong to somebody who can no longer open it |
| Only a department that nothing refers to can be deleted; any other is deactivated | Reports, cases and history stay complete |
| `audit_logs.departmentId` is no longer a foreign key | The log of a deleted department must stay, and it cannot be changed |
| The Super Admin does not create officers | The table of roles in the specification: only heads do |
| Officers see totals, but nothing about colleagues | "Limited" analytics in the same table |

## 5. API

Paths start with `/api`. The full list is in the [README](../README.md#api-overview).

| Method and path | Who | What it does |
|---|---|---|
| `POST /officers` | Head | Create an officer: `fullName`, `email`, `password`, `departmentIds` |
| `GET /officers` | Head, admin | Accounts with departments, workload and results. `search`, `departmentId`, `isActive`, `sort`, `page`, `limit` |
| `GET`, `PATCH /officers/:id` | Head, admin | One account; change name, email, password, departments |
| `PATCH /officers/:id/status` | Head, admin | `{ "isActive": false }` disables the account |
| `GET /officers/:id/performance` | The officer, head, admin | Results. `from`, `to`, `departmentId` |
| `POST`, `GET /heads` | Admin | Create a head; list with the same filters as officers |
| `GET`, `PATCH /heads/:id` | Admin | One head with what is waiting in each department; change account and departments |
| `PATCH /heads/:id/status` | Admin | Disable or enable |
| `DELETE /departments/:id` | Admin | Delete an unused department, otherwise 409 with the reasons |
| `GET /departments/:id/officers`, `/workload` | Head of it, admin | Its officers; totals and the work of each person |
| `GET /departments/:id/reports` | Members, admin | Its reports, with the filters and access rules of `GET /reports` |
| `GET /analytics/reports`, `/cases` | Staff | Totals and groups, created and resolved per `period=WEEK` or `MONTH` |
| `GET /analytics/indicators`, `/losses` | Staff | Most repeated details, loss per scam type |
| `GET /analytics/departments`, `/officers` | Head, admin | Departments and officers compared |

All analytics routes accept `from`, `to`, `departmentId`, `scamTypeId`, `officerId`, `reportStatus`, `caseStatus` and
`severity`; the last three also several values (`reportStatus=SUBMITTED,UNDER_REVIEW`).

`departmentIds` in `PATCH` is the complete list. A head lists only the departments they head; the others stay as they are.

**Changed for API clients:** nothing was removed or renamed. `GET /dashboard/summary` has a new block `management`,
`GET /users/officers` a new field `workload` (both for heads and the Super Admin). The routes `/users/officers`,
`/users/heads` and `/users/:id/status` of Phase 1 still work and follow the same rules.

## 6. Major file changes

**Backend (`backend/src`)**

| Files | What they do |
|---|---|
| `database/migrations/1798300000000-ManagementAndAnalytics.ts` | Removes one foreign key of the log (section 4) and adds three indexes for dates. No new table; can be reverted |
| `users/staff.service.ts`, `officers.controller.ts`, `heads.controller.ts`, `department-staff.controller.ts` | Accounts of officers and heads. `users.service.ts` now only finds accounts |
| `departments/membership.service.ts`, `open-work.ts` | Who works where: one place for the rules and the log entries |
| `departments/departments.service.ts` | Deleting an unused department, numbers per department |
| `reports/department-reports.controller.ts` | The reports of one department |
| `common/workload.ts` | The one definition of workload, also used by automatic assignment |
| `analytics/analytics-filter.ts` | Who may see which numbers, and all filters as SQL conditions |
| `analytics/rates.ts`, `officer-stats.service.ts`, `analytics.service.ts`, `analytics.controller.ts` | Resolution rate and time, results per officer, queries of the charts, routes |
| `dashboard/dashboard.service.ts` | Uses the same services for heads and the Super Admin |
| `audit/audit.service.ts` | Heads see changes of the accounts of their officers |
| `database/seeds/` | 9 departments, 4 heads, 7 officers and 63 reports over six months, so that the charts have something to show |

**Frontend (`frontend/src`)**

| Files | What they do |
|---|---|
| `pages/dashboard/HeadDashboard.jsx`, `AdminDashboard.jsx`, `ManagementPanels.jsx` | The two dashboards (instead of `StaffDashboard.jsx`) |
| `pages/AnalyticsPage.jsx`, `components/AnalyticsPanels.jsx`, `ChartCard.jsx`, `Charts.jsx` | Filters, one component per chart, table view |
| `pages/StaffListPage.jsx`, `OfficerDetailsPage.jsx`, `HeadDetailsPage.jsx` | Officers and department heads |
| `pages/WorkloadPage.jsx`, `components/PerformancePanel.jsx`, `WorkloadBar.jsx` | Workload and results |
| `components/StaffFormModal.jsx`, `StaffDialogs.jsx`, `AccountStatusDialog.jsx`, `StaffHeader.jsx`, `AccountPanel.jsx` | Forms and parts of these pages |
| `pages/AssignmentQueuePage.jsx`, `components/RoutingDialog.jsx`, `ReportSummary.jsx` | Unassigned reports and the OTHER queue |
| `pages/DepartmentsPage.jsx`, `DepartmentDetailsPage.jsx` | Heads, officers and workload of a department, delete |
| `hooks/useListPage.js`, `components/ListResult.jsx`, `FilterSelect.jsx`, `PageError.jsx`, `utils/periods.js` | Shared parts |
| `components/Navbar.jsx` | Menus **Reports**, **Team** (Super Admin: **Organisation**) and **More** |

No npm package was added; the charts use Chart.js, which the project already had.

**Older problems found and fixed on the way:**

- The app logged people out when the server was busy or restarting while a page loaded. Now it keeps the session and offers **Try again**.
- The weekly trend on the dashboard missed the current week in the first hours of a Monday (time zones).
- An unknown sort field such as `?sort=constructor` caused a server error.

## 7. Updating your database

Stop the app first. The commands are the same whether your database is on Version 1 or on any phase. In PowerShell, in the
project folder:

```powershell
# 1. Backup (asks for DB_PASSWORD from backend/.env; adjust the PostgreSQL version in the path)
& "C:\Program Files\PostgreSQL\19\bin\pg_dump.exe" -h localhost -U srtd -d srtd -F c -f "$HOME\srtd-before-phase4.dump"

# 2. Apply the new migrations
npm --prefix backend run migration:run
```

All records are kept, and the app works at once with your own departments, officers and heads. If you use the demo accounts,
`npm --prefix backend run seed` adds the new demo departments, heads and officers and changes nothing else.

If your database contains only demo data, load the new demo data instead: the charts need reports from several months, and
the steps in section 8 use the new departments. This **deletes everything** in the database, your Super Admin included:

```powershell
npm run seed:reset
npm run seed:admin
```

To undo Phase 4 only, run `npm --prefix backend run migration:revert` once. Log entries about departments that were deleted
in the meantime stay, but lose the link to the department.

## 8. Testing it

```powershell
npm run check                                      # lint, unit tests, frontend build
npm run test:e2e                                   # all end-to-end tests, in srtd_test, never in your own database
npm --prefix backend run test:e2e -- management    # officers, heads, departments
npm --prefix backend run test:e2e -- analytics     # performance, analytics, dashboards, activity log
npm --prefix backend run test:e2e -- access        # every role on every route, other departments and officers

# Postman collection, with the app running (npm run dev) and the new demo data
npx newman@6 run postman/SRTD.postman_collection.json -e postman/SRTD.local.postman_environment.json
```

To include the tests of the Super Admin, add `--env-var "adminEmail=<your admin email>" --env-var "adminPassword=<your admin password>"`
to the last command. Wait a minute before you run the collection again: the API accepts 300 requests per minute.

By hand, with the new demo data (password `Demo@1234`; the Super Admin is the account you created with `npm run seed:admin`):

1. `head1`, **Reports → OTHER queue**: press **Assign** on "Caller claimed to be from a government office". The dialog shows the
   report, your departments and how busy each officer is. None of them handles stolen identities: **Cancel**, then **Escalate**
   and write why.
2. Super Admin, dashboard, **Assign 1 report**: the reason of the head is shown. Choose **Identity Theft** and Adeel Rafiq.
3. `head3`, **Team → Officers**, open Adeel Rafiq: results and open reports. Press **Reassign** on "New SMS with a card renewal
   link". A reason is required. Afterwards the numbers show one report less.
4. `head3`, **Officers → New officer**: create an account and log in with it in a private window. Press **Disable**: the next
   click in the private window ends at the login page.
5. `head3`, **Analytics**: only the departments of this head. Choose **Monthly**, click a bar, open **Show as table**.
6. Super Admin, **Organisation → Departments**: add a department "Lottery Scams" and delete it again. Deleting **Banking Fraud**
   is refused with the reasons.
7. Super Admin, **Organisation → Department heads → New department head**: choose a department, then open the new head to see
   what they are responsible for.
8. Super Admin, **Analytics**: all departments and officers. **More → Activity log**: every step above, with old and new values.
9. `officer6`: the address `/officers` answers "Your account cannot open this page". **Analytics** shows totals and "Your own
   results", but no colleagues.

| Requirement | Tested in |
|---|---|
| Officer creation and management | `test/management.e2e-spec.ts`, `test/staff.e2e-spec.ts`, Postman T20, T36 |
| Head creation and management | `test/management.e2e-spec.ts`, `test/staff.e2e-spec.ts`, Postman T24, T40 |
| Department management | `test/management.e2e-spec.ts`, `test/staff.e2e-spec.ts`, Postman T38, T40 |
| Manual assignment | `test/reports.e2e-spec.ts`, `test/assignment.e2e-spec.ts`, Postman T21, T26 |
| Reassignment | `test/reports.e2e-spec.ts`, its effect on the numbers in `test/analytics.e2e-spec.ts`, Postman T21 |
| OTHER department | `test/assignment.e2e-spec.ts`, Postman T26, T27 |
| Department access | `test/access.e2e-spec.ts`, `src/analytics/analytics-filter.spec.ts`, Postman T19, T22, T38, T39 |
| Officer performance | `test/analytics.e2e-spec.ts`, Postman T37 |
| Department analytics | `test/analytics.e2e-spec.ts`, Postman T39 |
| Global analytics | `test/analytics.e2e-spec.ts`, Postman T40 |
| Activity log permissions | `test/analytics.e2e-spec.ts`, `test/audit.e2e-spec.ts`, Postman T10, T15, T41 |

## 9. Test results

| Check | Result |
|---|---|
| Unit tests | 127 of 127 passed |
| End-to-end tests on a real database | 326 of 326 passed: login 21, access 127, staff 20, reports 16, validation 16, activity log 7, migration 10, assignment 19, reporter 22, investigation 20, intelligence 8, management 18, analytics 22 |
| Analytics compared with a second calculation | 13,726 values for many combinations of filters, calculated again from the single records by a separate script: no difference |
| Numbers on the dashboards | 157 linked numbers equal to the lists behind them, for heads, an officer, a reporter and the Super Admin |
| Postman collection | 200 requests, 337 assertions, none failed (without a Super Admin: 178 and 305) |
| Unchanged Version 1 collection | 91 of 91 assertions passed. Two of its scripts stop with a syntax error, a known fault of that old collection |
| Version 1 demo data through all four migrations and back | Every row and column identical; entities and schema match |
| PostgreSQL 16 (development uses version 19) | Migrations work; 581 of 590 SQL statements of the tests accepted. The other 9 belong to the migration test: old columns, and TypeORM's own `migrations` table, which that check does not create |
| Lint, formatting, type check, builds | No errors |
| Web app in a browser | The steps of section 8, plus those of [Phase 3](PHASE3_INVESTIGATION.md#7-testing-it) with the new demo data; 67 page views at phone width without sideways scrolling |

**Not run:** the Docker images and the GitHub Actions workflow.
