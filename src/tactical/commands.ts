// Commands, the player's and the AI's: each checks what blocks it, then returns the events it caused for the view to play back.
import { startWaves } from "./waves";
import { T, tileAt, type Pt3 } from "./map/map";
import { adjacent, distance, fireOf, lineOfSight, weaponReach, WEAPONS } from "./rules";
import { aimPoint, pointAim, type M3, type ShotMode } from "./ballistics";
import { throwFlight } from "./throwing";
import {
  ITEMS,
  MEDKIT_HEAL,
  SAMPLE_HOUSES,
  sampleId,
  type ItemId,
  type SampleHouse,
} from "../data/equipment";
import { stowAnywhere, stowedOf, unload, type Stowed } from "../sim/people/inventory";
import { AMMO, CALIBRES, isAmmo, type AmmoId } from "../data/ammo";
import {
  type Unit,
  type Battle,
  type BattleEvent,
  type ShotHit,
  tuCost,
  weaponTu,
  fireMode,
  visibleFoes,
  inReach,
  active,
  aimFrom,
  hostile,
  unitAt,
  TU_COST,
  bodiesInReach,
  sleepersInReach,
  onMap,
  RUMMAGE_TU,
  INCENDIARY,
  UV_FLARE,
  SPARKLE,
  battleRng,
  TRACKER,
  ISR,
  finishCost,
  unstoppable,
  FLASHBANG,
  FRAG,
  STROBE,
  weak,
  notice,
  enemies,
  tileIndex,
  leanFor,
  agents,
  canCrouch,
  canReact,
  seenByAgents,
  sees,
  sightBlocker,
  aimingFrom,
} from "./battle";
import {
  canStand,
  reach,
  tuTo,
  pathTo,
  walk,
  face,
  expose,
  loudness,
  noise,
  alertPod,
  wakeWhoSpots,
  witness,
} from "./movement";
import { attack, blastArea, burst, fire, burn, dropItem, sedate, uvBurn, wound } from "./harm";
import { checkEnd } from "./turns";
import { canHover, DRONE_ONLY } from "./drones";
import { wreckVehicles } from "./setup";
import { breakEdges, brittleAround, doorsAround, smash } from "./doors";

export type CommandError = string;

/** Not enough time: the message for a command this unit can't afford. */
export const short = (u: Unit, need: number) =>
  u.tu >= need ? null : `Needs ${need} TU (${u.tu} left)`;
/** Holding: a unit on overwatch or hunkered down has finished its turn. */
export const holding = (u: Unit) => (u.overwatch ? "Holding for reaction fire" : null);

export function commandMove(b: Battle, u: Unit, to: Pt3): BattleEvent[] | CommandError {
  if (b.result) return "The battle is over";
  const hold = holding(u);
  if (hold) return hold;
  if (!(u.kind === "drone" ? canHover(b, to) : canStand(b, to)))
    return u.kind === "drone" ? "Can't fly there" : "Can't stand there";
  const r = reach(b, u);
  const cost = tuTo(b, r, to);
  if (cost === undefined || cost > u.tu) return "Out of reach";
  const path = pathTo(b, r, to)!;
  u.tu -= cost;
  return walk(b, u, path, cost);
}

/** What a shot (or a blow, for a blade or claws) costs this unit. */
export const shotCost = (u: Unit, mode: ShotMode = "snap") => weaponTu(u, fireMode(u, mode));

export function commandShoot(
  b: Battle,
  u: Unit,
  t: Unit,
  mode: ShotMode = "snap",
): BattleEvent[] | CommandError {
  if (u.kind === "drone") return DRONE_ONLY;
  if (b.result) return "The battle is over";
  const hold = holding(u);
  if (hold) return hold;
  // A body in torpor: only fire is worth shooting at it (incendiary rounds char it to ash), or
  // the Montségur silencer, at hers.
  const burns = t.torpor > 0 && t.kind === "vampire" && !!fireOf(u.weapon, u.loaded).fire;
  const ends = t.torpor > 0 && !!t.agnes && silencesAgnes(u);
  if (t.torpor > 0 && !burns && !ends)
    return t.agnes && unstoppable(t)
      ? "Only the Montségur silencer ends her: a bolt, or the knife"
      : "It's down: finish it, or burn it (incendiary rounds)";
  if (WEAPONS[u.weapon].clip && u.ammo <= 0) return "Out of ammunition: reload";
  mode = fireMode(u, mode);
  const need = shotCost(u, mode);
  const tired = short(u, need);
  if (tired) return tired;
  // In its sight once it turns to it, and seen by the team.
  const down = burns || ends;
  const inSight = down
    ? sees(b, { ...u, facing: undefined }, t) && seenByAgents(b, t)
    : visibleFoes(b, u).includes(t);
  if (!inSight) return (!down && sightBlocker(b, u, t)) || "Can't see it";
  if (!inReach(b, u, t)) return WEAPONS[u.weapon].melee ? "Not within reach" : "Out of range";
  u.tu -= need;
  if (ends) return endAgnes(b, u, t);
  if (mode !== "burst" || !WEAPONS[u.weapon].burst)
    return attack(b, u, t, false, mode === "burst" ? "snap" : mode);
  return burst(b, u, t);
}

