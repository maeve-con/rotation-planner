# To verify

Everything the planner assumes but nobody has confirmed. If something is unsure, it goes here first (rule set 29 December 2026).

**Mark:** `[ ]` not checked, `[~]` sources disagree or only partly checked, `[x]` confirmed (add how and when).
**Where to check:** *Log* means your FF Logs report can answer it, *Game* means test in game, *Docs* means find a better source.

## Pets (Living Shadow)

- [~] **Real potency compared with listed.** *Game.* We use The Balance's and Xivgear's formula: about 16% **stronger** than your own hit at the same potency, or about 6% stronger once you have Darkside. The Console Games Wiki says about 90% of the listed value, which may be from an older patch. Compare with the dummy numbers below.
- [~] **Order: Shadowbringer before Edge of Shadow.** *Log.* The Balance, Xivgear and xivanalysis agree. Icy Veins has them the other way round.
- [ ] **It waits when there's nothing to hit, then carries on where it stopped.** *Log.* The user's belief. The patch 7.4 change from 20s to 22s points the same way. We assume it waits, rather than using up the action.
- [ ] **It starts, and carries on after downtime or a phase change, when your first hit lands.** *Log.* The Balance says it needs you to attack an enemy. Unsure whether it reacts to the press or the hit, how fast, and whether an auto-attack is enough. We use the hit, with no extra delay, and don't count autos.
- [ ] **Your hit has to land at least 0.75s after you summon it.** *Log.* From The Balance.
- [ ] **It carries through a phase change.** *Log.* The user's belief, used now.
- [ ] **It leaves exactly 22s after you press it.** *Log.* An action started before then still lands.
- [ ] **First action at 6.8s, then one every 2.18s.** *Log.* From The Balance, marked "about".
- [ ] **Delay from action to damage: 600ms.** *Log.* A placeholder for all five hits.
- [ ] **Epic Hero and Fated Hero limit the pet too.** *Log or game.* We cap its targets the same way as yours.
- [ ] **Out of range.** *Not modelled.* The Balance says it swaps the next action for Abyssal Drain or Shadowstride, which loses potency.
- [ ] **Level 80 actions and potencies.** *Game.* Only Xivgear has them. Needed for TEA.

## Other pets

For when their jobs are added.

- [~] **Earthly Star's modifier: 118 or 100?** *Game.* Using 118, from Ama's sim. AkhMorning's 5.x page says 100 with a ×1.04 trait.
- [~] **Automaton Queen: 9% or 11% weaker than you?** *Game.* The formulas give about 9%. Icy Veins and The Balance say 11%, without showing how. Using the formulas.
- [ ] **Summoner pets' ×0.88 on main stat.** *Game.* Only in Ama's sim.

## Damage formulas

- [ ] **Level 100 dummy test.** *Game.* Use the numbers below.
- [x] **Weapon part uses 105 for Dark Knight, not 115.** Confirmed 29 December 2026. The game's data says 105, and The Balance's own damage example (Disesteem about 5.1% above Scarlet Delirium) only works out with 105. 115 would give about 3%.
- [~] **Tank attack value at level 70: 105 or 125?** *Game.* Xivgear and Character Panel Refined say 105. Ama's sim says 125. Test with a synced tank in a level 70 duty. Only matters for UCoB and UWU.
- [ ] **Job traits at lower levels.** *Docs.* Xivgear uses ×1.2 and ×1.3 at every level. Not relevant to tanks or melee.
- [ ] **Salted Earth ticks use skill speed.** *Docs.* Xivgear would treat it as spell speed. No difference at 420 skill speed.
- [ ] **The Edge that starts Darkside doesn't get its own 10%.** *Log or game.*
- [ ] **Auto-attack potency of 90**, and that Darkside affects autos. *Game.*
- [ ] **Party bonus of 5%** in your group. *Game.* Check Strength in and out of the party.
- [~] **UMAD item level cap.** *Game.* Two wikis say 795. Our copy of the game's data lists none. The default set is no higher than 795, so its stats shouldn't change. To check, compare your character sheet inside the fight with `docs/formulas.md`.

### Dummy numbers

Solo, no food change, no buffs, with the default 2.50 relic set. Normal hits vary by about 5% either way. If your stats differ, make a custom gear set first and ask for new numbers.

| Hit | Average | Expected range | Critical hit, about |
|---|---|---|---|
| Hard Slash (300) | 18,986 | 18,037 to 19,935 | 30,900 |
| Hard Slash with Darkside | 20,885 | 19,840 to 21,929 | 34,000 |
| Bloodspiller (600) | 37,971 | 36,072 to 39,869 | 61,800 |
| Edge of Shadow (460) | 29,110 | 27,655 to 30,566 | 47,400 |
| Salted Earth tick (50) | 3,163 | 3,005 to 3,321 | 5,100 |
| Auto-attack (90) | 5,608 | 5,328 to 5,888 | 9,100 |
| Pet hit (420) | 32,471 | 30,847 to 34,095 | 52,900 |
| Pet Shadowbringer (570) | 44,070 | 41,867 to 46,274 | 71,700 |
| Pet Disesteem (620) | 47,932 | 45,535 to 50,329 | 78,000 |

Ignore direct hits, which are 25% higher again.

## Timing

- [ ] **Animation lock of 600ms** for every Dark Knight action. *Log.*
- [ ] **Your real ping.** The default is 100ms and can be changed in the side menu. *Game.*
- [ ] **Hit delays never measured, using 600ms:** Unleash, Stalwart Soul, Quietus, Impalement, Flood of Shadow, Abyssal Drain. *Log.*
- [ ] **Unmend's delay** of about 1000ms. *Log.*
- [ ] **Combo timeout of 30s.** *Game.*
- [ ] **Same oGCD twice in a row** when its recast is 1.50s or less and the GCD is 2.40s or slower. *Game.* A rule we agreed on, not a game value.
- [ ] **MP comes every 3s from the start.** In game it depends on the server tick, so it can be up to 3s out. *Can't be planned exactly.*
- [ ] **Salted Earth's first timed tick at 1.5s.** Random in game, so this is the middle. *Can't be planned exactly.*
- [ ] **Black Mage has no passive MP regen.** *Docs, when added.*

## Ghosting

- [ ] **A ghosted GCD still continues the combo.** *Game.* We assume yes.
- [ ] **A ghosted GCD gives no MP, Blood or Blood Weapon bonus, but uses the stack.** *Game.*

## Buffs and debuffs

- [ ] **Salted Earth stops at a phase change.** *Log.* The user's rule. In game it is an area on the ground.
- [ ] **Salted Earth placed with no boss up** still hurts the boss when it appears. *Log or game.*
- [ ] **Every phase counts as a new boss** in UMAD. *Log.*
- [ ] **The Blackest Night's shield breaks.** Assumed, with a tick box on each use. Dark Arts starts straight away, though it really starts when the shield breaks.

## Fights

- [ ] **UMAD preset timings.** Placeholders until a log replaces them. *Log.*
- [ ] **When phase 2 Kefka really leaves.** *Log.* Import the log again.
- [ ] **UMAD phase 3 cleave window,** 7:43.5 to 9:06.5 in the user's log. *Game.* Can both bosses really be reached for all of it?

## Icons

- [ ] **Delirium** should show the 3-stack icon.
- [ ] **Darkside** uses the icon from its older buff. It is only a gauge now.

## Not included at all

Potions, party buffs, positionals, and random things such as crits, which are averaged.
