# Viva guide: live demo script and expected questions

## Live demonstration (12-15 minutes)

**Before the viva:** start the app with fresh demo data. With Docker: `docker compose down -v`, then `docker compose up --build`. Without
Docker: `npm run seed:reset`, then `npm run dev`. Both **delete everything** in that database. Open Postman with the collection, the
GitHub Actions page and [ROLE_PERMISSIONS.md](ROLE_PERMISSIONS.md). Use a private window for each person, so that several roles
stay logged in. All demo accounts have the password `Demo@1234`.

The numbers in brackets are the 14 steps of the specification.

| Step | What to do | What it shows |
|---|---|---|
| 1 | Show the login page and a dashboard at 360 px (DevTools) and on the full screen: sidebar, bar at the bottom, menu button, tables as cards. Choose another theme with the palette button | Responsive design |
| 2 | `admin@srtd.test`: **Department management → Add department**. **Head management → New department head** for it. [1, 2] | Super Admin, departments as records |
| 3 | Log in as the new head: **Officer management → New officer**. There is no field for the role. [3] | Heads create only officers, only in their departments |
| 4 | **Create a reporter account** and log in. In the report form press **Next** without filling in anything: errors at the fields. Then go through the four steps with a report for the **General Fraud Desk** with phone `0333-555 0404` and IBAN `PK00 SYNT 0000 0000 0000 0404`. [4] | Registration, controlled form, validation in browser and API |
| 5 | Search `03335550404` in **My reports**, edit the title, file a second report and withdraw it | Search, full CRUD |
| 6 | `head1@srtd.test`: open the new report. The panel **Assignment** shows which officer got it and why: the lowest workload. [5] | Automatic assignment |
| 7 | Log in as that officer (with fresh demo data `officer2@srtd.test`). Open the report: **How it is connected** draws the shared details, **Similar reports** shows score 100 and the reasons. [6] | Pattern detection in every notation |
| 8 | **Start investigation**, write an **internal note**, **Create new case** and tick a second report. [7, 8] | Investigation, link confirmed by a person |
| 9 | In the case: **Start investigating**, record **Account freeze requested** (visible to reporters), then **Mark resolved** and **Close case**: its reports are closed too. **Investigation actions** lists it. [9, 10] | Lifecycle, transaction over several tables |
| 10 | As the reporter: the report is closed and the panel **History** shows the action, but not the note, the score or a staff name. [11] | Privacy |
| 11 | `head1`: **OTHER reports queue → Assign**: choose the General Fraud Desk and Nadia Hussain. Open the report and reassign it: a reason is required. **Officer workload**, then **Officer management** and Nadia Hussain: results. **Department analytics**. [12] | Manual assignment, history, officer performance |
| 12 | `admin`: **System analytics**, choose **Monthly**, click a bar, open **Show as table**. Try to delete **Banking Fraud**: refused with the reasons. Open a report: read only. [13] | Charts from the database, separation of duties |
| 13 | **Audit logs**: every step above, with person, role, time and old and new values. [14] | Audit trail |
| 14 | Postman: run the collection. Point at T07 (401), T11 (403 and the audit count is unchanged), T16 (logout ends the token), T19 (other department 403), T42 (equal workload), T44 (reports at the same moment) | Protected API |
| 15 | psql or pgAdmin: the queries below. The `DELETE` on the audit log fails | Relations, append-only log |
| 16 | GitHub: green Actions run, commits and pull requests, project board | CI and teamwork |

If little time is left, show steps 4, 6 to 10 and 13. **Scam intelligence** is a good extra: search `0333-5550404`, open the number and
show all its reports, cases and the risk level. The search window (`Ctrl+K`) finds the same number from every page. The buttons under
**Try a demo account** on the login page save typing when you change the role.

