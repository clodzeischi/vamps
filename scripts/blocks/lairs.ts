// The houses' lairs (docs/design/levels.md, Lairs): one 32 × 32 block per house,
// its grounds and all, placed in a corner of a map of its terrain. Agnes's is
// Montségur.
import { Draft, meta as m, type Drafts, type S } from "./kit";
import type { BlockMeta } from "../../src/tactical/map/blocks";

const lairMeta = (
  bloodline: string,
  id: string,
  name: string,
  terrain: BlockMeta["terrains"][number],
  entrances: S[],
  notes: string,
): BlockMeta => ({ ...m(id, name, [terrain], "structure", entrances, ["lair"], notes), bloodline });

/**
 * Ashgrove House: the Patriarch's New England mansion, the Ashgrove Foundation's
 * address. Levels: 0 the crypt, 1 the cellar, 2 the ground floor, 3 upstairs, 4 the roof.
 */
function ashgrove() {
  const a = new Draft(
    lairMeta(
      "ashgrove",
      "lair-ashgrove",
      "Ashgrove House",
      "rural",
      ["s"],
      "House Ashgrove's lair: a stone mansion in its grounds. Ground floor: the entrance hall and its grand stair, the drawing room and dining room either side, the library, the portrait gallery with garden doors, the kitchen with the back door. Upstairs: the landing, three bedrooms, the Patriarch's study, the bathroom. The cellar (stair from the gallery): the wine cellar, the thralls' dormitory, two vaults of coffins, and the stair down to the crypt, Josiah Ashgrove's pillared hall with its side chambers. In the grounds: the drive through the hedge, the carriage house, the formal garden, and the family mausoleum, whose stair goes down to a tunnel into the cellar: the second way to the heart of the house.",
    ),
    32,
    32,
    2,
    3,
    "grass",
  );
  const [CRYPT, CELLAR, G, UP, ROOF] = [0, 1, 2, 3, 4];
  const stone = "stone/stone/stone";
  const W = "wood/stone/plaster",
    H = "stone/stone/plaster",
    K = "tile/stone/plaster";

  // ---- Ground floor: the house x 7..24, y 8..19.
  a.room(G, 13, 14, 18, 19, H) // the entrance hall
    .room(G, 7, 14, 12, 19, W) // the drawing room
    .room(G, 19, 14, 24, 19, W) // the dining room
    .room(G, 7, 8, 12, 13, W) // the library
    .room(G, 13, 8, 18, 13, H) // the portrait gallery
    .room(G, 19, 8, 24, 13, K); // the kitchen
  a.edge(G, "s", "door", [15, 19], [16, 19]) // the front doors
    .edge(G, "n", "door", [15, 8], [16, 8]) // the garden doors
    .edge(G, "n", "door", [22, 8]) // the back door
    .edge(G, "w", "door", [13, 17]) // hall → drawing room
    .edge(G, "e", "door", [18, 17]) // hall → dining room
    .edge(G, "n", "door", [16, 14]) // hall → gallery
    .edge(G, "w", "door", [13, 12]) // gallery → library
    .edge(G, "e", "door", [18, 11]) // gallery → kitchen
    .edge(G, "e", "door", [24, 16]); // dining room → the terrace (a side door)
  a.edge(G, "s", "window", [9, 19], [10, 19], [21, 19], [22, 19])
    .edge(G, "w", "window", [7, 16], [7, 17], [7, 10], [7, 11])
    .edge(G, "e", "window", [24, 10], [24, 11], [24, 18])
    .edge(G, "n", "window", [9, 8], [10, 8], [20, 8]);
  // The grand stair, from the hall up to the landing; the cellar stair, down from the gallery.
  a.flight(G, 13, 15, "n");
  a.flight(CELLAR, 13, 9, "s");
  // The hall.
  a.piece("grandfather_clock", 18, 14, G, "w").piece("suit_of_armour", 18, 19, G, "w");
  a.piece("persian_rug", 15, 16, G, "s");
  // The drawing room: the fire, the chesterfield facing it, the piano in the corner.
  a.piece("fireplace_grand", 7, 15, G, "e").piece("chesterfield", 9, 15, G, "w");
  a.piece("wingback_chair", 10, 18, G, "n").piece("grand_piano", 11, 18, G, "w");
  a.piece("bookcase", 12, 14, G, "s").piece("portrait_gilt", 7, 18, G, "e");
  // The dining room.
  a.piece("dining_long", 20, 16, G, "n").piece("dining_long", 22, 16, G, "n");
  a.piece("fireplace_grand", 21, 14, G, "s").piece("portrait_gilt", 24, 14, G, "w");
  a.piece("grandfather_clock", 19, 19, G, "e");
  // The library.
  for (const x of [8, 9, 10, 11]) a.piece("bookcase", x, 13, G, "n");
  a.piece("bookcase", 7, 8, G, "s").piece("bookcase", 12, 8, G, "s");
  a.piece("wingback_chair", 9, 10, G, "e").piece("billiard_table", 10, 9, G, "s");
  // The portrait gallery.
  a.piece("portrait_gilt", 18, 9, G, "w").piece("portrait_gilt", 18, 13, G, "w");
  a.piece("suit_of_armour", 14, 13, G, "n").piece("suit_of_armour", 17, 13, G, "n");
  a.piece("chesterfield", 15, 10, G, "s");
  // The kitchen: units along the east wall, the island in the middle.
  for (const y of [9, 12, 13]) a.piece("kitchen_counter", 24, y, G, "w");
  a.piece("kitchen_sink", 24, 10, G, "w")
    .piece("kitchen_stove", 24, 11, G, "w")
    .piece("kitchen_fridge", 19, 13, G, "e");
  a.piece("kitchen_island", 21, 11, G, "s");
  a.ceiling(15, 17, G).ceiling(10, 16, G).ceiling(21, 17, G);
  a.ceiling(10, 11, G).ceiling(16, 11, G).ceiling(21, 10, G);
  a.lamp(15, 20, G, "n").lamp(16, 20, G, "n").lamp(22, 7, G, "s");

  // ---- Upstairs: the landing over the hall, the rooms round it.
  a.room(UP, 13, 13, 18, 19, W) // the landing
    .room(UP, 7, 14, 12, 19, W) // the Patriarch's bedroom
    .room(UP, 7, 8, 12, 13, W) // a bedroom
    .room(UP, 19, 14, 24, 19, W) // a bedroom
    .room(UP, 19, 8, 24, 13, W) // the study
    .room(UP, 13, 8, 15, 12, K) // the bathroom
    .room(UP, 16, 8, 18, 12, W); // the dressing room
  a.edge(UP, "w", "door", [13, 17], [13, 13])
    .edge(UP, "e", "door", [18, 17], [18, 13])
    .edge(UP, "n", "door", [14, 13], [17, 13]);
  a.edge(UP, "s", "window", [9, 19], [10, 19], [15, 19], [16, 19], [21, 19], [22, 19])
    .edge(UP, "w", "window", [7, 16], [7, 17], [7, 10], [7, 11])
    .edge(UP, "e", "window", [24, 16], [24, 17], [24, 10], [24, 11])
    .edge(UP, "n", "window", [9, 8], [10, 8], [14, 8], [17, 8], [21, 8], [22, 8]);
  a.piece("four_poster_bed", 8, 14, UP, "s").piece("wardrobe", 12, 14, UP, "s");
  a.piece("fireplace_grand", 7, 18, UP, "e").piece("wingback_chair", 11, 18, UP, "w");
  a.piece("bed_single", 8, 8, UP, "s").piece("wardrobe", 11, 8, UP, "s");
  a.piece("four_poster_bed", 22, 14, UP, "s").piece("wardrobe", 19, 14, UP, "s");
  a.piece("bookcase", 24, 9, UP, "w").piece("bookcase", 24, 12, UP, "w");
  a.piece("chesterfield", 20, 10, UP, "s").piece("portrait_gilt", 19, 13, UP, "e");
  a.piece("bath", 13, 8, UP, "s")
    .piece("basin", 15, 8, UP, "s")
    .piece("toilet_clean", 13, 11, UP, "e");
  a.piece("wardrobe", 16, 8, UP, "s").piece("wardrobe", 18, 8, UP, "s");
  // The landing: a sitting place by the stairs, the family on the walls.
  a.piece("chesterfield", 18, 15, UP, "w").piece("persian_rug", 15, 16, UP, "s");
  a.piece("grandfather_clock", 18, 19, UP, "w").piece("portrait_gilt", 13, 19, UP, "e");
  a.piece("suit_of_armour", 15, 13, UP, "s").piece("portrait_gilt", 16, 13, UP, "s");
  a.ceiling(10, 16, UP).ceiling(15, 17, UP).ceiling(21, 16, UP).ceiling(21, 10, UP);
  a.fl(ROOF, 7, 8, 24, 19, "roof");

  // ---- The cellar.
  a.room(CELLAR, 13, 8, 18, 13, stone) // the passage at the foot of the stair
    .room(CELLAR, 7, 8, 12, 13, stone) // the wine cellar
    .room(CELLAR, 19, 8, 24, 13, stone) // the thralls' dormitory
    .room(CELLAR, 13, 14, 18, 19, stone) // the crypt stair
    .room(CELLAR, 7, 14, 12, 19, stone) // the west vault
    .room(CELLAR, 19, 14, 24, 19, stone); // the east vault
  a.edge(CELLAR, "w", "door", [13, 12])
    .edge(CELLAR, "e", "door", [18, 10])
    .edge(CELLAR, "s", "door", [16, 13])
    .edge(CELLAR, "w", "door", [13, 17])
    .edge(CELLAR, "e", "door", [18, 17]);
  for (const y of [9, 10, 11, 12]) a.piece("wine_wall", 7, y, CELLAR, "e");
  a.piece("wine_wall", 12, 9, CELLAR, "w").piece("wine_wall", 12, 10, CELLAR, "w");
  for (const x of [20, 23]) a.piece("bed_single", x, 8, CELLAR, "s");
  a.piece("bed_single", 20, 12, CELLAR, "n").piece("blood_fridge", 24, 11, CELLAR, "w");
  for (const [x, y] of [
    [8, 15],
    [8, 18],
    [11, 15],
  ] as [number, number][])
    a.piece("coffin_antique", x, y, CELLAR, "s");
  for (const [x, y] of [
    [20, 15],
    [20, 18],
    [23, 15],
  ] as [number, number][])
    a.piece("coffin_antique", x, y, CELLAR, "s");
  a.piece("blood_fridge", 12, 19, CELLAR, "n").piece("candle_stand", 24, 19, CELLAR, "n");
  a.flight(CRYPT, 15, 16, "n");
  a.ceiling(16, 10, CELLAR).ceiling(10, 11, CELLAR).ceiling(21, 10, CELLAR);
  a.ceiling(10, 17, CELLAR).ceiling(21, 17, CELLAR).ceiling(17, 16, CELLAR);
  // The tunnel from the mausoleum's vault into the dormitory.
  a.room(CELLAR, 26, 2, 29, 5, stone)
    .more(CELLAR, 27, 6, 28, 10, stone)
    .more(CELLAR, 25, 9, 26, 10, stone);
  a.edge(CELLAR, "e", "door", [24, 10]);
  a.flight(CELLAR, 28, 3, "n");
  a.piece("coffin_antique", 26, 3, CELLAR, "s");

  // ---- The crypt: Josiah's hall under the house, its side chambers.
  a.room(CRYPT, 9, 12, 22, 19, stone)
    .room(CRYPT, 9, 8, 12, 11, stone)
    .room(CRYPT, 19, 8, 22, 11, stone);
  a.edge(CRYPT, "n", "door", [10, 12], [21, 12]);
  for (const x of [11, 13, 18, 20]) a.ob(CRYPT, "high:pillar", [x, 14], [x, 17]);
  a.piece("altar", 15, 12, CRYPT, "s").piece("coffin_antique", 15, 14, CRYPT, "n");
  a.piece("candle_stand", 14, 12, CRYPT, "s").piece("candle_stand", 17, 12, CRYPT, "s");
  a.piece("grave_tomb", 9, 9, CRYPT, "e").piece("coffin_antique", 11, 8, CRYPT, "s");
  a.piece("grave_tomb", 22, 9, CRYPT, "w").piece("coffin_antique", 19, 8, CRYPT, "s");
  a.ceiling(15, 15, CRYPT).ceiling(10, 9, CRYPT).ceiling(21, 9, CRYPT);

  // ---- The grounds.
  // The mausoleum, in the garden behind the house.
  a.room(G, 26, 2, 29, 5, stone);
  a.edge(G, "s", "door", [27, 5]);
  a.piece("candle_stand", 26, 2, G, "s").piece("grave_tomb", 26, 4, G, "e");
  a.fl(UP, 26, 2, 29, 5, "roof");
  a.ceiling(27, 3, G).lamp(27, 6, G, "n");
  // The carriage house: the car nosed out to the roller door, the drive in front.
  a.room(G, 1, 2, 5, 8, "concrete/stone/plaster");
  a.edge(G, "s", "garage", [2, 8], [3, 8]).edge(G, "e", "door", [5, 4]);
  a.car("suv", 2, 3, G, "y", 1, "concrete");
  a.piece("workbench", 5, 7, G, "w").piece("tool_chest", 1, 8, G, "n");
  a.fl(UP, 1, 2, 5, 8, "roof");
  a.fl(G, 2, 9, 3, 22, "dirt").fl(G, 4, 21, 14, 22, "dirt");
  // The drive: from the gate to the forecourt before the front doors.
  a.fl(G, 15, 23, 16, 31, "dirt").fl(G, 11, 20, 20, 22, "dirt");
  // The formal garden behind the house: hedges with gaps, statues, benches.
  a.row(G, "high:hedge", 2, 9, 22, [13, 14, 15, 16, 17, 18]);
  a.row(G, "high:hedge", 5, 9, 12).row(G, "high:hedge", 5, 19, 22);
  a.piece("sculpture", 15, 4, G, "s").piece("bench", 13, 4, G, "e").piece("bench", 18, 4, G, "w");
  a.piece("sculpture", 10, 3, G, "s").piece("sculpture", 21, 3, G, "s");
  // The lawn in front: trees by a hash, never in lines.
  a.ob(
    G,
    "high:tree",
    [4, 25],
    [8, 27],
    [11, 25],
    [21, 26],
    [25, 24],
    [28, 28],
    [26, 13],
    [29, 18],
    [1, 15],
    [0, 28],
  );
  a.piece("sculpture", 15, 21, G, "s");
  a.piece("bench", 22, 22, G, "s").piece("bench", 9, 22, G, "s");
  // The hedge along the lane, the gate for the drive and a gap for the footpath.
  a.row(G, "high:hedge", 31, 0, 31, [4, 15, 16]);
  a.lamp(14, 30, G).lamp(17, 30, G);

  // ---- Who is where.
  a.node("elder", [17, 15, CRYPT]);
  a.node(
    "vampire",
    [10, 16, CELLAR],
    [11, 17, CELLAR],
    [21, 16, CELLAR],
    [22, 17, CELLAR],
    [10, 10, CRYPT],
    [21, 10, CRYPT],
    [16, 18, CRYPT],
  );
  a.node(
    "thrall",
    [15, 17, G],
    [10, 17, G],
    [21, 18, G],
    [9, 11, G],
    [16, 12, G],
    [21, 9, G],
    [16, 16, UP],
    [10, 11, UP],
    [21, 12, UP],
    [22, 10, CELLAR],
    [21, 11, CELLAR],
    [16, 11, CELLAR],
    [16, 18, CELLAR],
    [27, 8, CELLAR],
  );
  a.node("patrol", [15, 24, G], [6, 20, G], [25, 20, G], [27, 7, G], [15, 6, G], [3, 12, G]);
  a.node("loot", [21, 13, UP], [15, 15, CRYPT]);
  return a.done();
}

