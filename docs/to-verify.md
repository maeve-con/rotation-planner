# To verify

Everything PPDP assumes that I haven't confirmed yet. If I'm unsure about something, it goes here first.

**Mark:** `[ ]` not checked, `[~]` sources disagree or only partly checked, `[x]` confirmed (add how and when).
**Where to check:** *Log* means an FF Logs report can answer it, *Game* means test in game, *Docs* means find a better source.
**HIGH** marks every rule about how a job works: what a skill needs, gives, locks out or loses. These change what a plan looks like, so I check them first. Exact hit delays and animation locks stay normal, because a small error there rarely changes a plan.

## Waiting for game access

I don't have access to the game right now, so everything marked *Game* waits. When I'm back, I'll start here:

- [ ] **Reaper tooltips while synced to 70 and 80.** Any duty at those levels works. No other source has these potencies, and TEA, UWU and UCoB need them.
  - At both 70 and 80: Slice, Waxing Slice, Shadow of Death, Harpe, Spinning Scythe, Infernal Slice, Whorl of Death, Nightmare Scythe, Blood Stalk, Grim Swathe, Soul Slice, Soul Scythe, Gibbet, Gallows, Unveiled Gibbet, Unveiled Gallows, Guillotine
  - Only at 80: Gluttony, Void Reaping, Cross Reaping, Grim Reaping
  - Also note any skill whose name is different at that level.
