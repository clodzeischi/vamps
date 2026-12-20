// Harm: wounds, torpor, bleeding, fire, blasts, and the shots and blows that cause them.
import { T, tileAt, type Pt3 } from "./map/map";
import {
  coverAgainst,
  fireOf,
  FLANK_CRIT,
  lineOfSight,
  WEAPONS,
  type Crossing,
  type Fire,
  distance,
} from "./rules";
import { RESIST, TORPOR_BURN, UV_RESIST, type Body, type DamageClass } from "../data/ammo";
import {
  aimPoint,
  deviate,
  figureHeight,
  gunAt,
  muzzle,
  normals,
  trace,
  type Figure,
  DRONE_BODY,
  type M3,
  type Hole,
  type RayEnd,
  type ShotMode,
} from "./ballistics";
import { FIGURE, LEVEL_H, TILE } from "./map/geometry";
import { ITEMS, type ItemId } from "../data/equipment";
import type { Load } from "../sim/people/inventory";
import { RESEARCH_EFFECTS } from "../data/research";
import {
  type Battle,
  type Unit,
  type BattleEvent,
  TORPOR_TURNS,
  traits,
  seenByAgents,
  battleRng,
  SUN_DAMAGE,
  INCENDIARY,
  onMap,
  isDown,
  type ShotHit,
  aimFrom,
  coneOf,
  unitById,
  unitAt,
  active,
  critBonus,
  tileIndex,
  blowChance,
  oddsAgainst,
  SILVER,
  HAEMOLYTIC,
  isFeral,
  weak,
  notice,
  record,
  asleep,
  unstoppable,
  UV_ON_BAND,
  VAMPIRE_SEDATION,
} from "./battle";
import { silverRemarkable } from "../data/strains";
import {
  face,
  noise,
  expose,
  loudness,
  alertPod,
  sound,
  SOUND,
  heardEvent,
  witness,
} from "./movement";
import { wreckVehicles } from "./setup";
import { breakEdges, brittleAround, canonical, doorsAround, smash } from "./doors";
import { checkEnd } from "./turns";

/** Turns an agent bleeds before dying, unless stabilized. */
const BLEED_TURNS = 3;
/** Damage past 0 that kills outright (as does a critical hit). */
const OVERKILL = 18;
/** Turns a cold-torpor house sleeps longer. */
const COLD_TORPOR = 2;
/** Fire on a thin-skinned house. */
const THIN_SKIN = 1.5;

/** Bullets and claws take a unit to 0: an agent goes down (or dies, to a crit or a heavy blow); others die; a vampire falls into torpor. */
export function downed(b: Battle, t: Unit, crit = false, overkill = 0): BattleEvent[] {
  t.overwatch = false;
  if (t.kind === "agent" && !crit && overkill < OVERKILL) {
    t.bleeding = BLEED_TURNS;
    t.tu = 0;
    dropLoot(b, t);
    return [
      { kind: "torpor", unit: t.id, seen: true },
      { kind: "status", unit: t.id, text: "Down, bleeding", seen: true },
    ];
  }
  if (t.kind === "vampire") {
    const cold = weak(b, "cold-torpor") ? COLD_TORPOR : 0;
    t.torpor = unstoppable(t)
      ? 1
      : Math.max(
          1,
          (b.night ? TORPOR_TURNS.night : TORPOR_TURNS.day) - traits(b).riseSooner + cold,
        );
    t.tu = 0;
    return [
      { kind: "torpor", unit: t.id, seen: t.side === "agent" || seenByAgents(b, t) },
      ...(cold ? notice(b, "cold-torpor", t, "Deep torpor") : []),
    ];
  }
  t.alive = false;
  dropLoot(b, t);
  return [{ kind: "death", unit: t.id, ...(t.kind === "drone" ? { text: "Shot down" } : {}) }];
}

/** A carrier falls: the crate lies where they fell; and if they're dead, what they carried (not what they wear). */
export function dropLoot(b: Battle, u: Unit) {
  if (u.carrying) {
    u.carrying = false;
    for (const l of b.loot)
      if (l.by === u.id) Object.assign(l, { by: null, x: u.x, y: u.y, z: u.z });
  }
  if (u.alive) return;
  const ours = u.side === "agent";
  if (u.gear.weapon) dropItem(b, u, u.gear.weapon, { ammo: u.ammo, loaded: u.loaded }, ours);
  for (const x of u.gear.stowed) dropItem(b, u, x.item, x, ours);
  u.gear = {
    ...(u.gear.armour ? { armour: u.gear.armour } : {}),
    ...(u.gear.head ? { head: u.gear.head } : {}),
    stowed: [],
  };
  u.weapon = u.kind === "vampire" ? "claws" : "knife";
}

