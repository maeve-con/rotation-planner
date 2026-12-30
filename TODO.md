# To do

What to work on, most useful first. Tick things off with `[x]`. Anything we're unsure about in the game itself goes in [docs/to-verify.md](docs/to-verify.md), not here.

## Now

- [ ] **You:** import the UMAD log again, press **Save timing report** and give Claude the file
- [ ] **You:** dummy test for pet strength and the damage formulas ([numbers to compare](docs/to-verify.md#dummy-numbers))
- [ ] Replace the placeholder UMAD preset with real timings (needs the report)
- [ ] Fill in the missing hit delays, and check the pet's order and queue (needs the report)

## Next

The order is Claude's suggestion. Move things around as you like.

- [ ] Load your own log as a row, to compare a real pull with a plan
- [ ] Potions
- [ ] Show cooldown drift and unused windows
- [ ] Edit phase lengths in the app
- [ ] Load a gear set from a Xivgear link

## Later

- [ ] Levels 70, 80 and 90. Formulas are in [docs/game-formulas.md](docs/game-formulas.md). Still needed:
  - [ ] Level as a setting on the fight, used by the damage code
  - [ ] Job data by level: potencies, which skills are unlocked, and trait changes. Xivgear's code has most of Dark Knight's
  - [ ] A default gear set for each level
  - [ ] Living Shadow's lists for 80 and 90 (already in the doc)
- [ ] Stat caps for each gear slot when synced down in older Ultimates
- [ ] Patch 8.0 job data for Reborn and Evolved (early access 19 February 2027)
- [ ] More jobs. Buff colours already picked: Warrior's Surging Tempest orange, Dragoon's Power Surge green
- [ ] Positionals (needed for Monk and other melee jobs)
- [ ] Fix DoTs reapplied early, which would count both sets of ticks (needed for jobs with a refreshable DoT)
- [ ] More fights, such as DSR
- [ ] Party buffs (left out on purpose for now)

## Small fixes

- [ ] Pet: swapped actions when it's out of range. The app doesn't know where anyone stands, so this may stay out
- [ ] Delirium should show its 3-stack icon

## Done

See "Works" and the decision log in [docs/status.md](docs/status.md).
