// The six bloodlines. A list on the left; the chosen line on the right: its
// elder, how far up its network we have climbed (nests, den clues, dens, the
// lair: sim/intel/networks.ts), and what we know of it, one marked paragraph
// that grows with every raid, snatch or questioning (data/lore.ts).
import { SourcesTab } from "./SourcesTab";
import { ASSET_KINDS, type AssetKind } from "../../../sim/intel/humint";
import { REQUIREMENT_LEADS } from "../../../sim/intel/requirements";
import {
  activeTask,
  addSource,
  addTarget,
  bestLead,
  idleWhy,
  leadTask,
  placeTask,
  removeTask,
  TASK_POINTS,
  taskEta,
  taskWords,
} from "../../../sim/intel/section";
import { DAY } from "../../../sim/core/time";
import type { SectionTaskKind } from "../../../sim/core/state";
import type { AnalystAptitude } from "../../../data/aptitudes";
import { useState } from "react";
import { BANDS, SILVER, WEAKNESSES } from "../../../data/strains";
import { strainView } from "../../../sim/campaign/strains";
import { FEEDING, feedingOf } from "../../../sim/campaign/feeding";
import { LeadVia, leadById, siteById } from "../../../sim/core/state";
import { setStaffLead, staffAtWork, staffLead } from "../../../sim/people/personnel";
import { AGNES, BLOODLINES, bloodlineById } from "../../../data/bloodlines";
import { LORE } from "../../../data/lore";
import { LINEAGES } from "../../../data/research";
import { ClassBanner } from "./sources/file";
import { ELDER_BIO_INTEL, ELDER_NAME_INTEL, ELDERS } from "../../../data/people";

import { REGIONS, regionById } from "../../../data/regions";
import { lairLocked } from "../../../sim/campaign/bloodlines";
import {
  CLUES_PER_DEN,
  densFound,
  densRaided,
  knowledgeOf,
  lairPinpointed,
} from "../../../sim/intel/networks";
import {
  exploitBlocker,
  exploitDays,
  exploitOn,
  exploitOperators,
  materials,
  spentWhy,
  startExploit,
  stopExploit,
  type Material,
} from "../../../sim/intel/exploit";
import { agentById, agentName } from "../../../sim/core/state";
import { ACT_NAMES } from "../../../sim/campaign/story";
import type { GameState, Lead, NetSite } from "../../../sim/core/state";
import { caseOf, confidence, MAX_EVIDENCE, TASK_SKILLS } from "../../../sim/intel/intel";
import { aptitude } from "../../../sim/people/aptitudes";
import { APTITUDES } from "../../../data/aptitudes";
import { formatDate } from "../../../sim/core/time";
import { timeLeft } from "../../format";
import { ActionButton } from "../../components/ActionButton";
import { Icon } from "../../components/Icon";
import { Portrait } from "../../components/Portrait";
import { globe } from "../../globe";
import { useGame, useStore } from "../../store";

/** Agnes we know from the start: the fire, and who she is. */
const AGNES_KNOWN = 40;

/** What we know of a line: how far we have climbed, and whether its lair is found or it has fallen (everything is known then). */
function knowledge(g: GameState, id: string) {
  const st = g.bloodlines[id];
  const net = g.networks[id];
  const lair = st?.lairId ? (siteById(g, st.lairId) ?? null) : null;
  const level = knowledgeOf(g, id);
  const dens = net ? densRaided(net) : 0;
  return {
    st,
    net,
    lair,
    level,
    dens,
    destroyed: !!st?.destroyedAt,
    named: id === AGNES || level >= ELDER_NAME_INTEL,
    told: id === AGNES || level >= ELDER_BIO_INTEL,
  };
}

function statusWord(g: GameState, id: string) {
  const k = knowledge(g, id);
  if (k.destroyed) return `destroyed ${formatDate(k.st!.destroyedAt!)}`;
  if (k.lair) return "lair found";
  if (lairLocked(g, id) && k.net && lairPinpointed(k.net)) return "lair out of reach";
  if (k.net?.lairIntel.length) return "the lair narrowed down";
  if (!k.net) return "untouched";
  if (k.dens) return "a den burned";
  if (densFound(k.net)) return "a den found";
  if (k.net.clues) return "on the trail";
  return k.net.sites.some((x) => x.raided) ? "a nest burned" : k.level ? "a trace" : "untouched";
}

