# Scam-Report Triage Desk (SRTD)

**A web application for reporting scams, finding the ones that belong together, and investigating them as one case.**

[![CI](../../actions/workflows/ci.yml/badge.svg)](../../actions/workflows/ci.yml)
![React](https://img.shields.io/badge/React-19-162329?logo=react&logoColor=white)
![NestJS](https://img.shields.io/badge/NestJS-11-162329?logo=nestjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-162329?logo=postgresql&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-162329?logo=docker&logoColor=white)

![Login page of the Scam-Report Triage Desk](docs/screenshots/01-login.png)

## Overview

Scammers use the same phone numbers, bank accounts and websites again and again, but every victim reports alone. The
Scam-Report Triage Desk connects those reports:

1. A **reporter** files a scam report with the scammer's details and evidence, and follows its progress.
2. The system brings the details into one notation, compares them with all earlier reports and **flags the ones that overlap**.
3. The report goes **automatically to the least busy officer** of the right department.
4. The **case officer** compares similar reports, groups them into a case and records every investigation step.
5. The **department head** watches the workload, and the **Super Admin** manages departments and sees the whole system.
6. Every change is written to an **audit log that cannot be edited**.

> **Academic simulation.** Actions such as "account freeze requested" are only recorded. No real bank, police or telecom
> system is contacted. All demo data is synthetic (555 phone numbers, `SYNT` IBANs, `.example` domains).

## Contents

- [Features](#features)
- [Screenshots](#screenshots)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Getting started](#getting-started)
- [Demo accounts](#demo-accounts)
- [Running the tests](#running-the-tests)
- [API overview](#api-overview)
- [Security and audit trail](#security-and-audit-trail)
- [Project structure](#project-structure)
- [Deployment](#deployment)
- [Documentation](#documentation)
- [Limitations and future work](#limitations-and-future-work)
- [Team and contributions](#team-and-contributions)
- [Credits](#credits)

---

## Features

### Pattern detection

- **One notation for every detail.** `0300-123 4567`, `+92 300 1234567` and `0092 300 1234567` all become `923001234567`.
  Website addresses lose `www.`, query and trailing slash, and handles lose `@` and platform prefixes.
- **A score from 0 to 100** that shows its reasons:

  | Shared between two reports | Points |
  |---|---|
  | Phone number, bank account or wallet | 50 |
  | Website address | 40 |
  | Email address | 30 |
  | Social media handle | 20 |
  | Same scam type | 10 |
  | Similar description (PostgreSQL `pg_trgm`) | 10 |
  | Incidents within 14 days | 5 |

  50 or more is a high match, 20 to 49 a medium one. The score is advice only: an officer confirms every link. All weights
  are in one file, [`matching.config.ts`](backend/src/indicators/matching.config.ts).
- **Connection graph** that shows which phone number, account or website connects which reports.

### Automatic assignment

A new report goes to the officer with the fewest active reports in the chosen department. If several have the same number, the
one who has waited longest gets it. This happens in the same database transaction that saves the report, so reports submitted
at the same moment are spread evenly. Code: [`auto-assignment.service.ts`](backend/src/reports/auto-assignment.service.ts).

### What each role can do

| | Reporter | Case officer | Department head | Super Admin |
|---|---|---|---|---|
| **Sees** | Own reports | Assigned reports, cases of own departments | Own departments | Everything |
| **Account is created by** | Public registration | A department head | The Super Admin | Command on the server |
| **Files, edits and withdraws reports** | Yes | - | - | - |
| **Investigates reports** | - | Assigned reports | Own departments | Read only |
| **Works on cases and actions** | - | Cases they lead or have a report in | Own departments | Read only |
| **Assigns and moves reports** | - | - | Yes | Yes |
| **Manages officers** | - | - | Creates, edits, disables | Edits, disables, chooses departments |
| **Manages departments and heads** | - | - | - | Yes |
| **Sees analytics** | - | Totals and own results | Own departments | Everything |

The full list is in the [role permission matrix](docs/ROLE_PERMISSIONS.md).

<details>
<summary><b>Features in detail, by role</b></summary>

**Reporters**
- File a report in four short steps: title, scam type, description, date, contact method, amount lost, any number of scammer
  details, and evidence files (PNG, JPG or PDF, up to 5 MB each).
- Get a unique reference number such as `SRD-2026-000123`.
- Edit or withdraw a report until an officer starts working on it.
- Follow it on a status line and a timeline with status changes and public officer actions.
- Choose the department, or "Other / Not sure" and let a department head find the right team.

**Case officers**
- Dashboard with their own work: new, in progress, flagged, resolved and rejected reports, active cases and trends.
- Search by title, reference or scammer detail in any notation, with filters, sorting, pagination and a quick view.
- Investigation page with evidence, status changes, internal notes that no reporter ever sees, and a question to the
  department head when they cannot decide alone.
- Scam intelligence: every phone number, account, wallet, website, email and handle with its reports, cases and risk level.
- Cases from one or several reports, with the lifecycle `OPEN → INVESTIGATING → ESCALATED → RESOLVED → CLOSED`.
- Actions: account freeze requested, escalated to police or bank, takedown requested, victim contacted, advisory issued.

**Department heads**, everything an officer can do for all reports of their departments, plus:
- Create, edit, disable and enable officers, and see their workload and results.
- Queues for reports that could not be assigned automatically and for "Other / Not sure".
- Assign, reassign with a reason, or move a report to another department. Every assignment stays in the history.
- Analytics with filters for time, department, scam type, officer, status and severity.

**Super Admin**
- Dashboard and analytics of the whole system.
- Creates and manages department heads and departments.
- Routes escalated reports, and reads every report, case and audit log entry without deciding on them.

**Every role**
- Search window (`Ctrl+K`) for pages, reports, cases and scammer details that the account may open.
- Light, bright and dark theme. Movement is switched off when the computer asks for reduced motion.
- Works from 360 px: tables become cards and the most important pages are in a bar at the bottom.

</details>

---

## Screenshots

| Officer: cases | Search window |
|---|---|
| ![List of cases](docs/screenshots/11-cases.png) | ![Search window over the dashboard](docs/screenshots/33-search.png) |
| **Department head: assign a report** | **Super Admin: department heads** |
| ![Dialog for assigning a report](docs/screenshots/17-assign-dialog.png) | ![List of department heads](docs/screenshots/23-head-management.png) |

<p align="center">
  <img src="docs/screenshots/29-mobile-dashboard.png" width="230" alt="Dashboard on a phone">
  <img src="docs/screenshots/30-mobile-reports.png" width="230" alt="Reports on a phone">
  <img src="docs/screenshots/28-mobile-menu.png" width="230" alt="Menu on a phone">
</p>

Longer pages: [department dashboard](docs/screenshots/15-head-dashboard.png),
[investigation](docs/screenshots/10-investigation.png), [case](docs/screenshots/12-case-details.png),
[analytics](docs/screenshots/25-system-analytics.png), [dark theme](docs/screenshots/35-dark-theme.png). All pictures are in
[`docs/screenshots`](docs/screenshots/).

---

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 19 (JavaScript, hooks, Context API), Vite 7, React Router 7, Axios, Bootstrap 5.3 (SCSS), Chart.js 4 |
| Backend | Node.js 22, NestJS 11 (TypeScript), class-validator, JWT, helmet, Multer, Swagger |
| Database | PostgreSQL 16, TypeORM 0.3 with migrations, `pg_trgm` |
| Testing | Jest (133 unit tests), Supertest (335 end-to-end tests), Postman and Newman (364 checks) |
| DevOps | GitHub Actions, Docker, Docker Compose |

---

## Architecture

![Architecture diagram](docs/diagrams/architecture.png)

Every request passes the same steps: logging, rate limit, login check, role check, department check, validation, controller,
service (with a database transaction), repository. One filter gives all errors the same shape.

More diagrams: [request lifecycle](docs/diagrams/lifecycle.png), [workflow of a report](docs/diagrams/workflow.png),
[database with 14 entities](database/er-diagram.png).

---

## Getting started

First get the code and open a terminal in its folder:

```bash
git clone <repository-url>
cd <repository-folder>
```

### Option 1: Docker

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/). One command starts the database, the API and the
website, and loads the demo data:

```bash
docker compose up --build
```

| | Address |
|---|---|
| Website | <http://localhost:8080> |
| API | <http://localhost:3000/api> |
| API documentation | <http://localhost:3000/api/docs> |

Port already in use? Create a file named `.env` next to `docker-compose.yml` with another port, for example `WEB_PORT=8081`. The
other two are `API_PORT` and `DB_HOST_PORT`.

### Option 2: Windows without Docker

You need [Node.js 20 or 22](https://nodejs.org) and [PostgreSQL 16](https://www.postgresql.org/download/windows/) (15 works too).

1. Create the databases. The command asks for the password of your `postgres` user:

   ```powershell
   npm run db:create
   ```

2. Double-click **`setup.bat`**. It creates the `.env` files, installs the packages, runs the migrations and loads the demo data.
3. Double-click **`start-dev.bat`**, then open <http://localhost:5173>.

If your database user or password is different, change `DB_USER`, `DB_PASSWORD` and `DB_NAME` in `backend/.env` and run
`setup.bat` again.

### Option 3: VS Code

Open **`SRTD.code-workspace`**, choose **Terminal → Run Task…** and run these tasks in order:

1. *Create database (asks for postgres password)*
2. *Install, migrate and seed*
3. *Start SRTD (API + web app)*

### Option 4: manual setup on any system

Create the databases in `psql` or pgAdmin:

```sql
CREATE USER srtd WITH PASSWORD 'srtd_dev_pw';
CREATE DATABASE srtd OWNER srtd;
CREATE DATABASE srtd_test OWNER srtd;   -- only for the end-to-end tests
```

Backend:

```bash
cd backend
cp .env.example .env        # then set DB_* and JWT_SECRET
npm install
npm run migration:run       # creates the tables
npm run seed                # loads the demo data
npm run start:dev           # http://localhost:3000/api
```

Frontend, in a second terminal:

```bash
cd frontend
cp .env.example .env
npm install
npm run dev                 # http://localhost:5173
```

`npm run seed:admin` in the project folder creates your own Super Admin. It asks for a name, an email and a password.

### Environment variables

The settings are in `backend/.env`. [`backend/.env.example`](backend/.env.example) shows all of them, and the API does not start
if a required one is missing.

| Variable | Purpose |
|---|---|
| `PORT` | API port (default 3000) |
| `DATABASE_URL`, or `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | PostgreSQL connection (`DB_SSL=true` for hosted databases) |
| `JWT_SECRET`, `JWT_EXPIRES_IN` | Secret for the login tokens (production: at least 32 characters) and their lifetime |
| `BCRYPT_ROUNDS` | Cost of the password hashing (10 or more) |
| `CORS_ORIGIN` | Allowed website addresses, separated by commas |
| `SWAGGER_ENABLED` | API documentation at `/api/docs` (off by default in production) |
| `DEFAULT_COUNTRY_CODE` | Used to complete local phone numbers (92 = Pakistan) |
| `UPLOAD_DIR`, `MAX_UPLOAD_MB` | Folder and size limit for evidence files |
| `MATCH_USE_TRGM` | Compares descriptions with `pg_trgm` |
| `SEED_DEMO_PASSWORD` | Password of the demo accounts. Without it, production gets no demo accounts |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_FULL_NAME` | For servers and CI: `seed:admin` uses them instead of asking |
| `TEST_DB_NAME` | Database of the end-to-end tests, emptied on every run. The name must end in `_test` or `_e2e` |

`frontend/.env` holds `VITE_API_URL` (default `/api`) and `VITE_PROXY_TARGET` (address of the API during development).

---

## Demo accounts

All people are invented. The password of every account is **`Demo@1234`**.

| Role | Email | Department |
|---|---|---|
| Super Admin | `admin@srtd.test` | All |
| Department head | `head1@srtd.test` | General Fraud Desk, Phishing and Website Fraud |
| Case officer | `officer2@srtd.test` | General Fraud Desk |
| Reporter | `reporter1@srtd.test` | - |

There are also `head2` to `head4`, `officer1` to `officer7` and `reporter2` to `reporter5`.

**Try this:**
1. Log in as `reporter1`, choose the General Fraud Desk and file a report with the phone number `0333-555 0404` and the
   IBAN `PK00 SYNT 0000 0000 0000 0404`. It is flagged with a score of 100, because it matches earlier voice-clone reports.
2. Log in as `head1` and open the report. The Assignment panel shows which officer got it.
3. Log in as that officer and compare the similar reports.
4. Log in as `admin@srtd.test`, open **System analytics**, choose **Monthly** and click a bar.

---

## Running the tests

```bash
cd backend
npm run lint
npm test                    # 133 unit tests
npm run test:e2e            # 335 end-to-end tests on the separate database srtd_test
```

```bash
cd frontend
npm run lint
npm run build
```

The Postman collection needs the running API with demo data. It has 45 test cases with 218 requests and 364 checks:

```bash
npx newman run postman/SRTD.postman_collection.json -e postman/SRTD.local.postman_environment.json
```

Latest result: [`newman-run.txt`](postman/results/newman-run.txt). The API accepts 300 requests per minute, so wait a minute
before running it again. GitHub Actions runs all of these checks on every push.

<details>
<summary><b>All 45 Postman test cases</b></summary>

| # | Test | Expected |
|---|---|---|
| T01 | Register reporter with valid data | 201 |
| T02 | Register with invalid email and short password | 400 with field messages |
| T03 | Login as reporter | 200, token stored |
| T04 | Login with wrong password | 401 |
| T05 | Report CRUD: create with a seeded phone, read, edit, withdraw | 201 (flagged, score ≥ 50), 200, 200, 204 |
| T06 | Report with future date and negative amount | 400 |
| T07 | `GET /reports` without a token | 401 |
| T08 | Tampered token and expired token | 401 |
| T09 | Reporter requests another reporter's report | 403 |
| T10 | Reporter requests `GET /audit-logs` | 403 |
| T11 | Reporter `POST /cases`, then audit count | 403, count unchanged |
| T12 | Officer `GET /reports/:id/matches` | 200 with shared indicators |
| T13 | Officer case CRUD: create, read, update status, delete | 201, 200, 200, 204 |
| T14 | End-to-end: link report, add action, escalate, reporter reads timeline | 200, 201, LINKED, action visible |
| T15 | Officer `GET /audit-logs` | 200, contains T13/T14 entries, no secrets |
| T16 | Logout, then reuse the old token | 204, then 401 |
| T17 | Register with `role: ADMIN` | 400, role should not exist |
| T18 | Login as head and as officers of two departments | 200 with role and departments |
| T19 | Officer lists reports; opens a report, a case and the members of another department | Own department only; 403, 403, 403 |
| T20 | Officer creates an account; head creates an officer, sends a role, creates a head | 403; 201, 400, 403 |
| T21 | New report is assigned automatically; officer reassigns; head reassigns without and with a reason; history | Least busy officer; 403; 400, 200; both entries kept |
| T22 | Head moves the report to another department | 200; old department 403, its officers 403 until assigned, new head 200, reporter sees no staff names |
| T23 | Audit logs of these steps; delete an entry | Recorded without secrets; 404, no such route |
| T24 | Super Admin creates a department and a head, tries to triage, disables an officer | 201, 201, 403, 200; the officer's token and login: 401 |
| T25 | Reporter chooses a department; unknown department | 201 and an officer is assigned; 400 |
| T26 | Department OTHER: queue, assignment without a department, wrong officer, routing | Waits for a head; 400, 400, 200; officers and reporters 403 |
| T27 | Head escalates a report, tries to assign it, admin assigns it | 200, 403, 200 |
| T28 | Status rules: skip a step, edit or withdraw too late, reject without and with a reason | 409, 409, 409, 400, 200 |
| T29 | Reporter timeline, somebody else's timeline, reporter dashboard | 200, 403, 200 |
| T30 | Officer dashboard, the list behind it, a report of a colleague | Same numbers; 403 |
| T31 | Officer writes an internal note; reporter tries to read it; audit log | 201; 403 and not in the report; logged without its text |
| T32 | Similar reports, limited view of a related report | Score and reasons; what was reported, without the victim |
| T33 | Officer asks the head, asks twice, tries to answer; head answers | 201, 409, 403, 200 |
| T34 | Case from two reports, with one that is already in a case, unlink, lifecycle, closing | 201, 409 and nothing created, UNDER_REVIEW, reports closed, 409 afterwards |
| T35 | Repeated details, search in another notation, related reports and cases, risk level, reporter | Highlighted from 3 reports, found, 200, automatic or chosen, 403 |
| T36 | Head creates an officer, also for a foreign department and with a role; new password and departments; disables the account | 201, 403, 400; 200; the old password and the open session: 401 |
| T37 | Officer reads own results, then those of a colleague; the head reads them | 200, 403; 200 and the same number as in the list of reports |
| T38 | Officers and workload of a department; officer and head of another department try it | 200; 403 |
| T39 | Analytics of a head with filters; a day that does not exist; a foreign department; officer; reporter | 200 and the same totals as the lists; 400; 403; only the own part; 403 |
| T40 | Super Admin: head of two departments, disable, delete a used and an unused department, create an officer, dashboard and analytics of everything | 201, 200, 409, 204, 403, 200 |
| T41 | Audit logs: changes of an account, for head and officer; the entry of a deleted department; delete an entry | Visible, not visible; still there; 404 |
| T42 | Two new reports for two officers with equal workload | One report for each officer |
| T43 | One officer has finished the only open report; a new report arrives | It goes to the officer with less work |
| T44 | Six reports at the same moment; two people assign one report at the same moment | 201 and spread evenly; one open assignment at the end |
| T45 | Investigation actions of all own cases, filter, reporter, another department | 200, 200, 403, empty list |

T24, T27d, T41c, T42 to T44 and most of T40 use the demo Super Admin. For your own one, add
`--env-var "adminEmail=<email>" --env-var "adminPassword=<password>"` to the command. For the expired-token check of T08, set
`ciJwtSecret` in the local environment to your `JWT_SECRET`.

</details>

---

## API overview

There are 85 endpoints under `/api`. Interactive documentation: <http://localhost:3000/api/docs>.

- **Login:** `Authorization: Bearer <token>`
- **Lists:** `page`, `limit` (up to 50), `search` and `sort` (for example `-createdAt`), answered with
  `{ data, meta: { page, limit, total, totalPages } }`
- **Errors:** always `{ statusCode, error, message, path, timestamp }`

| Module | What it does |
|---|---|
| `auth` | Register, log in, log out, own profile, change password |
| `reports` | Reports, evidence, timeline, matches, status, assignment, head review |
| `cases`, `actions`, `notes` | Cases with their reports, investigation actions, internal notes |
| `indicators` | Scammer details, repeated ones, their reports and cases, risk level |
| `departments`, `officers`, `heads`, `users` | Departments, members, staff accounts, workload, performance |
| `analytics`, `dashboard` | Totals, trends, losses, results, dashboards for each role |
| `scam-types`, `audit-logs`, `health` | Scam types, audit log, health check |

<details>
<summary><b>All endpoints with roles and status codes</b></summary>

"Staff" means officers, heads and the Super Admin. Heads reach the records of their departments. Officers reach reports that are
assigned to them or are in a case they lead, and can read the cases of their departments. Everything else is answered with 403.

| Module | Method and path | Who | Codes |
|---|---|---|---|
| Auth | `POST /auth/register` | Public | 201, 400, 409 |
| Auth | `POST /auth/login` | Public | 200, 400, 401 |
| Auth | `POST /auth/logout` | Logged in | 204, 401 |
| Auth | `GET /auth/me` | Logged in | 200, 401 |
| Reports | `POST /reports` | Reporter | 201, 400, 401, 403 |
| Reports | `GET /reports` | Any (reporter sees own) | 200 |
| Reports | `GET /reports/:id` | Owner or staff | 200, 403, 404 |
| Reports | `PATCH /reports/:id` | Owner while SUBMITTED | 200, 400, 403, 409 |
| Reports | `GET /reports/:id/timeline` | Owner or staff | 200, 403, 404 |
| Reports | `PATCH /reports/:id/status` | Officer, head | 200, 400, 403, 409 |
| Reports | `DELETE /reports/:id` | Owner while SUBMITTED, or officer, head | 204, 403, 404, 409 |
| Reports | `POST /reports/:id/evidence` | Owner, or officer, head | 201, 400, 403 |
| Reports | `GET /reports/:id/matches` | Staff | 200, 403 |
| Reports | `GET /reports/:id/matches/:relatedId` (limited view) | Staff | 200, 403, 404 |
| Notes | `GET /reports/:id/notes`, `GET /cases/:id/notes` | Staff | 200, 403, 404 |
| Notes | `POST /reports/:id/notes`, `POST /cases/:id/notes` | Officer, head | 201, 400, 403, 404 |
| Assignment | `GET /reports/unassigned` | Head (own queue), admin | 200, 403 |
| Assignment | `PATCH /reports/:id/assign` | Head, admin | 200, 400, 403, 409 |
| Assignment | `PATCH /reports/:id/escalate` | Head | 200, 400, 403, 409 |
| Assignment | `GET /reports/:id/assignments` | Staff | 200, 403 |
| Assignment | `POST /reports/:id/assignments` (same as `/assign`) | Head, admin | 201, 400, 403, 409 |
| Assignment | `PATCH /reports/:id/department` | Head, admin | 200, 400, 403, 409 |
| Assignment | `POST /reports/:id/head-review` (ask the head) | Officer | 201, 400, 403, 409 |
| Assignment | `PATCH /reports/:id/head-review` (answer) | Head, admin | 200, 400, 403, 409 |
| Cases | `POST /cases` (blank, or with `reportIds`) | Officer, head | 201, 400, 403, 404, 409 |
| Cases | `GET /cases` | Staff | 200 |
| Cases | `GET /cases/:id` | Staff | 200, 403, 404 |
| Cases | `PATCH /cases/:id` | Officer, head | 200, 400, 403, 409 |
| Cases | `DELETE /cases/:id` | Officer, head | 204, 403, 409 |
| Cases | `POST /cases/:id/reports` | Officer, head | 200, 403, 404, 409 |
| Cases | `DELETE /cases/:id/reports/:reportId` | Officer, head | 204, 403, 404 |
| Cases | `POST /cases/:id/actions` | Officer, head | 201, 400, 403, 404 |
| Actions | `GET /actions` (all actions of the own departments) | Staff | 200, 400, 403 |
| Actions | `PATCH /actions/:id` | Officer, head | 200, 400, 403, 404 |
| Intelligence | `GET /indicators` | Staff | 200, 403 |
| Intelligence | `GET /indicators/repeated` (3 or more reports) | Staff | 200, 403 |
| Intelligence | `GET /indicators/:id` | Staff | 200, 403, 404 |
| Intelligence | `GET /indicators/:id/reports` | Staff | 200, 403, 404 |
| Intelligence | `GET /indicators/:id/cases` | Staff | 200, 403, 404 |
| Intelligence | `PATCH /indicators/:id` (risk level) | Staff who can open a report with it | 200, 400, 403, 404 |
| Departments | `GET /departments` | Logged in (reporters: names only) | 200 |
| Departments | `GET /departments/:id` | Members, admin | 200, 403, 404 |
| Departments | `POST /departments` | Admin | 201, 400, 409 |
| Departments | `PATCH /departments/:id` | Admin | 200, 400, 404, 409 |
| Departments | `DELETE /departments/:id` (only an unused one) | Admin | 204, 403, 404, 409 |
| Departments | `GET /departments/:id/officers` | Head of it, admin | 200, 403, 404 |
| Departments | `GET /departments/:id/workload` | Head of it, admin | 200, 403, 404 |
| Departments | `GET /departments/:id/reports` | Members, admin | 200, 403, 404 |
| Departments | `POST /departments/:id/members` | Admin | 201, 400, 404, 409 |
| Departments | `PATCH /departments/:id/members/:userId` | Head of it, admin | 200, 400, 403, 404, 409 |
| Officers | `POST /officers` | Head | 201, 400, 403, 409 |
| Officers | `GET /officers` | Head (own departments), admin (all) | 200, 403 |
| Officers | `GET /officers/:id` | Head of the officer, admin | 200, 403, 404 |
| Officers | `PATCH /officers/:id` | Head of the officer, admin | 200, 400, 403, 404, 409 |
| Officers | `PATCH /officers/:id/status` | Head of the officer, admin | 200, 400, 403, 404, 409 |
| Officers | `GET /officers/:id/performance` | The officer, head of the officer, admin | 200, 400, 403, 404 |
| Heads | `POST /heads` | Admin | 201, 400, 403, 409 |
| Heads | `GET /heads` | Admin | 200, 403 |
| Heads | `GET /heads/:id` | Admin | 200, 403, 404 |
| Heads | `PATCH /heads/:id` | Admin | 200, 400, 403, 404, 409 |
| Heads | `PATCH /heads/:id/status` | Admin | 200, 400, 403, 404, 409 |
| Users | `GET /users` | Head (own members), admin (all) | 200, 403 |
| Users | `GET /users/officers` (who can get a report; with workload for heads and admin) | Staff | 200 |
| Users | `POST /users/officers` (same as `POST /officers`) | Head | 201, 400, 403, 409 |
| Users | `POST /users/heads` (same as `POST /heads`) | Admin | 201, 400, 403, 409 |
| Users | `PATCH /users/:id/status` | Admin (not the own account) | 200, 400, 403, 404, 409 |
| Analytics | `GET /analytics/reports` | Staff | 200, 400, 403 |
| Analytics | `GET /analytics/cases` | Staff | 200, 400, 403 |
| Analytics | `GET /analytics/indicators` | Staff | 200, 400, 403 |
| Analytics | `GET /analytics/losses` | Staff | 200, 400, 403 |
| Analytics | `GET /analytics/departments` | Head (own departments), admin (all) | 200, 400, 403 |
| Analytics | `GET /analytics/officers` | Head (own departments), admin (all) | 200, 400, 403 |
| Scam types | `GET /scam-types` | Logged in | 200 |
| Scam types | `POST /scam-types` | Staff (department: admin only) | 201, 400, 403, 409 |
| Scam types | `PATCH /scam-types/:id` | Staff (department: admin only) | 200, 400, 403, 404 |
| Scam types | `DELETE /scam-types/:id` | Staff | 204, 409 |
| Audit | `GET /audit-logs` | Staff | 200, 403 |
| Dashboard | `GET /dashboard/summary` | Any (scoped by role and department) | 200 |
| Dashboard | `GET /dashboard/hotspots` | Staff | 200 |
| Extras | `GET /health` | Public | 200 |
| Extras | `PATCH /auth/me` (change the name) | Logged in | 200, 400, 401 |
| Extras | `POST /auth/change-password` (ends all other sessions) | Logged in | 200, 400, 401 |
| Extras | `GET /reports/:id/evidence/:evidenceId` (protected download) | Who may open the report | 200, 403, 404 |

All analytics routes accept `from`, `to`, `departmentId`, `scamTypeId`, `officerId`, `reportStatus`, `caseStatus`, `severity` and
`period=WEEK|MONTH`.

</details>

---

## Security and audit trail

| Topic | How it is solved |
|---|---|
| Passwords | Hashed with bcrypt, never returned by the API |
| Login and logout | JWT that is valid for 60 minutes. Logging out makes every earlier token invalid |
| Roles | Checked on the server for every route. Public registration always creates a reporter, and no route changes a role |
| Departments | Checked before the request reaches the controller, and again in the service on the locked record |
| Input | Unknown fields are refused, database queries are parameterised, and files are checked by type, content and size |
| Protection | helmet, CORS only for the website, rate limits, the same login error for a wrong email and a wrong password |
| Privacy | Phone and account numbers are masked in lists. Internal notes never reach reporters |
| Secrets | Only in `.env` files, which Git ignores |

**Audit trail.** Every change is recorded in the same database transaction as the change itself, with the old and the new value.
Refused requests never create a success entry. A database trigger makes the table append-only, and passwords, tokens and full
scammer details are never written to it.

**Token storage.** The token is in `localStorage`, so a refresh keeps the session. A script injected into the page could read it
there. That is why tokens are short-lived and React escapes all output. An httpOnly cookie with CSRF protection would be stronger.

---

## Project structure

```
├── backend/                  NestJS API (TypeScript)
│   ├── src/
│   │   ├── common/           guards, decorators, filters, interceptors, shared rules
│   │   ├── config/           environment check, database settings
│   │   ├── database/         migrations and demo data
│   │   └── auth/ reports/ indicators/ cases/ actions/ notes/ departments/ users/ ...
│   └── test/                 end-to-end tests
├── frontend/                 React app (JavaScript, Vite)
│   └── src/
│       ├── api/              Axios instance and endpoint functions
│       ├── components/       reusable parts of the interface
│       ├── context/          login, notifications, theme
│       ├── hooks/            useApi, useDebounce, usePagination, ...
│       ├── pages/            the screens
│       └── styles/           colours, theme, motion, layout
├── database/                 schema and ER diagram
├── docs/                     report, guides, diagrams, screenshots
├── postman/                  collection, environments, results
├── scripts/                  setup helpers
├── .github/workflows/        GitHub Actions
└── docker-compose.yml        starts everything with one command
```

---

## Deployment

[`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) describes a hosted version: PostgreSQL on Neon, the API on Render and the website on
Vercel. Docker Compose runs the same application on one computer.

---

## Documentation

| Document | Content |
|---|---|
| [Project report](docs/Project_Report.pdf) | The project on 8 pages |
| [Role permissions](docs/ROLE_PERMISSIONS.md) | What each role may do |
| [Database](database/README.md) | Tables, relations and constraints |
| [Deployment](docs/DEPLOYMENT.md) | Hosting step by step |
| [Agile plan](docs/AGILE_PLAN.md) | Backlog and sprints |
| [Viva guide](docs/VIVA_GUIDE.md) | How the important parts work |
| Development phases | [1 Roles and departments](docs/PHASE1_FOUNDATION.md), [2 Reports and assignment](docs/PHASE2_REPORT_MANAGEMENT.md), [3 Investigation](docs/PHASE3_INVESTIGATION.md), [4 Management](docs/PHASE4_MANAGEMENT.md), [5 Final integration](docs/PHASE5_FINAL.md) |

<details>
<summary><b>Course requirements and where to find them</b></summary>

| Requirement | Where |
|---|---|
| 5 or more routes, responsive, search and filter, loading and error states | 28 routes and a 404 page in [`App.jsx`](frontend/src/App.jsx) |
| Reusable components, controlled forms, custom hooks, Context | `frontend/src/components`, `hooks`, `context` |
| 8 or more endpoints in 3 modules | 85 endpoints in 11 modules, [`app.module.ts`](backend/src/app.module.ts) |
| 4 or more related entities with constraints and sample records | 14 entities, migrations and demo data, [`database/`](database/) |
| Login, logout, hashed passwords, protected routes, two roles | `backend/src/auth`, `backend/src/common`, four roles |
| Validation in frontend and backend with clear messages | `frontend/src/utils/validation.js`, DTOs in every backend module |
| CRUD for 2 or more core entities | Reports, cases, scam types |
| One workflow over several entities | Report → match → case → notes and actions → closing → timeline → audit log |
| Audit trail with tests | `backend/src/audit`, `backend/test/audit.e2e-spec.ts`, T10, T11, T15 |
| Postman collection with 10 or more tests | 45 test cases in [`postman/`](postman/) |
| Git, CI, deployment | `.github/workflows/ci.yml`, `docker-compose.yml`, [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) |

</details>

---

## Limitations and future work

- Evidence files are stored on the local disk. A hosted version needs object storage.
- Matching compares exact values, so look-alike spellings of a website are not connected yet.
- Status changes are shown in the app, but there are no email or SMS messages.
- Ideas for later: anonymous reports with a tracking code, and a graph of the connections between cases.

---

## Team and contributions

Semester project for **CS-301L Full Stack Web Development**. The work is planned in three slices, each with backend and frontend:

| Slice | Covers |
|---|---|
| Platform and security | Accounts, roles, departments, audit log, staff management, CI and deployment |
| Reports and detection | Reports, evidence, automatic assignment, matching, scam intelligence |
| Cases and insights | Cases, actions, notes, scam types, dashboards, analytics |

Members and their contributions: [`docs/TEAM_CONTRIBUTIONS.md`](docs/TEAM_CONTRIBUTIONS.md).

---

## Credits

Built with [NestJS](https://nestjs.com), [TypeORM](https://typeorm.io), [PostgreSQL](https://www.postgresql.org),
[React](https://react.dev), [Vite](https://vite.dev), [React Router](https://reactrouter.com),
[Axios](https://axios-http.com), [Bootstrap](https://getbootstrap.com) and [Bootstrap Icons](https://icons.getbootstrap.com),
[Chart.js](https://www.chartjs.org), [class-validator](https://github.com/typestack/class-validator),
[bcryptjs](https://github.com/dcodeIO/bcrypt.js), [helmet](https://helmetjs.github.io), [Joi](https://joi.dev),
[Jest](https://jestjs.io), [Supertest](https://github.com/ladjs/supertest), [Newman](https://github.com/postmanlabs/newman) and
[Mermaid](https://mermaid.js.org). Typefaces: [Lexend](https://www.lexend.com),
[Source Sans 3](https://github.com/adobe-fonts/source-sans) and [Public Sans](https://public-sans.digital.gov), all under the SIL
Open Font License.
