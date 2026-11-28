// The industrial blocks' drafts (docs/design/block-design.md): `npm run draft -- industrial`.
// Many kinds of works, not one warehouse: the warehouse, the container yard, the tank farm,
// the works, the scrapyard, the timber yard, the cold store over the blood bank, the
// workshop units (the lock-ups and the back court are dense urban's, shared). Yards fenced
// on the street, the lots fenced from each other by the generator; open ground to cross
// fast, sheds and offices to fight through, roofs and upper offices for the high ground.
// Coordinates: x east, y south; the south row is the pavement; level 0 the street.
import { Draft, meta as m, type Drafts, type S } from "./kit";
import type { BlockMeta } from "../../src/tactical/map/blocks";

const ind = (
  id: string,
  name: string,
  type: BlockMeta["type"],
  entrances: S[],
  targets: BlockMeta["targets"],
  notes: string,
  variantOf?: string,
) => m(id, name, ["industrial"], type, entrances, targets, notes, variantOf);

/** Shed walls: concrete floor, metal cladding. */
const SHED = "concrete/metal/metal";
const OFFICE = "tile/metal/plaster";
const BRICK = "concrete/brick/brick";

/**
 * The street front at level z: the pavement on the last row, a fence along the row behind it
 * but for the gates (x0, x1: even widths from even x), each with a dropped kerb.
 */
function front(
  a: Draft,
  w: number,
  h: number,
  z: number,
  gates: [number, number][],
  fence = "chainlink_fence",
  torn: number[] = [],
) {
  a.fl(z, 0, h - 1, w - 1, h - 1, "pavement");
  for (const [g0, g1] of gates) a.fl(z, g0, h - 1, g1, h - 1, "tarmac");
  for (let x = 0; x < w;) {
    const g = gates.find(([g0, g1]) => x >= g0 && x <= g1);
    if (g) {
      x = g[1] + 1;
      continue;
    }
    a.piece(torn.includes(x) ? "chainlink_torn" : fence, x, h - 2, z, "s");
    x += 2;
  }
}

// ---------------------------------------------------------------------------
// Warehouse

/** The distribution warehouse: a racked shed, docks, the office in the corner up to the roof. */
function warehouse(): Draft {
  const a = new Draft(
    ind(
      "warehouse",
      "Distribution warehouse",
      "structure",
      ["s"],
      ["den", "recovery"],
      "A clad shed of pallet racking in aisles, two roller doors onto the dock and a lorry at it, the loading floor with its forklift; the office in the corner, two storeys, the manager's door upstairs out onto the shed roof (the high ground over the yard). A gatehouse at the gate.",
    ),
    16,
    16,
    0,
    3,
    "tarmac",
  );
  a.room(0, 1, 1, 14, 8, SHED);
  a.edge(0, "s", "garage", [2, 8], [3, 8], [7, 8], [8, 8]).edge(0, "s", "door", [12, 8]);
  a.edge(0, "w", "door", [1, 7]);
  // The racking in aisles, the door lanes clear.
  const rack = (x: number, face: S, y0 = 1, y1 = 5) => {
    for (let y = y0; y <= y1; y++)
      a.piece(y % 2 ? "pallet_racking" : "pallet_racking_mixed", x, y, 0, face);
  };
  rack(1, "e");
  rack(5, "w");
  rack(6, "e");
  rack(10, "w");
  a.piece("pallet_boxes", 4, 7, 0, "n").piece("pallet_sacks", 5, 7, 0, "n");
  a.piece("pallet_jack", 6, 7, 0, "n").piece("pallet_boxes", 10, 7, 0, "n");
  a.piece("forklift", 13, 6, 0, "w").piece("pallet_boxes", 14, 8, 0, "n");
  a.ceiling(3, 4, 0).ceiling(8, 4, 0).ceiling(8, 7, 0).ceiling(12, 7, 0);
  // The office: the front room and its stair; the manager's office over it.
  a.room(0, 11, 1, 14, 4, OFFICE);
  a.flight(0, 14, 2, "n");
  a.edge(0, "s", "door", [12, 4]).edge(0, "n", "window", [12, 1]);
  a.piece("desk_set_computer", 11, 1, 0, "s").piece("filing_cabinet", 11, 3, 0, "e");
  a.ceiling(12, 3, 0);
  a.room(1, 11, 1, 14, 4, OFFICE);
  a.edge(1, "w", "door", [11, 3]).edge(1, "n", "window", [12, 1], [13, 1]);
  a.edge(1, "s", "window", [12, 4]);
  a.piece("desk_set_papers", 12, 2, 1, "s").piece("filing_cabinet", 11, 1, 1, "s");
  a.ceiling(12, 3, 1);
  a.fl(1, 1, 1, 10, 8, "roof").fl(1, 11, 5, 14, 8, "roof").fl(2, 11, 1, 14, 4, "roof");
  a.piece("cooling_unit", 4, 3, 1, "s").piece("cooling_unit", 8, 6, 1, "s");
  a.sign(5, 8, 0, "s", 4, "FREIGHT", "#1a3a6a", "#ffffff");
  // The dock and the yard.
  for (const x of [2, 3, 7, 8]) a.piece("loading_dock", x, 9, 0, "s");
  a.car("truck", 2, 11, 0, "x", -1, "tarmac");
  a.piece("pallet_boxes", 14, 9, 0, "w").piece("pallet_boxes", 14, 10, 0, "w");
  a.piece("ibc_tank", 0, 9, 0, "e").piece("dumpster_overflow", 0, 1, 0, "s");
  a.piece("guard_booth", 14, 13, 0, "w").piece("tyre_stack", 9, 12, 0, "s");
  front(a, 16, 16, 0, [[10, 13]], "chainlink_fence", [4]);
  a.lamp(2, 8, 0, "s").lamp(12, 8, 0, "s").lamp(15, 4, 0, "w").lamp(6, 13, 0);
  a.node("vampire", [11, 2, 1], [8, 2, 0])
    .node("elder", [13, 3, 1])
    .node("thrall", [9, 6, 0], [12, 6, 0], [5, 10, 0])
    .node("loot", [3, 3, 0])
    .node("patrol", [12, 12, 0], [15, 6, 0], [6, 4, 1]);
  return a;
}

/** An old brick bonded warehouse: two floors of goods over the cellar, a stair up to the roof. */
function warehouseB(): Draft {
  const a = new Draft(
    ind(
      "warehouse-b",
      "Bonded warehouse",
      "structure",
      ["s"],
      ["den", "haven", "recovery"],
      "A Victorian bonded warehouse in brick: two floors of goods (sacks, crates, racking) with roller doors to the yard, the clerk's office by the stair; the stair in its own tower from the cellar to the roof. The cellar is the house's: coffins in the bays, the blood kept cold, the elder's room at the end.",
      "warehouse",
    ),
    16,
    16,
    1,
    4,
    "tarmac",
  );
  const G = 1; // the street level
  const TOP = 3; // the roof
  for (let z = 0; z <= TOP; z++) {
    a.room(z, 1, 1, 3, 5, z === 0 ? BRICK : "concrete/brick/plaster");
    a.edge(z, "e", "door", [3, 5]);
  }
  a.stairwell(1, 1, 0, TOP);
  // The goods floors.
  for (const z of [G, 2]) {
    a.room(z, 4, 1, 14, 9, z === G ? BRICK : "wood/brick/brick");
    a.room(z, 1, 6, 3, 9, "wood/brick/plaster");
    a.edge(z, "e", "door", [3, 7]);
    a.edge(z, "w", "window", [1, 7]);
    a.edge(z, "n", "window", [6, 1], [9, 1], [12, 1]);
    a.ceiling(7, 5, z).ceiling(11, 5, z);
  }
  a.edge(G, "s", "garage", [6, 9], [7, 9], [11, 9], [12, 9]).edge(G, "s", "door", [2, 9]);
  a.edge(2, "s", "window", [6, 9], [9, 9], [12, 9]).edge(2, "s", "window", [2, 9]);
  // Street level: sacks and crates in bays, the lanes to the doors clear.
  for (const y of [1, 2, 3, 4]) a.piece(y % 2 ? "pallet_sacks" : "pallet_boxes", 4, y, G, "e");
  for (const y of [1, 2, 3]) a.piece("pallet_racking_mixed", 9, y, G, "e");
  for (const y of [1, 2, 3]) a.piece("pallet_racking", 14, y, G, "w");
  a.piece("pallet_boxes", 9, 6, G, "s").piece("pallet_sacks", 10, 6, G, "s");
  a.piece("pallet_jack", 8, 7, G, "s").piece("pallet_boxes", 14, 7, G, "w");
  a.piece("desk_set_papers", 1, 6, G, "s").piece("filing_cabinet", 3, 9, G, "n");
  a.piece("chair", 1, 8, G, "e");
  // Upstairs: more goods, the old clerks' room squatted.
  for (const x of [5, 6, 7]) a.piece("pallet_sacks", x, 1, 2, "s");
  for (const x of [11, 12, 13]) a.piece("pallet_racking_mixed", x, 1, 2, "s");
  a.piece("pallet_boxes", 7, 5, 2, "s").piece("pallet_boxes", 8, 5, 2, "s");
  a.piece("pallet_sacks", 12, 6, 2, "s").piece("trash_pile", 14, 9, 2, "w");
  a.piece("mattress_dumped", 1, 9, 2, "n").piece("burning_barrel", 2, 7, 2, "s");
  // The cellar: bays of coffins either side of the passage, the elder's room at the end.
  a.room(0, 4, 1, 10, 9, BRICK);
  a.room(0, 11, 1, 14, 9, "stone/brick/plaster");
  a.room(0, 1, 6, 3, 9, BRICK);
  a.edge(0, "e", "door", [10, 5]).edge(0, "e", "door", [3, 7]);
  a.piece("coffin_antique", 4, 1, 0, "s").piece("coffin_antique", 7, 1, 0, "s");
  a.piece("coffin_modern", 4, 9, 0, "n").piece("coffin_modern", 7, 9, 0, "n");
  a.piece("candle_stand", 10, 1, 0, "s").piece("candle_stand", 10, 9, 0, "n");
  a.piece("four_poster_bed", 13, 1, 0, "w").piece("wingback_chair", 11, 6, 0, "e");
  a.piece("persian_rug", 12, 5, 0, "s").piece("bookcase", 14, 9, 0, "n");
  a.piece("blood_fridge", 1, 9, 0, "n").piece("blood_fridge", 2, 9, 0, "n");
  a.piece("feeding_chair", 3, 6, 0, "s");
  a.ceiling(7, 5, 0).ceiling(12, 4, 0);
  // The roof, the stair house.
  a.fl(TOP, 4, 1, 14, 9, "roof")
    .fl(TOP, 1, 6, 3, 9, "roof")
    .fl(TOP + 1, 1, 1, 3, 5, "roof");
  a.piece("cooling_unit", 8, 4, TOP, "s").piece("storage_tank", 13, 2, TOP, "s");
  // The yard.
  for (const x of [6, 7, 11, 12]) a.piece("loading_dock", x, 10, G, "s");
  a.car("truck", 8, 12, G, "x", 1, "tarmac");
  a.piece("pallet_boxes", 0, 12, G, "e").piece("dumpster_overflow", 15, 3, G, "s");
  a.piece("wheelie_bins", 15, 12, G, "w").piece("pallet_sacks", 4, 12, G, "s");
  front(a, 16, 16, G, [[2, 5]], "chainlink_fence", [14]);
  a.lamp(2, 9, G, "s").lamp(9, 9, G, "s").lamp(15, 6, G);
  a.sign(9, 9, G, "s", 4, "BONDED STORES", "#3a2a1a", "#e8d8a0");
  a.node("elder", [12, 3, 0])
    .node("vampire", [6, 3, 0], [6, 7, 0], [2, 8, 2])
    .node("thrall", [8, 5, G], [2, 7, G], [9, 3, 2], [5, 11, G])
    .node("loot", [12, 8, 0])
    .node("patrol", [4, 13, G], [8, 5, TOP]);
  return a;
}

