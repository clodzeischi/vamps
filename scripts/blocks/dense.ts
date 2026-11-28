// The dense urban blocks' drafts (docs/design/block-design.md): `npm run draft -- dense`.
// The city: a tower block, a hotel, tenements over shops, an office block, a nightclub,
// a pub, the corner shop, lock-ups, a back court, a pocket plaza. Tall, so rooftops at
// different heights reward position and recon. Coordinates: x east, y south; the south
// row is the pavement on the street; level 0 is the street.
import { Draft, meta as m, type Drafts, type S } from "./kit";
import type { BlockMeta } from "../../src/tactical/map/blocks";

const dense = (
  id: string,
  name: string,
  type: BlockMeta["type"],
  entrances: S[],
  targets: BlockMeta["targets"],
  notes: string,
  variantOf?: string,
) => m(id, name, ["dense"], type, entrances, targets, notes, variantOf);

/** Dense urban and industrial both (lock-ups, back courts). */
const both = (
  id: string,
  name: string,
  type: BlockMeta["type"],
  entrances: S[],
  targets: BlockMeta["targets"],
  notes: string,
  variantOf?: string,
) => m(id, name, ["dense", "industrial"], type, entrances, targets, notes, variantOf);

/** How a flat is kept: lived in, cleared out, or squatted. */
type Kept = "lived" | "bare" | "squat";
const KEPT: Kept[] = ["lived", "lived", "bare", "lived", "squat"];
/** A block gone to the bad: most flats squatted or cleared. */
const ROUGH: Kept[] = ["squat", "bare", "squat", "lived", "squat"];

// ---------------------------------------------------------------------------
// Tower block

/**
 * A storey of the tower: a corridor across the middle, a stairwell at each end, two
 * bedsits on the north side and three on the south, each a room with a kitchen run and
 * a bed, and a shower room. `z` picks how each flat is kept.
 */
function towerFloor(a: Draft, z: number, ext: string, rough = false) {
  const W = `wood/${ext}/plaster`,
    T = `tile/${ext}/plaster`;
  a.room(z, 1, 7, 14, 8, `tile/${ext}/plaster`); // corridor
  // North bedsits: A (x 4–7), B (x 8–11), the shower room by the corridor.
  a.room(z, 4, 2, 7, 4, W).more(z, 6, 5, 7, 6, W).room(z, 4, 5, 5, 6, T);
  a.room(z, 8, 2, 11, 4, W).more(z, 8, 5, 9, 6, W).room(z, 10, 5, 11, 6, T);
  a.edge(z, "s", "door", [6, 6], [9, 6]).edge(z, "e", "door", [5, 5]).edge(z, "w", "door", [10, 5]);
  a.edge(z, "n", "window", [5, 2], [6, 2], [9, 2], [10, 2]);
  // South bedsits: C (x 1–5), D (x 6–9), E (x 10–14).
  a.room(z, 3, 9, 5, 13, W).more(z, 1, 11, 2, 13, W).room(z, 1, 9, 2, 10, T);
  a.room(z, 6, 9, 7, 10, W).more(z, 6, 11, 9, 13, W).room(z, 8, 9, 9, 10, T);
  a.room(z, 10, 9, 12, 13, W).more(z, 13, 11, 14, 13, W).room(z, 13, 9, 14, 10, T);
  a.edge(z, "n", "door", [4, 9], [7, 9], [11, 9]);
  a.edge(z, "e", "door", [2, 10]).edge(z, "w", "door", [13, 10]).edge(z, "s", "door", [8, 10]);
  a.edge(z, "s", "window", [2, 13], [4, 13], [7, 13], [8, 13], [11, 13], [13, 13]);
  a.edge(z, "w", "window", [1, 12]).edge(z, "e", "window", [14, 12]);
  const kept = (i: number) => (rough ? ROUGH : KEPT)[(z * 3 + i) % KEPT.length]!;
  // A
  if (kept(0) === "squat") {
    a.piece("mattress_dumped", 4, 2, z, "s").piece("trash_bags", 7, 2, z, "w");
    a.piece("toilet_grimy", 4, 5, z, "e");
  } else {
    if (kept(0) === "lived") a.piece("bed", 4, 2, z, "s").piece("kitchen_stove", 7, 3, z, "w");
    a.piece("kitchen_counter", 7, 2, z, "w").piece("kitchen_fridge", 7, 4, z, "w");
    a.piece("toilet_clean", 4, 5, z, "e").piece("shower", 4, 6, z, "e");
  }
  // B
  if (kept(1) === "squat") {
    a.piece("mattress_dumped", 11, 2, z, "s").piece("armchair_dumped", 8, 3, z, "e");
    a.piece("toilet_grimy", 11, 5, z, "w");
  } else {
    if (kept(1) === "lived") a.piece("bed", 10, 2, z, "s").piece("kitchen_stove", 8, 3, z, "e");
    a.piece("kitchen_counter", 8, 2, z, "e").piece("kitchen_fridge", 8, 4, z, "e");
    a.piece("toilet_clean", 11, 5, z, "w").piece("shower", 11, 6, z, "w");
  }
  // C
  if (kept(2) === "squat") {
    a.piece("mattress_dumped", 1, 13, z, "n").piece("trash_pile", 5, 12, z, "w");
    a.piece("toilet_grimy", 1, 9, z, "e");
  } else {
    if (kept(2) === "lived")
      a.piece("bed", 1, 12, z, "e")
        .piece("sofa_modern", 4, 13, z, "n")
        .piece("kitchen_stove", 5, 10, z, "w");
    a.piece("kitchen_fridge", 5, 9, z, "w").piece("kitchen_sink", 5, 11, z, "w");
    a.piece("toilet_clean", 1, 9, z, "e").piece("shower", 1, 10, z, "e");
  }
  // D
  if (kept(3) === "squat") {
    a.piece("mattress_dumped", 9, 13, z, "n").piece("trash_bags", 6, 12, z, "e");
    a.piece("toilet_grimy", 9, 9, z, "w");
  } else {
    if (kept(3) === "lived")
      a.piece("bed", 8, 12, z, "n")
        .piece("wingback_chair", 6, 13, z, "n")
        .piece("kitchen_stove", 6, 10, z, "e");
    a.piece("kitchen_fridge", 6, 9, z, "e").piece("kitchen_sink", 6, 11, z, "e");
    a.piece("toilet_clean", 9, 9, z, "w").piece("shower", 9, 10, z, "w");
  }
  // E
  if (kept(4) === "squat") {
    a.piece("mattress_dumped", 14, 13, z, "n").piece("trash_pile", 10, 12, z, "e");
    a.piece("toilet_grimy", 14, 9, z, "w");
  } else {
    if (kept(4) === "lived")
      a.piece("bed", 13, 12, z, "w")
        .piece("sofa_modern", 10, 13, z, "n")
        .piece("kitchen_stove", 10, 10, z, "e");
    a.piece("kitchen_fridge", 10, 9, z, "e").piece("kitchen_sink", 10, 11, z, "e");
    a.piece("toilet_clean", 14, 9, z, "w").piece("shower", 14, 10, z, "w");
  }
  a.ceiling(7, 7, z);
}

/**
 * Another plan for the tower's storeys: bigger flats. One two-room flat on the north
 * side (a hall off the corridor, the living room and the bedroom on the facade, the
 * kitchen and bathroom by the hall), two on the south (a hall with four doors: the
 * kitchen, the bathroom, the living room and the bedroom).
 */
function towerFloorB(a: Draft, z: number, ext: string) {
  const W = `wood/${ext}/plaster`,
    T = `tile/${ext}/plaster`;
  const kept = (i: number) => KEPT[(z * 2 + i) % KEPT.length]!;
  a.room(z, 1, 7, 14, 8, T); // corridor
  // North.
  a.room(z, 6, 5, 9, 6, W).room(z, 4, 2, 7, 4, W).room(z, 8, 2, 11, 4, W);
  a.room(z, 4, 5, 5, 6, T).room(z, 10, 5, 11, 6, T);
  a.edge(z, "s", "door", [7, 6]).edge(z, "n", "door", [6, 5], [9, 5]);
  a.edge(z, "w", "door", [6, 6]).edge(z, "e", "door", [9, 6]);
  a.edge(z, "n", "window", [5, 2], [6, 2], [9, 2], [10, 2]);
  // South: S1 (x 1–7), S2 (x 8–14).
  a.room(z, 4, 9, 5, 10, W).room(z, 1, 9, 3, 10, T).room(z, 6, 9, 7, 10, T);
  a.room(z, 1, 11, 4, 13, W).room(z, 5, 11, 7, 13, W);
  a.edge(z, "n", "door", [5, 9]).edge(z, "e", "door", [5, 9]).edge(z, "w", "door", [4, 10]);
  a.edge(z, "s", "door", [4, 10], [5, 10]);
  a.room(z, 10, 9, 11, 10, W).room(z, 12, 9, 14, 10, T).room(z, 8, 9, 9, 10, T);
  a.room(z, 11, 11, 14, 13, W).room(z, 8, 11, 10, 13, W);
  a.edge(z, "n", "door", [10, 9]).edge(z, "w", "door", [10, 9]).edge(z, "e", "door", [11, 10]);
  a.edge(z, "s", "door", [11, 10], [10, 10]);
  a.edge(z, "s", "window", [2, 13], [3, 13], [6, 13], [9, 13], [12, 13], [13, 13]);
  a.edge(z, "w", "window", [1, 12]).edge(z, "e", "window", [14, 12]);
  // Dressing.
  if (kept(0) === "squat") {
    a.piece("mattress_dumped", 4, 2, z, "e").piece("trash_bags", 11, 2, z, "w");
    a.piece("armchair_dumped", 7, 3, z, "w");
  } else {
    a.piece("sofa_modern", 4, 2, z, "e").piece("tv", 7, 2, z, "w");
    if (kept(0) === "lived") a.piece("bed", 10, 2, z, "s").piece("wardrobe", 8, 2, z, "e");
    a.piece("kitchen_counter", 4, 5, z, "e").piece("kitchen_fridge", 4, 6, z, "e");
  }
  a.piece("toilet_clean", 11, 5, z, "w").piece("bath", 11, 6, z, "w");
  if (kept(1) === "squat") {
    a.piece("mattress_dumped", 1, 13, z, "n").piece("trash_pile", 3, 11, z, "s");
  } else {
    a.piece("kitchen_counter", 1, 9, z, "s").piece("kitchen_stove", 2, 9, z, "s");
    a.piece("kitchen_fridge", 3, 9, z, "s").piece("sofa", 1, 11, z, "e").piece("tv", 4, 12, z, "w");
    if (kept(1) === "lived") a.piece("bed", 6, 12, z, "n").piece("wardrobe", 5, 13, z, "n");
  }
  a.piece("toilet_clean", 7, 9, z, "w").piece("bath", 7, 10, z, "w");
  if (kept(2) === "squat") {
    a.piece("mattress_dumped", 14, 13, z, "n").piece("trash_bags", 12, 11, z, "s");
  } else {
    a.piece("kitchen_counter", 14, 9, z, "s").piece("kitchen_stove", 13, 9, z, "s");
    a.piece("kitchen_fridge", 12, 9, z, "s")
      .piece("sofa", 14, 11, z, "w")
      .piece("tv", 11, 12, z, "e");
    if (kept(2) === "lived") a.piece("bed", 8, 12, z, "n").piece("wardrobe", 10, 13, z, "n");
  }
  a.piece("toilet_clean", 8, 9, z, "e").piece("bath", 8, 10, z, "e");
  a.ceiling(7, 7, z);
}

