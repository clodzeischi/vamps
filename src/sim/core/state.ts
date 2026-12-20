// The whole campaign as plain, JSON-serialisable data. Everything saved lives
// here; systems are free functions that take a GameState and mutate it.
import type { Strain, WeaknessId } from "../../data/strains";
import type { AircraftKind } from "../../data/aircraft";
import type { DifficultyId } from "../../data/difficulty";
import { gainSince, rankFor, rankName, rankOf } from "../../data/ranks";
import type { KitId } from "../../data/kit";
import {
  APTITUDE_CAP,
  APTITUDES,
  type Aptitude,
  type Aptitudes,
  type OperatorAptitude,
  type Role,
  type StaffRole,
} from "../../data/aptitudes";
import type { BaseUpgradeKind, InstallationKind } from "../../data/installations";
import type { CultureId } from "../../data/names";
import type { StoryState } from "../campaign/story";
import type { Tier } from "../intel/judged";
import type { Leg } from "../missions/routes";
import type { ItemId } from "../../data/equipment";
import type { Asset, AssetKind } from "../intel/humint";
import type { Gear } from "../people/inventory";
import type { LatLon } from "./time";
import type { PackedBattle } from "../../tactical/save";
import type { Adversary } from "../../tactical/adversary";
import type { Room } from "../base/building";
import { AGNES } from "../../data/bloodlines";

export const STATE_VERSION = 22;

interface RegionState {
  /** -5 (backs the vampires) .. +5 (backs the OPV). Shown rounded. */
  support: number;
  /** What the region pledges, as a share of its usual contribution (1 = as usual).
   *  Moves at each month's review with what we did there (sim/economy/economy.ts). */
  pledge?: number;
  /** This month's record in the region, settled into the pledge at month end. */
  credit?: number;
  /** Vampire activity as we assess it, fading (sim/intel/activity.ts). */
  activity?: number;
  /** The part of it we can put to a house (a site of its found, an operation of its we missed, its media), by house; fading with it. */
  activityBy?: Record<string, number>;
  /** Open war: support the houses' operations have taken here (sim/economy/patrons.ts). */
  bled?: number;
  /** When its authorities last offered cooperation. */
  offeredAt?: number;
  /** Cooperation agreed: since when, and incidents let run (net of results). */
  patron?: { since: number; strikes: number };
}

/** Goods sold on the dark web (sim/economy/market.ts). */
export type GoodId = "tissue";

/** A piece of a bloodline's hoarded history, taken in a raid. */
export interface Artifact {
  id: string;
  name: string;
  bloodline: string;
  /** Where it was taken (returning it pleases this region). */
  regionId: string;
  city: string;
  /** What a collector pays at full demand. */
  value: number;
  takenAt: number;
  /** A line's treasure, from its lair. */
  treasure?: boolean;
}

/** A dark web market with its own demand. */
export type MarketKey = GoodId | "artifacts" | `item:${string}` | `aircraft:${string}`;

interface MarketState {
  /** Products on hand (tissue is counted from the samples in our stores). */
  stock: Partial<Record<GoodId, number>>;
  /** 0.1..1 per market (absent = 1): each good, the collectors, each item (`item:<id>`), each kind of aircraft (`aircraft:<kind>`). */
  demand: Partial<Record<MarketKey, number>>;
  artifacts: Artifact[];
  /** Every artifact name ever found, so none turns up twice. */
  found: string[];
  /** Sales this month, for the report. */
  earned: number;
  /** Research we sold, by project id: when it was sold and when it goes public (out once announced). */
  sold?: Record<string, { soldAt: number; publicAt: number; out?: boolean }>;
}

export interface Installation {
  id: string;
  kind: InstallationKind;
  name: string;
  regionId: string;
  pos: LatLon;
  /** Game time at which construction finishes (<= time means operational). */
  readyAt: number;
  /** Set when the region has warned it will evict this installation. */
  evictionWarned: boolean;
  /** A church cell (sim/campaign/story.ts): a base in a parish basement, cheap to keep. */
  cell?: boolean;
  /** Operational Bases only: aircraft slots. (Beds, labs, workshops and cells are its rooms.) */
  hangars?: number;
  /** SIGINT centre level (0-2): the base listens like a station. */
  sigintCentre?: number;
  /** The armoury: equipment in stock here, not carried by anyone. */
  armoury?: Partial<Record<ItemId, number>>;
  /** What is left of a sample opened by jobs that take part of one (silencer bolts), by need. */
  sampleUse?: Record<string, number>;
  captives?: Captive[];
  /** Phones and laptops seized at dens, for DOMEX. */
  devices?: Devices[];
  /** Rooms under way; a new room has its tile (floor −1..1, slot 0..7 round the core). */
  upgrades?: { kind: BaseUpgradeKind; readyAt: number; floor?: number; slot?: number }[];
  /** Operational Bases only: built rooms in the building (sim/base/building.ts), laid out when the base is founded. */
  rooms?: Room[];
}

/** Anyone the Order has, or could take on: an operator (one of its agents) or a lay scientist, engineer
 *  or analyst. Every role has four aptitudes (data/aptitudes.ts). */
