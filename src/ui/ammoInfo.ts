// What the inventory shows of a round (docs/design/inventory.md, Ammunition):
// its type's tag, coloured as its icon is painted, and its effects for the
// tooltip. Not what a body resists: that
// is learnt from tissue samples (the Bloodlines screen).
import { AMMO, type AmmoId, type DamageClass } from "../data/ammo";

/** A round's type, the part of its id after the calibre ("hp", "slug"; any house's silencer "silencer"). */
export const ammoKind = (id: AmmoId) =>
  id.endsWith("silencer") || id.startsWith("silencer-") ? "silencer" : id.replace(/^[^-]+-/, "");

/** The tag a type wears on its box; plain rounds (ball, buckshot, standard bolts, HE) wear none. */
const TAGS: Record<string, string> = {
  hp: "HP",
  ap: "AP",
  incendiary: "INC",
  match: "M",
  silver: "AG",
  haemolytic: "HAE",
  slug: "SLG",
  coated: "CT",
  explosive: "EX",
  chelation: "CHL",
  silencer: "SIL",
  shrapnel: "SHR",
  sedative: "SED",
  "vampire-sedative": "VSD",
};

export function ammoTag(id: AmmoId): { text: string; kind: string } | null {
  const kind = ammoKind(id);
  const text = TAGS[kind];
  return text ? { text, kind } : null;
}

const CLASS: Record<DamageClass, string> = {
  ballistic: "Ballistic",
  fire: "Fire",
  blast: "Blast",
  uv: "UV",
  haemolytic: "Haemolytic",
  silver: "Silver",
};

/** The round's effects, whatever gun fires it. */
export function ammoEffects(id: AmmoId): string[] {
  const a = AMMO[id];
  // What each body resists isn't shown: tissue samples tell it (the Bloodlines screen).
  const out = [`${CLASS[a.class]} damage`];
  if (a.armour > 1) out.push("Armour counts double");
  else if (a.armour > 0 && a.armour < 1) out.push("Armour counts a third");
  else if (a.armour === 0 && a.class !== "uv") out.push("Armour doesn't count");
  if (a.fire) out.push(`+${a.fire} fire a hit: burns a body in torpor`);
  if (a.ignites) out.push("Sets the ground alight");
  if (a.walls) out.push(a.walls === 1 ? "Goes through a wall" : `Goes through ${a.walls} walls`);
  if (a.blast)
    out.push(
      `Blast, radius ${a.blast.radius}${a.blast.class && a.blast.class !== "blast" ? ` (${CLASS[a.blast.class].toLowerCase()})` : ""}`,
    );
  if (a.bleeds)
    out.push(`A thrall it wounds bleeds to death in ${a.bleeds} turns, unless it uses an IFAK`);
  if (a.sedates === "thrall") out.push("Puts a thrall to sleep, to be taken alive");
  if (a.sedates === "vampire")
    out.push("A vampire badly hurt goes into torpor and stays down; a fresh one is slowed");
  return out;
}
