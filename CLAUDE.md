# For Claude: start here

PPDP (PuPu Damage Planner), an FFXIV damage rotation planner. The repo is still called `rotation-planner`. Read `docs/status.md` first, then only the doc you need:

- `TODO.md` for what to work on next
- `docs/design-spec.md` before changing behaviour or data shapes
- `docs/game-formulas.md` for game stats and formulas by level, with sources
- `docs/formulas.md` before touching how the app calculates damage or timing
- `docs/to-verify.md` for everything assumed but not confirmed
- `docs/security.md` before touching imports, saving, network or Tauri config

## Map

| Path | What |
|---|---|
| `src/engine/` | Pure timing and damage engine. No UI, storage or network code |
| `src/engine/types.ts` | Data shapes and the checks on outside files. The source of truth |
| `src/ui/` | React interface |
| `src/state.ts` | Open plan, undo history, edits |
| `src/storage.ts` | Saving, loading, import, export |
| `src-tauri/` | Desktop shell: store commands (`lib.rs`) and FF Logs (`fflogs.rs`), nothing else |
| `data/` | Job, gear and fight data that ships with the app |
| `tools/` | FF Logs download and conversion, shared by the app (`src/fflogs.ts`) and the `fetch-fight` script |
| `tests/` | Engine and script tests |

## Working rules

- Challenge the user's choices on app and data structure, especially for efficiency and security.
- Never guess a game value. Use `null`, or list the field in the action's `unverified`. If you or the user are unsure how something works, pick the most likely answer, say so, and add it to `docs/to-verify.md` with how to check it. Tick things off there when a log or test confirms them.
- Never automate the FF Logs website in a browser. Use the API only.
- Never put anyone's real name in code, docs, data or commit messages. Write "the user" or "PPDP".
- Keep the app identifier `com.ppdp.rotation-planner`. It decides where saved plans and the FF Logs key live. If it ever changes, `move_from_older` in `lib.rs` moves them, as long as the new one also starts with `com.` and ends with `.rotation-planner`.
- Don't save calculated totals or start times in plans.
- The user asks for "polished". Check UI changes by looking at them.
- `damage-recap-app` (the mit planner) is a separate repo and read-only, except for the security fix the user approved on 28 December 2026.
- Run `npm test` and `npm run build` before calling something done. Update `docs/status.md` and `TODO.md` when things change.
