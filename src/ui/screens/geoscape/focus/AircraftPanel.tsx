// Our aircraft on the globe (Phoenix Point style): a roster of every jet, always there, and the one
// selected as a card beside the globe, not a dialog over it, so the globe stays live: a right click
// there gives it its destination (docs/design/ui.md, Aircraft).
import { AIRCRAFT, reachOf } from "../../../../data/aircraft";
import { missionOf } from "../../../../sim/missions/dispatch";
import { holdCells, LOAD, seatsOf } from "../../../../sim/base/transfers";
import {
  craftPos,
  flyBlocker,
  flyHome,
  fuelNm,
  fuelNow,
  LOCAL_REFUEL,
  localRefuelSecrecy,
  placeName,
  refuelBlocker,
  refuelLocally,
} from "../../../../sim/missions/flight";
import { LoadBar, type LoadItem } from "../../../components/LoadBar";
import { agentName, aircraftStatus } from "../../../status";
import {
  type Aircraft,
  type GameState,
  isCraftDeployed,
  installationById,
  agentById,
} from "../../../../sim/core/state";
import { Panel, Meter } from "../../../components/Panel";
import { CloseX } from "../../../components/CloseX";
import { Icon } from "../../../components/Icon";
import { money } from "../../../format";
import { globe } from "../../../globe";
import { useGame, useStore } from "../../../store";
import { ActionButton } from "../../../components/ActionButton";
import { frontActive } from "../../../../sim/campaign/fronts";

/** Who and what takes a seat aboard, for the seats bar. */
export function seatItems(g: GameState, c: Aircraft): LoadItem[] {
  return [
    ...c.aboard.map((id): LoadItem => {
      const a = agentById(g, id);
      if (a) return { id, load: LOAD.person, label: agentName(a), kind: "operative" };
      const p = g.staff.find((x) => x.id === id);
      return { id, load: LOAD.person, label: p?.name ?? "?", kind: p?.role ?? "scientist" };
    }),
    ...(c.cargo?.captives ?? []).map((x): LoadItem => ({
      id: x.id,
      load: LOAD.captive,
      label: `Captive ${x.kind}`,
      kind: "bio",
    })),
  ];
}