function tower(v: "a" | "b" | "c" = "a"): Draft {
  const TOP = v === "b" ? 8 : v === "c" ? 4 : 6;
  const a = new Draft(
    v === "b"
      ? dense(
          "tower-b",
          "Tower block, concrete",
          "structure",
          ["s", "n"],
          ["den", "haven"],
          "The tallest block on the street: eight storeys of concrete, a stair at each end, one- and two-room flats off the corridor (a hall, the living room and bedroom on the facade). On the street a bookmaker and a pharmacy either side of the lobby. The roof is the high ground over everything near.",
          "tower",
        )
      : v === "c"
        ? dense(
            "tower-c",
            "Tower block on stilts",
            "structure",
            ["s", "n", "e", "w"],
            ["den", "haven"],
            "A four-storey rendered block raised over an open car park: the stair cores and a small lobby on the ground, cars parked between the columns, open on every side; above, the bedsits mostly squatted or cleared.",
            "tower",
          )
        : dense(
            "tower",
            "Tower block",
            "structure",
            ["s", "n"],
            ["den", "haven"],
            "A six-storey block of bedsits in brick: a corridor across every floor, a stair at each end up to the roof, two bedsits on the north side and three on the south (some lived in, some cleared, some squatted). On the street the lobby, a laundrette and a takeaway; behind, the bin store, the plant room and the yard. The roof: two stair houses, tanks and plant to hide behind, the high ground over the street.",
          ),
    16,
    16,
    0,
    TOP + 2,
    "pavement",
  );
  const ext = v === "b" ? "concrete" : v === "c" ? "plaster" : "brick",
    T = `tile/${ext}/plaster`,
    Cc = `concrete/${ext}/plaster`;
  // The stair cores, every level to the roof.
  for (let z = 0; z <= TOP; z++) {
    a.room(z, 1, 2, 3, 6, Cc).room(z, 12, 2, 14, 6, Cc);
    a.edge(z, "s", "door", [2, 6], [13, 6]);
  }
  a.stairwell(1, 2, 0, TOP).stairwell(12, 2, 0, TOP);
  for (let z = 1; z < TOP; z++)
    if (v === "b") towerFloorB(a, z, ext);
    else towerFloor(a, z, ext, v === "c");
  // The street level.
  if (v === "c") {
    // Open under the block: columns of nothing but the cores, cars between.
    a.fl(0, 4, 2, 11, 6, "concrete").fl(0, 1, 7, 14, 13, "concrete");
    a.room(0, 6, 11, 9, 13, T); // the lobby
    a.edge(0, "s", "slide", [7, 13], [8, 13]).edge(0, "s", "glass", [6, 13], [9, 13]);
    a.edge(0, "n", "door", [7, 11]);
    a.piece("mailboxes", 9, 12, 0, "w");
    a.car("car", 4, 3, 0, "y", 1, "concrete").car("car", 7, 3, 0, "y", 1, "concrete");
    a.car("car", 1, 10, 0, "y", -1, "concrete").car("car", 12, 10, 0, "y", -1, "concrete");
    a.piece("wheelie_bins", 1, 7, 0, "e").piece("trash_pile", 11, 2, 0, "s");
    a.piece("burning_barrel", 10, 9, 0, "s");
    a.ceiling(7, 8, 0).ceiling(3, 11, 0).ceiling(12, 4, 0);
  } else {
    a.room(0, 1, 7, 14, 8, T); // corridor
    a.room(0, 4, 2, 7, 6, Cc).room(0, 8, 2, 11, 6, Cc); // bin store, plant room
    a.edge(0, "n", "door", [5, 2], [10, 2]).edge(0, "s", "door", [6, 6], [9, 6]);
    a.piece("wheelie_bins", 4, 4, 0, "e").piece("wheelie_bins", 4, 5, 0, "e");
    a.piece("wheelie_bins", 7, 3, 0, "w");
    a.piece("basement_boiler", 8, 2, 0, "s").piece("generator", 11, 4, 0, "w");
    a.room(0, 6, 9, 9, 13, T); // lobby
    a.edge(0, "n", "open", [7, 9], [8, 9]).edge(0, "s", "slide", [7, 13], [8, 13]);
    a.edge(0, "s", "glass", [6, 13], [9, 13]);
    a.piece("mailboxes", 9, 10, 0, "w");
    a.room(0, 1, 9, 5, 13, T).room(0, 10, 9, 14, 13, T); // the shops
    a.edge(0, "s", "door", [2, 13], [13, 13]).edge(0, "n", "door", [2, 9], [10, 9]);
    a.edge(0, "s", "glass", [3, 13], [4, 13], [11, 13], [12, 13]);
    if (v === "b") {
      // A bookmaker: the counter, screens on the wall, chairs; a pharmacy.
      a.piece("checkout_counter", 4, 10, 0, "s").piece("tv", 1, 10, 0, "e");
      a.piece("waiting_chairs", 3, 12, 0, "n").piece("desk_set_papers", 5, 13, 0, "w");
      a.piece("medicine_cabinet", 12, 9, 0, "s").piece("medicine_cabinet", 13, 9, 0, "s");
      a.piece("checkout_counter", 11, 11, 0, "s").piece("shelf_wall", 14, 11, 0, "w");
      a.piece("shelf_gondola", 13, 12, 0, "s");
      a.sign(3, 13, 0, "s", 3, "BETS", "#1a5a2a", "#f0e020");
      a.sign(12, 13, 0, "s", 3, "PHARMACY", "#1a7a4a", "#ffffff");
    } else {
      for (const y of [10, 11, 12]) a.piece("washing_machine", 1, y, 0, "e");
      a.piece("waiting_chairs", 5, 10, 0, "w");
      a.piece("kitchen_stove", 11, 9, 0, "s").piece("kitchen_stove", 12, 9, 0, "s");
      a.piece("kitchen_fridge", 13, 9, 0, "s").piece("fastfood_counter", 11, 11, 0, "s");
      a.piece("booth", 14, 11, 0, "w");
      a.sign(3, 13, 0, "s", 3, "LAUNDRY", "#2a4a8a", "#ffffff");
      a.sign(12, 13, 0, "s", 3, "TAKEAWAY", "#a01a1a", "#f0e020");
    }
    a.ceiling(7, 11, 0).ceiling(3, 11, 0).ceiling(12, 12, 0);
  }
  // The roof: the stair houses, plant, tanks.
  a.fl(TOP, 4, 2, 11, 6, "roof").fl(TOP, 1, 7, 14, 13, "roof");
  a.fl(TOP + 1, 1, 2, 3, 6, "roof").fl(TOP + 1, 12, 2, 14, 6, "roof");
  a.piece("storage_tank", 6, 4, TOP, "s").piece("storage_tank", 7, 4, TOP, "s");
  a.piece("generator", 9, 10, TOP, "s").piece("cooling_unit", 12, 10, TOP, "s");
  a.piece("cooling_unit", 4, 10, TOP, "s").piece("satellite_dish", 6, 12, TOP, "s");
  // Behind and in front.
  a.piece("dumpster_overflow", 2, 0, 0, "s").piece("wheelie_bins", 12, 0, 0, "s");
  a.piece("wheelie_bins", 13, 0, 0, "s");
  a.piece("bus_shelter", 4, 14, 0, "s").piece("fire_hydrant", 14, 14, 0, "n");
  a.lamp(7, 14, 0, "n");
  if (v !== "c") a.lamp(5, 1, 0, "s").lamp(10, 1, 0, "s");
  const T1 = TOP - 1;
  a.node("vampire", [6, 3, T1], [3, 10, T1], [12, 10, T1 - 1])
    .node("elder", [8, 11, T1])
    .node("thrall", [7, 8, 0], [8, 12, 0], [3, 7, 3], [12, 8, 1])
    .node("patrol", [8, 14, 0], [7, 1, 0], [8, 8, TOP]);
  return a;
}

// ---------------------------------------------------------------------------
// Hotel

/**
 * A hotel room off the corridor, `x0`…`x1` (3 or 4 wide), five deep: the bedroom on the
 * facade, the shower room and the way in by the corridor. North rooms run y 2–6 (the
 * corridor south of them), south rooms y 9–13. `bathLeft`: the shower room on the west.
 */
function hotelRoom(
  a: Draft,
  z: number,
  x0: number,
  x1: number,
  north: boolean,
  bathLeft: boolean,
  ext: string,
  rough = false,
) {
  const W = `indoor/${ext}/plaster`,
    T = `tile/${ext}/plaster`;
  const bx = bathLeft ? x0 : x1 - 1; // the shower room's west column
  const ex0 = bathLeft ? x0 + 2 : x0,
    ex1 = bathLeft ? x1 : x1 - 2; // the way in beside it
  const [bed0, bed1, by0, by1, door] = north ? [2, 4, 5, 6, 6] : [11, 13, 9, 10, 9];
  a.room(z, x0, bed0, x1, bed1, W)
    .more(z, ex0, by0, ex1, by1, W)
    .room(z, bx, by0, bx + 1, by1, T);
  a.edge(z, north ? "s" : "n", "door", [bathLeft ? x1 : x0, door]);
  a.edge(z, north ? "n" : "s", "door", [bathLeft ? bx + 1 : bx, north ? by0 : by1]);
  // The bed's head to the facade, a window over it; the shower room's pieces face the door.
  const bedX = bathLeft ? x0 : x1 - 1;
  if (rough) {
    a.piece("mattress_dumped", bedX, north ? 2 : 13, z, north ? "s" : "n");
    a.piece("trash_bags", bedX + 1, north ? 2 : 13, z, north ? "s" : "n");
  } else a.piece("bed", bedX, north ? 2 : 12, z, north ? "s" : "n");
  a.edge(z, north ? "n" : "s", "window", [bedX + (bathLeft ? 1 : 0), north ? 2 : 13]);
  a.piece(
    rough ? "toilet_grimy" : "toilet_clean",
    bathLeft ? bx : bx + 1,
    by0,
    z,
    bathLeft ? "e" : "w",
  );
  a.piece("shower", bathLeft ? bx : bx + 1, by1, z, bathLeft ? "e" : "w");
  if (x1 - x0 >= 3 && !rough)
    a.piece("lounge_chair", bathLeft ? x1 : x0, north ? 2 : 13, z, north ? "s" : "n");
}

/** The elder's suite: a whole floor of the hotel made over (level z). */
function suite(a: Draft, z: number, ext: string) {
  const W = `wood/${ext}/plaster`;
  a.room(z, 1, 7, 14, 8, `indoor/${ext}/plaster`);
  a.room(z, 4, 2, 11, 6, W); // the drawing room
  a.edge(z, "s", "door", [7, 6]).edge(z, "n", "window", [5, 2], [10, 2]);
  a.piece("chesterfield", 5, 5, z, "n").piece("fireplace_grand", 4, 4, z, "e");
  a.piece("grand_piano", 9, 2, z, "s").piece("bookcase", 11, 5, z, "w");
  a.room(z, 1, 9, 7, 13, W); // the bedchamber
  a.edge(z, "n", "door", [2, 9]).edge(z, "s", "window", [2, 13], [5, 13], [6, 13]);
  a.piece("four_poster_bed", 3, 12, z, "n").piece("wardrobe", 1, 13, z, "n");
  a.piece("persian_rug", 5, 10, z, "s").piece("candle_stand", 7, 13, z, "w");
  a.room(z, 8, 9, 14, 13, W); // the dining room
  a.edge(z, "n", "door", [12, 9]).edge(z, "s", "window", [9, 13], [12, 13], [13, 13]);
  a.edge(z, "e", "window", [14, 11]);
  a.piece("dining_long", 10, 11, z, "s").piece("grandfather_clock", 14, 9, z, "w");
  a.piece("suit_of_armour", 8, 13, z, "n").piece("portrait_gilt", 8, 9, z, "e");
  a.ceiling(7, 4, z).ceiling(4, 11, z).ceiling(11, 11, z);
}

