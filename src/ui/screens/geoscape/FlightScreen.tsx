// Flying one of our aircraft somewhere (Phoenix Point style): which aircraft,
// who is aboard (chosen at its base), and what the flight takes: time, fuel,
// money, and whether it gets there before the lead goes cold.
import { useState } from "react";
import { AIRCRAFT, reachOf } from "../../../data/aircraft";
import { NEVER } from "../../../sim/intel/networks";
import { regionById } from "../../../data/regions";
import { LEAD_KIND_NAMES } from "../../../sim/intel/operations";
import { capacityOf, LOAD, cargoLoad } from "../../../sim/base/transfers";
import { teamPosture, targetInfo } from "../../../sim/missions/dispatch";
import {
  destInfo,
  flightPlan,
  missionAt,
  placeName,
  sendBlocker,
  type Dest,
} from "../../../sim/missions/flight";
import {
  isWounded,
  type Agent,
  type Aircraft,
  type GameState,
  isCraftDeployed,
  isDeployed,
  craftById,
  siteById,
} from "../../../sim/core/state";
import { formatClock, formatDate } from "../../../sim/core/time";
import { SIGHT, VAMPIRE_SIGHT } from "../../../tactical/rules";
import { Panel } from "../../components/Panel";
import { money, timeLeft } from "../../format";
import { useGame, useStore } from "../../store";
import { agentName } from "../../status";
import { lightAt, PostureSummary, TeamPicker, TeamSkills } from "./TeamParts";

const isTarget = (to: Dest): to is { kind: "lead" | "site"; id: string } =>
  to.kind === "lead" || to.kind === "site";

/** Aircraft that could take the order: not at work on the ground. */
const candidates = (g: GameState) =>
  g.aircraft.filter((a) => {
    const m = missionAt(g, a);
    return !m || !(m.option || m.battle || m.haul);
  });

/** The aircraft to offer first: with a team aboard and on time, nearest first. */
function bestCraft(g: GameState, to: Dest): string | null {
  const scored = candidates(g)
    .map((a) => ({ a, p: flightPlan(g, a.id, to) }))
    .filter((x) => x.p)
    .sort(
      (x, y) =>
        Number(x.p!.lateBy > 0) - Number(y.p!.lateBy > 0) ||
        Number(!x.a.aboard.length && isCraftDeployed(g, x.a)) -
          Number(!y.a.aboard.length && isCraftDeployed(g, y.a)) ||
        x.p!.arriveAt - y.p!.arriveAt,
    );
  return scored[0]?.a.id ?? candidates(g)[0]?.id ?? null;
}

const rank = (a: Agent) =>
  a.aptitudes.combat + a.aptitudes.tradecraft + a.aptitudes.insight + a.aptitudes.faith;

/** Who boards: those aboard already, else a sensible team from the base (quiet for leads, heavy for
 *  strikes, everyone for a lair). */
function defaultCrew(g: GameState, a: Aircraft | undefined, to: Dest): string[] {
  if (!a) return [];
  if (a.aboard.length || isCraftDeployed(g, a) || !isTarget(to)) return a.aboard;
  const info = targetInfo(g, to);
  const strike = to.kind === "site" || info?.leadKind === "rescue" || info?.leadKind === "feeding";
  const lair = to.kind === "site" && siteById(g, to.id)?.kind === "lair";
  const room = capacityOf(a.kind) - cargoLoad(a.cargo);
  return g.agents
    .filter((x) => x.baseId === a.baseId && !isDeployed(g, x) && !isWounded(g, x))
    .sort((x, y) => (strike ? y.aptitudes.combat - x.aptitudes.combat : rank(y) - rank(x)))
    .slice(0, Math.min(room, lair ? room : strike ? 5 : 2))
    .map((x) => x.id);
}

const flightTime = (hours: number) =>
  hours < 1 ? `${Math.round(hours * 60)} min` : `${hours.toFixed(1)} h`;

