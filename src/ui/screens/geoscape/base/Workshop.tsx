// A base's workshops, laid out like research and the intelligence section (work.tsx): the base's
// engineers and their aptitudes on top; a catalogue on the left (what the engineers can make, by
// shelf, with what each leans on); on the right the queue (drag to reprioritise, change how many,
// abandon), then the work order (how many of each, the materials, what it's made from, the room it
// takes, the time), queued in one go, as in the dark web's cart.
import { itemTipLines, tipProse, tipRow, tipTitle } from "../../../itemTip";
import { useState } from "react";
import { useVisit } from "../../../visit";
import { ITEM_GROUPS, itemGroup } from "../../../../data/itemGroups";
import { PROJECTS, projectById, type ProjectDef } from "../../../../data/research";
import {
  cancelProject,
  inputWords,
  MAX_QUANTITY,
  needMet,
  needWords,
  queueWorkOrder,
  researched,
  setQuantity,
  visibleProjects,
  workOrderBlocker,
  type WorkLine,
} from "../../../../sim/base/research";
import {
  engineeringQueue,
  placeProject,
  queueDays,
  teamOn,
  unitsOf,
} from "../../../../sim/base/engineering";
import { requirementOf } from "../../../../sim/people/aptitudes";
import { itemSpace, storageFree } from "../../../../sim/base/storage";
import { staffAt, staffAtWork } from "../../../../sim/people/personnel";
import type { GameState, Installation } from "../../../../sim/core/state";
import { ActionButton } from "../../../components/ActionButton";
import { Icon } from "../../../components/Icon";
import { tipLines } from "../../../components/Tooltip";
import { money } from "../../../format";
import { useGame, useStore } from "../../../store";
import {
  eta,
  iconOf,
  JobSkills,
  QueueRow,
  runEta,
  soloDays,
  TeamStrip,
  totalOf,
  useQueueDrag,
  WorkQueue,
  type Score,
} from "../work";

/** The shelf a job is listed on: its item's group, or aircraft, goods, upgrades. */
const SHELVES = [...ITEM_GROUPS.map((g) => g.name), "Aircraft", "Upgrades"];
function shelfOf(p: ProjectDef): string {
  if (p.item) return ITEM_GROUPS.find((g) => g.id === itemGroup(p.item!))!.name;
  if (p.needs === "free-hangar" || p.needs === "jet-tanks" || p.needs === "jet-surgery")
    return "Aircraft";
  return "Upgrades";
}

const EMPTY: WorkLine[] = [];

/** What a job is, for its tooltip: the specification, what it's made from, what it delivers. */
/** A job's tooltip: for an item, its card with what making it takes; otherwise the proposal. */
const jobTip = (p: ProjectDef) => {
  const makes = [
    p.inputs ? tipRow("Made from", `${inputWords(p)}${p.repeatable ? " each" : ""}`, "warn") : null,
    p.needs ? `! ${needWords(p.needs)}` : null,
  ];
  if (p.item) {
    const [first, sub, ...rest] = itemTipLines(p.item);
    return tipLines(first, sub, ...makes, ...rest);
  }
  return tipLines(tipTitle(p.name), ...makes, p.outcome, tipProse(p.proposal));
};

/** Days the whole order would take, after what's already queued here, at today's engineers. */
function orderDays(g: GameState, base: Installation, lines: WorkLine[]): number {
  const queue = engineeringQueue(g, base.id);
  let days = queue.length ? queueDays(g, queue.at(-1)!) : 0;
  for (const [id, qty] of lines) {
    const p = projectById(id);
    const rate = p ? teamOn(g, base, p).rate : 0;
    if (!p || rate <= 0) return Infinity;
    days += (qty * p.points) / rate;
  }
  return Number.isFinite(days) ? Math.ceil(days) : Infinity;
}

// ---------------------------------------------------------------------------
// The catalogue
// ---------------------------------------------------------------------------

