# Inventory: the grid

Paradise Cracked style, for equipping operatives at a base and in battle. The
base's armoury stays a plain list with counts. Code: `sim/people/inventory.ts`
(the grid, pure), `sim/people/equipment.ts` (with the armoury), `tactical/battle.ts`
(with TU and the ground), `ui/components/Inventory.tsx` (the screen).

## The loadout

* **Worn**: the hand (one weapon; none means a knife), armour, the head.
  There is no helmet item (user, 2026-12-14): tactical armour comes with
  its helmet (its armour and profile include it), as in Fallout 2. The head
  takes what's worn on it: the multispectral goggles, a thermal sight or UAS goggles
  (needed to fly a recon or FPV drone; tactical.md, Drones).
* **Carried**: two **pockets** (2 × 2) and a **backpack** (4 × 5). Every item
  takes width × height cells, long things standing upright; no rotation.
  Anything fits a pocket or the backpack if there's room, worn things too.

Item sizes are in `data/equipment.ts` (a pistol 1 × 2, a carbine 2 × 4,
the M110 2 × 4 and 2 × 5 with its can, the CADEX, the machine guns and the rocket launcher 2 × 5, a vest 2 × 3).

* **Named guns, calibres in the description** so ammunition is matched by
  eye: 9 mm Glock 19 and Sig Sauer MPX (each its own magazine), 5.56 mm
  H&K 416 and M249, 7.62 mm M240B and M110, .338 Lapua CADEX, 12-gauge
  shotguns, 84 mm Carl Gustav. Ammunition is named calibre first, the gun in brackets.

* **Ammunition** is rounds of a calibre, not magazines (Paradise Cracked):
  see Ammunition below.
* **One loadout** an operative, and all of it goes along. Standard issue:
  a pistol, 80 rounds of 9 mm ball, a soft vest. The founders start on it;
  Padova's armoury holds a strike team's tactical kit.
* **Where kit changes** (`kitStores`): always in the operative's kit
  window (right-click them; [base.md](base.md)), which shows **every store within reach** below the
  paperdoll: at home the base's armoury, and the hold of the jet they're
  aboard if it's home too; aboard a jet away from home, its hold (loaded at
  home, or taken on a mission), so a team chaining missions reloads and swaps
  kit between them. Drag between any of them (armoury to hold loads the
  jet, as on its sheet). The hold is a grid: what goes back must fit;
  tissue samples stay in their cold box. Not while at work on the ground,
  nor on a covert job (user).
* **In the hold** (user, 2026-12-13): a piece put in the hold lies on the
  cell it's dropped on, and the crate lifted is the one taken. Dropped on a
  crate it can swap with (a hold crate onto a worn slot, a worn piece onto
  a crate that goes in that slot, a crate onto another crate), the two
  change places: the outgoing piece lies where the incoming one lay.
  **Optimize** packs the hold from the left, filling the gaps; **Sort**
  lays like items together, each kind in its own columns (gaps allowed).
  The two buttons stay in view while the hold scrolls sideways (user).
* **Quick kits** (user): the kit window's **Low-vis kit** and **Tactical
  kit** put on the best weapon, armour and head gear for that posture
  (`issueBest`), chosen from the jet's hold first: the armoury only for
  what the hold has nothing for, even if it has better (user). On the head UAS goggles for one carrying a drone to fly, else
  the thermal sight before the multispectral goggles), with rounds and, if it allows them, grenades and a medkit;
  what the posture wouldn't carry goes back, and a worn piece swapped out
  lies where the new one came from. They sit under the operative's sheet,
  beside the slots they fill, where nothing they change can move them.

## Profile (user)

Each item has a **profile** (`profileOf`, `data/equipment.ts`): how much
it makes its carrier look like what they are. Anything that passes in
street clothes is 0 (a knife, a sedative injector, rounds, kits that
fit a pocket), a pistol, a soft vest or head gear 1, an SMG 2, a long
gun 3, a plate carrier (with its helmet) or a machine gun, the launcher
or the lance 4, heavy plate 5. An operative's profile is the sum of what they carry.

* **Posture** follows from the highest profile in the team: 0 civilian,
  up to 3 plainclothes, above it tactical (`postureOf`). It is no longer
  chosen. It decides the posture's skill bonuses.
* **Getting there** costs no secrecy (user, 2026-12-05), whatever they
  carry and however they fly.
* **In battle**, thralls and vampires pick an operative out further the
  higher their profile (×0.85 at 0, ×1 at 3, up to ×1.4), and **every
  civilian who sees us** costs secrecy after: 0.07 for each point of the
  highest profile they saw (none for an operative at 0). Not counted in a
  horde: the townspeople know what came for them.
