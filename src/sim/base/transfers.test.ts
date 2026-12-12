import { describe, expect, it } from "vitest";
import { furnish, setRooms } from "./building";
import { isCraftDeployed, isDeployed } from "../core/state";
import { deserialize, serialize } from "../../save/format";
import { newCampaign } from "../campaign/campaign";
import { advance, dismissEvent } from "../core/clock";
import { freeCells, occupantsAt, setStaff, staffAt } from "../people/personnel";
import type { GameState, Installation } from "../core/state";
import { stockAt } from "../people/equipment";
import { airlineTransfers } from "../missions/airline";
import {
  AIRLINE_FEE,
  airlineBlocker,
  courierBlocker,
  loadAircraft,
  loadBlocker,
  movablePeople,
  sendByAirline,
  sendByCourier,
} from "./transfers";
import { DAY } from "../core/time";
import { flyBlocker, flyTo } from "../missions/flight";

const toBase = (id: string) => ({ kind: "base" as const, id });
/** Loads an aircraft at its base and flies it to another: a transfer. */
function ferry(
  s: GameState,
  craftId: string,
  to: string,
  ids: string[],
  pick: { captives: string[]; items?: Record<string, number> } = { captives: [] },
) {
  return loadAircraft(s, craftId, ids, pick) ?? flyTo(s, craftId, toBase(to));
}

function setup() {
  const s = newCampaign("inquisitor", 3);
  s.nextOperation = Object.fromEntries(
    ["ashgrove", "huaca", "carcassonne", "sahel", "jade", "nullarbor"].map((b) => [b, 1e15]),
  );
  s.coverUps = [];
  s.story.fallAt = 8.64e15;
  s.funds = 1e8;
  const padova = s.installations.find((i) => i.kind === "base")!;
  setStaff(s, padova, "scientist", 4); // a full helicopter's worth of people at Padova
  const vienna: Installation = {
    id: "ob-vienna",
    kind: "base",
    name: "Base Vienna",
    regionId: padova.regionId,
    pos: { lat: 48.2, lon: 16.4 },
    readyAt: s.time,
    evictionWarned: false,
    hangars: 2,
    captives: [],
    upgrades: [],
  };
  furnish(vienna, { quarters: 16, lab: 1 });
  s.installations.push(vienna);
  return { s, padova, vienna };
}
function run(s: GameState, days: number) {
  const end = s.time + days * DAY;
  while (s.time < end) {
    if (s.events.length) {
      dismissEvent(s);
      continue;
    }
    advance(s, end - s.time);
  }
}

