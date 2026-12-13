# Levels: terrains, missions, the block generator

Every battle map, the lairs included, is assembled from **blocks** by `tactical/map/blockgen.ts`. The bank
(`tactical/map/blockbank.ts`) is the blocks drawn in the block editor
(`src/data/blocks/`) and the first ones, drawn in code, until each is
redrawn; a drawn block replaces the code one with its id. Every terrain
is drawn; only the car park and the landmarks are still code. Rules, renderer and props:
[tactical.md](tactical.md). `gallery.html` shows the maps (`?long` the long
ones); `scene.html` shows blocks in 3D.

## The idea

Authored blocks, arranged, as in X-COM. A player notices a shop with
shelves at odd angles; they don't mind the same petrol station on four
maps, and they learn it: the second time, they know where the back door
is.

* **Generic world**: every block passes for Sydney, Toronto, Hong Kong or
  Nairobi. Variety from weather, time of day, materials and arrangement.
* **Recognisable at a glance**: each block has a few **tells** that name
  it ("a convenience store by a petrol station").
* **The generator only arranges**: plans, furniture, lamps and spawn
  points come with the block.
* **Cover, concealment and avenues of approach**, with roads as the main
  dividers.

## Terrains

| Terrain | Setting | Blocks |
|---|---|---|
| Light urban | `urban` | drawn: family house, bungalow with garage, semi-detached pair, parade of shops with flats over, petrol station, park, town square, allotments, backstreet garage over a den, doctor's surgery over a cold store, each in three versions; the car park |
| Rural | `rural` | drawn: farmhouse, cottage, barn over a cellar, paddock and stable, machine shed, grain yard, hay barn, chapel over a crypt and its graveyard, cornfield, copse |
| Dense urban | `apartments` | drawn: tower block, hotel over its cellars, tenement over a shop, office block, nightclub, pub over its cellar, corner shop, lock-ups, back court, pocket plaza, each in three versions (the lock-ups and the court serve industrial too); the car park. Tall, after X-COM 2's city maps: buildings of 1 to 4 storeys (more is a chore), a stair at each end up to the roof, so rooftops at different heights reward position and recon |
| Industrial | `industrial` | drawn: warehouse, container yard, tank farm, works, scrapyard, timber yard, cold store over the blood bank, workshop units, each in three versions; dense urban's lock-ups and back court; the car park. Yards fenced on the street (the generator fences each lot from the next): open ground to cross fast, sheds and offices to fight through, upper offices and walkable shed roofs for the high ground |

## Lairs

One lair per house, drawn as a **32 × 32 block** (targets `lair`, its
`bloodline` set; drafts in `scripts/blocks/lairs.ts`), its grounds and the
levels below (where the elder lies) all in it. A lair map is 56 × 56
(`layout: "lair"`, `blockgen.ts`): the lair in a corner, a road along its
front and one down its side, the house's terrain round it in ordinary
blocks, the landing in the far corner. Its spawns come from the block's
nodes (`nodeSpawns`): the elder at the elder node, the rest at vampire,
thrall and patrol nodes; the editor checks a lair has one elder, five
vampire and fourteen thrall or patrol nodes. A lair map's setting is its
terrain's (the request's `lair` asks for one), so a lair has weather, light
and facades like any map.

| House | Lair | Terrain | Elder |
|---|---|---|---|
| Ashgrove | Ashgrove House: a stone mansion, its cellar of coffins, the crypt below; a mausoleum in the garden with a tunnel to the cellar | rural | the crypt |
| Carcassonne (Agnes) | Her castle (somewhere in Europe, placed anew each campaign; the map is the same): the castle ruins on the rock over the village (the gateway and its portcullis, the breached curtain wall, the keep, braziers and banners), then three levels down, each crossed end to end: the undercroft (cells, guardroom), the catacombs (ossuary galleries, a crypt of sarcophagi, the charnel house), her sanctum (the hall lit only by fire, a runner to her throne). A postern cleft comes down into the catacombs | rural | the sanctum, three down |
| Huaca | Hacienda Potosí: a colonial house round its courtyard, a stair from the sacristy into the silver workings, the Silver Widow's hall below them; the mine head the second way in | rural | the hall, two down |
| Sahel | The Taoudenni Salt Company: a fenced salt depot (shed, office, tanks, lorries), the Salt Queen's hall cut under the shed; a tunnel up to the pump house | industrial | the hall |
| Jade | Jade Court Holdings: a glass tower on a plaza, open-plan floors, the executive floor; the car park and the feeding room below | dense urban | the top floor: the fight climbs |
| Nullarbor | Vos Pearling Station: the master's house, the shell shed, the bunkhouse; the Wreck-Lord's hall in the limestone caves, a sinkhole the second way down. The jetty and the sea wait for water on the map | rural | the caves |

