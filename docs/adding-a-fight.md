# Adding a fight

Built-in fights are stored at their longest, so nothing is missing because a group killed something early. You need one kill log and a short recipe. No enrage logs, unless cactbot has a gap.

## How it works

- **Each phase has its own clock**, starting when its boss can first be hit.
- **Fixed phases** always take the same time. The boss leaves at a set moment, so a kill log shows all of it.
- **Kill phases** end when the boss dies. Their full length comes from [cactbot's timelines](https://github.com/OverlayPlugin/cactbot/tree/main/ui/raidboss/data), which run to the enrage.
- The gap after each phase comes from the log.
- Boss casts come from the log. Any after the kill come from cactbot.

In the app, kill phases get a kill time. The fight is shortened when it's shown (`src/engine/killTimes.ts`). The file itself never changes.

## Steps

1. **Import a kill log** in the app. The fight is saved in `%APPDATA%\com.ppdp.rotation-planner\fights`.
2. **Find the timeline** in cactbot, under `ui/raidboss/data/<expansion>/ultimate` or `raid`. The recipe only needs the last part, such as `07-dt/ultimate/dancing_mad.txt`. A copy is saved in `data/sources/cactbot`.
3. **Write a recipe** in `data/fights/recipes`. Copy `umad.json`. For each phase:

| Field | What to put |
|---|---|
| `category` | For the whole fight: `ultimate` or `savage`. Its folder in the side menu |
| `id` | Same as the log's phases: `p1`, `p2` and so on |
| `from` | Cactbot time when the boss can first be hit (`--targetable--`) |
| `to` | When the boss leaves (`--untargetable--`). For a kill phase, the last moment a kill counts (see below) |
| `endsOnKill` | `true` if killing the boss ends the phase early |
| `enemies` | Names of the bosses you can hit. If the log uses another name, `{ "name": "Omega-M", "log": "omega-2" }` with the log's ID. Leave it empty for an intermission |
| `usualKill` | Optional. The kill time to start with, if the latest one is unlikely. `"log"` uses the log's |
| `windows` | Optional. `"log"` takes each boss's time away from the log instead of cactbot. Use it when bosses come and go separately |
| `sameBoss` | Optional. `true` if it's still the boss from the phase before, so debuffs and DoTs carry over |
| `adds` | Optional. Enemies that die before the phase ends. They stay as long as in the log, or give `from` and `to` |
| `logFrom` | Optional. For a phase FF Logs doesn't have: when it starts, in seconds of the log |
| `earliestKill` | Optional. The boss can't die before this, such as FRU P4 |
| `leavesEarly` | Optional. A boss that has to be dead before the phase ends |
| `extraCasts` | Optional. Casts that cactbot marks with `?` |
| `path` | Optional. For timelines that jump about: the parts in order, such as `[[421.1, 537.6], [600, 633.4]]`. `to` and `usualKill` then count on from the first part |
| `oneTarget` | Optional. Times when each player can only hurt one boss |
| `freezes` | Optional. Times when nobody can act and buffs on players stand still, such as TEA's Temporal Stasis |

   Cactbot jumps ahead between phases, so its times aren't the real fight time. The tool handles that.

4. **Run it:** `npm run build-fight -- data/fights/recipes/umad.json "path\to\item-log-….json"`
5. **Read the table it prints.** Fixed phases should match the log within a second or two. `CHECK` means something is off.
6. **Add the new file** to `src/data.ts`, then run `npm test`.

## When does a kill stop counting?

A boss can be killed for as long as it can be targeted and at least one player is alive, even after its enrage goes off. So use the moment it leaves or everyone dies, not the end of the castbar. Trust cactbot and Thaliak when they roughly agree.

## Is a phase fixed or not?

- Guides usually say which phases have a variable kill time.
- In a report with many pulls, a fixed phase has almost the same length every time.
- Cactbot often notes it, such as "Kefka >15% HP".

## If cactbot has a gap

Some enrages are missing or marked `???` (parts of UWU). Use a wipe that reached that enrage, and take the time the boss left or the enrage landed. Add it to `to-verify.md` until a second log agrees.

A new fight has no timeline for the first weeks. Use prog logs until cactbot adds one.

## Where UMAD's times come from

| Phase | Ends | Full length | Kill log | Other source |
|---|---|---|---|---|
| P1 | Fixed | 3:17.3 | 3:17.8 | [Thaliak](https://thaliak.com/ultimates/umad/): 3:18 |
| P2 | Fixed | 2:52.5 | Import was wrong | Thaliak: 2:52 |
| P3 | Kill | 5:01.5 for the first boss, 5:11.5 for the second | 5:00.0 | Thaliak: 5:01 |
| P4 | Fixed | 2:11.8 | 2:12.0 | Thaliak: 2:12 |
| P5 | Kill | 3:44.8 | 3:38.4 | Thaliak: 3:44 |

- **Total:** 18:42 with P3 ending at 5:01.5, up to 18:52 with the latest P3 kill. Thaliak says 18:45, because it starts P4 3s later. That fits inside the 10s range.
- **Check:** with the log's own kill times, the template ends at 18:34.3, the same as the log.
- **P3:** killing one boss starts a 10s enrage on the other, which can still be killed until it goes off.
- **P5:** the enrage goes off at 3:40.4 and Kefka leaves 4.4s later.

[The Balance](https://www.thebalanceffxiv.com/jobs/casters/red-mage/fight-tips/dancing-mad-ultimate-rdm-guide/) also says P3 and P5 are the only ones that vary.