/** 2-wide fence pieces along a row (facing `face`), leaving the gaps' tiles open. */
function fenceRow(
  a: Draft,
  z: number,
  kind: string,
  y: number,
  x0: number,
  x1: number,
  gaps: number[],
  face: S = "n",
) {
  for (let x = x0; x + 1 <= x1; x += 2)
    if (!gaps.includes(x) && !gaps.includes(x + 1)) a.piece(kind, x, y, z, face);
}

/**
 * Jade Court Holdings: the Chancellor's glass tower on its plaza. Levels: 0 the
 * car park and the feeding room, 1 the lobby, 2–3 open-plan offices, 4 the
 * executive floor (the Chancellor's suite: the elder is up here), 5 the roof.
 */
function jade() {
  const a = new Draft(
    lairMeta(
      "jade",
      "lair-jade",
      "Jade Court Holdings",
      "dense",
      ["s", "n"],
      "The Jade Court's lair: a four-storey glass tower on a plaza. A stairwell at each back corner, every floor. Ground: the lobby (reception, a sculpture), the security office and the café either side, the back corridor, the mail room with the door to the service yard, toilets, the staff kitchen. Two floors of open-plan desks, each with a meeting room and a server room. The executive floor: the Chancellor's suite (he sleeps in a coffin pod there), the boardroom, the secretary, a vault of coffin pods, the blood store, the wine room. Below: the car park and the feeding room. The fight climbs to the elder.",
    ),
    32,
    32,
    1,
    5,
    "pavement",
  );
  const [B, G, EX, ROOF] = [0, 1, 4, 5];
  const C = "concrete/concrete/concrete",
    Cc = "concrete/concrete/plaster",
    I = "indoor/concrete/plaster",
    T = "tile/concrete/plaster",
    S = "stone/concrete/plaster",
    W = "wood/concrete/plaster";
  // The stairwells, every floor from the car park to the executive floor.
  for (let z = B; z <= EX; z++) {
    a.room(z, 6, 6, 8, 9, Cc).room(z, 23, 6, 25, 9, Cc);
    a.edge(z, "s", "door", [7, 9], [24, 9]);
    a.ceiling(8, 8, z).ceiling(25, 8, z);
  }
  a.stairwell(6, 6, B, EX).stairwell(23, 6, B, EX);
  /** A floor's skeleton: the corridor across the back, the three rooms behind it. */
  const back = (z: number, f: string, rooms: [string, string, string]) => {
    a.room(z, 6, 10, 25, 12, f);
    a.room(z, 9, 6, 15, 9, rooms[0])
      .room(z, 16, 6, 18, 9, rooms[1])
      .room(z, 19, 6, 22, 9, rooms[2]);
    a.edge(z, "s", "door", [12, 9], [17, 9], [20, 9]);
    a.edge(z, "w", "window", [6, 11]).edge(z, "e", "window", [25, 11]);
    a.ceiling(10, 11, z).ceiling(21, 11, z).ceiling(12, 7, z).ceiling(20, 7, z);
  };

  // ---- The car park and the feeding room.
  a.room(B, 6, 10, 25, 21, C).room(B, 9, 6, 15, 9, C).room(B, 16, 6, 22, 9, C);
  a.edge(B, "s", "door", [12, 9], [19, 9]);
  for (const x of [10, 14, 18, 22]) a.ob(B, "high:pillar", [x, 14], [x, 18]);
  a.car("car", 7, 19, B, "x", 1, "concrete").car("suv", 15, 20, B, "x", -1, "concrete");
  a.car("car", 20, 11, B, "x", 1, "concrete");
  a.piece("generator", 9, 6, B, "s").piece("basement_boiler", 14, 6, B, "s");
  a.piece("feeding_chair", 17, 6, B, "s").piece("feeding_chair", 20, 6, B, "s");
  a.piece("blood_fridge", 22, 6, B, "s").piece("blood_fridge", 16, 9, B, "e");
  a.ceiling(10, 12, B).ceiling(16, 16, B).ceiling(22, 20, B).ceiling(12, 7, B).ceiling(19, 7, B);

  // ---- The lobby floor.
  back(G, T, [Cc, T, T]);
  a.room(G, 9, 13, 22, 21, S).room(G, 6, 13, 8, 21, Cc).room(G, 23, 13, 25, 21, T);
  a.edge(G, "n", "door", [15, 13], [16, 13])
    .edge(G, "e", "door", [8, 16])
    .edge(G, "w", "door", [23, 16]);
  a.edge(G, "n", "door", [12, 6]); // the mail room's door to the service yard
  a.edge(G, "s", "slide", [15, 21], [16, 21]);
  a.edge(
    G,
    "s",
    "glass",
    [10, 21],
    [11, 21],
    [12, 21],
    [13, 21],
    [14, 21],
    [17, 21],
    [18, 21],
    [19, 21],
    [20, 21],
    [21, 21],
  );
  a.edge(G, "s", "window", [7, 21], [24, 21]).edge(G, "w", "window", [6, 15], [6, 18]);
  a.edge(G, "e", "window", [25, 15], [25, 18]).edge(G, "n", "window", [10, 6], [21, 6]);
  a.piece("desk_set_computer", 15, 14, G, "s")
    .piece("desk_set_computer", 16, 14, G, "s")
    .piece("sculpture", 19, 18, G, "w");
  a.piece("waiting_chairs", 10, 20, G, "n").piece("waiting_chairs", 20, 20, G, "n");
  a.piece("desk_set_computer", 7, 15, G, "e").piece("filing_cabinet", 6, 19, G, "e");
  a.piece("coffee_counter", 25, 14, G, "w").piece("cafe_table", 24, 19, G, "w");
  a.piece("pallet_boxes", 9, 8, G, "e").piece("filing_cabinet", 14, 6, G, "s");
  a.piece("toilet_clean", 16, 6, G, "s").piece("basin", 18, 6, G, "s");
  a.piece("kitchen_counter", 19, 6, G, "s").piece("kitchen_counter", 20, 6, G, "s");
  a.piece("kitchen_sink", 21, 6, G, "s").piece("kitchen_fridge", 22, 6, G, "s");
  a.ceiling(12, 16, G).ceiling(19, 16, G).ceiling(15, 19, G).ceiling(7, 17, G).ceiling(24, 17, G);

  // ---- Two open-plan floors.
  for (const z of [2, 3]) {
    back(z, I, [I, T, Cc]);
    a.room(z, 6, 13, 25, 21, I);
    a.edge(z, "n", "door", [10, 13], [21, 13]);
    a.edge(
      z,
      "s",
      "glass",
      ...Array.from({ length: 18 }, (_, k) => [7 + k, 21] as [number, number]),
    );
    a.edge(z, "w", "window", [6, 15], [6, 18]).edge(z, "e", "window", [25, 15], [25, 18]);
    a.edge(z, "n", "window", [11, 6], [13, 6]);
    for (const x of [8, 9, 10, 11, 14, 15, 16, 17, 20, 21, 22, 23]) {
      a.piece("desk_set_computer", x, 15, z, "n").piece(
        x % 3 ? "desk_set_computer" : "desk_set_papers",
        x,
        16,
        z,
        "s",
      );
      a.piece(x % 2 ? "desk_set_computer" : "desk_set_papers", x, 19, z, "n").piece(
        "desk_set_computer",
        x,
        20,
        z,
        "s",
      );
    }
    a.piece("filing_cabinet", 6, 13, z, "s").piece("filing_cabinet", 25, 13, z, "s");
    a.piece("dining_glass", 10, 7, z, "s").piece("media_wall", 13, 6, z, "s");
    a.piece("toilet_clean", 16, 6, z, "s").piece("basin", 18, 6, z, "s");
    a.piece("server_row", 19, 7, z, "e").piece("server_row", 22, 7, z, "w");
    a.ceiling(9, 17, z).ceiling(15, 17, z).ceiling(22, 17, z);
  }

  // ---- The executive floor.
  back(EX, W, [Cc, T, W]);
  a.room(EX, 6, 13, 8, 21, W).room(EX, 9, 13, 16, 21, W).room(EX, 17, 13, 25, 21, W);
  a.edge(EX, "n", "door", [7, 13], [12, 13], [21, 13]).edge(EX, "e", "door", [16, 17]);
  a.edge(
    EX,
    "s",
    "glass",
    [7, 21],
    [10, 21],
    [11, 21],
    [12, 21],
    [13, 21],
    [14, 21],
    [15, 21],
    [18, 21],
    [19, 21],
    [20, 21],
    [21, 21],
    [22, 21],
    [23, 21],
    [24, 21],
  );
  a.edge(EX, "w", "window", [6, 15], [6, 18]).edge(EX, "e", "window", [25, 15], [25, 18]);
  // The boardroom: the long glass table, the art.
  a.piece("dining_glass", 11, 16, EX, "n").piece("dining_glass", 13, 16, EX, "n");
  a.piece("art_canvas", 9, 19, EX, "e").piece("sculpture", 16, 20, EX, "w");
  // The Chancellor's suite.
  a.piece("coffin_modern", 23, 14, EX, "s").piece("sofa_modern", 19, 17, EX, "s");
  a.piece("media_wall", 19, 20, EX, "n").piece("lounge_chair", 22, 18, EX, "w");
  a.piece("wine_wall", 25, 18, EX, "w").piece("art_canvas", 17, 14, EX, "e");
  a.piece("desk_set_computer", 7, 16, EX, "e").piece("filing_cabinet", 6, 19, EX, "e");
  // The vault, the blood store, the wine room.
  a.piece("coffin_modern", 9, 6, EX, "s")
    .piece("coffin_modern", 13, 6, EX, "s")
    .piece("coffin_modern", 14, 8, EX, "n");
  a.piece("blood_fridge", 16, 6, EX, "s").piece("blood_fridge", 18, 6, EX, "s");
  a.piece("wine_wall", 19, 6, EX, "s").piece("wine_wall", 22, 6, EX, "s");
  a.ceiling(12, 17, EX).ceiling(21, 17, EX).ceiling(7, 17, EX);
  a.fl(ROOF, 6, 6, 25, 21, "roof");

  // ---- Outside: the plaza in front, the service yard and its drive behind.
  a.fl(G, 0, 0, 31, 5, "tarmac").fl(G, 27, 6, 30, 30, "tarmac");
  a.car("truck", 10, 1, G, "x", -1, "tarmac");
  a.piece("dumpster_overflow", 17, 0, G, "s").piece("wheelie_bins", 19, 0, G, "s");
  a.piece("wheelie_bins", 1, 10, G, "e").piece("dumpster_overflow", 1, 14, G, "e");
  a.ob(G, "high:tree", [3, 24], [9, 27], [22, 27], [28, 3], [3, 4]);
  a.piece("bench", 6, 25, G, "s").piece("bench", 25, 25, G, "s").piece("sculpture", 12, 25, G, "s");
  a.piece("bench", 19, 28, G, "n").piece("bus_shelter", 2, 29, G, "n");
  a.lamp(15, 22, G, "n").lamp(16, 22, G, "n").lamp(12, 5, G, "s");
  a.lamp(5, 26, G).lamp(26, 26, G).lamp(26, 2, G);

  // ---- Who is where.
  a.node("elder", [21, 16, EX]);
  a.node(
    "vampire",
    [11, 7, EX],
    [12, 7, EX],
    [19, 15, EX],
    [10, 14, EX],
    [18, 8, B],
    [21, 8, B],
    [21, 8, 3],
  );
  a.node(
    "thrall",
    [12, 18, G],
    [19, 15, G],
    [7, 18, G],
    [24, 16, G],
    [10, 11, G],
    [12, 17, 2],
    [19, 14, 2],
    [24, 20, 2],
    [15, 11, 2],
    [7, 18, 3],
    [18, 17, 3],
    [13, 21, 3],
    [7, 11, EX],
    [14, 11, EX],
    [7, 14, EX],
    [12, 16, B],
    [20, 16, B],
  );
  a.node("patrol", [8, 25, G], [24, 25, G], [28, 10, G], [3, 10, G], [15, 3, G]);
  a.node("loot", [22, 8, EX], [17, 8, EX]);
  return a.done();
}

