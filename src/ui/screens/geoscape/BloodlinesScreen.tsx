// The six bloodlines. A list on the left; the chosen line on the right: its
// elder, how far up its network we have climbed (nests, den clues, dens, the
// lair: sim/intel/networks.ts), and what we know of it, one marked paragraph
// that grows with every raid, snatch or questioning (data/lore.ts).
import { SourcesTab } from "./SourcesTab";
import { ASSET_KINDS, type AssetKind } from "../../../sim/intel/humint";
import {
  REQUIREMENT_LEADS,
  REQUIREMENT_POINTS,
  requirementWords,
  setRequirement,
} from "../../../sim/intel/requirements";
import { useState } from "react";
import { BANDS, SILVER, WEAKNESSES } from "../../../data/strains";
import { strainView } from "../../../sim/campaign/strains";
import { FEEDING, feedingOf } from "../../../sim/campaign/feeding";
import { LeadVia, leadById, siteById } from "../../../sim/core/state";
import { setStaffLead, staffAtWork, staffLead } from "../../../sim/people/personnel";
import { AGNES, BLOODLINES, bloodlineById } from "../../../data/bloodlines";
import { LORE } from "../../../data/lore";
import { CLASSIFICATION_WORDS, LINEAGES } from "../../../data/research";
import { ELDER_BIO_INTEL, ELDER_NAME_INTEL, ELDERS } from "../../../data/people";

import { REGIONS, regionById } from "../../../data/regions";
import { isDormant, lairLocked } from "../../../sim/campaign/bloodlines";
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
import {
  caseOf,
  collection,
  confidence,
  MAX_EVIDENCE,
  sectionPace,
  setFind,
} from "../../../sim/intel/intel";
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
 * What the house's dens gave up, held at our bases: captive vampires to
 * interrogate, phones and laptops to exploit (DOMEX). An operator at the base
 * takes it on; what comes out is what the den knew of the lair.
 */
function DenTake({ id }: { id: string }) {
  const g = useGame();
  const held = materials(g).filter((m) => m.bloodline === id);
  if (!held.length) return null;
  return (
    <div className="climb den-take">
      <h4 className="section-title">
        <Icon name="interrogate-vampire" size={14} /> What its dens gave up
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
  const what =
    m.kind === "interrogation" ? `Vampire taken in ${m.city}` : `Phones and laptops from ${m.city}`;
  const verb = m.kind === "interrogation" ? "Interrogate" : "DOMEX";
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
              m.kind === "interrogation"
                ? "Days in the room with it: it will lie, bargain and try their mind."
                : "Days of document and media exploitation: cracking the locks, reading the messages, mapping who called whom.",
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
      <article className="report mark-opv">
        <div className="report-mark">[{CLASSIFICATION_WORDS.opv}]</div>
        <p className="prose">
          {known.length ? known.map((e) => e.text).join(" ") : "Nothing yet."}
        </p>
      </article>
    </section>
  );
}

const pct = (p: number) => `${Math.round(p * 100)}%`;
const VIA_SHORT: Record<LeadVia, string> = {
  volunteer: "Volunteer",
  humint: "HUMINT",
  osint: "OSINT",
  sigint: "SIGINT",
  news: "News",
};

