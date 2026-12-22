# Tactical: the battlescape

XCOM-style, turn-based, on a grid of whole levels (no slopes). Mouse after
Wasteland 3, HUD after Paradise Cracked. Code: `src/tactical/` (plain TS,
own seeded RNG), drawn by `render/battle/`. Numbers live in
`data/equipment.ts` (weapons: `WEAPONS`), `tactical/rules.ts` (cover, sight)
and `tactical/battle.ts` (units, TU).

## Rules

* **Time units**: operatives 40 + Combat/2 a turn; thralls 50, vampires 72,
  the eldest 80. Walking 4 TU a tile (a flight of stairs 16);
  **each weapon its own flat fee** (user; Paradise Cracked, not X-COM's
  share of the unit's TU), the same whoever fires: so more TU is more shots,
  and a skilled operative fires more often (with a rifle, a 50-TU recruit
  snaps twice a turn, an 85-TU veteran four times). A pistol's snap 15 and
  aimed 27, a rifle's 21/36 and a burst 30, a shotgun's 24/36, an M110's
  27/45, the CADEX's 36/54 (a bolt action), a machine gun bursts only (M249 30, M240B 40); a knife 18, claws
  21; a throw 21. The player moves every unit, then every enemy moves.
* **A weapon's data** (`WeaponDef`, data/equipment.ts): calibre, harm and
  cone, magazine, its fire modes and each one's TU, rounds per burst (0: no
  burst), **effective range** (tiles), and for some a **maximum range**
  (crossbow 12, UV lamps 4, excimer lance 20; else as far as the shooter
  sees, or its scope). Shown in the item's tooltip.
* **Reaction fire** is automatic: an operative left with a loaded gun and
  the TU for a shot in its chosen fire mode fires at enemies moving in sight
  in that mode (an aimed shot, a whole burst; wider cone, no crits), so the
  blue of the move range is what leaves that shot's TU; one with a blade strikes an enemy that steps next to it. No
  overwatch or hunker. Enemies react the same way.
* **Crouch** (C, 4 TU to crouch or to stand; after X-COM and Paradise
  Cracked; user 2026-12-20): agents and thralls (not vampires or ferals).
  Crouched, a figure is two thirds its height, so a smaller target anywhere
  and only head and shoulders over low cover (nobody crouches on their
  own); its cone is ×0.85; it walks with the sneak clip, its steps cost
  1.5× and are heard only on the next tile. An enemy notices a crouched
  operative only in its cone, not its close ring (a knife can come up
  behind); crouched and still concealed, it holds its gun's reaction fire
  (a blade still strikes); once found, it reacts. A shot is fired from the
  standing shoulder (it rises over its cover to fire). The AI: a crouched
  thrall with nobody in sight stands to move; it kneels to shoot when that
  costs it no shot, and ends its turn crouched behind low cover that faces
  someone it knows of.
* **Movement** is any-angle (Theta*), costed by distance. Nobody walks
  through anybody. An operative who spots a new enemy stops there and keeps
  the TU.
* **Reach** (melee, finishing, freeing, patching) is the next tile with
  nothing between and no corner cut.