/**
 * Ours and bystanders near the line of fire from `u` to a spot: within
 * about a tile of the line, from the muzzle to a little past the aim, on
 * the shooter's or the target's level. For a warning before firing.
 */
export function atRisk(b: Battle, u: Unit, p: Pt3): Unit[] {
  const o = aimFrom(b, u, p);
  const dx = p.x - o.x,
    dy = p.y - o.y,
    len2 = dx * dx + dy * dy;
  if (len2 < 1e-9) return [];
  return b.units.filter((v) => {
    if (v === u || !active(v) || hostile(u, v) || (v.z !== o.z && v.z !== p.z)) return false;
    if (v.x === p.x && v.y === p.y && v.z === p.z) return false;
    const t = ((v.x - o.x) * dx + (v.y - o.y) * dy) / len2;
    if (t <= 0 || t > 1.3) return false;
    const off = Math.abs((v.x - o.x) * dy - (v.y - o.y) * dx) / Math.sqrt(len2);
    return off < 0.9;
  });
}

/** Why `u` can't force a shot at the spot `p` (null: it can). */
export function forceBlocker(b: Battle, u: Unit, p: Pt3, mode: ShotMode = "snap"): string | null {
  if (b.result) return "The battle is over";
  const hold = holding(u);
  if (hold) return hold;
  if (WEAPONS[u.weapon].melee) return "Nothing to fire";
  if (WEAPONS[u.weapon].clip && u.ammo <= 0) return "Out of ammunition: reload";
  const tired = short(u, shotCost(u, mode));
  if (tired) return tired;
  if (p.x === u.x && p.y === u.y && p.z === u.z) return "Not at your own feet";
  if (distance(u, p) > weaponReach(u.weapon)) return "Out of range";
  return null;
}

/** Force fire at `p` would be blind: `u`, turned to it, doesn't see the spot (or who hides there). */
export const forceIsBlind = (b: Battle, u: Unit, p: Pt3) => {
  const there = unitAt(b, p);
  return !sees(b, aimingFrom(u), p, there && active(there) ? there : undefined);
};

/**
 * Force fire: a shot at a spot, not a unit (glass to break, the doorway
 * behind an enemy, a corner a vampire will come round). It aims at chest
 * height over that tile, or at whoever stands there; the rounds fly as any
 * other's and hit what they meet. It needn't be seen.
 */
export function commandShootAt(
  b: Battle,
  u: Unit,
  p: Pt3,
  mode: ShotMode = "snap",
): BattleEvent[] | CommandError {
  if (u.kind === "drone") return DRONE_ONLY;
  const blocker = forceBlocker(b, u, p, mode);
  if (blocker) return blocker;
  mode = fireMode(u, mode);
  u.tu -= shotCost(u, mode);
  const there = unitAt(b, p);
  // A spot it can't see (in the dark, beyond its sight): a blind shot at the spot, not at
  // whoever may be there, and wider (the rule: a shot reaches as far as the shooter sees).
  const blind = forceIsBlind(b, u, p);
  const aim = (q: Unit | undefined) =>
    !blind && q && active(q) ? aimPoint(b.map, q, q.kind, aimFrom(b, u, q)) : pointAim(p);
  const rounds = mode === "burst" && WEAPONS[u.weapon].burst ? WEAPONS[u.weapon].burst : 1;
  const events: BattleEvent[] = [];
  for (let i = 0; i < rounds && (i === 0 || u.ammo > 0); i++)
    events.push(...fire(b, u, aim(there), p, null, false, rounds > 1 ? "burst" : mode, blind));
  return events;
}

/** The haemolytic agent: a vampire in torpor next to the agent is finished. Quiet. */
export function commandFinish(b: Battle, u: Unit, t: Unit): BattleEvent[] | CommandError {
  if (u.kind === "drone") return DRONE_ONLY;
  const tired = holding(u) ?? short(u, finishCost(b));
  if (tired) return tired;
  if (t.torpor <= 0) return "Not in torpor";
  // Her, unsilenced: only the Montségur knife in hand (or its bolt, shot) ends her.
  if (unstoppable(t) && !(WEAPONS[u.weapon].silences === "agnes"))
    return "Only the Montségur silencer ends her: a bolt, or the knife";
  if (!bodiesInReach(b, u).includes(t)) return "Get next to it first";
  if (t.agnes) {
    u.tu -= finishCost(b);
    return endAgnes(b, u, t);
  }
  u.tu -= finishCost(b);
  t.alive = false;
  face(u, t);
  return [{ kind: "death", unit: t.id, text: "Finished" }, ...checkEnd(b)];
}

/** The Montségur silencer in hand: the knife, or a crossbow loaded with its bolt. */
export const silencesAgnes = (u: Unit) =>
  WEAPONS[u.weapon].silences === "agnes" ||
  (!!WEAPONS[u.weapon].clip && u.ammo > 0 && fireOf(u.weapon, u.loaded).ammo?.silences === "agnes");

/** Agnes in torpor, the Montségur silencer driven or shot into her: she never rises. */
function endAgnes(b: Battle, u: Unit, t: Unit): BattleEvent[] {
  if (WEAPONS[u.weapon].clip) u.ammo = Math.max(0, u.ammo - 1);
  t.silenced = true;
  t.alive = false;
  face(u, t);
  return [{ kind: "death", unit: t.id, text: "Silenced for good" }, ...checkEnd(b)];
}

