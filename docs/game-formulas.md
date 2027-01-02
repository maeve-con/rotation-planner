# Game formulas by level

Stats and damage formulas for the levels Savage and Ultimate use: 70, 80, 90 and 100. Level 110 gets added after Evercold (patch 8.0) is out.

How the app uses these is in [formulas.md](formulas.md). Anything unsettled is also in [to-verify.md](to-verify.md). Last checked: 29 December 2026, patch 7.5.

**Status**

| Mark | Meaning |
|---|---|
| Confirmed | Two or more sources agree, or it's in the game's own data |
| One source | Only found in one place |
| Disputed | Sources disagree. Both are listed |

**Old levels use current formulas.** A level 70 fight today uses patch 7.5's formulas with level 70's values, not the formulas from when level 70 was the cap.

## Main stat

The one attribute a job's damage scales from.

| Main stat | Jobs |
|---|---|
| Strength | PLD, WAR, DRK, GNB, MNK, DRG, SAM, RPR |
| Dexterity | NIN, VPR, BRD, MCH, DNC |
| Intelligence | BLM, SMN, RDM, PCT |
| Mind | WHM, SCH, AST, SGE |

Healer and caster auto-attacks use Strength instead.

## Level values

| Level | Base main | Base sub | Divisor | Attack, tanks | Attack, everyone else |
|---|---|---|---|---|---|
| 70 | 292 | 364 | 900 | **105 (disputed)** | 125 |
| 80 | 340 | 380 | 1300 | 115 | 165 |
| 90 | 390 | 400 | 1900 | 156 | 195 |
| 100 | 440 | 420 | 2780 | 190 | 237 |
| 110 | | | | | |

These are fixed numbers for each level, not your character's stats. AkhMorning calls the first three MAIN, SUB and DIV.

- **Base main, base sub, divisor:** confirmed. [AK-L], [XG], [CPR] and [AMA] agree. Base sub and divisor are also in [GAME].
- **Attack values:** confirmed by [XG], [CPR] and [AMA], except tanks at 70. Level 80 is also in [AK-5], and level 100 in [BAL].
- **Tanks at 70:** [XG] and [CPR] say 105. [AMA] says 125, the same as everyone else, which was true in Stormblood, before tanks got their own value. Use 105 until tested.

## Stats

`baseMain`, `baseSub` and `divisor` come from the table above, so each formula covers every level. `⌊ ⌋` rounds down and `⌈ ⌉` rounds up. All confirmed by the AkhMorning stat pages [AK-S] and [XG] unless noted.

| Stat | Formula | Changed in |
|---|---|---|
| Crit chance | `⌊200 × (crit − baseSub) / divisor + 50⌋ / 1000` | |
| Crit damage | `⌊200 × (crit − baseSub) / divisor + 1400⌋ / 1000` | |
| Direct hit chance | `⌊550 × (dh − baseSub) / divisor⌋ / 1000`, for ×1.25 damage | |
| Determination | `⌊140 × (det − baseMain) / divisor + 1000⌋ / 1000` | 6.0: 130 to 140 |
| Tenacity, damage | `⌊112 × (ten − baseSub) / divisor + 1000⌋ / 1000` | 7.0: 100 to 112 |
| Tenacity, damage taken | `(1000 − ⌊200 × (ten − baseSub) / divisor⌋) / 1000` | 7.0 |
| Speed, DoTs and autos | `⌊130 × (speed − baseSub) / divisor + 1000⌋ / 1000` | |
| GCD and cast time (ms) | `⌊(1000 + ⌈130 × (baseSub − speed) / divisor⌉) × base ms / 10000⌋ × 10` | |
| Guaranteed direct hits | add `⌊140 × (dh − baseSub) / divisor⌋ / 1000` to determination | 6.2 |
| Crit rate buff on a guaranteed crit | `⌊1000 × (1 + buff rate × (crit damage − 1))⌋ / 1000` | |
| Direct hit rate buff on a guaranteed direct hit | `⌊1000 × (1 + buff rate × 0.25)⌋ / 1000` | |
| Piety, MP per tick | `200 + ⌊150 × (piety − baseMain) / divisor⌋` | |
| Defense, damage taken | `(100 − ⌊15 × defense / divisor⌋) / 100` | |

