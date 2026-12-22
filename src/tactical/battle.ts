// A battle (docs/design/tactical.md): units on a map, time units (TU) a turn,
// the player's side then the enemy's. An agent's TU come from Combat; a step
// costs TU, and so does every action: each weapon its own flat fee (a snap
// shot, an aimed shot, a blow), a fixed few for the rest. Every command returns the events it caused
// (moves, shots, deaths) for the view to play back; the state is already
// final when it returns.
//
// Vampires are not soldiers with more HP: bullets and blades only put them
// into torpor, from which they rise in a couple of turns unless an agent
// finishes them (the haemolytic agent: their blood turns to gel) or fire or the sun reaches
// them. Some dominate: their will against an agent's Faith. They climb, and
// see in the dark. Every operative starts concealed, until the enemy sees or hears it.
//
// This file holds the battle's state, its types and constants, time units and
// the queries everything else asks (who sees whom, the odds of a shot). The
// rest is beside it: setup.ts, movement.ts, harm.ts, doors.ts, commands.ts,
// inventory.ts and turns.ts.
import type { LoadoutId } from "./loadouts";
import { rng, type Rng } from "../sim/core/rng";
import type { DifficultyId } from "../data/difficulty";
import type { Waves } from "./waves";
import type { ThreatState } from "./threat";
import type { StaffRole } from "./defence";
import { idx, indoors, isLit, walkable, type BattleMap, type Pt3 } from "./map/map";
import {
  adjacent,
  canSee,
  coverAgainst,
  distance,
  FLANK_CRIT,
  sightPoint,
  DARK_SIGHT,
  nightSight,
  SIGHT,
  VAMPIRE_SIGHT,
  weaponReach,
  WEAPONS,
  type Crossing,
  type ShotOdds,
  type WeaponId,
} from "./rules";
import { estimate, spread, type Hole, type M3, type RayEnd, type ShotMode } from "./ballistics";
import { traitsOf, type BloodlineTraits } from "./traits";
import type { Band, WeaknessId } from "../data/strains";
import { ITEMS, profileOf } from "../data/equipment";
import type { AmmoId, DamageClass } from "../data/ammo";
import type { Suspicion } from "../sim/core/state";
import { spot, tested, type Adversary } from "./adversary";
import { type ItemId } from "../data/equipment";
import { allItems, CONTAINERS, type Gear } from "../sim/people/inventory";

type UnitKind = "agent" | "thrall" | "vampire" | "civilian" | "hostage" | "staff" | "drone";
export type Side = "agent" | "enemy" | "neutral";

export interface Unit extends Pt3 {
  id: string;
  kind: UnitKind;
  side: Side;
  name: string;
  /** Agents and staff: a woman (the figure drawn; a sister's title). */
  female?: boolean;
  /** Staff: their work (the figure drawn, the room they start in). */
  role?: StaffRole;
  /** Campaign agents: their rank (data/ranks.ts), shown on their card. */
  rank?: number;
  hp: number;
  maxHp: number;
  aim: number;
  /** Agents: nerve against domination. */
  faith: number;
  /** Agents: quieter footsteps (sound.ts). */
  tradecraft: number;
  /** Agents: a sharper eye for a weak spot (crits). */
  insight: number;
  /** Vampires: the force of their domination (0: they can't). */
  will: number;
  /** Time units a turn (agents: 40 + Combat / 2). */
  maxTu: number;
  /** Taken off every hit (not fire). */
  armour: number;
  /** The weapon in hand (from `gear.weapon`; a knife or claws without one). */
  weapon: WeaponId;
  /** Rounds in the weapon in hand. */
  ammo: number;
  /** What the unit wears and carries (sim/people/inventory.ts); thralls carry their gun. */
  gear: Gear;
  /** Agents: the fire mode chosen for the weapon in hand. */
  mode: ShotMode;
  /** Time units left this turn. */
  tu: number;
  /** Holding TU for reaction fire (agents: set when the turn ends with TU and rounds left). */
  overwatch: boolean;
  /** Agents: the enemy knows nothing of it (everyone starts so); found when one sees it or hears what it does. */
  concealed?: boolean;
  /** Agents, found: the pods that know of it, and the turn one last saw or heard it (hidden again: movement.ts rehide). */
  knownBy?: number[];
  seenTurn?: number;
  /** Agents, found: where the enemy last saw or heard it (where it hunts). */
  seenAt?: Pt3;
  /** Agents and thralls: crouched (C). A smaller target that aims better (ballistics.ts), and steps
   *  quietly and slower (movement.ts); an agent so is noticed only in an enemy's cone. */
  crouched: boolean;
  alive: boolean;
  evacuated: boolean;
  /** Vampires: turns until it rises from torpor (0: up and about). */
  torpor: number;
  /** Agents: under a vampire's will; loses its next turn. */
  dominated: boolean;
  /** Vampires: has tried domination this battle. */
  dominatedOnce: boolean;
  /** The elder: the turn it last tried (it tries again ELDER_WILL_EVERY turns on). */
  willTurn?: number;
  /** An enemy patrol drone (drones.ts patrolRoute): the loop it flies, and the waypoint it's making for. */
  route?: Pt3[];
  leg?: number;
  /** Jade Court: can't be seen beyond a few tiles until it strikes. */
  hidden: boolean;
  /** Vampires: taken in torpor, bound and carried off the map (a captive). */
  captured: boolean;
  /** A lair's eldest. */
  elder: boolean;
  /** Vampires: burned to ash (fire, sun, UV): nothing left to sample. */
  burnt?: boolean;
  /** Vampires: a tissue sample has been taken from it. */
  sampled?: boolean;
  /** The rounds in the gun in hand (data/ammo.ts): what `ammo` counts. */
  loaded?: AmmoId;
  /** The type last loaded: what a dry gun reloads with, if there's any left. */
  lastLoaded?: AmmoId;
  /** Vampires in torpor: fire harm taken (ash at TORPOR_BURN). */
  charred?: number;
  /** Turns it loses whole (none sets it now; an older save's flashbang). */
  stunned?: number;
  /** TU its next turn starts short (a flashbang). */
  dazed?: number;
  /** Blinded (UV gear's glare, humans): ends of its side's turn left; it sees only next to it. */
  blind?: number;
  /** Enemies: where it last heard one of the team, and when; `loud`: gunfire or a blast (movement.ts sound). */
  heard?: Pt3 & { turn: number; loud?: boolean };
  /** Share of its next turn's TU lost (a haemolytic hit, a vampire sedative it fought off). */
  slowed?: number;
  /** A thrall put to sleep by a sedative: out of the fight for good, to be taken alive. */
  sedated?: boolean;
  /** Vampires: dropped by a haemolytic or coated hit: dies when its torpor ends instead of rising. */
  doomed?: boolean;
  /** Vampires: hit by a silencer of its own: no armour, no healing, and once down it never rises. */
  silenced?: boolean;
  /** Vampires: feral (a starving house's): melee, quicker, no domination. */
  feral?: boolean;
  /** Vampires: turns it stays feral after a chelation bolt. */
  feralTurns?: number;
  /** Haem serum: health back at the start of each of its next turns. */
  regen?: { per: number; turns: number };
  /** Agnes herself, at Montségur: she heals and rises at once until a Montségur silencer finds her. */
  agnes?: boolean;
  /** Agents: down at 0 HP, turns left before bleeding out (0: not bleeding). */
  bleeding: number;
  /** Thralls and familiars cut by a broadhead bolt: its turns left before it bleeds to death, on its
   *  feet meanwhile (an IFAK stops it). */
  haemorrhage?: number;
  /** Agents: down, but stabilized: out of the fight, and will live if the team wins or carries on. */
  stable: boolean;
  /** Agents: carrying a crate of what the bloodline kept (loot). */
  carrying: boolean;
  /** Enemies: has it noticed the team? */
  alerted: boolean;
  /** Enemies: its rank (TIERS): how it fights, sees and what it carries. */
  tier?: Tier;
  /** Enemies: a place to go and look (a sound, a comrade fallen, where an agent was), and when. */
  suspect?: Pt3 & { turn: number };
  /** Enemies: where the house has called it (ai.ts rollCall): the muster point, or where a pod fell. */
  rally?: Pt3;
  /** Enemies, alerted: the last turn anything kept it so (seen, heard, a comrade hit); alert fades after CALM_AFTER. */
  alertTurn?: number;
  /** A rescue's guard: the tile it never strays more than a step from (beside the prisoner). */
  post?: Pt3;
  /** Came in with a wave (waves.ts): it hunts the team, and never stands down. */
  wave?: boolean;
  /** A civilian in a feeding (the horde), our staff in a defence: the enemy goes for them too. */
  prey?: boolean;
  /** A defence: a captive in our containment, unarmed, no part of the fight; it can't be taken out. */
  held?: boolean;
  /** Enemies that start together and wake together. */
  pod: number;
  /** Radians; 0 faces +x (toward +x tiles). What it sees is a cone round this (sensesOf). */
  facing: number;
  /** A drone (drones.ts): which, who launched it, and an FPV's last turn (it goes off at that turn's end). */
  drone?: DroneKind;
  pilot?: string;
  fuse?: number;
}

