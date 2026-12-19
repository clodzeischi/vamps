// Personnel: who is at a base (Current), who could join it (Hiring), and the Order's dead (Memorial.tsx).
import { RECRUIT_COST } from "../../../../data/agents";
import { STAFF } from "../../../../data/installations";
import {
  agentsAt,
  facilityCount,
  hireBlocker,
  occupantsAt,
  quartersOf,
  staffOf,
  staffAt,
  staffRoom,
  candidatesOf,
  dismiss,
  hire,
  monthlyPay,
  monthlyPersonnelCost,
} from "../../../../sim/people/personnel";
import { type StaffRole } from "../../../../data/aptitudes";
import {
  type Candidate,
  type Installation,
  isCraftDeployed,
  isDeployed,
} from "../../../../sim/core/state";
import { aptitudeName } from "../../../../sim/people/talent";
import { formatDate } from "../../../../sim/core/time";
import { ActionButton } from "../../../components/ActionButton";
import { money } from "../../../format";
import { agentName, agentStatus } from "../../../status";
import { useGame, useStore, type BaseView } from "../../../store";
import { TransferPanel } from "../../../components/Transfer";
import {
  AptHeader,
  AptPad,
  PayHeader,
  AptCells,
  PayCell,
  RankTag,
  StatusTag,
  staffLine,
} from "./shared";

/** Personnel: who is here (Current), who could join (Hiring), and who was lost (Memorial). */
export function PersonnelTabs({ base, view }: { base: Installation; view: BaseView }) {
  const openBase = useStore((s) => s.openBase);
  return (
    <nav className="tabs">
      <button
        className={`tab${view === "personnel" ? " on" : ""}`}
        onClick={() => openBase(base.id, "personnel")}
      >
        Current
      </button>
      <button
        className={`tab${view === "hiring" ? " on" : ""}`}
        onClick={() => openBase(base.id, "hiring")}
      >
        Hiring
      </button>
      <button
        className={`tab${view === "memorial" ? " on" : ""}`}
        onClick={() => openBase(base.id, "memorial")}
      >
        Memorial
      </button>
    </nav>
  );
}

export function Personnel({ base }: { base: Installation }) {
  const g = useGame();
  const command = useStore((s) => s.command);
  const openKit = useStore((s) => s.openKit);
  const agents = agentsAt(g, base.id);
  const here = [...agents, ...g.staff.filter((p) => p.baseId === base.id)].reduce(
    (t, p) => t + monthlyPay(p),
    0,
  );
  return (
    <div className="split">
      <div className="split-main">
        <p
          className="small dim"
          data-tip={`The Order, every base: ${money(Object.values(monthlyPersonnelCost(g)).reduce((t, n) => t + n, 0))} a month with aircraft and room upkeep`}
        >
          {occupantsAt(g, base.id)} of {quartersOf(base)} beds taken · pay here {money(here)} a
          month
        </p>
        <h4 className="section-title">
          Operatives <span className="tab-count">{agents.length}</span>
        </h4>
        {agents.length === 0 ? (
          <p className="prose dim">No operatives stationed here. Recruit some on the Hiring tab.</p>
        ) : (
          <div className="table people">
            <span className="th">Name</span>
            <AptHeader role="operator" />
            <span className="th">Status</span>
            <PayHeader />
            <span className="th" />
            {agents.map((a) => (
              <div
                key={a.id}
                className="tr"
                onContextMenu={(e) => {
                  e.preventDefault();
                  openKit(a.id);
                }}
              >
                <span className="td-name" data-tip="Right-click: kit">
                  <RankTag a={a} />
                  {agentName(a)}
                </span>
                <AptCells p={a} />
                <StatusTag st={agentStatus(g, a)} />
                <PayCell p={a} />
                <ActionButton
                  mini
                  label="Let go"
                  blocker={isDeployed(g, a) ? `${a.name} is away.` : null}
                  tip={["Released from service; what they carry goes back to the armoury"]}
                  onClick={() =>
                    command((s) => dismiss(s, a.id), `${a.name} released from service.`)
                  }
                />
              </div>
            ))}
          </div>
        )}
        <StaffList base={base} kind="scientist" />
        <StaffList base={base} kind="engineer" />
        <StaffList base={base} kind="analyst" />
        <h4 className="section-title">Send to another base by airline</h4>
        <TransferPanel base={base} />
      </div>
    </div>
  );
}

