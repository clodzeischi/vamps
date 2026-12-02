// Per-agent equipment (docs/design/base.md, inventory: docs/design/inventory.md): what each agent carries.
// The team's kit (civilian, plainclothes, tactical) still sets noise and
// concealment; it also decides which of an agent's items go along: a
// civilian carries only civilian items, plainclothes adds what can be
// hidden, tactical takes everything. Bought on the dark web for a base's armoury; carried
// by the agent; lost with them.
import type { KitId } from "./kit";
import { AMMO, AMMO_IDS, CALIBRES, type AmmoId } from "./ammo";
import type { Calibre } from "./ammo";
import type { Band } from "./strains";

export type ItemId =
  | "knife"
  | "pistol"
  | "pistol-sd"
  | "smg"
  | "shotgun"
  | "shotgun-semi"
  | "rifle"
  | "rifle-sd"
  | "m249"
  | "m240b"
  | "m110"
  | "m110-sd"
  | "rpg"
  | "soft-vest"
  | "tactical-vest"
  | "helmet"
  | "incendiary"
  | "medkit"
  | "biopsy-kit"
  | "uhmwpe-vest"
  | "stf-vest"
  | "heavy-plate"
  | "trauma-kit-adv"
  | "uv-flare"
  | "crossbow"
  | "coated-knife"
  | "flashbang"
  | "strobe"
  | "haem-serum"
  | "sedative"
  | "vampire-sedative"
  | "sparkle"
  | "lumen-365"
  | "lumen-405"
  | "excimer-lance"
  | "lantern-suit"
  | "night-optics"
  | "thermal-sight"
  | "motion-tracker"
  | "isr-drone"
  | AmmoId
  | SampleId;

/** Special rounds (docs/design/research.md, "Weapons and ammunition"): what a magazine or bolt loads. */
/** A silencer bolt, one for each house (Antisense silencing). */
export type SilencerId = `silencer-${SampleHouse}`;

/** The houses a tissue sample can come from, and how a sample names them. */
export const SAMPLE_HOUSES = {
  ashgrove: "Ashgrove",
  huaca: "Huaca",
  carcassonne: "Perfecti",
  sahel: "Sahel",
  jade: "Jade",
  nullarbor: "Nullarbor",
} as const;
export type SampleHouse = keyof typeof SAMPLE_HOUSES;
/** A sample's kind follows the enemy it came from (docs/design/research.md, "Tissue samples"). */
export type SampleKind = "vampire" | "feral" | "elder";
export type SampleId = `sample-${SampleKind}-${SampleHouse}`;
export const sampleId = (kind: SampleKind, house: SampleHouse): SampleId =>
  `sample-${kind}-${house}`;
/** A sample's kind and house, or null if the item isn't one. */
export function sampleOf(item: string): { kind: SampleKind; house: SampleHouse } | null {
  const m = /^sample-(vampire|feral|elder)-(\w+)$/.exec(item);
  return m && m[2]! in SAMPLE_HOUSES
    ? { kind: m[1] as SampleKind, house: m[2] as SampleHouse }
    : null;
}
/** Where an item can be worn: in the hand, as armour, as a helmet. Anything else is only carried (pockets, backpack). */
export type Slot = "weapon" | "armour" | "helmet" | "carried";

interface ItemDef {
  id: ItemId;
  name: string;
  slot: Slot;
  /** Cells it takes in a pocket or the backpack: width, height (long things stand upright). */
  size: [number, number];
  /** The quietest kit it goes with: civilian items go everywhere, tactical ones only with tactical kit. */
  kit: KitId;
  cost: number;
  /** Auto-combat damage, 1 = the old plainclothes pistol-and-vest team. */
  firepower?: number;
  /** Share of incoming damage stopped. */
  armour?: number;
  /** What it is on the battlescape. */
  weapon?: WeaponId;
  /** What it does when used from a pocket or the backpack. */
  use?: "throw" | "heal" | "device" | "inject";
  /** A sedative injector: the kind of enemy it puts under. */
  sedates?: "thrall" | "vampire";
  /** Used up when used (incendiaries thrown, medkits opened, magazines loaded). */
  consumable?: boolean;
  /** May travel by courier between bases (no weapons). */
  courier?: boolean;
  /** Research or engineering that makes it available. */
  requires?: string;
  /** The battle view's model (public/assets/items/models/<model>.glb) when it's shared, not the item's own. */
  model?: string;
  /** The inventory icon (public/assets/items/icons/<icon>.webp) when it's shared, not the item's own. */
  icon?: string;
  /** Uses in one kit (the Biopsy kit's samples, an advanced trauma kit's); refilled at home. */
  uses?: number;
  /** A trauma kit: health it gives back (else MEDKIT_HEAL). */
  heals?: number;
  /** Armour: the share of a claw strike's damage that gets through (the UHMWPE vest). */
  claws?: number;
  /** Haem serum: health back each turn after the first, for so many turns. */
  regen?: { per: number; turns: number };
  /** Head-mounted optics (the helmet slot): night optics or a thermal sight. */
  optics?: "night" | "thermal";
  /** The Lantern suit: a vampire that claws the wearer is burned. */
  lantern?: boolean;
  description: string;
}

