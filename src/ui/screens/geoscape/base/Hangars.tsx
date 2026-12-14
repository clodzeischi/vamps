// Hangars: a tab a jet (its callsign, its state), the chosen jet's panel under the tabs (what it is,
// then its cabin and hold side by side, with the seats-to-cargo switch between them), and below,
// apart, what's at the base to load from: people, captives and the armoury (docs/design/base.md,
// cargo). Kit is dragged between the hold and the armoury, as an operative is kitted.
import { useMemo, useRef, useState } from "react";
import { AIRCRAFT, reachOf } from "../../../../data/aircraft";
import { STAFF } from "../../../../data/installations";
import { ITEMS, sampleOf, type ItemId } from "../../../../data/equipment";
import { aircraftAt, aircraftOnOrder, hangarsOf } from "../../../../sim/people/personnel";
import { aircraftOffer, sellAircraft, sellAircraftBlocker } from "../../../../sim/economy/market";
import { questioning } from "../../../../sim/base/research";
import {
  boardBlocker,
  captiveBlocker,
  cargoSeatsOf,
  holdCells,
  arrangeBlocker,
  arrangeHold,
  holdMoveBlocker,
  holdOf,
  movablePeople,
  moveInHold,
  packHold,
  refitBlocker,
  refitSeats,
  seatsOf,
  stow,
  stowBlocker,
  stowMost,
  toggleAboard,
  toggleCaptive,
} from "../../../../sim/base/transfers";
import { stockAt } from "../../../../sim/people/equipment";
import { stackCap } from "../../../../sim/people/inventory";
import { fuelNow } from "../../../../sim/missions/flight";
import { isAmmo } from "../../../../data/ammo";
import {
  type Aircraft,
  type GameState,
  type Installation,
  isCraftDeployed,
  agentById,
} from "../../../../sim/core/state";
import { formatDate } from "../../../../sim/core/time";
import { callsignBlocker, MAX_NAME_LENGTH, renameAircraft } from "../../../../sim/core/commands";
import { money } from "../../../format";
import { agentName, aircraftStatus } from "../../../status";
import { useGame, useStore } from "../../../store";
import { Icon } from "../../../components/Icon";
import {
  holdCell,
  holdMove,
  StoreBox,
  type DragState,
  type Ref,
  type StoreView,
} from "../../../components/Inventory";
import { CELL, ItemBox } from "../../../components/ItemBox";
import { useItemDrag } from "../../../components/useItemDrag";
import { useShowOnMap } from "./shared";

/** A jet's state as a colour: in its hangar, in the air, or on the ground somewhere else. */
const toneOf = (g: GameState, c: Aircraft) =>
  !isCraftDeployed(g, c) ? "good" : c.flight ? "air" : "away";

export function Hangars({ base, item }: { base: Installation; item?: string }) {
  const g = useGame();
  const craft = aircraftAt(g, base.id);
  const chosen = craft.find((c) => c.id === item) ?? craft[0];
  return (
    <div className="hangar-view">
      <JetTabs base={base} chosen={chosen} />
      {chosen ? (
        <JetSheet key={chosen.id} base={base} c={chosen} />
      ) : (
        <div className="jet-panel">
          <p className="prose dim">No aircraft here. Aircraft are bought on the dark web.</p>
        </div>
      )}
    </div>
  );
}

