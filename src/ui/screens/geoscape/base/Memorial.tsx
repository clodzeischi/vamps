// The memorial (Personnel, Memorial): everyone the Order has lost, every base:
// operatives with their rank and record, and the lay staff who died with a
// base or were lost when it fell. The Order's, not one base's.
import { STAFF } from "../../../../data/installations";
import { RANKS, rankName } from "../../../../data/ranks";
import { agentName, type Fallen } from "../../../../sim/core/state";
import { formatDate } from "../../../../sim/core/time";
import { Emblem } from "../../../components/Emblem";
import { useGame } from "../../../store";

/** How they were lost, and where. */
function fate(f: Fallen): string {
  if (f.how === "missing") return `Missing, ${f.where}`;
  if (f.how === "lost") return `Lost with ${f.where}`;
  return (f.role ?? "operator") === "operator"
    ? `Killed in action, ${f.where}`
    : `Killed, ${f.where}`;
}

/** Their title line: an operative's rank, a lay member's work. */
function title(f: Fallen): string {
  const role = f.role ?? "operator";
  if (role !== "operator") return STAFF[role].name;
  const r = f.rank !== undefined ? RANKS[f.rank] : undefined;
  return r ? rankName(r, f.female) : "Operative";
}

function record(f: Fallen): string | undefined {
  if (f.missions === undefined) return undefined;
  const parts = [
    `${f.missions} ${f.missions === 1 ? "mission" : "missions"}`,
    ...(f.kills ? [`${f.kills} ${f.kills === 1 ? "kill" : "kills"}`] : []),
  ];
  return parts.join(" · ");
}

export function Memorial() {
  const g = useGame();
  const fallen = [...g.fallen].sort((a, b) => b.died - a.died);
  const ops = fallen.filter((f) => (f.role ?? "operator") === "operator").length;
  const staff = fallen.length - ops;
  // Grouped by year, the latest first.
  const years = new Map<number, Fallen[]>();
  for (const f of fallen) {
    const y = new Date(f.died).getUTCFullYear();
    (years.get(y) ?? years.set(y, []).get(y)!).push(f);
  }
  return (
    <div className="memorial">
      <header className="memorial-head">
        <Emblem size={132} className="memorial-emblem" />
        <div className="memorial-motto">Requiescant in pace</div>
        <div className="memorial-count">
          {fallen.length === 0
            ? "The wall is bare."
            : [
                ops ? `${ops} ${ops === 1 ? "operative" : "operatives"}` : "",
                staff ? `${staff} of the staff` : "",
              ]
                .filter(Boolean)
                .join(" · ")}
        </div>
      </header>
      {[...years].map(([year, list]) => (
        <section key={year} className="memorial-year">
          <h4 className="memorial-year-title">
            <span>{year}</span>
          </h4>
          <div className="memorial-wall">
            {list.map((f, k) => {
              const role = f.role ?? "operator";
              const line = record(f);
              return (
                <div
                  key={k}
                  className={`plaque${role === "operator" ? "" : " plaque-staff"}`}
                  data-tip={f.joined ? `Joined ${formatDate(f.joined)}` : undefined}
                >
                  <div className="plaque-rank">{title(f)}</div>
                  <div className="plaque-name">{role === "operator" ? agentName(f) : f.name}</div>
                  <div className="plaque-fate">
                    {fate(f)} · {formatDate(f.died)}
                  </div>
                  {line && <div className="plaque-record">{line}</div>}
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