/** A derelict warehouse: the roof fallen in over the middle, squatted, a burnt-out lorry. */
function warehouseC(): Draft {
  const a = new Draft(
    ind(
      "warehouse-c",
      "Derelict warehouse",
      "structure",
      ["s", "e", "w"],
      ["nest"],
      "A warehouse left to rot: the roof fallen in over the middle (open to the sky, rubble under it), racking down, one roller door gone; squatters' mattresses and fires along the walls, a car driven in and burnt. In the yard a burnt-out lorry and weeds; the fence cut.",
      "warehouse",
    ),
    16,
    16,
    0,
    2,
    "tarmac",
  );
  a.room(0, 1, 1, 14, 9, SHED);
  a.edge(0, "s", "open", [3, 9], [4, 9]).edge(0, "s", "garage", [10, 9], [11, 9]);
  a.edge(0, "e", "door", [14, 4]).edge(0, "w", "door", [1, 6]).edge(0, "s", "door", [7, 9]);
  // Under the hole: rubble and fallen racking.
  a.piece("rubble_pile", 6, 4, 0, "s").piece("rubble_pile", 8, 5, 0, "s");
  a.piece("pallet_racking_mixed", 7, 3, 0, "s").piece("rubble_pile", 9, 3, 0, "s");
  a.piece("ground_cracks", 7, 6, 0, "s");
  // The racking left standing at the back.
  for (const x of [1, 2, 3, 4]) a.piece("pallet_racking_mixed", x, 1, 0, "s");
  for (const x of [11, 12, 13]) a.piece("pallet_racking", x, 1, 0, "s");
  // The squat: mattresses, fires, junk along the west wall.
  a.piece("mattress_dumped", 1, 3, 0, "e").piece("mattress_dumped", 1, 4, 0, "e");
  a.piece("burning_barrel", 3, 5, 0, "s").piece("armchair_dumped", 1, 7, 0, "e");
  a.piece("trash_bags", 2, 9, 0, "n").piece("trash_pile", 5, 9, 0, "n");
  a.car("car", 11, 5, 0, "y", 1, "concrete").wreck();
  a.piece("tyre_stack", 14, 7, 0, "w").piece("pallet_boxes", 14, 3, 0, "w");
  a.piece("graffiti_tag", 7, 1, 0, "s").piece("graffiti_scrawl", 12, 9, 0, "n");
  // The roof, but for the hole.
  a.fl(1, 1, 1, 14, 2, "roof").fl(1, 1, 3, 5, 9, "roof").fl(1, 10, 3, 14, 9, "roof");
  a.fl(1, 6, 7, 9, 9, "roof");
  // The yard: weeds, the burnt lorry, junk.
  a.fl(0, 0, 11, 2, 13, "grass").fl(0, 12, 10, 15, 11, "grass");
  a.car("truck", 4, 11, 0, "x", 1, "tarmac").wreck();
  a.piece("trash_pile", 13, 12, 0, "s").piece("skip", 12, 10, 0, "s");
  a.ob(0, "high:tree", [0, 12], [15, 10]);
  a.piece("burning_barrel", 11, 13, 0, "s");
  front(
    a,
    16,
    16,
    0,
    [
      [2, 3],
      [10, 13],
    ],
    "chainlink_torn",
    [0],
  );
  a.lamp(7, 9, 0, "s");
  a.node("vampire", [12, 3, 0], [2, 6, 0])
    .node("thrall", [4, 6, 0], [8, 8, 0], [11, 11, 0], [15, 6, 0])
    .node("patrol", [6, 13, 0], [0, 5, 0]);
  return a;
}

// ---------------------------------------------------------------------------
// Container yard (open)

function containers(): Draft {
  const a = new Draft(
    ind(
      "containers",
      "Container yard",
      "open",
      ["s", "n", "e", "w"],
      ["ambush"],
      "Rows of shipping containers with lanes between, a few standing open; the site office (a cabin), a forklift, the gatehouse. Full cover everywhere, sightlines down the lanes only: a maze to clear or to be caught in.",
    ),
    16,
    16,
    0,
    2,
    "tarmac",
  );
  const box = (x: number, y: number, face: S, open = false) =>
    a.piece(open ? "container_open" : "shipping_container", x, y, 0, face);
  for (const [x, y, face, open] of [
    [0, 1, "s", false],
    [4, 1, "s", true],
    [10, 1, "s", false],
    [1, 4, "n", false],
    [6, 4, "s", false],
    [11, 4, "s", true],
    [0, 8, "n", true],
    [5, 8, "n", false],
    [10, 8, "n", false],
  ] as const)
    box(x, y, face, open);
  // The site office: a cabin by the gate.
  a.room(0, 12, 11, 15, 13, "indoor/metal/plaster");
  a.edge(0, "w", "door", [12, 12]).edge(0, "n", "window", [13, 11], [14, 11]);
  a.piece("desk_set_computer", 15, 12, 0, "w").piece("filing_cabinet", 13, 13, 0, "n");
  a.fl(1, 12, 11, 15, 13, "roof");
  a.ceiling(14, 12, 0);
  a.piece("forklift", 7, 11, 0, "s").piece("pallet_boxes", 1, 12, 0, "s");
  a.piece("pallet_boxes", 2, 12, 0, "s").piece("guard_booth", 10, 13, 0, "w");
  front(a, 16, 16, 0, [[6, 9]], "chainlink_barbed");
  a.lamp(4, 11, 0).lamp(9, 7, 0).lamp(13, 11, 0, "n");
  a.node("thrall", [8, 6, 0], [3, 10, 0], [14, 3, 0])
    .node("patrol", [8, 12, 0], [5, 3, 0])
    .node("loot", [8, 2, 0]);
  return a;
}

/** Containers as a walled camp: a ring with one way in, the house's in the middle. */
function containersB(): Draft {
  const a = new Draft(
    ind(
      "containers-b",
      "Container camp",
      "open",
      ["s", "e", "w"],
      ["nest"],
      "Containers dragged into a ring, the camp inside: one opened for sleeping (mattresses), one for the coffins, fires in barrels, a generator. One way into the ring by the gate and a gap at the back; outside it, the rest of the yard's stock and the barbed fence.",
      "containers",
    ),
    16,
    16,
    0,
    2,
    "tarmac",
  );
  const box = (k: string, x: number, y: number, face: S) => a.piece(k, x, y, 0, face);
  // The ring: north row, the ends turned, the south row with the way in.
  box("shipping_container", 2, 1, "s");
  box("container_open", 6, 1, "s");
  box("shipping_container", 10, 1, "s");
  box("shipping_container", 1, 4, "e");
  box("shipping_container", 13, 3, "w");
  box("shipping_container", 2, 9, "n");
  box("container_open", 9, 9, "n");
  // Inside: the camp.
  a.piece("mattress_dumped", 7, 3, 0, "s").piece("mattress_dumped", 8, 3, 0, "s");
  a.piece("coffin_modern", 4, 6, 0, "e").piece("burning_barrel", 7, 6, 0, "s");
  a.piece("generator", 11, 6, 0, "w").piece("armchair_dumped", 8, 7, 0, "n");
  a.piece("blood_fridge", 10, 5, 0, "s");
  // Outside the ring: stock and junk.
  a.piece("shipping_container", 0, 12, 0, "n").piece("pallet_boxes", 14, 12, 0, "w");
  a.piece("ibc_tank", 15, 9, 0, "w").piece("tyre_stack", 5, 12, 0, "n");
  a.piece("trash_pile", 15, 1, 0, "w");
  front(a, 16, 16, 0, [[6, 9]], "chainlink_barbed", [12]);
  a.lamp(7, 12, 0).lamp(0, 7, 0);
  a.node("vampire", [5, 4, 0], [9, 5, 0])
    .node("thrall", [7, 8, 0], [7, 12, 0], [14, 7, 0])
    .node("patrol", [11, 13, 0], [15, 5, 0]);
  return a;
}

