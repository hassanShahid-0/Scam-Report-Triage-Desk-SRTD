# Version 2, Phase 5: final integration, testing and delivery

Phase 5 completes Version 2 on top of [Phase 1](PHASE1_FOUNDATION.md), [Phase 2](PHASE2_REPORT_MANAGEMENT.md),
[Phase 3](PHASE3_INVESTIGATION.md) and [Phase 4](PHASE4_MANAGEMENT.md). It adds no migration: the database schema is the one of
Phase 4.

## 1. What is new

| Area | Before | Now |
|---|---|---|
| Navigation | Menus in a bar at the top | Sidebar with groups for each role, and a top bar. Below 1200 px the sidebar opens from a menu button and the main pages are in a bar at the bottom |
| Look of the website | Bootstrap with own colours | Own design with three themes (light, bright, dark), movement, a search window, quick view, connection graph and a report form in four steps: [section 2](#2-frontend) |
| Investigation actions | Only inside each case | Also a page with all actions of the own departments (`GET /actions`) |
| Super Admin | Always created by hand | The demo data contains `admin@srtd.test`; your own one still comes from `npm run seed:admin` |
| Permissions | Described in the documents | One table of all 85 endpoints and roles, checked by a test: [ROLE_PERMISSIONS.md](ROLE_PERMISSIONS.md) |
| Audit trail | Tested for single operations | One test runs 30 operations and compares the entries of each |
| Web server | No security headers | Content security policy, no framing, no content sniffing |
| Docker | Ports open to the network | Ports open to this computer only and adjustable; the app cannot change its own code |
| CI | Backend and frontend | Also a job that builds and starts Docker Compose; the Postman results are kept as an artifact |
| Submission | - | `scripts/make-zip.ps1` builds the ZIP with the required name |

**Demo Super Admin.** The seed creates it only when no other Super Admin exists, and never with `NODE_ENV=production`, because its
password is public. The one exception is `docker-compose.yml`, which sets `SEED_DEMO_ADMIN=true` for the demonstration on your own
computer. Do not set it on a server.

## 2. Frontend

| Specification | Where |
|---|---|
| Role navigation | `utils/navigation.js`: one list per role. `Sidebar.jsx` shows it |
| Layout | `AppLayout`, `Sidebar`, `Navbar`, `ProtectedRoute`, `RoleRoute` |
| Navigation helpers | `BottomNav`, `CommandPalette` (search window), `ThemeMenu` with `ThemeOptions` |
| Data | `DataTable`, `SearchFilterBar`, `Pagination`, `DashboardCard`, `ChartCard`, `StatusBadge`, `SeverityBadge` |
| Forms | `FormField`, `IndicatorInput`, `EvidenceUploader`, `ReportFormSteps`, `PasswordRules` |
| Reports | `MatchPanel`, `ReportTimeline`, `LinkGraph` (connections), `ProgressSteps`, `ReportQuickView`, `EvidencePanel` |
| Feedback | `ConfirmationModal`, `Alert`, `Spinner`, `Skeleton`, `EmptyState`, `ErrorState`, toasts from `NotificationContext` |
| State and hooks | `AuthContext`, `NotificationContext`, `ThemeContext`, `useAuth`, `useApi`, `useDebounce`, `usePagination`, `useDialog`, `usePresence`, `useInView` |
| API access | `api/client.js`: one Axios instance adds the token, ends the session on 401 and reports 403, 409 and server errors |

Some components existed under other names and were renamed: ChartPanel, FileDropzone, ActionTimeline, ConfirmModal and AlertMessage are now
`ChartCard`, `EvidenceUploader`, `ReportTimeline`, `ConfirmationModal` and `Alert`.

Some menus have more entries than the specification, for pages that already existed, for example **Scam types**. An address
that a role may not open shows "Your account cannot open this page" and requests no data. The API checks every request again.

### Design

The product connects separate reports about one scammer, so the design shows connections: as a moving picture on the login page and as a
real graph on reports and cases. It uses only data that the pages already loaded, so it shows nothing the account may not see.

| Part | How it is made |
|---|---|
| Colours, sizes, shadows | CSS variables in `styles/_tokens.scss` in three layers: raw values, purpose, component. A theme changes only the second layer |
| Palette | Five solid colours: Neural Black `#010101`, Deep Signal `#162329`, Cognitive Slate `#3D616D`, Neural Mist `#8DA9AD`, Synapse White `#DBEAE5`. No gradients and no patterns. Red is the only other colour and means an error, a rejection or something critical |
| Status | Badges get stronger with every step, from Synapse White (submitted) to black (closed). The words are always there too |
| Themes | Light: Synapse White pages and a Deep Signal sidebar. Bright: white pages, a Synapse White sidebar and black buttons. Dark: black pages with Deep Signal cards. Chosen with the palette button, in the profile or in the search window |
| Bootstrap | `_theme-bootstrap.scss` connects Bootstrap 5 to these variables. No second CSS framework |
| Movement | `_motion.scss` and a few small hooks, no animation library. With "reduce motion" in the system settings nothing moves |
| Charts | Chart.js with shades of the palette that people with colour blindness can tell apart, in all themes. Every chart also has a legend and a table |
| Fonts | Lexend and Source Sans 3 are part of the build, because the content security policy allows no foreign server |
| Loading | Pages are loaded when they are opened: the first download of JavaScript went from 243 kB to 123 kB |

The API, the addresses of the pages and the permissions did not change with the design. Pictures: [`docs/screenshots/`](screenshots/).

## 3. Security review

| Topic | Result | Tested in |
|---|---|---|
| JWT authentication | Every route except registration, login and health needs a valid token | `permissions.e2e-spec.ts`, Postman T07, T08 |
| Password hashing | bcrypt, cost 10 or more; the hash is never selected or returned | `auth.service.spec.ts`, `auth.e2e-spec.ts` |
| Roles | `RolesGuard`; compared with the table for all routes and roles | `permissions.e2e-spec.ts` |
| Departments | `DepartmentScopeGuard`, and again in the service on the locked row | `access.e2e-spec.ts`, T19, T22, T38, T39 |
| Ownership | Reporters reach only their own reports, officers only theirs | `access.e2e-spec.ts`, T09, T30 |
| Uploads | Type, extension, first bytes and size checked; random names; download only through the API | `reports.e2e-spec.ts` |
| Validation | DTOs; unknown fields such as `role` are refused with 400 | `validation.e2e-spec.ts`, T02, T06, T17 |
| Rate limits | 300 requests per minute, less for login, registration and new reports | `auth.e2e-spec.ts` |
| Helmet and CORS | Security headers; only the own website may call the API from a browser | Requests to the running server; settings in `app.setup.ts` and `nginx.conf` |
| SQL injection | Only parameters in queries; sort fields come from fixed lists | `validation.e2e-spec.ts` |
| Environment | The app does not start without a secret or database settings; in production the secret needs 32 characters | `env.validation.spec.ts` |
| Redaction | Passwords, hashes and tokens never enter the audit log; phone and account numbers are masked | `audit.service.spec.ts`, T15 |
| Logout | Ends all earlier tokens, also after a new password or when an account is disabled | `auth.e2e-spec.ts`, T16, T24 |

**Known and accepted:** `npm audit` reports 3 moderate entries for the backend. All come from `minimatch` inside TypeORM's search for
files by pattern. This project lists its entities and does not use that search. The fix is a new major version of TypeORM.

## 4. Audit trail

Every important operation writes its entry in its own transaction, and a refused request writes none. There is no route to change or delete
an entry, and a trigger in the database refuses it too. The test "every important operation is on record, a refused one is not" in
`audit.e2e-spec.ts` covers creation, editing, withdrawal, assignment, reassignment and status of reports; cases, linking and
unlinking; notes and actions; officers, heads and departments; activation and deactivation; and scam types.

## 5. The 26 Postman tests

The collection has 45 test cases, T01 to T45. The 26 of the specification are:

| # | Required test | Test case | # | Required test | Test case |
|---|---|---|---|---|---|
| 1 | Reporter registration | T01 | 14 | Report-to-case workflow | T14, T34 |
| 2 | Invalid registration | T02 | 15 | Audit log access | T15, T10 |
| 3 | Successful login | T03 | 16 | Logout, old token refused | T16 |
| 4 | Incorrect password | T04 | 17 | Least-loaded officer | T43, T21 |
| 5 | Report creation | T05 | 18 | Equal workload | T42 |
| 6 | Invalid report | T06 | 19 | OTHER, manual assignment | T26 |
| 7 | Missing token | T07 | 20 | Head creates an officer | T36, T20 |
| 8 | Expired or invalid token | T08 | 21 | Admin creates a head | T40, T24 |
| 9 | Report of another reporter | T09 | 22 | Other department refused | T19, T22 |
| 10 | Unauthorised case creation | T11 | 23 | Department analytics | T39 |
| 11 | Audit count unchanged | T11 | 24 | Global analytics | T40 |
| 12 | Similarity detection | T12, T32 | 25 | Reports at the same moment | T44 |
| 13 | Case CRUD | T13 | 26 | Reassignment | T21 |

The exported environments contain only the demo password, no secret. `ciJwtSecret` in the CI environment belongs to the test server of
GitHub Actions.

## 6. Unit tests

| Topic | File in `backend/src` |
|---|---|
| Indicator normalisation | `indicators/indicator-normalizer.spec.ts` |
| Similarity scoring | `indicators/match-scorer.spec.ts` |
| Workload | `common/workload.spec.ts` |
| Choice of officer | `reports/officer-choice.spec.ts` |
| Role guard, department access | `common/guards/roles.guard.spec.ts`, `common/department-scope.spec.ts` |
| Authentication | `auth/auth.service.spec.ts` |
| Audit redaction | `audit/audit.service.spec.ts` |
| Status changes | `common/lifecycle.spec.ts` |

## 7. Installing, configuring and running

### With Docker

```powershell
docker compose up --build
```

Open <http://localhost:8080>. The API documentation is at <http://localhost:3000/api/docs>. The container migrates and seeds by itself. If a
port is in use, choose another one first, for example `$env:DB_HOST_PORT = '5434'` (also `WEB_PORT`, `API_PORT`). To start again with
empty data: `docker compose down -v`.

### Without Docker, new computer

Needs Node.js 20 or newer and PostgreSQL 15 or newer. In the project folder:

```powershell
npm run setup
npm run dev
```

`setup` creates the `.env` files with a random secret, installs the packages, creates the databases (it asks for the `postgres` password),
migrates and seeds. Open <http://localhost:5173>. All settings are explained in the [README](../README.md#environment-variables).

### Existing database

Stop the app first. Your records stay. The migration command also brings older versions up to date; after Phase 4 it finds nothing to do.

```powershell
# Backup (asks for DB_PASSWORD from backend/.env; adjust the PostgreSQL version in the path)
& "C:\Program Files\PostgreSQL\19\bin\pg_dump.exe" -h localhost -U srtd -d srtd -F c -f "$HOME\srtd-before-phase5.dump"
npm --prefix backend run migration:run
npm --prefix backend run seed
```

`seed` adds missing demo accounts, the demo Super Admin only if you have none. Leave it out if you do not want demo accounts.
For clean demo data, `npm run seed:reset` **deletes everything** and seeds again.

### Tests

```powershell
npm run check
npm run test:e2e
npx newman@6 run postman/SRTD.postman_collection.json -e postman/SRTD.local.postman_environment.json
```

`check` runs lint, unit tests and the frontend build. The end-to-end tests use their own database `srtd_test`. Newman needs the running app
with demo data and a pause of one minute between two runs.

## 8. The complete workflow

The accounts have the password `Demo@1234`. The [viva guide](VIVA_GUIDE.md) has the same steps with what to say.

| # | Step | Where |
|---|---|---|
| 1 | Admin creates a department | `admin@srtd.test`, Department management, **Add department** |
| 2 | Admin creates its head | Head management, **New department head** |
| 3 | Head creates officers | Log in as the new head, Officer management, **New officer** |
| 4 | Reporter registers and submits a report | Create an account, Create report |
| 5 | The system assigns it | As head: open the report, panel **Assignment** |
| 6 | Similar reports are found | Submit a second report with the same phone number, panel **Similar reports** |
| 7 | Officer investigates | As the assigned officer: **Start investigation**, internal note |
| 8 | Officer creates or links a case | **Create new case** or **Link to existing case** |
| 9 | Officer records actions | In the case: **Record action** |
| 10 | Officer resolves the case | **Mark resolved** |
| 11 | Reporter sees public updates | As the reporter: panel **History**. Notes and internal actions are missing |
| 12 | Head monitors the officers | Officer workload, Department analytics |
| 13 | Admin reviews the analytics | System analytics |
| 14 | Everything is on record | Audit logs |

## 9. Test results (24 December 2026)

| Check | Result |
|---|---|
| Unit tests | 133 of 133 passed |
| End-to-end tests on a real database | 335 of 335 passed: login 21, permissions 6, access 127, staff 21, reports 16, validation 16, audit 8, migration 10, assignment 19, reporter 22, investigation 21, intelligence 8, management 18, analytics 22 |
| Postman collection | 218 requests (226 with the ones sent at the same moment), 364 assertions, none failed. Without a Super Admin: 310, none failed |
| Unchanged Version 1 collection | 91 of 91 assertions passed. Two of its scripts stop with a syntax error, a known fault of that old collection |
| Workflow of section 8 | All 14 steps passed, run by a script through the pages of the Docker version |
| Pages | 66 pages of all roles at 360 px and 1280 px: no sideways scrolling, no error in the browser, no failed request |
| Page access | 125 combinations of page and role (or no login): all as intended |
| Docker Compose | Built, migrated, seeded and started; security headers present; the app runs without root rights |
| Submission ZIP | Unpacked into an empty folder, installed, built, migrated and seeded; the workflow of section 8 and all 364 Postman assertions passed there too |
| Lint, formatting, type check, builds | No errors |

**The new design (25 December 2026).** The results above are from the day before. The backend has not changed since. The new pages were
checked as a production build with the content security policy of `nginx.conf`:

| Check | Result |
|---|---|
| Every page of every role at 360, 768 and 1280 px, in all three themes (693 views, 77,000 texts) | No sideways scrolling, contrast of at least 4.5:1, no gradient, every control has a name, no error in the browser, no failed request |
| Page access | 172 combinations of page and role (or no login): all as intended, a refused page requests no data |
| Workflow of section 8 through the pages, from registration to the audit log | 45 of 45 checks passed. After the change to the five colours: a report from the form to the decision, 13 of 13 |
| Keyboard, dialogs, menus, phone, form errors, reduced motion | 49 of 49 checks passed. After the change to the five colours: the main ones again, 12 of 12 |
| Choosing a theme: menu, keyboard, profile, search window, charts, reload | 15 of 15 checks passed |
| Lint and build | No errors |

**GitHub Actions.** The runs of [Phase 1](https://github.com/hassanShahid-0/scam-report-triage-desk/actions/runs/51376767732),
[Phase 3](https://github.com/hassanShahid-0/scam-report-triage-desk/actions/runs/51491069333) and
[Phase 4](https://github.com/hassanShahid-0/scam-report-triage-desk/actions/runs/51504601001) were successful. The workflow of Phase 5 has
one job more and runs with the next push.

## 10. Submission

```powershell
powershell -ExecutionPolicy Bypass -File scripts\make-zip.ps1 -RollNo <roll number of the group leader>
```

The file is `release\CS301L_<RollNo>_ScamReportTriageDesk.zip`. It contains everything Git knows, so no `node_modules`, `.env`, build
folders or uploads.

**Only the team can add these:**

- [ ] Names, roll numbers and contributions: [TEAM_CONTRIBUTIONS.md](TEAM_CONTRIBUTIONS.md), [README](../README.md#team-and-contributions),
      `docs/report/Project_Report.html`
- [ ] Links of the hosted version: `LINKS.txt`, project report ([deployment guide](DEPLOYMENT.md))
- [ ] Screenshots of the project board, the commit graph and the green CI run: `docs/board/`, project report
- [ ] Then build the PDF again: open the HTML file in Edge, Ctrl+P, "Save as PDF", A4, with background graphics, as `docs/Project_Report.pdf`