**Crit rate buffs on guaranteed crits:** confirmed by [XG], [AMA] and The Balance's [Machinist guide](https://www.thebalanceffxiv.com/jobs/ranged/machinist/advanced-guide/), which uses it for Reassemble. The guide is from Endwalker, but both simulators still use it. AkhMorning's crit page doesn't mention it.

Haste, one source [CPR]: `⌊⌊(1000 + ⌈130 × (baseSub − speed) / divisor⌉) × base ms / 1000⌋ × (100 − haste %) / 1000⌋ × 10`

## Main stat and weapon

| What | Formula | Status |
|---|---|---|
| Attack power | `(⌊attack × (main stat − baseMain) / baseMain⌋ + 100) / 100` | Confirmed: [XG], [CPR], [AMA], [BAL] |
| Weapon | `⌊baseMain × job modifier / 1000 + weapon damage⌋ / 100` | Confirmed: [AK-5], [XG], [CPR], [AMA] |
| Auto-attack weapon part | `⌊⌊baseMain × job modifier / 1000 + weapon damage⌋ × delay / 3⌋ / 100` | Confirmed: [AK-5], [XG], [AMA] |
| Base main stat | `⌊baseMain × job modifier / 100⌋ + race bonus` | Confirmed: [XG], [BAL] |
| Party bonus | main stat +1% for each role in the party, up to 5% | Confirmed at 5%: [BAL], [AMA] |

AkhMorning has no main stat page yet, and calls it the hardest stat to work out. The stat itself is shown in game. The hard part is the attack value, which decides how much damage each point gives: the game never shows it, so it has to be worked out from damage tests.

## Item level sync

What happens to gear above a duty's item level. PPDP does this in every Ultimate. Source: [XG]'s [Item Level Sync page](https://github.com/xiv-gear-planner/gear-planner/blob/main/docs/xiv-docs/Item-Level-Syncing.md) and its tests, some with values read in game.

1. Items at or below the limit don't change, and keep their materia.
2. An item above it loses **all** its materia.
3. Each of its stats, weapon damage included, is cut to a cap. Stats already under the cap stay as they are, so nothing goes up.

```
cap = round(⌊⌊ItemLevel stat × MeldParam / 100⌋ × slot % / 100⌋ / 10)
```

`ItemLevel stat` is from the ItemLevel table's row for the synced level. `MeldParam` (picked by the item's BaseParamModifier) and `slot %` are from BaseParam. Weapon damage uses the same formula.

- **Checked 30 December 2026:** at an item's own level, the cap has to equal its Strength and its biggest substat. That held for all 1,438 values on 719 items in the gear library. On 2 January 2027 the limits at 345, 375, 475, 605 and 635 were checked the same way, against the real gear of those item levels, weapons included. A test does it for every level.
- **Relics** follow the same rule. A stat under the cap, such as the small 108, stays. *[XG], and confirmed by the user*
- **Food and potions** aren't changed by the sync. *Confirmed by the user, and [XG] does the same*
- **Level sync:** at a lower level with no item level given, the highest item level for that level is used. *[XG]*
- **Effect in FRU (735):** the default sets lose about 34% damage per hit, and Reaper's GCD goes from 2.49s to 2.50s.

| Fight | Level | Item level |
|---|---|---|
| UMAD | 100 | 795 |
| FRU | 100 | 735 |
| TOP | 90 | 635 |
| DSR | 90 | 605 |
| TEA | 80 | 475 |
| UWU | 70 | 375 |
| UCoB | 70 | 345 |

## Damage of one hit

**Tanks, melee and physical ranged**, confirmed by [XG] and [AMA]:

