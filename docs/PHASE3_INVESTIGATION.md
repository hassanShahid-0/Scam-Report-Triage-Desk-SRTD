# Version 2, Phase 3: investigation and scam intelligence

> Written for Phase 3. Menus, some component names, test numbers and the demo Super Admin changed in [Phase 5](PHASE5_FINAL.md).

Phase 3 builds on [Phase 1](PHASE1_FOUNDATION.md) and [Phase 2](PHASE2_REPORT_MANAGEMENT.md). Matching, cases and actions
existed since Version 1 and are extended, not rebuilt.

> Since [Phase 4](PHASE4_MANAGEMENT.md), heads and the Super Admin have their own dashboards, and the page **To assign** is called
> **Unassigned reports**. For updating a database, follow section 7 of that document: it applies all phases at once.

## 1. What existed and what is new

| Requirement | Before Phase 3 | Added in Phase 3 |
|---|---|---|
| Officer dashboard | Numbers of the whole department | Own work: assigned, open, new, in progress, flagged, resolved, rejected, cases, workload |
| Assigned reports | An officer saw every report of the department | Only own reports, checked in the guard and again in the service |
| Investigation | Status, reason, one text field for notes | Notes with author and time, looking at a related report, asking the head |
| `IndicatorNormalizer`, scoring, `flagged`, `matchScore`, `matchLevel`, `suggestedCaseId` | Complete | More tests |
| Match panel | Link to the suggested case, create a case | View related report, link to any open case, previous case status, a note that the score is only advice |
| Scam intelligence | "Repeated details" on the dashboard | Own screen and API: search, filters, sorting, pages, risk level, related reports and cases |
| Cases | Create blank or from one report, link, unlink, lifecycle, actions | Create from several reports, own form, notes, timeline |
| Closing a case | Closes its reports with date, history and audit entries | More tests |

## 2. Who can do what

| | Officer | Head | Super Admin |
|---|---|---|---|
| Open a report | Assigned to them, or in a case they lead | All of their departments | All |
| Decide on a report, write notes | Reports they can open | All of their departments | Read only |
| Read a case | All cases of their departments | All of their departments | All |
| Change a case | Cases they lead, or that contain a report of theirs | All of their departments | Read only |
| Hand a case to another officer | Cases they lead | All of their departments | Read only |
| Link a report to a case | A report they can open, any open case of the department | All of their departments | Read only |
| Full phone or account number | Only if they can open a report with it | The same | Yes |

Reporters have no access to notes, matches, cases or scam intelligence. They see the status, the reason and the actions
marked as visible.

**A related report the officer cannot open:**

- **Same department:** a limited view shows what was reported and the shared details, but not the victim. It works only
  while the two reports match.
- **Other department:** only the reference number, department, score and shared details. The officer can **ask the head**; the
  head finds the question on the dashboard and answers it. The answer is saved as an internal note.

## 3. Decisions

| Decision | Reason |
|---|---|
| Colleagues can read all cases of the department | An officer must see a case to link a report to it. Numbers and victims in reports of others stay hidden |
| Notes cannot be edited or deleted | They are part of the record of the investigation |
| The activity log says that a note was written, not what it says | Notes can contain personal data |
| Creating a case from several reports is all or nothing | One report that is already in a case would otherwise leave half a case |
| Risk level: 1 report is low, 2 are medium, 3 or more are high, unless staff choose a level | Useful without any setup, and still configurable |
| A number that the user may not see in full is only found by the complete number | Otherwise it could be guessed digit by digit |
| Cases that are closed cannot be deleted | Closing is final |
| `audit_logs.createdAt` is the time of the entry, not the start of the transaction | "Case opened" and "Report linked" had the same time and could appear in the wrong order |

## 4. API

