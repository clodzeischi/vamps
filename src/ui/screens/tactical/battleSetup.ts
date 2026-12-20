// Plain functions behind the battlescape screen: building a skirmish from the
// menu's setup, what the view should draw for each unit, and the damage an
// event does (so health bars drop as each hit lands during playback).
import { generateMap, type SiteSize } from "../../../tactical/map/mapgen";
import { COVER_HALF, type Setting } from "../../../tactical/map/map";
import { coverAround } from "../../../tactical/rules";
import { traitsOf } from "../../../tactical/traits";
import { peopleAt } from "../../../tactical/threat";
import { newSkirmish } from "../../../tactical/setup";
import { LOADOUTS } from "../../../tactical/loadouts";
import { HORDE_WAVES } from "../../../tactical/waves";
import type { BaseRoom } from "../../../tactical/map/basegen";
import {
  DUD_EVIDENCE,
  DEN_DEVICES,
  HORDE_CIVILIANS,
  civiliansAbout,
  seenByAgents,
  type Battle,
  type BattleEvent,
  type Unit,
} from "../../../tactical/battle";
import { SITE_KINDS } from "../../../sim/missions/common";
import type { UnitSpec } from "../../../render/battle/BattleView";
import { MOONLIGHT, SKIRMISH_TEAM, type SkirmishSetup } from "../../settings";
import { ITEMS, type ItemId } from "../../../data/equipment";

/** A fresh skirmish from the main menu's setup: the mission type picks the site and the map. */
export function skirmishFromSetup(setup: SkirmishSetup, seed: number): Battle {
  const { mission, environment, bloodline } = setup;
  const lair = mission === "lair";
  // A rescue is an extraction: the long map, in at one end, the prisoner (held at a den) at the other.
  const rescue = mission === "rescue";
  // A dud: the hideout they left, nobody hostile; neighbours about, things left behind to find.
  const dud = mission === "dud";
  // An escape: ambushed at a meeting in the hideout at the far end; everyone else comes as waves.
  const escape = mission === "escape";
  // A feeding (the horde): a town, no hideout; its people out; waves from the edges.
  const horde = mission === "feeding";
  // A defence: our base, a sample floor plan (by the seed), its staff, waves from the edges.
  if (mission === "defence") return defenceSkirmish(setup, seed);
  const size: SiteSize = lair ? "lair" : mission === "nest" ? "nest" : "den";
  const site = SITE_KINDS[size];
  const landmark = environment === "hospital" || environment === "store" ? environment : undefined;
  const where: Setting = lair ? "lair" : landmark ? "urban" : (environment as Setting);
  const map = generateMap({
    setting: where,
    size,
    seed,
    thralls:
      dud || escape || horde
        ? 0
        : peopleAt(site.thralls + traitsOf(bloodline).extraThralls, Number(setup.threat)),
    vampires: dud || escape || horde ? 0 : site.vampires,
    civilians: lair
      ? 0
      : horde
        ? HORDE_CIVILIANS
        : civiliansAbout({ night: setup.night, town: true, dud }),
    ...(horde ? { horde: true } : {}),
    ...(dud ? { evidence: DUD_EVIDENCE } : {}),
    ...(mission === "den" ? { devices: DEN_DEVICES } : {}),
    ...(escape ? { start: 4 } : {}),
    winter: setup.winter,
    rain: setup.rain,
    landmark,
    layout: rescue || escape ? "long" : "square",
    bloodline,
  });

  return newSkirmish(map, seed, {
    bloodline,
    night: setup.night,
    moon: MOONLIGHT[setup.moon],
    kit: LOADOUTS[setup.kit].posture,
    loadout: setup.kit,
    team: SKIRMISH_TEAM[mission],
    loot: dud || escape || horde ? 0 : 3,
    hostage: rescue,
    // One to three prisoners, by the seed.
    ...(rescue ? { hostages: 1 + (seed % 3) } : {}),
    ...(escape ? { escape: true } : {}),
    ...(horde ? { horde: true } : {}),
    ...(dud ? { dud: true } : {}),
    difficulty: setup.difficulty,
    threat: { level: Number(setup.threat), fallen: Number(setup.threat) - 1 },
    // A lair keeps elite guards round its elder.
    guards: lair ? 0.5 : 0,
  });
}

