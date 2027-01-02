# PPDP design spec

PPDP stands for PuPu Damage Planner.

The master copy is `docs/design-spec.md` in the `rotation-planner` repo. Exact data shapes are in `src/engine/types.ts`.

**Goal:** plan an ideal damage rotation for a fight timeline, with as little time between GCDs as possible, and compare alternatives.

## Decided by the user

- Desktop app, for personal use and a few friends as testers. It should end up polished.
- Up to 4 rows: one, plus 3 added with "+". Rows are alternative rotations over the same fight. "+" adds a blank row; duplicating and copy/paste are separate.
- 5s ticks unmarked, 30s ticks labelled.
- Bottom panel: single-target GCDs left, oGCDs middle, AoE and situational GCDs right.
- Side menu that slides in and out, on the right: fights, log import, saved plans.
- Actions on cooldown are blocked. Actions that need a target are blocked during downtime; others can be used to prepare.
- Editing early in a plan shifts everything after it.
- A plan can focus on part of a fight. Only then is the user asked for resources, and they can enter **any** amount, reachable or not, because kill times vary.
- Each row shows total potency, PPS and estimated DPS. Individual DPS only: no party buffs for now.
- Damage that lands after the target is gone ("ghosted") counts as 0.
- Rows can have their own gear, but rarely will. Every job's default set has a 2.50 GCD.
- Custom gear sets show only for the selected job. Sets can come from an Xivgear or Etro link, or be built from the gear library.
- First test case: Dark Knight in UMAD, chosen because it avoids item level sync.
- FF Logs through the official API only.
- Later: import your own rotation from a log and compare it with a plan.

## Chosen by Claude, open to change