/** A tab a bay: each jet (callsign, state), then the empty bays, those on order and being built. */
function JetTabs({ base, chosen }: { base: Installation; chosen?: Aircraft }) {
  const g = useGame();
  const openBase = useStore((s) => s.openBase);
  const openMarket = useStore((s) => s.openMarket);
  const craft = aircraftAt(g, base.id);
  const bays = hangarsOf(base);
  const coming = aircraftOnOrder(g, base.id);
  const building = (base.upgrades ?? []).filter((u) => u.kind === "hangar");
  return (
    <div className="jet-tabs" role="tablist" aria-label="Bays">
      {Array.from({ length: bays }, (_, i) => {
        const c = craft[i];
        if (!c)
          return i < craft.length + coming ? (
            <div
              key={`empty-${i}`}
              className="jet-tab empty"
              data-tip="Flying in from the dark web."
            >
              <span className="jet-tab-name">Bay {i + 1}</span>
              <span className="jet-tab-status">On order</span>
            </div>
          ) : (
            <button
              key={`empty-${i}`}
              className="jet-tab empty"
              data-tip="Aircraft are bought on the dark web."
              onClick={() => openMarket(base.id)}
            >
              <span className="jet-tab-name">Bay {i + 1}</span>
              <span className="jet-tab-status">Empty</span>
            </button>
          );
        const st = aircraftStatus(g, c);
        return (
          <button
            key={c.id}
            role="tab"
            aria-selected={chosen?.id === c.id}
            className={`jet-tab${chosen?.id === c.id ? " on" : ""}`}
            data-tip={st.note ? `${st.label}\n${st.note}` : st.label}
            onClick={() => openBase(base.id, "hangars", c.id)}
          >
            <span className="jet-tab-name">
              <Icon name="jet" size={14} />
              {c.name}
            </span>
            <span className={`jet-tab-status jt-${toneOf(g, c)}`}>{st.label}</span>
          </button>
        );
      })}
      {building.map((u, i) => (
        <div key={`new-${i}`} className="jet-tab empty">
          <span className="jet-tab-name">Bay {bays + i + 1}</span>
          <span className="jet-tab-status">Ready {formatDate(u.readyAt)}</span>
        </div>
      ))}
    </div>
  );
}

/** Someone in a seat: a person, or a captive. */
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

/** How many a drag carries: a stack of rounds (the one lifted, from the hold), else one. */
const dragCount = (r: { item: ItemId; count?: number }, have: number) =>
  isAmmo(r.item) ? (r.count ?? Math.min(have, stackCap(r.item))) : 1;

/** The chosen jet's panel, and what's at the base below it. Kit drags between the hold (in the
 *  panel) and the armoury (at the base), so the drag spans both. */
function JetSheet({ base, c }: { base: Installation; c: Aircraft }) {
  const g = useGame();
  const command = useStore((s) => s.command);
  const root = useRef<HTMLDivElement>(null);
  const home = !isCraftDeployed(g, c);
  const items = c.cargo?.items ?? {};
  /** Into the hold (+) or out of it (−): how many of what. */
  const delta = (from: Ref, to: Ref) => {
    if (!("store" in from) || !("store" in to) || from.store === to.store) return null;
    const into = to.store === c.id;
    const have = into ? stockAt(base, from.item) : (items[from.item] ?? 0);
    const n = dragCount(into ? { item: from.item } : from, have);
    return { item: from.item, n: into ? n : -n };
  };
  const blocker = (from: Ref, to: Ref) => {
    const within = holdMove(c.id, from, to);
    if (within) return holdMoveBlocker(g, c.id, within.from, within.to);
    if (!home) return "Only at its base is the hold loaded.";
    const x = delta(from, to);
    return x ? stowBlocker(g, c.id, x.item, x.n, holdCell(c.id, from, to)) : "";
  };
  const onMove = (from: Ref, to: Ref) => {
    const within = holdMove(c.id, from, to);
    if (within) return command((s) => moveInHold(s, c.id, within.from, within.to));
    const x = delta(from, to);
    if (x) command((s) => stow(s, c.id, x.item, x.n, holdCell(c.id, from, to)));
  };
  const { held, target, mouse, lift } = useItemDrag(root, (f, t) => !blocker(f, t), onMove);
  const why = held && target ? blocker(held.from, target) : null;
  const drag: DragState = { held, target, why, lift };
  return (
    <div className="jet-sheet inventory" ref={root}>
      <section className="jet-panel" role="tabpanel" aria-label={c.name}>
        <JetHead base={base} c={c} />
        <JetSpecs c={c} />
        <div className="jet-load">
          <Cabin c={c} home={home} />
          <Refit c={c} />
          <Hold c={c} home={home} drag={drag} />
        </div>
      </section>
      <AtBase base={base} c={c} home={home} drag={drag} />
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
          " "
        )}
      </div>
      {held && (
        <div className="inv-cursor" style={{ left: mouse.x - held.gx, top: mouse.y - held.gy }}>
          <ItemBox item={held.item} />
          {why && <span className="inv-cursor-note bad">{why}</span>}
        </div>
      )}
    </div>
  );
}