Paths start with `/api`. All other routes keep their paths; the full list is in the [README](../README.md#api-overview).

| Method and path | Who | What it does |
|---|---|---|
| `GET /reports/:id/matches` | Staff | Existed; now also says which reports can be opened |
| `GET /reports/:id/matches/:relatedId` | Staff | Limited view of a related report |
| `GET`, `POST /reports/:id/notes` | Staff read; officer, head write | Internal notes of a report |
| `GET`, `POST /cases/:id/notes` | Staff read; officer, head write | Internal notes of a case |
| `POST /reports/:id/head-review` | Officer | Ask the head for a decision |
| `PATCH /reports/:id/head-review` | Head, admin | Answer it |
| `GET /indicators` | Staff | Search, `type`, `riskLevel`, `minReports`, `active`, `sort`, `page`, `limit` |
| `GET /indicators/repeated` | Staff | The same list, limited to details in 3 or more reports |
| `GET /indicators/:id` | Staff | Numbers, dates and risk level of one detail |
| `GET /indicators/:id/reports`, `/cases` | Staff | Related reports and cases |
| `PATCH /indicators/:id` | Staff who can open a report with this detail | Choose a risk level; `null` makes it automatic again |

`POST /cases` also accepts `reportIds` (up to 50). `GET /reports` also accepts `headReview=true`, and
`GET /cases` accepts several statuses (`status=OPEN,INVESTIGATING`).

**Changed for API clients:** an officer gets 403 for a report of a colleague. `officerNotes` is no longer a field of a
report; use the notes routes.

## 5. Major file changes

**Backend (`backend/src`)**

| Files | What they do |
|---|---|
| `database/migrations/1798200000000-InvestigationAndIntelligence.ts` | Table `internal_notes`, question to the head, risk level. Moves the existing `officerNotes` into the new table; can be reverted |
| `common/report-access.ts`, `departments/record-access.service.ts` | One rule for "who may open this report", used by the guard, the services and the lists |
| `common/guards/department-scope.guard.ts` | Uses this rule before the handler runs |
| `notes/` | Internal notes: entity, service, API |
| `indicators/intelligence.service.ts`, `indicators.controller.ts`, `risk-level.ts` | Scam intelligence |
| `indicators/matching.service.ts` | What may be shown of each match; the limited view |
| `cases/cases.service.ts`, `case-timeline.service.ts` | Several reports at once, who may change a case, the timeline |
| `reports/report-assignments.*` | Asking and answering the head |
| `dashboard/dashboard.service.ts` | The officer's own numbers |
| `database/seeds/` | Reports in demo cases have an officer; demo notes and one chosen risk level |

**Frontend (`frontend/src`)**

| Files | What they do |
|---|---|
| `pages/dashboard/`, `DashboardPage.jsx` | One dashboard per role |
| `pages/ReportsListPage.jsx` | **Assigned reports** for officers and the new page **Flagged** |
| `pages/ReportDetailsPage.jsx`, `components/InvestigationPanel.jsx` | Investigation page |
| `components/MatchPanel.jsx`, `RelatedReportModal.jsx`, `LinkCaseDialog.jsx` | Similar reports |
| `components/InternalNotes.jsx`, `TextDialog.jsx` | Notes, reasons, questions |
| `pages/IntelligencePage.jsx`, `IndicatorDetailsPage.jsx` | Scam intelligence |
| `pages/CaseCreatePage.jsx`, `CaseDetailsPage.jsx`, `components/CaseFields.jsx`, `CaseEditModal.jsx` | Create, edit and follow a case |
| `components/Navbar.jsx` | Less used pages moved to the menu **More** |

No npm package was added.

## 6. Updating your database

Stop the app first. The commands are the same whether your database is on Version 1, Phase 1 or Phase 2. In PowerShell, in
the project folder:

```powershell
# 1. Backup (asks for DB_PASSWORD from backend/.env; adjust the PostgreSQL version in the path)
& "C:\Program Files\PostgreSQL\19\bin\pg_dump.exe" -h localhost -U srtd -d srtd -F c -f "$HOME\srtd-before-phase3.dump"

# 2. Apply the new migrations
npm --prefix backend run migration:run
```

**Reports without an officer:** officers no longer see them. A head (or the Super Admin) finds the ones that still need a
decision in **To assign**. A report in a case is visible to the officer who leads the case.

If your database contains only demo data, you can load the new demo data instead. This **deletes everything** in the database:

```powershell
npm run seed:reset
npm run seed:admin
```

To undo Phase 3, undo Phase 4 first: `npm --prefix backend run migration:revert` takes back the newest migration each time. Notes on
reports go back into `officerNotes`; notes on cases, open questions to the head and chosen risk levels are lost.

## 7. Testing it

```powershell
npm run check                                        # lint, unit tests, frontend build
npm run test:e2e                                     # all end-to-end tests, in srtd_test
npm --prefix backend run test:e2e -- investigation   # similarity, notes, cases, actions, closing, dashboard
npm --prefix backend run test:e2e -- intelligence    # repeated details, risk level, who sees full numbers
npm --prefix backend run test:e2e -- access          # every role on every route, other departments and officers

# Postman collection, with the app running (npm run dev) and the new demo data
npx newman@6 run postman/SRTD.postman_collection.json -e postman/SRTD.local.postman_environment.json
```

By hand, with the current demo data (password `Demo@1234`):

1. `officer2`: the dashboard shows 11 assigned reports, 5 of them new. Open "AI voice call pretending to be my daughter".
2. Press **Start investigation** and add an internal note.
3. **Create new case**: similar reports are at the top of the list. Tick "Voice sounded exactly like my son asking for money" and
   "WhatsApp voice note from fake boss asking transfer" as well, and open the case.
4. **Start investigating**, record an action, add a note, unlink one report. The **Case timeline** shows every step in order.
5. **Mark resolved**, then **Close case**. The linked reports are closed too.
6. Open "Same prize caller again with a claim form link" and press **View related report** on one of the similar reports. It belongs
   to Imran Qureshi, so the victim is not shown. Press **Ask the department head** and write a question.
7. **Intelligence**: search for `0333-5550404`. The stored notation is different, the number is found. Open it and change its risk level.
8. `officer1`, **Cases**: open the case of step 3. It is read only and the numbers are masked.
9. `head1`: **Answer 1 question** on the dashboard.
10. `reporter2` (who filed the report of step 1): the action and the closing are visible, the notes are not.

| Requirement | Tested in |
|---|---|
| Indicator normalization | `src/indicators/indicator-normalizer.spec.ts`, `test/investigation.e2e-spec.ts` |
| Similarity scoring | `src/indicators/match-scorer.spec.ts`, `test/investigation.e2e-spec.ts`, Postman T12, T32 |
| Repeated indicator detection | `test/intelligence.e2e-spec.ts`, `src/indicators/risk-level.spec.ts`, Postman T35 |
| Department and officer access | `test/access.e2e-spec.ts`, `src/common/report-access.spec.ts`, Postman T19, T22, T30 |
| Case creation, linking, unlinking | `test/investigation.e2e-spec.ts`, Postman T13, T14, T34 |
| Duplicate link prevention, also at the same moment | `test/investigation.e2e-spec.ts`, `test/reports.e2e-spec.ts`, Postman T34c |
| Case status transitions | All 20 changes from one status to another in `test/investigation.e2e-spec.ts`, Postman T34 |
| Investigation actions | `test/investigation.e2e-spec.ts`, Postman T14 |
| Report closure | `test/investigation.e2e-spec.ts`, Postman T34j, T34k |
| Internal note privacy | `test/investigation.e2e-spec.ts`, Postman T31 |
| Audit logging | `test/audit.e2e-spec.ts`, `test/investigation.e2e-spec.ts`, Postman T31d |

## 8. Test results

| Check | Result |
|---|---|
| Unit tests | 114 of 114 passed |
| End-to-end tests on a real database | 264 of 264 passed: login 21, access 106, staff 20, reports 16, validation 16, activity log 7, migration 9, assignment 19, reporter 22, investigation 20, intelligence 8 |
| Postman collection | 145 requests, 247 assertions, none failed (without a Super Admin: 137 and 236) |
| Unchanged Version 1 collection | 91 of 91 assertions passed. Two of its scripts stop with a syntax error, a known fault of that old collection |
| Version 1 demo data through all three migrations and back | Every row and column identical, the old note included; entities and schema match |
| PostgreSQL 16 (development uses version 19) | Migrations work; 404 of 413 SQL statements of the tests accepted. The other 9 belong to the migration test: old columns, and TypeORM's own `migrations` table, which that check does not create |
| Numbers on the officer dashboards | Equal to the lists behind them, for all three demo officers |
| Lint, formatting, type check, builds | No errors |
| Web app in a browser | The flow of section 7 as officer, colleague and head; the Super Admin's and reporter's view; 27 pages at phone width without sideways scrolling |

**Not run:** the Docker images and the GitHub Actions workflow.