export function FlightScreen() {
  const g = useGame();
  const to = useStore((s) => s.dispatch)!;
  const close = useStore((s) => s.closeDispatch);
  const sendAircraft = useStore((s) => s.sendAircraft);
  const [craftId, setCraftId] = useState(
    () => useStore.getState().dispatchCraft ?? bestCraft(g, to) ?? "",
  );
  const [crew, setCrew] = useState(() => defaultCrew(g, craftById(g, craftId), to));
  const info = destInfo(g, to);
  if (!info) return <GoneCold close={close} />;
  const a = craftById(g, craftId);
  const home = !!a && !isCraftDeployed(g, a);
  const plan = a ? flightPlan(g, a.id, to) : null;
  const blocker = a ? sendBlocker(g, a.id, to, crew) : "Choose an aircraft.";
  const t = isTarget(to) ? targetInfo(g, to) : null;
  const expiresAt = t?.expiresAt ?? NEVER;
  const heading = isTarget(to)
    ? to.kind === "site"
      ? "Strike"
      : LEAD_KIND_NAMES[t?.leadKind === "double" ? "source" : t!.leadKind!]
    : to.kind === "base"
      ? "Transfer"
      : to.kind === "fuel"
        ? "Forward stop"
        : "Reposition";
  const choose = (id: string) => {
    setCraftId(id);
    setCrew(defaultCrew(g, craftById(g, id), to));
  };
  // At its base the crew is chosen here; away, it is whoever is aboard.
  const people = a
    ? home
      ? g.agents.filter((x) => x.baseId === a.baseId)
      : g.agents.filter((x) => a.aboard.includes(x.id))
    : [];
  const team = g.agents.filter((x) => crew.includes(x.id));
  const room = a ? capacityOf(a.kind) - cargoLoad(a.cargo) : 0;
  const staffAboard = a ? a.aboard.filter((id) => !g.agents.some((x) => x.id === id)).length : 0;
  const toggle = (id: string) =>
    setCrew((p) =>
      p.includes(id)
        ? p.filter((x) => x !== id)
        : p.length + staffAboard >= room / LOAD.person
          ? p
          : [...p, id],
    );
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <Panel title={`Fly to · ${heading}`} className="modal dispatch-screen">
        <div className="base-head">
          <h3 className="event-title">{info.name}</h3>
          <span className="td-dim">
            {regionById(info.regionId)?.name}
            {expiresAt < NEVER ? ` · goes cold in ${timeLeft(expiresAt - g.time)}` : ""}
          </span>
        </div>
        <div className="dispatch-grid">
          <div className="dispatch-col">
            <section>
              <h4 className="section-title">Aircraft</h4>
              <div className="choice-col">
                {candidates(g).map((c) => (
                  <CraftChoice
                    key={c.id}
                    c={c}
                    to={to}
                    on={c.id === craftId}
                    choose={() => choose(c.id)}
                  />
                ))}
                {!candidates(g).length && <p className="small dim">No aircraft free.</p>}
              </div>
            </section>
            {plan && <PlanSummary plan={plan} expiresAt={expiresAt} />}
          </div>
          <div className="dispatch-col">
            {isTarget(to) ? (
              <>
                <section>
                  <h4 className="section-title">
                    {home ? "Team" : "Aboard"}{" "}
                    <span className="tab-count">
                      {crew.length} / {Math.floor(room)} seats
                    </span>
                  </h4>
                  {home ? (
                    <TeamPicker agents={people} picked={crew} toggle={toggle} />
                  ) : (
                    <p className="small">
                      {people.map(agentName).join(", ") || "Nobody aboard."}
                      <br />
                      <span className="dim">Only at its base can anyone board.</span>
                    </p>
                  )}
                </section>
                <PostureSummary team={team} kit={teamPosture(g, crew)} />
                <TeamSkills team={team} kit={teamPosture(g, crew)} />
              </>
            ) : (
              <section>
                <h4 className="section-title">Aboard</h4>
                <p className="small">
                  {a?.aboard.length
                    ? `${a.aboard.length} aboard. Load and unload at its base.`
                    : "Empty."}
                </p>
                {to.kind === "base" && (
                  <p className="small dim">
                    It lands, refuels and stays: its hangar is there from then on. Captives, crates
                    and staff get off; operatives stay aboard as its crew.
                  </p>
                )}
                {to.kind === "fuel" && (
                  <p className="small dim">It refuels there and waits for orders.</p>
                )}
                {to.kind === "point" && (
                  <p className="small dim">
                    It lands at a civil airfield there and waits for orders. It refuels only if you
                    pay for it locally.
                  </p>
                )}
              </section>
            )}
          </div>
        </div>
        <div className="modal-row">
          {blocker && <span className="action-blocker grow">{blocker}</span>}
          <button className="action" onClick={close}>
            <span className="action-title">Cancel</span>
          </button>
          <button
            className="action primary"
            disabled={!!blocker}
            onClick={() => a && sendAircraft(a.id, to, isTarget(to) && home ? crew : undefined)}
          >
            <span className="action-title">Fly</span>
          </button>
        </div>
      </Panel>
    </div>
  );
}