/** The callsign (renamed in place), and what's done with the jet as a whole: show it, sell it. */
function JetHead({ base, c }: { base: Installation; c: Aircraft }) {
  const g = useGame();
  const command = useStore((s) => s.command);
  const openBase = useStore((s) => s.openBase);
  const show = useShowOnMap();
  const st = aircraftStatus(g, c);
  const sell = sellAircraftBlocker(g, c.id);
  const [editing, setEditing] = useState<string | null>(null);
  const nameBad =
    editing === null || editing.trim() === c.name ? null : callsignBlocker(g, editing, c.id);
  const save = () => {
    if (editing === null || nameBad) return;
    if (editing.trim() !== c.name)
      command((s) => renameAircraft(s, c.id, editing), `Now flying as ${editing.trim()}.`);
    setEditing(null);
  };
  return (
    <div className="jet-head">
      {editing === null ? (
        <>
          <h3 className="jet-callsign">{c.name}</h3>
          <button className="mini" onClick={() => setEditing(c.name)}>
            Rename
          </button>
        </>
      ) : (
        <span className="callsign-edit">
          <input
            className="text-input"
            aria-label="Callsign"
            value={editing}
            maxLength={MAX_NAME_LENGTH}
            autoFocus
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setEditing(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") save();
              if (e.key === "Escape") {
                e.stopPropagation();
                setEditing(null);
              }
            }}
          />
          <button className="mini" disabled={!!nameBad} onClick={save}>
            Save
          </button>
          <button className="mini" onClick={() => setEditing(null)}>
            Cancel
          </button>
          {nameBad && <span className="action-blocker">{nameBad}</span>}
        </span>
      )}
      <span className="grow" />
      {st.missionId && (
        <button className="mini" onClick={() => show(st)}>
          Show on the map
        </button>
      )}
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
  );
}