Useful SQL during the demo:
```sql
SELECT type, "normalizedValue", "maskedValue" FROM indicators ORDER BY type;
SELECT r."referenceNo", i.type, i."maskedValue"
  FROM reports r JOIN report_indicators ri ON ri."reportId" = r.id JOIN indicators i ON i.id = ri."indicatorId"
 WHERE i."normalizedValue" = '923335550404';
SELECT action, "entityType", summary, "createdAt" FROM audit_logs ORDER BY "createdAt" DESC LIMIT 10;
DELETE FROM audit_logs;  -- fails: the append-only trigger rejects it
SELECT r."referenceNo", a."assignmentType", o."fullName" AS officer, a."assignmentReason", a."assignedAt", a."endedAt"
  FROM report_assignments a JOIN reports r ON r.id = a."reportId" JOIN users o ON o.id = a."assignedOfficerId"
 ORDER BY a."assignedAt" DESC LIMIT 10;
```

## Questions from the project plan, with answers

**How does JwtAuthGuard know a token was revoked?**
Every JWT carries a `tv` (token version) claim copied from `users.tokenVersion` when it was issued. Logout (and password
change) increments `tokenVersion`. On every request the guard verifies the signature and expiry, loads the user and
compares `payload.tv` with the current `tokenVersion`; a mismatch returns 401 "Token has been revoked".
Code: `backend/src/common/guards/jwt-auth.guard.ts`, `AuthService.validatePayload()`.

**Why is the audit call inside the transaction?**
So the audit entry and the change commit or roll back together. If the insert succeeds but a later step fails, the
whole transaction rolls back and no misleading "success" entry remains; if writing the audit entry fails, the change is
not saved either. Requests rejected by a guard or the ValidationPipe never reach the service, so they write nothing.
Code: `dataSource.transaction(async (manager) => { ...; await this.audit.record(manager, ...) })`.

