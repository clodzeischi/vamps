// A base's Overview: what it has and what it's doing.
import { FACILITIES } from "../../../../data/installations";
import { projectById } from "../../../../data/research";
import { regionById } from "../../../../data/regions";
import {
  agentsAt,
  aircraftAt,
  baseReachNm,
  facilityCount,
  occupantsAt,
  quartersOf,
} from "../../../../sim/people/personnel";
import { FLOOR_NAMES } from "../../../../sim/base/building";
import { topOfQueue, unitsOf } from "../../../../sim/base/engineering";
import { researchBlocked, researchQueue, topOfResearch } from "../../../../sim/base/science";
import { runDays, projectsAt, stalled } from "../../../../sim/base/research";
import { isReady, type Installation } from "../../../../sim/core/state";
import { formatDate } from "../../../../sim/core/time";
import { SupportBar } from "../../../components/SupportBar";
import { agentStatus } from "../../../status";
import { useGame } from "../../../store";
import { timeLeft } from "../../../format";
import { staffLine } from "./shared";

/** The research or engineering projects running at a base, with their progress. */
function ProjectLines({ base, kind }: { base: Installation; kind: "research" | "engineering" }) {
  const g = useGame();
  const eng = kind === "engineering";
  const running = eng ? projectsAt(g, base.id, kind) : researchQueue(g);
  if (!running.length) return <p className="small dim">The queue is empty.</p>;
  const top = eng ? topOfQueue(g, base.id) : topOfResearch(g);
  return (
    <ul className="list">
      {running.map((a, i) => {
        const p = projectById(a.projectId);
        if (!p) return null;
        const left = runDays(g, a);
        const blocked = eng ? null : researchBlocked(g, a);
        const when = blocked
          ? `waiting: ${blocked.replace(/^Needs/, "needs")}`
          : stalled(a)
            ? a.full
              ? "waiting for storage space"
              : "waiting for a free hangar"
            : a.short
              ? "stopped: no money for the materials"
              : Number.isFinite(left)
                ? `${left} day${left === 1 ? "" : "s"}${a !== top ? " (queued)" : " left"}`
                : eng
                  ? "no engineers"
                  : "no scientists";
        return (
          <li key={a.id} className="project-line queued">
            <span className="td-name">
              {i + 1}. {p.name}
              {unitsOf(a) > 1 ? ` ×${unitsOf(a)}` : ""}
            </span>
            <span className="td-dim">{when}</span>
            <span className="progress">
              <span style={{ width: `${Math.round((100 * a.progress) / p.points)}%` }} />
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function Overview({ base }: { base: Installation }) {
  const g = useGame();
  const region = regionById(base.regionId);
  const agents = agentsAt(g, base.id);
  const st = agents.map((a) => agentStatus(g, a));
  const ready = st.filter((x) => x.kind === "ready").length;
  const away = st.filter((x) => x.kind === "field" || x.kind === "covert").length;
  const hurt = st.filter((x) => x.kind === "wounded").length;
  const craft = aircraftAt(g, base.id);
  const cells = facilityCount(base, "containment") * FACILITIES.containment.holds!;
  const pending = base.upgrades ?? [];
  return (
    <>
      <p className="prose dim">
        {base.cell
          ? "A church cell: a few rooms under a parish, holding what's left of the Order's strike teams."
          : "An Operational Base: strike teams and their aircraft, laboratories, workshops and cells. Teams deploy from here, within their aircraft's reach."}
      </p>
      <div className="overview-grid">
        <div>
          <div className="kv">
            <span>Region</span>
            <span>{region?.name}</span>
          </div>
          <div className="kv kv-block">
            <span>Support</span>
            <SupportBar support={g.regions[base.regionId]?.support ?? 0} />
          </div>
          {base.evictionWarned && (
            <div className="kv bad">
              <span>Warning</span>
              <span>the region means to evict us</span>
            </div>
          )}
          <div className="kv">
            <span>Status</span>
            <span>
              {isReady(g, base)
                ? "Operational"
                : `Under construction, ready ${formatDate(base.readyAt)}`}
            </span>
          </div>
          <div className="kv">
            <span>Reach of its aircraft</span>
            <span>{baseReachNm(g, base.id).toLocaleString("en-US")} nm</span>
          </div>
          <div className="kv">
            <span>Beds</span>
            <span>
              {occupantsAt(g, base.id)} of {quartersOf(base)} taken
            </span>
          </div>
        </div>
        <div>
          <div className="kv">
            <span>Operatives</span>
            <span>
              {ready} available · {agents.length} stationed{away ? ` · ${away} away` : ""}
              {hurt ? ` · ${hurt} wounded` : ""}
            </span>
          </div>
          <div className="kv">
            <span>Aircraft</span>
            <span>{craft.map((c) => c.name).join(", ") || "none"}</span>
          </div>
          <div className="kv">
            <span>Scientists</span>
            <span>{staffLine(g, base, "scientist")}</span>
          </div>
          <div className="kv">
            <span>Engineers</span>
            <span>{staffLine(g, base, "engineer")}</span>
          </div>
          <div className="kv">
            <span>Analysts</span>
            <span>{staffLine(g, base, "analyst")}</span>
          </div>
          <div className="kv">
            <span>Captives</span>
            <span>
              {cells ? `${base.captives?.length ?? 0} of ${cells} cells` : "no containment"}
            </span>
          </div>
          <div className="kv">
            <span>Vampire remains</span>
            <span>{base.remains ?? 0}</span>
          </div>
        </div>
      </div>
      <div className="overview-grid">
        <div>
          <h4 className="section-title">Research queue (the Order's)</h4>
          <ProjectLines base={base} kind="research" />
        </div>
        <div>
          <h4 className="section-title">Engineering under way</h4>
          <ProjectLines base={base} kind="engineering" />
        </div>
      </div>
      {pending.length > 0 && (
        <>
          <h4 className="section-title">Construction under way</h4>
          {pending.map((u, i) => (
            <div key={i} className="kv">
              <span>
                {FACILITIES[u.kind].article.replace(/^./, (c) => c.toUpperCase())}
                {u.floor !== undefined ? `, ${FLOOR_NAMES[u.floor]!.toLowerCase()}` : ""}
              </span>
              <span>
                ready {formatDate(u.readyAt)} ({timeLeft(u.readyAt - g.time)})
              </span>
            </div>
          ))}
        </>
      )}
    </>
  );
}
