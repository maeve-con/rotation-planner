# PPDP (PuPu Damage Planner)

A desktop app for planning FFXIV damage rotations against a fight timeline, and comparing up to four side by side. First job: Dark Knight. First fight: Dancing Mad (Ultimate), or UMAD.

## Run it

Needs Node 20.19+ and Rust 1.97+ (`rustup update stable`).

| Command | What it does |
|---|---|
| `npm install` | First time only |
| `npm run dev` | Quickest: open `http://localhost:1420` in a browser. No Rust needed |
| `npm run app` | Opens the desktop app, and reloads as you edit |
| `npm run fetch-icons` | Downloads the skill and buff icons. Run it again after adding a job. It skips ones you have |
| `npm test` | Checks the engine, data and log script |
| `npm run tauri build` | Makes a Windows installer |
| `npm run fetch-fight -- "<FF Logs link>"` | The same as Import from FF Logs in the app, but saves to `data/logs/` |

## Importing a fight

In the desktop app, choose **Import from FF Logs** in the side menu. The first time, it asks for an FF Logs client ID and secret (make them at https://www.fflogs.com/api/clients/ with "Public Client" unticked). They're kept in Windows Credential Manager, so you only enter them once. After that, paste a link to one fight, such as `https://www.fflogs.com/reports/CODE?fight=8`.

This needs `npm run app`. The browser version can't keep a key safely, so it can't import logs.

## Shortcuts

Click a skill to add it at the blue line, or drag it. Click the timeline to move the line. Clicking a later part of a combo adds the parts before it too, so clicking Souleater adds all three.

| Keys | Action |
|---|---|
| Ctrl+Z / Ctrl+Y | Undo / redo |
| Ctrl+C / X / V | Copy / cut / paste actions, including into another row |
| Shift+click, Ctrl+click, Ctrl+A | Select several |
| Delete, arrow keys | Remove, move the line |
| Ctrl+mouse wheel | Zoom |
| Ctrl+S | Save |

## Icons

The skill and buff icons belong to Square Enix, so they aren't stored in git. Its licence allows non-commercial use with the copyright notice, which is at the bottom of the side menu. Keep it there, and don't charge for the app.

## Docs

- [docs/status.md](docs/status.md): what works, what's next, open questions
- [docs/design-spec.md](docs/design-spec.md): decisions and rules
- [docs/formulas.md](docs/formulas.md): formulas, stats and timing values
- [docs/security.md](docs/security.md): security rules, and the mit planner fix
