// Per-agent equipment in the UI: the base's armoury (X-COM style: pick an
// operative, drag and drop between their loadout and the stock), the
// operative's profile, gear icons, the courier.
import { isAmmo } from "../../data/ammo";
import { ITEM_IDS, ITEMS, profileOf, type ItemId } from "../../data/equipment";
import { KIT } from "../../data/kit";
import {
  agentProfile,
  carried,
  fromArmoury,
  gearOf,
  kitStores,
  moveGear,
  PLAINCLOTHES_PROFILE,
  postureOf,
  unloadGear,
  stockAt,
  toArmoury,
  toArmouryBlocker,
  type Stock,
} from "../../sim/people/equipment";
import { holdOf, stow, stowBlocker } from "../../sim/base/transfers";
import { placeName } from "../../sim/missions/flight";
import { canPut, cloneGear, moveWithin, slotTakes, stackCap } from "../../sim/people/inventory";
import { isReady, type Agent, type Installation, isDeployed } from "../../sim/core/state";
import { airlineDays, COURIER_FEE, courierBlocker, sendByCourier } from "../../sim/base/transfers";
import { countRooms } from "../../sim/base/building";
import { useState } from "react";
import { money } from "../format";
import { agentName } from "../status";
import { useGame, useStore } from "../store";
import { Stepper } from "./Stepper";
import { ActionButton } from "./ActionButton";
import { Icon, itemGlyph } from "./Icon";
import { Inventory, StatSheet, type Ref, type StoreView } from "./Inventory";
import { traitsOf, traitValue } from "../status";

/** An operative's profile as a segmented bar: green while it passes for plainclothes, red beyond. */
export function ProfileBar({ n, max = 12 }: { n: number; max?: number }) {
  return (
    <span
      className="profile-bar"
      data-tip={`Profile ${n}: ${n === 0 ? "nothing shows" : n <= PLAINCLOTHES_PROFILE ? "armed, but it passes for plainclothes" : "tactical: nobody mistakes it for anything else"}`}
    >
      {Array.from({ length: Math.max(max, n) }, (_, i) => (
        <i key={i} className={i < n ? (i < PLAINCLOTHES_PROFILE ? "on" : "on loud") : ""} />
      ))}
      <b>{n}</b>
    </span>
  );
}

/** How many a drag from a store carries: a stack of rounds (all of one lifted from a hold), else one. */
const dragCount = (r: { store: string; item: ItemId; count?: number }, have: number) =>
  isAmmo(r.item) ? (r.count ?? Math.min(have, stackCap(r.item))) : 1;

/** Moving things between an agent's loadout and the stores within reach (the armoury, their jet's
 *  hold): what's allowed, and doing it. Between two stores (at home, the armoury and the hold) it loads
 *  or unloads the jet, as on its sheet. */
function useStoreMoves(a: Agent, stores: Stock[]) {
  const command = useStore((s) => s.command);
  const g = useGame();
  const gear = gearOf(a);
  const byId = new Map(stores.map((x) => [x.id, x]));
  /** Between the armoury and a hold: how many go into the hold (negative: out of it), and the jet. */
  const across = (from: { store: string; item: ItemId; count?: number }, to: { store: string }) => {
    const src = byId.get(from.store);
    const n = src ? dragCount(from, src.count(from.item)) : 0;
    return to.store === "armoury" ? { craft: from.store, n: -n } : { craft: to.store, n };
  };
  const blocker = (from: Ref, to: Ref, split = false): string | null => {
    if ("floor" in from || "floor" in to) return "Not here";
    if ("store" in from && "store" in to) {
      if (from.store === to.store) return "";
      const x = across(from, to);
      return stowBlocker(g, x.craft, from.item, x.n);
    }
    if ("store" in to) return "store" in from ? "" : toArmouryBlocker(g, a.id, from, to.store);
    if ("store" in from) {
      // Rounds: a stack onto the gun loads it, onto a stack of their own kind merges (fromArmoury says if not).
      if (isAmmo(from.item))
        return "slot" in to && to.slot !== "weapon" ? "That doesn't go there" : null;
      if ("slot" in to) return slotTakes(to.slot, from.item) ? null : "That doesn't go there";
      return canPut(gear, from.item, to) ? null : "It doesn't fit there";
    }
    return moveWithin(cloneGear(gear), from, to, split);
  };
  const onMove = (from: Ref, to: Ref, split = false) => {
    if ("floor" in from || "floor" in to) return;
    if ("store" in from) {
      if ("store" in to) {
        const x = across(from, to);
        command((s) => stow(s, x.craft, from.item, x.n));
      } else command((s) => fromArmoury(s, a.id, from.item, to, from.store));
    } else if ("store" in to) command((s) => toArmoury(s, a.id, from, to.store));
    else command((s) => moveGear(s, a.id, from, to, split));
  };
  const onUnload = () => command((s) => unloadGear(s, a.id));
  return { gear, blocker, onMove, onUnload };
}