/** The drones an operative launches (docs/design/tactical.md, Drones). */
export type DroneKind = "recon" | "fpv";

export type BattleResult = "won" | "lost" | "aborted";

/** A unit a shot hit: the damage it took (after armour), and whether it was a critical. */
export interface ShotHit {
  unit: string;
  damage: number;
  crit: boolean;
}

export type BattleEvent =
  /** `path`: the points walked through, in straight legs (the view rounds the corners). */
  /** `group`: moves made together (a pod's, moveTogether), played at once up to the next act.
   *  `crouched`: walked crouched (played with the sneak clip). */
  | { kind: "move"; unit: string; path: Pt3[]; seen: boolean; group?: number; crouched?: boolean }
  /**
   * A shot (or a blow): fired from `from` at `aim` (metres), each round's
   * flight ending at one of `rays`; what it hit, and the damage done. `target`:
   * the unit aimed at (none for a shot forced at a spot). `burst`: one
   * round of a burst (the rounds follow one another, with what each did
   * between them).
   */
  | {
      kind: "shot";
      unit: string;
      weapon: WeaponId;
      target?: string;
      from: M3;
      aim: M3;
      rays: M3[];
      /** What each ray struck (a gun's shots; a blow has none). */
      ends?: RayEnd[];
      /** Walls the rounds went through (armour-piercing rifle rounds): dust where each went in. */
      holes?: Hole[];
      hits: ShotHit[];
      reaction: boolean;
      melee: boolean;
      seen: boolean;
      lean?: Pt3;
      burst?: boolean;
    }
  | {
      kind: "throw";
      unit: string;
      at: Pt3;
      tiles: Pt3[];
      lean?: Pt3;
      /** Its flight from the hand to where it came to rest (throwing.ts), in metres. */
      path?: M3[];
      item?: "flashbang" | "sparkle" | "frag" | "smoke";
      /** A frag grenade's harm, unit by unit. */
      hits?: ShotHit[];
    }
  /** A closed door opened (it stays open). */
  /** `more`: the other edges of a door two tiles wide, opened with it. */
  | { kind: "door"; unit: string; at: Crossing; more?: Crossing[]; seen: boolean }
  /** A rocket going off at `at`: the tiles the blast reached (its hurt is in the shot's hits). */
  | { kind: "blast"; unit: string; at: Pt3; tiles: Pt3[]; seen: boolean; hits?: ShotHit[] }
  /** Edges broken (by a shot, a blast or a fire, from `from`, tiles): glass, windows, glass doors, fences; each now what map.ts EDGE_INFO says it breaks into. */
  | { kind: "break"; edges: Crossing[]; from: Pt3 }
  /** Doors broken (a blast, a shotgun): open doorways, the doors gone. */
  | { kind: "smash"; doors: Crossing[]; from: Pt3 }
  | { kind: "burn"; unit: string; damage: number; why: "fire" | "sun" | "uv"; seen: boolean }
  | { kind: "torpor"; unit: string; seen: boolean }
  | { kind: "death"; unit: string; text?: string }
  /** `cue`: a sound the view plays with it. */
  | {
      kind: "status";
      unit: string;
      text: string;
      seen: boolean;
      cue?: "reload" | "drone-recon" | "drone-fpv";
    }
  | { kind: "turn"; side: Side; turn: number }
  /** Someone the team can't see made a sound the team heard, at `at` (not who: friend or foe). */
  | { kind: "heard"; at: Pt3 }
  | { kind: "end"; result: BattleResult };