export function dropItem(b: Battle, at: Pt3, item: ItemId, load: Load = {}, ours: boolean) {
  b.floor.push({
    id: `i${b.nextItem++}`,
    item,
    x: at.x,
    y: at.y,
    z: at.z,
    ours,
    ...(load.ammo !== undefined ? { ammo: load.ammo } : {}),
    ...(load.loaded ? { loaded: load.loaded } : {}),
    ...(load.count !== undefined ? { count: load.count } : {}),
  });
}

/** Fire or sun: no armour, double to a vampire, and it finishes one for good. `heat` scales a fire's
 *  harm (an incendiary's flame, further off: heatAt). */
export function burn(b: Battle, t: Unit, why: "fire" | "sun", heat = 1): BattleEvent[] {
  const r = battleRng(b);
  const vampire = t.kind === "vampire";
  const seen = t.side === "agent" || seenByAgents(b, t);
  if (t.torpor > 0) {
    // A fire chars the body (ash once it's had enough); the sun takes it at once.
    if (why === "fire")
      return charBody(b, t, Math.max(1, Math.round(r.int(...INCENDIARY.damage) * heat)));
    if (unstoppable(t))
      return [{ kind: "status", unit: t.id, text: "The fire won't take her", seen }];
    t.alive = false;
    t.burnt = true;
    return [{ kind: "death", unit: t.id, text: "Ash" }];
  }
  const straw = why === "fire" && vampire && weak(b, "thin-skin");
  if (why === "fire") record(b, t, "fire", 1 - resistanceOf(b, t, "fire"));
  let damage =
    why === "sun"
      ? Math.max(1, Math.round(SUN_DAMAGE * traits(b).sun))
      : Math.round(
          r.int(...INCENDIARY.damage) *
            heat *
            (1 - resistanceOf(b, t, "fire")) *
            (straw ? THIN_SKIN : 1),
        );
  damage = Math.min(damage, t.hp);
  t.hp -= damage;
  const events: BattleEvent[] = [{ kind: "burn", unit: t.id, damage, why, seen }];
  if (straw) events.push(...notice(b, "thin-skin", t, "Burns like straw"));
  if (t.hp <= 0 && unstoppable(t)) events.push(...downed(b, t));
  else if (t.hp <= 0) {
    t.alive = false;
    if (vampire) t.burnt = true;
    dropLoot(b, t);
    events.push({ kind: "death", unit: t.id, text: vampire ? "Ash" : undefined });
  }
  return events;
}

/** Ultraviolet on a vampire (people are left alone): no armour, and what it drops is ash. A body in
 *  torpor burns away. Agnes, unsilenced, only goes down. */
export function uvBurn(b: Battle, t: Unit, damage: number): BattleEvent[] {
  if (t.kind !== "vampire" || !t.alive) return [];
  const seen = seenByAgents(b, t);
  if (t.torpor > 0) {
    if (unstoppable(t)) return [];
    t.alive = false;
    t.burnt = true;
    return [{ kind: "death", unit: t.id, text: "Ash" }];
  }
  damage = Math.min(Math.round(damage), t.hp);
  t.hp -= damage;
  const events: BattleEvent[] = [{ kind: "burn", unit: t.id, damage, why: "uv", seen }];
  if (t.hp <= 0) {
    if (unstoppable(t)) events.push(...downed(b, t));
    else {
      t.alive = false;
      t.burnt = true;
      dropLoot(b, t);
      events.push({ kind: "death", unit: t.id, text: "Ash" });
    }
  }
  return events;
}

/** The figures a round can hit: everyone on the map standing (bodies lying down are passed over). */
function figures(b: Battle): Figure[] {
  const out: Figure[] = [];
  for (const u of b.units) {
    if (!onMap(u) || u.torpor > 0 || isDown(u)) continue;
    out.push({
      id: u.id,
      x: u.x,
      y: u.y,
      z: u.z,
      h: figureHeight(b.map, u, u.kind),
      r: u.kind === "drone" ? DRONE_BODY.r : FIGURE.radius,
      ...(u.kind === "drone" ? { base: DRONE_BODY.base } : {}),
    });
  }
  return out;
}

