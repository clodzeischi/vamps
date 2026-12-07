// The Order's aircraft, bought on the dark web (or built), kept up by the month, sold back there.
// Each is a unit on the map (sim/missions/flight.ts): reach is how far it flies on full tanks.
//
// One kind: a long-range business jet (the globe's business-jet model): low-key,
// not a military airlifter. It carries a team in any posture, waits at an airfield, and carries what the
// team took: captives in its seats, kit in its hold (docs/design/geoscape.md, Aircraft).
export type AircraftKind = "jet";

interface AircraftDef {
  kind: AircraftKind;
  name: string;
  callsign: string;
  /** People aboard: one seat each; a captive takes two (a stretcher). */
  seats: number;
  /** The hold: a grid of cells, like a backpack's (width, height). Kit takes its inventory size. */
  hold: [number, number];
  speedKn: number;
  reachNm: number;
  /** Reach with auxiliary fuel tanks fitted (research: Vatican Digital Archives II). */
  tankReachNm: number;
  /** Purchase price, for owned aircraft. */
  price: number;
  /** Crew and maintenance, a month. */
  monthly: number;
  /** What fuel tanks fitted add to its price on the dark web. */
  tankPrice: number;
  /** What a surgical module fitted adds to its price on the dark web. */
  surgeryPrice: number;
  /** Fuel, crew and landing fees per nautical mile flown. */
  costPerNm: number;
  description: string;
}

/** How far an aircraft flies on full tanks: its kind's reach, more with fuel tanks fitted. */
export const reachOf = (a: AircraftKind | { kind: AircraftKind; tanks?: boolean }) =>
  typeof a === "string"
    ? AIRCRAFT[a].reachNm
    : a.tanks
      ? AIRCRAFT[a.kind].tankReachNm
      : AIRCRAFT[a.kind].reachNm;

export const AIRCRAFT: Record<AircraftKind, AircraftDef> = {
  jet: {
    kind: "jet",
    name: "Business jet",
    callsign: "SERAPH",
    seats: 12,
    hold: [12, 6],
    speedKn: 450,
    reachNm: 2600,
    tankReachNm: 3600,
    price: 1_500_000,
    monthly: 80_000,
    tankPrice: 400_000,
    surgeryPrice: 300_000,
    costPerNm: 20,
    description:
      "Long-range business jet on a private register. Carries a team in any kit, and what it takes: captives and materiel.",
  },
};
