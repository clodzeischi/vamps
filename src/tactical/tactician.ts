// The tactician: a competent player bot for the battlescape (docs/design/tactical.md, Bots). It
// plays every gameplay and uses the whole kit, so the auto-combat can be fitted to what a
// sensible team spends and suffers (sim/missions/autoresolve.ts; autodata.test.ts).
// * What it's after, by the gameplay: clear the site (a raid); reach the prisoner, cut them loose,
//   get everyone out, the prisoner running for it inside a box of operatives (a rescue); get to
//   the road out (an escape); hold the streets (a horde, a defence); walk the empty site and leave
//   (a dud). A raid going badly (half the team down and
//   at least as many of them standing as of us) becomes a withdrawal to the way in.
// * Each operative, while it has time: stabilize the fallen beside it; patch itself or one
//   beside it under half health; finish a vampire in torpor; reload; put up an ISR drone at the
//   start, sweep a motion tracker when nobody is in sight; launch a recon drone to find them, an
//   FPV at a group; throw a frag at two or more (or one in cover it can't hit), an incendiary at
//   a vampire, a UV flare over one by night, a flashbang at two or more of their people, never
//   where it would catch one of ours (light harms nobody, so it may land nearer); shoot the
//   best target (aimed when there's time); else move once, keeping a shot's time, to the spot
//   that best mixes a shot with cover, or toward the goal, keeping near the team.
// * A drone of ours: a recon drone flies at the nearest enemy, to see it; an FPV flies into one
//   (none of ours near) and goes off.
import { approachTo } from "./ai";
import {
  active,
  agents,
  bodiesInReach,
  enemies,
  fireMode,
  finishCost,
  friendInLine,
  isDown,
  oddsAgainst,
  ready,
  seenByAgents,
  sees,
  unitAt,
  visibleFoes,
  INCENDIARY,
  FRAG,
  TU_COST,
  type Battle,
  type BattleEvent,
  type BattleResult,
  type Unit,
} from "./battle";
import {
  bleederInReach,
  commandDevice,
  commandEvacuate,
  commandFinish,
  commandFree,
  commandHeal,
  commandMove,
  commandReload,
  commandShoot,
  commandStabilize,
  commandThrow,
  deviceBlocker,
  healPlan,
  onLandingZone,
  patchable,
  prisonerInReach,
  reloadPlan,
  shotCost,
  throwBlocker,
  throwPreview,
  type Throwable,
} from "./commands";
import { commandLaunch, launchBlocker, launchTiles, type Launchable } from "./drones";
import { blastArea } from "./harm";
import { strengthOf } from "./strength";
import { endTurn } from "./turns";
import { fromIdx, reach } from "./movement";
import { stowedOf } from "../sim/people/inventory";
import { idx, type Pt3 } from "./map/map";
import { coverAgainst, COVER_PENALTY, distance, fireOf, WEAPONS } from "./rules";

/** What the team is doing this turn. */
export type Aim = "clear" | "rescue" | "extract" | "hold" | "search";

/** The strength edge (strength.ts) under which a raid that has lost half its people withdraws. */
const WITHDRAW_BELOW = -0.3;
/** How far an operative will stray from the team's middle while closing in. */
const KEEP_NEAR = 7;

/** The operatives the battle started with (the withdrawal counts against it). */
const started = new WeakMap<Battle, number>();

const ours = (b: Battle) => agents(b).filter((u) => u.kind === "agent");
const live = (b: Battle) => enemies(b).filter((e) => active(e));
/** Enemies the team sees now. */
const seenFoes = (b: Battle) => live(b).filter((e) => seenByAgents(b, e, e));

