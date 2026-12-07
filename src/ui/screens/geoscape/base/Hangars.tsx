// Hangars: the bays on the left, the chosen jet's sheet beside them (like the armoury: a roster, then
// the sheet). The sheet is loaded the way an operative is kitted (docs/design/base.md, cargo): people
// take seats, kit lies in the hold's grid, dragged to and from the armoury below it.
import { useMemo, useRef } from "react";
import { AIRCRAFT, reachOf } from "../../../../data/aircraft";
import { STAFF } from "../../../../data/installations";
import { ITEMS, sampleOf, type ItemId } from "../../../../data/equipment";
import { aircraftAt, aircraftOnOrder, hangarsOf } from "../../../../sim/people/personnel";
import { aircraftOffer, sellAircraft, sellAircraftBlocker } from "../../../../sim/economy/market";
import { questioning } from "../../../../sim/base/research";
import {
  boardBlocker,
  captiveBlocker,
  holdCells,
  holdOf,
  movablePeople,
  seatsOf,
  stow,
  stowBlocker,
  stowMost,
  toggleAboard,
  toggleCaptive,
} from "../../../../sim/base/transfers";
import { stockAt } from "../../../../sim/people/equipment";
import { stackCap } from "../../../../sim/people/inventory";
import { fuelNow, placeName } from "../../../../sim/missions/flight";
import { isAmmo } from "../../../../data/ammo";
import {
  type Aircraft,
  type GameState,
  type Installation,
  isCraftDeployed,
  agentById,
} from "../../../../sim/core/state";
import { formatDate } from "../../../../sim/core/time";
import { money } from "../../../format";
import { agentName, aircraftStatus } from "../../../status";
import { useGame, useStore } from "../../../store";
import { Icon } from "../../../components/Icon";
import { StoreBox, type DragState, type Ref, type StoreView } from "../../../components/Inventory";
import { ItemBox } from "../../../components/ItemBox";
import { useItemDrag } from "../../../components/useItemDrag";
import { StatusTag, useShowOnMap } from "./shared";

export function Hangars({ base, item }: { base: Installation; item?: string }) {
  const g = useGame();
  const craft = aircraftAt(g, base.id);
  const chosen = craft.find((c) => c.id === item) ?? craft[0];
  return (
    <div className="hangar-view">
      <BayRoster base={base} chosen={chosen} />
      {chosen ? (
        <JetSheet key={chosen.id} base={base} c={chosen} />
      ) : (
        <p className="prose dim">No aircraft here. Aircraft are bought on the dark web.</p>
      )}
    </div>
  );
}

