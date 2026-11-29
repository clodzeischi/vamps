// A player bot for the battlescape (tests and balance; docs/design/tactical.md).
// It plays like a careful beginner:
// * stabilize the fallen and finish a vampire in torpor in reach; else
//   reload when empty;
// * shoot the best target if the chance is decent (45%+), or once it has
//   moved, or when there's no time for anything better (an aimed shot if
//   that's all the time allows);
// * otherwise move once, keeping the time for a shot: to the reachable spot
//   that best mixes a shot at someone with cover against everyone who can
//   see it, or, with nobody in sight, along the way to the nearest enemy
//   (bodies first).
// It doesn't throw incendiaries, flank on purpose or use
// concealment, so a thoughtful player should do better. That's the loud bot;
// stealthTurn below plays the other way (docs/design/tactical.md, Bots).
import { approachTo } from "./ai";
import {
  active,
  agents,
  bodiesInReach,
  seenByAgents,
  seenTiles,
  tuCost,
  type BattleEvent,
  enemies,
  oddsAgainst,
  ready,
  sees,
  unitAt,
  visibleFoes,
  TU_COST,
  finishCost,
  type Battle,
  type BattleResult,
  type Unit,
} from "./battle";
import {
  bleederInReach,
  commandFinish,
  commandReload,
  commandStabilize,
  commandMove,
  commandShoot,
  setSneak,
  shotCost,
} from "./commands";
import { endTurn } from "./turns";
import { fromIdx, pathTo, reach, tilesAlong } from "./movement";
import { idx, type Pt3 } from "./map/map";
import { adjacent, coverAgainst, COVER_PENALTY, distance, WEAPONS } from "./rules";