function LineRow({ id, selected, onPick }: { id: string; selected: boolean; onPick: () => void }) {
  const g = useGame();
  const b = bloodlineById(id)!;
  const k = knowledge(g, id);
  const elder = ELDERS[id]!;
  return (
    <li>
      <button
        className={`rlist-row sigil-row${selected ? " on" : ""}${k.destroyed ? " done" : ""}${k.lair && !k.destroyed ? " found" : ""}`}
        onClick={onPick}
      >
        <Portrait person={elder} size="xs" hidden={!k.told} />
        <span className="rlist-body">
          <span className="rlist-name">{b.name}</span>
          <span className="rlist-note">
            {k.named ? elder.name : "Its eldest: unknown"} · {statusWord(g, id)}
          </span>
          {!k.destroyed && (
            <span className="progress">
              <span style={{ width: `${k.level}%` }} />
            </span>
          )}
        </span>
      </button>
    </li>
  );
}

/** Segments in a row, each with its own colour class. */
function Segs({ parts, tip }: { parts: string[]; tip: string }) {
  return (
    <div className="climb-bar" data-tip={tip}>
      {parts.map((p, i) => (
        <span key={i} className={`climb-seg ${p}`} />
      ))}
    </div>
  );
}

/** How far up the house's network we have climbed: nests, den clues, dens, the lair. */
function Climb({ id }: { id: string }) {
  const close = useStore((s) => s.closeOverlay);
  const g = useGame();
  const focusOn = useStore((s) => s.focusOn);
  const selectRegion = useStore((s) => s.selectRegion);
  const net = g.networks[id]!;
  const st = g.bloodlines[id];
  const nests = net.sites.filter((x) => x.kind === "nest" && (x.known || x.raided));
  const dens = net.sites.filter((x) => x.kind === "den" && (x.known || x.raided));
  const toward = Math.max(0, net.clues - densFound(net) * CLUES_PER_DEN);
  const allDens = net.sites.filter((x) => x.kind === "den").every((x) => x.known || x.raided);
  const lairNs = net.sites.find((x) => x.kind === "lair");
  const narrowed = net.lairIntel.length > 0 && !st?.lairId;
  const state = (x: NetSite) => (x.raided ? "burned" : x.known ? "known" : "unknown");
  const show = (x: NetSite) => {
    const site = g.sites.find((y) => y.netId === x.id);
    if (!site) return;
    close();
    globe()?.flyTo(site.pos, 2.2);
    selectRegion(site.regionId, site.pos);
    focusOn({ kind: "site", id: site.id });
  };
  const place = (x: NetSite) =>
    x.known ? (
      <button className="climb-place" onClick={() => show(x)} data-tip="Show it on the globe">
        {x.city}
      </button>
    ) : x.raided ? (
      <span className="climb-place done">{x.city}</span>
    ) : null;
  const lockedLair = lairLocked(g, id);
  return (
    <div className="climb">
      <h4 className="section-title">
        <Icon name="bloodlines" size={14} /> The climb
      </h4>
      <div className="climb-row">
        <span className="climb-label">Nests</span>
        <Segs
          parts={nests.length ? nests.map((x) => `nest ${state(x)}`) : ["empty"]}
          tip="Nests we have found: burned, or on the map. What they keep leads up the line."
        />
        <span className="climb-note">
          {nests.length
            ? nests.map((x, i) => (
                <span key={x.id}>
                  {i ? ", " : ""}
                  {place(x)}
                </span>
              ))
            : "none found yet"}
        </span>
      </div>
      <div className="climb-row">
        <span className="climb-label">Leads up</span>
        <Segs
          parts={[allDens || !toward ? "empty" : "clue"]}
          tip="What burned nests, the house's people we have taken, and our sources say about who the nests answer to."
        />
        <span className="climb-note">
          {allDens ? "every den found" : toward ? "pointing to a den" : "none yet"}
        </span>
      </div>
      <div className="climb-row">
        <span className="climb-label">Dens</span>
        <Segs
          parts={dens.length ? dens.map((x) => `den ${state(x)}`) : ["empty"]}
          tip="Dens we have found: burned, or on the map. A lieutenant at a den is in contact with the elder."
        />
        <span className="climb-note">
          {dens.length
            ? dens.map((x, i) => (
                <span key={x.id}>
                  {i ? ", " : ""}
                  {place(x)}
                </span>
              ))
            : "none found yet"}
        </span>
      </div>
      <div className="climb-row">
        <span className="climb-label">Lair</span>
        <Segs
          parts={[st?.lairId ? "lair known" : narrowed ? "clue" : "unknown"]}
          tip="Where the elder sleeps. A found lair doesn't move, and the house strikes at our bases until it burns."
        />
        <span className={`climb-note${st?.lairId ? " warn-text" : ""}`}>
          {st?.lairId
            ? "found: the house may strike any of our bases it can reach"
            : lockedLair && lairPinpointed(net)
              ? "pinpointed, but out of reach for now"
              : narrowed && lairNs
                ? `somewhere in ${regionById(lairNs.regionId)?.name ?? "its homelands"}: we need more precise intel`
                : "hidden"}
        </span>
      </div>
    </div>
  );
}