/** The section: who works it, what it looks for (Find), and the lead it is working (Fix). */
function SectionControls() {
  const g = useGame();
  const command = useStore((s) => s.command);
  const people = staffAtWork(g, "analyst");
  const lead = staffLead(g, "analyst");
  const pace = sectionPace(g);
  const sec = g.section;
  const fixing = sec?.fixing ? leadById(g, sec.fixing) : undefined;
  const scope = sec?.find ? `${sec.find.kind}:${sec.find.id}` : "";
  const one = sec?.find?.kind === "region" ? sec.find.id : null;
  const col = one ? collection(g, one, pace) : null;
  const groups = [...new Set(REGIONS.map((r) => r.group))];
  const house = sec?.find?.kind === "house" ? sec.find.id : null;
  const quiet =
    house && g.bloodlines[house]?.destroyedAt
      ? "That house is destroyed: nothing left to find."
      : house && isDormant(g, house)
        ? "Agnes runs nothing while the Vatican is held: nothing stirs there now. Look at a lesser house."
        : null;
  return (
    <>
      <div className="lead-box">
        <div className="kv">
          <span data-tip="One for the Order: their aptitudes, over 50, multiply every other analyst's">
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
      </div>
      <h4 className="section-title">Find</h4>
      <div
        className="lead-box"
        data-tip="Where the analysts look for signs of activity. A house: all its homelands. A region: deeper, with whatever collection we have there."
      >
        <select
          className="lead-select"
          value={scope}
          onChange={(e) => {
            const [kind, id] = e.target.value.split(":");
            command((s) => setFind(s, kind ? { kind: kind as "house" | "region", id: id! } : null));
          }}
        >
          <option value="">Nowhere (fix only)</option>
          <optgroup label="A house">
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
      </div>
      {quiet && <p className="small warn-text">{quiet}</p>}
      {sec?.find && !quiet && (
        <>
          {col && (
            <div className="kv kv-block">
              <span>Collection</span>
              <span>
                OSINT always{col.sigint > 0 ? " · SIGINT: a station hears it" : " · no SIGINT"}
                {col.humint > 0 ? " · HUMINT: our agents" : " · no HUMINT"}
              </span>
            </div>
          )}
        </>
      )}
      <SourceRequirement />
      <h4 className="section-title">Fix</h4>
      {fixing ? (
        <div className="kv">
          <span>Working</span>
          <span>
            {fixing.title} · {pct(confidence(g, fixing))} real ·{" "}
            {caseOf(g, fixing)?.evidence.length ?? 0} of {MAX_EVIDENCE} pieces
          </span>
        </div>
      ) : (
        <p className="small dim">
          No lead being worked. Choose one from the list, then Work this lead.
        </p>
      )}
    </>
  );
}

/** Asking the analysts for a kind of source in a region: "find me a facilitator in South China". */
function SourceRequirement() {
  const g = useGame();
  const command = useStore((s) => s.command);
  const req = g.section?.requirement ?? null;
  const [asset, setAsset] = useState<AssetKind>(req?.asset ?? "facilitator");
  const [regionId, setRegionId] = useState(req?.regionId ?? "");
  const groups = [...new Set(REGIONS.map((r) => r.group))];
  return (
    <>
      <h4
        className="section-title"
        data-tip="Tell the analysts who you need and where. They put forward candidates as source leads: make contact with them like any other source. Shares Find's effort while it runs."
      >
        Source requirement
      </h4>
      {req ? (
        <>
          <div className="kv">
            <span>Tasked</span>
            <span>
              {requirementWords(req)} · {req.found} of {REQUIREMENT_LEADS} candidates
            </span>
          </div>
          <div className="kv">
            <span>Next candidate</span>
            <span className="req-bar">
              <span
                className="req-fill"
                style={{
                  width: `${Math.min(100, (100 * g.section.reqPoints) / REQUIREMENT_POINTS)}%`,
                }}
              />
            </span>
          </div>
          <div className="row">
            <ActionButton
              icon="close"
              label="Stand down"
              tip={["The analysts go back to Find."]}
              onClick={() => command((s) => setRequirement(s, null))}
            />
          </div>
        </>
      ) : (
        <div className="lead-box req-box">
          <select
            className="lead-select"
            value={asset}
            onChange={(e) => setAsset(e.target.value as AssetKind)}
          >
            {(Object.keys(ASSET_KINDS) as AssetKind[]).map((k) => (
              <option key={k} value={k} title={ASSET_KINDS[k].gives}>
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
            {groups.map((grp) => (
              <optgroup key={grp} label={grp}>
                {REGIONS.filter((r) => r.group === grp).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <ActionButton
            icon="asset"
            label="Task"
            blocker={regionId ? null : "Choose a region."}
            tip={[
              `Find ${ASSET_KINDS[asset].name.toLowerCase()} candidates: ${ASSET_KINDS[asset].gives}.`,
            ]}
            onClick={() =>
              command(
                (s) => setRequirement(s, { asset, regionId }),
                `Analysts tasked: ${requirementWords({ asset, regionId })}.`,
              )
            }
          />
        </div>
      )}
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
        <p className="small dim">No leads open. Point the section at a house or a region.</p>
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
                className={`tr row-button${g.section?.fixing === l.id ? " on" : ""}`}
                onClick={() => show(l)}
                data-tip="Show it on the globe"
              >
                <span className="td-name">
                  {l.title}
                  {g.section?.fixing === l.id ? (
                    <span className="tag tag-good lead-tag">Working</span>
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