describe("transfers", () => {
  it("flies an aircraft to another base with people aboard; it lives there from then on", () => {
    const { s, padova, vienna } = setup();
    const jet = s.aircraft.find((a) => a.kind === "jet")!;
    const people = movablePeople(s, padova.id);
    const ids = people
      .filter((x) => x.kind === "agent")
      .slice(0, 3)
      .map((x) => x.p.id);
    const sci = people.find((x) => x.kind === "staff" && x.p.role === "scientist")!.p.id;
    setRooms(vienna, "storage", 1);
    padova.armoury = { ...padova.armoury, rifle: 48 };
    // Eight rifles (2 x 4) fill a new jet's 16 x 6 hold but for two rows; a ninth doesn't fit.
    expect(loadBlocker(s, jet.id, ids.slice(0, 1), { captives: [], items: { rifle: 9 } })).toBe(
      "It doesn't fit in the hold.",
    );
    expect(loadBlocker(s, jet.id, ids.slice(0, 1), { captives: [], items: { rifle: 8 } })).toBe(
      null,
    );
    expect(ferry(s, jet.id, vienna.id, [...ids, sci])).toBeNull();
    expect(occupantsAt(s, vienna.id)).toBe(0); // beds are taken on landing, if there are any
    expect(staffAt(s, vienna, "scientist")).toBe(0); // not there yet
    expect(isCraftDeployed(s, jet)).toBe(true);
    expect(loadBlocker(s, jet.id, [], { captives: [] })).toBe("The aircraft is away.");
    // Survives a save on the way.
    const back = deserialize(serialize(s));
    expect(back.aircraft.find((a) => a.id === jet.id)!.flight).toBeTruthy();
    run(s, 1);
    expect(isCraftDeployed(s, jet)).toBe(false);
    expect(jet.flight).toBeUndefined();
    expect(jet.baseId).toBe(vienna.id);
    expect(staffAt(s, vienna, "scientist")).toBe(1);
    expect(jet.aboard).toEqual(ids); // the operatives stay aboard as its crew; the scientist got off
    expect(
      s.agents
        .filter((a) => ids.includes(a.id))
        .every((a) => a.baseId === vienna.id && !isDeployed(s, a)),
    ).toBe(true);
  });

  it("sends people by airline for a fee, and won't overfill beds", () => {
    const { s, padova, vienna } = setup();
    const ids = movablePeople(s, padova.id)
      .filter((x) => x.kind === "agent")
      .slice(0, 2)
      .map((x) => x.p.id);
    const funds = s.funds;
    expect(sendByAirline(s, padova.id, vienna.id, ids)).toBeNull();
    expect(s.funds).toBe(funds - 2 * AIRLINE_FEE);
    // One airliner on the globe for the party, landing as they arrive.
    const legs = airlineTransfers(s);
    expect(legs).toHaveLength(1);
    expect(legs[0]!.from).toEqual(padova.pos);
    expect(legs[0]!.end).toBe(s.agents.find((a) => a.id === ids[0])!.arriveAt);
    setRooms(vienna, "quarters", 0); // no beds left
    const more = movablePeople(s, padova.id)
      .slice(0, 1)
      .map((x) => x.p.id);
    expect(airlineBlocker(s, padova.id, vienna.id, more)).toMatch(/beds/);
    run(s, 2);
    expect(
      s.agents
        .filter((a) => ids.includes(a.id))
        .every((a) => !isDeployed(s, a) && a.baseId === vienna.id),
    ).toBe(true);
  });

  it("carries crates and captives into kept cells; the captives off on landing, the kit kept aboard", () => {
    const { s, padova, vienna } = setup();
    const heli = s.aircraft.find((a) => a.kind === "jet")!;
    padova.armoury = { ...padova.armoury, frag: 40 };
    padova.captives = [
      { id: "cap-1", kind: "thrall", bloodline: "carcassonne", takenAt: s.time, city: "Milan" },
    ];
    setRooms(vienna, "containment", 1);
    // A captive takes a seat: twelve people and the captive are over a new jet's twelve.
    const twelve = movablePeople(s, padova.id)
      .slice(0, 12)
      .map((x) => x.p.id);
    const load = { captives: ["cap-1"], items: { frag: 40 } };
    expect(twelve).toHaveLength(12);
    expect(loadBlocker(s, heli.id, twelve, load)).toBe("Not enough seats.");
    expect(loadBlocker(s, heli.id, twelve.slice(0, 11), load)).toBeNull();
    expect(ferry(s, heli.id, vienna.id, [], load)).toBeNull();
    expect(stockAt(padova, "frag")).toBe(0);
    expect(padova.captives).toHaveLength(0);
    expect(freeCells(vienna, s)).toBe(2); // one of three kept for the captive aboard
    run(s, 1);
    expect(vienna.captives?.map((x) => x.id)).toEqual(["cap-1"]);
    expect(heli.cargo).toMatchObject({ captives: [], items: { frag: 40 } }); // for the next mission
    expect(stockAt(vienna, "frag")).toBe(0);
  });

  it("changes course in the air, from where it is", () => {
    const { s, padova, vienna } = setup();
    const jet = s.aircraft.find((a) => a.kind === "jet")!;
    const ids = movablePeople(s, padova.id)
      .filter((x) => x.kind === "agent")
      .slice(0, 2)
      .map((x) => x.p.id);
    expect(ferry(s, jet.id, vienna.id, ids)).toBeNull();
    s.time += 90 * 60_000;
    expect(flyBlocker(s, jet.id, toBase(vienna.id))).toBeNull(); // in the air: it may be told again
    expect(flyTo(s, jet.id, toBase(padova.id))).toBeNull(); // back home
    expect(jet.baseId).toBe(padova.id);
    run(s, 1);
    expect(isCraftDeployed(s, jet)).toBe(false);
    expect(
      s.agents
        .filter((a) => ids.includes(a.id))
        .every((a) => a.baseId === padova.id && !isDeployed(s, a)),
    ).toBe(true);
  });

  it("carries kit in the hold (its own grid, apart from the seats), and trauma kits by courier", () => {
    const { s, padova, vienna } = setup();
    padova.armoury = { ...padova.armoury, rifle: 10, medkit: 4, "sample-vampire-sahel": 1 }; // the founders' own kit is out of the armoury
    const heli = s.aircraft.find((a) => a.kind === "jet")!;
    const rifles = stockAt(padova, "rifle");
    // Seats and the hold don't share: eleven aboard, and the rifles still go in the hold.
    const seven = movablePeople(s, padova.id)
      .slice(0, 11)
      .map((x) => x.p.id);
    expect(loadBlocker(s, heli.id, seven, { captives: [], items: { rifle: 9 } })).toBe(
      "It doesn't fit in the hold.",
    );
    // The kit stays in the hold where it lands (no storage room needed there), samples to the lab.
    expect(
      loadAircraft(s, heli.id, seven, {
        captives: [],
        items: { rifle: 4, "sample-vampire-sahel": 1 },
      }),
    ).toBeNull();
    expect(flyTo(s, heli.id, toBase(vienna.id))).toBeNull();
    expect(stockAt(padova, "rifle")).toBe(rifles - 4);
    run(s, 1);
    expect(heli.cargo?.items).toEqual({ rifle: 4 });
    expect(stockAt(vienna, "rifle")).toBe(0);
    expect(stockAt(vienna, "sample-vampire-sahel")).toBe(1);
    setRooms(vienna, "storage", 1);
    // Courier: only to a base with storage (it has one now); no weapons; trauma kits yes.
    expect(courierBlocker(s, padova.id, vienna.id, { rifle: 1 })).toMatch(/courier/);
    const kits = stockAt(padova, "medkit");
    expect(sendByCourier(s, padova.id, vienna.id, { medkit: 2 })).toBeNull();
    expect(stockAt(padova, "medkit")).toBe(kits - 2);
    expect(deserialize(serialize(s)).shipments).toHaveLength(1);
    run(s, 3);
    expect(stockAt(vienna, "medkit")).toBe(2);
    expect(s.shipments).toHaveLength(0);
  });
});