/** The scientists or engineers at a base, by name. */
function StaffList({ base, kind }: { base: Installation; kind: StaffRole }) {
  const g = useGame();
  const command = useStore((s) => s.command);
  const people = staffOf(g, base.id, kind);
  return (
    <>
      <h4 className="section-title">
        {STAFF[kind].plural}{" "}
        <span className="tab-count">{people.length ? staffLine(g, base, kind) : ""}</span>
      </h4>
      {people.length === 0 ? (
        <p className="small dim">
          {!STAFF[kind].facility || facilityCount(base, STAFF[kind].facility)
            ? `No ${STAFF[kind].plural.toLowerCase()} here. Hire some on the Hiring tab.`
            : `This base has no ${kind === "scientist" ? "laboratory" : "workshop"}: build one in Construction.`}
        </p>
      ) : (
        <div className="table people">
          <div className="tr">
            <span className="th">Name</span>
            <AptHeader role={kind} />
            <AptPad role={kind} head />
            <span className="th" />
            <PayHeader />
            <span className="th" />
          </div>
          {people.map((p) => {
            // Aboard a jet waiting at an airfield (out of a fallen base): theirs, but not here yet.
            const craft = g.aircraft.find((c) => c.aboard.includes(p.id) && isCraftDeployed(g, c));
            return (
              <div key={p.id} className="tr">
                <span className="td-name">{p.name}</span>
                <AptCells p={p} />
                <AptPad role={kind} />
                <span className="td-dim">
                  {p.arriveAt
                    ? `arriving ${formatDate(p.arriveAt)}`
                    : craft
                      ? `aboard ${craft.name}`
                      : `since ${formatDate(p.joinedAt)}`}
                </span>
                <PayCell p={p} />
                <ActionButton
                  mini
                  label="Let go"
                  blocker={p.arriveAt || craft ? "Still in transit." : null}
                  tip={["They leave the Order's service; the hiring fee is lost"]}
                  onClick={() => command((s) => dismiss(s, p.id), `${p.name} leaves.`)}
                />
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

export function Hiring({ base }: { base: Installation }) {
  const g = useGame();
  const command = useStore((s) => s.command);
  const blocker = hireBlocker(g, base.id, "operator");
  const operators = candidatesOf(g, "operator");
  return (
    <>
      <h4 className="section-title">
        Operatives <span className="tab-count">{money(RECRUIT_COST)} to train</span>
      </h4>
      {operators.length === 0 ? (
        <p className="small dim">No candidates left this month.</p>
      ) : (
        <div className="table people">
          <span className="th">Name</span>
          <AptHeader role="operator" />
          <span className="th" />
          <PayHeader />
          <span className="th" />
          {operators.map((c) => (
            <div key={c.id} className="tr">
              <span className="td-name">{agentName(c)}</span>
              <AptCells p={c} />
              <Spotted c={c} />
              <PayCell p={c} />
              <ActionButton
                mini
                label="Recruit"
                blocker={blocker}
                tip={[`${money(RECRUIT_COST)} to train, then ${money(monthlyPay(c))} a month`]}
                onClick={() =>
                  command(
                    (s) => hire(s, base.id, "operator", c.id),
                    `${c.name} takes vows and joins the Order.`,
                  )
                }
              />
            </div>
          ))}
        </div>
      )}
      <StaffCandidates base={base} kind="scientist" />
      <StaffCandidates base={base} kind="engineer" />
      <StaffCandidates base={base} kind="analyst" />
    </>
  );
}

/** A specialist the section found (sim/people/talent.ts): marked, their file in the tip. */
function Spotted({ c }: { c: Candidate }) {
  if (!c.spotted) return <span />;
  return (
    <span>
      <span
        className="tag tag-good"
        data-tip={`Found by the section: strong in ${aptitudeName(c.role, c.spotted.aptitude)}.\n${c.spotted.background}\nWaits for us until ${formatDate(c.spotted.until)}.`}
      >
        Found
      </span>
    </span>
  );
}

/** Scientists or engineers looking for work: names, origins and aptitudes. */
function StaffCandidates({ base, kind }: { base: Installation; kind: StaffRole }) {
  const g = useGame();
  const command = useStore((s) => s.command);
  const d = STAFF[kind];
  const people = candidatesOf(g, kind);
  const why = hireBlocker(g, base.id, kind);
  return (
    <>
      <h4 className="section-title">
        {d.plural}{" "}
        <span className="tab-count">
          {money(d.hire)} vetting ·{" "}
          {`${staffAt(g, base, kind)} of ${staffRoom(base, kind)} places here`}
        </span>
      </h4>
      {people.length === 0 ? (
        <p className="small dim">Nobody left looking this month.</p>
      ) : (
        <div className="table people">
          <div className="tr">
            <span className="th">Name</span>
            <AptHeader role={kind} />
            <AptPad role={kind} head />
            <span className="th" />
            <PayHeader />
            <span className="th" />
          </div>
          {people.map((p) => (
            <div key={p.id} className="tr">
              <span className="td-name">{p.name}</span>
              <AptCells p={p} />
              <AptPad role={kind} />
              <Spotted c={p} />
              <PayCell p={p} />
              <ActionButton
                mini
                icon="hire"
                label="Hire"
                blocker={why}
                tip={[
                  `${money(d.hire)} for vetting (background checks), then ${money(monthlyPay(p))} a month`,
                ]}
                onClick={() =>
                  command(
                    (s) => hire(s, base.id, kind, p.id),
                    `${p.name} joins as a ${d.name.toLowerCase()}.`,
                  )
                }
              />
            </div>
          ))}
        </div>
      )}
    </>
  );
}