/** Rooms a skirmish base may have: Padova's as it starts, and more by the seed (lines of a kind among them). */
function sampleBase(seed: number): BaseRoom[] {
  const rooms: BaseRoom[] = [
    { kind: "storage", floor: -1, slot: 0 },
    { kind: "fusion", floor: -1, slot: 1 },
    { kind: "sigint", floor: 1, slot: 1 },
    { kind: "quarters", floor: 0, slot: 3 },
    { kind: "quarters", floor: 0, slot: 4 },
    { kind: "lab", floor: 1, slot: 4 },
    { kind: "lab", floor: 1, slot: 5 },
    { kind: "workshop", floor: 0, slot: 7 },
  ];
  if (seed % 2) rooms.push({ kind: "containment", floor: -1, slot: 4 });
  if (seed % 3 === 0) rooms.push({ kind: "lab", floor: 1, slot: 6 });
  if (seed % 4 === 1) rooms.push({ kind: "chapel", floor: 0, slot: 5 });
  if (seed % 5 === 2) rooms.push({ kind: "bsl4", floor: -1, slot: 3 });
  return rooms;
}

/** A skirmish's base staff, and who are women. */
const STAFF_NAMES = [
  "Dr Rossi",
  "Dr Okafor",
  "Ing. Bassi",
  "Sr. Paola",
  "Br. Matteo",
  "Dr Lindqvist",
];
const STAFF_WOMEN = new Set(["Dr Okafor", "Sr. Paola", "Dr Lindqvist"]);
const STAFF_ROLES = [
  "scientist",
  "scientist",
  "engineer",
  "analyst",
  "analyst",
  "engineer",
] as const;

function defenceSkirmish(setup: SkirmishSetup, seed: number): Battle {
  const rooms = sampleBase(seed);
  const map = generateMap({
    setting: "urban",
    size: "den",
    seed,
    thralls: 0,
    vampires: 0,
    winter: setup.winter,
    rain: setup.rain,
    base: { rooms },
  });
  return newSkirmish(map, seed, {
    bloodline: setup.bloodline,
    night: setup.night,
    moon: MOONLIGHT[setup.moon],
    kit: LOADOUTS[setup.kit].posture,
    loadout: setup.kit,
    team: SKIRMISH_TEAM.defence,
    difficulty: setup.difficulty,
    defence: {
      staff: STAFF_NAMES.map((name, i) => ({
        name,
        female: STAFF_WOMEN.has(name),
        role: STAFF_ROLES[i]!,
      })),
      captive: rooms.some((r) => r.kind === "containment"),
      waves: HORDE_WAVES[setup.difficulty],
    },
  });
}

/** The model in a unit's hand: its weapon, or a knife (vampires have claws; civilians nothing). */
function heldModel(u: Unit): string | undefined {
  const w = u.gear.weapon;
  if (w) return ITEMS[w].model ?? w;
  if (u.kind === "drone") return undefined;
  return u.kind === "agent" || u.kind === "thrall" ? "knife" : undefined;
}

/** An agent's figure: tactical kit under a tactical armour (a plate carrier), low-vis under anything else or none; a woman by the unit's `female` (a sister). */
function agentLook(u: Unit): Pick<UnitSpec, "kit" | "female"> {
  const a = u.gear.armour;
  return {
    kit: a && ITEMS[a].kit === "tactical" ? "tactical" : "lowvis",
    female: u.name.startsWith("Sr."),
  };
}

/** Carried on the back of the belt, best first: the trauma kit, the IFAK (not an injector). */
const BELT_KITS: ItemId[] = ["trauma-kit-adv", "medkit"];

/**
 * What an agent wears that the figure shows (docs/design/characters.md, "Worn"): the head gear,
 * lowered over the eyes when it's needed (the multispectral goggles in the dark, UAS goggles while their drone
 * flies; a thermal sight always), the biggest long gun in the backpack slung, and the best
 * trauma kit carried on the back of the belt.
 */