/** How good a spot is for an agent: the best shot from it, less how exposed it is. */
function spotValue(b: Battle, a: Unit, p: Pt3): number | null {
  let shot = 0;
  let exposure = 0;
  let any = false;
  for (const e of enemies(b)) {
    if (e.torpor) continue;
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

export function botTurn(b: Battle, log?: (e: BattleEvent[]) => void) {
  const note = (r: BattleEvent[] | string) => {
    if (typeof r !== "string") log?.(r);
    return r;
  };
  for (const a of agents(b)) {
    let moved = false;
    for (let k = 0; k < 6 && ready(a) && !b.result; k++) {
      const snap = shotCost(a);
      const hurt = bleederInReach(b, a);
      if (hurt && a.tu >= TU_COST.stabilize) {
        note(commandStabilize(b, a, hurt));
        continue;
      }
      const body = bodiesInReach(b, a)[0];
      if (body && a.tu >= finishCost(b)) {
        note(commandFinish(b, a, body));
        continue;
      }
      if (WEAPONS[a.weapon].clip && a.ammo <= 0) {
        if (typeof note(commandReload(b, a)) === "string") break;
        continue;
      }
      const foes = visibleFoes(b, a).filter((f) => f.side === "enemy");
      const best = foes.sort(
        (x, y) => oddsAgainst(b, a, y).chance - oddsAgainst(b, a, x).chance,
      )[0];
      const chance = best ? oddsAgainst(b, a, best).chance : 0;
      // Shoot when it's worth it, or when there's no time to do anything better.
      if (best && a.tu >= snap && (chance >= 45 || moved || a.tu < snap * 2)) {
        const aimed = a.tu >= shotCost(a, "aimed") && a.tu < snap * 2;
        if (typeof note(commandShoot(b, a, best, aimed ? "aimed" : "snap")) === "string") break;
        continue;
      }
      if (moved) break;
      moved = true;
      // Move: a better firing position near by, keeping time for a shot, or closer.
      const r = reach(b, a, a.tu - snap);
      let spot: Pt3 | null = null;
      let value = best ? (spotValue(b, a, a) ?? -Infinity) + 5 : -Infinity;
      for (const [i] of r.cost) {
        const p = fromIdx(b.map, i);
        if (unitAt(b, p)) continue;
        const v = spotValue(b, a, p);
        if (v !== null && v > value) ((value = v), (spot = p));
      }
      if (!spot) {
        if (best) continue;
        const down = enemies(b).filter((e) => e.torpor > 0);
        spot = approachTo(b, a, down.length ? down : enemies(b), a.tu - snap)?.path.at(-1) ?? null;
      }
      if (!spot || typeof note(commandMove(b, a, spot)) === "string") break;
    }
  }
}

/** Plays a battle to its end (or `maxTurns`), loud or by stealth; `log` gets every event. */
export function playOut(
  b: Battle,
  maxTurns = 40,
  style: "loud" | "stealth" = "loud",
  log?: (e: BattleEvent[]) => void,
): BattleResult | null {
  for (let t = 0; t < maxTurns && !b.result; t++) {
    if (style === "stealth") stealthTurn(b, log);
    else botTurn(b, log);
    if (!b.result) {
      const ev = endTurn(b);
      log?.(ev);
    }
  }
  return b.result;
}

// ---------------------------------------------------------------------------
// The stealth bot: every agent sneaks. Concealed, it keeps off every tile an
// enemy in view sees (its path too), and:
// * with a blade, goes for a tile beside an enemy (behind it, out of its
//   cone) and takes it down; else edges closer unseen;
// * with a gun, shoots only a silent kill (a suppressed gun or a crossbow,
//   a target likely to drop, nobody else watching it); else moves unseen to
//   where it has such a shot, or closer.
// Found, it fights back if the shot is good, else slips out of sight to hide
// again. It finishes bodies (silent) and holds blades for reactions.

/**
 * Every tile an enemy can see (where a concealed agent shouldn't stand or
 * pass): those the team sees, and, scouting (a careful player's optics and
 * patience), every other within 20 tiles of an agent.
 */
function watched(b: Battle, scout: boolean): Set<number> {
  const out = new Set<number>();
  const near = (e: Unit) => agents(b).some((a) => distance(a, e) <= 20);
  for (const e of enemies(b))
    if (active(e) && (seenByAgents(b, e, e) || (scout && near(e))))
      for (const p of seenTiles(b, e)) out.add(idx(b.map, p.x, p.y, p.z));
  return out;
}

/** A shot that would drop `t` and that nobody else sees: silent. */
function silentShot(b: Battle, a: Unit, t: Unit, from: Pt3 = a): boolean {
  const w = WEAPONS[a.weapon];
  if (!w.suppressed || w.melee) return false;
  // The last of its pod: a survivor tells no one but itself.
  const alone = !enemies(b).some((o) => o !== t && o.pod === t.pod && active(o));
  if (!alone && t.hp + t.armour > w.damage[1] * 0.85) return false;
  if (oddsAgainst(b, a, t, from).chance < 55) return false;
  return !enemies(b).some((o) => o !== t && active(o) && sees(b, o, t));
}

/** Move `a` to the reachable tile (keeping `keep` TU) that `value` likes best, by a path no watched tile is on. */
function sneakTo(
  b: Battle,
  a: Unit,
  keep: number,
  value: (p: Pt3) => number | null,
  avoid: Set<number>,
  note: (r: BattleEvent[] | string) => boolean,
): boolean {
  const r = reach(b, a, a.tu - keep);
  let best: { p: Pt3; v: number } | null = null;
  for (const [i] of r.cost) {
    if (avoid.has(i)) continue;
    const p = fromIdx(b.map, i);
    if (unitAt(b, p)) continue;
    const v = value(p);
    if (v === null || (best && v <= best.v)) continue;
    const path = pathTo(b, r, p);
    if (!path || tilesAlong(a, path).some((s) => avoid.has(idx(b.map, s.p.x, s.p.y, s.p.z))))
      continue;
    best = { p, v };
  }
  if (!best) return false;
  return note(commandMove(b, a, best.p));
}

/** The stealth bot scouts: it knows what every enemy near sees (a careful player's patience). */
let SCOUT = true;
export const setScout = (on: boolean) => (SCOUT = on);

export function stealthTurn(b: Battle, log?: (e: BattleEvent[]) => void) {
  const note = (r: BattleEvent[] | string) => (typeof r === "string" ? false : (log?.(r), true));
  for (const a of agents(b)) {
    let moved = false;
    for (let k = 0; k < 6 && ready(a) && !b.result; k++) {
      const melee = !!WEAPONS[a.weapon].melee;
      const strike = melee ? tuCost(a, "melee") : shotCost(a);
      const body = bodiesInReach(b, a)[0];
      if (body && a.tu >= finishCost(b)) {
        note(commandFinish(b, a, body));
        continue;
      }
      if (WEAPONS[a.weapon].clip && a.ammo <= 0) {
        if (!note(commandReload(b, a))) break;
        continue;
      }
      const foes = visibleFoes(b, a).filter((f) => f.side === "enemy");
      const avoid = watched(b, SCOUT);
      // Sneak (quiet steps, guns held) once anyone is near; walk while they're far.
      const nearest = Math.min(
        ...enemies(b)
          .filter((e) => active(e))
          .map((e) => distance(e, a)),
      );
      setSneak(a, nearest <= 8);
      if (!a.concealed) {
        // Found: a good shot back, else out of sight.
        const best = foes.sort(
          (x, y) => oddsAgainst(b, a, y).chance - oddsAgainst(b, a, x).chance,
        )[0];
        if (best && a.tu >= strike && oddsAgainst(b, a, best).chance >= 40) {
          if (!note(commandShoot(b, a, best))) break;
          continue;
        }
        if (moved) break;
        moved = true;
        // Out of every watched tile, as far from them as it goes.
        const near = enemies(b).filter((e) => active(e));
        if (!sneakTo(b, a, 0, (p) => Math.min(...near.map((e) => distance(e, p))), avoid, note))
          break;
        continue;
      }
      if (melee) {
        const prey = foes.find((f) => adjacent(b.map, a, f));
        if (prey && a.tu >= strike) {
          if (!note(commandShoot(b, a, prey))) break;
          continue;
        }
      } else {
        const t = foes.find((f) => silentShot(b, a, f));
        if (t && a.tu >= shotCost(a, "aimed")) {
          if (!note(commandShoot(b, a, t, "aimed"))) break;
          continue;
        }
      }
      if (moved) break;
      moved = true;
      const targets = enemies(b).filter((e) => active(e));
      if (!targets.length) break;
      const keep = melee ? strike : shotCost(a, "aimed");
      // Nobody in view: along the way to the nearest (by path), as far as no watched tile is on it.
      if (!foes.length) {
        const step = approachTo(b, a, targets, a.tu - keep);
        const way = step ? tilesAlong(a, step.path).map((s) => s.p) : [];
        const stop = way.findIndex((p) => avoid.has(idx(b.map, p.x, p.y, p.z)));
        const to = (stop < 0 ? way : way.slice(0, stop)).filter((p) => !unitAt(b, p)).at(-1);
        if (to && note(commandMove(b, a, to))) continue;
      }
      const closest = (p: Pt3) => Math.min(...targets.map((e) => distance(e, p)));
      const ok = melee
        ? // Beside an enemy, out of its cone (behind it); else nearer, unseen.
          sneakTo(
            b,
            a,
            strike,
            (p) => {
              const beside = foes.find((f) => adjacent(b.map, p, f));
              return beside ? 100 : -closest(p);
            },
            avoid,
            note,
          )
        : // Where it has a silent shot; else nearer, unseen.
          sneakTo(
            b,
            a,
            shotCost(a, "aimed"),
            (p) => (foes.some((f) => silentShot(b, a, f, p)) ? 100 - closest(p) : -closest(p)),
            avoid,
            note,
          );
      if (!ok) break;
    }
    // Hidden, it holds its fire through the enemy's turn (sneaking: a blade still strikes).
    if (a.concealed) setSneak(a, true);
  }
}
