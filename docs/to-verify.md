# To verify

Everything the planner assumes but nobody has confirmed. If something is unsure, it goes here first (rule set 29 December 2026).

**Mark:** `[ ]` not checked, `[~]` sources disagree or only partly checked, `[x]` confirmed (add how and when).
**Where to check:** *Log* means your FF Logs report can answer it, *Game* means test in game, *Docs* means find a better source.
**HIGH** marks every rule about how a job works: what a skill needs, gives, locks out or loses. These change what you'd plan, so check them first. Exact hit delays and animation locks stay normal, because a small error there rarely changes a plan.

## Waiting for game access

The user can't get into the game for now, so everything marked *Game* waits. When it's possible again, start here:

- [ ] **Reaper tooltips while synced to 70 and 80.** Any duty at those levels works, and screenshots are fine. No other source has these potencies, and TEA, UWU and UCoB need them.
  - At both 70 and 80: Slice, Waxing Slice, Shadow of Death, Harpe, Spinning Scythe, Infernal Slice, Whorl of Death, Nightmare Scythe, Blood Stalk, Grim Swathe, Soul Slice, Soul Scythe, Gibbet, Gallows, Unveiled Gibbet, Unveiled Gallows, Guillotine
  - Only at 80: Gluttony, Void Reaping, Cross Reaping, Grim Reaping
  - Also note any skill whose name is different at that level.
