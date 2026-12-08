// A right click on empty land, with no aircraft selected, opens this menu at
// the pointer: what can be built there and what it costs. Picking one opens
// the naming dialog for that spot (BuildDialog). A region closed to us says
// so instead.
import { useEffect } from "react";
import { INSTALLATIONS, type InstallationKind } from "../../../data/installations";
import { regionById } from "../../../data/regions";
import { nearestPlace, regionBuildBlocker } from "../../../sim/core/commands";
import { runningCostMultiplier } from "../../../sim/economy/economy";
import { money } from "../../format";
import { useGame, useStore } from "../../store";

const OPTIONS: { kind: InstallationKind; label: string; dot: string }[] = [
  { kind: "base", label: "New base", dot: "dot-base" },
  { kind: "sigint", label: "New SIGINT station", dot: "dot-sigint" },
  { kind: "fuel", label: "New refuelling station", dot: "dot-fuel" },
];

const WIDTH = 300;

export function BuildMenu() {
  const g = useGame();
  const menu = useStore((s) => s.buildMenu);
  const close = useStore((s) => s.closeBuildMenu);
  const draftBuild = useStore((s) => s.draftBuild);
  useEffect(() => {
    if (!menu) return;
    const away = (e: PointerEvent) => {
      if (!(e.target as Element).closest?.(".build-menu")) close();
    };
    window.addEventListener("pointerdown", away, true);
    return () => window.removeEventListener("pointerdown", away, true);
  }, [menu, close]);
  if (!menu) return null;
  const region = regionById(menu.regionId);
  if (!region) return null;
  const closed = regionBuildBlocker(g, menu.regionId);
  const mult = runningCostMultiplier(g.regions[menu.regionId]?.support ?? 0);
  const left = Math.max(8, Math.min(menu.x + 12, window.innerWidth - WIDTH - 8));
  const top = Math.max(8, Math.min(menu.y + 8, window.innerHeight - (closed ? 110 : 170)));

  return (
    <div className="globe-menu build-menu panel" style={{ left, top, width: WIDTH }} role="menu">
      <div className="globe-menu-head">
        <span className="globe-menu-place">{nearestPlace(menu.regionId, menu.pos)}</span>
        <span className="globe-menu-region">{region.name}</span>
      </div>
      {closed ? (
        <div className="globe-menu-closed">
          <span>
            <b>Restricted region.</b> Cannot build.
          </span>
          <span className="globe-menu-why">{closed}</span>
        </div>
      ) : (
        OPTIONS.map(({ kind, label, dot }) => {
          const def = INSTALLATIONS[kind];
          const have = g.installations.some((i) => i.regionId === menu.regionId && i.kind === kind);
          const why = have
            ? "Already one here"
            : g.funds < def.buildCost
              ? "Not enough funds"
              : null;
          return (
            <button
              key={kind}
              className="globe-option"
              role="menuitem"
              aria-disabled={!!why}
              data-tip={[
                `${def.name}: ${def.buildDays} days to build, then ${money(def.monthlyCost * mult)} a month here`,
                def.description,
                ...(why ? [`!${have ? `There is already one in ${region.name}` : why}.`] : []),
              ].join("\n")}
              onClick={() => !why && draftBuild(kind, menu.pos, menu.regionId)}
            >
              <span className={`dot ${dot}`} />
              <span className="globe-option-body">
                <span className="globe-option-label">{label}</span>
                {why && <span className="globe-option-why">{why}</span>}
              </span>
              <span className="globe-option-note">{money(def.buildCost)}</span>
            </button>
          );
        })
      )}
    </div>
  );
}