- [ ] **My stats in FRU,** see [Gear](#gear)
- [ ] The rest marked **HIGH**

## Pets (Living Shadow)

- [~] **Real potency compared with listed.** *Game.* PPDP uses The Balance's and Xivgear's formula: about 16% **stronger** than my own hit at the same potency, or about 6% stronger once Darkside is up. The Console Games Wiki says about 90% of the listed value, which may be from an older patch. I'll compare it with the dummy numbers below.
- [~] **HIGH:** **Order: Shadowbringer before Edge of Shadow.** *Log.* The Balance, Xivgear and xivanalysis agree. Icy Veins has them the other way round.
- [ ] **HIGH:** **It waits when there's nothing to hit, then carries on where it stopped.** *Log.* I think so, and the patch 7.4 change from 20s to 22s points the same way. PPDP assumes it waits, rather than using up the action.
- [ ] **HIGH:** **It starts, and carries on after downtime or a phase change, when your first hit lands.** *Log.* The Balance says it needs you to attack an enemy. I'm not sure whether it reacts to the press or the hit, how fast, and whether an auto-attack is enough. PPDP uses the hit, with no extra delay, and doesn't count autos.
- [ ] **HIGH:** **Your hit has to land at least 0.75s after you summon it.** *Log.* From The Balance.
- [ ] **HIGH:** **It carries through a phase change.** *Log.* I think so, and PPDP does it this way.
- [ ] **HIGH:** **It leaves exactly 22s after you press it.** *Log.* An action started before then still lands.
- [ ] **HIGH:** **First action at 6.8s, then one every 2.18s.** *Log.* From The Balance, marked "about".
- [ ] **Delay from action to damage: 600ms.** *Log.* A placeholder for all five hits.
- [ ] **HIGH:** **Epic Hero and Fated Hero limit the pet too.** *Log or game.* PPDP caps its targets the same way as yours.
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
- [ ] **HIGH:** **Cartridges when Bloodfest ends.** *Game.* PPDP drops to 3 if you have more. Xivgear uses up the bonus ones first, which could leave fewer.
- [x] **Paladin's MP gains.** Riot Blade 1,000, Atonement, Supplication and Sepulchre 400 each, Expiacion and Prominence 500. From The Balance's [current skill page](https://www.thebalanceffxiv.com/jobs/tanks/paladin/skills-overview/), 30 December 2026. The official job guide and XIVAPI only say "Restores MP".
- [x] **Dark Knight's MP gains.** Syphon Strike, Stalwart Soul, Carve and Spit, Abyssal Drain and each Blood Weapon hit 600, Scarlet Delirium, Comeuppance and Torcleaver 200, Impalement 500. From The Balance's [skill page](https://thebalanceffxiv.com/jobs/tanks/dark-knight/skills-overview) for patch 7.5.
- [ ] **HIGH:** **Paladin's spells ignore skill speed.** *Game.*
- [~] **HIGH:** **Wrathful lasts 30s.** *Game.* From Xivgear. Burgeoning Fury's 30s is in the game's own text.
- [ ] **HIGH:** **Guaranteed crits: the bonus from Direct Hit and from crit rate buffs.** *Game.* Three sources agree on the crit rate part. Dummy test: Life Surge with and without Battle Litany should differ by about 6%.

## Dragoon

- [ ] **Animation locks:** 800ms for High Jump, Dragonfire Dive and Elusive Jump, 1500ms for Stardiver. *Log.* From Xivgear.
- [ ] **Spiral Blow's hit delay.** *Log.* Not known, so it uses 600ms. The others are from Xivgear.
- [x] **Piercing Talon keeps Draconian Fire and the combo.** I confirmed this, 30 December 2026. Drakesbane gives it for 30s, and Raiden Thrust, Draconian Fury or a wrong melee GCD uses it up.
- [ ] **HIGH:** **A DoT used again early loses all its remaining ticks at once.** *Log.* From my own experience.
- [ ] **A DoT starts when you press the skill, not when it lands.** *Log.* The first tick is random in game, so the difference is small.

## Reaper

- [ ] **HIGH:** **Does a boss dying or changing phase with Death's Design on it give 10 Soul?** *Game.* I don't think it does, so PPDP gives none. To test, try it in any Ultimate or Savage with a phase change, and watch the Soul gauge.
- [x] **Any other weaponskill or spell takes away Soul Reaver and Executioner.** I knew this from playing, and the game's own trait text says the same.
- [ ] **HIGH:** **What Enshroud locks out.** *Game.* From my own experience, only Enshroud's GCDs, Shadow of Death, Whorl of Death and Harvest Moon work. The game's text doesn't list it.
- [x] **Using Enshroud loses a Perfectio you haven't used.** The game's trait text says Perfectio Parata ends when Lemure Shroud starts. PPDP now removes it and warns you.
- [ ] **HIGH:** **Blood Stalk during Executioner replaces it,** and Gluttony during Soul Reaver does the same. *Game.* The game only says they can't be up together.
- [ ] **HIGH:** **Enhanced Void and Cross Reaping end with Enshroud.** *Game.* Assumed.
- [ ] **HIGH:** **Plentiful Harvest is ready 6.7s after Arcane Circle.** *Log.* From The Balance. The skill says 6s.
- [ ] **HIGH:** **Immortal Sacrifice lasts 36s after Arcane Circle.** *Log.* The stacks last 30s, but they arrive over the first few seconds.
- [ ] **HIGH:** **Grim Reaping's GCD is 1.5s.** *Game.* Ama's sim says 1.5s and The Balance's skill page 2.5s. Void and Cross Reaping are 1.5s everywhere, and the game describes all three's cooldown in the same words, so 1.5s is likely.
- [ ] **HIGH:** **Shadow of Death's damage lands after 1.16s, but the debuff starts when you press it.** *Log.* From Ama's sim, as are all Reaper's other hit delays. Whorl of Death too.
- [ ] **Two debuff timers.** With three enemies, Shadow of Death on "the other enemy" counts for both others.

## Samurai

- [~] **Gyofu and Fuko spend a Meikyo Shisui stack.** *Game.* I think they do. Using either there is never worth it, so PPDP doesn't allow it and no plan depends on this. The simulators don't settle it: Ama's counts Fuko and Hakaze but not Gyofu, and Xivgear's counts neither. To test, use Meikyo Shisui, then Gyofu, and see if the buff goes from 3 to 2.
- [ ] **HIGH:** **Meikyo Shisui in the middle of a combo.** *Game.* PPDP says a skill from another combo would break the one you're in, and lets you allow it.
- [x] **Kaeshi: Namikiri can be used for 30s after Ogi Namikiri.** I confirmed this, 30 December 2026.
- [~] **HIGH:** **A new iaijutsu replaces a Kaeshi you haven't used.** *Game.* Midare then Tenka Goken loses Kaeshi: Setsugekka. I think so, but still need to check. That Higanbana leaves it alone is assumed.
- [ ] **HIGH:** **Meditate's first tick comes after 3s.** *Game.* 10 Kenki and 1 Meditation each tick, up to 5 ticks. In the game the first one may come sooner, because ticks run on the server's own clock.
- [ ] **HIGH:** **Meditate gives nothing in downtime out of combat.** *Game.* PPDP always counts it, because you stay in combat during an Ultimate.
- [ ] **HIGH:** **Shifu's own GCD isn't shortened by the Fuka it grants.** *Game.* The next one is. Assumed, because a GCD's length is set when you press it.
- [~] **Ogi Namikiri's cast is 1.3s.** *Game.* Both simulators say so. The game's table says 1.8s, and the trait that shortens casts only names iaijutsu.

## Monk

- [ ] **HIGH:** **Chakra from critical hits is an average.** *Can't be planned exactly.* Each weaponskill adds my critical hit rate, about 0.3, and a sure critical hit adds 1. In a real pull The Forbidden Chakra comes a bit sooner or later than planned.
- [ ] **HIGH:** **The party gives about 11 chakra during Brotherhood.** *Log.* Worked out as 7 players with a 20% chance every 2.5s. Only counted with the 5% party bonus on. Xivgear uses the same idea.
- [ ] **HIGH:** **Chakra above 5 when Brotherhood ends are lost.** *Game.* Assumed.
- [~] **HIGH:** **The form after Perfect Balance.** *Game.* PPDP goes by the skill text: Leaping Opo as the third skill leaves me in raptor form. Xivgear leaves no form at all. Test: use three skills with Perfect Balance, no blitz, and look at the form.
- [~] **HIGH:** **Perfect Balance uses up a Formless Fist that's already up.** *Game.* It goes with the first skill. Xivgear does the same, but the game's text doesn't say.
- [~] **HIGH:** **Beast Chakra last 20s after the last one opened.** *Game.* The Balance gives 20s to use the blitz. That each new chakra restarts the timer is assumed.
- [ ] **HIGH:** **Wind's Reply and Six-sided Star don't change the form or use Formless Fist.** *Game.* The game's text doesn't mention forms for either.
- [~] **HIGH:** **Riddle of Fire lasts about 20.7s.** *Log.* Xivgear uses 20.7s and Ama's sim 20.72s. The game says 20s.
- [ ] **Riddle of Wind lasts 15s.** *Log.* Ama's sim measured 15.78s. It only affects auto-attacks.
- [ ] **HIGH:** **Demolish with a Coeurl's Fury left wastes one.** *Game.* The limits of 1, 1 and 2 stacks come from Xivgear.
- [ ] **HIGH:** **Hitting several enemies still gives at most 1 chakra per skill.** *Game.* Assumed.
- [ ] **Hit delays** are all from Ama's sim. *Log.*

## Viper

- [~] **HIGH:** **Each Twinfang and Twinblood follow-up can be used once per coil, in either order.** *Game.* The order only changes the venom bonus.
- [~] **HIGH:** **Follow-ups are lost on the next GCD.** *Game.* Death Rattle, Last Lash, the Legacy skills and the Twinfang and Twinblood skills. Test: use a finisher, then Steel Fangs, and see if Death Rattle still lights up.
- [~] **HIGH:** **Using a different finisher loses the venom I had.** *Game.*
- [ ] **HIGH:** **I have 30s to use the coils after Vicewinder.** *Game.* The game doesn't give a time.
- [ ] **HIGH:** **Vicewinder can't be used again while a coil is left.** *Game.* Assumed.
- [~] **HIGH:** **Vicewinder's 40s cooldown doesn't get shorter with speed or Swiftscaled,** but the 3s GCD after it does. *Game.*
- [ ] **HIGH:** **Coils, Uncoiled Fury and Reawaken don't break the basic combo.** *Game.* Test: Steel Fangs, Vicewinder, then see if Hunter's Sting still lights up.
- [ ] **HIGH:** **Vicewinder, Uncoiled Fury and Writhing Snap work during Reawakened.** *Game.* The four Generation skills replace the basic skills and the coils, so PPDP locks those.
- [~] **HIGH:** **A Generation used out of order gets 480 potency instead of 680.** *Game.* PPDP doesn't allow it unless I choose to break the combo.
- [ ] **Hit delays** are all from Ama's sim. *Log.*

## Ninja

- [~] **HIGH:** **Each mudra takes 0.5s, and the ninjutsu starts a 1.5s GCD.** *Game.* So Fuma Shuriken takes 2s, Raiton 2.5s and Suiton 3s, and skill speed changes none of them.
- [ ] **HIGH:** **Kunai's Bane and Dokumori start when they land,** 1.3s and 1.1s after I press them, and last their full time from there. *Log.* They don't help their own hit.
- [~] **HIGH:** **Dokumori gives its Ninki straight away,** so Bunshin fits right behind it. *Log or game.* For every other skill PPDP gives Ninki when the hit lands.
- [~] **HIGH:** **Kunai's Bane and Meisui both use up Shadow Walker.** *Game.*
- [ ] **HIGH:** **Phantom Kamaitachi and ninjutsu don't use a Bunshin stack.** *Game.* Neither do they end Raiju Ready.
- [~] **HIGH:** **Raiju Ready is lost on any other melee weaponskill,** but not on Throwing Dagger or Phantom Kamaitachi. *Game.*
- [~] **HIGH:** **My shadow uses its own stats,** for Bunshin's hits and Phantom Kamaitachi: job modifier 100 instead of 110, no party bonus, and my own clan bonus. *Game.* That's about 7% less than my own hit. Test: Phantom Kamaitachi and Fuma Shuriken on a dummy, compared by potency.
- [ ] **HIGH:** **Ten Chi Jin stops auto-attacks,** and only ninjutsu work until it's done. *Log.* In game, moving or pressing anything else ends it, so PPDP doesn't allow anything in between.
- [ ] **HIGH:** **Ten Chi Jin's ninjutsu are 1s apart, then 1.5s after the last.** *Log.*
- [ ] **HIGH:** **Doton ticks 6 times, the first 3s after it goes down.** *Log.* The game only says 18s.
- [ ] **HIGH:** **Hollow Nozuchi** hits once for each Death Blossom, Hakke Mujinsatsu in combo, Katon, Goka Mekkyaku or Phantom Kamaitachi used while Doton is down. *Log.*
- [ ] **Animation locks of ninjutsu,** 600ms like most skills. *Log.*
- [ ] **Huton's hit delay** is a guess. The others are all from Ama's sim. *Log.*

## Potions

- [ ] **The 10% includes the party bonus.** *Game.* Only matters in a synced fight, where Strength is low enough for the 10% to be under the limit. From Xivgear. In FRU a potion then gives about 519 instead of 494.
- [ ] **Animation lock 0.65s.** *Log.* From Ama's sim. Xivgear uses 0.6s.

## Damage formulas

- [ ] **Each enemy hit by an AoE rolls its own critical and direct hit.** *Log.* Only matters for the DPS spread.
- [ ] **Level 100 dummy test.** *Game.* Use the numbers below.
- [x] **Weapon part uses 105 for Dark Knight, not 115.** Confirmed 29 December 2026. The game's data says 105, and The Balance's own damage example (Disesteem about 5.1% above Scarlet Delirium) only works out with 105. 115 would give about 3%.
- [~] **Tank attack value at level 70: 105 or 125?** *Game.* Xivgear and Character Panel Refined say 105. Ama's sim says 125. Test with a synced tank in a level 70 duty. Only matters for UCoB and UWU.
- [ ] **Job traits at lower levels.** *Docs.* Xivgear uses ×1.2 and ×1.3 at every level. Not relevant to tanks or melee.
- [ ] **Salted Earth ticks use skill speed.** *Docs.* Xivgear would treat it as spell speed. No difference at 420 skill speed.
- [ ] **HIGH:** **The Edge that starts Darkside doesn't get its own 10%.** *Log or game.*
- [ ] **Auto-attack potency of 90**, and that Darkside affects autos. *Game.*
- [ ] **Party bonus of 5%.** *Game.* Compare Strength in and out of the party.
- [~] **UMAD item level cap.** *Game.* Two wikis say 795. The copy of the game's data in this repo lists none. The default set is no higher than 795, so its stats shouldn't change. To check, compare my character sheet inside the fight with `docs/formulas.md`.

### Dummy numbers

Solo, no food change, no buffs, with the default 2.50 relic set. Normal hits vary by about 5% either way. If my stats differ, the numbers have to be worked out again from a custom gear set.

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

- [~] **Phantom Occultum stats: Critical hit, Determination, Tenacity and Skill speed for tanks.** *Game.* Two at 447 and one at 108: confirmed by the Console Games Wiki and Xivgear. I remembered about 107, and Direct hit instead of Tenacity. Xivgear's code doesn't offer Direct hit to tanks. I'll check the four rows at Brigid in Phantom Village.
- [ ] **What happens to the small stat when a full one goes to 0.** *Game.* PPDP leaves it at 108 until it's raised.
- [ ] **An imported set matches my character sheet.** *Game.* Compare all six stats with food up, out of a party. The calculator matches one Xivgear set and two Etro sets exactly.
- [ ] **HIGH:** **My stats in FRU match PPDP's.** *Game.* How PPDP lowers gear to item level 735 comes from Xivgear, and every damage number in FRU depends on it. The rules are in [game-formulas.md](game-formulas.md#item-level-sync).
  1. In PPDP, build the set I'm really wearing, with my clan and food.
  2. Open Futures Rewritten in PPDP, then open the set. The totals at the bottom are the lowered ones.
  3. In game, go into FRU with item level sync on, eat the food, and compare every stat before anyone else joins. The party bonus raises Strength, so with others in the party compare the substats and weapon damage only.
  4. If something is off, note the item level of each piece. One piece at a time is easiest to compare.
- [x] **Food and potions aren't lowered in a synced fight.** I confirmed this, 30 December 2026.
- [x] **A synced relic keeps your chosen stats, each cut to the limit like on any other item.** I confirmed this, 30 December 2026.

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
- [ ] **My real ping.** The default is 100ms and can be changed in the side menu. *Game.*
- [ ] **Hit delays never measured, using 600ms:** Unleash, Stalwart Soul, Quietus, Impalement, Flood of Shadow, Abyssal Drain. *Log.*
- [ ] **Unmend's delay** of about 1000ms. *Log.*
- [ ] **HIGH:** **Combo timeout of 30s.** *Game.*
- [ ] **HIGH:** **Same oGCD twice in a row** when its recast is 1.50s or less and the GCD is 2.40s or slower. *Game.* A rule I set, not a game value.
- [ ] **MP comes every 3s from the start.** In game it depends on the server tick, so it can be up to 3s out. *Can't be planned exactly.*
- [ ] **Salted Earth's first timed tick at 1.5s.** Random in game, so this is the middle. *Can't be planned exactly.*
- [ ] **Black Mage has no passive MP regen.** *Docs, when added.*

### The pull

- [ ] **HIGH:** **Combat starts when my first hit lands,** not when I press it. *Game.* It decides how soon Perfect Balance, Infuriate and other combat-only skills work. If it starts at the press, they can go a little earlier. Test: Dragon Kick on a dummy, and see when Perfect Balance lights up.
- [ ] **Hit delays of first GCDs.** *Log.* If one is wrong, the early press is wrong by the same amount.

## Ghosting

- [ ] **HIGH:** **A ghosted GCD still continues the combo.** *Game.* Assumed.
- [ ] **HIGH:** **A ghosted GCD gives no MP, Blood or Blood Weapon bonus, but uses the stack.** *Game.*

## Buffs and debuffs

- [ ] **HIGH:** **Salted Earth stops at a phase change.** *Log.* My rule for now. In game it is an area on the ground.
- [ ] **HIGH:** **Salted Earth placed with no boss up** still hurts the boss when it appears. *Log or game.*
- [ ] **Every phase counts as a new boss** in UMAD. *Log.*
- [ ] **The Blackest Night's shield breaks.** Assumed, with a tick box on each use. Dark Arts starts straight away, though it really starts when the shield breaks.

## Fights

- [~] **UMAD timings.** *Log.* Cactbot, Thaliak and one kill log agree within a second or two. A second log would settle it.
- [~] **Phase 2 Kefka leaves at 2:52.5.** *Log.* The old import kept him until 3:32, probably because of one late scripted hit. I need to import the log again to see if the fix works. If he's at 1 HP he may stay a few seconds longer, which PPDP leaves out.
- [x] **A kill still counts after the final enrage goes off,** as long as the boss can be targeted and someone is alive. I confirmed this, 29 December 2026.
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
- [~] **TOP P2: Packet Filter ends when Limitless Synergy finishes, and one boss turns invincible 5s later** (Optimized Passage of Arms). *Log.* From experience it's about two GCDs of cleave, and those two casts in cactbot are 5.0s apart. After that it counts as one target until both are dead. DoTs and debuffs on the first boss aren't taken off when it dies.
- [ ] **TOP P6: the comets aren't included.** *Log.* Too few hits in the log to be picked up.
- [~] **DSR P4: the eyes leave 1:14 in.** *Log.* From cactbot, which has the enrage landing 12s later.
- [~] **DSR P5: the meteors last 8.7s.** *Log.* From the log. Cactbot has them landing after 14.7s, so a slower group gets the boss back up to 6s later.
- [~] **DSR P7: a kill counts until the third hit of Morn Afah's Edge.** *Docs.* A guide has it killing three players per hit.
- [~] **TEA P3: the last adds stay as long as they can** (Cruise Chaser 25s, Brute Justice 49s). *Log.* They probably die sooner in a real pull, so there's less cleave than shown.
- [~] **TEA P4: a kill counts until the last player is locked away.** *Log.* From cactbot.
- [~] **UWU: Ifrit leaves 2:45 in.** *Log.* Cactbot doesn't have it. Icy Veins says 2:45, and another guide's times fit within a few seconds.
- [ ] **UWU: Ultima's enrage.** *Log.* It depends on the Ultima Aether gauge, not a timer. PPDP assumes it starts when she comes back after the third primal, plus 51s. The primals' order is random, and PPDP uses the log's.
- [ ] **UWU P4: the Magitek Bits can be hit for 12s.** *Log.* From cactbot. A caster limit break usually kills them sooner.

## Icons

- [ ] **Delirium** should show the 3-stack icon.
- [ ] **Darkside** uses the icon from its older buff. It is only a gauge now.

## Not included at all

Buffs from other players. Positionals always count as hit, and random things such as crits are averaged.