/** What the team is after now (see the head of the file). */
export function aimOf(b: Battle): Aim {
  if (b.escape || b.dud) return b.dud && !searched(b) ? "search" : "extract";
  if (b.horde || b.defence) return "hold";
  if (b.rescue) {
    // Once a prisoner is loose (or none is left alive to free), everyone makes for the way out.
    const bound = b.units.some((u) => u.kind === "hostage" && u.side === "neutral" && onMapOk(u));
    return bound ? "rescue" : "extract";
  }
  // Half the team down and the fight now against it: it gets out with who it has.
  const start = started.get(b) ?? ours(b).length;
  const standing = ours(b).length;
  if (standing * 2 <= start && strengthOf(b).edge < WITHDRAW_BELOW) return "extract";
  return "clear";
}
const onMapOk = (u: Unit) => u.alive && !u.evacuated;
const searched = (b: Battle) => (b.evidence ?? []).every((e) => e.found) || b.turn > 12;

/** Where the team is headed with nobody in sight. */
function goalsOf(b: Battle, aim: Aim): Pt3[] {
  switch (aim) {
    case "extract":
      return b.map.lz;
    case "rescue": {
      // The guard first, then the prisoner.
      const g = postGuard(b);
      return g
        ? [g]
        : b.units.filter((u) => u.kind === "hostage" && u.side === "neutral" && u.alive);
    }
    case "search":
      return (b.evidence ?? []).filter((e) => !e.found);
    case "hold": {
      const s = seenFoes(b);
      return s.length ? s : [];
    }
    default: {
      const down = enemies(b).filter((e) => e.torpor > 0);
      return down.length ? down : live(b);
    }
  }
}

/** How good a spot is: the best shot from it, less how exposed it is (null: no shot from it). */
export function spotValue(b: Battle, a: Unit, p: Pt3): number | null {
  let shot = 0;
  let exposure = 0;
  let any = false;
  for (const e of live(b)) {
    if (sees(b, e, p)) {
      const c = coverAgainst(b.map, p, e);
      exposure += c.flanked || !c.cover ? 25 : 25 - COVER_PENALTY[c.cover]! * 0.5;
    }
    if (sees(b, { ...p, kind: a.kind }, e, e)) {
      any = true;
      shot = Math.max(shot, oddsAgainst(b, a, e, p).chance);
    }
  }
  return any ? shot - exposure : null;
}

/** The team's middle (operatives standing). */
function middle(b: Battle): Pt3 | null {
  const us = ours(b);
  if (!us.length) return null;
  const x = Math.round(us.reduce((t, u) => t + u.x, 0) / us.length);
  const y = Math.round(us.reduce((t, u) => t + u.y, 0) / us.length);
  return { x, y, z: us[0]!.z };
}

/** Where a grenade of `item` thrown at `p` would do good: enemies caught, ours not. */
function throwWorth(b: Battle, a: Unit, item: Throwable, p: Pt3): number {
  const radius =
    item === "uv-flare" || item === "flashbang"
      ? 2
      : item === "incendiary"
        ? INCENDIARY.radius
        : FRAG.radius;
  // Light harms nobody: only harm keeps a tile's margin off our own.
  const margin = item === "uv-flare" || item === "flashbang" ? 0 : 1;
  const area = blastArea(b, p, radius + margin).map((x) => x.q);
  const at = (q: Pt3) => unitAt(b, q);
  const caught = area.map(at).filter((u): u is Unit => !!u);
  if (caught.some((u) => u.side === "agent" || u.kind === "civilian" || u.kind === "hostage"))
    return 0;
  const foes = caught.filter((u) => u.side === "enemy");
  const vamps = foes.filter((u) => u.kind === "vampire");
  switch (item) {
    case "frag": {
      if (foes.length >= 2) return foes.length * 30;
      const f = foes[0];
      return f && oddsAgainst(b, a, f).chance < 35 ? 25 : 0;
    }
    case "incendiary":
      // A vampire burns twice as hard; one in torpor burns to ash.
      return vamps.length
        ? 40 + vamps.filter((v) => v.torpor > 0).length * 40
        : foes.length >= 2
          ? 30
          : 0;
    case "flashbang": {
      // Two or more of their people stunned a turn (vampires shrug it off).
      const people = foes.filter((u) => u.kind !== "vampire" && u.torpor === 0);
      return people.length >= 2 ? people.length * 15 : 0;
    }
    case "uv-flare":
      // A vampire by night, not already in the light.
      return b.night && vamps.some((v) => v.torpor === 0 && !b.uv?.[idx(b.map, v.x, v.y, v.z)])
        ? 35
        : 0;
    default:
      return 0;
  }
}

