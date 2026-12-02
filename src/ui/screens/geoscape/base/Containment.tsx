// Containment: the cells at a base and who is in them. Each detainee's file (interrogation, turning,
// release) is in Intelligence, Sources.
import { FACILITIES } from "../../../../data/installations";
import { stageOf } from "../../../../sim/intel/interrogation";
import { facilityCount } from "../../../../sim/people/personnel";
import { questioning } from "../../../../sim/base/research";
import { type Installation } from "../../../../sim/core/state";
import { formatDate } from "../../../../sim/core/time";
import { money } from "../../../format";
import { useGame, useStore } from "../../../store";
import { bloodlineName } from "./shared";

export function Containment({ base }: { base: Installation }) {
  const g = useGame();
  const openSource = useStore((s) => s.openSource);
  const captives = base.captives ?? [];
  const n = facilityCount(base, "containment");
  const cells = n * FACILITIES.containment.holds!;
  return (
    <>
      <p className="prose dim">
        Cells for thralls and vampires taken alive. The laboratory studies them (on the Research
        screen); each has a file in Intelligence, Sources, where they are interrogated, turned,
        released or destroyed.
        {n > 0 && ` Upkeep ${money(n * FACILITIES.containment.upkeep!)} a month, full or empty.`}
      </p>
      <div className="cells">
        {Array.from({ length: cells }, (_, i) => {
          const c = captives[i];
          if (!c)
            return (
              <div key={i} className="cell empty">
                <span className="bay-num">Cell {i + 1}</span>
                <span className="td-dim">Empty</span>
              </div>
            );
          const vampire = c.kind === "vampire";
          return (
            <div key={c.id} className={`cell ${c.kind}`}>
              <span className="bay-num">Cell {i + 1}</span>
              <span className="bay-name">
                {vampire ? "Vampire" : "Thrall"} of {bloodlineName(c.bloodline)}
              </span>
              <span className="td-dim">
                taken in {c.city}, {formatDate(c.takenAt)}
                {questioning(g, c.id) ? " · being questioned" : ""}
                {stageOf(c) === "broken"
                  ? " · broken"
                  : stageOf(c) === "flipped"
                    ? " · turned"
                    : ""}
              </span>
              <span className="cell-actions">
                <button className="mini" onClick={() => openSource(c.id)}>
                  File
                </button>
              </span>
            </div>
          );
        })}
      </div>
    </>
  );
}
