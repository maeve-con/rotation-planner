# Status

Last updated: 2 January 2027. Version 0.3.0.

## Works

- Jobs: Dark Knight, Warrior, Gunbreaker, Paladin, Dragoon, Reaper, Samurai, Monk, Ninja, Viper, Machinist, Dancer, Bard, Red Mage, Pictomancer, Summoner and Black Mage, at levels 100, 90, 80 and 70. Every skill at every level matches the game's own data (`npm run check-jobs`). Everything up to Monk was also checked against XIVAPI, on 30 December 2026, patch 7.58 (`npm run check-xivapi`): 189 skills, 112 traits, 790 items, food, potions and the item level limits
- Built-in Ultimates, all seven: UMAD, FRU, TOP, DSR (from the checkpoint), TEA, UWU and UCoB, each with the skills, formulas and gear limits of its own level. Changing to a fight of another level swaps skills for what they're called there, such as Edge of Shadow and Edge of Darkness
- Engine: GCDs, weaving, clipping, cooldowns, charges, combos, MP and Blood, buffs, Living Shadow, Salted Earth, casts, downtime, ghosting
- Timeline with up to 4 rows, drag and drop, copy and paste, undo, zoom
- Potency, PPS and DPS per row, compared with the first row
- Gear per row, with custom sets. Every fight that syncs gear has its own sets for every job, and the ones below level 100 are worked out by PPDP (`npm run build-synced`)
- Gear sets from Xivgear and Etro links, and a gear library to build your own: items, materia, food, relic stats and clan, with what each stat does (critical hit rate and damage, GCD and so on), and the change in stats and in your rotation's DPS. Relic stats are picked with arrows and meters like in the game. Items and food are listed by item level, then best damage, then most materia slots
- The details of an action on the timeline show the icon of every buff that makes its damage stronger
- The job menu marks the jobs in the open log, and offers their real pull, your saved plans for that fight, or a blank plan
- Party buffs: a switch next to the 5% party stat bonus, off at first. With it on, 19 buffs from other players can be put on a row, moved, repeated and copied (also from a real pull, with the exact times), and they count in every number. They stay in the plan while it's off
- Focus on a time range or phase, starting with any resources
- Job, skill, gear and food icons, and tooltips with potency, damage and timing
- DPS spread: click a row's DPS for a graph of lucky and unlucky pulls, with σ marks, a line to drag, and how often one row beats another
- Luck menu for jobs with procs (Monk, Dancer, Bard and Red Mage): change how often they happen, or roll them once like a real pull
- MP and Blood graph with the values when you point at it, buff windows, and Living Shadow's actions on every row
- Cast bars on the timeline: how long you cast and when it ends. When you can move is in the details
- Combos fill themselves in, and can only be broken on purpose
- The next step of a combo and skills with a proc are outlined, like in the game
- Skills with charges show how many are left where the next one would go
- Cooldown drift and missed uses, such as 18 of 19: on the timeline, and as a list for each row
- Ghosted hits, lost ticks and lost pet hits as a list too. Click **ghosted**, **lost**, **drift**, **missed** or **clipped** under a row's DPS, then a time to go there
- Limit breaks for every job, levels 2 and 3. An imported log shows yours on your row, and everyone's above the timeline by job, with cast time and damage
- The first GCD starts before the pull, so its damage lands at 0:00.10, or anywhere from 0 to 0.2s
- Cleave windows from the log, with "Enemies hit" capped to match
- Real UMAD timings at full length, with kill times for the phases that end on a kill
- Kill times guessed from your group's own pulls: fast, expected and slow, in the Kill times panel
- Unsnapping actions, to test a moment without filling the time before it
- Drag to select, and paste by right-click, including into another row or later in the fight
- Folders for fights and saved plans. Right-click a plan to rename, export or delete it
- Save, autosave, export and import
- Import from FF Logs inside the app, with the key saved once. Works with a real UMAD log. Or only save timing reports: hit delays, casts, hits and buffs, for checking a job, straight into `data/logs/` when the app runs from the project. A link to a whole report lists its fights, to search and save many at once

