// Ammunition (docs/design/inventory.md, Ammunition; "Damage and resistance"):
// rounds of a calibre, whatever gun takes them, stacked in the inventory.
// A round has base damage and spread, a damage class and how much armour
// counts against it; the gun multiplies both (rules.ts WEAPONS). Every unit
// resists each damage class by a share (RESIST): no exceptions in code.
import type { SampleHouse } from "./equipment";

export type Calibre =
  "9mm" | "556" | "762" | "338" | "12g" | "bolt" | "84mm" | "battery" | "capacitor";

/** What harm a round does, and what a body resists. */
export type DamageClass = "ballistic" | "fire" | "blast" | "uv" | "haemolytic" | "silver";

export interface CalibreDef {
  name: string;
  /** Most in one stack. */
  stack: number;
  /** What a Shift-drag splits off: the remainder over this (all of it when it divides). */
  split: number;
  /** What the workshop makes, and the market sells, at a time. */
  batch: number;
  /** Cells a stack takes. */
  size: [number, number];
  /** Research before the dark web sells its rounds or the workshops make them (its gun's too). */
  requires?: string;
}

export const CALIBRES: Record<Calibre, CalibreDef> = {
  // Small arms: a stack and a box hold the same number of loads for the gun each calibre is mostly
  // for (9 mm the Glock's 15, 5.56 the 416's 30, 7.62 the M110's 20, 12 gauge the Mossberg's 8,
  // .338 the CADEX's 5).
  "9mm": { name: "9 mm", stack: 160, split: 40, batch: 160, size: [1, 1] },
  "556": { name: "5.56 mm", stack: 240, split: 60, batch: 240, size: [1, 1] },
  "762": { name: "7.62 mm", stack: 128, split: 32, batch: 128, size: [1, 1] },
  "338": {
    name: ".338 Lapua",
    stack: 40,
    split: 10,
    batch: 40,
    size: [1, 1],
    requires: "advanced-ballistics",
  },
  "12g": { name: "12 gauge", stack: 160, split: 40, batch: 160, size: [1, 1] },
  bolt: { name: "Bolt", stack: 8, split: 1, batch: 8, size: [1, 2] },
  "84mm": { name: "84 mm", stack: 1, split: 1, batch: 1, size: [1, 3] },
  battery: { name: "LED battery", stack: 4, split: 4, batch: 4, size: [1, 1] },
  capacitor: { name: "Capacitor charge", stack: 4, split: 4, batch: 4, size: [1, 1] },
};

/** The small-arms types every bullet calibre comes in. */
const SMALL = ["ball", "hp", "ap", "incendiary", "match", "silver", "haemolytic"] as const;
type Small = (typeof SMALL)[number];
type Bullet = "9mm" | "556" | "762" | "338";

export type AmmoId =
  | `${Bullet}-${Small}`
  | "12g-buckshot"
  | "12g-slug"
  | "12g-incendiary"
  | "bolt-standard"
  | "bolt-coated"
  | "bolt-explosive"
  | "bolt-incendiary"
  | "bolt-haemolytic"
  | "bolt-chelation"
  | "bolt-sedative"
  | "bolt-vampire-sedative"
  | `silencer-${SampleHouse}`
  | "montsegur-silencer"
  | "84mm-he"
  | "84mm-shrapnel"
  | "84mm-incendiary"
  | "lamp-battery"
  | "lance-capacitor";

export interface AmmoDef {
  id: AmmoId;
  calibre: Calibre;
  name: string;
  /** Base damage a round (a pellet), before the gun's multiplier and the 50–150% roll. */
  damage: number;
  /** Base spread: the cone's σ in degrees for an average shooter's snap shot. */
  spread: number;
  class: DamageClass;
  /** How much of the target's armour counts: hollow-point 2, armour-piercing ⅓, UV none. */
  armour: number;
  /** Fire harm added to each hit (incendiary), resisted as fire. */
  fire?: number;
  /** It sets the tile it hits alight for a turn (dragon's breath, incendiary rockets and bolts). */
  ignites?: boolean;
  /** Pellets a shot, each `damage`, scattered a further `pelletSpread` degrees. */
  pellets?: number;
  pelletSpread?: number;
  /** It goes off where it stops (tactical.md): `damage` in full at the centre. */
  blast?: { radius: number; class?: DamageClass };
  /** A broadhead: a person it wounds bleeds out over this many of its turns, unless it uses an IFAK. */
  bleeds?: number;
  /** A chelation bolt: the vampire it hits goes feral a while. */
  chelation?: boolean;
  /** A sedative bolt: the thrall it hits sleeps; a vampire hit by its own kind goes down and stays down. */
  sedates?: "thrall" | "vampire";
  /** Walls a round goes through before it can be stopped by one (armour-piercing 7.62 and .338: one). */
  walls?: number;
  /** A silencer bolt: the house it was built against ("agnes": the Montségur silencer). */
  silences?: string;
  /** Price a round (a batch costs batch × this). */
  cost: number;
  /** The research that makes it. */
  requires?: string;
  /** Only with tactical kit (the long guns' and the launcher's rounds). */
  tactical?: boolean;
  description: string;
}