/**
 * The Taoudenni Salt Company: the Sahel Brood's depot. Levels: 0 the Salt
 * Queen's hall cut under the shed, 1 the yard, 2 the office's upper floor, 3 roofs.
 */
function sahel() {
  const a = new Draft(
    lairMeta(
      "sahel",
      "lair-sahel",
      "Taoudenni Salt Company",
      "industrial",
      ["s"],
      "The Sahel Brood's lair: a fenced salt depot. The salt shed (racking, sacks, the forklift) with its office in the back corner, where a stair goes down to the Salt Queen's hall cut under the shed, pillared, with her guard's chamber beside it. A tunnel from the hall comes up in the pump house across the yard: the second way in. In the yard: the bulk tank, containers, lorries, drums; the two-storey office by the gate (reception and the manager below, the thralls' dormitory and the overseer above).",
    ),
    32,
    32,
    1,
    3,
    "tarmac",
  );
  const [H, G, UP, ROOF] = [0, 1, 2, 3];
  const shed = "concrete/metal/metal",
    off = "concrete/brick/plaster",
    rock = "stone/stone/stone";
  // ---- The salt shed, its office in the back corner.
  a.room(G, 2, 3, 17, 16, shed).room(G, 2, 3, 5, 6, "concrete/metal/plaster");
  a.edge(G, "s", "garage", [5, 16], [6, 16], [12, 16], [13, 16]).edge(G, "e", "door", [17, 9]);
  a.edge(G, "e", "door", [5, 5]).edge(G, "n", "window", [4, 3]);
  for (const x of [8, 9, 10, 14, 15, 16]) {
    a.piece("pallet_racking_mixed", x, 4, G, "s");
    a.piece("pallet_racking", x, 9, G, "n").piece("pallet_racking", x, 10, G, "s");
  }
  a.piece("pallet_sacks", 3, 10, G, "e")
    .piece("pallet_sacks", 3, 12, G, "e")
    .piece("pallet_sacks", 2, 14, G, "e");
  a.piece("forklift", 9, 13, G, "e")
    .piece("pallet_sacks", 16, 13, G, "w")
    .piece("pallet_boxes", 16, 6, G, "w");
  a.piece("desk_set_papers", 5, 3, G, "w").piece("filing_cabinet", 2, 6, G, "n");
  a.flight(H, 3, 4, "s");
  a.ceiling(10, 7, G).ceiling(10, 12, G).ceiling(4, 4, G).lamp(9, 17, G, "n");
  a.fl(UP, 2, 3, 17, 16, "roof");

  // ---- The Salt Queen's hall, her guard's chamber, the tunnel to the pump house.
  a.room(H, 2, 2, 13, 12, rock).room(H, 14, 2, 17, 6, rock);
  a.edge(H, "w", "door", [14, 4]).edge(H, "e", "door", [13, 8]);
  a.room(H, 26, 2, 29, 6, rock).more(H, 26, 7, 27, 7, rock).more(H, 14, 8, 27, 9, rock);
  for (const [x, y] of [
    [6, 5],
    [10, 5],
    [6, 9],
    [10, 9],
  ] as [number, number][])
    a.ob(H, "high:pillar", [x, y]);
  a.piece("wingback_chair", 8, 11, H, "n")
    .piece("pallet_sacks", 4, 4, H, "s")
    .piece("pallet_sacks", 8, 4, H, "s")
    .piece("pallet_sacks", 12, 6, H, "w")
    .piece("pallet_sacks", 4, 10, H, "e")
    .piece("candle_stand", 6, 11, H, "n")
    .piece("candle_stand", 9, 11, H, "n");
  a.piece("coffin_antique", 11, 11, H, "n")
    .piece("pallet_sacks", 2, 11, H, "e")
    .piece("pallet_sacks", 13, 2, H, "w");
  a.piece("coffin_antique", 14, 2, H, "s").piece("coffin_antique", 16, 6, H, "n");
  a.piece("blood_fridge", 2, 7, H, "e");
  a.ceiling(8, 7, H).ceiling(16, 4, H).ceiling(20, 8, H).ceiling(27, 4, H);

  // ---- The pump house over the tunnel's stair.
  a.room(G, 26, 2, 29, 6, off);
  a.edge(G, "s", "door", [27, 6]);
  a.flight(H, 28, 3, "s");
  a.piece("pipe_manifold", 26, 2, G, "s").piece("control_panel", 29, 6, G, "n");
  a.ceiling(27, 4, G).lamp(27, 7, G, "n");
  a.fl(UP, 26, 2, 29, 6, "roof");

  // ---- The office by the gate: two storeys.
  a.room(G, 20, 18, 29, 20, off).room(G, 20, 21, 24, 25, off).room(G, 25, 21, 29, 25, off);
  a.edge(G, "s", "door", [22, 25]).edge(G, "n", "door", [22, 21], [27, 21], [24, 18]);
  a.edge(G, "s", "window", [21, 25], [23, 25], [26, 25], [28, 25])
    .edge(G, "w", "window", [20, 23])
    .edge(G, "e", "window", [29, 23]);
  a.flight(G, 21, 19, "e");
  a.piece("desk_set_papers", 21, 22, G, "s").piece("waiting_chairs", 23, 24, G, "n");
  a.piece("desk_set_computer", 27, 23, G, "s").piece("filing_cabinet", 29, 21, G, "w");
  a.room(UP, 20, 18, 29, 20, off).room(UP, 20, 21, 24, 25, off).room(UP, 25, 21, 29, 25, off);
  a.edge(UP, "n", "door", [22, 21], [27, 21]);
  a.edge(UP, "s", "window", [21, 25], [23, 25], [26, 25], [28, 25])
    .edge(UP, "w", "window", [20, 23])
    .edge(UP, "e", "window", [29, 23]);
  a.piece("bed_single", 20, 21, UP, "s").piece("bed_single", 24, 21, UP, "s");
  a.piece("bed_single", 20, 24, UP, "n").piece("bed_single", 24, 24, UP, "n");
  a.piece("bed_single", 29, 22, UP, "s")
    .piece("wardrobe", 25, 25, UP, "n")
    .piece("desk_set_papers", 25, 22, UP, "e");
  a.ceiling(22, 23, G)
    .ceiling(27, 23, G)
    .ceiling(26, 19, G)
    .ceiling(22, 23, UP)
    .ceiling(27, 23, UP);
  a.lamp(22, 26, G, "n");
  a.fl(ROOF, 20, 18, 29, 25, "roof");

  // ---- The yard: tanks, containers, lorries, drums along the edges; the fence and its gate.
  a.piece("bulk_tank", 20, 2, G, "s").piece("storage_tank", 24, 3, G, "s");
  a.piece("shipping_container", 20, 10, G, "s").piece("container_open", 25, 10, G, "s");
  a.car("truck", 3, 21, G, "x", 1, "tarmac").car("truck", 9, 25, G, "x", -1, "tarmac");
  a.piece("ibc_tank", 30, 14, G, "w")
    .piece("chemical_drums", 30, 16, G, "w")
    .piece("ibc_tank", 30, 26, G, "w");
  a.piece("pallet_sacks", 14, 20, G, "s")
    .piece("pallet_sacks", 15, 20, G, "s")
    .piece("skip", 2, 18, G, "s");
  a.piece("guard_booth", 18, 29, G, "w").piece("gas_cylinders", 19, 7, G, "w");
  fenceRow(a, G, "chainlink_barbed", 31, 0, 31, [14, 15, 16, 17]);
  a.lamp(13, 28, G).lamp(19, 13, G).lamp(1, 20, G).lamp(25, 14, G);

  // ---- Who is where.
  a.node("elder", [8, 10, H]);
  a.node("vampire", [15, 3, H], [16, 5, H], [4, 8, H], [11, 3, H], [27, 4, H], [12, 9, H]);
  a.node(
    "thrall",
    [7, 7, G],
    [4, 12, G],
    [15, 14, G],
    [10, 15, G],
    [4, 5, G],
    [23, 22, G],
    [26, 22, G],
    [25, 19, G],
    [22, 23, UP],
    [27, 23, UP],
    [26, 19, UP],
    [27, 3, G],
    [20, 8, H],
  );
  a.node("patrol", [16, 29, G], [2, 24, G], [30, 12, G], [18, 8, G], [24, 14, G], [10, 20, G]);
  a.node("loot", [12, 10, H], [28, 24, UP]);
  return a.done();
}