```
d = ⌊⌊⌊⌊potency × attack power⌋ × determination⌋ × tenacity⌋ × weapon⌋
DoTs and autos:        d = ⌊d × speed⌋
job trait:             d = ⌊d × trait⌋
potency under 100:     d + 1
```

**Casters and healers** multiply weapon by potency first, confirmed by [XG] and [AMA]:

```
d = ⌊(attack power × determination, cut to 2 decimals) × ⌊weapon × potency⌋⌋
then speed (DoTs), trait and the +1, as above
```

Then crit, direct hit, a random 95% to 105%, and buffs. Tenacity only counts for tanks.

**Job traits**, one source [XG]: ×1.2 for physical ranged and ×1.3 for casters and healers, not on autos. Melee and tanks have none. Xivgear uses the same numbers at every level.

**Auto-attack potency**, one source [XG]: 80 for Bard and Machinist, 90 for everyone else.

## Pets

A pet uses the same formulas as you, with four changes. Confirmed by [XG], [AMA] and [BAL] for Living Shadow, and by [XG], [AMA] and [IV] for Automaton Queen.

- **Base stat:** `⌊baseMain × pet's job modifier / 100⌋ + pet's race bonus`, instead of yours. Your gear's main stat is added as normal.
- **Weapon:** the pet's job modifier, instead of yours.
- **Attack value:** always the "everyone else" one, even for a tank's pet.
- **No party bonus.** Buffs, potions included, are checked at each hit. A tank's pet still gets Tenacity.

Every pet has its own rule. Don't use one pet's numbers for another.

| Pet | Job modifier | Race bonus | Extra | Levels | Status |
|---|---|---|---|---|---|
| Living Shadow (DRK) | 100 | 2 | Ignores Darkside | 80 and up | Confirmed: [XG], [AMA], [BAL]. [AMA] keeps the player's race bonus instead |
| Automaton Queen (MCH) | 100 | 0 | | Any | Confirmed: [XG], [AMA], [IV] |
| Bunshin (NIN) | 100 | The player's | | Any | Confirmed: [AMA], [AK-P] |
| Summoner pets | 100 | 0 | Main stat × 0.88 | 100 | One source: [AMA]. [AK-P] has an older rule for level 80 |
| Earthly Star (AST) | **118 (disputed)** | The player's | | 100 | [AMA] says 118. [AK-P] says 100 with a ×1.04 trait |

**Compared with your own hit at the same potency**, level 100, with 5% party bonus:

- **Living Shadow:** about 16% stronger, or 6% if you have Darkside.
- **Automaton Queen:** about 9% weaker by these formulas. [IV] and The Balance say 11%, without showing how.

### Living Shadow's actions by level

First at about 7s, then one every 2.18s, measured in two logs. Not learned until level 80, so it isn't in the level 70 Ultimates.

| Order | Level 80 | Level 90 | Level 100 |
|---|---|---|---|
| 1 | Abyssal Drain, 340 | Abyssal Drain, 420 | Abyssal Drain, 420 |
| 2 | Shadowstride, 0 | Shadowstride, 0 | Shadowstride, 0 |
| 3 | Flood of Shadow, 340 | Shadowbringer, 570 | Shadowbringer, 570 |
| 4 | Edge of Shadow, 340 | Edge of Shadow, 420 | Edge of Shadow, 420 |
| 5 | Bloodspiller, 340 | Bloodspiller, 420 | Bloodspiller, 420 |
| 6 | Carve and Spit, 340 | Carve and Spit, 420 | Disesteem, 620 |

Level 100: confirmed by [XG], [AMA] and [BAL]. Level 90: [XG] and [AMA]. Level 80: one source, [XG].

## Job modifiers

The same at every level. Confirmed: [AK-J] and [GAME] match for all 21 jobs.

