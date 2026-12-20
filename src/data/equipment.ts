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
  | "smg-sd"
  | "shotgun"
  | "shotgun-semi"
  | "rifle"
  | "rifle-sd"
  | "m249"
  | "m240b"
  | "m110"
  | "m110-sd"
  | "cadex"
  | "rpg"
  | "soft-vest"
  | "tactical-vest"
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
  | "montsegur-knife"
  | "combat-stim"
  | "flashbang"
  | "frag"
  | "strobe"
  | "haem-serum"
  | "sedative"
  | "vampire-sedative"
  | "sparkle"
  | "lumen-365"
  | "lumen-405"
  | "excimer-lance"
  | "night-optics"
  | "thermal-sight"
  | "uas-goggles"
  | "motion-tracker"
  | "isr-drone"
  | "recon-drone"
  | "fpv-drone"
  | AmmoId
  | SampleId
  | typeof PERFECTI_SAMPLE;

/** What the research tree no longer gives (user, 2026-12-19): kept for the combat pass, out of reach
 *  until then (the UV lamps, the UHMWPE vest, the thermal sight, the ISR drone). */
export const WITHDRAWN = "withdrawn";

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
/**
 * The Perfecti Sample (docs/design/story.md, the fall): the first of her house's tissue, carried
 * out of Padova. One of a kind: a vampire sample of the Perfecti to the laboratories, never used up
 * by a workshop, and the one sample a buyer will pay for.
 */
