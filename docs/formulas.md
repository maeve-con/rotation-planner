# How the app calculates damage and timing

Code: `src/engine/damage.ts` and `simulate.ts`. The tests check the numbers here. Formulas come from [Xivgear's source](https://github.com/xiv-gear-planner/gear-planner/blob/main/packages/xivmath/src/xivmath.ts), which credits AkhMorning.

`⌊ ⌋` means round down.

## Stats and level values

The app only does level 100 so far. The constants and stat formulas for every level, with sources, are in [game-formulas.md](game-formulas.md).

Party bonus: Strength × 1.05, rounded down. Spells (Unmend, Unleash, Stalwart Soul) ignore skill speed, so they stay at 2.50s.

## One hit

```
d = ⌊⌊⌊⌊potency × attack power⌋ × determination⌋ × tenacity⌋ × weapon⌋
ticks and autos:       d = ⌊d × speed⌋
potency under 100:     d + 1
average = d × (1 + crit rate × (crit damage − 1)) × (1 + dh rate × 0.25) × buffs
```

- **Auto-attacks:** 90 potency every weapon delay. Weapon part is `⌊⌊440 × 105 / 1000 + weapon damage⌋ × delay / 3⌋ / 100`. They count for DPS, not potency or PPS, and only once the row has an action that works.
- **Living Shadow** (`stats.pet` in the job data; every pet is in [game-formulas.md](game-formulas.md#pets)): about 16% stronger than your own hit at the same potency with the default set (6% if you have Darkside), because attack power uses 237 instead of 190, the weapon part uses 100 instead of 105, and there is no party bonus. Its Strength is `strength − (462 + racial bonus) + 440 + 2`.
- **AoE:** first target full, each other target `1 − falloff`. "Enemies hit" is capped by how many can be hurt when it lands: bosses up, or 1 while a debuff ties you to one boss.
- **DoTs (Salted Earth):** an area on the ground. The timer runs during downtime, but ticks then do nothing. It carries on through a phase change. DoTs on the boss itself are removed by one, along with any ticks left.
- **Darkside:** ×1.10. Not applied to the Edge that starts it (assumed) or to Living Shadow.

## Row totals

- PPS = potency / time measured. DPS = damage / time measured. Potency includes Darkside.
- **Potency includes crit effects.** Crit rate buffs and guaranteed crits raise a hit's potency by as much as they raise its average damage, so potency and DPS agree. How much depends on your gear's Crit, and Direct Hit for guaranteed direct hits. Speed's bonus to DoTs only shows in DPS.
- What you press counts in full as soon as it's placed. Pets, DoT ticks and auto-attacks count one by one as they land, up to the end of the last action. Nothing counts after the end of the fight or section.
- All rows are measured from the start to the end of the longest row.
- GCD % = time with a GCD rolling / time with something to hit.

**Party buffs** (`src/engine/partyBuffs.ts`): a damage buff multiplies the hit, and critical and direct hit buffs go into its chances (or make a guaranteed one stronger), the same as your own. Every hit also keeps its damage without them. The difference is the "Gained from party buffs" number, in DPS and in potency. Auto-attacks count for the DPS only.

## Default gear: 2.50 relic set

From [Xivgear](https://xivgear.app/sl/d1f62921-5a1d-4e87-b6eb-5739ae6ffa55), read 28 December 2026. Food included.

| Strength | Crit | Det | Direct hit | Skill speed | Tenacity | Weapon | Delay |
|---|---|---|---|---|---|---|---|
| 6472 (6795 with party bonus) | 3595 | 3146 | 1230 | 420 | 676 | 158 | 2.96s |

Gives: 27.8% crit at ×1.628, 16.0% direct hit, det ×1.136, tenacity ×1.010, attack power ×28.44, weapon ×2.04.

Weapon damage and delay match the game's Item table (Phantom Guillotine Occultum, item level 795).

**Checks:**

- Hits: 100,000 average hits over 20,000 gear sets (direct, auto, tick, Living Shadow) were run through Xivgear's own functions and ours. No differences, and the GCDs matched too. Five of those values are kept as a test. This checks the formulas, not potencies, delays or buff rules.
- Whole rotation: Xivgear's simulator gives 27,659 DPS for this set. A simple priority rotation in our engine gives about 26,500 over 6 minutes. Being a little lower makes sense, because ours has no potions and isn't optimised.

## Stats from gear

Code: `src/engine/gear.ts`. Item data comes from the game's tables ([ffxiv-datamining](https://github.com/xivapi/ffxiv-datamining)).

- **Total** = base value for the level (420, or 440 for Determination) + every item + materia, then food.
- **Main stat** = level 100's 440 × the job's modifier, rounded down (462 for tanks, 484 for Ninja and Viper, 506 for Machinist, Dancer, Bard and the casters), + clan bonus + items. Ninja, Viper and the ranged jobs use Dexterity, casters Intelligence, everyone else so far Strength.
- **Damage trait:** Machinist, Dancer and Bard do 1.2 times the damage with everything except auto-attacks. The Queen does too. It's applied last, rounded down. Checked against three Queen hits seen in game, from Xivgear's tests. Casters' is 1.3.
- **Casters** round in another order: see [Damage of one hit](game-formulas.md#damage-of-one-hit). They use the weapon's magic damage, and Spell speed in place of Skill speed. It's saved as `skillSpeed` too, because no job uses both.
- **Summoner's summons** use the [pet formula](game-formulas.md#pets) with 88% of the main stat, and the 1.3 on top.
- **Astral Fire and Umbral Ice** multiply a spell's potency, by the stacks when the cast starts. Enochian's 27% is a normal damage buff, so damage over time keeps the one from when it went on.
- **Auto-attacks:** 90 potency, or 80 for Machinist and Bard. Casters use Strength: `⌊base main × share⌋ + clan`, then the party bonus, with a share of 45% for Black Mage, 55% Red Mage, 50% Pictomancer and 90% Summoner (the game's ClassJob table). Attack power can't go below 0, so the hit does 1 damage. Time between them: the weapon's delay after haste, rounded up to a multiple of 0.04457s, plus the time in cast bars.
- **Limit per item:** a substat can't go past `ItemLevel × BaseParam ÷ 1000`, rounded, for the item's level and slot. Extra materia is wasted.
- **Crafted gear** counts as high quality. It takes 5 materia, and the big size only fits up to the first overmeld slot.
- **Food** adds a percentage of the total, rounded down, up to its limit.
- **Relic weapon (item level 795):** two stats at 447, the item's normal limit, and one at 108. From the [Console Games Wiki](https://ffxiv.consolegameswiki.com/wiki/Phantom_Weapons_Occultum/Quest) and Xivgear's code. Tanks pick from Critical hit, Determination, Tenacity and Skill speed; other roles need their own list in `tools/build-gear.mjs`.
- **Manderville relics (645 and 665):** the same, with two stats at 293 or 306 and one at 72. From the [Console Games Wiki](https://ffxiv.consolegameswiki.com/wiki/Manderville_Weapons), [Icy Veins](https://www.icy-veins.com/ffxiv/manderville-relic-weapons) and Xivgear's code.
- **Shadowbringers relics (515 and 535):** 462 or 468 points, spread freely over the four stats, up to the item's limit in each (201 and 210). From [Icy Veins](https://www.icy-veins.com/ffxiv/blades-relic-weapons) and Xivgear's code. Synced to level 70, three stats fit at the fight's limit and points are left over, so these beat the newer relics there.
- **Paladin** splits the same points over sword and shield: 334 and 134 for item level 535, 330 and 132 for 515. Icy Veins' Paladin sets add up to the first pair.
- **Checked against:** the default Xivgear set, and two crafted sets on Etro ([2.50](https://etro.gg/gearset/85b68c0c-1447-463e-a353-4733f3133b76), [2.46](https://etro.gg/gearset/f2f1ca8b-c427-47d7-b9ef-4ca52d418590)). Every stat matches. Etro shows strength with the 5% party bonus.

## Haste and potions

- **Haste:** work out the GCD with skill speed as usual, take off the haste, then round down to 0.01s. Samurai with Fuka and no extra skill speed: 2.50s becomes 2.17s. Matches Xivgear's 2.14 and 2.08 sets.
- **Two kinds of haste** multiply: Monk's 20% and Riddle of Wind's 50% make auto-attacks 60% shorter. From Xivgear. Monk's GCD matches its 1.94 and 1.93 sets.
- **Direct hit rate buffs** add to your direct hit chance. A guaranteed direct hit can't use that, so it does (1 + 0.25 × the buff) times the damage instead, rounded down to three places, like critical hits do with their rate.
- **Procs that unlock a skill** save up: each try adds its chance, and the proc happens once that reaches 100%. The rest carries over. Every kind starts at 0.
- **Chance-based gauges** count as an average. Monk's chakra go up by the critical hit rate with each weaponskill, and a cost of 5 needs an average of 5.
- **Potion:** `strength + min(limit, floor(strength × 10%))`, after the party bonus. Pets use their own strength, without the party bonus.

## DPS spread

Click a row's DPS to see it. `src/engine/luck.ts` works it out.

- **What varies:** critical hits, direct hits, and the ±5% on every hit. The skills never change. Each enemy hit rolls on its own.
- **Method:** each hit has its own small curve. Multiplying their characteristic functions and turning the result back gives the curve of the total. That's exact, so it never changes between looks.
- **Not Monte Carlo:** rolling the plan thousands of times gives the same curve with some noise, and takes far longer for a full fight. The tests do it once to check the exact one. It would only be needed if the skills changed depending on luck.
- **Not a normal curve:** that's close for a full fight, but too low at the lucky end for short ones.
- **Critical hit rate at a DPS:** the average rate among pulls that do that DPS. Guaranteed critical hits aren't counted.
- **Procs:** the chance of a plan's number of procs is exact too, from the chance of each try.

## Timing

| Value | Used | Source |
|---|---|---|
| Animation lock | 600ms + 25ms ping | Xivgear's standard value. Ping is a setting. In 13 UMAD pulls, a weave most often took 0.62 to 0.63s on every job |
| Application delay when unknown | 600ms | Xivgear's standard value |
| When a cast locks in | 0.5s before it ends | Xivgear and Ama's sim |
| Lock after a cast | 100ms + ping | Xivgear and Ama's sim, without ping |
| Combo timeout | 30s | Not checked in game |
| MP regen | 200 every 3s | The user, and Xivgear |
| MP tick timing | Exactly 3s, 6s, 9s… after the start | Simplification. In game it depends on the server tick |
| Salted Earth | 1 tick at once, then 5 every 3s. The first timed one at 1.5s | [The Balance](https://thebalanceffxiv.com/jobs/tanks/dark-knight/skills-overview). It is random in game, so this is the midpoint |
| Living Shadow | First action about 7s, then every 2.18s: Abyssal Drain, Shadowstride (no damage), Shadowbringer, Edge, Bloodspiller, Disesteem. Leaves after 22s | [The Balance](https://www.thebalanceffxiv.com/jobs/tanks/dark-knight/advanced-guide/) |

### Application delays

| Action | ms | Action | ms |
|---|---|---|---|
| Hard Slash | 580 | Disesteem | 1650 |
| Syphon Strike | 620 | Edge of Shadow | 620 |
| Souleater | 620 | Shadowbringer | 620 |
| Bloodspiller | 800 | Carve and Spit | 1470 |
| Scarlet Delirium | 620 | Salted Earth | 760 |
| Comeuppance | 670 | Salt and Darkness | 760 |
| Torcleaver | 620 | Unmend | 1000 (about) |

Unknown, using 600: Unleash, Stalwart Soul, Quietus, Impalement, Flood of Shadow, Abyssal Drain, and each Living Shadow hit.

## Checked against the game's own data

Game IDs, recasts, charges, shared cooldowns, `needsTarget` and `preservesCombo` match the [Action table](https://github.com/xivapi/ffxiv-datamining). Potencies are from the [official job guide](https://na.finalfantasyxiv.com/jobguide/darkknight/), patch 7.5.