| Job | HP | STR | VIT | DEX | INT | MND |
|---|---|---|---|---|---|---|
| PLD | 140 | 100 | 110 | 95 | 60 | 100 |
| WAR | 145 | 105 | 110 | 95 | 40 | 55 |
| DRK | 140 | 105 | 110 | 95 | 60 | 40 |
| GNB | 140 | 100 | 110 | 95 | 60 | 100 |
| WHM | 105 | 55 | 100 | 105 | 105 | 115 |
| SCH | 105 | 90 | 100 | 100 | 105 | 115 |
| AST | 105 | 50 | 100 | 100 | 105 | 115 |
| SGE | 105 | 60 | 100 | 100 | 115 | 115 |
| MNK | 110 | 110 | 100 | 105 | 50 | 90 |
| DRG | 115 | 115 | 105 | 100 | 45 | 65 |
| NIN | 108 | 85 | 100 | 110 | 65 | 75 |
| SAM | 109 | 112 | 100 | 108 | 60 | 50 |
| RPR | 115 | 115 | 105 | 100 | 80 | 40 |
| VPR | 111 | 100 | 100 | 110 | 45 | 55 |
| BRD | 105 | 90 | 100 | 115 | 85 | 80 |
| MCH | 105 | 85 | 100 | 115 | 80 | 85 |
| DNC | 105 | 90 | 100 | 115 | 85 | 80 |
| BLM | 105 | 45 | 100 | 100 | 115 | 75 |
| SMN | 105 | 90 | 100 | 100 | 115 | 80 |
| RDM | 105 | 55 | 100 | 105 | 115 | 110 |
| PCT | 105 | 50 | 100 | 110 | 115 | 80 |

## Race bonus

Added to the base stat, the same at every level. Confirmed: [AK-R], [XG] and [GAME] match, apart from one value.

| Clan | STR | DEX | VIT | INT | MND |
|---|---|---|---|---|---|
| Midlander | 2 | -1 | 0 | 3 | -1 |
| Highlander | 3 | 0 | 2 | -2 | 0 |
| Wildwood | 0 | 3 | -1 | 2 | -1 |
| Duskwight | 0 | 0 | -1 | 3 | 1 |
| Plainsfolk | -1 | 3 | -1 | 2 | 0 |
| Dunesfolk | -1 | 1 | -2 | 2 | 3 |
| Seeker of the Sun | 2 | 3 | 0 | -1 | -1 |
| Keeper of the Moon | -1 | 2 | -2 | 1 | 3 |
| Sea Wolf | 2 | -1 | 3 | -2 | 1 |
| Hellsguard | 0 | -2 | 3 | 0 | 2 |
| Raen | -1 | 2 | -1 | 0 | 3 |
| Xaela | 3 | 0 | 2 | 0 | -2 |
| Helions | 3 | -3 | 3 | -3 | 3 |
| The Lost | 3 | -3 | 3 | -3 | 3 |
| Rava | 0 | 3 | -2 | 1 | 1 |
| Veena | -1 | 0 | -1 | 3 | 2 |

**Hellsguard VIT:** AkhMorning says 2. The game's data and Xivgear say 3, so 3 is used. It only affects HP.

## Item level caps

Your gear is scaled down to this in each Ultimate. The numbers come from [GAME], except Dancing Mad.

| Fight | Level | Item level | Weapon damage at that level |
|---|---|---|---|
| Unending Coil of Bahamut | 70 | 345 | 87 |
| Weapon's Refrain | 70 | 375 | 90 |
| Epic of Alexander | 80 | 475 | 100 |
| Dragonsong's Reprise | 90 | 605 | 120 |
| Omega Protocol | 90 | 635 | 126 |
| Futures Rewritten | 100 | 735 | 146 |
| Dancing Mad | 100 | 795 | 158 |