/** A store as the inventory draws it: the armoury a stack a kind, a hold its grid. */
export function storeView(st: Stock, note = true): StoreView {
  return {
    id: st.id,
    name: st.craft ? `${st.craft.name}'s hold` : "The armoury",
    items: ITEM_IDS.filter((x) => x !== "knife" && st.count(x) > 0).map((x) => ({
      item: x,
      count: st.count(x),
      ...(note ? { note: `profile ${profileOf(x)}` } : {}),
    })),
    ...(st.craft ? { grid: holdOf(st.craft.kind) } : {}),
  };
}

/** The equip panel: an operative's loadout over the stores within reach, and the profile it gives them. */
function Equip({ a }: { a: Agent }) {
  const g = useGame();
  // At home the base's armoury (and their jet's hold, if it's home too); aboard a jet away, its hold.
  const at = kitStores(g, a.id);
  const away = typeof at === "string" ? at : null;
  const stores = typeof at === "string" ? [] : at.stores;
  const { gear, blocker, onMove, onUnload } = useStoreMoves(a, stores);
  const craft = stores.find((x) => x.craft)?.craft;
  const home = stores.some((x) => x.id === "armoury");
  const profile = agentProfile(a);
  return (
    <Inventory
      gear={gear}
      blocker={away ? () => away : blocker}
      onMove={onMove}
      onUnload={away ? undefined : onUnload}
      stores={stores.map((x) => storeView(x))}
      sheet={
        <StatSheet
          rows={[
            ["Health", `${Math.round(a.hp)}/${a.vitality}`],
            ...traitsOf("operator")
              .filter((x) => x.id !== "vitality")
              .map((x): [string, string] => [x.name, `${traitValue(a, x.id)}`]),
            ["Missions", `${a.missions}`],
            ["Kills", `${a.kills}`],
          ]}
        />
      }
      header={
        <>
          <span className="loadout-head">
            <b>{agentName(a)}</b>
            <span
              className="loadout-profile"
              data-tip="Everything they carry goes with them. Each item adds to their profile: more for each civilian who sees them, and thralls spot them further off. A team's posture (civilian, plainclothes, tactical) follows from the highest profile in it."
            >
              Profile <ProfileBar n={profile} /> {KIT[postureOf([a])].name}
            </span>
          </span>
          {away && (
            <span>{away} Their kit changes at home, or aboard their aircraft between jobs.</span>
          )}
          {craft && !home && (
            <span>
              Aboard {craft.name} in {placeName(g, craft)}: kit comes from the hold, and what goes
              back takes room in it.
            </span>
          )}
          {craft && home && <span>Aboard {craft.name}: its hold is beside the armoury.</span>}
        </>
      }
    />
  );
}