const SAMPLE_WORDS: Record<SampleKind, string> = {
  vampire: "a vampire",
  feral: "a feral vampire",
  elder: "an elder",
};
/** Tissue samples, one item for each house and kind: loot, carried home for the laboratories. */
const SAMPLE_ITEMS = Object.fromEntries(
  (Object.keys(SAMPLE_HOUSES) as SampleHouse[]).flatMap((house) =>
    (["vampire", "feral", "elder"] as const).map((kind) => {
      const id = sampleId(kind, house);
      const def: ItemDef = {
        id,
        model: "tissue-sample",
        icon: "tissue-sample",
        name: `Tissue sample (${SAMPLE_HOUSES[house]}, ${kind})`,
        slot: "carried",
        size: [1, 1],
        kit: "civilian",
        cost: 0,
        courier: true,
        description: `Tissue from ${SAMPLE_WORDS[kind]} of ${SAMPLE_HOUSES[house] === "Perfecti" ? "the Perfecti" : `the ${SAMPLE_HOUSES[house]} house`}, cold in its canister: for a laboratory.`,
      };
      return [id, def];
    }),
  ),
) as Record<SampleId, ItemDef>;

/** A round's art: its own icon, colour-coded by type (item-art.md, "Ammunition"); on the ground
 * one ammunition can for every round but the 84 mm, which keeps its own. */
function ammoArt(id: AmmoId): { model: string; icon: string } {
  if (id.startsWith("silencer-")) return { model: "ammo-can", icon: "bolt-silencer" };
  return { model: AMMO[id].calibre === "84mm" ? "rocket" : "ammo-can", icon: id };
}

/** Rounds (data/ammo.ts), one item for each type: stacked in the inventory; the armoury counts rounds. */
const AMMO_ITEMS = Object.fromEntries(
  AMMO_IDS.map((id) => {
    const a = AMMO[id];
    const cal = CALIBRES[a.calibre];
    const def: ItemDef = {
      id,
      name: a.name,
      slot: "carried",
      size: cal.size,
      kit: a.tactical ? "tactical" : "plainclothes",
      cost: a.cost,
      consumable: true,
      courier: true,
      ...(a.requires ? { requires: a.requires } : {}),
      ...ammoArt(id),
      description: a.description,
    };
    return [id, def];
  }),
) as Record<AmmoId, ItemDef>;