export interface Person {
  id: string;
  role: Role;
  name: string;
  /** Sets the title (Sr. or Br., for an operator) and the portrait. */
  female: boolean;
  /** Where the name comes from. */
  culture: CultureId;
  /** Their role's four aptitudes, 0–100 (staff grow in fractions). */
  aptitudes: Aptitudes;
}

/** Someone the Church's network has put forward this month, for any role. */
export interface Candidate extends Person {
  /** An operator's Vitality: their hit points. */
  vitality?: number;
  /** Found by the section (sim/people/talent.ts): strong in this aptitude, their file's background,
   *  and when they stop waiting for us. Kept through the monthly turnover until then. */
  spotted?: { aptitude: Aptitude; background: string; until: number };
}

/** A person on a base's roster: they take a bed there. */
interface Member extends Person {
  baseId: string;
  joinedAt: number;
  /** In transit to baseId (aboard a ferry flight or by airline) until then. */
  arriveAt?: number;
  /** By airline: where they flew from (the globe draws the flight). */
  airlineFrom?: LatLon;
  /** Got out of a fallen base aboard a jet: theirs is the refuge, but they have no bed there
   *  until the jet sets them down at a base with one free (sim/missions/flight.ts, berthAt). */
  unhoused?: boolean;
}

/** A scientist, engineer or analyst: lay staff, paid a salary. */
export interface StaffMember extends Member {
  role: StaffRole;
  /** Their base fell or was raided and they didn't get out: struck off, and remembered, by the next day. */
  lostWith?: string;
  /** One of Padova's two advisors, who coach the prelude and speak for their department (data/people.ts). */
  advisor?: Advisor;
}

/** Padova's head of research and chief engineer. */
export type Advisor = "science" | "engineering";

/** An operator: one of the Order's agents, under vows. */
export interface Agent extends Member {
  role: "operator";
  aptitudes: Record<OperatorAptitude, number>;
  /** Their aptitudes the day they joined: what they've learned since earns their rank (data/ranks.ts). */
  enlisted?: Record<OperatorAptitude, number>;
  /** How much punishment the body takes: full health. */
  vitality: number;
  /** Current health; at most vitality. */
  hp: number;
  /** Game time when wounds heal (0 = fit). */
  woundedUntil: number;
  /** Hours at home in a row with a chapel or an academy; a week of them is a point (personnel.ts). */
  drilled?: number;
  missions: number;
  kills: number;
  /** Their loadout (sim/people/equipment.ts): all of it goes with them. Missing weapon: a knife. */
  gear?: Gear;
}

/** An agent's loadout: worn items and a grid of pockets and a backpack (sim/people/inventory.ts). */
export type { Gear } from "../people/inventory";

/** Where an aircraft is on the ground: one of our bases or refuelling stations, a target (a lead or a
 *  site), or an airfield where a target was. */
export type Berth =
  | { kind: "base" | "fuel" | "lead" | "site"; id: string }
  /** `by`: waiting at the airfield by one of our bases (no hangar, or no beds, for it yet). */
  | { kind: "field"; city: string; regionId: string; by?: string };

/** Where an aircraft can be sent: one of our bases or stations, a target, or any point on the map
 *  (it lands at an airfield there). */
export type FlyTarget =
  Exclude<Berth, { kind: "field" }> | { kind: "point"; pos: LatLon; regionId: string };

/** An aircraft in the air (sim/missions/flight.ts): its legs, refuelling between them. */
export interface Flight {
  to: FlyTarget;
  /** Where it lands, and what's there (kept for when the target is gone). */
  dest: LatLon;
  city: string;
  regionId: string;
  legs: Leg[];
  departAt: number;
  arriveAt: number;
  /** Charged at take-off; the part not flown comes back on a change of course. */
  cost: number;
}

/** One of our aircraft: a unit on the map (after Phoenix Point; docs/design/geoscape.md, Aircraft). */
export interface Aircraft {
  id: string;
  kind: AircraftKind;
  name: string;
  /** Its hangar. Landing at another of our bases moves it there. */
  baseId: string;
  /** Where it is: on the ground, or where its current flight took off. */
  pos: LatLon;
  /** On the ground (null in the air). */
  at: Berth | null;
  /** Fuel left, as nautical miles of flying: the outer ring. Full again at our bases and stations. */
  fuelNm: number;
  /** People aboard: operatives (its crew, who stay aboard) and staff riding along. */
  aboard: string[];
  flight?: Flight;
  /** The hold: captives and crates. At a base the captives, devices and samples go off; the kit stays aboard (unloadCargo). */
  cargo?: Cargo;
  /** Seats taken out for cargo space, each a block of the hold (absent: the kind's usual number). */
  cargoSeats?: number;
  /** Auxiliary fuel tanks fitted: more reach (data/aircraft.ts, reachOf). */
  tanks?: boolean;
  /** A combat surgical module fitted: the wounded aboard heal, in the air and on the ground. */
  surgery?: boolean;
}

/** What an aircraft carries besides people. Tissue samples weigh nothing. */
/** A piece's place in a hold: its top-left cell. */
export interface HoldSpot {
  item: ItemId;
  x: number;
  y: number;
}