/** The operatives at a base, to pick one to equip. */
function Roster({ base, chosen }: { base: Installation; chosen?: Agent }) {
  const g = useGame();
  const openBase = useStore((s) => s.openBase);
  const here = g.agents.filter((x) => x.baseId === base.id);
  return (
    <nav className="armoury-roster">
      <h4 className="section-title">
        Operatives <span className="tab-count">{here.length}</span>
      </h4>
      {here.length === 0 && <p className="small dim">Nobody stationed here.</p>}
      <ul className="list">
        {here.map((a) => {
          const away = isDeployed(g, a);
          return (
            <li key={a.id}>
              <button
                className={`rlist-row${chosen?.id === a.id ? " on" : ""}`}
                onClick={() => openBase(base.id, "armoury", a.id)}
              >
                <span className="rlist-body">
                  <span className="rlist-line">
                    <span className="rlist-name">{agentName(a)}</span>
                    {away && (
                      <span className="rlist-eta">
                        {g.aircraft.find((c) => c.aboard.includes(a.id))?.name ?? "away"}
                      </span>
                    )}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** What an agent carries, as icons; "knife only" when nothing is in the hand. */
export function GearIcons({ a }: { a: Agent }) {
  const c = carried(a);
  return (
    <span className="gear-icons">
      {[c.weapon, c.armour, c.helmet, ...c.stowed.map((x) => x.item)]
        .filter((x): x is ItemId => !!x)
        .map((x, i) => (
          <span key={i} title={ITEMS[x].name}>
            <Icon name={itemGlyph(x)} size={14} />
          </span>
        ))}
      {c.weapon === "knife" && (
        <span className="warn-text" data-tip="Nothing in the hand: kit them out in the Armoury">
          knife only
        </span>
      )}
    </span>
  );
}

/** A base's armoury: equip the operatives here (X-COM style, drag and drop, two loadouts each).
 *  Equipment is ordered on the dark web. */
export function Armoury({ base, item }: { base: Installation; item?: string }) {
  const g = useGame();
  const openMarket = useStore((s) => s.openMarket);
  const here = g.agents.filter((x) => x.baseId === base.id);
  const chosen = here.find((x) => x.id === item) ?? here.find((x) => !isDeployed(g, x)) ?? here[0];
  return (
    <>
      <div className="armoury-equip">
        <Roster base={base} chosen={chosen} />
        {chosen ? (
          <Equip key={chosen.id} a={chosen} />
        ) : (
          <p className="prose dim">No operatives stationed here.</p>
        )}
      </div>
      <div className="build-actions">
        <ActionButton
          icon="market"
          label="Order equipment on dark web"
          blocker={storageBlocker(base)}
          tip={[`Shipped to ${base.name} in 40 hours`]}
          onClick={() => openMarket(base.id)}
        />
      </div>
    </>
  );
}

/** Why nothing can be shipped to a base, or null. */
const storageBlocker = (base: Installation) =>
  countRooms(base, "storage") ? null : `${base.name} has no storage. Build one in Construction.`;

/** Items that may go by courier (trauma kits; no weapons) to another base. */
export function Courier({ base }: { base: Installation }) {
  const g = useGame();
  const command = useStore((s) => s.command);
  const others = g.installations.filter(
    (i) => i.kind === "base" && i.id !== base.id && isReady(g, i),
  );
  const [to, setTo] = useState(others[0]?.id ?? "");
  const [n, setN] = useState<Partial<Record<ItemId, number>>>({});
  const sendable = ITEM_IDS.filter((x) => ITEMS[x].courier && stockAt(base, x) > 0);
  if (!others.length || !sendable.length) return null;
  const items = Object.fromEntries(
    sendable.map((x) => [x, Math.min(n[x] ?? 0, stockAt(base, x))]),
  ) as Partial<Record<ItemId, number>>;
  const count = Object.values(items).reduce((t: number, k) => t + (k ?? 0), 0);
  return (
    <div className="transfer">
      <h4 className="section-title">Send by courier</h4>
      <p className="small dim">
        Only what may cross a border in a parcel: no weapons, no armour (those go aboard our own
        aircraft).
      </p>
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
      {sendable.map((x) => (
        <div key={x} className="kv">
          <span>
            {ITEMS[x].name} ({stockAt(base, x)})
          </span>
          <Stepper
            value={items[x] ?? 0}
            max={stockAt(base, x)}
            onChange={(k) => setN({ ...n, [x]: k })}
          />
        </div>
      ))}
      <ActionButton
        icon="buy"
        label={`Send ${count || ""} by courier`}
        blocker={courierBlocker(g, base.id, to, items)}
        tip={[
          `${money(COURIER_FEE)} an item · ${airlineDays(g, base.id, to)} day${airlineDays(g, base.id, to) === 1 ? "" : "s"}`,
        ]}
        onClick={() => {
          command((s) => sendByCourier(s, base.id, to, items), "Sent.");
          setN({});
        }}
      />
    </div>
  );
}
