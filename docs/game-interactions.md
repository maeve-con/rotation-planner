# How the game works

Rules of the game that PPDP follows, apart from the numbers. Formulas are in [game-formulas.md](game-formulas.md). Anything unsure is also in [to-verify.md](to-verify.md).

**Status:** *Confirmed* (sources or a test agree), *User* (from the user's experience, not checked yet), *Assumed* (our best guess).

## Snapshots

- **Your damage keeps the buffs and debuffs from when you used the skill.** What starts or ends later doesn't change it. The boss works the same way. *User*
- **This includes every tick of a DoT.** Put one on during your buffs, a potion or a debuff on the boss, and all its ticks keep that bonus, even if the buffs end a second later. Your other skills lose the bonus as soon as the buffs end. *Confirmed: the user, and The Balance's [Paladin guide](https://www.thebalanceffxiv.com/jobs/tanks/paladin/skills-overview/) says the same of Goring Blade's old DoT*
- **Skills with a cast** snapshot half a second before the cast bar ends. From then on you can move without losing the cast, and the hit delay counts from there too. *Xivgear and Ama's sim*
- **Pets are the exception.** Their buffs are checked at each of their own hits, not when you summon them. See [Pets](game-formulas.md#pets). *Confirmed*

## The pull

- **The first GCD starts a little early,** so its damage lands at 0:00.10. You can set that from 0 to 0.2s under Timing. How early depends on the skill: its hit delay, plus its cast or mudra. *PPDP's rule, from the user*
- **Nothing lands before that.** Anything that hits the boss waits until it would land at that time or later. *PPDP's rule*
- **Skills that need combat** can be used from that first hit on, so Perfect Balance waits for Dragon Kick to land. *User*
- **By hand too.** An unsnapped first GCD put at 0:00 or earlier means "at the pull", so it's timed the same way. Put it after 0:00 and it stays exactly there. *PPDP's rule*
- **Only at the pull.** When a boss comes back later, you can't target it any sooner, so the first GCD is pressed when it can be hit.

## Damage over time

- **Damage:** same as a normal hit, then multiplied by a small bonus from Skill Speed or Spell Speed. Auto-attacks get it too. Other hits don't. See [Stats](game-formulas.md#stats). *Confirmed*
- **Ticks can crit and direct hit,** using the crit rate from the snapshot. *Confirmed*
- **Guaranteed crits don't apply to ticks.** Life Surge on Chaotic Spring only affects the first hit. *Confirmed, from the skill's description*
- **Using it again early replaces it.** The old DoT is removed first, along with every tick it hadn't dealt yet. The new one starts at full length with a new snapshot. *User*
- **The timer runs during downtime,** but ticks do nothing while the boss can't be targeted or is invincible. This beats the snapshot rule. *User*
- **A phase change removes it,** because the next boss is a new one. Areas on the ground stay: Salted Earth, and we assume Doton and the like. *User, and UMAD logs for Salted Earth*
- **If the skill ghosts, the DoT isn't applied.** *Assumed*

## Gauges and buffs

- **Gauges fill when the skill goes off,** not when it lands: at the press, or for a cast when it locks in, half a second before the bar ends. The same goes for stacks and procs. *User*
- **MP is the exception:** it comes when the hit lands, and a skill whose hit finds nothing still gives it. It also keeps coming back in downtime and cutscenes, 200 every 3s. *Real MP in UMAD logs*
- **A skill whose hit finds nothing still gives its buffs.** Hitting an immune boss doesn't, but still continues the combo. *UMAD logs, the immune part only once*
- **The Blackest Night gives Dark Arts when the shield breaks.** Until then, an Edge costs MP. So you can press it with Dark Arts up, as long as you use that before the new shield breaks. *UMAD logs*
- **Buffs last a little longer than they say.** They help from the press, but their time starts when the skill lands. Supplication Ready lasts 31.3s, because Atonement takes 1.3s to land. A few start at the press: Life of the Dragon, Overheated, Devilment and Searing Light. *UMAD logs*

## Critical hits

- **Crit rate buffs add up.** Two 10% buffs are 20%. Damage buffs multiply instead. *Confirmed*
- **Guaranteed crits still gain from crit rate buffs.** They can't crit more often, so the buff becomes damage: `1 + buff rate × (crit damage − 1)`. With crit damage of 1.628, Battle Litany's 10% makes Life Surge hits about 6.2% stronger. *Confirmed*
- **Guaranteed direct hits work the same way** with direct hit rate buffs: `1 + buff rate × 0.25`. *Confirmed. No job in PPDP has one yet*
- **Your own Direct Hit stat** also helps guaranteed direct hits, through Determination. *Confirmed*

## Combos

- **Dragoon:** both combos have five parts and end in Drakesbane. After Wheeling Thrust, Fang and Claw becomes Drakesbane. After Fang and Claw, Wheeling Thrust does. *Confirmed*
- **Draconian Fire** comes from Drakesbane (or Coerthan Torment) and lasts 30s. Raiden Thrust or Draconian Fury uses it up, and so does a wrong melee GCD. *Confirmed: the skill descriptions, and the user*
- **Piercing Talon** doesn't touch the combo or Draconian Fire. *Confirmed: the user*
- **Starting a new combo drops the old one.** PPDP only does this if you allow it on that action. *Confirmed*
- Weaponskills that don't touch a combo can go in the middle of it. *Confirmed, in the game's data*

## What PPDP leaves out on purpose

- **Positionals always hit.** No True North, and no missed ones.
- **Combo skills are never used out of order,** even though most still do reduced damage in game.
- **MP for Red Mage, Pictomancer and Summoner.** Red Mage and Summoner slowly run out without Lucid Dreaming. PPDP assumes you press it in time, so leave a weave slot for it. Black Mage's MP is counted.
- **Party buffs you give only count for you,** such as Battle Litany. Buffs from others only count when party buffs are turned on, see [Party buffs](#party-buffs).
- **No random numbers.** Crits, direct hits and the 5% damage spread are averages.

## Party buffs

Only with the switch on. The numbers are in `data/party-buffs.json`, and match the game's text at levels 100, 90, 80 and 70 (`npm run check-jobs`).

- **They work like your own buffs:** a hit gets what was up when it was pressed, damage buffs multiply, and critical and direct hit chances add up. *Logs: FF Logs' own multipliers add up the same way*
- **In a real pull** they start and end when the log says, so one that was cut short by a death or a phase change stays short. *Logs*
- **The same buff twice is one buff.** The later one replaces the earlier one, and Bard songs replace each other. *Confirmed for buffs in general*
- **Dokumori and Chain Stratagem are on the boss.** They end with the phase, and don't help against a second enemy.
- **The Balance and The Spear** give 6% to half the roles and 3% to the rest. PPDP picks the right one for your job. *Game text*
- **Radiant Finale** is 2% on its first use, because only one song was sung by then, and 6% after that. You can change each one. *Logs, UMAD: the first one adds 2%*
- **Standard Finish and Devilment** assume you're the dance partner. The Esprit part is left out, because it only matters to the Dancer.
- **Your pets and your shadow get them too.** *Logs, for Summoner and Dark Knight*
- **Critical hit buffs give Monk more chakra,** as they make critical hits more likely.
- **Your own job's buffs aren't on the list.** You press those yourself, and two of the same job in a party isn't covered.

## Debuffs you put on one enemy

- **Death's Design** only raises damage to enemies that have it. Shadow of Death puts it on one enemy, and Whorl of Death on every enemy it hits. *Confirmed*
- **It lasts 30s, and each use adds 30s, up to 60s.** The hit that first puts it on doesn't get the bonus. *Confirmed, except for that first hit*
- **All debuffs are cleared when the boss changes,** even if it's the same one in the story. TOP's Omega loses them when he becomes untargetable after P3. *User*

## Reaper

- **Soul Reaver and Executioner** are lost if you press any other GCD. oGCDs are fine. *User, and the game's trait text*
- **Infuriate** only works in combat, so not before the pull. *Game text*
- **Starting Enshroud** removes Perfectio Parata, so a saved Perfectio is lost. *Game text (Enhanced Enshroud trait)*
- **During Enshroud** only its own GCDs, Shadow of Death, Whorl of Death, Harvest Moon, Harpe and Soulsow can be used. *User, and UMAD logs for the last two*

## Monk

- **Greased Lightning** always makes GCDs, casts and auto-attacks 20% shorter. Riddle of Wind halves the time between auto-attacks on top of that. *Game text. That they multiply is from Xivgear*
- **Each form skill moves you to the next form:** opo-opo, raptor, coeurl. Raptor and coeurl skills need their form. Opo-opo skills work anywhere, but only get their bonus in their own form. *Game text*
- **Using an opo-opo skill in another form** counts as breaking a combo, so PPDP only allows it if you say so. *PPDP's rule*
- **Formless Fist** counts as any form for one skill. Form Shift, Fire's Reply and every blitz give it. *Game text*
- **Fury** makes the next Leaping Opo, Rising Raptor or Pouncing Coeurl stronger. It has no timer. *Game text*
- **Perfect Balance** needs combat and no Beast Chakra. Each of its three skills opens a chakra of its own kind. *Game text*
- **The blitz** depends on the three chakra: all the same is Elixir Burst, all different is Rising Phoenix, two kinds is Celestial Revolution. With both Nadi open it's always Phantom Rush. *Game text*
- **Chakra** open on every critical hit with a weaponskill, except Six-sided Star. Forbidden Meditation gives 5 before the pull and 1 in combat. *Game text*
- **Brotherhood** also gives a chakra for each of your weaponskills, and raises the limit to 10. *Game text*

## Machinist

- **Reassemble** makes the next weaponskill a critical direct hit. It doesn't help damage over time, and Full Metal Field doesn't use it up. *Game text*
- **Hypercharge** costs 50 Heat, or nothing after Barrel Stabilizer. It gives 5 uses of Blazing Shot or Auto Crossbow, which have a 1.5s GCD that speed doesn't change. *Game text, 1.5s from both simulators*
- **Blazing Shot** takes 15s off both Double Check and Checkmate. *Game text*
- **Wildfire** counts the weaponskills that land in its 10s, up to 6, and does 240 potency for each. It can't be a critical or direct hit. Detonator sets it off early. If the boss is gone when it goes off, it's lost. *Game text. No luck: both simulators*
- **Automaton Queen** uses all your Battery, at least 50. Every attack grows with it, so 100 hits exactly twice as hard as 50. *Game text*
- **Queen Overdrive** makes her skip to Pile Bunker and Crowned Collider. The Arm Punches she hadn't used are lost. *Game text*
- **Flamethrower** goes on until your next action, and stops auto-attacks. Use "Extra wait" on the next action to keep it going. *Game text*

## Dancer

- **The steps are part of Standard Step and Technical Step.** You place the step and the finish, and PPDP assumes every step is right. The finish can wait up to 15s, such as before the pull. *PPDP's rule*
- **While dancing,** nothing else works except a potion. *Game text, potion assumed*
- **Flourish** turns the next Standard Step into Finishing Move. They share one 30s cooldown. *Game text*
- **Procs:** Cascade, Fountain and their AoE versions have a 50% chance of a Silken proc. Using one has a 50% chance of a feather, and each feather a 50% chance of Threefold Fan Dance. *Game text*
- **Esprit** comes from your own GCDs, and from your partner (Standard Finish) or the whole party (Technical Finish). Saber Dance and Dance of the Dawn cost 50. *Game text*
- **Your partner's damage isn't counted,** and neither is what your buffs do for the party. So the plan with the most DPS here isn't always the best one for the group. *PPDP's rule*

## Bard

- **Songs** last 45s, and a new one ends the old one. Every 3s there's an 80% chance of Repertoire, which also gives 5 Soul Voice. *Game text*
  - **The Wanderer's Minuet:** up to 3 stacks for Pitch Perfect
  - **Mage's Ballad:** 7.5s off Heartbreak Shot and Rain of Death
  - **Army's Paeon:** GCDs and auto-attacks 4% shorter for each, up to 16%. The next song then starts with Army's Muse
- **Empyreal Arrow** always gives Repertoire during a song. *Game text*
- **Apex Arrow** uses all your Soul Voice. From 80 it also gives Blast Arrow. *Game text*
- **Coda:** each song gives its own. Radiant Finale uses them, and is 2, 4 or 6% for 1, 2 or 3. Radiant Encore goes by the same number. *Game text*
- **Iron Jaws** starts Caustic Bite and Stormbite again with the buffs you have then, if they're still on. *Game text*
- **Only what your songs and buffs do for you is counted.** *PPDP's rule*

## Red Mage

- **Dualcast:** any spell you really cast makes the next one instant, for 15s. An instant spell doesn't give it. *Game text*
- **Which instant buff goes first:** Acceleration, then Dualcast, then Swiftcast. Only one is used, and the others stay. A spell Acceleration can't help uses Dualcast, and Acceleration stays. *User, and the [Console Games Wiki](https://ffxiv.consolegameswiki.com/wiki/Dualcast)*
- **What loses Dualcast:** weaponskills, all four finishers and potions. Abilities don't, and Grand Impact doesn't either. *User*
- **Mana balance:** when one kind is more than 30 behind the other, you only get half of it, rounded down. *Console Games Wiki, Icy Veins*
- **Mana Stacks:** each Enchanted melee skill gives one, except Reprise, which only keeps the ones you have. With 3, Verthunder and Veraero turn into Verflare and Verholy. Any other spell loses them, so PPDP treats them like a combo: it refuses, unless you choose to break it. *Game text, and the user for keeping and losing them*
- **Procs:** Verthunder III and Veraero III have a 50% chance, and it's sure with Acceleration. Verflare and Verholy have 20%, and it's sure if their own mana is the lower one. Acceleration does nothing for them, and isn't used up. *Game text and user*
- **Magicked Swordplay:** one stack pays for both kinds of mana. *Game text*
- **Manafication** ends any combo, so not between Verflare and Resolution. *Game text*
- **Jolt III and Impact are Grand Impact** while it's ready. *Game text*
- **Embolden** is 10% for you, and only for magic. Fleche, Contre Sixte, Engagement, Displacement and Corps-a-corps are physical. *Game data*
- **Spell speed** makes spells and casts faster, but not the melee combo. *Players, in older guides*

## Pictomancer

- **Colours:** Aetherhues lasts 30s, so anything can go in between. Subtractive Palette can start in the middle, and the rest carries on afterwards. *Game text, and [The Balance](https://www.thebalanceffxiv.com/jobs/casters/pictomancer/basic-guide/)*
- **Paint:** PPDP counts white and black together, up to 5. Monochrome Tones turns one black. Until you use Comet in Black, Holy in White doesn't work. *Game text, and The Balance*
- **Creatures** always go Pom, Wing, Claw, Maw. Winged Muse gives Mog of the Ages and Fanged Muse gives Retribution of the Madeen. Only one portrait fits, so a new one replaces it. *Game text, and The Balance for replacing it*
- **Motifs** take a 3s cast and a 4s GCD, which speed never changes. Before combat they're instant. PPDP starts the fight with Pom, Hammer and Starry Sky painted. *Game text. The start is PPDP's rule*
- **Hammers** are always critical direct hits. Other spells can go in between. A new hammer can't be painted until they're used or run out. *Game text*
- **Hyperphantasia:** the next 5 colour spells, Holy, Comet or Star Prism are 25% faster. Hammers, motifs and Rainbow Drip aren't, and don't use it. The fifth gives Rainbow Bright. PPDP assumes you stay in the circle. *Game text*
- **Rainbow Bright** makes Rainbow Drip instant, with a 2.5s GCD instead of 6s. Spell speed still shortens it. If Swiftcast is up too, Rainbow Bright is used and Swiftcast stays. *User, Xivgear and Ama's sim*

## Summoner

- **Demi-summons** always go Solar Bahamut, Bahamut, Solar Bahamut, Phoenix, and start over after a wipe. They share one 60s cooldown, which spell speed shortens. *Order: user and Icy Veins. Cooldown: [Icy Veins](https://www.icy-veins.com/ffxiv/summoner-pve-dps-melding-stat-priority-consumables)*
- **While one is out** (15s), Ruin III and Tri-disaster turn into its own spells. The primals don't work until it leaves. Ruin IV does. *Game text and user*
- **It attacks four times by itself,** about 4.2, 6.8, 9.4 and 12.6s after you call it. The first can come anywhere from 3.2 to 5.2s. *A UMAD log*
- **Each demi-summon gives one use of Ifrit, Titan and Garuda,** in any order. *Game text*
- **Attunement:** 2 Ruby Rites, 4 Topaz Rites or 4 Emerald Rites, within 30s. The next summon takes away what's left, and the favor too. PPDP warns you. *User*
- **Titan's Favor:** each Topaz Rite gives one Mountain Buster. The next Topaz Rite overwrites it. *User and The Balance*
- **The favors have no time limit.** Crimson Cyclone, Slipstream and Mountain Buster still work after the 30s, until the next summon. *User*
- **Emerald Rite** has a 1.5s GCD that speed doesn't change. *User and Ama's sim*
- **Summons do their own damage,** with the pet formula and the buffs up when they hit. *Ama's sim*
- **Carbuncle** is always out. *PPDP's rule*

## Black Mage

- **Astral Fire** makes fire 40, 60 or 80% stronger with 1, 2 or 3 stacks, and ice 10, 20 or 30% weaker. **Umbral Ice** makes fire 10, 20 or 30% weaker, and free. Ice does normal damage in it. Neither runs out. *Icy Veins*
- **Enochian:** everything does 27% more in either one. *Game text*
- **Swapping at 3 stacks** halves the cast of the opposite spell. *Icy Veins*
- **MP:** fire costs double in Astral Fire, unless an Umbral Heart pays. Flare with any hearts uses them all, and costs 66% of your MP instead of all of it. Despair takes everything. Both need at least 800. *Game text, and the user for Flare*
- **Getting MP back:** each ice spell you cast while you're in Umbral Ice gives 2,500, 5,000 or 10,000, for the stacks you had when you cast it. Blizzard III from Astral Fire gives none. *User, Icy Veins and the Console Games Wiki*
- **Paradox** is ready after leaving Astral Fire with 3 stacks, or Umbral Ice with 3 stacks and 3 hearts, and after Manafont. In Astral Fire it gives Firestarter. *Game text*
- **Firestarter** makes the next Fire III instant and free, and stays when you swap. *Game text, and The Balance*
- **Thunderhead** comes each time you go into Astral Fire or Umbral Ice from the other one or from nothing, and from Manafont. High Thunder and High Thunder II replace each other. *Game text, and The Balance*
- **Astral Soul:** one for each Fire IV, three for each Flare. 6 make Flare Star ready. Leaving Astral Fire loses them. *Game text*
- **Polyglot** comes every 30s from your first Astral Fire or Umbral Ice, up to 3. *Game text*
- **Ley Lines:** PPDP assumes you stay in them for the full 20s. *PPDP's rule*

## Viper

- **Swiftscaled** makes GCDs and auto-attacks 15% shorter, and Hunter's Instinct adds 10% damage. *Game text*
- **Honed Steel and Honed Reavers:** each basic starter makes the other one stronger, so they alternate. *Game text*
- **Venoms** make one finisher stronger, and each finisher gives the venom for the next. *Game text.* A different finisher loses it. *Not checked in game yet*
- **Vicewinder** opens both coils, which can go in either order. Each coil opens Twinfang and Twinblood. *Game text*
- **Reawaken** costs 50 Offerings, or nothing after Serpent's Ire. It gives 5 Tribute, one for each Generation and one for Ouroboros. *Game text*

## Ninja

- **15% haste** is always on, so its GCD without extra skill speed is 2.12s. *Game text*
- **Ninjutsu are one step in PPDP.** The mudra are part of it, so you place Suiton, not Ten, Chi and Jin. They need no target, so they can start before the pull or during downtime. *PPDP's rule*
- **All ninjutsu share 2 charges** of 20s. *Game text*
- **Kassatsu** makes the next one free and 30% stronger, and turns Hyoton into Hyosho Ranryu and Katon into Goka Mekkyaku. *Game text*
- **Ten Chi Jin** gives three free ninjutsu: one mudra, then two, then three. Each has to end on a different mudra. *Game text*
- **Kazematoi:** Armor Crush gives 2, and each Aeolian Edge uses one for more potency. Up to 5. *Game text*
- **Bunshin** makes your shadow attack with your next 5 weaponskills, for 5 Ninki each. *Game text*
- **Higi** turns Bhavacakra into Zesho Meppo and Hellfrog Medium into Deathfrog Medium. Meisui makes the next one stronger. *Game text*

## Samurai

- **Hissatsu: Senei and Guren** have a 60s cooldown from level 94, and 120s before that. *Game's trait text, and a UMAD log*
- **Fuka** makes GCDs and auto-attacks 13% shorter. It doesn't touch the cooldown of abilities, and the cast of iaijutsu and Ogi Namikiri is always 1.3s. *Game text, casts from logs*
- **Iaijutsu** need an exact number of Sen: 1 for Higanbana, 2 for Tenka Goken, 3 for Midare Setsugekka. All of it is used. *Game text*
- **Meikyo Shisui** makes three combo skills work on their own, and then Gekko also grants Fugetsu and Kasha grants Fuka. Iaijutsu, Ogi Namikiri and Enpi don't spend a stack. *Game text*
- **Gyofu and Fuko** spend a stack too, though they don't need one. That's never worth it, so PPDP doesn't allow either during Meikyo Shisui. *From the user, not checked in game yet*
- **A Kaeshi waits** until you use it or another Midare or Tenka Goken replaces it. *From the user, not checked in game yet*
- **Tendo** turns the next Midare or Tenka Goken into its Tendo version. Higanbana doesn't use it. *Game text*
- **Midare, Ogi Namikiri and their Kaeshi** always crit, but aren't sure direct hits. *Game text*
- **Kaeshi: Namikiri** can be used for 30s after Ogi Namikiri. *Confirmed by the user*
- **Kaeshi: Namikiri** gives no Meditation. Xivgear's simulator counts one, but the game's text doesn't. *Game text*
- **Meditate** ends at your next action. *Game text*

## Potions

- They raise your main stat by 10%, up to a limit, for 30s. High quality ones come back after 4:30. *Game data, Xivgear*
- They count at the moment a hit snapshots, like any other buff on you. A DoT put on during one keeps it. Pets get it as it runs. *[Snapshots](#snapshots)*
- Item level sync doesn't lower them. *Confirmed by the user*

## Limit breaks

- **They don't use the GCD,** but nothing else works during the cast and for a while after it. A melee level 3 takes 8.2s in total. *Logs*
- **Nothing makes the cast shorter.** *AkhMorning*
- **They don't break combos.** *Game data*
- **The damage comes from the whole party's weapons.** Buffs, your own gear, critical hits and direct hits don't change it. *AkhMorning*
- **The damage isn't part of anyone's DPS.** FF Logs lists it on its own, and PPDP leaves it out of DPS and potency. *Logs*

## Debuffs that limit targets

- **UMAD P3 (Epic Hero, Fated Hero)** and **TOP P2 (Packet Filter)** let you hurt only one of the two bosses, so extra targets don't count. *Confirmed*
- **TOP P2:** Packet Filter falls off after Limitless Synergy. Both bosses can be hit for about two GCDs, then one turns invincible until the other dies. *User*

## Auto-attacks

- **They start with your first action** and go on at your weapon's speed while there's something to hit. PPDP assumes you're always in range, casters too. *PPDP's rule*
- **A cast bar stops the timer** until the cast locks in. So do limit breaks. *Logs*
- **Ten Chi Jin and Flamethrower** don't stop the timer, only the swing. Once it's due, the game tries again about every second. *Logs for Ten Chi Jin*
- **Casters hit with Strength,** which they have next to none of: 1 damage at level 100, except Summoner. At 70 it's up to 1% of a Red Mage's damage if you're always in range. *Logs*
- **A real pull uses the same rules,** not the swings in the log, so you can compare it with a plan. The log usually has 2 to 9% fewer, because of time out of range. *PPDP's rule*

## Ghosting and downtime

- **A boss that can't be targeted, or is invincible, takes no damage at all.** Hits already in the air, new hits and DoTs already on it all do nothing. *User*
- **A skill that goes off counts, even if its hit finds nothing.** It still continues the combo and gives its gauge, MP and stacks. Only the damage is lost. *User*
- **Temporal Stasis (TEA)** freezes everyone for 9s. Nobody can act, and the time left on your buffs stands still, and so does Polyglot's timer. What's on a boss isn't affected. *Logs*
- **Pets wait when there's nothing to hit.** They start again after your next hit. *User*

## Below level 100

What works differently at 90, 80 and 70, apart from potencies and skills you don't have yet. All from the game's text at that level, except where it says otherwise. The unsure ones are in [to-verify.md](to-verify.md#levels-70-80-and-90).

- **DRK:** below 96, Delirium makes Bloodspiller and Quietus free and gives MP back, instead of turning them into Scarlet Delirium and Impalement. At 70 there's no Living Shadow.
- **WAR:** no Burgeoning Fury below 96. At 70 Infuriate gives no Nascent Chaos, and Mythril Tempest gives no Beast Gauge.
- **GNB:** below 88 the gauge holds 2 cartridges, and Bloodfest gives 2 and raises the limit to 4. At 70 there's no Bloodfest.
- **PLD:** Requiescat instead of Imperator below 96, with the same four stacks. At 70 Prominence gives no Divine Might.
- **DRG:** no Firstminds' Focus below 90. Coerthan Torment gives no Draconian Fire below 82, and Drakesbane none below 76. One Life Surge and Winged Glide at 80.
- **MNK:** below 88, Brotherhood gives your own weaponskills the same 20% as everyone else's. At 70, 80% of critical hits open a chakra, and you're 15% faster instead of 20%.
- **NIN:** Trick Attack instead of Kunai's Bane below 92, on one enemy, from behind. Meisui gives no stronger Bhavacakra below 88. Finishers give 10 Ninki at 80 and 5 at 70. Kassatsu works with Katon and Hyoton at 70.
- **SAM:** Hissatsu: Senei and Guren take 120s below 94. At 70, Fugetsu and Fuka are 10% instead of 13%, Iaijutsu take 1.8s, there's no Meditation or Tsubame-gaeshi, and Meikyo Shisui has one charge.
- **RPR:** below 96, Gluttony gives two Soul Reavers. No Void Shroud at 80. No Shroud Gauge at all at 70.
- **VPR:** Reawaken gives four Anguine Tributes below 96. At 80 there's no Serpent Offerings Gauge or Rattling Coil. At 70 there's no Twinfang or Twinblood.
- **MCH:** a Rook Autoturret instead of the Queen at 70, and Wildfire counts 100 potency for each weaponskill instead of 240.
- **DNC:** the stronger Esprit gains come at 84, and Esprit itself at 76.
- **BRD:** no Coda at 80. At 70 there's no Soul Voice or Army's Muse, and only Heavy Shot and Quick Nock can give Hawk's Eye, at 20%.
- **RDM:** Jolt II, Verthunder and Veraero below 82 to 84. The rest stays the same.
- **PCT:** two creatures and then Mog below 96. No Rainbow Bright at 90, no Hyperphantasia or hammer combo at 80, no White Paint at 70.
- **SMN:** Bahamut and Phoenix take turns at 80 and 90. At 70 it's always Bahamut. The primals' favours come at 86.
- **BLM:** no Astral Soul below 100. Fire takes away Umbral Ice and gives one Astral Fire. Two Polyglots at 80 and 90, one at 70. No Paradox below 90. Despair has a cast time below 100, and so does Foul at 70.