* Picked up in a fight, an item counts at once and comes home with them.
* Bases under attack: everyone at home takes the best the armoury has.

## Weapons

* **Fire modes**: snap, aimed (a cone ×0.55), and **burst** for the SMG
  and both carbines (3 rounds). The M249 and the M240B (6 each) fire
  **bursts only**; holding for reaction fire, they fire a single round like
  any gun. A burst is so many rounds at one target, each in a cone ×1.3 and flying
  on its own (tactical.md, "Shooting is ballistic"); once it drops, the rest go
  on at where it stood. Its own TU fee (tactical.md). The mode is chosen on the action panel (M
  cycles); clicking an enemy, or T, shoots in it. Reaction fire uses snap
  shots.
* **Suppressed** weapons (the Glock, the MPX, the H&K 416 and the M110, each made
  from the plain one in the workshop) make no noise (pods near by don't wake), and a shot
  that drops its target leaves the team concealed and the target's pod
  unalerted. A little weaker.
* **Shotguns** fire 8 pellets of buckshot (a slug is one); shells fit both. **Machine guns** (M249,
  M240B) fire bursts only (the AI's too), at the recordings' own rate;
  single rounds in reaction. The **rocket
  launcher** holds one round (blast: tactical.md). The **M110** is the
  sniper rifle; the **CADEX CDX-33** the late war's, a .338 bolt action for
  armour 7.62 doesn't get through (user, 2026-12-17): five rounds, a slow
  snap 36 and aimed 54, scope 36, no suppressed one. The dark web and the
  workshops have it and its rounds only once three houses have fallen
  (`afterFall`); the Perfecti carry it from the start in place of the M110
  (tactical.md, House identities). Clips, damage, cones and prices: `tactical/rules.ts` and
  `data/equipment.ts`.

## Ammunition

Rounds of a calibre, whatever gun takes them: 9 mm (Glocks, MPX), 5.56 mm
(416s, M249), 7.62 mm (M110, M240B), .338 Lapua (CADEX; six times 7.62's
price a round), 12 gauge (both shotguns), bolts
(crossbow), 84 mm (Carl Gustav). Code: `data/ammo.ts`.

* **Types**. Small arms: ball, hollow-point (more harm, poor against
  armour), armour-piercing (the reverse; in 7.62 and .338 it also goes
  through one wall or shut door, at full harm, and on into whoever is behind it: a second
  wall, a solid block or a floor stops it), incendiary (a share of fire), match
  (dearer: less spread, more harm), silver frangible, haemolytic. 12 gauge:
  buckshot (pellets), slug, incendiary (dragon's breath). Bolts: standard,
  coated, explosive, incendiary, haemolytic, chelation, the silencers. 84 mm:
  HE, anti-personnel (more area, less fire), incendiary.
* **A round** has base damage, base spread, a damage class (below) and
  armour penetration. **A gun** has a damage and a spread multiplier, each
  at least 1.0: a gun can make a round less accurate, never more, and gets
  more or less of its harm (a Glock ×1.2, suppressed ×1.0; the MPX ×1.5).
  A hit rolls 50–150% of the round's damage × the gun's (a graze, a good
  hit), then the target's armour and resistance.
* **Magazines are real sizes** (`clip`): Glock 15, MPX and H&K 416 30,
  Mossberg 8, Benelli 7, M249 30, M240B 100 (a belt), M110 20, CADEX 5.
* **Stacks**, one cell each (1 × 1; bolts 1 × 2, rockets 1 × 3): a small-arms
  stack holds eight loads of the gun its calibre is mostly for, and the
  market and workshop sell it as a box (9 mm 160, 5.56 240, 7.62 128, 12
  gauge 160), at the same price a load as before; bolts 8, rockets 1.
  Dragging moves the whole stack; onto a stack of the same type it merges
  up to the cap (the rest stays where it came from); onto another type it
  goes back, free. **Shift**-drag splits off the remainder over a quarter
  stack (all of it when it divides; a bolt for bolts). A reload draws on
  every stack of the type (a belt is more than one).
* **Loading**: a stack dragged onto a gun loads it if it's empty or holds
  the same type (the rest stays). **Reload** tops up from a stack of the
  type loaded; a dry gun takes the type last loaded, else any of its
  calibre; a gun not dry with none of its type left can't reload (unload
  first). **Unload** (inventory, armoury) puts the rounds back as a stack;
  half a reload's TU in battle.
* **Telling them apart**: one colour code across calibres, on the icon
  and as a tag in the box's corner (a gun's box shows the type loaded):
  ball, buckshot, standard bolts and HE plain; HP nickel (an open nose);
  AP black tip; INC orange; M (match) white tip; AG (silver) a silver
  bullet; HAE red; SLG blue; CT (coated) rust; EX yellow; CHL green; SIL
  blue; SHR white; SED (sedative) white; VSD (vampire sedative) black. The tooltip gives the round through each gun that takes
  it (harm range, spread), its damage class, how armour counts, and fire
  or blast (`ui/ammoInfo.ts`); not what each body resists, which tissue
  samples reveal (the Bloodlines screen).
* **The workshop** makes small-arms rounds by the box (priced by type),
  bolts eight at a time, rockets one at a time.
* **The standard bolt** is a broadhead: 60% of armour counts against it,
  and a thrall or familiar it wounds bleeds to death over its next two
  turns (half of what's left, then the rest) unless it uses an IFAK.
* **Enemies** carry a stack for their gun and drop what's left of it.

## Damage and resistance

Six damage classes: **ballistic** (bullets, pellets, blades, claws),
**fire**, **blast**, **UV**, **haemolytic** (haemolytic rounds, coated
blades and bolts) and **silver**. Every unit resists each by a share (a
negative share is a weakness: more harm): one table, no exceptions in code.

| Body | Ballistic | Fire | Blast | UV | Haemolytic | Silver |
|---|---|---|---|---|---|---|
| Person | 0 | 0 | 0 | 100% (dazzled instead) | 50% | 50% |
| Vampire | 50% | −100% | 25% | 0–20% by house | −100% | by house (−25% typical) |
| Feral | 40% | −100% | 25% | as its house | −100% | as its house |
| Elite guard, elder | 60% | −50% | 40% | as its house | −50% | as its house |

Armour is taken off after: hollow-point counts it double, armour-piercing
a third. A vampire dropped by haemolytic harm doesn't rise. A body in
torpor burns to ash once fire has done it 20 harm (an incendiary burst, a
fire; not one round). Vampires regenerate each turn (a vampire 4, a feral
3, an elite guard 6, the elder 10); people patch themselves with IFAKs.

## Kits

* **IFAK**: 3 uses of 10 health. **Trauma kit**: 4 uses of 20. Some thralls
  and familiars carry an IFAK and use it when hurt and out of sight.
* **Combat stim** (Combat stimulants): one use, +20 TU at once, on the
  operative or one next to them, hurt or not; used like a kit ("Stim").
* **Research gates the market too**: a commercial item behind research (the
  CADEX and its .338, after Advanced ballistics) is bought once it is done.
  Withdrawn items (lumen lamps, UHMWPE vest, thermal sight, ISR drone) are
  no longer made; any held stay usable.

## In battle

* **Inventory** (I) opens the operative's sheet: stats beside the inventory,
  the ground near the operative below (this tile and the eight round it, in
  sight), scrollable. ◀ ▶ step through the squad, to pass things over by the
  floor (drop, switch, pick up). The base's equip window is the same sheet. Drag an item to
  where it goes; dropped elsewhere (or Esc, or a right click) it goes back.
  The costs are listed beside the ground, and on the item as it's dragged. Putting a
  weapon in an occupied hand swaps: the one there goes where the new one
  came from (or to the ground, if it came from there).
* **Time**: out of one place plus into the other. The hand 2, a pocket 3,
  the backpack or the ground 6; rearranging within one container 2.
  Armour and head gear can't change mid-fight.
* **Backpack** (U) opens a strip of what can be used where it is: pick one
  and it becomes the **active item** in place of the weapon. Throw an
  incendiary where clicked; open a trauma kit on the operative or one next to
  them (10 health). It stays active while another of the kind is carried
  (a medic patching several), and the weapon comes back after the last.
  From the backpack +6 TU; reloading from the backpack +6 too.
* **The ground**: the dead drop what they carried (not what they wear);
  enemies drop their gun and what's left of their rounds. Items show
  on the map as small boxes. Downed operatives keep what they wear; what
  they carry (the gun in hand, pockets, backpack) shows in the ground of a
  teammate beside them, to take at the ground's cost.
* **After the battle**: each survivor comes home with what they carried out;
  what their kit left at home goes back where it was (or into the backpack,
  or the armoury). With a win, everything on the ground (ours and the
  enemy's guns and rounds) and what the enemy taken alive hold goes to the
  armoury, to keep or sell (user, 2026-12-05: the survivors cross-load it);
  the debrief lists it. Trauma kits still carried
  patch wounds after the fight.

## Open

* Encumbrance: weight is measured against **Vitality** (user, 2026-11-29); not built.
* Smoke grenades (same "use item" path as the rest).
* Armour drawn on the figures piece by piece (the figure follows the armour's kit for now; [characters.md](characters.md), Worn).

**Descriptions** (user): item text reads like a field manual or encyclopedia
entry: what it is, then what it does in numbers that match the data. No
flourish.
