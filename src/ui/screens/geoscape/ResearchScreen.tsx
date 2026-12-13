// Research, the Order's: laid out like the workshops and the intelligence section (work.tsx).
// On the left what can be started (available, complete), each with
// its days at today's staff and what it leans on; on the right the team, the queue, then the chosen
// project: what it takes and how to start it, over its report (a research proposal, findings
// once done).
// Projects whose prerequisites aren't met are hidden; those whose material (a sample, a captive)
// or room no base holds are listed greyed out, with what they need.
import {
  PORTION_MARKS,
  STUDY_ROOM_WORDS,
  projectById,
  PROJECTS,
  type ProjectDef,
} from "../../../data/research";
import {
  allCaptives,
  cancelProject,
  needMetSomewhere,
  needWords,
  projectsAt,
  queueResearch,
  researchBlocker,
  researched,
  visibleProjects,
} from "../../../sim/base/research";
import { newTopicDays, researchQueue, researchTeam } from "../../../sim/base/science";
import { requirementOf } from "../../../sim/people/aptitudes";
import { staffAtWork } from "../../../sim/people/personnel";
import { placeProject } from "../../../sim/base/engineering";
import { type GameState, installationById } from "../../../sim/core/state";
import { useVisit } from "../../visit";
import { archiveKeyOf } from "../../../sim/campaign/archive";
import { Para, SectionFile } from "./sources/file";
import { ActionButton } from "../../components/ActionButton";
import { Icon } from "../../components/Icon";
import { tipLines } from "../../components/Tooltip";
import { useGame, useStore } from "../../store";
import {
  eta,
  iconOf,
  JobSkills,
  opens,
  QueueRow,
  readyBases,
  runEta,
  soloDays,
  TeamStrip,
  totalOf,
  useQueueDrag,
  WorkQueue,
} from "./work";

const short = (name: string) => name.replace(/^Base /, "");
const scientistScore = (g: GameState) => totalOf(staffAtWork(g, "scientist"));

// ---------------------------------------------------------------------------
// What can be started
// ---------------------------------------------------------------------------

function ListItem({
  p,
  selected,
  done,
  days,
  note,
  off,
  show,
}: {
  p: ProjectDef;
  selected: boolean;
  done?: boolean;
  days?: { text: string; tip: string };
  note?: string;
  /** Why it can't be started yet (greyed out). */
  off?: string;
  show: (id: string) => void;
}) {
  const g = useGame();
  return (
    <li>
      <button
        className={`rlist-row${selected ? " on" : ""}${done ? " done" : ""}${off ? " off" : ""}`}
        data-tip={off}
        onClick={() => show(p.id)}
      >
        <Icon name={iconOf(p)} size={22} />
        <span className="rlist-body">
          <span className="rlist-line">
            <span className="rlist-name">{p.name}</span>
            {days && (
              <span className="rlist-eta" data-tip={days.tip}>
                {days.text}
              </span>
            )}
            {done && <Icon name="done" size={14} className="rlist-done" />}
          </span>
          {!done && (
            <span className="rlist-note">
              <JobSkills req={requirementOf(p)} score={scientistScore(g)} />
              {note && <span> · {note}</span>}
            </span>
          )}
        </span>
      </button>
    </li>
  );
}

function Catalogue({ selected, show }: { selected: string | null; show: (id: string) => void }) {
  const g = useGame();
  const visible = visibleProjects(g, "research");
  const queued = new Set(researchQueue(g).map((a) => a.projectId));
  const open = visible.filter((p) => p.repeatable || !queued.has(p.id));
  const plain = open.filter((p) => needMetSomewhere(g, p));
  const waiting = open.filter((p) => !needMetSomewhere(g, p));
  const done = PROJECTS.filter((p) => p.kind === "research" && researched(g, p.id));
  return (
    <nav className="rlist">
      <h4 className="section-title">
        Available <span className="tab-count">{plain.length}</span>
      </h4>
      {plain.length === 0 ? (
        <p className="small dim">Nothing new to start. More opens up as research goes on.</p>
      ) : (
        <ul className="list">
          {plain.map((p) => {
            const days = soloDays(g, p);
            return (
              <ListItem
                key={p.id}
                p={p}
                show={show}
                selected={selected === p.id}
                days={{
                  text: Number.isFinite(days) ? eta(days) : "no staff",
                  tip: "At today's scientists, if it had them all",
                }}
                note={p.repeatable ? "repeatable" : undefined}
              />
            );
          })}
        </ul>
      )}
      {waiting.length > 0 && (
        <>
          <h4 className="section-title">
            Not yet possible <span className="tab-count">{waiting.length}</span>
          </h4>
          <ul className="list">
            {waiting.map((p) => (
              <ListItem
                key={p.id}
                p={p}
                show={show}
                selected={selected === p.id}
                off={p.needs ? needWords(p.needs) : "Not yet possible"}
              />
            ))}
          </ul>
        </>
      )}
      {done.length > 0 && (
        <>
          <h4 className="section-title">
            Complete <span className="tab-count">{done.length}</span>
          </h4>
          <ul className="list">
            {done.map((p) => (
              <ListItem key={p.id} p={p} show={show} selected={selected === p.id} done />
            ))}
          </ul>
        </>
      )}
    </nav>
  );
}