/** The best throw it has (item and tile) at the enemies the team sees, if any is worth it. */
function bestThrow(b: Battle, a: Unit): { item: Throwable; at: Pt3 } | null {
  let best: { item: Throwable; at: Pt3; v: number } | null = null;
  const items: Throwable[] = ["frag", "incendiary", "uv-flare", "flashbang"];
  for (const item of items) {
    if (!stowedOf(a.gear, (x) => x === item).length) continue;
    for (const f of seenFoes(b).concat(
      enemies(b).filter((e) => e.torpor > 0 && seenByAgents(b, e, e)),
    )) {
      if (distance(a, f) > INCENDIARY.range || distance(a, f) < 3) continue;
      if (throwBlocker(b, a, f, item)) continue;
      if (!sees(b, a, f)) continue;
      const land = throwPreview(b, a, f).land;
      if (distance(land, f) > 1) continue;
      const v = throwWorth(b, a, item, land);
      if (v > 0 && (!best || v > best.v)) best = { item, at: f, v };
    }
  }
  return best;
}

/** How near the target one of ours (or the prisoner, or a bystander) makes a shot a risk. */
const NEAR_SHOT = 1.5;
/** The chance a shot beside one of ours must have. */
const SURE_SHOT = 60;

/** Ours, the prisoner and bystanders (not `a`, nor a drone) within `r` of `p`, or just behind it
 *  from `from` (where a miss goes on to). */
function peopleNear(b: Battle, a: Unit, p: Pt3, r: number, from: Pt3 = a): Unit[] {
  const dx = p.x - from.x,
    dy = p.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  return b.units.filter((u) => {
    if (u === a || !onMapOk(u) || u.z !== p.z || u.kind === "drone") return false;
    if (!(u.side === "agent" || u.kind === "hostage" || u.kind === "civilian")) return false;
    if (distance(u, p) <= r) return true;
    // Behind it, along the line of fire, up to three tiles on.
    const along = ((u.x - from.x) * dx + (u.y - from.y) * dy) / len;
    const off = Math.abs((u.x - from.x) * dy - (u.y - from.y) * dx) / len;
    return along > len && along <= len + 3 && off < 1;
  });
}

/** A shot at `f` (from `from`) that can't catch one of ours: nobody in the line; no blast near
 *  anyone; no pellets or burst (the only fire a machine gun has) beside one. */
function safeShot(b: Battle, a: Unit, f: Unit, from: Pt3 = a): boolean {
  if (
    b.units.some(
      (u) =>
        u !== a &&
        onMapOk(u) &&
        u.x === from.x &&
        u.y === from.y &&
        u.z === from.z &&
        u.side === "agent",
    )
  )
    return false;
  if (friendInLineFrom(b, a, from, f)) return false;
  const fire = fireOf(a.weapon, a.loaded);
  if (fire.blast && peopleNear(b, a, f, fire.blast.radius + 1, from).length) return false;
  if (!peopleNear(b, a, f, NEAR_SHOT, from).length) return true;
  return !fire.pellets && fireMode(a, "snap") !== "burst";
}

/** One of ours (or the prisoner) between `from` and `f`; `a` itself, standing elsewhere, isn't. */
function friendInLineFrom(b: Battle, a: Unit, from: Pt3, f: Unit): boolean {
  if (from === a) return friendInLine(b, "agent", a, f);
  const keep = { x: a.x, y: a.y, z: a.z };
  Object.assign(a, { x: from.x, y: from.y, z: from.z });
  try {
    return friendInLine(b, "agent", from, f);
  } finally {
    Object.assign(a, keep);
  }
}

/**
 * To a spot with a clean shot at the prisoner's guard, when there's none from here (the prisoner
 * in the way, a wall between): the reachable tile that sees it with a safe shot, best odds and
 * nearest, keeping a shot's time if it can; else toward the nearest such tile further off.
 */