export interface Cargo {
  captives: Captive[];
  /** Armoury items in crates. */
  items?: Partial<Record<ItemId, number>>;
  /** Where the crates lie in the hold, as the player put them: a place a piece, matched to the
   *  pieces of its item in order (sim/base/load.ts, packHold). Pieces without one fill the gaps. */
  laid?: HoldSpot[];
  /** Phones and laptops seized at a den, for DOMEX. */
  devices?: Devices[];
}

/** Items on their way by courier (only what may travel that way: data/equipment.ts), or a dark-web order. */
interface Shipment {
  id: string;
  toBaseId: string;
  arriveAt: number;
  items: Partial<Record<ItemId, number>>;
  /** Aircraft bought on the dark web, flown in to the base's free hangars. */
  aircraft?: Partial<Record<AircraftKind, number>>;
  /** Bought on the dark web (sim/economy/market.ts), not sent from one of our bases. */
  darkWeb?: boolean;
}

export type OperationKind = "feeding" | "recruitment" | "infiltration";
export type LeadKind =
  "capture" | "source" | "double" | "surveillance" | "recovery" | "rescue" | "feeding";

/** Something a bloodline is doing somewhere. Seen only through SIGINT leads. */
export interface Operation {
  id: string;
  bloodline: string;
  kind: OperationKind;
  regionId: string;
  pos: LatLon;
  city: string;
  startedAt: number;
  endsAt: number;
  leadId: string | null;
  /** A team dealt with its lead (well or badly): it no longer counts as ignored. */
  handled?: boolean;
  /** The site in the house's network whose people run it (sim/intel/networks.ts). */
  siteId?: string;
  /** A feeding: the night it starts (sim/intel/operations.ts, raiseAlarm). Unset on older saves' feedings. */
  strikesAt?: number;
  /** Its alarm came where no aircraft of ours could reach it in time: not ignored, only lost. */
  beyond?: boolean;
}

/** The discipline a lead or a piece of evidence came by (docs/design/intelligence.md). */
export type Discipline = "osint" | "humint" | "sigint";
/** How a lead reached us: by a discipline the section works (sim/intel/intel.ts), or a volunteer who came
 *  forward (HUMINT, but a channel of its own: likelier real, likelier a trap). */
/** How a lead came: a discipline, a volunteer, or (in open war) the news, where everyone saw it. */
export type LeadVia = Discipline | "volunteer" | "news";

/** One piece of evidence on a case: for or against, and how much it says (its likelihood ratio). */
export interface Evidence {
  at: number;
  disc: Discipline;
  /** Points toward the case being real (true) or noise (false). */
  supports: boolean;
  /** P(this evidence | real) / P(this evidence | noise). */
  lr: number;
  text: string;
}

/** What one or more leads are about: real activity or noise. The confidence shown is the honest
 *  posterior: the prior is the share of real leads where it came from, and each piece of evidence
 *  moves it by its likelihood ratio (sim/intel/intel.ts). */
export interface IntelCase {
  id: string;
  /** The truth, hidden from the player. */
  real: boolean;
  /** P(real) when the first lead turned up. */
  prior: number;
  evidence: Evidence[];
}

/** A lead: one thread of an operation the player can pull on, or of nothing at all. */
export interface Lead {
  id: string;
  /** The operation behind it; "" for a lead that is only noise. */
  opId: string;
  /** The case it belongs to (sim/intel/intel.ts). */
  caseId: string;
  /** What it really is. A double agent is shown to the player as a source. */
  kind: LeadKind;
  regionId: string;
  pos: LatLon;
  city: string;
  appearedAt: number;
  expiresAt: number;
  /** A feeding alarm: when the feeding starts (it goes cold `FEEDING_LATE` hours after). */
  alarm?: number;
  /** 0..1: how good the intel is. Better intel, better odds and warnings. */
  intel: number;
  title: string;
  text: string;
  /** The team sent to it, if any. */
  missionId?: string | null;
  /** How it reached us. */
  via: LeadVia;
  /** Sources (and doubles posing as one): who they are, and what they could be for us as an asset. */
  who?: string;
  asset?: AssetKind;
  /** Set when the lead's story fixed the source's sex (the nurse, the detective). */
  whoFemale?: boolean;
  /** A double we caught, and a meeting we turn on them: the one source lead a team goes to (sim/intel/sources.ts). */
  trap?: true;
  /** A rescue: who is held, and where, as the lead tells it (the battle follows it). */
  held?: Held;
}

/** Where a rescue's prisoner is held, when the lead says. */
export type HeldPlace = "basement" | "apartments" | "hospital" | "store";
/** A rescue's prisoner: their sex, and the place if the lead names one. */
export interface Held {
  female: boolean;
  place?: HeldPlace;
}

/** A haven is a skirmish size only: in the campaign the elder's haven is the lair. */
export type SiteKind = "nest" | "den" | "haven" | "lair";

/** One site of a house's network (sim/intel/networks.ts). It exists whether we know of it or not. */
export interface NetSite {
  id: string;
  kind: Exclude<SiteKind, "haven">;
  /** The den over a nest, the lair over a den; null for the lair. */
  parentId: string | null;
  regionId: string;
  city: string;
  pos: LatLon;
  /** On the map as a strike target (a Site with this netId). */
  known: boolean;
  /** Burned out by our team. */
  raided: boolean;
}