export function wornLook(
  b: Battle,
  u: Unit,
): Pick<UnitSpec, "head" | "lowered" | "slung" | "belt"> {
  const g = u.gear;
  const head = g.head;
  const dark = b.night || u.z < b.map.ground;
  const flying = b.units.some((d) => d.kind === "drone" && d.alive && d.pilot === u.id);
  const optics = head ? ITEMS[head].optics : undefined;
  const lowered = !!head && (optics === "thermal" || (optics === "night" ? dark : flying));
  const area = (x: ItemId) => ITEMS[x].size[0] * ITEMS[x].size[1];
  const long = g.stowed
    .filter((x) => x.in === "pack" && ITEMS[x.item].slot === "weapon" && ITEMS[x.item].size[0] >= 2)
    .sort((p, q) => area(q.item) - area(p.item))[0];
  const belt = BELT_KITS.find((k) => g.stowed.some((x) => x.item === k));
  return {
    ...(head ? { head, lowered } : {}),
    ...(long ? { slung: ITEMS[long.item].model ?? long.item } : {}),
    ...(belt ? { belt } : {}),
  };
}

/** What the 3D view draws for each unit. */
export function unitSpecs(
  b: Battle,
  me: Unit | undefined,
  foes: Unit[],
  myTurn: boolean,
): UnitSpec[] {
  const targets = new Set(foes.map((f) => f.id));
  return b.units.map((u) => {
    // Next to low cover, people crouch (the look only).
    const canCrouch = u.kind === "agent" || u.kind === "thrall";
    const crouched = canCrouch && coverAround(b.map, u).some((c) => c === COVER_HALF);
    return {
      id: u.id,
      name: u.name,
      x: u.x,
      y: u.y,
      z: u.z,
      facing: u.facing,
      hp: u.hp,
      maxHp: u.maxHp,
      // Our staff look like anyone in the street (until they have figures of their own).
      side: u.kind === "staff" ? "civilian" : u.kind,
      ...(u.drone ? { drone: u.drone } : {}),
      carrying: u.carrying,
      bleeding: u.bleeding,
      stable: u.stable,
      dead: !u.alive,
      // A drone shot down or gone off leaves nothing to draw.
      gone: u.evacuated || u.captured || (u.kind === "drone" && !u.alive),
      overwatch: u.overwatch,
      torpor: u.torpor,
      dominated: u.dominated,
      held: heldModel(u),
      ...(u.kind === "agent" ? { ...agentLook(u), ...wornLook(b, u) } : {}),
      ...((u.kind === "staff" || u.kind === "hostage") && u.female !== undefined
        ? { female: u.female }
        : {}),
      ...(u.role ? { role: u.role } : {}),
      ...(u.tier ? { tier: u.tier } : {}),
      ...(u.elder ? { elder: u.agnes ? "carcassonne" : b.bloodline } : {}),
      crouched,
      selected: u.id === me?.id && myTurn,
      targeted: myTurn && targets.has(u.id),
      // Ours (and our staff) are always seen.
      visible: u.side === "agent" || u.kind === "staff" || !u.alive || seenByAgents(b, u, u),
    };
  });
}

/** The damage an event deals, unit by unit. */
export function harmOf(e: BattleEvent): { id: string; n: number }[] {
  if (e.kind === "shot") return e.hits.map((h) => ({ id: h.unit, n: h.damage }));
  if (e.kind === "burn") return [{ id: e.unit, n: e.damage }];
  // A frag grenade's harm, a drone's warhead (a rocket's is in its shot's hits).
  if (e.kind === "throw" || e.kind === "blast")
    return (e.hits ?? []).map((h) => ({ id: h.unit, n: h.damage }));
  return [];
}

/** Agents first, then a freed prisoner, then drones in the air: the squad column, numbered. */
export const squadOf = (b: Battle) => [
  ...b.units.filter((u) => u.kind === "agent" || (u.kind === "hostage" && u.side === "agent")),
  ...b.units.filter((u) => u.kind === "drone" && u.side === "agent" && u.alive),
];
