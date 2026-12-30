# To do

What to work on, most useful first. Tick things off with `[x]`. Anything we're unsure about in the game itself goes in [docs/to-verify.md](docs/to-verify.md), not here.

## Now

- [ ] **You:** import the UMAD log again, press **Save timing report** and give Claude the file
- [x] Item level sync and gear presets for FRU
- [x] Real UMAD timings, with kill times for P3 and P5
- [ ] Guess kill times from a report of your group's pulls: fast, expected and slow, always editable
- [ ] Fill in the missing hit delays, and check the pet's order and queue (needs the report)

## You: when you have the game again

- [ ] **Read Reaper's tooltips in game while synced to 70 and 80** ([which skills](docs/to-verify.md#waiting-for-game-access)). No source has them. Samurai's too, when it's back on
- [ ] dummy test for pet strength and the damage formulas ([numbers to compare](docs/to-verify.md#dummy-numbers))
- [ ] the job rules marked HIGH in [to-verify.md](docs/to-verify.md). Start with Reaper: does moving to the next phase give the 10 Soul from Death's Design?
- [ ] compare your stats in FRU with PPDP's ([steps and numbers](docs/to-verify.md#gear))

## Fights

- [x] UMAD
- [x] UCoB
- [x] TOP, DSR (from the checkpoint. P1 is left out on purpose), TEA and UWU
- [x] FRU

## Jobs

- [x] Tanks: Dark Knight, Warrior, Gunbreaker, Paladin
- [ ] Gear for other stats: Dexterity, Intelligence and Mind, Spell Speed and Piety, and each class's gear library
- [x] Dragoon
- [x] Reaper
- [ ] Other melee: Samurai next (on hold until the open questions are settled), then Monk, Viper, Ninja. Need haste, and gear with Dexterity for Ninja and Viper
- [ ] Ranged: Machinist, then Dancer and Bard. Need chance-based procs
- [ ] Casters: Red Mage, Summoner, Pictomancer, Black Mage. Need the caster damage formula and instant casts
- [ ] Healers: White Mage, Sage, Scholar, Astrologian

## Next

The order is Claude's suggestion. Move things around as you like.

- [ ] Load your own log as a row, to compare a real pull with a plan
- [ ] Potions
- [ ] Show cooldown drift and unused windows
- [x] Load a gear set from an Xivgear or Etro link, and build sets from items inside the app

## Later

- [ ] Levels 70, 80 and 90. Formulas are in [docs/game-formulas.md](docs/game-formulas.md). Still needed:
  - [ ] Level as a setting on the fight, used by the damage code
  - [ ] Job data by level: potencies, which skills are unlocked, and trait changes. Which source covers which level: [game-formulas.md](docs/game-formulas.md#where-lower-level-skill-values-come-from)
  - [ ] Gear presets for TOP, DSR, TEA, UWU and UCoB. Xivgear's list has all five for tanks, TOP and DSR for Reaper, and only FRU for Dragoon. Needs older gear in the library
  - [ ] Living Shadow's lists for 80 and 90 (already in the doc)
- [ ] Patch 8.0 job data for Reborn and Evolved (early access 19 February 2027)
- [ ] More fights, such as Savage. Steps are in [docs/adding-a-fight.md](docs/adding-a-fight.md)
- [ ] Buffs from other players (left out on purpose for now)

## Before sharing the app with anyone

- [ ] Add the licences of every Rust library inside the installer (for example with `cargo about`). The app's Credits window only has the main ones
- [ ] Ask Xivgear if they're happy with PPDP using their gear lists. The list has no licence file

## Small fixes

- [ ] After each game patch, run `npm run sync`
- [ ] Pet: swapped actions when it's out of range. The app doesn't know where anyone stands, so this may stay out
- [ ] Delirium should show its 3-stack icon

## Done

See "Works" and the decision log in [docs/status.md](docs/status.md).