/** A house's network and how far up it we have climbed. */
export interface HouseNetwork {
  sites: NetSite[];
  /** Den clues found and not yet spent: every CLUES_PER_DEN reveal a den. */
  clues: number;
  /** Raids, snatches and questionings that taught us something: each opens a page of the chronicle. */
  pages: number;
  /** Dens whose captive or devices told us of the lair (LAIR_INTEL of them pinpoint it). */
  lairIntel: string[];
  /** Once its lair is found: the house may assault one of our bases from this time. */
  nextAssaultAt: number | null;
}

/** Where a targeting task looks: a house's homelands, or one region. */
export type TargetScope = { kind: "house" | "region"; id: string };

/** One job in the section's queue (sim/intel/section.ts). `points` is the work toward its next result. */
export type SectionTask =
  /** Targeting: look for signs of activity in a scope; turns up leads. Open-ended. */
  | { id: string; kind: "target"; scope: TargetScope; points: number }
  /** A source requirement: candidates of a kind in a region; done after enough are found. */
  | {
      id: string;
      kind: "source";
      asset: AssetKind;
      regionId: string;
      found: number;
      points: number;
    }
  /** A specialist search: candidates of a role strong in one aptitude, found in records (OSINT). */
  | {
      id: string;
      kind: "talent";
      role: Role;
      aptitude: Aptitude;
      found: number;
      points: number;
    }
  /** Investigating a lead: evidence for or against its case; done when nothing more can be learned. */
  | { id: string; kind: "lead"; leadId: string; points: number };
export type SectionTaskKind = SectionTask["kind"];

/** What the Order's analysts are doing: a queue of tasks, top first. The whole section works the top
 *  task it can; a task with nothing to work on passes the effort down. */
interface IntelSection {
  tasks: SectionTask[];
}

/** Where the war stands with one bloodline. */
interface BloodlineState {
  /** The lair's site id, once we have climbed to it. */
  lairId: string | null;
  /** When its lair fell and the bloodline was destroyed. */
  destroyedAt: number | null;
  /** Its strain of the virus, rolled at campaign start (data/strains.ts). */
  strain: Strain;
  /** How well it eats, 0–100 (sim/campaign/feeding.ts): starving, it fields ferals. */
  feeding?: number;
  /** What battles have made us suspect: a weakness seen at work, or silver that burns or barely marks. */
  suspected?: Suspicion[];
}

/** A weakness, or silver, noticed in battle. */
export type Suspicion = WeaknessId | "silver";

/** A vampire site revealed by a lead: something to strike before it moves. */
export interface Site {
  id: string;
  /** The network site it is. */
  netId: string;
  bloodline: string;
  kind: SiteKind;
  regionId: string;
  city: string;
  pos: LatLon;
  revealedAt: number;
  /** Disinformation has drawn it into a trap: a strike on it has better odds. */
  trapped?: boolean;
  /**
   * They moved on while a team was on its way (or the site lapsed under it):
   * kept on the map for that team, which finds the place empty (a dud).
   */
  moved?: boolean;
  /** A site placed by the story (sim/campaign/story.ts), which reacts when it lapses. */
  story?: string;
  /** The bloodline abandons the site at this time. */
  expiresAt: number;
  thralls: number;
  vampires: number;
  missionId: string | null;
}

export interface DecisionOption {
  id: string;
  label: string;
  detail: string;
  /** The analysts' read of the odds, if they have one. */
  odds: "good" | "fair" | "poor" | null;
  /** Why it can't be done now (a break-in by day). */
  closed?: string;
}

/** The choice a team faces on arrival. */
export interface Decision {
  situation: string;
  /** Something the team noticed (a double agent's tell, or a false alarm). */
  warning: string | null;
  options: DecisionOption[];
}

/** A target our aircraft have landed at: the team aboard picks who goes in, and when. */
export interface Mission {
  id: string;
  target: { kind: "lead" | "site"; id: string };
  /** Our aircraft on the ground there. */
  craftIds: string[];
  /** The strike package: who goes in, chosen from those aboard when it begins (empty until then). */
  agentIds: string[];
  kit: KitId;
  /** Snapshot of the target, for when it is gone. */
  title: string;
  city: string;
  regionId: string;
  pos: LatLon;
  bloodline: string;
  /** The lead's true kind (null for a strike on a site). */
  leadKind: LeadKind | null;
  /** Sent to turn a caught double's trap on them (no recruiting on offer). */
  trap?: true;
  intel: number;
  /** When the first aircraft landed. */
  arrivedAt: number;
  decision: Decision | null;
  /** Chosen option, while on-site work (a stakeout, waiting for daylight) runs. */
  option: string | null;
  workUntil: number;
  /** A source lead: who the source is, and the asset they could become. */
  who?: string;
  asset?: AssetKind;
  whoFemale?: boolean;
  /** A fight the team is about to have, waiting for the player: command it, or let it resolve (sim/missions/missions.ts). */
  battle?: PendingBattle;
  /** On the ground and not yet begun: the player chose to hold. */
  waiting?: boolean;
  /** After the fight: the haul is aboard and the player may move it between aircraft. */
  haul?: boolean;
  /** The site had moved on when the team landed: its plays are the dud's (search it, or go). */
  dud?: boolean;
}

