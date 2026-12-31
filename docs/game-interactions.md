# How the game works

Rules of the game that PPDP follows, apart from the numbers. Formulas are in [game-formulas.md](game-formulas.md). Anything unsure is also in [to-verify.md](to-verify.md).

**Status:** *Confirmed* (sources or a test agree), *User* (from the user's experience, not checked yet), *Assumed* (our best guess).

## Snapshots

- **Your damage keeps the buffs and debuffs from when you used the skill.** What starts or ends later doesn't change it. The boss works the same way. *User*
- **This includes every tick of a DoT.** Put one on during your buffs, a potion or a debuff on the boss, and all its ticks keep that bonus, even if the buffs end a second later. Your other skills lose the bonus as soon as the buffs end. *Confirmed: the user, and The Balance's [Paladin guide](https://www.thebalanceffxiv.com/jobs/tanks/paladin/skills-overview/) says the same of Goring Blade's old DoT*
- **Skills with a cast** snapshot when the cast finishes. *Assumed*
- **Pets are the exception.** Their buffs are checked at each of their own hits, not when you summon them. See [Pets](game-formulas.md#pets). *Confirmed*

## The pull

- **The first GCD starts a little early,** so its damage lands at 0:00.10. You can set that from 0 to 0.2s under Timing. How early depends on the skill: its hit delay, plus its cast or mudra. *PPDP's rule, from the user*
- **Nothing lands before that.** Anything that hits the boss waits until it would land at that time or later. *PPDP's rule*
- **Skills that need combat** can be used from that first hit on, so Perfect Balance waits for Dragon Kick to land. *Assumed, not checked in game yet*
- **By hand too.** An unsnapped first GCD put at 0:00 or earlier means "at the pull", so it's timed the same way. Put it after 0:00 and it stays exactly there. *PPDP's rule*
- **Only at the pull.** When a boss comes back later, you can't target it any sooner, so the first GCD is pressed when it can be hit.

## Damage over time

- **Damage:** same as a normal hit, then multiplied by a small bonus from Skill Speed or Spell Speed. Auto-attacks get it too. Other hits don't. See [Stats](game-formulas.md#stats). *Confirmed*
- **Ticks can crit and direct hit,** using the crit rate from the snapshot. *Confirmed*
- **Guaranteed crits don't apply to ticks.** Life Surge on Chaotic Spring only affects the first hit. *Confirmed, from the skill's description*
- **Using it again early replaces it.** The old DoT is removed first, along with every tick it hadn't dealt yet. The new one starts at full length with a new snapshot. *User*
- **The timer runs during downtime,** but ticks do nothing while the boss can't be targeted or is invincible. This beats the snapshot rule. *User*
- **A phase change removes it,** because the next boss is a new one. *User*
- **If the skill ghosts, the DoT isn't applied.** *Assumed*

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
- **Party buffs you give only count for you,** such as Battle Litany. Buffs from others aren't included.
- **No random numbers.** Crits, direct hits and the 5% damage spread are averages.

## Debuffs you put on one enemy

- **Death's Design** only raises damage to enemies that have it. Shadow of Death puts it on one enemy, and Whorl of Death on every enemy it hits. *Confirmed*
- **It lasts 30s, and each use adds 30s, up to 60s.** The hit that first puts it on doesn't get the bonus. *Confirmed, except for that first hit*
- **All debuffs are cleared when the boss changes,** even if it's the same one in the story. TOP's Omega loses them when he becomes untargetable after P3. *User*

## Reaper

- **Soul Reaver and Executioner** are lost if you press any other GCD. oGCDs are fine. *User, and the game's trait text*
- **Infuriate** only works in combat, so not before the pull. *Game text*
- **Starting Enshroud** removes Perfectio Parata, so a saved Perfectio is lost. *Game text (Enhanced Enshroud trait)*
- **During Enshroud** only its own GCDs, Shadow of Death, Whorl of Death and Harvest Moon can be used. *User, to be checked*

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

- **Fuka** makes casts, GCDs and auto-attacks 13% shorter. It doesn't touch the cooldown of abilities. *Game text*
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

## Debuffs that limit targets

- **UMAD P3 (Epic Hero, Fated Hero)** and **TOP P2 (Packet Filter)** let you hurt only one of the two bosses, so extra targets don't count. *Confirmed*
- **TOP P2:** Packet Filter falls off after Limitless Synergy. Both bosses can be hit for about two GCDs, then one turns invincible until the other dies. *User*

## Ghosting and downtime

- **A boss that can't be targeted, or is invincible, takes no damage at all.** Hits already in the air, new hits and DoTs already on it all do nothing. *User*
- **Pets wait when there's nothing to hit.** They start again after your next hit. *User*
