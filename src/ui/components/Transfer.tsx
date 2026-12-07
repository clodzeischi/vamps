// Moving people and cargo (docs/design/base.md): loading one of our aircraft
// at its base (who and what is aboard; flying it anywhere is its "Fly to"), the
// airline between bases, and what's aboard an aircraft, for the segmented load bar.
import { useState } from "react";
import { STAFF } from "../../data/installations";
import { ITEM_IDS, ITEM_LOAD, ITEMS, type ItemId } from "../../data/equipment";
import { stockAt } from "../../sim/people/equipment";
import { questioning } from "../../sim/base/research";
import {
  isReady,
  type Aircraft,
  type GameState,
  type Installation,
  agentById,
} from "../../sim/core/state";
import {
  AIRLINE_FEE,
  airlineBlocker,
  airlineDays,
  capacityOf,
  itemCount,
  itemLoad,
  LOAD,
  loadAircraft,
  loadBlocker,
  movablePeople,
  sendByAirline,
} from "../../sim/base/transfers";
import { money } from "../format";
import { agentName } from "../status";
import { useGame, useStore } from "../store";
import { Stepper } from "./Stepper";
import { ActionButton } from "./ActionButton";
import { LoadBar, type LoadItem } from "./LoadBar";

/** Everything aboard an aircraft, for the load bar (tissue samples weigh nothing). */
export function aboardItems(g: GameState, c: Aircraft): LoadItem[] {
  const people = c.aboard
    .map((id): LoadItem | null => {
      const a = agentById(g, id);
      if (a) return { id, load: LOAD.person, label: agentName(a), kind: "operative" };
      const p = g.staff.find((x) => x.id === id);
      return p ? { id, load: LOAD.person, label: p.name, kind: p.role } : null;
    })
    .filter((x): x is LoadItem => !!x);
  const cap = (c.cargo?.captives ?? []).map((x): LoadItem => ({
    id: x.id,
    load: LOAD.captive,
    label: `Captive ${x.kind}`,
    kind: "bio",
  }));
  const crates = Object.entries(c.cargo?.items ?? {})
    .filter(([x]) => itemLoad(x as ItemId) > 0)
    .flatMap(([x, n]) =>
      Array.from({ length: n ?? 0 }, (_, k): LoadItem => ({
        id: `${x}${k}`,
        load: itemLoad(x as ItemId),
        label: ITEMS[x as ItemId].name,
        kind: "kit",
      })),
    );
  return [...people, ...cap, ...crates];
}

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

/** Who and what is aboard an aircraft at its base: its crew and anyone riding along, captives and
 *  armoury crates. Operatives stay aboard as its crew; what it carries is unloaded where it lands. */