export interface Battle {
  map: BattleMap;
  units: Unit[];
  turn: number;
  side: "agent" | "enemy";
  rng: number;
  result: BattleResult | null;
  night: boolean;
  /** The lit share of the moon, 0 (new) to 1 (full). */
  moon: number;
  /** The campaign's difficulty (a skirmish's choice): how far thralls see, how far gunfire carries. */
  difficulty?: DifficultyId;
  /** Where the team heard someone it can't see since the enemy's turn began: unit id → tile (shown, not who). */
  heard?: Record<string, Pt3>;
  bloodline: string;
  /** What the enemy carries, waves too (threat.ts); level I if left out. */
  threat?: ThreatState;
  /** Burning tiles (a rocket's ground, a round that ignites): index → turns left. Full fire damage. */
  fire: Record<number, number>;
  /** Incendiaries' flames (Paradise Cracked): one big fire each, burning whoever is near it by how near. */
  flames?: Flame[];
  /** Smoke (a smoke grenade): index → the team's turns it has left. No one sees into, out of or through it. */
  smoke?: Record<number, number>;
  /** Research: damage to vampires (UV rounds), how much worse they hit (pheromone blockers), and the mind. */
  mods: {
    vampireDamage: number;
    vampireAim: number;
    /** Domination neurology: taken off every vampire's will. */
    will?: number;
    /** Discernment of spirits: a dominated operative loses half a turn, not a whole one. */
    discern?: boolean;
    /** Pheromone blockers carried: a one-compound house's domination fails. */
    blockers?: boolean;
    /** Torpor metabolism: TU off finishing a body. */
    finishLess?: number;
  };
  /** The house's strain (data/strains.ts): silver and the weaknesses that play out here. */
  strain?: BattleStrain;
  /** What the team has seen of it at work, for the Bloodlines screen. */
  noticed?: Suspicion[];
  /** What the team has learned of the enemy's ranks this battle (adversary.ts), and who's been counted. */
  adversary?: Adversary;
  sighted?: string[];
  /** A motion tracker's sweep: unit id → the turn through which it is shown. */
  tracked?: Record<string, number>;
  /** ISR drones overhead: where, and the turn through which they watch. */
  drones?: (Pt3 & { until: number })[];
  /** What the bloodline kept here: crates to carry out. */
  loot: Loot[];
  /**
   * A dud (docs/design/levels.md): the hideout is empty of them. The team
   * searches it for what was left behind and withdraws; there's nobody to fight.
   */
  dud?: boolean;
  /** Waves from the map's edges (a rescue once a prisoner is freed; an escape from the start). */
  waves?: Waves;
  /** Where the house musters when its people go quiet (ai.ts rollCall): its hideout. */
  muster?: Pt3;
  /** The roll call so far: pods found wiped out, and pods called in. */
  rollCall?: { lost: number[]; called: number[] };
  /** A rescue (docs/design/levels.md): over when the team is out; won if a prisoner got out with it. */
  rescue?: boolean;
  /** An escape (evading capture): the team starts ambushed at the far end; over when it's out. */
  escape?: boolean;
  /**
   * A horde (stopping a feeding): hold the town against a set number of waves
   * while the civilians live; won when the last wave is beaten.
   */
  horde?: boolean;
  /**
   * A defence (our base attacked): hold it against its waves (won when the
   * last is beaten) while the staff get out by the roof; `doomed` (the fall
   * of Padova): they never stop coming, and the only way out is the roof.
   */
  defence?: { doomed: boolean; sample?: boolean };
  /** A dud's things left behind, found by walking onto them. */
  evidence?: Evidence[];
  /** Civilians who have seen one of ours (a dud: each costs secrecy). */
  witnesses?: string[];
  /** Each witness's worst sight of us: the highest profile among the operatives they saw. */
  witnessProfile?: Record<string, number>;
  /** A den: its phones and laptops, in the hideout's rooms, to pick up (for DOMEX). */
  devices?: Evidence[];
  /** Items lying on the ground: dropped, or fallen with whoever carried them. */
  floor: FloorItem[];
  nextItem: number;
}

export interface FloorItem extends Pt3 {
  id: string;
  item: ItemId;
  /** A gun's rounds and their type; a kit's uses. */
  ammo?: number;
  loaded?: AmmoId;
  /** A stack of rounds: how many. */
  count?: number;
  /** Ours: an agent's (recovered with a win). */
  ours: boolean;
}

export interface Evidence extends Pt3 {
  id: string;
  found: boolean;
  /** One of ours has seen where it lies: it's shown from then on. */
  seen?: boolean;
}

export interface Loot extends Pt3 {
  id: string;
  /** The agent carrying it, if any. */
  by: string | null;
}

/** An agent brought from the campaign (tactical/campaign.ts), in place of a skirmish's random one. */
export interface SquadMember {
  id: string;
  name: string;
  female?: boolean;
  rank?: number;
  aim: number;
  hp: number;
  maxHp: number;
  faith: number;
  tradecraft: number;
  insight: number;
  /** What they carry in (the kit's share of their loadout). */
  gear: Gear;
  armour: number;
  /** Time units a turn (from Combat). */
  tu: number;
}

export interface SkirmishOptions {
  bloodline: string;
  night: boolean;
  /** The lit share of the moon (a half moon if left out). */
  moon?: number;
  kit: "civilian" | "plainclothes" | "tactical";
  /** A skirmish's loadout (tactical/loadouts.ts); else the kit's own (setup.ts loadout). */
  loadout?: LoadoutId;
  /** How many go in, from the loadout's roles in order (4 if left out; at most 8). */
  team?: number;
  /** The campaign's agents (else random ones, `team` of them). */
  squad?: SquadMember[];
  mods?: Battle["mods"];
  /** The house's strain (the campaign's roll; a skirmish has none). */
  strain?: BattleStrain;
  /** Agnes's lair: its eldest is Agnes. */
  agnes?: boolean;
  /** The share of its vampires (not the elder) that come feral (sim/campaign/feeding.ts). */
  feral?: number;
  /** Crates of loot in the hideout. */
  loot?: number;
  /** A rescue: someone held near the vampires, to free and get out. */
  hostage?: boolean;
  /** A rescue's prisoners (1 if left out). */
  hostages?: number;
  /** A rescue: the prisoner is a woman (true), a man (false), or either (left out). */
  heldFemale?: boolean;
  /** An escape (evading capture): the team starts concealed at the map's `start` (an alley); waves from the start, searching. */
  escape?: boolean;
  /** A horde (a feeding): no hideout; the town's people about; waves from the edges, a set number. */
  horde?: boolean;
  /**
   * A defence: our base (generateMap's `base`). The staff to get out, a captive in containment, the
   * waves (a number, or none: they never stop, the base is lost).
   */
  defence?: {
    staff: { id?: string; name: string; female?: boolean; role: StaffRole }[];
    captive?: boolean;
    waves?: number;
    /** The fall: the Perfecti Sample on the laboratory floor, for an operator to carry onto the helipad. */
    sample?: boolean;
  };
  /** A dud: nobody hostile; the map's evidence to search for (generateMap's `evidence`). */
  dud?: boolean;
  /** The share of human spawns that are familiars, not thralls (half if left out). */
  familiars?: number;
  /** The share of (non-elder, non-feral) vampires that are elite guards (the campaign's, once an elder has fallen). */
  guards?: number;
  /** How hard (thralls' sight, how far gunfire carries); Inquisitor if left out. */
  difficulty?: DifficultyId;
  /** The threat level and houses fallen (threat.ts): what the enemy carries. Level I if left out. */
  threat?: ThreatState;
}

export const DEFAULT_OPTIONS: SkirmishOptions = {
  bloodline: "carcassonne",
  night: true,
  kit: "tactical",
};

/** Turns a vampire lies in torpor (one less for the Huaca Line). */
export const TORPOR_TURNS = { night: 2, day: 3 };
/** Things left behind in a dud's empty hideout, to be searched for. */
export const DUD_EVIDENCE = 3;
/** A den: places its phones and laptops lie (one is enough for DOMEX). */
export const DEN_DEVICES = 2;
/** A horde's town: people out on its streets. */
export const HORDE_CIVILIANS = 6;
/** People about, each a possible witness: by day the streets are full, by night nearly empty (the
 *  vampires' hours trade their strength for fewer eyes). A town has more than the country; a dud's
 *  neighbours are at home. */
