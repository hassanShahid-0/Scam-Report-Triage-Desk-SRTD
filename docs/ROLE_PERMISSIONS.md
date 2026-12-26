# Role permission matrix

What each role may do, and with which records. An empty cell means that the API refuses the request with 403.

- **Own departments:** departments with an active membership, as head or as officer.
- **Their reports:** reports assigned to the officer, or in a case the officer leads.
- **Their cases:** cases the officer leads, or with a report assigned to the officer.

## Account

| Permission | Reporter | Officer | Head | Super Admin | API |
|---|---|---|---|---|---|
| Register (the account is always a reporter) | Public | Public | Public | Public | `POST /auth/register` |
| Log in | Public | Public | Public | Public | `POST /auth/login` |
| Log out, read and change the own profile, change the own password | Own | Own | Own | Own | `POST /auth/logout`, `GET /auth/me`, `PATCH /auth/me`, `POST /auth/change-password` |
| Server status | Public | Public | Public | Public | `GET /health` |

## Reports

| Permission | Reporter | Officer | Head | Super Admin | API |
|---|---|---|---|---|---|
| Submit a report | Yes |  |  |  | `POST /reports` |
| List and read reports, timeline, evidence files | Own | Their reports | Own departments | All | `GET /reports`, `GET /reports/:id`, `GET /reports/:id/timeline`, `GET /reports/:id/evidence/:evidenceId` |
| Edit a report | Own, while submitted |  |  |  | `PATCH /reports/:id` |
| Withdraw a report | Own, while submitted | Their reports | Own departments |  | `DELETE /reports/:id` |
| Add evidence | Own, while submitted | Their reports | Own departments |  | `POST /reports/:id/evidence` |
| Change the status |  | Their reports | Own departments |  | `PATCH /reports/:id/status` |
| See similar reports and the match score |  | Their reports; limited view of others | Own departments | All | `GET /reports/:id/matches`, `GET /reports/:id/matches/:relatedId` |
| Read internal notes |  | Their reports | Own departments | All | `GET /reports/:id/notes` |
| Write internal notes |  | Their reports | Own departments |  | `POST /reports/:id/notes` |

## Assignment

| Permission | Reporter | Officer | Head | Super Admin | API |
|---|---|---|---|---|---|
| See the queue of unassigned and OTHER reports |  |  | Own departments and OTHER | All | `GET /reports/unassigned` |
| Assign and reassign a report |  |  | Own departments and OTHER | All | `PATCH /reports/:id/assign`, `POST /reports/:id/assignments` |
| Move a report to another department |  |  | Own departments and OTHER | All | `PATCH /reports/:id/department` |
| Read the assignment history |  | Their reports | Own departments | All | `GET /reports/:id/assignments` |
| Escalate a report to the Super Admin |  |  | Own departments and OTHER |  | `PATCH /reports/:id/escalate` |
| Ask the department head for a decision |  | Their reports | Only where they are an officer |  | `POST /reports/:id/head-review` |
| Answer the question of an officer |  |  | Own departments | All | `PATCH /reports/:id/head-review` |

## Cases and investigation

| Permission | Reporter | Officer | Head | Super Admin | API |
|---|---|---|---|---|---|
| List and read cases, notes and actions |  | Own departments | Own departments | All | `GET /cases`, `GET /cases/:id`, `GET /cases/:id/notes`, `GET /actions` |
| Create a case |  | Own departments | Own departments |  | `POST /cases` |
| Change or delete a case, link and unlink reports |  | Their cases | Own departments |  | `PATCH /cases/:id`, `DELETE /cases/:id`, `POST /cases/:id/reports`, `DELETE /cases/:id/reports/:reportId` |
| Write case notes, record and update actions |  | Their cases | Own departments |  | `POST /cases/:id/notes`, `POST /cases/:id/actions`, `PATCH /actions/:id` |
| Scam intelligence: details, reports and cases of an indicator |  | Own departments, masked | Own departments | All | `GET /indicators`, `GET /indicators/repeated`, `GET /indicators/:id`, `GET /indicators/:id/reports`, `GET /indicators/:id/cases` |
| Set the risk level of an indicator |  | Details in their reports | Own departments | All | `PATCH /indicators/:id` |

## Departments and people

