// The light urban blocks' drafts (docs/design/block-design.md): `npm run draft -- light`.
// The greener side of town: family houses, a bungalow, a semi-detached pair, a parade of
// shops, a petrol station, a park, a square, allotments, a backstreet garage over a den,
// a doctor's surgery over a cold store. Coordinates: x east, y south; the south row is
// the pavement on the street.
import { Draft, meta as m, type Drafts, type S } from "./kit";
import type { BlockMeta } from "../../src/tactical/map/blocks";

const light = (
  id: string,
  name: string,
  type: BlockMeta["type"],
  entrances: S[],
  targets: BlockMeta["targets"],
  notes: string,
  variantOf?: string,
) => m(id, name, ["light"], type, entrances, targets, notes, variantOf);

const hedgeRow = (a: Draft, y: number, x0: number, x1: number, gaps: number[] = []) =>
  a.row(0, "high:hedge", y, x0, x1, gaps);
/**
 * A fence of two-tile pieces (picket, chain-link, privacy) from `from` to `to` (an even
 * run) along row `line` (facing n or s) or column `line` (facing e or w). One-tile
 * "low:fence" props draw as plain boxes: fences are pieces.
 */
const fence = (
  a: Draft,
  z: number,
  kind: string,
  face: S,
  line: number,
  from: number,
  to: number,
) => {
  if ((to - from + 1) % 2) throw new Error(`${kind} ${from}..${to}: an odd run`);
  for (let i = from; i < to; i += 2)
    a.piece(
      kind,
      face === "n" || face === "s" ? i : line,
      face === "n" || face === "s" ? line : i,
      z,
      face,
    );
  return a;
};
/** Picket fence pieces (two tiles each) along row y from x, facing the street. */
const pickets = (a: Draft, z: number, y: number, ...xs: number[]) => {
  for (const x of xs) a.piece("picket_fence", x, y, z, "s");
  return a;
};

// ---------------------------------------------------------------------------
// Family house

function house(v: "a" | "b" | "c" = "a") {
  const a = new Draft(
    v === "b"
      ? light(
          "house-b",
          "Family house, rendered",
          "structure",
          ["s", "n"],
          ["nest", "rescue"],
          "The family house the other way round, rendered: the drive on the left, an SUV on it, a picket fence on the street, vegetables and a dog in the back garden instead of the trampoline.",
          "house",
        )
      : v === "c"
        ? light(
            "house-c",
            "Family house, garden room",
            "structure",
            ["s", "n"],
            ["nest", "rescue"],
            "The family house knocked through the other way: the kitchen at the front on the street, the living room across the back with sliding doors onto the patio. No side door: in by the front or the garden.",
            "house",
          )
        : light(
            "house",
            "Family house",
            "structure",
            ["s", "n"],
            ["nest", "rescue"],
            "Two-storey brick house on a deep lot. Ground: hall with the stairs, living room at the front, kitchen-diner across the back (back door to the garden, side door to the drive). Upstairs: main bedroom at the front, a child's room, the bathroom. Car on the drive, lawn and hedge at the front; patio, trampoline and shed behind, a gate in the back fence.",
          ),
    8,
    16,
    0,
    3,
    "grass",
  );
  const wall = v === "b" ? "plaster" : "brick";
  const W = `wood/${wall}/plaster`,
    K = `tile/${wall}/plaster`;
  a.fl(0, 0, 15, 7, 15, "pavement")
    .fl(0, 6, 3, 7, 14, "concrete") // the drive, through to the garden
    .fl(0, 4, 11, 4, 14, "pavement") // the path
    .fl(0, 0, 3, 3, 3, "stone"); // the patio
  if (v !== "c") {
    // Ground floor.
    a.room(0, 0, 7, 3, 10, W) // living room
      .room(0, 4, 7, 5, 10, W) // hall
      .room(0, 0, 4, 5, 6, K); // kitchen-diner
    a.flight(0, 5, 8, "n");
    a.edge(0, "s", "door", [4, 10]).edge(0, "w", "door", [4, 10]).edge(0, "n", "door", [4, 7]);
    a.edge(0, "n", "door", [5, 4]).edge(0, "e", "door", [5, 6]);
    a.edge(0, "s", "window", [1, 10], [2, 10]).edge(0, "w", "window", [0, 8], [0, 9], [0, 5]);
    a.edge(0, "n", "window", [2, 4], [3, 4]);
    a.piece("kitchen_fridge", 0, 4, 0, "s")
      .piece("kitchen_counter", 1, 4, 0, "s")
      .piece("kitchen_sink", 2, 4, 0, "s")
      .piece("kitchen_stove", 3, 4, 0, "s")
      .piece("kitchen_counter", 4, 4, 0, "s");
    a.ob(0, "low:table", [2, 6], [3, 6]);
    a.piece("sofa", 0, 8, 0, "e").piece("tv", 3, 8, 0, "w");
    a.piece("bookcase", 0, 7, 0, "e");
  } else {
    // Ground floor: the kitchen at the front, the living room behind.
    a.room(0, 0, 7, 3, 10, K) // kitchen
      .room(0, 4, 7, 5, 10, W) // hall
      .room(0, 0, 4, 5, 6, W); // living room
    a.flight(0, 5, 8, "n");
    a.edge(0, "s", "door", [4, 10]).edge(0, "w", "door", [4, 10]).edge(0, "n", "door", [4, 7]);
    a.edge(0, "n", "slide", [2, 4], [3, 4]);
    a.edge(0, "s", "window", [1, 10], [2, 10]).edge(0, "w", "window", [0, 8], [0, 9], [0, 5]);
    a.piece("kitchen_fridge", 0, 7, 0, "e")
      .piece("kitchen_counter", 0, 8, 0, "e")
      .piece("kitchen_sink", 0, 9, 0, "e")
      .piece("kitchen_stove", 0, 10, 0, "e");
    a.ob(0, "low:table", [2, 8], [2, 9]);
    a.piece("tv", 0, 4, 0, "e").piece("sofa", 5, 4, 0, "w");
    a.piece("bookcase", 0, 6, 0, "e").piece("wingback_chair", 3, 6, 0, "n");
  }
  // Upstairs.
  a.room(1, 0, 8, 3, 10, W) // main bedroom
    .room(1, 0, 4, 2, 7, W) // child's room
    .room(1, 3, 4, 5, 6, K) // bathroom
    .room(1, 3, 7, 5, 7, W) // landing
    .more(1, 4, 8, 5, 10, W);
  a.edge(1, "e", "door", [3, 9], [2, 7]).edge(1, "s", "door", [4, 6]);
  a.edge(1, "s", "window", [1, 10], [2, 10]).edge(1, "n", "window", [1, 4], [4, 4]);
  a.edge(1, "w", "window", [0, 6]);
  a.piece("bed", 0, 8, 1, "e").piece("wardrobe", 3, 10, 1, "w");
  a.piece("bed_single", 0, 4, 1, "s").piece("wardrobe", 2, 4, 1, "s").piece("chair", 1, 7, 1, "n");
  a.piece("toilet_clean", 3, 4, 1, "s").piece("bath", 5, 4, 1, "s").piece("basin", 5, 6, 1, "w");
  a.fl(2, 0, 4, 5, 10, "roof");
  // Front: lawn, the hedge or the fence, the gate on the path, the car on the drive.
  if (v === "b") pickets(a, 0, 14, 0, 2).piece("picket_gate", 5, 14, 0, "s");
  else hedgeRow(a, 14, 0, 5, [4]);
  a.piece("mailbox_post", 5, 13, 0, "w");
  a.ob(0, "high:tree", [1, 12]);
  if (v === "b") a.car("suv", 6, 10, 0, "y", 1, "concrete");
  else a.car("car", 6, 11, 0, "y", 1, "concrete");
  // Back: the fence, patio, and the garden.
  fence(a, 0, "privacy_fence", "n", 0, 0, 5);
  if (v === "a") {
    a.piece("patio_set", 1, 3, 0, "n").piece("bbq_grill", 3, 3, 0, "n");
    a.piece("trampoline", 2, 1, 0, "s").piece("garden_shed", 0, 1, 0, "e");
    a.piece("rotary_clothesline", 5, 1, 0, "s");
  } else if (v === "b") {
    a.piece("patio_set", 1, 3, 0, "n").piece("bbq_grill", 3, 3, 0, "n");
    a.piece("veg_bed", 2, 1, 0, "s").piece("veg_bed", 3, 1, 0, "s").piece("veg_bed", 4, 1, 0, "s");
    a.piece("garden_shed", 0, 1, 0, "e").piece("doghouse", 5, 2, 0, "w");
    a.piece("lawnmower", 4, 2, 0, "s");
  } else {
    a.piece("patio_set", 0, 3, 0, "n").piece("sun_lounger", 2, 2, 0, "s");
    a.piece("trampoline", 3, 1, 0, "s").piece("garden_shed", 0, 1, 0, "e");
    a.piece("bbq_grill", 5, 3, 0, "w");
  }
  a.lamp(4, 11, 0, "n").lamp(v === "c" ? 2 : 5, 3, 0, "s");
  a.node("vampire", [2, 9, 1], [1, 6, 1])
    .node("thrall", v === "c" ? [3, 8, 0] : [2, 8, 0], [4, 5, 0], [6, 9, 0])
    .node("prisoner", [3, 5, 1])
    .node("patrol", [2, 12, 0], [6, 1, 0]);
  if (v === "b") a.mirror();
  return a.done();
}

// ---------------------------------------------------------------------------
// Bungalow