function hotel(v: "a" | "b" | "c" = "a"): Draft {
  const TOP = v === "b" ? 7 : v === "c" ? 5 : 6; // the roof
  const a = new Draft(
    v === "b"
      ? dense(
          "hotel-b",
          "Budget hotel",
          "structure",
          ["s", "n"],
          ["den", "haven"],
          "A six-storey brick hotel, cheaper: the lobby at one end of the street front, a long lounge bar in the middle, the breakfast room at the other; five floors of rooms (the shower rooms on the other side), a stair at each end up to the roof. The cellars and their den below.",
          "hotel",
        )
      : v === "c"
        ? dense(
            "hotel-c",
            "Hotel, taken over",
            "structure",
            ["s", "n"],
            ["den", "haven"],
            "A four-storey hotel the house has taken: the lobby and bar gone to rubbish, the rooms trashed and slept in by thralls; the top floor made over as the elder's suite (a drawing room with a grand piano, a bedchamber with a four-poster, a dining room). The cellars and their den below.",
            "hotel",
          )
        : dense(
            "hotel",
            "Hotel",
            "structure",
            ["s", "n"],
            ["den", "haven"],
            "A five-storey hotel, rendered: the lobby with its reception and a lounge bar on the street under a canopy, the kitchen and office behind; four floors of rooms off a corridor (bed to the window, a shower room by the door), a stair at each end up to the roof. Below, the cellars: the laundry, a cold store kept for blood, and the den.",
          ),
    16,
    16,
    1,
    TOP + 1,
    "pavement",
  );
  const ext = v === "b" ? "brick" : "plaster",
    T = `tile/${ext}/plaster`,
    Cc = `concrete/${ext}/plaster`,
    B = "concrete/concrete/concrete";
  for (let z = 0; z <= TOP; z++) {
    const f = z === 0 ? B : Cc;
    a.room(z, 1, 2, 3, 6, f).room(z, 12, 2, 14, 6, f);
    a.edge(z, "s", "door", [2, 6], [13, 6]);
  }
  a.stairwell(1, 2, 0, TOP).stairwell(12, 2, 0, TOP);
  for (let z = 2; z < TOP; z++) {
    if (v === "c" && z === TOP - 1) {
      suite(a, z, ext);
      continue;
    }
    const f = v === "b"; // the shower rooms on the other side
    const r = v === "c";
    a.room(z, 1, 7, 14, 8, `indoor/${ext}/plaster`);
    hotelRoom(a, z, 4, 7, true, !f, ext, r);
    hotelRoom(a, z, 8, 11, true, f, ext, r);
    hotelRoom(a, z, 1, 3, false, !f, ext, r);
    hotelRoom(a, z, 4, 7, false, f, ext, r);
    hotelRoom(a, z, 8, 11, false, !f, ext, r);
    hotelRoom(a, z, 12, 14, false, f, ext, r);
    a.ceiling(7, 7, z);
  }
  // The street level: the lobby, the lounge bar, the kitchen and the office.
  a.room(1, 1, 7, 14, 8, T);
  if (v === "b") {
    // The lobby at the east end, the long lounge bar, the breakfast room.
    a.room(1, 11, 9, 14, 13, T);
    a.edge(1, "n", "open", [12, 9], [13, 9]).edge(1, "s", "slide", [12, 13], [13, 13]);
    a.edge(1, "s", "glass", [11, 13]);
    a.piece("clinic_reception", 11, 10, 1, "e").piece("lounge_chair", 14, 12, 1, "w");
    a.room(1, 5, 9, 10, 13, `wood/${ext}/plaster`);
    a.edge(1, "n", "door", [7, 9]).edge(1, "s", "window", [6, 13], [7, 13], [8, 13], [9, 13]);
    a.piece("coffee_counter", 5, 10, 1, "e").piece("wine_wall", 5, 13, 1, "n");
    a.piece("booth", 10, 10, 1, "w").piece("booth", 10, 12, 1, "w");
    a.piece("cafe_table", 7, 11, 1, "s").piece("cafe_table", 8, 12, 1, "s");
    a.room(1, 1, 9, 4, 13, `wood/${ext}/plaster`);
    a.edge(1, "n", "door", [2, 9]).edge(1, "s", "window", [2, 13], [3, 13]);
    a.piece("dining_long", 2, 11, 1, "s").piece("cafe_table", 1, 13, 1, "n");
    a.canopy(1, 11, 14, 14, 14, 2.8);
  } else {
    a.room(1, 5, 9, 10, 13, T); // lobby
    a.edge(1, "n", "open", [7, 9], [8, 9]).edge(1, "s", "slide", [7, 13], [8, 13]);
    a.edge(1, "s", "glass", [6, 13], [9, 13]);
    a.piece("clinic_reception", 9, 10, 1, "w").piece("lounge_chair", 5, 11, 1, "e");
    a.piece("lounge_chair", 5, 12, 1, "e");
    a.room(1, 1, 9, 4, 13, `wood/${ext}/plaster`); // lounge bar
    a.edge(1, "e", "door", [4, 10]).edge(1, "s", "window", [2, 13], [3, 13]);
    a.piece("coffee_counter", 1, 10, 1, "e");
    a.piece("wine_wall", 1, 12, 1, "e").piece("booth", 3, 13, 1, "n");
    a.piece("cafe_table", 3, 11, 1, "s");
    a.room(1, 11, 9, 14, 13, `wood/${ext}/plaster`); // restaurant
    a.edge(1, "w", "door", [11, 10]).edge(1, "s", "window", [12, 13], [13, 13]);
    a.piece("cafe_table", 12, 10, 1, "s").piece("cafe_table", 14, 10, 1, "s");
    a.piece("cafe_table", 12, 12, 1, "s").piece("dining_long", 13, 12, 1, "s");
    a.canopy(1, 6, 14, 9, 14, 2.8);
    if (v === "c") {
      a.piece("rubble_pile", 7, 11, 1, "s").piece("mattress_dumped", 1, 13, 1, "e");
      a.piece("trash_pile", 10, 8, 1, "w");
    }
  }
  a.room(1, 4, 2, 7, 6, T); // kitchen
  a.edge(1, "s", "door", [6, 6]).edge(1, "n", "door", [5, 2]);
  a.piece("kitchen_stove", 4, 3, 1, "e").piece("kitchen_stove", 4, 4, 1, "e");
  a.piece("kitchen_counter", 7, 3, 1, "w").piece("kitchen_sink", 7, 4, 1, "w");
  a.piece("kitchen_fridge", 7, 5, 1, "w");
  a.room(1, 8, 2, 11, 6, `wood/${ext}/plaster`); // office
  a.edge(1, "s", "door", [9, 6]).edge(1, "n", "window", [9, 2], [10, 2]);
  a.piece("desk_set_computer", 11, 3, 1, "w").piece("filing_cabinet", 8, 2, 1, "s");
  a.piece("filing_cabinet", 8, 4, 1, "e");
  a.ceiling(7, 11, 1).ceiling(2, 11, 1).ceiling(12, 11, 1).ceiling(5, 4, 1);
  // The cellars (level 0): a corridor, the laundry, the cold store, the den.
  a.room(0, 1, 7, 14, 8, B);
  a.room(0, 4, 2, 7, 6, B)
    .room(0, 8, 2, 11, 6, B)
    .room(0, 1, 9, 14, 13, "concrete/concrete/plaster");
  a.edge(0, "s", "door", [6, 6], [9, 6]).edge(0, "n", "door", [7, 9]);
  for (const y of [2, 3, 4]) a.piece("washing_machine", 4, y, 0, "e");
  a.piece("shelf_wall", 7, 2, 0, "w");
  a.piece("blood_fridge", 11, 2, 0, "w").piece("blood_fridge", 11, 3, 0, "w");
  a.piece("feeding_chair", 9, 4, 0, "s");
  a.piece("coffin_antique", 2, 13, 0, "n").piece("coffin_antique", 5, 13, 0, "n");
  a.piece("coffin_modern", 9, 13, 0, "n").piece("coffin_modern", 12, 13, 0, "n");
  a.piece("persian_rug", 7, 10, 0, "s").piece("candle_stand", 1, 9, 0, "e");
  a.piece("candle_stand", 14, 9, 0, "w");
  a.ceiling(7, 11, 0).ceiling(9, 4, 0);
  // The roof.
  a.fl(TOP, 4, 2, 11, 6, "roof").fl(TOP, 1, 7, 14, 13, "roof");
  a.fl(TOP + 1, 1, 2, 3, 6, "roof").fl(TOP + 1, 12, 2, 14, 6, "roof");
  a.piece("cooling_unit", 5, 4, TOP, "s").piece("cooling_unit", 6, 4, TOP, "s");
  a.piece("storage_tank", 10, 4, TOP, "s").piece("generator", 7, 11, TOP, "s");
  a.piece("satellite_dish", 12, 12, TOP, "s");
  a.piece("dumpster_overflow", 2, 0, 1, "s").piece("wheelie_bins", 8, 0, 1, "s");
  a.lamp(5, 1, 1, "s").lamp(2, 14, 1).lamp(13, 14, 1);
  a.node("elder", v === "c" ? [4, 10, TOP - 1] : [7, 11, 0])
    .node("vampire", [3, 12, 0], [11, 12, 0], [5, 4, TOP - 1])
    .node("thrall", [7, 8, 1], [6, 11, 1], [10, 8, 3], [2, 7, 0])
    .node("patrol", [8, 14, 1], [10, 1, 1], [8, 9, TOP]);
  if (v === "b") a.sign(12, 13, 1, "s", 3, "HOTEL", "#1a2a5a", "#f0f0f0");
  else a.sign(7, 13, 1, "s", 4, "HOTEL", "#4a1a2a", "#f0d890");
  return a;
}

// ---------------------------------------------------------------------------
// Tenement over a shop

/** The tenement's flat (its base plan): living room on the street, bedroom at the back. */
function tenementFlat(a: Draft, z: number, W: string, T: string) {
  a.room(z, 5, 8, 7, 9, W); // hall
  a.room(z, 0, 8, 4, 13, W); // living room
  a.room(z, 0, 4, 4, 7, W); // bedroom
  a.room(z, 5, 10, 7, 11, T); // bathroom
  a.room(z, 5, 12, 7, 13, T); // kitchen
  a.edge(z, "s", "door", [6, 7]).edge(z, "w", "door", [5, 9]).edge(z, "n", "door", [2, 8]);
  a.edge(z, "s", "door", [6, 9]).edge(z, "w", "door", [5, 12]);
  a.edge(z, "s", "window", [1, 13], [3, 13], [6, 13]).edge(z, "n", "window", [1, 4], [3, 4]);
  const kept = KEPT[(z + 1) % KEPT.length]!;
  if (kept === "squat") {
    a.piece("mattress_dumped", 0, 13, z, "n").piece("armchair_dumped", 4, 10, z, "w");
    a.piece("trash_bags", 0, 4, z, "e").piece("toilet_grimy", 7, 10, z, "w");
    a.piece("kitchen_counter_cluttered", 7, 13, z, "w");
  } else {
    a.piece("sofa", 0, 10, z, "e").piece("tv", 3, 10, z, "w");
    a.piece("bed", 0, 5, z, "e").piece("wardrobe", 4, 4, z, "s");
    a.piece("toilet_clean", 7, 10, z, "w").piece("bath", 7, 11, z, "w");
    a.piece("kitchen_stove", 7, 12, z, "w").piece("kitchen_sink", 7, 13, z, "w");
    if (kept === "lived") a.piece("bookcase", 4, 13, z, "n").piece("kitchen_fridge", 5, 13, z, "n");
  }
  a.ceiling(2, 10, z);
}

/** Two bedsits a floor (b): one on the street, one at the back, a shared bathroom off the hall. */
function tenementBedsits(a: Draft, z: number, W: string, T: string) {
  a.room(z, 5, 8, 7, 9, W); // hall
  a.room(z, 0, 4, 4, 8, W); // the back bedsit
  a.room(z, 0, 9, 4, 13, W); // the front bedsit
  a.room(z, 5, 10, 7, 11, T); // the shared bathroom
  a.room(z, 5, 12, 7, 13, W); // the front bedsit's box room
  a.edge(z, "s", "door", [6, 7]).edge(z, "w", "door", [5, 8], [5, 9], [5, 12]);
  a.edge(z, "n", "door", [6, 10]);
  a.edge(z, "s", "window", [1, 13], [3, 13], [6, 13]).edge(z, "n", "window", [1, 4], [3, 4]);
  const kept = KEPT[(z + 2) % KEPT.length]!;
  if (kept === "squat") a.piece("mattress_dumped", 0, 5, z, "e").piece("trash_pile", 4, 5, z, "w");
  else {
    a.piece("bed", 0, 5, z, "e").piece("wingback_chair", 0, 8, z, "e");
    a.piece("kitchen_counter", 4, 5, z, "w").piece("kitchen_stove", 4, 6, z, "w");
    a.piece("kitchen_fridge", 4, 7, z, "w");
  }
  a.piece("bed", 0, 12, z, "e").piece("sofa_modern", 3, 13, z, "n");
  a.piece("kitchen_counter", 1, 9, z, "s").piece("kitchen_stove", 2, 9, z, "s");
  a.piece("kitchen_fridge", 3, 9, z, "s");
  a.piece("toilet_clean", 7, 10, z, "w").piece("bath", 7, 11, z, "w");
  a.piece("pallet_boxes", 7, 13, z, "w").piece("shelf_wall", 7, 12, z, "w");
  a.ceiling(2, 6, z).ceiling(2, 11, z);
}

