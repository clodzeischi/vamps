// An item's tooltip as a card (docs/design/ui.md, Tooltips): its name, what
// kind of thing it is, its figures as coloured rows, what its rounds do, and
// its description last, so the eye finds the numbers first. Written in the
// tooltip's light markup (components/Tooltip.tsx).
import { AMMO, isAmmo, type AmmoId } from "../data/ammo";
import { ITEMS, profileOf, type ItemId } from "../data/equipment";
import { ITEM_GROUPS, itemGroup } from "../data/itemGroups";
import { sizeOf } from "../sim/people/inventory";
import { fireOf, WEAPONS } from "../tactical/rules";
import { ammoEffects } from "./ammoInfo";
import { money } from "./format";

/** A stat row: label, value, and the value's colour (good, warn, bad, gold, or plain). */
export const tipRow = (label: string, value: string | number, tone = "") =>
  `@ ${label}\t${value}${tone ? `\t${tone}` : ""}`;
export const tipTitle = (t: string) => `## ${t}`;
export const tipSub = (t: string) => `~ ${t}`;
export const tipBullet = (t: string) => `* ${t}`;
export const tipProse = (t: string) => `> ${t}`;

const KIT_WORDS = { civilian: "civilian", plainclothes: "plainclothes", tactical: "tactical" };
const profileTone = (p: number) => (p === 0 ? "good" : p <= 2 ? "warn" : "bad");

export interface ItemTipContext {
  /** A gun's rounds in it, and of what. */
  ammo?: number;
  loaded?: AmmoId;
  /** How many in the armoury, or in a stack of rounds. */
  count?: number;
  stack?: number;
  /** Shown as a plain line after the figures. */
  note?: string;
  /** The price, where it is for sale. */
  price?: number;
}

/** The card's lines, for data-tip (joined with newlines). */
export function itemTipLines(item: ItemId, c: ItemTipContext = {}): string[] {
  const d = ITEMS[item];
  const [w, h] = sizeOf(item);
  const group = ITEM_GROUPS.find((g) => g.id === itemGroup(item))?.name ?? "";
  const out: string[] = [tipTitle(d.name), tipSub(`${group} · ${w}×${h} · ${KIT_WORDS[d.kit]}`)];
  const p = profileOf(item);
  out.push(tipRow("Profile", p === 0 ? "0 · nothing shows" : p, profileTone(p)));
  if (c.price !== undefined) out.push(tipRow("Price", money(c.price), "gold"));
  if (c.count !== undefined) out.push(tipRow("In the armoury", c.count));
  if (c.stack !== undefined) out.push(tipRow("Rounds", `${c.stack} (Shift-drag splits)`));

  // A gun: its figures with what is loaded (or its standard round).
  const wd = d.weapon ? WEAPONS[d.weapon] : undefined;
  if (wd) {
    const f = fireOf(wd.id, c.loaded);
    const dmg = `${f.damage[0]}–${f.damage[1]}${f.pellets ? ` × ${f.pellets}` : ""}`;
    out.push(tipRow("Harm", dmg, "bad"));
    if (wd.melee && wd.tu.strike !== undefined)
      out.push(tipRow("Time", `a blow ${wd.tu.strike} TU`));
    if (!wd.melee) {
      out.push(
        tipRow("Spread", `${f.spread}°`, f.spread <= 1.2 ? "good" : f.spread <= 2.5 ? "" : "warn"),
      );
      out.push(
        tipRow(
          "Range",
          `accurate to ${wd.effectiveRange}${wd.maxRange ? `, at most ${wd.maxRange}` : ""} tiles`,
        ),
      );
      const tu = [
        wd.tu.snap !== undefined && `snap ${wd.tu.snap}`,
        wd.tu.aimed !== undefined && `aimed ${wd.tu.aimed}`,
        wd.tu.burst !== undefined && wd.burst > 0 && `burst of ${wd.burst} ${wd.tu.burst}`,
      ].filter(Boolean);
      out.push(tipRow("Time", `${tu.join(" · ")} TU`));
      if (wd.clip) out.push(tipRow("Magazine", wd.clip));
      if (wd.clip && c.ammo !== undefined)
        out.push(
          tipRow(
            "Loaded",
            `${c.ammo ?? 0} × ${c.loaded ? AMMO[c.loaded].name : "nothing"}`,
            c.ammo ? "" : "warn",
          ),
        );
    }
    if (c.loaded) out.push(...ammoEffects(c.loaded).map(tipBullet));
  }
  // Rounds: what each gun that takes them does with them, then their effects.
  if (isAmmo(item)) {
    const a = AMMO[item];
    for (const g of Object.values(WEAPONS).filter((x) => x.calibre === a.calibre)) {
      const f = fireOf(g.id, item);
      out.push(
        tipRow(
          g.name,
          `${f.damage[0]}–${f.damage[1]}${f.pellets ? ` × ${f.pellets}` : ""} harm`,
          "bad",
        ),
      );
    }
    out.push(...ammoEffects(item).map(tipBullet));
  }
  if (d.armour) out.push(tipRow("Stops", `${Math.round(d.armour * 100)}% of harm`, "good"));
  if (d.claws !== undefined)
    out.push(tipRow("Claws", `${Math.round(d.claws * 100)}% gets through`, "good"));
  if (d.heals) out.push(tipRow("Heals", d.heals, "good"));
  if (d.regen)
    out.push(tipRow("Heals", `${d.regen.per} a turn for ${d.regen.turns} turns`, "good"));
  if (d.uses) out.push(tipRow("Uses", d.uses));
  if (d.sedates)
    out.push(
      tipBullet(
        `Puts ${d.sedates === "thrall" ? "a thrall" : "a vampire"} under, to be taken alive`,
      ),
    );
  if (d.optics)
    out.push(
      tipBullet(
        d.optics === "night" ? "Sees in the dark" : "Sees body heat through smoke and dark",
      ),
    );
  if (d.use === "launch") out.push(tipBullet(`Needs ${ITEMS["uas-goggles"].name} to fly`));
  if (d.consumable && d.use)
    out.push(
      tipBullet(
        item === "fpv-drone"
          ? "Expendable munition"
          : d.use === "launch"
            ? "Recovered at the end of the fight if still flying"
            : "Used up when used",
      ),
    );
  if (c.note) out.push(c.note);
  out.push(tipProse(d.description));
  return out;
}

export const itemTip = (item: ItemId, c?: ItemTipContext) => itemTipLines(item, c).join("\n");