/**
 * Hacienda Potosí: the Huaca Line's colonial house round its courtyard, over old
 * silver workings. Levels: 0 the Silver Widow's hall, 1 the mine, 2 the house, 3 its roofs.
 */
function huaca() {
  const a = new Draft(
    lairMeta(
      "huaca",
      "lair-huaca",
      "Hacienda Potosí",
      "rural",
      ["s"],
      "The Huaca Line's lair: a colonial hacienda round a courtyard (a well, columns, two trees). In by the gate passage on the south range, between the sala and the dining room; the kitchen and store on the west range, two bedrooms on the east; on the north the chapel, the sacristy, the patrón's study and the Widow's chamber. From the sacristy a stair goes down into the old silver workings (drifts and stopes, timber and rubble), and from the far stope down again to the Silver Widow's hall: pillars, her three coffins (buried three times), her guard's chambers. The mine head in the grounds is the second way into the mine.",
    ),
    32,
    32,
    2,
    2,
    "dirt",
  );
  const [HALL, MINE, G, ROOF] = [0, 1, 2, 3];
  const P = "tile/plaster/plaster",
    Sx = "stone/plaster/plaster",
    Wd = "wood/plaster/plaster",
    rock = "dirt/rock/rock",
    stone = "stone/stone/stone";
  // ---- The house round its courtyard.
  a.room(G, 5, 20, 13, 24, P).room(G, 14, 20, 17, 24, Sx).room(G, 18, 20, 26, 24, P); // sala, gate passage, dining
  a.room(G, 5, 11, 9, 15, P).room(G, 5, 16, 9, 19, Sx); // kitchen, store
  a.room(G, 22, 11, 26, 15, Wd).room(G, 22, 16, 26, 19, Wd); // bedrooms
  a.room(G, 10, 6, 19, 10, Sx)
    .room(G, 20, 6, 22, 10, Sx)
    .room(G, 23, 6, 26, 10, Wd)
    .room(G, 5, 6, 9, 10, Wd); // chapel, sacristy, study, the Widow's chamber
  a.fl(G, 10, 11, 21, 19, "stone"); // the courtyard
  a.edge(G, "s", "door", [15, 24], [16, 24]).edge(G, "n", "door", [15, 20], [16, 20]);
  a.edge(G, "w", "door", [14, 22]).edge(G, "e", "door", [17, 22]);
  a.edge(G, "n", "door", [11, 20], [20, 20]);
  a.edge(G, "e", "door", [9, 13], [9, 17]).edge(G, "w", "door", [22, 13], [22, 17]);
  a.edge(G, "s", "door", [14, 10], [15, 10], [21, 10]);
  a.edge(G, "w", "door", [20, 8], [23, 8]).edge(G, "e", "door", [9, 8]);
  a.edge(G, "w", "door", [5, 13]).edge(G, "n", "door", [25, 6]);
  a.edge(G, "s", "window", [7, 24], [10, 24], [20, 24], [24, 24]);
  a.edge(G, "w", "window", [5, 12], [5, 17], [5, 8]).edge(
    G,
    "e",
    "window",
    [26, 13],
    [26, 17],
    [26, 8],
  );
  a.edge(G, "n", "window", [12, 6], [17, 6], [7, 6]);
  // The sala, the dining room.
  a.piece("fireplace_grand", 5, 22, G, "e")
    .piece("wingback_chair", 7, 21, G, "s")
    .piece("wingback_chair", 7, 23, G, "n");
  a.piece("portrait_gilt", 13, 21, G, "w").piece("bookcase", 9, 20, G, "s");
  a.piece("dining_long", 21, 22, G, "n").piece("dining_long", 23, 22, G, "n");
  a.piece("candle_stand", 26, 21, G, "w").piece("grandfather_clock", 18, 24, G, "n");
  // The kitchen and store.
  a.piece("kitchen_sink", 5, 12, G, "e")
    .piece("kitchen_stove", 5, 14, G, "e")
    .piece("kitchen_counter", 5, 15, G, "e");
  a.piece("pallet_sacks", 5, 16, G, "e")
    .piece("woodpile", 8, 19, G, "n")
    .piece("pallet_sacks", 5, 19, G, "e");
  // The bedrooms.
  a.piece("bed_single", 25, 11, G, "s").piece("wardrobe", 23, 11, G, "s");
  a.piece("bed_single", 25, 18, G, "n").piece("wardrobe", 23, 19, G, "n");
  // The chapel, the sacristy (the stair down to the mine), the study, the Widow's chamber.
  a.piece("altar", 14, 6, G, "s")
    .piece("candle_stand", 13, 6, G, "s")
    .piece("candle_stand", 16, 6, G, "s");
  a.piece("pew", 11, 8, G, "n").piece("pew", 16, 8, G, "n");
  a.flight(MINE, 21, 7, "s");
  a.piece("wardrobe", 22, 6, G, "s");
  a.piece("bookcase", 26, 7, G, "w").piece("desk_set_papers", 24, 7, G, "s");
  a.piece("four_poster_bed", 5, 6, G, "s")
    .piece("portrait_gilt", 9, 6, G, "s")
    .piece("wardrobe", 8, 10, G, "n");
  // The courtyard: the well, the columns of its gallery, two trees.
  a.piece("well", 15, 15, G, "s");
  a.ob(G, "high:pillar", [11, 12], [20, 12], [11, 18], [20, 18]);
  a.ob(G, "high:tree", [13, 13], [18, 17]);
  a.piece("bench", 12, 16, G, "e").piece("bench", 19, 14, G, "w");
  a.ceiling(9, 22, G).ceiling(22, 22, G).ceiling(15, 22, G).ceiling(7, 13, G).ceiling(7, 17, G);
  a.ceiling(24, 13, G)
    .ceiling(24, 17, G)
    .ceiling(14, 8, G)
    .ceiling(21, 8, G)
    .ceiling(24, 9, G)
    .ceiling(7, 8, G);
  a.lamp(15, 25, G, "n").lamp(16, 25, G, "n");
  a.fl(ROOF, 5, 6, 26, 24, "roof").fl(ROOF, 10, 11, 21, 19, "");

  // ---- The mine: the landing under the sacristy, the drifts, the stopes.
  a.room(MINE, 19, 5, 23, 9, rock) // the landing
    .more(MINE, 8, 7, 18, 8, rock) // the drift west
    .more(MINE, 5, 4, 9, 10, rock) // the west stope
    .more(MINE, 6, 11, 7, 20, rock) // the drift south
    .more(MINE, 5, 21, 12, 26, rock) // the deep stope, the stair down
    .more(MINE, 24, 6, 28, 7, rock) // the drift east
    .more(MINE, 27, 1, 30, 5, rock); // under the mine head
  a.flight(HALL, 9, 23, "e");
  a.flight(MINE, 28, 2, "s");
  a.piece("timber_stack", 5, 4, MINE, "s")
    .piece("rubble_pile", 9, 4, MINE, "s")
    .piece("tool_rack", 5, 9, MINE, "e");
  a.piece("wheelbarrow", 8, 10, MINE, "n")
    .piece("timber_stack", 5, 25, MINE, "e")
    .piece("rubble_pile", 12, 26, MINE, "n");
  a.piece("candle_stand", 19, 5, MINE, "s")
    .piece("candle_stand", 23, 9, MINE, "n")
    .piece("rubble_pile", 30, 1, MINE, "w");
  a.ceiling(21, 6, MINE)
    .ceiling(7, 6, MINE)
    .ceiling(8, 23, MINE)
    .ceiling(13, 7, MINE)
    .ceiling(29, 3, MINE);

  // ---- The Silver Widow's hall, her guard's chambers.
  a.room(HALL, 8, 16, 25, 27, stone)
    .room(HALL, 12, 11, 16, 15, stone)
    .room(HALL, 19, 11, 23, 15, stone);
  a.edge(HALL, "s", "door", [14, 15], [21, 15]);
  for (const x of [12, 16, 20]) a.ob(HALL, "high:pillar", [x, 18], [x, 25]);
  a.piece("coffin_antique", 22, 17, HALL, "s")
    .piece("coffin_antique", 22, 26, HALL, "n")
    .piece("coffin_antique", 24, 20, HALL, "w");
  a.piece("candle_stand", 25, 18, HALL, "w").piece("candle_stand", 25, 24, HALL, "w");
  a.piece("coffin_antique", 12, 11, HALL, "s")
    .piece("coffin_antique", 19, 11, HALL, "s")
    .piece("blood_fridge", 16, 13, HALL, "w");
  a.ob(
    HALL,
    "low:crate",
    [10, 19],
    [11, 19],
    [14, 21],
    [14, 22],
    [18, 19],
    [18, 24],
    [10, 24],
    [22, 22],
  );
  a.ceiling(16, 21, HALL).ceiling(22, 21, HALL).ceiling(14, 13, HALL).ceiling(21, 13, HALL);

  // ---- The grounds: the mine head, the track, a corral, the fence along the road.
  a.room(G, 27, 1, 30, 5, "dirt/wood/wood");
  a.edge(G, "s", "door", [29, 5]);
  a.piece("tool_rack", 27, 1, G, "s").ceiling(28, 3, G);
  a.fl(ROOF, 27, 1, 30, 5, "roof");
  a.fl(G, 15, 25, 16, 31, "stone");
  a.piece("hay_wagon", 2, 27, G, "e")
    .piece("hay_stack", 1, 24, G, "e")
    .piece("water_trough", 28, 27, G, "w");
  a.piece("well", 2, 3, G, "s").piece("woodpile", 4, 26, G, "n");
  a.ob(G, "high:tree", [2, 14], [29, 11], [9, 28], [22, 28], [12, 2], [29, 21]);
  fenceRow(a, G, "rail_fence", 31, 0, 31, [14, 15, 16, 17]);
  a.lamp(14, 30, G).lamp(17, 30, G);

  // ---- Who is where.
  a.node("elder", [23, 21, HALL]);
  a.node(
    "vampire",
    [14, 13, HALL],
    [21, 13, HALL],
    [20, 12, HALL],
    [13, 12, HALL],
    [18, 22, HALL],
    [10, 26, HALL],
  );
  a.node(
    "thrall",
    [15, 22, G],
    [16, 22, G],
    [9, 22, G],
    [25, 23, G],
    [7, 13, G],
    [7, 18, G],
    [24, 13, G],
    [24, 17, G],
    [15, 9, G],
    [25, 9, G],
    [19, 8, MINE],
    [7, 24, MINE],
    [6, 6, MINE],
    [14, 7, MINE],
    [12, 22, HALL],
  );
  a.node("patrol", [15, 28, G], [3, 20, G], [29, 12, G], [15, 3, G], [12, 15, G]);
  a.node("loot", [24, 8, G], [16, 21, HALL]);
  return a.done();
}