**What stops a reporter sending `role: OFFICER` (or `status: CLOSED`) in a request?**
The global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })`: DTOs only declare allowed fields, so any
extra property returns 400 "property role should not exist". Registration always sets `role = REPORTER` in the service,
and staff routes are protected by `RolesGuard`. Postman T05e, T17 and T20c and the e2e tests prove it.

**Who creates which account?**
Reporters register themselves. A head creates officers, and only in departments they head. The Super Admin creates heads.
The Super Admin is created by a script on the server (`npm run seed:admin`), because an API that creates admins would be
the most valuable target in the system. The demo account `admin@srtd.test` comes from the seed, but never on a production server. The role is never part of a request: each route has a fixed role.

**How do you know that every route is protected?**
`backend/test/permissions.e2e-spec.ts` holds a table of all 85 endpoints with the roles that may call them. It reads the routes from the
running application, so a new route without a line in the table fails the test. It then calls every route without a token and as
each role. The same table is written down in `docs/ROLE_PERMISSIONS.md`.

**How is department access enforced?**
Twice. `DepartmentScopeGuard` runs after `RolesGuard` on every route marked `@DepartmentScoped('report')` (or case, action,
department), reads the department of the record and returns 403 if the user is not a member. The service checks again after
locking the row, because a head could move the report between the two moments. Lists add `departmentId = ANY(...)` to the
query. An officer must also be the assigned officer of the report or lead its case; a head sees the whole department. This
rule is written once, in `common/report-access.ts`, for the guard, the services and the lists. Memberships are read from the database on every request, not from the token, so a change works immediately.
Code: `common/guards/department-scope.guard.ts`, `common/department-scope.ts`.

**How is a new report assigned?**
In the transaction that creates it. `AutoAssignmentService.assign()` reads the active officers of the chosen department and
counts their active reports in all departments: SUBMITTED, UNDER_REVIEW, and LINKED while the case is open. Closed, rejected and
withdrawn reports do not count. `chooseOfficer()` picks the lowest number, then the one who has waited longest since the last
assignment, then the smallest id, so the result is always the same for the same data. The officer, the assignment history and
the audit log entry (role SYSTEM) are saved together with the report.

**What if many reports arrive at the same moment?**
Every submission locks the officer rows (`SELECT ... FOR NO KEY UPDATE`, always in the order of their ids, so there is no
deadlock) before it counts. The second one waits until the first has committed and then counts the new report too. Without
the lock, all of them would read the same numbers and choose the same officer. `backend/test/assignment.e2e-spec.ts` sends 12 reports at once and
checks that they are spread evenly; that test fails when the lock is removed.

**What if nobody can take the report?**
If the department has no active officer, or the reporter chose "Other / Not sure", the report stays unassigned and appears in the
heads' queue. A head sends it to an officer of a department they head, or escalates it. Then only the Super Admin can route it.

**How is the resolution rate calculated?**
Resolved reports divided by all reports. Only the status CLOSED is resolved: waiting and rejected reports lower the rate, and
withdrawn reports do not count at all. The average time uses only resolved reports: for an officer it starts with the assignment,
for a department with the submission. Both formulas exist once, in `backend/src/analytics/rates.ts`.

**How do the charts get their numbers?**
From aggregation queries in PostgreSQL (`count(*) FILTER`, `sum`, `date_trunc`), never from the browser. "Resolved per month" uses
the date the report was closed (`resolvedAt`): a report of June that was closed in July counts as created in June and resolved in
July. `generate_series` makes the list of weeks, so a week without reports is shown as 0. Every number on a dashboard opens the
list with the same filter, so it can be checked. Code: `backend/src/analytics/`.

**What stops a head from seeing or changing other departments?**
`analyticsFilter()` puts the departments of the head into every statistics query and answers 403 for another one. An officer can
work for two heads. Then only the Super Admin may change the name, email, password or status, because whoever sets the password
could log in as the officer and open the reports of the other department. Code: `backend/src/users/staff.service.ts`.

**Why can most departments not be deleted?**
Reports, cases, assignments and former members refer to them, and that history must stay complete. The API answers 409 and says
what refers to the department; it can be deactivated instead. Only a department that was never used can be deleted, and even then
its log entries stay.

**Why can the Super Admin not triage reports?**
Separation of duties: the person who controls accounts and departments does not also decide investigations. The admin reads
everything, and every step of the admin is in the audit log too.

**Who can see internal notes?**
Officers and heads who can open the report or the case, and the Super Admin. Notes are in their own table and have their own
routes, which reporters cannot call (403), and the response for reporters is built field by field, so a note cannot slip in. The
audit log records that a note was written, but not its text. Notes cannot be changed or deleted.

**Does a high score mean that it is the same scammer?**
No. The score is advice: shared details can be a coincidence or a stolen account. Nothing is linked automatically. An officer
looks at the related report and confirms every link; `suggestedCaseId` is only a suggestion.

**What does an officer see of a report from another department?**
Only that it exists: reference number, department, score and the shared details. The officer can ask the head, who sees the
question on the dashboard and answers it. For a colleague's report in the same department there is a limited view without the victim.

**What happens when a case is closed?**
In one transaction the case is locked and set to CLOSED, every linked report becomes CLOSED with `resolvedAt`, and each change is
written to the status history and the audit log. If one step fails, nothing is saved. CLOSED is final: every later change gets 409.

**How is a repeated scammer detail found?**
An indicator is stored once per type and normalised value (unique index), and `report_indicators` links it to its reports. So
"in how many reports" is a count of distinct rows; withdrawn and rejected reports are left out. Three or more is highlighted.
Code: `indicators/intelligence.service.ts`.

**How did existing records get a department?**
The migration creates a default department, moves every officer, report, case and audit entry into it and only then sets the
columns to NOT NULL. Status history is read back from the audit log. It runs in one transaction, and an e2e test
(`backend/test/migration.e2e-spec.ts`) migrates a Version 1 database and compares every record before and after.

**How is a phone number normalised?**
`IndicatorNormalizer.normalizePhone()`: remove spaces, dashes, brackets and dots; drop a leading `+` or `00`; replace a
leading `0` with `DEFAULT_COUNTRY_CODE` (92); keep digits only. `0300-123 4567` → `923001234567`, and
`+92 300 1234567` → `923001234567`. Mobile-wallet numbers use the same rule so a wallet and a phone can match.
Unit tests: `backend/src/indicators/indicator-normalizer.spec.ts`.

**What happens if two officers link the same report at once?**
Linking runs in a transaction that loads the report with `SELECT ... FOR UPDATE` (TypeORM `pessimistic_write` lock).
The second transaction waits until the first commits, then sees `caseId` already set and returns 409 "Report is already
linked". Code: `CasesService.linkInTransaction()`.

**Why are migrations used instead of `synchronize`?**
`synchronize` changes the schema automatically from the entities and can silently drop columns or data. Migrations are
versioned, reviewable SQL that runs the same way on every machine, in CI on a clean database and in production, and can
be reverted. We also needed things entities cannot express: sequences, the `pg_trgm` extension and the audit trigger.

## Other questions worth preparing

- **Why PostgreSQL rather than MongoDB?** The data is relational (reports ↔ indicators many-to-many, cases → reports →
  evidence), needs foreign keys, unique/check constraints and transactions; the audit entry must commit with the change.
- **Request lifecycle?** Middleware → ThrottlerGuard → JwtAuthGuard → RolesGuard → DepartmentScopeGuard → ValidationPipe →
  controller → service → repository → TransformInterceptor; errors go to AllExceptionsFilter (`docs/diagrams/lifecycle.png`).
- **Dependency injection?** Services receive repositories with `@InjectRepository(...)`; `AuditService`,
  `IndicatorsService` and `MatchingService` are injected into `ReportsService` and `CasesService` by Nest's container.
- **How is the match score calculated?** Candidates share at least one indicator (withdrawn, rejected and the same
  reporter's reports excluded). Points: phone/account/wallet 50, URL 40, email 30, handle 20, + same scam type 10,
  + incidents within 14 days 5, + description similarity above 0.4 (pg_trgm) 10, max 100. Stored score is a snapshot;
  `/matches` recomputes live. Weights: `matching.config.ts`.
- **How are reference numbers unique?** PostgreSQL sequences (`report_ref_seq`, `case_ref_seq`) + unique indexes.
- **How is privacy protected?** Masked indicators in lists, officer-only fields stripped for reporters by explicit
  response mappers, reporters only see their own reports (403 otherwise), internal notes, internal actions and staff names hidden from reporters,
  officers only open reports assigned to them or in cases they lead.
- **How are uploads secured?** Only PNG/JPG/PDF; MIME type, extension and magic bytes are checked; 5 MB limit; stored
  under a random UUID name; downloaded only through an authorized endpoint.
- **What does the content security policy do?** nginx tells the browser to run scripts only from our own address. If an attacker
  managed to put a script tag into a page, the browser would refuse to load it.
- **Where is the custom hook / Context?** `useApi`, `useDebounce`, `usePagination`, `useListPage`, `useAuth`, `useTheme`, `useDialog` in `frontend/src/hooks`;
  `AuthContext`, `NotificationContext` and `ThemeContext` in `frontend/src/context`.
- **How is the design built?** Three layers of CSS variables in `styles/_tokens.scss`: raw colours, their purpose (for example
  `--surface`), and values of single components. A theme (light, bright, dark) changes only the second layer. Bootstrap reads the same variables.
- **Why does the first page load quickly?** `App.jsx` loads every page except the login with `React.lazy`, so the browser downloads the code
  of a page, and Chart.js, only when the page is opened.
- **Does the search window go around the permissions?** No. It calls the same list endpoints as the pages, and the API limits them to what
  the account may see.
- **localStorage vs cookie for the token?** localStorage keeps the session on refresh but is readable by XSS; we keep
  tokens short-lived and React escapes output. httpOnly cookies avoid that but need CSRF protection.