/** The prisoner, next to this agent and still bound. */
export const prisonerInReach = (b: Battle, u: Unit) =>
  b.units.find(
    (o) => o.kind === "hostage" && o.side === "neutral" && onMap(o) && adjacent(b.map, u, o),
  );

/** Cut the prisoner loose: from the next turn they move with the team, and must get out alive. */
export function commandFree(b: Battle, u: Unit, h: Unit): BattleEvent[] | CommandError {
  if (u.kind === "drone") return DRONE_ONLY;
  const tired = holding(u) ?? short(u, TU_COST.free);
  if (tired) return tired;
  if (prisonerInReach(b, u) !== h) return "Get next to them first";
  u.tu -= TU_COST.free;
  h.side = "agent";
  h.tu = 0;
  h.alerted = true;
  // The house knows: it sends more of its own, from the edges (waves.ts).
  startWaves(b);
  return [{ kind: "status", unit: h.id, text: "Freed", seen: true }];
}

/** A downed agent next to this one, bleeding. */
export const bleederInReach = (b: Battle, u: Unit) =>
  b.units.find((o) => o.kind === "agent" && o.alive && o.bleeding > 0 && adjacent(b.map, u, o));

/** Field dressing: the bleeding stops. Still down, but alive. */
export function commandStabilize(b: Battle, u: Unit, t: Unit): BattleEvent[] | CommandError {
  if (u.kind === "drone") return DRONE_ONLY;
  const tired = holding(u) ?? short(u, TU_COST.stabilize);
  if (tired) return tired;
  if (bleederInReach(b, u) !== t) return "Get next to them first";
  u.tu -= TU_COST.stabilize;
  t.bleeding = 0;
  t.stable = true;
  return [{ kind: "status", unit: t.id, text: "Stabilized", seen: true }];
}

/** Bind a vampire in torpor (or a sedated thrall) and carry it off: a captive, if a base has a cell for it. */
export function commandCapture(b: Battle, u: Unit, t: Unit): BattleEvent[] | CommandError {
  if (u.kind === "drone") return DRONE_ONLY;
  const tired = holding(u) ?? short(u, TU_COST.capture);
  if (tired) return tired;
  if (t.sedated) {
    if (!sleepersInReach(b, u).includes(t)) return "Get next to them first";
    u.tu -= TU_COST.capture;
    t.captured = true;
    face(u, t);
    return [{ kind: "status", unit: t.id, text: "Taken alive", seen: true }, ...checkEnd(b)];
  }
  if (t.torpor <= 0) return "Not in torpor";
  if (unstoppable(t)) return "Her blood won't take it";
  if (!bodiesInReach(b, u).includes(t)) return "Get next to it first";
  u.tu -= TU_COST.capture;
  t.captured = true;
  face(u, t);
  return [{ kind: "status", unit: t.id, text: "Taken alive", seen: true }, ...checkEnd(b)];
}

/** Enemies next to this unit a sedative can go into: up, or a vampire in torpor (not one already asleep). */
export const injectable = (b: Battle, u: Unit) =>
  b.units.filter(
    (o) => o.side === "enemy" && onMap(o) && !o.sedated && !o.captured && adjacent(b.map, u, o),
  );

/** The injector it would use (the one given, or the first sedative, pockets first), and the cost. */
export function injectPlan(u: Unit, what?: ItemId): { kit: Stowed; cost: number } | null {
  const k = stowedOf(u.gear, (x) => (what ? x === what : ITEMS[x].use === "inject"))[0];
  return k ? { kit: k, cost: TU_COST.inject + (k.in === "pack" ? RUMMAGE_TU : 0) } : null;
}

export function injectBlocker(b: Battle, u: Unit, t: Unit, what?: ItemId): string | null {
  const plan = injectPlan(u, what);
  if (!plan) return "No sedative";
  const tired = holding(u) ?? short(u, plan.cost);
  if (tired) return tired;
  if (!injectable(b, u).includes(t)) return "Get next to it first";
  return null;
}

/** A sedative injector into an enemy next to us (harm.ts sedate). Used up. */
export function commandInject(
  b: Battle,
  u: Unit,
  t: Unit,
  what?: ItemId,
): BattleEvent[] | CommandError {
  if (u.kind === "drone") return DRONE_ONLY;
  const why = injectBlocker(b, u, t, what);
  if (why) return why;
  const plan = injectPlan(u, what)!;
  u.tu -= plan.cost;
  u.gear.stowed = u.gear.stowed.filter((x) => x !== plan.kit);
  face(u, t);
  return [...sedate(b, t, ITEMS[plan.kit.item].sedates ?? "thrall"), ...checkEnd(b)];
}

/** What can be thrown from the pockets and the backpack. */
export type Throwable = "incendiary" | "uv-flare" | "flashbang" | "strobe" | "sparkle" | "frag";
const THROW_WORDS: Record<Throwable, string> = {
  incendiary: "No incendiaries left",
  "uv-flare": "No UV flares left",
  flashbang: "No flashbangs left",
  strobe: "No strobes left",
  sparkle: "No Sparkles left",
  frag: "No grenades left",
};

