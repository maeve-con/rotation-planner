# For Claude: start here

PPDP (PuPu Damage Planner), an FFXIV damage rotation planner. The repo is still called `rotation-planner`. Read `docs/status.md` first, then only the doc you need:

- `TODO.md` for what to work on next. It's private and not in git, so it may be missing on another computer. Don't link to it from files that are
- `docs/design-spec.md` before changing behaviour or data shapes
- `docs/game-formulas.md` for game stats and formulas by level, with sources
- `docs/game-interactions.md` before changing how skills, buffs or DoTs behave. Add every new rule the user explains
- `docs/formulas.md` before touching how the app calculates damage or timing
- `docs/to-verify.md` for everything assumed but not confirmed
- `docs/adding-a-fight.md` before adding or changing a built-in fight
- `docs/security.md` before touching imports, saving, network or Tauri config

## Map

| Path | What |
|---|---|
| `src/engine/` | Pure timing and damage engine. No UI, storage or network code |
| `src/engine/types.ts` | Data shapes and the checks on outside files. The source of truth |
| `src/ui/` | React interface |
| `src/state.ts` | Open plan, undo history, edits |
| `src/gearLinks.ts` | Reads gear sets from Xivgear and Etro links |
| `src/storage.ts` | Saving, loading, import, export |
| `src-tauri/` | Desktop shell: store commands (`lib.rs`), FF Logs (`fflogs.rs`), gear links (`gear.rs`) and updates (`update.rs`), nothing else |
| `data/` | Job, gear and fight data that ships with the app |
| `tools/` | FF Logs download and conversion, shared by the app (`src/fflogs.ts`) and the `fetch-fight` script |
| `tools/sources.mjs`, `sync.mjs` | The only way dev tools read from the internet. Saved copies are in `data/sources/` and `.cache/` |
| `tests/` | Engine and script tests |

## Working rules

- Challenge the user's choices on app and data structure, especially for efficiency and security.
- Never guess a game value. Use `null`, or list the field in the action's `unverified`. If you or the user are unsure how something works, pick the most likely answer, say so, and add it to `docs/to-verify.md` with how to check it. Tick things off there when a log or test confirms them. That file is written in the first person, as the repo's owner: "I", not "you" or "the user".
- Never automate the FF Logs website in a browser. Use the API only.
- Never put anyone's real name in code, docs, data or commit messages. Write "the user" or "PPDP".
- Keep the app identifier `com.ppdp.rotation-planner`. It decides where saved plans and the FF Logs key live. If it ever changes, `move_from_older` in `lib.rs` moves them, as long as the new one also starts with `com.` and ends with `.rotation-planner`.
- Don't save calculated totals or start times in plans.
- The app must not go online while in use, except for FF Logs, pasted gear links and looking for a newer version. New data goes into the build through `tools/sources.mjs`.
- Levels 90, 80 and 70 are changes on top of level 100, in `data/levels/<job>.json`, each level on top of the one above it. `src/levels.ts` explains the format. A change to a skill in `data/jobs` carries down unless a level changes that field too.
- Run `npm run check-jobs` after changing anything in `data/jobs` or `data/levels`. `npm run check-xivapi` checks the game data itself against XIVAPI. It needs v2.xivapi.com, which Claude's cloud workspace can't reach.
- If there are logs in `data/logs/`, run `npm run check-logs` after changing a rule. A new refusal means the rule is wrong.
- Never edit `data/gear/library-*.json` by hand. Run `npm run build-gear`. The same goes for `data/gear/bis-*.json` and `npm run build-bis`, and `data/gear/synced.json` and `npm run build-synced`.
- Credit every new source or tool in `data/credits.json` and `CREDITS.md`. Add the licence text to `src/assets/licenses.txt` if its work ships inside the app. For Rust libraries, run `npm run licences`.
- Updates must never lose what people saved. New fields in `types.ts` are optional, and old ones are converted, never dropped. `tests/saved/` holds files from older versions that have to keep opening. Never change those to make a test pass.
- Add what testers will notice to the top of `CHANGELOG.md`. Releasing is in `docs/releasing.md`.
- The user asks for "polished". Check UI changes by looking at them.
- `damage-recap-app` (the mit planner) is a separate repo and read-only, except for the security fix the user approved on 28 December 2026.
- Run `npm test` and `npm run build` before calling something done. Update `docs/status.md` and `TODO.md` when things change.
