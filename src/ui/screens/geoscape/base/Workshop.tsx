// A base's workshops, worked like the dark web: a catalogue on the left (what the engineers can make,
// by shelf), the work order on the right (how many of each, the materials, what it's made from, the
// room it takes, the time), confirmed in one go. What's already in the queue sits under the order:
// drag to reprioritise, change how many, abandon.
import { itemTipLines, tipProse, tipRow, tipTitle } from "../../../itemTip";
import { useState } from "react";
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
  stalled,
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
import { itemSpace, storageFree } from "../../../../sim/base/storage";
import { staffAt } from "../../../../sim/people/personnel";
import type { ActiveProject, GameState, Installation } from "../../../../sim/core/state";
import { ActionButton } from "../../../components/ActionButton";
import { Icon } from "../../../components/Icon";
import { tipLines } from "../../../components/Tooltip";
import { money } from "../../../format";
import { useGame, useStore } from "../../../store";
import { LeadEngineer } from "./Overview";
import { eta, iconOf, runEta, soloDays } from "../ResearchScreen";

/** The shelf a job is listed on: its item's group, or aircraft, goods, upgrades. */
const SHELVES = [...ITEM_GROUPS.map((g) => g.name), "Aircraft", "Goods", "Upgrades"];
function shelfOf(p: ProjectDef): string {
  if (p.item) return ITEM_GROUPS.find((g) => g.id === itemGroup(p.item!))!.name;
  if (p.needs === "free-hangar" || p.needs === "jet-tanks") return "Aircraft";
  if (p.product) return "Goods";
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

function Catalogue({ base, lines }: { base: Installation; lines: WorkLine[] }) {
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
                  <span className="td-name">
                    <Icon name={iconOf(p)} size={16} /> {p.name}
                    {p.yields && p.yields > 1 ? ` (${p.yields})` : ""}
                  </span>
                  <span className="td-dim" data-tip="At this workshop's engineers today, one unit">
                    {Number.isFinite(days) ? eta(days) : "no staff"}
                  </span>
                  <span>{p.cost ? money(p.cost) : "—"}</span>
                  <button
                    className={`mini${n ? "" : " primary"}`}
                    disabled={once ? n > 0 : n >= MAX_QUANTITY}
                    title={once ? "Add it to the work order" : `Add one${n ? ` (${n} on it)` : ""}`}
                    onClick={() => setLine(base.id, p.id, n + 1)}
                  >
                    {n ? (once ? "On order ✓" : `On order: ${n} +`) : "Add"}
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
        `Work order confirmed at ${base.name}: ${units} to make.`,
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
            data-tip="At today's team (the lead engineer's aptitudes cut waste), drawn day by day as the work is done"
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
          label="Confirm"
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

function QueueRow({
  a,
  dnd,
}: {
  a: ActiveProject;
  dnd?: React.HTMLAttributes<HTMLDivElement> & { draggable?: boolean };
}) {
  const g = useGame();
  const command = useStore((s) => s.command);
  const p = projectById(a.projectId)!;
  const units = unitsOf(a);
  const days = runEta(g, a, p);
  return (
    <div {...dnd} className={`queue-row ${dnd?.className ?? ""}`} data-tip={jobTip(p)}>
      <span className="td-name">
        <Icon name={iconOf(p)} size={16} /> {p.name}
      </span>
      {p.repeatable ? (
        <span className="stepper">
          <button
            className="mini"
            disabled={units <= 1}
            title={units <= 1 ? "At least the one under way; abandon it instead" : "One fewer"}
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
      ) : (
        <span />
      )}
      <span className={`rlist-eta${stalled(a) || a.short ? " bad" : ""}`} data-tip={days.tip}>
        {days.text}
      </span>
      <button
        className="mini cart-remove"
        title={
          units > 1
            ? "Abandon: the rest of the order is dropped; the one under way and its materials so far are lost"
            : "Abandon: progress and the materials used so far are lost"
        }
        onClick={() => command((s) => cancelProject(s, a.id), `${p.name} abandoned.`)}
      >
        ✕
      </button>
      <span className="progress queue-progress">
        <span style={{ width: `${Math.round(Math.min(1, a.progress / p.points) * 100)}%` }} />
      </span>
    </div>
  );
}

function Queue({ base }: { base: Installation }) {
  const g = useGame();
  const command = useStore((s) => s.command);
  const queue = engineeringQueue(g, base.id);
  const [drag, setDrag] = useState<{ id: string | null; at: number | null }>({
    id: null,
    at: null,
  });
  const ids = queue.map((a) => a.id);
  const dropAt = (i: number, e: React.DragEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return e.clientY > r.top + r.height / 2 ? i + 1 : i;
  };
  const dnd = (id: string, i: number) =>
    ids.length < 2
      ? undefined
      : {
          draggable: true,
          className: `rlist-drag${drag.id === id ? " dragging" : ""}${drag.id && drag.at === i ? " drop-before" : ""}${drag.id && drag.at === i + 1 && i === ids.length - 1 ? " drop-after" : ""}`,
          onDragStart: (e: React.DragEvent<HTMLDivElement>) => {
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", id);
            setDrag({ id, at: null });
          },
          onDragOver: (e: React.DragEvent<HTMLDivElement>) => {
            if (!drag.id) return;
            e.preventDefault();
            const at = dropAt(i, e);
            if (at !== drag.at) setDrag({ ...drag, at });
          },
          onDrop: (e: React.DragEvent<HTMLDivElement>) => {
            e.preventDefault();
            const from = ids.indexOf(drag.id ?? "");
            const at = dropAt(i, e);
            if (from >= 0) {
              const to = at > from ? at - 1 : at;
              if (to !== from) command((s) => placeProject(s, drag.id!, to));
            }
            setDrag({ id: null, at: null });
          },
          onDragEnd: () => setDrag({ id: null, at: null }),
        };
  return (
    <>
      <h4 className="section-title" data-tip="The engineers work the top job; drag to reprioritise">
        In the workshop <span className="tab-count">{queue.length || ""}</span>
      </h4>
      {!queue.length ? (
        <p className="small dim">Nothing under way.</p>
      ) : (
        <div className="queue-rows">
          {queue.map((a, i) => (
            <QueueRow key={a.id} a={a} dnd={dnd(a.id, i)} />
          ))}
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// The view
// ---------------------------------------------------------------------------

export function Workshop({ base }: { base: Installation; item?: string }) {
  const lines = useStore((s) => s.workOrders[base.id]) ?? EMPTY;
  return (
    <div className="research-grid market-buy workshop">
      <Catalogue base={base} lines={lines} />
      <div className="research-col cart">
        <div className="lead-box">
          <LeadEngineer base={base} />
        </div>
        <WorkOrder base={base} lines={lines} />
        <Queue base={base} />
      </div>
    </div>
  );
}
