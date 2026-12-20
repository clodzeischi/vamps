// The six bloodlines. A list on the left; the chosen line on the right: its
// elder, how far up its network we have climbed (nests, den clues, dens, the
// lair: sim/intel/networks.ts), and what we know of it, one marked paragraph
// that grows with every raid, snatch or questioning (data/lore.ts).
import { SourcesTab } from "./SourcesTab";
import { ASSET_KINDS, type AssetKind } from "../../../sim/intel/humint";
import { REQUIREMENT_LEADS } from "../../../sim/intel/requirements";
import {
  activeTask,
  addInvestigation,
  addSource,
  addTarget,
  idleWhy,
  leadTask,
  placeTask,
  removeTask,
  taskPoints,
  addTalent,
  taskEta,
  taskWords,
  talentWords,
} from "../../../sim/intel/section";
import { roleName, TALENT_LEADS, TALENT_STAY_DAYS } from "../../../sim/people/talent";
import { DAY } from "../../../sim/core/time";
import type { SectionTaskKind } from "../../../sim/core/state";
import {
  APTITUDES,
  aptitudeIds,
  ROLES,
  type Aptitude,
  type AnalystAptitude,
  type Role,
} from "../../../data/aptitudes";
import { useState } from "react";
import { BANDS, SILVER, WEAKNESSES } from "../../../data/strains";
import { strainView } from "../../../sim/campaign/strains";
import { FEEDING, feedingOf } from "../../../sim/campaign/feeding";
import { LeadVia, leadById, siteById } from "../../../sim/core/state";
import { staffAtWork } from "../../../sim/people/personnel";
import { AGNES, BLOODLINES, bloodlineById } from "../../../data/bloodlines";
import { ClassBanner } from "./sources/file";
import { ELDER_BIO_INTEL, ELDER_NAME_INTEL, ELDERS } from "../../../data/people";

import { REGIONS, regionById } from "../../../data/regions";
import { lairLocked } from "../../../sim/campaign/bloodlines";
import { standingLieutenant } from "../../../sim/campaign/fronts";
import { houseFile } from "../../../sim/campaign/archive";
import {
  CLUES_PER_DEN,
  densFound,
  densRaided,
  knowledgeOf,
  lairPinpointed,
} from "../../../sim/intel/networks";
import { fileOf, materials } from "../../../sim/intel/exploit";
import { domexStatus } from "./sources/DomexFile";
import { ACT_NAMES } from "../../../sim/campaign/story";
import type { GameState, Lead, NetSite } from "../../../sim/core/state";
import {
  caseOf,
  confidence,
  investigateBlocker,
  MAX_EVIDENCE,
  sectionPace,
  TASK_SKILLS,
} from "../../../sim/intel/intel";
import {
  JobSkills,
  leansOn,
  QueueRow,
  readyBases,
  TeamStrip,
  useQueueDrag,
  WorkQueue,
} from "./work";
import { formatDate } from "../../../sim/core/time";
import { timeLeft } from "../../format";
import { ActionButton } from "../../components/ActionButton";
import { Icon } from "../../components/Icon";
import { Portrait } from "../../components/Portrait";
import { globe } from "../../globe";
import { useGame, useStore } from "../../store";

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
  if (lairLocked(g, id) && k.net && lairPinpointed(g, id)) return "lair out of reach";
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
            : lockedLair && lairPinpointed(g, id)
              ? "pinpointed, but out of reach for now"
              : narrowed && lairNs
                ? `somewhere in ${regionById(lairNs.regionId)?.name ?? "its homelands"}: ${
                    standingLieutenant(g, id)
                      ? `${bloodlineById(standingLieutenant(g, id)!)?.name ?? "its lieutenant"} knows the rest`
                      : "one of its dens will tell us the rest"
                  }`
                : "hidden"}
        </span>
      </div>
    </div>
  );
}

/**
 * What the house's dens gave up, held at our bases: phones and laptops, each in its owner's file in
 * Sources (DOMEX is attributed to a person), where an operator is put on them. Here, where it stands.
 */
function DenTake({ id }: { id: string }) {
  const g = useGame();
  const openSource = useStore((s) => s.openSource);
  const held = materials(g).filter((m) => m.bloodline === id);
  if (!held.length) return null;
  return (
    <div className="climb den-take">
      <h4 className="section-title">
        <Icon name="domex" size={14} /> What its dens gave up
      </h4>
      {held.map((m) => (
        <div key={m.id} className="take-row">
          <span className="take-what">
            {`The ${m.city} lieutenant's phones and laptops`}
            <span className="td-dim"> · {domexStatus(g, m)}</span>
          </span>
          <ActionButton
            mini
            label="File"
            tip={["Their owner's file, in Sources: put an operator on them there."]}
            onClick={() => openSource(fileOf(g, m))}
          />
        </div>
      ))}
    </div>
  );
}