function bungalow(v: "a" | "b" | "c" = "a") {
  const a = new Draft(
    v === "b"
      ? light(
          "bungalow-b",
          "Bungalow, brick",
          "structure",
          ["s", "n"],
          ["nest", "rescue"],
          "The bungalow the other way round, in brick: a carport (open at the front and side) instead of the garage, a utility room behind it with the back door; the living room at the back with sliding doors to the patio, the bedroom at the front; the kitchen units along the back wall.",
          "bungalow",
        )
      : v === "c"
        ? light(
            "bungalow-c",
            "Bungalow with garden room",
            "structure",
            ["s", "n"],
            ["nest", "rescue"],
            "The bungalow without its garage: a garden room off the back lobby, glass on two sides and sliding doors to the garden, and the car out on a long drive beside the kitchen.",
            "bungalow",
          )
        : light(
            "bungalow",
            "Bungalow with garage",
            "structure",
            ["s", "n"],
            ["nest", "rescue"],
            "Single-storey plastered bungalow with an attached garage. A corridor hall from the front door to the back door; living room and kitchen at the front, two bedrooms and the bathroom behind; a back lobby from the kitchen to the garage. Picket fence on the street, the drive to the roller door; patio, shed and vegetables behind.",
          ),
    16,
    16,
    0,
    2,
    "grass",
  );
  const wall = v === "b" ? "brick" : "plaster";
  const W = `wood/${wall}/plaster`,
    K = `tile/${wall}/plaster`;
  a.fl(0, 0, 15, 15, 15, "pavement")
    .fl(0, 5, 12, 5, 14, "pavement")
    .fl(0, 12, v === "c" ? 8 : 12, 13, 14, "concrete")
    .fl(0, 3, 2, 7, 3, "stone");
  a.room(0, 1, 4, 4, 7, W) // bedroom (b: the living room)
    .room(0, 1, 8, 4, 11, W) // living room (b: the bedroom)
    .room(0, 5, 4, 6, 11, W) // hall
    .room(0, 7, 4, 10, 6, W) // second bedroom
    .room(0, 7, 7, 9, 8, K) // bathroom
    .room(0, 10, 7, 10, 8, K) // back lobby
    .room(0, 7, 9, 10, 11, K); // kitchen
  if (v === "c")
    a.room(0, 11, 4, 14, 7, K); // garden room
  else if (v === "b")
    a.room(0, 11, 4, 14, 6, K) // utility
      .room(0, 11, 7, 14, 11, `concrete/${wall}/plaster`); // carport
  else a.room(0, 11, 4, 14, 11, `concrete/${wall}/plaster`); // garage
  a.edge(0, "s", "door", [5, 11]).edge(0, "n", "door", [5, 4]);
  a.edge(0, "e", "door", [4, 6], [4, 8], [10, 7]);
  a.edge(0, "w", "door", [7, 5], [7, 7], [7, 10]).edge(0, "s", "door", [10, 8]);
  if (v === "a") a.edge(0, "s", "garage", [12, 11], [13, 11]);
  if (v === "b") {
    a.edge(0, "s", "open", [11, 11], [12, 11], [13, 11], [14, 11]);
    a.edge(0, "e", "open", [14, 7], [14, 8], [14, 9], [14, 10], [14, 11]);
    a.edge(0, "s", "door", [13, 6]).edge(0, "n", "door", [12, 4]);
  }
  a.edge(0, "s", "window", [2, 11], [3, 11], [8, 11], [9, 11]);
  if (v === "b") a.edge(0, "n", "slide", [2, 4], [3, 4]).edge(0, "n", "window", [8, 4], [9, 4]);
  else a.edge(0, "n", "window", [2, 4], [3, 4], [8, 4], [9, 4]);
  a.edge(0, "w", "window", [1, 5], [1, 9]);
  if (v === "c") {
    a.edge(0, "n", "slide", [12, 4], [13, 4]).edge(0, "e", "glass", [14, 5], [14, 6]);
    a.edge(0, "s", "glass", [12, 7], [13, 7]).edge(0, "e", "window", [10, 10]);
  } else if (v === "a") a.edge(0, "e", "window", [14, 6]);
  else a.edge(0, "e", "window", [14, 5]);
  // Living room, bedrooms.
  if (v === "b") {
    // The living room at the back, the bedroom at the front.
    a.piece("sofa_modern", 2, 7, 0, "n").piece("tv", 2, 5, 0, "s");
    a.piece("bed", 1, 9, 0, "e").piece("wardrobe", 4, 11, 0, "n");
  } else {
    if (v === "a") a.piece("sofa", 1, 9, 0, "e");
    else a.piece("sofa_modern", 2, 9, 0, "e");
    a.piece("tv", 4, 9, 0, "w");
    a.piece("bed", 1, 5, 0, "e").piece("wardrobe", 4, 4, 0, "s");
  }
  a.piece("bed", 9, 4, 0, "s").piece("wardrobe", 10, 6, 0, "w");
  // Bathroom, kitchen.
  a.piece("bath", 9, 7, 0, "w").piece("toilet_clean", 9, 8, 0, "w").piece("basin", 7, 8, 0, "e");
  if (v === "a") {
    a.piece("washing_machine", 7, 11, 0, "n")
      .piece("kitchen_sink", 8, 11, 0, "n")
      .piece("kitchen_stove", 9, 11, 0, "n");
    a.ob(0, "low:table", [8, 9], [9, 9]);
  } else {
    // The units along the back wall (as the bungalow was redrawn in the editor).
    a.piece("kitchen_counter", 7, 9, 0, "s")
      .piece("kitchen_stove", 8, 9, 0, "s")
      .piece("kitchen_sink", 9, 9, 0, "s");
  }
  a.piece("kitchen_fridge", 10, 11, 0, "n");
  if (v === "c") {
    // The garden room: a sofa, a chair, a table.
    a.piece("sofa_modern", 14, 5, 0, "w").piece("lounge_chair", 11, 4, 0, "s");
    a.ob(0, "low:table", [12, 5]);
    a.piece("washing_machine", 7, 11, 0, "n");
    a.car("car", 12, 10, 0, "y", 1, "concrete");
    a.fl(1, 1, 4, 14, 7, "roof").fl(1, 1, 8, 10, 11, "roof");
  } else if (v === "b") {
    // The carport, the utility behind it.
    a.car("car", 12, 8, 0, "y", 1, "concrete");
    a.piece("washing_machine", 14, 4, 0, "w").piece("tool_rack", 11, 4, 0, "s");
    a.piece("workbench", 14, 6, 0, "w").piece("bicycle", 11, 9, 0, "e");
    a.fl(1, 1, 4, 14, 11, "roof");
  } else {
    // Garage: the car nosed out, the bench at the back.
    a.car("car", 12, 5, 0, "y", 1, "concrete");
    a.piece("workbench", 14, 4, 0, "s").piece("tool_rack", 11, 4, 0, "s");
    a.piece("bicycle", 11, 9, 0, "e").piece("tyre_stack", 14, 10, 0, "w");
    a.fl(1, 1, 4, 14, 11, "roof");
  }
  // Front: the fence, gaps for the path and the drive.
  pickets(a, 0, 14, 0, 2, 6, 8, 10).piece("picket_fence", 14, 14, 0, "s");
  a.ob(0, "high:tree", [1, 12], [9, 13]);
  a.piece("mailbox_post", 4, 13, 0, "s");
  // Back: hedge with a gap, patio, shed, vegetables.
  hedgeRow(a, 0, 0, 15, [8]);
  a.piece("patio_set", 3, 2, 0, "s")
    .piece("sun_lounger", 6, 2, 0, "s")
    .piece("bbq_grill", 7, 3, 0, "w");
  a.piece("rotary_clothesline", 10, 2, 0, "s").piece("garden_shed", 14, 1, 0, "w");
  a.piece("veg_bed", 11, 1, 0, "s").piece("veg_bed", 12, 1, 0, "s");
  a.ob(0, "high:tree", [1, 1]);
  a.lamp(5, 12, 0, "n").lamp(5, 3, 0, "s");
  if (v === "c") a.lamp(12, 3, 0, "s").ceiling(12, 6, 0);
  else if (v === "b") a.lamp(13, 3, 0, "s").ceiling(12, 9, 0).ceiling(12, 5, 0);
  else a.lamp(12, 12, 0, "n").ceiling(12, 9, 0);
  a.node("vampire", [3, 6, 0], [8, 5, 0])
    .node("thrall", [3, 10, 0], v === "b" ? [11, 10, 0] : [12, 9, 0], [8, 10, 0])
    .node("prisoner", [8, 8, 0])
    .node("patrol", [8, 13, 0], [9, 2, 0]);
  if (v === "b") a.mirror();
  return a.done();
}

// ---------------------------------------------------------------------------
// Semi-detached pair

function duplex(v: "a" | "b" | "c" = "a") {
  const a = new Draft(
    v === "b"
      ? light(
          "duplex-b",
          "Semi-detached pair, rendered",
          "structure",
          ["s", "n"],
          ["nest", "rescue"],
          "The pair rendered, picket fences on the street instead of hedges: an SUV on one drive, a car on the other; one back garden of vegetable beds, the other gone to trees and a woodpile.",
          "duplex",
        )
      : v === "c"
        ? light(
            "duplex-c",
            "Semi-detached pair, knocked through",
            "structure",
            ["s", "n"],
            ["nest", "rescue"],
            "Both halves of the pair with the kitchen at the front and the living room across the back, sliding doors onto the garden; no side doors.",
            "duplex",
          )
        : light(
            "duplex",
            "Semi-detached pair",
            "structure",
            ["s", "n"],
            ["nest", "rescue"],
            "Two houses sharing a party wall, each the other's mirror: hall and stairs by the drive, living room on the party wall, kitchen across the back with a side door to the drive. Upstairs a main bedroom, a single room and the bathroom. Each with its own drive, hedge and back garden; a fence between the gardens.",
          ),
    16,
    16,
    0,
    3,
    "grass",
  );
  const wall = v === "b" ? "plaster" : "brick";
  const W = `wood/${wall}/plaster`,
    K = `tile/${wall}/plaster`;
  // The left house; pair() makes the right.
  a.fl(0, 0, 1, 1, 14, "concrete").fl(0, 3, 11, 3, 14, "pavement");
  if (v !== "c") {
    a.room(0, 4, 7, 7, 10, W) // living room
      .room(0, 2, 7, 3, 10, W) // hall
      .room(0, 2, 4, 7, 6, K); // kitchen
    a.flight(0, 2, 8, "n");
    a.edge(0, "s", "door", [3, 10]).edge(0, "e", "door", [3, 8]);
    a.edge(0, "n", "door", [3, 7], [6, 4]);
    a.edge(0, "w", "door", [2, 5]);
    a.edge(0, "s", "window", [5, 10], [6, 10]).edge(0, "n", "window", [4, 4], [5, 4]);
    a.piece("kitchen_counter", 2, 4, 0, "s")
      .piece("kitchen_stove", 3, 4, 0, "s")
      .piece("kitchen_sink", 4, 4, 0, "s")
      .piece("kitchen_counter", 5, 4, 0, "s")
      .piece("kitchen_fridge", 7, 4, 0, "s");
    a.ob(0, "low:table", [4, 6], [5, 6]);
    a.piece("sofa", 4, 9, 0, "e").piece("tv", 7, 9, 0, "w");
    a.piece("bookcase", 4, 7, 0, "s").piece("wingback_chair", 7, 7, 0, "w");
  } else {
    a.room(0, 4, 7, 7, 10, K) // kitchen
      .room(0, 2, 7, 3, 10, W) // hall
      .room(0, 2, 4, 7, 6, W); // living room
    a.flight(0, 2, 8, "n");
    a.edge(0, "s", "door", [3, 10]).edge(0, "e", "door", [3, 8]).edge(0, "n", "door", [3, 7]);
    a.edge(0, "n", "slide", [4, 4], [5, 4]);
    a.edge(0, "s", "window", [5, 10], [6, 10]);
    a.piece("kitchen_fridge", 4, 10, 0, "n")
      .piece("kitchen_counter", 5, 10, 0, "n")
      .piece("kitchen_sink", 6, 10, 0, "n")
      .piece("kitchen_stove", 7, 10, 0, "n");
    a.ob(0, "low:table", [5, 8]);
    a.piece("tv", 2, 4, 0, "e").piece("sofa", 7, 4, 0, "w");
    a.piece("wingback_chair", 2, 6, 0, "e");
  }
  a.room(1, 2, 7, 4, 7, W) // landing
    .more(1, 2, 8, 3, 10, W)
    .room(1, 4, 8, 7, 10, W) // main bedroom
    .room(1, 5, 4, 7, 7, W) // single room
    .room(1, 2, 4, 4, 6, K); // bathroom
  a.edge(1, "e", "door", [3, 9], [4, 7]).edge(1, "n", "door", [3, 7]);
  a.edge(1, "s", "window", [5, 10], [6, 10]).edge(1, "n", "window", [3, 4], [6, 4]);
  a.piece("bed", 6, 8, 1, "w").piece("wardrobe", 4, 10, 1, "n");
  a.piece("bed_single", 6, 4, 1, "w").piece("wardrobe", 5, 6, 1, "e");
  a.piece("bath", 2, 4, 1, "e").piece("toilet_clean", 4, 4, 1, "s").piece("basin", 2, 6, 1, "e");
  a.fl(2, 2, 4, 7, 10, "roof");
  if (v === "b") pickets(a, 0, 14, 4, 6).piece("picket_gate", 2, 14, 0, "s");
  else hedgeRow(a, 14, 2, 7, [3]);
  hedgeRow(a, 0, 0, 7, [1]);
  a.lamp(3, 11, 0, "n");
  if (v !== "c") a.lamp(1, 5, 0, "e");
  a.node("vampire", [5, 9, 1]).node("thrall", [4, 5, 0]);
  a.pair();
  // Two homes, not twins: their own cars and gardens.
  if (v === "b")
    a.car("suv", 0, 10, 0, "y", 1, "concrete").car("car", 14, 11, 0, "y", -1, "concrete");
  else a.car("car", 0, 11, 0, "y", 1, "concrete").car("suv", 14, 10, 0, "y", -1, "concrete");
  a.piece("privacy_fence", 8, 1, 0, "e").ob(0, "high:hedge", [8, 3]);
  if (v === "b") {
    a.piece("veg_bed", 3, 1, 0, "s").piece("veg_bed", 4, 1, 0, "s").piece("veg_bed", 5, 1, 0, "s");
    a.piece("garden_shed", 7, 1, 0, "w").piece("patio_set", 4, 3, 0, "n");
    a.ob(0, "high:tree", [10, 1], [13, 2]).piece("woodpile", 12, 1, 0, "s");
    a.piece("rotary_clothesline", 11, 3, 0, "s");
  } else {
    a.piece("rotary_clothesline", 3, 1, 0, "s").piece("patio_set", 5, 2, 0, "n");
    a.piece("garden_shed", 7, 1, 0, "w");
    a.piece("trampoline", 11, 1, 0, "s").piece("bbq_grill", 13, 3, 0, "n");
  }
  a.ob(0, "high:tree", [6, 12], [12, 12]).piece("bicycle", 10, 12, 0, "s");
  a.node("prisoner", [3, 5, 1], [12, 5, 1]).node("patrol", [8, 13, 0], [v === "b" ? 6 : 4, 1, 0]);
  return a.done();
}