/** The grenade it would throw (the one given, or the first of its kind, pockets first), and the cost. */
function throwPlan(
  u: Unit,
  what: Throwable | Stowed = "incendiary",
): { grenade: Stowed; cost: number } | null {
  const g =
    typeof what === "object"
      ? u.gear.stowed.includes(what)
        ? what
        : undefined
      : stowedOf(u.gear, (x) => x === what)[0];
  return g ? { grenade: g, cost: tuCost("throw") + (g.in === "pack" ? RUMMAGE_TU : 0) } : null;
}

export function throwBlocker(
  b: Battle,
  u: Unit,
  p: Pt3,
  what: Throwable | Stowed = "incendiary",
): string | null {
  const plan = throwPlan(u, what);
  if (!plan) return THROW_WORDS[typeof what === "object" ? (what.item as Throwable) : what];
  const tired = holding(u) ?? short(u, plan.cost);
  if (tired) return tired;
  const t = tileAt(b.map, p.x, p.y, p.z);
  if (t === T.VOID || t === T.WALL)
    return plan.grenade.item === "incendiary" ? "Nothing to burn there" : "Nowhere to land";
  if (distance(u, p) > INCENDIARY.range) return "Too far to throw";
  return null;
}

/** The tiles a UV flare lights: within its radius, open, and in sight of where it lands. */
export function flareTiles(b: Battle, p: Pt3, r = UV_FLARE.radius): Pt3[] {
  const out: Pt3[] = [];
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++) {
      const q = { x: p.x + dx, y: p.y + dy, z: p.z };
      const t = tileAt(b.map, q.x, q.y, q.z);
      if (dx * dx + dy * dy > r * r + 1) continue;
      if (t !== T.VOID && t !== T.WALL && lineOfSight(b.map, p, q)) out.push(q);
    }
  return out;
}

/** What a grenade landing at `p` reaches (the tiles, and how far that is, in tiles), for the view. */
export function throwReach(b: Battle, item: Throwable, p: Pt3): { tiles: Pt3[]; radius: number } {
  switch (item) {
    case "uv-flare":
      return { tiles: flareTiles(b, p), radius: UV_FLARE.radius };
    case "flashbang":
      return { tiles: flareTiles(b, p, FLASHBANG.radius), radius: FLASHBANG.radius };
    case "strobe":
      return { tiles: flareTiles(b, p, STROBE.range), radius: STROBE.range };
    case "sparkle":
      return { tiles: flareTiles(b, p, SPARKLE.radius), radius: SPARKLE.radius };
    case "frag":
      return { tiles: blastArea(b, p, FRAG.radius).map((x) => x.q), radius: FRAG.radius };
    case "incendiary":
      return {
        tiles: blastArea(b, p, INCENDIARY.radius).map((x) => x.q),
        radius: INCENDIARY.radius,
      };
  }
}

/** Where a grenade thrown at `p` will fly and come to rest (throwing.ts), from where `u` throws it. */
export const throwPreview = (b: Battle, u: Unit, p: Pt3) =>
  throwFlight(b.map, leanFor(b, u, p) ?? u, p);

/** Throws a grenade: it flies (throwing.ts) and goes off where it comes to rest. An incendiary lights a
 *  flame there; a UV flare lights the ground round it for good. */
export function commandThrow(
  b: Battle,
  u: Unit,
  p: Pt3,
  what: Throwable | Stowed = "incendiary",
): BattleEvent[] | CommandError {
  if (u.kind === "drone") return DRONE_ONLY;
  const blocker = throwBlocker(b, u, p, what);
  if (blocker) return blocker;
  const plan = throwPlan(u, what)!;
  u.tu -= plan.cost;
  u.gear.stowed = u.gear.stowed.filter((x) => x !== plan.grenade);
  face(u, p);
  // It flies (throwing.ts): where it comes to rest is where it goes off, the glass it went through broken.
  const lean = leanFor(b, u, p);
  const flight = throwPreview(b, u, p);
  const t: Thrown = { ...(lean ? { lean } : {}), path: thinPath(flight.path) };
  const glass = breakEdges(b, flight.broke, lean ?? u);
  return [...glass, ...goesOff(b, u, flight.land, plan.grenade.item, t)];
}

/** How a grenade got there, for the throw event: where the thrower leaned out, and its flight. */
type Thrown = { lean?: Pt3; path: M3[] };

/** Every few points of a flight, for the view (and its last). */
const thinPath = (path: M3[]) => path.filter((_, i) => i % 3 === 0 || i === path.length - 1);