/** A mission's fight, held until the player takes command or auto-resolves it. */
interface PendingBattle {
  /** The play that led to it, replayed once the fight is settled. */
  optionId: string;
  /** The random state when the play began, so the replay takes the same path to the fight. */
  rng: number;
  thralls: number;
  vampires: number;
  /** The auto-combat's edge (surprise, daylight, a trap). */
  advantage: number;
  /** Strikes on a site (a nest, a den...), or a fight that blew up on a lead. */
  site: SiteKind | null;
  /** A rescue: the prisoner is on the map. */
  hostage?: boolean;
  /** A rescue: who is held and where, from the lead. */
  held?: Held;
  /** A dud: the hideout they left, to search (docs/design/levels.md). */
  dud?: boolean;
  /** An escape (evading capture): the team ambushed at the meeting, fighting its way out. */
  escape?: boolean;
  /** A horde (a feeding): the team holds a town against waves. */
  horde?: boolean;
  /**
   * The battle under way, when the player took command (saved after every
   * action, tactical/save.ts): loading the save goes straight back into it.
   */
  live?: { title: string; battle: PackedBattle };
}

/** A defence waiting for the player: a house's assault on a base, or the fall of Padova. */
export interface PendingDefence {
  /** A raid: a smaller strike on a base a house knows of without its lair found (fronts.ts). */
  kind: "assault" | "raid" | "fall";
  baseId: string;
  bloodline: string;
  /** The random state when it began, so settling it takes the same path. */
  rng: number;
  /** The fall: the Perfecti Sample is in the laboratory, to be carried out. */
  sample?: true;
  /** The battle under way, when the player took command (as a mission's). */
  live?: { title: string; battle: PackedBattle };
}

/** The Order's dead, remembered. */
/** A thrall or vampire held in a containment cell. */
export interface Captive {
  id: string;
  kind: "thrall" | "vampire";
  bloodline: string;
  takenAt: number;
  /** Where they were taken. */
  city: string;
  regionId?: string;
  /** The network site they were taken from (a den's vampire knows where the lair is). */
  siteId?: string;
  /** A detainee's file (sim/intel/interrogation.ts): broken (it has told what it knows), then for a
   *  thrall, flipped (ours, ready to go back to its house). Unset: held, not yet broken. */
  stage?: "broken" | "flipped";
  /** Sessions sat with it, and when the file was opened. */
  sessions?: number;
}

/** Phones and laptops seized at a den (sim/intel/exploit.ts): an operator's DOMEX gets what they hold. */
export interface Devices {
  id: string;
  bloodline: string;
  /** The den they came from. */
  siteId: string;
  city: string;
  takenAt: number;
}

/**
 * An operator at work on what a den gave up (sim/intel/exploit.ts): a captive
 * vampire interrogated, or seized devices exploited (DOMEX).
 */
export interface Exploit {
  id: string;
  kind: "interrogation" | "domex";
  agentId: string;
  baseId: string;
  /** The captive or the devices. */
  materialId: string;
  bloodline: string;
  /** The den it came from. */
  siteId: string;
  startedAt: number;
  doneAt: number;
}

/** Operators sitting with a detainee at the base where it's held (sim/intel/interrogation.ts): to
 *  break it, or (a broken thrall, an exceptional interrogator) to flip it. */
export interface Interrogation {
  id: string;
  purpose: "break" | "flip";
  captiveId: string;
  baseId: string;
  agentIds: string[];
  startedAt: number;
  doneAt: number;
}

/** A research project or engineering job under way at one base, worked by
 *  the staff assigned to it there. */
export interface ActiveProject {
  /** This run's id ("proj-12"). */
  id: string;
  /** Which project (data/research.ts). */
  projectId: string;
  baseId: string;
  /** Staff-days done so far. */
  progress: number;
  startedAt: number;
  /** Interrogations: the captive being questioned. */
  captiveId?: string;
  /** Engineering: no money for today's materials, so no work (noted once in the log). */
  short?: boolean;
  /** An engineering job finished but waiting: no room in the base's storage. */
  full?: boolean;
  /** Engineering made in quantity: units still to make, this one included (absent: 1). */
  count?: number;
}

interface ProjectTrack {
  /** Completed projects (repeatable ones aren't listed). */
  done: string[];
}

/** Someone the Order lost, for the memorial (Personnel, Memorial). Older entries have only the first four. */
export interface Fallen {
  name: string;
  female: boolean;
  died: number;
  where: string;
  /** Operator unless said. */
  role?: Role;
  /** Killed (in action, or in an attack on a base), lost with a base that fell or was raided, or
   *  taken (a handler who walked into a trap and was never seen again). */
  how?: "killed" | "lost" | "missing";
  /** An operator's rank (data/ranks.ts) and record. */
  rank?: number;
  missions?: number;
  kills?: number;
  joined?: number;
}

