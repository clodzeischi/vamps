// Smaller parts of the battlescape's screen: the level picker on the right,
// and the result card once the battle is over.
import { levelName, type BattleMap } from "../../../tactical/map/map";
import { devicesOut, hostageFate, hostagesOut, lootShare } from "../../../tactical/campaign";
import { carriedOut, staffOut } from "../../../tactical/defence";
import { PERFECTI_SAMPLE } from "../../../data/equipment";
import type { Battle, BattleResult } from "../../../tactical/battle";

export function LevelPicker({
  map,
  level,
  setLevel,
  upKey,
  downKey,
}: {
  map: BattleMap;
  level: number;
  setLevel: (z: number) => void;
  upKey: string;
  downKey: string;
}) {
  const top = map.levels - 1;
  return (
    <div className="battle-levels panel">
      <button
        className="mini"
        onClick={() => setLevel(Math.min(top, level + 1))}
        disabled={level >= top}
        data-tip={`Show the level above (${upKey}, or the wheel)`}
      >
        ▲
      </button>
      <span className="battle-level">{level === top ? "All levels" : levelName(map, level)}</span>
      <button
        className="mini"
        onClick={() => setLevel(Math.max(0, level - 1))}
        disabled={level <= 0}
        data-tip={`Cut away to the level below (${downKey}, or the wheel)`}
      >
        ▼
      </button>
    </div>
  );
}

const RESULT_TITLE: Record<BattleResult, string> = {
  won: "The site is clean",
  lost: "The team is lost",
  aborted: "Withdrawn",
};

export function ResultCard({
  b,
  doneLabel,
  onDone,
}: {
  b: Battle;
  doneLabel: string;
  onDone: () => void;
}) {
  // Operatives: not a drone (an FPV drone always goes off), not base staff.
  const lost = b.units.filter((u) => u.kind === "agent" && !u.alive).length;
  const killed = b.units.filter((u) => u.side === "enemy" && !u.alive).length;
  const taken = b.units.filter(
    (u) => u.captured || (b.result === "won" && u.sedated && u.alive),
  ).length;
  const phones = devicesOut(b) > 0;
  const hostage = b.units.find((u) => u.kind === "hostage");
  const won = b.result === "won";
  const hostageSafe = hostageFate(b) === "saved";
  const hostages = hostagesOut(b);
  return (
    <div className="battle-result panel">
      <h2>
        {b.result &&
          (b.dud && won
            ? "Searched"
            : b.escape && won
              ? "Escaped"
              : b.defence && won
                ? "Held"
                : b.defence && b.result === "aborted"
                  ? "Out by the roof"
                  : RESULT_TITLE[b.result])}
      </h2>
      {b.dud ? (
        <p className="small">
          Found {(b.evidence ?? []).filter((e) => e.found).length} of {(b.evidence ?? []).length} ·
          seen by {(b.witnesses ?? []).length} · {lost} operative{lost === 1 ? "" : "s"} lost ·{" "}
          {b.turn} turns
        </p>
      ) : (
        <p className="small">
          {killed} enemies destroyed{taken ? ` · ${taken} taken alive` : ""} · {lost} operative
          {lost === 1 ? "" : "s"} lost · {b.turn} turns
        </p>
      )}
      {hostage && (
        <p className="small">
          {hostages.of > 1
            ? `Prisoners out: ${hostages.out} of ${hostages.of}.`
            : hostageSafe
              ? "The prisoner is safe."
              : "We could not save the prisoner."}
        </p>
      )}
      {b.defence && (
        <p className="small">
          Staff out: {staffOut(b).out} of {staffOut(b).of}
          {staffOut(b).dead ? ` · ${staffOut(b).dead} dead` : ""}
          {b.defence.sample &&
            (carriedOut(b, PERFECTI_SAMPLE)
              ? " · The Perfecti Sample got out."
              : " · The staff carried the Perfecti Sample out.")}
        </p>
      )}
      {b.escape && (
        <p className="small">{won ? "The team got out." : "The team didn't get out."}</p>
      )}
      {b.devices && (
        <p className="small">
          {phones
            ? "Their phones and laptops came out with us."
            : "Their phones and laptops were left behind."}
        </p>
      )}
      {b.loot.length > 0 && (
        <p className="small">
          Crates recovered: {Math.round(lootShare(b) * b.loot.length)} of {b.loot.length}
        </p>
      )}
      <button className="mini primary" onClick={onDone}>
        {doneLabel}
      </button>
    </div>
  );
}