/** Small-arms rounds of a calibre: ball's numbers, the types' changes to them. */
function bullets(
  cal: Bullet,
  ball: { damage: number; spread: number; cost: number },
  tactical = false,
): AmmoDef[] {
  const name = CALIBRES[cal].name;
  const t = (
    type: Small,
    label: string,
    dmg: number,
    spr: number,
    cost: number,
    rest: Partial<AmmoDef> & { description: string },
  ): AmmoDef => ({
    id: `${cal}-${type}`,
    calibre: cal,
    name: `${name} ${label}`,
    damage: Math.round(ball.damage * dmg),
    spread: Math.round(ball.spread * spr * 100) / 100,
    class: "ballistic",
    armour: 1,
    cost: Math.round(ball.cost * cost * 100) / 100,
    ...(tactical ? { tactical } : {}),
    ...rest,
  });
  return [
    t("ball", "ball", 1, 1, 1, { description: "Full metal jacket: the standard round." }),
    t("hp", "hollow-point", 1.25, 1, 1.25, {
      armour: 2,
      description: "Expands on impact: greater damage to unarmoured targets, poor against armour.",
    }),
    t("ap", "armour-piercing", 0.9, 1, 1.5, {
      armour: 1 / 3,
      // A full-power rifle's hardened core: through a wall, and on into whoever is behind it.
      ...(cal === "762" || cal === "338"
        ? {
            walls: 1,
            description:
              "Hardened core that defeats most armour, at slightly reduced damage. Goes through one wall.",
          }
        : { description: "Hardened core that defeats most armour, at slightly reduced damage." }),
    }),
    t("incendiary", "incendiary", 0.8, 1.05, 2.5, {
      fire: Math.round(ball.damage * 0.3),
      requires: "pyrotechnics",
      description: "A burning tip, for finishing a body that will not stay down.",
    }),
    t("match", "match", 1.15, 0.75, 2, {
      description: "Match grade, hand-loaded and expensive: tighter grouping and greater damage.",
    }),
    t("silver", "silver frangible", 1, 1.05, 5, {
      class: "silver",
      requires: "vampire-physiology",
      description: "Frangible silver. Greater damage to vampires, reduced damage to people.",
    }),
    t("haemolytic", "haemolytic", 0.9, 1, 6.5, {
      class: "haemolytic",
      requires: "haemolytic-chemistry",
      description:
        "Coagulates vampire blood. A vampire it brings down does not rise again; one it wounds is slowed.",
    }),
  ];
}

/** The houses a silencer can be built against, as a sample names them (data/equipment.ts SAMPLE_HOUSES). */
const SILENCER_HOUSES: Record<SampleHouse, string> = {
  ashgrove: "the Ashgrove house",
  huaca: "the Huaca house",
  carcassonne: "the Perfecti",
  sahel: "the Sahel house",
  jade: "the Jade house",
  nullarbor: "the Nullarbor house",
};

