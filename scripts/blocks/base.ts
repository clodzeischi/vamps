// Our base's rooms (docs/design/base.md, "The building"; tactical/map/basegen.ts):
// one template for each kind of room the building holds, the room's inside only,
// a cell of the 3 × 3 floor plan 8 × 8 tiles; a line of two or three of a kind
// (synergy) is one long room, 16 or 24 wide. The builder walls them, puts the
// doors between them and the windows in the outer walls, and turns each to
// face out of the building: as drawn, the outer wall is the north side (y = 0)
// and the inner (the core, the next room round) the south.
//
// The rule every template keeps: the doors go in the middle of a cell's sides
// (column 3 of each cell, row 3), so the cross through each cell (row 3, and
// column 3 of every cell) stays clear: furniture goes in the four corners.
// Windows go at columns 1, 5 and 6 of each cell: keep inside walls off them.
//
//   npm run draft -- base
import { Draft, meta as m, type Drafts, type S } from "./kit";
import type { BlockData } from "../../src/tactical/map/blocks";

/** The room kinds (sim/base/building.ts) and the floors they're laid with. */
const FLOOR: Record<string, string> = {
  office: "indoor",
  lobby: "tile",
  security: "tile",
  quarters: "indoor",
  lab: "tile",
  workshop: "concrete",
  fusion: "indoor",
  containment: "concrete",
  sigint: "indoor",
  storage: "concrete",
  bsl4: "tile",
  chapel: "wood",
  tradecraft: "indoor",
  combat: "concrete",
};
const NAME: Record<string, string> = {
  office: "Office",
  lobby: "Lobby",
  security: "Security hall",
  quarters: "Quarters",
  lab: "Laboratory",
  workshop: "Workshop",
  fusion: "Fusion centre",
  containment: "Containment",
  sigint: "SIGINT centre",
  storage: "Storage and armoury",
  bsl4: "BSL-4 laboratory",
  chapel: "Chapel",
  tradecraft: "Tradecraft academy",
  combat: "Battle academy",
};

/** A cell's furnishing: `ox` its left column, `k` its place in the line (0, 1, 2), `n` the line's length. */
type Fill = (a: Draft, ox: number, k: number, n: number) => void;

/** Puts a piece at (x, y) in the cell at ox, facing f. */
const P = (a: Draft, kind: string, ox: number, x: number, y: number, f: S) =>
  void a.piece(kind, ox + x, y, 0, f);