// ---------------------------------------------------------------------------
// Parade of shops

function parade(v: "a" | "b" | "c" = "a") {
  const a = new Draft(
    v === "b"
      ? light(
          "parade-b",
          "Parade of shops: chemist, chippy, newsagent",
          "structure",
          ["s", "n"],
          ["nest"],
          "The same terrace of three shops with flats over them, other shops in it: a pharmacy, a fish and chip shop with booths, a newsagent.",
          "parade",
        )
      : v === "c"
        ? light(
            "parade-c",
            "Parade of shops, a unit to let",
            "structure",
            ["s", "n"],
            ["nest"],
            "The terrace the other way round: the laundrette at the end, a tea room, and the old mini mart empty and to let, rubbish and a dumped mattress inside.",
            "parade",
          )
        : light(
            "parade",
            "Parade of shops",
            "structure",
            ["s", "n"],
            ["nest"],
            "A terrace of three shops with flats over them: a mini mart, a café and a laundrette, glass on the street, back doors on the service lane behind. Between the mart and the café, the flats' own door and stairs; a flat either side of the landing. Bins on the lane.",
          ),
    16,
    8,
    0,
    3,
    "tarmac",
  );
  const T = "tile/brick/plaster",
    W = "wood/brick/plaster";
  a.fl(0, 0, 7, 15, 7, "pavement");
  a.room(0, 0, 2, 5, 6, T) // first shop
    .room(0, 6, 2, 7, 6, T) // the flats' lobby
    .room(0, 8, 2, 11, 6, W) // second shop
    .room(0, 12, 2, 15, 6, T); // third shop
  a.flight(0, 7, 3, "n");
  a.edge(0, "s", "door", [1, 6]).edge(0, "s", "glass", [2, 6], [3, 6], [4, 6]);
  a.edge(0, "n", "door", [0, 2]);
  if (v === "a") {
    // Mart: fridges at the back, shelves and gondolas, the till by the door.
    a.piece("drinks_fridge", 2, 2, 0, "s")
      .piece("drinks_fridge", 3, 2, 0, "s")
      .piece("drinks_fridge", 4, 2, 0, "s")
      .piece("shelf_wall", 5, 2, 0, "s");
    a.piece("shelf_wall", 0, 4, 0, "e").piece("shelf_wall", 0, 5, 0, "e");
    a.piece("shelf_gondola", 2, 4, 0, "e").piece("shelf_gondola", 2, 5, 0, "e");
    a.piece("checkout_counter", 4, 4, 0, "w");
    a.sign(2, 6, 0, "s", 4, "MINI MART", "#2a6a3a", "#f0f0e0");
  } else if (v === "b") {
    // Pharmacy: cabinets behind the counter, shelves down the side.
    a.piece("medicine_cabinet", 2, 2, 0, "s")
      .piece("medicine_cabinet", 3, 2, 0, "s")
      .piece("medicine_cabinet", 4, 2, 0, "s")
      .piece("shelf_wall", 5, 2, 0, "s");
    a.piece("shelf_wall", 0, 4, 0, "e").piece("shelf_wall", 0, 5, 0, "e");
    a.piece("shelf_gondola", 2, 4, 0, "e").piece("shelf_gondola", 2, 5, 0, "e");
    a.piece("checkout_counter", 4, 4, 0, "w");
    a.sign(2, 6, 0, "s", 4, "PHARMACY", "#1a7a4a", "#ffffff");
  } else {
    // The empty unit: a shelf left behind, rubbish, a mattress someone sleeps on.
    a.piece("shelf_wall", 0, 4, 0, "e").piece("trash_bags", 4, 2, 0, "s");
    a.piece("rubble_pile", 2, 5, 0, "s").piece("mattress_dumped", 5, 4, 0, "w");
    a.piece("pallet_boxes", 2, 2, 0, "s");
    a.sign(2, 6, 0, "s", 4, "TO LET", "#d8d8d0", "#202020");
  }
  // Lobby.
  a.edge(0, "s", "door", [6, 6]).edge(0, "n", "door", [6, 2]);
  a.edge(0, "s", "door", [10, 6]).edge(0, "s", "glass", [8, 6], [9, 6], [11, 6]);
  a.edge(0, "n", "door", [11, 2]);
  if (v === "b") {
    // Chip shop: fryers along the back, the counter, booths by the window.
    a.piece("kitchen_stove", 8, 2, 0, "s")
      .piece("kitchen_stove", 9, 2, 0, "s")
      .piece("kitchen_counter", 10, 2, 0, "s");
    a.piece("fastfood_counter", 9, 4, 0, "s").piece("booth", 8, 5, 0, "e");
    a.sign(9, 6, 0, "s", 3, "FISH & CHIPS", "#1a3a7a", "#f0e020");
  } else {
    // Café: the kitchen line at the back, the counter, tables by the window.
    a.piece("kitchen_counter", 8, 2, 0, "s")
      .piece("kitchen_stove", 9, 2, 0, "s")
      .piece("kitchen_fridge", 10, 2, 0, "s");
    a.piece("coffee_counter", 9, 4, 0, "s");
    a.piece("cafe_table", 8, 5, 0, "s").piece("cafe_table", 11, 5, 0, "s");
    if (v === "c") a.sign(9, 6, 0, "s", 3, "TEA ROOM", "#6a2a3a", "#f8e8d0");
    else a.sign(9, 6, 0, "s", 3, "CAFE", "#5a3a20", "#f0e0c0");
  }
  a.edge(0, "s", "door", [13, 6]).edge(0, "s", "glass", [12, 6], [14, 6], [15, 6]);
  a.edge(0, "n", "door", [12, 2]);
  if (v === "b") {
    // Newsagent: shelves and fridges round the walls, the papers by the till.
    a.piece("shelf_wall", 15, 2, 0, "w")
      .piece("shelf_wall", 15, 3, 0, "w")
      .piece("shelf_wall", 15, 4, 0, "w");
    a.piece("drinks_fridge", 13, 2, 0, "s");
    a.piece("checkout_counter", 12, 4, 0, "e").piece("news_rack", 14, 5, 0, "s");
    a.sign(14, 6, 0, "s", 3, "NEWSAGENT", "#7a1a1a", "#f0f0f0");
  } else {
    // Laundrette: machines down one wall, seats along the other.
    for (const y of [2, 3, 4, 5]) a.piece("washing_machine", 15, y, 0, "w");
    a.piece("waiting_chairs", 12, 4, 0, "e");
    a.sign(14, 6, 0, "s", 3, "LAUNDRETTE", "#1a3a6a", "#e0f0ff");
  }
  // Upstairs: the landing, a flat either side.
  a.room(1, 6, 2, 7, 6, W) // landing
    .room(1, 0, 4, 5, 6, W) // left flat: living room and kitchen
    .room(1, 0, 2, 3, 3, W) // its bedroom
    .room(1, 4, 2, 5, 3, T) // its shower room
    .room(1, 8, 2, 12, 6, W); // right flat: living room and kitchen
  if (v === "b")
    a.room(1, 13, 2, 15, 3, T) // its bathroom, at the back
      .room(1, 13, 4, 15, 6, W); // its bedroom, over the street
  else
    a.room(1, 13, 2, 15, 4, W) // its bedroom
      .room(1, 13, 5, 15, 6, T); // its bathroom
  a.edge(1, "w", "door", [6, 5]).edge(1, "e", "door", [7, 5], [12, 3], [12, 5]);
  a.edge(1, "n", "door", [0, 4], [5, 4]);
  a.edge(1, "s", "window", [2, 6], [4, 6], [9, 6], [11, 6], [14, 6]);
  a.edge(1, "n", "window", [1, 2], [10, 2], [14, 2]);
  if (v === "c") {
    // Over the empty unit, the flat's squatted: a mattress, a dumped chair, rubbish.
    a.piece("kitchen_counter_cluttered", 0, 5, 1, "e").piece("trash_bags", 0, 6, 1, "e");
    a.piece("mattress_dumped", 5, 6, 1, "w").piece("armchair_dumped", 2, 4, 1, "s");
    a.piece("trash_pile", 3, 6, 1, "n").piece("wardrobe", 0, 2, 1, "s");
    a.piece("toilet_grimy", 4, 2, 1, "e").piece("shower", 4, 3, 1, "e");
  } else {
    a.piece("kitchen_counter", 0, 5, 1, "e").piece("kitchen_fridge", 0, 6, 1, "e");
    a.piece("kitchen_sink", 4, 6, 1, "n").piece("kitchen_stove", 5, 6, 1, "n");
    a.piece("sofa", 2, 4, 1, "s").piece("tv", 2, 6, 1, "n");
    a.piece("bed", 2, 2, 1, "w").piece("wardrobe", 0, 2, 1, "s");
    a.piece("toilet_clean", 4, 2, 1, "e").piece("shower", 4, 3, 1, "e");
  }
  a.piece("kitchen_fridge", 8, 2, 1, "s")
    .piece("kitchen_counter", 9, 2, 1, "s")
    .piece("kitchen_sink", 10, 2, 1, "s")
    .piece("kitchen_stove", 11, 2, 1, "s")
    .piece("kitchen_counter", 12, 2, 1, "s");
  a.piece("tv", 9, 4, 1, "s").piece("sofa", 9, 6, 1, "n").ob(1, "low:table", [11, 4]);
  if (v === "b") {
    a.piece("toilet_clean", 15, 2, 1, "w")
      .piece("bath", 15, 3, 1, "w")
      .piece("basin", 13, 2, 1, "s");
    a.piece("bed", 14, 5, 1, "w").piece("wardrobe", 15, 4, 1, "w");
  } else {
    a.piece("bed", 14, 2, 1, "w").piece("wardrobe", 15, 4, 1, "w");
    a.piece("toilet_clean", 15, 5, 1, "w")
      .piece("bath", 15, 6, 1, "w")
      .piece("basin", 13, 6, 1, "n");
  }
  a.fl(2, 0, 2, 15, 6, "roof");
  // The lane: bins against the back fence.
  a.piece("wheelie_bins", 2, 0, 0, "s").piece("wheelie_bins", 3, 0, 0, "s");
  a.piece("dumpster_overflow", 9, 0, 0, "s").piece("trash_bags", 14, 0, 0, "s");
  a.piece("a_frame_sign", 11, 7, 0, "s");
  a.ceiling(3, 3, 0).ceiling(9, 5, 0).ceiling(13, 4, 0);
  a.lamp(6, 7, 0, "n").lamp(6, 1, 0, "s");
  a.node("vampire", [1, 5, 1], [13, 3, 1])
    .node("thrall", [3, 3, 0], [10, 3, 0], [7, 6, 0])
    .node("patrol", [8, 1, 0], [4, 7, 0]);
  if (v === "c") a.mirror();
  return a.done();
}