/** The flat turned round (c): the living room at the back, the bedroom on the street with its bathroom. */
function tenementFlatC(a: Draft, z: number, W: string, T: string) {
  a.room(z, 5, 8, 7, 9, W); // hall
  a.room(z, 0, 4, 4, 8, W); // living room
  a.room(z, 0, 9, 4, 13, W); // bedroom
  a.room(z, 5, 10, 7, 11, T); // kitchen
  a.room(z, 5, 12, 7, 13, T); // bathroom
  a.edge(z, "s", "door", [6, 7], [2, 8], [6, 9]).edge(z, "w", "door", [5, 8], [5, 12]);
  a.edge(z, "s", "window", [1, 13], [3, 13], [6, 13]).edge(z, "n", "window", [1, 4], [3, 4]);
  a.piece("sofa", 0, 5, z, "e").piece("tv", 3, 5, z, "w").piece("bookcase", 4, 4, z, "s");
  a.piece("bed", 0, 12, z, "e").piece("wardrobe", 4, 9, z, "w");
  a.piece("kitchen_stove", 7, 10, z, "w").piece("kitchen_sink", 7, 11, z, "w");
  a.piece("kitchen_fridge", 5, 11, z, "e");
  a.piece("toilet_clean", 7, 12, z, "w").piece("bath", 7, 13, z, "w");
  a.ceiling(2, 6, z).ceiling(2, 11, z);
}

function tenement(v: "a" | "b" | "c" = "a"): Draft {
  const TOP = v === "b" ? 3 : v === "c" ? 5 : 4;
  const a = new Draft(
    v === "b"
      ? dense(
          "tenement-b",
          "Tenement over a chip shop",
          "structure",
          ["s", "n"],
          ["nest", "den"],
          "A three-storey rendered walk-up, the close on the other side: a chip shop on the street; above, two bedsits a floor (one on the street with its box room, one at the back), a shared bathroom off the hall. The back court behind.",
          "tenement",
        )
      : v === "c"
        ? dense(
            "tenement-c",
            "Tenement over a pawnbroker",
            "structure",
            ["s", "n"],
            ["nest", "den"],
            "A five-storey stone walk-up over a pawnbroker: a flat on each floor turned the other way (the living room at the back, the bedroom on the street with its own bathroom, the kitchen off the hall). The back court behind.",
            "tenement",
          )
        : dense(
            "tenement",
            "Tenement over a shop",
            "structure",
            ["s", "n"],
            ["nest", "den"],
            "A narrow four-storey walk-up in brick: a deli on the street, the close beside it (the street door, the stair at the back up to the roof, a back door to the court); a flat on each floor above (the living room on the street, the bedroom at the back, a kitchen and a bathroom off the hall). Behind, the back court: bins, a washing line, a burning barrel.",
          ),
    8,
    16,
    0,
    TOP + 2,
    "pavement",
  );
  const ext = v === "b" ? "plaster" : v === "c" ? "stone" : "brick",
    W = `wood/${ext}/plaster`,
    T = `tile/${ext}/plaster`,
    Cc = `concrete/${ext}/plaster`;
  a.fl(0, 0, 0, 7, 3, "concrete"); // the court
  // The close: the stair at the back, every level to the roof.
  for (let z = 0; z <= TOP; z++) a.room(z, 5, 4, 7, 7, Cc);
  a.stairwell(5, 4, 0, TOP);
  a.more(0, 5, 8, 7, 13, Cc); // the close runs to the street
  a.edge(0, "s", "door", [6, 13]).edge(0, "n", "door", [7, 4]);
  // The shop.
  a.room(0, 0, 4, 4, 13, T);
  a.edge(0, "s", "door", [2, 13])
    .edge(0, "s", "glass", [1, 13], [3, 13])
    .edge(0, "n", "door", [1, 4]);
  if (v === "b") {
    a.piece("kitchen_stove", 0, 5, 0, "e").piece("kitchen_stove", 0, 6, 0, "e");
    a.piece("kitchen_fridge", 0, 7, 0, "e").piece("fastfood_counter", 2, 6, 0, "s");
    a.piece("booth", 0, 11, 0, "e").piece("cafe_table", 3, 11, 0, "s");
  } else if (v === "c") {
    a.piece("shelf_wall", 0, 5, 0, "e")
      .piece("shelf_wall", 0, 6, 0, "e")
      .piece("shelf_wall", 0, 7, 0, "e");
    a.piece("checkout_counter", 2, 9, 0, "s").piece("filing_cabinet", 4, 5, 0, "w");
    a.piece("medicine_cabinet", 0, 10, 0, "e");
  } else {
    a.piece("drinks_fridge", 0, 5, 0, "e").piece("drinks_fridge", 0, 6, 0, "e");
    a.piece("shelf_wall", 0, 8, 0, "e").piece("shelf_wall", 0, 9, 0, "e");
    a.piece("checkout_counter", 3, 9, 0, "w").piece("shelf_gondola", 2, 6, 0, "s");
    a.piece("pallet_boxes", 4, 4, 0, "s");
  }
  a.ceiling(2, 8, 0).ceiling(6, 10, 0);
  for (let z = 1; z < TOP; z++)
    if (v === "b") tenementBedsits(a, z, W, T);
    else if (v === "c") tenementFlatC(a, z, W, T);
    else tenementFlat(a, z, W, T);
  // The roof, the stair house.
  a.fl(TOP, 0, 4, 4, 13, "roof")
    .fl(TOP, 5, 8, 7, 13, "roof")
    .fl(TOP + 1, 5, 4, 7, 7, "roof");
  a.piece("cooling_unit", 2, 6, TOP, "s").piece("satellite_dish", 1, 11, TOP, "s");
  // The court.
  a.piece("wheelie_bins", 0, 0, 0, "s").piece("wheelie_bins", 1, 0, 0, "s");
  a.piece("rotary_clothesline", 4, 1, 0, "s").piece("burning_barrel", 6, 1, 0, "s");
  a.lamp(6, 14, 0, "n").lamp(7, 3, 0, "s");
  a.node("vampire", [2, 7, TOP - 1], [2, 10, TOP - 2])
    .node("thrall", [6, 10, 0], [3, 7, 0], [6, 2, 0])
    .node("patrol", [4, 14, 0], [2, 2, 0]);
  if (v === "b") a.mirror();
  if (v === "b") a.sign(5, 13, 0, "s", 3, "FISH BAR", "#1a3a7a", "#f0e020");
  else if (v === "c") a.sign(2, 13, 0, "s", 3, "PAWN", "#2a2a2a", "#e8c040");
  else a.sign(2, 13, 0, "s", 3, "DELI", "#6a2a1a", "#f0e0c0");
  return a;
}

// ---------------------------------------------------------------------------
// Office block

/** The office's floors as cellular offices (b): a corridor, rooms off it on both sides. */
function officeCells(a: Draft, z: number, ext: string) {
  const I = `indoor/${ext}/plaster`;
  a.room(z, 1, 6, 14, 7, `tile/${ext}/plaster`); // corridor
  a.room(z, 4, 2, 7, 5, I).room(z, 8, 2, 11, 5, I);
  a.edge(z, "s", "door", [5, 5], [10, 5]).edge(z, "n", "window", [5, 2], [6, 2], [9, 2], [10, 2]);
  const south: [number, number][] = [
    [1, 4],
    [5, 7],
    [8, 10],
    [11, 14],
  ];
  for (const [x0, x1] of south) {
    a.room(z, x0, 8, x1, 13, I);
    a.edge(z, "n", "door", [x0 + 1, 8]);
    const mid = x0 + Math.floor((x1 - x0) / 2);
    a.edge(z, "s", "window", [mid === x0 ? mid + 1 : mid, 13]);
    a.piece("desk_set_computer", mid, 11, z, "n").piece("filing_cabinet", x1, 8, z, "w");
    if (x1 - x0 >= 3) a.piece("desk_set_laptop", x1 - 1, 12, z, "n");
  }
  a.piece("dining_glass", 5, 3, z, "s").piece("desk_set_papers", 9, 3, z, "s");
  a.piece("filing_cabinet", 11, 2, z, "w");
  a.edge(z, "w", "window", [1, 10]).edge(z, "e", "window", [14, 10]);
  a.ceiling(7, 6, z);
}