function flankGuard(b: Battle, a: Unit, g: Unit, note: (r: BattleEvent[] | string) => boolean) {
  const snap = shotCost(a);
  const score = (p: Pt3) => {
    if (unitAt(b, p) && !(p.x === a.x && p.y === a.y && p.z === a.z)) return null;
    if (p.z !== g.z || distance(p, g) > 10) return null;
    if (!sees(b, { ...p, kind: a.kind }, g, g) || !safeShot(b, a, g, p)) return null;
    return oddsAgainst(b, a, g, p).chance - distance(p, g);
  };
  const pick = (budget: number) => {
    const r = reach(b, a, budget);
    let best: { p: Pt3; v: number } | null = null;
    for (const [i] of r.cost) {
      const p = fromIdx(b.map, i);
      const v = score(p);
      if (v !== null && (!best || v > best.v)) best = { p, v };
    }
    return best?.p ?? null;
  };
  const near = pick(a.tu - snap);
  if (near) return !(near.x === a.x && near.y === a.y) && note(commandMove(b, a, near));
  const far = pick(9999);
  if (!far) return false;
  const step = approachTo(b, a, [far], a.tu);
  const to = step?.path.at(-1);
  return !!to && note(commandMove(b, a, to));
}

/** One operative's turn. */
function operative(b: Battle, a: Unit, aim: Aim, note: (r: BattleEvent[] | string) => boolean) {
  let moved = false;
  for (let k = 0; k < 8 && ready(a) && active(a) && !b.result; k++) {
    const snap = shotCost(a);
    // Out: on the way in, with the job done (or given up), it leaves.
    if (aim === "extract" && onLandingZone(b, a) && a.tu >= TU_COST.evacuate && !escorting(b)) {
      if (note(commandEvacuate(b, a))) return;
    }
    const hurt = bleederInReach(b, a);
    if (hurt && a.tu >= TU_COST.stabilize && note(commandStabilize(b, a, hurt))) continue;
    // Patch the worst hurt beside it (itself too) under half health.
    const patch = patchable(b, a)
      .filter((o) => o.hp < o.maxHp / 2 && o.kind !== "drone")
      .sort((x, y) => x.hp / x.maxHp - y.hp / y.maxHp)[0];
    if (patch && healPlan(a) && note(commandHeal(b, a, patch))) continue;
    const body = bodiesInReach(b, a).find((o) => o.side === "enemy");
    if (body && a.tu >= finishCost(b) && note(commandFinish(b, a, body))) continue;
    // The prisoner is cut loose only once nobody of theirs the team sees is near (its guard first).
    if (aim === "rescue") {
      const h = prisonerInReach(b, a);
      if (h && !guardNear(b) && !postGuard(b) && note(commandFree(b, a, h))) continue;
    }
    const w = WEAPONS[a.weapon];
    // Never through one of ours (or the prisoner), nor where the shot would catch one.
    const foes = visibleFoes(b, a).filter((f) => f.side === "enemy" && safeShot(b, a, f));
    if (w.clip && (a.ammo <= 0 || (a.ammo < w.clip / 3 && !foes.length)) && reloadPlan(a)) {
      if (note(commandReload(b, a))) continue;
    }
    // Eyes: an ISR drone up at the start; a tracker's sweep when nobody's in sight.
    if (b.turn <= 2 && !deviceBlocker(a, "isr-drone") && note(commandDevice(b, a, "isr-drone")))
      continue;
    if (!seenFoes(b).length && b.turn % 3 === 1 && !deviceBlocker(a, "motion-tracker"))
      if (note(commandDevice(b, a, "motion-tracker"))) continue;
    // Drones: a recon drone while nobody's in sight; an FPV at a group of them in sight.
    const seen = seenFoes(b);
    const fpvMark =
      seen.find(
        (f) => distance(f, a) <= 14 && seen.filter((g) => distance(g, f) <= 2).length >= 2,
      ) ?? (seen.length && b.turn >= 3 ? seen.find((f) => distance(f, a) <= 12) : undefined);
    const launch = (item: Launchable) => {
      const t = launchTiles(b, a)[0];
      return t && !launchBlocker(b, a, t, item) && a.tu >= snap + 12
        ? note(commandLaunch(b, a, t, item))
        : false;
    };
    if (fpvMark && launch("fpv-drone")) continue;
    if (!seen.length && aim !== "extract" && launch("recon-drone")) continue;
    const t = bestThrow(b, a);
    if (t && note(commandThrow(b, a, t.at, t.item))) continue;
    // The prisoner's guard, with no clean shot at it from here: round to where there is one.
    const g = aim === "rescue" ? postGuard(b) : undefined;
    if (g && !moved && !foes.includes(g) && distance(a, g) <= 12 && a.tu >= 8) {
      if (flankGuard(b, a, g, note)) {
        moved = true;
        continue;
      }
    }
    // Escorting a prisoner out: the box. With nobody to shoot it takes its place round them;
    // with contact it deals with it (below, and move: a firing spot on the leash).
    // Off the leash, it closes up first (keeping a shot's time) even under fire.
    const h = aim === "extract" ? escorting(b) : undefined;
    const quiet = h && !foes.length && !contact(b, a, h);
    if (h && !moved && (quiet || distance(a, h) > LEASH) && a.tu >= snap + 4) {
      moved = true;
      if (toSlot(b, a, h, a.tu - snap, note)) continue;
    }
    // Getting out (or to the prisoner): it goes first, keeping a shot's time, then fires.
    // Reaching the prisoner, it fights its way to the guard rather than past it.
    const guarded = aim === "rescue" && !!guardNear(b) && foes.length > 0;
    const going = (aim === "extract" || aim === "rescue") && !h && !guarded;
    if (going && !moved && a.tu >= snap + 8) {
      moved = true;
      if (aim === "extract" && toLanding(b, a, note)) continue;
      const step = closeIn(b, a, goalsOf(b, aim), a.tu - snap);
      if (step?.path.length && note(commandMove(b, a, step.path.at(-1)!))) continue;
    }
    // Shoot the best target when it's worth it, or when there's no time for anything better.
    const best = foes.sort((x, y) => oddsAgainst(b, a, y).chance - oddsAgainst(b, a, x).chance)[0];
    const chance = best ? oddsAgainst(b, a, best).chance : 0;
    // Beside one of ours, only a sure shot, aimed if it can be.
    const close = !!best && peopleNear(b, a, best, NEAR_SHOT).length > 0;
    if (
      close &&
      chance < SURE_SHOT &&
      oddsAgainst(b, a, best!, a, false, "aimed").chance < SURE_SHOT
    )
      foes.length = 0;
    if (best && foes.length && a.tu >= snap && (chance >= 40 || moved || a.tu < snap * 2)) {
      const aimedCost = shotCost(a, "aimed");
      const aimed =
        a.tu >= aimedCost &&
        (close || a.tu < aimedCost + snap) &&
        oddsAgainst(b, a, best, a, false, "aimed").chance > (close ? chance : chance + 10);
      if (note(commandShoot(b, a, best, aimed ? "aimed" : "snap"))) continue;
      break;
    }
    if (moved) break;
    moved = true;
    if (!move(b, a, aim, !!best, note)) break;
  }
}