/** Where the grenade has come to rest, it goes off. */
function goesOff(b: Battle, u: Unit, p: Pt3, item: ItemId, t: Thrown): BattleEvent[] {
  if (item === "uv-flare") {
    const tiles = flareTiles(b, p);
    for (const q of tiles) (b.uv ??= {})[tileIndex(b, q)] = 1;
    const events: BattleEvent[] = [
      { kind: "throw", unit: u.id, at: p, tiles, ...t, item: "uv-flare" },
      // Quiet: only who sees the thrower, or stands in the glare, learns of it.
      ...expose(
        b,
        u,
        p,
        0,
        tiles.map((q) => unitAt(b, q)),
      ),
    ];
    // Its glare blinds the humans in it (friend or foe) through their side's next turn end.
    for (const q of tiles) {
      const v = unitAt(b, q);
      if (!v || !active(v) || v.kind === "vampire") continue;
      v.blind = v.side === b.side ? 2 : 1;
      events.push({ kind: "status", unit: v.id, text: "Blinded", seen: seenByAgents(b, v, v) });
    }
    return events;
  }
  if (item === "flashbang") return flashbang(b, u, p, t);
  if (item === "strobe") return strobe(b, u, p, t);
  if (item === "sparkle") return sparkle(b, u, p, t);
  if (item === "frag") return frag(b, u, p, t);
  // An incendiary: one big flame where it lies, burning whoever is near by how near, for a few turns.
  const reach = blastArea(b, p, INCENDIARY.radius);
  const tiles = reach.map((x) => x.q);
  (b.flames ??= []).push({
    ...p,
    turns: INCENDIARY.turns,
    reach: reach.map((x) => [tileIndex(b, x.q), x.d]),
  });
  const close = reach.filter((x) => x.d <= 1).map((x) => x.q);
  wreckVehicles(b.map, close);
  const events: BattleEvent[] = [
    { kind: "throw", unit: u.id, at: p, tiles, ...t },
    ...breakEdges(b, brittleAround(b, close, "hit"), p),
  ];
  for (const { q, d } of reach) {
    const v = unitAt(b, q);
    if (v) events.push(...burn(b, v, "fire", INCENDIARY.falloff[d] ?? 0));
  }
  events.push(
    ...expose(
      b,
      u,
      p,
      loudness(b),
      tiles.map((q) => unitAt(b, q)),
    ),
    ...noise(b, p),
  );
  for (const v of tiles.map((q) => unitAt(b, q)))
    if (v?.side === "enemy") events.push(...alertPod(b, v.pod));
  events.push(...checkEnd(b));
  return events;
}

/** A flashbang: thralls round it lose a turn, an acoustic house's vampires two. Loud. */
function flashbang(b: Battle, u: Unit, p: Pt3, t: Thrown): BattleEvent[] {
  const tiles = flareTiles(b, p, FLASHBANG.radius);
  const events: BattleEvent[] = [
    { kind: "throw", unit: u.id, at: p, tiles, ...t, item: "flashbang" },
  ];
  for (const q of tiles) {
    const v = unitAt(b, q);
    if (!v || v.side !== "enemy" || v.torpor > 0) continue;
    if (v.kind === "thrall") v.stunned = Math.max(v.stunned ?? 0, FLASHBANG.stun);
    else if (v.kind === "vampire" && weak(b, "acoustic")) {
      v.stunned = Math.max(v.stunned ?? 0, FLASHBANG.acoustic);
      events.push(...notice(b, "acoustic", v, "Reels from the bang"));
    } else continue;
    events.push({ kind: "status", unit: v.id, text: "Stunned", seen: seenByAgents(b, v) });
  }
  events.push(
    ...expose(
      b,
      u,
      p,
      loudness(b),
      tiles.map((q) => unitAt(b, q)),
    ),
    ...noise(b, p),
  );
  return events;
}

/** A strobe: vampires within range that see it lose half their next turn; a photic house's seize. Silent. */
function strobe(b: Battle, u: Unit, p: Pt3, t: Thrown): BattleEvent[] {
  const events: BattleEvent[] = [
    { kind: "throw", unit: u.id, at: p, tiles: [], ...t, item: "strobe" },
  ];
  for (const v of enemies(b)) {
    if (v.kind !== "vampire" || v.torpor > 0 || !onMap(v)) continue;
    if (distance(v, p) > STROBE.range || !lineOfSight(b.map, p, v)) continue;
    if (weak(b, "photic")) {
      v.stunned = Math.max(v.stunned ?? 0, STROBE.photic);
      events.push(...notice(b, "photic", v, "Seizes in the strobe"));
    } else v.slowed = Math.max(v.slowed ?? 0, STROBE.slow);
    events.push({
      kind: "status",
      unit: v.id,
      text: weak(b, "photic") ? "Stunned" : "Dazzled",
      seen: seenByAgents(b, v),
    });
  }
  events.push(
    ...expose(
      b,
      u,
      p,
      0,
      enemies(b).filter((v) => distance(v, p) <= STROBE.range),
    ),
  );
  return events;
}

/** The Sparkle: a pulsed-xenon flash. Vampires round it burn (for good), bodies in torpor turn to ash;
 *  people don't feel it. Silent. */