/** Damage to a unit hit (a crit adds half; armour comes off), and what follows if it drops. */
/** The share of a class of harm this unit shrugs off (negative: more harm), by its body and its house. */
export function resistanceOf(b: Battle, t: Unit, cls: DamageClass): number {
  if (t.kind !== "vampire") return RESIST.person[cls];
  const body: Body =
    t.tier === "guard" || t.tier === "elder" ? "elite" : isFeral(t) ? "feral" : "vampire";
  if (cls === "uv") return UV_RESIST[b.bloodline] ?? RESIST[body].uv;
  // Silver: as hard as the house takes it (its strain's silver: 1 is the usual ×1.25).
  if (cls === "silver") return 1 - SILVER.vampire * (b.strain?.silver ?? 1);
  return RESIST[body][cls];
}

/**
 * Harm to `t` from `s`'s weapon (with the round loaded, or `f`): the crit,
 * the target's resistance to the round's class, then its armour as the round
 * takes it (hollow-point double, armour-piercing a third, UV none), and an
 * incendiary's fire share on top. UV dazzles people instead of hurting them.
 * Then what the round does besides: silver noticed, haemolytic harm keeping
 * a vampire down (and slowing one it doesn't drop), chelation, a silencer,
 * a tile set alight.
 */
export function wound(
  b: Battle,
  s: Unit,
  t: Unit,
  raw: number,
  crit: boolean,
  f: Fire = fireOf(s.weapon, s.loaded),
): { hit: ShotHit; events: BattleEvent[] } {
  let damage = crit ? Math.ceil(raw * 1.5) : raw;
  if (asleep(b, t)) t.alerted = true; // a hit wakes even a sleeper
  const vampire = t.kind === "vampire";
  // Ultraviolet: vampires burn (half as much again on gear tuned to their band); people are dazzled.
  if (f.class === "uv") {
    const band = WEAPONS[s.weapon].uv?.band;
    if (vampire) {
      const before = t.hp;
      const harm =
        damage *
        (band && b.strain?.band === band ? UV_ON_BAND : 1) *
        (1 - resistanceOf(b, t, "uv"));
      record(b, t, "uv", 1 - resistanceOf(b, t, "uv"));
      const events = uvBurn(b, t, Math.max(1, Math.round(harm)));
      return { hit: { unit: t.id, damage: before - Math.max(0, t.hp), crit }, events };
    }
    record(b, t, "uv", 0);
    const dazzled: BattleEvent[] = [];
    if (active(t)) {
      t.blind = Math.max(t.blind ?? 0, t.side === b.side ? 2 : 1);
      dazzled.push({ kind: "status", unit: t.id, text: "Blinded", seen: seenByAgents(b, t, t) });
    }
    return { hit: { unit: t.id, damage: 0, crit: false }, events: dazzled };
  }
  if (vampire && s.side === "agent") damage *= b.mods.vampireDamage;
  const vest = t.gear?.armour ? ITEMS[t.gear.armour].claws : undefined;
  if (vest !== undefined && s.kind === "vampire" && WEAPONS[s.weapon].melee) damage *= vest;
  const a = f.ammo;
  // What the team learns of it: as it was before a silencer strips its armour.
  record(b, t, f.class, 1 - resistanceOf(b, t, f.class), f.armour > 0 ? t.armour : undefined);
  if (f.fire) record(b, t, "fire", 1 - resistanceOf(b, t, "fire"));
  // A silencer of its own house (the Montségur silencer, bolt or knife, for Agnes): its armour goes,
  // and it stays down.
  const silences = a?.silences ?? WEAPONS[s.weapon].silences;
  const silenced =
    !!silences && vampire && !t.silenced && silences === (t.agnes ? "agnes" : b.bloodline);
  if (silenced) {
    t.silenced = true;
    t.doomed = true;
    t.armour = 0;
  }
  damage *= 1 - resistanceOf(b, t, f.class);
  damage = Math.max(1, Math.round(damage - t.armour * f.armour));
  if (f.fire) damage += Math.max(0, Math.round(f.fire * (1 - resistanceOf(b, t, "fire"))));
  const overkill = Math.max(0, damage - t.hp);
  damage = Math.min(t.hp, damage);
  t.hp -= damage;
  // Some rounds leave what they hit standing in fire for a turn.
  if (f.ignites) {
    const i = tileIndex(b, t);
    b.fire[i] = Math.max(b.fire[i] ?? 0, 1);
  }
  const seen: BattleEvent[] = silenced
    ? [{ kind: "status", unit: t.id, text: "Silenced", seen: seenByAgents(b, t, t) }]
    : [];
  const house = b.strain?.silver ?? 1;
  if (f.class === "silver" && vampire && silverRemarkable(house))
    seen.push(
      ...notice(b, "silver", t, house > 1 ? "The silver burns it" : "The silver barely marks it"),
    );
  // Chelation: the haem stripped from its blood, it goes feral for a while.
  if (vampire && a?.chelation && t.hp > 0 && !t.feral) {
    t.feralTurns = RESEARCH_EFFECTS.chelation;
    t.will = 0;
    seen.push({ kind: "status", unit: t.id, text: "Goes feral", seen: seenByAgents(b, t, t) });
  }
  // Haemolytic harm (rounds, coated blades and bolts): dropped, it won't rise; hit, it's slowed.
  if (vampire && f.class === "haemolytic") {
    if (t.hp <= 0) t.doomed = true;
    else {
      const clot = weak(b, "slow-clotting");
      t.slowed = Math.max(t.slowed ?? 0, clot ? HAEMOLYTIC.slowClotting : HAEMOLYTIC.slow);
      if (clot) seen.push(...notice(b, "slow-clotting", t, "It bleeds like the living"));
    }
  }
  // A broadhead: a person it cuts and doesn't drop bleeds out over its next turns (turns.ts), unless
  // an IFAK stops it.
  if (a?.bleeds && t.kind === "thrall" && t.hp > 0 && !t.haemorrhage) {
    t.haemorrhage = a.bleeds;
    seen.push({ kind: "status", unit: t.id, text: "Bleeding", seen: seenByAgents(b, t, t) });
  }
  const down = t.hp <= 0 ? downed(b, t, crit, overkill) : [];
  // A sedative bolt: after the hit, whatever it does.
  const under = a?.sedates && t.alive ? sedate(b, t, a.sedates) : [];
  return {
    hit: { unit: t.id, damage, crit },
    events: [...seen, ...down, ...under],
  };
}