/** A place something happened, for offers that follow an incident. */
export interface Place {
  regionId: string;
  city: string;
  pos: LatLon;
}

/**
 * An off-screen operation to restore secrecy: offered, then (if accepted)
 * running for a few days with money and sometimes agents committed.
 */
export interface CoverUp extends Place {
  id: string;
  template: string;
  title: string;
  text: string;
  offeredAt: number;
  /** The offer lapses at this time if not taken. */
  expiresAt: number;
  cost: number;
  days: number;
  /** Agents it needs (0 = money and contacts only). */
  agents: number;
  /** Judged events (sim/intel/judged.ts): how hard it is and the stat weights it rolls (the heaviest gets the
   *  experience: primaryStat). A money-only cover-up is routine, on tradecraft. */
  tier: Tier;
  weights: Partial<Record<OperatorAptitude, number>>;
  /** Which reading of the situation (judged templates only). */
  variant?: number;
  /** Secrecy restored on success. */
  gain: number;
  /** Set once accepted. */
  agentIds: string[];
  startedAt: number;
  doneAt: number;
  /** What kind of covert action this is. See sim/intel/humint.ts. */
  kind: CovertKind;
  /** Asset calls and disinformation: the asset it runs through. */
  assetId?: string;
  /** Disinformation: the bloodline it's aimed at. */
  bloodline?: string;
  /** Asset calls and disinformation: what success brings. */
  effect?: CovertEffect;
  /** Looking for a source: the known site whose periphery we search. */
  siteId?: string;
}

/** Cover-ups; agents' calls and disinformation; meetings with a source and looking for one (sim/intel/sources.ts). */
export type CovertKind = "coverup" | "call" | "disinfo" | "meeting" | "spot";
/** How a covert job came out: a cover-up succeeds, fails or backfires; an asset job can leave the asset shaken, or blow the network. */
export type CovertResult = "success" | "fail" | "backfire" | "shaken" | "catastrophe";
export type CovertEffect =
  "steady" | "lead" | "intel" | "cheaper" | "false-trail" | "counter-story" | "bait";

/** The Order's own media campaign in a region: 1 quiet, 2 sustained, 3 saturation. */
export type MediaLevel = 1 | 2 | 3;

/** The kind the player sees. */
export const shownLeadKind = (l: Lead): LeadKind => (l.kind === "double" ? "source" : l.kind);

export type EventKind =
  | "info"
  | "lead"
  | "construction"
  | "monthly"
  | "eviction-warning"
  | "evicted"
  | "open-war"
  | "game-over"
  | "arrival"
  | "battle"
  | "debrief"
  | "haul"
  | "site"
  | "coverup"
  | "coverup-result"
  | "vampire"
  | "research"
  | "debt"
  | "sigil"
  | "story"
  | "defence"
  | "patron";

/** A message that pauses the clock until the player dismisses it. */
/** A dispatch picture: how a lead came in, or how a team reached the target. */
export type SceneId =
  | "sigint"
  | "osint"
  | "humint"
  | "newscast"
  | "freefall"
  | "rooftop"
  | "passport"
  | "lab"
  | "workshop";

interface GameEvent {
  id: number;
  kind: EventKind;
  /** Overrides the heading for its kind ("Volunteer" for a lead that came from a person). */
  heading?: string;
  /** Who it comes from, shown with their portrait: "cardinal", an advisor ("science", "engineering")
   *  or a bloodline id for its elder (data/people.ts). */
  speaker?: string;
  /** A picture shown in place of the speaker's portrait: how a lead came in, or how a team got in (data/people.ts SCENES). */
  scene?: SceneId;
  title: string;
  body: string;
  time: number;
  regionId?: string;
  pos?: LatLon;
  /** The lead, installation, site or mission this event is about, if any. */
  refId?: string;
  /** Debriefs: names of the dead and wounded. */
  casualties?: { dead: string[]; wounded: string[] };
  /** Debriefs: what changed (support, secrecy, intel), one line. */
  effects?: string;
  /** Debriefs and cover-up results: who got better at what ("Br. Marco Rossi: Tradecraft +2"). */
  improved?: string[];
}

export interface LogEntry {
  time: number;
  text: string;
  tone: "good" | "bad" | "neutral";
}

/** One cause of secrecy moving this month; repeats add up (sim/economy/ledger.ts). */
export interface SecrecyEntry {
  reason: string;
  delta: number;
  count: number;
  /** The latest time it happened. */
  time: number;
  regionId?: string;
}

/** A month's books: where things stood when it opened, and what moved secrecy. */
export interface MonthLedger {
  month: number;
  secrecyStart: number;
  /** Per region, at the month's start. */
  support: Record<string, number>;
  /** Per region, the monthly contribution at the month's start. */
  contribution: Record<string, number>;
  secrecy: SecrecyEntry[];
  /** Once closed: secrecy, support and what each region paid at month end. */
  secrecyEnd?: number;
  supportEnd?: Record<string, number>;
  paid?: Record<string, number>;
}

