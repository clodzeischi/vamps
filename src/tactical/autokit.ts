// What the team carries, counted, and the enemy it will face, for the auto-combat
// (sim/missions/autoresolve.ts) and its data (autodata.test.ts).
import { ITEMS } from "../data/equipment";
import { isAmmo } from "../data/ammo";
import { active, enemies, type Battle, type Unit } from "./battle";
import { sendWave } from "./waves";

export interface KitCount {
  /** Consumables by item: grenades, drones, kits (a kit's uses, not the kit). */
  items: Record<string, number>;
  /** Rounds: in the guns and carried. */
  rounds: number;
}

/** What the operatives carry (`only`: just these). */
export function kitOf(b: Battle, only?: string[]): KitCount {
  const items: Record<string, number> = {};
  let rounds = 0;
  for (const u of b.units) {
    if (u.kind !== "agent" || (only && !only.includes(u.id))) continue;
    rounds += u.ammo ?? 0;
    for (const x of u.gear.stowed) {
      if (isAmmo(x.item)) {
        rounds += x.count ?? 0;
        continue;
      }
      const d = ITEMS[x.item];
      if (!d.use) continue;
      // A drone flown by hand flies only with UAS goggles on.
      if (d.use === "launch" && u.gear.head !== "uas-goggles") continue;
      const n = d.use === "heal" || d.uses ? (x.ammo ?? d.uses ?? 1) : 1;
      items[x.item] = (items[x.item] ?? 0) + n;
    }
  }
  return { items, rounds };
}

/** The enemy the team will face: those on the map, and with waves to come, those waves too
 *  (sent on a copy: a horde's every wave, otherwise two). */
export function foesToFace(b: Battle): Unit[] {
  const here = enemies(b).filter(active);
  if (!b.waves || !b.waves.entries.length) return here;
  const c: Battle = structuredClone(b);
  const w = c.waves!;
  const n = w.total ?? 2;
  for (let k = 0; k < n; k++) {
    w.next = c.turn;
    sendWave(c);
    c.turn += w.every;
  }
  const ids = new Set(here.map((u) => u.id));
  return [...here, ...enemies(c).filter((u) => active(u) && !ids.has(u.id))];
}