const CIVILIANS = {
  day: { town: 4, country: 2, dudTown: 6, dudCountry: 3 },
  night: { town: 1, country: 0, dudTown: 2, dudCountry: 1 },
} as const;
export const civiliansAbout = (o: { night: boolean; town: boolean; dud?: boolean }) => {
  const t = CIVILIANS[o.night ? "night" : "day"];
  return o.dud ? (o.town ? t.dudTown : t.dudCountry) : o.town ? t.town : t.country;
};
/** Health a vampire rises with. */
export const RISE_HEALTH = 0.4;
/** A vampire's will, before its line's bonus. */
export const VAMPIRE_WILL = 55;
/** Incendiary: range in tiles; burn damage (a vampire takes double) at the flame, and the share of it
 *  a tile further out takes each turn (Chebyshev tiles, in its sight, out to `radius`); turns it burns. */
export const INCENDIARY = {
  range: 10,
  damage: [12, 18] as const,
  turns: 2,
  radius: 2,
  falloff: [1, 0.6, 0.3] as const,
};
/** A flashbang: everyone out to `radius` it reaches loses `tu` off their next turn where it goes off,
 *  `falloff` of that a ring out, and so on (as the M67); a photic or acoustic house's vampires `weak` times as much. */
export const FLASHBANG = { radius: 2, tu: 50, falloff: [1, 0.65, 0.35] as const, weak: 2 };
/** A smoke grenade: a screen `radius` tiles round where it comes to rest (3 × 3), there through the
 *  enemy's next `turns` turns. */
export const SMOKE = { radius: 1, turns: 3 };
/** A haemolytic hit: the share of a vampire's next turn lost (a slow-clotting house's, more). */
export const HAEMOLYTIC = { damage: 0.9, slow: 0.2, slowClotting: 0.3 };
/**
 * A vampire sedative (an injector or a bolt): a vampire below this share of its
 * health goes into torpor; one in torpor stays down this many turns longer; a
 * fresher one loses this share of its next turn.
 */
export const VAMPIRE_SEDATION = { below: 0.5, longer: 3, slow: 0.3 };
/** A feral vampire: TU over a refined one's. */
export const FERAL_TU = 4;
/** Feral, by birth (a starving house) or for now (a chelation bolt). */
export const isFeral = (u: Unit) => !!u.feral || (u.feralTurns ?? 0) > 0;

/** The multispectral goggles, and a thermal sight on a vampire: how far they see. */
export const OPTICS_SIGHT = 14;
/** A motion tracker's sweep. */
export const TRACKER = { range: 12, tu: 10 };
/** An ISR drone: what it watches, for how long. */
export const ISR = { range: 15, turns: 3, tu: 15 };
/**
 * A recon or FPV drone (drones.ts): its health and TU, the TU to launch it
 * (from a pocket; the backpack adds the rummage) and to climb or drop a level,
 * how far it's heard, and the turns an FPV flies before it goes off.
 */
export const DRONE = { hp: 10, tu: 60, launch: 12, climb: 8, sound: 3, fpvTurns: 2 };

/** UV gear tuned to the house's band. */
export const UV_ON_BAND = 1.6;
/** The Sparkle: ultraviolet within `radius`, to vampires (broadband: no band bonus). */
export const SPARKLE = { radius: 2, damage: [20, 30] as const };
/** An M67: fragments out to `radius`, in full on its tile, `falloff` of it a ring out, and so on;
 *  blast harm (vampires shrug off a quarter), armour counts. Loud; no fire. */
export const FRAG = { radius: 2, damage: [20, 36] as const, falloff: [1, 0.65, 0.35] as const };

/** Agnes, unsilenced: she heals this much a turn and rises after a single turn of torpor. */
export const AGNES_HEAL = 15;
/** Agnes as long as no Montségur silencer has found her: nothing keeps her down. */
export const unstoppable = (u: Unit) => !!u.agnes && !u.silenced;

/** TU to finish a body in torpor (less with Torpor metabolism). */
export const finishCost = (b: Battle) => TU_COST.finish - (b.mods.finishLess ?? 0);

/** The start of a unit's turn: a stun takes the turn, a flashbang some TU, a slowing a share. */
export function daze(b: Battle, u: Unit): BattleEvent[] {
  if (u.stunned) {
    u.stunned--;
    u.tu = 0;
    return [
      {
        kind: "status",
        unit: u.id,
        text: "Stunned",
        seen: u.side === "agent" || seenByAgents(b, u),
      },
    ];
  }
  if (u.dazed) {
    u.tu = Math.max(0, u.tu - u.dazed);
    delete u.dazed;
  }
  if (u.slowed) {
    u.tu = Math.round(u.tu * (1 - u.slowed));
    u.slowed = 0;
  }
  return [];
}
/** Sun damage to a vampire outdoors by day, at the start of its turn: a light bite, but it doesn't
 *  regenerate out there either (turns.ts). Daylight trades their strength for fewer witnesses' cover. */
export const SUN_DAMAGE = 4;

/** Is this vampire out in the daylight (no regeneration, the sun's bite)? */
export const inSun = (b: Battle, u: Pt3 & { kind: string }) =>
  u.kind === "vampire" && !b.night && !indoors(b.map, u);
/** The Eldest's will over a vampire's (its health, aim and armour are its rank's, TIERS). */
export const ELDER_WILL = 20;
/** The elder bends a mind at most once in so many turns (every other turn). */
export const ELDER_WILL_EVERY = 2;

/** Jade Court: seen only within this many tiles until it strikes. */
export const HIDDEN_RANGE = 5;

// ---------------------------------------------------------------------------
// Time units

/** A step to the next tile (diagonals and straight runs: by the distance walked). */
export const TU_PER_TILE = 4;
/** An agent's time units: the same formula as aim, from Combat. */
export const agentTu = (combat: number) => 40 + Math.round(combat / 2);
/** An agent's aim, from Combat: 62–77 for a recruit. */
export const agentAim = (combat: number) => 50 + Math.round(combat / 2);
/** Thralls, vampires (fast), the eldest, civilians, a prisoner. */
export const ENEMY_TU = {
  thrall: 50,
  vampire: 72,
  elder: 80,
  civilian: 40,
  hostage: 48,
  staff: 44,
};
/** Weapon actions cost a flat fee (as in Paradise Cracked), so more TU is more shots; the
 *  weapon's own fees are in its data, these are for what has none (a throw, a mind bent). */
const ACTION_TU = { snap: 21, aimed: 36, burst: 30, melee: 21, throw: 21 };
/** Everything else costs a fixed few. */
export const TU_COST = {
  reload: 15,
  finish: 15,
  capture: 20,
  stabilize: 15,
  free: 10,
  evacuate: 8,
  heal: 15,
  biopsy: 12,
  inject: 12,
  door: 4,
  /** Crouching or standing up. */
  stance: 4,
};

/** Silver frangible rounds (docs/design/research.md, "Silver"): to humans, and to vampires. */
export { SILVER } from "../data/strains";

/** What a house's strain brings to a fight. */
export interface BattleStrain {
  /** Multiplies silver's damage to its vampires. */
  silver: number;
  /** The light its skin absorbs: UV gear tuned to it does UV_ON_BAND. */
  band?: Band;
  weaknesses: WeaknessId[];
}

