# Team contribution summary

> Taken from the commits and issues of the repository. The viva questions follow this table, so everybody checks their own column.

| | Member A (group leader) | Member B | Member C |
|---|---|---|---|
| Name | Hassan Shahid | Maryam Numan | Imaan Fatima |
| Roll number | 241790 | 241910 | 231693 |
| GitHub account | [hassanShahid-0](https://github.com/hassanShahid-0) | [maryam-numan](https://github.com/maryam-numan) | [231693-hash](https://github.com/231693-hash) |
| Slice | Platform and security | Reports and detection | Cases and insights |
| Backend work | Project setup, environment validation, login and tokens, role and department guards, users, officers, heads, departments, audit log | Migrations and seed data, reports, evidence files, automatic assignment, queue for OTHER, indicator normaliser, matching and scoring, scam intelligence | Cases and actions, case timeline, internal notes, scam types, lifecycle rules, dashboard and hotspots, analytics, officer statistics |
| Frontend work | React setup, routing, API client, contexts and hooks, sidebar and top bar, login, registration and profile, staff and department pages, audit log page | Report form, list and details, evidence upload, assignment queue, match panel, connection graph, scam intelligence pages, filters and tables | Design system and themes, dashboards of all roles, case and action pages, analytics with charts, workload and scam type pages, search window |
| Tests and documents | End-to-end tests for login, access, permissions, staff, audit and validation; CI workflow, Docker, Windows scripts; deployment guide, Phase 1, 2 and 4, role permissions | End-to-end tests for reports, reporters, assignment, intelligence and migrations; database schema and ER diagram | End-to-end tests for analytics and investigation, Postman collection and Newman run; Phase 3 and 5, agile plan, viva guide, project report |
| Pull requests (links) | Merged [#31](https://github.com/hassanShahid-0/Scam-Report-Triage-Desk-SRTD/pull/31); other work as commits on `main` | [#31](https://github.com/hassanShahid-0/Scam-Report-Triage-Desk-SRTD/pull/31); other work as commits on `main` | Commits on `main` |
| Can explain in the viva | Login, roles, department access, audit log, CI and deployment | Report workflow, automatic assignment, normaliser, matching score, database | Case workflow, dashboards and analytics, Postman tests, design system |

The slices are described in [AGILE_PLAN.md](AGILE_PLAN.md).

## Evidence from Git

```powershell
git shortlog -sn --all
```

```powershell
git log --graph --oneline --all
```

The first command counts the commits of each person, the second one draws the commit graph for the screenshot in [board/](board/README.md).
GitHub shows the same under **Insights → Contributors**. A commit counts for the person whose name and email are set in Git on the
computer where it was made:

```powershell
git config user.name
```

```powershell
git config user.email
```

If two people work on one commit, add the second one at the end of the commit message:
`Co-authored-by: Name <email of the GitHub account>`.
