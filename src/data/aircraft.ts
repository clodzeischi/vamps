import type { KitId } from "./kit";

// The Order's aircraft, bought on the dark web (or built), kept up by the month, sold back there.
// Reach is the radius a team can be sent from its base.
//
// On the tactical layer (step 6) the difference matters: a helicopter drops
// the team, leaves, and comes back after a win to lift out every body and all
// the loot. A jet waits safely at an airfield, but the
// team must destroy the vampires' bodies and carry out what loot it can to an
// extraction zone.
export type AircraftKind = "helicopter" | "jet";

interface AircraftDef {
  kind: AircraftKind;
  name: string;
  /** Rotary wing (a helicopter); otherwise fixed wing. Picks its icon. */
  rotary?: boolean;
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
  helicopter: {
    kind: "helicopter",
    name: "Helicopter",
    rotary: true,
    callsign: "CHERUB",
    seats: 8,
    speedKn: 150,
    reachNm: 900,
    tankReachNm: 1300,
    price: 900_000,
    monthly: 35_000,
    tankPrice: 200_000,
    noise: 0.5,
    costPerNm: 60,
    description: "The regional workhorse. Allows extraction of artifacts, bodies, and prisoners.",
  },
  jet: {
    kind: "jet",
    name: "Business jet",
    callsign: "SERAPH",
    seats: 12,
    speedKn: 450,
    reachNm: 2600,
    tankReachNm: 3600,
    price: 1_500_000,
    monthly: 80_000,
    tankPrice: 400_000,
    noise: 1.5,
    costPerNm: 90,
    description:
      "Faster, longer range. Cannot extract bodies or loot. Can be lost if the team is compromised.",
  },
};

/** A flight hired for one trip: reaches anywhere, from any base, with no hangar
 *  or lease. Our own aircraft stay home. */
export interface HiredFlight {
  id: "charter" | "commercial";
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

/** A business jet: two agents, and private terminals don't search bags, so they can go armed
 *  (plainclothes): their best chance of getting out if it goes wrong. */
export const CHARTER: HiredFlight = {
  id: "charter",
  name: "Chartered jet",
  seats: 2,
  speedKn: 430,
  prepHours: 3,
  fee: 25_000,
  costPerNm: 35,
  noise: 0.5,
  kits: ["civilian", "plainclothes"],
  sub: "hired, 2 seats, armed allowed",
  description:
    "Reaches anywhere, for two operatives. A private terminal doesn't search bags: operatives can be armed.",
};

/** An airline ticket: a tenth of a charter, one agent, airport security (unarmed, civilian clothes). */
export const COMMERCIAL: HiredFlight = {
  id: "commercial",
  name: "Commercial flight",
  seats: 1,
  speedKn: 380,
  prepHours: 6,
  fee: 2_500,
  costPerNm: 3.5,
  noise: 0.2,
  kits: ["civilian"],
  sub: "airline ticket, 1 seat, unarmed",
  description: "Airport security means civilian clothes and no weapon.",
};

export const HIRED_FLIGHTS = [CHARTER, COMMERCIAL] as const;
export const hiredFlight = (id: string): HiredFlight | undefined =>
  HIRED_FLIGHTS.find((f) => f.id === id);