/** What the jet is, each fact a label over its value. */
function JetSpecs({ c }: { c: Aircraft }) {
  const g = useGame();
  const d = AIRCRAFT[c.kind];
  const [w, h] = holdOf(c);
  const specs: { label: string; value: string; tip?: string }[] = [
    { label: "Type", value: d.name },
    {
      label: "Fuel",
      value: `${Math.round(fuelNow(c, g.time)).toLocaleString("en-US")} / ${reachOf(c).toLocaleString("en-US")} nm`,
      tip: c.tanks
        ? "Auxiliary tanks fitted. Full again at our bases and refuelling stations."
        : "Full again at our bases and refuelling stations.",
    },
    { label: "Speed", value: `${d.speedKn} kn` },
    { label: "Upkeep", value: `${money(d.monthly)}/mo` },
    { label: "Passengers", value: `${seatsOf(c)} seats` },
    { label: "Cargo", value: w ? `${w} × ${h} cells` : "None" },
  ];
  if (c.surgery)
    specs.push({
      label: "Surgery",
      value: "Fitted",
      tip: "The wounded aboard heal as fast as at home: in the air, and waiting on the ground.",
    });
  return (
    <dl className="jet-specs">
      {specs.map((x) => (
        <div key={x.label} className="jet-spec" data-tip={x.tip}>
          <dt>{x.label}</dt>
          <dd>{x.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Height of the cabin and the hold, so the two line up: the hold's rows. */
const loadHeight = (c: Aircraft) => holdOf(c)[1] * CELL;

/** The cabin: a tile a seat, two columns, as tall as the hold. Click one to get off; right-click an
 *  operative for their kit. */
function Cabin({ c, home }: { c: Aircraft; home: boolean }) {
  const g = useGame();
  const command = useStore((s) => s.command);
  const seats = seatsAboard(g, c);
  const total = seatsOf(c);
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
  const openKit = useStore((s) => s.openKit);
  const rows = Math.ceil(AIRCRAFT[c.kind].seats / 2);
  return (
    <section className="jet-cabin">
      <div className="inv-box-title">
        Cabin: {seats.length} / {total} seats
      </div>
      <div
        className="seat-map"
        style={{ height: loadHeight(c), gridTemplateRows: `repeat(${rows}, 1fr)` }}
      >
        {seats.map((x) => {
          const why = offBlocker(x);
          return (
            <button
              key={x.id}
              className={`seat ${x.kind}`}
              disabled={!!why}
              data-tip={`${x.name} (${x.note})\n${why ?? (x.kind === "captive" ? "Click: back to the cells" : "Click: off the jet")}${x.kind === "operative" ? "\nRight-click: kit" : ""}`}
              onClick={() => off(x)}
              onContextMenu={(e) => {
                if (x.kind !== "operative") return;
                e.preventDefault();
                openKit(
                  x.id,
                  seats.filter((y) => y.kind === "operative").map((y) => y.id),
                );
              }}
            >
              <span className={`seat-name${x.bad ? " warn-text" : ""}`}>{x.name}</span>
            </button>
          );
        })}
        {Array.from({ length: Math.max(0, total - seats.length) }, (_, i) => (
          <span key={`free-${i}`} className="seat free" />
        ))}
        {Array.from({ length: cargoSeatsOf(c) }, (_, i) => (
          <span key={`cargo-${i}`} className="seat cargo" data-tip="Taken out: cargo space">
            Cargo
          </span>
        ))}
      </div>
    </section>
  );
}

/** Between the cabin and the hold: a seat out for a block of hold, or one back in. */
function Refit({ c }: { c: Aircraft }) {
  const g = useGame();
  const command = useStore((s) => s.command);
  const out = cargoSeatsOf(c);
  const toCargo = refitBlocker(g, c.id, out + 1);
  const toSeat = refitBlocker(g, c.id, out - 1);
  const [bw, bh] = AIRCRAFT[c.kind].seatCells;
  return (
    <div className="jet-refit" style={{ height: loadHeight(c) }}>
      <button
        className="mini refit-btn"
        aria-label="Seat to cargo"
        disabled={!!toCargo}
        data-tip={toCargo ?? `A seat out: ${bw} × ${bh} more cells of hold.`}
        onClick={() => command((s) => refitSeats(s, c.id, out + 1))}
      >
        <span className="refit-arrow">→</span>
        <span>Seat to cargo</span>
      </button>
      <button
        className="mini refit-btn"
        aria-label="Cargo to seat"
        disabled={!!toSeat}
        data-tip={toSeat ?? `A seat back in, for ${bw} × ${bh} cells of hold.`}
        onClick={() => command((s) => refitSeats(s, c.id, out - 1))}
      >
        <span className="refit-arrow">←</span>
        <span>Cargo to seat</span>
      </button>
    </div>
  );
}

/** The hold: a fixed grid, each crate where it was put (drag it to move it). Double-click a kind to
 *  send it all back to the armoury. */
function Hold({ c, home, drag }: { c: Aircraft; home: boolean; drag: DragState }) {
  const command = useStore((s) => s.command);
  const g = useGame();
  const items = c.cargo?.items ?? {};
  const hold: StoreView = {
    id: c.id,
    name: "Hold",
    items: (Object.entries(items) as [ItemId, number][])
      .filter(([x, n]) => n > 0 && !sampleOf(x))
      .map(([item, count]) => ({ item, count })),
    grid: holdOf(c),
    laid: packHold(c, items).laid.map(({ p, x, y }) => ({ item: p.item, count: p.count, x, y })),
    arrange: {
      blocker: (o) => arrangeBlocker(g, c.id, o),
      run: (o) => command((s) => arrangeHold(s, c.id, o)),
    },
  };
  const cells = holdCells(c, items);
  const samples = useMemo(
    () =>
      (Object.entries(items) as [ItemId, number][])
        .filter(([x]) => sampleOf(x))
        .reduce((t, [, n]) => t + n, 0),
    [items],
  );
  const allOut = (x: ItemId) => command((s) => stow(s, c.id, x, -(items[x] ?? 0)));
  return (
    <section className="jet-hold">
      {hold.grid![0] > 0 ? (
        <div className="jet-hold-scroll">
          <StoreBox store={hold} drag={drag} onDoubleClick={home ? allOut : undefined} />
        </div>
      ) : (
        <>
          <div className="inv-box-title">Hold</div>
          <div className="jet-hold-none" style={{ height: loadHeight(c) }}>
            No hold: every seat is fitted.
          </div>
        </>
      )}
      <div className="jet-hold-side small">
        <span data-tip="Every item takes its cells, as in a backpack; rounds by the stack.">
          Cells{" "}
          <b>
            {cells.used} / {cells.total}
          </b>
        </span>
        {samples > 0 && (
          <span data-tip="Tissue samples ride in their cold box: they take no room.">
            Cold box{" "}
            <b>
              {samples} sample{samples === 1 ? "" : "s"}
            </b>
          </span>
        )}
        {c.cargo?.devices?.length ? (
          <span>
            Seized devices <b>{c.cargo.devices.length}</b>
          </span>
        ) : null}
      </div>
    </section>
  );
}

/** What's at the base, apart from the jet: who could board, captives in the cells, the armoury. */
function AtBase({
  base,
  c,
  home,
  drag,
}: {
  base: Installation;
  c: Aircraft;
  home: boolean;
  drag: DragState;
}) {
  const g = useGame();
  const command = useStore((s) => s.command);
  const openKit = useStore((s) => s.openKit);
  // Anyone aboard a jet (this one or another) isn't in the pool: one jet at a time.
  const aboard = new Set(g.aircraft.flatMap((x) => x.aboard));
  const people = home ? movablePeople(g, base.id).filter((x) => !aboard.has(x.p.id)) : [];
  const captives = home ? (base.captives ?? []).filter((x) => !questioning(g, x.id)) : [];
  const armoury: StoreView = {
    id: "armoury",
    name: "Armoury",
    items: Object.entries(base.armoury ?? {})
      .filter(([x, n]) => (n ?? 0) > 0 && x !== "knife" && !sampleOf(x))
      .map(([item, count]) => ({ item: item as ItemId, count: count ?? 0 })),
  };
  const allIn = (x: ItemId) => {
    const n = stowMost(g, c.id, x, stockAt(base, x));
    if (n > 0) command((s) => stow(s, c.id, x, n));
    else useStore.getState().notify("It doesn't fit in the hold.", "bad");
  };
  return (
    <section className="hangar-base">
      <div className="hangar-base-head">
        <Icon name="bases" size={14} />
        <span className="hangar-base-title">At {base.name}</span>
        <span className="small dim">
          {home
            ? `Click someone to board ${c.name}. Drag kit between the armoury and the hold; double-click: all of a kind.`
            : `${c.name} is away: it loads only here, in its hangar. Its hold can still be rearranged.`}
        </span>
      </div>
      {home && (
        <>
          {people.length > 0 || captives.length > 0 ? (
            <div className="seat-pool">
              {people.map((x) => {
                const why = boardBlocker(g, c.id, x.p.id);
                const name = x.kind === "agent" ? agentName(x.p) : x.p.name;
                return (
                  <button
                    key={x.p.id}
                    className={`seat-chip ${x.kind === "agent" ? "operative" : "staff"}`}
                    disabled={!!why}
                    data-tip={`${name}\n${why ?? "Click: aboard"}${x.kind === "agent" ? "\nRight-click: kit" : ""}`}
                    onClick={() => command((s) => toggleAboard(s, c.id, x.p.id))}
                    onContextMenu={(e) => {
                      if (x.kind !== "agent") return;
                      e.preventDefault();
                      openKit(
                        x.p.id,
                        people.filter((y) => y.kind === "agent").map((y) => y.p.id),
                      );
                    }}
                  >
                    <span className="seat-name">{name}</span>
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
                    data-tip={why ?? "Click: aboard. It needs a cell where it lands."}
                    onClick={() => command((s) => toggleCaptive(s, c.id, x.id))}
                  >
                    <span className="seat-name">Captive {x.kind}</span>
                    <span className="seat-note">{x.city}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="small dim">Nobody else here is free to board.</p>
          )}
          <StoreBox store={armoury} drag={drag} cols={26} onDoubleClick={allIn} />
          <p className="small dim">
            Operatives aboard are its crew and go wherever it flies. Staff, captives and kit get off
            at the next base it lands at.
          </p>
        </>
      )}
    </section>
  );
}