// ---------------------------------------------------------------------------
// The queue
// ---------------------------------------------------------------------------

function Queue({ selected, show }: { selected: string | null; show: (id: string) => void }) {
  const g = useGame();
  const command = useStore((s) => s.command);
  const queue = researchQueue(g);
  const drag = useQueueDrag(
    queue.map((a) => a.id),
    (id, to) => command((s) => placeProject(s, id, to)),
  );
  const score = scientistScore(g);
  return (
    <WorkQueue
      count={queue.length}
      tip="All the scientists work the top topic they can; drag to reprioritise"
      empty="Nothing queued. Choose a project on the left and queue it."
    >
      {queue.map((a, i) => {
        const p = projectById(a.projectId)!;
        const held = a.captiveId ? installationById(g, a.baseId) : undefined;
        return (
          <QueueRow
            key={a.id}
            n={i + 1}
            icon={iconOf(p)}
            name={p.name}
            note={held ? `held at ${short(held.name)}` : undefined}
            skills={<JobSkills req={requirementOf(p)} score={score} />}
            eta={runEta(g, a, p)}
            progress={a.progress / p.points}
            selected={selected === p.id}
            onSelect={() => show(p.id)}
            remove={{
              label: "Abandon",
              tip: "Abandon it: progress is lost",
              onClick: () => command((s) => cancelProject(s, a.id), `${p.name} abandoned.`),
            }}
            drag={drag(a.id, i)}
          />
        );
      })}
    </WorkQueue>
  );
}

// ---------------------------------------------------------------------------
// The chosen project
// ---------------------------------------------------------------------------

/** What the project takes, and how to start it: above its report, so the choice is made at a glance. */
function Summary({ p, isDone }: { p: ProjectDef; isDone: boolean }) {
  const g = useGame();
  const command = useStore((s) => s.command);
  const runs = researchQueue(g).filter((a) => a.projectId === p.id);
  const team = researchTeam(g, p);
  const captiveTopic = p.needs === "thrall-captive" || p.needs === "vampire-captive";
  const canStart = !isDone && (p.repeatable || runs.length === 0);
  const queue = researchQueue(g);
  return (
    <div className="work-summary">
      <JobSkills req={requirementOf(p)} score={scientistScore(g)} />
      <span className="work-summary-time">
        {isDone ? (
          <span className="tone-good-text">Complete</span>
        ) : runs.length ? (
          runs
            .map(
              (a) =>
                `${queue.indexOf(a) + 1} of ${queue.length} in the queue · ${runEta(g, a, p).text}`,
            )
            .join("; ")
        ) : (
          <span
            data-tip={`${team.scientists} scientist${team.scientists === 1 ? "" : "s"} at ${team.rate.toFixed(1)} points a day on it`}
          >
            {Number.isFinite(newTopicDays(g, p))
              ? `${eta(newTopicDays(g, p))}, after the topics ahead`
              : "no scientists"}
          </span>
        )}
      </span>
      {canStart && (
        <span className="work-summary-actions">
          {!captiveTopic ? (
            <ActionButton
              primary
              icon="start"
              label="Queue"
              blocker={researchBlocker(g, p.id)}
              tip={[
                `${team.scientists} scientists at ${team.rate.toFixed(1)} points a day on it: done in ${eta(newTopicDays(g, p))}, after the topics ahead`,
                "Scientists strong in the disciplines it needs work it faster",
              ]}
              onClick={() =>
                command((s) => queueResearch(s, p.id), `${p.name} goes into the research queue.`)
              }
            />
          ) : (
            readyBases(g).map((b) => (
              <ActionButton
                key={b.id}
                primary
                icon="start"
                label={`Queue: one at ${short(b.name)}`}
                blocker={researchBlocker(g, p.id, b.id)}
                tip={[
                  "Into the research queue: the captive held there, longest first",
                  "Needs a laboratory and a scientist there",
                ]}
                onClick={() =>
                  command(
                    (s) => queueResearch(s, p.id, b.id),
                    `${p.name} goes into the research queue.`,
                  )
                }
              />
            ))
          )}
        </span>
      )}
    </div>
  );
}