/** A lorry park: lorries in bays, the drivers' café, a diesel pump. */
function containersC(): Draft {
  const a = new Draft(
    ind(
      "containers-c",
      "Lorry park",
      "open",
      ["s", "n", "e", "w"],
      ["ambush"],
      "A lorry park: box lorries nosed into bays along the back, a container waiting, the drivers' café (a counter, tables, a toilet) by the gate, a diesel pump and its stacks of tyres. The lorries are the cover; the café the only walls.",
      "containers",
    ),
    16,
    16,
    0,
    2,
    "tarmac",
  );
  for (const x of [0, 3, 6, 9]) a.car("truck", x, 1, 0, "y", -1, "tarmac");
  a.piece("shipping_container", 12, 1, 0, "w");
  a.piece("tyre_stack", 15, 6, 0, "s").piece("tyre_stack", 14, 6, 0, "s");
  // The café.
  a.room(0, 9, 10, 15, 13, "tile/plaster/plaster");
  a.room(0, 14, 10, 15, 11, "tile/plaster/plaster"); // the toilet
  a.edge(0, "w", "door", [9, 12]).edge(0, "w", "door", [14, 10]);
  a.edge(0, "n", "window", [11, 10], [12, 10]);
  a.piece("toilet_grimy", 15, 10, 0, "w");
  a.piece("fastfood_counter", 13, 11, 0, "w").piece("kitchen_stove", 15, 13, 0, "w");
  a.piece("cafe_table", 10, 11, 0, "s").piece("cafe_table", 11, 13, 0, "n");
  a.piece("cafe_table", 10, 13, 0, "n");
  a.fl(1, 9, 10, 15, 13, "roof");
  a.ceiling(11, 12, 0);
  a.sign(12, 10, 0, "n", 3, "TRUCKERS", "#a01a1a", "#f0e020");
  a.piece("fuel_pump", 5, 10, 0, "s").piece("fuel_pump", 6, 10, 0, "s");
  a.canopy(0, 4, 9, 7, 11, 3.2);
  a.ceiling(5, 9, 0);
  a.piece("dumpster_overflow", 0, 9, 0, "e").piece("wheelie_bins", 0, 10, 0, "e");
  front(a, 16, 16, 0, [[2, 7]]);
  a.lamp(8, 8, 0).lamp(1, 13, 0);
  a.node("thrall", [7, 7, 0], [12, 11, 0], [2, 8, 0])
    .node("civilian", [10, 12, 0])
    .node("patrol", [4, 13, 0], [13, 8, 0]);
  return a;
}

// ---------------------------------------------------------------------------
// Tank farm (open)

function tanks(): Draft {
  const a = new Draft(
    ind(
      "tanks",
      "Tank farm",
      "open",
      ["s", "n", "e", "w"],
      [],
      "Four bulk fuel tanks in a concrete bund, pipework between them, the pump house with its controls and generator; a low bund wall to crouch behind, the tanks full cover and the pipes low. A tanker at the gate.",
    ),
    16,
    16,
    0,
    2,
    "concrete",
  );
  a.piece("bulk_tank", 1, 1, 0, "s").piece("bulk_tank", 6, 1, 0, "s");
  a.piece("bulk_tank", 1, 6, 0, "n").piece("bulk_tank", 6, 6, 0, "n");
  a.piece("pipe_manifold", 4, 4, 0, "s").piece("pipe_manifold", 5, 5, 0, "n");
  a.piece("pipe_manifold", 4, 2, 0, "e").piece("pipe_manifold", 4, 7, 0, "e");
  // The bund wall round the tanks, a gap to the gate.
  for (const x of [0, 2, 6, 8]) a.piece("concrete_barrier", x, 10, 0, "s");
  for (const y of [1, 3, 5, 7]) a.piece("concrete_barrier", 10, y, 0, "e");
  // The pump house.
  a.room(0, 12, 1, 15, 5, "concrete/brick/plaster");
  a.edge(0, "s", "door", [13, 5]).edge(0, "w", "window", [12, 3]);
  a.piece("control_panel", 15, 2, 0, "w").piece("generator", 12, 1, 0, "s");
  a.piece("pipe_manifold", 15, 4, 0, "w");
  a.fl(1, 12, 1, 15, 5, "roof");
  a.ceiling(13, 3, 0);
  a.fl(0, 0, 11, 15, 14, "tarmac");
  a.car("truck", 9, 12, 0, "x", 1, "tarmac");
  a.piece("gas_cylinders", 15, 8, 0, "w").piece("chemical_drums", 15, 9, 0, "w");
  front(a, 16, 16, 0, [[4, 7]], "chainlink_barbed");
  a.lamp(11, 7, 0).lamp(13, 5, 0, "s").lamp(3, 12, 0);
  a.node("thrall", [12, 7, 0], [5, 11, 0]).node("patrol", [4, 5, 0], [14, 11, 0]);
  return a;
}

/** A chemical works' yard: drums and tote tanks in rows, small tanks, the lab. */
function tanksB(): Draft {
  const a = new Draft(
    ind(
      "tanks-b",
      "Chemical yard",
      "open",
      ["s", "n", "e", "w"],
      ["recovery"],
      "A chemical works' yard: tote tanks and drums on pallets in rows (low cover with gaps), a bank of tall tanks on legs, gas cylinders in their cage; the lab cabin and its fume hood. A tanker parked in.",
      "tanks",
    ),
    16,
    16,
    0,
    2,
    "concrete",
  );
  for (const x of [1, 2, 3, 5, 6, 7]) a.piece("storage_tank", x, 1, 0, "s");
  a.piece("pipe_manifold", 4, 1, 0, "s");
  for (const y of [4, 7]) {
    for (const x of [1, 2, 3]) a.piece(x === 2 ? "chemical_drums" : "ibc_tank", x, y, 0, "s");
    for (const x of [6, 7, 8]) a.piece(x === 7 ? "ibc_tank" : "chemical_drums", x, y, 0, "s");
  }
  a.piece("gas_cylinders", 10, 1, 0, "s").piece("gas_cylinders", 11, 1, 0, "s");
  a.piece("propane_cage", 12, 1, 0, "s");
  // The lab.
  a.room(0, 11, 4, 15, 8, "tile/metal/clinic");
  a.edge(0, "w", "door", [11, 6]).edge(0, "s", "window", [13, 8]);
  a.piece("workbench", 15, 5, 0, "w").piece("workbench", 15, 6, 0, "w");
  a.piece("medicine_cabinet", 12, 4, 0, "s").piece("desk_set_computer", 14, 8, 0, "n");
  a.piece("kitchen_sink", 15, 4, 0, "w");
  a.fl(1, 11, 4, 15, 8, "roof");
  a.ceiling(13, 6, 0);
  a.fl(0, 0, 10, 15, 14, "tarmac");
  a.car("truck", 1, 11, 0, "x", -1, "tarmac");
  a.piece("skip", 12, 11, 0, "s").piece("pallet_boxes", 9, 10, 0, "s");
  front(a, 16, 16, 0, [[8, 11]], "chainlink_barbed");
  a.lamp(9, 6, 0).lamp(11, 6, 0, "w").lamp(14, 13, 0);
  a.node("thrall", [9, 4, 0], [13, 6, 0], [4, 9, 0])
    .node("loot", [14, 7, 0])
    .node("patrol", [9, 12, 0], [4, 3, 0]);
  return a;
}

/** A fuel depot: two big tanks at the back, the tanker bay under its gantry, the office. */
function tanksC(): Draft {
  const a = new Draft(
    ind(
      "tanks-c",
      "Fuel depot",
      "open",
      ["s", "e", "w"],
      ["recovery"],
      "A fuel depot: two bulk tanks behind a bund at the back, the loading gantry over the tanker bay (the pumps, a tanker filling), the depot office with its mess room. Open ground across the front, the tanks and tankers the cover.",
      "tanks",
    ),
    16,
    16,
    0,
    2,
    "concrete",
  );
  a.piece("bulk_tank", 1, 1, 0, "s").piece("bulk_tank", 6, 1, 0, "s");
  a.piece("pipe_manifold", 4, 3, 0, "s").piece("pipe_manifold", 5, 3, 0, "s");
  for (const x of [0, 2, 6, 8]) a.piece("concrete_barrier", x, 5, 0, "s");
  a.piece("concrete_barrier", 9, 1, 0, "e").piece("concrete_barrier", 9, 3, 0, "e");
  // The gantry: a canopy over the bay, the pumps on an island.
  a.fl(0, 0, 6, 15, 14, "tarmac");
  a.canopy(0, 2, 7, 9, 10, 3.6);
  a.piece("fuel_pump", 5, 8, 0, "w").piece("fuel_pump", 5, 9, 0, "w");
  a.ceiling(3, 8, 0).ceiling(8, 9, 0);
  a.car("truck", 6, 8, 0, "x", 1, "tarmac");
  a.car("truck", 0, 11, 0, "x", -1, "tarmac");
  // The office and mess.
  a.room(0, 11, 1, 15, 4, OFFICE);
  a.room(0, 11, 5, 15, 7, "tile/metal/plaster");
  a.edge(0, "w", "door", [11, 6]).edge(0, "n", "door", [13, 5]).edge(0, "s", "window", [13, 7]);
  a.edge(0, "w", "window", [11, 3]);
  a.piece("desk_set_computer", 15, 3, 0, "w").piece("filing_cabinet", 12, 1, 0, "s");
  a.piece("ops_console", 13, 1, 0, "s");
  a.piece("kitchen_counter", 15, 5, 0, "w").piece("kitchen_sink", 15, 6, 0, "w");
  a.piece("cafe_table", 12, 6, 0, "s");
  a.fl(1, 11, 1, 15, 7, "roof");
  a.ceiling(13, 3, 0).ceiling(13, 6, 0);
  a.piece("ibc_tank", 15, 9, 0, "w").piece("tyre_stack", 15, 10, 0, "w");
  a.piece("guard_booth", 12, 13, 0, "e");
  front(a, 16, 16, 0, [[8, 11]], "chainlink_barbed");
  a.lamp(10, 12, 0).lamp(11, 6, 0, "w");
  a.sign(13, 7, 0, "s", 3, "DEPOT", "#1a5a2a", "#ffffff");
  a.node("thrall", [9, 6, 0], [13, 9, 0], [4, 13, 0])
    .node("loot", [14, 3, 0])
    .node("patrol", [8, 13, 0], [11, 0, 0]);
  return a;
}