/**
 * What the house's dens gave up, held at our bases: phones and laptops to
 * exploit (DOMEX). An operator at the base takes it on; what comes out is
 * what the den knew of the lair. (A den's vampire is a detainee, in Sources.)
 */
function DenTake({ id }: { id: string }) {
  const g = useGame();
  const held = materials(g).filter((m) => m.bloodline === id);
  if (!held.length) return null;
  return (
    <div className="climb den-take">
      <h4 className="section-title">
        <Icon name="domex" size={14} /> What its dens gave up
      </h4>
      {held.map((m) => (
        <TakeRow key={m.id} m={m} />
      ))}
    </div>
  );
}

function TakeRow({ m }: { m: Material }) {
  const g = useGame();
  const command = useStore((s) => s.command);
  const job = exploitOn(g, m.id);
  const spent = spentWhy(g, m);
  const ops = exploitOperators(g, m);
  const [pick, setPick] = useState<string>("");
  const op = ops.find((a) => a.id === pick) ?? ops[0];
  const what = `Phones and laptops from ${m.city}`;
  const verb = "DOMEX";
  const who = job ? agentById(g, job.agentId) : undefined;
  return (
    <div className="take-row">
      <span className="take-what">
        {what}
        <span className="td-dim"> · at {m.base.name}</span>
      </span>
      {job ? (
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
      ) : spent ? (
        <span className="td-dim">{spent}</span>
      ) : (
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
                {`${agentName(a)} (${exploitDays(a, m.kind)} days)`}
              </option>
            ))}
          </select>
          <ActionButton
            mini
            primary
            label={verb}
            tip={[
              "Days of document and media exploitation: cracking the locks, reading the messages, mapping who called whom.",
              "What comes out is what this den knew of the lair.",
            ]}
            blocker={op ? exploitBlocker(g, m.id, op.id) : `Nobody is free at ${m.base.name}.`}
            onClick={() => op && command((s) => startExploit(s, m.id, op.id))}
          />
        </span>
      )}
    </div>
  );
}

