// How strong each side of a battle is, from the game's own numbers (docs/design/tactical.md,
// Auto-combat): what each unit's gun (and the round in it) does to each foe through its
// resistance and armour, how often it fires and hits; health. The auto-combat
// (sim/missions/autoresolve.ts) reads a fight's odds and costs off the edge it gives, fitted to
// the tactician's battles (autodata.test.ts).
import { fireOf, WEAPONS } from "./rules";
import { resistanceOf } from "./harm";
import { active, enemies, type Battle, type Unit } from "./battle";
import { T, tileAt } from "./map/map";

/** A shot's share of hits, for an aim, at a typical range and cover. */
const HIT_SHARE = 0.55;
/** Claws and blades must close first: the share of turns a striker gets its blows in. */
const CLOSING = 0.6;

/** The harm per turn `s` does to `t` on average: shots a turn × hit share × harm a hit. */
export function harmRate(b: Battle, s: Unit, t: Unit): number {
  const w = WEAPONS[s.weapon];
  const f = fireOf(s.weapon, s.loaded);
  if (f.class === "uv" && t.kind !== "vampire") return 0;
  let per = (f.damage[0] + f.damage[1]) / 2;
  per *= 1 - resistanceOf(b, t, f.class);
  if (t.kind === "vampire" && s.side === "agent") per *= b.mods.vampireDamage;
  per = Math.max(1, per - t.armour * f.armour);
  if (f.fire) per += f.fire * (1 - resistanceOf(b, t, "fire"));
  if (f.pellets) per *= f.pellets * 0.5;
  if (f.blast) per *= 1.5;
  const rate = (tu: number | undefined, rounds = 1) => (tu ? Math.floor(s.maxTu / tu) * rounds : 0);
  const shots = w.melee
    ? rate(w.tu.strike ?? 15) * CLOSING
    : Math.max(rate(w.tu.snap), rate(w.tu.burst, w.burst * 0.5), rate(w.tu.aimed) * 1.2);
  const hit = w.melee ? 0.75 : Math.min(0.9, Math.max(0.05, (s.aim / 100) * HIT_SHARE));
  return shots * hit * per;
}

/** The share of a foe's health one of `side` takes off it a turn, on average over every pairing. */
function killRate(b: Battle, side: Unit[], foes: Unit[]): number {
  if (!side.length || !foes.length) return 0;
  let t = 0;
  for (const s of side) for (const f of foes) t += harmRate(b, s, f) / Math.max(1, f.maxHp);
  return t / (side.length * foes.length);
}

export interface Strength {
  /** Operatives, and enemies on the map. */
  team: number;
  foes: number;
  /** A foe's health taken off per operative a turn; an operative's per foe. */
  teamRate: number;
  foeRate: number;
  /** ln of the team's square-law strength over the enemy's (N² × rate each): 0 is an even fight. */
  edge: number;
  /** The enemy's share that are vampires. */
  vampires: number;
}

/** The two sides at the start of `b` (`foes`: the enemy to count, if not those on the map). */
export function strengthOf(b: Battle, foes: Unit[] = enemies(b).filter(active)): Strength {
  const team = b.units.filter((u) => u.side === "agent" && u.kind === "agent" && active(u));
  const teamRate = killRate(b, team, foes);
  const foeRate = killRate(b, foes, team);
  const a = team.length * team.length * teamRate;
  const e = foes.length * foes.length * foeRate;
  return {
    team: team.length,
    foes: foes.length,
    teamRate,
    foeRate,
    edge: Math.log(Math.max(1e-6, a) / Math.max(1e-6, e)),
    vampires: foes.length ? foes.filter((f) => f.kind === "vampire").length / foes.length : 0,
  };
}

/** How broken up the ground is: the share of open tiles on the street level with cover beside
 *  them (0: a car park, 1: a warren). */
export function clutter(b: Battle): number {
  const m = b.map;
  const z = m.ground;
  let open = 0;
  let covered = 0;
  for (let y = 1; y < m.h - 1; y += 2)
    for (let x = 1; x < m.w - 1; x += 2) {
      const t = tileAt(m, x, y, z);
      if (t !== T.FLOOR && t !== T.DOOR) continue;
      open++;
      const cover = (k: number) => k === T.WALL || k === T.LOW || k === T.HIGH || k === T.WINDOW;
      const near = [
        tileAt(m, x - 1, y, z),
        tileAt(m, x + 1, y, z),
        tileAt(m, x, y - 1, z),
        tileAt(m, x, y + 1, z),
      ].some(cover);
      if (near) covered++;
    }
  return open ? covered / open : 0;
}
