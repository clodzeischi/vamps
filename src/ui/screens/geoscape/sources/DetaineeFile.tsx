// A detainee's file (Intelligence, Sources; docs/design/covert.md, "Detainees"): who they are and
// where they were taken, what they can still give, the sessions sat with them; the interrogators
// chosen at the foot, and what comes next: break, turn, send back, release or destroy.
import { useState } from "react";
import { bloodlineById } from "../../../../data/bloodlines";
import { regionById } from "../../../../data/regions";
import {
  executeBlocker,
  executeCaptive,
  releaseBlocker,
  releaseCaptive,
} from "../../../../sim/base/research";
import type { Captive, GameState, Installation } from "../../../../sim/core/state";
import { formatDate } from "../../../../sim/core/time";
import {
  flipThreshold,
  interrogationBlocker,
  interrogationOf,
  interrogatorScore,
  interrogators,
  MAX_INTERROGATORS,
  nextPurpose,
  releaseToHouse,
  releaseToHouseBlocker,
  sessionChance,
  sessionHours,
  stageOf,
  startInterrogation,
  stopInterrogation,
} from "../../../../sim/intel/interrogation";
import { findNetSite } from "../../../../sim/intel/networks";
import { ActionButton } from "../../../components/ActionButton";
import { timeLeft } from "../../../format";
import { agentName } from "../../../status";
import { useGame, useStore } from "../../../store";
import { Para, SectionFile } from "./file";
import { DevicesPara } from "./DomexFile";
import { materials, ownerOf } from "../../../../sim/intel/exploit";

const STAGE_WORDS = { held: "Held", broken: "Broken", flipped: "Turned" } as const;

const house = (c: Captive) => bloodlineById(c.bloodline)?.name ?? "an unknown house";

/** "Thrall, Milan": how the list names a detainee. */
export const detaineeName = (c: Captive) =>
  `${c.kind === "vampire" ? "Vampire" : "Thrall"}, ${c.city}`;

/** What the detainee knows: by where it was taken. */
function knows(g: GameState, c: Captive): string {
  const site = findNetSite(g, c.siteId)?.site;
  if (c.kind === "vampire" && site?.kind === "den")
    return "Taken at a den. Whoever runs a den answers to the elder: it will know where the elder sleeps.";
  if (site?.kind === "den")
    return "Taken at a den. It will know the den's people, and who carries the blood and money up the line.";
  if (site?.kind === "nest") return "Taken at a nest. It will know the den the nest answers to.";
  return "Where it was taken tells us little. It will know names, and some of the house's habits.";
}