/** Its strain as far as we know it: sequenced (confirmed), seen in battle (suspected), or rumoured. */
function Weaknesses({ id }: { id: string }) {
  const g = useGame();
  const v = strainView(g, id);
  const fed = g.research.done.includes("feral-neuropathology") ? feedingOf(g, id) : null;
  const lineage = g.research.done.includes(`lineage-${id}`) ? LINEAGES[id] : undefined;
  const short = bloodlineById(id)!.short;
  const silver =
    v.silver !== null
      ? `×${(SILVER.vampire * v.silver).toFixed(2)}`
      : v.silverSeen === "burns"
        ? "Burns them"
        : v.silverSeen === "barely"
          ? "Barely marks them"
          : "Unknown";
  const silverTip =
    v.silver !== null
      ? `Silver rounds do ×${SILVER.vampire} to vampires, times ${short}'s ×${v.silver.toFixed(2)}`
      : v.silverSeen
        ? "Seen in battle; its Strain would give the number"
        : `Sequence its Strain, or watch silver hit one of ${short}'s vampires`;
  return (
    <div className="climb">
      <h4 className="section-title">
        <Icon name="research" size={14} /> Weaknesses
      </h4>
      {fed !== null && (
        <div
          className="climb-row"
          data-tip={`How well it eats (0–100): below ${FEEDING.half} half its vampires come feral, below ${FEEDING.all} all but the elder. Foiling its operations starves it; it drifts back toward ${FEEDING.rest}.`}
        >
          <span className="climb-label">Feeding</span>
          <span>{Math.round(fed)} of 100</span>
          <span className="climb-note">
            {fed < FEEDING.all ? "All feral" : fed < FEEDING.half ? "Half feral" : "Well fed"}
          </span>
        </div>
      )}
      <div
        className="climb-row"
        data-tip="The light its skin absorbs: UV gear tuned to it does ×1.6"
      >
        <span className="climb-label">Light</span>
        <span>{v.band ? `${BANDS[v.band].name} ${BANDS[v.band].nm} nm` : "Unknown"}</span>
        <span className="climb-note">{v.confirmed ? "Confirmed" : ""}</span>
      </div>
      <div className="climb-row" data-tip={silverTip}>
        <span className="climb-label">Silver</span>
        <span>{silver}</span>
        <span className="climb-note">
          {v.silver !== null ? "Confirmed" : v.silverSeen ? "Suspected" : ""}
        </span>
      </div>
      {[0, 1].map((i) => {
        const w = v.weaknesses[i];
        return (
          <div
            key={i}
            className="climb-row"
            data-tip={
              w
                ? `${WEAKNESSES[w.id].effect}${WEAKNESSES[w.id].built ? "" : " (needs gear not made yet)"}`
                : "Sequence its Strain, or see it at work in battle"
            }
          >
            <span className="climb-label">Weakness</span>
            <span>{w ? WEAKNESSES[w.id].name : "Unknown"}</span>
            <span className="climb-note">
              {w ? (w.known === "confirmed" ? "Confirmed" : "Suspected") : ""}
            </span>
          </div>
        );
      })}
      {lineage && (
        <div className="climb-row" data-tip="From its elder's sequence (its Lineage)">
          <span className="climb-label">Lineage</span>
          <span className="climb-note rumours">{lineage}</span>
        </div>
      )}
      {v.rumours && (
        <div
          className="climb-row"
          data-tip="From its History: folklore garbles everything; one is true"
        >
          <span className="climb-label">Rumours</span>
          <span className="climb-note rumours">
            {v.rumours.map((w) => WEAKNESSES[w].rumour).join(" ")}
          </span>
        </div>
      )}
    </div>
  );
}

function Line({ id }: { id: string }) {
  const g = useGame();
  const close = useStore((s) => s.closeOverlay);
  const focusOn = useStore((s) => s.focusOn);
  const selectRegion = useStore((s) => s.selectRegion);
  const b = bloodlineById(id)!;
  const k = knowledge(g, id);
  const elder = ELDERS[id]!;
  const locked = !k.destroyed && lairLocked(g, id);
  const homes = b.homeRegions.map((r) => regionById(r)?.name).filter(Boolean);
  const known = (LORE[id] ?? []).filter(
    (e) => k.level >= e.at || (id === AGNES && e.at <= AGNES_KNOWN),
  );
  const showLair = () => {
    if (!k.lair) return;
    close();
    globe()?.flyTo(k.lair.pos, 2.2);
    selectRegion(k.lair.regionId, k.lair.pos);
    focusOn({ kind: "site", id: k.lair.id });
  };
  return (
    <section className="rdetail line-detail">
      <ClassBanner level="opv" />
      <header className="line-head">
        <Portrait person={elder} size="md" hidden={!k.told} />
        <div className="line-head-text">
          <h2 className="facility-title">{b.name}</h2>
          <div className="elder-name">{k.named ? elder.name : "Its eldest: unknown"}</div>
          <div className="speaker-title">{k.named ? elder.title : "Their name: unknown"}</div>
          <div className="small dim">
            {homes.slice(0, 5).join(", ")}
            {homes.length > 5 ? ` and ${homes.length - 5} more` : ""}
          </div>
          {locked && (
            <div className="small warn-text">
              {g.story.act === 1
                ? "Her lair is beyond anything we can reach."
                : "Out of reach until Europe reopens."}
            </div>
          )}
          {k.lair && !k.destroyed && (
            <ActionButton
              primary
              icon="bloodlines"
              label={`The lair: ${k.lair.city}`}
              tip={[
                k.lair.missionId
                  ? "A team is on the way"
                  : "Show it on the globe, and plan the assault",
              ]}
              onClick={showLair}
            />
          )}
        </div>
      </header>

      {k.net && !k.destroyed && <Climb id={id} />}
      {!k.destroyed && <DenTake id={id} />}

      <Weaknesses id={id} />

      <h4 className="section-title">
        <Icon name="findings" size={14} /> What we know
      </h4>
      <article className="report">
        <p className="prose">
          {known.length ? known.map((e) => e.text).join(" ") : "Nothing yet."}
        </p>
      </article>
      <ClassBanner level="opv" bottom />
    </section>
  );
}

