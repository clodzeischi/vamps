// Moving people between bases by airline (docs/design/base.md). Loading one of our aircraft is
// its sheet in the hangar (base/Hangars.tsx).
import { useState } from "react";
import { STAFF } from "../../data/installations";
import { isReady, type Installation } from "../../sim/core/state";
import {
  AIRLINE_FEE,
  airlineBlocker,
  airlineDays,
  movablePeople,
  sendByAirline,
} from "../../sim/base/transfers";
import { money } from "../format";
import { agentName } from "../status";
import { useGame, useStore } from "../store";
import { ActionButton } from "./ActionButton";

/** People sent to another base by airline. */
export function TransferPanel({ base }: { base: Installation }) {
  const g = useGame();
  const command = useStore((s) => s.command);
  const others = g.installations.filter(
    (i) => i.kind === "base" && i.id !== base.id && isReady(g, i),
  );
  const [to, setTo] = useState(others[0]?.id ?? "");
  const [picked, setPicked] = useState<string[]>([]);
  if (!others.length) return <p className="small dim">No other base to send anyone to.</p>;
  const people = movablePeople(g, base.id);
  const ids = picked.filter((id) => people.some((x) => x.p.id === id));
  const target = others.find((b) => b.id === to);
  return (
    <div className="transfer">
      <div className="kv">
        <span>To</span>
        <select value={to} onChange={(e) => setTo(e.target.value)}>
          {others.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </div>
      <div className="people-pick">
        {people.map((x) => (
          <label key={x.p.id} style={{ display: "contents" }}>
            <input
              type="checkbox"
              checked={ids.includes(x.p.id)}
              onChange={() => setPicked(toggled(ids, x.p.id))}
            />
            <span>{x.kind === "agent" ? agentName(x.p) : x.p.name}</span>
            <span className="td-dim">
              {x.kind === "agent" ? "Operative" : STAFF[x.p.role].name}
            </span>
          </label>
        ))}
      </div>
      <ActionButton
        icon="bases"
        label={`Send by airline to ${target?.name ?? "…"}`}
        blocker={airlineBlocker(g, base.id, to, ids)}
        tip={[
          `${money(AIRLINE_FEE)} a head · ${plural(airlineDays(g, base.id, to), "day")}`,
          "Unarmed. Their beds move with them.",
        ]}
        onClick={() => {
          command((s) => sendByAirline(s, base.id, to, ids), "On their way.");
          setPicked([]);
        }}
      />
    </div>
  );
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const toggled = (list: string[], id: string) =>
  list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
