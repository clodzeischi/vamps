// What the three work screens share (research, a base's workshops, the intelligence section), so
// they look and work alike: the team's aptitudes atop the queue, a job's disciplines against the team,
// the queue's rows and their dragging, and the days a job takes.
import { type CSSProperties, type ReactNode, useState } from "react";
import {
  APTITUDES,
  type Aptitude,
  type Requirement,
  type StaffRole,
} from "../../../data/aptitudes";
import { PROJECTS, type ProjectDef } from "../../../data/research";
import { teamOn } from "../../../sim/base/engineering";
import { runDays, stalled } from "../../../sim/base/research";
import { researchBlocked, researchTeam } from "../../../sim/base/science";
import {
  isReady,
  type ActiveProject,
  type GameState,
  type Installation,
  type StaffMember,
} from "../../../sim/core/state";
import { aptitude } from "../../../sim/people/aptitudes";
import { ActionButton } from "../../components/ActionButton";
import { hasIcon, Icon, itemGlyph, type IconName } from "../../components/Icon";
import { tipLines } from "../../components/Tooltip";
import { aptColor } from "../../status";
import { useStore } from "../../store";

// ---------------------------------------------------------------------------
// Days and icons
// ---------------------------------------------------------------------------

export const eta = (days: number) =>
  !Number.isFinite(days) ? "nobody on it" : days <= 1 ? "1 day" : `${days} days`;

export const iconOf = (p: ProjectDef): IconName =>
  hasIcon(p.id)
    ? p.id
    : p.id === "build-jet"
      ? "jet"
      : p.item
        ? itemGlyph(p.item)
        : p.kind === "research"
          ? "research"
          : "engineering";

export const readyBases = (g: GameState) =>
  g.installations.filter((b) => b.kind === "base" && isReady(g, b));

/** Projects this one leads to. */
export const opens = (p: ProjectDef) => PROJECTS.filter((x) => x.requires.includes(p.id));

/** The days column for a project under way: time left, or what holds it up. */
export function runEta(
  g: GameState,
  a: ActiveProject,
  p: ProjectDef,
): { text: string; tip: string; bad?: boolean } {
  if (stalled(a))
    return a.full
      ? { text: "storage", tip: "Done; waiting for room in storage", bad: true }
      : { text: "hangar", tip: "Done; waiting for a free hangar", bad: true };
  if (a.short) return { text: "stopped", tip: "Stopped: no money for the materials", bad: true };
  if (p.kind === "research" && researchBlocked(g, a))
    return { text: "waiting", tip: `Waiting: ${researchBlocked(g, a)}`, bad: true };
  const days = runDays(g, a);
  if (!Number.isFinite(days))
    return {
      text: "no staff",
      tip:
        p.kind === "engineering"
          ? "Paused: no engineers at work here (in transit, or the workshop isn't built)"
          : "Paused: no scientists at work (in transit, or no laboratory built where they are)",
      bad: true,
    };
  return {
    text: eta(days),
    tip:
      p.kind === "research"
        ? "Left to go, after the topics ahead, at today's staff"
        : "Left to go, after the jobs ahead, at today's team",
  };
}

/** Days a project would take on its own at today's staff: the Order's scientists, or the base's engineers (one unit). */
export function soloDays(g: GameState, p: ProjectDef, base?: Installation): number {
  const rate =
    p.kind === "research"
      ? researchTeam(g, p).rate
      : Math.max(0, ...(base ? [base] : readyBases(g)).map((b) => teamOn(g, b, p).rate));
  return rate > 0 ? Math.max(1, Math.ceil(p.points / rate)) : Infinity;
}

// ---------------------------------------------------------------------------
// The team
// ---------------------------------------------------------------------------

/**
 * A team's score on one aptitude: its people's total. Work goes at the sum of everyone's skill, so
 * every hire adds to it and it has no ceiling.
 */
export type Score = (id: Aptitude) => number;
export const totalOf =
  (people: StaffMember[]): Score =>
  (id) =>
    people.reduce((t, p) => t + aptitude(p, id), 0);

const PLURAL: Record<StaffRole, string> = {
  scientist: "scientists",
  engineer: "engineers",
  analyst: "analysts",
};

/**
 * The team a screen works with, at the top of its queue's panel: how many, and their total on each
 * of the role's aptitudes (what each covers, the average and the best, in the tooltip), with the
 * way to hire more. Narrow, the four aptitudes stack two by two.
 */