/**
 * A sedative into an enemy (an injector, or a bolt's dose). The thralls'
 * sedative puts a thrall to sleep; vampires burn it off. The vampires' puts a
 * thrall to sleep too, and a vampire badly hurt into torpor (one in torpor
 * stays down longer, long enough to be taken alive); a fresher one fights it
 * and is only slowed. Agnes, unsilenced, shrugs off both.
 */
export function sedate(b: Battle, t: Unit, kind: "thrall" | "vampire"): BattleEvent[] {
  const seen = seenByAgents(b, t, t);
  const say = (text: string): BattleEvent => ({ kind: "status", unit: t.id, text, seen });
  if (t.kind !== "vampire") {
    if (!t.alive || isDown(t) || t.sedated || t.side !== "enemy") return [];
    t.sedated = true;
    t.overwatch = false;
    t.tu = 0;
    return [say("Sedated")];
  }
  if (kind !== "vampire") return [say("Burns it off")];
  if (unstoppable(t)) return [say("Her blood won't take it")];
  if (t.torpor > 0) {
    t.torpor += VAMPIRE_SEDATION.longer;
    return [say("Held under")];
  }
  if (t.hp <= t.maxHp * VAMPIRE_SEDATION.below) {
    t.hp = Math.max(1, t.hp);
    const events = downed(b, t);
    t.torpor += VAMPIRE_SEDATION.longer;
    return [...events, say("Sedated")];
  }
  t.slowed = Math.max(t.slowed ?? 0, VAMPIRE_SEDATION.slow);
  return [say("Fights it off")];
}

/**
 * Fire on a vampire's body in torpor: it chars, and is ash once fire has done
 * it TORPOR_BURN harm (an incendiary burst or a fire, not one round). Agnes,
 * unsilenced, doesn't burn.
 */