export const ITEMS: Record<ItemId, ItemDef> = {
  knife: {
    id: "knife",
    name: "Combat knife",
    slot: "weapon",
    size: [1, 2],
    kit: "civilian",
    cost: 0,
    firepower: 0.55,
    weapon: "knife",
    description:
      "The weapon of last resort. Enables silent takedowns. Rumor has it, the OPV knives were forged from the swords of the Order of Calatrava.",
  },
  pistol: {
    id: "pistol",
    name: "Glock 19",
    slot: "weapon",
    size: [1, 2],
    kit: "plainclothes",
    cost: 1_500,
    firepower: 0.9,
    weapon: "pistol",
    description:
      "9 mm pistol. Standard OPV issue firearm. Can be concealed. Common firearm among many police departments all over the world.",
  },
  "pistol-sd": {
    id: "pistol-sd",
    name: "Glock 19, suppressed",
    slot: "weapon",
    size: [1, 3],
    kit: "plainclothes",
    cost: 3_000,
    firepower: 0.85,
    weapon: "pistol-sd",
    description:
      "9 mm, a suppressed Glock. Can be concealed. Suppressor makes the weapon more discreet on the streets.",
  },
  smg: {
    id: "smg",
    name: "Sig Sauer MPX",
    slot: "weapon",
    size: [1, 3],
    kit: "plainclothes",
    cost: 4_000,
    firepower: 1.1,
    weapon: "smg",
    description:
      "9 mm sub-machine gun. Can be concealed. A fast-firing weapon for close-quarters combat.",
  },
  shotgun: {
    id: "shotgun",
    name: "Mossberg 590",
    slot: "weapon",
    size: [2, 4],
    kit: "tactical",
    cost: 2_000,
    firepower: 1.3,
    weapon: "shotgun",
    description: "12-gauge pump action shotgun. Devastating up close. Used by the U.S. Army.",
  },
  "shotgun-semi": {
    id: "shotgun-semi",
    name: "Benelli M4",
    slot: "weapon",
    size: [2, 4],
    kit: "tactical",
    cost: 3_500,
    firepower: 1.4,
    weapon: "shotgun-semi",
    description: "12-gauge, gas-operated shotgun. Allows for rapid follow-up shots.",
  },
  rifle: {
    id: "rifle",
    name: "H&K 416",
    slot: "weapon",
    size: [2, 4],
    kit: "tactical",
    cost: 5_000,
    firepower: 1.3,
    weapon: "rifle",
    description:
      "5.56 mm carbine. Fast, accurate, and reliable. Used by many SOF units all over the world.",
  },
  m249: {
    id: "m249",
    name: "M249 light machine gun",
    slot: "weapon",
    size: [2, 5],
    kit: "tactical",
    cost: 9_000,
    firepower: 1.6,
    weapon: "m249",
    description: "5.56 mm squad automatic weapon: fires six-round bursts from a box of 30.",
  },
  m240b: {
    id: "m240b",
    name: "M240B machine gun",
    slot: "weapon",
    size: [2, 5],
    kit: "tactical",
    cost: 12_000,
    firepower: 1.7,
    weapon: "m240b",
    description:
      "A full-power 7.62 mm machine gun: seven-round bursts. Scatters wider. Gets the point across unequivocally.",
  },
  rpg: {
    id: "rpg",
    name: "Carl Gustav M4",
    slot: "weapon",
    size: [2, 5],
    kit: "tactical",
    cost: 15_000,
    firepower: 1.8,
    weapon: "rpg",
    description: "84 mm recoilless rifle, one round at a time. Can fire a variety of warheads.",
  },
  m110: {
    id: "m110",
    name: "M110 sniper rifle",
    slot: "weapon",
    size: [2, 5],
    kit: "tactical",
    cost: 11_000,
    firepower: 1.4,
    weapon: "m110",
    description: "Semi-automatic 7.62 mm precision rifle. Excellent grouping and range.",
  },
  "m110-sd": {
    id: "m110-sd",
    name: "M110, suppressed",
    slot: "weapon",
    size: [2, 5],
    kit: "tactical",
    cost: 15_000,
    firepower: 1.35,
    weapon: "m110-sd",
    description:
      "The M110 with a suppressor: one aimed 7.62 mm round at a time, from further off than anyone hears it.",
  },
  "rifle-sd": {
    id: "rifle-sd",
    name: "H&K 416, suppressed",
    slot: "weapon",
    size: [2, 5],
    kit: "tactical",
    cost: 8_000,
    firepower: 1.25,
    weapon: "rifle-sd",
    description:
      "5.56 mm, the 416 with a suppressor: quiet, a little weaker, and long. Still fits the backpack.",
  },
  "soft-vest": {
    id: "soft-vest",
    name: "Soft vest",
    slot: "armour",
    size: [2, 3],
    kit: "plainclothes",
    cost: 1_000,
    armour: 0.15,
    description: "Under a shirt. Stops a knife, slows a bullet. Standard issue.",
  },
  "tactical-vest": {
    id: "tactical-vest",
    name: "Plate carrier",
    slot: "armour",
    size: [2, 3],
    kit: "tactical",
    cost: 6_000,
    armour: 0.4,
    description: "Plates front and back, pouches, a collar against teeth.",
  },
  helmet: {
    id: "helmet",
    name: "Ballistic helmet",
    slot: "helmet",
    size: [2, 2],
    kit: "tactical",
    cost: 1_500,
    armour: 0.1,
    description: "Aramid shell. Takes a little off every hit.",
  },
  incendiary: {
    id: "incendiary",
    name: "Incendiary grenade",
    slot: "carried",
    size: [1, 1],
    kit: "tactical",
    cost: 800,
    use: "throw",
    consumable: true,
    description: "Thermite: a 3 × 3 fire that burns a vampire twice as hard.",
  },
  medkit: {
    id: "medkit",
    name: "IFAK",
    slot: "carried",
    size: [2, 1],
    kit: "plainclothes",
    cost: 600,
    use: "heal",
    heals: 10,
    uses: 3,
    consumable: true,
    courier: true,
    description:
      "An individual first aid kit, tourniquets and dressings: patches the operative or one next to them (10 health), three times.",
  },
  "uhmwpe-vest": {
    id: "uhmwpe-vest",
    model: "soft-vest-coyote",
    icon: "soft-vest-coyote",
    name: "UHMWPE vest",
    slot: "armour",
    size: [2, 3],
    kit: "plainclothes",
    cost: 3_000,
    armour: 0.2,
    claws: 0.7,
    requires: "bite-weave",
    description: "Under a shirt. A tooth slides off it: claws do 30% less.",
  },
  "stf-vest": {
    id: "stf-vest",
    name: "STF vest",
    slot: "armour",
    size: [2, 3],
    kit: "plainclothes",
    cost: 9_000,
    armour: 0.35,
    requires: "stf",
    description:
      "Aramid soaked in a fluid that locks solid when struck. Near a plate, and still hidden.",
  },
  "heavy-plate": {
    id: "heavy-plate",
    model: "tactical-vest-grey",
    icon: "tactical-vest-grey",
    name: "Heavy plate",
    slot: "armour",
    size: [2, 3],
    kit: "tactical",
    cost: 14_000,
    armour: 0.55,
    requires: "boron-carbide",
    description:
      "Boron carbide over an STF backing: the best we have. No way to pass it off as a coat.",
  },
  "trauma-kit-adv": {
    id: "trauma-kit-adv",
    name: "Trauma kit",
    slot: "carried",
    size: [2, 1],
    kit: "plainclothes",
    cost: 1_200,
    use: "heal",
    heals: 20,
    uses: 4,
    consumable: true,
    courier: true,
    requires: "combat-surgery",
    description:
      "Junctional clamps, haemostatic gauze, whole blood: patches the operative or one next to them (20 health), four times. Refilled at home.",
  },
  "uv-flare": {
    id: "uv-flare",
    name: "UV flare",
    slot: "carried",
    size: [1, 1],
    kit: "plainclothes",
    cost: 600,
    use: "throw",
    consumable: true,
    courier: true,
    requires: "uv-weaponry",
    description:
      "Thrown: a steady ultraviolet glow around where it lands, for the rest of the fight. Vampires won't walk into it. It blinds the people in it for a turn.",
  },
  crossbow: {
    id: "crossbow",
    name: "Crossbow",
    slot: "weapon",
    size: [1, 4],
    kit: "plainclothes",
    cost: 8_000,
    firepower: 0.7,
    weapon: "crossbow",
    requires: "haemolytic-chemistry",
    description:
      "A compact hunting crossbow with a cocking lever: silent, one bolt at a time. Fires haemolytic or coated bolts.",
  },
  "coated-knife": {
    id: "coated-knife",
    name: "Coated knife",
    slot: "weapon",
    size: [1, 2],
    kit: "plainclothes",
    cost: 1_500,
    firepower: 0.6,
    weapon: "coated-knife",
    requires: "metalloporphyrins",
    description:
      "A fighting knife with a porphyrin-coated blade: silent, twice the harm to a vampire, and one it drops never rises.",
  },
  flashbang: {
    id: "flashbang",
    name: "Flashbang",
    slot: "carried",
    size: [1, 1],
    kit: "tactical",
    cost: 300,
    use: "throw",
    consumable: true,
    courier: true,
    requires: "sensory-physiology",
    description:
      "A stun grenade: thralls near where it goes off lose their next turn. Loud. Used up when thrown.",
  },
  strobe: {
    id: "strobe",
    name: "Strobe",
    slot: "carried",
    size: [1, 1],
    kit: "plainclothes",
    cost: 500,
    use: "throw",
    consumable: true,
    courier: true,
    requires: "sensory-physiology",
    description:
      "Thrown: a burst of strobing light tuned to their retina. Vampires within 5 tiles that see it lose half their next turn. Silent. Used up.",
  },
  "biopsy-kit": {
    id: "biopsy-kit",
    name: "Biopsy kit",
    slot: "carried",
    size: [2, 1],
    kit: "plainclothes",
    cost: 300,
    uses: 4,
    courier: true,
    requires: "archives-1",
    description:
      "Needles, a bone drill and cold vials: next to a vampire's body (in torpor, or destroyed but not burnt), takes a tissue sample for the laboratories. Four samples, then it's refilled at home.",
  },
  "haem-serum": {
    id: "haem-serum",
    name: "Haem serum",
    slot: "carried",
    size: [1, 1],
    kit: "plainclothes",
    cost: 1_000,
    use: "heal",
    heals: 25,
    regen: { per: 5, turns: 3 },
    consumable: true,
    courier: true,
    requires: "tissue-regeneration",
    description:
      "An autoinjector of their repair, borrowed: 25 health at once, then 5 a turn for three turns. Used up.",
  },
  sedative: {
    id: "sedative",
    name: "Sedative injector",
    slot: "carried",
    size: [1, 1],
    kit: "civilian",
    cost: 400,
    use: "inject",
    sedates: "thrall",
    consumable: true,
    courier: true,
    description:
      "An autoinjector of a fast anaesthetic, into a thrall next to you: it sleeps, to be taken alive. Vampires burn it off. Used up.",
  },
  "vampire-sedative": {
    id: "vampire-sedative",
    name: "Vampire sedative",
    slot: "carried",
    size: [1, 1],
    kit: "plainclothes",
    cost: 1_500,
    use: "inject",
    sedates: "vampire",
    consumable: true,
    courier: true,
    requires: "vampire-sedation",
    description:
      "An autoinjector of the sedative their blood can't break down, into a vampire next to you: badly hurt, it goes into torpor and stays there long enough to be taken alive; in torpor, it stays down longer; fresh, it's only slowed. Used up.",
  },
  sparkle: {
    id: "sparkle",
    name: "Sparkle",
    slot: "carried",
    size: [1, 1],
    kit: "tactical",
    cost: 2_000,
    use: "throw",
    consumable: true,
    courier: true,
    requires: "pulsed-xenon",
    description:
      "A pulsed-xenon flash grenade: a blink of ultraviolet that burns vampires within 2 tiles, finishes them for good, and turns bodies in torpor to ash. People don't feel it. Used up.",
  },
  "lumen-365": {
    id: "lumen-365",
    name: "Lumen lamp (365 nm)",
    slot: "weapon",
    size: [1, 3],
    kit: "tactical",
    cost: 15_000,
    firepower: 0.8,
    weapon: "lumen-365",
    requires: "led-arrays",
    description:
      "A UVA LED array behind a lens: a 4-tile beam that burns vampires (half as much again if 365 nm is their band), ignores armour, and dazzles people (blind for a turn, unhurt). Four shots a battery.",
  },
  "lumen-405": {
    id: "lumen-405",
    name: "Lumen lamp (405 nm)",
    slot: "weapon",
    size: [1, 3],
    kit: "tactical",
    cost: 15_000,
    firepower: 0.8,
    weapon: "lumen-405",
    requires: "led-arrays",
    description:
      "A violet LED array behind a lens: a 4-tile beam that burns vampires (half as much again if 405 nm is their band), ignores armour, and dazzles people (blind for a turn, unhurt). Four shots a battery.",
  },
  "excimer-lance": {
    id: "excimer-lance",
    name: "Excimer lance",
    slot: "weapon",
    size: [2, 5],
    kit: "tactical",
    cost: 60_000,
    firepower: 1.3,
    weapon: "excimer-lance",
    requires: "excimer",
    description:
      "A xenon-chloride laser at 308 nm: a silent beam out to 20 tiles that burns vampires (half as much again if UVB is their band) and barely marks people, though it dazzles them for a turn. Ignores armour. Four shots a capacitor.",
  },
  "lantern-suit": {
    id: "lantern-suit",
    name: "Lantern suit",
    slot: "armour",
    size: [2, 3],
    kit: "tactical",
    cost: 40_000,
    armour: 0.4,
    lantern: true,
    requires: "lantern-suit",
    description:
      "Armour lined with UV emitters that light when struck: a vampire that claws the wearer is burned, and they learn to go for someone else.",
  },
  "night-optics": {
    id: "night-optics",
    name: "Night optics",
    slot: "helmet",
    size: [2, 2],
    kit: "plainclothes",
    cost: 6_000,
    optics: "night",
    requires: "image-intensification",
    description:
      "A head mount with an image-intensifier tube: sees 14 tiles at night instead of 9. Worn in place of a helmet, so no helmet armour.",
  },
  "thermal-sight": {
    id: "thermal-sight",
    name: "Thermal sight",
    slot: "helmet",
    size: [2, 2],
    kit: "tactical",
    cost: 10_000,
    optics: "thermal",
    requires: "thermoregulation",
    description:
      "A thermal imager on a head mount: they run cold, so vampires show as dark shapes 14 tiles off, day or night, even the Jade Court's. Worn in place of a helmet.",
  },
  "motion-tracker": {
    id: "motion-tracker",
    name: "Motion tracker",
    slot: "carried",
    size: [1, 2],
    kit: "tactical",
    cost: 5_000,
    use: "device",
    courier: true,
    requires: "doppler",
    description:
      "A handheld Doppler radar: a sweep shows everything moving within 12 tiles, through walls, until the enemy has moved again. 10 TU.",
  },
  "isr-drone": {
    id: "isr-drone",
    name: "ISR drone",
    slot: "carried",
    size: [2, 2],
    kit: "tactical",
    cost: 25_000,
    use: "device",
    courier: true,
    requires: "persistent-isr",
    description:
      "A quadcopter with a thermal camera: launched, it hovers overhead and shows anyone in the open within 15 tiles for 3 turns. Recovered with a win. 15 TU.",
  },
  ...SAMPLE_ITEMS,
  ...AMMO_ITEMS,
};
export const ITEM_IDS = Object.keys(ITEMS) as ItemId[];
export const isItemId = (x: unknown): x is ItemId => typeof x === "string" && x in ITEMS;

