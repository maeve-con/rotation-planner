# PPDP (PuPu Damage Planner)

A Windows app for planning FFXIV damage rotations on a fight's timeline, and comparing up to four side by side. It's an unofficial fan tool.

**[Download the latest version](https://github.com/maeve-con/PuPu-Damage-Planner/releases/latest)** and run the `-setup.exe`. Windows may say the publisher is unknown: choose **More info**, then **Run anyway**. After that, PPDP offers new versions when it starts.

## What it does

- **Every job except healers:** all 17, at levels 100, 90, 80 and 70, with the skills and potencies of each level
- **All seven Ultimates,** with their phases, downtime and boss casts. Kill times can be changed, or guessed from your group's own pulls. Skills and gear are lowered to each fight's level
- **Follows the game's rules:** cooldowns, combos, gauges, weaving, buffs, pets, damage over time and auto-attacks. It says why a skill can't go somewhere, and marks clipping, drift, missed uses and hits that land on nothing
- **Potency and DPS for each row,** and a graph of how much luck can change it
- **Party buffs:** 19 buffs from other players, healers' included, to line your burst up with
- **Your own pulls:** import an FF Logs report and see any supported job in it as a row, next to your plan
- **Gear:** ready-made sets, Xivgear and Etro links, or build your own with materia, food and relic stats

What it leaves out is under [Known limits](docs/status.md#known-limits).

## Using it

### Planning

Click a skill to add it at the blue line, or drag it. Click the timeline to move the line. To put an action at any time without filling the time before it, select it and click **Snapped** in the details bar, or right-click it and choose **Unsnap**. Then drag it or type a time. A skill dragged from the bottom bar into empty time is unsnapped straight away. Hold Alt to do that close to other actions. Select several first to move them together. Clicking a later part of a combo adds the parts before it too, so clicking Souleater adds all three.

Pick a fight in the side menu, and a job at the top. With a log open, the job menu marks the jobs that are in it, and can load their pull.

Turn on **Party buffs** in the side menu, under **Timing**. They then appear at the bottom, next to the skills. Drag one onto a row, drag it along the row to move it, and right-click it for more.

### Shortcuts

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

### Importing a log

Choose **Import from FF Logs** in the side menu. The first time, it asks for an FF Logs client ID and secret (make them at https://www.fflogs.com/api/clients/ with "Public Client" unticked). They're kept in Windows Credential Manager, so you only enter them once. After that, paste a link to one fight, such as `https://www.fflogs.com/reports/CODE?fight=8`.

Then choose **Load it as** and a job to see that pull on the timeline. Right-click an imported log under **Fights** to load another job from it.

### Gear

Click the gear name at the top, or **Plan gear** on a row.

- **From a link:** paste an Xivgear or Etro link and press **Import**. The set opens so you can check it before saving.
- **Your own:** **Build a set** or **Copy and edit** opens the item picker. The percentage next to an item is the change in damage per hit if you swap to it. The bottom shows the change for the whole set, and for your rotation.

In a fight that lowers gear, such as FRU, PPDP lowers your set too and lists presets made for that fight first. Your saved set keeps its full stats.

### Going online

PPDP only goes online to look for a newer version when it starts, to import a log (FF Logs) and to read a gear link (Xivgear, Etro). Your plans and logs stay on your PC.

## Working on the code

It's built with Tauri (Rust), React and TypeScript. You need Node 20.19+, and Rust 1.97+ for the desktop app (`rustup update stable`).

```
git clone https://github.com/maeve-con/rotation-planner.git
cd rotation-planner
npm install
npm run fetch-icons
npm run dev
```

| Command | What it does |
|---|---|
| `npm run dev` | Quickest: open `http://localhost:1420` in a browser. No Rust needed. It can't import logs or gear links |
| `npm run app` | Opens the desktop app, and reloads as you edit |
| `npm run fetch-icons` | Downloads the icons. Run it again after adding a job, buff or gear. It skips ones you have |
| `npm test` | Checks the engine, data and tools |
| `npm run build` | Checks the types and builds the web part |
| `npm run tauri build` | Makes an installer for yourself. To share one, see [docs/releasing.md](docs/releasing.md) |

### Game data

These use saved copies of the game data. `npm run sync -- --apply` downloads them the first time:

| Command | What it does |
|---|---|
| `npm run sync` | Looks for newer cactbot timelines and game data, and says what changed. Saves nothing |
| `npm run sync -- --apply` | Saves them, rebuilds the gear library and potions, and compares every skill with the game's data |
| `npm run check-jobs` | Compares the skills and party buffs with the saved game data at every level, and lists what the game doesn't say. `npm run check-jobs -- DRK 80` checks one job |
| `npm run check-logs` | Plays every pull in `data/logs/` through PPDP's rules, and lists the skills it would refuse. Add a job for details: `npm run check-logs -- RPR` |
| `npm run check-xivapi` | Compares the saved game data with XIVAPI, as a second source |
| `npm run fetch-fight -- "<FF Logs link>"` | The same as importing a log in the app, but saves to `data/logs/` |
| `npm run build-fight -- <recipe> <log fight>` | Builds a built-in fight. See [docs/adding-a-fight.md](docs/adding-a-fight.md) |
| `npm run build-gear`, `build-potions` | Rebuild the gear library and the potions from the saved game data |
| `npm run build-bis` | Rebuilds the FRU gear sets from the published lists |
| `npm run build-synced` | Works out the best gear for the fights below level 100. Run it again after `build-gear` or a change to `data/levels` |
| `npm run licences` | Updates the list of Rust licences. Run it after changing a Rust library |

After a game patch, run `npm run sync -- --apply`, look at the changes with `git diff`, and run `npm test`.

### Icons

The icons belong to Square Enix, so they aren't stored in git. Without them, PPDP shows initials. `npm run fetch-icons` puts them in `src/assets/icons/`.

Square Enix's licence allows non-commercial use with the copyright notice, which is at the bottom of the side menu. Keep it there, and don't charge for the app.

### Docs

- [docs/status.md](docs/status.md): what works, known limits and past decisions
- [docs/design-spec.md](docs/design-spec.md): how the app should behave, and why
- [docs/game-interactions.md](docs/game-interactions.md): how snapshots, buffs, combos and each job work
- [docs/formulas.md](docs/formulas.md): how PPDP works out damage and timing
- [docs/game-formulas.md](docs/game-formulas.md): the game's own formulas and values by level, with sources
- [docs/to-verify.md](docs/to-verify.md): what's assumed but not confirmed yet
- [docs/adding-a-fight.md](docs/adding-a-fight.md): how to add a fight
- [docs/releasing.md](docs/releasing.md): how to put out a new version
- [docs/security.md](docs/security.md): security rules
- [CHANGELOG.md](CHANGELOG.md): what changed in each version

## Credits

PPDP is built on a lot of other people's work: [CREDITS.md](CREDITS.md). The app lists them too, at the bottom of the side menu.

FINAL FANTASY XIV © SQUARE ENIX CO., LTD. All Rights Reserved.