export function TeamStrip({
  role,
  people,
  where,
  hireAt,
  score = totalOf(people),
  notes,
}: {
  role: StaffRole;
  people: StaffMember[];
  /** "across the Order", "at Base Padova". */
  where: string;
  /** The base whose hiring the button opens. */
  hireAt?: Installation;
  /** The team's total on an aptitude, if not the plain sum (research can lift the section's). */
  score?: Score;
  /** What each aptitude does here, for its tooltip. */
  notes?: Partial<Record<Aptitude, string>>;
}) {
  const openBase = useStore((s) => s.openBase);
  const n = people.length;
  const word = n === 1 ? role : PLURAL[role];
  return (
    <div className={`team-strip${n ? "" : " empty"}`}>
      <span className="team-head">
        <span>
          <b>{n}</b> {word}
        </span>
        <span className="dim">{where}</span>
      </span>
      {n ? (
        <span className="team-apts">
          {APTITUDES[role].map((a) => {
            const v = Math.floor(score(a.id));
            const best = Math.floor(Math.max(...people.map((p) => aptitude(p, a.id))));
            return (
              <span
                key={a.id}
                className="team-apt"
                style={{ "--apt": aptColor(a.id) } as CSSProperties}
                data-tip={tipLines(
                  `${a.name}: ${a.covers.replace(/^./, (c) => c.toUpperCase())}`,
                  notes?.[a.id],
                  `The team's total ${v}: the more of it, the faster the work`,
                  `Average ${Math.floor(v / n)}; the best of them ${best}`,
                )}
              >
                <span className="team-apt-name">{a.short}</span>
                <span className="stat-num">{v}</span>
              </span>
            );
          })}
        </span>
      ) : (
        <span className="warn-text">No {PLURAL[role]} at work: nothing moves until there are.</span>
      )}
      {hireAt && (
        <ActionButton
          mini
          primary={!n}
          icon="hire"
          label={`Hire ${PLURAL[role]}`}
          tip={[
            `Personnel at ${hireAt.name}`,
            "Hire for the disciplines the work needs: each works at their own skill",
          ]}
          onClick={() => openBase(hireAt.id, "hiring")}
          className="team-hire"
        />
      )}
    </div>
  );
}

/** "Ballistics, then Chemistry and Electronics". */
export function leansOn(req: Requirement): string {
  const names = weights(req).map(([id]) => nameOf(id));
  const [first, ...rest] = names;
  return rest.length ? `${first}, then ${rest.join(" and ")}` : (first ?? "nothing");
}
const nameOf = (id: Aptitude) =>
  Object.values(APTITUDES)
    .flat()
    .find((a) => a.id === id)?.name ?? id;
const shortOf = (id: Aptitude) =>
  Object.values(APTITUDES)
    .flat()
    .find((a) => a.id === id)?.short ?? id;
/** A requirement's aptitudes, heaviest first, as shares of the whole. */
const weights = (req: Requirement): [Aptitude, number][] => {
  const all = (Object.entries(req) as [Aptitude, number][]).filter(([, w]) => w > 0);
  const sum = all.reduce((t, [, w]) => t + w, 0) || 1;
  return all.map(([id, w]) => [id, w / sum] as [Aptitude, number]).sort((a, b) => b[1] - a[1]);
};

/** What a job leans on, heaviest first (a bar of ten as its share), each with the team's score on it. */
export function JobSkills({
  req,
  score,
  compact,
}: {
  req: Requirement;
  score?: Score;
  /** Names and scores only (a catalogue's narrow column); the shares in the tooltip. */
  compact?: boolean;
}) {
  const ws = weights(req);
  return (
    <span
      className="job-skills"
      data-tip={tipLines(
        `Leans on ${ws.map(([id, w]) => `${nameOf(id)} ${Math.round(w * 100)}%`).join(", ")}`,
        score
          ? `The team's total: ${ws.map(([id]) => `${nameOf(id)} ${Math.floor(score(id))}`).join(", ")}`
          : null,
      )}
    >
      {ws.map(([id, w]) => (
        <span key={id} className="job-skill" style={{ "--apt": aptColor(id) } as CSSProperties}>
          <span className="job-skill-name">{shortOf(id)}</span>
          {!compact && (
            <span className="apt-segs">
              {Array.from({ length: Math.max(1, Math.round(w * 10)) }, (_, i) => (
                <span key={i} className="apt-seg" />
              ))}
            </span>
          )}
          {score && <span className="job-skill-num">{Math.floor(score(id))}</span>}
        </span>
      ))}
    </span>
  );
}