/** What a medkit patches after a fight. */
export const MEDKIT_HEAL = 10;
/** Cargo load per item (a crate of four is one seat). */
export const ITEM_LOAD = 0.25;

const KIT_ORDER: KitId[] = ["civilian", "plainclothes", "tactical"];
/** Whether an item goes along with a kit. */
export const allowedWith = (item: ItemId, kit: KitId) =>
  KIT_ORDER.indexOf(ITEMS[item].kit) <= KIT_ORDER.indexOf(kit);

/** Profile (docs/design/inventory.md, "Profile"): how much an item makes its carrier look like what
 *  they are. Most go by their kit (anything that passes in civilian clothes 0); these are their own. */
const PROFILE: Partial<Record<ItemId, number>> = {
  "coated-knife": 0,
  smg: 2,
  crossbow: 2,
  "night-optics": 1,
  m249: 4,
  m240b: 4,
  rpg: 4,
  "excimer-lance": 4,
  "lumen-365": 2,
  "lumen-405": 2,
  "heavy-plate": 3,
  "lantern-suit": 3,
};
export function profileOf(item: ItemId): number {
  const d = ITEMS[item];
  if (!d || d.kit === "civilian" || sampleOf(item) || item in AMMO) return 0;
  const own = PROFILE[item];
  if (own !== undefined) return own;
  if (d.kit === "plainclothes") return d.slot === "carried" ? 0 : 1;
  return d.slot === "weapon" ? 3 : d.slot === "carried" ? 1 : 2;
}