/**
 * Vos Pearling Station: the Nullarbor Kin's camp on the cliffs, over the limestone
 * caves. Levels: 0 the caves (the Wreck-Lord's hall), 1 the station, 2 its roofs.
 * (The jetty and the sea wait for water on the map.)
 */
function nullarbor() {
  const a = new Draft(
    lairMeta(
      "nullarbor",
      "lair-nullarbor",
      "Vos Pearling Station",
      "rural",
      ["s"],
      "The Nullarbor Kin's lair: a pearling station on the Nullarbor cliffs. The master's house with its verandah (front room, office, kitchen, bedroom), the shell shed (sorting benches, bags of shell, the roller door) with a back store where a stair goes down into the limestone caves, the divers' bunkhouse and washroom, the water tank, the windmill, the generator. Below: the caves, and in the great cave the Wreck-Lord's hall, dressed with what came off the VOC wreck (timbers, chests); a passage to a sinkhole in the scrub behind the station, the second way down.",
    ),
    32,
    32,
    1,
    2,
    "dirt",
  );
  const [CAVE, G, ROOF] = [0, 1, 2];
  const W2 = "wood/metal/plaster",
    K2 = "tile/metal/plaster",
    shed = "concrete/metal/metal",
    rock = "rock/rock/rock";
  // ---- The master's house and its verandah.
  a.room(G, 3, 22, 7, 26, W2)
    .room(G, 8, 22, 12, 26, W2)
    .room(G, 3, 19, 7, 21, K2)
    .room(G, 8, 19, 12, 21, W2);
  a.fl(G, 3, 27, 12, 27, "wood");
  a.edge(G, "s", "door", [5, 26], [10, 26]).edge(G, "n", "door", [5, 22], [10, 22], [4, 19]);
  a.edge(G, "s", "window", [4, 26], [6, 26], [9, 26], [11, 26]).edge(
    G,
    "w",
    "window",
    [3, 24],
    [3, 20],
  );
  a.edge(G, "e", "window", [12, 24], [12, 20]).edge(G, "n", "window", [10, 19]);
  a.piece("bookcase", 3, 22, G, "e")
    .piece("lounge_chair", 6, 24, G, "w")
    .piece("rocking_chair", 4, 27, G, "s");
  a.piece("desk_set_papers", 12, 23, G, "w").piece("filing_cabinet", 8, 25, G, "e");
  a.piece("kitchen_sink", 3, 20, G, "e")
    .piece("kitchen_stove", 3, 21, G, "e")
    .piece("kitchen_fridge", 7, 19, G, "s");
  a.piece("bed_single", 9, 19, G, "s").piece("wardrobe", 12, 19, G, "w");
  a.ceiling(5, 24, G).ceiling(10, 24, G).ceiling(5, 20, G).ceiling(10, 20, G).lamp(5, 27, G, "n");
  a.fl(ROOF, 3, 19, 12, 26, "roof");

  // ---- The shell shed and its back store (the stair down).
  a.room(G, 16, 15, 29, 27, shed).room(G, 25, 15, 29, 18, "concrete/metal/plaster");
  a.edge(G, "s", "garage", [21, 27], [22, 27])
    .edge(G, "s", "door", [26, 27])
    .edge(G, "w", "door", [16, 21]);
  a.edge(G, "s", "door", [26, 18])
    .edge(G, "w", "window", [16, 18], [16, 24])
    .edge(G, "e", "window", [29, 22]);
  for (const x of [17, 18, 19, 20])
    a.piece("workbench", x, 17, G, "s").piece("workbench", x, 20, G, "n");
  a.piece("pallet_boxes", 17, 25, G, "n")
    .piece("pallet_boxes", 18, 25, G, "n")
    .piece("pallet_sacks", 28, 24, G, "w");
  a.piece("tool_rack", 16, 15, G, "s").piece("tool_chest", 29, 20, G, "w");
  a.flight(CAVE, 27, 16, "s");
  a.piece("pallet_boxes", 25, 15, G, "s").piece("shelf_wall", 29, 15, G, "w");
  a.ceiling(20, 18, G).ceiling(24, 23, G).ceiling(26, 16, G).lamp(21, 28, G, "n");
  a.fl(ROOF, 16, 15, 29, 27, "roof");

  // ---- The divers' bunkhouse and washroom.
  a.room(G, 3, 5, 12, 12, W2).room(G, 10, 5, 12, 7, K2);
  a.edge(G, "s", "door", [6, 12])
    .edge(G, "w", "door", [10, 6])
    .edge(G, "w", "window", [3, 7], [3, 9])
    .edge(G, "e", "window", [12, 10]);
  for (const y of [6, 8, 10]) a.piece("bed_single", 3, y, G, "e");
  a.piece("bed_single", 8, 9, G, "w").piece("bed_single", 8, 11, G, "w");
  a.piece("shower", 11, 5, G, "s")
    .piece("basin", 10, 5, G, "s")
    .piece("toilet_grimy", 12, 7, G, "w");
  a.ceiling(6, 8, G).ceiling(11, 6, G).lamp(6, 13, G, "n");
  a.fl(ROOF, 3, 5, 12, 12, "roof");

  // ---- The sinkhole in the scrub, fenced; its stair down.
  a.fl(G, 22, 4, 25, 7, "rock");
  a.flight(CAVE, 23, 5, "s");
  fenceRow(a, G, "barbed_fence", 3, 22, 25, [], "s");
  a.piece("barbed_fence", 21, 4, G, "e").piece("barbed_fence", 21, 6, G, "e");
  a.piece("barbed_fence", 26, 4, G, "w").piece("barbed_fence", 26, 6, G, "w");

  // ---- The caves.
  a.room(CAVE, 21, 3, 26, 9, rock) // under the sinkhole
    .more(CAVE, 18, 9, 21, 11, rock) // the passage down
    .more(CAVE, 8, 10, 20, 17, rock) // the great cave
    .more(CAVE, 6, 12, 7, 15, rock)
    .more(CAVE, 11, 9, 16, 9, rock)
    .more(CAVE, 21, 12, 25, 13, rock) // the passage to the shed's stair
    .more(CAVE, 25, 13, 29, 17, rock);
  for (const [x, y] of [
    [11, 12],
    [15, 15],
    [13, 11],
    [22, 7],
  ] as [number, number][])
    a.ob(CAVE, "high:pillar", [x, y]);
  // The Wreck-Lord's hall: timbers off the wreck, sea chests, his chair.
  a.piece("timber_stack", 17, 10, CAVE, "s")
    .piece("timber_stack", 10, 17, CAVE, "n")
    .piece("timber_stack", 6, 12, CAVE, "e");
  a.piece("wingback_chair", 20, 13, CAVE, "w")
    .piece("candle_stand", 20, 12, CAVE, "w")
    .piece("candle_stand", 20, 15, CAVE, "w");
  a.piece("coffin_antique", 8, 10, CAVE, "s")
    .piece("coffin_antique", 8, 15, CAVE, "e")
    .piece("coffin_antique", 12, 17, CAVE, "n");
  a.ob(CAVE, "low:crate", [18, 16], [19, 16], [14, 10]);
  a.piece("blood_fridge", 29, 14, CAVE, "w");
  a.ceiling(14, 13, CAVE).ceiling(23, 5, CAVE).ceiling(27, 15, CAVE);

  // ---- The grounds: tank, windmill, generator, drums, the ute; the fence along the road.
  a.piece("storage_tank", 14, 6, G, "s")
    .piece("windmill", 14, 4, G, "s")
    .piece("generator", 14, 9, G, "e");
  a.piece("chemical_drums", 30, 10, G, "w")
    .piece("fuel_tank_farm", 30, 12, G, "w")
    .piece("rubble_pile", 19, 29, G, "n");
  a.car("suv", 27, 28, G, "x", 1, "dirt");
  a.ob(G, "high:tree", [1, 2], [29, 3], [1, 16], [30, 29], [18, 1]);
  fenceRow(a, G, "barbed_fence", 31, 0, 31, [14, 15, 16, 17]);
  a.lamp(15, 30, G).lamp(13, 14, G);

  // ---- Who is where.
  a.node("elder", [18, 13, CAVE]);
  a.node(
    "vampire",
    [9, 11, CAVE],
    [9, 14, CAVE],
    [12, 15, CAVE],
    [24, 6, CAVE],
    [26, 14, CAVE],
    [15, 16, CAVE],
  );
  a.node(
    "thrall",
    [5, 24, G],
    [10, 24, G],
    [5, 20, G],
    [11, 20, G],
    [19, 19, G],
    [24, 22, G],
    [27, 25, G],
    [18, 23, G],
    [25, 16, G],
    [6, 7, G],
    [7, 11, G],
    [11, 9, G],
    [22, 12, CAVE],
    [14, 14, CAVE],
  );
  a.node("patrol", [15, 29, G], [2, 15, G], [30, 8, G], [19, 4, G], [14, 13, G]);
  a.node("loot", [17, 12, CAVE], [11, 23, G]);
  return a.done();
}