// ---------------------------------------------------------------------------
// The queue
// ---------------------------------------------------------------------------

type DragProps = React.HTMLAttributes<HTMLElement> & { draggable?: boolean };

/** Dragging a queue's rows to reprioritise: the props for each row (none with fewer than two). */
export function useQueueDrag(ids: string[], place: (id: string, to: number) => void) {
  const [drag, setDrag] = useState<{ id: string | null; at: number | null }>({
    id: null,
    at: null,
  });
  const dropAt = (i: number, e: React.DragEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return e.clientY > r.top + r.height / 2 ? i + 1 : i;
  };
  return (id: string, i: number): DragProps =>
    ids.length < 2
      ? {}
      : {
          draggable: true,
          className: `rlist-drag${drag.id === id ? " dragging" : ""}${drag.id && drag.at === i ? " drop-before" : ""}${drag.id && drag.at === i + 1 && i === ids.length - 1 ? " drop-after" : ""}`,
          title: "Drag to reprioritise",
          onDragStart: (e) => {
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", id);
            setDrag({ id, at: null });
          },
          onDragOver: (e) => {
            if (!drag.id) return;
            e.preventDefault();
            const at = dropAt(i, e);
            if (at !== drag.at) setDrag({ ...drag, at });
          },
          onDrop: (e) => {
            e.preventDefault();
            const from = ids.indexOf(drag.id ?? "");
            const at = dropAt(i, e);
            if (from >= 0) {
              const to = at > from ? at - 1 : at;
              if (to !== from) place(drag.id!, to);
            }
            setDrag({ id: null, at: null });
          },
          onDragEnd: () => setDrag({ id: null, at: null }),
        };
}

/** A queue under its heading: the same on every work screen. */
export function WorkQueue({
  title = "Queue",
  tip,
  empty,
  count,
  children,
}: {
  title?: string;
  tip: string;
  empty: string;
  count: number;
  children: ReactNode;
}) {
  return (
    <section className="work-queue">
      <h4 className="section-title" data-tip={tip}>
        {title} <span className="tab-count">{count || ""}</span>
      </h4>
      {count ? <ol className="work-list">{children}</ol> : <p className="small dim">{empty}</p>}
    </section>
  );
}

/**
 * One row of a queue, alike on every work screen: its place, the job (chosen for the detail if
 * it has one), anything to adjust (how many), the time it has left, removing it; under it, how it
 * stands and what it leans on, and its progress.
 */
export function QueueRow({
  n,
  icon,
  name,
  note,
  skills,
  eta,
  progress,
  progressTip,
  selected,
  onSelect,
  extra,
  remove,
  drag,
  tip,
}: {
  n: number;
  icon?: IconName;
  name: string;
  note?: ReactNode;
  skills?: ReactNode;
  eta: { text: string; tip: string; bad?: boolean };
  /** 0 to 1. */
  progress: number;
  progressTip?: string;
  selected?: boolean;
  onSelect?: () => void;
  extra?: ReactNode;
  remove: { label: string; tip: string; onClick: () => void };
  drag?: DragProps;
  tip?: string;
}) {
  const { className: dragClass, ...dnd } = drag ?? {};
  return (
    <li {...dnd} className={`work-row${selected ? " on" : ""} ${dragClass ?? ""}`} data-tip={tip}>
      <span className="work-num">{n}</span>
      <button className="work-name" onClick={onSelect} tabIndex={onSelect ? 0 : -1}>
        {icon && <Icon name={icon} size={18} />}
        <span>{name}</span>
      </button>
      <span className="work-extra">{extra}</span>
      <span className={`work-eta${eta.bad ? " bad" : ""}`} data-tip={eta.tip}>
        {eta.text}
      </span>
      <span className="work-remove">
        <ActionButton
          mini
          iconOnly
          icon="close"
          label={remove.label}
          tip={[remove.tip]}
          onClick={remove.onClick}
        />
      </span>
      {(note || skills) && (
        <span className="work-sub">
          {note && <span className="work-note">{note}</span>}
          {skills}
        </span>
      )}
      <span className="progress work-progress" data-tip={progressTip}>
        <span style={{ width: `${Math.round(Math.min(1, Math.max(0, progress)) * 100)}%` }} />
      </span>
    </li>
  );
}