* **Shooting is ballistic** (`tactical/ballistics.ts`), no hit chance.
  Each weapon has a cone (σ for an average snap shot); skill
  (0.7 Combat + 0.3 Insight) scales it ×1.4 to ×0.6; aimed ×0.55, burst
  ×1.3 a round, reaction ×1.5, from concealment ×0.85; **past the weapon's
  effective range** ×(1 + 1.5 per effective range further): a pistol
  (accurate to 8) at 16 tiles throws a cone 2.5 times as wide, a rifle (20)
  none. Effective ranges: pistols 7–8, shotguns 6, SMG 10, machine guns
  16–18, rifles 18–20, M110 26–30, CADEX 40. Each round flies
  from the shoulder until it meets a wall, a closed door, a sill or lintel,
  a prop to its height, a floor, earth, or a **figure, friend or foe**
  (bodies lying down aren't hit). It breaks the glass it passes and the
  wooden fence it's stopped by.
  * A shot aims at the middle of what shows of the target over its cover.
  * **Range** is as far as the shooter sees (16 tiles by day or to what's
    lit; less in the dark). A **scope** sees and shoots further where
    there's light: the H&K 416s 22 tiles, the M110 and the Carl Gustav 30, the CADEX 36;
    the team sees what the scope sees.
  * **Shotgun**: 8 pellets, each doing its own damage, scattered 5° more:
    brutal close in, where most land, weak far off; for alleys and
    crowds. The CEP shown is the pellets' spread.
  * **Damage**: the weapon's, crit ×1.5 (weapon crit + Insight; +40
    flanked; none on reaction), less armour, at least 1. Melee isn't
    ballistic: a blow lands on the attacker's aim.
  * **Rockets** go off where they stop: 30–50 in full within a tile,
    ×0.65 and ×0.35 further out (radius 2, not through walls), the
    shooter's side too; the ground burns a turn, glass, fences and doors
    break. A rocket goes off on chain-link (rounds fly through it).
  * **Force fire** (Ctrl-click): at a tile, chest height, 16 tiles. At a
    spot the shooter can't see (beyond its sight in the dark, round a
    corner) it is a **blind shot**: aimed at the spot, not at whoever is
    there, the cone ×2 (user: a shot reaches only as far as the shooter
    sees, and a teammate spotting doesn't change that).
  * Where an enemy the team sees can't be shot, its card says why: "Too
    dark: sees 9 tiles", "No line of fire", "Too far to make out".
  * The player sees no number: hovering shows the **CEP** ring, and the
    enemy's card the CEP per fire mode and who's in the line of fire. The
    AI weighs shots by a rough estimate it never shows.
* **Edges between tiles** (`map.ts` `EDGE_INFO`, one row each, no special
  cases): walked through or not, blocks sight or not, cover, and below its
  top what a round and a rocket do (stop or pass) and what breaks it into
  what. A broken fence breaks a piece at a time (both its tiles).

  | Edge | Sight | Cover | Round | Rocket | Broken by → into |
  |---|---|---|---|---|---|
  | Wall | blocks | full | stops | stops | — |
  | Window | seen through | half | through the glass | through | any hit → sill |
  | Glass | seen through | none | through | through | any hit → open |
  | Board fence (1.9 m) | blocks | full | stops | stops | any hit → open |
  | Low wooden fence (1 m) | seen over | half | stops low | stops low | any hit → open |
  | Metal railing, gate (0.9 m) | seen over | half | stops low | stops low | — |
  | Chain-link (2.4 m) | seen through | none | through | stops | a blast → open (torn) |
  | Barbed wire (1.2 m) | seen through | none | through | stops low | a blast → open |

  "Any hit": a round (9 mm or 84 mm), a blast reaching it, a fire beside
  it. None is walked through until broken. Props fill tiles.
* **Throwing** (`tactical/throwing.ts`, user 2026-12-08): a grenade flies a
  real arc from the hand (from the lean spot, if leaning), followed through
  the map with the rounds' tracer as a rocket: it stops at chain-link, goes
  through glass (breaking it), and bounces off walls, closed doors, props,
  ceilings and floors, losing speed each time, until it lies on a floor;
  where a floor is open (a stairwell) it drops to the one below. No dice:
  the thrower tries lobs from high to flat (and, at a spot below, tosses
  into an opening in the floors above it) and takes the highest that lands
  on the spot without bouncing off anything, else the one that comes to
  rest nearest. The spot needn't be seen: a throw round a corner or down a
  dark stairwell is the point. Up to 10 tiles. While aiming, the view
  shows the flight (faint through walls) and a holographic bubble the size
  of what it reaches where it will lie, with the tiles it reaches tinted.
* **Doors**: a closed door blocks sight and is full cover. Opening costs 4
  TU, walking through or from beside it (either side, or posted up on the
  next tile along the wall); it stays open. Exterior doors and doors in
  shops and works start shut 90% of the time, doors in homes 60%. Roller
  and glass sliding doors are two doorways wide and open as one. A shut
  **glass door** is glass to the rules (seen and shot through, no cover)
  that can be opened. **Broken doors**: a blast breaks every door around
  it; shotgun pellets blow in a closed door; any round breaks a glass door.
  Broken, it's an open doorway for good. Lairs have open doorways only.
* **Glass** (shopfronts; the top floors of luxury blocks): seen and shot
  through, no cover, not walked through. A round or a fire shatters it,
  leaving an open frame. A broken **window** keeps its sill: still half
  cover.
* **Leaning**: behind full cover at its end, a unit steps out a tile to
  look, shoot or throw round it (the side tile open, without the same
  cover). Works for both sides, for sight, reactions and the AI. A shot
  from a lean leaves from the corner (the gun forward of the side tile's
  middle), so a round at the steepest angle sight allows (45°) clears the
  cover's end instead of grazing it (user).
* **HP**: an operative's Vitality (30–50 a recruit); thralls 24–30,
  vampires 48, the eldest 120.
* **Bleeding out**: an operative at 0 HP bleeds 3 turns (not after a crit
  or 18+ overkill); a neighbour can stabilize. Downed operatives survive a
  win; left behind after a loss or withdrawal, they're lost.
* **Win** when every enemy is dead (torpor doesn't count); **lose** when
  every operative is down; **withdraw** when every survivor evacuates from
  the landing zone. A rescue, an escape and a dud are over only when the
  team is out ([levels.md](levels.md), Gameplays).
* **Rescue**: the prisoners are held beside a vampire on guard that never
  leaves its post (it fights whoever comes in reach). Cut loose, they move
  with the team; saved only if got out through the landing zone. Freeing
  one brings waves in from the edges, the first two turns later
  (`WAVE_GRACE`). A prisoner has 30 health (`PRISONER_HP`), unarmoured.
* **Pods** wake on seeing an operative, being shot at, or hearing gunfire
  or a blast (Senses); unaware enemies patrol, alerted ones hunt from turn 4.

Stats on the map: Combat (aim, TU, melee), Vitality (HP), Faith (resisting
domination), Tradecraft (quieter steps), Insight (crits).

## Enemies

Six ranks (`TIERS`, battle.ts). Familiars and thralls are people (some carry
an IFAK and patch themselves out of sight, or at once when a broadhead
bolt has them bleeding out); the rest are vampires (torpor,
the sun, UV), regenerating each turn (a feral 3, a vampire 4, an elite guard
6, the elder 10) and resisting by their body (inventory.md, "Damage and
resistance": vampires shrug off half of every bullet, so their health is
lower than it was).

| Rank | HP | Aim | TU | Carries | Ways |
|---|---|---|---|---|---|
| Familiar | 18–24 | 40 | 46 | pistol, SMG | expendable; investigates noise, won't chase gunfire or hunt; shoots from where it stands; falls back below half |
| Thrall | 24–30 | 55 | 50 | SMG, pistol, shotguns | cover then a shot; investigates every threat, hunts |
| Feral | 40 | 65 | 76 | claws | closes from cover to cover out of the guns' sight; falls back below 30% |
| Vampire | 36 | 65 | 72 | rifle, semi-auto shotgun, M249, M110 | cover (weighed more than people do) and serious guns; bends a mind once |
| Elite guard | 56 | 80 | 84 | every weapon, RPG too | sees 4 further; from mid game (the campaign's, once an elder has fallen; skirmish lairs) |
| Elder | 100 | 85 | 84 | rifle, shotgun, M249 | an elite guard's ways; bends a mind every other turn |

* **Alert, by pod**: a pod is alerted by seeing an operative, a comrade hit
  or killed in its sight (silent or not), being shot at, or hearing gunfire
  or a blast; it hunts the operatives it knows of where they were last
  seen, else goes to look where it was sent (the shot, the body), else
  holds and looks about. A pod that has seen and heard nothing for two turns stands
  down, unless it knows of an operative or the house has lost anyone.
* **Unaware**: looks about, goes quietly to see what it heard (without
  waking the pod), else wanders a little; a guard at a post only turns.
* **Fire discipline**: nobody shoots through a comrade or the prisoner;
  reaction fire waits rather than do it.
* **Pods move as one** (user, 2026-12-11, after Gears Tactics; `ai.ts`
  `podTurn`, `movement.ts` `moveTogether`): an alerted pod plans its
  members' moves together (each its own tile, cover facing the threat, a
  shot's TU kept), then they all move at once, a tile each in turn, so
  reaction fire, sight and sound fall in a fair order; then each attacks in
  turn with what it has left. One hit by reaction fire stops where it was
  hit and keeps its unspent TU for its attack; a miss doesn't stop it; the
  rest go on. One about to reload, patch itself, fall back, bend a mind or
  strike acts alone after. The playback shows a pod's moves together.
* **Roll call** (user, 2026-12-11; `ai.ts` `rollCall`): the house notices
  its people going quiet and comes to look, so a fight ends because the
  enemy acts, not because the team kicks in every door. A pod wiped out
  sends the nearest quiet pod to where it fell (finding the bodies, it's
  alerted). From turn 6, or once a pod is lost, each quiet pod sends half
  its people to the muster point (the hideout, where its vampires are),
  once. Down to a quarter of its people, everyone left goes there. Guards at
  a post stay; whoever knows where the team is hunts it instead. Nothing is
  shown: the team still has to see or hear them.

* **Two tiers** (user, 2026-12-11; `squad.ts` the squad controller,
  `ai.ts` the unit controller): once a turn each alerted pod reads the
  fight and gives its members parts. It picks a **focus** (the operative
  its guns together have the best shots at). With the team known and more
  than 4 tiles off, it sends a **flanker**: the member furthest to one side
  of its line to the team heads for a point 6 tiles beside where they were
  seen, then closes in; its spots count more for a shot in the flank. The
  rest **cover**: with the team in sight they move only for a much better
  spot. Each member then plays its part with its own eyes. A downed
  operative is never a target.
* **Difficulty is how clever, not how strong** (`CRAFT`, squad.ts): a house
  fights its own way at every difficulty; a harder one fights it better.
  As the houses fall they learn: from threat level II the enemy plays the
  next difficulty's craft, from IV the one after (`CRAFT_STEPS`, at most
  Grand Inquisitor's; user, 2026-12-20).

  | | Novice | Inquisitor | Grand Inquisitor |
  |---|---|---|---|
  | Spot | at random among its best 3, misjudged ±12 | the best, misjudged ±4 | the best |
  | Fire | at most 2 attacks on one operative a turn, then it holds | 3 | no cap; the focus and the hurt first |
  | Flanker | 30% of turns, pods of 4+ | pods of 3+ | pods of 2+, two from 5 |
  | Shown | "Flanking", "Covering" over a unit the team sees | "Flanking" | nothing |

  The misjudging is a steady hash of the battle, turn, unit and tile, so
  the battle's dice are untouched and a replay is the same.

### The Adversary (user)

What we know of the enemy's ranks is what our teams have seen; there is
no autopsy (thralls are still people). `tactical/adversary.ts`, kept in
`GameState.adversary`, read in the Archive's **Adversary** page: a card
for each rank met, with its battle figure drawn as a still
(`render/adversary/portrait.ts`).

* **Met**: a rank goes on the record once one is in the team's sight (each
  step, each turn's start, a turn to face; and a last look as the battle
  ends): its full health, what it carried and wore, a count.
* **Hit**: a hit in sight records the harm it took per point of that class
  (ballistic, fire, blast, UV, haemolytic, silver), and for a round armour
  counts against, its armour. People's UV reads "None" (it blinds them).
* **Healing**: a vampire seen to heal a full tick at its turn's start.
* **Ranges, not flavours**: one card a rank. Houses, kit and the hardening
  move the numbers, and the record widens to cover what was seen (silver
  ×1.0–1.6 across houses, armour 2–10 with and without plate). A house's
  own weaknesses (thin skin and the rest) and on-band UV are left out: they
  are the house's, on its page in Intel.
* **Left to the team** (auto-combat): the ranks met go on the record, not
  how they took a hit.

## Threat

The same figures, tougher as the war goes on (user, 2026-12-20;
`tactical/threat.ts`): better kit, better hands, better tactics, a few more
people. A fight's headcount comes from its site, house and mission (a nest
3 people and 2 vampires, a den 5 and 3, a lair 14 and 6 with the elder;
`SITE_KINDS`, missions/common.ts), each a clear step up. The **threat
level** is I at the start and +1 a house fallen (Agnes's aside), so the
first house is fought at I and Carcassonne, last, at VI (`MAX_THREAT`).
The skirmish picks its level.

| Level | The house | Kit | Ways |
|---|---|---|---|
| I | taken by surprise | street thralls (pistol, SMG); vampires with rifles or semi-auto shotguns; no armour, nothing heavy, not even an elite guard or the elder (`HEAVY_FROM`) | the difficulty's own |
| II | ready | soldiers half the thralls (rifle or shotgun, UHMWPE vest, an IFAK); elite guards from here, once an elder has fallen | a difficulty step sharper |
| III | at war | heavy thralls (M249 or M240B, STF vest, +15 health); vampire marksmen (M110) | |
| IV | hardened | rocketeers (RPG); armoured vampires (M249, heavy plate); thralls carry frags (`FRAG_CHANCE`) | a second step sharper |
| V | veterans | no street thralls left; more frags | its vampires wait out the day indoors (`INDOORS_FROM`) |
| VI | the last house | the most of everything | patrol drones round the hideout (`DRONES_FROM`) |

* **Kit** (`PRESETS`, the mixes in `THRALL_MIX`, `VAMPIRE_MIX`): the figure
  stays the same; a vest worn counts as armour and lies on the body. Each
  house tilts the mix its own way (below); the Nullarbor Kin's kit comes a
  level early from II (at I they too are taken by surprise).
* **Hardening**: each house fallen adds a little health, aim and TU to
  every unit of the houses still standing (`HARDENING`).
* **Numbers**: a tenth more people (thralls and familiars) a threat level
  above I, set when a site is found (`peopleAt`); the vampires stay as
  many.
* **Craft**: the enemy fights a difficulty step cleverer from level II and
  again at IV (Two tiers, above).
* **Frags**: a thrall carrying one throws it, before anything else, at an
  operative it sees 3 to 10 tiles off when it lands to catch two or more of
  the team (or one it has under a 35% shot at), with none of its own, a
  prisoner or a bystander within a tile of the blast. Bunching up is what
  it punishes.
* **Indoors by day**: the house's vampires never step into the sun, alerted
  or not: they hold the rooms and wait for the team to come in.
* **Patrol drones**: one (two when the enemy is twelve or more) flies a loop
  round the hideout, a level up, all round and thermal like ours. What it
  sees, every pod knows, and wakes. It only looks; it can be shot down, and
  the fight is won without it.
* The auto-combat, until it's recalibrated against the bot: foes 10% tougher
  and harder-hitting a level above I (`LEVEL_STRENGTH`, combat.ts).

**House identities**: each house's trait grows into a way of fighting,
with no new models (the elder is each house's one unique figure): the kit
(`HOUSE_TILT`, threat.ts) and how the AI fights (`HOUSE_WAYS`, ways.ts).

| House | Way of fighting | Kit | Behaviour |
|---|---|---|---|
| Ashgrove | the congregation | street thralls twice as likely, few heavies | spots that flank a target count more, bunching up less; less care for cover |
| Huaca | they won't stay down | a third of its vampires come feral | a vampire falls back below half health, to rise again |
| Carcassonne | the mind | soldiers and marksmen over street thralls; the CADEX for every M110 (the nastiest toys) | vampires keep 8 tiles off and bend a mind under a 50% shot; thralls advance in bounds (half follow at half pace, swapping each turn) and value cover more |
| Sahel | the raiders | shotguns for every gun; thralls +8 TU | thralls want to be within 3 tiles and spread round; well out of range they run in with all their time |
| Jade | the ambush | suppressed guns for every gun | an alerted pod with nobody in sight holds on overwatch until a known agent is within 8 tiles; cover counts more |
| Nullarbor | the heavy hand | presets a threat level early; heavies, rocketeers, armour | with no shot worth taking they press on, like a wave; cover counts for less |

Still to build: each house's adaptation path as houses fall (the plan's
steps).

## Bots

`tactical/tactician.ts` plays the team competently, for the auto-combat's
data: every gameplay (clear a site; clear a prisoner's garrison, then cut
them loose and escort them out; get to the road out; hold the streets),
and the whole kit (stabilize, patch under half health, reload, ISR drone,
motion tracker, recon and FPV drones, frags at groups, incendiaries at
vampires, flashbangs at two or more of them). It never fires
through one of ours or the prisoner, nor a blast near them, nor pellets or
a burst at a foe beside one (beside one, only a sure single shot, aimed);
an FPV stops short of foes near our people. It steps round to a clean shot
at the prisoner's guard. **The box** (user, 2026-12-12): a freed prisoner
moves first each turn and runs for the way out as fast as it can, along
the quickest way or a tile beside it, giving up at most two steps for the
least exposed tile (cover counts), else cover from behind; the operatives
take places round it two tiles out (front, back, flanks, then corners,
paired nearest first). One with contact (an enemy seen within 12 of the
prisoner or of it) deals with it, from a firing spot within 6 of the
prisoner; one further off closes up to its place first, keeping a shot's
time. (Holding the prisoner to the box's pace, or a rear guard, cost
saves.) It keeps near the team, and a raid that has lost half its people
withdraws once the edge has turned against it. `scenarios.test.ts`
(`STYLES=heavy,tactician`) compares it with the loud bot.
`tactical/bot.ts` plays the team: the loud bot (the beginner: shoots the
best target, moves to cover) and the stealth bot (sneaks near enemies,
keeps off every tile an enemy near can see, takes down with the knife,
shoots quietly only when the target is likely to drop or alone and
unwatched, holds fire while hidden, slips away once found).
`scenarios.test.ts` (`SCENARIOS=1`) runs both through five battles six
times and prints wins, losses, turns, operatives lost, the enemy killed,
when they were first found, and how often pods were alerted, stood down,
fell back (`DIFFICULTY=novice|grand`, `HOUSE=`, `SCENARIO_SEEDS=`).
Loud bot, 20 seeds, Carcassonne, after the two tiers (2026-12-11): dens
and nests won 89% at Novice, 84% at Inquisitor, 81% at Grand (operatives
lost 1.0, 1.05, 1.25 a battle); elite guards 0% at every difficulty.
Targets proposed, not yet agreed: Novice 85–95%, Inquisitor 65–80%, Grand
40–55%. At recruit level (2026-11-29): the loud team wins 67–100% of
dens and nests (1–2 operatives lost) and half against elite guards; the
stealth bot is found around turn 5–11, kills half to three quarters and
mostly loses the firefight after (plainclothes; the bot is clumsy at
breaking contact).

## Vampires

Every tool works on both, but some work better on one: silver frangible
does ×1.25 to vampires (more on a silver-weak house) and ×0.7 to people;
ordinary rounds do the same to both (torpor for a vampire); a coated blade
does double to a vampire and keeps it down, a plain one normal; UV burns
vampires and dazzles people (blind a turn).

* **Torpor**: bullets and blades drop a vampire for 2 turns (3 by day); it
  rises at 40%. A neighbour **finishes** it (quiet) or **takes it alive**.
  Fire or the sun destroys a body in torpor.
* **Agnes** heals 15 a turn, rises after one turn of torpor and can't be
  finished, except by the **Montségur silencer** (a crossbow bolt) or the
  **Montségur knife** (user, 2026-12-19: a backup for close quarters).
  Either silences her when it hits; either used on her in torpor, a shot
  or a finish, kills her at once (`endAgnes`).
* **Taking them alive**: sedatives, an autoinjector into an enemy next to
  you (12 TU) or a crossbow bolt. The **sedative** puts a thrall to sleep for
  the rest of the battle (vampires burn it off); the **vampire sedative**
  (research: Vampire sedation) puts a vampire at half health or less into
  torpor and keeps it there 3 turns longer, holds one already in torpor 3
  more, and only slows a fresh one; it sleeps a thrall too. A sleeping
  thrall is out of the fight; a neighbour takes it alive (20 TU), and with
  a win the team carries out any still asleep. Without a sedative a thrall
  can't be taken in battle. In the auto-combat a sedative for the kind in
  the team's kit doubles the capture odds (at most 80%).
* **A den's phones and laptops** lie in two of its rooms; an agent walking
  over them takes them, and a win with the field held (every enemy down)
  takes them all, as it does the guns on the floor: the team searches the
  place. Withdrawing, only those picked up come out. They, or a vampire taken alive there, are what tells
  us where the lair is ([intelligence.md](intelligence.md), Climbing); the
  auto-combat brings them out 60% of the time.
* **Fire** (user, 2026-12-08, after Paradise Cracked): an incendiary lights
  one big flame where it comes to rest, for 2 turns (`INCENDIARY`,
  battle.ts `Flame`). It burns whoever is within 2 tiles of it, in its
  sight, by how near (1, 0.6, 0.3 of a roll at 0, 1, 2 Chebyshev tiles), when it
  lands and at the start of each of their turns. Double to vampires,
  through armour. Enemies keep out of its reach; it lights round it.
  Rockets and igniting rounds still set the ground they reach alight, a
  tile at a time (`fire`).
* **The M67** (user, 2026-12-05: fire is too cruel for thralls, UV does
  nothing to them): fragments out to 2 tiles, in full on its tile and less
  each ring out (`FRAG`, battle.ts); blast harm, armour counts, vampires
  shrug off a quarter; it hits ours too. Loud, no fire; glass and doors in
  reach go. On sale from the start.
* **The sun** (user, 2026-12-05): by day vampires keep indoors until they
  hunt (alerted); then they come out, and the AI counts a sunlit spot as
  worse. Outdoors by day a vampire takes a light bite each turn
  (`SUN_DAMAGE`, 4; Nullarbor half) and doesn't regenerate. Below ground is
  always night. The trade is the player's: by night the vampires are at full
  strength but few civilians are about; by day they're weaker outside, but
  the streets are full of witnesses ([geoscape.md](geoscape.md), Secrecy).
* **Night**: humans see 7/9/11 tiles at new/half/full moon (9 below
  ground, 16 to anything lit); vampires 20.
* **No climbing**: vampires walk as anyone does, up and down by the stairs
  only (user: they came through floors).
* **Domination**: once a battle, will + d40 against Faith + d40; the
  operative loses a turn. The eldest tries every other turn
  (`ELDER_WILL_EVERY`; user, 2026-12-20: every turn made a lair a cliff).

| Line | Trait (`tactical/traits.ts`) |
|---|---|
| Ashgrove | +2 thralls |
| Huaca | rises a turn sooner |
| Carcassonne | will +15 |
| Sahel | thralls +12 HP |
| Jade | its vampires (not thralls or familiars: user, 2026-12-19) unseen beyond 5 tiles until they strike; multispectral goggles (Multispectral imaging, from a Jade sample) or a drone see them at 14. A Jade site's panel and the battle brief say so, and the brief says when nobody on the team carries either |
| Nullarbor | go out by day; half the sun's damage |

Strains, weaknesses and researched gear: [research.md](research.md).

## Drones

`tactical/drones.ts` (user, 2026-12-09). Two consumables an operative
carries, launched like a grenade is thrown: the **recon drone** (the DJI Matrice 4T) and the
**FPV drone**. On sale from the start; in a skirmish's tactical kit the
marksman carries a recon drone and the breacher an FPV, each with UAS
goggles.

* **UAS goggles** (user, 2026-12-14): worn on the head, the video link; an
  operative without them can't launch a recon or FPV drone ("Needs UAS
  goggles"), and the auto-combat doesn't count their drones. The ISR drone
  flies itself and needs none.

* **Launch**: with the drone held ready (the backpack strip), click a free
  tile beside the operative (12 TU, the rummage on top from the backpack).
  From then it is a unit of ours on the squad column, with its own 60 TU a
  turn and 10 health; it starts concealed if its operator is.
* **Flying**: it goes wherever there's air: over a floor, or over open ground
  a level up. It can't open doors or windows, so a closed door, a window,
  glass, a wall or a fence stops it on its level; it clears what it can't
  pass by climbing (obstacle avoidance in its vertical plane). Up or down a
  level (no ceiling over it, no floor under it, or a stairwell) costs 8 TU.
  It stops on spotting an enemy, as anyone does. Flying, the level shown is
  the height it flies at (the wheel or the level keys): its reach at that
  height is drawn once, on the floor under each tile, and the cursor takes
  the floor it's over up to that height (a unit on it is picked itself). A
  drone hovers about on the plane between levels (2.25 m over its floor,
  its props under the slab above): launched from the street, at the second
  storey's floor. A line runs from it straight down to the floor it's over,
  and it shows above the levels cut away. Aiming a flight, the path is drawn
  at that height, its end ring with a line and dot down to the floor below.
* **Senses**: a thermal camera, all round, 16 tiles, whatever the light
  (and the Jade Court's hidden vampires within 14, as head optics do). Heard
  3 tiles off.
* **Never attacks**: no shots, no doors, no inventory; nobody dominates it.
  The enemy that has found it shoots it like anyone of ours; shot down, it's
  gone.
* **Recon**: flies to the end of the fight and is recovered with the team,
  won or withdrawn (not if the fight is lost).
* **FPV**: flies two turns, the one it's launched in and the next. It goes
  off like a Carl Gustav HE round (the same harm, radius 2, ours too, the
  ground alight, glass and doors broken, loud) on touching an enemy (next to
  it with nothing between, or straight over it: flown in, or the enemy
  walking up to it), or at the end of its second turn wherever it is (over
  open air, where it comes down). Never recovered.
* The auto-combat takes no account of either.
* **Look and sound** (`render/battle/droneModels.ts`; the props spin): both
  modelled in Blender by `scripts/build-drone.py`, low poly, under 500 faces
  each. The recon drone after a folding camera quad (a grey shell sloping to
  a raked sensor face, front arms hinged high, rear arms low, the antennas
  in the fin legs under the front motors, a gimbal under the nose); the FPV
  after the strike drones at the front (a 10-inch true-X frame in carbon
  fibre, banded motors, three-blade props, a blue Li-ion pack strapped on
  top with its leads to a pair of XT60s, a PG-7 warhead zip-tied under).
  Launching plays a
  start-up (a camera drone's chime, an FPV spinning up); in flight each hums
  on the effects volume, louder as the camera nears it.

## Senses

Stealth works because detection is predictable: what a unit sees is shown,
and what it hears follows fixed ranges.

* **Sight** is a cone round the unit's facing, plus a ring all round close
  by. Operatives: 90°, 16 tiles (a scope further where it's light), ring 2.
  Thralls (and familiars, to come): 45°, 12/16/20 tiles at Novice/
  Inquisitor/Grand Inquisitor, ring 1.5 (the tiles beside it). Vampires: 90°, 20 tiles in any
  light, ring 3. Night and lighting cut the cone's reach as before (Night).
  An enemy that sees an operative notices it; there is no other roll.
* **Facing**: a unit faces the way it last stepped, and turns to what it
  shoots or throws at. An operative can shoot any enemy the team sees
  within its own range and line (it turns). Turning an operative is free:
  Shift + right-click; holding Shift shows its sight turned to the cursor.
  Operatives start facing into the map.
* **Hearing**: everyone hears sounds within their reach; walls and floors
  cut it to 60%. A step 4 tiles (an operative's 1 less per 40 Tradecraft; a
  vampire's 2; crouched 1); a blow 3; unsuppressed gunfire, a blast or a
  flashbang 20/25/30 by difficulty. Suppressed guns and crossbows are
  silent.
* **What hearing does**: the team is shown a marker where it heard someone
  it can't see (friend or foe, it can't tell), kept from the start of the
  enemy's turn through ours. An enemy remembers where it last heard an
  operative (for how it acts: pass 2). A loud sound wakes every pod that
  hears it, not the map.
* **Blinded** (UV gear's glare on people): through their side's next turn
  end they see only the tiles next to them.
* **Smoke** (user, 2026-12-21: the answer to marksmen who kill in one shot,
  a Carcassonne sniper's .338, and their drones): a smoke grenade throws a
  screen over the 3 × 3 round where it comes to rest (not through walls),
  there through the enemy's next 3 turns. No one sees into, out of or
  through it, either side, ISR drones included; only what's beside a unit
  is felt. A shot into it is a blind one. Quiet. $150, no research; tactical
  kit.
* **Shown**: what each enemy in view sees is filled on the floor, amber if
  it hasn't noticed the team, red if alerted; a planned path rings the steps
  one of them would see the operative on.

## Concealment

Concealment is each operative's, so one caught can draw the enemy while
the others set an ambush. Everyone goes in concealed, however they come.

* **Found**: by an enemy that sees it (Senses), or by what it does: the
  pods of enemies that see it, hear it (gunfire, a blast) or are struck by
  it learn of it. What nobody sees or hears gives nothing away. Silent: a
  suppressed shot or a blow that drops its target, and finishing a body.
* **Known**: the enemy hunts, aims at, dominates and weighs cover against
  only the operatives it knows of; a concealed one's shots are steadier
  (×0.85 cone).
* **Takedown**: a blow from a concealed operative always lands; a person
  dies of any blade; a vampire takes a critical from a plain knife, and a
  coated one drops it for good. A knife held for reactions
  strikes an enemy that steps next to it (before it can notice): the
  sniper far off on optics, the knife round the corner. Thralls feel only
  the tiles they could reach beside them, not diagonally round a wall's end.
* **Hidden again**: once every pod that knew of it is dead (bodies in
  torpor still count), or after two whole turns no enemy has seen or heard
  it.
* **Shown**: HIDDEN over the operative and on its card; "Concealed n of m"
  in the objectives; the log says who's found and who's hidden again.

## Maps

* **Scale**: a tile 1.5 m, a level 2.5 m. Shots fly in metres through the
  same walls, sills, props and figures that are drawn
  (`tactical/map/geometry.ts`).
* **From blocks** ([levels.md](levels.md)): every setting but the lairs.
  Nest 40 tiles a side, den and haven 48, a rescue the long 32 × 56. Every
  tile reachable from the landing zone but flat roofs with no stair. In by
  road (`map.lz`: where a road leaves the map, else the landing lot).
* **The hideout**: a structure tagged for the site, with a basement when
  the mission asks; a **landmark** (hospital, supermarket) when named.
  Vampires in it or below; thralls in it, nearby and outdoors; never on a
  roof.
* **Vehicles** (2 tiles across: car 3 long and SUV 4 half cover, truck 6
  full) park on straight town roads and come with blocks. Fire burns them
  out; the wreck keeps its cover.
* **Lairs**: each house's lair is a drawn block in a town of its terrain
  ([levels.md](levels.md), Lairs); Agnes's is her castle.

**The look** (all render-only; see the files):

* Procedural shaders, not textures (`render/shaders/`, `npm run
  materials`); lamp light baked into a light volume with shadows
  (`lightVolume.ts`); the moon casts real-time shadows.
* Props on one palette material (`props.ts`; tooling.md); doors built from
  boxes (`doors.ts`); kerbs, rounded corners and road markings
  (`kerbs.ts`); vehicles as painted models (the ambulance always white),
  wrecks when burnt; a shipping container still in boxes (`vehicles.ts`).
* **Trees and hedges** (`trees.ts`): a few grown shapes stacked, turned
  and tinted per tile. A tree's crown is the storey above, shown only with
  that level (XCOM); on its own level the trunk stands cut. Crowns stop
  short of buildings.
* **Winter** (`snow.ts`): snow on whatever faces the open sky. **Rain**
  (`rain.ts`): wet surfaces and reflecting puddles outdoors. Neither in
  lairs.
* Walls stand their full storey on every level shown; levels above are cut
  away.

## Effects

`render/battle/effects.ts`; only the look, nothing in the rules or the
save. The rules say what each round struck (a unit, or a surface's skin and
its face), and the view answers by the surface:

* **All at once**: everything a round did (glass and doors broken, the
  damage, a body falling) plays the moment its tracer lands, a burst's
  round by round, a rocket's when it goes off.
* **Rounds**: a muzzle flash; metal sparks and may ricochet (a streak
  glancing off), stone puffs dust and chips, wood splinters, earth and
  grass throw clods (snow in winter); hard surfaces keep a bullet hole.
* **Blood**: a red mist, drops flung on the way the round or blow went,
  spattering the floor and a wall close behind; a vampire's near black.
  A body lying down (dead, in torpor, one of ours down) bleeds a pool that
  spreads over some seconds; a vampire's stays as a stain if it rises.
* **Glass** bursts the way the blow went, glitters, skitters and leaves
  glass strewn, most of it on the far side. **Doors** blown in and wooden
  fences broken throw splinters and planks (a garage's steel, torn wire:
  sparks and scraps); torn chain-link is left standing torn, a wooden
  fence is gone.
* **Blasts**: a flash, a fireball rolling up into smoke, debris and sparks,
  a ring along the ground, soot, and the camera shaken (less when unseen).
  A flashbang flashes white, the Sparkle violet.
* **Fire** (`fire.ts`): soft glowing particles rising, drawn in to the
  middle, cooling white-yellow to orange to red, all moved on the GPU from
  the clock (every fire on the map is one draw; 20 burning tiles cost
  ~0.1 ms a frame); a glow, embers and thin smoke rising; each tile scorched
  the first time it burns. Braziers, torches, the burning barrel and
  fireplaces burn the same fire, where their models drew flames.
* What falls doesn't pass through walls. The marks (blood, soot, holes,
  glass, splinters) last the fight, hidden with the levels cut away; a
  loaded battle keeps only the pools and the soot under fires still
  burning.

## Campaign integration

`tactical/campaign.ts`. A mission's fight posts a **Contact** event: **Take
command** opens the battle, **Leave it to the team** auto-resolves. The play
first runs on a throwaway copy to find the fight, then for real from the
saved random state once it's settled, so the outcome feeds the same
debrief. With `tactical.on` off (tests, batch) everything auto-resolves.

* The battle takes the mission's operatives (current HP), their gear for
  the chosen kit, research, the site, the bloodline, the local hour and
  how they arrived.
* **Where**: town 55%, country 25%, apartments 10%, works 10%; a rescue
  mostly at a hospital or supermarket, on the long map.
* **Weather**: snow in winter months away from the equator (`snowy()`);
  otherwise rain about one battle in four (`rainy()`).
* The team comes by road, from our jet's airfield (we have no helicopter;
  the skirmish comes the same way). Holding the
  field (won with no enemy left standing) every crate comes home, and all
  that lies about (the survivors carry it out between
  them); getting out under fire (withdrawing, or a rescue won by getting the
  prisoner out with the enemy still about), only the crates operatives carry
  out, and nothing from the ground.
* **Saving**: a campaign battle under way is saved with the campaign
  (autosave after every command, the whole map kept); loading goes
  straight back in. One that won't unpack restarts from its Contact event.
  Skirmishes aren't saved. A **Brutal** campaign can't be saved by hand in
  battle (no Save or Export in its menu); the autosave still keeps the
  battle for quitting and coming back.

## Screen and controls

* **Squad cards** top left; the selected one shows weapon, rounds, HP and
  TU bars (blue: can still attack; gold: the attack's reserve).
* **Over each unit** a health bar with its state (CROUCH, REACT, TORPOR,
  BLEEDING…); hovering a seen enemy grows it into its card. It drops the
  moment the harm shows (the number pops up as a round strikes, a grenade
  goes off), not when the act is over (user).
* **Action panel** bottom left: the operative's buttons (Crouch, Backpack,
  Inventory) and the weapon console (the active item, fire modes, reload).
  Backpack opens a strip of grenades, kits and devices to hold ready
  ([inventory.md](inventory.md)). Evacuate and End turn bottom right;
  action chips (finish, free, stabilize, take alive, patch) bottom centre.
* **Move range**: blue (time to attack), yellow beyond; the path a glowing
  ribbon. At its end a **shield** stands on each side with cover
  (`render/battle/shields.ts`): a solid shield for full cover, a shorter one
  filled only to its waist for half. **Aim lines** (Phoenix Point) from a hovered tile to every enemy
  attackable from there. Enemies on a level cut away show as pins;
  off-screen ones as edge arrows.
* **Mouse**: left selects and attacks (Ctrl: force fire), right moves
  (Shift: turns),
  right-drag pans, middle-drag turns, the wheel steps the level (no zoom).
  The level follows the actor in focus, not shots.
* **Camera** starts close, south-west of the landing zone looking in: about
  0.45 of the map's width back (user: closer, 2026-12-08); no zoom.
* **Keys**: 1–8 operatives, Tab next, Enter end turn, T shoot, M fire mode,
  L reload, U backpack, G incendiary, C crouch, I inventory, X evacuate,
  WASD pan, Q/E rotate, R/F levels.
* **Skirmish** (main menu): mission type, loadout (`tactical/loadouts.ts`:
  eight roles each, a smaller team taking the first few; low vis,
  suppressed pistols and SMGs under soft vests, comes by road; light
  tactical, rifles, shotguns and STF vests; heavy tactical, M249s, a Carl
  Gustav, plate carriers, M67s and incendiaries; end-game, absurd kit
  (user, 2026-12-21): only an H&K 416, a Benelli, the M110 or the CADEX in
  the hand, never the Carl Gustav or the crossbow; two Carl Gustavs, two
  excimer lances and the crossbow (the silencer bolt made against the house
  fought) ride loaded in backpacks, a Carl with two rockets spare; every
  operator in heavy plate with one of each grenade, a trauma kit and FPV
  goggles and drones; every sniper with a Matrice and two FPV drones; match,
  haemolytic, AP and incendiary rounds by gun; every team comes by road). The team grows with the job (user,
  2026-12-17; `SKIRMISH_TEAM`, ui/settings.ts): three for a nest or a dud,
  four for an escape, five for a den or a rescue, six for a feeding or a
  defence, the full eight for a lair), environment, time, weather, moon, enemy
  (the bloodline), difficulty (Senses; a campaign uses its own). The mission type drives the rest: nest, den and lair
  set the site (a lair its own map), rescue a den's prisoners on the long
  map, escape an ambush across it, search a dud, hold a town against a feeding (the horde) or a base against waves (defence); and the threat level, I to VI. The environment is the
  ground, or a town round the hospital or supermarket the vampires hold.

## Auto-combat

"Leave it to the team" (user, 2026-12-12; `tactical/autocombat.ts`)
settles the battle the player would have fought (`battleForMission`: the
same operatives, wounds and kit, site, house, threat level, hour, ground)
as if it had been played to the end, so its outcome comes back exactly as
a fought one does (`battleOutcome`) and nothing is all or nothing:

* **Strength edge** (`tactical/strength.ts`): each unit's harm per turn to
  each foe (its gun and loaded round, through the foe's resistance and
  armour; shots a turn, hit share by aim), as the share of a foe's health
  taken off a turn; each side's square-law strength (its numbers² × that
  rate); the edge is ln of ours over theirs (0 even). Waves to come count
  (sent on a copy). The ground's clutter (cover beside open tiles) is read
  too.
* **Odds**, fitted (`scripts/fit-autocombat.py` → `tactical/autofit.ts`)
  to the tactician's battles: won on the gameplay, the edge, night,
  clutter and the vampire share; else lost (nobody back) or withdrawn (out
  under fire with who's left). The contact event shows the word; its
  tooltip the split in ten.
* **Each operative**: dies by the odds for that result (someone always
  comes back from a fight not lost; the dead's kit stays on the ground,
  gathered up if the field is held); a survivor is untouched or loses a
  share of its health; it uses each grenade, drone and kit's use, and a
  share of its rounds, by what the tactician used in fights like it (more
  the harder the fight).
* **The enemy**: a raid won or a town held is cleared (the site searched,
  a den's phones taken); otherwise a share falls. The prisoner is out with
  a rescue won.
* Its noise costs secrecy as an unseen fight's does. The same battle left
  to the team always goes the same way.

Fitted on 2,100 battles (2026-12-12): a raid won by edge −1 to +2 of about
20% to 90%, a rescue 34% to 65% (15% outmatched past −1); an operative's death in a won fight 22% at edge −2 to 12% at +2;
about half the survivors unhurt; frags used 50–70% in hard fights, 20% in
easy ones; medkits 8–24%. Refit after changing the battle rules, the AI or
the kit: `node scripts/autodata.mjs out.jsonl` (about 7 minutes), then
`python3 scripts/fit-autocombat.py out.jsonl > src/tactical/autofit.ts`.
The plays' odds on arrival (strike, go in, hold the town) are the same
model's, for the battle the play would be: the team aboard in its posture,
the site, the hour, and the random state, which stands while the team
decides, so the contact shows the same odds. Still on the old abstract
fight (`sim/missions/combat.ts`): a base's defence, the fights inside a
play's skill checks, and the headless batch (which has no tactical layer).

## Balance

`calibrate.test.ts` (`CALIBRATE=1`) compares the loud bot with the old
abstract fight. Rescues: with the waves two turns behind the freeing, a
30-health prisoner and the box, the tactician gets one out in about one
rescue in three (2026-12-12; one in seventeen before). Most failures now
are the team falling to the garrison (a night one with its vampire)
before it reaches the prisoner. Revisit after human playtesting.

## Still to build

* More stealth (daytime raids, stacking on a door);
  encumbrance (against Vitality); finishing a body from
  range.
* Later: destructible terrain beyond doors, glass and fences;
  infiltration missions for cover-ups.

**Rejected**: morale, panic and berserk; spreading fire; Molotovs and
demolition charges; anti-materiel rifle; exo-frames and sealed suits;
mercenaries; stakes.
