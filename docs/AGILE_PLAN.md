# Agile plan, task board and Git workflow

**Process:** Scrum with sprints aligned to the course milestones (RUP: Inception = M1, Elaboration = M2,
Construction = M3, Transition = M4). Sprint planning at the start of each sprint, a short stand-up twice a week
(done / next / blockers), and a 15-minute review + retrospective at the end.

**Board:** GitHub Projects (linked to issues) with columns **Backlog → Sprint → In progress → In review → Done**.
Each card: assignee, estimate (story points), acceptance criteria, link to its pull request.
Export or screenshot the board at every milestone and save it in `docs/board/`.

## Team split (vertical slices)

| Member | Owns | Also responsible for |
|---|---|---|
| **A - Platform and security** | Auth, users, roles, guards, audit module and audit screen, profile and login screens | CI workflow, deployment, `.env.example`, security tests |
| **B - Reports and detection** | Reports, evidence, indicators, normaliser, matching and scoring, report screens and Match panel | Seed data clusters, unit tests for matching |
| **C - Cases and insights** | Cases, actions, scam types, dashboard and hotspots, case screens | Postman collection, README, report assembly |

## Sprints

| Sprint | Milestone | Outcomes |
|---|---|---|
| 0 | M1 Proposal | Problem statement, roles, feature list, wireframes, ER diagram, repo, board, CI skeleton |
| 1 | M2 Backend part 1 | Project setup, migrations, entities, auth, roles guard, scam types, Postman tests 1-4 |
| 2 | M2 Backend part 2 | Reports, indicators, matching, cases, actions, audit service, remaining Postman tests |
| 3 | M3 Frontend | Routing, layout, login, report forms and list, case screens, dashboard, Context, hooks, API integration |
| 4 | M4 Final | Security and audit tests, CI evidence, deployment, documentation, report, viva rehearsal |

## Backlog (create one GitHub issue per row)

| ID | Epic | Task | Owner | Pts | Sprint | Acceptance criteria |
|---|---|---|---|---|---|---|
| SRTD-01 | Setup | Repo, branch protection, board, CI skeleton | A | 2 | 0 | `main` protected; CI runs on PR |
| SRTD-02 | Setup | ER diagram and wireframes | B | 2 | 0 | Diagram in `database/`, wireframes in `docs/` |
| SRTD-03 | Setup | Problem statement, roles, permission matrix | C | 1 | 0 | Proposal submitted |
| SRTD-04 | Auth | User entity, register/login, bcrypt, JWT | A | 5 | 1 | T01-T04 pass |
| SRTD-05 | Auth | JwtAuthGuard (global) + tokenVersion logout | A | 3 | 1 | T16 passes |
| SRTD-06 | Auth | RolesGuard + @Roles decorator | A | 2 | 1 | Unit test: OFFICER allowed, REPORTER 403 |
| SRTD-07 | Platform | Env validation, global ValidationPipe, exception filter, logging middleware | A | 3 | 1 | One error shape everywhere |
| SRTD-08 | Scam types | Scam type CRUD with in-use protection | C | 3 | 1 | Delete in-use type returns 409 |
| SRTD-09 | Database | Migrations + seed script (officers only via seed) | B | 3 | 1 | `migration:run` on clean DB; seed creates clusters |
| SRTD-10 | Reports | Report entity, create/list/details, reference numbers | B | 5 | 2 | T05 create/read pass |
| SRTD-11 | Reports | Reporter edit/withdraw rules, officer status transitions | B | 3 | 2 | 409 on invalid transitions |
| SRTD-12 | Reports | Evidence upload (type, size, magic bytes) + download | B | 3 | 2 | Bad type returns 400 |
| SRTD-13 | Detection | IndicatorNormalizer + unit tests | B | 3 | 2 | Phone/URL/email/handle variants equal |
| SRTD-14 | Detection | Matching service and scoring + unit tests | B | 5 | 2 | Shared phone ≥ 50; T12 passes |
| SRTD-15 | Cases | Case CRUD and lifecycle | C | 5 | 2 | T13 passes |
| SRTD-16 | Cases | Link/unlink with row locking; actions | C | 5 | 2 | T14 passes; double link 409 |
| SRTD-17 | Audit | AuditService in transactions, allow-list + redaction, GET /audit-logs | A | 5 | 2 | T10, T11, T15 pass; e2e test |
| SRTD-18 | Dashboard | Summary + hotspots queries | C | 3 | 2 | Repeated indicators listed |
| SRTD-19 | Testing | Postman collection + environments | C | 3 | 2 | Newman run green |
| SRTD-20 | Frontend | Vite app, router, layout, Navbar, ProtectedRoute/RoleRoute | A | 3 | 3 | 12 routes reachable |
| SRTD-21 | Frontend | AuthContext, NotificationContext, Axios interceptors, custom hooks | A | 3 | 3 | Refresh keeps session; 401 logs out |
| SRTD-22 | Frontend | Login, register, profile screens with validation | A | 3 | 3 | Field errors shown and focused |
| SRTD-23 | Frontend | Report list, form (indicators, evidence), details + timeline | B | 8 | 3 | Reporter can file and track a report |
| SRTD-24 | Frontend | Match panel | B | 3 | 3 | Link to suggested case works |
| SRTD-25 | Frontend | Case list/details, actions, scam types screen | C | 5 | 3 | Officer workflow end to end |
| SRTD-26 | Frontend | Dashboards with charts | C | 3 | 3 | Officer + reporter dashboards load |
| SRTD-27 | Frontend | Audit log screen | A | 2 | 3 | Filters by actor/type/action/date |
| SRTD-28 | DevOps | Full CI (migrate, unit, e2e, Newman) | A | 3 | 4 | Green run on `main` |
| SRTD-29 | DevOps | Deployment + Docker Compose fallback | A | 3 | 4 | Live link works |
| SRTD-30 | Docs | README, report, screenshots, viva rehearsal | C | 5 | 4 | ZIP ready |