// ---------------------------------------------------------------------------
// Petrol station

function petrol(v: "a" | "b" | "c" = "a") {
  const a = new Draft(
    v === "b"
      ? light(
          "petrol-b",
          "Petrol station, other brand",
          "structure",
          ["s"],
          ["nest"],
          "A services station under another brand: a coffee counter and a café table in the shop, the office, WC and store the other way along the back, four pumps in two islands, a car wash bay where the lorry would stand, a cash machine by the door.",
          "petrol",
        )
      : v === "c"
        ? light(
            "petrol-c",
            "Closed petrol station",
            "structure",
            ["s"],
            ["nest"],
            "A petrol station shut for good: the shelves stripped, rubbish and a mattress in the shop, the office kept as a den. Tyres and a burning barrel on the forecourt, no lorry, one lamp still working.",
            "petrol",
          )
        : light(
            "petrol",
            "Petrol station",
            "structure",
            ["s"],
            ["nest"],
            "Forecourt under a canopy, two pumps, a car filling up; the kiosk shop behind it (glass front, fridges, shelves, the till), a store room, a customer WC and the office behind the shop. A delivery lorry down the side, bins and the gas cage at the back. Grass verges and hedges on the sides; the price sign by the road.",
          ),
    16,
    16,
    0,
    2,
    "tarmac",
  );
  const T = "tile/brick/plaster";
  a.fl(0, 0, 15, 15, 15, "pavement").fl(0, 0, 0, 0, 14, "grass").fl(0, 15, 0, 15, 14, "grass");
  a.col(0, "high:hedge", 0, 0, 7).col(0, "high:hedge", 15, 0, 7);
  a.ob(0, "high:tree", [0, 10], [15, 11]);
  a.room(0, 4, 4, 11, 7, T); // shop
  if (v === "b")
    a.room(0, 4, 2, 5, 3, "wood/brick/plaster") // office
      .room(0, 6, 2, 7, 3, T) // WC
      .room(0, 8, 2, 11, 3, "concrete/brick/plaster"); // store
  else
    a.room(0, 4, 2, 7, 3, "concrete/brick/plaster") // store
      .room(0, 8, 2, 9, 3, T) // WC
      .room(0, 10, 2, 11, 3, "wood/brick/plaster"); // office
  a.edge(0, "s", "slide", [7, 7], [8, 7]).edge(0, "s", "glass", [5, 7], [6, 7], [9, 7], [10, 7]);
  if (v === "b") a.edge(0, "n", "door", [5, 4], [6, 4], [9, 4], [10, 2]);
  else a.edge(0, "n", "door", [5, 4], [8, 4], [10, 4], [7, 2]);
  a.edge(0, "e", "window", [11, 5]);
  if (v === "b") {
    a.piece("coffee_counter", 4, 4, 0, "e").piece("cafe_table", 5, 6, 0, "s");
    a.piece("checkout_counter", 8, 5, 0, "s").piece("shelf_gondola", 6, 5, 0, "s");
    a.piece("drinks_fridge", 11, 4, 0, "w")
      .piece("drinks_fridge", 11, 6, 0, "w")
      .piece("drinks_fridge", 11, 7, 0, "w");
    a.piece("ice_chest", 9, 8, 0, "s").piece("atm", 11, 8, 0, "s");
    a.piece("desk_set_computer", 4, 2, 0, "e").piece("filing_cabinet", 4, 3, 0, "e");
    a.piece("toilet_clean", 6, 2, 0, "s").piece("basin", 7, 2, 0, "s");
    a.piece("shelf_wall", 8, 2, 0, "s").piece("pallet_boxes", 11, 2, 0, "w");
    a.piece("pallet_boxes", 11, 3, 0, "w");
    // The car wash, where the lorry would stand.
    a.room(0, 13, 2, 14, 6, "concrete/metal/plaster").fl(1, 13, 2, 14, 6, "roof");
    a.edge(0, "s", "garage", [13, 6], [14, 6]).edge(0, "w", "door", [13, 5]);
    a.car("car", 13, 2, 0, "y", 1, "concrete");
  } else if (v !== "c") {
    a.piece("drinks_fridge", 4, 4, 0, "e")
      .piece("drinks_fridge", 4, 5, 0, "e")
      .piece("drinks_fridge", 4, 6, 0, "e");
    a.piece("shelf_wall", 6, 4, 0, "s")
      .piece("shelf_wall", 7, 4, 0, "s")
      .piece("shelf_wall", 9, 4, 0, "s");
    a.piece("shelf_gondola", 6, 6, 0, "s").piece("shelf_gondola", 7, 6, 0, "s");
    a.piece("checkout_counter", 10, 5, 0, "w").piece("ice_chest", 9, 8, 0, "s");
    a.piece("shelf_wall", 4, 2, 0, "s")
      .piece("pallet_boxes", 5, 2, 0, "s")
      .ob(0, "low:crate", [6, 2]);
    a.piece("toilet_clean", 9, 2, 0, "w").piece("basin", 9, 3, 0, "w");
    a.piece("desk_set_computer", 11, 2, 0, "w").piece("filing_cabinet", 11, 3, 0, "w");
  } else {
    // Stripped: one shelf left, the till, rubbish; the office a den.
    a.piece("shelf_wall", 6, 4, 0, "s").piece("checkout_counter", 10, 5, 0, "w");
    a.piece("trash_bags", 4, 4, 0, "e").piece("rubble_pile", 7, 6, 0, "s");
    a.piece("mattress_dumped", 4, 6, 0, "e").piece("armchair_dumped", 9, 4, 0, "s");
    a.piece("pallet_boxes", 5, 2, 0, "s").ob(0, "low:crate", [6, 2]);
    a.piece("toilet_grimy", 9, 2, 0, "w").piece("basin", 9, 3, 0, "w");
    a.piece("coffin_modern", 10, 2, 0, "s").piece("blood_fridge", 11, 3, 0, "w");
  }
  if (v === "a") a.sign(7, 7, 0, "s", 4, "FUEL & FOOD", "#d8a020", "#2a1a10");
  else if (v === "b") a.sign(7, 7, 0, "s", 4, "SERVICES", "#1a6a3a", "#f0f0e0");
  else a.sign(7, 7, 0, "s", 4, "CLOSED", "#3a3a3a", "#c0c0c0");
  a.fl(1, 4, 2, 11, 7, "roof");
  // The forecourt.
  a.canopy(0, 3, 9, 12, 13, 3.4);
  if (v === "b") {
    a.piece("fuel_pump", 5, 10, 0, "s").piece("fuel_pump", 5, 12, 0, "s");
    a.piece("fuel_pump", 10, 10, 0, "s").piece("fuel_pump", 10, 12, 0, "s");
    a.car("car", 7, 10, 0, "y", 1, "tarmac");
  } else a.piece("fuel_pump", 5, 11, 0, "s").piece("fuel_pump", 10, 11, 0, "s");
  if (v === "a") a.car("car", 6, 10, 0, "y", 1, "tarmac");
  else if (v === "c") {
    a.piece("tyre_stack", 7, 11, 0, "s").piece("tyre_stack", 8, 12, 0, "s");
    a.piece("burning_barrel", 12, 9, 0, "s").piece("trash_pile", 3, 13, 0, "s");
    a.piece("street_lamp_broken", 2, 8, 0, "s");
  }
  a.piece("price_sign", 0, 13, 0, "s");
  if (v === "a") a.car("truck", 13, 2, 0, "y", 1, "tarmac");
  // The back.
  a.piece("propane_cage", 4, 0, 0, "s");
  a.piece("wheelie_bins", 9, 0, 0, "s").piece("wheelie_bins", 10, 0, 0, "s");
  if (v === "c") a.piece("dumpster_overflow", 13, 1, 0, "w").lamp(7, 1, 0, "s");
  else {
    a.ceiling(5, 10, 0).ceiling(10, 12, 0).ceiling(7, 5, 0);
    a.lamp(7, 8, 0, "n").lamp(7, 1, 0, "s").lamp(14, 13, 0);
  }
  a.node("vampire", v === "c" ? [10, 3, 0] : v === "b" ? [5, 2, 0] : [10, 2, 0])
    .node("thrall", [9, 6, 0], [11, 5, 0], [12, 8, 0])
    .node("patrol", [2, 10, 0], [13, 13, 0]);
  return a.done();
}

// ---------------------------------------------------------------------------
// Park

