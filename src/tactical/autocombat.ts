// The auto-combat (docs/design/tactical.md, Auto-combat): "leave it to the team". The fight is
// the battle the player would have fought (tactical/campaign.ts battleForMission): the same
// operatives with their wounds and kit, the same site, house, threat level, hour and ground.
// Its strength edge (strength.ts) and the ground give the odds, fitted to the tactician's
// battles (autofit.ts, from autodata.test.ts); then the battle is settled as one played to the
// end would be, operative by operative:
// * the result: won, withdrew (out under fire) or lost (nobody came back);
// * who died, and how hurt each survivor is (some untouched, some badly);
// * what each survivor used of what they carried (grenades, drones, kits, rounds), more of it
//   the harder the fight;
// * which of the enemy fell; the prisoner out or not; the site held or not.
// and the outcome is read off it the way a fought battle's is (battleOutcome), so the kit left
// on the ground, the loot and the rest follow the same rules.
import { rng, type Rng } from "../sim/core/rng";
import { HOUR } from "../sim/core/time";
import type { GameState, Mission } from "../sim/core/state";
import type { LeftToTeam } from "../sim/missions/tactical";
import type { TacticalOutcome } from "../sim/missions/plays";
import { ITEMS } from "../data/equipment";
import { isAmmo } from "../data/ammo";
import { active, enemies, onMap, type Battle, type Unit } from "./battle";
import { dropLoot } from "./harm";
import { spot } from "./adversary";
import { battleForMission, battleOutcome } from "./campaign";
import { foesToFace } from "./autokit";
import { clutter, strengthOf } from "./strength";
import { AUTOFIT } from "./autofit";

type Gameplay = "raid" | "rescue" | "escape" | "horde";
type Result = "won" | "out" | "lost";

const EDGE_CAP = 3;
const sig = (z: number) => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
const dot = (w: readonly number[], x: number[]) => w.reduce((t, v, i) => t + v * x[i]!, 0);
const line = (f: readonly number[], e: number) => f[0]! + f[1]! * e;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

const gameplayOf = (b: Battle): Gameplay =>
  b.rescue ? "rescue" : b.escape ? "escape" : b.horde ? "horde" : "raid";

/** What the odds are read from. */
function read(b: Battle, foes: Unit[]) {
  const st = strengthOf(b, foes);
  const g = gameplayOf(b);
  const edge = clamp(st.edge, -EDGE_CAP, EDGE_CAP);
  const x = [
    ...(["raid", "rescue", "escape", "horde"] as const).map((k) => (k === g ? 1 : 0)),
    edge,
    b.night ? 1 : 0,
    clutter(b) - 0.3,
    st.vampires,
  ];
  return { g, edge, x };
}

export interface AutoOdds {
  won: number;
  /** Out under fire, with whoever is left. */
  withdrew: number;
  /** Nobody comes back. */
  lost: number;
  /** strength.ts: 0 is an even fight. */
  edge: number;
}

/** The odds of a battle not yet fought (it isn't touched). */
export function autoOdds(b: Battle): AutoOdds {
  const { edge, x } = read(b, foesToFace(b));
  const won = sig(dot(AUTOFIT.won, x));
  const lost = (1 - won) * sig(dot(AUTOFIT.lost, x));
  return { won, withdrew: 1 - won - lost, lost, edge };
}

/** Roughly normal, mean 0, spread 1 (three draws). */
const gauss = (r: Rng) => (r.next() + r.next() + r.next() - 1.5) * 2;

/**
 * Settles `b` as the team would have fought it, and returns what a fought battle hands back.
 * It changes `b` (who fell, what was used): pass a battle made for the purpose.
 */
export function autoResolve(b: Battle, r: Rng): TacticalOutcome {
  const foes = foesToFace(b);
  // The waves to come are in the fight too (foesToFace made them on a copy): they join it here.
  const here = new Set(b.units.map((u) => u.id));
  for (const f of foes) if (!here.has(f.id)) b.units.push(f);
  const { g, edge, x } = read(b, foes);
  const pWon = sig(dot(AUTOFIT.won, x));
  const roll = r.next();
  const res: Result = roll < pWon ? "won" : r.next() < sig(dot(AUTOFIT.lost, x)) ? "lost" : "out";
  const team = b.units.filter((u) => u.side === "agent" && u.kind === "agent" && active(u));

  if (res === "lost") for (const a of team) a.alive = false;
  else {
    // Who falls: each by the odds, but someone always comes back from a fight not lost.
    const death = res === "won" ? AUTOFIT.death_won : AUTOFIT.death_out;
    const p = sig(dot(death, [1, edge, b.night ? 1 : 0]));
    const falls = team.filter(() => r.chance(p));
    if (falls.length === team.length) falls.splice(r.int(0, falls.length - 1), 1);
    for (const a of falls) {
      a.alive = false;
      dropLoot(b, a);
    }
    for (const a of team.filter((u) => u.alive)) {
      wound(a, r, res, edge);
      spend(a, r, res, edge);
      if (res === "out") a.evacuated = true;
    }
  }

  // The enemy: a raid won or a town held is cleared; otherwise a share of them falls.
  const cleared = res === "won" && (g === "raid" || g === "horde");
  const share = clamp(line(AUTOFIT[`killed_${res}`], edge), 0, 1);
  const theirs = enemies(b).filter(onMap);
  // The team met them all: their ranks, health and kit go on the record (how they took a hit
  // was nobody's to watch).
  for (const e of theirs) spot((b.adversary ??= {}), (b.sighted ??= []), e, b.bloodline);
  const n = cleared ? theirs.length : Math.round(theirs.length * share);
  for (const e of r.shuffle(theirs).slice(0, n)) {
    e.alive = false;
    dropLoot(b, e);
  }
  // The prisoner: out with the team, or left behind.
  for (const h of b.units.filter((u) => u.kind === "hostage"))
    if (res === "won") Object.assign(h, { side: "agent", evacuated: true });
  // Held, the place is searched: a den's phones and laptops are taken.
  if (cleared) for (const d of b.devices ?? []) d.found = true;

  b.result = res === "won" ? "won" : res === "lost" ? "lost" : "aborted";
  b.turn = Math.max(1, Math.round(line(AUTOFIT[`turns_${res}`], edge) + gauss(r) * 2));
  return { ...battleOutcome(b), auto: true };
}