function sparkle(b: Battle, u: Unit, p: Pt3, t: Thrown): BattleEvent[] {
  const tiles = flareTiles(b, p, SPARKLE.radius);
  const events: BattleEvent[] = [
    { kind: "throw", unit: u.id, at: p, tiles, ...t, item: "sparkle" },
  ];
  const r = battleRng(b);
  for (const q of tiles) {
    const v = unitAt(b, q) ?? b.units.find((o) => o.torpor > 0 && o.alive && same(o, q));
    if (v?.kind === "vampire") events.push(...uvBurn(b, v, r.int(...SPARKLE.damage)));
  }
  events.push(
    ...expose(
      b,
      u,
      p,
      0,
      tiles.map((q) => unitAt(b, q)),
    ),
    ...checkEnd(b),
  );
  return events;
}
/** An M67: fragments round where it lands, less further out; glass and doors in reach go. Loud. */
function frag(b: Battle, u: Unit, p: Pt3, t: Thrown): BattleEvent[] {
  const area = blastArea(b, p, FRAG.radius);
  const tiles = area.map((x) => x.q);
  const r = battleRng(b);
  const f = {
    damage: [...FRAG.damage] as [number, number],
    spread: 0,
    class: "blast" as const,
    armour: 1,
  };
  const hits: ShotHit[] = [];
  const after: BattleEvent[] = [];
  const struck: Unit[] = [];
  for (const { q, d } of area) {
    const v = unitAt(b, q);
    if (!v || !active(v)) continue;
    const raw = r.int(...FRAG.damage) * FRAG.falloff[Math.min(FRAG.falloff.length - 1, d)]!;
    const res = wound(b, u, v, Math.max(1, Math.round(raw)), false, f);
    hits.push(res.hit);
    after.push(...res.events);
    struck.push(v);
  }
  const events: BattleEvent[] = [
    { kind: "throw", unit: u.id, at: p, tiles, ...t, item: "frag", hits },
    ...breakEdges(b, brittleAround(b, tiles, "blast"), p),
    ...smash(b, doorsAround(b, tiles), p),
    ...after,
    ...expose(b, u, p, loudness(b), struck),
    ...noise(b, p),
  ];
  for (const v of struck)
    if (v.side === "enemy") events.push(...alertPod(b, v.pod, u), ...witness(b, v));
  events.push(...checkEnd(b));
  return events;
}

const same = (a: Pt3, q: Pt3) => a.x === q.x && a.y === q.y && a.z === q.z;

/** A device used where the agent stands: a motion tracker's sweep, an ISR drone's launch. */
export type Device = "motion-tracker" | "isr-drone";
const DEVICE_TU: Record<Device, number> = { "motion-tracker": TRACKER.tu, "isr-drone": ISR.tu };

function devicePlan(u: Unit, item: Device): { at: Stowed; cost: number } | null {
  const at = stowedOf(u.gear, (x) => x === item)[0];
  return at ? { at, cost: DEVICE_TU[item] + (at.in === "pack" ? RUMMAGE_TU : 0) } : null;
}

export function deviceBlocker(u: Unit, item: Device): string | null {
  const plan = devicePlan(u, item);
  if (!plan) return item === "isr-drone" ? "No drone" : "No motion tracker";
  return holding(u) ?? short(u, plan.cost);
}

/** A motion tracker shows every enemy moving within range, through walls, until they have moved again;
 *  an ISR drone goes up over the agent and watches the open ground round it for a few turns. */
export function commandDevice(b: Battle, u: Unit, item: Device): BattleEvent[] | CommandError {
  if (u.kind === "drone") return DRONE_ONLY;
  const why = deviceBlocker(u, item);
  if (why) return why;
  const plan = devicePlan(u, item)!;
  u.tu -= plan.cost;
  if (item === "isr-drone") {
    u.gear.stowed = u.gear.stowed.filter((x) => x !== plan.at);
    (b.drones ??= []).push({ x: u.x, y: u.y, z: u.z, until: b.turn + ISR.turns - 1 });
    return [{ kind: "status", unit: u.id, text: "Drone up", seen: true }];
  }
  let n = 0;
  for (const e of enemies(b))
    if (active(e) && distance(e, u) <= TRACKER.range) {
      (b.tracked ??= {})[e.id] = b.turn;
      n++;
    }
  return [
    {
      kind: "status",
      unit: u.id,
      text: n ? `Tracker: ${n} moving` : "Tracker: nothing",
      seen: true,
    },
  ];
}

/** An incendiary (the grenade given, or the first, pockets first). */
export const commandIncendiary = (b: Battle, u: Unit, p: Pt3, from?: Stowed) =>
  commandThrow(b, u, p, from ?? "incendiary");

/**
 * The end of our turn: every agent with a gun, rounds in it and time for a
 * snap shot holds what's left for reaction fire at whatever moves in sight
 * (−15 aim, no criticals), as often as the TU last.
 */
export function holdForReactions(b: Battle) {
  // Crouched and still unfound, an agent holds its fire: it's creeping (a blade still strikes what
  // steps next to it).
  for (const a of agents(b))
    a.overwatch = canReact(a) && (!a.crouched || !a.concealed || !!WEAPONS[a.weapon].melee);
}

/**
 * Crouch or stand up (TU_COST.stance). Crouched, a unit is a smaller target, aims better and steps
 * slower and quietly (battle.ts CROUCH).
 */
export function commandCrouch(b: Battle, u: Unit, on: boolean): BattleEvent[] | CommandError {
  if (b.result) return "The battle is over";
  if (u.crouched === on) return [];
  if (!canCrouch(u)) return "Can't crouch";
  const tired = holding(u) ?? short(u, TU_COST.stance);
  if (tired) return tired;
  u.tu -= TU_COST.stance;
  u.crouched = on;
  return [];
}

/** Turns an agent to face a tile (what it watches through the enemy's turn). Free. */
export function commandFace(b: Battle, u: Unit, p: Pt3): BattleEvent[] | CommandError {
  if (b.result) return "The battle is over";
  if (b.side !== "agent" || u.side !== "agent" || !active(u)) return "Not now";
  if (p.x === u.x && p.y === u.y) return "Already there";
  face(u, p);
  // Turning can bring an enemy into view, and it may see the agent back (close by).
  return wakeWhoSpots(b, u);
}