const FILLS: Record<string, Fill> = {
  // Unbuilt: the office the building pretends to be.
  office(a, ox) {
    P(a, "desk_set_computer", ox, 1, 1, "s");
    P(a, "desk_set_papers", ox, 5, 1, "s");
    P(a, "desk_set_laptop", ox, 6, 1, "s");
    P(a, "filing_cabinet", ox, 0, 0, "s");
    P(a, "desk_set_computer", ox, 1, 5, "n");
    P(a, "filing_cabinet", ox, 0, 7, "n");
    P(a, "desk_set_papers", ox, 5, 5, "n");
    P(a, "filing_cabinet", ox, 7, 7, "w");
  },
  // The front door's: the reception desk facing in from the doors, chairs to wait on.
  lobby(a, ox) {
    P(a, "clinic_reception", ox, 4, 5, "n");
    P(a, "waiting_chairs", ox, 0, 1, "s");
    P(a, "waiting_chairs", ox, 5, 1, "s");
    P(a, "filing_cabinet", ox, 7, 7, "w");
    P(a, "mailboxes", ox, 0, 6, "e");
  },
  // The back door's: the guard's desk facing it, the camera panels, a rack of arms, a bench.
  security(a, ox) {
    P(a, "desk_set_computer", ox, 1, 1, "n");
    P(a, "control_panel", ox, 5, 1, "s");
    P(a, "control_panel", ox, 6, 1, "s");
    P(a, "weapon_rack", ox, 0, 7, "n");
    P(a, "weapon_rack", ox, 1, 7, "n");
    P(a, "bench", ox, 5, 7, "n");
    P(a, "bench", ox, 6, 7, "n");
    P(a, "filing_cabinet", ox, 7, 5, "w");
  },
  // Eight beds a room: four along each long wall, a wardrobe between each pair.
  quarters(a, ox) {
    for (const x of [0, 2, 5, 7]) {
      P(a, "bed_single", ox, x, 0, "s");
      P(a, "bed_single", ox, x, 6, "n");
    }
    P(a, "wardrobe", ox, 1, 0, "s");
    P(a, "wardrobe", ox, 6, 0, "s");
    P(a, "wardrobe", ox, 1, 7, "n");
    P(a, "wardrobe", ox, 6, 7, "n");
  },
  lab(a, ox, k) {
    P(a, "medicine_cabinet", ox, 0, 0, "s");
    P(a, "medicine_cabinet", ox, 1, 0, "s");
    P(a, "desk_set_computer", ox, 2, 0, "s");
    P(a, "exam_table", ox, 5, 1, "s");
    P(a, "cooling_unit", ox, 7, 0, "s");
    P(a, "workbench", ox, 0, 5, "e");
    P(a, "workbench", ox, 0, 6, "e");
    P(a, k % 2 ? "desk_set_computer" : "desk_set_laptop", ox, 2, 7, "n");
    P(a, "workbench", ox, 5, 5, "n");
    P(a, "workbench", ox, 6, 5, "n");
    P(a, "iv_stand", ox, 7, 7, "w");
  },
  workshop(a, ox, k) {
    for (const x of [0, 1, 2]) P(a, "workbench", ox, x, 0, "s");
    P(a, k % 2 ? "drill_press" : "cnc_machine", ox, 5, 0, "s");
    P(a, "cnc_machine", ox, 7, 0, "s");
    P(a, "tool_chest", ox, 0, 7, "n");
    P(a, "chemical_drums", ox, 0, 5, "e");
    P(a, "workbench", ox, 5, 6, "n");
    P(a, "workbench", ox, 6, 6, "n");
    P(a, "gas_cylinders", ox, 7, 7, "w");
  },
  // The data fusion centre: racks of servers, the analysts' consoles.
  fusion(a, ox, k) {
    P(a, "server_row", ox, 0, 0, "s");
    P(a, "server_row", ox, 5, 0, "s");
    P(a, "cooling_unit", ox, 7, 0, "s");
    P(a, "ops_console", ox, 0, 5, "n");
    P(a, "ops_console", ox, 5, 5, "n");
    P(a, k % 2 ? "filing_cabinet" : "control_panel", ox, 7, 7, "w");
    P(a, "desk_set_computer", ox, 1, 7, "n");
  },
  sigint(a, ox) {
    P(a, "ops_console", ox, 0, 0, "s");
    P(a, "server_row", ox, 4, 0, "s");
    P(a, "cooling_unit", ox, 6, 0, "s");
    P(a, "control_panel", ox, 7, 0, "s");
    P(a, "ops_console", ox, 0, 6, "n");
    P(a, "desk_set_computer", ox, 2, 6, "n");
    P(a, "server_row", ox, 5, 7, "n");
  },
  // Two cells on the outer wall, each a bed and a toilet behind a door; the guard's desk.
  containment(a, ox) {
    a.edge(0, "e", "wall", [ox + 2, 0], [ox + 2, 1], [ox + 2, 2]);
    a.edge(0, "s", "wall", [ox + 0, 2], [ox + 2, 2]).edge(0, "s", "door", [ox + 1, 2]);
    a.edge(0, "w", "wall", [ox + 4, 0], [ox + 4, 1], [ox + 4, 2]);
    a.edge(0, "s", "wall", [ox + 4, 2], [ox + 6, 2], [ox + 7, 2]).edge(0, "s", "door", [ox + 5, 2]);
    P(a, "bed_single", ox, 0, 0, "s");
    P(a, "toilet_clean", ox, 2, 0, "s");
    P(a, "bed_single", ox, 7, 0, "s");
    P(a, "toilet_clean", ox, 4, 0, "s");
    P(a, "desk_set_computer", ox, 0, 6, "n");
    P(a, "medicine_cabinet", ox, 7, 7, "w");
    P(a, "filing_cabinet", ox, 5, 7, "n");
  },
  // The armoury and the stores.
  storage(a, ox) {
    for (const x of [0, 1, 2]) P(a, "pallet_racking", ox, x, 0, "s");
    P(a, "weapon_rack", ox, 4, 0, "s");
    P(a, "weapon_rack", ox, 5, 0, "s");
    P(a, "shelf_wall", ox, 7, 0, "s");
    P(a, "pallet_boxes", ox, 0, 6, "n");
    P(a, "pallet_boxes", ox, 1, 6, "n");
    P(a, "weapon_rack", ox, 5, 7, "n");
    P(a, "weapon_rack", ox, 6, 7, "n");
  },
  bsl4(a, ox, k) {
    P(a, "hospital_bed", ox, 0, 0, "s");
    P(a, "iv_stand", ox, 2, 0, "s");
    P(a, "cooling_unit", ox, 6, 0, "s");
    P(a, "medicine_cabinet", ox, 7, 0, "s");
    P(a, "privacy_screen", ox, 4, 1, "s");
    P(a, "exam_table", ox, 0, 6, "n");
    P(a, k % 2 ? "exam_table" : "hospital_bed", ox, 5, 6, "n");
    P(a, "chemical_drums", ox, 7, 4, "w");
  },
  // Pews facing the altar on the outer wall (in a long chapel, the altar in the middle cell).
  chapel(a, ox, k, n) {
    const altar = k === Math.floor(n / 2);
    if (altar) {
      P(a, "altar", ox, 4, 0, "s");
      P(a, "lectern", ox, 2, 1, "s");
    }
    P(a, "candle_stand", ox, 0, 0, "s");
    P(a, "candle_stand", ox, 7, 0, "s");
    for (const y of [5, 7]) {
      P(a, "pew", ox, 0, y, "n");
      P(a, "pew", ox, 4, y, "n");
      P(a, "pew", ox, 6, y, "n");
    }
  },
  tradecraft(a, ox) {
    for (const x of [4, 5, 6]) P(a, "bookcase", ox, x, 0, "s");
    P(a, "desk_set_laptop", ox, 0, 1, "s");
    P(a, "desk_set_papers", ox, 1, 1, "s");
    for (const x of [0, 1, 5, 6]) P(a, "desk_set_laptop", ox, x, 5, "n");
    P(a, "filing_cabinet", ox, 7, 7, "w");
  },
  // A firing line of concrete barriers, racks behind; sandbags at the far end.
  combat(a, ox) {
    P(a, "weapon_rack", ox, 0, 0, "s");
    P(a, "weapon_rack", ox, 1, 0, "s");
    P(a, "bench", ox, 5, 0, "s");
    P(a, "bench", ox, 6, 0, "s");
    P(a, "concrete_barrier", ox, 0, 5, "n");
    P(a, "concrete_barrier", ox, 5, 5, "n");
    P(a, "pallet_sacks", ox, 7, 7, "w");
    P(a, "tyre_stack", ox, 0, 7, "e");
  },
};