interface MonthlyReport {
  month: string;
  stipend: number;
  regional: number;
  running: number;
  upkeep: number;
  /** Crew and maintenance for every aircraft. */
  aircraft: number;
  /** Scientists' and engineers' salaries. */
  staff: number;
  /** Rooms' flat upkeep: containment's guards, food and medical; the BSL-4 suite, the chapel, the academies */
  rooms?: number;
  /** HUMINT assets' fees. */
  humint?: number;
  /** Dark web sales. */
  market?: number;
  /** Royalties on research we released (sim/economy/market.ts). */
  royalties?: number;
  /** Regions that changed their pledge at this review: $/month gained or lost. */
  pledges?: { regionId: string; delta: number }[];
  media: number;
  balance: number;
  supportChange: number;
  /** Regions that would evict us, at month end. */
  hostile?: number;
}

export interface GameState {
  version: number;
  seed: number;
  rng: number;
  difficulty: DifficultyId;
  /** Brutal: no saving in battle; operators and staff grow BRUTAL_GROWTH times as fast (sim/people/aptitudes.ts). */
  brutal?: boolean;
  startTime: number;
  time: number;
  funds: number;
  /** 0..100. Reaching 0 starts open war, which is permanent. */
  secrecy: number;
  openWar: boolean;
  regions: Record<string, RegionState>;
  installations: Installation[];
  agents: Agent[];
  /** Scientists, engineers and analysts, one record each (sim/people/personnel.ts). */
  staff: StaffMember[];
  /** The intelligence section: what it is finding and fixing (sim/intel/intel.ts). */
  section: IntelSection;
  /** Cases behind the leads, true or false (sim/intel/intel.ts). */
  cases: IntelCase[];
  /** Courier shipments between bases (sim/base/transfers.ts). */
  shipments?: Shipment[];
  /** This month's candidates, for every role (sim/people/personnel.ts). */
  candidates: Candidate[];
  aircraft: Aircraft[];
  operations: Operation[];
  leads: Lead[];
  missions: Mission[];
  /**
   * One of our bases under attack, waiting for the player (docs/design/levels.md,
   * Defence): command it on the battlescape, or leave it to the defenders.
   */
  defence?: PendingDefence;
  sites: Site[];
  /** Each house's network: lair, dens, nests, and the clues we hold (sim/intel/networks.ts). */
  networks: Record<string, HouseNetwork>;
  bloodlines: Record<string, BloodlineState>;
  /** The enemy's ranks as the team has met them in battle (tactical/adversary.ts; the Archive's Adversary). */
  adversary: Adversary;
  /** Bases a house may strike for a while, lair found or not: a flight traced, one of ours made to
   *  talk (sim/campaign/fronts.ts). */
  exposures?: { bloodline: string; baseId: string; until: number }[];
  /** HUMINT: people recruited in regions, each doing one job for a fee (sim/intel/humint.ts). */
  assets: Asset[];
  /** Where the campaign's story stands: the act, the fall, the hostage rules (sim/campaign/story.ts). */
  story: StoryState;
  /** The dark web: stock, demand, artifacts, research sold (sim/economy/market.ts). */
  market: MarketState;
  fallen: Fallen[];
  /** Cover-up offers and the ones under way. */
  coverUps: CoverUp[];
  /** Operators interrogating captive vampires or exploiting seized devices (sim/intel/exploit.ts). */
  exploits: Exploit[];
  /** Operators interrogating detainees (sim/intel/interrogation.ts). */
  interrogations: Interrogation[];
  /** Recent noise (secrecy lost lately, decaying): makes cover-up offers likelier. */
  heat: number;
  /** Where the last loud thing happened. */
  lastIncident: Place | null;
  /** Running media campaigns by region. */
  media: Record<string, MediaLevel>;
  /** Spent on media campaigns so far this month (charged daily). */
  mediaSpent: number;
  research: ProjectTrack;
  engineering: ProjectTrack;
  /** Everything under way in the labs and workshops. */
  projects: ActiveProject[];
  /** Month ends in a row with funds below zero (three dissolves the Order). */
  debtMonths: number;
  /** The Holy See has warned about hostile regions (reset when things improve). */
  hostileWarned: boolean;
  /** When each bloodline launches its next operation. */
  nextOperation: Record<string, number>;
  events: GameEvent[];
  log: LogEntry[];
  nextId: number;
  monthIndex: number;
  /** Average support at the start of the month, for the report. */
  monthStartSupport: number;
  lastReport: MonthlyReport | null;
  /** This month's books and last month's (sim/economy/ledger.ts). */
  ledger: { current: MonthLedger; previous: MonthLedger | null };
  gameOver: string | null;
}

export const isReady = (s: GameState, i: Installation) => i.readyAt <= s.time;

/** The houses destroyed (Agnes's aside: hers is the endgame, not a step up in the war). */
export const housesFallen = (s: GameState) =>
  Object.entries(s.bloodlines).filter(([id, x]) => id !== AGNES && x.destroyedAt !== null).length;

export function post(s: GameState, e: Omit<GameEvent, "id" | "time">) {
  s.events.push({ ...e, id: s.nextId++, time: s.time });
  if (e.kind !== "debrief" && e.kind !== "coverup-result")
    addLog(
      s,
      `${e.title}`,
      e.kind === "evicted" || e.kind === "game-over" || e.kind === "eviction-warning"
        ? "bad"
        : "neutral",
    );
}

