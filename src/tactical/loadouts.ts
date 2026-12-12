// The skirmish's loadouts (docs/design/tactical.md, Skirmish): what a team of four carries, from
// the low-vis team to the end-game team with what research brings.
import type { AmmoId } from "../data/ammo";
import { PLAIN } from "../data/ammo";
import type { ItemId } from "../data/equipment";
import { ITEMS } from "../data/equipment";
import { packGear, stowRounds, type Gear } from "../sim/people/inventory";
import { WEAPONS, type WeaponId } from "./rules";

export type LoadoutId = "lowvis" | "light" | "heavy" | "endgame";

/** One of the four: their gun, what they wear, what they carry, and the round they load. */
export interface Role {
  weapon: WeaponId;
  armour: ItemId;
  head?: ItemId;
  carry: ItemId[];
  /** The round loaded and carried (else the calibre's plain round). */
  round?: AmmoId;
}

export interface Loadout {
  name: string;
  /** How the team looks: plainclothes or tactical kit. */
  posture: "plainclothes" | "tactical";
  roles: Role[];
}

export const LOADOUTS: Record<LoadoutId, Loadout> = {
  lowvis: {
    name: "Low vis",
    posture: "plainclothes",
    roles: [
      { weapon: "pistol-sd", armour: "soft-vest", carry: ["medkit", "sedative"] },
      { weapon: "smg-sd", armour: "soft-vest", carry: ["medkit", "recon-drone"] },
      { weapon: "smg", armour: "soft-vest", carry: ["medkit", "flashbang"] },
      { weapon: "pistol-sd", armour: "soft-vest", carry: ["medkit", "flashbang"] },
    ],
  },
  light: {
    name: "Light tactical",
    posture: "tactical",
    roles: [
      { weapon: "rifle", armour: "stf-vest", head: "helmet", carry: ["medkit", "flashbang"] },
      { weapon: "rifle-sd", armour: "stf-vest", head: "helmet", carry: ["medkit", "frag"] },
      {
        weapon: "shotgun-semi",
        armour: "stf-vest",
        head: "helmet",
        carry: ["medkit", "flashbang", "fpv-drone"],
      },
      {
        weapon: "m110-sd",
        armour: "stf-vest",
        head: "helmet",
        carry: ["medkit", "recon-drone"],
      },
    ],
  },
  heavy: {
    name: "Heavy tactical",
    posture: "tactical",
    roles: [
      {
        weapon: "rifle",
        armour: "tactical-vest",
        head: "helmet",
        carry: ["medkit", "frag", "incendiary"],
      },
      { weapon: "m249", armour: "tactical-vest", head: "helmet", carry: ["medkit", "frag"] },
      {
        weapon: "shotgun-semi",
        armour: "tactical-vest",
        head: "helmet",
        carry: ["medkit", "incendiary", "fpv-drone"],
      },
      {
        weapon: "m110",
        armour: "tactical-vest",
        head: "helmet",
        carry: ["medkit", "frag", "recon-drone"],
      },
    ],
  },
  endgame: {
    name: "End-game",
    posture: "tactical",
    roles: [
      {
        weapon: "rifle",
        armour: "heavy-plate",
        head: "helmet",
        carry: ["trauma-kit-adv", "uv-flare", "motion-tracker"],
        round: "556-silver",
      },
      {
        weapon: "m240b",
        armour: "heavy-plate",
        head: "helmet",
        carry: ["trauma-kit-adv", "frag"],
        round: "762-silver",
      },
      {
        weapon: "rpg",
        armour: "heavy-plate",
        head: "helmet",
        carry: ["trauma-kit-adv", "frag", "fpv-drone"],
      },
      {
        weapon: "m110",
        armour: "heavy-plate",
        head: "thermal-sight",
        carry: ["trauma-kit-adv", "uv-flare", "isr-drone"],
        round: "762-silver",
      },
    ],
  },
};

/** The item that is a weapon (not the knife everyone has). */
const weaponItem = (w: WeaponId) =>
  (Object.keys(ITEMS) as ItemId[]).find((x) => x !== "knife" && ITEMS[x].weapon === w);

/** A role's gear: worn, packed, its gun loaded and three loads more (what doesn't fit is left). */
export function roleGear(role: Role): { gear: Gear; left: ItemId[] } {
  const gun = weaponItem(role.weapon);
  const items: ItemId[] = [
    ...(gun ? [gun] : []),
    role.armour,
    ...(role.head ? [role.head] : []),
    ...role.carry,
  ];
  const { gear, left } = packGear(items);
  const w = WEAPONS[role.weapon];
  if (w.calibre) {
    const round = role.round ?? PLAIN[w.calibre];
    gear.ammo = w.clip;
    gear.loaded = round;
    stowRounds(gear, round, w.clip * 3);
  }
  return { gear, left };
}
