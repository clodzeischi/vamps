// Waves (docs/design/levels.md, Gameplays): the house sends more of its own
// in from the map's edges, at entry points the map picks (roads first, away
// from the landing zone). A rescue's begin a couple of turns after the team cuts a
// prisoner loose; an escape's at once. A wave knows where it's going: it makes for the
// nearest of the team or a freed prisoner, and never stands down.
import { walkable, type Pt3 } from "./map/map";
import { distance, type WeaponId } from "./rules";
import { traitsOf } from "./traits";
import {
  active,
  battleRng,
  onMap,
  TIERS,
  VAMPIRE_WILL,
  type Battle,
  type BattleEvent,
  type Tier,
  type Unit,
} from "./battle";
import { enemyGear, unit, vestArmour } from "./setup";
import { dress } from "./threat";

export interface Waves {
  /** A horde's: how many waves in all (none: they keep coming). */
  total?: number;
  /** Where they come in, on the map's edges. */
  entries: Pt3[];
  /** Turns between waves. */
  every: number;
  /** The turn the next wave comes in (on the enemy's move); null: not yet started. */
  next: number | null;
  /** Waves sent so far. */
  sent: number;
}

/** Turns between waves. */
export const WAVE_EVERY = 2;
/** People in a wave, by difficulty; one of them is a vampire every other wave, at night. */
export const WAVE_SIZE = { novice: 2, inquisitor: 3, grand: 4 } as const;

/** A horde's waves in all, by difficulty (docs/design/levels.md). */
export const HORDE_WAVES = { novice: 3, inquisitor: 4, grand: 5 } as const;
/** Vampires with a horde's last wave, at night, by difficulty. */
export const HORDE_VAMPIRES = { novice: 1, inquisitor: 1, grand: 2 } as const;

/** Waves to come from these entries: started now (an escape), later (a rescue: startWaves), a set number (a horde). */
export const newWaves = (entries: Pt3[], now: number | null, total?: number): Waves => ({
  entries,
  every: WAVE_EVERY,
  next: now,
  sent: 0,
  ...(total ? { total } : {}),
});

/** All of a horde's waves have come in. */
export const wavesDone = (b: Battle) => !!b.waves?.total && b.waves.sent >= b.waves.total;

/** Turns after a prisoner is cut loose before the first wave comes in: the house takes a while to
 *  hear of it and send its people. */
export const WAVE_GRACE = 2;

/** The waves begin (a rescue's): the first comes in WAVE_GRACE turns on, on the enemy's move. */
export function startWaves(b: Battle) {
  if (b.waves && b.waves.next === null && b.waves.entries.length)
    b.waves.next = b.turn + WAVE_GRACE;
}

/** At the start of the enemy's move: a wave comes in, if one is due. */
export function sendWave(b: Battle): BattleEvent[] {
  const w = b.waves;
  if (!w || w.next === null || b.turn < w.next || !w.entries.length || wavesDone(b)) return [];
  w.next = b.turn + w.every;
  const r = battleRng(b);
  // An attack on our base grows: a person more each wave, a vampire from the second, two in the
  // last (at night). A horde grows a person every other wave, and its vampires come with the
  // last (HORDE_VAMPIRES): a feeding party is mostly its people, and a team can hold a town
  // (tuned with the tactical bot, docs/design/levels.md). One that never stops: the first's size.
  const last = !!w.total && w.sent === w.total - 1;
  const base = WAVE_SIZE[b.difficulty ?? "inquisitor"];
  const size = b.defence
    ? Math.min(base * 2, base + w.sent)
    : b.horde
      ? base + Math.floor(w.sent / 2)
      : base;
  const vampires = !b.night
    ? 0
    : b.defence
      ? last
        ? 2
        : w.sent
          ? 1
          : 0
      : b.horde
        ? last
          ? HORDE_VAMPIRES[b.difficulty ?? "inquisitor"]
          : 0
        : w.sent % 2;
  const entry = w.entries[w.sent % w.entries.length]!;
  const pod = 1000 + w.sent;
  w.sent++;
  const out: Unit[] = [];
  for (let k = 0; k < size; k++) {
    const p = freeNear(b, entry, out);
    if (!p) break;
    const tier: Tier = k < vampires ? "vampire" : k % 2 ? "familiar" : "thrall";
    const u = waveUnit(b, tier, p, `w${w.sent}-${k}`, pod, r.pick(TIERS[tier].weapons), r);
    out.push(u);
    b.units.push(u);
  }
  if (!out.length) return [];
  for (const u of out) hunt(b, u);
  return [{ kind: "status", unit: out[0]!.id, text: "Reinforcements", seen: true }];
}

