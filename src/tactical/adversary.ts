// What the team learns of the enemy's ranks by fighting them (docs/design/tactical.md,
// "The Adversary"): no autopsy, only what was seen and how a hit took. A rank is
// recorded once one of it is in the team's sight; its response to a class of harm,
// once it is hit with it in sight. Ranges, not one figure: the houses, their kit
// and the hardening as houses fall all move the numbers, and the record widens.
// A house's own weaknesses (thin skin and the rest) are left out: they belong to
// the house (Intel, Houses), not to the rank.
import type { DamageClass } from "../data/ammo";
import type { ItemId } from "../data/equipment";
import type { Tier } from "./battle";
import type { WeaponId } from "./rules";

export type Span = [number, number];

export interface RankRecord {
  /** How many of this rank have come into sight (one count a battle each). */
  seen: number;
  /** Full health, of those seen. */
  hp: Span;
  /** Armour (its own and any vest), once a round it counts against has hit one. */
  armour?: Span;
  /** Health back at the start of its turn, once seen healing. */
  regen?: Span;
  /** What they carried and wore. */
  weapons: WeaponId[];
  vests: ItemId[];
  /** Harm taken per point dealt, by class, from hits in sight. */
  response: Partial<Record<DamageClass, Span>>;
  /** The first one's house: the Eldest is drawn as the first met. */
  house?: string;
}

export type Adversary = Partial<Record<Tier, RankRecord>>;

/** What a battle records of one enemy (the fields `spot` and the rest read). */
interface Seen {
  id: string;
  tier?: Tier;
  maxHp: number;
  weapon: WeaponId;
  gear?: { armour?: ItemId };
}

const widen = (s: Span | undefined, v: number): Span =>
  s ? [Math.min(s[0], v), Math.max(s[1], v)] : [v, v];

/** Response multipliers are kept to two places: what a log can tell. */
const round2 = (x: number) => Math.round(x * 100) / 100;

function rank(rec: Adversary, u: Seen, house: string): RankRecord | null {
  if (!u.tier) return null;
  return (rec[u.tier] ??= {
    seen: 0,
    hp: [u.maxHp, u.maxHp],
    weapons: [],
    vests: [],
    response: {},
    house,
  });
}

/** One of theirs in sight: its rank, health and kit (counted once a battle). */
export function spot(rec: Adversary, counted: string[], u: Seen, house: string) {
  const r = rank(rec, u, house);
  if (!r) return;
  if (!counted.includes(u.id)) {
    counted.push(u.id);
    r.seen++;
  }
  r.hp = widen(r.hp, u.maxHp);
  if (u.weapon !== "claws" && !r.weapons.includes(u.weapon)) r.weapons.push(u.weapon);
  const vest = u.gear?.armour;
  if (vest && !r.vests.includes(vest)) r.vests.push(vest);
}

/** A hit in sight: how its body took this class of harm; and, where armour counted, its armour. */
export function tested(
  rec: Adversary,
  u: Seen,
  house: string,
  cls: DamageClass,
  taken: number,
  armour?: number,
) {
  const r = rank(rec, u, house);
  if (!r) return;
  r.response[cls] = widen(r.response[cls], round2(taken));
  if (armour !== undefined) r.armour = widen(r.armour, armour);
}

/** Seen healing at the start of its turn. */
export function healed(rec: Adversary, u: Seen, house: string, by: number) {
  const r = rank(rec, u, house);
  if (r) r.regen = widen(r.regen, by);
}

/** A battle's record into the campaign's. */
export function merge(into: Adversary, from: Adversary) {
  for (const [tier, f] of Object.entries(from) as [Tier, RankRecord][]) {
    const t = into[tier];
    if (!t) {
      into[tier] = structuredClone(f);
      continue;
    }
    t.seen += f.seen;
    t.hp = [Math.min(t.hp[0], f.hp[0]), Math.max(t.hp[1], f.hp[1])];
    for (const k of ["armour", "regen"] as const) {
      const s = f[k];
      if (s) t[k] = widen(widen(t[k], s[0]), s[1]);
    }
    for (const w of f.weapons) if (!t.weapons.includes(w)) t.weapons.push(w);
    for (const v of f.vests) if (!t.vests.includes(v)) t.vests.push(v);
    for (const [cls, s] of Object.entries(f.response) as [DamageClass, Span][])
      t.response[cls] = widen(widen(t.response[cls], s[0]), s[1]);
    t.house ??= f.house;
  }
}
