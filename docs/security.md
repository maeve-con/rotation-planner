# Security

## Rules for this app

1. **Nothing from outside is trusted.** Plans, fights and gear are checked against `src/engine/types.ts` before use, with limits on size and length. Bad files are refused.
2. **Never build HTML from text.** React escapes text by default. Don't use `dangerouslySetInnerHTML`.
3. **Strict content policy** in `src-tauri/tauri.conf.json`: only the app's own files can load. No inline scripts and no network from the page. Don't loosen it to make something work.
4. **Small desktop surface.** The page can only list, save and delete its own items (`src-tauri/src/lib.rs`), and use the FF Logs commands and one gear download command. It can't read other files. It can also add a timing report to `data/logs/`, but only when the app runs from this project, with a plain file name and 150 MB at most. IDs become file names, so only `a-z 0-9 - _` are allowed.
   The window only ever shows PPDP's own page (`own_page` in `lib.rs`), and a link or file dropped on it isn't opened.
5. **Safe saves.** Files are written to a temporary file, then swapped in. Save errors are always shown.
6. **The FF Logs key never reaches the page.** See below. The `fetch-fight` script asks for the key each time and never saves it.
7. **No other players' names** in saved fights or reports.

## FF Logs in the app

- The key is in Windows Credential Manager, under `com.ppdp.rotation-planner`. Any program running as the same Windows user could read it, which is true of everything stored there.
- If the app's identifier has changed, the key and saved items are moved over at the first start, and the old copy of the key is deleted. It only looks in folders beside its own named `com.*.rotation-planner`.
- The page can save, use or forget the key, and ask whether there is one. Nothing gives it back.
- A key is tried with FF Logs before it is saved.
- Rust sends requests to two fixed fflogs.com addresses, over HTTPS only, and refuses redirects. Only read queries up to 4,000 characters are allowed.
- A pasted link is never opened. Only the report code and fight number are taken from it, and it must be an fflogs.com link. An imported fight keeps a link built from those two, which only goes to the clipboard when asked. Exported plans don't include it.
- The downloaded fight goes through the same check as an imported file.
- If friends use the app, each needs their own key, or switch to PKCE sign-in.

## Going online

The app itself only contacts fflogs.com, xivgear.app or etro.gg when you paste a gear link, and GitHub for updates. Everything else ships inside it. The dev tools read from GitHub (cactbot and ffxiv-datamining) and XIVAPI (icons), and are never part of the build.

## Updates

- An installed copy asks one fixed GitHub address whether there's a newer version, when it starts or when asked. Nothing about the user is sent.
- It only installs after a click, and only if the file was signed with PPDP's private key. The public key is in `tauri.conf.json`, so the page can't change it.
- An update never touches saved items. They're in `%APPDATA%\com.ppdp.rotation-planner`, away from the program itself. The first start of a new version also copies them to `backups` in that folder, and the last two copies are kept.
- Nobody's plans or logs are in an update. It's built on GitHub from what's in git, and `data/logs/*.json` isn't.
- The private key is a GitHub secret. Whoever has it and the downloads page can put software on every tester's PC, so it never goes in the repo, a chat or a file that's shared.

## Gear links

- A pasted link is never opened. The page checks that it's really on xivgear.app or etro.gg and takes out the ID (`src/gearLinks.ts`).
- Rust (`src-tauri/src/gear.rs`) checks the ID again and builds one of four fixed addresses. HTTPS only, no redirects, 20 seconds and 2 MB at most.
- Nothing about the user is sent: no key, no cookies, only the ID and "PPDP" with its version.
- The reply is treated like any other outside file. Only known items, materia and food numbers are kept. Item names and stats always come from the app's own library, so the set's name is the only text used from the site.

## Mit planner fix, 28 December 2026

**Problem:** names from a log (report title, fight, player, ability) were put into the page as HTML, with no content policy. A report with script in its name could run code, read the FF Logs secret from localStorage, and read files in the home folder.

**Fix in `damage-recap-app`:**

| Change | Where |
|---|---|
| All log text is escaped | `escHtml` in `src/security.js`, used throughout |
| Inline scripts blocked by a content policy; buttons use an approved list | `tauri.conf.json`, `src/security.js` |
| Secret moved to the system credential store; FF Logs requests made by Rust | `src-tauri/src/fflogs.rs` |
| Can only read files you pick or drop on it | `capabilities/default.json` |

An old saved secret is moved over the first time the app starts, then deleted from the old place.

**Test:** a fake report with script in every name ran it 13 times in the old version and 0 times in the new one, including with the content policy off.

## Check before sharing, 1 January 2027

- No known problems in the 107 JavaScript and 430 Rust packages (`npm audit`, and `cargo audit` with the RustSec list). Run both again before a release.
- The largest plan and fight files the app accepts, 12,000 skills with HTML and script in every name, opened in 2 seconds. None of it ran.
- Added the rule about the window only showing its own page, and cut the page's permissions down to asking for the version.

**What's left:**

- **The GitHub account and the signing key are the weakest point.** Whoever gets both can send software to everyone who has PPDP. Use two-factor sign-in, give the token access to one repo only, and replace both if either might have leaked.
- The installer has no paid certificate, so Windows warns about it, and nothing but the download address shows that it's the real one.
- This was a check by PPDP's own maker, not by an outside expert.