- [ ] **Your stats in FRU,** see [Gear](#gear)
- [ ] The rest marked **HIGH**

## Pets (Living Shadow)

- [~] **Real potency compared with listed.** *Game.* We use The Balance's and Xivgear's formula: about 16% **stronger** than your own hit at the same potency, or about 6% stronger once you have Darkside. The Console Games Wiki says about 90% of the listed value, which may be from an older patch. Compare with the dummy numbers below.
- [~] **HIGH:** **Order: Shadowbringer before Edge of Shadow.** *Log.* The Balance, Xivgear and xivanalysis agree. Icy Veins has them the other way round.
- [ ] **HIGH:** **It waits when there's nothing to hit, then carries on where it stopped.** *Log.* The user's belief. The patch 7.4 change from 20s to 22s points the same way. We assume it waits, rather than using up the action.
- [ ] **HIGH:** **It starts, and carries on after downtime or a phase change, when your first hit lands.** *Log.* The Balance says it needs you to attack an enemy. Unsure whether it reacts to the press or the hit, how fast, and whether an auto-attack is enough. We use the hit, with no extra delay, and don't count autos.
- [ ] **HIGH:** **Your hit has to land at least 0.75s after you summon it.** *Log.* From The Balance.
- [ ] **HIGH:** **It carries through a phase change.** *Log.* The user's belief, used now.
- [ ] **HIGH:** **It leaves exactly 22s after you press it.** *Log.* An action started before then still lands.
- [ ] **HIGH:** **First action at 6.8s, then one every 2.18s.** *Log.* From The Balance, marked "about".
- [ ] **Delay from action to damage: 600ms.** *Log.* A placeholder for all five hits.
- [ ] **HIGH:** **Epic Hero and Fated Hero limit the pet too.** *Log or game.* We cap its targets the same way as yours.
- [ ] **Out of range.** *Not modelled.* The Balance says it swaps the next action for Abyssal Drain or Shadowstride, which loses potency.
- [ ] **Level 80 actions and potencies.** *Game.* Only Xivgear has them. Needed for TEA.

## Other pets

For when their jobs are added.

- [~] **Earthly Star's modifier: 118 or 100?** *Game.* Using 118, from Ama's sim. AkhMorning's 5.x page says 100 with a ×1.04 trait.
- [~] **Automaton Queen: 9% or 11% weaker than you?** *Game.* The formulas give about 9%. Icy Veins and The Balance say 11%, without showing how. Using the formulas.
- [ ] **Summoner pets' ×0.88 on main stat.** *Game.* Only in Ama's sim.

## Other tanks

- [x] **Jugular Rip is 220 potency.** Xivgear's code says 240. The game's data and the official job guide both say 220, so 220 is used.
- [ ] **Animation locks.** *Log.* All use 600ms, except Onslaught (800ms, from Xivgear). Primal Rend's is known to be longer, but isn't measured.
- [ ] **Hit delays.** *Log.* Unknown for nearly every Warrior, Gunbreaker and Paladin skill, so they use 600ms. This affects ghosting. A log with that job fills them in.
- [ ] **HIGH:** **Gnashing Fang and Double Down's cooldowns get shorter with skill speed.** *Game.* Xivgear only says so for Double Down.
- [ ] **HIGH:** **Cartridges when Bloodfest ends.** *Game.* We drop to 3 if you have more. Xivgear uses up the bonus ones first, which could leave fewer.
- [x] **Paladin's MP gains.** Riot Blade 1,000, Atonement, Supplication and Sepulchre 400 each, Expiacion and Prominence 500. From The Balance's [current skill page](https://www.thebalanceffxiv.com/jobs/tanks/paladin/skills-overview/), 30 December 2026. The official job guide and XIVAPI only say "Restores MP".
- [x] **Dark Knight's MP gains.** Syphon Strike, Stalwart Soul, Carve and Spit, Abyssal Drain and each Blood Weapon hit 600, Scarlet Delirium, Comeuppance and Torcleaver 200, Impalement 500. From The Balance's [skill page](https://thebalanceffxiv.com/jobs/tanks/dark-knight/skills-overview) for patch 7.5.
- [ ] **HIGH:** **Paladin's spells ignore skill speed.** *Game.*
- [~] **HIGH:** **Wrathful lasts 30s.** *Game.* From Xivgear. Burgeoning Fury's 30s is in the game's own text.
- [ ] **HIGH:** **Guaranteed crits: the bonus from Direct Hit and from crit rate buffs.** *Game.* Three sources agree on the crit rate part. Dummy test: Life Surge with and without Battle Litany should differ by about 6%.

## Dragoon

- [ ] **Animation locks:** 800ms for High Jump, Dragonfire Dive and Elusive Jump, 1500ms for Stardiver. *Log.* From Xivgear.
- [ ] **Spiral Blow's hit delay.** *Log.* Not known, so it uses 600ms. The others are from Xivgear.
- [x] **Piercing Talon keeps Draconian Fire and the combo.** Confirmed by the user, 30 December 2026. Drakesbane gives it for 30s, and Raiden Thrust, Draconian Fury or a wrong melee GCD uses it up.
- [ ] **HIGH:** **A DoT used again early loses all its remaining ticks at once.** *Log.* The user's rule.
- [ ] **A DoT starts when you press the skill, not when it lands.** *Log.* The first tick is random in game, so the difference is small.

## Reaper

- [ ] **HIGH:** **Does a boss dying or changing phase with Death's Design on it give 10 Soul?** *Game.* The user thinks it doesn't, so PPDP gives none. Try it in any Ultimate or Savage with a phase change, and watch the Soul gauge.
- [x] **Any other weaponskill or spell takes away Soul Reaver and Executioner.** From the user, and the game's own trait text says the same.
- [ ] **HIGH:** **What Enshroud locks out.** *Game.* From the user: only Enshroud's GCDs, Shadow of Death, Whorl of Death and Harvest Moon work. The game's text doesn't list it.
- [x] **Using Enshroud loses a Perfectio you haven't used.** The game's trait text says Perfectio Parata ends when Lemure Shroud starts. PPDP now removes it and warns you.
- [ ] **HIGH:** **Blood Stalk during Executioner replaces it,** and Gluttony during Soul Reaver does the same. *Game.* The game only says they can't be up together.
- [ ] **HIGH:** **Enhanced Void and Cross Reaping end with Enshroud.** *Game.* Assumed.
- [ ] **HIGH:** **Plentiful Harvest is ready 6.7s after Arcane Circle.** *Log.* From The Balance. The skill says 6s.
- [ ] **HIGH:** **Immortal Sacrifice lasts 36s after Arcane Circle.** *Log.* The stacks last 30s, but they arrive over the first few seconds.
- [ ] **HIGH:** **Grim Reaping's GCD is 1.5s.** *Game.* Ama's sim says 1.5s and The Balance's skill page 2.5s. Void and Cross Reaping are 1.5s everywhere, and the game describes all three's cooldown in the same words, so 1.5s is likely.
- [ ] **HIGH:** **Shadow of Death's damage lands after 1.16s, but the debuff starts when you press it.** *Log.* From Ama's sim, as are all Reaper's other hit delays. Whorl of Death too.
- [ ] **Two debuff timers.** With three enemies, Shadow of Death on "the other enemy" counts for both others.

## Damage formulas

- [ ] **Level 100 dummy test.** *Game.* Use the numbers below.
- [x] **Weapon part uses 105 for Dark Knight, not 115.** Confirmed 29 December 2026. The game's data says 105, and The Balance's own damage example (Disesteem about 5.1% above Scarlet Delirium) only works out with 105. 115 would give about 3%.
- [~] **Tank attack value at level 70: 105 or 125?** *Game.* Xivgear and Character Panel Refined say 105. Ama's sim says 125. Test with a synced tank in a level 70 duty. Only matters for UCoB and UWU.
- [ ] **Job traits at lower levels.** *Docs.* Xivgear uses ×1.2 and ×1.3 at every level. Not relevant to tanks or melee.
- [ ] **Salted Earth ticks use skill speed.** *Docs.* Xivgear would treat it as spell speed. No difference at 420 skill speed.
- [ ] **HIGH:** **The Edge that starts Darkside doesn't get its own 10%.** *Log or game.*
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

## Gear

- [~] **Phantom Occultum stats: Critical hit, Determination, Tenacity and Skill speed for tanks.** *Game.* Two at 447 and one at 108: confirmed by the Console Games Wiki and Xivgear. The user remembered about 107, and Direct hit instead of Tenacity. Xivgear's code doesn't offer Direct hit to tanks. Check the four rows at Brigid in Phantom Village.
- [ ] **What happens to the small stat when a full one goes to 0.** *Game.* We leave it at 108 until you raise it.
- [ ] **An imported set matches your character sheet.** *Game.* Compare all six stats with food up, out of a party. The calculator matches one Xivgear set and two Etro sets exactly.
- [ ] **HIGH:** **Your stats in FRU match PPDP's.** *Game.* How PPDP lowers gear to item level 735 comes from Xivgear, and every damage number in FRU depends on it. The rules are in [game-formulas.md](game-formulas.md#item-level-sync).
  1. In PPDP, build the set you're really wearing, with your clan and food.
  2. Open Futures Rewritten in PPDP, then open the set. The totals at the bottom are the lowered ones.
  3. In game, go into FRU with item level sync on, eat the food, and compare every stat before anyone else joins. The party bonus raises Strength, so with others in the party compare the substats and weapon damage only.
  4. If something is off, note the item level of each piece. One piece at a time is easiest to compare.
- [x] **Food and potions aren't lowered in a synced fight.** Confirmed by the user, 30 December 2026.
- [x] **A synced relic keeps your chosen stats, each cut to the limit like on any other item.** Confirmed by the user, 30 December 2026.

These are the totals for the main FRU preset of each job, with food and without the party bonus:

| Job | Preset | Strength | Weapon damage | Crit | Determination | Direct hit | Skill speed | Tenacity | GCD |
|---|---|---|---|---|---|---|---|---|---|
| PLD | FRU 2.50 relic | 4884 | 146 | 3138 | 2530 | 1068 | 420 | 1192 | 2.50 |
| WAR | FRU 2.50 relic | 4906 | 146 | 3138 | 2530 | 1068 | 420 | 1192 | 2.50 |
| DRK | FRU 2.50 relic | 4906 | 146 | 3138 | 2530 | 1068 | 420 | 1192 | 2.50 |
| GNB | FRU 2.50 relic | 4884 | 146 | 3138 | 2530 | 1068 | 420 | 1192 | 2.50 |
| DRG | FRU 2.50 FRU weapon | 4938 | 146 | 3076 | 2031 | 2336 | 420 | – | 2.50 |
| RPR | FRU 2.49 relic | 4938 | 146 | 3082 | 2271 | 2115 | 474 | – | 2.49 |

## Timing

- [ ] **Animation lock of 600ms** for every Dark Knight action. *Log.*
- [ ] **Your real ping.** The default is 100ms and can be changed in the side menu. *Game.*
- [ ] **Hit delays never measured, using 600ms:** Unleash, Stalwart Soul, Quietus, Impalement, Flood of Shadow, Abyssal Drain. *Log.*
- [ ] **Unmend's delay** of about 1000ms. *Log.*
- [ ] **HIGH:** **Combo timeout of 30s.** *Game.*
- [ ] **HIGH:** **Same oGCD twice in a row** when its recast is 1.50s or less and the GCD is 2.40s or slower. *Game.* A rule we agreed on, not a game value.
- [ ] **MP comes every 3s from the start.** In game it depends on the server tick, so it can be up to 3s out. *Can't be planned exactly.*
- [ ] **Salted Earth's first timed tick at 1.5s.** Random in game, so this is the middle. *Can't be planned exactly.*
- [ ] **Black Mage has no passive MP regen.** *Docs, when added.*

## Ghosting

- [ ] **HIGH:** **A ghosted GCD still continues the combo.** *Game.* We assume yes.
- [ ] **HIGH:** **A ghosted GCD gives no MP, Blood or Blood Weapon bonus, but uses the stack.** *Game.*

## Buffs and debuffs

- [ ] **HIGH:** **Salted Earth stops at a phase change.** *Log.* The user's rule. In game it is an area on the ground.
- [ ] **HIGH:** **Salted Earth placed with no boss up** still hurts the boss when it appears. *Log or game.*
- [ ] **Every phase counts as a new boss** in UMAD. *Log.*
- [ ] **The Blackest Night's shield breaks.** Assumed, with a tick box on each use. Dark Arts starts straight away, though it really starts when the shield breaks.

## Fights

- [~] **UMAD timings.** *Log.* Cactbot, Thaliak and one kill log agree within a second or two. A second log would settle it.
- [~] **Phase 2 Kefka leaves at 2:52.5.** *Log.* The old import kept him until 3:32, probably because of one late scripted hit. Import the log again to see if the fix works. If he's at 1 HP he may stay a few seconds longer, which we leave out.
- [x] **A kill still counts after the final enrage goes off,** as long as the boss can be targeted and someone is alive. Confirmed by the user, 29 December 2026.
- [ ] **Phase 3 bosses die together** if the kill time is 5:01.5 or earlier. In the log Chaos died 3.7s before Exdeath. Past that, Chaos dies at 5:01.5 and only Exdeath is left.
- [ ] **The gap after an early phase 3 kill stays 4.5s.** *Log.* From one log.
- [ ] **UMAD phase 3 cleave windows,** the first 3s, then 0:34.7 to 1:57.4 into the phase. *Game.* Can both bosses really be reached for all of it?

### UCoB

- [~] **Kill times.** *Log.* From one log, or a bit slower: Twintania 2:10, Nael 1:54, adds 1:32.
- [x] **Twintania leaves at 3:00.** Clees' guide and Materia Raiding agree. Cactbot doesn't have it.
- [~] **Nael leaves at 3:11.9 into her phase.** *Log.* From cactbot. Needs a pull that got that far.
- [~] **The adds enrage 2:20 in.** *Log.* Cactbot marks it "???".
- [~] **Golden Bahamut can be killed until the last enrage hit,** 10s after the first. *Log.*

### FRU, TOP, DSR, TEA and UWU

Every kill time is from one log. A second log for each would settle most of this.

- [~] **FRU P4 can end from the second Morn Afah (2:42) until the enrage (2:55).** *Game.* Two guides ([NAUR](https://naurffxiv.com/ultimate/fru/guide/p4), [dynamis.gg](https://dynamis.gg/fru/p4/)) say the bosses stop at 1 HP before that. Cactbot and Thaliak agree on the enrage. Thaliak has Pandora 1:17 after it, the same gap as the log.
- [~] **FRU's intermission: the Ice Veil can be broken until its enrage** (1:07 after P2 ends). *Log.* The log's group needed nearly all of it. The four crystals count as one enemy.
- [~] **TOP P2: Packet Filter ends when Limitless Synergy finishes, and one boss turns invincible 5s later** (Optimized Passage of Arms). *Log.* The user says about two GCDs of cleave, and those two casts in cactbot are 5.0s apart. After that it counts as one target until both are dead. DoTs and debuffs on the first boss aren't taken off when it dies.
- [ ] **TOP P6: the comets aren't included.** *Log.* Too few hits in the log to be picked up.
- [~] **DSR P4: the eyes leave 1:14 in.** *Log.* From cactbot, which has the enrage landing 12s later.
- [~] **DSR P5: the meteors last 8.7s.** *Log.* From the log. Cactbot has them landing after 14.7s, so a slower group gets the boss back up to 6s later.
- [~] **DSR P7: a kill counts until the third hit of Morn Afah's Edge.** *Docs.* A guide has it killing three players per hit.
- [~] **TEA P3: the last adds stay as long as they can** (Cruise Chaser 25s, Brute Justice 49s). *Log.* Yours probably die sooner, so there's less cleave than shown.
- [~] **TEA P4: a kill counts until the last player is locked away.** *Log.* From cactbot.
- [~] **UWU: Ifrit leaves 2:45 in.** *Log.* Cactbot doesn't have it. Icy Veins says 2:45, and another guide's times fit within a few seconds.
- [ ] **UWU: Ultima's enrage.** *Log.* It depends on the Ultima Aether gauge, not a timer. We assume it starts when she comes back after the third primal, plus 51s. The primals' order is random, and we use the log's.
- [ ] **UWU P4: the Magitek Bits can be hit for 12s.** *Log.* From cactbot. A caster limit break usually kills them sooner.

## Icons

- [ ] **Delirium** should show the 3-stack icon.
- [ ] **Darkside** uses the icon from its older buff. It is only a gauge now.

## Not included at all

Potions and buffs from other players. Positionals always count as hit, and random things such as crits are averaged.
