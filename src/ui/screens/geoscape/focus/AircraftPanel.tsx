// One of our aircraft in focus: a unit on the map (Phoenix Point style).
import { AIRCRAFT, reachOf } from "../../../../data/aircraft";
import { missionOf } from "../../../../sim/missions/dispatch";
import { capacityOf } from "../../../../sim/base/transfers";
import {
  craftPos,
  flyBlocker,
  flyHome,
  fuelNm,
  fuelNow,
  LOCAL_REFUEL,
  placeName,
  refuelBlocker,
  refuelLocally,
} from "../../../../sim/missions/flight";
import { LoadBar } from "../../../components/LoadBar";
import { aboardItems, LoadPanel } from "../../../components/Transfer";
import { agentName, aircraftStatus } from "../../../status";
import { type Aircraft, isCraftDeployed, installationById } from "../../../../sim/core/state";
import { Panel } from "../../../components/Panel";
import { money } from "../../../format";
import { useGame, useStore } from "../../../store";
import { ActionButton } from "../../../components/ActionButton";

export function AircraftPanel({ c }: { c: Aircraft }) {
  const g = useGame();
  const openBase = useStore((s) => s.openBase);
  const focusOn = useStore((s) => s.focusOn);
  const startOrder = useStore((s) => s.startOrder);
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
  const crew = g.agents.filter((p) => c.aboard.includes(p.id));
  const homeBlocker = home ? "It is home." : flyBlocker(g, c.id, { kind: "base", id: c.baseId });
  return (
    <Panel title={d.name}>
      <h3 className="detail-title">{c.name}</h3>
      <div className="kv">
        <span>{st.label}</span>
        <span className="td-dim">{st.note}</span>
      </div>
      <div className="kv">
        <span>Hangar</span>
        <span>{base?.name ?? "—"}</span>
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
      <LoadBar items={aboardItems(g, c)} capacity={capacityOf(c.kind)} />
      {stuck && (
        <p className="small bad">
          Not enough fuel to reach any of our bases or stations from {placeName(g, c)}.
        </p>
      )}
      {m && (
        <ActionButton
          icon="status-field"
          label="Show the team"
          tip={[m.title]}
          onClick={() => focusOn({ kind: "mission", id: m.id })}
        />
      )}
      <h4 className="section-title">Orders</h4>
      <ActionButton
        primary
        icon={c.kind}
        label="Fly to…"
        tip={[
          "Then click a destination on the globe:",
          "a lead or a site, for the team aboard to go in",
          "a base: it lands, refuels, unloads and stays there",
          "a refuelling station, to wait forward",
        ]}
        onClick={() => startOrder(c.id)}
      />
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
            `Someone remembers the plane: secrecy −${LOCAL_REFUEL.secrecy}.`,
          ]}
          onClick={() => command((s) => refuelLocally(s, c.id), `${c.name} refuelled.`)}
        />
      )}
      {!home && crew.length > 0 && (
        <>
          <h4 className="section-title">
            Aboard <span className="tab-count">{crew.length}</span>
          </h4>
          {crew.map((p) => (
            <div key={p.id} className={`kv${p.hp < p.vitality ? " warn" : ""}`}>
              <span>{agentName(p)}</span>
              <span>
                {Math.round(p.hp)}/{p.vitality}
                {p.hp < p.vitality ? (c.surgery ? ", healing" : ", wounded") : ""}
              </span>
            </div>
          ))}
          {!c.surgery && crew.some((p) => p.hp < p.vitality) && (
            <p className="small dim">
              The wounded heal only at home, or aboard a jet with a surgical module.
            </p>
          )}
          {base && (
            <ActionButton
              icon="armoury"
              label="Kit from the hold"
              tip={["Reload and change kit from the crates aboard."]}
              onClick={() => openBase(base.id, "armoury", crew[0]!.id)}
            />
          )}
        </>
      )}
      {home && base && (
        <>
          <h4 className="section-title">Aboard</h4>
          <LoadPanel key={c.id} base={base} aircraft={c} />
          <ActionButton
            icon="bases"
            label="Open in the hangar"
            onClick={() => openBase(base.id, "hangars", c.id)}
          />
        </>
      )}
    </Panel>
  );
}