export function DetaineeFile({ c, base }: { c: Captive; base: Installation }) {
  const g = useGame();
  const command = useStore((s) => s.command);
  const [picked, setPicked] = useState<string[]>([]);
  const stage = stageOf(c);
  const vampire = c.kind === "vampire";
  const job = interrogationOf(g, c.id);
  const free = interrogators(g, c.id);
  const team = picked.filter((id) => free.some((a) => a.id === id));
  const teamAgents = team.map((id) => free.find((a) => a.id === id)!);
  const purpose = nextPurpose(c);
  const chance = purpose && teamAgents.length ? sessionChance(g, c, teamAgents, purpose) : 0;
  const hours = sessionHours(teamAgents);
  const region = regionById(c.regionId ?? "")?.name;
  // His phones and laptops, if they came out of the den too (DOMEX is attributed to its owner).
  const devices = materials(g).filter((m) => ownerOf(g, m)?.id === c.id);
  const toggle = (id: string) =>
    setPicked((p) =>
      p.includes(id) ? p.filter((x) => x !== id) : [...p, id].slice(-MAX_INTERROGATORS),
    );

  let n = 0;
  return (
    <SectionFile
      level="opv"
      title={`Detainee file: ${detaineeName(c)}`}
      meta={
        <>
          <span>File DT-{c.id.replace(/\D/g, "").padStart(5, "0")}</span>
          <span>Taken {formatDate(c.takenAt)}</span>
          <span
            className={`dossier-status ${stage === "flipped" ? "agent" : stage === "broken" ? "contact" : "bad"}`}
          >
            {STAGE_WORDS[stage]}
          </span>
        </>
      }
      actions={
        job ? (
          <>
            <ActionButton
              primary
              icon={vampire ? "interrogate-vampire" : "interrogate-thrall"}
              label={`${job.purpose === "flip" ? "Turning" : "Interrogation"}: ${timeLeft(job.doneAt - g.time)} left`}
              tip={[
                job.agentIds
                  .map((id) => agentName(g.agents.find((a) => a.id === id)!))
                  .join(" and "),
              ]}
              onClick={() => {}}
            />
            <ActionButton
              icon="close"
              label="Call it off"
              tip={["The session ends; nothing comes of it."]}
              onClick={() => command((s) => stopInterrogation(s, job.id))}
            />
          </>
        ) : (
          <>
            {!job && purpose && (
              <div className="interrogators">
                <h4 className="report-sec">Interrogators at {base.name}</h4>
                {!free.length && <p className="dossier-unknown">Nobody is free there.</p>}
                <div className="chips">
                  {free.map((a) => (
                    <button
                      key={a.id}
                      className={`chip${team.includes(a.id) ? " on" : ""}${purpose === "flip" && interrogatorScore(a) > flipThreshold(g) ? " strong" : ""}`}
                      aria-pressed={team.includes(a.id)}
                      onClick={() => toggle(a.id)}
                      data-tip={`Tradecraft ${a.aptitudes.tradecraft} + Insight ${a.aptitudes.insight}`}
                    >
                      {agentName(a)} <span className="chip-num">{interrogatorScore(a)}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {stage === "flipped" ? (
              <ActionButton
                primary
                icon="turn"
                label="Send back to its house"
                blocker={releaseToHouseBlocker(g, c.id)}
                tip={[
                  "It goes home as ours: our source agent inside the house, at half the fee.",
                  "It shows us the next step up the line: a nest's thrall, its den; a den's, the elder.",
                ]}
                onClick={() => command((s) => releaseToHouse(s, c.id))}
              />
            ) : (
              purpose && (
                <ActionButton
                  primary
                  icon={
                    purpose === "flip"
                      ? "turn"
                      : vampire
                        ? "interrogate-vampire"
                        : "interrogate-thrall"
                  }
                  label={purpose === "flip" ? "Turn it" : "Interrogate"}
                  blocker={interrogationBlocker(g, c.id, team)}
                  tip={[
                    teamAgents.length ? `About ${Math.round(chance * 100)}%, ${hours} hours` : null,
                    purpose === "flip"
                      ? `Takes an interrogator above ${flipThreshold(g)} (Tradecraft and Insight together).`
                      : "Tradecraft and Insight. A second interrogator shortens the session and helps a little.",
                  ]}
                  onClick={() => command((s) => startInterrogation(s, c.id, team))}
                />
              )
            )}
            {vampire ? (
              <ActionButton
                icon="destroy"
                label="Destroy"
                blocker={executeBlocker(g, c.id)}
                tip={["Fire and sunlight. A tissue sample is taken first, for the laboratories."]}
                onClick={() => command((s) => executeCaptive(s, c.id), "The vampire is destroyed.")}
              />
            ) : (
              <ActionButton
                icon="release"
                label="Release"
                blocker={releaseBlocker(g, c.id)}
                tip={["Hand them to a convent hospital and free the cell."]}
                onClick={() =>
                  command(
                    (s) => releaseCaptive(s, c.id),
                    "The thrall is released into the Church's care.",
                  )
                }
              />
            )}
          </>
        )
      }
    >
      <Para n={++n} head="Identity">
        {vampire
          ? `A vampire of ${house(c)}.`
          : `A thrall of ${house(c)}: human, bound by the blood.`}{" "}
        Taken in {c.city}
        {region ? ` (${region})` : ""}, {formatDate(c.takenAt)}; held at {base.name}.
      </Para>
      <Para n={++n} head="Access">
        {knows(g, c)}
      </Para>
      <Para n={++n} head="Interrogation">
        {c.sessions
          ? `${c.sessions} session${c.sessions > 1 ? "s" : ""}. `
          : "Not yet questioned. "}
        {stage === "held"
          ? "It has not broken."
          : stage === "broken"
            ? "Broken: it has told us what it knows."
            : "Turned: it has agreed to go back to its house as ours."}
      </Para>
      {devices.map((m) => (
        <DevicesPara key={m.id} n={++n} m={m} />
      ))}
      <Para n={++n} head="Assessment">
        {stage === "held"
          ? vampire
            ? "It will resist. Send the strongest interrogators we have."
            : "Frightened, and in withdrawal. It can be reached."
          : vampire
            ? "Nothing more to learn. A vampire is never turned; it should be destroyed."
            : stage === "broken"
              ? `It could be turned and sent back, by an interrogator above ${flipThreshold(g)} (Tradecraft and Insight together). Otherwise, released.`
              : "Ready to go home. Sent back, it will show us the next step up the line."}
      </Para>
    </SectionFile>
  );
}