## Version 2

Version 2 was built in five steps. Each one ended with a working application, its own tests and a document.

| Step | Goal | Document |
|---|---|---|
| Phase 1 | Four roles, departments, department access | [PHASE1_FOUNDATION.md](PHASE1_FOUNDATION.md) |
| Phase 2 | Report management, automatic assignment, OTHER queue | [PHASE2_REPORT_MANAGEMENT.md](PHASE2_REPORT_MANAGEMENT.md) |
| Phase 3 | Investigation, cases, internal notes, scam intelligence | [PHASE3_INVESTIGATION.md](PHASE3_INVESTIGATION.md) |
| Phase 4 | Officer and head management, performance, analytics | [PHASE4_MANAGEMENT.md](PHASE4_MANAGEMENT.md) |
| Phase 5 | Final design, security review, tests, delivery | [PHASE5_FINAL.md](PHASE5_FINAL.md) |

Create one GitHub issue per row and close it with the pull request or commit that contains the work. The column **Slice** follows the
team split above. Enter the person who really did the work, and your own estimates.

| ID | Phase | Task | Slice | Acceptance criteria |
|---|---|---|---|---|
| SRTD-31 | 1 | Departments, memberships and four roles; migration that keeps all records | A | Migration test compares every record |
| SRTD-32 | 1 | DepartmentScopeGuard and checks in the services | A | T19, T22 pass |
| SRTD-33 | 1 | Heads create officers, the Super Admin creates heads | A | T20, T24 pass |
| SRTD-34 | 2 | Report form with department, reporter dashboard, timeline | B | T25, T29 pass |
| SRTD-35 | 2 | Automatic assignment to the least busy officer, with row locks | B | 12 reports at once are spread evenly |
| SRTD-36 | 2 | Queue for OTHER and unassigned reports, escalation | B | T26, T27 pass |
| SRTD-37 | 3 | Officer dashboard, assigned and flagged reports | C | T30 passes |
| SRTD-38 | 3 | Investigation page, internal notes, question to the head | C | T31, T33 pass; reporters never see notes |
| SRTD-39 | 3 | Case from several reports, closing with all reports | C | T34 passes |
| SRTD-40 | 3 | Scam intelligence with risk level | B | T35 passes |
| SRTD-41 | 4 | Officer, head and department management | A | T36, T38, T40 pass |
| SRTD-42 | 4 | Officer performance | C | T37 passes; same numbers as the lists |
| SRTD-43 | 4 | Department and system analytics with charts | C | T39, T40 pass |
| SRTD-44 | 5 | Sidebar, top bar, page with all investigation actions | C | No sideways scrolling at 360 px and 1280 px |
| SRTD-45 | 5 | Permission table for all endpoints, complete audit test | A | `permissions` and `audit` e2e tests pass |
| SRTD-46 | 5 | Tests for equal workload and simultaneous requests | B | T42 to T44 pass |
| SRTD-47 | 5 | Docker Compose with demo admin, security headers, CI job | A | `docker compose up --build` works on a new computer |
| SRTD-48 | 5 | Report, screenshots, demo script, ZIP | C | ZIP has the required name and content |

## Git workflow

- `main` is protected: pull requests only, one teammate review, CI must pass.
- Branches: `feature/<epic>-<short-name>`, e.g. `feature/reports-normaliser`, `feature/cases-link-unlink`.
- Commit messages (Conventional Commits) referencing the issue: `feat(reports): add indicator normalisation (#13)`,
  `fix(cases): return 409 when report already linked (#16)`, `test(audit): e2e for unauthorized change (#17)`.
- Commit early and often so the history shows every member's work. Each member commits their own slice.

A change as a pull request (from the project folder):
```bash
git switch -c feature/viva-screenshots
git add docs/board
git commit -m "docs: add board and CI screenshots"
git push -u origin feature/viva-screenshots
```
Then open the pull request on GitHub, let a teammate review it, and merge it when CI is green.

## Stand-up / sprint notes template

```
Date: ____   Sprint: __
A - done: ____  next: ____  blockers: ____
B - done: ____  next: ____  blockers: ____
C - done: ____  next: ____  blockers: ____

Sprint review: what was demoed ____
Retrospective: keep ____ / improve ____ / try ____
```