function park() {
  const a = new Draft(
    light(
      "park",
      "Park",
      "open",
      ["s", "n", "e", "w"],
      [],
      "A walled garden of a park: hedges round it, paths crossing at a little plaza with a sculpture, a fenced playground, picnic tables, a brick toilet block, benches along the paths, trees on the lawns.",
    ),
    16,
    16,
    0,
    2,
    "grass",
  );
  a.fl(0, 0, 15, 15, 15, "pavement")
    .fl(0, 7, 0, 8, 14, "pavement")
    .fl(0, 0, 7, 15, 8, "pavement")
    .fl(0, 6, 6, 9, 9, "pavement")
    .fl(0, 1, 1, 5, 5, "dirt");
  hedgeRow(a, 0, 0, 15, [7, 8]);
  a.col(0, "high:hedge", 0, 1, 14, [7, 8]).col(0, "high:hedge", 15, 1, 14, [7, 8]);
  fence(a, 0, "picket_fence", "s", 14, 1, 6);
  fence(a, 0, "picket_fence", "s", 14, 9, 14);
  // The plaza: an old tree, benches round it.
  a.ob(0, "high:tree", [7, 7]);
  a.piece("bench", 9, 9, 0, "w").piece("bench", 9, 6, 0, "w").piece("bench", 6, 9, 0, "n");
  // The playground, fenced, a gate toward the plaza and one toward the toilets.
  fence(a, 0, "picket_fence", "s", 6, 1, 4).piece("picket_gate", 6, 6, 0, "s");
  fence(a, 0, "picket_fence", "e", 6, 1, 2);
  fence(a, 0, "picket_fence", "e", 6, 4, 5);
  a.piece("swing_set", 1, 1, 0, "s").piece("sandbox", 4, 2, 0, "s");
  a.piece("bench", 1, 5, 0, "e");
  // The toilet block.
  a.room(0, 11, 1, 12, 3, "tile/brick/plaster").room(0, 13, 1, 14, 3, "tile/brick/plaster");
  a.edge(0, "s", "door", [11, 3], [14, 3]);
  a.piece("toilet_grimy", 11, 1, 0, "s").piece("basin", 12, 1, 0, "s");
  a.piece("basin", 13, 1, 0, "s").piece("toilet_grimy", 14, 1, 0, "s");
  a.fl(1, 11, 1, 14, 3, "roof");
  // Lawns.
  a.piece("picnic_table", 2, 10, 0, "s").piece("picnic_table", 4, 12, 0, "s");
  a.piece("bench", 9, 3, 0, "w").piece("bench", 3, 9, 0, "n").piece("bench", 12, 6, 0, "s");
  a.piece("bench", 6, 12, 0, "e").piece("bench", 9, 12, 0, "w");
  a.ob(0, "high:tree", [9, 1], [10, 5], [1, 12], [5, 10], [12, 10], [14, 12], [10, 13], [3, 3]);
  a.lamp(9, 5, 0).lamp(6, 10, 0).lamp(12, 9, 0);
  a.node("patrol", [7, 3, 0], [12, 8, 0], [3, 8, 0]);
  return a.done();
}

/** A recreation ground: a fenced court, bleachers, the playground, picnic tables. */
function parkB() {
  const a = new Draft(
    light(
      "park-b",
      "Recreation ground",
      "open",
      ["s", "n", "e", "w"],
      [],
      "The park as a recreation ground: a chain-link basketball court with bleachers beside it, swings and a sandbox, picnic tables under the trees, paths crossing, hedges round it and a picket fence on the street.",
      "park",
    ),
    16,
    16,
    0,
    2,
    "grass",
  );
  a.fl(0, 0, 15, 15, 15, "pavement")
    .fl(0, 6, 0, 7, 14, "pavement")
    .fl(0, 0, 7, 15, 8, "pavement")
    .fl(0, 10, 1, 13, 5, "tarmac")
    .fl(0, 1, 10, 5, 13, "dirt");
  hedgeRow(a, 0, 0, 15, [6, 7]);
  a.col(0, "high:hedge", 0, 1, 13, [7, 8]).col(0, "high:hedge", 15, 1, 13, [7, 8]);
  fence(a, 0, "picket_fence", "s", 14, 0, 5);
  fence(a, 0, "picket_fence", "s", 14, 8, 15);
  // The court: fenced, the way in on the corner by the path.
  fence(a, 0, "chainlink_fence", "e", 9, 1, 4);
  fence(a, 0, "chainlink_fence", "n", 6, 10, 13);
  fence(a, 0, "chainlink_fence", "w", 14, 1, 6);
  a.piece("basketball_hoop", 11, 1, 0, "s").piece("basketball_hoop", 12, 5, 0, "n");
  a.piece("bleachers", 10, 2, 0, "e");
  // The playground.
  a.piece("swing_set", 2, 10, 0, "s").piece("sandbox", 4, 12, 0, "s");
  a.piece("bench", 1, 12, 0, "e").piece("bench", 5, 10, 0, "w");
  // Picnic lawn and the rest.
  a.piece("picnic_table", 2, 2, 0, "s").piece("picnic_table", 4, 4, 0, "s");
  a.piece("picnic_table", 11, 11, 0, "s").piece("bench", 9, 9, 0, "s");
  a.piece("bench", 5, 6, 0, "n").piece("bench", 10, 9, 0, "n").piece("wheelie_bins", 14, 9, 0, "w");
  a.ob(0, "high:tree", [1, 5], [3, 6], [4, 1], [10, 13], [13, 10], [9, 11], [14, 12], [3, 8]);
  a.lamp(5, 5, 0).lamp(8, 10, 0).lamp(12, 9, 0);
  a.node("patrol", [7, 3, 0], [12, 8, 0], [3, 9, 0]);
  return a.done();
}

/** Memorial gardens: stone walks in a ring and a cross, hedged beds, the memorial. */
function parkC() {
  const a = new Draft(
    light(
      "park-c",
      "Memorial gardens",
      "open",
      ["s", "n", "e", "w"],
      [],
      "A formal garden: stone walks in a cross and a ring, a tree in each bed inside the ring, the memorial in the middle with benches round it, hedges round the outside and clipped hedges along the walks to hide behind.",
      "park",
    ),
    16,
    16,
    0,
    2,
    "grass",
  );
  a.fl(0, 0, 15, 15, 15, "pavement")
    .fl(0, 7, 0, 8, 14, "stone")
    .fl(0, 0, 7, 15, 8, "stone")
    .fl(0, 3, 3, 12, 3, "stone")
    .fl(0, 3, 12, 12, 12, "stone")
    .fl(0, 3, 3, 3, 12, "stone")
    .fl(0, 12, 3, 12, 12, "stone")
    .fl(0, 6, 6, 9, 9, "stone");
  hedgeRow(a, 0, 0, 15, [7, 8]);
  hedgeRow(a, 14, 0, 15, [7, 8]);
  a.col(0, "high:hedge", 0, 1, 13, [7, 8]).col(0, "high:hedge", 15, 1, 13, [7, 8]);
  // The memorial and its benches.
  a.piece("sculpture", 7, 7, 0, "s");
  a.piece("bench", 6, 6, 0, "s").piece("bench", 9, 6, 0, "w").piece("bench", 9, 9, 0, "n");
  a.piece("bench", 6, 9, 0, "e");
  // The beds inside the ring: a tree each, a clipped hedge on the corner.
  a.ob(0, "high:tree", [5, 5], [10, 5], [5, 10], [10, 10]);
  a.ob(0, "high:hedge", [4, 4], [11, 4], [4, 11], [11, 11]);
  // Outside the ring: benches on the walk, trees on the lawns.
  a.piece("bench", 5, 2, 0, "s").piece("bench", 10, 13, 0, "n");
  a.piece("bench", 2, 10, 0, "e").piece("bench", 13, 5, 0, "w");
  a.ob(0, "high:tree", [1, 2], [13, 1], [2, 13], [14, 12], [10, 1], [1, 5]);
  a.lamp(3, 6, 0).lamp(12, 9, 0).lamp(6, 12, 0).lamp(9, 3, 0);
  a.node("patrol", [7, 4, 0], [11, 8, 0], [4, 8, 0]);
  return a.done();
}

// ---------------------------------------------------------------------------
// Town square

function square() {
  const a = new Draft(
    light(
      "square",
      "Town square",
      "open",
      ["s", "e", "w"],
      [],
      "A paved square: a memorial in the middle with benches round it, a café kiosk along the back with tables out front, trees in two rows, lawn beds with a tree each at the front corners, hedge planters to hide behind, the bus shelter on the street.",
    ),
    16,
    16,
    0,
    2,
    "pavement",
  );
  a.fl(0, 1, 10, 4, 13, "grass").fl(0, 11, 10, 14, 13, "grass");
  // The café kiosk.
  a.room(0, 5, 0, 10, 2, "tile/brick/plaster");
  a.edge(0, "s", "slide", [7, 2], [8, 2]).edge(0, "s", "glass", [6, 2], [9, 2]);
  a.edge(0, "e", "door", [10, 1]);
  a.piece("kitchen_fridge", 5, 0, 0, "s").piece("kitchen_sink", 10, 0, 0, "s");
  a.piece("coffee_counter", 6, 1, 0, "s").piece("kitchen_counter", 9, 1, 0, "s");
  a.sign(7, 2, 0, "s", 4, "CAFE", "#5a3a20", "#f0e0c0");
  a.fl(1, 5, 0, 10, 2, "roof");
  a.piece("cafe_table", 5, 4, 0, "s").piece("cafe_table", 7, 4, 0, "s");
  a.piece("cafe_table", 10, 4, 0, "s").piece("a_frame_sign", 11, 3, 0, "s");
  // The memorial.
  a.piece("sculpture", 7, 8, 0, "s");
  a.piece("bench", 5, 8, 0, "e").piece("bench", 10, 8, 0, "w").piece("bench", 7, 10, 0, "n");
  // Trees, planters, beds.
  a.ob(0, "high:tree", [1, 5], [4, 5], [11, 5], [14, 5], [2, 11], [13, 12]);
  a.ob(0, "high:hedge", [3, 8], [3, 9], [12, 7], [12, 8]);
  a.piece("bus_shelter", 2, 14, 0, "s").piece("fire_hydrant", 14, 14, 0, "s");
  a.piece("news_rack", 12, 14, 0, "s");
  a.lamp(4, 2, 0).lamp(11, 2, 0).lamp(5, 13, 0).lamp(10, 13, 0);
  a.node("patrol", [7, 5, 0], [2, 8, 0], [13, 9, 0]);
  return a.done();
}

/** The square as the town car park: three rows of bays, hedged ends, the pay station. */
function squareB() {
  const a = new Draft(
    light(
      "square-b",
      "Town car park",
      "open",
      ["s", "e", "w"],
      [],
      "The square given over to parking: a row of bays along the back and a double row down the middle, some empty, hedge planters at the row ends, the pay station by the street, lamps in the empty bays.",
      "square",
    ),
    16,
    16,
    0,
    2,
    "tarmac",
  );
  a.fl(0, 0, 15, 15, 15, "pavement");
  hedgeRow(a, 0, 0, 15);
  a.col(0, "high:hedge", 0, 1, 3).col(0, "high:hedge", 15, 1, 3);
  a.col(0, "high:hedge", 0, 7, 12).col(0, "high:hedge", 15, 7, 12);
  for (const x of [1, 3, 7, 9, 13]) a.car("car", x, 1, 0, "y", -1, "tarmac");
  for (const x of [1, 5, 7, 11, 13]) a.car("car", x, 7, 0, "y", -1, "tarmac");
  for (const x of [1, 5, 11, 13]) a.car("car", x, 10, 0, "y", 1, "tarmac");
  a.piece("pay_station", 2, 13, 0, "s").piece("shopping_trolley", 8, 5, 0, "s");
  a.piece("wheelie_bins", 14, 13, 0, "s").piece("bench", 11, 14, 0, "n");
  a.lamp(5, 2, 0).lamp(11, 2, 0).lamp(3, 8, 0).lamp(10, 8, 0);
  a.node("patrol", [6, 5, 0], [12, 13, 0], [8, 11, 0]);
  return a.done();
}