/** A wave's unit: as the map's own are made (setup.ts), alerted and sent. */
function waveUnit(
  b: Battle,
  tier: Tier,
  p: Pt3,
  id: string,
  pod: number,
  weapon: WeaponId,
  r: ReturnType<typeof battleRng>,
): Unit {
  const def = TIERS[tier];
  const tr = traitsOf(b.bloodline);
  const vampire = !!def.vampire;
  const d = dress(r, tier, b.bloodline, b.threat ?? { level: 1, fallen: 0 }, weapon);
  const hp = r.int(...def.hp) + (vampire ? 0 : tr.thrallHp) + d.hp;
  return unit({
    id,
    kind: vampire ? "vampire" : "thrall",
    side: "enemy",
    tier,
    name: d.name ?? def.name,
    ...p,
    hp,
    maxHp: hp,
    aim: def.aim + d.aim - (vampire ? b.mods.vampireAim : 0),
    will: vampire ? VAMPIRE_WILL + tr.will : 0,
    maxTu: def.tu + d.tu,
    armour: def.armour + vestArmour(d.vest),
    weapon: d.weapon,
    pod,
    alerted: true,
    alertTurn: b.turn,
    wave: true,
    hidden: tr.hidden,
    facing: 0,
    ...enemyGear(d.weapon, r.chance(0.5), r.chance(d.ifak ?? def.ifak), d.vest),
  });
}

/** On a feeding, an agent this near turns a wave's unit from the town's people to the team. */
export const IN_THE_WAY = 8;

/**
 * A wave's unit makes for the nearest of the team or a freed prisoner (a
 * horde's goes for the town's people, the team only when one is within
 * IN_THE_WAY). An escape's hunts only those it has
 * found: until then it sweeps the way out, somewhere between the meeting
 * place and the road out.
 */
export function hunt(b: Battle, e: Unit) {
  const quarry = b.units.filter(
    (u) =>
      onMap(u) &&
      ((u.side === "agent" &&
        (u.kind === "agent" ? active(u) && !(b.escape && u.concealed) : true)) ||
        ((b.horde || b.defence) && u.prey)),
  );
  if (quarry.length) {
    const nearest = (xs: Unit[]) => xs.reduce((a, c) => (distance(e, c) < distance(e, a) ? c : a));
    // A feeding goes through the town for its people; the team only when it's in the way.
    const prey = b.horde ? quarry.filter((u) => u.prey && active(u)) : [];
    const team = quarry.filter((u) => !u.prey);
    const q =
      prey.length && !(team.length && distance(e, nearest(team)) <= IN_THE_WAY)
        ? nearest(prey)
        : nearest(quarry);
    e.suspect = { x: q.x, y: q.y, z: q.z, turn: b.turn };
    return;
  }
  if (b.escape && (!e.suspect || distance(e, e.suspect) <= 2)) sweep(b, e);
  else if (e.suspect) e.suspect.turn = b.turn;
}

/** An escape's searcher: a spot on the way from the meeting place to the road out, give or take. */
function sweep(b: Battle, e: Unit) {
  const from = b.map.start?.[0];
  const to = b.map.lz[4] ?? b.map.lz[0];
  if (!from || !to) return;
  const r = battleRng(b);
  const t = r.real(0.15, 0.85);
  const p = {
    x: Math.round(from.x + (to.x - from.x) * t + r.real(-8, 8)),
    y: Math.round(from.y + (to.y - from.y) * t + r.real(-8, 8)),
    z: to.z,
  };
  const q = freeNear(b, p, []);
  if (q) e.suspect = { ...q, turn: b.turn };
}

/** A free tile round an entry for a wave's unit (not taken, nor by the others coming in with it). */
function freeNear(b: Battle, at: Pt3, coming: Unit[]): Pt3 | null {
  for (let d = 0; d < 6; d++)
    for (let dy = -d; dy <= d; dy++)
      for (let dx = -d; dx <= d; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== d) continue;
        const q = { x: at.x + dx, y: at.y + dy, z: at.z };
        if (!walkable(b.map, q.x, q.y, q.z)) continue;
        const busy = (u: Unit) => onMap(u) && u.x === q.x && u.y === q.y && u.z === q.z;
        if (b.units.some(busy) || coming.some(busy)) continue;
        return q;
      }
  return null;
}