/** Move once: to a better firing spot near by (keeping a shot's time), else toward the goal. */
function move(
  b: Battle,
  a: Unit,
  aim: Aim,
  hasShot: boolean,
  note: (r: BattleEvent[] | string) => boolean,
): boolean {
  const snap = shotCost(a);
  const goals = goalsOf(b, aim);
  // Leaving, or reaching the prisoner, it makes for the goal unless someone's in sight with a shot.
  // In the box round a prisoner: a firing spot on the leash, if there's contact; else its place.
  const h = aim === "extract" ? escorting(b) : undefined;
  const going = (aim === "extract" || aim === "rescue" || aim === "search") && !h;
  if (!(going && !hasShot)) {
    const r = reach(b, a, a.tu - snap);
    const mid = h ?? middle(b);
    const keepNear = h ? LEASH : KEEP_NEAR;
    let spot: Pt3 | null = null;
    let value = hasShot ? (spotValue(b, a, a) ?? -Infinity) + 5 : -Infinity;
    for (const [i] of r.cost) {
      const p = fromIdx(b.map, i);
      if (unitAt(b, p)) continue;
      const v = spotValue(b, a, p);
      if (v === null) continue;
      if (h && distance(p, h) > LEASH) continue;
      const stray = mid ? Math.max(0, distance(p, mid) - keepNear) * 4 : 0;
      if (v - stray > value) ((value = v - stray), (spot = p));
    }
    if (spot) return note(commandMove(b, a, spot));
    if (h) return hasShot ? false : toSlot(b, a, h, a.tu - snap, note);
    if (hasShot || aim === "hold") return false;
  }
  if (!goals.length) return false;
  // Closing in on a raid, it doesn't run far ahead of the team.
  const keep = aim === "extract" ? 0 : snap;
  const step = closeIn(b, a, goals, a.tu - keep);
  const to = step?.path.at(-1);
  if (!to) return false;
  const mid = middle(b);
  if (aim === "clear" && mid && distance(to, mid) > KEEP_NEAR + 3 && distance(a, mid) > KEEP_NEAR)
    return false;
  return note(commandMove(b, a, to));
}