/**
 * The stack this unit would reload from (pockets first), and what it costs:
 * the type loaded (topping up); a dry gun the type last loaded, else any of
 * its calibre. A gun not dry with none of its type left can't (unload first).
 */
export function reloadPlan(u: Unit): { mag: Stowed; cost: number } | null {
  const cal = WEAPONS[u.weapon].calibre;
  if (!cal || !u.gear.weapon) return null;
  const dry = u.ammo <= 0;
  const want = dry ? (u.lastLoaded ?? u.loaded) : u.loaded;
  let s = want ? stowedOf(u.gear, (x) => x === want)[0] : undefined;
  if (!s && (dry || !u.loaded))
    s = stowedOf(u.gear, (x) => isAmmo(x) && AMMO[x].calibre === cal)[0];
  return s ? { mag: s, cost: TU_COST.reload + (s.in === "pack" ? RUMMAGE_TU : 0) } : null;
}

export function reloadBlocker(u: Unit): string | null {
  const w = WEAPONS[u.weapon];
  if (!w.clip || !w.calibre) return "Nothing to reload";
  if (u.ammo >= w.clip) return "Fully loaded";
  const plan = reloadPlan(u);
  if (!plan)
    return u.ammo > 0 && u.loaded
      ? `No ${AMMO[u.loaded].name} left: unload it to load another`
      : `No ${CALIBRES[w.calibre].name} rounds left`;
  return holding(u) ?? short(u, plan.cost);
}

/** TU to unload the gun in hand: half a reload. */
export const unloadCost = () => Math.ceil(TU_COST.reload / 2);

export function unloadBlocker(u: Unit): string | null {
  if (!WEAPONS[u.weapon].calibre || u.ammo <= 0) return "It's empty";
  return holding(u) ?? short(u, unloadCost());
}

/** The rounds out of the gun in hand, back as a stack (what finds no room goes on the ground). */
export function commandUnload(b: Battle, u: Unit): BattleEvent[] | CommandError {
  if (u.kind === "drone") return DRONE_ONLY;
  const why = unloadBlocker(u);
  if (why) return why;
  u.tu -= unloadCost();
  u.gear.ammo = u.ammo;
  u.gear.loaded = u.loaded;
  const out = unload(u.gear);
  if (typeof out === "string") return out;
  if (out.left > 0) dropItem(b, u, out.item, { count: out.left }, true);
  u.ammo = 0;
  u.lastLoaded = u.loaded ?? u.lastLoaded;
  delete u.loaded;
  delete u.gear.loaded;
  return [{ kind: "status", unit: u.id, text: "Unloaded", seen: true }];
}

/** A fresh magazine from a pocket (or the backpack, slower): the old one, and its rounds, are dropped. */
export function commandReload(b: Battle, u: Unit): BattleEvent[] | CommandError {
  if (u.kind === "drone") return DRONE_ONLY;
  const w = WEAPONS[u.weapon];
  const why = reloadBlocker(u);
  if (why) return why;
  const plan = reloadPlan(u)!;
  u.tu -= plan.cost;
  // As many rounds as it takes, from that stack and then any others of the type (a 100-round belt
  // is more than one stack); a stack goes when it's empty.
  const s = plan.mag;
  for (const t of [s, ...stowedOf(u.gear, (x) => x === s.item).filter((x) => x !== s)]) {
    if (u.ammo >= w.clip) break;
    const n = Math.min(w.clip - u.ammo, t.count ?? 1);
    t.count = (t.count ?? 1) - n;
    if (t.count <= 0) u.gear.stowed = u.gear.stowed.filter((x) => x !== t);
    u.ammo += n;
  }
  u.loaded = s.item as AmmoId;
  u.lastLoaded = u.loaded;
  u.gear.ammo = u.ammo;
  u.gear.loaded = u.loaded;
  return [
    {
      kind: "status",
      unit: u.id,
      text: "Reloaded",
      seen: u.side === "agent" || seenByAgents(b, u, u),
      cue: "reload",
    },
  ];
}

/** Who a kit can patch: the healer, or a person of its side next to it, hurt and on their feet.
 *  A combat stim: hurt or not. */
export const patchable = (b: Battle, u: Unit, item?: ItemId) =>
  b.units.filter(
    (o) =>
      o.side === u.side &&
      o.kind !== "vampire" &&
      o.kind !== "drone" &&
      active(o) &&
      (o.hp < o.maxHp || !!o.haemorrhage || (!!item && !!ITEMS[item].stim)) &&
      (o === u || adjacent(b.map, u, o)),
  );

/** The trauma kit it would open (the one given, or the first of that kind, or any, pockets first), and the cost. */
export function healPlan(u: Unit, what?: Stowed | ItemId): { kit: Stowed; cost: number } | null {
  const isKit = (x: ItemId) => ITEMS[x].use === "heal";
  const k =
    typeof what === "object"
      ? u.gear.stowed.includes(what) && isKit(what.item)
        ? what
        : undefined
      : stowedOf(u.gear, (x) => (what ? x === what : isKit(x)))[0];
  return k ? { kit: k, cost: TU_COST.heal + (k.in === "pack" ? RUMMAGE_TU : 0) } : null;
}

