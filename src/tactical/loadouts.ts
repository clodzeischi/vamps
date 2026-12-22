// The skirmish's loadouts (docs/design/tactical.md, Skirmish): what a team of up to eight carries,
// from the low-vis team to the end-game team with what research brings. A smaller team is the
// first few roles, so each list runs from the core of a team outwards.
import type { AmmoId } from "../data/ammo";
import { AMMO, PLAIN } from "../data/ammo";
import type { ItemId } from "../data/equipment";
import { ITEMS } from "../data/equipment";
import { packGear, stowRounds, type Gear } from "../sim/people/inventory";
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
  // The nastiest of what research and the dark web bring, each round matched to its gun's work:
  // a match rifle and slugs up front for the thralls that most sites are, haemolytic for the
  // vampires (their blood coagulates; one brought down never rises), the CADEX through armour,
  // incendiary for both, xenon grenades, and the silencer built against the house for its elder.
  endgame: {
    name: "End-game",
    posture: "tactical",
    roles: [
      {
        weapon: "rifle",
        armour: "heavy-plate",
        head: "uas-goggles",
        carry: ["trauma-kit-adv", "incendiary", "frag", "fpv-drone"],
        round: "556-match",
      },
      {
        weapon: "m249",
        armour: "heavy-plate",
        head: "night-optics",
        carry: ["trauma-kit-adv", "incendiary", "sparkle", "motion-tracker"],
        round: "556-haemolytic",
      },
      {
        weapon: "shotgun-semi",
        armour: "heavy-plate",
        carry: ["trauma-kit-adv", "incendiary", "incendiary", "sparkle"],
        round: "12g-slug",
      },
      {
        weapon: "cadex",
        armour: "heavy-plate",
        head: "night-optics",
        carry: ["trauma-kit-adv", "flashbang", "flashbang"],
        round: "338-haemolytic",
      },
      {
        weapon: "m240b",
        armour: "heavy-plate",
        carry: ["trauma-kit-adv", "frag", "incendiary"],
        round: "762-incendiary",
      },
      {
        weapon: "rpg",
        armour: "heavy-plate",
        carry: ["trauma-kit-adv", "sparkle"],
        round: "84mm-incendiary",
      },
      {
        weapon: "m240b",
        armour: "heavy-plate",
        head: "night-optics",
        carry: ["trauma-kit-adv", "sparkle", "frag"],
        round: "762-haemolytic",
      },
      {
        weapon: "crossbow",
        armour: "heavy-plate",
        head: "night-optics",
        carry: ["trauma-kit-adv", "flashbang", "haem-serum"],
        round: "silencer",
      },
    ],
  },
};

/** How many go in, at most: the landing zone's nine spots, less one to spare. */
export const MAX_TEAM = 8;

/** The item that is a weapon (not the knife everyone has). */
const weaponItem = (w: WeaponId) =>
  (Object.keys(ITEMS) as ItemId[]).find((x) => x !== "knife" && ITEMS[x].weapon === w);

/** The round a role loads against a house. */
export function roleRound(role: Role, bloodline?: string): AmmoId | undefined {
  if (role.round !== "silencer") return role.round;
  const silencer = `silencer-${bloodline}`;
  return silencer in AMMO ? (silencer as AmmoId) : "bolt-haemolytic";
}

/** A role's gear: worn, packed, its gun loaded and three loads more (what doesn't fit is left). */
export function roleGear(role: Role, bloodline?: string): { gear: Gear; left: ItemId[] } {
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
    const round = roleRound(role, bloodline) ?? PLAIN[w.calibre];
    gear.ammo = w.clip;
    gear.loaded = round;
    stowRounds(gear, round, w.clip * 3);
  }
  return { gear, left };
}