export function LoadPanel({ base, aircraft }: { base: Installation; aircraft: Aircraft }) {
  const g = useGame();
  const command = useStore((s) => s.command);
  const [picked, setPicked] = useState<string[]>(aircraft.aboard);
  const [caps, setCaps] = useState<string[]>((aircraft.cargo?.captives ?? []).map((x) => x.id));
  const [kitPick, setKitPick] = useState<Partial<Record<ItemId, number>>>(
    aircraft.cargo?.items ?? {},
  );
  const held = aircraft.cargo?.items ?? {};
  const aboardIds = new Set(aircraft.aboard);
  const people: Movable[] = [
    ...g.agents.filter((a) => aboardIds.has(a.id)).map((p): Movable => ({ kind: "agent", p })),
    ...g.staff.filter((p) => aboardIds.has(p.id)).map((p): Movable => ({ kind: "staff", p })),
    ...movablePeople(g, base.id).filter((x) => !aboardIds.has(x.p.id)),
  ];
  const ids = picked.filter((id) => people.some((x) => x.p.id === id));
  const captives = [
    ...(aircraft.cargo?.captives ?? []),
    ...(base.captives ?? []).filter((x) => !questioning(g, x.id)),
  ];
  const capIds = caps.filter((id) => captives.some((x) => x.id === id));
  const have = (x: ItemId) => stockAt(base, x) + (held[x] ?? 0);
  const stocked = ITEM_IDS.filter((x) => have(x) > 0 && itemLoad(x) > 0);
  const kitN = (x: ItemId) => Math.min(kitPick[x] ?? 0, have(x));
  const crates = Object.fromEntries(
    stocked.map((x) => [x, kitN(x)]).filter(([, n]) => (n as number) > 0),
  ) as Partial<Record<ItemId, number>>;
  const pick = { captives: capIds, items: crates };
  const same =
    ids.length === aircraft.aboard.length &&
    ids.every((id) => aboardIds.has(id)) &&
    capIds.length === (aircraft.cargo?.captives.length ?? 0) &&
    stocked.every((x) => kitN(x) === (held[x] ?? 0));
  return (
    <div className="transfer">
      <LoadBar
        items={loadItems(people, ids, captives, capIds, stocked, kitN)}
        capacity={capacityOf(aircraft.kind)}
      />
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
      <BioCargo
        captives={captives}
        capIds={capIds}
        toggleCaptive={(id) => setCaps(toggled(capIds, id))}
      />
      {stocked.length > 0 && (
        <details className="kit-cargo">
          <summary className="small">
            Armoury crates ({ITEM_LOAD} of capacity each)
            {itemCount(crates) ? `: ${itemCount(crates)} chosen` : ""}
          </summary>
          <div className="people-pick">
            {stocked.map((x) => (
              <span key={x} style={{ display: "contents" }}>
                <span />
                <span>
                  {ITEMS[x].name} ({have(x)})
                </span>
                <Stepper
                  value={kitN(x)}
                  max={have(x)}
                  onChange={(k) => setKitPick({ ...kitPick, [x]: k })}
                >
                  <button
                    className="mini"
                    disabled={kitN(x) >= have(x)}
                    onClick={() => setKitPick({ ...kitPick, [x]: have(x) })}
                  >
                    all
                  </button>
                </Stepper>
              </span>
            ))}
          </div>
        </details>
      )}
      <ActionButton
        icon={aircraft.kind}
        label="Load"
        blocker={same ? "Nothing changed." : loadBlocker(g, aircraft.id, ids, pick)}
        tip={[
          "Operatives aboard are its crew: they go wherever it flies.",
          "Staff, captives and crates get off at the next base it lands at.",
        ]}
        onClick={() => command((s) => loadAircraft(s, aircraft.id, ids, pick), "Loaded.")}
      />
    </div>
  );
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const toggled = (list: string[], id: string) =>
  list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

type Movable = ReturnType<typeof movablePeople>[number];
type Captive = NonNullable<Installation["captives"]>[number];

/** Everything chosen, as the load bar shows it: people, captives, crates. */
function loadItems(
  people: Movable[],
  ids: string[],
  captives: Captive[],
  capIds: string[],
  stocked: ItemId[],
  kitN: (x: ItemId) => number,
): LoadItem[] {
  return [
    ...people
      .filter((x) => ids.includes(x.p.id))
      .map((x): LoadItem => ({
        id: x.p.id,
        load: LOAD.person,
        label: x.kind === "agent" ? agentName(x.p) : x.p.name,
        kind: x.kind === "agent" ? "operative" : x.p.role,
      })),
    ...captives
      .filter((x) => capIds.includes(x.id))
      .map((x): LoadItem => ({
        id: x.id,
        load: LOAD.captive,
        label: `Captive ${x.kind}`,
        kind: "bio",
      })),
    ...stocked.flatMap((x) =>
      Array.from({ length: kitN(x) }, (_, k): LoadItem => ({
        id: `${x}-${k}`,
        load: ITEM_LOAD,
        label: ITEMS[x].name,
        kind: "kit",
      })),
    ),
  ];
}

/** Captives, for an aircraft to carry. */
function BioCargo({
  captives,
  capIds,
  toggleCaptive,
}: {
  captives: Captive[];
  capIds: string[];
  toggleCaptive: (id: string) => void;
}) {
  if (!captives.length) return null;
  return (
    <div className="people-pick">
      {captives.map((x) => (
        <label key={x.id} style={{ display: "contents" }}>
          <input
            type="checkbox"
            checked={capIds.includes(x.id)}
            onChange={() => toggleCaptive(x.id)}
          />
          <span>
            Captive {x.kind}, taken in {x.city}
          </span>
          <span className="td-dim">needs a cell</span>
        </label>
      ))}
    </div>
  );
}
