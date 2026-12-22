// The skirmish's loadouts (docs/design/tactical.md, Skirmish): what a team of up to eight carries,
// from the low-vis team to the end-game team with what research brings. A smaller team is the
// first few roles, so each list runs from the core of a team outwards.
import type { AmmoId } from "../data/ammo";
import { AMMO, PLAIN } from "../data/ammo";
import type { ItemId } from "../data/equipment";
import { ITEMS } from "../data/equipment";
import {
  emptyGear,
  findSpot,
  packGear,
  putIn,
  stowRounds,
  type Gear,
} from "../sim/people/inventory";
import { WEAPONS, type WeaponId } from "./rules";

export type LoadoutId = "lowvis" | "light" | "heavy" | "endgame";

/** One of the team: their gun, what they wear, what they carry, and the round they load. */
export interface Role {
  weapon: WeaponId;
  armour: ItemId;
  head?: ItemId;
  carry: ItemId[];
  /** The round loaded and carried (else the calibre's plain round); "silencer": the bolt built
   *  against the house fought (a haemolytic bolt for a house without one). */
  round?: AmmoId | "silencer";
  /** A second gun in the backpack, loaded, with spare rounds for it. */
  backup?: { weapon: WeaponId; round?: AmmoId | "silencer"; spare: number };
}

export interface Loadout {
  name: string;
  /** How the team looks: plainclothes or tactical kit. */
  posture: "plainclothes" | "tactical";
  roles: Role[];
}

/** One of each grenade. */
const GRENADES: ItemId[] = ["frag", "incendiary", "smoke", "flashbang", "sparkle"];

export const LOADOUTS: Record<LoadoutId, Loadout> = {
  lowvis: {
    name: "Low vis",
    posture: "plainclothes",
    roles: [
      { weapon: "pistol-sd", armour: "soft-vest", carry: ["medkit", "sedative"] },
      {
        weapon: "smg-sd",
        armour: "soft-vest",
        head: "uas-goggles",
        carry: ["medkit", "recon-drone"],
      },
      { weapon: "smg", armour: "soft-vest", carry: ["medkit", "flashbang"] },
      { weapon: "pistol-sd", armour: "soft-vest", carry: ["medkit", "flashbang"] },
      { weapon: "smg-sd", armour: "soft-vest", carry: ["medkit", "flashbang"] },
      { weapon: "pistol", armour: "soft-vest", carry: ["medkit", "sedative"], round: "9mm-hp" },
      { weapon: "smg", armour: "soft-vest", carry: ["medkit", "flashbang"], round: "9mm-hp" },
      { weapon: "pistol-sd", armour: "soft-vest", carry: ["medkit", "fpv-drone"] },
    ],
  },
  light: {
    name: "Light tactical",
    posture: "tactical",
    roles: [
      { weapon: "rifle", armour: "stf-vest", carry: ["medkit", "flashbang", "smoke"] },
      { weapon: "rifle-sd", armour: "stf-vest", carry: ["medkit", "frag"] },
      {
        weapon: "shotgun-semi",
        armour: "stf-vest",
        head: "uas-goggles",
        carry: ["medkit", "flashbang", "fpv-drone"],
      },
      {
        weapon: "m110-sd",
        armour: "stf-vest",
        head: "uas-goggles",
        carry: ["medkit", "recon-drone"],
      },
      { weapon: "rifle", armour: "stf-vest", carry: ["medkit", "frag", "smoke"] },
      { weapon: "smg-sd", armour: "stf-vest", carry: ["medkit", "flashbang", "flashbang"] },
      { weapon: "shotgun", armour: "stf-vest", carry: ["medkit", "frag"], round: "12g-slug" },
      { weapon: "rifle-sd", armour: "stf-vest", carry: ["medkit", "flashbang"] },
    ],
  },
  heavy: {
    name: "Heavy tactical",
    posture: "tactical",
    roles: [
      {
        weapon: "rifle",
        armour: "tactical-vest",
        carry: ["medkit", "frag", "incendiary"],
      },
      { weapon: "m249", armour: "tactical-vest", carry: ["medkit", "frag"] },
      {
        weapon: "shotgun-semi",
        armour: "tactical-vest",
        head: "uas-goggles",
        carry: ["medkit", "incendiary", "fpv-drone"],
      },
      {
        weapon: "m110",
        armour: "tactical-vest",
        head: "uas-goggles",
        carry: ["medkit", "frag", "recon-drone"],
      },
      { weapon: "rifle", armour: "tactical-vest", carry: ["medkit", "frag", "smoke"] },
      { weapon: "rpg", armour: "tactical-vest", carry: ["medkit", "frag"] },
      { weapon: "m249", armour: "tactical-vest", carry: ["medkit", "incendiary"] },
      {
        weapon: "shotgun",
        armour: "tactical-vest",
        carry: ["medkit", "incendiary"],
        round: "12g-slug",
      },
    ],
  },
  // Everything research and the dark web bring, and plenty of it. Only an H&K 416, a shotgun, the
  // M110 or the CADEX goes in the hand; the Carl Gustav (two rockets spare), the excimer lance and
  // the crossbow (the silencer built against the house fought) ride in the backpack. Every operator
  // carries one of each grenade; every sniper flies a Matrice and two FPV drones.
  endgame: {
    name: "End-game",
    posture: "tactical",
    roles: [
      {
        weapon: "rifle",
        armour: "heavy-plate",
        head: "uas-goggles",
        carry: ["trauma-kit-adv", ...GRENADES, "fpv-drone"],
        round: "556-match",
        backup: { weapon: "rpg", round: "84mm-shrapnel", spare: 2 },
      },
      {
        weapon: "cadex",
        armour: "heavy-plate",
        head: "uas-goggles",
        carry: ["trauma-kit-adv", ...GRENADES, "recon-drone", "fpv-drone", "fpv-drone"],
        round: "338-haemolytic",
      },
      {
        weapon: "shotgun-semi",
        armour: "heavy-plate",
        head: "uas-goggles",
        carry: ["trauma-kit-adv", ...GRENADES, "fpv-drone", "fpv-drone"],
        round: "12g-slug",
        backup: { weapon: "excimer-lance", round: "lance-capacitor", spare: 4 },
      },
      {
        weapon: "m110",
        armour: "heavy-plate",
        head: "uas-goggles",
        carry: ["trauma-kit-adv", ...GRENADES, "recon-drone", "fpv-drone", "fpv-drone"],
        round: "762-haemolytic",
      },
      {
        weapon: "rifle",
        armour: "heavy-plate",
        head: "uas-goggles",
        carry: ["trauma-kit-adv", ...GRENADES, "fpv-drone"],
        round: "556-haemolytic",
        backup: { weapon: "rpg", round: "84mm-incendiary", spare: 2 },
      },
      {
        weapon: "shotgun-semi",
        armour: "heavy-plate",
        head: "uas-goggles",
        carry: ["trauma-kit-adv", ...GRENADES, "fpv-drone", "fpv-drone"],
        round: "12g-incendiary",
        backup: { weapon: "excimer-lance", round: "lance-capacitor", spare: 4 },
      },
      {
        weapon: "cadex",
        armour: "heavy-plate",
        head: "uas-goggles",
        carry: ["trauma-kit-adv", ...GRENADES, "recon-drone", "fpv-drone", "fpv-drone"],
        round: "338-ap",
      },
      {
        weapon: "rifle",
        armour: "heavy-plate",
        head: "uas-goggles",
        carry: ["trauma-kit-adv", ...GRENADES, "fpv-drone", "fpv-drone"],
        round: "556-incendiary",
        backup: { weapon: "crossbow", round: "silencer", spare: 7 },
      },
    ],
  },
};