export function charBody(b: Battle, t: Unit, harm: number): BattleEvent[] {
  const seen = t.side === "agent" || seenByAgents(b, t);
  if (unstoppable(t))
    return [{ kind: "status", unit: t.id, text: "The fire won't take her", seen }];
  t.charred = (t.charred ?? 0) + Math.max(0, Math.round(harm * (1 - resistanceOf(b, t, "fire"))));
  if (t.charred < TORPOR_BURN) return [{ kind: "status", unit: t.id, text: "Smoulders", seen }];
  t.alive = false;
  t.burnt = true;
  return [{ kind: "death", unit: t.id, text: "Burned" }];
}

/**
 * One round (or a shotgun's load) from `s` at a point: each pellet leaves
 * the muzzle in a random direction in the cone and hits whatever it meets
 * first (ballistics.ts). Glass and windows on the way break. Damage goes to
 * whoever was hit, friend or foe; a crit is rolled once a unit hit (more if
 * it was flanked from where the shot came). The caller has paid the TU.
 */
export function fire(
  b: Battle,
  s: Unit,
  aim: M3,
  aimTile: Pt3,
  target: Unit | null,
  reaction: boolean,
  mode: ShotMode,
  /** At a spot the shooter can't see: the cone ×BLIND_SHOT_CONE. */
  blindShot = false,
): BattleEvent[] {
  const r = battleRng(b);
  const f = fireOf(s.weapon, s.loaded);
  // The round loaded decides pellets and blast, not the gun's plain round (a slug: one ball).
  const w = {
    ...WEAPONS[s.weapon],
    ...f,
    pellets: f.pellets,
    pelletSpread: f.pelletSpread,
    blast: f.blast,
  };
  const origin = target ? aimFrom(b, s, target) : aimFrom(b, s, aimTile);
  const from = gunAt(b.map, s, origin, s.kind);
  const sigma = coneOf(b, s, mode, reaction, distance(origin, aimTile), blindShot);
  face(s, aimTile);
  if (w.clip) s.ammo = Math.max(0, s.ammo - 1);
  const figs = figures(b);
  const pellets = w.pellets ?? 1;
  const pelletSigma = ((w.pelletSpread ?? 0) * Math.PI) / 180;
  // The shot's own error, then each pellet's scatter about it.
  const [ea, eu] = normals(() => r.next());
  const rays: M3[] = [];
  const ends: RayEnd[] = [];
  const holes: Hole[] = [];
  /** Edges the rounds broke, through them or into them (glass, fences). */
  const broke: Crossing[] = [];
  /** Closed doors a shotgun's pellets struck: blown in. */
  const breached: Crossing[] = [];
  const raw = new Map<string, number>();
  let landed: Pt3 | null = null;
  // Shooting at a body in torpor: the rounds that land on its tile char it (incendiary).
  let onBody = 0;
  for (let k = 0; k < pellets; k++) {
    const [pa, pu] = pellets > 1 ? normals(() => r.next()) : [0, 0];
    const dir = deviate(from, aim, sigma * ea + pelletSigma * pa, sigma * eu + pelletSigma * pu);
    const impact = trace(b.map, from, dir, figs, s.id, !!w.blast, undefined, f.walls ?? 0);
    rays.push(impact.at);
    if (impact.holes) holes.push(...impact.holes);
    ends.push({ struck: impact.struck, n: impact.n });
    broke.push(...impact.broke);
    if (impact.door && pellets > 1) breached.push(impact.door);
    // A rocket goes off where it stops (on whoever it struck); its hurt is the blast's.
    if (w.blast)
      landed = impact.unit ? { ...unitById(b, impact.unit)! } : landing(b, impact.at, dir);
    else if (impact.unit)
      raw.set(impact.unit, (raw.get(impact.unit) ?? 0) + r.int(w.damage[0], w.damage[1]));
    else if (target && target.torpor > 0 && f.fire) {
      const at = landing(b, impact.at, dir);
      if (at && at.x === target.x && at.y === target.y && at.z === target.z) onBody++;
    }
  }
  const blastTilesHit = landed && w.blast ? blastArea(b, landed, w.blast.radius) : [];
  for (const { q, d } of blastTilesHit) {
    const v = unitAt(b, q);
    // In full at the centre, two-thirds a tile out, a third at the edge.
    if (v && active(v))
      raw.set(
        v.id,
        Math.max(
          raw.get(v.id) ?? 0,
          r.int(w.damage[0], w.damage[1]) * [1, 0.65, 0.35][Math.min(2, d)]!,
        ),
      );
  }
  const hits: ShotHit[] = [];
  const after: BattleEvent[] = [];
  for (const [id, dmg] of raw) {
    const t = unitById(b, id)!;
    const flanked = coverAgainst(b.map, t, origin).flanked;
    const crit = r.next() * 100 < w.crit + critBonus(s) + (flanked ? FLANK_CRIT : 0) && !reaction;
    // A blast's harm is its own class (anti-personnel: flechettes); a round's is the round's.
    const blastF = landed && f.blast ? { ...f, class: f.blast.class ?? "blast" } : f;
    const res = wound(b, s, t, Math.max(1, Math.round(dmg)), crit, blastF);
    hits.push(res.hit);
    after.push(...res.events);
  }
  if (onBody && target) after.push(...charBody(b, target, onBody * (f.fire ?? 0)));
  const struck = hits.map((h) => unitById(b, h.unit)!);
  const seen =
    s.side === "agent" || struck.some((t) => t.side === "agent") || seenByAgents(b, s, s);
  s.hidden = false; // striking gives a Jade killer away
  const lean = origin.x !== s.x || origin.y !== s.y ? origin : undefined;
  const blasted: BattleEvent[] = [];
  if (landed) {
    const tiles = blastTilesHit.map((x) => x.q);
    // The ground it reached burns for a turn; the glass round it goes.
    for (const q of tiles) b.fire[tileIndex(b, q)] = Math.max(b.fire[tileIndex(b, q)] ?? 0, 1);
    wreckVehicles(b.map, tiles);
    blasted.push(
      {
        kind: "blast",
        unit: s.id,
        at: landed,
        tiles,
        seen: seen || tiles.some((q) => seenByAgents(b, q)),
      },
      ...breakEdges(b, brittleAround(b, tiles, "blast"), landed),
      ...smash(b, doorsAround(b, tiles), landed),
      ...noise(b, landed),
    );
  }
  const events: BattleEvent[] = [
    {
      kind: "shot",
      unit: s.id,
      weapon: s.weapon,
      target: target?.id,
      from,
      aim,
      rays,
      ends,
      ...(holes.length ? { holes } : {}),
      hits,
      reaction,
      melee: false,
      seen,
      lean,
      ...(mode === "burst" ? { burst: true } : {}),
    },
    ...breakEdges(b, dedupe(broke), origin),
    ...smash(b, dedupe(breached), origin),
    ...blasted,
    ...after,
  ];
  // A suppressed shot that drops what it hit is unheard: no one is the wiser.
  const silent = !!w.suppressed && struck.length > 0 && struck.every((t) => !active(t));
  if (s.side === "agent" && !silent)
    events.push(...expose(b, s, s, w.suppressed ? 0 : loudness(b), [target, ...struck]));
  // Being shot at wakes the target's pod (and anyone hit); gunfire wakes those near.
  for (const t of new Set([target, ...struck]))
    if (t && t.side === "enemy" && !silent) events.push(...alertPod(b, t.pod, s));
  // Whoever sees a comrade hit or fall, silent or not, knows.
  for (const t of new Set(struck)) if (t.side === "enemy") events.push(...witness(b, t));
  if (!w.suppressed) events.push(...noise(b, s, s));
  events.push(...checkEnd(b));
  return events;
}

