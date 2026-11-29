// An icon from game-icons.net (CC BY 3.0), drawn in the current text colour.
// The set we use is listed in scripts/build-icons.mjs. A few of ours are
// alpha masks in public/assets/ instead, tinted the same way.
import { ICONS } from "../icons.generated";
import { ITEMS, sampleOf, type ItemId } from "../../data/equipment";
import { AMMO, isAmmo } from "../../data/ammo";

/** Our own icons, as masks: the OPV emblem stands in for any cross. */
const MASKS = { "stat-faith": "emblem/glyph.png" } as const;

export type IconName = keyof typeof ICONS | keyof typeof MASKS;

/** An item's glyph for text rows: its own, or for a tissue sample, the sample's. */
export const itemGlyph = (item: ItemId): IconName => {
  if (sampleOf(item)) return "tissue-sample";
  if (item.startsWith("silencer-")) return "bolt-silencer";
  if (isAmmo(item)) {
    // Rounds share their calibre's glyph; silver and haemolytic ones keep their own.
    const a = AMMO[item];
    const own =
      a.calibre !== "bolt" && a.class === "silver"
        ? "mag-pistol-silver"
        : a.calibre !== "bolt" && a.class === "haemolytic"
          ? "mag-pistol-haemolytic"
          : (ITEMS[item].icon ?? item);
    return (own in ICONS ? own : "mag-pistol") as IconName;
  }
  return item as IconName;
};

export function Icon({
  name,
  size = 18,
  className = "",
}: {
  name: IconName;
  size?: number;
  className?: string;
}) {
  if (name in MASKS) {
    const mask = `url(${import.meta.env.BASE_URL}assets/${MASKS[name as keyof typeof MASKS]}) center / contain no-repeat`;
    return (
      <span
        className={`icon icon-mask ${className}`}
        style={{ width: size, height: size, mask, WebkitMask: mask }}
        aria-hidden="true"
      />
    );
  }
  return (
    <svg
      className={`icon ${className}`}
      width={size}
      height={size}
      viewBox="0 0 512 512"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: ICONS[name as keyof typeof ICONS] }}
    />
  );
}

export const hasIcon = (name: string): name is IconName => name in ICONS || name in MASKS;