- **Gear on rows.** Each row follows the plan's gear unless changed (`gearSetId: null`). Following is shown quietly as "Plan gear". A different set stands out in yellow with "≠". "All rows" sets everything back to one set.
- **Double weaving one oGCD** (the user's rule). If its recast is 1.50s or less and the player's GCD is 2.40s or slower, a repeat waits until it's ready instead of being refused. Edge of Shadow twice in one GCD is the main case. The limits may change: `REPEAT_WEAVE` in `src/engine/simulate.ts`.
- **Cooldowns count down.** A skill on cooldown shows the seconds left, as in game, not the fight time it returns. It counts from the moment the skill would be pressed at the insertion point. Shown in tenths, rounded up.
- **Refuse, then offer.** Placing a skill on cooldown is refused, with a button to place it as soon as it is ready.
- **Combos fill themselves in.** Placing a combo skill too early also adds the skills before it, as few as needed, as one undo step. Its button shows how many, such as "+2". It never breaks or finishes a combo already under way: that's still refused.
- **Broken later actions.** If an edit breaks something later in the row, the edit goes through and the broken action turns red and counts as 0.
- **Fair comparison.** All rows are measured to the same moment: the end of the longest row.
- **Ping.** 25ms is added to each animation lock by default, which is how fast people weave in real logs. At a 2.50s GCD three weaves just fit, and at anything faster they clip. It can be changed in the side menu.

## Look

- **Idea:** a rotation is a rhythm, so the timeline works like a music editor. GCDs are clips on the beat and weaves hang below them.
- **Colour belongs to skills.** Everything else is graphite and bone. The only exceptions are red and amber, for problems, and red for buttons that remove something for good, such as "Forget my key". Don't add accent colours to buttons or headings.
- **Skill colours:** grey-blue basic combo, red Blood, orange burst, blue-violet MP, teal cooldowns, grey utility. Set by `tone` in the job data.
- **Procs** have three ways to plan for them. By default they count as an average. The Luck menu, only shown for jobs with procs, changes how often each kind happens (`procRates` on the plan) or rolls them all once. A single skill can also be set to yes or no (`proc` on the step). A roll is saved as those choices, so a plan never changes by itself.
- **Procs that unlock a skill** save up their chance: at 35%, the third try gives the first one and 5% carries over. Songs do the same with Repertoire. Each one can be decided by hand: `proc` on a step, or `rolls` on a song, one character per chance.
- **Icons:** the game's own, on clips and in the skill panel. If one hasn't been downloaded, the skill's initials show instead.
- **Tooltips:** like the game's. In the panel they show potency, costs and effects. On the timeline they also show that use's time, potency and damage. The text is built from the job data (`src/ui/describe.ts`), so it can't disagree with the engine.
- **Graph:** MP and Blood drawn along the top of each row, in the same colours as the skills that spend them.
- **Damage buffs** each have their own colour, set by `color` on the status in the job data and used for the bar, the label and the details panel. Darkside is purple `#c763f2`. The user's picks for later jobs: Warrior's Surging Tempest (from Storm's Eye) orange, Dragoon's Power Surge green.
- **Row order**, top to bottom: MP and Blood graph, GCDs, oGCDs, then buff bars. A row grows to fit its bars.
- **oGCDs** alternate between two fixed heights, starting high after every GCD: first weave high, second low, third high. Zooming never moves them up or down (the user's rule). They never shrink below 18px, and a stem shows the exact press time.
- **Buff bars** show every status with a `color`, with the game's buff icon (`iconId`). If a skill needs the status, or is free with it, the bar names that skill and is brighter until it's used. This comes from `requires` and `freeWith` on the skills, so it's never listed twice. The part past the last action is faded.
- **Cleave windows** are highlighted in bone across the timeline and labelled "2 targets" on their own line under the phase names. Only bosses that can be targeted count, so UMAD phase 4 (three bosses, one targetable) has none. They are worked out from when bosses are up (`targets`) and when a debuff ties the player to one boss (`locks`), never typed in per phase. "Enemies hit" can't go above that number.
- **Debuffs on the boss** (`debuff` on the status), such as Salted Earth, get a bar too. It is striped during downtime and stops at a phase change. A phase change is when the earlier phase ends in the fight data, and every one counts as a new boss (the user's rule).
- **Kill times** open in a panel under their button, not a window, so the timeline stays in view.
- **End of fight** is a solid black block with a light edge, so it can't be mistaken for striped downtime.
- **Zoom** is minus, a list of sizes, and plus. The middle of the screen stays in place.
- **Cooldowns are checked both ways** (`src/engine/checks.ts`), for clicks and drags. An action can't go where it's still on cooldown, or where it would leave a later use of the same skill on cooldown. While dragging to a time, blocked stretches are red and the line says why. A refused drop offers the closest time that works. Dropping into the chain offers "anyway" instead, for a later use. Other later problems, such as MP, still go through and turn red.
- **Dropping a skill from the panel:** on or close behind the chain, it joins the chain. In empty time, or with Alt held, it's unsnapped.
- **Selecting:** dragging over empty space draws a box and selects what it touches, in one row. Selection is per row.
- **Pasting** joins the chain. Right-clicking in empty time pastes unsnapped at that spot, keeping any gaps inside the copy. A cooldown clash is refused, with "Paste anyway".
- **Side menu folders:** fights are in Ultimates, Savage, Practice and From logs (`category` on the fight). Plans get a folder per fight, made automatically. Which ones are open is remembered on this PC.
- **Lock icon:** closed and filled for snapped, open and outlined for unsnapped.
- **Unsnapped actions** start at their own time, or as soon after as they can. What's after them follows on. When one that holds empty time open is moved or removed, the next action takes over its time, so nothing else moves. With several selected, the first is unsnapped and the rest follow it. They move with their phase when a kill time changes, and are pasted snapped. Pets treat time left empty before one as if you kept attacking.
- **Buff icons on an action** (`boosts` on a hit) are the buffs that raise its damage, critical hit or direct hit chance, or potency when it's pressed. Ones that only make something usable, free or instant aren't shown. For a pet or a damage over time skill, it's every buff that helped at least one of its hits. On the timeline, party buffs use their buff icon (`buffIconId`), and in the panel their skill's.
- **Party buffs** (`party` on a row) store which buff and when, and how long it stayed if it came from a log: what it does comes from `data/party-buffs.json`. The switch is a setting of the app (`partyBuffs`), off by default. Off means the engine never sees them, so every result is exactly what it was before, but they stay in the plan. They move with their phase when a kill time changes, and are copied with the row.
- **Kill times** (`killTimes` on the plan) are counted from the start of the phase, so changing one never changes another. Only phases with `latestKillMs` have one. `usualKillMs` is the starting value, if the latest is unlikely. A focused section moves with its phase.
- **Guessed kill times** come from a report of the user's own pulls, read in one request (`src/engine/guessKills.ts`). A pull that got past a phase gives its real kill time. With fewer than 3 of those, wipes help: how much of the boss was gone, and how long it could be hit. Expected is the middle pull. Fast and slow leave out the fastest and slowest fifth. Pulls stay on this PC (`localStorage`), as times and percentages only. They never change a plan by themselves.
- **Pets** (`summon` on the action) work through a fixed list on their own timer. They start, and carry on after downtime or a phase change, once one of your hits lands. Waiting pushes the rest back, and anything not started when they leave is lost. Past the end of the plan, it's assumed you keep attacking. They carry through a phase change. Their bar shows each action as an icon at the moment it's used. Each AoE action has its own "Enemies hit", set in the details bar (the user's rule: only the player knows if a pet will reach both bosses).
- **Ready buffs** that let you use a skill (`readyFor` on the status) show as a filled label in the details bar, such as "Dark Arts: Ready". Dark Arts is violet `#7a35d6`, Scorn crimson `#b8325f`.
- **Joined skills** in the bottom panel are combos, in order.
- **Adding or moving a GCD** into the middle of a row puts it after the weaves that are there, so they stay with the GCD they were used after. Unsnapped weaves too, unless they wait for later than the next GCD. A weave goes exactly where the line is.
- **The graph** shows every gauge's value at a moment when you point at it.
- **Outlined skills** in the bottom panel get the game's gold dashes: the next step of a combo, or a proc. It shows what works where the next skill would go, so it follows the line on the timeline. Hover one to see why, and how long is left. Of two to pick from, only the stronger one is outlined. Worked out in `src/engine/hints.ts`.
- **Drift:** a skill used late shows how late on its icon, in amber. Select it to see every stretch where it sat ready. Waits under 2.5s, downtime, time before the first use, and time when it couldn't be paid for don't count. Mitigation, movement, Swiftcast and potions are left out.
- **Missed uses** have one list with drift, like XIV Analysis does it: how many times each cooldown was used, out of how many would have fit by the end of the row (from the first use, skipping downtime, with 5s to spare for the last). Skills that only work because of another one, such as Stardiver and Disesteem, have no drift. For them, and for procs, it counts how many were given and how many were used, stack by stack. On the timeline, a missed one has an amber end. Worked out in `src/engine/waste.ts`.
- **What went wrong in a row** is a list under its DPS, one thing per line. The row grows to fit it.
- **On a skill's icon:** charges left at the bottom right, like the game. Combo skills it adds (+1), or a limit break's level, at the top right.
- **Drop-down lists are drawn by the page** (`src/ui/Select.tsx`), never with `<select>`. Its list is a separate system window, and the app froze on Windows when one was opened (1 January 2027). It never happened in Chrome, so the web view is the likely cause.
- **Clipped GCDs** have a list too: when, how much, and what was woven before it.
- **Ghosted hits, lost ticks and lost pet hits** share a list: when the skill was used, when it would have landed, and the potency lost. What the kill cut off is counted and listed too, but never drawn after the end of the fight.
- **Limit breaks** are gold, and as long as they hold you: the cast, then the lock. Levels 2 and 3 each have a button. Level 1 is left out, because nobody uses it. Everyone's limit breaks from a log sit in their own line above the timeline, by job.
- Nothing is drawn after the end of the fight except skills.
- **Speed:** to see which skills work at the line, the row is played once up to there, and every skill is tried and taken back (`tryPlaces`). Playing it again for each skill made long Dragoon rows lag. Each row is only worked out again when it changes.
- **Type:** Encode Sans Semi Condensed, stored in `src/assets/fonts` so it works offline. Figures are fixed width so totals don't jump.
- All colours are variables at the top of `src/ui/styles.css`.

## Timing rules

1. A plan stores the order of actions, never start times, except for **unsnapped** actions (`atMs`). Times are always calculated, in whole milliseconds.
2. An action starts at the earliest legal moment, plus any wait the user added.
3. What happens when something is in the way:

| Obstacle | Result |
|---|---|
| GCD rolling or animation lock | Starts when it ends. GCD delay from weaving is shown as clipping |
| No target, and it's a GCD that needs one | Waits for the target. At the pull it starts early instead, so it lands at the time set under Timing |
| No target, and it's an oGCD that needs one | Refused (waits if before the pull) |
| On cooldown, but a short oGCD that can be double weaved | Waits until it's ready |
| On cooldown, missing a buff | Refused |
| Out of combo order | Refused. Applies to every combo |
| Would break a combo | Refused, with a "Break the combo" button. The details bar has the same choice for actions already placed |
| Not enough Blood | Refused |
| Not enough MP | Refused, but only a warning if one regen tick would cover it |

4. Every damaging action has three moments:
   - **Press:** cooldown and costs are spent. Darkside starts.
   - **Snapshot:** press for instants, half a second before the end for casts. Buffs lock in, and gauges fill.
   - **Impact:** snapshot + application delay. Buffs' time starts here. If nothing can be targeted, the hit is ghosted.

   Gauges and stacks come at the snapshot, and MP at the impact. A ghosted skill still gives them.

## Data

Kept apart by kind. All JSON, never containing code.

| Kind | Where | Notes |
|---|---|---|
| Job below level 100 | `data/levels/<job>.json` | What's different at 90, 80 and 70, each on top of the level above |
| Job | `data/jobs/<job>.<mode>.json` | One per job, patch and mode, because 8.0 splits jobs into Reborn and Evolved |
| Fight | `data/fights/`, or imported | Presets and logs use the same shape. Downtime isn't stored: it is any time with nothing targetable |
| Pulls | With an imported fight, same ID | Each job's casts, hits and buffs from the log, for **Load as…**. Read only when needed. No player names |
| Gear set | `data/gear/`, or saved by the user | Totals, plus the items they come from unless typed in by hand. `main` is the job's main stat, before the party bonus |
| Gear library | `data/gear/library-*.json` | Items, materia and food from the game's data. Made by `npm run build-gear` |
| Plan | Saved by the user | Order of actions, gear, focus. Totals are recalculated on load |

Job data terms worth knowing:

- `gameId`: the number the game uses for the skill. FF Logs uses it too, so it matches log data to our skills. `iconId` is its icon number.
- `onHit` (on Blood Weapon): pays out with each of your GCDs, using up a stack.
- `effects[].at`: whether an effect happens on `press` or `impact`. Gauges always use `press`.
- `effects[].fromPress`: this buff's time starts at the press, not when the skill lands.
- `costs[].freeWith`: a buff that pays the cost instead, such as Dark Arts.
- `litBy`, `litAt`: buffs, or an exact amount of a gauge or stacks, that outline a skill. Combos and Monk's forms don't need it.
- `combo`: the skill that must come right before. Finish one, or let its 30s run out, before starting another, unless the step has `breaksCombo`. A focused section can start mid-combo (`initialState.combos`).
- `preservesCombo`: true means it fits in the middle of the main combo, such as Bloodspiller.
- `comboTrack`: keeps Scarlet Delirium's chain apart from the main combo.
- `on`, `others` (on a status): a debuff that is on one enemy at a time, such as Death's Design.
- `endsOnOtherGcds`, `excludes`, `endsWith`, `startsUp`, `quiet` (on a status): how Reaper's buffs end, clash, begin and are drawn. See the comments in `src/engine/types.ts`.
- `summon`, `ticks`: Living Shadow and Salted Earth.
- `passiveRegen`: 200 MP every 3s. Use `null` for a job without it (Black Mage, as the user understands it; confirm when adding it).
- `unverified`: fields that are blank or approximate.

## Dark Knight and UMAD

- UMAD is level 100, item level 795, so normal gear stats apply.
- Living Shadow's hits check buffs as they happen, ignore Darkside, use different scaling, and can ghost one by one.
- The Blackest Night gives a free Edge only if the shield breaks. That is a tick box on each use, on by default, with how long it takes (4s unless changed). The mit planner could answer it one day.
- Phase lengths depend on the group's damage.