export function healBlocker(b: Battle, u: Unit, t: Unit, what?: Stowed | ItemId): string | null {
  const plan = healPlan(u, what);
  if (!plan) return "No trauma kit";
  const tired = holding(u) ?? short(u, plan.cost);
  if (tired) return tired;
  if (!patchable(b, u, plan.kit.item).includes(t))
    return t.hp >= t.maxHp && !ITEMS[plan.kit.item].stim ? "Not hurt" : "Get next to them first";
  return null;
}

/** What a trauma kit gives back. */
export const healOf = (item: ItemId) => ITEMS[item].heals ?? MEDKIT_HEAL;

/** A trauma kit: tourniquet, dressings; some health back. Used up (an advanced one after its second use). */
export function commandHeal(
  b: Battle,
  u: Unit,
  t: Unit,
  what?: Stowed | ItemId,
): BattleEvent[] | CommandError {
  if (u.kind === "drone") return DRONE_ONLY;
  const why = healBlocker(b, u, t, what);
  if (why) return why;
  const plan = healPlan(u, what)!;
  u.tu -= plan.cost;
  const left = (plan.kit.ammo ?? ITEMS[plan.kit.item].uses ?? 1) - 1;
  if (left > 0) plan.kit.ammo = left;
  else u.gear.stowed = u.gear.stowed.filter((x) => x !== plan.kit);
  // A combat stim: time at once, over the maximum if need be; no health.
  const stim = ITEMS[plan.kit.item].stim;
  if (stim) {
    t.tu += stim;
    if (t !== u) face(u, t);
    return [{ kind: "status", unit: t.id, text: `Stimmed (+${stim} TU)`, seen: true }];
  }
  const got = Math.min(healOf(plan.kit.item), t.maxHp - t.hp);
  t.hp += got;
  // Tourniquets and dressings: a broadhead's bleeding stops.
  delete t.haemorrhage;
  // Haem serum: more each turn after.
  const regen = ITEMS[plan.kit.item].regen;
  if (regen) t.regen = { ...regen };
  if (t !== u) face(u, t);
  return [{ kind: "status", unit: t.id, text: `Patched up (+${got})`, seen: true }];
}

/** Vampire bodies next to this agent a sample can be taken from: in torpor, or destroyed and not burnt. */
export const samplable = (b: Battle, u: Unit) =>
  b.units.filter(
    (o) =>
      o.kind === "vampire" &&
      !o.sampled &&
      !o.captured &&
      !o.evacuated &&
      (o.alive ? o.torpor > 0 : !o.burnt) &&
      adjacent(b.map, u, o),
  );

/** Samples left in a biopsy kit (a full kit's are refilled at home). */
export const kitUses = (s: Stowed) => s.ammo ?? ITEMS["biopsy-kit"].uses ?? 0;

/** The biopsy kit it would open (pockets first, one with samples left), and the cost. */
export function biopsyPlan(u: Unit): { kit: Stowed; cost: number } | null {
  const k = stowedOf(u.gear, (x) => x === "biopsy-kit").find((s) => kitUses(s) > 0);
  return k ? { kit: k, cost: TU_COST.biopsy + (k.in === "pack" ? RUMMAGE_TU : 0) } : null;
}

export function biopsyBlocker(b: Battle, u: Unit, t: Unit): string | null {
  if (t.kind !== "vampire") return "Only a vampire";
  if (t.burnt) return "Burnt: nothing left to sample";
  if (t.sampled) return "Already sampled";
  const plan = biopsyPlan(u);
  if (!plan)
    return stowedOf(u.gear, (x) => x === "biopsy-kit").length
      ? "The biopsy kit is empty"
      : "No biopsy kit";
  const tired = holding(u) ?? short(u, plan.cost);
  if (tired) return tired;
  if (!samplable(b, u).includes(t)) return "Get next to it first";
  return null;
}

/** A biopsy: a tissue sample of the vampire's house and kind into the pack (or at the agent's feet). */
export function commandBiopsy(b: Battle, u: Unit, t: Unit): BattleEvent[] | CommandError {
  if (u.kind === "drone") return DRONE_ONLY;
  const why = biopsyBlocker(b, u, t);
  if (why) return why;
  const plan = biopsyPlan(u)!;
  u.tu -= plan.cost;
  plan.kit.ammo = kitUses(plan.kit) - 1;
  t.sampled = true;
  face(u, t);
  if (b.bloodline in SAMPLE_HOUSES) {
    const item = sampleId(
      t.elder ? "elder" : t.feral ? "feral" : "vampire",
      b.bloodline as SampleHouse,
    );
    if (!stowAnywhere(u.gear, item, undefined, false)) dropItem(b, u, item, undefined, true);
  }
  return [{ kind: "status", unit: u.id, text: "Sample taken", seen: true }];
}

export const onLandingZone = (b: Battle, p: Pt3) =>
  b.map.lz.some((q) => q.x === p.x && q.y === p.y && q.z === p.z);

export function commandEvacuate(b: Battle, u: Unit): BattleEvent[] | CommandError {
  if (u.kind === "drone") return DRONE_ONLY;
  if (!onLandingZone(b, u)) return "Get to the landing zone first";
  const tired = short(u, TU_COST.evacuate);
  if (tired) return tired;
  u.tu = 0;
  u.evacuated = true;
  return [{ kind: "status", unit: u.id, text: "Evacuated", seen: true }, ...checkEnd(b)];
}