/** Room kinds that come in lines of two and three (storage and the office never merge). */
const LINES = [
  "quarters",
  "lab",
  "workshop",
  "fusion",
  "containment",
  "sigint",
  "bsl4",
  "chapel",
  "tradecraft",
  "combat",
];

function template(kind: string, n: number): BlockData {
  const id = n === 1 ? `room-${kind}` : `room-${kind}-${n}`;
  const a = new Draft(
    {
      ...m(
        id,
        `${NAME[kind]}${n === 1 ? "" : ` (${n} cells)`}`,
        ["light"],
        "open",
        ["s"],
        [],
        `A room of our base (tactical/map/basegen.ts): ${NAME[kind]!.toLowerCase()}, ${n === 1 ? "one cell" : `a line of ${n} cells`}. The inside only: the builder walls it, doors it and turns it; the outer wall is the north side. Keep the middle cross of every cell (row 3, column 3) clear.`,
      ),
      room: kind,
    },
    8 * n,
    8,
    0,
    1,
    FLOOR[kind]!,
  );
  for (let k = 0; k < n; k++) {
    FILLS[kind]!(a, 8 * k, k, n);
    a.ceiling(8 * k + 3, 3, 0);
  }
  return a.done();
}

export const DRAFTS: Drafts = Object.fromEntries([
  ...Object.keys(FILLS).map((k) => [`room-${k}`, () => template(k, 1)] as const),
  ...LINES.flatMap((k) => [
    [`room-${k}-2`, () => template(k, 2)] as const,
    [`room-${k}-3`, () => template(k, 3)] as const,
  ]),
]);
