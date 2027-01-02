# Releasing PPDP

Installers live on a public GitHub page that holds nothing else, a repo called `PuPu-Damage-Planner`. This repo can stay private. Every installed copy looks there when it starts and offers the newest version.

## Each release

1. `npm run set-version -- 0.1.1`
2. Add a `## 0.1.1` part at the top of `CHANGELOG.md`. Testers see it in the app.
3. Commit and push.
4. On GitHub: **Actions > Release > Run workflow**.

It runs the tests, downloads the icons, builds and signs the installer, and publishes it. If anything is missing it stops and says what.

## Set up once

- **The page.** A public repo called `PuPu-Damage-Planner` with a README. Its address is in `src-tauri/tauri.conf.json` and `.github/workflows/release.yml`. Moving it later cuts off every installed copy that still has the old address.
- **The signing key.** `npm run tauri signer generate -- -w "$HOME\.tauri\ppdp.key"`. The public half goes in `src-tauri/tauri.conf.json`. Back up the private half and its password: without them, installed copies can never be updated again.
- **Secrets in this repo** (Settings > Secrets and variables > Actions):

| Name | What |
|---|---|
| `TAURI_SIGNING_PRIVATE_KEY` | Everything in `ppdp.key` |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | Its password |
| `DOWNLOADS_TOKEN` | A fine-grained token. Only the `PuPu-Damage-Planner` repo, only **Contents: read and write**. It runs out, so note the date |

## Bringing back a backup

Close PPDP, then open `%APPDATA%\com.ppdp.rotation-planner`. In `backups\before-<version>`, copy the folders you want (`plans`, `fights`, `gear`, `pulls`, `draft`) over the ones next to `backups`.

## Good to know

- Don't share installers built on your own PC. They can contain folder paths, and those have your Windows user name in them.
- Windows warns about an unknown publisher, because the installer has no paid certificate. The signing key is separate: it only proves that an update is really from here.
- After changing a Rust library, run `npm run licences`.