/**
 * Montségur: the castle ruins on their rock, and under them the way down to
 * Agnes. Levels: 0 her sanctum, 1 the catacombs, 2 the undercroft, 3 the
 * castle, 4 the keep's upper floor, 5 what's left of its roof. The way down
 * crosses each level end to end: the keep's cellar to the stair room in the
 * undercroft's far corner, the catacombs' galleries to the charnel house, the
 * charnel house to her hall.
 */
function montsegur() {
  const a = new Draft(
    lairMeta(
      "carcassonne",
      "lair-montsegur",
      "Montségur",
      "rural",
      ["s"],
      "Agnes's lair: the castle ruins on the rock above the village, and three levels down to her. Above: the curtain wall breached on three sides, the gateway and its raised portcullis on the path up, the keep in the north-west corner (half roofless, its upper floor over the courtyard and the gate), the ruined barracks, the lodging hall, the thralls' camp round the cistern, braziers and the Serpenta's banners. The undercroft: the keep's cellar at the foot of its stair, a passage past the cells where her food is kept, the guardroom, and in the far corner the stair room going down. The catacombs: galleries lined with ossuary niches, a crypt of stone sarcophagi, a bone room, round to the charnel house in the far south-west, where the last stair goes down. Her sanctum: the antechamber, then the hall, pillared, braziers either side of her stone throne at the far end, her guard's chamber off it. A postern cleft on the slope outside the walls comes down by its own tunnel into the catacombs: the second way in.",
    ),
    32,
    32,
    3,
    3,
    "rock",
  );
  const [SAN, CAT, UC, G, UP, ROOF] = [0, 1, 2, 3, 4, 5];
  const S = "stone/stone/stone",
    R = "rock/rock/rock",
    C = "stone/rock/rock";

  // ===== The castle.
  // The curtain wall round the courtyard, breached; the gateway on the path up.
  a.room(G, 6, 5, 25, 22, S);
  a.edge(G, "s", "open", [15, 22], [16, 22]);
  a.edge(G, "e", "open", [25, 12], [25, 13])
    .edge(G, "n", "open", [20, 5], [21, 5])
    .edge(G, "w", "open", [6, 17]);
  a.piece("castle_gate", 15, 22, G, "s");
  // The keep, half roofless: the stair up, the stair down to the undercroft.
  a.room(G, 6, 5, 12, 11, S);
  a.edge(G, "e", "door", [12, 8])
    .edge(G, "s", "door", [9, 11])
    .edge(G, "w", "window", [6, 8])
    .edge(G, "n", "window", [8, 5]);
  a.flight(G, 7, 8, "n");
  a.flight(UC, 10, 7, "s");
  a.piece("rubble_pile", 11, 5, G, "s")
    .piece("wall_torch", 6, 10, G, "e")
    .piece("weapon_rack", 12, 10, G, "w");
  a.room(UP, 6, 5, 12, 11, S);
  a.edge(UP, "s", "window", [8, 11], [10, 11]).edge(UP, "e", "window", [12, 7], [12, 10]);
  a.edge(UP, "w", "window", [6, 9]).edge(UP, "n", "window", [10, 5]);
  a.piece("rubble_pile", 11, 6, UP, "w")
    .piece("masonry_fallen", 9, 10, UP, "n")
    .piece("banner_serpent", 6, 6, UP, "e");
  a.fl(ROOF, 6, 5, 12, 8, "roof");
  a.ceiling(9, 9, G);
  // The ruined barracks: roofless, its south wall fallen in.
  a.room(G, 18, 6, 24, 10, S);
  a.edge(G, "s", "open", [20, 10], [21, 10], [22, 10]).edge(G, "w", "door", [18, 8]);
  a.piece("weapon_rack", 23, 6, G, "s")
    .piece("weapon_rack", 18, 6, G, "s")
    .piece("masonry_fallen", 21, 8, G, "s");
  // The lodging hall along the south wall.
  a.room(G, 18, 17, 25, 22, S);
  a.edge(G, "n", "door", [21, 17]).edge(G, "w", "door", [18, 19]).edge(G, "n", "open", [24, 17]);
  a.piece("dining_long", 20, 20, G, "n")
    .piece("brazier", 25, 18, G, "w")
    .piece("woodpile", 18, 22, G, "n");
  a.piece("banner_serpent", 25, 21, G, "w");
  a.ceiling(21, 19, G);
  a.fl(UP, 18, 17, 25, 22, "roof");
  // The courtyard: the cistern, the thralls' camp by its braziers, the Serpenta's banners.
  a.piece("well", 15, 14, G, "s").piece("brazier", 14, 18, G, "s").piece("brazier", 21, 13, G, "s");
  a.piece("woodpile", 13, 17, G, "e")
    .piece("pallet_sacks", 16, 19, G, "n")
    .piece("woodpile", 22, 14, G, "w");
  a.piece("rubble_pile", 13, 13, G, "s")
    .piece("rubble_pile", 17, 11, G, "s")
    .piece("rubble_pile", 10, 16, G, "e");
  a.piece("masonry_fallen", 23, 15, G, "w")
    .piece("pallet_boxes", 7, 20, G, "e")
    .piece("pallet_sacks", 7, 21, G, "e");
  a.piece("banner_serpent", 8, 12, G, "s").piece("banner_serpent", 11, 12, G, "s");
  a.piece("banner_serpent", 14, 5, G, "s").piece("banner_serpent", 17, 5, G, "s");
  a.piece("wall_torch", 11, 22, G, "n").piece("wall_torch", 25, 15, G, "w");
  a.ob(G, "low:crate", [12, 21], [13, 21], [19, 15]);
  // The slope: the path up from the village, scrub and boulders, stones fallen from the breaches.
  a.fl(G, 15, 23, 16, 31, "dirt").fl(G, 0, 27, 31, 31, "grass");
  a.ob(G, "high:tree", [3, 3], [28, 9], [2, 14], [29, 24], [9, 26], [22, 28], [4, 29]);
  a.piece("rubble_pile", 3, 20, G, "s")
    .piece("rubble_pile", 27, 17, G, "s")
    .piece("rubble_pile", 11, 2, G, "s");
  a.piece("rubble_pile", 20, 25, G, "s").piece("rubble_pile", 9, 24, G, "s");
  a.piece("masonry_fallen", 20, 3, G, "s")
    .piece("masonry_fallen", 4, 16, G, "e")
    .piece("masonry_fallen", 27, 13, G, "e");
  // The postern cleft: a stair down into the rock.
  a.flight(UC, 28, 2, "s");
  a.piece("rubble_pile", 27, 1, G, "s").piece("rubble_pile", 30, 3, G, "w");

  // ===== The undercroft.
  a.room(UC, 7, 5, 12, 12, S) // the keep's cellar
    .room(UC, 13, 11, 24, 13, S) // the passage
    .room(UC, 13, 5, 16, 10, S) // the cells
    .room(UC, 17, 5, 20, 10, S)
    .room(UC, 21, 5, 24, 10, S)
    .room(UC, 13, 14, 19, 19, S) // the guardroom
    .room(UC, 20, 14, 24, 19, S); // the stair room
  a.edge(UC, "e", "door", [12, 12]).edge(UC, "s", "door", [15, 10], [19, 10], [23, 10]);
  a.edge(UC, "n", "door", [16, 14], [22, 14]);
  a.flight(CAT, 22, 16, "s");
  a.piece("pallet_boxes", 7, 5, UC, "s")
    .piece("pallet_sacks", 12, 5, UC, "s")
    .piece("weapon_rack", 7, 10, UC, "e");
  a.piece("wine_wall", 12, 8, UC, "w").piece("wall_torch", 7, 12, UC, "n");
  a.piece("mattress_dumped", 13, 6, UC, "e").piece("bone_pile", 16, 5, UC, "s");
  a.piece("feeding_chair", 18, 5, UC, "s").piece("mattress_dumped", 20, 8, UC, "w");
  a.piece("mattress_dumped", 21, 5, UC, "s").piece("bone_pile", 24, 7, UC, "w");
  a.piece("wall_torch", 18, 11, UC, "s").piece("wall_torch", 24, 12, UC, "w");
  a.piece("dining_long", 15, 17, UC, "n")
    .piece("weapon_rack", 13, 15, UC, "e")
    .piece("weapon_rack", 19, 15, UC, "w");
  a.piece("coffin_antique", 14, 19, UC, "n").piece("brazier", 19, 18, UC, "w");
  a.piece("candle_stand", 20, 14, UC, "s").piece("bone_pile", 24, 19, UC, "w");
  // The postern tunnel, from the cleft down to the catacombs.
  a.room(UC, 27, 1, 30, 4, R).more(UC, 27, 5, 28, 9, R);
  a.flight(CAT, 27, 7, "s");
  a.piece("wall_torch", 30, 4, UC, "w");

  // ===== The catacombs: galleries of the dead, round to the charnel house.
  a.room(CAT, 20, 13, 25, 19, C) // under the stair room: where it comes down
    .more(CAT, 8, 15, 19, 17, C) // the long gallery west
    .more(CAT, 8, 5, 10, 14, C) // the west gallery
    .more(CAT, 11, 5, 26, 7, C) // the north gallery
    .more(CAT, 23, 8, 24, 12, C) // back to the stair
    .more(CAT, 27, 5, 28, 8, C) // the postern's stair
    .more(CAT, 8, 18, 10, 23, C); // on south to the charnel house
  a.room(CAT, 14, 8, 19, 12, C) // the crypt of sarcophagi
    .room(CAT, 13, 18, 18, 22, C) // the bone room
    .room(CAT, 5, 24, 13, 29, C); // the charnel house
  a.edge(CAT, "n", "door", [16, 8], [15, 18]).edge(CAT, "s", "door", [9, 23]);
  a.flight(SAN, 8, 26, "e");
  for (const x of [11, 13, 15, 17]) a.piece("ossuary_niche", x, 15, CAT, "s");
  for (const y of [6, 9, 12]) a.piece("ossuary_niche", 8, y, CAT, "e");
  for (const x of [12, 14, 19, 22, 25]) a.piece("ossuary_niche", x, 5, CAT, "s");
  a.piece("bone_pile", 25, 13, CAT, "w")
    .piece("bone_pile", 20, 19, CAT, "n")
    .piece("bone_pile", 10, 21, CAT, "w");
  a.piece("wall_torch", 25, 18, CAT, "w")
    .piece("wall_torch", 19, 17, CAT, "n")
    .piece("wall_torch", 10, 5, CAT, "s");
  a.piece("sarcophagus_stone", 14, 9, CAT, "s")
    .piece("sarcophagus_stone", 17, 9, CAT, "s")
    .piece("sarcophagus_stone", 15, 11, CAT, "n");
  a.piece("candle_stand", 19, 12, CAT, "w");
  for (const [x, y] of [
    [13, 20],
    [17, 20],
  ] as [number, number][])
    a.piece("bone_pile", x, y, CAT, "s");
  a.piece("ossuary_niche", 13, 22, CAT, "n").piece("ossuary_niche", 18, 22, CAT, "n");
  for (const x of [5, 6, 12, 13]) a.piece("ossuary_niche", x, 29, CAT, "n");
  a.piece("bone_pile", 5, 24, CAT, "e")
    .piece("bone_pile", 13, 25, CAT, "w")
    .piece("wall_torch", 11, 24, CAT, "s");

  // ===== Her sanctum: the antechamber, the hall and her throne, her guard's chamber.
  a.room(SAN, 5, 22, 12, 29, S).room(SAN, 13, 17, 26, 29, S).room(SAN, 14, 11, 20, 16, S);
  a.edge(SAN, "e", "open", [12, 24], [12, 25], [12, 26], [12, 27]).edge(SAN, "s", "door", [17, 16]);
  for (const x of [16, 19, 22]) a.ob(SAN, "high:pillar", [x, 20], [x, 26]);
  a.piece("throne_stone", 26, 23, SAN, "w")
    .piece("brazier", 26, 21, SAN, "w")
    .piece("brazier", 26, 25, SAN, "w");
  a.piece("banner_serpent", 26, 18, SAN, "w").piece("banner_serpent", 26, 28, SAN, "w");
  a.piece("banner_serpent", 13, 17, SAN, "s").piece("banner_serpent", 13, 29, SAN, "n");
  a.piece("coffin_antique", 24, 28, SAN, "n").piece("bone_pile", 14, 22, SAN, "e");
  a.piece("candle_stand", 20, 17, SAN, "s").piece("candle_stand", 20, 29, SAN, "n");
  for (const x of [14, 16, 18, 20, 22, 24]) a.piece("persian_rug", x, 23, SAN, "e");
  a.piece("sarcophagus_stone", 17, 18, SAN, "s").piece("sarcophagus_stone", 23, 18, SAN, "s");
  a.piece("sarcophagus_stone", 17, 28, SAN, "n").piece("sarcophagus_stone", 21, 28, SAN, "n");
  a.piece("wall_torch", 13, 21, SAN, "e")
    .piece("wall_torch", 18, 17, SAN, "s")
    .piece("wall_torch", 25, 29, SAN, "n");
  a.piece("bone_pile", 5, 22, SAN, "e")
    .piece("wall_torch", 12, 22, SAN, "w")
    .piece("wall_torch", 5, 29, SAN, "n");
  a.piece("coffin_antique", 14, 11, SAN, "s").piece("coffin_antique", 18, 11, SAN, "s");
  a.piece("weapon_rack", 20, 13, SAN, "w").piece("brazier", 14, 15, SAN, "e");

  // The braziers and torches give the only light below ground (FIRE_PIECES).

  // ===== Who is where.
  a.node("elder", [25, 23, SAN]);
  a.node(
    "vampire",
    [15, 13, SAN],
    [19, 13, SAN],
    [17, 23, SAN],
    [19, 27, SAN],
    [12, 16, CAT],
    [25, 6, CAT],
    [16, 18, UC],
  );
  a.node(
    "thrall",
    [11, 10, G],
    [8, 6, G],
    [9, 8, UP],
    [11, 9, UP],
    [15, 16, G],
    [20, 12, G],
    [13, 19, G],
    [23, 13, G],
    [20, 7, G],
    [21, 19, G],
    [24, 20, G],
    [15, 21, G],
    [10, 10, UC],
    [14, 12, UC],
    [22, 12, UC],
    [17, 18, UC],
    [24, 16, CAT],
    [9, 11, CAT],
    [18, 6, CAT],
    [11, 27, CAT],
    [7, 24, SAN],
  );
  a.node("patrol", [5, 25, G], [27, 20, G], [15, 26, G], [3, 10, G], [29, 7, G], [10, 2, G]);
  a.node("loot", [24, 27, SAN], [16, 10, CAT]);
  return a.done();
}

export const DRAFTS: Drafts = {
  "lair-ashgrove": ashgrove,
  "lair-jade": jade,
  "lair-sahel": sahel,
  "lair-huaca": huaca,
  "lair-nullarbor": nullarbor,
  "lair-montsegur": montsegur,
};
