// A team on the ground at a target, in focus.
import { KIT } from "../../../../data/kit";
import { aboardAt, missionCraft } from "../../../../sim/missions/dispatch";
import { missionAgents } from "../../../../sim/missions/common";
import { startMission } from "../../../../sim/missions/arrival";
import { type Mission, agentName, leadById, siteById } from "../../../../sim/core/state";
import { Panel } from "../../../components/Panel";
import { globe } from "../../../globe";
import { useGame, useStore } from "../../../store";
import { ActionButton } from "../../../components/ActionButton";
import { phaseWord } from "./shared";

export function MissionPanel({ m }: { m: Mission }) {
  const g = useGame();
  const focusOn = useStore((s) => s.focusOn);
  const command = useStore((s) => s.command);
  const target = m.target.kind === "lead" ? leadById(g, m.target.id) : siteById(g, m.target.id);
  const team = m.agentIds.length ? missionAgents(g, m) : aboardAt(g, m);
  return (
    <Panel title="Team on the ground">
      <h3 className="lead-title">{m.title}</h3>
      <div className="kv">
        <span>Status</span>
        <span>{phaseWord(g, m)}</span>
      </div>
      {missionCraft(g, m).map((a) => (
        <button
          key={a.id}
          className="kv kv-link"
          onClick={() => focusOn({ kind: "aircraft", id: a.id })}
        >
          <span>Aircraft</span>
          <span>{a.name}</span>
        </button>
      ))}
      {m.agentIds.length > 0 && (
        <div className="kv">
          <span>Kit</span>
          <span>{KIT[m.kit].name}</span>
        </div>
      )}
      <div className="kv kv-block">
        <span>{m.agentIds.length ? "Going in" : "Aboard"}</span>
        <span>{team.map((a) => agentName(a)).join(", ") || "none"}</span>
      </div>
      {m.waiting && (
        <ActionButton
          primary
          icon="status-field"
          label="Begin mission"
          tip={["Choose who goes in, and how."]}
          onClick={() => command((s) => startMission(s, m.id))}
        />
      )}
      {target && (
        <button
          className="action"
          onClick={() => {
            globe()?.flyTo(target.pos, 2.0);
            focusOn({ kind: m.target.kind, id: target.id });
          }}
        >
          <span className="action-title">Show the target</span>
        </button>
      )}
    </Panel>
  );
}