function Catalogue({
  base,
  lines,
  score,
}: {
  base: Installation;
  lines: WorkLine[];
  score: Score;
}) {
  const g = useGame();
  const setLine = useStore((s) => s.setWorkLine);
  const visible = visibleProjects(g, "engineering");
  const plain = visible.filter((p) => needMet(g, base, p.needs));
  const hidden = visible.length - plain.length;
  const done = PROJECTS.filter((p) => p.kind === "engineering" && researched(g, p.id));
  const qtyOf = (id: string) => lines.find(([x]) => x === id)?.[1] ?? 0;
  const shelves = SHELVES.map((name) => ({
    name,
    jobs: plain.filter((p) => shelfOf(p) === name),
  })).filter((s) => s.jobs.length);
  return (
    <div className="research-col">
      {!plain.length && (
        <p className="small dim">Nothing new to make. More opens up as research goes on.</p>
      )}
      {shelves.map((s) => (
        <div key={s.name}>
          <h4 className="section-title">
            {s.name} <span className="tab-count">{s.jobs.length}</span>
          </h4>
          <div className="table market-items workshop-items">
            {s.jobs.map((p) => {
              const n = qtyOf(p.id);
              const days = soloDays(g, p, base);
              const once = !p.repeatable;
              return (
                <div key={p.id} className="tr" data-tip={jobTip(p)}>
                  <span className="workshop-job">
                    <span className="td-name">
                      <Icon name={iconOf(p)} size={16} /> {p.name}
                    </span>
                    <JobSkills req={requirementOf(p)} score={score} compact />
                  </span>
                  <span className="td-dim" data-tip="At this workshop's engineers today, one unit">
                    {Number.isFinite(days) ? eta(days) : "no staff"}
                  </span>
                  <span>{p.cost ? money(p.cost) : "—"}</span>
                  <span className="workshop-qty" data-tip={n ? "On the work order" : undefined}>
                    {n ? (once ? "✓" : `×${n}`) : ""}
                  </span>
                  <button
                    className={`mini${n ? " on" : ""}`}
                    disabled={once ? n > 0 : n >= MAX_QUANTITY}
                    title={once ? "Add it to the work order" : `Add one${n ? ` (${n} on it)` : ""}`}
                    onClick={() => setLine(base.id, p.id, n + 1)}
                  >
                    Add
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ))}
      {hidden > 0 && (
        <p className="small dim">
          {hidden === 1 ? "One more job needs" : `${hidden} more jobs need`} something this base
          doesn't hold yet: a free hangar, or a sample.
        </p>
      )}
      {done.length > 0 && (
        <>
          <h4 className="section-title">
            Complete <span className="tab-count">{done.length}</span>
          </h4>
          <ul className="list">
            {done.map((p) => (
              <li key={p.id} className="kv" data-tip={p.outcome}>
                <span>
                  <Icon name={iconOf(p)} size={16} /> {p.name}
                </span>
                <Icon name="done" size={14} />
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// The work order
// ---------------------------------------------------------------------------

function WorkOrder({ base, lines }: { base: Installation; lines: WorkLine[] }) {
  const g = useGame();
  const command = useStore((s) => s.command);
  const setLine = useStore((s) => s.setWorkLine);
  const clear = useStore((s) => s.clearWorkOrder);
  const engineers = staffAt(g, base, "engineer");
  const jobs = lines.map(([id, qty]) => ({ p: projectById(id)!, qty })).filter((x) => x.p);
  const materials = jobs.reduce(
    (t, { p, qty }) => t + Math.round(qty * p.cost * teamOn(g, base, p).waste),
    0,
  );
  const space = Math.ceil(
    jobs.reduce((t, { p, qty }) => t + (p.item ? itemSpace(p.item, qty * (p.yields ?? 1)) : 0), 0),
  );
  const free = storageFree(g, base);
  const feeders = jobs
    .filter(({ p }) => p.inputs)
    .map(({ p, qty }) => `${inputWords(p)}${qty > 1 ? ` ×${qty}` : ""}`);
  const days = orderDays(g, base, lines);
  const ahead = engineeringQueue(g, base.id).length;
  const why = workOrderBlocker(g, base.id, lines);
  const confirm = () => {
    const units = lines.reduce((t, [, q]) => t + q, 0);
    if (
      command(
        (s) => queueWorkOrder(s, base.id, lines),
        `Work order queued at ${base.name}: ${units} to make.`,
      )
    )
      clear(base.id);
  };
  return (
    <>
      <h4 className="section-title">
        Work order <span className="tab-count">{jobs.length || ""}</span>
      </h4>
      {!jobs.length ? (
        <p className="small dim">Empty. Add what the engineers should make from the list.</p>
      ) : (
        <div className="cart-lines">
          {jobs.map(({ p, qty }) => (
            <div key={p.id} className="cart-line" data-tip={jobTip(p)}>
              <span className="td-name">
                <Icon name={iconOf(p)} size={16} /> {p.name}
              </span>
              {p.repeatable ? (
                <span className="stepper">
                  <button className="mini" onClick={() => setLine(base.id, p.id, qty - 1)}>
                    −
                  </button>
                  <QtyInput
                    n={qty}
                    label={`${p.name}: how many`}
                    onSet={(k) => setLine(base.id, p.id, k)}
                  />
                  <button
                    className="mini"
                    disabled={qty >= MAX_QUANTITY}
                    onClick={() => setLine(base.id, p.id, qty + 1)}
                  >
                    +
                  </button>
                </span>
              ) : (
                <span className="td-dim">once</span>
              )}
              <span className="cart-price">
                {p.cost ? money(Math.round(qty * p.cost * teamOn(g, base, p).waste)) : "—"}
              </span>
              <button
                className="mini cart-remove"
                title="Take it off the order"
                onClick={() => setLine(base.id, p.id, 0)}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
      {jobs.length > 0 && (
        <div className="cart-totals">
          <div
            className="kv"
            data-tip="At today's team (engineers strong in what it needs cut waste), drawn day by day as the work is done"
          >
            <span>Materials</span>
            <span>{money(materials)}</span>
          </div>
          {feeders.length > 0 && (
            <div className="kv" data-tip="Taken from the armoury when the order is confirmed">
              <span>Made from</span>
              <span>{feeders.join("; ")}</span>
            </div>
          )}
          {space > 0 && (
            <div
              className={`kv${space > free ? " bad" : ""}`}
              data-tip="Room the finished kit takes in storage. A job finished with no room waits on the bench."
            >
              <span>Storage</span>
              <span>
                {space} needed, {Math.max(0, free)} free
              </span>
            </div>
          )}
          <div
            className="kv cart-total"
            data-tip={`${engineers} engineer${engineers === 1 ? "" : "s"} at today's rate${ahead ? `, after the ${ahead} job${ahead === 1 ? "" : "s"} already queued` : ""}`}
          >
            <span>Done in</span>
            <span>{Number.isFinite(days) ? eta(days) : "no engineers"}</span>
          </div>
          <div className="kv td-dim">
            <span>Funds now</span>
            <span>{money(g.funds)}</span>
          </div>
        </div>
      )}
      <div className="build-actions">
        <ActionButton
          primary
          icon="start"
          label="Queue the order"
          blocker={why}
          tip={["The engineers start on it, after what's already queued"]}
          onClick={confirm}
        />
        {jobs.length > 0 && (
          <button className="mini" onClick={() => clear(base.id)}>
            Clear the order
          </button>
        )}
      </div>
    </>
  );
}

/** How many, typed (as in the dark web's cart). */
function QtyInput({ n, label, onSet }: { n: number; label: string; onSet: (n: number) => void }) {
  const [empty, setEmpty] = useState(false);
  return (
    <input
      className="cart-qty"
      type="number"
      min={1}
      max={MAX_QUANTITY}
      value={empty ? "" : n}
      aria-label={label}
      onBlur={() => setEmpty(false)}
      onChange={(e) => {
        const k = Math.floor(Number(e.target.value));
        setEmpty(!(k > 0));
        if (k > 0) onSet(k);
      }}
    />
  );
}

// ---------------------------------------------------------------------------
// The queue
// ---------------------------------------------------------------------------

function Queue({ base, score }: { base: Installation; score: Score }) {
  const g = useGame();
  const command = useStore((s) => s.command);
  const queue = engineeringQueue(g, base.id);
  const drag = useQueueDrag(
    queue.map((a) => a.id),
    (id, to) => command((s) => placeProject(s, id, to)),
  );
  return (
    <WorkQueue
      count={queue.length}
      tip="The engineers work the top job; drag to reprioritise"
      empty="Nothing queued. Add what to make from the catalogue, then queue the order."
    >
      {queue.map((a, i) => {
        const p = projectById(a.projectId)!;
        const units = unitsOf(a);
        return (
          <QueueRow
            key={a.id}
            n={i + 1}
            icon={iconOf(p)}
            name={p.name}
            tip={jobTip(p)}
            skills={<JobSkills req={requirementOf(p)} score={score} />}
            eta={runEta(g, a, p)}
            progress={a.progress / p.points}
            extra={
              p.repeatable && (
                <span className="stepper">
                  <button
                    className="mini"
                    disabled={units <= 1}
                    title={
                      units <= 1 ? "At least the one under way; abandon it instead" : "One fewer"
                    }
                    onClick={() => command((s) => setQuantity(s, a.id, units - 1))}
                  >
                    −
                  </button>
                  <span className="stepper-value">{units}</span>
                  <button
                    className="mini"
                    title="One more"
                    onClick={() => command((s) => setQuantity(s, a.id, units + 1))}
                  >
                    +
                  </button>
                </span>
              )
            }
            remove={{
              label: "Abandon",
              tip:
                units > 1
                  ? "Abandon: the rest of the order is dropped; the one under way and its materials so far are lost"
                  : "Abandon: progress and the materials used so far are lost",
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
// The view
// ---------------------------------------------------------------------------

export function Workshop({ base }: { base: Installation; item?: string }) {
  useVisit("workshops");
  const g = useGame();
  const lines = useStore((s) => s.workOrders[base.id]) ?? EMPTY;
  const people = staffAtWork(g, "engineer", base.id);
  const score = totalOf(people);
  return (
    <div className="workshop-view">
      <TeamStrip role="engineer" people={people} where={`at ${base.name}`} hireAt={base} />
      <div className="research-grid market-buy workshop">
        <Catalogue base={base} lines={lines} score={score} />
        <div className="research-col work-side">
          <Queue base={base} score={score} />
          <div className="cart">
            <WorkOrder base={base} lines={lines} />
          </div>
        </div>
      </div>
    </div>
  );
}
