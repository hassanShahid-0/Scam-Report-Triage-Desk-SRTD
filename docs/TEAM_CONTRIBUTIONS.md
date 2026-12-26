# Team contribution summary

> Fill this in together before the submission. Write only what each person really did: the viva questions follow this table.

| | Member A | Member B | Member C |
|---|---|---|---|
| Name | ____ | ____ | ____ |
| Roll number | ____ | ____ | ____ |
| GitHub account | ____ | ____ | ____ |
| Slice | Platform and security | Reports and detection | Cases and insights |
| Backend work | ____ | ____ | ____ |
| Frontend work | ____ | ____ | ____ |
| Tests and documents | ____ | ____ | ____ |
| Pull requests (links) | ____ | ____ | ____ |
| Can explain in the viva | ____ | ____ | ____ |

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
