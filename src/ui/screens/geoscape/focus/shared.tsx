// Pieces the focus panels share: time left, the dispatch button, a mission's phase.
import { timeLeft } from "../../../format";
import { bloodlineById } from "../../../../data/bloodlines";
import { aboardAt, missionCraftName } from "../../../../sim/missions/dispatch";
import { type Mission, missionById } from "../../../../sim/core/state";
import { useGame, useStore } from "../../../store";
import { ActionButton } from "../../../components/ActionButton";

/** "Send an aircraft" to a lead or site, or what the team on it is doing. */
export function DispatchButton({
  target,
  missionId,
}: {
  target: { kind: "lead" | "site"; id: string };
  missionId: string | null;
  inReach?: boolean;
}) {
  const g = useGame();
  const openDispatch = useStore((s) => s.openDispatch);
  const focusOn = useStore((s) => s.focusOn);
  const m = missionId ? missionById(g, missionId) : null;
  const send = (
    <ActionButton
      primary={!m}
      icon="jet"
      blocker={g.aircraft.length ? null : "We have no aircraft."}
      label={
        m
          ? "Send another aircraft"
          : target.kind === "site"
            ? target.id.startsWith("lair-")
              ? "Plan the assault"
              : "Plan a strike"
            : "Send a team"
      }
      tip={[
        m
          ? "It lands beside the team; begin the mission when you choose."
          : "Choose the aircraft and who's aboard.",
      ]}
      onClick={() => openDispatch(target)}
    />
  );
  if (!m) return send;
  return (
    <>
      <ActionButton
        icon="status-field"
        label={`Team ${phaseWord(g, m)}`}
        tip={[`${missionCraftName(g, m)}, ${aboardAt(g, m).length} aboard`]}
        onClick={() => focusOn({ kind: "mission", id: m.id })}
      />
      {!m.option && !m.battle && !m.haul && send}
    </>
  );
}

export function phaseWord(g: { time: number }, m: Mission) {
  return m.option
    ? `at work, ${timeLeft(m.workUntil - g.time)} left`
    : m.battle
      ? "in contact"
      : m.haul
        ? "loading the haul"
        : m.waiting
          ? "on the ground, holding"
          : "on the ground, waiting for orders";
}

export const bloodline = (id: string) => bloodlineById(id);