/** One of our drones: a recon drone at the nearest enemy, to see it; an FPV into one. */
function drone(b: Battle, d: Unit, note: (r: BattleEvent[] | string) => boolean) {
  const targets = live(b);
  if (!targets.length) return;
  if (d.drone === "fpv") {
    // The nearest enemy with none of ours (or the people) within two tiles of it.
    const clear = (e: Unit) =>
      !b.units.some(
        (u) =>
          u !== d &&
          active(u) &&
          (u.side === "agent" || u.kind === "civilian" || u.kind === "hostage") &&
          distance(u, e) <= 2,
      );
    const mark = targets.filter(clear).sort((x, y) => distance(x, d) - distance(y, d))[0];
    if (!mark) return;
    const step = approachTo(b, d, [mark], d.tu);
    // It goes off beside the first of them it passes: stop short of any not clear to hit.
    const path = step?.path ?? [];
    const stop = path.findIndex((p) => targets.some((e) => !clear(e) && distance(e, p) <= 1.5));
    const to = (stop < 0 ? path : path.slice(0, stop)).at(-1);
    if (to) note(commandMove(b, d, to));
    return;
  }
  // A recon drone keeps a few tiles off, watching.
  const near = targets.sort((x, y) => distance(x, d) - distance(y, d))[0]!;
  if (distance(near, d) <= 5) return;
  const step = approachTo(b, d, [near], Math.max(0, d.tu - 10));
  const to = step?.path.filter((p) => distance(p, near) >= 4).at(-1);
  if (to) note(commandMove(b, d, to));
}

/**
 * A move toward the nearest of `goals` (ai.ts approachTo). With no way beside them (people in the
 * way), approachTo settles for the tile nearest as the crow flies, which may be a floor above or
 * below; this goes instead for the reachable tile on their level nearest them (down the stairs
 * into the basement, where it can see who's in the way).
 */
function closeIn(b: Battle, a: Unit, goals: Pt3[], budget: number) {
  const step = approachTo(b, a, goals, budget);
  const end = step?.path.at(-1);
  if (!goals.length || (end && goals.some((g) => g.z === end.z))) return step;
  const z = goals[0]!.z;
  const full = reach(b, a, 9999, false);
  let best: { p: Pt3; d: number } | null = null;
  for (const [i] of full.cost) {
    const p = fromIdx(b.map, i);
    if (p.z !== z || unitAt(b, p)) continue;
    const d = Math.min(...goals.map((g) => distance(g, p)));
    if (!best || d < best.d) best = { p, d };
  }
  return best ? (approachTo(b, a, [best.p], budget) ?? step) : step;
}

/** How near the prisoner an enemy keeps it bound. */
const GUARD_CLEAR = 6;
/** A freed prisoner still to get out, if any. */
const escorting = (b: Battle) =>
  b.units.find((u) => u.kind === "hostage" && u.side === "agent" && onMapOk(u));