/**
 * The tile a round stopped in (`at`, metres, along `dir`): stepped back a
 * little, so a wall's face gives the tile before it. Null if it flew off the
 * map (a rocket that does goes off somewhere else).
 */
function landing(b: Battle, at: M3, dir: M3): Pt3 | null {
  const len = Math.hypot(dir.x, dir.y, dir.z) || 1;
  const p = {
    x: at.x - (dir.x / len) * 0.3,
    y: at.y - (dir.y / len) * 0.3,
    z: at.z - (dir.z / len) * 0.3,
  };
  const q = {
    x: Math.floor(p.x / TILE),
    y: Math.floor(p.z / TILE),
    z: Math.max(0, Math.floor(p.y / LEVEL_H)),
  };
  return q.x >= 0 && q.y >= 0 && q.x < b.map.w && q.y < b.map.h && q.z < b.map.levels ? q : null;
}

/** The tiles a blast at `p` reaches, out to `radius` (rings: d 0, 1, 2…), on its level, not through walls. */
export function blastArea(b: Battle, p: Pt3, radius: number): { q: Pt3; d: number }[] {
  const out: { q: Pt3; d: number }[] = [];
  for (let dy = -radius; dy <= radius; dy++)
    for (let dx = -radius; dx <= radius; dx++) {
      const q = { x: p.x + dx, y: p.y + dy, z: p.z };
      if (q.x < 0 || q.y < 0 || q.x >= b.map.w || q.y >= b.map.h) continue;
      const t = tileAt(b.map, q.x, q.y, q.z);
      if (t !== T.VOID && t !== T.WALL && lineOfSight(b.map, p, q))
        out.push({ q, d: Math.max(Math.abs(dx), Math.abs(dy)) });
    }
  return out;
}