**Dancing Mad:** the [Console Games Wiki](https://ffxiv.consolegameswiki.com/wiki/Dancing_Mad_(Ultimate)) and [Gamer Escape](https://ffxiv.gamerescape.com/wiki/Dancing_Mad_(Ultimate)) say 795. The copy of the game's data we read lists no cap.

## Not here yet

- Potions and food
- Savage item level caps

## Sources

| Tag | Source | Applies to |
|---|---|---|
| [AK-L] | [AkhMorning level modifiers](https://www.akhmorning.com/allagan-studies/modifiers/levelmods/) | Levels 1 to 100, 7.0 |
| [AK-J] | [AkhMorning job modifiers](https://www.akhmorning.com/allagan-studies/modifiers/) | 7.0 |
| [AK-R] | [AkhMorning racial modifiers](https://www.akhmorning.com/allagan-studies/modifiers/clan/) | 7.0 |
| [AK-S] | [AkhMorning stat pages](https://www.akhmorning.com/allagan-studies/stats/) | Every level, 7.0. Marked preliminary |
| [AK-5] | [AkhMorning Shadowbringers functions](https://www.akhmorning.com/allagan-studies/how-to-be-a-math-wizard/shadowbringers/functions/) | 5.x, attack values at 80 and below. The page title says 7.0, but the text is older |
| [XG] | [Xivgear source](https://github.com/xiv-gear-planner/gear-planner/tree/main/packages/xivmath/src) | 50 to 100, current |
| [CPR] | [Character Panel Refined source](https://github.com/Kouzukii/ffxiv-characterstatus-refined/tree/master/CharacterPanelRefined) | 1 to 100. Its attack values are "after some testing" |
| [AMA] | [Ama's Combat Sim source](https://github.com/Amarantine-xiv/Amas-FF14-Combat-Sim_source) | 70 to 100, 7.0 |
| [BAL] | [The Balance, Dark Knight advanced guide](https://www.thebalanceffxiv.com/jobs/tanks/dark-knight/advanced-guide/) | 100, 7.5 |
| [AK-P] | [AkhMorning Shadowbringers pets](https://www.akhmorning.com/allagan-studies/how-to-be-a-math-wizard/shadowbringers/pets-and-misc-info/) | 5.x, so check before using |
| [IV] | [Icy Veins Machinist guide](https://www.icy-veins.com/ffxiv/machinist-advanced) | 7.55 |
| [GAME] | [Game data tables](https://github.com/xivapi/ffxiv-datamining) (ClassJob, Tribe, ParamGrow, ItemLevel, ContentFinderCondition) | Current copy |

These aren't fully independent: Xivgear and Ama's sim both credit AkhMorning for parts.

**Not used:** the [Final Fantasy Wiki attributes page](https://finalfantasy.fandom.com/wiki/Final_Fantasy_XIV_attributes). It copies AkhMorning's Shadowbringers formulas, so it isn't a separate check, and it's out of date: tenacity still uses 100, and its level 80 row has 3300 where today's value is 1300. It has nothing for 90 or 100.

## Where lower-level skill values come from

For levels 70 (UWU, UCoB), 80 (TEA) and 90 (DSR, TOP). Settled on 2 January 2027.

Since patch 7.4 the English tables only have each skill's text for level 100. The Korean tables still have the game's own rules for every level, such as "300 from level 94, 180 from 84, or else 150", and are from patch 7.58.

| Source | What it gives |
|---|---|
| [Korean tables](https://github.com/Ra-Workspace/ffxiv-datamining-ko) | Today's numbers at every level |
| [English tables from patch 7.35](https://github.com/xivapi/ffxiv-datamining/tree/a9b1180) | The same rules with English words, so the checker can read them. Where a number differs, the Korean one is used |
| [Chinese tables](https://github.com/thewakingsands/ffxiv-datamining-cn) | A second opinion. At 70, 80 and 90 they agree with the Korean ones for all 480 skills but one: Aeolian Edge from behind without its combo, where the Chinese text says 280. The Korean and English texts both say 200 |
| The current tables | The level of each skill and trait, cooldowns, charges, and what upgrades what |

At level 100 the Korean potencies match today's English text for all 480 skills. `tools/level-text.mjs` puts the two together, and `npm run check-jobs` compares every skill at every level.

- **Not in the tables at all:** how much MP a skill gives (The Balance has it), what Enshroud locks out, Grim Reaping's GCD, and Soul when a boss dies with Death's Design.