/** What a new agent is issued (free): a pistol, 32 rounds of 9 mm ball, a soft vest. */
export const STANDARD_ISSUE = {
  weapon: "pistol" as ItemId,
  armour: "soft-vest" as ItemId,
  carried: [] as ItemId[],
  rounds: [["9mm-ball", 32]] as [AmmoId, number][],
};
/** Padua's armoury at the start: a full strike team in tactical kit. */
export const FOUNDING_ARMOURY: Partial<Record<ItemId, number>> = {
  rifle: 6,
  shotgun: 2,
  "tactical-vest": 8,
  helmet: 8,
  incendiary: 8,
  medkit: 4,
  "556-ball": 192,
  "12g-buckshot": 64,
  "9mm-ball": 128,
};

// ---------------------------------------------------------------------------
// Weapons: what each fires, how far, how fast and how true (the battle's rules use these: tactical/).
// ---------------------------------------------------------------------------

export type WeaponId =
  | "pistol"
  | "pistol-sd"
  | "smg"
  | "rifle"
  | "rifle-sd"
  | "m110-sd"
  | "shotgun"
  | "shotgun-semi"
  | "m249"
  | "m240b"
  | "m110"
  | "rpg"
  | "knife"
  | "coated-knife"
  | "crossbow"
  | "lumen-365"
  | "lumen-405"
  | "excimer-lance"
  | "claws";