const LIST: AmmoDef[] = [
  ...bullets("9mm", { damage: 15, spread: 2.2, cost: 1.6 }),
  ...bullets("556", { damage: 16, spread: 1.1, cost: 1.6 }),
  ...bullets("762", { damage: 22, spread: 0.7, cost: 5 }, true),
  // .338 Lapua Magnum: a heavier bullet at magnum speed, for armour that shrugs off 7.62. Priced
  // like the match ammunition it is.
  ...bullets("338", { damage: 36, spread: 0.5, cost: 30 }, true),
  {
    id: "12g-buckshot",
    calibre: "12g",
    name: "12 gauge buckshot",
    damage: 8,
    spread: 1.6,
    pellets: 8,
    pelletSpread: 5,
    class: "ballistic",
    armour: 1,
    cost: 4.8,
    description: "12-gauge buckshot: eight pellets per shell. Most effective at close range.",
  },
  {
    id: "12g-slug",
    calibre: "12g",
    name: "12 gauge slug",
    damage: 34,
    spread: 1.4,
    class: "ballistic",
    armour: 0.5,
    cost: 6,
    description: "12-gauge solid lead slug. Penetrates most body armour.",
  },
  {
    id: "12g-incendiary",
    calibre: "12g",
    name: "12 gauge dragon's breath",
    damage: 4,
    spread: 1.6,
    pellets: 8,
    pelletSpread: 6,
    class: "ballistic",
    armour: 1,
    fire: 3,
    ignites: true,
    cost: 24,
    requires: "pyrotechnics",
    description: "Incendiary 12-gauge shell of magnesium pellets.",
  },
  {
    id: "bolt-standard",
    calibre: "bolt",
    name: "Bolt",
    damage: 24,
    spread: 1.2,
    class: "ballistic",
    // A broadhead cuts through soft armour: 60% of it counts (armour-piercing rounds still do better).
    armour: 0.6,
    bleeds: 2,
    cost: 60,
    description:
      "Standard broadhead crossbow bolt. Silent; cuts through soft armour. A thrall or familiar it wounds bleeds to death within two turns unless it uses an IFAK.",
  },
  {
    id: "bolt-coated",
    calibre: "bolt",
    name: "Coated bolt",
    damage: 21,
    spread: 1.2,
    class: "haemolytic",
    armour: 1,
    cost: 400,
    requires: "metalloporphyrins",
    description:
      "Crossbow bolt coated in tin porphyrin, which halts vampire tissue repair. A vampire it brings down does not rise again.",
  },
  {
    id: "bolt-explosive",
    calibre: "bolt",
    name: "Explosive bolt",
    damage: 24,
    spread: 1.3,
    class: "blast",
    armour: 1,
    blast: { radius: 1 },
    cost: 600,
    requires: "pyrotechnics",
    description:
      "Crossbow bolt with a small explosive charge in the head, detonating on impact. Not silent.",
  },
  {
    id: "bolt-incendiary",
    calibre: "bolt",
    name: "Incendiary bolt",
    damage: 16,
    spread: 1.2,
    class: "ballistic",
    armour: 1,
    fire: 12,
    ignites: true,
    cost: 400,
    requires: "pyrotechnics",
    description: "Crossbow bolt with a magnesium head.",
  },
  {
    id: "bolt-haemolytic",
    calibre: "bolt",
    name: "Haemolytic bolt",
    damage: 19,
    spread: 1.2,
    class: "haemolytic",
    armour: 1,
    cost: 500,
    requires: "haemolytic-chemistry",
    description:
      "Crossbow bolt with a haemolytic charge. A vampire it brings down does not rise again; one it wounds is slowed.",
  },
  {
    id: "bolt-chelation",
    calibre: "bolt",
    name: "Chelation bolt",
    damage: 19,
    spread: 1.2,
    class: "ballistic",
    armour: 1,
    chelation: true,
    cost: 800,
    requires: "haem-chelation",
    description:
      "Crossbow bolt carrying a chelating agent that strips haem from vampire blood. The target turns feral for several turns, losing all restraint.",
  },
  {
    id: "bolt-sedative",
    calibre: "bolt",
    name: "Sedative bolt",
    damage: 4,
    spread: 1.2,
    class: "ballistic",
    armour: 1,
    sedates: "thrall",
    cost: 150,
    description:
      "Dart with a dose of fast-acting anaesthetic. Vampires metabolise it without effect.",
  },
  {
    id: "bolt-vampire-sedative",
    calibre: "bolt",
    name: "Vampire sedative bolt",
    damage: 6,
    spread: 1.2,
    class: "ballistic",
    armour: 1,
    sedates: "vampire",
    cost: 900,
    requires: "vampire-sedation",
    description: "Dart with a sedative vampire blood cannot break down.",
  },
  ...(Object.keys(SILENCER_HOUSES) as SampleHouse[]).map((house): AmmoDef => ({
    id: `silencer-${house}`,
    calibre: "bolt",
    name: `Silencer bolt (${SILENCER_HOUSES[house].replace(/^the | house$/g, "")})`,
    damage: 21,
    spread: 1.2,
    class: "ballistic",
    armour: 1,
    silences: house,
    cost: 4_000,
    requires: `analysis-${house}`,
    description: `Crossbow bolt carrying antisense strands synthesised against ${SILENCER_HOUSES[house]}. A vampire of that house it hits loses its armour and, once down, does not rise again. Against any other target, including Agnes, it acts as a standard bolt.`,
  })),
  {
    id: "montsegur-silencer",
    calibre: "bolt",
    name: "The Montségur silencer",
    damage: 21,
    spread: 1.2,
    class: "ballistic",
    armour: 1,
    silences: "agnes",
    cost: 50_000,
    requires: "perfecti-strain",
    description:
      "Antisense bolt synthesised against Agnes of Toulouse. A hit on her feet stops her repair and strips her armour; shot into her body in torpor, it ends her.",
  },
  {
    id: "84mm-he",
    calibre: "84mm",
    name: "84 mm HE",
    damage: 40,
    spread: 1.4,
    class: "blast",
    armour: 1,
    blast: { radius: 2 },
    ignites: true,
    cost: 800,
    tactical: true,
    description:
      "84 mm high-explosive round for the Carl-Gustaf. Blast and fire at the point of impact.",
  },
  {
    id: "84mm-shrapnel",
    calibre: "84mm",
    name: "84 mm anti-personnel",
    damage: 32,
    spread: 1.4,
    class: "blast",
    armour: 1,
    blast: { radius: 3, class: "ballistic" },
    cost: 800,
    tactical: true,
    description: "Disperses flechettes over a wide area; little fire.",
  },
  {
    id: "84mm-incendiary",
    calibre: "84mm",
    name: "84 mm incendiary",
    damage: 24,
    spread: 1.4,
    class: "fire",
    armour: 0,
    blast: { radius: 2, class: "fire" },
    ignites: true,
    cost: 1_000,
    tactical: true,
    requires: "pyrotechnics",
    description: "Incendiary fill for the Carl-Gustaf.",
  },
  {
    id: "lamp-battery",
    calibre: "battery",
    name: "LED battery",
    damage: 25,
    spread: 2.5,
    class: "uv",
    armour: 0,
    cost: 125,
    tactical: true,
    requires: "withdrawn", // data/equipment.ts WITHDRAWN
    description: "Rechargeable battery for the Lumen lamps. Four shots per battery.",
  },
  {
    id: "lance-capacitor",
    calibre: "capacitor",
    name: "Capacitor charge",
    damage: 37,
    spread: 0.6,
    class: "uv",
    armour: 0,
    cost: 500,
    tactical: true,
    requires: "excimer",
    description: "Capacitor bank for the excimer lance. Four shots per bank.",
  },
];