/** The house here has this weakness. */
export const weak = (b: Battle, w: WeaknessId) => !!b.strain?.weaknesses.includes(w);

/** The team has seen a weakness (or silver) at work: once a fight, as a status over the unit. */
export function notice(b: Battle, what: Suspicion, u: Unit, text: string): BattleEvent[] {
  if (!(u.side === "agent" || seenByAgents(b, u))) return [];
  const first = !(b.noticed ?? []).includes(what);
  if (first) (b.noticed ??= []).push(what);
  return first ? [{ kind: "status", unit: u.id, text, seen: true }] : [];
}

/** Every enemy in the team's sight goes on the record (adversary.ts). */
export function survey(b: Battle) {
  for (const e of b.units)
    if (e.side === "enemy" && onMap(e) && seenByAgents(b, e, e))
      spot((b.adversary ??= {}), (b.sighted ??= []), e, b.bloodline);
}

/** A step taken: an agent records the enemies it now sees; an enemy, itself if the team sees it. */
export function surveyStep(b: Battle, u: Unit) {
  const rec = (b.adversary ??= {});
  const counted = (b.sighted ??= []);
  if (u.side === "agent") {
    for (const e of b.units)
      if (e.side === "enemy" && onMap(e) && sees(b, u, e, e)) spot(rec, counted, e, b.bloodline);
  } else if (u.side === "enemy" && seenByAgents(b, u, u)) spot(rec, counted, u, b.bloodline);
}

/** A hit on `t` in the team's sight: what it took per point of this class (and its armour, where that counted). */
export function record(b: Battle, t: Unit, cls: DamageClass, taken: number, armour?: number) {
  if (t.side !== "enemy" || !seenByAgents(b, t, t)) return;
  spot((b.adversary ??= {}), (b.sighted ??= []), t, b.bloodline);
  tested(b.adversary, t, b.bloodline, cls, taken, armour);
}

/** Turns a circadian-locked house sleeps through by day. */
export const SLEEP_TURNS = 2;
/** A vampire of a circadian-locked house, by day, early on: it sleeps through gunfire (a hit wakes it). */
export const asleep = (b: Battle, u: Unit) =>
  u.kind === "vampire" && !u.alerted && !b.night && b.turn <= SLEEP_TURNS && weak(b, "circadian");
/**
 * The inventory on the battlescape: moving an item costs what it takes to
 * get it out of where it is plus what it takes to put it where it goes
 * (in the same container: just the shuffle). Using or loading something
 * from the backpack costs the rummage on top.
 */
export const INV_TU = { hand: 2, pocket: 3, pack: 6, floor: 6, shuffle: 2 };
export const RUMMAGE_TU = 6;

export type { ShotMode };
type ActionKind = ShotMode | "melee" | "throw";

/** What an action costs, whoever does it. */
export const tuCost = (k: ActionKind) => ACTION_TU[k];
/** What the weapon in hand costs to fire in a mode (a blow for a blade or claws): its own flat fee
 *  (data/equipment.ts WEAPONS `tu`). */
export const weaponTu = (u: Pick<Unit, "weapon">, mode: ShotMode) => {
  const w = WEAPONS[u.weapon];
  return (w.melee ? w.tu.strike : w.tu[mode]) ?? ACTION_TU[w.melee ? "melee" : mode];
};
/** The fire modes the weapon in hand has, as its data lists them: a blow; else snap, aimed, burst. */
export const modesOf = (u: Pick<Unit, "weapon">): ShotMode[] => {
  const w = WEAPONS[u.weapon];
  if (w.melee) return ["snap"];
  return (["snap", "aimed", "burst"] as const).filter(
    (m) => w.tu[m] !== undefined && (m !== "burst" || w.burst > 0),
  );
};
/** The cheapest attack this unit has: a snap shot (a burst, for a gun that only bursts), or a blow. */
export const attackCost = (u: Pick<Unit, "weapon"> & { kind?: UnitKind }) =>
  u.kind === "drone" ? 0 : weaponTu(u, modesOf(u)[0]!);
/** The mode a shot is fired in: the one asked for if the weapon has it, else its first. */
export const fireMode = (u: Pick<Unit, "weapon">, mode: ShotMode): ShotMode =>
  modesOf(u).includes(mode) ? mode : modesOf(u)[0]!;
/** Reaction fire comes in the mode last chosen for the weapon in hand (an aimed shot, a burst…). */
export const reactMode = (u: Pick<Unit, "weapon" | "mode">): ShotMode => fireMode(u, u.mode);
/** What a reaction costs: the chosen mode's fee (a blow, for a blade or claws). */
export const reactCost = (u: Pick<Unit, "weapon" | "mode"> & { kind?: UnitKind }) =>
  u.kind === "drone" ? 0 : weaponTu(u, reactMode(u));
/** Done for the turn: out of time, or holding it for reaction fire. */
export const ready = (u: Unit) => u.tu > 0 && !u.overwatch;
/** Crouched: each step costs this much more (and is heard only next to the unit: movement.ts stepSound). */
export const CROUCH = { move: 1.5 };
/** Who can crouch: people with a gun or a blade (not a vampire, a feral, a bystander, a drone). */
export const canCrouch = (u: Unit) => (u.kind === "agent" || u.kind === "thrall") && !isFeral(u);
/** Whether a unit can react to movement with the TU it has: a gun with rounds in it, and the time for a shot in its mode. */
export const canReact = (u: Unit) => {
  if (u.kind === "drone") return false;
  const w = WEAPONS[u.weapon];
  return (w.melee || !w.clip || u.ammo > 0) && u.tu >= reactCost(u);
};

// ---------------------------------------------------------------------------
// Queries

export const battleRng = (b: Battle): Rng => rng(b);
export const traits = (b: Battle): BloodlineTraits => traitsOf(b.bloodline);
export const unitById = (b: Battle, id: string) => b.units.find((u) => u.id === id);
/** On the map: alive (or in torpor) and not evacuated. */
export const onMap = (u: Unit) => u.alive && !u.evacuated && !u.captured;
/** Down: an agent bleeding out or stabilized on the ground. */
export const isDown = (u: Unit) => u.bleeding > 0 || u.stable;
/** On the map and able to act. */
export const active = (u: Unit) => onMap(u) && u.torpor === 0 && !isDown(u) && !u.sedated;
/** Our people on the map: the agents, and a prisoner once freed. */
export const agents = (b: Battle) => b.units.filter((u) => u.side === "agent" && active(u));
/** The agents the enemy knows of: all but the concealed (it hunts and aims at these alone). */
export const knownAgents = (b: Battle) => agents(b).filter((a) => !a.concealed);
/** Agents still concealed. */
export const concealedAgents = (b: Battle) => agents(b).filter((a) => a.concealed);
/** Every enemy still to deal with, including vampires in torpor (not a patrol drone: it only looks). */
export const enemies = (b: Battle) =>
  b.units.filter((u) => u.side === "enemy" && u.kind !== "drone" && onMap(u) && !u.sedated);
