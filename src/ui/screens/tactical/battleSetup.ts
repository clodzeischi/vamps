// Plain functions behind the battlescape screen: building a skirmish from the
// menu's setup, what the view should draw for each unit, and the damage an
// event does (so health bars drop as each hit lands during playback).
import { generateMap, type SiteSize } from "../../../tactical/map/mapgen";
import { COVER_HALF, type Setting } from "../../../tactical/map/map";
import { coverAround } from "../../../tactical/rules";
import { traitsOf } from "../../../tactical/traits";
import { newSkirmish } from "../../../tactical/setup";
import { seenByAgents, type Battle, type BattleEvent, type Unit } from "../../../tactical/battle";
import { SITE_KINDS } from "../../../sim/missions/common";
import type { UnitSpec } from "../../../render/battle/BattleView";
import { MOONLIGHT, type SkirmishSetup } from "../../settings";
import { ITEMS } from "../../../data/equipment";

/** A fresh skirmish from the main menu's setup: the mission type picks the site and the map. */
export function skirmishFromSetup(setup: SkirmishSetup, seed: number): Battle {
  const { mission, environment, bloodline } = setup;
  const lair = mission === "lair";
  // A rescue is an extraction: the long map, in at one end, the prisoner (held at a den) at the other.
  const rescue = mission === "rescue";
  const size: SiteSize = lair ? "lair" : mission === "nest" ? "nest" : "den";
  const site = SITE_KINDS[size];
  const landmark = environment === "hospital" || environment === "store" ? environment : undefined;
  const where: Setting = lair ? "lair" : landmark ? "urban" : (environment as Setting);
  const map = generateMap({
    setting: where,
    size,
    seed,
    thralls: site.thralls + traitsOf(bloodline).extraThralls,
    vampires: site.vampires,
    civilians: lair ? 0 : 2,
    winter: setup.winter,
    rain: setup.rain,
    landmark,
    layout: rescue ? "long" : "square",
    bloodline,
  });

  return newSkirmish(map, seed, {
    bloodline,
    night: setup.night,
    moon: MOONLIGHT[setup.moon],
    kit: setup.kit,
    // Plainclothes come by road, quietly; tactical kit by helicopter.
    arrival: setup.kit === "plainclothes" ? "jet" : "helicopter",
    loot: 3,
    hostage: rescue,
    difficulty: setup.difficulty,
    // A lair keeps elite guards round its elder.
    guards: lair ? 0.5 : 0,
  });
}

/** The model in a unit's hand: its weapon, or a knife (vampires have claws; civilians nothing). */
function heldModel(u: Unit): string | undefined {
  const w = u.gear.weapon;
  if (w) return ITEMS[w].model ?? w;
  return u.kind === "agent" || u.kind === "thrall" ? "knife" : undefined;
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
      side: u.kind,
      carrying: u.carrying,
      bleeding: u.bleeding,
      stable: u.stable,
      dead: !u.alive,
      gone: u.evacuated || u.captured,
      overwatch: u.overwatch,
      torpor: u.torpor,
      dominated: u.dominated,
      held: heldModel(u),
      crouched,
      selected: u.id === me?.id && myTurn,
      targeted: myTurn && targets.has(u.id),
      visible: u.side === "agent" || !u.alive || seenByAgents(b, u, u),
    };
  });
}

/** The damage an event deals, unit by unit. */
export function harmOf(e: BattleEvent): { id: string; n: number }[] {
  if (e.kind === "shot") return e.hits.map((h) => ({ id: h.unit, n: h.damage }));
  if (e.kind === "burn") return [{ id: e.unit, n: e.damage }];
  return [];
}

/** Agents first, then a freed prisoner: the squad column, numbered. */
export const squadOf = (b: Battle) =>
  b.units.filter((u) => u.kind === "agent" || (u.kind === "hostage" && u.side === "agent"));