/** The bays: each jet (its state), the empty ones (to the dark web), those on order and being built. */
function BayRoster({ base, chosen }: { base: Installation; chosen?: Aircraft }) {
  const g = useGame();
  const openBase = useStore((s) => s.openBase);
  const openMarket = useStore((s) => s.openMarket);
  const craft = aircraftAt(g, base.id);
  const bays = hangarsOf(base);
  const coming = aircraftOnOrder(g, base.id);
  const building = (base.upgrades ?? []).filter((u) => u.kind === "hangar");
  return (
    <nav className="bay-strip" aria-label="Bays">
      <ul className="bay-tabs">
        {Array.from({ length: bays }, (_, i) => {
          const c = craft[i];
          if (!c)
            return (
              <li key={`empty-${i}`}>
                {i < craft.length + coming ? (
                  <div className="rlist-row bay-row empty" data-tip="Flying in from the dark web.">
                    <span className="rlist-body">
                      <span className="rlist-name">Bay {i + 1}: on order</span>
                    </span>
                  </div>
                ) : (
                  <button
                    className="rlist-row bay-row empty"
                    data-tip="Aircraft are bought on the dark web. Every bay holds one jet; more are built in Construction."
                    onClick={() => openMarket(base.id)}
                  >
                    <span className="rlist-body">
                      <span className="rlist-name">Bay {i + 1}: empty</span>
                    </span>
                  </button>
                )}
              </li>
            );
          const st = aircraftStatus(g, c);
          return (
            <li key={c.id}>
              <button
                className={`rlist-row${chosen?.id === c.id ? " on" : ""}`}
                onClick={() => openBase(base.id, "hangars", c.id)}
              >
                <Icon name="jet" size={16} />
                <span className="rlist-body">
                  <span className="rlist-name">{c.name}</span>
                  <span className={`rlist-note tone-${st.kind === "ready" ? "good" : "warn"}-text`}>
                    {st.label}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
        {building.map((u, i) => (
          <li key={`new-${i}`}>
            <div className="rlist-row bay-row empty">
              <span className="rlist-body">
                <span className="rlist-name">Bay {bays + i + 1}: being built</span>
                <span className="rlist-note">ready {formatDate(u.readyAt)}</span>
              </span>
            </div>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Someone or something in a seat: a person one seat, a captive two. */
interface Seat {
  id: string;
  kind: "operative" | "staff" | "captive";
  name: string;
  note: string;
  bad?: boolean;
}

function seatsAboard(g: GameState, c: Aircraft): Seat[] {
  const people = c.aboard.map((id): Seat => {
    const a = agentById(g, id);
    if (a)
      return {
        id,
        kind: "operative",
        name: agentName(a),
        note: `${Math.round(a.hp)}/${a.vitality}`,
        bad: a.hp < a.vitality,
      };
    const p = g.staff.find((x) => x.id === id);
    return { id, kind: "staff", name: p?.name ?? "?", note: p ? STAFF[p.role].name : "" };
  });
  const caps = (c.cargo?.captives ?? []).map((x): Seat => ({
    id: x.id,
    kind: "captive",
    name: `Captive ${x.kind}`,
    note: x.city,
  }));
  return [...people, ...caps];
}

/** One jet's sheet: its state, the cabin (seats), the hold (a grid) and, at home, the armoury. */
function JetSheet({ base, c }: { base: Installation; c: Aircraft }) {
  const g = useGame();
  const command = useStore((s) => s.command);
  const openBase = useStore((s) => s.openBase);
  const show = useShowOnMap();
  const d = AIRCRAFT[c.kind];
  const st = aircraftStatus(g, c);
  const home = !isCraftDeployed(g, c);
  const sell = sellAircraftBlocker(g, c.id);
  return (
    <div className="jet-sheet">
      <div className="jet-head">
        <span className="loadout-head">
          <b>{c.name}</b>
          <span className="td-dim">
            {d.name} · callsign {d.callsign}
          </span>
        </span>
        <StatusTag st={st} />
        {st.missionId && (
          <button className="mini" onClick={() => show(st)}>
            Show on the map
          </button>
        )}
        <span className="grow" />
        <button
          className="mini"
          disabled={!!sell}
          data-tip={
            sell ??
            "On the dark web, to a buyer who doesn't say who they are. Every sale of a kind brings the next one's price down for a while."
          }
          onClick={() =>
            command(
              (s) => sellAircraft(s, c.id),
              `${c.name} sold for ${money(aircraftOffer(g, c))}.`,
            ) && openBase(base.id, "hangars")
          }
        >
          Sell for {money(aircraftOffer(g, c))}
        </button>
      </div>
      <div className="jet-specs">
        <span data-tip="Full again at our bases and refuelling stations.">
          Fuel{" "}
          <b>
            {Math.round(fuelNow(c, g.time)).toLocaleString("en-US")} /{" "}
            {reachOf(c).toLocaleString("en-US")} nm
          </b>
          {c.tanks ? " (tanks)" : ""}
        </span>
        <span>
          Speed <b>{d.speedKn} kn</b>
        </span>
        <span>
          Upkeep <b>{money(d.monthly)}/mo</b>
        </span>
        {c.surgery && (
          <span data-tip="The wounded aboard heal as fast as at home: in the air, and waiting on the ground.">
            Surgical module <b>fitted</b>
          </span>
        )}
        {!home && (
          <span>
            At <b>{placeName(g, c)}</b>
          </span>
        )}
      </div>
      <div className="jet-body">
        <Cabin base={base} c={c} home={home} />
        <HoldAndArmoury base={base} c={c} home={home} />
      </div>
    </div>
  );
}

/** The cabin: a seat a tile, two for a captive's stretcher; at home, who and what could board. Click
 *  one to put them aboard, or off. */
function Cabin({ base, c, home }: { base: Installation; c: Aircraft; home: boolean }) {
  const g = useGame();
  const command = useStore((s) => s.command);
  const openBase = useStore((s) => s.openBase);
  const seats = seatsAboard(g, c);
  const total = seatsOf(c.kind);
  const aboard = new Set(c.aboard);
  const people = home ? movablePeople(g, base.id).filter((x) => !aboard.has(x.p.id)) : [];
  const captives = home ? (base.captives ?? []).filter((x) => !questioning(g, x.id)) : [];
  const taken = seats.reduce((t, x) => t + (x.kind === "captive" ? 2 : 1), 0);
  const off = (x: Seat) =>
    x.kind === "captive"
      ? command((s) => toggleCaptive(s, c.id, x.id))
      : command((s) => toggleAboard(s, c.id, x.id));
  const offBlocker = (x: Seat) =>
    !home
      ? "Only at its base can anyone get off."
      : x.kind === "captive"
        ? captiveBlocker(g, c.id, x.id)
        : boardBlocker(g, c.id, x.id);
  const crew = seats.filter((x) => x.kind === "operative");
  return (
    <section className="jet-cabin">
      <div className="inv-box-title">
        Cabin {taken} / {total} seats
      </div>
      <div className="seat-map">
        {seats.map((x) => {
          const why = offBlocker(x);
          return (
            <button
              key={x.id}
              className={`seat ${x.kind}${x.kind === "captive" ? " wide" : ""}`}
              disabled={!!why}
              data-tip={`${x.name}\n${why ?? (x.kind === "captive" ? "Click: back to the cells" : "Click: off the jet")}`}
              onClick={() => off(x)}
            >
              <span className="seat-name">{x.name}</span>
              <span className={`seat-note${x.bad ? " warn-text" : ""}`}>{x.note}</span>
            </button>
          );
        })}
        {Array.from({ length: Math.max(0, total - taken) }, (_, i) => (
          <span key={`free-${i}`} className="seat free" />
        ))}
      </div>
      {crew.length > 0 && (
        <button
          className="mini"
          data-tip="Kit is changed in the Armoury: aboard, each operative reaches into the hold as well."
          onClick={() => openBase(base.id, "armoury", crew[0]!.id)}
        >
          Kit in the Armoury
        </button>
      )}
      {home && (people.length > 0 || captives.length > 0) && (
        <>
          <div className="inv-box-title">At {base.name}</div>
          <div className="seat-pool">
            {people.map((x) => {
              const why = boardBlocker(g, c.id, x.p.id);
              return (
                <button
                  key={x.p.id}
                  className={`seat-chip ${x.kind === "agent" ? "operative" : "staff"}`}
                  disabled={!!why}
                  data-tip={`${x.kind === "agent" ? agentName(x.p) : x.p.name}\n${why ?? "Click: aboard"}`}
                  onClick={() => command((s) => toggleAboard(s, c.id, x.p.id))}
                >
                  <span className="seat-name">
                    {x.kind === "agent" ? agentName(x.p) : x.p.name}
                  </span>
                  <span className="seat-note">
                    {x.kind === "agent" ? "Operative" : STAFF[x.p.role].name}
                  </span>
                </button>
              );
            })}
            {captives.map((x) => {
              const why = captiveBlocker(g, c.id, x.id);
              return (
                <button
                  key={x.id}
                  className="seat-chip captive"
                  disabled={!!why}
                  data-tip={
                    why ??
                    "Click: aboard, on a stretcher (two seats). It needs a cell where it lands."
                  }
                  onClick={() => command((s) => toggleCaptive(s, c.id, x.id))}
                >
                  <span className="seat-name">Captive {x.kind}</span>
                  <span className="seat-note">{x.city}</span>
                </button>
              );
            })}
          </div>
        </>
      )}
      <p className="small dim">
        {home
          ? "Operatives aboard are its crew and go wherever it flies. Staff, captives and kit get off at the next base it lands at."
          : "Only at its base can anyone board or get off."}
      </p>
    </section>
  );
}

/** How many a drag carries: a stack of rounds (the one lifted, from the hold), else one. */
const dragCount = (r: { item: ItemId; count?: number }, have: number) =>
  isAmmo(r.item) ? (r.count ?? Math.min(have, stackCap(r.item))) : 1;

/** The hold, a fixed grid, over the base's armoury: drag between them, double-click for all of a kind. */
function HoldAndArmoury({ base, c, home }: { base: Installation; c: Aircraft; home: boolean }) {
  const g = useGame();
  const command = useStore((s) => s.command);
  const root = useRef<HTMLDivElement>(null);
  const items = c.cargo?.items ?? {};
  const hold: StoreView = {
    id: c.id,
    name: "Hold",
    items: (Object.entries(items) as [ItemId, number][])
      .filter(([x, n]) => n > 0 && !sampleOf(x))
      .map(([item, count]) => ({ item, count })),
    grid: holdOf(c.kind),
  };
  const armoury: StoreView | null = home
    ? {
        id: "armoury",
        name: `${base.name}'s armoury`,
        items: Object.entries(base.armoury ?? {})
          .filter(([x, n]) => (n ?? 0) > 0 && x !== "knife" && !sampleOf(x))
          .map(([item, count]) => ({ item: item as ItemId, count: count ?? 0 })),
      }
    : null;
  /** Into the hold (+) or out of it (−): how many of what. */
  const delta = (from: Ref, to: Ref) => {
    if (!("store" in from) || !("store" in to) || from.store === to.store) return null;
    const into = to.store === c.id;
    const have = into ? stockAt(base, from.item) : (items[from.item] ?? 0);
    const n = dragCount(into ? { item: from.item } : from, have);
    return { item: from.item, n: into ? n : -n };
  };
  const blocker = (from: Ref, to: Ref) => {
    if (!home) return "Only at its base is the hold loaded.";
    const x = delta(from, to);
    return x ? stowBlocker(g, c.id, x.item, x.n) : "";
  };
  const onMove = (from: Ref, to: Ref) => {
    const x = delta(from, to);
    if (x) command((s) => stow(s, c.id, x.item, x.n));
  };
  const { held, target, mouse, lift } = useItemDrag(root, (f, t) => !blocker(f, t), onMove);
  const why = held && target ? blocker(held.from, target) : null;
  const drag: DragState = { held, target, why, lift };
  const cells = holdCells(c.kind, items);
  const samples = useMemo(
    () =>
      (Object.entries(items) as [ItemId, number][])
        .filter(([x]) => sampleOf(x))
        .reduce((t, [, n]) => t + n, 0),
    [items],
  );
  const allIn = (x: ItemId) => {
    const n = stowMost(g, c.id, x, stockAt(base, x));
    if (n > 0) command((s) => stow(s, c.id, x, n));
    else useStore.getState().notify("It doesn't fit in the hold.", "bad");
  };
  const allOut = (x: ItemId) => command((s) => stow(s, c.id, x, -(items[x] ?? 0)));
  return (
    <section className="jet-hold inventory" ref={root}>
      <div className="jet-hold-row">
        <StoreBox store={hold} drag={drag} onDoubleClick={home ? allOut : undefined} />
        <div className="jet-hold-side small">
          <div
            className="kv"
            data-tip="Every item takes its cells, as in a backpack; rounds by the stack."
          >
            <span>Cells</span>
            <span>
              {cells.used} / {cells.total}
            </span>
          </div>
          {samples > 0 && (
            <div
              className="kv"
              data-tip="Tissue samples ride in their cold box: they take no room."
            >
              <span>Cold box</span>
              <span>
                {samples} sample{samples === 1 ? "" : "s"}
              </span>
            </div>
          )}
          {c.cargo?.devices?.length ? (
            <div className="kv">
              <span>Seized devices</span>
              <span>{c.cargo.devices.length}</span>
            </div>
          ) : null}
          <p className="dim">
            {home
              ? "Drag kit between the hold and the armoury. Double-click: all of a kind."
              : "Away from home the crew reload and change kit from the hold, in the Armoury."}
          </p>
        </div>
      </div>
      {armoury && <StoreBox store={armoury} drag={drag} cols={20} onDoubleClick={allIn} />}
      <div className="inv-status small">
        {held ? (
          <>
            <b>{ITEMS[held.item].name}</b>
            {why && (
              <>
                : <span className="warn-text">{why}</span>
              </>
            )}
          </>
        ) : (
          " "
        )}
      </div>
      {held && (
        <div className="inv-cursor" style={{ left: mouse.x - held.gx, top: mouse.y - held.gy }}>
          <ItemBox item={held.item} />
          {why && <span className="inv-cursor-note bad">{why}</span>}
        </div>
      )}
    </section>
  );
}