export const PERFECTI_SAMPLE = "sample-perfecti";
/** A sample's kind and house, or null if the item isn't one. */
export function sampleOf(item: string): { kind: SampleKind; house: SampleHouse } | null {
  if (item === PERFECTI_SAMPLE) return { kind: "vampire", house: "carcassonne" };
  const m = /^sample-(vampire|feral|elder)-(\w+)$/.exec(item);
  return m && m[2]! in SAMPLE_HOUSES
    ? { kind: m[1] as SampleKind, house: m[2] as SampleHouse }
    : null;
}
/** Where an item can be worn: in the hand, as armour, on the head (optics, goggles). Anything else is only carried (pockets, backpack). */
export type Slot = "weapon" | "armour" | "head" | "carried";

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
  use?: "throw" | "heal" | "device" | "inject" | "launch";
  /** A sedative injector: the kind of enemy it puts under. */
  sedates?: "thrall" | "vampire";
  /** Used up when used (incendiaries thrown, medkits opened, magazines loaded). */
  consumable?: boolean;
  /** May travel by courier between bases (no weapons). */
  courier?: boolean;
  /** Research or engineering that makes it available. */
  requires?: string;
  /** Houses that must fall before the dark web sells it or the workshops make it. */
  afterFall?: number;
  /** Bought on the dark web like anything else, once its research says what to buy (the CADEX and its
   *  plain rounds, after Advanced ballistics). */
  commercial?: boolean;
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
  /** A combat stim: time units it gives at once, over the operative's maximum if need be. */
  stim?: number;
  /** Head-mounted optics (the head slot): the multispectral goggles or a thermal sight. */
  optics?: "night" | "thermal";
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
        description: `Tissue taken from ${SAMPLE_WORDS[kind]} of ${SAMPLE_HOUSES[house] === "Perfecti" ? "the Perfecti" : `the ${SAMPLE_HOUSES[house]} house`}, held in a refrigerated canister. For laboratory analysis.`,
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
      ...(a.requires || cal.requires ? { requires: a.requires ?? cal.requires } : {}),
      ...(cal.requires && !a.requires ? { commercial: true } : {}),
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
      "Fixed-blade fighting knife. The weapon of last resort; permits a silent takedown. By Order tradition the blades are forged from the swords of the Order of Calatrava.",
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
      "Compact 9 mm semi-automatic pistol, standard Order sidearm. Concealable. In service with police forces worldwide.",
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
      "Glock 19 fitted with a suppressor. Concealable. Reduces the report enough to be used in built-up areas with less risk of attention.",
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
      "9 mm submachine gun with a high rate of fire, for close-quarters work. Concealable.",
  },
  "smg-sd": {
    id: "smg-sd",
    name: "Sig Sauer MPX, suppressed",
    slot: "weapon",
    size: [1, 4],
    kit: "plainclothes",
    cost: 6_000,
    firepower: 1.05,
    weapon: "smg-sd",
    description:
      "MPX fitted with a suppressor. Short bursts in close quarters without the report carrying, at some cost in damage and accuracy. Under a long coat, still concealable.",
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
    description:
      "12-gauge pump-action shotgun. Highly effective at short range. In U.S. military service.",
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
    description: "12-gauge gas-operated semi-automatic shotgun. Permits rapid follow-up shots.",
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
      "5.56 mm carbine. Accurate and reliable; in service with special operations units worldwide.",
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
    description:
      "5.56 mm light machine gun (squad automatic weapon), belt-fed. Fires only in bursts.",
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
      "7.62 mm general-purpose machine gun. Fires only in bursts, wider than the M249's, at full rifle power.",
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
    description:
      "84 mm recoilless rifle, single-shot, reloaded after each round. Accepts high-explosive, anti-personnel and incendiary rounds.",
  },
  m110: {
    id: "m110",
    name: "M110 sniper rifle",
    slot: "weapon",
    size: [2, 4],
    kit: "tactical",
    cost: 11_000,
    firepower: 1.4,
    weapon: "m110",
    description: "7.62 mm semi-automatic precision rifle. Tight grouping at long range.",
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
      "M110 fitted with a suppressor. Single aimed 7.62 mm rounds, from beyond the distance at which the report carries.",
  },
  cadex: {
    id: "cadex",
    name: "CADEX CDX-33",
    slot: "weapon",
    size: [2, 5],
    kit: "tactical",
    cost: 25_000,
    firepower: 1.6,
    weapon: "cadex",
    requires: "advanced-ballistics",
    commercial: true,
    description:
      ".338 Lapua Magnum bolt-action precision rifle, five-round magazine. Defeats body armour that stops 7.62 mm, at the cost of a slow rate of fire.",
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
      "H&K 416 fitted with a suppressor. Quieter, with slightly reduced damage and greater length. Still fits a backpack.",
  },
  "soft-vest": {
    id: "soft-vest",
    name: "Soft vest",
    slot: "armour",
    size: [2, 3],
    kit: "plainclothes",
    cost: 1_000,
    armour: 0.15,
    description:
      "Concealable aramid vest, worn under a shirt. Stops a blade and reduces the effect of handgun rounds. Standard issue.",
  },
  "tactical-vest": {
    id: "tactical-vest",
    name: "Plate carrier",
    slot: "armour",
    size: [2, 3],
    kit: "tactical",
    cost: 7_500,
    armour: 0.5,
    description:
      "Load-bearing carrier with front and back ballistic plates, pouches, and a raised collar against bites to the neck; worn with a ballistic helmet.",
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
    description:
      "Thermite grenade. One fierce flame where it comes to rest, for two turns: it burns anyone within 2 tiles, the nearer the worse. Vampires take double damage from the fire.",
  },
  frag: {
    id: "frag",
    name: "M67 grenade",
    slot: "carried",
    size: [1, 1],
    kit: "tactical",
    cost: 400,
    use: "throw",
    consumable: true,
    description:
      "Fragmentation grenade. Steel fragments out to 2 tiles, hardest where it lands; armour helps. Vampires shrug off some of it. Loud.",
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
      "Individual first aid kit, tourniquets and dressings. Treats the carrier or an adjacent operative.",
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
    requires: WITHDRAWN,
    description:
      "Concealable vest of ultra-high-molecular-weight polyethylene. Teeth and claws tend to slide off it.",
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
      "Aramid vest impregnated with shear-thickening fluid, which hardens on impact. Approaches the protection of a plate carrier while remaining concealable.",
  },
  "heavy-plate": {
    id: "heavy-plate",
    model: "tactical-vest-grey",
    icon: "tactical-vest-grey",
    name: "Heavy plate",
    slot: "armour",
    size: [2, 3],
    kit: "tactical",
    cost: 15_500,
    armour: 0.65,
    requires: "boron-carbide",
    description:
      "Boron carbide plates over a shear-thickening backing. The Order's heaviest body armour, worn with a ballistic helmet. Cannot be concealed.",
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
      "Junctional tourniquets, haemostatic gauze, whole blood. Treats the carrier or an adjacent operative. Restocked at base.",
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
      "Thrown ultraviolet flare. Lights the area where it lands for the rest of the engagement; vampires will not enter the light. Blinds people caught in it for one turn.",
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
      "Compact hunting crossbow with a cocking lever. Silent; single shot. Fires all bolt types, including the haemolytic, coated and sedative bolts.",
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
      "Fighting knife with a porphyrin-coated blade. Silent. Double damage against vampires, and a vampire it brings down does not rise again.",
  },
  "montsegur-knife": {
    id: "montsegur-knife",
    name: "Montségur knife",
    slot: "weapon",
    size: [1, 2],
    kit: "plainclothes",
    cost: 50_000,
    firepower: 0.6,
    weapon: "montsegur-knife",
    requires: "perfecti-strain",
    model: "coated-knife",
    icon: "coated-knife",
    description:
      "Coated fighting knife carrying the Montségur silencer in its blade. Silent. As the coated knife against any vampire; a hit on Agnes of Toulouse stops her repair, and driven into her in torpor, it ends her.",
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
      "Stun grenade. Thralls within 2 tiles who see the detonation lose their next turn. Loud.",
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
      "Thrown strobe tuned to the vampire retina. Vampires within 5 tiles who see it lose half their next turn. Silent.",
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
      "Biopsy needles, bone drill and cold vials. Used beside a vampire's body (in torpor, or destroyed but not burned) to take a tissue sample for the laboratory. Restocked at base.",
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
      "Autoinjector of synthesised vampire repair factor: health at once, then more each turn.",
  },
  "combat-stim": {
    id: "combat-stim",
    name: "Combat stim",
    slot: "carried",
    size: [1, 1],
    kit: "plainclothes",
    cost: 800,
    use: "heal",
    heals: 0,
    stim: 20,
    consumable: true,
    courier: true,
    requires: "combat-stims",
    model: "haem-serum",
    icon: "haem-serum",
    description:
      "Autoinjector of a stimulant synthesised from feral tissue. The operative, or one next to them, gets 20 time units at once, over their maximum if need be.",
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
      "Autoinjector of fast-acting anaesthetic, administered to an adjacent thrall. The thrall is rendered unconscious and can be taken alive. Vampires metabolise it without effect.",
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
      "Autoinjector of a sedative vampire blood cannot break down, administered to an adjacent vampire. Below half health, it enters torpor long enough to be taken alive; in torpor, it stays down three turns longer; otherwise it loses part of its next turn.",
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
      "Pulsed-xenon flash grenade. A burst of ultraviolet burns vampires within 2 tiles, destroys any it brings down permanently, and reduces bodies in torpor to ash. Harmless to people.",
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
    requires: WITHDRAWN,
    description:
      "UVA LED array behind a focusing lens. Its beam burns vampires and ignores armour; 60% more damage to a house sensitive at 365 nm. Dazzles people for one turn without injury.",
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
    requires: WITHDRAWN,
    description:
      "Violet LED array behind a focusing lens. Its beam burns vampires and ignores armour; 60% more damage to a house sensitive at 405 nm. Dazzles people for one turn without injury.",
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
      "Xenon-chloride excimer laser, 308 nm. A silent beam that burns vampires and ignores armour; 60% more damage to a house sensitive to UVB. Barely marks people but dazzles them for one turn.",
  },
  "night-optics": {
    id: "night-optics",
    name: "Multispectral goggles",
    slot: "head",
    size: [2, 2],
    kit: "plainclothes",
    cost: 6_000,
    optics: "night",
    requires: "image-intensification",
    description:
      "Ski-goggle headset: a small multispectral camera on each half fuses low light and infrared onto the lens. Slim enough to pass for sports gear; pushed up by day. Extends night vision to 14 tiles (unaided, 7 to 11 by moonlight).",
  },
  "thermal-sight": {
    id: "thermal-sight",
    name: "Thermal sight",
    slot: "head",
    size: [2, 2],
    kit: "tactical",
    cost: 10_000,
    optics: "thermal",
    requires: WITHDRAWN,
    description:
      "Head-mounted thermal imager. Vampires run below ambient body temperature and show as cold shapes out to 14 tiles, day or night, including the Jade Court.",
  },
  "uas-goggles": {
    id: "uas-goggles",
    name: "DJI FPV Goggles",
    slot: "head",
    size: [2, 1],
    kit: "plainclothes",
    cost: 1_000,
    courier: true,
    description:
      "The video link to a drone. Needed to fly the Matrice or an FPV drone; pushed up on the forehead until one is in the air.",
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
      "Handheld Doppler radar. A sweep shows all movement within 12 tiles, through walls, until the enemy next moves. 10 TU per sweep.",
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
    requires: WITHDRAWN,
    description:
      "Quadcopter with a thermal camera. Once launched, it hovers overhead and shows anyone in the open within 15 tiles for 3 turns. Recovered after a victory. 15 TU to launch.",
  },
  "recon-drone": {
    id: "recon-drone",
    name: "DJI Matrice-T",
    slot: "carried",
    size: [2, 2],
    kit: "plainclothes",
    cost: 4_000,
    use: "launch",
    consumable: true,
    courier: true,
    description:
      "Enterprise quadcopter with wide, zoom and thermal cameras, flown by hand. Launched to a tile beside the operator, it flies and scouts under its own orders: darkness doesn't hide anyone from it. It can't open a door or a window and never attacks.",
  },
  "fpv-drone": {
    id: "fpv-drone",
    name: "FPV drone",
    slot: "carried",
    size: [2, 2],
    kit: "tactical",
    cost: 1_500,
    use: "launch",
    consumable: true,
    description:
      "First-person-view racing drone with an 84 mm high-explosive warhead strapped under it. Flown like the Matrice, for two turns: it goes off like a Carl Gustav round on touching an enemy, or at the end of its second turn wherever it is.",
  },
  ...SAMPLE_ITEMS,
  [PERFECTI_SAMPLE]: {
    id: PERFECTI_SAMPLE,
    model: "tissue-sample",
    icon: "tissue-sample",
    name: "The Perfecti Sample",
    slot: "carried",
    size: [1, 1],
    kit: "civilian",
    cost: 0,
    courier: true,
    description:
      "The first tissue the Order has taken from the Perfecti, the house of Agnes: the oldest strain we know of, in a refrigerated canister. What the Serpenta Sigil burned Padova to recover.",
  },
  ...AMMO_ITEMS,
};
export const ITEM_IDS = Object.keys(ITEMS) as ItemId[];
export const isItemId = (x: unknown): x is ItemId => typeof x === "string" && x in ITEMS;