/** Its strain as far as we know it: sequenced (confirmed), seen in battle (suspected), or rumoured. */
function Weaknesses({ id }: { id: string }) {
  const g = useGame();
  const v = strainView(g, id);
  const fed = g.research.done.includes("feral-neuropathology") ? feedingOf(g, id) : null;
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
        ? "Seen in battle; its Analysis would give the number"
        : `Analyse the house, or watch silver hit one of ${short}'s vampires`;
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
                ? WEAKNESSES[w.id].built
                  ? WEAKNESSES[w.id].effect
                  : `${WEAKNESSES[w.id].effect.replace(/\.$/, "")} (needs gear not made yet).`
                : "Analyse the house, or see it at work in battle"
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
      {v.rumours && (
        <div
          className="climb-row"
          data-tip="From its Analysis: the records' folklore garbles everything; one is true"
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
  const openArchive = useStore((s) => s.openArchive);
  const onFile = houseFile(g, id).entries.length > 0;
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

      {onFile && (
        <ActionButton
          icon="archives"
          label="Its file in the Archive"
          tip={["Its history, its elder, how it works today: what we have learned"]}
          onClick={() => openArchive(`house:${id}`)}
        />
      )}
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
const TASK_RESULT: Record<SectionTaskKind, string> = {
  target: "next lead",
  source: "next candidate",
  talent: "next specialist",
  lead: "next piece of evidence",
};
const TASK_ICON: Record<SectionTaskKind, "findings" | "asset" | "lead" | "hire"> = {
  target: "findings",
  source: "asset",
  talent: "hire",
  lead: "lead",
};
const leans = (kind: SectionTaskKind) => leansOn(TASK_SKILLS[kind]);
/** The section's total on an aptitude: its analysts' sum, lifted by research. */
const analystScore = (g: GameState) => {
  const { on, analysts } = sectionPace(g);
  return (id: Aptitude) => on(id as AnalystAptitude) * analysts;
};

/** The section's queue, top first, alike the research and workshop queues: drag a row to reprioritise. */
function TaskQueue() {
  const g = useGame();
  const command = useStore((s) => s.command);
  const tasks = g.section.tasks;
  const active = activeTask(g);
  const on = analystScore(g);
  const drag = useQueueDrag(
    tasks.map((t) => t.id),
    (id, to) => command((s) => placeTask(s, id, to)),
  );
  return (
    <WorkQueue
      count={tasks.length}
      tip="The whole section works the top task it can. A task with nothing to work on passes the effort down. Finished tasks leave the queue; targeting runs until removed."
      empty="The section has no tasks. Queue one on the left."
    >
      {tasks.map((t, i) => {
        const idle = idleWhy(g, t);
        const working = t === active;
        const eta = working ? taskEta(g, t) : null;
        const lead = t.kind === "lead" ? leadById(g, t.leadId) : undefined;
        const kase = lead ? caseOf(g, lead) : undefined;
        const detail =
          t.kind === "source"
            ? `${t.found} of ${REQUIREMENT_LEADS} candidates`
            : t.kind === "talent"
              ? `${t.found} of ${TALENT_LEADS} found`
              : lead && kase
                ? `${pct(confidence(g, lead))} confidence · ${kase.evidence.length} of ${MAX_EVIDENCE} pieces`
                : null;
        return (
          <QueueRow
            key={t.id}
            n={i + 1}
            icon={TASK_ICON[t.kind]}
            name={taskWords(g, t)}
            note={
              <>
                {working ? (
                  <span className="tag tag-good">Working</span>
                ) : idle ? (
                  <span data-tip="Its share of the effort goes on down the queue">{idle}</span>
                ) : null}
                {detail && <span> {detail}</span>}
              </>
            }
            skills={<JobSkills req={TASK_SKILLS[t.kind]} score={on} />}
            eta={
              working && eta !== null
                ? {
                    text: timeLeft(eta * DAY),
                    tip: `To the ${TASK_RESULT[t.kind]}, at today's section`,
                  }
                : idle
                  ? { text: "idle", tip: `${idle} Its share of the effort goes on down the queue.` }
                  : { text: "waiting", tip: "The section works the tasks above it first" }
            }
            progress={t.points / taskPoints(t)}
            progressTip={`Toward the ${TASK_RESULT[t.kind]}`}
            remove={{
              label: "Remove",
              tip: "Progress toward its next result is lost.",
              onClick: () => command((s) => removeTask(s, t.id)),
            }}
            drag={drag(t.id, i)}
          />
        );
      })}
    </WorkQueue>
  );
}

/** The two kinds of task the section is given here (leads are investigated from their own card). */
const TASK_KINDS = [
  {
    id: "target",
    label: "Targeting",
    tip: "Broad collection: look for signs of the houses' activity and turn up leads. A house: its activity across its homelands. A region: anything there, with whatever collection we have.",
  },
  {
    id: "source",
    label: "Source development",
    tip: `HUMINT: find ${REQUIREMENT_LEADS} candidates of a kind in a region, as source leads to make contact with and recruit.`,
  },
  {
    id: "talent",
    label: "Specialist",
    tip: `OSINT: find ${TALENT_LEADS} people of a role strong in one aptitude, from records and publications. They join the candidates on a base's Hiring tab and wait ${TALENT_STAY_DAYS} days.`,
  },
] as const;

/** Tasking the section: what kind of task (targeting, or developing a source), then its focus, each
 *  choice on its own row so nothing is squeezed. Leads are investigated from their own card below. */
function NewTask() {
  const g = useGame();
  const command = useStore((s) => s.command);
  const [kind, setKind] = useState<"target" | "source" | "talent">("target");
  const [role, setRole] = useState<Role>("scientist");
  const [apt, setApt] = useState<Aptitude>("biology");
  const [scope, setScope] = useState("");
  const [asset, setAsset] = useState<AssetKind>("informant");
  const [regionId, setRegionId] = useState("");
  const groups = [...new Set(REGIONS.map((r) => r.group))];
  const regionOptions = (prefix: string) =>
    groups.map((grp) => (
      <optgroup key={grp} label={grp}>
        {REGIONS.filter((r) => r.group === grp).map((r) => (
          <option key={r.id} value={`${prefix}${r.id}`}>
            {r.name}
          </option>
        ))}
      </optgroup>
    ));
  const [sk, sid] = scope.split(":");
  const where = kind === "target" ? scope : kind === "source" ? regionId : apt;
  return (
    <section className="task-form">
      <h4 className="section-title">Task the section</h4>
      <div className="chips task-kinds" role="radiogroup" aria-label="Kind of task">
        {TASK_KINDS.map((k) => (
          <button
            key={k.id}
            role="radio"
            aria-checked={kind === k.id}
            className={`chip${kind === k.id ? " on" : ""}`}
            data-tip={`${k.tip}\nLeans on ${leans(k.id)}.`}
            onClick={() => setKind(k.id)}
          >
            {k.label}
          </button>
        ))}
      </div>
      {kind === "talent" ? (
        <>
          <div className="task-field">
            <span className="task-label">Role</span>
            <div className="chips" role="radiogroup" aria-label="Role">
              {ROLES.map((r) => (
                <button
                  key={r}
                  role="radio"
                  aria-checked={role === r}
                  className={`chip${role === r ? " on" : ""}`}
                  onClick={() => {
                    setRole(r);
                    setApt(aptitudeIds(r)[0]!);
                  }}
                >
                  {roleName(r)}
                </button>
              ))}
            </div>
          </div>
          <div className="task-field">
            <span className="task-label">Skill</span>
            <div className="chips" role="radiogroup" aria-label="Aptitude">
              {APTITUDES[role].map((a) => (
                <button
                  key={a.id}
                  role="radio"
                  aria-checked={apt === a.id}
                  className={`chip${apt === a.id ? " on" : ""}`}
                  data-tip={`${a.name}: ${a.covers}`}
                  onClick={() => setApt(a.id)}
                >
                  {a.short}
                </button>
              ))}
            </div>
          </div>
        </>
      ) : kind === "target" ? (
        <label className="task-field">
          <span className="task-label">Focus</span>
          <select className="lead-select" value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="">Choose a house or region</option>
            <optgroup label="A house (all its homelands)">
              {BLOODLINES.filter((b) => !g.bloodlines[b.id]?.destroyedAt).map((b) => (
                <option key={b.id} value={`house:${b.id}`}>
                  {b.name}
                </option>
              ))}
            </optgroup>
            {regionOptions("region:")}
          </select>
        </label>
      ) : (
        <>
          <div className="task-field">
            <span className="task-label">Agent</span>
            <div className="chips" role="radiogroup" aria-label="Kind of agent">
              {(["informant", "facilitator", "pr"] as AssetKind[]).map((k) => (
                <button
                  key={k}
                  role="radio"
                  aria-checked={asset === k}
                  className={`chip${asset === k ? " on" : ""}`}
                  data-tip={`${ASSET_KINDS[k].name}: ${ASSET_KINDS[k].gives}.`}
                  onClick={() => setAsset(k)}
                >
                  {ASSET_KINDS[k].name.replace(/ agent$/, "")}
                </button>
              ))}
            </div>
          </div>
          <label className="task-field">
            <span className="task-label">Region</span>
            <select
              className="lead-select"
              value={regionId}
              onChange={(e) => setRegionId(e.target.value)}
            >
              <option value="">Choose a region</option>
              {regionOptions("")}
            </select>
          </label>
        </>
      )}
      <div className="task-go">
        <ActionButton
          icon="findings"
          label="Queue"
          blocker={where ? null : "Choose where."}
          tip={
            kind === "target"
              ? [
                  "Into the section's queue, below any investigations.",
                  `Leans on ${leans("target")}.`,
                ]
              : kind === "source"
                ? [
                    `Put forward ${REQUIREMENT_LEADS} ${ASSET_KINDS[asset].name.toLowerCase()} candidates there: ${ASSET_KINDS[asset].gives}.`,
                    `Leans on ${leans("source")}.`,
                  ]
                : [
                    `Find ${TALENT_LEADS} of them: ${talentWords(role, apt)}. They wait ${TALENT_STAY_DAYS} days on the Hiring tab.`,
                    `Leans on ${leans("talent")}.`,
                  ]
          }
          onClick={() =>
            command((s) =>
              kind === "target"
                ? addTarget(s, { kind: sk as "house" | "region", id: sid! })
                : kind === "source"
                  ? addSource(s, asset, regionId)
                  : addTalent(s, role, apt),
            )
          }
        />
      </div>
    </section>
  );
}

/** Every open lead, most likely real first, as a card: its name (shows it on the globe) and what
 *  to do with it, then where it came from, the confidence, the evidence and the time left. */
function LeadList() {
  const g = useGame();
  const command = useStore((s) => s.command);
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
    <section>
      <h4 className="section-title">
        Open leads <span className="tab-count">{leads.length}</span>
      </h4>
      {!leads.length ? (
        <p className="small dim">
          No leads open. Task the section with targeting a house or a region.
        </p>
      ) : (
        <ul className="lead-cards">
          {leads.map((l) => {
            const c = confidence(g, l);
            const ev = caseOf(g, l)?.evidence ?? [];
            const on = working?.kind === "lead" && working.leadId === l.id;
            const queued = !!leadTask(g, l.id);
            return (
              <li key={l.id} className={`lead-card${on ? " on" : ""}`}>
                <div className="lead-card-top">
                  <button
                    className="link-button lead-card-name"
                    onClick={() => show(l)}
                    data-tip="Show it on the globe"
                  >
                    {l.title}
                  </button>
                  {on ? (
                    <span className="tag tag-good">Working</span>
                  ) : queued ? (
                    <span className="tag">Queued</span>
                  ) : (
                    <ActionButton
                      mini
                      icon="findings"
                      label="Investigate"
                      blocker={investigateBlocker(g, l.id)}
                      tip={[
                        "Queue it for the section, above any targeting: each piece of evidence builds or breaks the case",
                        `Leans on ${leans("lead")}`,
                      ]}
                      onClick={() =>
                        command((s) => addInvestigation(s, l.id), "Queued for the section.")
                      }
                    />
                  )}
                </div>
                <div className="lead-card-facts small">
                  <span className="td-dim" data-tip="How it reached us">
                    {VIA_SHORT[l.via]}
                  </span>
                  <span className="intel" data-tip="The analysts' confidence that it is real">
                    <span
                      className={`intel-bar conf${c >= 0.7 ? " high" : c < 0.35 ? " low" : ""}`}
                    >
                      <span style={{ width: pct(c) }} />
                    </span>
                    {pct(c)}
                  </span>
                  <span className="td-dim" data-tip="Evidence for and against">
                    {ev.length
                      ? `${ev.filter((e) => e.supports).length} for, ${ev.filter((e) => !e.supports).length} against`
                      : "no evidence"}
                  </span>
                  <span className="td-dim" data-tip="Goes cold in">
                    {timeLeft(l.expiresAt - g.time)}
                  </span>
                  {l.missionId ? <span className="tag">Team sent</span> : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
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
            {g.story.act === 3 && "Europe is open. Find her castle and end it."}
          </span>
        )}
      </header>
      {tab === "sources" ? (
        <SourcesTab />
      ) : tab === "section" ? (
        <>
          <div className="work-body">
            <div className="panel rlist-panel">
              <NewTask />
              <LeadList />
            </div>
            <div className="panel rdetail-panel work-side">
              <TeamStrip
                role="analyst"
                people={staffAtWork(g, "analyst")}
                where="in the section"
                hireAt={readyBases(g)[0]}
                score={analystScore(g)}
                notes={APT_ROLES}
              />
              <TaskQueue />
            </div>
          </div>
        </>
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