// ---------------------------------------------------------------------------
// Works (structure)

/** A machine shop: lines of machines, the offices in a two-storey block at the side. */
function works(): Draft {
  const a = new Draft(
    ind(
      "works",
      "Machine shop",
      "structure",
      ["s", "e"],
      ["den"],
      "An engineering works: the shop floor in lines (CNC machines, drill presses, benches, a conveyor), a roller door and the yard; the offices at the side, two storeys, a window upstairs over the shop floor's roof and the yard. The night shift is the house's.",
    ),
    16,
    16,
    0,
    3,
    "tarmac",
  );
  a.room(0, 1, 1, 10, 10, SHED);
  a.edge(0, "s", "garage", [2, 10], [3, 10]).edge(0, "e", "door", [10, 9]);
  a.edge(0, "w", "door", [1, 5]);
  for (const x of [5, 6, 7, 8]) a.piece("cnc_machine", x, 1, 0, "s");
  a.piece("workbench", 10, 1, 0, "w").piece("tool_chest", 10, 2, 0, "w");
  for (const y of [4, 6]) a.piece("conveyor", 5, y, 0, y === 4 ? "n" : "s");
  a.piece("drill_press", 8, 4, 0, "e").piece("drill_press", 8, 6, 0, "e");
  a.piece("workbench", 10, 4, 0, "w").piece("workbench", 10, 5, 0, "w");
  a.piece("gas_cylinders", 1, 1, 0, "s").piece("tool_rack", 1, 3, 0, "e");
  a.piece("pallet_boxes", 6, 9, 0, "n").piece("pallet_racking_mixed", 7, 10, 0, "n");
  a.piece("pallet_racking", 8, 10, 0, "n");
  a.ceiling(3, 5, 0).ceiling(7, 3, 0).ceiling(7, 8, 0);
  a.fl(1, 1, 1, 10, 10, "roof");
  a.piece("cooling_unit", 4, 4, 1, "s");
  // The offices: reception and canteen below, the manager and the drawing office above.
  a.room(0, 11, 1, 14, 4, OFFICE);
  a.room(0, 11, 5, 14, 9, "tile/brick/plaster");
  a.flight(0, 14, 6, "n");
  a.edge(0, "n", "door", [13, 5]).edge(0, "s", "door", [12, 9]).edge(0, "w", "door", [11, 7]);
  a.edge(0, "e", "window", [14, 2]).edge(0, "s", "window", [13, 9]);
  a.piece("desk_set_computer", 11, 1, 0, "e").piece("filing_cabinet", 14, 1, 0, "w");
  a.piece("kitchen_counter", 11, 5, 0, "s").piece("kitchen_sink", 12, 5, 0, "s");
  a.piece("cafe_table", 12, 7, 0, "s");
  a.ceiling(12, 2, 0).ceiling(12, 7, 0);
  a.room(1, 11, 1, 14, 4, OFFICE);
  a.room(1, 11, 5, 14, 9, OFFICE);
  a.edge(1, "n", "door", [12, 5]).edge(1, "w", "door", [11, 3]);
  a.edge(1, "e", "window", [14, 2], [14, 8]).edge(1, "s", "window", [12, 9]);
  a.piece("desk_set_papers", 12, 1, 1, "s").piece("bookcase", 14, 1, 1, "w");
  a.piece("desk_set_computer", 11, 7, 1, "e").piece("desk_set_computer", 11, 8, 1, "e");
  a.piece("filing_cabinet", 13, 9, 1, "n");
  a.ceiling(12, 3, 1).ceiling(12, 7, 1);
  a.fl(2, 11, 1, 14, 9, "roof");
  // The yard.
  a.car("suv", 12, 11, 0, "x", -1, "tarmac");
  a.piece("skip", 6, 12, 0, "s").piece("pallet_boxes", 0, 11, 0, "e");
  a.piece("ibc_tank", 15, 10, 0, "w").piece("wheelie_bins", 1, 12, 0, "s");
  front(a, 16, 16, 0, [
    [2, 5],
    [10, 11],
  ]);
  a.lamp(2, 10, 0, "s").lamp(12, 9, 0, "s").lamp(9, 13, 0);
  a.sign(12, 9, 0, "s", 3, "ENGINEERING", "#2a3a4a", "#ffffff");
  a.node("vampire", [12, 3, 1], [3, 7, 0])
    .node("thrall", [7, 8, 0], [9, 3, 0], [12, 6, 0], [4, 12, 0])
    .node("patrol", [13, 13, 0], [5, 6, 1]);
  return a;
}

/** A packing plant: long conveyor lines, the goods-in and goods-out bays, the staff block. */
function worksB(): Draft {
  const a = new Draft(
    ind(
      "works-b",
      "Packing plant",
      "structure",
      ["s", "n"],
      ["den"],
      "A packing plant across the whole lot: two long conveyor lines down the middle (low cover in rows), goods in at the back from a lorry, goods out at the front by two roller doors; the staff block (the canteen, the supervisor's glass box, lockers and toilets) along the east side.",
      "works",
    ),
    16,
    16,
    0,
    2,
    "tarmac",
  );
  a.room(0, 0, 2, 11, 11, SHED);
  a.edge(0, "s", "garage", [1, 11], [2, 11], [9, 11], [10, 11]);
  a.edge(0, "n", "garage", [5, 2], [6, 2]).edge(0, "s", "door", [5, 11]);
  // The lines.
  for (const x of [3, 7]) {
    for (const y of [4, 6, 8]) a.piece("conveyor", x, y, 0, "e");
    a.piece("control_panel", x, 10, 0, "s");
  }
  a.piece("pallet_boxes", 0, 4, 0, "e").piece("pallet_boxes", 0, 5, 0, "e");
  a.piece("pallet_racking", 0, 7, 0, "e").piece("pallet_racking_mixed", 0, 8, 0, "e");
  a.piece("pallet_boxes", 11, 4, 0, "w").piece("pallet_sacks", 11, 5, 0, "w");
  a.piece("forklift", 11, 7, 0, "w").piece("pallet_jack", 11, 9, 0, "w");
  a.ceiling(2, 6, 0).ceiling(6, 6, 0).ceiling(10, 6, 0).ceiling(6, 10, 0);
  a.fl(1, 0, 2, 11, 11, "roof");
  // The staff block.
  a.room(0, 12, 2, 15, 4, "tile/brick/plaster"); // canteen
  a.room(0, 12, 5, 15, 7, OFFICE); // supervisor
  a.room(0, 12, 8, 15, 11, "tile/brick/plaster"); // lockers and toilets
  a.edge(0, "w", "door", [12, 3], [12, 9]).edge(0, "w", "glass", [12, 5], [12, 7]);
  a.edge(0, "w", "door", [12, 6]).edge(0, "s", "door", [14, 11]).edge(0, "e", "window", [15, 3]);
  a.piece("drinks_fridge", 13, 2, 0, "s").piece("kitchen_counter", 14, 2, 0, "s");
  a.piece("kitchen_sink", 15, 2, 0, "s").piece("dining_long", 13, 4, 0, "n");
  a.piece("desk_set_computer", 15, 6, 0, "w").piece("filing_cabinet", 15, 5, 0, "w");
  a.piece("toilet_grimy", 15, 8, 0, "w").piece("basin", 15, 9, 0, "w");
  a.piece("shelf_wall", 13, 8, 0, "s");
  a.ceiling(13, 3, 0).ceiling(13, 6, 0).ceiling(13, 10, 0);
  a.fl(1, 12, 2, 15, 11, "roof");
  // Goods in at the back, goods out at the front.
  a.car("truck", 10, 0, 0, "x", 1, "tarmac");
  for (const x of [1, 2, 9, 10]) a.piece("loading_dock", x, 12, 0, "s");
  a.piece("pallet_boxes", 13, 12, 0, "s").piece("dumpster_overflow", 15, 13, 0, "w");
  front(a, 16, 16, 0, [
    [0, 3],
    [8, 11],
  ]);
  a.lamp(5, 11, 0, "s").lamp(14, 11, 0, "s").lamp(12, 0, 0);
  a.node("vampire", [14, 6, 0], [9, 3, 0])
    .node("thrall", [5, 6, 0], [9, 8, 0], [13, 3, 0], [6, 13, 0])
    .node("patrol", [12, 13, 0], [1, 0, 0]);
  return a;
}