/** Every jet, a line each: picking one selects it on the globe. */
export function AircraftRoster() {
  const g = useGame();
  const focus = useStore((s) => s.focus);
  const spotOn = useStore((s) => s.spotOn);
  if (!g.aircraft.length) return null;
  return (
    <Panel title="Aircraft" className="aircraft-roster">
      <ul className="list">
        {g.aircraft.map((c) => {
          const st = aircraftStatus(g, c);
          const on = focus?.kind === "aircraft" && focus.id === c.id;
          return (
            <li key={c.id}>
              <button
                className={`craft-row${on ? " on" : ""}`}
                aria-pressed={on}
                data-tip={`${st.label}, ${st.note}. Select it, then right-click where it should fly.`}
                onClick={() => {
                  if (on) return spotOn({ kind: "aircraft", id: c.id });
                  globe()?.flyTo(craftPos(c, g.time), 2.6);
                  spotOn({ kind: "aircraft", id: c.id });
                }}
              >
                <Icon name="jet" size={14} />
                <span className="craft-row-name">{c.name}</span>
                <span className={`craft-row-state ${craftTone(g, c)}`}>{shortState(g, c)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

/** A word or two for where a jet is. */
function shortState(g: GameState, c: Aircraft): string {
  if (c.flight) return `→ ${c.flight.city}`;
  if (!isCraftDeployed(g, c)) return "home";
  const m = missionOf(g, c.id);
  if (m) return m.option ? "at work" : m.battle ? "contact" : "on target";
  return placeName(g, c);
}
const craftTone = (g: GameState, c: Aircraft) =>
  c.flight ? "air" : isCraftDeployed(g, c) ? "away" : "home";

/** The selected aircraft: where it is, fuel, seats and hold, its orders. */
export function AircraftCard({ c }: { c: Aircraft }) {
  const g = useGame();
  const openBase = useStore((s) => s.openBase);
  const openKit = useStore((s) => s.openKit);
  const focusOn = useStore((s) => s.focusOn);
  const command = useStore((s) => s.command);
  const d = AIRCRAFT[c.kind];
  const st = aircraftStatus(g, c);
  const base = installationById(g, c.baseId);
  const m = missionOf(g, c.id);
  const fuel = fuelNow(c, g.time);
  const reach = reachOf(c);
  const home = !isCraftDeployed(g, c);
  // Where it stands, could it still reach fuel on what it has?
  const stuck = !c.flight && !home && fuelNm(g, craftPos(c, g.time)) > fuel;
  const crew = c.aboard.map((id) => agentById(g, id)).filter((a) => !!a);
  const homeBlocker = flyBlocker(g, c.id, { kind: "base", id: c.baseId });
  const cells = holdCells(c, c.cargo?.items);
  return (
    <Panel className="aircraft-card">
      <div className="card-head">
        <span className="panel-title">{d.name}</span>
        <CloseX onClick={() => focusOn(null)} tip="Deselect (Esc)" />
      </div>
      <h3 className="detail-title">{c.name}</h3>
      <div className="kv">
        <span>{st.label}</span>
        <span className="td-dim">{st.note}</span>
      </div>
      <div
        className={`kv${stuck ? " bad" : ""}`}
        data-tip="The outer ring on the globe. Full again at our bases and refuelling stations."
      >
        <span>Fuel</span>
        <span>
          {Math.round(fuel).toLocaleString("en-US")} / {reach.toLocaleString("en-US")} nm
        </span>
      </div>
      <Meter value={fuel} max={reach} tone={stuck ? "bad" : fuel < reach / 3 ? "warn" : "good"} />
      <div className="kv">
        <span>Seats</span>
      </div>
      <LoadBar items={seatItems(g, c)} capacity={seatsOf(c)} />
      <div
        className="kv"
        data-tip="Its hold is a grid of cells, as in a backpack: kit takes its size."
      >
        <span>Hold</span>
        <span>
          {cells.used} / {cells.total} cells
        </span>
      </div>
      <Meter value={cells.used} max={cells.total} tone="good" />
      {stuck && (
        <p className="small bad">
          Not enough fuel to reach any of our bases or stations from {placeName(g, c)}.
        </p>
      )}
      {crew.length > 0 && (
        <div className="card-crew">
          {crew.map((p) => (
            <div
              key={p.id}
              className={`kv${p.hp < p.vitality ? " warn" : ""}`}
              data-tip="Right-click: kit"
              onContextMenu={(e) => {
                e.preventDefault();
                openKit(
                  p.id,
                  crew.map((x) => x.id),
                );
              }}
            >
              <span>{agentName(p)}</span>
              <span>
                {Math.round(p.hp)}/{p.vitality}
                {p.hp < p.vitality && !home ? (c.surgery ? ", healing" : ", wounded") : ""}
              </span>
            </div>
          ))}
        </div>
      )}
      <p className="order-hint">
        <b>Right-click</b> a lead, a site, a base, a station or anywhere on land to fly there.
      </p>
      {m && (
        <ActionButton
          icon="status-field"
          label="Show the team"
          tip={[m.title]}
          onClick={() => focusOn({ kind: "mission", id: m.id })}
        />
      )}
      {!home && (
        <ActionButton
          icon="bases"
          label="Home"
          blocker={homeBlocker}
          tip={[`Back to ${base?.name ?? "its base"}.`]}
          onClick={() => command((s) => flyHome(s, c.id), `${c.name} heads home.`)}
        />
      )}
      {!c.flight && !home && c.at?.kind !== "fuel" && (
        <ActionButton
          icon="fuel"
          label="Refuel locally"
          blocker={refuelBlocker(g, c.id)}
          tip={[
            `Cash at a civil airfield, no questions asked: ${money(LOCAL_REFUEL.money)}.`,
            ...refuelTip(g),
          ]}
          onClick={() => command((s) => refuelLocally(s, c.id), `${c.name} refuelled.`)}
        />
      )}
      {base && (
        <ActionButton
          icon="hangars"
          label={home ? "Load" : "Cabin and hold"}
          tip={[
            home
              ? "Its sheet in the hangar: seats, and the hold to fill from the armoury."
              : "Its sheet in the hangar: who is aboard and what's in the hold.",
          ]}
          onClick={() => openBase(base.id, "hangars", c.id)}
        />
      )}
    </Panel>
  );
}

/** What a local refuel costs beyond money: secrecy, and (while the logistics front stands) a trace. */
function refuelTip(g: GameState): string[] {
  const k = localRefuelSecrecy(g);
  if (!frontActive(g, "logistics")) return k ? [`Someone remembers the plane: secrecy −${k}.`] : [];
  return [
    `The fuel is theirs: secrecy −${Math.round(k * 10) / 10}.`,
    "They will trace the jet to its base, which may be raided in the days after.",
  ];
}