Missing to make them read: pitched roofs (the mansion and the hacienda are
flat-roofed boxes until then), a better column than a plain box, water.

**Landmarks** (hospital, supermarket) are used only as a chosen hideout.
Open industrial yards are wanted: getting a team across open ground fast is
a mechanic of its own.

## Gameplays

Killing everyone wins only a raid; the others give a quiet,
high-Tradecraft operative missions where they're the right pick.

| Gameplay | Win | Missions | Built |
|---|---|---|---|
| Raid | kill or take every enemy | nest, den, haven | yes |
| Dud | search the hideout, then withdraw | a raid on a hideout that has moved on: civilians only, no vampire layer | yes |
| Extraction | there and back | rescuing one or more hostages (below); evading capture (the double agent's ambush, below) | yes |
| Horde | survive the waves, save the civilians | stopping a feeding (below) | yes |
| Defence | hold the base | a found lair's assault on a base (can be won); the battle for Padova (Act I: doomed, the roof is the way out, [story.md](story.md)) | yes |

* **Dud**: a nest or den that moves on (or lapses) while a team is flying
  to it stays on the map for that team, marked moved; the team lands to an
  empty place and chooses: **search it**, or **leave it** (home, nothing
  lost). The search is a battle with nobody hostile: the hideout stamped
  without its vampire layer, neighbours about (six in town by day, three in the
  country; two and one at night: `civiliansAbout`, battle.ts), and three things left behind in its rooms, one a floor, the
  cellar or the top storey first. They show once one of ours has seen the
  spot; walking onto one finds it. Every civilian who sees one of ours is a
  witness (secrecy by the profile they saw: [inventory.md](inventory.md), Profile); a dead one costs 1.5
  secrecy and 0.3 support. It ends when the team has evacuated. Two of
  three found says where they went: the moved site back on the map at its
  new place (or, if it's gone, a den clue), and a page of the chronicle;
  less, a page; none, nothing. Left to the team, the search is an Insight
  and Tradecraft check (`DUD`, `sim/missions/plays.ts`). In skirmish:
  "Dud".
* **Rescue**: one to three prisoners (one in the campaign) held in the
  hideout at the far end of the long map, a vampire standing guard. In
  the campaign the battle follows the lead: the prisoner is the man or
  woman it describes, and a place it names (a basement, an apartment
  block, a hospital) is the map; otherwise mostly a hospital or a
  supermarket in town. Once
  the team cuts one loose (stands next to them), waves come in from the
  edges, the first two turns later, until the team is out. A prisoner has
  30 health and no armour. Killing everyone doesn't end it: the battle
  is over when the team has evacuated, won if a prisoner got out with it
  (else a withdrawal).
* **Escape** (evading capture): a double agent's trap sprung on an armed
  team, burned at a source meet. The long map in town, the team starting
  **concealed** in an alley by the meeting place (outdoors, against a wall,
  beside the hideout) at the far end, nobody else there: the ambushers all
  come as waves, the first on the enemy's first move. They don't know where
  the team is: each sweeps a spot on the way from the meeting place to the
  road out until it finds someone (then hunts as usual). Over when the team
  is out at the road (won). Fought by hand, the
  'source' gets away (a partial success); left to the team, the
  auto-combat as before, which may take them.
* **Waves** (`tactical/waves.ts`): from up to three **entry points** on
  the map's edges (street level, roads first, at least 12 tiles from the
  landing zone, the prisoners and an escape's start, spread apart), one
  every other turn, in turn from each entry: 2/3/4 people by difficulty
  (thralls and familiars), one of them a vampire every other wave at night.
  A wave makes for the nearest of the team or a freed prisoner (a horde's,
  for the town's people) wherever they are, familiars too, and never
  stands down. A banner and the log say when one comes in; the objectives
  say when the next is due.
* **Horde** is the feeding: a credible tip (intel, or a parish asking for
  security: the **feeding** lead, from a house's feeding operations) and
  the play "Hold the town" (after dark only). The team is dropped
  into a town (mostly light urban, now and then the flats) where a house is
  feeding: no hideout (every block stamped without its vampire layer), six
  of the town's people about, and waves from the edges, 3/4/5 by
  difficulty, every other turn from the second: a person bigger every
  other wave, and at night the vampires come with the last (one; two on
  Grand). Tuned with the tactical bot (4 operators in tactical kit, night):
  it holds about 22 in 24 on Novice, 15 on Inquisitor, 2 on Grand. (A base
  defence still grows a person a wave, a vampire from the second, two in
  the last.) The feeding party is after the town's people (its **prey**: the
  enemy shoots and claws them as it would us): each of a wave, familiars
  too, goes through the town for the nearest of them, turning on the team
  only when one is within 8 tiles (user). With no shot worth taking it
  keeps moving rather than waiting on watch. Held (won) when the last wave is
  beaten; out early is a withdrawal. Each person alive at the end is +0.05
  support in the region, each dead −0.1; a hold foils the feeding (the
  house goes hungrier). Left to the team: the auto-combat against
  4 thralls and a vampire, scaled, with an edge for choosing the ground
  (+0.15); it's at night, so a strike team in tactical kit sees fair odds. (A church or monastery to defend is
  dropped.)

* **Defence**: one of our bases attacked: a house with a found lair
  (`assaultBase`), or the fall of Padova (`theFall`). With the battlescape on
  and anyone at home, the attack waits as a **defence** event: take command,
  or leave it to the defenders (the auto-combat, as before);
  `sim/campaign/defence.ts` settles either from the same random state.
  * **The map** (`tactical/map/basegen.ts`): the base as built, from its
    floor plan, in a corner of a light-urban town. One 32 × 32 block: a
    barbed chain-link fence with lights, a military checkpoint at the front
    gate (the guard's booth, a boom barrier, a chicane of concrete blocks),
    a back gate, a few cars. The building, 24 × 24, a basement and two
    floors, each a 3 × 3 grid of 8 × 8 cells: the core in the middle (the
    stairs, basement to roof), a ring of eight rooms round it, each the
    **room template** of its kind (`src/data/blocks/room-*.json`, drafted in
    `scripts/blocks/base.ts`; an unbuilt room is an office; the ground
    floor's front middle the lobby, its back middle the security hall)
    turned to face out. A line of two or
    three of a kind along a side (synergy) is one long room, its own
    template (16 or 24 wide). Templates are the inside only, the outer wall
    their north side; they keep the cross through each cell (row 3, column
    3) clear, and windows go at columns 1, 5 and 6. The builder walls the
    cells and puts the doors (`doorsOf`; wherever both sides are clear,
    nearest the middle), windows in the outer walls. **Doors** (user): on
    the ground floor the lobby, the core and the security hall are a spine
    front to back, and every room has one door, onto it (a middle room's
    onto the core, a corner room's onto the hall beside it). Upstairs and in
    the basement, a door between neighbours round the ring and from each
    middle room into the core, but a **fusion centre or SIGINT room has
    one door**: onto the core if it touches it, else onto a neighbour that
    isn't one; a room left with no way in gets one. **Two ways in** at
    street level (user): the lobby's sliding doors at the front, the
    security hall's door at the back. On the roof the stair house, plant,
    and the **helipad**. No hangars.
  * **The battle**: everyone at home in tactical kit, starting in the core
    and the lobby; waves from the edges (an assault 3/4/5 by difficulty,
    growing as a horde's; the fall of Padova never stops). The **staff**
    (scientists, engineers, analysts, each in their own kind of room)
    aren't commanded, and the enemy goes for them too. A **vampire held in
    containment** stays there, unarmed, no part of the fight, and can't be
    taken out.
  * **An assault or a raid** (user: the defence team is assumed to hold
    it): the staff **shelter in their rooms**, nothing is destroyed, and
    there's **no way out**: no extraction zone, no Evacuate. Held when the
    last wave is beaten; the team down, the base falls and the staff inside
    are lost with it. Held, the staff killed are lost.
  * **The fall of Padova** (catastrophic): the **fusion centre and the
    SIGINT room burn** from the first turn (imminent capture procedures);
    each turn, before the enemy moves, each of the staff runs cover to
    cover for the stairs, up to the roof and onto the helipad (the
    extraction zone), and is out. The Perfecti Sample lies in the
    laboratory, for an operator to carry onto the helipad (it always gets
    out); from the roof the
    way out is to the runway, where the jets take their seats, operators first,
    and wait at an airfield nearby for orders ([story.md](story.md)). It
    is over only when the team is out; those who got out go to the refuge
    and the rest burn with it.

Reinforcements and waves come from **entry points on the map's edges**
(Phoenix Point), placed by the generator on the rim, roads first; blocks
don't author them. A fight whose gameplay isn't built never offers
**Take command**: the team fights it out (`settle`'s `commandable`,
`sim/missions/plays.ts`).

### Blocks by mission

One drawing per block serves every mission; the mission configures it:

* **The vampire layer** (built): coffins, blood fridges and feeding chairs
  (`VAMPIRE_PIECES`, `blocks.ts`) are there only when the block is the
  occupied hideout: the generator stamps every other block without them, so
  a surgery next door is just a surgery. A piece can say otherwise (`layer`:
  hideout only, or always), set with the props tool. The editor's header
  shows the block as the hideout or empty; `scene.html?blocks=…&empty` too.
  The vampire, elder, thrall and patrol nodes are read only for the hideout
  anyway. A dud will stamp its target empty.
* **Nodes say what a block can hold**: prisoner nodes how many hostages
  it can be a rescue for, civilian nodes who is about in a dud or a
  feeding.
* **Targets** stay the missions a block can be the hideout for (raid,
  rescue); a dud uses any block a raid could, a feeding any light or
  dense urban block.

## The generator

* **A unit of 8 tiles.** Blocks are 8 × 8 to 16 × 16; maps 5 units a side
  (nest), 6 (den, haven), or 4 × 7 long (extraction). **Apartments** are a
  unit smaller a side and 4 × 5 long: every building there is storeys to
  clear door to door, and a big map of them was a chore (user).
* **Roads first, as the dividers**: one unit wide, all road (parking, two
  lanes, parking; a country lane is dirt between verges), by rule: one
  across, two parallel, a T, a Z, an L, a cross; a long map one the length
  (straight or a dog-leg), often with a cross street as the choke point.
  Kept only if every unit is within two of a road in a straight line.
* **Every lot fronts a road**: the ground along each road is cut into lots
  1–2 units wide and deep, each taking a block turned to face it; a shallow
  lot that would strand the unit behind it isn't placed. Blocks bring their
  own frontage (pavement, forecourt, hedge and gate).
* **The landing** is an open lot on the edge (a long map's near end); the
  **target** a structure tagged for the mission, at least half the map away
  (or the named landmark). The team comes in by road, where a road leaves
  the map farthest from the target, else at the landing lot.
* **Best of 20**: candidates with ground cut off from the landing are
  thrown out; the rest are scored on **approach by exposure** (a quiet
  route crossing the street once against a fast one along it), cover along
  the route, open runs, high ground near the target, the walk (2–3.5
  turns, 4–6 long), road share and variety. Measured: roads 28–40% of the
  ground, the target across a road from the landing in 61 maps of 64.
* Each block is checked on its own: every floor reachable from its front,
  every flight with ground at both ends. A stairwell is 3 wide (two
  flights and the landing that joins each floor).

## Blocks

* **Floors make the walls**: each tile's floor (and, for a building, its
  exterior and interior wall skins); a wall wherever a walled floor meets
  a different floor. Edges record only the exceptions: door, roller door
  (`garage`), sliding door (`slide`), window, glass, railing, no wall, an
  extra wall. Doors and windows take the skin of the wall they're in.
* Props, multi-tile furniture (`tactical/map/pieces.ts`), flights, lamps,
  signs, canopies, vehicles, parking bays and **nodes** (spawn and route
  points by role).
* **Posts stand on grid corners**, where four tiles meet, so no one walks
  through them: street lamps (on their tile's corner toward the road, the
  head reaching over it), bollards and stop signs, and the corner pieces
  (anchor `corner`: hydrant, mailbox, broken street lamp, basketball hoop,
  washing line; on the tile's front-right corner, T picks which). A
  diagonal step through a post's corner is blocked (`canStep`).
* **The front is south** as drawn: the generator turns every block so its
  south side faces the road, and it is always an entrance; other sides
  ticked as entrances open onto whatever lot is next door.
* **Type** (structure, open; roads are the generator's), **terrains**, **targets** (the
  missions it can be the hideout for).
* **Variants for free**: turning (never mirrored, so signs read), wall
  skins from the block's set, car paint per map, door states.

**The block editor** (`npm run blocks`, `src/editor/`) makes blocks in the
battle view itself, page by page in the order a level is made (the page bar
at the bottom, Shift+1–5): **Block** (name, size, terrains, entrances,
targets, notes, levels), **Blockout** (floors, with walls round them or
none), **Passages** (doors, windows, openings, extra walls, stairs,
columns; floors can't be repainted here), **Dressing** (props, which are
the cover, each marked high, low or none, in a browser filtered as you type
(/); lamps; markings) and **Nodes**. What a click would do is drawn by the
game's own renderer under the pointer, its footprint green or red; why it
can't go there, or what the checks find on that tile, shows under the view
as in a battle. The camera is the battle's (right-drag pans, middle-drag
turns, WASD, Q / E, the wheel steps a level). Left click or drag places,
Shift-drag a rectangle, right click takes away (Shift-right-drag a
rectangle), Alt-click picks up, T turns the piece, vehicle or lamp under the
pointer or the next one. It checks as you work (reachability, stairs, props
in doorways and pieces nobody can get to, windows at a corner or where an
inside wall meets them, anything between a roller door and what drives out
of it, nodes, entrances; the list on the right takes you there) and saves
JSON to `src/data/blocks/` (format: `tactical/map/blocks.ts`). A prop keeps
the floor it was put on. Its menus come from the game's own lists, so new
pieces and roles appear without touching it. On a map the block is also
turned to face its road, its cars take the map's colours, its doors are
left open or shut by chance, and a lamp goes over every outside door.

### Drawing them

How to make a block that passes a common-sense look and plays well (room
sizes, what opens off what, windows, furniture, vehicles, frontage, the
workflow and the checks): [block-design.md](block-design.md). First drafts
can be written in code (`scripts/blocks/`, `npm run draft -- <terrain>`).

**Versions**: a block may be a version of another (`variantOf`): the same
thing laid out another way. A map counts a family as one block and uses
another version the second time.

## Height

No ramps. A **flight** is a piece whose tiles nobody stands on: one step
from foot to head (outdoor 2 × 2, indoor 1 × 2). Raised ground is an upper
level behind a **railing** (half cover, seen over). Still to come: the
switchback flight, and sunk ground (a canal, a railway cutting) as a road
rule.

## What blocks still need to read

The prop kit covers every terrain and the lairs. Missing:

* **Engine**: decals (graffiti, stains, road paint, blood), pitched roofs
  (the look; flat roofs stay walkable), interior skins (wallpaper, tile,
  carpet, lino), lit fronts at night, balcony railings.
* **Props**: office (cubicles, reception, copier, water cooler), hospital
  (curtain rails, vending machine, signs), church (stained glass,
  lychgate), street (traffic lights, road signs, phone box), industrial
  (a crane, a car crusher, the weighbridge).

## Next

1. The bank: editor-drawn blocks beside, then instead of, the code-drawn
   ones; about ten families per terrain, two or three versions each. All
   four terrains done (ten families each; industrial shares two of dense
   urban's).
2. Blocks record more than the generator reads yet: **nodes** (spawns come
   from the target's rooms, vampires in its basement or top storey) and
   **wall sets** (the exterior skin is never swapped).
3. The vampire layer (blocks by mission), then the dud (both done).
4. Entry points for waves; the rescue's waves, evading capture and the
   horde, and defence (done). (Theft is dropped for now: a
   recovery lead stays skill checks.)
5. Open: a choice of insertion points (front or back, roof or street).