/** A pumping station: the engine hall in brick, the control room over the switch room. */
function worksC(): Draft {
  const a = new Draft(
    ind(
      "works-c",
      "Pumping station",
      "structure",
      ["s", "e", "w"],
      ["den"],
      "A brick pumping station: the engine hall of pumps and pipework (generators in a row, valves, the overhead tanks), the switch room beside it, the control room upstairs with windows over the yard and the hall's roof. Tanks in the yard; the house sleeps in the sump room under the stair.",
      "works",
    ),
    16,
    16,
    0,
    3,
    "concrete",
  );
  a.room(0, 1, 2, 10, 10, "concrete/brick/brick");
  a.edge(0, "s", "garage", [4, 10], [5, 10]).edge(0, "w", "door", [1, 6]);
  a.edge(0, "n", "window", [3, 2], [5, 2], [7, 2]).edge(0, "s", "window", [2, 10], [8, 10]);
  for (const x of [2, 7]) a.piece("generator", x, 3, 0, "s").piece("generator", x, 7, 0, "n");
  a.piece("pipe_manifold", 6, 3, 0, "s").piece("pipe_manifold", 6, 8, 0, "n");
  a.piece("pipe_manifold", 9, 5, 0, "w").piece("pipe_manifold", 9, 6, 0, "w");
  a.piece("storage_tank", 10, 2, 0, "w").piece("storage_tank", 1, 2, 0, "e");
  a.ceiling(5, 5, 0).ceiling(5, 8, 0);
  a.fl(1, 1, 2, 10, 10, "roof");
  // The switch room and stair; the sump room; the control room above.
  a.room(0, 11, 2, 14, 6, "concrete/brick/plaster");
  a.room(0, 11, 7, 14, 10, "concrete/brick/plaster");
  a.flight(0, 14, 3, "n");
  a.edge(0, "w", "door", [11, 4]).edge(0, "s", "door", [12, 10]).edge(0, "s", "door", [13, 6]);
  a.edge(0, "e", "window", [14, 8]);
  a.piece("control_panel", 11, 2, 0, "s").piece("control_panel", 12, 2, 0, "s");
  a.piece("server_row", 11, 6, 0, "n");
  a.piece("coffin_modern", 13, 9, 0, "w").piece("coffin_modern", 11, 9, 0, "e");
  a.piece("candle_stand", 14, 7, 0, "w");
  a.ceiling(12, 4, 0).ceiling(12, 8, 0);
  a.room(1, 11, 2, 14, 6, "wood/brick/plaster");
  a.edge(1, "w", "door", [11, 5]).edge(1, "n", "window", [12, 2], [13, 2]);
  a.edge(1, "s", "window", [12, 6]).edge(1, "e", "window", [14, 5]);
  a.piece("ops_console", 11, 3, 1, "e").piece("filing_cabinet", 13, 6, 1, "n");
  a.piece("chair", 12, 4, 1, "w");
  a.ceiling(12, 4, 1);
  a.fl(1, 11, 7, 14, 10, "roof").fl(2, 11, 2, 14, 6, "roof");
  // The yard.
  a.piece("storage_tank", 2, 12, 0, "s").piece("storage_tank", 3, 12, 0, "s");
  a.piece("pipe_manifold", 1, 12, 0, "s");
  a.piece("ibc_tank", 15, 0, 0, "w").piece("gas_cylinders", 15, 11, 0, "w");
  a.car("suv", 10, 12, 0, "x", 1, "concrete");
  front(a, 16, 16, 0, [[4, 7]]);
  a.lamp(4, 10, 0, "s").lamp(12, 10, 0, "s").lamp(8, 0, 0);
  a.sign(5, 10, 0, "s", 4, "PUMPING STATION", "#2a3a5a", "#ffffff");
  a.node("vampire", [12, 8, 0], [13, 4, 1])
    .node("thrall", [5, 5, 0], [12, 3, 0], [8, 12, 0])
    .node("patrol", [0, 8, 0], [14, 13, 0], [6, 6, 1]);
  return a;
}

// ---------------------------------------------------------------------------
// Scrapyard (open)

function scrapyard(): Draft {
  const a = new Draft(
    ind(
      "scrapyard",
      "Scrapyard",
      "open",
      ["s", "e", "w"],
      [],
      "A scrapyard: rows of burnt-out cars, heaps of scrap between them, tyres; the office cabin and the dog's kennel by the gate. Lanes between the rows, heaps to hide behind.",
    ),
    16,
    16,
    0,
    2,
    "dirt",
  );
  for (const x of [0, 3, 6]) a.car("car", x, 1, 0, "y", 1).wreck();
  a.car("suv", 10, 1, 0, "y", -1).wreck();
  a.piece("scrap_heap", 13, 1, 0, "s").piece("scrap_heap", 13, 3, 0, "w");
  a.piece("scrap_heap", 1, 6, 0, "s").piece("scrap_heap", 5, 6, 0, "s");
  a.car("car", 9, 6, 0, "x", -1).wreck();
  a.piece("tyre_stack", 3, 7, 0, "s").piece("tyre_stack", 12, 6, 0, "s");
  a.piece("scrap_heap", 2, 10, 0, "n").piece("scrap_heap", 7, 9, 0, "n");
  a.car("car", 0, 11, 0, "x", 1).wreck();
  // The office and the dog.
  a.room(0, 12, 10, 15, 12, "indoor/metal/plaster");
  a.edge(0, "w", "door", [12, 11]).edge(0, "n", "window", [13, 10]);
  a.piece("desk_set_papers", 15, 11, 0, "w").piece("filing_cabinet", 13, 12, 0, "n");
  a.fl(1, 12, 10, 15, 12, "roof");
  a.ceiling(14, 11, 0);
  a.piece("doghouse", 15, 13, 0, "w").piece("burning_barrel", 9, 12, 0, "s");
  a.fl(0, 4, 12, 11, 15, "tarmac");
  front(a, 16, 16, 0, [[4, 7]], "chainlink_fence", [12]);
  a.lamp(8, 13, 0).lamp(12, 11, 0, "w");
  a.node("thrall", [8, 4, 0], [10, 12, 0]).node("patrol", [5, 13, 0], [14, 8, 0]);
  return a;
}

/** A breaker's yard: the strip-down shed, cars waiting, parts in racks. */
function scrapyardB(): Draft {
  const a = new Draft(
    ind(
      "scrapyard-b",
      "Breaker's yard",
      "open",
      ["s", "w"],
      [],
      "A breaker's yard: the strip-down shed (a car in on the bench, the parts in racks, a roller door and a side door), cars waiting in a line, wrecks stripped to the shell and stacked tyres; a skip of scrap by the gate.",
      "scrapyard",
    ),
    16,
    16,
    0,
    2,
    "dirt",
  );
  a.room(0, 9, 1, 15, 7, SHED);
  a.edge(0, "s", "garage", [10, 7], [11, 7]).edge(0, "w", "door", [9, 3]);
  a.car("car", 10, 2, 0, "y", 1, "concrete");
  a.piece("workbench", 15, 3, 0, "w").piece("tool_chest", 15, 4, 0, "w");
  a.piece("pallet_racking_mixed", 13, 1, 0, "s").piece("pallet_racking_mixed", 14, 1, 0, "s");
  a.piece("tyre_stack", 15, 6, 0, "w").piece("gas_cylinders", 13, 7, 0, "n");
  a.ceiling(12, 4, 0);
  a.fl(1, 9, 1, 15, 7, "roof");
  for (const y of [1, 5]) a.car("car", 1, y, 0, "x", 1).wreck();
  a.car("car", 5, 1, 0, "x", -1);
  a.car("suv", 4, 5, 0, "x", -1).wreck();
  a.piece("scrap_heap", 0, 9, 0, "n").piece("scrap_heap", 5, 9, 0, "n");
  a.piece("tyre_stack", 3, 9, 0, "e").piece("tyre_stack", 3, 8, 0, "e");
  a.car("car", 10, 11, 0, "x", -1);
  a.car("car", 13, 10, 0, "y", 1).wreck();
  a.piece("skip", 1, 13, 0, "n");
  a.fl(0, 4, 13, 9, 15, "tarmac");
  front(a, 16, 16, 0, [[4, 9]]);
  a.lamp(9, 9, 0).lamp(11, 7, 0, "s").lamp(9, 3, 0, "w");
  a.node("thrall", [12, 5, 0], [7, 10, 0]).node("patrol", [6, 13, 0], [2, 3, 0]);
  return a;
}

/** A skip-hire yard and tip: skips in rows, sorting bays, a mountain of tyres, the weighbridge. */
function scrapyardC(): Draft {
  const a = new Draft(
    ind(
      "scrapyard-c",
      "Skip yard",
      "open",
      ["s", "n", "e", "w"],
      [],
      "A skip-hire yard and tip: skips in rows, three sorting bays walled in concrete blocks (rubble, scrap, wood), a heap of tyres, the skip lorry; the weighbridge cabin at the gate.",
      "scrapyard",
    ),
    16,
    16,
    0,
    2,
    "concrete",
  );
  // The sorting bays along the back.
  for (const x of [0, 5, 10]) {
    a.piece("concrete_barrier", x, 4, 0, "e").piece("concrete_barrier", x, 2, 0, "e");
  }
  a.piece("concrete_barrier", 15, 2, 0, "w").piece("concrete_barrier", 15, 4, 0, "w");
  a.piece("rubble_pile", 2, 1, 0, "s").piece("rubble_pile", 3, 2, 0, "s");
  a.piece("scrap_heap", 6, 1, 0, "s").piece("scrap_heap", 7, 3, 0, "s");
  a.piece("timber_stack", 11, 1, 0, "s").piece("woodpile", 13, 3, 0, "s");
  // The skips in rows.
  for (const x of [1, 4, 9, 12]) a.piece("skip", x, 7, 0, "s");
  a.piece("skip", 1, 9, 0, "s").piece("skip", 12, 9, 0, "s");
  a.piece("tyre_stack", 6, 9, 0, "n").piece("tyre_stack", 7, 9, 0, "s");
  a.piece("tyre_stack", 6, 10, 0, "e");
  a.car("truck", 9, 11, 0, "x", -1, "concrete");
  // The weighbridge cabin.
  a.room(0, 0, 11, 2, 13, "indoor/metal/plaster");
  a.edge(0, "e", "door", [2, 12]).edge(0, "n", "window", [1, 11]);
  a.piece("desk_set_papers", 0, 12, 0, "e");
  a.fl(1, 0, 11, 2, 13, "roof");
  a.ceiling(1, 12, 0);
  front(a, 16, 16, 0, [[4, 9]]);
  a.lamp(3, 13, 0).lamp(14, 13, 0);
  a.node("thrall", [8, 5, 0], [3, 12, 0]).node("patrol", [10, 8, 0], [14, 6, 0]);
  return a;
}

