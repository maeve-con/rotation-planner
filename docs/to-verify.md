# To verify

Everything PPDP assumes that I haven't confirmed yet. If I'm unsure about something, it goes here first.

**Mark:** `[ ]` not checked, `[~]` sources disagree or only partly checked, `[x]` confirmed (add how and when).
**Where to check:** *Log* means an FF Logs report can answer it, *Game* means test in game, *Docs* means find a better source.
**HIGH** marks every rule about how a job works: what a skill needs, gives, locks out or loses. These change what a plan looks like, so I check them first. Exact hit delays and animation locks stay normal, because a small error there rarely changes a plan.

## Check in game first

The logs settled the timings, the damage formulas and most rules about what can be pressed when. These need the game itself, most useful first.

- [ ] **My stats in FRU,** see [Gear](#gear). Every damage number there depends on it.
- [ ] **Dragoon and Summoner animation locks:** press the jump, then mash another oGCD, about 5 times each. High Jump, Dragonfire Dive, Elusive Jump, Stardiver and Crimson Cyclone.
- [ ] **Which skills get the dotted outline,** see [Outlined skills](#outlined-skills). Easy to check on a dummy.
- [ ] The rest marked **HIGH**, job by job
- [ ] **Anything that looks wrong below level 100,** see [Levels 70, 80 and 90](#levels-70-80-and-90). Most of it is checked with logs now.

## Party buffs

- [ ] **The Balance and The Spear on the same person add up.** *Game.* PPDP multiplies both. To check: two Astrologians, or one holding a card, and see if both icons stay.
- [ ] **The Automaton Queen gets party buffs.** *Log.* Her punches get stronger with Battery too, so the logs so far don't settle it. Summoner's pets do: 28% more damage where FF Logs gives 28%, in TOP.
- [x] **A real pull's party buffs fit its damage.** 14 Dark Knight pulls, 2 January 2027: FF Logs' multiplier on each hit against PPDP's. Nearly everything fits. What's left is 5% during potions, which FF Logs counts as a buff, and 6% from Divination, which those logs don't have yet.
- [ ] **Party buffs of a new import.** *Log.* Import one again and check that Divination, the cards, Chain Stratagem and the dance partner buffs are there, and that Radiant Finale has the right Coda. PPDP counts the different songs since the last one.
- [ ] **A buff counts from the moment its bar starts.** *Log.* A real pull has the right moment already. For ones placed by hand: in the game it reaches the party a little after the press, different for each skill. Put the bar where the buff shows up on you, not where they pressed it.

## Levels 70, 80 and 90

Every skill's name, level, potency, cooldown, charges, combo and gauge at 90, 80 and 70 matches the game's own text (`npm run check-jobs`, 2 January 2027). The Korean text has every level, is from patch 7.58, and has the same potencies as the English text at level 100. What the text doesn't say:

- [x] **A log of each old fight.** Nine kills, 2 January 2027: two or more of TOP and TEA, one each of DSR, UWU, UCoB and FRU. Every job is in at least one. 54 pulls and 24,384 skills, and 123 refused. See [Rules played against logs](#rules-played-against-logs). Logs of UWU and UCoB were read as level 100 before this, because FF Logs calls them "The Ultima Weapon" and "Bahamut Prime". One TEA log was called "living liquid / liquid hand / ...". PPDP knows all of these now.
- [x] **MCH, Rook Autoturret (70): five Volley Fires and a Rook Overload.** They land 3.27s, 4.87s, 6.48s, 8.09s and 9.70s after the press, then the Overload at 10.27s. UCoB log, 2 January 2027. PPDP had guessed three shots.
- [x] **MCH, Automaton Queen at 80 ends with Pile Bunker,** with the same times as at 100. TEA log, 2 January 2027, 10 Queens.
- [x] **DRK, MP from Bloodspiller (200) during Delirium,** below 96. Measured in five TOP, DSR and TEA logs with the real MP, 2 January 2027: 200 on its own, 800 with Blood Weapon.
- [ ] **HIGH: DRK, MP from Quietus (500) during Delirium,** below 96. *Log.* Nobody used it there. The same as Impalement.
- [x] **VPR, Reawakened ends with Fourth Generation,** below 96. TOP log, 2 January 2027: the buff goes away at that press every time.
- [x] **PCT, painting a pom again right after Winged Muse,** below 96. DSR log, 2 January 2027, 10 times.
- [x] **SMN, Bahamut and Phoenix in turns at 80 and 90,** starting with Bahamut. TEA and TOP logs, 2 January 2027, 29 summons.
- [x] **BLM, Fire takes away Umbral Ice and gives one Astral Fire.** I confirmed this, 2 January 2027. The game's text says "grants Astral Fire or removes Umbral Ice". It's only in the list at 70 and 80, where it can give Firestarter.
- [ ] **MNK, Brotherhood below 88** gives everyone a 20% chance, me included. *Game.* I'm pretty sure. A UWU and a DSR log fit, but the rest of the party gives too much Chakra to be certain. To check: alone, synced to 70 to 87, see if weaponskills that don't crit always open one.
- [x] **Hit delays of skills that only exist below 100.** Measured in the logs, 2 January 2027. 17 were off, some by a second: Chaos Thrust lands after 1.65s (not 0.45s), Tornado Kick 1.69s, Bootshine 1.11s, Full Thrust 1.11s, Spirits Within 0.89s, Trick Attack 0.80s (not 1.29s). Others already matched.
- [ ] **Hit delays nobody showed yet below 100:** Wide Volley, Displacement and Thunder IV were each seen once (1.12s, 0.62s and 1.30s). *Log.*
- [x] **Living Shadow's Flood of Shadow (80)** hits everyone for full damage. TEA log, 2 January 2027.
- [ ] **Summoner's pets below 100** get 88% of your main stat too. *Docs.* One source, for level 100.

## Rules played against logs

`npm run check-logs` plays every pull in `data/logs/` through PPDP's rules. Everything in a log really happened, so a skill PPDP refuses means a wrong rule, or something a log can't show. 2 January 2027: 162 pulls, all 17 jobs, 75,265 skills, and 221 refused (98 in UMAD, 123 in the six older fights). Wrong rules it found are fixed. What's left:

- **Luck from the party:** chakra and Esprit are averages in PPDP, so they're sometimes a bit short (about half).
- **Before the pull:** logs start at the pull. PPDP works out most of what came before, but not Red Mage's Acceleration trick (9), or how long a Ninja held the mudras for the first Suiton (4).
- **A raise from a healer's limit break** gives all your MP back. In both TOP logs with a Dark Knight, they died to Magic Number twice, which explains 17 Edges of Shadow. Everyone who stayed alive kept the MP they had, so it's only the raise.
- **Mistakes:** people do press a combo skill too late or waste a Meikyo stack (5).
- **Gear:** the check uses PPDP's default sets, and more speed if a pull is clearly faster, like the three Black Mages with about 2.2s. A faster GCD brings Double Down back sooner (2).
- **Deaths and raises:** Red Mage's raise (Verraise) isn't in PPDP, so the cast after it looks wrong. Lucid Dreaming and its MP aren't either.
- [x] **Dark Knight's MP.** Real MP in two UMAD logs, 1 January 2027: PPDP now refuses nothing in either, and its MP matches at nearly all 1,331 casts, apart from when the 3s tick falls (200). Three more pulls the same day: nothing refused either, and the same match. Two things were wrong: when MP arrives, and when Dark Arts does. So The Balance's MP amounts are right too.
- [ ] **Two older logs are still short of MP,** once in one and 6 times in the other. *Log.* They don't have the real MP. Five other pulls do, and have no such problem, so I'm leaving these.

This can only show that PPDP is too strict. If it allows something the game doesn't, a log won't show it, so the **HIGH** rules about that still need the game.

## Logs to record

Every job is in, so this is the big check. **Real duties at level 100 are best:** one raid log measures every supported job in the group at once. In PPDP: **Import from FF Logs**, paste the link to the whole report and press **Import**. Search for the fights, tick them, then **Save timing reports**. They all go in one file. Put it in `data/logs/`, which stays out of git.

**Dummies can run out of HP.** Then FF Logs knows when I pressed a skill, but not when it landed. My Dragoon log from 1 January 2027 only had landing times for Chaos Thrust, out of 143 casts. PPDP now says so after saving. I don't know if a level 100 dummy has the same problem.

Only Tri-disaster still has no hit delay at all. Other AoE skills are mostly from Ama's sim.

- [ ] **AoE skills:** most are never used in UMAD. A dungeon log with any job has them
- [ ] **Machinist:** Queen Overdrive and Flamethrower. Nobody used them
- [x] Every job's single-target skills

**Measured so far:** six groups' UMAD logs, 1 January 2027, 13 pulls in all. Nearly every single-target hit of all 17 jobs is now from a log, and most already matched within 0.01s. The biggest corrections were Viper's four finishers and Swiftskin's Coil (0.98s to 1.65s, not 0.62s) and Dragonfire Dive (0.80s, not 2.23s). AoE skills hit the other enemies about 0.13s later than the first, which PPDP leaves out.

**Every buff's time starts when its skill lands.** That goes for "ready" buffs and stacks too: Supplication Ready lasts 31.28s (Atonement lands after 1.29s), Primal Ruination Ready 21.13s, Verfire Ready from Verflare 31.43s. In PPDP they help from the press and last that much longer. Measured exceptions, which start at the press: Life of the Dragon, Overheated, Devilment, Searing Light and Formless Fist from Elixir Burst (that one seen once). Skills whose delay isn't known get no extra time.

**How sure the buff lengths are:** FF Logs' times agree with Ama's sim within 0.05s, except Starry Muse (20.55s, not 20.35s) and Technical Finish (20.6s, not 20.45s). I also checked the damage itself. Hits pressed after the time in the game's text, but before the buff really ended, still did full buffed damage: Riddle of Fire (24 hits), Raging Strikes (8) and Kunai's Bane (7). The others had 1 to 5 such hits, too few to be sure on their own.

**What a log can't settle:** animation locks are only an estimate, from how close together I press things. Rules about which buttons light up, and tooltips, need the game.

## Pets (Living Shadow)

- [x] **Real strength.** UMAD logs, 1 January 2027: five of its actions, about 260 hits, came out at 77.1 to 77.7 damage per potency. PPDP gives 77.3. So The Balance's and Xivgear's formula is right.
- [x] **Order: Shadowbringer before Edge of Shadow.** Two UMAD logs, 1 January 2027, 16 uses.
- [x] **It waits when there's nothing to hit, then carries on where it stopped.** Two UMAD logs, 1 January 2027. Called while Kefka was away, it started the moment he was back.
- [~] **After downtime, it starts again when I press an attack, not when my hit lands.** *Log.* Seen once: 0.09s after my press, and 0.18s after the boss came back. It could also be reacting to the boss.
- [ ] **HIGH:** **Your hit has to land at least 0.75s after you summon it.** *Log.* From The Balance.
- [x] **It carries through a phase change.** Two UMAD logs, 1 January 2027.
- [ ] **HIGH:** **It leaves exactly 22s after you press it.** *Log.* An action started before then still lands.
- [x] **First action about 7s after the press, then one every 2.18s.** Two UMAD logs, 1 January 2027: 6.85s to 7.5s, then 2.14s to 2.19s.
- [x] **Living Shadow's hit delays:** Abyssal Drain 0.98s, Shadowbringer 0.67s, Edge 0.62s, Bloodspiller 0.80s, Disesteem 1.65s. Two UMAD logs, 1 January 2027.
- [x] **Epic Hero and Fated Hero limit the pet too.** UMAD logs, 1 January 2027: half of its hits during them did 0 damage, on the other boss.
- [ ] **Out of range.** *Not modelled.* The Balance says it swaps the next action for Abyssal Drain or Shadowstride, which loses potency.

## Other pets

For when their jobs are added.

- [~] **Earthly Star's modifier: 118 or 100?** *Game.* Using 118, from Ama's sim. AkhMorning's 5.x page says 100 with a ×1.04 trait.
- [~] **Automaton Queen: 9% or 11% weaker than you?** *Game.* The formulas give about 9%. Icy Veins and The Balance say 11%, without showing how. Using the formulas, which match three Queen hits seen in game by Xivgear's authors.
- [x] **Summoner pets' ×0.88 on main stat.** UMAD logs, 1 January 2027: 82.3 to 86.5 damage per potency, PPDP gives 84.4.

## Other tanks

- [x] **Jugular Rip is 220 potency.** Xivgear's code says 240. The game's data and the official job guide both say 220, so 220 is used.
- [~] **Animation locks.** All use 600ms, except Primal Rend (1150ms), High Jump, Dragonfire Dive and Elusive Jump (800ms) and Stardiver (1500ms). UMAD logs, 1 January 2027: only these clearly stood out. Crimson Cyclone may be about 800ms, seen once. *Game.*
- [x] **Hit delays** for Warrior, Paladin and Gunbreaker, except some AoE. UMAD logs, 1 January 2027.
- [x] **Double Down's cooldown gets shorter with skill speed.** UMAD logs, 1 January 2027: 59.74s at a 2.49s GCD, while No Mercy and Bow Shock stayed at 60s. In game, same day: 59.16s on the tooltip at a 2.46s GCD, which is exactly what PPDP's formula gives.
- [x] **Gnashing Fang's cooldown doesn't:** a charge always takes 30s. In game, 1 January 2027, at a 2.46s GCD. In PPDP, all weaponskills with charges now work this way (Drill, Bioblaster, Soul Slice, Soul Scythe and Vicewinder too).
- [ ] **HIGH:** **Cartridges when Bloodfest ends.** *Game.* PPDP drops to 3 if you have more. Xivgear uses up the bonus ones first, which could leave fewer.
- [x] **Dark Knight's MP gains.** Syphon Strike, Stalwart Soul, Carve and Spit, Abyssal Drain and each Blood Weapon hit 600, Scarlet Delirium, Comeuppance and Torcleaver 200, Impalement 500. From The Balance's [skill page](https://thebalanceffxiv.com/jobs/tanks/dark-knight/skills-overview) for patch 7.5.
- [ ] **HIGH:** **Paladin's spells ignore skill speed.** *Game.*
- [~] **HIGH:** **Wrathful lasts 30s.** *Game.* From Xivgear. Burgeoning Fury's 30s is in the game's own text.
- [ ] **HIGH:** **Guaranteed crits: the bonus from Direct Hit and from crit rate buffs.** *Game.* Three sources agree on the crit rate part. Dummy test: Life Surge with and without Battle Litany should differ by about 6%.

## Dragoon

- [x] **Animation locks:** 800ms for High Jump, Dragonfire Dive and Elusive Jump, 1500ms for Stardiver. UMAD logs, 1 January 2027.
- [x] **Hit delays.** UMAD logs, 1 January 2027. Dragonfire Dive is 0.80s, as in Ama's sim. Drakesbane (1.65s) and Wheeling Thrust (0.67s) are as in Xivgear.
- [x] **Piercing Talon keeps Draconian Fire and the combo.** I confirmed this, 30 December 2026. Drakesbane gives it for 30s, and Raiden Thrust, Draconian Fury or a wrong melee GCD uses it up.
- [ ] **HIGH:** **A DoT used again early loses all its remaining ticks at once.** *Log.* From my own experience.
- [x] **A DoT starts when it lands, with the buffs from the press.** Two UMAD logs, 1 January 2027: Higanbana after 0.63s, Stormbite and Caustic Bite after 1.29s. PPDP had it starting at the press. The first tick is random in game.

## Reaper

- [ ] **HIGH:** **Does a boss dying or changing phase with Death's Design on it give 10 Soul?** *Game.* I don't think it does, so PPDP gives none. To test, try it in any Ultimate or Savage with a phase change, and watch the Soul gauge.
- [x] **Any other weaponskill or spell takes away Soul Reaver and Executioner.** I knew this from playing, and the game's own trait text says the same.
- [~] **HIGH:** **What Enshroud locks out.** *Game.* Enshroud's GCDs, Shadow of Death, Whorl of Death and Harvest Moon work, from my own experience. So do Harpe and Soulsow: each was used twice during it in logs (UMAD logs, 1 January 2027). PPDP locks the rest.
- [x] **Using Enshroud loses a Perfectio you haven't used.** The game's trait text says Perfectio Parata ends when Lemure Shroud starts. PPDP now removes it and warns you.
- [ ] **HIGH:** **Blood Stalk during Executioner replaces it,** and Gluttony during Soul Reaver does the same. *Game.* The game only says they can't be up together.
- [ ] **HIGH:** **Enhanced Void and Cross Reaping end with Enshroud.** *Game.* Assumed.
- [x] **Plentiful Harvest is ready 6.6s after Arcane Circle.** Two UMAD logs, 1 January 2027, 16 uses: 6.58s to 6.63s.
- [~] **Immortal Sacrifice lasts 36s after Arcane Circle.** *Log.* The stacks arrive within 0.8 to 5.1s of the press (UMAD logs, 1 January 2027), but nobody waited long enough to see them run out.
- [ ] **HIGH:** **Grim Reaping's GCD is 1.5s.** *Game.* Ama's sim says 1.5s and The Balance's skill page 2.5s. Void and Cross Reaping are 1.5s everywhere, and the game describes all three's cooldown in the same words, so 1.5s is likely.
- [x] **Shadow of Death's damage lands after 1.16s, but the debuff starts when you press it.** UMAD logs, 1 January 2027.
- [ ] **Two debuff timers.** With three enemies, Shadow of Death on "the other enemy" counts for both others.

## Samurai

- [~] **Gyofu and Fuko spend a Meikyo Shisui stack.** *Game.* I think they do. Using either there is never worth it, so PPDP doesn't allow it and no plan depends on this. The simulators don't settle it: Ama's counts Fuko and Hakaze but not Gyofu, and Xivgear's counts neither. To test, use Meikyo Shisui, then Gyofu, and see if the buff goes from 3 to 2.
- [ ] **HIGH:** **Meikyo Shisui in the middle of a combo.** *Game.* PPDP says a skill from another combo would break the one you're in, and lets you allow it.
- [x] **Kaeshi: Namikiri can be used for 30s after Ogi Namikiri.** I confirmed this, 30 December 2026.
- [~] **HIGH:** **A new iaijutsu replaces a Kaeshi you haven't used.** *Game.* Midare then Tenka Goken loses Kaeshi: Setsugekka. I think so, but still need to check. That Higanbana leaves it alone is assumed.
- [ ] **HIGH:** **Meditate's first tick comes after 3s.** *Game.* 10 Kenki and 1 Meditation each tick, up to 5 ticks. In the game the first one may come sooner, because ticks run on the server's own clock.
- [ ] **HIGH:** **Meditate gives nothing in downtime out of combat.** *Game.* PPDP always counts it, because you stay in combat during an Ultimate.
- [ ] **HIGH:** **Shifu's own GCD isn't shortened by the Fuka it grants.** *Game.* The next one is. Assumed, because a GCD's length is set when you press it.
- [x] **Ogi Namikiri's cast is 1.3s, and nothing makes it or iaijutsu shorter.** Five logs at 80, 90 and 100, 2 January 2027: over 150 casts, and every one took as long as Reaper's 1.3s Communio, with Fuka up. PPDP used to shorten them by Fuka and skill speed.

## Monk

- [ ] **HIGH:** **Chakra from critical hits is an average.** *Can't be planned exactly.* Each weaponskill adds my critical hit rate, about 0.3, and a sure critical hit adds 1. In a real pull The Forbidden Chakra comes a bit sooner or later than planned.
- [x] **The party gives about 11 chakra during Brotherhood.** Worked out as 7 players with a 20% chance every 2.5s. In 8 pulls (UMAD logs, 1 January 2027) 20% fits best: lower and The Forbidden Chakra came too early, higher and chakra went to waste. Only counted with the 5% party bonus on.
- [ ] **HIGH:** **Chakra above 5 when Brotherhood ends are lost.** *Game.* Assumed.
- [~] **HIGH:** **The form after Perfect Balance.** *Game.* PPDP goes by the skill text: Leaping Opo as the third skill leaves me in raptor form. Xivgear leaves no form at all. Test: use three skills with Perfect Balance, no blitz, and look at the form.
- [~] **HIGH:** **Perfect Balance uses up a Formless Fist that's already up.** *Game.* It goes with the first skill. Xivgear does the same, but the game's text doesn't say.
- [~] **HIGH:** **Beast Chakra last 20s after the last one opened.** *Game.* The Balance gives 20s to use the blitz. That each new chakra restarts the timer is assumed.
- [~] **HIGH:** **Six-sided Star doesn't change the form or use Formless Fist.** *Game.* Wind's Reply leaves Formless Fist alone, 6 times out of 6 in logs (UMAD logs, 1 January 2027).
- [x] **Riddle of Fire lasts 20.78s from the press.** UMAD logs, 1 January 2027, 66 uses.
- [x] **Riddle of Wind lasts 15.8s from the press.** UMAD logs, 1 January 2027, 43 uses. The game says 15s.
- [ ] **HIGH:** **Demolish with a Coeurl's Fury left wastes one.** *Game.* The limits of 1, 1 and 2 stacks come from Xivgear.
- [ ] **HIGH:** **Hitting several enemies still gives at most 1 chakra per skill.** *Game.* Assumed.
- [x] **Hit delays,** except some AoE. UMAD logs, 1 January 2027.

## Dancer

- [x] **Standard Step's 3.5s and Technical Step's 5.5s, steps included.** UMAD logs, 1 January 2027: 1.51s for the first, about 0.98s for each step, then 1.5s after the finish.
- [x] **Finishing Move and Tillana are followed by a normal 2.5s GCD.** UMAD logs, 1 January 2027.
- [~] **HIGH:** **Standard Step's 30s and Technical Step's 120s don't get shorter with speed.** *Game.*
- [~] **How much Esprit others give.** *Log.* 10 each time, on 20% of their GCDs (The Balance), with one GCD every 2.5s. In the only Dancer pull so far about 23% would fit better, which could be luck. Only counted with the 5% party bonus on.
- [ ] **HIGH:** **My own Esprit needs Standard or Technical Finish up.** *Game.* Test: Cascade on a dummy before any dance.
- [x] **Silken Symmetry is used before Flourishing Symmetry** when I have both, and the same for Flow. UMAD logs, 1 January 2027, 5 times out of 5.
- [ ] **Potions work while dancing.** *Game.* Everything else is locked until the finish.
- [x] **Technical Finish lasts 20.6s from the press.** UMAD logs, 1 January 2027. The game says 20s, Ama's sim 20.45s.
- [x] **Auto-attacks go on while dancing.** Four logs, 2 January 2027: the time between them is no longer around a dance.
- [x] **Hit delays,** except some AoE. UMAD logs, 1 January 2027.

## Bard

- [ ] **HIGH:** **When Repertoire can happen.** *Log.* PPDP has 14 chances in a 45s song: 3s after the press, then every 3s, and none as it ends.
- [ ] **HIGH:** **Songs go on while the boss is away,** and so does Repertoire. *Log.*
- [x] **Barrage leaves Hawk's Eye alone.** UMAD logs, 1 January 2027, 21 times out of 21.
- [~] **HIGH:** **Army's Muse is 1, 2, 4 or 12% faster** for 1 to 4 stacks. *Game.* Ama's sim and two wikis agree. The game only gives the numbers for the Paeon.
- [ ] **HIGH:** **The Muse also works up to 30s after the Paeon ended by itself** (Army's Ethos). *Game.*
- [x] **Empyreal Arrow gives Repertoire when I press it,** like every gauge. From my own experience, 1 January 2027.
- [x] **Iron Jaws starts both again when it lands,** 0.63s after the press. UMAD logs, 1 January 2027.
- [x] **Hit delays,** except some AoE. UMAD logs, 1 January 2027.

## Red Mage

- [x] **Dualcast survives when Acceleration is used up first.** I confirmed this, 31 December 2026. A spell uses Acceleration if it can. If it can't, such as Verfire, it uses Dualcast and Acceleration stays.
- [x] **Grand Impact keeps Dualcast.** I confirmed this, 31 December 2026. The Balance says so too.
- [~] **HIGH:** **Mana is out of balance at more than 30 apart.** *Game.* The Balance says at 30. The wikis say more than 30.
- [x] **Any spell but the next finisher loses your Mana Stacks.** I confirmed this, 31 December 2026.
- [x] **The melee combo, all four finishers and potions lose Dualcast.** I confirmed this, 31 December 2026.
- [x] **Any melee combo button keeps my Mana Stacks,** Enchanted Reprise too. I confirmed this, 31 December 2026.
- [x] **Acceleration does nothing for Verflare and Verholy.** I confirmed this, 31 December 2026. They don't use it up, and only having less of their own mana makes the proc sure. The Balance says Acceleration does too.
- [~] **HIGH:** **Spell speed doesn't change the melee combo's 1.5s, 1.5s and 2.2s,** or Enchanted Reprise's 2.5s. *Game.* Only from older guides.
- [x] **Mana arrives when the spell goes off,** like every gauge. From my own experience, 1 January 2027.
- [x] **Hit delays,** except some AoE. UMAD logs, 1 January 2027.
- [ ] **Pressing Scorch's or Resolution's button early.** *Not modelled.* PPDP lets you break the combo with Jolt III after Verflare, but in game that button is Scorch.

## Pictomancer

- [x] **Rainbow Drip's GCD is 2.5s with Rainbow Bright,** and spell speed still shortens it. I confirmed this, 31 December 2026.
- [x] **Hyperphantasia's 25% works like other haste,** on top of spell speed. Two UMAD logs, 1 January 2027: 2.49s between subtractive spells and 1.25s casts.
- [x] **Rainbow Bright is used before Swiftcast** when both are up. I confirmed this, 31 December 2026.
- [~] **HIGH:** **A new portrait replaces the old one.** *Game.* From The Balance.
- [x] **Motifs need their cast again as soon as your first hit lands,** because that's when combat starts. From my own experience, 1 January 2027.
- [ ] **HIGH:** **All three canvases are painted at the pull,** starting with Pom. *PPDP's rule.*
- [x] **Starry Muse lasts 20.55s.** Two UMAD logs, 1 January 2027, 9 uses. The game says 20s.
- [x] **Hit delays,** except some AoE. UMAD logs, 1 January 2027.

## Summoner

- [x] **Summoning the next one takes away everything left from the last one.** I confirmed this, 31 December 2026.
- [x] **Ruin IV works while a demi-summon is out.** I confirmed this, 31 December 2026. The Balance says it doesn't.
- [x] **Two Topaz Rites in a row lose the first Mountain Buster.** I confirmed this, 31 December 2026.
- [x] **Crimson Cyclone, Slipstream and Mountain Buster have no time limit.** I confirmed this, 31 December 2026. Only the Rites end after 30s. The next summon still takes them all away.
- [x] **Emerald Rite's 1.5s never gets shorter with spell speed.** I confirmed this, 31 December 2026, and a UMAD log shows it too.
- [x] **Spell speed shortens the demi-summons' 60s cooldown.** UMAD logs, 1 January 2027: seen once, two of them only 59.69s apart.
- [~] **A demi-summon attacks 4 times in its 15s.** UMAD logs, 1 January 2027: 17 of 19 summons. The other two were cut short by the boss leaving and the fight ending. *Log.* Not seen yet: what happens if I stop attacking while the boss is still there.
- [x] **Summons only get 88% of my Intelligence,** no party bonus, and no race bonus. UMAD logs, 1 January 2027, within 3%.
- [~] **Enkindle lands about 1.4s after the press.** UMAD logs, 1 January 2027, 19 uses. The summon finishes what it's doing first, so it starts after 0.1 to 1.6s and lands 0.85 to 1.03s later. PPDP always uses 0.5s for the start.
- [x] **Slipstream ticks 6 times,** once when it lands and then every 3s. UMAD logs, 1 January 2027.
- [x] **The order starts over with Solar Bahamut after a wipe.** I confirmed this, 31 December 2026.
- [x] **Hit delays,** except AoE. UMAD logs, 1 January 2027. The primals land 3.4s (Garuda) and 4.07s (Ifrit, Titan) after the press, with the buffs from 2.1s. PPDP had 2.1s for the damage too.

## Black Mage

- [x] **With Swiftcast and Triplecast both up, Swiftcast goes first.** I confirmed this, 31 December 2026, and a UMAD log shows it too.
- [ ] **HIGH:** **Firestarter goes before both** for Fire III. *Game.*
- [x] **Blizzard III from Astral Fire gives no MP.** I confirmed this, 31 December 2026.
- [x] **An ice spell gives MP for the stacks from before it,** so Blizzard III in Umbral Ice I gives 2,500. I confirmed this, 31 December 2026.
- [~] **MP from ice spells arrives when the hit lands.** *Log.* Measured for Dark Knight, and guides say the same for Black Mage. Astral Soul and Umbral Hearts come when the cast locks in, like every gauge.
- [x] **Firestarter and Thunderhead never run out.** I confirmed this, 31 December 2026. The Balance still says 30s for Thunderhead.
- [x] **Paradox stays ready when I swap again without using it.** I confirmed this, 31 December 2026.
- [x] **Polyglot's 30s keep running when I have 3,** so that one is lost. I confirmed this, 31 December 2026.
- [ ] **Polyglot's timer starts with my first Astral Fire or Umbral Ice,** before the pull too. In a section, it starts at the beginning of the section. *Game.*
- [x] **Flare with any Umbral Hearts costs 66% of my MP,** even with only one. I checked this in game, 31 December 2026: 4,488 with one heart and 6,800 MP.
- [x] **Ley Lines can't be placed again while they're up.** I confirmed this, 31 December 2026.
- [ ] **HIGH:** **Ley Lines help a cast that starts in them,** even if they end before it does. *Game.*
- [x] **Hit delays,** except some AoE. UMAD logs, 1 January 2027.
- [ ] **No FRU gear set.** *Docs.* The list behind Xivgear has none for Black Mage. PPDP uses the normal 2.50 set, lowered to FRU's item level.

## Viper

- [~] **HIGH:** **Each Twinfang and Twinblood follow-up can be used once per coil, in either order.** *Game.* The order only changes the venom bonus.
- [~] **HIGH:** **Follow-ups are lost on the next GCD.** *Game.* Death Rattle, Last Lash, the Legacy skills and the Twinfang and Twinblood skills. Test: use a finisher, then Steel Fangs, and see if Death Rattle still lights up.
- [~] **HIGH:** **Using a different finisher loses the venom I had.** *Game.*
- [ ] **HIGH:** **I have 30s to use the coils after Vicewinder.** *Game.* The game doesn't give a time.
- [ ] **HIGH:** **Vicewinder can't be used again while a coil is left.** *Game.* Assumed.
- [~] **HIGH:** **Vicewinder's 40s cooldown doesn't get shorter with speed or Swiftscaled,** but the 3s GCD after it does. *Game.*
- [x] **Coils, Uncoiled Fury and Reawaken don't break the basic combo.** UMAD logs, 1 January 2027.
- [~] **HIGH:** **Vicewinder and Writhing Snap work during Reawakened.** *Game.* Uncoiled Fury does, twice in a log (UMAD logs, 1 January 2027).
- [~] **HIGH:** **A Generation used out of order gets 480 potency instead of 680.** *Game.* PPDP doesn't allow it unless I choose to break the combo.
- [x] **Hit delays,** except some AoE. UMAD logs, 1 January 2027.

## Ninja

- [x] **Each mudra takes 0.5s, and the ninjutsu starts a 1.5s GCD.** Two UMAD logs, 1 January 2027: 0.49s and 1.51s.
- [x] **Kunai's Bane and Dokumori help from the press, and last until their full time after they land:** 16.3s and 21.1s. They don't help their own hit. Two UMAD logs, 1 January 2027. PPDP had them starting when they land.
- [x] **Dokumori gives its Ninki straight away,** like every gauge. From my own experience, 1 January 2027.
- [x] **Kunai's Bane and Meisui both use up Shadow Walker.** UMAD logs, 1 January 2027, 24 uses.
- [x] **Phantom Kamaitachi and ninjutsu don't use a Bunshin stack.** UMAD logs, 1 January 2027: 144 uses, never once. Neither do they end Raiju Ready.
- [x] **Phantom Kamaitachi Ready lasts 45.74s,** because Bunshin takes 0.74s to land. UMAD logs, 1 January 2027: it ran out at that time 3 times.
- [~] **HIGH:** **Raiju Ready is lost on any other melee weaponskill,** but not on Throwing Dagger or Phantom Kamaitachi. *Game.* UMAD logs, 1 January 2027: it stayed through 5 Phantom Kamaitachi and 1 Throwing Dagger, and Armor Crush ended it once.
- [x] **My shadow uses its own stats,** for Bunshin's hits and Phantom Kamaitachi: job modifier 100 instead of 110, no party bonus, and my own clan bonus. UMAD logs, 1 January 2027: 75.4 damage per potency, PPDP gives 74.8.
- [ ] **HIGH:** **Only ninjutsu work during Ten Chi Jin,** until it's done. That it stops auto-attacks is confirmed: once one is due, the game tries again every second or so (logs, 2 January 2027). *Game.* In game, moving or pressing anything else ends it, so PPDP doesn't allow anything in between.
- [x] **Ten Chi Jin's ninjutsu are 1s apart.** Two UMAD logs, 1 January 2027.
- [ ] **HIGH:** **Doton ticks 6 times, the first 3s after it goes down.** *Log.* The game only says 18s.
- [ ] **HIGH:** **Hollow Nozuchi** hits once for each Death Blossom, Hakke Mujinsatsu in combo, Katon, Goka Mekkyaku or Phantom Kamaitachi used while Doton is down. *Log.*
- [x] **Animation locks of ninjutsu,** 600ms like most skills. UMAD logs, 1 January 2027.
- [ ] **Huton's hit delay** is a guess. *Log.* Nobody used it. The single-target ones are measured (UMAD logs, 1 January 2027).

## Machinist

- [x] **Heat and Battery arrive as soon as I press the skill,** like every gauge. From my own experience, 1 January 2027.
- [~] **Wildfire counts weaponskills that land in its 10s,** not ones I press in that time. *Log.* The 10s are confirmed (UMAD logs, 1 January 2027): from 0.62s to 10.6s after the press, and it never crits. No use had a weaponskill right on the edge.
- [~] **HIGH:** **Wildfire uses the buffs from when I press it.** *Log.* Ama's sim does this. Xivgear uses the ones from when it goes off. Of my own buffs, only a potion makes a difference.
- [~] **Wildfire gets stronger with skill speed.** *Game.* Xivgear says yes, Ama's sim no. PPDP says yes. With the usual 2.50 sets it makes no difference.
- [~] **Overheated stacks are only used by Blazing Shot and Auto Crossbow.** *Game.* Other single-target weaponskills get the 20 potency without using one. Seen once in a log: Chain Saw left the stacks alone. Both simulators take one.
- [x] **When the Queen attacks.** UMAD logs, 1 January 2027, 23 uses: she starts each attack 5.57, 8.73, 10.29, 11.85, 13.41 and 15.46s after the press, and they land 0.76 to 1.96s later. Sometimes up to 0.4s later. PPDP had the damage about 1s too early.
- [x] **She starts with Roller Dash, or with two Arm Punches if she's close,** which add up to the same potency. UMAD logs, 1 January 2027.
- [ ] **HIGH:** **The Queen keeps to her timer while the boss is away,** so those attacks are lost. *Log.*
- [ ] **HIGH:** **When I can call her again.** *Game.* PPDP says after her last hit, 15.5s. The shortest gap in logs was 22.4s, so they don't settle it. Xivgear uses 20.5s.
- [ ] **HIGH:** **Queen Overdrive:** Pile Bunker starts 1s after I press it, which is a guess, and Crowned Collider 2.05s later. *Log.* Also, can I call a new Queen straight after it?
- [~] **HIGH:** **Drill and Bioblaster's 20s isn't shortened by speed,** but Air Anchor's 40s and Chain Saw's 60s are. *Game.*
- [~] **Full Metal Field leaves Reassemble up** if I use it in between. *Game.* The text says it isn't affected by it.
- [ ] **Flamethrower** ticks once a second, 10 times, the first 0.5s in. *Log.*
- [x] **Hit delays,** except some AoE. UMAD logs, 1 January 2027.

## Potions

- [ ] **The 10% includes the party bonus.** *Game.* Only matters in a synced fight, where Strength is low enough for the 10% to be under the limit. From Xivgear. In FRU a potion then gives about 519 instead of 494.
- [x] **Potion's animation lock is 0.6s,** like other oGCDs. UMAD logs, 1 January 2027.

## Damage formulas

- [ ] **Each enemy hit by an AoE rolls its own critical and direct hit.** *Log.* Only matters for the DPS spread.
- [x] **Level 100 damage.** UMAD logs, 1 January 2027, instead of a dummy: for hits without a critical or direct hit, and with FF Logs' buff multiplier taken out, damage per potency is within 1.5% of PPDP's for 14 jobs, 2% for Monk and Dancer. Black Mage can't be compared that way, because nearly all its hits have an extra bonus.
- [x] **Weapon part uses 105 for Dark Knight, not 115.** Confirmed 29 December 2026. The game's data says 105, and The Balance's own damage example (Disesteem about 5.1% above Scarlet Delirium) only works out with 105. 115 would give about 3%.
- [~] **Tank attack value at level 70: 105 or 125?** *Game.* Xivgear and Character Panel Refined say 105. Ama's sim says 125. Test with a synced tank in a level 70 duty. Only matters for UCoB and UWU.
- [ ] **Job traits at lower levels.** *Docs.* Xivgear uses ×1.2 and ×1.3 at every level. Not relevant to tanks or melee.
- [ ] **Salted Earth ticks use skill speed.** *Docs.* Xivgear would treat it as spell speed. No difference at 420 skill speed.
- [ ] **HIGH:** **The Edge that starts Darkside doesn't get its own 10%.** *Log or game.*
- [x] **Cast bars delay auto-attacks.** The timer stands still from the start of the cast until it locks in, half a second before the end. Logs, 2 January 2027: Samurai, Reaper, Red Mage, Black Mage, Pictomancer and limit breaks, all within 0.02s.
- [x] **Auto-attacks come at steps of about 0.0446s,** so a 2.96s weapon really swings every 2.99s. Logs, 2 January 2027, for 15 jobs.
- [x] **Casters' auto-attacks use Strength,** 90 potency. Logs, 2 January 2027: exactly 1 damage at level 100 for BLM, RDM and PCT, and about 34 (BLM) and 56 (RDM) without a critical hit at 70.
- [ ] **SMN auto-attacks at 100 do about 220.** *Log.* Summoner has more Strength than the others, and none of my logs has one in melee range.
- [ ] **Flamethrower stops auto-attacks the same way as Ten Chi Jin.** *Log.*
- [x] **Auto-attack potency of 90**, and that Darkside affects autos. UMAD logs, 1 January 2027: the average hit is within 2% for Dark Knight and Ninja.
- [ ] **Party bonus of 5%.** *Game.* Compare Strength in and out of the party.
- [~] **UMAD item level cap.** *Game.* Two wikis say 795. The copy of the game's data in this repo lists none. The default set is no higher than 795, so its stats shouldn't change. To check, compare my character sheet inside the fight with `docs/formulas.md`.

### Dummy numbers

Not needed anymore, now that logs match. Only useful to check my own gear.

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
- [ ] **Mandervillous and Majestic Falchion and Shield: the small stat is 51 and 21.** *Game.* The 72 of other weapons is split 100 to 40. Xivgear rounds it the same way, but for the Phantom ones that was off by one.
- [ ] **Augmented Law's Order: the most in one stat is 201.** *Game.* That's what the game's tables give, and Icy Veins says 202. It changes nothing in any fight, because they all lower it to 184 or less.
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

- [x] **Animation lock of 600ms** for every Dark Knight action. UMAD logs, 1 January 2027.
- [~] **My real ping.** *Game.* The default is 25ms, because people in logs weaved about 0.62s apart. It can be changed in the side menu.
- [~] **Hit delays:** Quietus, Impalement, Flood of Shadow and Abyssal Drain are from Ama's sim. *Log.* The rest are measured (UMAD logs, 1 January 2027).
- [x] **Unmend's delay** is 0.98s. UMAD logs, 1 January 2027.
- [x] **Casts lock in half a second before they end,** and the hit delay counts from there. Two UMAD logs, 1 January 2027: 0.52s, for Red Mage, Pictomancer, Samurai and Reaper.
- [ ] **Time lost after a cast: 0.1s, plus my ping.** *Log.* Both simulators use 0.1s without ping.
- [ ] **HIGH:** **Combo timeout of 30s.** *Game.*
- [ ] **HIGH:** **Same oGCD twice in a row** when its recast is 1.50s or less and the GCD is 2.40s or slower. *Game.* A rule I set, not a game value.
- [ ] **MP before the pull comes back at 200 every 3s too.** *Game.* Out of combat it's probably faster, so a Blackest Night before the pull may cost less than PPDP shows.
- [ ] **MP comes every 3s from the start.** In game it depends on the server tick, so it can be up to 3s out. *Can't be planned exactly.*
- [ ] **Salted Earth's first timed tick at 1.5s.** Random in game, so this is the middle. *Can't be planned exactly.*
- [~] **Black Mage gets the normal 200 MP every 3s outside Astral Fire,** and none in it. *Log.* None in Astral Fire is the game's own text. The rest is assumed, and hardly matters: ice spells fill it up anyway.

### The pull

- [x] **Combat starts when my first hit lands,** not when I press it. From my own experience, 1 January 2027.
- [x] **Hit delays of first GCDs.** UMAD logs, 1 January 2027. All measured.

## Ghosting

- [x] **A ghosted GCD still continues the combo.** From my own experience, 1 January 2027.
- [x] **A ghosted GCD still gives its gauge and Blood Weapon's Blood,** and uses the stack. It only has to go off. From my own experience, 1 January 2027.
- [x] **MP arrives when the hit lands,** unlike every other gauge. Real MP in two UMAD logs, 1 January 2027: in 34 of 39 cases where something was pressed before the hit landed, the MP wasn't there yet.
- [x] **A ghosted hit still gives its buffs,** like Draconian Fire, Atonement Ready and Surging Tempest. UMAD logs, 1 January 2027: in nearly all of about 180 uses, on a dozen jobs.
- [~] **Hitting a boss that's immune is different:** the combo goes on, but no buff comes. *Game.* UMAD logs, 1 January 2027: one Dragoon in P3, Drakesbane, High Jump and Spiral Blow twice. PPDP doesn't know about immune bosses, so it gives the buffs.
- [x] **A ghosted hit still gives its MP.** Real MP in two UMAD logs, 1 January 2027: Syphon Strike, once in each.
- [x] **MP comes back at 200 every 3s in downtime and cutscenes too.** Real MP in two UMAD logs, 1 January 2027: 15 ticks in the 45s before P3.

## Buffs and debuffs

- [x] **Salted Earth carries on through a phase change.** UMAD logs, 1 January 2027. PPDP had it stopping. The same now goes for Doton and other areas on the ground, which is assumed.
- [x] **Salted Earth placed with no boss up** still hurts the boss when it appears. UMAD logs, 1 January 2027, twice: put down 1.3s and 2.2s before the boss came back.
- [ ] **Every phase counts as a new boss** in UMAD. *Log.*
- [x] **The Blackest Night gives Dark Arts when the shield breaks,** not when I press it. Real MP in two UMAD logs, 1 January 2027: every one gave one free Edge, 1.2 to 7.2s after the press. Each use has a tick box and a time for it. The time is 4s unless I change it: 86 shields on myself broke after 3.9s on average.

## Fights

- [x] **UMAD timings.** Seven kills by six groups (UMAD logs, 1 January 2027) match PPDP's casts: typically within 0.3s in P2 to P5, and about 0.6s early in P1. I don't know why P1 differs, maybe where the log starts. Casts whose order is random couldn't be compared.
- [x] **P3 can't end before about 4:51.7.** UMAD logs, 1 January 2027: in 8 of 13 pulls both bosses were down earlier, by up to 37s, and it still ended at 4:51.7 to 4:52.1. In the other 5 it ended with the last hit. So 4:51.5 is now the earliest kill time. PPDP still lets me hit them until then.
- [~] **Phase 2 Kefka leaves at 2:52.5.** *Log.* In seven kills the last hit that hurt him came 2:42 to 2:48 into the phase (UMAD logs, 1 January 2027). After that he's at 1 HP and hits do 0 or 1 damage. So it's really a kill time, and PPDP gives up to 5s too much.
- [x] **A kill still counts after the final enrage goes off,** as long as the boss can be targeted and someone is alive. I confirmed this, 29 December 2026.
- [~] **Phase 3 bosses die 0.7s apart.** In seven kills Chaos died at 4:51 and Exdeath at 4:52, give or take 0.5s (UMAD logs, 1 January 2027). PPDP's usual time is 5:01.5.
- [x] **The gap after an early phase 3 kill stays 4.5s.** UMAD logs, 1 January 2027, 7 out of 7.
- [ ] **UMAD phase 3 cleave windows,** the first 3s, then 0:34.7 to 1:57.4 into the phase. *Game.* Can both bosses really be reached for all of it?

### UCoB

- [~] **Kill times.** *Log.* From one log, or a bit slower: Twintania 2:10, Nael 1:54, adds 1:32.
- [x] **Twintania leaves at 3:00.** Clees' guide and Materia Raiding agree. Cactbot doesn't have it.
- [~] **Nael can't die during the dives.** *Log.* If she isn't dead 1:56 into her phase, the dives start, and nothing hurts her anymore once her HP runs out. In the second log that was from 1:58, and she died at 2:23. PPDP lets you pick a time in between, and says so in the fight's note.
- [~] **Nael leaves at 3:11.9 into her phase.** *Log.* From cactbot. Needs a pull that got that far.
- [~] **The adds enrage 2:20 in.** *Log.* Cactbot marks it "???".
- [~] **Golden Bahamut can be killed until the last enrage hit,** 10s after the first. *Log.*

### FRU, TOP, DSR, TEA and UWU

Every kill time is from one log. Another kill of each, and three of TOP and two of TEA, were compared on 2 January 2027: every time away, and every gap between phases that isn't named below, matches within 2s.

- [x] **Every boss's times away and every enrage in FRU, TOP and UWU.** Checked against Thaliak, 2 January 2027. They match within 1s, apart from the two UWU fixes below and TOP P5, where one exit is 2s apart. TOP P1's enrage is 2s apart too. PPDP keeps cactbot's for both.
- [x] **DSR, TEA and UCoB** aren't on Thaliak yet, but a second log of each agrees, 2 January 2027. They also match cactbot, and the few times guides give: Thordan leaving at 0:32, Twintania's 3:00 and all nine of Golden Bahamut's stacks and busters.

- [ ] **Guessing kill times from a report** needs FF Logs to name the phases like PPDP does. *Log.* Tested with UMAD only. UWU's P5 and DSR from the checkpoint are the likeliest to have gaps.

- [~] **FRU P4 can end from the second Morn Afah (2:42) until the enrage (2:55).** *Game.* Two guides ([NAUR](https://naurffxiv.com/ultimate/fru/guide/p4), [dynamis.gg](https://dynamis.gg/fru/p4/)) say the bosses stop at 1 HP before that. Cactbot and Thaliak agree on the enrage. Thaliak has Pandora 1:17 after it, the same gap as the log.
- [~] **FRU's intermission: the Ice Veil can be broken until its enrage** (1:07 after P2 ends). *Log.* The log's group needed nearly all of it. The four crystals count as one enemy.
- [~] **TOP P2: Packet Filter ends when Limitless Synergy finishes, and one boss turns invincible 5s later** (Optimized Passage of Arms). *Log.* From experience it's about two GCDs of cleave, and those two casts in cactbot are 5.0s apart. After that it counts as one target until both are dead. DoTs and debuffs on the first boss aren't taken off when it dies.
- [ ] **TOP P6: the comets aren't included.** *Log.* Too few hits in the log to be picked up. Cactbot has them appearing 3:05 into the phase.
- [~] **DSR P4: the eyes leave 1:14 in.** *Log.* From cactbot, which has the enrage landing 12s later.
- [~] **DSR P5: the meteors last 8.7s.** *Log.* The second log has 12.2s. Cactbot has them landing after 14.7s, so a slower group gets the boss back up to 6s later.
- [x] **DSR P5 and TEA P3 can end after the enrage starts.** Two logs killed the boss 2.6s and 5.6s later than PPDP allowed, so both now go that far. 2 January 2027.
- [~] **DSR P3 to P4 takes 17.4s or 20.2s.** *Log.* The two logs differ. PPDP uses the longer one.
- [x] **TEA: Temporal Stasis freezes everyone for 9s,** from 17.1s into the intermission. Nobody can act, and the time left on buffs stands still. So does Polyglot's timer. Two logs, 2 January 2027: between 8.5s and 10s for each player. With it, nine skills PPDP used to refuse in those logs are fine.
- [ ] **TEA: do cooldowns stand still in Temporal Stasis too?** *Log.* PPDP says no. No log shows a cooldown coming back late, but nobody pressed one close enough to be sure. Songs stand still in PPDP, and that's a guess as well.
- [~] **DSR P7: a kill counts until the third hit of Morn Afah's Edge.** *Docs.* A guide has it killing three players per hit.
- [~] **TEA P3: the last adds stay as long as they can** (Cruise Chaser 25s, Brute Justice 49s). *Log.* They probably die sooner in a real pull, so there's less cleave than shown.
- [~] **TEA P4: a kill counts until the last player is locked away.** *Log.* From cactbot.
- [x] **UWU P1: Garuda leaves at 2:53.9.** Thaliak has 2:53. Cactbot's 2:56.5 is when Feather Rain lands, and that's 2.6s after she leaves everywhere else in the fight. PPDP had 2:56.5.
- [x] **UWU P2: Ifrit leaves 2:35 after he can be hit.** Thaliak. Icy Veins' 2:45 counts from Garuda's exit. PPDP had counted it from when he can be hit, 10s too late.
- [~] **UWU: Ultima enrages 6:34 after she can be hit.** *Log.* PPDP and Thaliak agree within 1s. It depends on the Ultima Aether gauge, so a pull could still differ. The primals' order is random, and PPDP uses the log's.
- [ ] **UWU P4: the Magitek Bits can be hit for 12s, and Lahabrea for 13s.** *Log.* Cactbot and Thaliak agree. Limit breaks usually kill both sooner, and then Ultima comes sooner too: 2.4s in the second log. Lahabrea wasn't in PPDP before.

## Limit breaks

- [ ] **How long tank limit breaks last.** *Game.* PPDP uses the [wiki's](https://ffxiv.consolegameswiki.com/wiki/Limit_Break) numbers: 8s, and 12s for level 2. AkhMorning also says 8s. The game's own text says 12s for level 3, and it and AkhMorning say 15s for level 2. PPDP only shows these, so nothing else changes if they're wrong.
- [ ] **How long ranged and caster limit breaks lock you.** *Log.* From AkhMorning and the wiki, which agree: ranged 3.1s and 3.7s, caster 5.1s and 8.1s (levels 2 and 3). Logs match for both melee levels and for a tank's level 3.
- [ ] **When the damage lands.** *Log.* Logs imported from now on show it.
- [ ] **How much a planned limit break would do.** There's no known formula, only how the levels and roles compare. It depends on the party's weapons. Damage from more logs might give a number to use.
- [ ] **Limit break during a dance, Mudra or Ten Chi Jin.** *Game.* PPDP allows it and keeps the dance or mudra going.

## Outlined skills

PPDP outlines a skill when the game would: the next step of a combo, or a proc.

- [x] **Procs that one buff lights up,** such as Disesteem from Scorn. The game's own table (`ActionProcStatus`) lists them, and `npm run check-jobs` compares every job with it.
- [x] **Monk's skills light up by form.** The Balance's [basic guide](https://www.thebalanceffxiv.com/jobs/melee/monk/basic-guide/) says so.
- [ ] **Procs the table leaves out.** *Game.* Do these get the outline? Dark Arts on Edge and Flood, Inner Release on Fell Cleave, Hawk's Eye on Refulgent Arrow, Silken and Flourishing buffs, Overheated on Blazing Shot, Kassatsu on Hyosho Ranryu, Dualcast on Verthunder III and Veraero III, Magicked Swordplay on Enchanted Riposte, Divine Might on Holy Spirit, and Summoner's Rites.
- [ ] **Viper's second step.** *Game.* PPDP only outlines the one that leads to the finisher my venom makes stronger. The game might outline both.
- [ ] **Monk's pairs.** *Game.* PPDP outlines Leaping Opo with Opo-opo's Fury and Dragon Kick without it, and the same for the other forms. The game might outline both. During Perfect Balance PPDP outlines neither.
- [ ] **Midare Setsugekka with 3 Sen, and Communio on the last Lemure Shroud.** *Game.* Both are my guess.

## Icons

- [ ] **Delirium** should show the 3-stack icon.
- [ ] **Darkside** uses the icon from its older buff. It is only a gauge now.

## Not included at all

Buffs from other players. Positionals always count as hit, and random things such as crits are averaged.
