# Status

Last updated: 29 December 2026. Version 0.1.0, first prototype.

## Works

- Engine: GCDs, weaving, clipping, cooldowns, charges, combos, MP and Blood, buffs, Living Shadow, Salted Earth, casts, downtime, ghosting
- Timeline with up to 4 rows, drag and drop, copy and paste, undo, zoom
- Potency, PPS and DPS per row, compared with the first row
- Gear per row, with custom sets
- Focus on a time range or phase, starting with any resources
- Skill icons, and tooltips with potency, damage and timing
- MP and Blood graph, buff windows, and Living Shadow's actions on every row
- Combos fill themselves in
- Cleave windows from the log, with "Enemies hit" capped to match
- Save, autosave, export and import
- Import from FF Logs inside the app, with the key saved once. Works with a real UMAD log

## Next

See [TODO.md](../TODO.md).

## To check in game or in a log

See [to-verify.md](to-verify.md).

## Known limits

- No potions, party buffs or positionals yet
- Reapplying a DoT before it ends would count both sets of ticks. Can't happen with Salted Earth. Fix when adding a job with a refreshable DoT
- AoE hits one enemy unless you raise "Enemies hit" on that action
- "Enemies hit" doesn't know how far apart bosses are, only whether they can be hurt
- Phase lengths can't be edited in the app
- Levels other than 100 need their own potencies
- Built and tested on Linux. The user runs it on Windows

## Decision log

| Date | Decision |
|---|---|
| 28 Dec 2026 | Dark Knight in UMAD replaces Monk in DSR as the first test |
| 28 Dec 2026 | Tauri, not Electron, to match the mit planner |
| 28 Dec 2026 | FF Logs through the API only, never browser automation |
| 28 Dec 2026 | `onLand` renamed to `onHit` |
| 28 Dec 2026 | Focused sections accept any resources, and don't copy them from a full plan |
| 28 Dec 2026 | New look: neutral graphite, colour only on skills. Side menu on the right |
| 28 Dec 2026 | Game icons from XIVAPI, downloaded by a script and kept out of git |
| 28 Dec 2026 | Named PPDP (PuPu Damage Planner), with a red version of the mit planner's icon |
| 28 Dec 2026 | The same oGCD can be weaved twice in a row if its recast is 1.50s or less and the GCD is 2.40s or slower |
| 28 Dec 2026 | Combos can't be broken or used out of order. Placing is refused; edits that break one are marked in red |
| 28 Dec 2026 | Each action's potency and damage count as soon as it's placed, not when its hits land |
| 28 Dec 2026 | Salted Earth is treated as a DoT on the boss. Ticks count as they happen, are lost in downtime, and a phase change removes it |
| 28 Dec 2026 | No "can't be used" count on rows. Clipping shows only the total time |
| 28 Dec 2026 | "Enemies hit" is capped by how many bosses can be hurt at that moment. UMAD phase 3 opens to 2 only while Epic Hero and Fated Hero are off |
| 28 Dec 2026 | FF Logs import moved into the app. The key is kept in Windows Credential Manager |
| 29 Dec 2026 | FF Logs doesn't always say when a boss leaves. A boss with no such event leaves at its last hit |
| 29 Dec 2026 | Graph on top, oGCDs below the GCDs, buff windows in a sub-row under them |
| 29 Dec 2026 | Clicking a later combo skill adds the ones before it |
| 29 Dec 2026 | Pet hits count as they land. A pet waits when there's nothing to hit, and loses what it hasn't started when it leaves |
| 29 Dec 2026 | Anything unsure goes in `to-verify.md` |
| 29 Dec 2026 | Living Shadow starts, and carries on after downtime or a phase change, only once you hit something |
| 29 Dec 2026 | App identifier is now `com.ppdp.rotation-planner`, with no personal names anywhere. Saved items and the FF Logs key move over by themselves |