/** The square with a café terrace: the kiosk on the side, tables out, an old tree. */
function squareC() {
  const a = new Draft(
    light(
      "square-c",
      "Square with café terrace",
      "open",
      ["s", "n", "w"],
      [],
      "A paved square: a coffee kiosk on the east side with its terrace of tables between hedge planters, an old tree in a lawn bed with benches round it, a row of trees along the back, the bus shelter on the street.",
      "square",
    ),
    16,
    16,
    0,
    2,
    "pavement",
  );
  a.fl(0, 3, 5, 6, 8, "grass").fl(0, 1, 11, 4, 13, "grass");
  // The kiosk.
  a.room(0, 13, 4, 15, 9, "tile/brick/plaster");
  a.edge(0, "w", "slide", [13, 6], [13, 7]).edge(0, "w", "glass", [13, 5], [13, 8]);
  a.edge(0, "n", "door", [14, 4]);
  a.piece("kitchen_fridge", 15, 4, 0, "w")
    .piece("kitchen_counter", 15, 5, 0, "w")
    .piece("kitchen_sink", 15, 6, 0, "w");
  a.piece("coffee_counter", 14, 8, 0, "w");
  a.sign(13, 6, 0, "w", 4, "COFFEE", "#2a4a3a", "#f0e8d0");
  a.fl(1, 13, 4, 15, 9, "roof");
  // The terrace.
  a.piece("cafe_table", 10, 5, 0, "s").piece("cafe_table", 10, 8, 0, "s");
  a.piece("cafe_table", 8, 6, 0, "s").piece("cafe_table", 8, 9, 0, "s");
  a.ob(0, "high:hedge", [11, 3], [12, 3], [11, 10], [12, 10]);
  a.piece("a_frame_sign", 12, 11, 0, "s");
  // The old tree and its benches.
  a.ob(0, "high:tree", [4, 6]);
  a.piece("bench", 2, 6, 0, "e").piece("bench", 7, 7, 0, "w").piece("bench", 5, 9, 0, "n");
  a.piece("bench", 4, 4, 0, "s");
  a.ob(0, "high:tree", [2, 1], [6, 1], [10, 1], [14, 1], [2, 12]);
  a.piece("bus_shelter", 6, 14, 0, "s").piece("news_rack", 9, 14, 0, "s");
  a.piece("fire_hydrant", 12, 14, 0, "s");
  a.lamp(3, 10, 0).lamp(9, 3, 0).lamp(11, 12, 0).ceiling(14, 6, 0);
  a.node("patrol", [9, 11, 0], [1, 8, 0], [12, 2, 0]);
  return a.done();
}

// ---------------------------------------------------------------------------
// Allotments

function allotment() {
  const a = new Draft(
    light(
      "allotment",
      "Allotments",
      "open",
      ["s"],
      [],
      "Four plots inside a fence, a grass path between them: raised beds, pumpkins, corn, a scarecrow, a shed, a compost heap, a bench.",
    ),
    8,
    8,
    0,
    2,
    "grass",
  );
  a.fl(0, 0, 7, 7, 7, "pavement")
    .fl(0, 1, 1, 2, 2, "dirt")
    .fl(0, 4, 1, 5, 2, "dirt")
    .fl(0, 1, 4, 2, 5, "dirt")
    .fl(0, 4, 4, 6, 5, "dirt");
  fence(a, 0, "chainlink_fence", "s", 6, 0, 1);
  fence(a, 0, "chainlink_fence", "s", 6, 4, 7);
  fence(a, 0, "chainlink_fence", "w", 0, 0, 5);
  fence(a, 0, "chainlink_fence", "e", 7, 0, 5);
  fence(a, 0, "chainlink_fence", "n", 0, 1, 6);
  a.piece("pumpkin_patch", 1, 1, 0, "s").piece("pumpkin_patch", 2, 1, 0, "s");
  a.piece("veg_bed", 1, 2, 0, "s").piece("veg_bed", 2, 2, 0, "s");
  a.piece("veg_bed", 4, 1, 0, "s");
  a.piece("garden_shed", 6, 1, 0, "w");
  a.piece("veg_bed", 1, 4, 0, "s")
    .piece("crop_corn", 2, 4, 0, "s")
    .piece("crop_corn", 2, 5, 0, "s");
  a.piece("wheelbarrow", 4, 4, 0, "s").piece("scarecrow", 5, 4, 0, "s");
  a.piece("veg_bed", 6, 4, 0, "n").piece("woodpile", 6, 5, 0, "w");
  a.piece("bench", 4, 3, 0, "n");
  return a.done();
}

/** Allotments in long strips, a torn fence, the gate on the other side. */
function allotmentB() {
  const a = new Draft(
    light(
      "allotment-b",
      "Allotment strips",
      "open",
      ["s"],
      [],
      "The allotments laid out in long strips with grass paths between: vegetable beds, pumpkins, a scarecrow, a shed and a water trough; the chain-link fence torn in places.",
      "allotment",
    ),
    8,
    8,
    0,
    2,
    "grass",
  );
  a.fl(0, 0, 7, 7, 7, "pavement").fl(0, 1, 1, 5, 1, "dirt").fl(0, 1, 3, 3, 3, "dirt");
  a.fl(0, 1, 5, 4, 5, "dirt");
  fence(a, 0, "chainlink_fence", "s", 6, 0, 3);
  fence(a, 0, "chainlink_torn", "s", 6, 6, 7);
  fence(a, 0, "chainlink_torn", "w", 0, 0, 1);
  fence(a, 0, "chainlink_fence", "w", 0, 2, 5);
  fence(a, 0, "chainlink_fence", "e", 7, 0, 5);
  fence(a, 0, "chainlink_fence", "n", 0, 1, 6);
  a.piece("veg_bed", 1, 1, 0, "s").piece("veg_bed", 2, 1, 0, "s").piece("veg_bed", 3, 1, 0, "s");
  a.piece("garden_shed", 6, 1, 0, "s").piece("wheelbarrow", 4, 2, 0, "s");
  a.piece("pumpkin_patch", 1, 3, 0, "s").piece("pumpkin_patch", 2, 3, 0, "s");
  a.piece("pumpkin_patch", 3, 3, 0, "s").piece("bench", 5, 3, 0, "s");
  a.piece("veg_bed", 1, 5, 0, "n").piece("veg_bed", 2, 5, 0, "n").piece("scarecrow", 4, 5, 0, "s");
  a.piece("water_trough", 6, 5, 0, "w");
  return a.done();
}

/** A community orchard: fruit trees in a hedge, a picnic table, a bench. */
function allotmentC() {
  const a = new Draft(
    light(
      "allotment-c",
      "Community orchard",
      "open",
      ["s"],
      [],
      "The allotments turned orchard: a few fruit trees spaced out on the grass inside a hedge, a picnic table and a bench between them, a picket fence and gate on the street, a vegetable bed by the hedge.",
      "allotment",
    ),
    8,
    8,
    0,
    2,
    "grass",
  );
  a.fl(0, 0, 7, 7, 7, "pavement");
  hedgeRow(a, 0, 0, 7);
  a.col(0, "high:hedge", 0, 1, 5).col(0, "high:hedge", 7, 1, 5);
  fence(a, 0, "picket_fence", "s", 6, 0, 1);
  fence(a, 0, "picket_fence", "s", 6, 4, 7);
  a.ob(0, "high:tree", [2, 2], [5, 1], [5, 4], [2, 5]);
  a.piece("picnic_table", 3, 3, 0, "s").piece("bench", 4, 2, 0, "s");
  a.piece("veg_bed", 6, 3, 0, "w").piece("wheelbarrow", 1, 4, 0, "s");
  return a.done();
}

// ---------------------------------------------------------------------------
// Backstreet garage over a den

