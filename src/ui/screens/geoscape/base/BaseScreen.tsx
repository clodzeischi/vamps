// The base view, in the manner of the old XCOM base screen: a base is made of
// facilities, and each facility holds things. The title names the base and its
// region; the left column is the base's facilities; the right shows the one chosen,
// and inside it a single agent or aircraft.
import { CloseX } from "../../../components/CloseX";
import { regionById } from "../../../../data/regions";
import { facilityCount } from "../../../../sim/people/personnel";
import { basesOf, installationById } from "../../../../sim/core/state";
import { useGame, useStore, type BaseView } from "../../../store";
import { bindingsOf, keyLabel } from "../../../keys";
import { Workshop } from "./Workshop";
import { tiles, VIEW_NAMES, TileNav } from "./TileNav";
import { PersonnelTabs, Personnel, Hiring } from "./Personnel";
import { Memorial } from "./Memorial";
import { Overview } from "./Overview";
import { Hangars } from "./Hangars";
import { Containment } from "./Containment";
import { Stores } from "./Stores";
import { Construction } from "./Construction";

/** The Personnel facility's tabs. */
const PERSONNEL_TABS: BaseView[] = ["personnel", "hiring", "memorial"];

/** The previous (-1) or next (1) base, on the same section: the ◀ ▶ buttons and the [ ] keys. */
export function stepBase(d: number) {
  const { overlay, game, openBase } = useStore.getState();
  if (overlay?.kind !== "base" || !game) return;
  const bases = basesOf(game);
  const at = bases.findIndex((b) => b.id === overlay.baseId);
  if (bases.length < 2 || at < 0) return;
  openBase(bases[(at + d + bases.length) % bases.length]!.id, overlay.view);
}

export function BaseScreen() {
  const g = useGame();
  const screen = useStore((s) => (s.overlay?.kind === "base" ? s.overlay : null));
  const keys = useStore((s) => s.settings.keys);
  const close = useStore((s) => s.closeOverlay);
  if (!screen) return null;
  const base = installationById(g, screen.baseId);
  if (!base) return null;
  const bases = basesOf(g);
  const at = bases.indexOf(base);
  const { geoPrevBase, geoNextBase } = bindingsOf(keys);
  // A view this base doesn't have (containment with no cells) falls back to the overview.
  const view: BaseView =
    tiles(g, base).some((t) => t.view === screen.view) || PERSONNEL_TABS.includes(screen.view)
      ? screen.view
      : "overview";
  const item = screen.item;

  return (
    <div className="base-view">
      <header className="base-view-head">
        <h1 className="base-title">
          {base.name} ({regionById(base.regionId)?.name})
        </h1>
        {bases.length > 1 && (
          <div className="base-switch">
            <button
              className="mini"
              onClick={() => stepBase(-1)}
              title={`Previous base (${keyLabel(geoPrevBase)})`}
            >
              ◀
            </button>
            <span className="base-switch-name">
              {at + 1} of {bases.length}
            </span>
            <button
              className="mini"
              onClick={() => stepBase(1)}
              title={`Next base (${keyLabel(geoNextBase)})`}
            >
              ▶
            </button>
          </div>
        )}
        <CloseX onClick={close} />
      </header>
      <div className="base-view-body">
        <TileNav base={base} view={view} />
        <section className="base-view-main panel">
          <h2 className="facility-title">
            {PERSONNEL_TABS.includes(view) ? "Personnel" : VIEW_NAMES[view]}
          </h2>
          {PERSONNEL_TABS.includes(view) && <PersonnelTabs base={base} view={view} />}
          {view === "overview" && <Overview base={base} />}
          {view === "personnel" && <Personnel base={base} />}
          {view === "hiring" && <Hiring base={base} />}
          {view === "memorial" && <Memorial />}
          {view === "hangars" && <Hangars base={base} item={item} />}
          {view === "workshops" &&
            (facilityCount(base, "workshop") ? (
              <Workshop base={base} item={item} />
            ) : (
              <p className="small dim">This base has no workshop yet. Build one in Construction.</p>
            ))}
          {view === "containment" && <Containment base={base} />}
          {view === "stores" && <Stores base={base} />}
          {view === "construction" && <Construction base={base} />}
        </section>
      </div>
    </div>
  );
}