/** The house's patrol drones still flying (threat.ts DRONES_FROM). */
export const patrolDrones = (b: Battle) =>
  b.units.filter((u) => u.side === "enemy" && u.kind === "drone" && active(u));
export const unitAt = (b: Battle, p: Pt3) =>
  b.units.find((u) => onMap(u) && u.x === p.x && u.y === p.y && u.z === p.z);
export const hostile = (a: Unit, c: Unit) =>
  (a.side !== "neutral" && c.side !== "neutral" && a.side !== c.side) ||
  // A feeding (the horde): the people of the town are its prey.
  (a.side === "enemy" && !!c.prey);
export const tileIndex = (b: Battle, p: Pt3) => idx(b.map, p.x, p.y, p.z);

/** Is there smoke on this tile? */
export const smoked = (b: Battle, p: Pt3) => !!b.smoke?.[tileIndex(b, p)];

/** Does smoke lie on the line from `a` to `p`, their own tiles included (no one sees into it,
 *  out of it or through it)? Walked in quarter tiles, the level followed along the way. */
export function smokeBetween(b: Battle, a: Pt3, p: Pt3): boolean {
  if (!b.smoke || !Object.keys(b.smoke).length) return false;
  const n = Math.max(1, Math.ceil(Math.hypot(p.x - a.x, p.y - a.y) * 4));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const q = {
      x: Math.round(a.x + (p.x - a.x) * t),
      y: Math.round(a.y + (p.y - a.y) * t),
      z: Math.round(a.z + (p.z - a.z) * t),
    };
    if (smoked(b, q)) return true;
  }
  return false;
}
/** An incendiary's flame: where it stands, the turns it has left, and the tiles it reaches
 *  ([tile index, tiles away], fixed when lit). */
export interface Flame extends Pt3 {
  turns: number;
  reach: [number, number][];
}

/** How hot it is on a tile: 1 on burning ground or at a flame, a flame's falloff further out, else 0. */
export function heatAt(b: Battle, p: Pt3): number {
  const i = tileIndex(b, p);
  if ((b.fire[i] ?? 0) > 0) return 1;
  let h = 0;
  for (const f of b.flames ?? [])
    for (const [j, d] of f.reach) if (j === i) h = Math.max(h, INCENDIARY.falloff[d] ?? 0);
  return h;
}
/** Is a tile burning, or near enough a flame to burn whoever stands there? */
export const burning = (b: Battle, p: Pt3) => heatAt(b, p) > 0;

/**
 * Who looks: a unit, or one at another point (with what it wears on its head,
 * and the gun's optic). With a facing, it sees a cone round it and all round
 * only close by; without one (a spot weighed, a shot it would turn to fire),
 * every way.
 */
type Viewer = Pt3 & {
  kind: UnitKind;
  gear?: Gear;
  weapon?: WeaponId;
  facing?: number;
  blind?: number;
  tier?: Tier;
};
const opticsOf = (v: Viewer) => (v.gear?.head ? ITEMS[v.gear.head].optics : undefined);

/** What a unit sees: a cone `cone` wide (radians) round its facing out to `range` tiles, and all round within `near`. */
export interface Senses {
  cone: number;
  range: number;
  near: number;
}
const deg = Math.PI / 180;
/**
 * The enemy's ranks (docs/design/tactical.md, Enemies). Familiars and
 * thralls are people; the rest are vampires (torpor, the sun, UV).
 */
export type Tier = "familiar" | "thrall" | "feral" | "vampire" | "guard" | "elder";
export interface TierDef {
  name: string;
  vampire: boolean;
  hp: [number, number];
  aim: number;
  tu: number;
  armour: number;
  /** What it may carry (picked at random; claws for a feral). */
  weapons: WeaponId[];
  /** Tiles added to how far it sees. */
  sight: number;
  /** The share of its health below which it pulls back out of sight (0: never). */
  retreat: number;
  /** Health back at the start of each of its turns (a vampire's blood repairing it). */
  regen: number;
  /** The chance it carries an IFAK (people). */
  ifak: number;
}
export const TIERS: Record<Tier, TierDef> = {
  // Expendable, poorly trained and equipped; investigates noise but won't chase gunfire.
  familiar: {
    name: "Familiar",
    vampire: false,
    hp: [18, 24],
    aim: 40,
    tu: 46,
    armour: 0,
    weapons: ["pistol", "pistol", "smg"],
    sight: -2,
    retreat: 0.5,
    regen: 0,
    ifak: 0.25,
  },
  // A familiar promoted: basic tactics (cover, then a shot); investigates every threat.
  thrall: {
    name: "Thrall",
    vampire: false,
    hp: [24, 30],
    aim: 55,
    tu: 50,
    armour: 0,
    weapons: ["smg", "smg", "pistol", "shotgun", "shotgun-semi"],
    sight: 0,
    retreat: 0,
    regen: 0,
    ifak: 0.5,
  },
  // Melee: closes from cover to cover out of the guns' sight; pulls back below 30%.
  feral: {
    name: "Feral",
    vampire: true,
    hp: [40, 40],
    aim: 65,
    tu: 76,
    armour: 0,
    weapons: ["claws"],
    sight: 0,
    retreat: 0.3,
    regen: 3,
    ifak: 0,
  },
  // A more elite warrior: cover and serious guns.
  vampire: {
    name: "Vampire",
    vampire: true,
    hp: [36, 36],
    aim: 65,
    tu: 72,
    armour: 2,
    weapons: ["rifle", "rifle", "shotgun-semi", "m249", "m110"],
    sight: 0,
    retreat: 0,
    regen: 4,
    ifak: 0,
  },
  // Elite close-quarters guard (mid game: after the first elder falls): every weapon, more time, keener eyes.
  guard: {
    name: "Elite guard",
    vampire: true,
    hp: [56, 56],
    aim: 80,
    tu: 84,
    armour: 4,
    weapons: ["rifle", "shotgun-semi", "shotgun-semi", "m249", "m240b", "m110", "rpg"],
    sight: 4,
    retreat: 0,
    regen: 6,
    ifak: 0,
  },
  // The eldest: an elite guard's ways (and its will).
  elder: {
    name: "The Eldest",
    vampire: true,
    hp: [100, 100],
    aim: 85,
    tu: 84,
    armour: 6,
    weapons: ["rifle", "shotgun-semi", "m249"],
    sight: 4,
    retreat: 0,
    regen: 10,
    ifak: 0,
  },
};
/** Turns an alerted pod stays so with nothing seen or heard (and no one of it hurt). */
export const CALM_AFTER = 2;

/** Thralls and familiars see a narrow cone, as far as the difficulty says. */

export const THRALL_SIGHT: Record<DifficultyId, number> = { novice: 12, inquisitor: 16, grand: 20 };
export const SENSES = {
  agent: { cone: 90 * deg, range: SIGHT, near: 2 },
  // Only the tiles next to it all round: a knife can wait round a corner.
  thrall: { cone: 45 * deg, near: 1.5 },
  vampire: { cone: 90 * deg, range: VAMPIRE_SIGHT, near: 3 },
  // A drone's camera turns all round as it hovers.
  drone: { cone: 360 * deg, range: SIGHT, near: 2 },
};
/** A blinded human sees only the tiles next to it. */
export const BLIND_NEAR = 1.5;

