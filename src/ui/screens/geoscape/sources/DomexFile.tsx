// DOMEX (Intelligence, Sources; docs/design/intelligence.md, Climbing): a den's phones and laptops,
// attributed to their owner, the den's lieutenant. Held with him, they're in his detainee file; else
// in a subject's file of their own. An operator at the base where they're held takes them on.
import { useState } from "react";
import { bloodlineById } from "../../../../data/bloodlines";
import { formatDate } from "../../../../sim/core/time";
import {
  exploitBlocker,
  exploitHours,
  exploitOn,
  exploitOperators,
  spentWhy,
  startExploit,
  stopExploit,
  subjectName,
  type Material,
} from "../../../../sim/intel/exploit";
import { agentById, agentName } from "../../../../sim/core/state";
import { ActionButton } from "../../../components/ActionButton";
import { timeLeft } from "../../../format";
import { useGame, useStore } from "../../../store";
import { Para, SectionFile } from "./file";

/** Where the work on them stands, in a few words. */
export function domexStatus(g: ReturnType<typeof useGame>, m: Material): string {
  const job = exploitOn(g, m.id);
  if (job) return `being exploited, ${timeLeft(job.doneAt - g.time)} left`;
  return spentWhy(g, m) ? "nothing more to learn" : "not yet exploited";
}

/** The operator to put on them, and the DOMEX or Stop button. */
export function DomexControls({ m }: { m: Material }) {
  const g = useGame();
  const command = useStore((s) => s.command);
  const job = exploitOn(g, m.id);
  const spent = spentWhy(g, m);
  const ops = exploitOperators(g, m);
  const [pick, setPick] = useState<string>("");
  const op = ops.find((a) => a.id === pick) ?? ops[0];
  if (job) {
    const who = agentById(g, job.agentId);
    return (
      <span className="take-job">
        <span className="td-dim">
          {who ? agentName(who) : "Someone"}, {timeLeft(job.doneAt - g.time)} left
        </span>
        <ActionButton
          mini
          label="Stop"
          tip={["They stop. What they have done so far is lost."]}
          onClick={() => command((s) => stopExploit(s, job.id))}
        />
      </span>
    );
  }
  if (spent) return <span className="td-dim take-spent">{spent}</span>;
  return (
    <span className="take-job">
      <select
        className="lead-select"
        value={op?.id ?? ""}
        disabled={!ops.length}
        onChange={(e) => setPick(e.target.value)}
      >
        {!ops.length && <option value="">Nobody free at {m.base.name}</option>}
        {ops.map((a) => (
          <option key={a.id} value={a.id}>
            {`${agentName(a)} (${exploitHours(a, m.kind)} h)`}
          </option>
        ))}
      </select>
      <ActionButton
        mini
        primary
        icon="domex"
        label="DOMEX"
        tip={[
          "Hours of document and media exploitation: cracking the locks, reading the messages, mapping who called whom. Tradecraft.",
          "What comes out is what this den knew of the lair. The devices are used up.",
        ]}
        blocker={op ? exploitBlocker(g, m.id, op.id) : `Nobody is free at ${m.base.name}.`}
        onClick={() => op && command((s) => startExploit(s, m.id, op.id))}
      />
    </span>
  );
}

/** The paragraph on a person's seized devices (in their file, a detainee's or a subject's). */
export function DevicesPara({ n, m }: { n: number; m: Material }) {
  const g = useGame();
  return (
    <Para n={n} head="Devices">
      Phones and laptops seized at the den in {m.city}, {formatDate(devicesTaken(g, m))}; held at{" "}
      {m.base.name}. {domexStatus(g, m)[0]!.toUpperCase() + domexStatus(g, m).slice(1)}.
      <span className="dossier-actions-inline">
        <DomexControls m={m} />
      </span>
    </Para>
  );
}

const devicesTaken = (g: ReturnType<typeof useGame>, m: Material) =>
  m.base.devices?.find((d) => d.id === m.id)?.takenAt ?? g.time;

/** A subject's file: the den lieutenant whose devices we hold, but not him. */
export function SubjectFile({ m }: { m: Material }) {
  const g = useGame();
  const house = bloodlineById(m.bloodline)?.name ?? "an unknown house";
  const job = exploitOn(g, m.id);
  let n = 0;
  return (
    <SectionFile
      level="opv"
      title={`Subject file: ${subjectName(m)}`}
      meta={
        <>
          <span>File SU-{m.id.replace(/\D/g, "").padStart(5, "0")}</span>
          <span>Seized {formatDate(devicesTaken(g, m))}</span>
          <span className={`dossier-status ${job ? "contact" : "bad"}`}>
            {job ? "Exploiting" : "At large"}
          </span>
        </>
      }
    >
      <Para n={++n} head="Identity">
        The vampire who ran the den of {house} in {m.city}. Not in our hands: we have only what he
        carried.
      </Para>
      <Para n={++n} head="Access">
        Whoever runs a den answers to the elder. His phones may show who he called, and where the
        elder sleeps.
      </Para>
      <DevicesPara n={++n} m={m} />
    </SectionFile>
  );
}