// ---------------------------------------------------------------------------
// Timber yard (open, 16 × 8)

function timber(): Draft {
  const a = new Draft(
    ind(
      "timber",
      "Timber yard",
      "open",
      ["s", "e", "w"],
      [],
      "A timber yard: the open-fronted rack shed along the back (timber in bays), stacks of sawn timber in the yard in short rows, a forklift; the gate wide for lorries.",
    ),
    16,
    8,
    0,
    2,
    "tarmac",
  );
  a.room(0, 0, 0, 9, 2, "concrete/wood/wood");
  for (let x = 0; x <= 9; x++) a.edge(0, "s", "open", [x, 2]);
  a.piece("timber_stack", 0, 0, 0, "s").piece("timber_stack", 3, 0, 0, "s");
  a.piece("timber_stack", 7, 0, 0, "s");
  a.fl(1, 0, 0, 9, 2, "roof");
  a.ceiling(5, 1, 0);
  a.piece("timber_stack", 1, 4, 0, "s").piece("timber_stack", 5, 4, 0, "s");
  a.piece("forklift", 11, 1, 0, "w").piece("timber_stack", 13, 4, 0, "n");
  a.piece("woodpile", 14, 1, 0, "w").piece("pallet_boxes", 15, 2, 0, "w");
  front(a, 16, 8, 0, [[8, 11]]);
  a.lamp(9, 5, 0);
  a.node("thrall", [10, 4, 0]).node("patrol", [9, 5, 0], [15, 5, 0]);
  return a;
}

/** A sawmill: the saw shed and its log pile, sawdust, the tea hut. */
function timberB(): Draft {
  const a = new Draft(
    ind(
      "timber-b",
      "Sawmill",
      "open",
      ["s", "w"],
      [],
      "A small sawmill: the saw shed (logs in at one end, the saw bench, sawn timber stacked at the other, a roller door each end), the log pile in the yard, the tea hut.",
      "timber",
    ),
    16,
    8,
    0,
    2,
    "dirt",
  );
  a.room(0, 4, 0, 13, 3, "concrete/wood/wood");
  a.edge(0, "w", "garage", [4, 1], [4, 2]).edge(0, "e", "garage", [13, 1], [13, 2]);
  a.edge(0, "s", "door", [8, 3]);
  a.piece("woodpile", 5, 0, 0, "s").piece("woodpile", 6, 0, 0, "s");
  a.piece("workbench", 8, 0, 0, "s").piece("timber_stack", 10, 0, 0, "s");
  a.piece("timber_stack", 6, 3, 0, "n").piece("timber_stack", 10, 3, 0, "n");
  a.ceiling(8, 1, 0);
  a.fl(1, 4, 0, 13, 3, "roof");
  a.piece("woodpile", 0, 0, 0, "s").piece("woodpile", 1, 0, 0, "s").piece("woodpile", 0, 3, 0, "e");
  a.piece("woodpile", 2, 4, 0, "s").piece("woodpile", 0, 5, 0, "e");
  // The tea hut.
  a.room(0, 14, 4, 15, 5, "wood/wood/wood");
  a.edge(0, "w", "door", [14, 4]);
  a.piece("kitchen_counter", 15, 4, 0, "w").piece("chair", 15, 5, 0, "w");
  a.fl(1, 14, 4, 15, 5, "roof");
  a.piece("tyre_stack", 11, 5, 0, "n");
  front(a, 16, 8, 0, [[4, 7]], "chainlink_fence", [12]);
  a.lamp(9, 4, 0, "n");
  a.node("thrall", [9, 2, 0]).node("patrol", [5, 5, 0], [12, 4, 0]);
  return a;
}

/** A builders' merchant: the trade counter, the covered racks, the yard of timber and sacks. */
function timberC(): Draft {
  const a = new Draft(
    ind(
      "timber-c",
      "Builders' merchant",
      "open",
      ["s", "e"],
      ["recovery"],
      "A builders' merchant: the trade counter on the street (the counter, racks of fixings, the office behind), the covered racks of timber, the yard of stacked timber, pallets of sacks and a skip; the gate beside the shop.",
      "timber",
    ),
    16,
    16,
    0,
    2,
    "tarmac",
  );
  // The trade counter.
  a.room(0, 0, 9, 6, 14, "tile/brick/plaster");
  a.room(0, 0, 6, 6, 8, "concrete/brick/plaster"); // the office and store
  a.edge(0, "s", "door", [3, 14]).edge(0, "s", "glass", [1, 14], [2, 14], [4, 14], [5, 14]);
  a.edge(0, "n", "door", [5, 9]).edge(0, "e", "door", [6, 12]).edge(0, "e", "door", [6, 7]);
  a.piece("checkout_counter", 1, 11, 0, "s").piece("shelf_wall", 0, 9, 0, "s");
  a.piece("shelf_gondola", 4, 11, 0, "s").piece("shelf_wall", 1, 9, 0, "s");
  a.piece("desk_set_computer", 0, 6, 0, "s").piece("filing_cabinet", 0, 8, 0, "e");
  a.piece("pallet_racking_mixed", 3, 6, 0, "s").piece("pallet_racking", 4, 6, 0, "s");
  a.ceiling(3, 12, 0).ceiling(2, 7, 0);
  a.fl(1, 0, 6, 6, 14, "roof");
  a.sign(3, 14, 0, "s", 5, "BUILDING SUPPLIES", "#d08020", "#1a1a1a");
  a.fl(0, 0, 15, 6, 15, "pavement");
  // The covered racks.
  a.room(0, 0, 0, 15, 2, "concrete/metal/metal");
  for (let x = 0; x <= 15; x++) a.edge(0, "s", "open", [x, 2]);
  for (const x of [0, 4, 8, 12]) a.piece("timber_stack", x, 0, 0, "s");
  a.fl(1, 0, 0, 15, 2, "roof");
  a.ceiling(6, 1, 0);
  // The yard.
  a.piece("timber_stack", 8, 5, 0, "s").piece("timber_stack", 12, 5, 0, "s");
  a.piece("pallet_sacks", 8, 8, 0, "s").piece("pallet_sacks", 9, 8, 0, "s");
  a.piece("pallet_boxes", 13, 8, 0, "s").piece("skip", 13, 11, 0, "w");
  a.piece("forklift", 10, 11, 0, "n");
  a.fl(0, 7, 15, 15, 15, "pavement").fl(0, 8, 15, 11, 15, "tarmac");
  for (const x of [12, 14]) a.piece("chainlink_fence", x, 14, 0, "s");
  a.lamp(9, 13, 0).lamp(6, 12, 0, "e");
  a.node("thrall", [3, 10, 0], [10, 4, 0])
    .node("civilian", [2, 12, 0])
    .node("loot", [1, 7, 0])
    .node("patrol", [9, 13, 0], [15, 4, 0]);
  return a;
}

// ---------------------------------------------------------------------------
// Cold store over the blood bank (structure, a basement)

