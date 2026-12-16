// The Archive: the lore, to read (docs/design/story.md, "Elders and chronicles"). The houses'
// files, the write-ups of the lore topics researched, the cardinal's dispatches; only what has
// been learned (sim/campaign/archive.ts). Nothing here is acted on.
import { ARCHIVE } from "../../../data/archive";
import { bloodlineById } from "../../../data/bloodlines";
import { CARDINAL, ELDERS } from "../../../data/people";
import { PORTION_MARKS, projectById } from "../../../data/research";
import {
  archiveDispatches,
  archiveHouses,
  archiveKeys,
  archiveResearch,
  hasAdversary,
  houseFile,
  type ArchiveKey,
} from "../../../sim/campaign/archive";
import { ActionButton } from "../../components/ActionButton";
import { Icon, type IconName } from "../../components/Icon";
import { Portrait } from "../../components/Portrait";
import { useGame, useStore } from "../../store";
import { Para, SectionFile } from "./sources/file";
import { AdversaryFile } from "./AdversaryFile";

const ORG = "Ordo Potestatis Vera · The Archive";

function Row({
  k,
  icon,
  name,
  note,
  selected,
}: {
  k: ArchiveKey;
  icon?: IconName;
  name: string;
  note?: string;
  selected: boolean;
}) {
  const open = useStore((s) => s.openArchive);
  return (
    <li>
      <button className={`rlist-row${selected ? " on" : ""}`} onClick={() => open(k)}>
        {icon && <Icon name={icon} size={18} />}
        <span className="rlist-body">
          <span className="rlist-name">{name}</span>
          {note && <span className="rlist-note">{note}</span>}
        </span>
      </button>
    </li>
  );
}

function HouseDossier({ id }: { id: string }) {
  const g = useGame();
  const f = houseFile(g, id);
  const b = bloodlineById(id)!;
  const elder = ELDERS[id]!;
  let n = 0;
  return (
    <SectionFile
      level="opv"
      org={ORG}
      title={b.name}
      meta={<span>{f.named ? `${elder.name}, ${elder.title}` : "Its eldest: unknown"}</span>}
    >
      {f.told && (
        <div className="archive-portrait">
          <Portrait person={elder} size="md" />
        </div>
      )}
      {f.entries.map((e) => (
        <Para key={e.title} n={++n} head={e.title}>
          {e.text.split("\n\n").map((t, i) =>
            i ? (
              <span key={i} className="dossier-cont">
                {t}
              </span>
            ) : (
              t
            ),
          )}
        </Para>
      ))}
      {f.lineage && (
        <Para n={++n} head="Lineage" mark="CDF">
          {f.lineage}
        </Para>
      )}
      {f.words && (
        <Para n={++n} head="In the elder's words">
          “{f.words}”
        </Para>
      )}
    </SectionFile>
  );
}

function ResearchFile({ id }: { id: string }) {
  const p = projectById(id)!;
  const a = ARCHIVE[id]!;
  const level = a.classification ?? p.classification ?? "restricted";
  const mark = PORTION_MARKS[level];
  return (
    <SectionFile
      level={level}
      org={ORG}
      title={p.name}
      meta={<span>{a.subject}</span>}
      actions={<ResearchLink id={id} />}
    >
      {a.paras.map((x, i) => (
        <Para key={x.head} n={i + 1} head={x.head} mark={mark}>
          {x.text}
        </Para>
      ))}
    </SectionFile>
  );
}

/** Back to the topic's final report. */
function ResearchLink({ id }: { id: string }) {
  const openResearch = useStore((s) => s.openResearch);
  return (
    <ActionButton
      icon="research"
      label="The final report"
      tip={["The topic's findings, in Research"]}
      onClick={() => openResearch(id)}
    />
  );
}

function Dispatch({ n }: { n: number }) {
  const g = useGame();
  const d = archiveDispatches(g)[n]!;
  return (
    <SectionFile
      level="opv"
      org={`${CARDINAL.name} · the reserve channel`}
      title={d.title}
      meta={
        <>
          <span>Dispatch from Europe</span>
          <span>{`No. ${n + 1}`}</span>
        </>
      }
    >
      {d.body.split("\n\n").map((t, i) => (
        <Para key={i} n={i + 1}>
          {t}
        </Para>
      ))}
    </SectionFile>
  );
}

function FileView({ k }: { k: ArchiveKey }) {
  if (k === "adversary") return <AdversaryFile />;
  const [kind, id] = k.split(":") as [string, string];
  if (kind === "house") return <HouseDossier id={id} />;
  if (kind === "research") return <ResearchFile id={id} />;
  return <Dispatch n={Number(id)} />;
}

export function ArchiveScreen() {
  const g = useGame();
  const item = useStore((s) => s.archiveItem);
  const keys = archiveKeys(g);
  const shown = item && keys.includes(item) ? item : keys[0];
  const houses = archiveHouses(g);
  const research = archiveResearch(g);
  const dispatches = archiveDispatches(g);
  return (
    <div className="control-section archive-view">
      <div className="research-body">
        <nav className="panel rlist-panel rlist">
          {hasAdversary(g) && (
            <>
              <h4 className="section-title">Adversary</h4>
              <ul className="list">
                <Row
                  k="adversary"
                  icon="interrogate-vampire"
                  name="The Adversary"
                  note={`${Object.keys(g.adversary).length} ranks met`}
                  selected={shown === "adversary"}
                />
              </ul>
            </>
          )}
          <h4 className="section-title">
            Houses <span className="tab-count">{houses.length}</span>
          </h4>
          <ul className="list">
            {houses.map((f) => (
              <Row
                key={f.id}
                k={`house:${f.id}`}
                icon="bloodlines"
                name={bloodlineById(f.id)!.name}
                note={f.named ? ELDERS[f.id]!.name : undefined}
                selected={shown === `house:${f.id}`}
              />
            ))}
          </ul>
          {research.length > 0 && (
            <>
              <h4 className="section-title">
                Research <span className="tab-count">{research.length}</span>
              </h4>
              <ul className="list">
                {research.map((id) => (
                  <Row
                    key={id}
                    k={`research:${id}`}
                    icon="archives"
                    name={projectById(id)!.name}
                    note={ARCHIVE[id]!.subject}
                    selected={shown === `research:${id}`}
                  />
                ))}
              </ul>
            </>
          )}
          {dispatches.length > 0 && (
            <>
              <h4 className="section-title">
                Dispatches <span className="tab-count">{dispatches.length}</span>
              </h4>
              <ul className="list">
                {dispatches.map((d, i) => (
                  <Row
                    key={d.title}
                    k={`dispatch:${i}`}
                    icon="findings"
                    name={d.title}
                    note={`From ${CARDINAL.short}`}
                    selected={shown === `dispatch:${i}`}
                  />
                ))}
              </ul>
            </>
          )}
        </nav>
        <div className="panel rdetail-panel">
          {shown ? <FileView k={shown} /> : <p className="prose dim">Nothing on file yet.</p>}
        </div>
      </div>
    </div>
  );
}