export function addLog(s: GameState, text: string, tone: LogEntry["tone"] = "neutral") {
  s.log.push({ time: s.time, text, tone });
  if (s.log.length > 300) s.log.splice(0, s.log.length - 300);
}

export const supportLevel = (support: number) => Math.round(support);

export function averageSupport(s: GameState): number {
  const v = Object.values(s.regions);
  return v.length ? v.reduce((a, r) => a + r.support, 0) / v.length : 0;
}

const byId = <T extends { id: string }>(
  list: readonly T[],
  id: string | null | undefined,
): T | undefined => list.find((x) => x.id === id);
export const installationById = (s: GameState, id: string | null | undefined) =>
  byId(s.installations, id);
export const craftById = (s: GameState, id: string | null | undefined) => byId(s.aircraft, id);
export const missionById = (s: GameState, id: string | null | undefined) => byId(s.missions, id);
export const leadById = (s: GameState, id: string | null | undefined) => byId(s.leads, id);
export const siteById = (s: GameState, id: string | null | undefined) => byId(s.sites, id);
export const agentById = (s: GameState, id: string | null | undefined) => byId(s.agents, id);
/** A base, if it stands and is ready. */
export const readyBase = (s: GameState, id: string | null | undefined) =>
  s.installations.find((i) => i.id === id && i.kind === "base" && i.readyAt <= s.time);
export const basesOf = (s: GameState) => s.installations.filter((i) => i.kind === "base");

/** "Br. Marco Rossi", "Sr. Anna Weber". */
export const agentName = (a: { female: boolean; name: string }) =>
  `${a.female ? "Sr." : "Br."} ${a.name}`;
export const isWounded = (s: GameState, a: Agent) => a.woundedUntil > s.time;

/** Away from base: aboard an aircraft away from its hangar, on a covert job under way, or in transit. */
export function isDeployed(s: GameState, a: Agent): boolean {
  return (
    a.arriveAt !== undefined ||
    s.aircraft.some((c) => c.aboard.includes(a.id) && awayFrom(s, c, a.baseId)) ||
    s.missions.some((m) => m.agentIds.includes(a.id)) ||
    s.coverUps.some((c) => c.agentIds.includes(a.id)) ||
    s.exploits.some((x) => x.agentId === a.id) ||
    s.interrogations.some((x) => x.agentIds.includes(a.id))
  );
}

/** Away from its hangar: in the air, or on the ground anywhere but its own base. */
export function isCraftDeployed(_s: GameState, c: Aircraft): boolean {
  return !!c.flight || c.at?.kind !== "base" || c.at.id !== c.baseId;
}

/** An aircraft someone is aboard is away from their base: not in a hangar there. */
const awayFrom = (s: GameState, c: Aircraft, baseId: string) =>
  isCraftDeployed(s, c) || c.baseId !== baseId;

/** Staff not at work: on their way somewhere, or aboard an aircraft that isn't in their base's
 *  hangar (flying, or waiting at an airfield for a bed). */
export const staffAway = (s: GameState, p: StaffMember) =>
  p.arriveAt !== undefined ||
  s.aircraft.some((c) => c.aboard.includes(p.id) && awayFrom(s, c, p.baseId));

/** Strikes someone off into the memorial (they are removed from the lists by the caller). */
export function remember(
  s: GameState,
  p: Agent | StaffMember,
  where: string,
  how: NonNullable<Fallen["how"]> = "killed",
) {
  const f: Fallen = { name: p.name, female: p.female, died: s.time, where, role: p.role, how };
  f.joined = p.joinedAt;
  if (p.role === "operator") {
    f.rank = rankOf(p).index;
    f.missions = p.missions;
    f.kills = p.kills;
  }
  s.fallen.push(f);
}

/** Raises an operator's aptitude by up to `gain` (to the cap); returns what it actually rose. */
export function train(a: Agent, apt: OperatorAptitude, gain: number): number {
  const before = a.aptitudes[apt];
  a.aptitudes[apt] = Math.min(APTITUDE_CAP, before + gain);
  return a.aptitudes[apt] - before;
}

/** "Br. Marco Rossi: Tradecraft +2, Insight +1" for a debrief (with "now a Knight" when that
 *  earned a rank), or null if nothing rose. Call after the gains are applied. */
export function improvementLine(
  a: Agent,
  gains: Partial<Record<OperatorAptitude, number>>,
): string | null {
  const risen = Object.entries(gains).filter(([, g]) => g && g > 0) as [string, number][];
  const parts = risen.map(
    ([id, g]) => `${APTITUDES.operator.find((x) => x.id === id)!.name} +${g}`,
  );
  if (!parts.length) return null;
  const now = gainSince(a.aptitudes, a.enlisted);
  const before = rankFor(now - risen.reduce((t, [, g]) => t + g, 0));
  const after = rankFor(now);
  const promoted = after.index > before.index ? `; now ${article(rankName(after, a.female))}` : "";
  return `${agentName(a)}: ${parts.join(", ")}${promoted}`;
}

const article = (name: string) => `${/^[AEIOU]/.test(name) ? "an" : "a"} ${name}`;
