// The Intelligence screen's Sources tab (docs/design/covert.md, "Sources"):
// every source we run, agents, contacts and caught doubles, and the picked
// one's dossier, set out as the section's file on them: classification
// banners, numbered paragraphs with portion marks, the unknown left plainly
// unknown. Meetings are arranged from the foot of the file.
import { SubjectFile } from "./sources/DomexFile";
import { exploitOn, materials, ownerOf, subjectName } from "../../../sim/intel/exploit";
import { regionById } from "../../../data/regions";
import { bloodlineById } from "../../../data/bloodlines";
import { formatDate } from "../../../sim/core/time";
import { ASSET_KINDS, dismissAsset, withArticle, type Asset } from "../../../sim/intel/humint";
import {
  accessWords,
  arrangeMeeting,
  isCaught,
  meetingBlocker,
  motiveName,
  nextMeeting,
  PURPOSE_NAMES,
  riskWords,
  springTrap,
  usWords,
  valueWords,
  vampWords,
  type Purpose,
} from "../../../sim/intel/sources";
import { ActionButton } from "../../components/ActionButton";
import { ago, money } from "../../format";
import { globe } from "../../globe";
import { useGame, useStore } from "../../store";
import { Para, SectionFile } from "./sources/file";
import { DetaineeFile, detaineeName } from "./sources/DetaineeFile";
import { detainees, stageOf } from "../../../sim/intel/interrogation";

const PURPOSE_TIPS: Record<Purpose, string> = {
  intro: "Get to know them: fills in their file. Nothing asked of them yet.",
  develop: "More of their file, a better read on where they stand, maybe some intel.",
  pitch: "Ask them to work for us, for a fee. Goes better the more they trust us.",
  debrief: "What they have seen since we last met. Keeps them close.",
};