/** What this kind of viewer sees (civilians and prisoners as the team does); a tier sees further or less. */
export function sensesOf(b: Battle, kind: UnitKind, tier?: Tier): Senses {
  const s =
    kind === "thrall"
      ? { ...SENSES.thrall, range: THRALL_SIGHT[b.difficulty ?? "inquisitor"] }
      : kind === "vampire"
        ? SENSES.vampire
        : kind === "drone"
          ? SENSES.drone
          : SENSES.agent;
  return tier ? { ...s, range: s.range + TIERS[tier].sight } : s;
}

/** Whether `p` is within the cone round a facing (from `v`). */
export function inCone(v: Pt3, facing: number, cone: number, p: Pt3): boolean {
  const dx = p.x - v.x,
    dy = p.y - v.y;
  if (!dx && !dy) return true;
  let d = Math.atan2(dy, dx) - facing;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  return Math.abs(d) <= cone / 2 + 1e-6;
}

/** How far `viewer` sees toward `p`: at night humans see only what's lit from afar, and by the moon
 *  (or with the multispectral goggles); vampires see in the dark. */
/** An operative's profile in the fight: what they carry now (docs/design/inventory.md, "Profile"). */
export const unitProfile = (u: Pick<Unit, "gear">): number =>
  u.gear ? allItems(u.gear).reduce((t, x) => t + profileOf(x), 0) : 0;
/** How much further than usual the enemy (and a civilian) picks out an operative of this profile:
 *  ×0.85 at 0 (passes for anyone), ×1 at 3, up to ×1.4. */
export const profileSight = (profile: number) => Math.min(1.4, 0.85 + 0.05 * profile);

function sightRange(b: Battle, viewer: Viewer, p: Pt3, s: Senses): number {
  // A scoped gun sees further where there's light to see by.
  const far = Math.max(s.range, (viewer.weapon && WEAPONS[viewer.weapon].scope) || 0);
  // Below ground it's always night.
  if (!b.night && p.z >= b.map.ground) return far;
  // Vampires see in the dark; a drone's thermal camera doesn't need light.
  if (viewer.kind === "vampire" || viewer.kind === "drone") return far;
  const dark = p.z >= b.map.ground ? nightSight(b.moon) : DARK_SIGHT;
  const night = opticsOf(viewer) === "night" ? Math.max(dark, OPTICS_SIGHT) : dark;
  return isLit(b.map, p) || burning(b, p) ? far : Math.min(far, night);
}

/**
 * Whether `viewer` sees `p` (and the unit there, if it's hiding): close by all
 * round, else in the cone it faces (sensesOf); blinded, only next to it.
 * Head optics (multispectral goggles, or a thermal sight) find a vampire (it
 * runs cold) at OPTICS_SIGHT, day or night, hiding or not.
 */
export function sees(b: Battle, viewer: Viewer, p: Pt3, target?: Unit): boolean {
  const d = distance(viewer, p);
  if (viewer.blind) return d <= BLIND_NEAR && canSee(b.map, viewer, p, BLIND_NEAR);
  // Smoke: only what's next to it, felt rather than seen.
  if (d > BLIND_NEAR && smokeBetween(b, viewer, p)) return false;
  const thermal =
    (opticsOf(viewer) !== undefined || viewer.kind === "drone") && target?.kind === "vampire";
  if (target?.hidden && d > (thermal ? OPTICS_SIGHT : HIDDEN_RANGE)) return false;
  const s = sensesOf(b, viewer.kind, viewer.tier);
  if (viewer.facing !== undefined && !inCone(viewer, viewer.facing, s.cone, p)) {
    if (d > s.near) return false;
    // Felt rather than seen, outside the cone: the tile next to it only where it could reach
    // it (not diagonally round a wall's end), as a knife waiting round a corner can.
    if (d <= BLIND_NEAR && viewer.z === p.z && !adjacent(b.map, viewer, p)) return false;
  }
  // An operative who looks the part is picked out further off; one who passes for anyone, nearer.
  const range =
    sightRange(b, viewer, p, s) *
    (target?.side === "agent" && viewer.kind !== "agent" ? profileSight(unitProfile(target)) : 1);
  return canSee(b.map, viewer, p, thermal ? Math.max(range, OPTICS_SIGHT) : range);
}

/**
 * Why `u` can't take a shot at `t` it doesn't see (turned to it), for the player: blinded, a wall
 * in the way, too far to make out a hiding one, or beyond its sight (in the dark, 7 to 11 tiles).
 * Null if it does see it. A shot reaches only as far as the shooter sees (docs/design/tactical.md).
 */
export function sightBlocker(b: Battle, u: Unit, t: Unit): string | null {
  const v = aimingFrom(u);
  if (sees(b, v, t, t)) return null;
  if (u.blind) return "Blinded";
  if (sightPoint(b.map, u, t) === null) return "No line of fire";
  if (smokeBetween(b, v, t)) return "Smoke in the way";
  const d = distance(u, t);
  const thermal = opticsOf(v) !== undefined && t.kind === "vampire";
  if (t.hidden && d > (thermal ? OPTICS_SIGHT : HIDDEN_RANGE)) return "Too far to make out";
  const s = sensesOf(b, u.kind, u.tier);
  const range = Math.floor(sightRange(b, v, t, s));
  const far = Math.max(s.range, WEAPONS[u.weapon].scope || 0);
  return range < far ? `Too dark: sees ${range} tiles` : `Too far: sees ${range} tiles`;
}

/** The tiles on level `z` that `u` sees (its cone and the ring round it), for the view. */
export function seenTiles(b: Battle, u: Unit, z = u.z): Pt3[] {
  const s = sensesOf(b, u.kind, u.tier);
  const r = Math.ceil(Math.max(s.range, (WEAPONS[u.weapon].scope as number | undefined) ?? 0));
  const out: Pt3[] = [];
  for (let y = Math.max(0, u.y - r); y <= Math.min(b.map.h - 1, u.y + r); y++)
    for (let x = Math.max(0, u.x - r); x <= Math.min(b.map.w - 1, u.x + r); x++) {
      const p = { x, y, z };
      if (!walkable(b.map, x, y, z)) continue;
      if (sees(b, u, p)) out.push(p);
    }
  return out;
}

/** What the player is shown: anything an agent sees, and what a motion tracker or a drone shows. */
/** A dud: what this agent can see of what was left behind is marked seen (shown from then on). */
export function spotEvidence(b: Battle, a: Unit) {
  for (const e of [...(b.evidence ?? []), ...(b.devices ?? [])])
    if (!e.seen && sees(b, a, e)) e.seen = true;
}

export function seenByAgents(b: Battle, p: Pt3, target?: Unit): boolean {
  if (target && (b.tracked?.[target.id] ?? -1) >= b.turn) return true;
  if (
    target &&
    b.drones?.some(
      (d) =>
        d.until >= b.turn &&
        distance(d, target) <= ISR.range &&
        !indoors(b.map, target) &&
        !smoked(b, target),
    )
  )
    return true;
  return agents(b).some((a) => sees(b, a, p, target));
}