/** The cold store: the chilled hall, the docks, the office; the blood bank below. */
function coldstore(): Draft {
  const a = new Draft(
    ind(
      "coldstore",
      "Cold store",
      "structure",
      ["s"],
      ["den", "haven"],
      "A cold store: the chilled hall of racking behind insulated walls, the docks and a refrigerated lorry; the office by the gate, its stair down to what the house keeps below: the blood bank (fridges in rows, the feeding chairs, the coffins and the elder's room).",
    ),
    16,
    16,
    1,
    2,
    "tarmac",
  );
  const G = 1;
  const CHILL = "tile/metal/clinic";
  a.room(G, 1, 1, 10, 9, CHILL);
  a.edge(G, "s", "garage", [3, 9], [4, 9], [7, 9], [8, 9]);
  for (const x of [1, 6])
    for (let y = 1; y <= 6; y++) a.piece("pallet_racking_mixed", x, y, G, "e");
  for (let y = 1; y <= 6; y++) a.piece("pallet_racking", 10, y, G, "w");
  for (const y of [1, 2, 3]) a.piece("cooling_unit", 5, y, G, "w");
  a.piece("pallet_jack", 2, 8, G, "n").piece("pallet_boxes", 9, 8, G, "n");
  a.ceiling(3, 4, G).ceiling(8, 4, G).ceiling(6, 8, G);
  // The office and the stair down.
  a.room(G, 11, 1, 14, 5, OFFICE);
  a.room(G, 11, 6, 14, 9, "concrete/metal/plaster");
  a.flight(0, 14, 7, "n");
  a.edge(G, "w", "door", [11, 7]).edge(G, "n", "door", [13, 6]).edge(G, "s", "door", [12, 9]);
  a.edge(G, "e", "window", [14, 3]);
  a.piece("desk_set_computer", 12, 1, G, "s").piece("filing_cabinet", 14, 1, G, "w");
  a.piece("waiting_chairs", 11, 5, G, "n");
  a.piece("shelf_wall", 11, 9, G, "n");
  a.ceiling(12, 3, G).ceiling(12, 8, G);
  a.fl(G + 1, 1, 1, 14, 9, "roof");
  // Below: the blood bank.
  a.room(0, 1, 1, 10, 9, "tile/clinic/clinic");
  a.room(0, 11, 1, 14, 5, "stone/brick/plaster");
  a.room(0, 11, 6, 14, 9, "concrete/concrete/concrete");
  a.edge(0, "w", "door", [11, 8]).edge(0, "n", "door", [12, 6]);
  for (const x of [2, 3, 4, 7, 8, 9]) a.piece("blood_fridge", x, 1, 0, "s");
  a.piece("feeding_chair", 3, 4, 0, "s").piece("feeding_chair", 8, 4, 0, "s");
  a.piece("iv_stand", 4, 4, 0, "s").piece("iv_stand", 7, 4, 0, "s");
  a.piece("coffin_modern", 1, 8, 0, "n").piece("coffin_modern", 4, 8, 0, "n");
  a.piece("coffin_modern", 7, 8, 0, "n");
  a.piece("four_poster_bed", 13, 1, 0, "w").piece("wingback_chair", 11, 4, 0, "e");
  a.piece("candle_stand", 14, 5, 0, "w");
  a.ceiling(5, 3, 0).ceiling(5, 7, 0).ceiling(12, 3, 0);
  // The yard.
  for (const x of [3, 4, 7, 8]) a.piece("loading_dock", x, 10, G, "s");
  a.car("truck", 2, 12, G, "x", 1, "tarmac");
  a.piece("pallet_boxes", 0, 12, G, "e").piece("wheelie_bins", 15, 11, G, "w");
  a.piece("guard_booth", 14, 13, G, "w");
  front(a, 16, 16, G, [[10, 13]], "chainlink_barbed");
  a.lamp(5, 9, G, "s").lamp(12, 9, G, "s").lamp(15, 5, G);
  a.sign(5, 9, G, "s", 4, "COLD STORAGE", "#1a4a7a", "#ffffff");
  a.node("elder", [12, 2, 0])
    .node("vampire", [2, 7, 0], [6, 7, 0])
    .node("thrall", [12, 7, G], [3, 7, G], [9, 11, G], [13, 8, 0])
    .node("loot", [5, 2, 0])
    .node("patrol", [12, 13, G], [0, 5, G]);
  return a;
}

/** A meat-packing plant: the cutting hall, the chillers, the docks; the blood bank below. */
function coldstoreB(): Draft {
  const a = new Draft(
    ind(
      "coldstore-b",
      "Meat-packing plant",
      "structure",
      ["s", "e"],
      ["den", "haven"],
      "A meat-packing plant: the cutting hall (steel tables and sinks, a conveyor), two chiller rooms off it, the dock with its roller door; the changing room and the office, a stair down from the plant room to the blood bank (the plant's own blood, kept, and the coffins).",
      "coldstore",
    ),
    16,
    16,
    1,
    2,
    "concrete",
  );
  const G = 1;
  const HALL = "tile/brick/clinic";
  a.room(G, 1, 4, 10, 10, HALL);
  a.edge(G, "s", "garage", [2, 10], [3, 10]).edge(G, "s", "door", [8, 10]);
  a.piece("kitchen_island", 5, 5, G, "s").piece("kitchen_island", 7, 5, G, "s");
  a.piece("conveyor", 5, 8, G, "n").piece("conveyor", 7, 8, G, "n");
  a.piece("kitchen_sink", 10, 6, G, "w").piece("kitchen_sink", 10, 7, G, "w");
  a.piece("pallet_jack", 1, 6, G, "e");
  a.ceiling(3, 6, G).ceiling(7, 7, G);
  // The chillers.
  for (const x0 of [1, 6]) {
    a.room(G, x0, 1, x0 + 4, 3, "tile/metal/clinic");
    a.edge(G, "s", "door", [x0 + 2, 3]);
    for (const x of [x0, x0 + 1, x0 + 3, x0 + 4]) a.piece("cooling_unit", x, 1, G, "s");
    a.ceiling(x0 + 2, 2, G);
  }
  // Changing room, office, the plant room and its stair.
  a.room(G, 11, 1, 14, 4, "tile/brick/plaster");
  a.room(G, 11, 5, 14, 7, OFFICE);
  a.room(G, 11, 8, 14, 10, "concrete/brick/plaster");
  a.flight(0, 14, 8, "s");
  a.edge(G, "w", "door", [11, 3], [11, 5], [11, 9]).edge(G, "e", "door", [14, 5]);
  a.edge(G, "e", "window", [14, 2]).edge(G, "s", "door", [12, 10]);
  a.piece("shower", 14, 1, G, "s").piece("toilet_clean", 12, 1, G, "s");
  a.piece("basin", 13, 1, G, "s");
  a.piece("desk_set_computer", 13, 7, G, "n").piece("filing_cabinet", 11, 7, G, "e");
  a.piece("basement_boiler", 11, 10, G, "n").piece("generator", 12, 8, G, "s");
  a.ceiling(12, 3, G).ceiling(12, 6, G).ceiling(13, 9, G);
  a.fl(G + 1, 1, 1, 14, 10, "roof");
  // Below: the blood bank.
  a.room(0, 1, 4, 14, 10, "tile/clinic/clinic");
  a.room(0, 1, 1, 10, 3, "concrete/concrete/concrete");
  a.edge(0, "s", "door", [3, 3]);
  for (const x of [2, 3, 4, 5, 6]) a.piece("blood_fridge", x, 10, 0, "n");
  a.piece("feeding_chair", 5, 6, 0, "s").piece("feeding_chair", 8, 6, 0, "s");
  a.piece("exam_table", 10, 6, 0, "s");
  a.piece("coffin_modern", 1, 1, 0, "s").piece("coffin_modern", 4, 1, 0, "s");
  a.piece("coffin_antique", 7, 1, 0, "s").piece("candle_stand", 10, 1, 0, "w");
  a.ceiling(6, 7, 0).ceiling(5, 2, 0);
  // The yard.
  a.fl(0 + G, 0, 11, 15, 14, "tarmac");
  for (const x of [2, 3]) a.piece("loading_dock", x, 11, G, "s");
  a.car("truck", 6, 12, G, "x", 1, "tarmac");
  a.piece("wheelie_bins", 5, 13, G, "s").piece("dumpster_overflow", 15, 1, G, "s");
  front(a, 16, 16, G, [[0, 5]], "chainlink_fence");
  a.lamp(8, 10, G, "s").lamp(15, 9, G).lamp(12, 10, G, "s");
  a.node("elder", [12, 7, 0])
    .node("vampire", [3, 2, 0], [9, 2, 0])
    .node("thrall", [6, 7, G], [12, 6, G], [4, 12, G])
    .node("patrol", [14, 13, G], [15, 4, G]);
  return a;
}

/** A frozen-food depot: a smaller chilled shed, reefer lorries in the yard, the den under the plant room. */
function coldstoreC(): Draft {
  const a = new Draft(
    ind(
      "coldstore-c",
      "Frozen-food depot",
      "structure",
      ["s", "w"],
      ["den"],
      "A frozen-food depot: the chilled shed along the back (racking, the cold units humming), the drivers' room, refrigerated lorries waiting in the yard; under the plant room a hatch down to the house's cellar, the blood kept with the frozen stock.",
      "coldstore",
    ),
    16,
    16,
    1,
    2,
    "tarmac",
  );
  const G = 1;
  a.room(G, 0, 1, 10, 6, "tile/metal/clinic");
  a.edge(G, "s", "garage", [2, 6], [3, 6], [7, 6], [8, 6]);
  for (const x of [0, 1, 4, 5, 6, 9, 10]) a.piece("pallet_racking_mixed", x, 1, G, "s");
  a.piece("cooling_unit", 5, 3, G, "n").piece("cooling_unit", 0, 4, G, "e");
  a.piece("pallet_boxes", 10, 4, G, "w");
  a.ceiling(3, 3, G).ceiling(8, 3, G);
  a.room(G, 11, 1, 14, 3, "concrete/metal/plaster"); // plant room
  a.room(G, 11, 4, 14, 6, OFFICE); // drivers' room
  a.flight(0, 11, 2, "n");
  a.edge(G, "s", "door", [12, 3]).edge(G, "s", "door", [13, 6]).edge(G, "w", "door", [11, 5]);
  a.edge(G, "e", "window", [14, 5]);
  a.piece("generator", 13, 1, G, "s").piece("basement_boiler", 14, 3, G, "w");
  a.piece("cafe_table", 13, 5, G, "s").piece("drinks_fridge", 14, 4, G, "w");
  a.ceiling(13, 2, G).ceiling(12, 5, G);
  a.fl(G + 1, 0, 1, 14, 6, "roof");
  // Below: the cellar.
  a.room(0, 9, 1, 14, 6, "concrete/concrete/concrete");
  a.piece("blood_fridge", 9, 1, 0, "s").piece("blood_fridge", 10, 1, 0, "s");
  a.piece("coffin_modern", 9, 5, 0, "n").piece("coffin_modern", 12, 5, 0, "n");
  a.piece("feeding_chair", 13, 3, 0, "s").piece("candle_stand", 13, 1, 0, "s");
  a.ceiling(12, 3, 0);
  // The yard: the reefers.
  for (const x of [2, 3, 7, 8]) a.piece("loading_dock", x, 7, G, "s");
  a.car("truck", 0, 9, G, "x", 1, "tarmac");
  a.car("truck", 9, 9, G, "x", -1, "tarmac");
  a.car("car", 12, 12, G, "x", -1, "tarmac");
  a.piece("pallet_boxes", 5, 12, G, "s");
  front(a, 16, 16, G, [[2, 7]], "chainlink_fence", [10]);
  a.lamp(5, 6, G, "s").lamp(13, 6, G, "s").lamp(1, 12, G);
  a.sign(5, 6, G, "s", 4, "FROZEN FOODS", "#1a5a8a", "#ffffff");
  a.node("vampire", [10, 3, 0], [13, 4, 0])
    .node("thrall", [5, 4, G], [12, 5, G], [8, 13, G])
    .node("patrol", [4, 11, G], [15, 10, G]);
  return a;
}