/** The report: a research proposal, or once done its findings, as the section's file. */
function Report({
  p,
  isDone,
  show,
}: {
  p: ProjectDef;
  isDone: boolean;
  show: (id: string) => void;
}) {
  const g = useGame();
  const serial = `RP-${String(PROJECTS.filter((x) => x.kind === "research").indexOf(p) + 1).padStart(3, "0")}`;
  const next = isDone ? opens(p) : [];
  const visibleIds = new Set(visibleProjects(g, "research").map((x) => x.id));
  const level = p.classification ?? "restricted";
  const pm = PORTION_MARKS[level];
  const openArchive = useStore((s) => s.openArchive);
  const archived = archiveKeyOf(p.id);
  let k = 0;
  return (
    <SectionFile
      level={level}
      className="research-file"
      actions={
        isDone && archived ? (
          <ActionButton
            icon="archives"
            label="Read in the Archive"
            tip={["The full record behind these findings"]}
            onClick={() => openArchive(archived)}
          />
        ) : undefined
      }
      org="Ordo Potestatis Vera · Directorate of Research"
      title={p.name}
      meta={
        <>
          <span>{isDone ? "Final report" : "Research proposal"}</span>
          <span>{serial}</span>
        </>
      }
    >
      <dl className="memo-fields">
        <dt>For</dt>
        <dd>The Cardinal Prefect</dd>
        <dt>From</dt>
        <dd>{isDone ? "The Director of Research" : "The laboratories"}</dd>
        <dt>Subject</dt>
        <dd>
          ({pm}) {p.name}: {isDone ? "findings" : "proposal for study"}
        </dd>
        {!isDone && p.needs && (
          <>
            <dt>Material</dt>
            <dd>{needWords(p.needs)}</dd>
          </>
        )}
        {!isDone && p.room && (
          <>
            <dt>Room</dt>
            <dd>
              {STUDY_ROOM_WORDS[p.room].replace(/^./, (c) => c.toUpperCase())}, with a scientist
            </dd>
          </>
        )}
      </dl>
      {isDone ? (
        <>
          <Para n={++k} head="Findings" mark={pm}>
            {p.findings}
          </Para>
          {p.assessment && (
            <Para n={++k} head="Assessment" mark={pm}>
              {p.assessment}
            </Para>
          )}
          <Para n={++k} head="Applications" mark={pm}>
            <span className="report-applies">{p.outcome}</span>
          </Para>
          {p.release && (
            <Para n={++k} head="Release" mark={PORTION_MARKS.restricted}>
              {p.release}
            </Para>
          )}
        </>
      ) : (
        <Para n={++k} head="Proposal" mark={pm}>
          {p.proposal}
        </Para>
      )}
      {next.length > 0 && (
        <section>
          <h4 className="report-sec">Further work</h4>
          <div className="chips">
            {next.map((x) => (
              <button
                key={x.id}
                className="chip"
                onClick={() =>
                  x.kind === "research" && (visibleIds.has(x.id) || researched(g, x.id))
                    ? show(x.id)
                    : undefined
                }
                data-tip={tipLines(
                  x.kind !== "research" ? "Made in a base's workshops" : null,
                  x.requires.length > 1
                    ? `Also needs ${x.requires
                        .filter((r) => r !== p.id)
                        .map((r) => projectById(r)?.name)
                        .join(", ")}`
                    : null,
                )}
              >
                <Icon name={iconOf(x)} size={16} />
                {x.name}
              </button>
            ))}
          </div>
        </section>
      )}
    </SectionFile>
  );
}

function Detail({ p, show }: { p: ProjectDef; show: (id: string) => void }) {
  const g = useGame();
  const isDone = !p.repeatable && researched(g, p.id);
  return (
    <section className="rdetail">
      <Summary p={p} isDone={isDone} />
      <Report p={p} isDone={isDone} show={show} />
    </section>
  );
}

/** The project shown: the one asked for, else the first under way, available or done. */
function pick(g: GameState, wanted: string | null | undefined): ProjectDef | null {
  const w = wanted ? projectById(wanted) : undefined;
  if (w && w.kind === "research") return w;
  const run = projectsAt(g, undefined, "research")[0];
  if (run) return projectById(run.projectId) ?? null;
  return (
    visibleProjects(g, "research").find((p) => needMetSomewhere(g, p)) ??
    PROJECTS.find((p) => p.kind === "research" && researched(g, p.id)) ??
    null
  );
}

// ---------------------------------------------------------------------------
// The screen
// ---------------------------------------------------------------------------

export function ResearchScreen() {
  useVisit("research");
  const g = useGame();
  const item = useStore((s) => s.researchItem);
  const show = useStore((s) => s.showResearchItem);
  const captives = allCaptives(g);
  const thralls = captives.filter((c) => c.captive.kind === "thrall").length;
  const vampires = captives.length - thralls;
  const chosen = pick(g, item);
  const go = show;
  return (
    <div className="control-section research-view">
      <div className="work-body">
        <div className="panel rlist-panel">
          <p className="small dim held" data-tip="Material for research, held at the bases">
            Held: {vampires} vampire{vampires === 1 ? "" : "s"}, {thralls} thrall
            {thralls === 1 ? "" : "s"}
          </p>
          <Catalogue selected={chosen?.id ?? null} show={go} />
        </div>
        <div className="panel rdetail-panel work-side">
          <TeamStrip
            role="scientist"
            people={staffAtWork(g, "scientist")}
            where="across the Order"
            hireAt={readyBases(g)[0]}
          />
          <Queue selected={chosen?.id ?? null} show={go} />
          {chosen ? (
            <Detail key={chosen.id} p={chosen} show={go} />
          ) : (
            <p className="prose dim">Nothing to work on yet.</p>
          )}
        </div>
      </div>
    </div>
  );
}