/** `u` as a shooter standing at `from`: where it stands and what it carries, not which way it
 *  faces (it turns to shoot). Spreading `u` itself would carry its facing, and the cone with it. */
export const aimingFrom = (u: Unit, from: Pt3 = u): Viewer => ({
  x: from.x,
  y: from.y,
  z: from.z,
  kind: u.kind,
  gear: u.gear,
  weapon: u.weapon,
  blind: u.blind,
  tier: u.tier,
});

/**
 * Units of the other side this unit could shoot (not bodies in torpor): in
 * its sight were it to turn to them (it does, to shoot); for an agent, seen
 * by the team; for an enemy, not concealed.
 */
export const visibleFoes = (b: Battle, u: Unit, from: Pt3 = u) =>
  b.units.filter(
    (o) =>
      active(o) &&
      hostile(u, o) &&
      sees(b, aimingFrom(u, from), o, o) &&
      (u.side !== "agent" || seenByAgents(b, o, o)) &&
      // The enemy aims only at agents it knows of.
      (u.side !== "enemy" || !o.concealed),
  );

/**
 * Whether a shot from `from` at `to` would pass a friend of `side` (or a
 * prisoner) on the way: one standing in the line or beside it on the same
 * level. A sensible shooter holds its fire (the AI's choice, reaction fire).
 */
export function friendInLine(b: Battle, side: Side, from: Pt3, to: Pt3): boolean {
  const dx = to.x - from.x,
    dy = to.y - from.y;
  const len2 = dx * dx + dy * dy;
  if (!len2) return false;
  return b.units.some((h) => {
    if (!onMap(h) || h.z !== from.z || !(h.side === side || h.kind === "hostage")) return false;
    if ((h.x === from.x && h.y === from.y) || (h.x === to.x && h.y === to.y)) return false;
    const t = ((h.x - from.x) * dx + (h.y - from.y) * dy) / len2;
    if (t <= 0 || t >= 1) return false;
    return Math.hypot(from.x + t * dx - h.x, from.y + t * dy - h.y) < 0.8;
  });
}

/** Bodies in torpor next to this unit, to finish. */
export const bodiesInReach = (b: Battle, u: Unit) =>
  b.units.filter((o) => onMap(o) && o.torpor > 0 && adjacent(b.map, u, o));
/** Sedated thralls next to this unit, to take alive. */
export const sleepersInReach = (b: Battle, u: Unit) =>
  b.units.filter((o) => onMap(o) && o.sedated && adjacent(b.map, u, o));

/**
 * Where `u`, standing at `from`, shoots `t` from: there, or leaning out round
 * the end of its full cover (rules.ts leans) when only that sees `t`.
 * Blows don't lean.
 */
export function aimFrom(b: Battle, u: Unit, t: Pt3, from: Pt3 = u): Pt3 {
  const at = (!WEAPONS[u.weapon].melee && sightPoint(b.map, from, t)) || from;
  return { x: at.x, y: at.y, z: at.z };
}

/** The lean tile, if `u` at `from` would have to lean out to shoot or throw at `t`. */
export function leanFor(b: Battle, u: Unit, t: Pt3, from: Pt3 = u): Pt3 | undefined {
  const at = aimFrom(b, u, t, from);
  return at.x !== from.x || at.y !== from.y ? at : undefined;
}

/** Could `u`, standing at `from`, attack `t` (seen) with what's in hand: a blow next to it, a shot within sight range. */
export function inReach(b: Battle, u: Unit, t: Unit, from: Pt3 = u): boolean {
  return WEAPONS[u.weapon].melee
    ? adjacent(b.map, from, t)
    : distance(aimFrom(b, u, t, from), t) <= weaponReach(u.weapon);
}

/** Past a weapon's effective range its cone widens: by this much more for each effective range further. */
export const RANGE_FALLOFF = 1.5;
/** How much wider the cone is at this many tiles (1 within the weapon's effective range). */
export const rangeFactor = (weapon: Unit["weapon"], tiles: number) => {
  const eff = WEAPONS[weapon].effectiveRange;
  return 1 + (RANGE_FALLOFF * Math.max(0, tiles - eff)) / Math.max(1, eff);
};

/** The cone of `u`'s shot (σ, radians): its weapon, its skill, the mode, reaction fire, from
 *  concealment, and how far past the weapon's effective range the target is (tiles). */
/** A shot at a spot the shooter can't see (force fire into the dark, round a corner): its cone ×this. */
export const BLIND_SHOT_CONE = 2;

export const coneOf = (
  _b: Battle,
  u: Unit,
  mode: ShotMode = "snap",
  reaction = false,
  tiles = 0,
  blindShot = false,
) =>
  spread(u, mode, reaction, u.side === "agent" && !!u.concealed, u.crouched) *
  rangeFactor(u.weapon, tiles) *
  (blindShot ? BLIND_SHOT_CONE : 1);

/** Crit chance a unit's own (agents: Insight). */
export const critBonus = (u: Unit) =>
  u.side === "agent" ? Math.max(0, Math.round((u.insight - 30) / 5)) : 0;

/** A blow's chance to land (melee isn't ballistic): the attacker's aim, 5–95. */
export const blowChance = (u: Unit) => Math.max(5, Math.min(95, Math.round(u.aim)));

/**
 * The AI's measure of a shot by `u` (standing at `from`) at `t`: roughly the
 * share of rounds that would land (ballistics.ts estimate, in percent), and
 * the crit. Never shown to the player.
 */
export function oddsAgainst(
  b: Battle,
  u: Unit,
  t: Unit,
  from: Pt3 = u,
  reaction = false,
  mode: ShotMode = "snap",
): ShotOdds {
  const w = WEAPONS[u.weapon];
  const at = aimFrom(b, u, t, from);
  const c = coverAgainst(b.map, t, at);
  const crit = Math.min(100, w.crit + critBonus(u) + (c.flanked ? FLANK_CRIT : 0));
  if (w.melee) {
    const inRange = adjacent(b.map, from, t);
    return { chance: inRange ? blowChance(u) : 0, crit, flanked: false, inRange };
  }
  const p = estimate(
    b.map,
    coneOf(b, u, mode, reaction, distance(at, t)),
    u.weapon,
    at,
    t,
    t.kind,
    u.loaded,
  );
  return {
    chance: Math.round(p * 100),
    crit,
    flanked: c.flanked,
    inRange: distance(at, t) <= weaponReach(u.weapon),
  };
}

/**
 * Does this enemy notice this agent? Whenever it sees it: in its cone, or
 * close by; but a crouched agent is noticed only in the cone (it can come up
 * behind for a takedown).
 */
export function detects(b: Battle, e: Unit, a: Unit): boolean {
  if (!active(e) || !sees(b, e, a, a)) return false;
  return !a.crouched || inCone(e, e.facing, sensesOf(b, e.kind, e.tier).cone, a);
}

export { CONTAINERS };