function workshop(v: "a" | "b" = "a") {
  const a = new Draft(
    v === "b"
      ? light(
          "workshop-b",
          "Tyre and exhaust centre",
          "structure",
          ["s"],
          ["nest", "den", "haven"],
          "The backstreet garage the other way round as a tyre and exhaust centre: the fitting bays open to the street (no roller doors), the office and the parts store on the left with the stair down, a yard stacked with lines of tyres. Below, the den with the coffins in a row along the front wall.",
          "workshop",
        )
      : light(
          "workshop",
          "Backstreet garage",
          "structure",
          ["s"],
          ["nest", "den", "haven"],
          "A car repair garage: two bays behind roller doors, a car and an SUV on them, racks and benches; the office on the street, the parts store behind it with the stair down. A yard of tyres and a car for scrap. Below, the den: coffins, candles, the blood fridge; a boiler room where they keep someone.",
        ),
    16,
    16,
    1,
    2,
    "tarmac",
  );
  const C = "concrete/brick/plaster";
  a.fl(1, 0, 15, 15, 15, "pavement");
  // Ground floor (level 1).
  a.room(1, 1, 2, 7, 11, C) // workshop
    .room(1, 8, 2, 10, 7, C) // parts store
    .room(1, 8, 8, 10, 11, "tile/brick/plaster"); // office
  if (v === "b")
    a.edge(1, "s", "open", [1, 11], [2, 11], [3, 11], [4, 11], [5, 11], [6, 11], [7, 11]);
  else a.edge(1, "s", "garage", [2, 11], [3, 11], [5, 11], [6, 11]);
  a.edge(1, "w", "door", [8, 5], [8, 9]).edge(1, "s", "door", [9, 7], [9, 11]);
  a.edge(1, "e", "door", [10, 3]);
  a.edge(1, "e", "window", [10, 9], [10, 10]).edge(1, "w", "window", [1, 5], [1, 8]);
  a.edge(1, "n", "window", [4, 2]);
  a.car("car", 2, 5, 1, "y", 1, "concrete").car("suv", 5, 4, 1, "y", 1, "concrete");
  a.piece("pallet_racking", 2, 2, 1, "s").piece("pallet_racking_mixed", 3, 2, 1, "s");
  a.piece("pallet_racking", 5, 2, 1, "s").piece("gas_cylinders", 7, 2, 1, "s");
  a.piece("workbench", 1, 4, 1, "e").piece("tool_chest", 1, 9, 1, "e");
  if (v === "b") {
    a.piece("tyre_stack", 7, 10, 1, "w").piece("tyre_stack", 7, 8, 1, "w");
    a.piece("tyre_stack", 4, 10, 1, "n");
  } else a.piece("tyre_stack", 7, 10, 1, "w");
  a.flight(0, 9, 3, "n");
  a.piece("pallet_racking", 10, 5, 1, "w")
    .piece("pallet_racking", 10, 6, 1, "w")
    .piece("pallet_racking_mixed", 10, 7, 1, "w");
  a.piece("shelf_wall", 8, 6, 1, "e").piece("tyre_stack", 8, 7, 1, "e");
  a.piece("filing_cabinet", 8, 8, 1, "s").piece("desk_set_computer", 10, 8, 1, "s");
  a.piece("waiting_chairs", 10, 10, 1, "w");
  a.fl(2, 1, 2, 10, 11, "roof");
  // The yard, fenced.
  fence(a, 1, "chainlink_fence", "n", 0, 0, 9);
  fence(a, 1, "chainlink_barbed", "n", 0, 10, 15);
  fence(a, 1, "chainlink_barbed", "e", 15, 1, 8);
  fence(a, 1, "chainlink_torn", "e", 15, 9, 10);
  fence(a, 1, "chainlink_barbed", "e", 15, 11, 14);
  a.piece("ibc_tank", 14, 1, 1, "w").piece("trash_pile", 14, 9, 1, "w");
  if (v === "b") {
    // Lines of tyres across the yard, a gap at alternate ends.
    for (const [y, xs] of [
      [4, [11, 12, 13]],
      [7, [12, 13, 14]],
      [10, [11, 12]],
    ] as const)
      for (const x of xs) a.piece("tyre_stack", x, y, 1, "n");
  } else {
    a.piece("tyre_stack", 12, 2, 1, "n").piece("tyre_stack", 13, 2, 1, "n");
    a.car("car", 12, 4, 1, "y", -1, "tarmac");
  }
  // The den below (level 0).
  const B = "concrete/concrete/concrete";
  a.room(0, 8, 2, 10, 6, B) // stair hall
    .room(0, 1, 2, 7, 11, "concrete/concrete/plaster") // the den
    .room(0, 8, 7, 10, 11, B); // boiler room
  a.edge(0, "w", "door", [8, 4]).edge(0, "n", "door", [9, 7]);
  if (v === "b") {
    a.piece("coffin_modern", 1, 11, 0, "n").piece("coffin_antique", 4, 11, 0, "n");
    a.piece("coffin_modern", 6, 11, 0, "n");
    a.piece("blood_fridge", 1, 2, 0, "s").piece("candle_stand", 3, 2, 0, "s");
    a.piece("persian_rug", 4, 4, 0, "s").piece("feeding_chair", 3, 5, 0, "e");
  } else {
    a.piece("coffin_antique", 1, 3, 0, "e").piece("coffin_antique", 1, 7, 0, "e");
    a.piece("coffin_modern", 6, 10, 0, "n");
    a.piece("blood_fridge", 7, 2, 0, "s");
    a.piece("candle_stand", 3, 2, 0, "s").piece("candle_stand", 5, 2, 0, "s");
    a.piece("persian_rug", 3, 5, 0, "s").piece("feeding_chair", 4, 8, 0, "n");
  }
  a.piece("basement_boiler", 10, 11, 0, "w").piece("shelf_wall", 8, 11, 0, "n");
  a.ceiling(4, 5, 0).ceiling(9, 9, 0).ceiling(4, 8, 1).ceiling(9, 4, 1);
  a.lamp(9, 12, 1, "n").lamp(11, 3, 1, "w");
  a.node("elder", v === "b" ? [5, 7, 0] : [4, 4, 0])
    .node("vampire", [3, 6, 0], [5, 9, 0])
    .node("thrall", [9, 9, 1], [4, 9, 1], [12, 9, 1])
    .node("prisoner", [9, 9, 0])
    .node("patrol", [13, 13, 1], [0, 6, 1]);
  if (v === "b") a.mirror();
  if (v === "a") a.sign(4, 11, 1, "s", 4, "AUTO REPAIRS", "#1a2a4a", "#f0d020");
  else a.sign(11, 11, 1, "s", 4, "TYRES & EXHAUSTS", "#202020", "#f0f0f0");
  return a.done();
}

/** The body shop: not the garage re-clad but its own plan. A long shed across the
 *  back (spray booth, main bay, parts store and office side by side), the yard in
 *  front on the street, the den under the whole shed. */
function bodyShop() {
  const a = new Draft(
    light(
      "workshop-c",
      "Body shop",
      "structure",
      ["s"],
      ["nest", "den", "haven"],
      "A metal-clad body shop, a long shed across the back of the lot: a spray booth with a car in for a respray, the main bay with an SUV and tool chests, the parts store (stair down) and the office on the right. The yard in front on the street behind a chain-link fence, tyres and drums, a container. Below, the den under the whole shed: coffins along the wall, the elder's chair on the rug, the prisoner in the boiler room.",
      "workshop",
    ),
    16,
    16,
    1,
    2,
    "tarmac",
  );
  const C = "concrete/metal/plaster";
  a.fl(1, 0, 15, 15, 15, "pavement");
  // The shed (level 1).
  a.room(1, 1, 1, 4, 7, C) // spray booth
    .room(1, 5, 1, 10, 7, C) // main bay
    .room(1, 11, 1, 14, 3, C) // parts store
    .room(1, 11, 4, 14, 7, "tile/metal/plaster"); // office
  a.edge(1, "s", "garage", [2, 7], [3, 7], [7, 7], [8, 7]);
  a.edge(1, "w", "door", [5, 4]).edge(1, "e", "door", [10, 2]);
  a.edge(1, "s", "door", [13, 3], [12, 7]);
  a.edge(1, "s", "window", [13, 7]).edge(1, "e", "window", [14, 5], [14, 2]);
  a.edge(1, "n", "window", [7, 1], [8, 1]);
  a.flight(0, 12, 2, "n");
  a.car("car", 2, 3, 1, "y", 1, "concrete").car("suv", 7, 2, 1, "y", 1, "concrete");
  a.piece("gas_cylinders", 1, 1, 1, "s").piece("chemical_drums", 1, 7, 1, "n");
  a.piece("tool_chest", 4, 1, 1, "s");
  a.piece("workbench", 5, 1, 1, "s").piece("pallet_racking", 9, 1, 1, "s");
  a.piece("tool_chest", 10, 4, 1, "w").piece("tool_chest", 5, 6, 1, "e");
  a.piece("pallet_racking_mixed", 10, 6, 1, "w");
  a.piece("pallet_racking", 14, 1, 1, "w").piece("pallet_racking_mixed", 14, 2, 1, "w");
  a.piece("tyre_stack", 14, 3, 1, "w");
  a.piece("desk_set_computer", 14, 5, 1, "w").piece("filing_cabinet", 11, 4, 1, "e");
  a.piece("waiting_chairs", 11, 6, 1, "e");
  a.fl(2, 1, 1, 14, 7, "roof");
  // The yard, fenced along the street and down the side.
  fence(a, 1, "chainlink_fence", "s", 14, 0, 5);
  fence(a, 1, "chainlink_torn", "s", 14, 10, 11);
  fence(a, 1, "chainlink_fence", "s", 14, 12, 15);
  fence(a, 1, "chainlink_barbed", "w", 0, 2, 13);
  a.piece("shipping_container", 11, 12, 1, "n").car("car", 13, 8, 1, "y", -1, "tarmac");
  a.piece("tyre_stack", 5, 9, 1, "n").piece("tyre_stack", 5, 10, 1, "e");
  a.piece("tyre_stack", 4, 12, 1, "n").piece("chemical_drums", 10, 9, 1, "w");
  a.piece("trash_pile", 1, 13, 1, "e");
  // The den below (level 0).
  const B = "concrete/concrete/concrete";
  a.room(0, 11, 1, 14, 4, B) // stair hall
    .room(0, 1, 1, 10, 7, "concrete/concrete/plaster") // the den
    .room(0, 11, 5, 14, 7, B); // boiler room
  a.edge(0, "w", "door", [11, 3]).edge(0, "s", "door", [14, 4]);
  a.piece("coffin_modern", 2, 1, 0, "s").piece("coffin_modern", 5, 1, 0, "s");
  a.piece("coffin_antique", 8, 1, 0, "s");
  a.piece("blood_fridge", 1, 7, 0, "e").piece("candle_stand", 10, 7, 0, "w");
  a.piece("candle_stand", 1, 4, 0, "e");
  a.piece("persian_rug", 5, 4, 0, "s").piece("feeding_chair", 7, 5, 0, "w");
  a.piece("basement_boiler", 14, 7, 0, "w").piece("shelf_wall", 11, 7, 0, "n");
  a.ceiling(5, 4, 0).ceiling(13, 2, 0).ceiling(7, 5, 1).ceiling(12, 5, 1);
  a.lamp(13, 8, 1, "n").lamp(5, 8, 1, "n");
  a.node("elder", [6, 5, 0])
    .node("vampire", [3, 2, 0], [8, 2, 0])
    .node("thrall", [12, 5, 1], [6, 6, 1], [9, 12, 1])
    .node("prisoner", [12, 6, 0])
    .node("patrol", [1, 9, 1], [14, 11, 1]);
  a.sign(7, 7, 1, "s", 4, "BODYSHOP", "#8a1a1a", "#f0f0f0");
  return a.done();
}

// ---------------------------------------------------------------------------
// Doctor's surgery over a cold store

/** The walk-in clinic's ground floor: the patient rooms along the back wall, the
 *  stair between them, the WC, office and staff room in the front corners. */
function clinicFloor(a: Draft, C: string) {
  a.room(1, 2, 3, 4, 5, C) // consulting room 1
    .room(1, 5, 3, 7, 5, C) // consulting room 2
    .room(1, 10, 3, 13, 5, C) // treatment room
    .room(1, 4, 6, 11, 10, C) // waiting room
    .more(1, 8, 3, 9, 5, C) // the stair alcove
    .room(1, 2, 6, 3, 8, C) // office
    .room(1, 2, 9, 3, 10, C) // WC
    .room(1, 12, 6, 13, 10, C); // staff room
  a.flight(0, 9, 3, "s");
  a.edge(1, "s", "slide", [7, 10], [8, 10]).edge(1, "s", "glass", [6, 10], [9, 10]);
  a.edge(1, "s", "door", [4, 5], [6, 5], [10, 5]).edge(1, "n", "door", [8, 3]);
  a.edge(1, "e", "door", [3, 6], [3, 9]).edge(1, "w", "door", [12, 7]);
  a.edge(1, "n", "window", [3, 3], [6, 3], [11, 3], [12, 3]);
  a.edge(1, "w", "window", [2, 4], [2, 7]).edge(1, "e", "window", [13, 4], [13, 8]);
  a.edge(1, "s", "window", [5, 10], [10, 10]);
  a.piece("exam_table", 2, 4, 1, "e").piece("desk_set_computer", 4, 3, 1, "s");
  a.piece("medicine_cabinet", 2, 5, 1, "e");
  a.piece("exam_table", 7, 4, 1, "w").piece("desk_set_laptop", 5, 3, 1, "s");
  a.piece("medicine_cabinet", 7, 3, 1, "w");
  a.piece("hospital_bed", 13, 4, 1, "w").piece("basin", 10, 3, 1, "s");
  a.piece("medicine_cabinet", 13, 3, 1, "w").piece("iv_stand", 11, 3, 1, "s");
  a.piece("clinic_reception", 10, 8, 1, "w");
  a.piece("waiting_chairs", 5, 7, 1, "e").piece("waiting_chairs", 7, 7, 1, "w");
  a.piece("wheelchair", 4, 10, 1, "n");
  a.piece("desk_set_computer", 2, 7, 1, "e").piece("filing_cabinet", 2, 8, 1, "e");
  a.piece("toilet_clean", 2, 10, 1, "e").piece("basin", 2, 9, 1, "e");
  a.piece("kitchen_counter", 13, 7, 1, "w").piece("kitchen_sink", 13, 8, 1, "w");
  a.piece("kitchen_fridge", 13, 9, 1, "w");
}