const pct = (p: number) => `${Math.round(p * 100)}%`;
const VIA_SHORT: Record<LeadVia, string> = {
  volunteer: "Walk-in",
  humint: "HUMINT",
  osint: "OSINT",
  sigint: "SIGINT",
  news: "News",
};

/** What each analyst aptitude does in the section's work (sim/intel/intel.ts, TASK_SKILLS). */
const APT_ROLES: Record<AnalystAptitude, string> = {
  osint: "Targeting anywhere, even without stations or agents. Records on candidates.",
  humint: "Finding source candidates. Targeting and evidence where we run agents.",
  sigint: "Targeting and evidence where one of our stations hears.",
  ci: "Weighs evidence when investigating. Vets candidates: fewer doubles.",
};
const TASK_KIND_NAMES: Record<SectionTaskKind, string> = {
  target: "Targeting",
  source: "Source requirement",
  lead: "Investigation",
};
const TASK_KIND_SHORT: Record<SectionTaskKind, string> = {
  target: "Targeting",
  source: "Sources",
  lead: "Investigating",
};
const TASK_RESULT: Record<SectionTaskKind, string> = {
  target: "next lead",
  source: "next candidate",
  lead: "next piece of evidence",
};
const APT_SHORT = Object.fromEntries(APTITUDES.analyst.map((a) => [a.id, a.short])) as Record<
  AnalystAptitude,
  string
>;
const APT_NAME = Object.fromEntries(APTITUDES.analyst.map((a) => [a.id, a.name])) as Record<
  AnalystAptitude,
  string
>;

/** The aptitudes a kind of task leans on, heaviest first: [aptitude, weight]. */
const weightsOf = (kind: SectionTaskKind) =>
  (Object.entries(TASK_SKILLS[kind]) as [AnalystAptitude, number][])
    .filter(([, w]) => w > 0)
    .sort((a, b) => b[1] - a[1]);

/** "HUMINT, then CI and OSINT". */
const leansOn = (kind: SectionTaskKind) => {
  const [first, ...rest] = weightsOf(kind).map(([a]) => APT_NAME[a]);
  return rest.length ? `${first}, then ${rest.join(" and ")}` : first!;
};

/** A kind of task's aptitudes as segmented bars, one segment per tenth of the weight. */
function Weights({ kind }: { kind: SectionTaskKind }) {
  return (
    <span className="apt-weights">
      {weightsOf(kind).map(([a, w]) => (
        <span key={a} className="apt-weight">
          <span className="apt-weight-name">{APT_SHORT[a]}</span>
          <span className="apt-segs">
            {Array.from({ length: Math.max(1, Math.round(w * 10)) }, (_, i) => (
              <span key={i} className={`apt-seg apt-${a}`} />
            ))}
          </span>
        </span>
      ))}
    </span>
  );
}

/** The lead analyst, and who would suit the task being worked. */
function LeadAnalyst() {
  const g = useGame();
  const command = useStore((s) => s.command);
  const people = staffAtWork(g, "analyst");
  const lead = staffLead(g, "analyst");
  const top = activeTask(g);
  const best = top ? bestLead(g, top.kind) : undefined;
  return (
    <div className="lead-box">
      <div className="kv">
        <span data-tip="One for the section: their skill on the task being worked (its weights over their aptitudes), over 50, multiplies every other analyst's. The best lead is whoever is best at the task.">
          Lead analyst
        </span>
        <select
          className="lead-select"
          value={lead?.id ?? ""}
          disabled={!people.length}
          onChange={(e) => command((s) => setStaffLead(s, "analyst", e.target.value || null))}
        >
          <option value="">No lead</option>
          {people.map((x) => (
            <option
              key={x.id}
              value={x.id}
            >{`${x.name} (${APTITUDES.analyst.map((a) => `${a.short} ${Math.floor(aptitude(x, a.id))}`).join(", ")})`}</option>
          ))}
        </select>
      </div>
      {top && best && people.length > 1 && (
        <p
          className={`small ${best.id === lead?.id ? "dim" : "warn-text"}`}
          data-tip={`${TASK_KIND_NAMES[top.kind]} leans on ${leansOn(top.kind)}`}
        >
          {best.id === lead?.id
            ? `${best.name} is the best lead for the current task.`
            : `Best lead for the current task: ${best.name}.`}
        </p>
      )}
    </div>
  );
}