export const AMMO = Object.fromEntries(LIST.map((a) => [a.id, a])) as Record<AmmoId, AmmoDef>;
export const AMMO_IDS = LIST.map((a) => a.id);
export const isAmmo = (id: string): id is AmmoId => id in AMMO;
/** The plain round of a calibre (what a gun comes loaded with, what enemies carry). */
export const PLAIN: Record<Calibre, AmmoId> = {
  "9mm": "9mm-ball",
  "556": "556-ball",
  "762": "762-ball",
  "338": "338-ball",
  "12g": "12g-buckshot",
  bolt: "bolt-standard",
  "84mm": "84mm-he",
  battery: "lamp-battery",
  capacitor: "lance-capacitor",
};
export const ammoOf = (calibre: Calibre) => AMMO_IDS.filter((a) => AMMO[a].calibre === calibre);

// ---------------------------------------------------------------------------
// Resistance

/** What a unit's body is, for resistance. */
export type Body = "person" | "vampire" | "feral" | "elite";

/**
 * The share of each class of harm a body shrugs off (negative: a weakness,
 * more harm). A vampire's UV and silver come from its house (resistanceOf).
 */
export const RESIST: Record<Body, Record<DamageClass, number>> = {
  // People: UV doesn't burn them (it dazzles), silver and haemolytic rounds are half-strength bullets.
  person: { ballistic: 0, fire: 0, blast: 0, uv: 1, haemolytic: 0.5, silver: 0.5 },
  vampire: { ballistic: 0.5, fire: -1, blast: 0.25, uv: 0.1, haemolytic: -1, silver: -0.25 },
  feral: { ballistic: 0.4, fire: -1, blast: 0.25, uv: 0.1, haemolytic: -1, silver: -0.25 },
  elite: { ballistic: 0.6, fire: -0.5, blast: 0.4, uv: 0.1, haemolytic: -0.5, silver: -0.25 },
};

/** A house's UV resistance (0–20%): those that live nearer the sun shrug off more. */
export const UV_RESIST: Record<string, number> = {
  ashgrove: 0.1,
  huaca: 0,
  carcassonne: 0.15,
  sahel: 0.2,
  jade: 0.05,
  nullarbor: 0.2,
};

/** Fire harm a body in torpor can take before it is ash (an incendiary burst, a fire; not one round). */
export const TORPOR_BURN = 20;