/** One aircraft to choose: where it is, and how long, how much fuel and money the flight takes. */
function CraftChoice({
  c,
  to,
  on,
  choose,
}: {
  c: Aircraft;
  to: Dest;
  on: boolean;
  choose: () => void;
}) {
  const g = useGame();
  const plan = flightPlan(g, c.id, to);
  const where = c.flight ? `in the air to ${c.flight.city}` : placeName(g, c);
  const note = !plan
    ? `Out of reach (${Math.round(reachOf(c)).toLocaleString("en-US")} nm a leg)`
    : `${flightTime(plan.route.hours)}, ${plan.via}${plan.lateBy > 0 ? ", too late" : ""}`;
  return (
    <button className={`choice${on ? " on" : ""}`} disabled={!plan} onClick={choose}>
      <span className="choice-title">
        {c.name}{" "}
        <span className="choice-sub">
          {AIRCRAFT[c.kind].name}, {where}, {c.aboard.length} aboard
        </span>
      </span>
      <span className={`choice-meta${plan && plan.lateBy > 0 ? " bad" : ""}`}>{note}</span>
    </button>
  );
}

type Plan = NonNullable<ReturnType<typeof flightPlan>>;

/** The flight: money, when it lands, the fuel left, the light there. */
function PlanSummary({ plan, expiresAt }: { plan: Plan; expiresAt: number }) {
  const late = plan.lateBy > 0;
  return (
    <section className="dispatch-cost">
      <div className="kv" data-tip="Fuel, crew and landing fees, by the nautical mile.">
        <span>Flight</span>
        <span>
          {money(plan.cost)} · {Math.round(plan.route.distance).toLocaleString("en-US")} nm
        </span>
      </div>
      <div className={`kv${late ? " bad" : ""}`}>
        <span>On the ground</span>
        <span>
          {formatDate(plan.arriveAt)} {formatClock(plan.arriveAt)} UTC
          {late
            ? " (too late)"
            : expiresAt < NEVER
              ? ` (${timeLeft(expiresAt - plan.arriveAt)} to spare)`
              : ""}
        </span>
      </div>
      <div
        className={`kv${plan.canReturn ? "" : " bad"}`}
        data-tip="What's in its tanks on landing (full again at our bases and stations)."
      >
        <span>Fuel left</span>
        <span>
          {Math.round(Math.max(0, plan.fuelLeft)).toLocaleString("en-US")} nm
          {plan.canReturn ? "" : ": not enough to reach fuel"}
        </span>
      </div>
      {!plan.canReturn && (
        <p className="small bad">
          Past the inner ring: to fly on from there it must refuel locally (dear, and noticed).
        </p>
      )}
      <div
        className="kv"
        data-tip={`If it comes to a fight on landing. In the dark we see 7 tiles at new moon to 11 at full, ${SIGHT} to anything lit; vampires see ${VAMPIRE_SIGHT}. By day they keep indoors.`}
      >
        <span>Light there</span>
        <span>{lightAt(plan.arriveAt, plan.info.pos.lon)}</span>
      </div>
    </section>
  );
}

function GoneCold({ close }: { close: () => void }) {
  return (
    <div className="modal-backdrop">
      <Panel title="Fly to" className="modal event">
        <p className="prose dim">That place is gone: the lead went cold, or they moved on.</p>
        <div className="modal-row">
          <button className="action primary" onClick={close}>
            <span className="action-title">Close</span>
          </button>
        </div>
      </Panel>
    </div>
  );
}
