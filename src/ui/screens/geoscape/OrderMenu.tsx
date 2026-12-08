// A right click with a jet selected opens this menu at the pointer: "Go to"
// each destination there (a lead, a site, a base, a station), or the land
// clicked (it lands at an airfield). A pick opens the flight plan to confirm.
import { useEffect } from "react";
import { regionById } from "../../../data/regions";
import { nearestPlace } from "../../../sim/core/commands";
import { craftById } from "../../../sim/core/state";
import { Icon } from "../../components/Icon";
import { markersInfo } from "../../markers";
import type { Dest } from "../../../sim/missions/flight";
import { destOf, useGame, useStore } from "../../store";

const WIDTH = 300;

export function OrderMenu() {
  const g = useGame();
  const menu = useStore((s) => s.orderMenu);
  const focus = useStore((s) => s.focus);
  const close = useStore((s) => s.closeOrderMenu);
  const openDispatch = useStore((s) => s.openDispatch);
  useEffect(() => {
    if (!menu) return;
    const away = (e: PointerEvent) => {
      if (!(e.target as Element).closest?.(".order-menu")) close();
    };
    window.addEventListener("pointerdown", away, true);
    return () => window.removeEventListener("pointerdown", away, true);
  }, [menu, close]);
  const craft = focus?.kind === "aircraft" ? craftById(g, focus.id) : undefined;
  if (!menu || !craft) return null;

  const rows: { key: string; label: string; sub: string; dot: string; to: Dest }[] = [];
  for (const r of markersInfo(g, menu.ids)) {
    const to = destOf(g, r.id);
    if (to) rows.push({ key: r.id, label: r.label, sub: r.kind, dot: r.dot, to });
  }
  if (menu.land) {
    const region = regionById(menu.land.regionId);
    rows.push({
      key: "land",
      label: `near ${nearestPlace(menu.land.regionId, menu.land.pos)}`,
      sub: `${region?.name ?? "Here"}: an airfield`,
      dot: "dot-team",
      to: { kind: "point", pos: menu.land.pos, regionId: menu.land.regionId },
    });
  }
  if (!rows.length) return null;
  const left = Math.max(8, Math.min(menu.x + 12, window.innerWidth - WIDTH - 8));
  const top = Math.max(8, Math.min(menu.y + 8, window.innerHeight - 60 - rows.length * 52));

  return (
    <div className="globe-menu order-menu panel" style={{ left, top, width: WIDTH }} role="menu">
      <div className="globe-menu-head">
        <span className="globe-menu-place">
          <Icon name="jet" size={13} /> {craft.name}
        </span>
        <span className="globe-menu-region">Orders</span>
      </div>
      {rows.map((r) => (
        <button
          key={r.key}
          className="globe-option"
          role="menuitem"
          data-tip="The flight plan opens to confirm"
          onClick={() => openDispatch(r.to, craft.id)}
        >
          <span className={`dot ${r.dot}`} />
          <span className="globe-option-body">
            <span className="globe-option-label">
              <b>Go to</b> {r.label}
            </span>
            <span className="globe-option-sub">{r.sub}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
