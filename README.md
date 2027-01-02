# PPDP (PuPu Damage Planner)

A desktop app for planning FFXIV damage rotations against a fight timeline, and comparing up to four side by side. Jobs so far: the four tanks, Dragoon, Reaper, Samurai, Monk, Ninja, Viper, Machinist, Dancer, Bard, Red Mage, Pictomancer, Summoner and Black Mage. Fights: all seven Ultimates, though only UMAD and FRU have the right skills and gear level yet.

## Run it

Needs Node 20.19+ and Rust 1.97+ (`rustup update stable`).

| Command | What it does |
|---|---|
| `npm install` | First time only |
| `npm run dev` | Quickest: open `http://localhost:1420` in a browser. No Rust needed |
| `npm run app` | Opens the desktop app, and reloads as you edit |
| `npm run fetch-icons` | Downloads the job, skill, buff, gear, food and potion icons. Run it again after adding a job or updating the gear. It skips ones you have |
| `npm test` | Checks the engine, data and log script |
| `npm run tauri build` | Makes a Windows installer for yourself. To share one, see [docs/releasing.md](docs/releasing.md) |
| `npm run build-fight -- <recipe> <log fight>` | Builds a built-in fight. See [docs/adding-a-fight.md](docs/adding-a-fight.md) |
| `npm run build-potions` | Rebuilds the potions from the game's data. `npm run sync -- --apply` does this too |
| `npm run build-bis` | Rebuilds the FRU gear presets from the published lists |
| `npm run build-synced` | Works out the best gear for the fights below level 100, for every job. Run it again after `build-gear` or a change to `data/levels` |
| `npm run build-gear` | Rebuilds the gear library from the saved game data. `npm run sync -- --apply` does this too |
| `npm run fetch-fight -- "<FF Logs link>"` | The same as Import from FF Logs in the app, but saves to `data/logs/` |

## Importing a fight

In the desktop app, choose **Import from FF Logs** in the side menu. The first time, it asks for an FF Logs client ID and secret (make them at https://www.fflogs.com/api/clients/ with "Public Client" unticked). They're kept in Windows Credential Manager, so you only enter them once. After that, paste a link to one fight, such as `https://www.fflogs.com/reports/CODE?fight=8`.

This needs `npm run app`. The browser version can't keep a key safely, so it can't import logs.

## Keeping up with the game

The installed app looks for a newer version on PPDP's downloads page when it starts. Nothing is installed until you say so. Other than that, it only goes online when you import a log (FF Logs) or paste a gear link (Xivgear, Etro).

These are for whoever works on the app. They use saved copies, so they work offline too:

| Command | When |
|---|---|
| `npm run sync` | Looks for newer cactbot timelines and game data, and says what changed. Saves nothing |
| `npm run sync -- --apply` | Saves them, rebuilds the gear library and compares every skill with the game's data |
| `npm run check-jobs` | Compares the skills with the saved game data at levels 100, 90, 80 and 70, and lists what the game doesn't say. `npm run check-jobs -- DRK 80` checks one |
| `npm run check-logs` | Plays every pull in `data/logs/` through PPDP's rules, and lists the skills it would refuse. Add a job for details: `npm run check-logs -- RPR` |
| `npm run check-xivapi` | Compares the saved game data with XIVAPI, as a second source |

After an update, look at the changes with `git diff`, run `npm test`, then build the app again.

## Gear

Click the gear name at the top, or **Plan gear** on a row.

- **From a link:** paste an Xivgear or Etro link and press **Import**. The set opens so you can check it before saving. This needs the desktop app.
- **Your own:** **Build a set** or **Copy and edit** opens the item picker. The percentage next to an item is the change in damage per hit if you swap to it. The bottom shows the change for the whole set, and for your rotation.

In a fight that lowers gear, such as FRU, PPDP lowers your set too and lists presets made for that fight first. Your saved set keeps its full stats.

Item data comes from [ffxiv-datamining](https://github.com/xivapi/ffxiv-datamining).

## Shortcuts

Click a skill to add it at the blue line, or drag it. Click the timeline to move the line. To put an action at any time without filling the time before it, select it and click **Snapped** in the details bar, or right-click it and choose **Unsnap**. Then drag it or type a time. A skill dragged from the bottom bar into empty time is unsnapped straight away. Hold Alt to do that close to other actions. Select several first to move them together. Clicking a later part of a combo adds the parts before it too, so clicking Souleater adds all three.

| Keys | Action |
|---|---|
| Ctrl+Z / Ctrl+Y | Undo / redo |
| Ctrl+C / X / V | Copy / cut / paste actions, including into another row |
| Drag over empty space, Shift+click, Ctrl+click, Ctrl+A | Select several. Hold Ctrl while dragging to add to the selection |
| Right-click | Unsnap, copy, paste or remove. On an empty part of a row, paste there |
| Right-click a saved plan | Rename, export or delete |
| Delete, arrow keys | Remove, move the line |
| Ctrl+mouse wheel | Zoom |
| Ctrl+S | Save |

## Icons

`npm run fetch-icons` sorts icons into `src/assets/icons/job/<job>/`, `src/assets/icons/gear/<gear class>/`, `src/assets/icons/gear/weapons/`, `src/assets/icons/food/`, `src/assets/icons/party/` (healers' buffs) and `src/assets/icons/items/` (potions).

The icons belong to Square Enix, so they aren't stored in git. Its licence allows non-commercial use with the copyright notice, which is at the bottom of the side menu. Keep it there, and don't charge for the app.

## Docs

- [docs/status.md](docs/status.md): what works, what's next, open questions
- [docs/design-spec.md](docs/design-spec.md): decisions and rules
- [docs/game-interactions.md](docs/game-interactions.md): how snapshots, DoTs, crits and combos work
- [docs/formulas.md](docs/formulas.md): formulas, stats and timing values
- [docs/releasing.md](docs/releasing.md): how to put out a new version
- [docs/security.md](docs/security.md): security rules, and the mit planner fix

## Credits

PPDP is built on a lot of other people's work: [CREDITS.md](CREDITS.md). The app lists them too, at the bottom of the side menu.