/** What a medkit patches after a fight. */
export const MEDKIT_HEAL = 10;
const KIT_ORDER: KitId[] = ["civilian", "plainclothes", "tactical"];
/** Whether an item goes along with a kit. */
export const allowedWith = (item: ItemId, kit: KitId) =>
  KIT_ORDER.indexOf(ITEMS[item].kit) <= KIT_ORDER.indexOf(kit);

/** Profile (docs/design/inventory.md, "Profile"): how much an item makes its carrier look like what
 *  they are. Most go by their kit (anything that passes in civilian clothes 0); these are their own. */
const PROFILE: Partial<Record<ItemId, number>> = {
  "coated-knife": 0,
  smg: 2,
  "smg-sd": 2,
  crossbow: 2,
  // The multispectral goggles pass for sports gear (user).
  "night-optics": 0,
  m249: 4,
  m240b: 4,
  rpg: 4,
  "excimer-lance": 4,
  "lumen-365": 2,
  "lumen-405": 2,
  // Tactical armour is worn with a helmet: the plate's profile and the helmet's.
  "tactical-vest": 4,
  "heavy-plate": 5,
};
export function profileOf(item: ItemId): number {
  const d = ITEMS[item];
  if (!d || d.kit === "civilian" || sampleOf(item) || item in AMMO) return 0;
  const own = PROFILE[item];
  if (own !== undefined) return own;
  if (d.kit === "plainclothes") return d.slot === "carried" ? 0 : 1;
  return d.slot === "weapon" ? 3 : d.slot === "carried" ? 1 : 2;
}