interface Drag {
  id: string | null;
  /** Where it would land: before this place (0 to the queue's length). */
  at: number | null;
}

/** The section's queue, top first: drag a row to reprioritise. */
function TaskQueue() {
  const g = useGame();
  const command = useStore((s) => s.command);
  const tasks = g.section.tasks;
  const active = activeTask(g);
  const analysts = staffAtWork(g, "analyst").length;
  const [drag, setDrag] = useState<Drag>({ id: null, at: null });
  const dropAt = (i: number, e: React.DragEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return e.clientY > r.top + r.height / 2 ? i + 1 : i;
  };
  const rowDnd = (id: string, i: number): React.LiHTMLAttributes<HTMLLIElement> =>
    tasks.length < 2
      ? { className: "task-row" }
      : {
          draggable: true,
          className: `task-row rlist-drag${drag.id === id ? " dragging" : ""}${drag.id && drag.at === i ? " drop-before" : ""}${drag.id && drag.at === i + 1 && i === tasks.length - 1 ? " drop-after" : ""}`,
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
            const from = tasks.findIndex((t) => t.id === drag.id);
            const at = dropAt(i, e);
            if (from >= 0) {
              const to = at > from ? at - 1 : at;
              if (to !== from) command((s) => placeTask(s, drag.id!, to));
            }
            setDrag({ id: null, at: null });
          },
          onDragEnd: () => setDrag({ id: null, at: null }),
        };
  return (
    <>
      <h4
        className="section-title"
        data-tip="The whole section works the top task it can. A task with nothing to work on passes the effort down. Finished tasks leave the queue; targeting runs until removed."
      >
        Tasks <span className="tab-count">{tasks.length}</span>
      </h4>
      {!analysts && <p className="small warn-text">No analysts at work. Hire some at a base.</p>}
      {!tasks.length ? (
        <p className="small dim">The section has no tasks. Add one below.</p>
      ) : (
        <ol className="list task-list">
          {tasks.map((t, i) => {
            const idle = idleWhy(g, t);
            const working = t === active;
            const eta = working ? taskEta(g, t) : null;
            const lead = t.kind === "lead" ? leadById(g, t.leadId) : undefined;
            const kase = lead ? caseOf(g, lead) : undefined;
            const best = bestLead(g, t.kind);
            const detail =
              t.kind === "source"
                ? `${t.found} of ${REQUIREMENT_LEADS} candidates`
                : lead && kase
                  ? `${pct(confidence(g, lead))} confidence · ${kase.evidence.length} of ${MAX_EVIDENCE} pieces`
                  : null;
            return (
              <li key={t.id} {...rowDnd(t.id, i)}>
                <span className="task-line">
                  <span className="task-num">{i + 1}</span>
                  <span className="task-name">{taskWords(g, t)}</span>
                </span>
                <span className="task-status">
                  {working ? (
                    <span className="tag tag-good">Working</span>
                  ) : idle ? (
                    <span
                      className="td-dim"
                      data-tip="Its share of the effort goes on down the queue"
                    >
                      {idle}
                    </span>
                  ) : (
                    <span className="td-dim">Waiting</span>
                  )}
                  {working && eta !== null && (
                    <span className="td-dim">
                      {TASK_RESULT[t.kind]} in {timeLeft(eta * DAY)}
                    </span>
                  )}
                  {detail && <span className="td-dim">{detail}</span>}
                </span>
                <span className="progress">
                  <span
                    style={{ width: `${Math.min(100, (100 * t.points) / TASK_POINTS[t.kind])}%` }}
                  />
                </span>
                <span
                  className="task-skills"
                  data-tip={`${TASK_KIND_NAMES[t.kind]} leans on ${leansOn(t.kind)}.${best ? ` Best lead: ${best.name}.` : ""}`}
                >
                  <Weights kind={t.kind} />
                </span>
                <span className="task-remove">
                  <ActionButton
                    mini
                    icon="close"
                    label=""
                    tip={["Remove from the queue. Progress toward its next result is lost."]}
                    onClick={() => command((s) => removeTask(s, t.id))}
                  />
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
}

/** Adding a task: targeting a house or region, or a source requirement. Leads are investigated from their own panel. */
function NewTask() {
  const g = useGame();
  const command = useStore((s) => s.command);
  const [kind, setKind] = useState<"target" | "source">("target");
  const [scope, setScope] = useState("");
  const [asset, setAsset] = useState<AssetKind>("informant");
  const [regionId, setRegionId] = useState("");
  const groups = [...new Set(REGIONS.map((r) => r.group))];
  const regionOptions = groups.map((grp) => (
    <optgroup key={grp} label={grp}>
      {REGIONS.filter((r) => r.group === grp).map((r) => (
        <option key={r.id} value={r.id}>
          {r.name}
        </option>
      ))}
    </optgroup>
  ));
  const [sk, sid] = scope.split(":");
  return (
    <>
      <h4 className="section-title">New task</h4>
      <div className="lead-box req-box new-task">
        <select
          className="lead-select"
          value={kind}
          onChange={(e) => setKind(e.target.value as "target" | "source")}
        >
          <option value="target">Targeting</option>
          <option value="source">Source requirement</option>
        </select>
        {kind === "target" ? (
          <select className="lead-select" value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="">Where?</option>
            <optgroup label="A house (all its homelands)">
              {BLOODLINES.filter((b) => !g.bloodlines[b.id]?.destroyedAt).map((b) => (
                <option key={b.id} value={`house:${b.id}`}>
                  {b.name}
                </option>
              ))}
            </optgroup>
            {groups.map((grp) => (
              <optgroup key={grp} label={grp}>
                {REGIONS.filter((r) => r.group === grp).map((r) => (
                  <option key={r.id} value={`region:${r.id}`}>
                    {r.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        ) : (
          <>
            <select
              className="lead-select"
              value={asset}
              onChange={(e) => setAsset(e.target.value as AssetKind)}
            >
              {(Object.keys(ASSET_KINDS) as AssetKind[]).map((k) => (
                <option key={k} value={k}>
                  {ASSET_KINDS[k].name}
                </option>
              ))}
            </select>
            <select
              className="lead-select"
              value={regionId}
              onChange={(e) => setRegionId(e.target.value)}
            >
              <option value="">Where?</option>
              {regionOptions}
            </select>
          </>
        )}
        <ActionButton
          icon="findings"
          label="Add"
          blocker={(kind === "target" ? scope : regionId) ? null : "Choose where."}
          tip={
            kind === "target"
              ? [
                  "Look for signs of the houses' activity: turns up leads. A house: its activity across its homelands. A region: anything there, with whatever collection we have.",
                  `Leans on ${leansOn("target")}.`,
                ]
              : [
                  `Put forward ${REQUIREMENT_LEADS} ${ASSET_KINDS[asset].name.toLowerCase()} candidates there, as source leads to make contact with: ${ASSET_KINDS[asset].gives}.`,
                  `Leans on ${leansOn("source")}.`,
                ]
          }
          onClick={() =>
            command((s) =>
              kind === "target"
                ? addTarget(s, { kind: sk as "house" | "region", id: sid! })
                : addSource(s, asset, regionId),
            )
          }
        />
      </div>
      <p className="small dim">To investigate a lead, open it and choose Investigate.</p>
    </>
  );
}

/** What each aptitude does, and which tasks lean on it. */
function AptitudeRoles() {
  return (
    <>
      <h4 className="section-title">Aptitudes</h4>
      <div className="apt-roles">
        {APTITUDES.analyst.map((a) => (
          <div key={a.id} className="apt-role">
            <span className={`apt-role-name apt-${a.id}`}>{a.name}</span>
            <span className="small">{APT_ROLES[a.id as AnalystAptitude]}</span>
          </div>
        ))}
        {(["target", "source", "lead"] as const).map((k) => (
          <div key={k} className="apt-role" data-tip={`Leans on ${leansOn(k)}`}>
            <span className="apt-role-name">{TASK_KIND_SHORT[k]}</span>
            <Weights kind={k} />
          </div>
        ))}
      </div>
    </>
  );
}

/** The section's controls: its lead, adding a task, and what each aptitude is for (the queue is beside it). */
function SectionControls() {
  return (
    <>
      <LeadAnalyst />
      <NewTask />
      <AptitudeRoles />
    </>
  );
}

/** Every open lead, most likely real first. A row shows it on the globe. */
function LeadList() {
  const g = useGame();
  const close = useStore((s) => s.closeOverlay);
  const focusOn = useStore((s) => s.focusOn);
  const selectRegion = useStore((s) => s.selectRegion);
  const leads = [...g.leads].sort((a, b) => confidence(g, b) - confidence(g, a));
  const working = activeTask(g);
  const show = (l: Lead) => {
    close();
    globe()?.flyTo(l.pos, 2.2);
    selectRegion(l.regionId, l.pos);
    focusOn({ kind: "lead", id: l.id });
  };
  return (
    <>
      <h4 className="section-title">
        Open leads <span className="tab-count">{leads.length}</span>
      </h4>
      {!leads.length ? (
        <p className="small dim">
          No leads open. Task the section with targeting a house or a region.
        </p>
      ) : (
        <div className="table section-leads">
          <div className="tr">
            <span className="th">Lead</span>
            <span className="th">From</span>
            <span className="th">Confidence estimate</span>
            <span className="th">Evidence</span>
            <span className="th">Cold in</span>
          </div>
          {leads.map((l) => {
            const c = confidence(g, l);
            const ev = caseOf(g, l)?.evidence ?? [];
            return (
              <button
                key={l.id}
                className={`tr row-button${working?.kind === "lead" && working.leadId === l.id ? " on" : ""}`}
                onClick={() => show(l)}
                data-tip="Show it on the globe"
              >
                <span className="td-name">
                  {l.title}
                  {working?.kind === "lead" && working.leadId === l.id ? (
                    <span className="tag tag-good lead-tag">Working</span>
                  ) : leadTask(g, l.id) ? (
                    <span className="tag lead-tag">Queued</span>
                  ) : null}
                  {l.missionId ? <span className="tag lead-tag">Team sent</span> : null}
                </span>
                <span className="td-dim">{VIA_SHORT[l.via]}</span>
                <span className="intel">
                  <span className={`intel-bar conf${c >= 0.7 ? " high" : c < 0.35 ? " low" : ""}`}>
                    <span style={{ width: pct(c) }} />
                  </span>
                  {pct(c)}
                </span>
                <span className="td-dim">
                  {ev.length
                    ? `${ev.filter((e) => e.supports).length} for, ${ev.filter((e) => !e.supports).length} against`
                    : "none yet"}
                </span>
                <span className="td-dim">{timeLeft(l.expiresAt - g.time)}</span>
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}

export function BloodlinesScreen() {
  const g = useGame();
  const tab = useStore((s) => s.bloodlinesTab);
  const open = useStore((s) => s.openBloodlines);
  // Start on the line we know most about that still stands.
  const [picked, setPicked] = useState<string>(
    () =>
      [...BLOODLINES]
        .filter((b) => !g.bloodlines[b.id]?.destroyedAt)
        .sort((a, c) => knowledgeOf(g, c.id) - knowledgeOf(g, a.id))[0]?.id ?? BLOODLINES[0]!.id,
  );
  return (
    <div className="control-section bloodlines-view">
      <header className="control-sub">
        <nav className="rtabs">
          <button
            className={`rtab${tab === "section" ? " on" : ""}`}
            onClick={() => open("section")}
          >
            <Icon name="findings" size={18} />
            Section
          </button>
          <button
            className={`rtab${tab === "sources" ? " on" : ""}`}
            onClick={() => open("sources")}
          >
            <Icon name="asset" size={18} />
            Sources
          </button>
          <button className={`rtab${tab === "houses" ? " on" : ""}`} onClick={() => open("houses")}>
            <Icon name="bloodlines" size={18} />
            Houses
          </button>
        </nav>
        {tab === "houses" && (
          <span className="td-dim">
            {ACT_NAMES[g.story.act]} ·{" "}
            {g.story.act === 1 && "Agnes and the Serpenta Sigil are our quarry, and far beyond us."}
            {g.story.act === 2 && "Break the lesser sigils to reopen Europe."}
            {g.story.act === 3 && "Europe is open. Find Agnes and end it at Montségur."}
          </span>
        )}
      </header>
      {tab === "sources" ? (
        <SourcesTab />
      ) : tab === "section" ? (
        <div className="research-body">
          <div className="panel rlist-panel">
            <SectionControls />
          </div>
          <div className="panel rdetail-panel">
            <TaskQueue />
            <LeadList />
          </div>
        </div>
      ) : (
        <div className="research-body">
          <div className="panel rlist-panel">
            <ul className="list">
              {BLOODLINES.map((b) => (
                <LineRow
                  key={b.id}
                  id={b.id}
                  selected={picked === b.id}
                  onPick={() => setPicked(b.id)}
                />
              ))}
            </ul>
          </div>
          <div className="panel rdetail-panel">
            <Line id={picked} />
          </div>
        </div>
      )}
    </div>
  );
}