function office(v: "a" | "b" | "c" = "a"): Draft {
  const TOP = v === "b" ? 7 : v === "c" ? 3 : 5;
  const a = new Draft(
    v === "b"
      ? dense(
          "office-b",
          "Office tower over a bank",
          "structure",
          ["s", "n"],
          ["nest", "haven"],
          "A seven-storey glass office tower: a bank on the street (the counter, the queue, the safe room); above, cellular offices off a corridor on every floor (a room each, a desk and a cabinet), a stair at each end up to the roof.",
          "office",
        )
      : v === "c"
        ? dense(
            "office-c",
            "Office block, abandoned",
            "structure",
            ["s", "n"],
            ["nest", "haven"],
            "A three-storey brick office block, empty for years: the floors stripped to concrete and open from wall to wall (partitions gone, pallets, rubble, a few desks left), squatters in the lobby. A stair at each end up to the roof.",
            "office",
          )
        : dense(
            "office",
            "Office block",
            "structure",
            ["s", "n"],
            ["nest", "haven"],
            "A five-storey office block, concrete and glass: the lobby with its security desk, a café and the server room on the street; above, open-plan floors of desks in back-to-back rows (low cover in lines), a meeting room, the toilets and a kitchen on the north side, a stair at each end up to the roof (plant, the high ground). Some floors are let, some empty.",
          ),
    16,
    16,
    0,
    TOP + 2,
    "pavement",
  );
  const ext = v === "c" ? "brick" : "concrete",
    T = `tile/${ext}/plaster`,
    I = `indoor/${ext}/plaster`,
    Cc = `concrete/${ext}/plaster`;
  for (let z = 0; z <= TOP; z++) {
    a.room(z, 1, 2, 3, 5, Cc).room(z, 12, 2, 14, 5, Cc);
    a.edge(z, "s", "door", [2, 5], [13, 5]);
  }
  a.stairwell(1, 2, 0, TOP).stairwell(12, 2, 0, TOP);
  const glassRun = (z: number) =>
    a.edge(
      z,
      "s",
      "glass",
      ...[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map((x) => [x, 13] as [number, number]),
    );
  for (let z = 1; z < TOP; z++) {
    if (v === "b") {
      officeCells(a, z, ext);
      continue;
    }
    if (v === "c") {
      // Stripped: one floor from wall to wall.
      a.room(z, 1, 6, 14, 13, Cc).more(z, 4, 2, 11, 5, Cc);
      a.edge(z, "s", "window", [3, 13], [6, 13], [9, 13], [12, 13]).edge(
        z,
        "n",
        "window",
        [6, 2],
        [9, 2],
      );
      a.edge(z, "w", "window", [1, 9]).edge(z, "e", "window", [14, 9]);
      a.piece("pallet_boxes", 4, 3, z, "s").piece("rubble_pile", 9, 9, z, "s");
      a.piece("desk_set_papers", 6, 11, z, "s").piece("trash_pile", 12, 11, z, "s");
      a.piece(z === 1 ? "mattress_dumped" : "pallet_sacks", 11, 2, z, "s");
      a.piece("desk_set_computer", 3, 8, z, "s");
      a.ceiling(7, 8, z);
      continue;
    }
    const empty = z === 3;
    a.room(z, 1, 6, 14, 13, I); // the open-plan floor
    a.room(z, 4, 2, 7, 5, I).room(z, 8, 2, 9, 5, T).room(z, 10, 2, 11, 5, T);
    a.edge(z, "s", "door", [5, 5], [8, 5], [10, 5]);
    a.edge(z, "n", "window", [5, 2], [6, 2]);
    glassRun(z);
    a.edge(z, "w", "window", [1, 8], [1, 11]).edge(z, "e", "window", [14, 8], [14, 11]);
    a.piece("toilet_clean", 8, 2, z, "s").piece("basin", 9, 2, z, "s");
    a.piece("kitchen_counter", 10, 2, z, "s").piece("kitchen_fridge", 11, 2, z, "s");
    if (empty) {
      a.piece("pallet_boxes", 3, 9, z, "s").piece("pallet_boxes", 9, 10, z, "s");
      a.piece("rubble_pile", 12, 8, z, "s").piece("desk_set_papers", 6, 11, z, "s");
    } else {
      a.piece("dining_glass", 5, 3, z, "s");
      for (const x of [2, 3, 4, 7, 8, 11, 12, 13]) {
        a.piece(x % 2 ? "desk_set_computer" : "desk_set_laptop", x, 9, z, "n");
        a.piece(x % 3 ? "desk_set_computer" : "desk_set_papers", x, 10, z, "s");
      }
      a.piece("filing_cabinet", 1, 6, z, "s").piece("filing_cabinet", 14, 6, z, "s");
    }
    a.ceiling(5, 8, z).ceiling(10, 11, z);
  }
  // The street level.
  a.room(0, 4, 2, 11, 5, T); // the back hall
  a.edge(0, "n", "door", [7, 2]);
  a.piece("wheelie_bins", 4, 2, 0, "s").piece("pallet_boxes", 11, 2, 0, "w");
  a.edge(0, "s", "slide", [7, 13], [8, 13]);
  if (v === "b") {
    // The bank: one hall across the front, the counters, the safe room in the corner.
    a.room(0, 1, 6, 10, 13, T).more(0, 11, 6, 14, 9, T);
    a.edge(0, "s", "glass", [2, 13], [3, 13], [4, 13], [5, 13], [6, 13], [9, 13]);
    a.edge(0, "s", "door", [7, 5]);
    for (const x of [2, 5]) a.piece("checkout_counter", x, 8, 0, "s");
    a.piece("waiting_chairs", 1, 11, 0, "e").piece("atm", 10, 14, 0, "s");
    a.piece("desk_set_computer", 12, 7, 0, "s").piece("desk_set_papers", 13, 7, 0, "s");
    a.room(0, 11, 10, 14, 13, Cc); // the safe room
    a.edge(0, "n", "door", [12, 10]);
    a.piece("filing_cabinet", 14, 11, 0, "w").piece("filing_cabinet", 14, 12, 0, "w");
    a.piece("shelf_wall", 11, 13, 0, "n");
    a.ceiling(7, 9, 0).ceiling(2, 10, 0).ceiling(12, 8, 0);
  } else {
    a.room(0, 5, 6, 10, 13, T); // lobby
    a.edge(0, "s", "glass", [6, 13], [9, 13]).edge(0, "n", "open", [7, 6], [8, 6]);
    a.piece("clinic_reception", 9, 9, 0, "w").piece("waiting_chairs", 5, 10, 0, "e");
    a.room(0, 1, 6, 4, 13, `wood/${ext}/plaster`); // café
    a.edge(0, "s", "door", [2, 13]).edge(0, "s", "glass", [3, 13]).edge(0, "e", "door", [4, 8]);
    a.room(0, 11, 6, 14, 13, T); // server room
    a.edge(0, "w", "door", [11, 7]).edge(0, "e", "window", [14, 9]);
    if (v === "c") {
      a.piece("mattress_dumped", 5, 12, 0, "e").piece("burning_barrel", 8, 9, 0, "s");
      a.piece("trash_bags", 1, 7, 0, "e").piece("rubble_pile", 3, 11, 0, "s");
      a.piece("server_row", 13, 7, 0, "w").piece("trash_pile", 12, 12, 0, "s");
    } else {
      a.piece("coffee_counter", 1, 7, 0, "e").piece("cafe_table", 3, 10, 0, "s");
      a.piece("cafe_table", 2, 12, 0, "s");
      a.piece("server_row", 13, 7, 0, "w").piece("server_row", 13, 10, 0, "w");
      a.piece("cooling_unit", 14, 13, 0, "n").piece("ops_console", 11, 12, 0, "n");
    }
    a.ceiling(7, 9, 0).ceiling(2, 9, 0).ceiling(12, 9, 0);
  }
  // The roof.
  a.fl(TOP, 4, 2, 11, 5, "roof").fl(TOP, 1, 6, 14, 13, "roof");
  a.fl(TOP + 1, 1, 2, 3, 5, "roof").fl(TOP + 1, 12, 2, 14, 5, "roof");
  a.piece("cooling_unit", 5, 8, TOP, "s").piece("cooling_unit", 6, 8, TOP, "s");
  a.piece("generator", 9, 11, TOP, "s").piece("storage_tank", 11, 7, TOP, "s");
  a.piece("satellite_dish", 3, 12, TOP, "s");
  a.piece("dumpster_overflow", 4, 0, 0, "s").piece("wheelie_bins", 10, 0, 0, "s");
  a.lamp(7, 1, 0, "s").lamp(2, 14, 0).lamp(13, 14, 0);
  a.node("vampire", [6, 7, TOP - 1], [12, 12, TOP - 1])
    .node("elder", [5, 4, TOP - 1])
    .node("thrall", [7, 8, 0], [12, 8, 0], [7, 7, TOP - 2], [8, 12, 1])
    .node("patrol", [8, 14, 0], [8, 1, 0], [8, 9, TOP]);
  if (v === "b") a.sign(3, 13, 0, "s", 3, "BANK", "#1a2a5a", "#e8d070");
  return a;
}

// ---------------------------------------------------------------------------
// Nightclub

function club(): Draft {
  const a = new Draft(
    dense(
      "club",
      "Nightclub",
      "structure",
      ["s", "n"],
      ["nest", "den"],
      "A nightclub in a blacked-out two-storey building: the doors into a foyer (the cloakroom, the toilets), the lounge bar behind with booths; stairs down to the dance floor, its bar and the DJ, and the back room where they feed; the stair up to the office and the VIP room. A fire door into the alley.",
    ),
    16,
    16,
    1,
    3,
    "pavement",
  );
  const ext = "brick",
    W = `wood/${ext}/plaster`,
    T = `tile/${ext}/plaster`;
  // The street level.
  a.room(1, 4, 10, 9, 13, T); // foyer
  a.edge(1, "s", "door", [6, 13], [7, 13]);
  a.room(1, 10, 10, 12, 13, W); // cloakroom
  a.edge(1, "w", "door", [10, 11]).edge(1, "w", "open", [10, 12], [10, 13]);
  a.piece("checkout_counter", 10, 12, 1, "w").piece("shelf_wall", 12, 11, 1, "w");
  a.room(1, 13, 10, 14, 13, T); // toilets
  a.edge(1, "n", "door", [13, 10]);
  a.piece("toilet_grimy", 14, 12, 1, "w").piece("toilet_grimy", 14, 13, 1, "w");
  a.piece("basin", 14, 10, 1, "w");
  a.room(1, 1, 10, 3, 13, W); // the door staff's room
  a.edge(1, "e", "door", [3, 11]);
  a.piece("desk_set_papers", 1, 11, 1, "e").piece("chair", 1, 13, 1, "e");
  a.room(1, 1, 2, 14, 9, W); // lounge bar
  a.edge(1, "s", "open", [6, 9], [7, 9]).edge(1, "n", "door", [2, 2]);
  for (const x of [4, 6, 8]) a.piece("coffee_counter", x, 4, 1, "s");
  a.piece("wine_wall", 4, 2, 1, "s")
    .piece("wine_wall", 5, 2, 1, "s")
    .piece("wine_wall", 7, 2, 1, "s");
  a.piece("booth", 1, 6, 1, "e").piece("booth", 1, 8, 1, "e").piece("booth", 13, 6, 1, "w");
  a.piece("cafe_table", 4, 7, 1, "s").piece("cafe_table", 9, 7, 1, "s");
  // Down to the dance floor (13, 3–4), up to the office (1, 3–4).
  a.flight(0, 12, 3, "n");
  a.flight(1, 1, 3, "n");
  a.ceiling(6, 6, 1).ceiling(7, 11, 1);
  // The dance floor (level 0).
  a.room(0, 1, 2, 14, 13, "wood/brick/brick");
  a.piece("control_panel", 7, 2, 0, "s").piece("control_panel", 8, 2, 0, "s");
  a.piece("coffee_counter", 12, 7, 0, "w").piece("coffee_counter", 12, 9, 0, "w");
  a.piece("wine_wall", 14, 7, 0, "w").piece("wine_wall", 14, 9, 0, "w");
  a.piece("booth", 1, 4, 0, "e").piece("booth", 1, 6, 0, "e").piece("booth", 1, 9, 0, "e");
  a.piece("cafe_table", 3, 3, 0, "s")
    .piece("cafe_table", 10, 12, 0, "s")
    .piece("cafe_table", 7, 12, 0, "s");
  a.room(0, 1, 12, 5, 13, "concrete/brick/plaster"); // the back room
  a.edge(0, "n", "door", [4, 12]);
  a.piece("feeding_chair", 1, 13, 0, "n").piece("blood_fridge", 5, 13, 0, "n");
  a.piece("coffin_modern", 3, 13, 0, "n");
  a.ceiling(7, 7, 0).ceiling(3, 13, 0);
  // Upstairs (level 2): the office, the VIP room.
  a.room(2, 1, 2, 3, 6, W); // landing
  a.room(2, 4, 2, 8, 6, W); // office
  a.room(2, 9, 2, 14, 9, `indoor/${ext}/plaster`); // VIP room
  a.edge(2, "e", "door", [3, 4]).edge(2, "e", "door", [8, 5]);
  a.edge(2, "n", "window", [6, 2], [11, 2], [12, 2]);
  a.piece("desk_set_computer", 6, 3, 2, "s").piece("filing_cabinet", 8, 2, 2, "s");
  a.piece("chesterfield", 10, 8, 2, "n").piece("chesterfield", 13, 4, 2, "w");
  a.piece("cafe_table", 11, 5, 2, "s").piece("wine_wall", 14, 8, 2, "w");
  a.fl(3, 1, 2, 14, 9, "roof").fl(2, 1, 10, 14, 13, "roof");
  a.piece("cooling_unit", 4, 12, 2, "s").piece("cooling_unit", 10, 11, 2, "s");
  a.piece("dumpster_overflow", 5, 0, 1, "s").piece("trash_bags", 3, 0, 1, "s");
  a.lamp(2, 1, 1, "s").lamp(6, 14, 1, "n");
  a.node("elder", [3, 12, 0])
    .node("vampire", [7, 7, 0], [11, 6, 2], [6, 10, 0])
    .node("thrall", [6, 11, 1], [10, 6, 1], [11, 8, 0], [4, 5, 2])
    .node("patrol", [5, 14, 1], [10, 1, 1]);
  a.sign(6, 13, 1, "s", 4, "CLUB NOX", "#101010", "#ff3aa0");
  return a;
}

// ---------------------------------------------------------------------------
// Pub

function pub(v: "a" | "b" | "c" = "a"): Draft {
  const a = new Draft(
    v === "b"
      ? dense(
          "pub-b",
          "Pub with a function room",
          "structure",
          ["s", "n"],
          ["nest", "den"],
          "A rendered pub: one bar room round an island bar (drinkers on both sides), the toilets off it, booths down the wall; upstairs, not a flat but the function room (long tables, its own bar). The cellar below, the beer garden behind.",
          "pub",
        )
      : v === "c"
        ? dense(
            "pub-c",
            "Pub, boarded up",
            "structure",
            ["s", "n"],
            ["nest", "den"],
            "A corner pub shut and boarded, the other way round: the bar room knocked through to the old kitchen and toilets, the counter still there, rubbish and a mattress; the flat over it squatted; the cellar kept by the house (coffins behind the barrels). The beer garden gone to weeds.",
            "pub",
          )
        : dense(
            "pub",
            "Pub",
            "structure",
            ["s", "n"],
            ["nest", "den"],
            "A corner pub, brick: the bar room on the street (the counter, the bottles behind, booths, a pool table), the kitchen and the toilets at the back, the cellar below (barrels, and coffins behind them), the landlord's flat above; a beer garden behind.",
          ),
    8,
    16,
    1,
    3,
    "pavement",
  );
  const ext = v === "b" ? "plaster" : "brick",
    W = `wood/${ext}/plaster`,
    T = `tile/${ext}/plaster`,
    B = "concrete/concrete/brick";
  a.fl(1, 0, 0, 7, 3, v === "c" ? "dirt" : "concrete");
  a.room(1, 5, 4, 7, 7, W); // stair hall: down to the cellar, up to the flat, a landing between
  a.edge(1, "n", "door", [7, 4]).edge(1, "s", "door", [7, 7]);
  a.stairwell(5, 4, 0, 2);
  // The street level.
  if (v === "b") {
    a.room(1, 0, 8, 7, 13, W).more(1, 0, 7, 4, 7, W).more(1, 2, 4, 4, 6, W); // bar room
    a.room(1, 0, 4, 1, 6, T); // toilets
    a.edge(1, "e", "door", [1, 5]).edge(1, "s", "door", [3, 13]);
    a.edge(1, "s", "window", [1, 13], [2, 13], [4, 13], [5, 13]);
    a.piece("coffee_counter", 2, 9, 1, "n").piece("coffee_counter", 2, 10, 1, "s");
    a.piece("wine_wall", 4, 4, 1, "s").piece("booth", 7, 9, 1, "w").piece("booth", 7, 11, 1, "w");
    a.piece("cafe_table", 3, 5, 1, "s").piece("cafe_table", 0, 12, 1, "e");
    a.piece("toilet_grimy", 0, 4, 1, "e").piece("basin", 0, 6, 1, "e");
    a.ceiling(3, 11, 1).ceiling(3, 5, 1);
  } else {
    if (v === "c")
      a.room(1, 0, 8, 7, 13, W).more(1, 0, 4, 4, 7, W); // knocked through
    else {
      a.room(1, 0, 8, 7, 13, W); // bar room
      a.room(1, 0, 4, 2, 7, T); // toilets
      a.room(1, 3, 4, 4, 7, T); // kitchen
      a.edge(1, "s", "door", [1, 7], [4, 7]).edge(1, "n", "door", [4, 4]);
    }
    a.edge(1, "s", "door", [6, 13]).edge(1, "s", "window", [1, 13], [2, 13], [4, 13]);
    a.piece("wine_wall", 2, 8, 1, "s").piece("wine_wall", 3, 8, 1, "s");
    a.piece("coffee_counter", 1, 10, 1, "s").piece("coffee_counter", 3, 10, 1, "s");
    if (v === "c") {
      a.piece("mattress_dumped", 0, 13, 1, "n").piece("rubble_pile", 4, 6, 1, "s");
      a.piece("trash_bags", 6, 12, 1, "w").piece("armchair_dumped", 1, 5, 1, "e");
      a.piece("kitchen_counter_cluttered", 4, 4, 1, "s");
    } else {
      a.piece("booth", 0, 12, 1, "e").piece("billiard_table", 3, 12, 1, "n");
      a.piece("cafe_table", 6, 10, 1, "s").piece("cafe_table", 6, 12, 1, "s");
      a.piece("toilet_grimy", 0, 4, 1, "e").piece("toilet_grimy", 0, 5, 1, "e");
      a.piece("basin", 2, 4, 1, "w");
      a.piece("kitchen_fridge", 3, 4, 1, "e").piece("kitchen_stove", 3, 5, 1, "e");
      a.piece("kitchen_counter", 3, 6, 1, "e");
    }
    a.ceiling(3, 11, 1).ceiling(4, 6, 1);
  }
  // The cellar.
  a.room(0, 0, 4, 7, 13, B);
  for (const [x, y] of [
    [0, 5],
    [0, 6],
    [0, 7],
    [2, 4],
  ] as [number, number][])
    a.piece("chemical_drums", x, y, 0, x === 0 ? "e" : "s");
  a.piece("pallet_boxes", 3, 4, 0, "s").piece("ibc_tank", 4, 4, 0, "s");
  a.piece("coffin_antique", 0, 12, 0, "e").piece("coffin_antique", 3, 13, 0, "n");
  if (v === "c") a.piece("coffin_modern", 5, 11, 0, "e").piece("blood_fridge", 7, 9, 0, "w");
  a.piece("candle_stand", 7, 13, 0, "w");
  a.ceiling(3, 9, 0);
  // Upstairs (level 2).
  a.room(2, 5, 4, 7, 7, W); // landing
  if (v === "b") {
    // The function room.
    a.room(2, 0, 8, 7, 13, W).more(2, 0, 4, 4, 7, W);
    a.edge(2, "s", "door", [7, 7]);
    a.edge(2, "s", "window", [1, 13], [3, 13], [5, 13]).edge(2, "n", "window", [1, 4], [3, 4]);
    a.piece("dining_long", 1, 9, 2, "s").piece("dining_long", 4, 9, 2, "s");
    a.piece("dining_long", 1, 12, 2, "n").piece("dining_long", 4, 12, 2, "n");
    a.piece("coffee_counter", 0, 5, 2, "e");
    a.ceiling(3, 10, 2);
  } else {
    a.room(2, 0, 4, 2, 7, W); // bedroom
    a.room(2, 3, 4, 4, 7, T); // bathroom
    a.room(2, 0, 8, 7, 13, W); // living room and kitchen
    a.edge(2, "s", "door", [7, 7], [1, 7]).edge(2, "w", "door", [5, 6]);
    a.edge(2, "s", "window", [1, 13], [3, 13], [5, 13]).edge(2, "n", "window", [1, 4]);
    if (v === "c") {
      a.piece("mattress_dumped", 0, 5, 2, "e").piece("toilet_grimy", 4, 4, 2, "w");
      a.piece("trash_pile", 3, 10, 2, "w").piece("armchair_dumped", 0, 10, 2, "e");
    } else {
      a.piece("bed", 0, 5, 2, "e");
      a.piece("toilet_clean", 4, 4, 2, "w").piece("bath", 4, 5, 2, "w");
      a.piece("sofa", 0, 10, 2, "e").piece("tv", 3, 10, 2, "w");
      a.piece("kitchen_counter", 7, 9, 2, "w").piece("kitchen_stove", 7, 10, 2, "w");
      a.piece("kitchen_fridge", 7, 11, 2, "w");
    }
  }
  a.fl(3, 0, 4, 7, 13, "roof");
  // The beer garden.
  if (v === "c") {
    a.ob(1, "high:hedge", [0, 0], [1, 0]);
    a.piece("trash_pile", 4, 1, 1, "s").piece("picnic_table", 1, 2, 1, "s");
  } else {
    a.piece("picnic_table", 1, 1, 1, "s").piece("picnic_table", 4, 1, 1, "s");
    a.piece("patio_set", 6, 2, 1, "s");
  }
  a.piece("wheelie_bins", 7, 0, 1, "w");
  a.lamp(6, 14, 1, "n").lamp(4, 3, 1, "s");
  a.node("vampire", [2, 9, 0], [4, 12, 0])
    .node("thrall", [5, 8, 1], [1, 9, 1], [2, 11, 2], [3, 2, 1])
    .node("patrol", [3, 14, 1]);
  if (v === "c") a.mirror();
  if (v === "b") a.sign(3, 13, 1, "s", 4, "THE SWAN", "#f0f0e8", "#1a2a4a");
  else if (v === "c") a.sign(4, 13, 1, "s", 4, "THE ANCHOR", "#2a2a2a", "#8a8a80");
  else a.sign(3, 13, 1, "s", 4, "THE CROWN", "#1a3a2a", "#e8c860");
  return a;
}

// ---------------------------------------------------------------------------
// Corner shop

function shop(v: "a" | "b" | "c" = "a"): Draft {
  const a = new Draft(
    v === "b"
      ? dense(
          "shop-b",
          "Takeaway",
          "structure",
          ["s", "n"],
          ["nest"],
          "The corner unit as a takeaway, the other way round: the fryers and the counter, two booths by the window; the flat over it with its own door and stair.",
          "shop",
        )
      : v === "c"
        ? dense(
            "shop-c",
            "Launderette",
            "structure",
            ["s", "n"],
            ["nest"],
            "The corner unit as a launderette: machines down the wall, seats along the other; upstairs not a flat but the store, boxes to the ceiling.",
            "shop",
          )
        : dense(
            "shop",
            "Corner shop",
            "structure",
            ["s", "n"],
            ["nest"],
            "A corner shop with a flat over it: glass on the street, shelves, fridges, the counter by the door, the store at the back; the flat's own street door and stair beside the shop.",
          ),
    8,
    8,
    0,
    3,
    "pavement",
  );
  const ext = v === "b" ? "plaster" : "brick",
    W = `wood/${ext}/plaster`,
    T = `tile/${ext}/plaster`;
  a.room(0, 0, 1, 5, 6, T); // the shop
  a.edge(0, "s", "door", [4, 6])
    .edge(0, "s", "glass", [1, 6], [2, 6], [3, 6])
    .edge(0, "n", "door", [5, 1]);
  if (v === "b") {
    a.piece("kitchen_stove", 1, 1, 0, "s").piece("kitchen_stove", 2, 1, 0, "s");
    a.piece("kitchen_fridge", 3, 1, 0, "s").piece("fastfood_counter", 2, 3, 0, "s");
    a.piece("booth", 0, 5, 0, "e").piece("menu_board", 5, 3, 0, "w");
  } else if (v === "c") {
    for (const y of [2, 3, 4, 5]) a.piece("washing_machine", 0, y, 0, "e");
    a.piece("waiting_chairs", 5, 3, 0, "w").piece("trash_bags", 3, 1, 0, "s");
  } else {
    a.piece("drinks_fridge", 1, 1, 0, "s").piece("drinks_fridge", 2, 1, 0, "s");
    a.piece("shelf_wall", 0, 3, 0, "e")
      .piece("shelf_wall", 0, 4, 0, "e")
      .piece("shelf_wall", 0, 5, 0, "e");
    a.piece("shelf_gondola", 2, 3, 0, "s").piece("shelf_gondola", 3, 3, 0, "s");
    a.piece("checkout_counter", 5, 4, 0, "w").piece("news_rack", 3, 5, 0, "s");
  }
  a.room(0, 6, 1, 7, 6, W); // the stair
  a.edge(0, "s", "door", [6, 6]);
  a.flight(0, 7, 3, "n");
  a.ceiling(2, 4, 0);
  // Upstairs.
  a.room(1, 6, 1, 7, 6, W); // landing
  if (v === "c") {
    a.room(1, 0, 1, 5, 6, `concrete/${ext}/plaster`); // the store
    a.edge(1, "w", "door", [6, 5]).edge(1, "s", "window", [2, 6], [3, 6]);
    a.piece("pallet_boxes", 0, 1, 1, "s").piece("pallet_boxes", 1, 1, 1, "s");
    a.piece("pallet_sacks", 0, 3, 1, "e").piece("pallet_boxes", 3, 3, 1, "s");
    a.piece("shelf_wall", 5, 1, 1, "s").piece("pallet_racking", 0, 6, 1, "n");
  } else {
    a.room(1, 0, 1, 3, 3, W); // bedroom
    a.room(1, 4, 1, 5, 2, T); // bathroom
    a.room(1, 0, 4, 5, 6, W).more(1, 4, 3, 5, 3, W); // living room and kitchen
    a.edge(1, "w", "door", [6, 5]).edge(1, "s", "door", [1, 3]).edge(1, "s", "door", [4, 2]);
    a.edge(1, "s", "window", [1, 6], [2, 6], [3, 6]).edge(1, "n", "window", [1, 1], [2, 1]);
    a.piece("bed", 2, 1, 1, "w").piece("toilet_clean", 5, 1, 1, "w");
    a.piece("kitchen_counter", 0, 4, 1, "e").piece("kitchen_stove", 0, 5, 1, "e");
    a.piece("sofa_modern", 3, 6, 1, "n");
  }
  a.fl(2, 0, 1, 7, 6, "roof");
  a.piece("wheelie_bins", 7, 0, 0, "w").piece("pallet_boxes", 0, 0, 0, "e");
  a.lamp(4, 7, 0, "n");
  a.node("vampire", [1, 5, 1]).node("thrall", [2, 5, 0], [4, 2, 0]).node("patrol", [2, 7, 0]);
  if (v === "b") a.mirror();
  if (v === "b") a.sign(5, 6, 0, "s", 3, "TAKEAWAY", "#a01a1a", "#f0e020");
  else if (v === "c") a.sign(2, 6, 0, "s", 3, "LAUNDERETTE", "#1a3a6a", "#e0f0ff");
  else a.sign(2, 6, 0, "s", 3, "MINI MART", "#2a6a3a", "#f0f0e0");
  return a;
}

// ---------------------------------------------------------------------------
// Lock-ups

function storage(): Draft {
  const a = new Draft(
    both(
      "storage",
      "Lock-ups",
      "structure",
      ["s"],
      ["nest"],
      "Four lock-up garages along the back of a yard, the attendant's hut at the end; a chain-link fence on the street either side of the gate. Behind the roller doors: two cars, junk, a mattress someone sleeps on, and in one, coffins and a blood fridge.",
    ),
    16,
    8,
    0,
    2,
    "tarmac",
  );
  const M = "concrete/metal/plaster";
  // Four units three wide, the roller door over two columns, the third for what's kept.
  for (const x of [0, 3, 6, 9]) {
    a.room(0, x, 0, x + 2, 3, M);
    a.edge(0, "s", "garage", [x, 3], [x + 1, 3]);
  }
  a.car("car", 0, 0, 0, "y", 1, "concrete").car("car", 9, 0, 0, "y", 1, "concrete");
  a.piece("pallet_boxes", 2, 0, 0, "s");
  a.piece("mattress_dumped", 5, 1, 0, "w").piece("trash_bags", 5, 3, 0, "w");
  a.piece("coffin_modern", 8, 0, 0, "w").piece("blood_fridge", 8, 2, 0, "w");
  a.piece("candle_stand", 8, 3, 0, "w");
  a.piece("workbench", 11, 0, 0, "s");
  // The attendant's hut at the end.
  a.room(0, 12, 0, 15, 3, "concrete/brick/plaster");
  a.edge(0, "s", "door", [13, 3]).edge(0, "s", "window", [14, 3]);
  a.piece("desk_set_papers", 15, 1, 0, "w").piece("filing_cabinet", 12, 0, 0, "s");
  a.fl(1, 0, 0, 15, 3, "roof");
  // The yard; the fence on the street, the gate between.
  a.piece("chainlink_fence", 0, 7, 0, "s").piece("chainlink_torn", 2, 7, 0, "s");
  a.piece("chainlink_fence", 12, 7, 0, "s").piece("chainlink_fence", 14, 7, 0, "s");
  a.piece("burning_barrel", 5, 5, 0, "s").piece("wheelie_bins", 15, 5, 0, "w");
  a.lamp(2, 5, 0).lamp(12, 5, 0);
  a.node("vampire", [7, 1, 0]).node("thrall", [8, 5, 0], [4, 2, 0]).node("patrol", [8, 7, 0]);
  return a;
}

// ---------------------------------------------------------------------------
// Back court, pocket plaza (open)

function court(): Draft {
  const a = new Draft(
    both(
      "court",
      "Back court",
      "open",
      ["s", "n", "e", "w"],
      [],
      "A back court between buildings: skips and bins along the walls, a washing line, pallets, a burning barrel, a mattress dumped against the back wall.",
    ),
    8,
    8,
    0,
    1,
    "concrete",
  );
  a.fl(0, 0, 7, 7, 7, "pavement");
  a.piece("dumpster_overflow", 0, 0, 0, "s").piece("dumpster_overflow", 1, 0, 0, "s");
  a.piece("wheelie_bins", 6, 0, 0, "s").piece("wheelie_bins", 7, 2, 0, "w");
  a.piece("mattress_dumped", 4, 0, 0, "s").piece("pallet_boxes", 0, 4, 0, "e");
  a.piece("pallet_sacks", 0, 5, 0, "e").piece("burning_barrel", 4, 4, 0, "s");
  a.piece("rotary_clothesline", 2, 3, 0, "s").piece("trash_pile", 7, 5, 0, "w");
  a.node("thrall", [4, 3, 0]).node("patrol", [3, 6, 0]);
  return a;
}

function plaza(): Draft {
  const a = new Draft(
    dense(
      "plaza",
      "Pocket plaza",
      "open",
      ["s", "n", "e", "w"],
      [],
      "A paved pocket plaza between buildings: trees in a row, benches under them, a coffee kiosk, the sculpture, a bus shelter on the street.",
    ),
    16,
    8,
    0,
    2,
    "pavement",
  );
  a.ob(0, "high:tree", [2, 2], [6, 2], [10, 2], [14, 2]);
  a.piece("bench", 3, 2, 0, "s").piece("bench", 7, 2, 0, "s").piece("bench", 11, 2, 0, "s");
  a.piece("sculpture", 8, 4, 0, "s");
  a.room(0, 12, 4, 13, 5, "tile/metal/plaster"); // the kiosk
  a.edge(0, "w", "slide", [12, 4], [12, 5]).edge(0, "n", "door", [13, 4]);
  a.piece("coffee_counter", 13, 5, 0, "w");
  a.fl(1, 12, 4, 13, 5, "roof");
  a.piece("cafe_table", 10, 5, 0, "s").piece("cafe_table", 10, 4, 0, "w");
  a.piece("bus_shelter", 2, 6, 0, "s").piece("wheelie_bins", 15, 0, 0, "s");
  a.piece("a_frame_sign", 11, 6, 0, "s");
  a.lamp(5, 5, 0).lamp(15, 6, 0);
  a.node("patrol", [8, 6, 0], [4, 4, 0]).node("thrall", [11, 4, 0]);
  return a;
}

// ---------------------------------------------------------------------------
// Versions: the club, the lock-ups, the court, the plaza

/** The club in a warehouse: one hall at street level, the dance floor under the roof. */
function clubB(): Draft {
  const a = new Draft(
    dense(
      "club-b",
      "Warehouse club",
      "structure",
      ["s", "n"],
      ["nest", "den"],
      "A club in an old metal-clad warehouse, all on the street level: the doors into a foyer (the cloakroom, the toilets, the door staff), then one hall under the roof (the bar down one side, the DJ at the end, booths along the other wall), the back room where they feed; a fire door into the alley.",
      "club",
    ),
    16,
    16,
    0,
    2,
    "pavement",
  );
  const H = "concrete/metal/brick",
    T = "tile/metal/plaster",
    W = "wood/metal/plaster";
  a.room(0, 1, 2, 14, 10, H); // the hall
  a.edge(0, "n", "door", [5, 2]);
  a.room(0, 6, 11, 9, 13, T); // foyer
  a.edge(0, "s", "door", [7, 13], [8, 13]).edge(0, "n", "open", [7, 11], [8, 11]);
  a.room(0, 10, 11, 12, 13, W); // cloakroom
  a.edge(0, "w", "open", [10, 12], [10, 13]).edge(0, "n", "door", [11, 11]);
  a.piece("checkout_counter", 10, 12, 0, "w").piece("shelf_wall", 12, 12, 0, "w");
  a.room(0, 13, 11, 14, 13, T); // toilets
  a.edge(0, "n", "door", [13, 11]);
  a.piece("toilet_grimy", 14, 12, 0, "w").piece("toilet_grimy", 14, 13, 0, "w");
  a.piece("basin", 14, 11, 0, "w");
  a.room(0, 1, 11, 5, 13, W); // door staff
  a.edge(0, "n", "door", [3, 11]);
  a.piece("desk_set_papers", 1, 12, 0, "e").piece("chair", 5, 13, 0, "w");
  // The hall: the bar, the DJ, booths; the back room in the corner.
  a.piece("coffee_counter", 2, 4, 0, "e").piece("coffee_counter", 2, 7, 0, "e");
  a.piece("control_panel", 7, 2, 0, "s").piece("control_panel", 8, 2, 0, "s");
  a.piece("booth", 14, 7, 0, "w").piece("booth", 14, 9, 0, "w");
  a.piece("cafe_table", 6, 8, 0, "s").piece("cafe_table", 10, 6, 0, "s");
  a.room(0, 11, 2, 14, 5, "concrete/metal/plaster"); // the back room
  a.edge(0, "s", "door", [12, 5]);
  a.piece("feeding_chair", 13, 3, 0, "w").piece("blood_fridge", 14, 2, 0, "w");
  a.piece("coffin_modern", 11, 2, 0, "e");
  a.fl(1, 1, 2, 14, 13, "roof");
  a.piece("cooling_unit", 4, 6, 1, "s").piece("cooling_unit", 10, 9, 1, "s");
  a.piece("dumpster_overflow", 3, 0, 0, "s").piece("trash_bags", 7, 0, 0, "s");
  a.ceiling(7, 6, 0).ceiling(3, 12, 0).ceiling(12, 3, 0);
  a.lamp(5, 1, 0, "s").lamp(7, 14, 0, "n");
  a.node("elder", [12, 4, 0])
    .node("vampire", [8, 5, 0], [4, 8, 0])
    .node("thrall", [7, 12, 0], [11, 8, 0], [3, 3, 0])
    .node("patrol", [4, 14, 0], [10, 1, 0]);
  a.sign(7, 13, 0, "s", 4, "WAREHOUSE", "#101010", "#40e0ff");
  return a;
}

/** A kebab shop on the street, its staff door to the stair down to a club. */
function clubC(): Draft {
  const a = new Draft(
    dense(
      "club-c",
      "Kebab shop over a club",
      "structure",
      ["s", "n"],
      ["nest", "den"],
      "A kebab shop on the street, a dead unit beside it, and between them a door with no sign: a passage to the stair down to the club in the basement (the dance floor, the bar, the DJ, the back room where they feed). The office over the passage's end; a back door to the alley.",
      "club",
    ),
    16,
    16,
    1,
    2,
    "pavement",
  );
  const ext = "brick",
    W = `wood/${ext}/plaster`,
    T = `tile/${ext}/plaster`;
  // The street level.
  a.room(1, 8, 3, 9, 13, `concrete/${ext}/plaster`); // the passage
  a.edge(1, "s", "door", [8, 13]).edge(1, "n", "door", [8, 3]);
  a.flight(0, 9, 4, "n");
  a.room(1, 1, 8, 7, 13, T); // kebab shop
  a.edge(1, "s", "door", [6, 13]).edge(1, "s", "glass", [2, 13], [3, 13], [4, 13]);
  a.piece("kitchen_stove", 2, 8, 1, "s").piece("kitchen_stove", 3, 8, 1, "s");
  a.piece("kitchen_fridge", 5, 8, 1, "s").piece("fastfood_counter", 3, 10, 1, "s");
  a.piece("booth", 1, 12, 1, "e").piece("cafe_table", 6, 11, 1, "s");
  a.room(1, 1, 2, 7, 7, T); // its kitchen and store
  a.edge(1, "s", "door", [4, 7]).edge(1, "e", "door", [7, 5]);
  a.piece("kitchen_counter", 1, 3, 1, "e").piece("kitchen_sink", 1, 4, 1, "e");
  a.piece("pallet_boxes", 7, 2, 1, "w").piece("kitchen_fridge", 3, 2, 1, "s");
  a.room(1, 10, 8, 14, 13, T); // the dead unit
  a.edge(1, "s", "door", [12, 13]).edge(1, "s", "glass", [11, 13], [13, 13]);
  a.piece("trash_bags", 14, 9, 1, "w").piece("rubble_pile", 11, 10, 1, "s");
  a.room(1, 10, 2, 14, 7, W); // the club's office
  a.edge(1, "w", "door", [10, 7]).edge(1, "n", "window", [12, 2]);
  a.piece("desk_set_computer", 13, 3, 1, "w").piece("filing_cabinet", 14, 6, 1, "w");
  a.piece("chesterfield", 11, 2, 1, "s");
  a.ceiling(4, 10, 1).ceiling(8, 8, 1).ceiling(12, 4, 1);
  // The club (level 0).
  a.room(0, 1, 2, 14, 13, "wood/brick/brick");
  a.piece("control_panel", 4, 2, 0, "s").piece("control_panel", 5, 2, 0, "s");
  a.piece("coffee_counter", 12, 8, 0, "w").piece("coffee_counter", 12, 10, 0, "w");
  a.piece("booth", 1, 6, 0, "e").piece("booth", 1, 9, 0, "e").piece("booth", 1, 12, 0, "e");
  a.piece("cafe_table", 5, 11, 0, "s").piece("cafe_table", 9, 12, 0, "s");
  a.room(0, 10, 2, 14, 5, "concrete/brick/plaster"); // the back room
  a.edge(0, "s", "door", [11, 5]);
  a.piece("coffin_modern", 13, 2, 0, "s").piece("feeding_chair", 10, 2, 0, "s");
  a.piece("blood_fridge", 14, 4, 0, "w");
  a.ceiling(6, 8, 0).ceiling(12, 3, 0);
  a.fl(2, 1, 2, 14, 13, "roof");
  a.piece("dumpster_overflow", 5, 0, 1, "s").piece("wheelie_bins", 10, 1, 1, "w");
  a.lamp(9, 2, 1, "s").lamp(8, 14, 1, "n");
  a.node("elder", [12, 4, 0])
    .node("vampire", [6, 7, 0], [3, 10, 0])
    .node("thrall", [9, 10, 1], [4, 12, 1], [11, 9, 0], [12, 5, 1])
    .node("patrol", [5, 14, 1], [8, 1, 1]);
  a.sign(4, 13, 1, "s", 3, "KEBAB", "#c02010", "#f8f0d0");
  return a;
}

/** Self-storage: one building of small units off a corridor, a loading door to the yard. */
function storageB(): Draft {
  const a = new Draft(
    both(
      "storage-b",
      "Self-storage",
      "structure",
      ["s"],
      ["nest"],
      "A self-storage building: six small units off a corridor (boxes, a bike and tyres, racking, drums, and one with a coffin), a roller door to the yard for loading, the office at the end; a fence on the street.",
      "storage",
    ),
    16,
    8,
    0,
    2,
    "tarmac",
  );
  const M = "concrete/metal/plaster";
  a.room(0, 0, 3, 11, 4, M); // corridor
  a.edge(0, "s", "garage", [6, 4], [7, 4]);
  const units = [0, 2, 4, 6, 8, 10];
  for (const x of units) {
    a.room(0, x, 0, x + 1, 2, M);
    a.edge(0, "s", "door", [x, 2]);
  }
  a.piece("pallet_boxes", 0, 0, 0, "s").piece("pallet_sacks", 1, 0, 0, "s");
  a.piece("bicycle", 2, 0, 0, "s").piece("tyre_stack", 3, 0, 0, "s");
  a.piece("coffin_modern", 4, 0, 0, "s");
  a.piece("pallet_racking", 7, 0, 0, "s");
  a.piece("pallet_racking_mixed", 8, 0, 0, "s").piece("pallet_boxes", 9, 0, 0, "s");
  a.piece("chemical_drums", 10, 0, 0, "s").piece("chemical_drums", 11, 0, 0, "s");
  a.room(0, 12, 0, 15, 4, `concrete/metal/plaster`); // office
  a.edge(0, "w", "door", [12, 3]).edge(0, "s", "door", [13, 4]).edge(0, "e", "window", [15, 2]);
  a.piece("desk_set_computer", 15, 1, 0, "w").piece("filing_cabinet", 12, 0, 0, "s");
  a.fl(1, 0, 0, 15, 4, "roof");
  a.piece("chainlink_fence", 0, 6, 0, "s").piece("chainlink_fence", 2, 6, 0, "s");
  a.piece("chainlink_torn", 10, 6, 0, "s").piece("chainlink_fence", 12, 6, 0, "s");
  a.piece("chainlink_fence", 14, 6, 0, "s");
  a.piece("wheelie_bins", 0, 5, 0, "e");
  a.ceiling(5, 3, 0).ceiling(13, 2, 0);
  a.lamp(4, 5, 0).lamp(13, 5, 0, "n");
  a.node("vampire", [5, 1, 0]).node("thrall", [8, 3, 0], [14, 3, 0]).node("patrol", [8, 6, 0]);
  return a;
}

/** Railway arches: three brick vaults with roller doors, a mechanic, a store and the den. */
function storageC(): Draft {
  const a = new Draft(
    both(
      "storage-c",
      "Railway arches",
      "structure",
      ["s"],
      ["nest"],
      "Three railway arches let as units, brick vaults behind roller doors: a mechanic's (a car in, the bench, tools), a store of racking and pallets, and one the house keeps (coffins along the walls, a blood fridge, a chair). A pier between the last two.",
      "storage",
    ),
    16,
    8,
    0,
    2,
    "tarmac",
  );
  const B = "concrete/brick/brick";
  for (const x of [0, 5, 10]) {
    a.room(0, x, 0, x + 4, 5, B);
    a.edge(0, "s", "garage", [x + 1, 5], [x + 2, 5]).edge(0, "s", "door", [x + 4, 5]);
  }
  a.car("car", 1, 0, 0, "y", 1, "concrete");
  a.piece("workbench", 0, 0, 0, "s").piece("tool_chest", 4, 0, 0, "s");
  a.piece("tyre_stack", 4, 4, 0, "n");
  a.piece("pallet_racking", 5, 0, 0, "s").piece("pallet_racking_mixed", 9, 0, 0, "s");
  a.piece("pallet_boxes", 5, 2, 0, "e").piece("pallet_sacks", 9, 2, 0, "w");
  a.piece("coffin_modern", 10, 0, 0, "e").piece("coffin_antique", 14, 0, 0, "w");
  a.piece("feeding_chair", 13, 3, 0, "w").piece("blood_fridge", 10, 3, 0, "e");
  a.piece("candle_stand", 10, 5, 0, "e");
  a.fl(1, 0, 0, 14, 5, "roof");
  a.piece("burning_barrel", 3, 7, 0, "s").piece("trash_pile", 15, 0, 0, "s");
  a.ceiling(2, 3, 0).ceiling(7, 3, 0).ceiling(12, 2, 0);
  a.lamp(4, 6, 0, "n").lamp(9, 6, 0, "n").lamp(14, 6, 0, "n");
  a.node("elder", [12, 2, 0])
    .node("vampire", [11, 4, 0])
    .node("thrall", [7, 4, 0], [3, 4, 0])
    .node("patrol", [8, 7, 0], [15, 4, 0]);
  return a;
}

function courtB(): Draft {
  const a = new Draft(
    both(
      "court-b",
      "Basketball court",
      "open",
      ["s", "n", "e", "w"],
      [],
      "A half-court between buildings: a hoop on the back fence, a bench and bleachers at the sides, chain-link round the back.",
      "court",
    ),
    8,
    8,
    0,
    1,
    "tarmac",
  );
  a.fl(0, 0, 7, 7, 7, "pavement");
  for (const x of [0, 2, 6]) a.piece(x === 2 ? "chainlink_torn" : "chainlink_fence", x, 0, 0, "s");
  a.piece("basketball_hoop", 3, 1, 0, "s").piece("bleachers", 6, 5, 0, "w");
  a.piece("bench", 0, 4, 0, "e").piece("trash_bags", 0, 6, 0, "e");
  a.node("thrall", [3, 4, 0]).node("patrol", [5, 6, 0]);
  return a;
}

function courtC(): Draft {
  const a = new Draft(
    both(
      "court-c",
      "Delivery yard",
      "open",
      ["s", "n", "e", "w"],
      [],
      "A delivery yard behind the shops: a van backed in, pallets and a pallet truck, the skip, the bins.",
      "court",
    ),
    8,
    8,
    0,
    1,
    "concrete",
  );
  a.fl(0, 0, 7, 7, 7, "pavement");
  a.car("suv", 5, 1, 0, "y", 1, "concrete");
  a.piece("pallet_boxes", 0, 2, 0, "e").piece("pallet_boxes", 0, 3, 0, "e");
  a.piece("pallet_sacks", 1, 0, 0, "s").piece("pallet_jack", 2, 4, 0, "s");
  a.piece("dumpster_overflow", 3, 0, 0, "s").piece("wheelie_bins", 0, 6, 0, "e");
  a.node("thrall", [3, 3, 0]).node("patrol", [4, 6, 0]);
  return a;
}

function plazaB(): Draft {
  const a = new Draft(
    dense(
      "plaza-b",
      "Street market",
      "open",
      ["s", "n", "e", "w"],
      [],
      "A paved square on market day: two rows of stalls (tables and crates) either side of an aisle, a trolley, a tree at each end, the bus shelter on the street.",
      "plaza",
    ),
    16,
    8,
    0,
    1,
    "pavement",
  );
  a.ob(0, "high:tree", [0, 0], [15, 0]);
  for (const x of [2, 4, 6, 10, 12]) {
    a.piece("picnic_table", x, 2, 0, "s").piece("pallet_boxes", x, 1, 0, "n");
  }
  for (const x of [3, 5, 11, 13]) {
    a.piece("picnic_table", x, 5, 0, "n");
    a.piece(x % 2 ? "pallet_sacks" : "pallet_boxes", x, 6, 0, "s");
  }
  a.piece("shopping_trolley", 8, 4, 0, "s").piece("a_frame_sign", 8, 1, 0, "s");
  a.piece("bus_shelter", 0, 6, 0, "s").piece("wheelie_bins", 15, 6, 0, "w");
  a.lamp(8, 6, 0).lamp(1, 3, 0);
  a.node("patrol", [8, 3, 0], [14, 4, 0]).node("thrall", [7, 4, 0]);
  return a;
}

function plazaC(): Draft {
  const a = new Draft(
    dense(
      "plaza-c",
      "Pocket playground",
      "open",
      ["s", "n", "e", "w"],
      [],
      "A playground squeezed between buildings: swings, a sandpit, a trampoline, benches for the parents, a tree in each corner, chain-link along the back.",
      "plaza",
    ),
    16,
    8,
    0,
    1,
    "pavement",
  );
  a.fl(0, 3, 1, 12, 5, "grass");
  for (const x of [2, 4, 6, 8, 10, 12]) a.piece("chainlink_fence", x, 0, 0, "s");
  a.ob(0, "high:tree", [1, 1], [14, 1], [1, 6], [14, 6]);
  a.piece("swing_set", 4, 2, 0, "s").piece("sandbox", 8, 3, 0, "s");
  a.piece("trampoline", 10, 2, 0, "s");
  a.piece("bench", 2, 4, 0, "e").piece("bench", 13, 4, 0, "w").piece("bench", 7, 6, 0, "n");
  a.lamp(5, 6, 0).lamp(11, 6, 0);
  a.node("patrol", [8, 5, 0], [3, 2, 0]).node("thrall", [12, 6, 0]);
  return a;
}

export const DRAFTS: Drafts = {
  tower: () => tower("a").done(),
  "tower-b": () => tower("b").done(),
  "tower-c": () => tower("c").done(),
  hotel: () => hotel("a").done(),
  "hotel-b": () => hotel("b").done(),
  "hotel-c": () => hotel("c").done(),
  tenement: () => tenement("a").done(),
  "tenement-b": () => tenement("b").done(),
  "tenement-c": () => tenement("c").done(),
  office: () => office("a").done(),
  "office-b": () => office("b").done(),
  "office-c": () => office("c").done(),
  club: () => club().done(),
  "club-b": () => clubB().done(),
  "club-c": () => clubC().done(),
  pub: () => pub("a").done(),
  "pub-b": () => pub("b").done(),
  "pub-c": () => pub("c").done(),
  shop: () => shop("a").done(),
  "shop-b": () => shop("b").done(),
  "shop-c": () => shop("c").done(),
  storage: () => storage().done(),
  "storage-b": () => storageB().done(),
  "storage-c": () => storageC().done(),
  court: () => court().done(),
  "court-b": () => courtB().done(),
  "court-c": () => courtC().done(),
  plaza: () => plaza().done(),
  "plaza-b": () => plazaB().done(),
  "plaza-c": () => plazaC().done(),
};