/** What a new agent is issued (free): a pistol, 80 rounds of 9 mm ball, a soft vest. */
export const STANDARD_ISSUE = {
  weapon: "pistol" as ItemId,
  armour: "soft-vest" as ItemId,
  carried: [] as ItemId[],
  rounds: [["9mm-ball", 80]] as [AmmoId, number][],
};
/** Padova's armoury at the start: a full strike team in tactical kit. */
export const FOUNDING_ARMOURY: Partial<Record<ItemId, number>> = {
  rifle: 6,
  shotgun: 2,
  "tactical-vest": 8,
  incendiary: 8,
  medkit: 4,
  "556-ball": 720,
  "12g-buckshot": 160,
  "9mm-ball": 320,
};

// ---------------------------------------------------------------------------
// Weapons: what each fires, how far, how fast and how true (the battle's rules use these: tactical/).
// ---------------------------------------------------------------------------

export type WeaponId =
  | "pistol"
  | "pistol-sd"
  | "smg"
  | "smg-sd"
  | "rifle"
  | "rifle-sd"
  | "m110-sd"
  | "shotgun"
  | "shotgun-semi"
  | "m249"
  | "m240b"
  | "m110"
  | "cadex"
  | "rpg"
  | "knife"
  | "coated-knife"
  | "montsegur-knife"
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
   * What each way of firing costs, in time units, the same for every shooter (so a unit with more TU
   * fires more often): a snap shot, an aimed shot, a burst, a blow (blades and claws). A mode left
   * out, the weapon hasn't got: a machine gun only bursts (and reacts with a burst: reaction fire
   * comes in the mode last chosen).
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
  /** A silencer on the blade (the Montségur knife): as a silencer bolt of that house ("agnes": her). */
  silences?: string;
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
    clip: 15,
    melee: false,
    burst: 0,
    tu: { snap: 15, aimed: 27 },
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
    clip: 15,
    melee: false,
    burst: 0,
    suppressed: true,
    tu: { snap: 15, aimed: 27 },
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
    clip: 30,
    melee: false,
    burst: 3,
    tu: { snap: 18, aimed: 30, burst: 24 },
    effectiveRange: 10,
  },
  "smg-sd": {
    id: "smg-sd",
    calibre: "9mm",
    dmgMul: 1.16,
    spreadMul: 1.36,
    name: "Sig Sauer MPX, suppressed",
    damage: [10, 22],
    spread: 3.0,
    crit: 5,
    clip: 30,
    melee: false,
    burst: 3,
    suppressed: true,
    tu: { snap: 18, aimed: 30, burst: 24 },
    effectiveRange: 9,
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
    clip: 30,
    melee: false,
    burst: 3,
    scope: 22,
    tu: { snap: 21, aimed: 36, burst: 30 },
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
    clip: 30,
    melee: false,
    burst: 3,
    scope: 22,
    suppressed: true,
    tu: { snap: 21, aimed: 36, burst: 30 },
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
    clip: 8,
    melee: false,
    burst: 0,
    tu: { snap: 24, aimed: 36 },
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
    clip: 7,
    melee: false,
    burst: 0,
    tu: { snap: 21, aimed: 33 },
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
    clip: 50,
    melee: false,
    burst: 6,
    tu: { burst: 30 },
    effectiveRange: 16,
  },
  m240b: {
    id: "m240b",
    calibre: "762",
    dmgMul: 1.48,
    spreadMul: 3.0,
    name: "M240B",
    damage: [16, 49],
    spread: 2.1,
    crit: 10,
    clip: 100,
    melee: false,
    burst: 6,
    tu: { burst: 40 },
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
    tu: { snap: 33, aimed: 45 },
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
    clip: 20,
    melee: false,
    burst: 0,
    scope: 30,
    tu: { snap: 27, aimed: 45 },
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
    clip: 20,
    melee: false,
    burst: 0,
    scope: 30,
    suppressed: true,
    tu: { snap: 27, aimed: 45 },
    effectiveRange: 26,
  },
  // A bolt action: a snap shot is a quick one off the shoulder, at most one aimed shot a turn.
  cadex: {
    id: "cadex",
    calibre: "338",
    dmgMul: 1.5,
    spreadMul: 1.0,
    name: "CADEX",
    damage: [27, 81],
    spread: 0.5,
    crit: 30,
    clip: 5,
    melee: false,
    burst: 0,
    scope: 36,
    tu: { snap: 36, aimed: 54 },
    effectiveRange: 40,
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
    tu: { strike: 18 },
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
    tu: { strike: 18 },
    effectiveRange: 1,
  },
  "montsegur-knife": {
    id: "montsegur-knife",
    name: "Montségur knife",
    damage: [6, 18],
    spread: 0,
    crit: 10,
    clip: 0,
    melee: true,
    burst: 0,
    coated: true,
    silences: "agnes",
    tu: { strike: 18 },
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
    tu: { snap: 24, aimed: 36 },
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
    tu: { snap: 21, aimed: 33 },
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
    tu: { snap: 21, aimed: 33 },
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
    tu: { snap: 27, aimed: 42 },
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
    tu: { strike: 21 },
    effectiveRange: 1,
  },
};
