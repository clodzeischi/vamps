import type { KitId } from "./kit";

// The Order's aircraft, bought on the dark web (or built), kept up by the month, sold back there.
// Reach is the radius a team can be sent from its base.
//
// One kind: a military transport (drawn on the globe as the C-17 model). It
// flies a team in any posture, waits at an airfield, and brings home what the
// team took: bodies, captives and every crate (docs/design/geoscape.md, Aircraft).
export type AircraftKind = "jet";

interface AircraftDef {
  kind: AircraftKind;
  name: string;
  callsign: string;
  seats: number;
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
  /** Added to a team's secrecy cost when it flies (jets need an airfield and draw attention). */
  noise: number;
  /** Fuel, crew and landing fees per nautical mile flown. */
  costPerNm: number;
  description: string;
}

/** How far an aircraft can take a team without refuelling: its kind's reach, more with fuel tanks fitted. */
export const reachOf = (a: AircraftKind | { kind: AircraftKind; tanks?: boolean }) =>
  typeof a === "string"
    ? AIRCRAFT[a].reachNm
    : a.tanks
      ? AIRCRAFT[a.kind].tankReachNm
      : AIRCRAFT[a.kind].reachNm;

export const AIRCRAFT: Record<AircraftKind, AircraftDef> = {
  jet: {
    kind: "jet",
    name: "Transport jet",
    callsign: "SERAPH",
    seats: 12,
    speedKn: 450,
    reachNm: 2600,
    tankReachNm: 3600,
    price: 1_500_000,
    monthly: 80_000,
    tankPrice: 400_000,
    noise: 0.5,
    costPerNm: 90,
    description:
      "Military transport on a civil register. Carries a team in any kit, and returns with recovered bodies, captives and materiel.",
  },
};

/** A flight hired for one trip: reaches anywhere, from any base, with no hangar
 *  or lease. Our own aircraft stay home. */
export interface HiredFlight {
  id: "commercial";
  name: string;
  seats: number;
  speedKn: number;
  /** Booking, clearing the passengers (and for an airline, connections): longer than our own crews. */
  prepHours: number;
  /** Booking fee, plus per nautical mile there and back. */
  fee: number;
  costPerNm: number;
  /** A passenger in street clothes is just a passenger; a concealed weapon is a risk. */
  noise: number;
  /** What gets through the terminal. */
  kits: readonly KitId[];
  /** Short, for the dispatch screen's aircraft list. */
  sub: string;
  description: string;
}

/** An airline ticket: up to two agents, anywhere, through airport security (unarmed, civilian clothes). */
export const COMMERCIAL: HiredFlight = {
  id: "commercial",
  name: "Commercial flight",
  seats: 2,
  speedKn: 380,
  prepHours: 6,
  fee: 2_500,
  costPerNm: 3.5,
  noise: 0.2,
  kits: ["civilian"],
  sub: "airline, 2 seats, unarmed, any range",
  description:
    "Unlimited range, two operatives. Airport security restricts them to civilian clothes, unarmed.",
};

export const HIRED_FLIGHTS = [COMMERCIAL] as const;
export const hiredFlight = (id: string): HiredFlight | undefined =>
  HIRED_FLIGHTS.find((f) => f.id === id);