/** Each pane once. */
function dedupe(panes: Crossing[]): Crossing[] {
  const out = new Map<string, Crossing>();
  for (const c of panes.map(canonical)) out.set(`${c.x},${c.y},${c.z},${c.dx},${c.dy}`, c);
  return [...out.values()];
}

/**
 * One attack on a unit: a blow (rolled on the attacker's aim; it's next to
 * it), or a round fired at what shows of it. The caller has paid its TU.
 */
/**
 * A burst at `t`: all the weapon's rounds (or what's left in the clip), each
 * its own flight; once the target drops, the rest go on at where it stood
 * (a machine gun's burst runs its length).
 */
export function burst(b: Battle, s: Unit, t: Unit, reaction = false): BattleEvent[] {
  const w = WEAPONS[s.weapon];
  const at = aimPoint(b.map, t, t.kind, aimFrom(b, s, t));
  const tile = { x: t.x, y: t.y, z: t.z };
  const events: BattleEvent[] = [];
  for (let i = 0; i < w.burst && (!w.clip || s.ammo > 0); i++)
    events.push(
      ...(active(t)
        ? attack(b, s, t, reaction, "burst")
        : fire(b, s, at, tile, null, reaction, "burst")),
    );
  // A battle won (or lost) mid-burst ends once the burst has: the rounds play as one.
  return [...events.filter((e) => e.kind !== "end"), ...events.filter((e) => e.kind === "end")];
}

export function attack(
  b: Battle,
  s: Unit,
  t: Unit,
  reaction = false,
  mode: ShotMode = "snap",
): BattleEvent[] {
  const w = WEAPONS[s.weapon];
  if (!w.melee)
    return fire(b, s, aimPoint(b.map, t, t.kind, aimFrom(b, s, t)), t, t, reaction, mode);
  const r = battleRng(b);
  face(s, t);
  // A takedown: a blow from an agent the target knows nothing of always lands. A person dies of
  // any blade; a vampire takes a critical from a plain one, and a coated blade drops it for good.
  const takedown = s.side === "agent" && !!s.concealed && t.side === "enemy";
  const drops = takedown && (t.kind !== "vampire" || !!w.coated);
  const hitRoll = takedown || r.next() * 100 < blowChance(s);
  const crit =
    (takedown && t.kind === "vampire") ||
    (hitRoll && r.next() * 100 < oddsAgainst(b, s, t, s, reaction).crit && !reaction);
  const hits: ShotHit[] = [];
  const after: BattleEvent[] = [];
  if (hitRoll) {
    const roll = r.int(w.damage[0], w.damage[1]);
    // Enough to drop it whatever it resists (a person shrugs off half a coated blade's harm), armour too.
    const damage = drops ? Math.max(roll, (t.hp + t.armour) * 4) : roll;
    const res = wound(b, s, t, damage, crit);
    hits.push(res.hit);
    after.push(...res.events);
  }
  const seen = s.side === "agent" || t.side === "agent" || seenByAgents(b, s, s);
  s.hidden = false;
  const from = muzzle(s, s.kind),
    aim = aimPoint(b.map, t, t.kind, s);
  const events: BattleEvent[] = [
    {
      kind: "shot",
      unit: s.id,
      weapon: s.weapon,
      target: t.id,
      from,
      aim,
      rays: [aim],
      hits,
      reaction,
      melee: true,
      seen,
    },
    ...after,
  ];
  // Whoever sees it struck knows; a blow that drops its target is otherwise silent.
  if (t.side === "enemy") events.push(...witness(b, t));
  if (active(t)) {
    if (s.side === "agent") events.push(...expose(b, s, s, SOUND.blow, [t]));
    if (t.side === "enemy") events.push(...alertPod(b, t.pod));
    if (sound(b, s, SOUND.blow, s)) events.push(heardEvent(s));
  }
  events.push(...checkEnd(b));
  return events;
}