export interface WeaponDef {
  id: WeaponId;
  name: string;
  /** The rounds it takes (data/ammo.ts); none for a blade or claws. Its damage, spread, pellets and
   *  blast below are with the calibre's plain round (derived: fireOf has them for any round). */
  calibre?: Calibre;
  /** What it makes of a round's damage and spread: each at least 1 (it can't make a round truer). */
  dmgMul?: number;
  spreadMul?: number;
  damage: [number, number];
  /**
   * Base accuracy: the cone's σ in degrees for an average shooter's snap
   * shot (tactical/ballistics.ts spread). Smaller is better.
   */
  spread: number;
  /**
   * A shotgun: this many pellets, each doing `damage` (so it hits hardest
   * close in, where most of them land), each scattered a further
   * `pelletSpread` degrees (σ).
   */
  pellets?: number;
  pelletSpread?: number;
  crit: number;
  /** Rounds before a reload (0: never reloads). */
  clip: number;
  melee: boolean;
  /** Rounds in a burst (0: no burst fire). */
  burst: number;
  /**
   * What each way of firing costs, as a share of the operator's time units: a snap shot, an aimed
   * shot, a burst, a blow (blades and claws). A mode left out, the weapon hasn't got: a machine gun
   * only bursts (reaction fire is still a single round, at the burst's cost).
   */
  tu: { snap?: number; aimed?: number; burst?: number; strike?: number };
  /** Tiles out to which it is as accurate as its cone; beyond, the cone widens (ballistics.ts). */
  effectiveRange: number;
  /**
   * An explosive round (a rocket): it flies like any other and goes off where
   * it stops, hurting everyone within `radius` tiles that the blast reaches
   * (not through walls): the damage in full at the centre, less further out.
   */
  blast?: { radius: number };
  /** Quiet: no one hears it, and a target that drops doesn't give a concealed team away. */
  suppressed?: boolean;
  /** Porphyrin-coated (the coated knife): hits as a coated round. */
  coated?: boolean;
  /** The furthest it reaches, in tiles (else as far as can be seen, or its optic sees). */
  maxRange?: number;
  /**
   * An optic: its holder sees this far by day, or to what's lit at night
   * (tiles; past SIGHT), and can shoot as far. The dark still limits it.
   */
  scope?: number;
  /** Ultraviolet: harms vampires only (`human` to people), ignores armour, ×1.6 on the house's band, and
   *  what it drops is ash. */
  uv?: { band: Band; human: number };
}