/** How many go in, at most: the landing zone's nine spots, less one to spare. */
export const MAX_TEAM = 8;

/** The item that is a weapon (not the knife everyone has). */
const weaponItem = (w: WeaponId) =>
  (Object.keys(ITEMS) as ItemId[]).find((x) => x !== "knife" && ITEMS[x].weapon === w);

/** A round as a role names it, against a house ("silencer": the bolt built against it, else a
 *  haemolytic bolt). */
function roundFor(round: AmmoId | "silencer" | undefined, bloodline?: string) {
  if (round !== "silencer") return round;
  const silencer = `silencer-${bloodline}`;
  return silencer in AMMO ? (silencer as AmmoId) : "bolt-haemolytic";
}

/** The round a role loads against a house. */
export const roleRound = (role: Role, bloodline?: string) => roundFor(role.round, bloodline);

/** A role's gear: worn, packed, its gun loaded with three loads more, the backup gun loaded with
 *  its spares (what doesn't fit is left). */
export function roleGear(role: Role, bloodline?: string): { gear: Gear; left: ItemId[] } {
  const gear = emptyGear();
  const left: ItemId[] = [];
  const gun = weaponItem(role.weapon);
  if (gun) putIn(gear, gun, { slot: "weapon" });
  // The backup first, so the long gun and its rounds find the backpack empty.
  if (role.backup) {
    const b = role.backup;
    const item = weaponItem(b.weapon)!;
    const w = WEAPONS[b.weapon];
    const round = w.calibre ? (roundFor(b.round, bloodline) ?? PLAIN[w.calibre]) : undefined;
    const spot = findSpot(gear, item, ["pack", "pocket0", "pocket1"]);
    if (!spot) left.push(item);
    else putIn(gear, item, spot, round ? { ammo: w.clip, loaded: round } : {});
    if (round && stowRounds(gear, round, b.spare)) left.push(round);
  }
  left.push(
    ...packGear([role.armour, ...(role.head ? [role.head] : []), ...role.carry], gear).left,
  );
  const w = WEAPONS[role.weapon];
  if (w.calibre) {
    const round = roleRound(role, bloodline) ?? PLAIN[w.calibre];
    gear.ammo = w.clip;
    gear.loaded = round;
    if (stowRounds(gear, round, w.clip * 3)) left.push(round);
  }
  return { gear, left };
}