/** A cryptonym, fixed by the source's id: how the section refers to them on paper. */
const CRYPTONYMS = [
  "VESPER",
  "LANTERN",
  "COMPLINE",
  "THURIBLE",
  "CENSER",
  "PSALTER",
  "ROOD",
  "SEXTON",
  "NOCTURN",
  "MATINS",
  "LAUDS",
  "CHALICE",
  "AMBRY",
  "CRYPT",
  "BELFRY",
  "LECTERN",
  "VIGIL",
  "TAPER",
  "NAVE",
  "CLOISTER",
  "SCRIPTORIUM",
  "REREDOS",
  "PYX",
  "CORPORAL",
];
export function cryptonym(a: Asset): string {
  let h = 0;
  for (const ch of a.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `${CRYPTONYMS[h % CRYPTONYMS.length]}-${(h % 89) + 10}`;
}

const status = (a: Asset) => (isCaught(a) ? "Double" : a.stage === "agent" ? "Agent" : "Contact");

export function SourcesTab() {
  const g = useGame();
  const picked = useStore((s) => s.sourceId);
  const pick = useStore((s) => s.openSource);
  const groups: [string, Asset[]][] = [
    ["Agents", g.assets.filter((a) => a.stage === "agent" && !isCaught(a))],
    ["Contacts", g.assets.filter((a) => a.stage === "contact" && !isCaught(a))],
    ["Doubles", g.assets.filter(isCaught)],
  ];
  const held = detainees(g);
  // Seized devices whose owner we don't hold: subjects, each with a file of their own.
  const subjects = materials(g).filter((m) => !ownerOf(g, m));
  const det = held.find((x) => x.captive.id === picked);
  const sub = det ? undefined : subjects.find((m) => m.id === picked);
  const a = det || sub ? undefined : (g.assets.find((x) => x.id === picked) ?? g.assets[0]);
  const shown = det ?? (a || sub ? undefined : held[0]);
  const subject = sub ?? (a || shown ? undefined : subjects[0]);
  return (
    <div className="research-body">
      <div className="panel rlist-panel">
        {!g.assets.length && !held.length && !subjects.length && (
          <p className="small dim">
            No sources yet. Make contact from a source lead, look for one around a known nest or
            den, or task the section with a source requirement. Thralls and vampires taken alive are
            filed here too, and the den lieutenants whose phones we seize.
          </p>
        )}
        {groups
          .filter(([, xs]) => xs.length)
          .map(([name, xs]) => (
            <section key={name}>
              <h4 className="section-title">
                {name} <span className="tab-count">{xs.length}</span>
              </h4>
              <ul className="list">
                {xs.map((x) => (
                  <li key={x.id}>
                    <button
                      className={`rlist-row source-row ${x.stage}${isCaught(x) ? " caught" : ""}${x === a ? " on" : ""}`}
                      onClick={() => pick(x.id)}
                    >
                      <span className="rlist-body">
                        <span className="rlist-name">
                          {cryptonym(x)} <span className="dim">· {x.name}</span>
                        </span>
                        <span className="rlist-note">
                          {ASSET_KINDS[x.kind].name} · {x.role}, {x.city}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        {held.length > 0 && (
          <section>
            <h4 className="section-title">
              Detainees <span className="tab-count">{held.length}</span>
            </h4>
            <ul className="list">
              {held.map(({ captive: c, base }) => (
                <li key={c.id}>
                  <button
                    className={`rlist-row source-row detainee ${stageOf(c)}${shown?.captive === c ? " on" : ""}`}
                    onClick={() => pick(c.id)}
                  >
                    <span className="rlist-body">
                      <span className="rlist-name">{detaineeName(c)}</span>
                      <span className="rlist-note">
                        {bloodlineById(c.bloodline)?.short ?? "Unknown house"} · held at {base.name}
                        {g.interrogations.some((x) => x.captiveId === c.id) ? " · in session" : ""}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {subjects.length > 0 && (
          <section>
            <h4 className="section-title">
              Subjects <span className="tab-count">{subjects.length}</span>
            </h4>
            <ul className="list">
              {subjects.map((m) => (
                <li key={m.id}>
                  <button
                    className={`rlist-row source-row subject${subject === m ? " on" : ""}`}
                    onClick={() => pick(m.id)}
                  >
                    <span className="rlist-body">
                      <span className="rlist-name">{subjectName(m)}</span>
                      <span className="rlist-note">
                        {bloodlineById(m.bloodline)?.short ?? "Unknown house"} · devices at{" "}
                        {m.base.name}
                        {exploitOn(g, m.id) ? " · DOMEX" : ""}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      <div className="panel rdetail-panel">
        {a && <Dossier key={a.id} a={a} />}
        {shown && <DetaineeFile key={shown.captive.id} c={shown.captive} base={shown.base} />}
        {subject && <SubjectFile key={subject.id} m={subject} />}
      </div>
    </div>
  );
}

function Dossier({ a }: { a: Asset }) {
  const g = useGame();
  const command = useStore((s) => s.command);
  const focusOn = useStore((s) => s.focusOn);
  const close = useStore((s) => s.closeOverlay);
  const caught = isCaught(a);
  const risk = riskWords(a);
  const meeting = g.coverUps.find((c) => c.assetId === a.id && c.kind === "meeting");
  const region = regionById(a.regionId)?.name ?? a.regionId;

  /** Shows a job on the globe (to pick the handler there). */
  const showJob = (id: string) => {
    close();
    globe()?.flyTo(a.pos);
    focusOn({ kind: "coverup", id });
  };
  const arrange = (p: Purpose) => {
    let id: string | null = null;
    command((s) => {
      const c = arrangeMeeting(s, a.id, p);
      if (typeof c === "string") return c;
      id = c.id;
      return null;
    });
    if (id) showJob(id);
  };

  let n = 0;
  return (
    <SectionFile
      level="opv"
      className={caught ? "caught" : ""}
      title={`Source file: ${cryptonym(a)}`}
      meta={
        <>
          <span>File HS-{a.id.replace(/\D/g, "").padStart(5, "0")}</span>
          <span>Opened {formatDate(a.metAt)}</span>
          <span className={`dossier-status ${caught ? "bad" : a.stage}`}>{status(a)}</span>
        </>
      }
      actions={
        <>
          {meeting ? (
            <ActionButton
              primary
              icon="status-covert"
              label={meeting.startedAt ? "Meeting under way" : "Meeting arranged"}
              tip={[meeting.title]}
              onClick={() => showJob(meeting.id)}
            />
          ) : caught ? (
            <ActionButton
              primary
              icon="shoot"
              label="Spring their trap"
              tip={[
                "Their next meeting becomes a lead for an armed team: sweep the ground, take whoever comes, and them.",
              ]}
              onClick={() => command((s) => springTrap(s, a.id))}
            />
          ) : (
            <>
              <ActionButton
                primary
                icon="status-covert"
                label={PURPOSE_NAMES[nextMeeting(a)]}
                blocker={meetingBlocker(g, a.id, nextMeeting(a))}
                tip={[PURPOSE_TIPS[nextMeeting(a)], "One handler, a day or two"]}
                onClick={() => arrange(nextMeeting(a))}
              />
              {a.stage === "contact" && (
                <ActionButton
                  icon="recruit"
                  label="Make the pitch"
                  blocker={meetingBlocker(g, a.id, "pitch")}
                  tip={[PURPOSE_TIPS.pitch]}
                  onClick={() => arrange("pitch")}
                />
              )}
            </>
          )}
          <ActionButton
            icon="map"
            label="On the map"
            tip={["Where they live and work"]}
            onClick={() => {
              close();
              globe()?.flyTo(a.pos);
            }}
          />
          <ActionButton
            icon="close"
            label={a.stage === "agent" ? "Let go" : "Close the file"}
            tip={[
              a.stage === "agent"
                ? "Stop paying them; they stop working for us"
                : "Stop developing them",
            ]}
            onClick={() => command((s) => dismissAsset(s, a.id))}
          />
        </>
      }
    >
      <Para n={++n} head="Identity">
        {a.name}, {a.age}, {a.female ? "female" : "male"}.{" "}
        {a.role.replace(/^./, (c) => c.toUpperCase())}, {a.city} ({region}).
      </Para>
      <Para n={++n} head="Pattern of life" unknown={!a.known.habits}>
        {a.habits}
      </Para>
      <Para n={++n} head="Access" unknown={!a.known.access}>
        {accessWords(g, a)}.
      </Para>
      <Para n={++n} head="Motivation" unknown={!a.known.motive}>
        {motiveName(a.motive)}.
      </Para>
      <Para n={++n} head="Disposition" unknown={!a.read.vamps && !a.read.us}>
        Toward the houses:{" "}
        {a.read.vamps ? vampWords(a.read.vamps).toLowerCase() : "not yet established"}. Toward the
        Order: {a.read.us ? usWords(a.read.us).toLowerCase() : "not yet established"}.
      </Para>
      <Para n={++n} head="Assessment">
        Value: {valueWords(a)}. Reliability:{" "}
        <span className={risk.tone}>{risk.text.toLowerCase()}</span>.
      </Para>
      <Para n={++n} head="Handling">
        {a.meetings
          ? `${a.meetings} meeting${a.meetings > 1 ? "s" : ""}; the last ${ago(g.time - a.lastMet)}.`
          : "Not yet met."}{" "}
        {a.stage === "agent"
          ? `Recruited ${formatDate(a.recruitedAt)}; works for us as ${withArticle(ASSET_KINDS[a.kind].name.toLowerCase())} at ${money(a.monthly)} a month.`
          : `Once recruited, would work for us as ${withArticle(ASSET_KINDS[a.kind].name.toLowerCase())}.`}
      </Para>
      {caught && (
        <Para n={++n} head="Counterintelligence">
          Working for the house. Their next meeting can be turned on them.
        </Para>
      )}
    </SectionFile>
  );
}