/** An enemy near the bound prisoner, if any. */
const guardNear = (b: Battle) => {
  const h = b.units.find((u) => u.kind === "hostage" && u.side === "neutral" && onMapOk(u));
  return h ? seenFoes(b).find((e) => distance(e, h) <= GUARD_CLEAR) : undefined;
};
/** How far round the prisoner the garrison is cleared before it's cut loose (freeing it brings
 *  the waves). */
const GARRISON = 14;
/** The nearest of the garrison still standing near the bound prisoner (its guard, and those
 *  about it: a player knows they're there, docs/design/levels.md), if any. */
const postGuard = (b: Battle) => {
  const h = b.units.find((u) => u.kind === "hostage" && u.side === "neutral" && onMapOk(u));
  if (!h) return undefined;
  return live(b)
    .filter((e) => !e.wave && distance(e, h) <= GARRISON)
    .sort((x, y) => distance(x, h) - distance(y, h))[0];
};

/** Onto a free tile of the way out, if one is in reach this turn (keeping the time to leave):
 *  approachTo stops beside a goal, not on it. */
function toLanding(b: Battle, a: Unit, note: (r: BattleEvent[] | string) => boolean): boolean {
  if (onLandingZone(b, a)) return false;
  const r = reach(b, a, a.tu - TU_COST.evacuate);
  const free = b.map.lz
    .filter((q) => !unitAt(b, q) && r.cost.has(idx(b.map, q.x, q.y, q.z)))
    .sort(
      (p, q) => r.cost.get(idx(b.map, p.x, p.y, p.z))! - r.cost.get(idx(b.map, q.x, q.y, q.z))!,
    )[0];
  return !!free && note(commandMove(b, a, free));
}

/** How far the box stands round the prisoner. */
const BOX = 2;
/** How far from the prisoner one of the box goes to deal with contact. */
const LEASH = 6;
/** How much ground (steps of the quickest way) the prisoner gives up for a covered tile. */
const COVER_GIVE = 2;
/** Contact: an enemy the team sees within this of the prisoner, or of the operative. */
const CONTACT = 12;

/** The box's places round `h`, front (toward the way out) first: front, back, the flanks, then
 *  the corners. */
function boxSlots(b: Battle, h: Unit, n: number): Pt3[] {
  const lz = b.map.lz.reduce((x, y) => (distance(y, h) < distance(x, h) ? y : x));
  const len = Math.hypot(lz.x - h.x, lz.y - h.y) || 1;
  const fx = (lz.x - h.x) / len,
    fy = (lz.y - h.y) / len;
  const rel = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];
  return rel.slice(0, Math.max(1, n)).map(([f, s]) => ({
    x: Math.round(h.x + BOX * (f! * fx - s! * fy)),
    y: Math.round(h.y + BOX * (f! * fy + s! * fx)),
    z: h.z,
  }));
}

/** `a`'s place in the box: places and operatives paired nearest first. */
function slotOf(b: Battle, h: Unit, a: Unit): Pt3 | null {
  const us = ours(b);
  const slots = boxSlots(b, h, us.length);
  const pairs = us
    .flatMap((u) => slots.map((s, i) => ({ u, i, d: distance(u, s) })))
    .sort((x, y) => x.d - y.d || x.i - y.i);
  const taken = new Set<number>();
  const placed = new Set<Unit>();
  for (const p of pairs) {
    if (taken.has(p.i) || placed.has(p.u)) continue;
    taken.add(p.i);
    placed.add(p.u);
    if (p.u === a) return slots[p.i]!;
  }
  return null;
}

/** Contact for one of the box: an enemy the team sees near the prisoner or near it. */
const contact = (b: Battle, a: Unit, h: Unit) =>
  seenFoes(b).some((e) => distance(e, h) <= CONTACT || distance(e, a) <= CONTACT);