// ---------------------------------------------------------------------------
// Workshop units (structure, 16 × 8)

function units(): Draft {
  const a = new Draft(
    ind(
      "units",
      "Workshop units",
      "structure",
      ["s"],
      ["nest"],
      "Three workshop units under one roof, each a roller door and a door on the yard: a car repairer (a car up on the floor, the bench), a sign-maker (benches, racks of sheet), and one let to the house (a van's worth of junk across the front, the coffins behind it).",
    ),
    16,
    8,
    0,
    2,
    "tarmac",
  );
  for (const [i, x0] of [0, 5, 10].entries()) {
    a.room(0, x0, 0, x0 + 4 + (i === 2 ? 1 : 0), 4, SHED);
    a.edge(0, "s", "garage", [x0 + 1, 4], [x0 + 2, 4]).edge(0, "s", "door", [x0 + 4, 4]);
  }
  a.car("car", 1, 0, 0, "y", 1, "concrete");
  a.piece("workbench", 4, 0, 0, "w")
    .piece("tool_chest", 4, 1, 0, "w")
    .piece("tyre_stack", 0, 4, 0, "e");
  a.piece("workbench", 5, 0, 0, "s").piece("workbench", 8, 1, 0, "w");
  a.piece("pallet_racking_mixed", 9, 0, 0, "s").piece("cnc_machine", 5, 2, 0, "e");
  a.piece("coffin_modern", 10, 0, 0, "e").piece("coffin_modern", 15, 0, 0, "w");
  a.piece("blood_fridge", 15, 2, 0, "w").piece("mattress_dumped", 10, 3, 0, "e");
  a.ceiling(2, 2, 0).ceiling(7, 2, 0).ceiling(12, 2, 0);
  a.fl(1, 0, 0, 15, 4, "roof");
  front(a, 16, 8, 0, [
    [0, 3],
    [6, 7],
    [10, 13],
  ]);
  a.lamp(4, 4, 0, "s").lamp(9, 4, 0, "s").lamp(14, 4, 0, "s");
  a.node("vampire", [12, 1, 0]).node("thrall", [7, 5, 0], [3, 2, 0]).node("patrol", [9, 5, 0]);
  return a;
}

/** Four narrow units, each a different trade: tyres, a church, a cash-and-carry, the house's. */
function unitsB(): Draft {
  const a = new Draft(
    ind(
      "units-b",
      "Trade units",
      "structure",
      ["s"],
      ["nest"],
      "A terrace of four small units on the street: a tyre fitter (tyres in stacks, a car in), a church in a unit (rows of chairs, the altar and lectern), a cash-and-carry (shelves, racking, the counter), and one shuttered, the house's.",
      "units",
    ),
    16,
    8,
    0,
    2,
    "tarmac",
  );
  for (const x0 of [0, 4, 8, 12]) {
    a.room(0, x0, 0, x0 + 3, 4, "concrete/brick/plaster");
    a.ceiling(x0 + 1, 2, 0);
  }
  a.edge(0, "s", "garage", [1, 4], [2, 4], [13, 4], [14, 4]).edge(0, "s", "door", [3, 4]);
  a.edge(0, "s", "door", [5, 4], [9, 4])
    .edge(0, "s", "window", [6, 4])
    .edge(0, "s", "glass", [10, 4]);
  // The tyre fitter.
  a.car("car", 1, 0, 0, "y", 1, "concrete");
  a.piece("tyre_stack", 0, 0, 0, "s").piece("tool_chest", 3, 0, 0, "s");
  // The church.
  a.piece("lectern", 4, 0, 0, "s").piece("altar", 5, 0, 0, "s");
  a.piece("waiting_chairs", 5, 2, 0, "n");
  // The cash-and-carry.
  a.piece("shelf_wall", 8, 0, 0, "s").piece("shelf_wall", 9, 0, 0, "s");
  a.piece("pallet_racking", 11, 0, 0, "s").piece("checkout_counter", 10, 2, 0, "s");
  a.piece("pallet_boxes", 8, 2, 0, "e");
  // The house's.
  a.piece("coffin_antique", 12, 0, 0, "e").piece("coffin_modern", 15, 0, 0, "w");
  a.piece("candle_stand", 15, 3, 0, "w").piece("feeding_chair", 12, 3, 0, "e");
  a.fl(1, 0, 0, 15, 4, "roof");
  a.sign(1, 4, 0, "s", 3, "TYRES", "#1a1a1a", "#f0e020");
  a.sign(6, 4, 0, "s", 3, "CHURCH", "#2a2a6a", "#ffffff");
  a.sign(10, 4, 0, "s", 3, "CASH & CARRY", "#a01a1a", "#ffffff");
  a.fl(0, 0, 5, 15, 7, "pavement").fl(0, 1, 5, 2, 7, "tarmac").fl(0, 13, 5, 14, 7, "tarmac");
  a.piece("wheelie_bins", 7, 5, 0, "s").piece("bicycle", 11, 5, 0, "s");
  a.lamp(3, 4, 0, "s").lamp(11, 4, 0, "s").lamp(8, 7, 0);
  a.node("vampire", [13, 2, 0])
    .node("thrall", [6, 5, 0], [2, 3, 0])
    .node("civilian", [5, 3, 0])
    .node("patrol", [9, 6, 0]);
  return a;
}

/** A small business park: units round a yard, the two-storey office at the side. */
function unitsC(): Draft {
  const a = new Draft(
    ind(
      "units-c",
      "Business park",
      "structure",
      ["s", "e"],
      ["nest", "den"],
      "A small business park: four units along the back (a printer's, a courier's, two empty), the two-storey office at the side with its stair, the yard between with parking. The upstairs office looks over the yard and the units' roofs.",
      "units",
    ),
    16,
    16,
    0,
    3,
    "tarmac",
  );
  for (const x0 of [0, 3, 6, 9]) {
    a.room(0, x0, 0, x0 + 2, 5, SHED);
    a.edge(0, "s", "garage", [x0, 5], [x0 + 1, 5]);
    a.ceiling(x0 + 1, 2, 0);
  }
  a.piece("cnc_machine", 2, 0, 0, "s").piece("pallet_boxes", 2, 2, 0, "w");
  a.piece("pallet_racking", 5, 0, 0, "s");
  a.car("suv", 3, 0, 0, "y", 1, "concrete");
  a.piece("trash_bags", 8, 0, 0, "s").piece("mattress_dumped", 11, 0, 0, "s");
  a.fl(1, 0, 0, 11, 5, "roof");
  // The office.
  a.room(0, 12, 0, 15, 8, OFFICE);
  a.flight(0, 15, 2, "n");
  a.edge(0, "w", "door", [12, 7]).edge(0, "s", "door", [13, 8]).edge(0, "s", "window", [14, 8]);
  a.piece("clinic_reception", 12, 1, 0, "s").piece("waiting_chairs", 13, 5, 0, "w");
  a.ceiling(13, 4, 0);
  a.room(1, 12, 0, 15, 8, OFFICE);
  a.edge(1, "w", "window", [12, 3], [12, 6]).edge(1, "s", "window", [14, 8]);
  a.piece("desk_set_computer", 13, 4, 1, "n").piece("desk_set_computer", 13, 6, 1, "s");
  a.piece("filing_cabinet", 12, 8, 1, "n").piece("bookcase", 14, 0, 1, "s");
  a.ceiling(13, 3, 1).ceiling(13, 7, 1);
  a.fl(2, 12, 0, 15, 8, "roof");
  // The yard and parking.
  a.car("car", 1, 9, 0, "y", -1).car("car", 4, 9, 0, "y", -1).car("car", 9, 10, 0, "y", 1);
  a.piece("wheelie_bins", 15, 10, 0, "w").piece("pallet_boxes", 8, 7, 0, "s");
  front(a, 16, 16, 0, [[6, 9]]);
  a.ob(0, "high:tree", [0, 13], [12, 13]);
  a.lamp(7, 12, 0).lamp(13, 8, 0, "s");
  a.sign(13, 8, 0, "s", 3, "OFFICES", "#2a2a2a", "#ffffff");
  a.node("vampire", [10, 2, 0], [14, 2, 1])
    .node("thrall", [7, 8, 0], [13, 3, 0], [4, 4, 0])
    .node("patrol", [10, 13, 0], [12, 11, 0]);
  return a;
}

export const DRAFTS: Drafts = {
  warehouse: () => warehouse().done(),
  "warehouse-b": () => warehouseB().done(),
  "warehouse-c": () => warehouseC().done(),
  containers: () => containers().done(),
  "containers-b": () => containersB().done(),
  "containers-c": () => containersC().done(),
  tanks: () => tanks().done(),
  "tanks-b": () => tanksB().done(),
  "tanks-c": () => tanksC().done(),
  works: () => works().done(),
  "works-b": () => worksB().done(),
  "works-c": () => worksC().done(),
  scrapyard: () => scrapyard().done(),
  "scrapyard-b": () => scrapyardB().done(),
  "scrapyard-c": () => scrapyardC().done(),
  timber: () => timber().done(),
  "timber-b": () => timberB().done(),
  "timber-c": () => timberC().done(),
  coldstore: () => coldstore().done(),
  "coldstore-b": () => coldstoreB().done(),
  "coldstore-c": () => coldstoreC().done(),
  units: () => units().done(),
  "units-b": () => unitsB().done(),
  "units-c": () => unitsC().done(),
};