/**
 * Damage is in the same units as HP, and an agent's HP is their Vitality
 * (30–50 for a recruit). A rifle's 18–30 takes two hits to drop most agents;
 * a critical (×1.5) can do it in one. Every HP, damage and armour figure in
 * the battle is on this scale (×6 from the first draft's).
 */
export const WEAPONS: Record<WeaponId, WeaponDef> = {
  pistol: {
    id: "pistol",
    calibre: "9mm",
    dmgMul: 1.2,
    spreadMul: 1.0,
    name: "Glock 19",
    damage: [12, 24],
    spread: 2.2,
    crit: 5,
    clip: 6,
    melee: false,
    burst: 0,
    tu: { snap: 0.25, aimed: 0.45 },
    effectiveRange: 8,
  },
  "pistol-sd": {
    id: "pistol-sd",
    calibre: "9mm",
    dmgMul: 1.07,
    spreadMul: 1.14,
    name: "Glock 19, suppressed",
    damage: [10, 22],
    spread: 2.5,
    crit: 5,
    clip: 6,
    melee: false,
    burst: 0,
    suppressed: true,
    tu: { snap: 0.25, aimed: 0.45 },
    effectiveRange: 7,
  },
  smg: {
    id: "smg",
    calibre: "9mm",
    dmgMul: 1.3,
    spreadMul: 1.18,
    name: "Sig Sauer MPX",
    damage: [12, 24],
    spread: 2.6,
    crit: 5,
    clip: 12,
    melee: false,
    burst: 3,
    tu: { snap: 0.3, aimed: 0.5, burst: 0.4 },
    effectiveRange: 10,
  },
  rifle: {
    id: "rifle",
    calibre: "556",
    dmgMul: 1.5,
    spreadMul: 1.0,
    name: "H&K 416",
    damage: [18, 30],
    spread: 1.1,
    crit: 10,
    clip: 8,
    melee: false,
    burst: 3,
    scope: 22,
    tu: { snap: 0.35, aimed: 0.6, burst: 0.5 },
    effectiveRange: 20,
  },
  "rifle-sd": {
    id: "rifle-sd",
    calibre: "556",
    dmgMul: 1.375,
    spreadMul: 1.18,
    name: "H&K 416, suppressed",
    damage: [16, 28],
    spread: 1.3,
    crit: 10,
    clip: 8,
    melee: false,
    burst: 3,
    scope: 22,
    suppressed: true,
    tu: { snap: 0.35, aimed: 0.6, burst: 0.5 },
    effectiveRange: 18,
  },
  shotgun: {
    id: "shotgun",
    calibre: "12g",
    dmgMul: 1.125,
    spreadMul: 1.0,
    name: "Mossberg 590",
    damage: [7, 11],
    spread: 1.6,
    pellets: 8,
    pelletSpread: 5,
    crit: 20,
    clip: 3,
    melee: false,
    burst: 0,
    tu: { snap: 0.4, aimed: 0.6 },
    effectiveRange: 6,
  },
  "shotgun-semi": {
    id: "shotgun-semi",
    calibre: "12g",
    dmgMul: 1.0,
    spreadMul: 1.06,
    name: "Benelli M4",
    damage: [6, 10],
    spread: 1.7,
    pellets: 8,
    pelletSpread: 5,
    crit: 20,
    clip: 6,
    melee: false,
    burst: 0,
    tu: { snap: 0.35, aimed: 0.55 },
    effectiveRange: 6,
  },
  m249: {
    id: "m249",
    calibre: "556",
    dmgMul: 1.44,
    spreadMul: 1.73,
    name: "M249",
    damage: [18, 28],
    spread: 1.9,
    crit: 10,
    clip: 30,
    melee: false,
    burst: 6,
    tu: { burst: 0.5 },
    effectiveRange: 16,
  },
  m240b: {
    id: "m240b",
    calibre: "762",
    dmgMul: 1.27,
    spreadMul: 3.0,
    name: "M240B",
    damage: [22, 34],
    spread: 2.1,
    crit: 10,
    clip: 28,
    melee: false,
    burst: 6,
    tu: { burst: 0.55 },
    effectiveRange: 18,
  },
  rpg: {
    id: "rpg",
    calibre: "84mm",
    dmgMul: 1.0,
    spreadMul: 1.0,
    name: "Carl Gustav M4",
    damage: [30, 50],
    spread: 1.4,
    crit: 0,
    clip: 1,
    melee: false,
    burst: 0,
    blast: { radius: 2 },
    scope: 30,
    tu: { snap: 0.55, aimed: 0.75 },
    effectiveRange: 20,
  },
  m110: {
    id: "m110",
    calibre: "762",
    dmgMul: 1.45,
    spreadMul: 1.0,
    name: "M110",
    damage: [26, 38],
    spread: 0.7,
    crit: 25,
    clip: 10,
    melee: false,
    burst: 0,
    scope: 30,
    tu: { snap: 0.45, aimed: 0.75 },
    effectiveRange: 30,
  },
  "m110-sd": {
    id: "m110-sd",
    calibre: "762",
    dmgMul: 1.33,
    spreadMul: 1.18,
    name: "M110, suppressed",
    damage: [24, 35],
    spread: 0.85,
    crit: 25,
    clip: 10,
    melee: false,
    burst: 0,
    scope: 30,
    suppressed: true,
    tu: { snap: 0.45, aimed: 0.75 },
    effectiveRange: 26,
  },
  knife: {
    id: "knife",
    name: "Knife",
    damage: [6, 18],
    spread: 0,
    crit: 10,
    clip: 0,
    melee: true,
    burst: 0,
    tu: { strike: 0.3 },
    effectiveRange: 1,
  },
  "coated-knife": {
    id: "coated-knife",
    name: "Coated knife",
    damage: [6, 18],
    spread: 0,
    crit: 10,
    clip: 0,
    melee: true,
    burst: 0,
    coated: true,
    tu: { strike: 0.3 },
    effectiveRange: 1,
  },
  crossbow: {
    id: "crossbow",
    calibre: "bolt",
    dmgMul: 1.0,
    spreadMul: 1.0,
    name: "Crossbow",
    damage: [16, 26],
    spread: 1.2,
    crit: 15,
    clip: 1,
    melee: false,
    burst: 0,
    suppressed: true,
    maxRange: 12,
    tu: { snap: 0.4, aimed: 0.6 },
    effectiveRange: 10,
  },
  "lumen-365": {
    id: "lumen-365",
    calibre: "battery",
    dmgMul: 1.0,
    spreadMul: 1.0,
    name: "Lumen lamp (365 nm)",
    damage: [20, 30],
    spread: 2.5,
    crit: 0,
    clip: 4,
    melee: false,
    burst: 0,
    suppressed: true,
    maxRange: 4,
    uv: { band: "uva", human: 0 },
    tu: { snap: 0.35, aimed: 0.55 },
    effectiveRange: 4,
  },
  "lumen-405": {
    id: "lumen-405",
    calibre: "battery",
    dmgMul: 1.0,
    spreadMul: 1.0,
    name: "Lumen lamp (405 nm)",
    damage: [20, 30],
    spread: 2.5,
    crit: 0,
    clip: 4,
    melee: false,
    burst: 0,
    suppressed: true,
    maxRange: 4,
    uv: { band: "violet", human: 0 },
    tu: { snap: 0.35, aimed: 0.55 },
    effectiveRange: 4,
  },
  "excimer-lance": {
    id: "excimer-lance",
    calibre: "capacitor",
    dmgMul: 1.0,
    spreadMul: 1.0,
    name: "Excimer lance",
    damage: [30, 45],
    spread: 0.6,
    crit: 0,
    clip: 4,
    melee: false,
    burst: 0,
    suppressed: true,
    maxRange: 20,
    uv: { band: "uvb", human: 8 },
    tu: { snap: 0.45, aimed: 0.7 },
    effectiveRange: 16,
  },
  claws: {
    id: "claws",
    name: "Claws",
    damage: [18, 30],
    spread: 0,
    crit: 15,
    clip: 0,
    melee: true,
    burst: 0,
    tu: { strike: 0.35 },
    effectiveRange: 1,
  },
};