/** The health centre's ground floor: a waiting room across the front, a corridor
 *  north from it (the stair down, the back door), rooms off both sides. */
function healthFloor(a: Draft, C: string) {
  a.room(1, 2, 7, 13, 10, C) // waiting room
    .room(1, 7, 3, 8, 6, C) // corridor
    .room(1, 2, 3, 4, 6, C) // consulting room 1
    .room(1, 5, 3, 6, 4, C) // WC
    .room(1, 5, 5, 6, 6, C) // staff room
    .room(1, 9, 3, 10, 6, C) // office
    .room(1, 11, 3, 13, 6, C); // consulting room 2
  a.flight(0, 8, 3, "s");
  a.edge(1, "s", "slide", [7, 10], [8, 10]).edge(1, "s", "glass", [6, 10], [9, 10]);
  a.edge(1, "s", "open", [7, 6], [8, 6]).edge(1, "n", "door", [7, 3]);
  a.edge(1, "s", "door", [3, 6], [12, 6]).edge(1, "e", "door", [6, 3], [6, 6]);
  a.edge(1, "w", "door", [9, 6]);
  a.edge(1, "s", "window", [4, 10], [11, 10]).edge(1, "n", "window", [3, 3], [12, 3]);
  a.edge(1, "w", "window", [2, 4], [2, 8]).edge(1, "e", "window", [13, 4], [13, 8]);
  a.piece("clinic_reception", 9, 7, 1, "s");
  a.piece("waiting_chairs", 3, 8, 1, "e").piece("waiting_chairs", 5, 9, 1, "n");
  a.piece("waiting_chairs", 12, 9, 1, "w");
  a.piece("exam_table", 2, 4, 1, "e").piece("desk_set_computer", 4, 3, 1, "s");
  a.piece("privacy_screen", 2, 5, 1, "e").piece("medicine_cabinet", 2, 6, 1, "e");
  a.piece("toilet_clean", 5, 3, 1, "e").piece("basin", 5, 4, 1, "e");
  a.piece("kitchen_counter", 5, 5, 1, "e").piece("kitchen_fridge", 5, 6, 1, "e");
  a.piece("filing_cabinet", 9, 3, 1, "s").piece("desk_set_computer", 10, 3, 1, "s");
  a.piece("bookcase", 10, 6, 1, "w");
  a.piece("exam_table", 13, 4, 1, "w").piece("desk_set_laptop", 11, 3, 1, "s");
  a.piece("basin", 13, 3, 1, "w").piece("medicine_cabinet", 13, 6, 1, "w");
}

function surgery(v: "a" | "b" | "c" = "a") {
  const a = new Draft(
    v === "b"
      ? light(
          "surgery-b",
          "Health centre",
          "structure",
          ["s"],
          ["nest", "rescue", "haven"],
          "A rendered health centre planned round a corridor: the waiting room across the front (reception facing the doors), a corridor north to the back door with the stair down in it, a consulting room at each end, the office, WC and staff room off the corridor. Below, the records and the cold store either side of the stair.",
          "surgery",
        )
      : v === "c"
        ? light(
            "surgery-c",
            "Walk-in clinic",
            "structure",
            ["s"],
            ["nest", "rescue", "haven"],
            "The surgery as a walk-in clinic, planned another way: the consulting rooms and the treatment room (a hospital bed) in a row along the back, the stair between them, a wide waiting room with reception, the office and WC in one front corner and the staff room in the other. An ambulance in the bay. The basement as ever.",
            "surgery",
          )
        : light(
            "surgery",
            "Doctor's surgery",
            "structure",
            ["s"],
            ["nest", "rescue", "haven"],
            "A single-storey medical centre: glass doors into the waiting room (reception, rows of chairs), two consulting rooms on one side, the treatment room and the practice office on the other, a WC and the staff room at the back. Stairs from the waiting room to the basement: the records room, and a cold store kept for blood. Parking either side of the path.",
          ),
    16,
    16,
    1,
    2,
    "grass",
  );
  const C = v === "b" ? "tile/plaster/clinic" : "tile/brick/clinic";
  a.fl(1, 0, 15, 15, 15, "pavement")
    .fl(1, 5, 11, 10, 14, "pavement")
    .fl(1, 0, 11, 4, 14, "tarmac")
    .fl(1, 11, 11, 15, 14, "tarmac");
  if (v === "c") clinicFloor(a, C);
  else if (v === "b") healthFloor(a, C);
  else {
    a.room(1, 2, 7, 4, 10, C) // consulting room 1
      .room(1, 2, 3, 4, 6, C) // consulting room 2
      .room(1, 5, 5, 10, 10, C) // waiting room
      .more(1, 9, 3, 10, 4, C) // the stair alcove
      .room(1, 5, 3, 6, 4, C) // WC
      .room(1, 7, 3, 8, 4, C) // staff room
      .room(1, 11, 3, 13, 6, C) // office
      .room(1, 11, 7, 13, 10, C); // treatment room
    a.flight(0, 10, 3, "s");
    a.edge(1, "s", "slide", [7, 10], [8, 10]).edge(1, "s", "glass", [6, 10], [9, 10]);
    a.edge(1, "e", "door", [4, 10], [4, 5]).edge(1, "w", "door", [11, 8], [11, 6]);
    a.edge(1, "s", "door", [5, 4], [7, 4]).edge(1, "n", "door", [8, 3]);
    a.edge(1, "w", "window", [2, 8], [2, 9], [2, 4]).edge(1, "s", "window", [3, 10], [12, 10]);
    a.edge(1, "n", "window", [3, 3], [12, 3]).edge(1, "e", "window", [13, 8], [13, 4]);
    a.piece("clinic_reception", 5, 7, 1, "e");
    a.piece("waiting_chairs", 7, 7, 1, "n").piece("waiting_chairs", 7, 8, 1, "s");
    a.piece("exam_table", 2, 8, 1, "e").piece("desk_set_computer", 4, 7, 1, "s");
    a.piece("medicine_cabinet", 2, 10, 1, "e").piece("privacy_screen", 2, 7, 1, "e");
    a.piece("exam_table", 2, 4, 1, "e").piece("desk_set_laptop", 4, 3, 1, "s");
    a.piece("medicine_cabinet", 2, 6, 1, "e");
    a.piece("exam_table", 13, 8, 1, "w").piece("medicine_cabinet", 13, 10, 1, "w");
    a.piece("basin", 13, 7, 1, "w").piece("iv_stand", 13, 9, 1, "w");
    a.piece("desk_set_computer", 13, 4, 1, "w").piece("filing_cabinet", 11, 3, 1, "s");
    a.piece("bookcase", 13, 6, 1, "w");
    a.piece("toilet_clean", 6, 3, 1, "w").piece("basin", 6, 4, 1, "w");
    a.piece("kitchen_counter", 7, 3, 1, "s").piece("kitchen_fridge", 8, 4, 1, "w");
  }
  a.fl(2, 2, 3, 13, 10, "roof");
  // Outside.
  a.car("car", 1, 11, 1, "y", -1, "tarmac");
  if (v === "c") a.car("ambulance", 12, 11, 1, "y", -1, "tarmac");
  else a.car("car", 13, 11, 1, "y", -1, "tarmac");
  a.piece("wheelie_bins", 12, 1, 1, "s").piece("bench", 4, 1, 1, "s");
  a.ob(1, "high:tree", [1, 2], [14, 7], [1, 6]);
  // The basement (level 0): stair hall, records, the cold store.
  const B = "concrete/concrete/concrete";
  if (v === "b") {
    a.room(0, 7, 2, 9, 6, B).room(0, 4, 2, 6, 6, B).room(0, 10, 2, 13, 6, B);
    a.edge(0, "w", "door", [7, 5]).edge(0, "e", "door", [9, 5]);
    a.piece("filing_cabinet", 4, 2, 0, "e")
      .piece("filing_cabinet", 4, 3, 0, "e")
      .piece("filing_cabinet", 4, 4, 0, "e");
    a.piece("shelf_wall", 6, 2, 0, "s");
  } else {
    a.room(0, 9, 2, 10, 6, B).room(0, 5, 2, 8, 6, B).room(0, 11, 2, 13, 6, B);
    a.edge(0, "w", "door", [9, 5]).edge(0, "e", "door", [10, 5]);
    a.piece("filing_cabinet", 5, 2, 0, "e")
      .piece("filing_cabinet", 5, 3, 0, "e")
      .piece("filing_cabinet", 5, 4, 0, "e");
    a.piece("filing_cabinet", 7, 2, 0, "s").piece("shelf_wall", 8, 2, 0, "s");
  }
  a.piece("chair", 6, 6, 0, "n");
  a.piece("blood_fridge", 13, 2, 0, "w").piece("blood_fridge", 13, 3, 0, "w");
  a.piece("coffin_modern", 12, 6, 0, "n").piece("feeding_chair", 11, 2, 0, "s");
  a.ceiling(7, 4, 0).ceiling(12, 4, 0).ceiling(7, 6, 1).ceiling(12, 8, 1);
  a.lamp(7, 11, 1, "n").lamp(8, 2, 1, "s");
  a.node("elder", [12, 4, 0])
    .node("vampire", [11, 4, 0])
    .node("thrall", [6, 6, 1], [9, 9, 1], [12, 5, 1])
    .node("prisoner", [6, 5, 0])
    .node("patrol", [3, 12, 1], [10, 1, 1]);
  if (v === "b") a.sign(7, 10, 1, "s", 4, "HEALTH CENTRE", "#e8f0f0", "#2a6a4a");
  else if (v === "c") a.sign(7, 10, 1, "s", 4, "WALK-IN CLINIC", "#e8f0f0", "#a01a1a");
  else a.sign(7, 10, 1, "s", 4, "MEDICAL CENTRE", "#e8f0f0", "#1a5a8a");
  return a.done();
}

export const DRAFTS: Drafts = {
  house: () => house("a"),
  "house-b": () => house("b"),
  "house-c": () => house("c"),
  bungalow: () => bungalow("a"),
  "bungalow-b": () => bungalow("b"),
  "bungalow-c": () => bungalow("c"),
  duplex: () => duplex("a"),
  "duplex-b": () => duplex("b"),
  "duplex-c": () => duplex("c"),
  parade: () => parade("a"),
  "parade-b": () => parade("b"),
  "parade-c": () => parade("c"),
  petrol: () => petrol("a"),
  "petrol-b": () => petrol("b"),
  "petrol-c": () => petrol("c"),
  park,
  "park-b": parkB,
  "park-c": parkC,
  square,
  "square-b": squareB,
  "square-c": squareC,
  allotment,
  "allotment-b": allotmentB,
  "allotment-c": allotmentC,
  workshop: () => workshop("a"),
  "workshop-b": () => workshop("b"),
  "workshop-c": bodyShop,
  surgery: () => surgery("a"),
  "surgery-b": () => surgery("b"),
  "surgery-c": () => surgery("c"),
};