/** A survivor's wounds: untouched, or a share of its health gone (never below 1). */
function wound(a: Unit, r: Rng, res: "won" | "out", edge: number) {
  const unhurt = sig(dot(res === "won" ? AUTOFIT.unhurt_won : AUTOFIT.unhurt_out, [1, edge]));
  if (r.chance(unhurt)) return;
  const mean = line(res === "won" ? AUTOFIT.hurt_won : AUTOFIT.hurt_out, edge);
  const spread = res === "won" ? AUTOFIT.hurtSpread_won : AUTOFIT.hurtSpread_out;
  const lost = clamp(mean + gauss(r) * spread, 0.05, 0.95);
  a.hp = Math.max(1, a.hp - Math.round(lost * a.maxHp));
}

/** What a survivor used: each grenade, drone and kit's use by the fitted share for its kind, more
 *  the harder the fight; and a share of the rounds, from what's carried before what's loaded. */
function spend(a: Unit, r: Rng, res: "won" | "out", edge: number) {
  const use = AUTOFIT.use as Record<string, readonly number[]>;
  const kept: typeof a.gear.stowed = [];
  let rounds = a.ammo ?? 0;
  for (const x of a.gear.stowed) {
    if (isAmmo(x.item)) {
      rounds += x.count ?? 0;
      kept.push(x);
      continue;
    }
    const fit = use[`${x.item}:${res}`];
    const d = ITEMS[x.item];
    if (!fit || !d.use) {
      kept.push(x);
      continue;
    }
    const p = clamp(line(fit, edge), 0, 1);
    const uses = d.use === "heal" || d.uses ? (x.ammo ?? d.uses ?? 1) : 1;
    let left = uses;
    for (let k = 0; k < uses; k++) if (r.chance(p)) left--;
    if (left <= 0) continue;
    kept.push(left < uses ? { ...x, ammo: left } : x);
  }
  a.gear.stowed = kept;
  const share = clamp(
    line(res === "won" ? AUTOFIT.rounds_won : AUTOFIT.rounds_out, edge) * (0.6 + r.next() * 0.8),
    0,
    1,
  );
  let spent = Math.round(rounds * share);
  for (const x of a.gear.stowed) {
    if (!spent || !isAmmo(x.item) || !x.count) continue;
    const take = Math.min(spent, x.count);
    x.count -= take;
    spent -= take;
  }
  a.gear.stowed = a.gear.stowed.filter((x) => !isAmmo(x.item) || (x.count ?? 0) > 0);
  if (spent) a.ammo = Math.max(0, (a.ammo ?? 0) - spent);
  if (a.gear.weapon) a.gear.ammo = a.ammo;
}

/** A mission's waiting battle, left to the team and settled (its own dice, from the battle's:
 *  the same battle always goes the same way); and its odds. The game sets these on the
 *  tactical switch (sim/missions/tactical.ts). */
export const leftToTeam: LeftToTeam = {
  leave: (s: GameState, m: Mission) =>
    autoResolve(battleForMission(s, m).battle, rng({ rng: (m.battle!.rng ^ 0x5bd1e995) >>> 0 })),
  odds: (s: GameState, m: Mission) => {
    // Kept: the screens ask on every render, and each answer builds the map.
    const { live: _, ...pending } = m.battle!;
    const team = s.agents.filter((a) => m.agentIds.includes(a.id));
    const key = JSON.stringify([
      m.id,
      pending,
      Math.floor(s.time / HOUR),
      team.map((a) => [a.id, a.hp, a.gear]),
    ]);
    let o = oddsKept.get(key);
    if (!o) {
      o = autoOdds(battleForMission(s, m).battle);
      if (oddsKept.size > 64) oddsKept.clear();
      oddsKept.set(key, o);
    }
    return o;
  },
};

/** Odds already worked out, by the battle, the hour and the team as it stands. */
const oddsKept = new Map<string, AutoOdds>();