| Permission | Reporter | Officer | Head | Super Admin | API |
|---|---|---|---|---|---|
| List departments | Names only | Own departments | Own departments | All | `GET /departments` |
| Read a department and its reports |  | Own departments | Own departments | All | `GET /departments/:id`, `GET /departments/:id/reports` |
| Create, edit and delete a department |  |  |  | All | `POST /departments`, `PATCH /departments/:id`, `DELETE /departments/:id` |
| See members and workload of a department |  |  | Own departments | All | `GET /departments/:id/officers`, `GET /departments/:id/workload` |
| Add a member to a department |  |  |  | All | `POST /departments/:id/members` |
| End or resume the membership of an officer |  |  | Own departments | All | `PATCH /departments/:id/members/:userId` |
| List and read officers |  |  | Own departments | All | `GET /officers`, `GET /officers/:id` |
| Create an officer |  |  | Own departments |  | `POST /officers`, `POST /users/officers` |
| Edit, disable and enable an officer |  |  | Own departments | All | `PATCH /officers/:id`, `PATCH /officers/:id/status` |
| Results of an officer |  | Own results | Own departments | All | `GET /officers/:id/performance` |
| List, read, create, edit, disable and enable heads |  |  |  | All | `GET /heads`, `POST /heads`, `GET /heads/:id`, `PATCH /heads/:id`, `PATCH /heads/:id/status`, `POST /users/heads` |
| List accounts |  |  | Own departments | All | `GET /users` |
| Choose from the officers who can get work |  | Own departments | Own departments | All | `GET /users/officers` |
| Disable and enable any account except the own one |  |  |  | All | `PATCH /users/:id/status` |

## Overview

| Permission | Reporter | Officer | Head | Super Admin | API |
|---|---|---|---|---|---|
| Dashboard | Own reports | Own work | Own departments | All | `GET /dashboard/summary` |
| Most repeated details |  | Own departments | Own departments | All | `GET /dashboard/hotspots` |
| Analytics: reports, cases, losses, indicators |  | Totals and own results | Own departments | All | `GET /analytics/reports`, `GET /analytics/cases`, `GET /analytics/losses`, `GET /analytics/indicators` |
| Analytics: departments and officers compared |  |  | Own departments | All | `GET /analytics/departments`, `GET /analytics/officers` |
| Audit logs (nobody can change or delete an entry) |  | Own departments | Own departments and accounts of their officers | All | `GET /audit-logs` |

## Scam types

| Permission | Reporter | Officer | Head | Super Admin | API |
|---|---|---|---|---|---|
| List scam types | Yes | Yes | Yes | Yes | `GET /scam-types` |
| Create, edit and delete scam types |  | Yes | Yes | Yes, also the suggested department | `POST /scam-types`, `PATCH /scam-types/:id`, `DELETE /scam-types/:id` |

## How it is enforced

Every request passes these checks on the server. The website only hides what a role cannot use; it decides nothing.

1. `JwtAuthGuard`: valid token, account still active, and no logout or password change since the token was issued (401).
2. `RolesGuard` with `@Roles(...)`: the columns of the tables above (403).
3. `DepartmentScopeGuard` with `@DepartmentScoped(...)`: the record belongs to a department of the user (403).
4. The service: ownership, assignment and status, checked again on the locked row inside the transaction (403 or 409). Lists
   are limited in the SQL query. The rule for reports is in [`common/report-access.ts`](../backend/src/common/report-access.ts).

A change of departments takes effect with the next request.

## Rules about roles

- Registration always creates a reporter. A `role` in the request is rejected with 400.
- Heads create officers and the Super Admin creates heads. No request can change the role of an account, so a head cannot promote
  an officer.
- No API creates a Super Admin. That happens only on the server: with `npm run seed:admin`, or as the demo account of the seed.
- The Super Admin routes reports and manages people, but does not decide on reports or work on cases.

## Tests

[`permissions.e2e-spec.ts`](../backend/test/permissions.e2e-spec.ts) holds the same table for all 85 endpoints. It fails when a route is missing in
the table, when a route works without a login, and when a role is allowed or refused differently. The limits to own, assigned and
department records are tested in [`access.e2e-spec.ts`](../backend/test/access.e2e-spec.ts).