- Changing the fight starts a blank plan. Only loading a log as a job opens a plan with something in it. To take skills to another fight, copy and paste them
- Load a real pull: import a log, then **Load it as** a job. If your plan already uses that fight, **Add this pull as a row** puts it next to your own rows. Every skill sits where it really happened, with a note if PPDP wouldn't have allowed it, and what was used before the pull is worked out. Duplicate the row to get a copy you can edit
- Load an imported log as any job in it that PPDP supports: right-click it under Fights, then **Load as…**. Importing measures them all at once, so nothing is downloaded again
- Copy an imported log's link from the same menu, to open it in a browser, or delete the log. Plans that use a deleted log are kept, and open again once it's imported again
- Asks before unsaved work would be replaced (another fight, job or plan) and before a row with actions is deleted
- Looks for updates when it starts, and installs them after a click. See [releasing.md](releasing.md). Not tried with a real release yet
- The Credits window has the licence of every library inside the app, 257 Rust ones included
- `npm run check-logs` plays every saved pull through the rules and lists what PPDP refuses. 221 of 75,265 skills on 2 January 2027, in all seven Ultimates

## To check in game or in a log

See [to-verify.md](to-verify.md).

## Known limits

- Logs imported before 1 January 2027 have to be imported again for **Load as…**, and ones before 2 January 2027 for their link
- Logs imported before 2 January 2027 show your limit break, but not its damage or anyone else's, until they're imported again
- Level 1 limit breaks are left out. One in an imported log only shows above the timeline
- A planned limit break has no damage number, and PPDP doesn't check if the limit gauge is full
- With two of the same job in a log, only the first is kept
- A real pull only fits the fight from its own log. Copies of one can have a few red skills, mostly where luck differed
- A real pull uses the plan's gear, so its DPS is what those skills should do on average, not what the log shows
- Logs imported before 0.3.0 only show the party buffs of the other jobs saved with them. Healers' ones, cards and dance partner ones need a new import
- A row from a log that's already in a saved plan has no party buffs. Load the pull again to get them
- What your own buffs do for the party isn't counted
- Positionals always count as hit
- AoE hits one enemy unless you raise "Enemies hit" on that action
- "Enemies hit" doesn't know how far apart bosses are, only whether they can be hurt
- Kill times can only be set on built-in fights, not imported logs
- Rows in a plan share one job
- Paladin's Requiescat and Divine Might matter, but MP, Oath and defensive skills aren't included for any tank
- Built and tested on Linux. The user runs it on Windows
- The gear library has gear from item level 730 up, gear that was current in each older fight, and the Shadowbringers and Manderville relics
- Lucid Dreaming, Addle and MP aren't included for casters, except Black Mage's MP. For Red Mage, neither are Magick Barrier, Verraise and the melee skills without mana. For Pictomancer, neither are Smudge and the Tempera shields. For Summoner, neither are Radiant Aegis, Rekindle, Lux Solaris, Physick and Resurrection. For Black Mage, neither are Scathe, Fire and Blizzard, Manaward, and the skills that move you or your Ley Lines
- Gear sets with typed stats can't be lowered to a fight's item level, because they have no items
- Gear links were tested with stand-in replies, not from the desktop app itself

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
| 29 Dec 2026 | Built-in fights are stored at their longest and built from a recipe, cactbot and one kill log. Kill times are saved in the plan and shorten the fight when shown. See [adding-a-fight.md](adding-a-fight.md) |
| 29 Dec 2026 | A kill counts until the boss can't be targeted, not until the enrage goes off. UMAD P5 runs to 3:44.8, and P3 to 5:11.5 with 5:01.5 as the starting value |
| 29 Dec 2026 | Unsnapped actions are the one exception to never storing times. Needed to test a single moment without filler |
| 29 Dec 2026 | Cooldowns are checked forwards as well as backwards. A clash with a later use is now refused, not just marked red |
| 30 Dec 2026 | Gear sets keep their items (`build`) as well as their totals. The engine only reads the totals, so sets typed in by hand still work |
| 30 Dec 2026 | The gear library ships with the app, made from the game's data by `npm run build-gear`. No live lookups, so it works offline |
| 30 Dec 2026 | Links are read by ID through fixed addresses in Rust. An imported set opens for a look before it's saved |
| 30 Dec 2026 | Deleting a plan asks first, and can still be undone |
| 30 Dec 2026 | When one row is left it's called Rotation A again, unless the user named it |
| 30 Dec 2026 | A log without your job still imports. Only the timing report needs it |
| 30 Dec 2026 | Job rules go in the job data and the engine stays general: branching combos, GCDs with their own cooldown, guaranteed critical direct hits, stronger versions under a buff, and buffs that raise a gauge's limit |
| 30 Dec 2026 | When the game's data and Xivgear disagree on a potency, the game's data wins |
| 30 Dec 2026 | Jobs with the same armour share one gear library |
| 30 Dec 2026 | The app doesn't go online for data. Dev tools use saved copies, and `npm run sync` is the one place that looks for newer ones |
| 30 Dec 2026 | Changing the job starts a new plan if the open one has skills in it |
| 30 Dec 2026 | Positionals always count as hit |
| 30 Dec 2026 | Party buffs you give count as your own, and what they do for others is ignored |
| 30 Dec 2026 | Crit rate buffs and guaranteed crits raise potency as well as DPS, so both can be used to compare |
| 30 Dec 2026 | A DoT used again early replaces the old one, whose remaining ticks are lost |
| 30 Dec 2026 | Drakesbane finishes the combo you're in. Outside one, it brings the combo used longest ago |
| 30 Dec 2026 | Rules of the game that aren't formulas go in `game-interactions.md` |
| 30 Dec 2026 | A combo can be broken if the user chooses to, one action at a time (`breaksCombo` on the step). It's saved in the plan, not a setting, so a plan works the same for everyone. Breaking starts a new combo. Combo skills still can't be used out of order |
| 30 Dec 2026 | Templates can take each boss's time away from the log, for fights where bosses come and go separately |
| 30 Dec 2026 | UWU's Ultima phase is split at Ultimate Suppression, because damage brings it on early |
| 30 Dec 2026 | A boss that is untargetable or invincible takes no damage from anything, including DoTs already on it |
| 30 Dec 2026 | TOP P2 counts as one target, except for the 5s between Packet Filter ending and one boss turning invincible |
| 30 Dec 2026 | DSR's P1 is left out for good |
| 30 Dec 2026 | Death's Design has one timer for the main enemy and one for the rest, so cleave only gets the 10% on enemies that have it. Shadow of Death can be put on the other enemy (`otherEnemy` on the step) |
| 30 Dec 2026 | Losing Soul Reaver or Executioner is allowed, with a warning. Skills locked out by Enshroud are refused |
| 30 Dec 2026 | Reaper always has all 8 stacks for Plentiful Harvest, and starts with Soulsow |
| 30 Dec 2026 | A cast can start before the pull if it finishes after it, such as Harpe |
| 30 Dec 2026 | FRU's intermission is its own phase, because the Ice Veil can be broken early |
| 30 Dec 2026 | Unchecked rules about how a job works are high priority in `to-verify.md`, because they change plans |
| 30 Dec 2026 | FRU P4 ends on a kill, but not before the second Morn Afah |
| 30 Dec 2026 | Gear is lowered for item level sync when a fight is at level 100. Saved sets keep their full stats, so the same set works in every fight |
| 30 Dec 2026 | FRU gear presets from The Balance's lists on Xivgear, rebuilt with `npm run build-bis`. Changing fight swaps a built-in set for that fight's preset, never one of your own |
| 30 Dec 2026 | Credits are in `data/credits.json`, shown in the app and in `CREDITS.md` |
| 30 Dec 2026 | `check-jobs` also covers levels, range, buff durations and strength, gauge costs and gains, and shared cooldowns. It lists what the game doesn't say |
| 30 Dec 2026 | Every job gets one potion, the newest for its main stat, made from the game's tables. `npm run sync -- --apply` picks up a new grade |
| 30 Dec 2026 | All jobs come before older, synced fights |
| 30 Dec 2026 | Checks that hold for every job live in `tests/jobs.test.ts`, so a new job is covered by itself |
| 31 Dec 2026 | Things that happen by chance, such as Monk's chakra, are planned as averages |
| 31 Dec 2026 | All jobs come first, then one pass in game to check every job's unsure rules |
| 31 Dec 2026 | The DPS spread is calculated exactly, not rolled (Monte Carlo). Luck with critical and direct hits is read off its graph, so the Luck menu is only about procs |
| 31 Dec 2026 | A ninjutsu is one step with its mudra included, so a plan can't have a wrong mudra in it |
| 31 Dec 2026 | Gear stores the main stat as `main` instead of `strength`. Older saved sets are converted when they load |
| 31 Dec 2026 | The first GCD of a fight is timed so its damage lands at 0.1s. One setting for every plan, from 0 to 0.2s |
| 31 Dec 2026 | Machinist's Heat and Battery arrive at the press, because the usual opener calls the Queen right after Excavator |
| 31 Dec 2026 | The Queen keeps to fixed times after the press, unlike Living Shadow, which waits for your hits |
| 31 Dec 2026 | Procs that unlock a skill save up their chance, and every kind starts at 0. So a plan never counts on a lucky first try |
| 31 Dec 2026 | Dancer's steps are part of Standard Step and Technical Step, like mudra in a ninjutsu |
| 31 Dec 2026 | Party buffs only count for what they add to your own damage |
| 31 Dec 2026 | Casts lock in half a second before they end, for every job. Their hits land that much earlier than before |
| 31 Dec 2026 | Casters have no auto-attacks (changed on 2 January 2027: they do). Only Black Mage's MP is counted |
| 31 Dec 2026 | Losing Mana Stacks counts as breaking a combo, so it's refused unless you choose it |
| 31 Dec 2026 | Pictomancer starts a fight with Pom, Hammer and Starry Sky painted |
| 31 Dec 2026 | Summoner's summons use the buffs from when they hit. A demi-summon's four attacks keep to fixed times |
| 31 Dec 2026 | A new summon takes away what's left of the last one, with a warning. It isn't refused, because it can be worth it |
| 1 Jan 2027 | Damage over time starts when the skill lands, with the buffs from the press. Measured in two UMAD logs |
| 1 Jan 2027 | Default ping is 25ms, not 100ms, from how fast people weave in logs |
| 1 Jan 2027 | No healers. Their damage is two GCDs and little else, so there's nothing to plan. Every other job except Blue Mage is in |
| 1 Jan 2027 | Gauges and stacks come when a skill goes off, and MP when its hit lands. A ghosted skill still gives them and continues the combo. Combat starts when the first hit lands |
| 1 Jan 2027 | Every buff's time starts when its skill lands, except a few measured ones |
| 1 Jan 2027 | Salted Earth and other areas on the ground carry on through a phase change |
| 1 Jan 2027 | Real pulls can't be edited, only copied, so what really happened stays as it was |
| 1 Jan 2027 | Levels below 100 wait until the level 100 rules are solid |
| 1 Jan 2027 | Black Mage starts with the 2.50 critical hit set, the strongest one in simulations. The 2.14 and 2.32 sets are still there |
| 1 Jan 2027 | UMAD's kill times stay slower than the logs, because those were from some of the fastest groups |
| 1 Jan 2027 | Paladin's MP isn't tracked, because it's never a problem |
| 1 Jan 2027 | Importing a log keeps every supported job's pull (`pulls`, next to `fights`), without player names |
| 1 Jan 2027 | An import doesn't change the plan's fight while there's unsaved work. It offers to |
| 1 Jan 2027 | The Blackest Night has a time for when its shield breaks. Logs fill it in, plans start at 4s |
| 1 Jan 2027 | Skills are outlined by the game's own list of procs. Where it says nothing, PPDP outlines what helps most |
| 1 Jan 2027 | Drift only counts waits of 2.5s or more, when the skill could have been used |
| 1 Jan 2027 | A GCD added or moved into a row goes after the weaves there, instead of taking them over |
| 1 Jan 2027 | A refused action no longer moves time forward, so weaves after it don't get MP or procs early |
| 1 Jan 2027 | Guessed kill times are offered, never applied by themselves. Wipes only count with fewer than 3 real kills |
| 1 Jan 2027 | UMAD P3 can't be set to end before 4:51.5, because no pull did |
| 1 Jan 2027 | Skills that another skill gives you have no drift. They count as used or missed |
| 1 Jan 2027 | Uses are shown out of how many would have fit, counted from the first use |
| 2 Jan 2027 | Levels 90, 80 and 70 are lists of changes on top of level 100 (`data/levels/`), so a balance patch is fixed in one place |
| 2 Jan 2027 | Numbers at lower levels come from the Korean tables, the only official and current source that has them |
| 2 Jan 2027 | PPDP works out its own gear sets for the old fights, because the published lists use made-up items to stand for synced gear. They were as good or better than 42 of the 46 published sets that could be compared, and within 0.1% of the rest |
| 2 Jan 2027 | Old gear is only offered in the fights it was current in |
| 2 Jan 2027 | Shadowbringers and Manderville relics whose stats you choose are offered in every fight that lowers them. Their earlier steps and older relics have fixed stats, so they're no better than other weapons and are left out |
| 2 Jan 2027 | Each old fight has up to three sets per job: the newest relic, the best older relic the job has for it, and no relic. The strongest comes first |
| 2 Jan 2027 | UWU: Garuda leaves 2.6s sooner, Ifrit 10s sooner, and Lahabrea can be hit. From Thaliak |
| 2 Jan 2027 | A kill during the enrage counts, so TEA P3 and DSR P5 can end as late as it has happened in a log |
