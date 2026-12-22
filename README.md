# LotDelta

Native Forge issue panel for a synthetic retail recall drill. Open a Jira Task, choose View app actions and select LotDelta. Use the fictional ledger below. The issue description is the source of truth. The panel reads through the current user’s Jira permissions and never writes a result.

The engine in src/frontend/engine.js checks sequence numbers and compares each check with lot inclusion and the most recent receipt or return. The UI in src/frontend/index.jsx filters rows without changing global counts. The generated resolver example is not referenced by the manifest.

Run forge lint in this folder. For the regression suite run npm test in ../candidate after checking the frontend files match. Keep the existing app ID. Deploy to development and repeat the rehearsal before a production release.

# Judge instructions

1. As a Jira Cloud site admin, open the production installation link, select the site and Jira, review read:jira-work and install. Allow a few minutes. Use a test project with Browse, Create and Edit access. No custom fields or external accounts are needed.
2. Create a standard Task named Recall drill. Paste just these eight plain lines into Description and save.

```
1 IN EAST A1
2 IN WEST A1
3 IN SOUTH B2
4 ADD A1
5 CHECK EAST A1
6 CHECK WEST A1
7 RETURN EAST A1
8 ADD B2
```

3. Open the task and choose View app actions → LotDelta. Expect 1 of 3 current (`1 recheck · 1 missing · 1 current (all sites).`). Click Back twice for event 6 (2 of 2). Click Next for 7 (1 of 2). East needs another check after return #7. West stays current. Click Latest for 8. South is missing its first B2 check.
4. Click Gaps only. Select EAST. Only East remains in the table and the active-filter note shows `1 of 3`. Draft handoff still includes South and the summary still covers all three pairs. Reset filters restores all rows. The draft sends nothing.
5. Append both lines below to the same description, save and click Refresh. Expect 3 of 3 current and `All known pairs have a later check`.

```
9 CHECK EAST A1
10 CHECK SOUTH B2
```

6. Change 10 to 12, save and refresh. Expect an error identifying event 10 and no prior results. Restore 10, save and refresh.
7. Create a second Task with this description and open LotDelta.

```
1 ADD Q8
2 IN DELTA Q8
3 CHECK DELTA Q8
4 IN DELTA Q8
5 ADD P2
```

Expect DELTA/Q8 to need rechecking after receipt #4. P2 has no known destination. Optionally add a subtask named LD DELTA Q8 and mark it Done. Refresh the parent. A visible matching subtask can show Done while the gap remains.

Use only synthetic data. Current means the recorded check follows the latest movement and inclusion. Verify records and physical conditions independently. This drill cannot authorize release or closure.


## Screenshots

![Event eight showing East recheck, South missing and West current](docs/LotDelta.png)

[Event six with two current checks](docs/Event-06.png) · [Unknown distribution and a later receipt](docs/Unmapped-lot.png) · [Privacy policy](docs/Privacy.md) · [Terms of service](docs/Terms.md)