/** To its place in the box (or the free tile in reach nearest it). */
function toSlot(
  b: Battle,
  a: Unit,
  h: Unit,
  budget: number,
  note: (r: BattleEvent[] | string) => boolean,
): boolean {
  const slot = slotOf(b, h, a);
  if (!slot || distance(a, slot) <= 1) return false;
  const r = reach(b, a, Math.max(0, budget));
  let best: { p: Pt3; d: number } | null = null;
  for (const [i] of r.cost) {
    const p = fromIdx(b.map, i);
    if (unitAt(b, p)) continue;
    const d = distance(p, slot);
    if (!best || d < best.d) best = { p, d };
  }
  if (!best || best.d >= distance(a, slot)) return false;
  return note(commandMove(b, a, best.p));
}

/**
 * A freed prisoner runs for the way out as fast as it can, inside the box: along the quickest way,
 * or a tile beside it: of those within COVER_GIVE steps of the furthest, the least exposed to the
 * enemies about (cover counts), else the one with cover from behind (where the waves come from),
 * else the furthest. The box keeps up round it.
 */
function prisoner(b: Battle, h: Unit, note: (r: BattleEvent[] | string) => boolean) {
  if (onLandingZone(b, h) && h.tu >= TU_COST.evacuate && note(commandEvacuate(b, h))) return;
  if (toLanding(b, h, note)) {
    if (h.tu >= TU_COST.evacuate) note(commandEvacuate(b, h));
    return;
  }
  const step = closeIn(b, h, b.map.lz, h.tu);
  if (!step?.path.length) return;
  const r = reach(b, h, h.tu);
  const lz = b.map.lz.reduce((x, y) => (distance(y, h) < distance(x, h) ? y : x));
  const behind = { x: 2 * h.x - lz.x, y: 2 * h.y - lz.y, z: h.z };
  const foes = live(b);
  const progress = new Map<number, number>();
  step.path.forEach((p, i) => {
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const k = idx(b.map, p.x + dx, p.y + dy, p.z);
        if (!r.cost.has(k) || unitAt(b, fromIdx(b.map, k))) continue;
        progress.set(k, Math.max(progress.get(k) ?? -1, i + 1 - (dx || dy ? 0.5 : 0)));
      }
  });
  const furthest = Math.max(0, ...progress.values());
  let best: { p: Pt3; v: number } | null = null;
  for (const [k, prog] of progress) {
    if (prog < furthest - COVER_GIVE) continue;
    const p = fromIdx(b.map, k);
    let exposure = 0;
    for (const e of foes)
      if (sees(b, e, p)) {
        const c = coverAgainst(b.map, p, e);
        exposure += c.flanked || !c.cover ? 25 : 25 - COVER_PENALTY[c.cover]! * 0.5;
      }
    const shelter = coverAgainst(b.map, p, behind).cover ? 5 : 0;
    const v = -exposure * 10 + shelter + prog;
    if (!best || v > best.v) best = { p, v };
  }
  if (best && !(best.p.x === h.x && best.p.y === h.y && best.p.z === h.z))
    note(commandMove(b, h, best.p));
}

export function tacticianTurn(b: Battle, log?: (e: BattleEvent[]) => void) {
  if (!started.has(b)) started.set(b, ours(b).length);
  const note = (r: BattleEvent[] | string) => (typeof r === "string" ? false : (log?.(r), true));
  const aim = aimOf(b);
  // A freed prisoner moves first, as fast as it can; the box forms round where it got to.
  const order = agents(b).sort(
    (x, y) => Number(y.kind === "hostage") - Number(x.kind === "hostage"),
  );
  for (const a of order) {
    if (b.result) return;
    if (!active(a) || isDown(a)) continue;
    if (a.kind === "drone") drone(b, a, note);
    else if (a.kind === "hostage") prisoner(b, a, note);
    else operative(b, a, aim, note);
  }
}

/** Plays a battle to its end (or `maxTurns`) as the tactician; `log` gets every event. */
export function playTactician(
  b: Battle,
  maxTurns = 40,
  log?: (e: BattleEvent[]) => void,
): BattleResult | null {
  for (let t = 0; t < maxTurns && !b.result; t++) {
    tacticianTurn(b, log);
    if (b.result) break;
    const ev = endTurn(b);
    log?.(ev);
  }
  return b.result;
}
