// Per-agent equipment in the UI: the base's armoury (X-COM style: pick an
// operative, drag and drop between their loadout and the stock), the
// operative's profile, gear icons, the courier.
import { isAmmo } from "../../data/ammo";
import { ITEM_IDS, ITEMS, type ItemId } from "../../data/equipment";
import { KIT, type KitId } from "../../data/kit";
import type { HoldOrder } from "../../sim/base/load";
import {
  agentProfile,
  carried,
  fromArmoury,
  gearOf,
  issueBest,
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
import {
  arrangeBlocker,
  arrangeHold,
  holdMoveBlocker,
  holdOf,
  moveInHold,
  packHold,
  stow,
  stowBlocker,
} from "../../sim/base/transfers";
import { placeName } from "../../sim/missions/flight";
import { canPut, cloneGear, moveWithin, slotTakes, stackCap } from "../../sim/people/inventory";
import { isReady, type Agent, type Installation } from "../../sim/core/state";
import { operativesWith } from "../../sim/people/personnel";
import { airlineDays, COURIER_FEE, courierBlocker, sendByCourier } from "../../sim/base/transfers";
import { Fragment, useState } from "react";
import { money } from "../format";
import { agentName } from "../status";
import { useGame, useStore } from "../store";
import { Stepper } from "./Stepper";
import { ActionButton } from "./ActionButton";
import { Icon, itemGlyph } from "./Icon";
import {
  holdCell,
  holdMove,
  Inventory,
  InventoryWindow,
  StatSheet,
  coldBoxView,
  type Ref,
  type StoreView,
} from "./Inventory";
import { traitsOf, traitValue } from "../status";

/** An operative's profile as a segmented bar: green while it passes for plainclothes, red beyond. */
export function ProfileBar({ n, max = 12 }: { n: number; max?: number }) {
  return (
    <span
      className="profile-bar"
      data-tip={`Profile ${n}: ${n === 0 ? "nothing shows" : n <= PLAINCLOTHES_PROFILE ? "armed, but it passes for plainclothes" : "tactical, and nobody mistakes it for anything else"}`}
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
/** The hold cell a store end of a drag is at, if it's a hold's. */
const cellOf = (r: Ref) => ("store" in r && r.x !== undefined ? { x: r.x, y: r.y! } : undefined);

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
      const within = holdMove(from.store, from, to);
      if (within) return holdMoveBlocker(g, from.store, within.from, within.to);
      if (from.store === to.store) return "";
      const x = across(from, to);
      return stowBlocker(g, x.craft, from.item, x.n, holdCell(x.craft, from, to));
    }
    if ("store" in to)
      return "store" in from ? "" : toArmouryBlocker(g, a.id, from, to.store, cellOf(to));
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
        const within = holdMove(from.store, from, to);
        if (within) return command((s) => moveInHold(s, from.store, within.from, within.to));
        const x = across(from, to);
        command((s) => stow(s, x.craft, from.item, x.n, holdCell(x.craft, from, to)));
      } else command((s) => fromArmoury(s, a.id, from.item, to, from.store, cellOf(from)));
    } else if ("store" in to) command((s) => toArmoury(s, a.id, from, to.store, cellOf(to)));
    else command((s) => moveGear(s, a.id, from, to, split));
  };
  const onUnload = () => command((s) => unloadGear(s, a.id));
  return { gear, blocker, onMove, onUnload };
}

/** A store as the inventory draws it: the armoury a stack a kind, a hold its grid (`command`: with its
 *  Optimize and Sort buttons). */
export function storeView(
  st: Stock,
  command?: ReturnType<typeof useStore.getState>["command"],
  g?: ReturnType<typeof useGame>,
): StoreView {
  return {
    id: st.id,
    name: st.craft ? `${st.craft.name}'s hold` : "The armoury",
    items: ITEM_IDS.filter((x) => x !== "knife" && st.count(x) > 0).map((x) => ({
      item: x,
      count: st.count(x),
    })),
    ...(st.craft
      ? {
          grid: holdOf(st.craft),
          laid: packHold(st.craft, st.craft.cargo?.items).laid.map(({ p, x, y }) => ({
            item: p.item,
            count: p.count,
            x,
            y,
          })),
          ...(command && g
            ? {
                arrange: {
                  blocker: (o: HoldOrder) => arrangeBlocker(g, st.id, o),
                  run: (o: HoldOrder) => command((s) => arrangeHold(s, st.id, o)),
                },
              }
            : {}),
        }
      : {}),
  };
}

/** The loadout's two quick kits: the best the stock has for a posture (issueBest). */
const KITS: { kit: KitId; label: string; tip: string }[] = [
  {
    kit: "plainclothes",
    label: "Low-vis kit",
    tip: "The best concealable weapon and armour in stock, with rounds and a medkit; anything louder goes back",
  },
  {
    kit: "tactical",
    label: "Tactical kit",
    tip: "The best weapon and armour in stock, with rounds, grenades and a medkit",
  },
];

/** The equip panel: an operative's loadout over the stores within reach, and the profile it gives them. */
function Equip({ a }: { a: Agent }) {
  const g = useGame();
  // At home the base's armoury (and their jet's hold, if it's home too); aboard a jet away, its hold.
  const at = kitStores(g, a.id);
  const away = typeof at === "string" ? at : null;
  const stores = typeof at === "string" ? [] : at.stores;
  const { gear, blocker, onMove, onUnload } = useStoreMoves(a, stores);
  const command = useStore((s) => s.command);
  const craft = stores.find((x) => x.craft)?.craft;
  const home = stores.some((x) => x.id === "armoury");
  const profile = agentProfile(a);
  return (
    <Inventory
      gear={gear}
      blocker={away ? () => away : blocker}
      onMove={onMove}
      onUnload={away ? undefined : onUnload}
      // The jet's hold first, then the armoury.
      // A jet's cold box with its hold (always, so nothing moves when the first sample goes in).
      stores={stores
        .flatMap((x) => {
          const v = storeView(x, command, g);
          return x.craft ? [coldBoxView(x.craft.id, x.craft.cargo?.items), v] : [v];
        })
        .reverse()}
      sheet={
        // The quick kits under the operative's sheet, beside the slots they fill: nothing above them
        // changes size, so they stay put when clicked (ui.md).
        <div className="inv-col">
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
          <div className="inv-kits">
            {KITS.map((k) => (
              <ActionButton
                key={k.kit}
                label={k.label}
                tip={[
                  k.tip,
                  `From ${stores.map((x) => x.name).join(" and ") || "nowhere in reach"}`,
                ]}
                blocker={away}
                onClick={() => command((s) => issueBest(s, a.id, k.kit))}
              />
            ))}
          </div>
        </div>
      }
      header={
        <>
          <span className="loadout-head">
            <span
              className="loadout-profile"
              data-tip="Everything they carry goes with them. Each item adds to their profile: more for each civilian who sees them, and thralls spot them further off. A team's posture (civilian, plainclothes, tactical) follows from the highest profile in it."
            >
              Profile <ProfileBar n={profile} />{" "}
              <span className="loadout-posture">{KIT[postureOf([a])].name}</span>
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
          {craft && home && <span>Aboard {craft.name}: its hold is above the armoury.</span>}
        </>
      }
    />
  );
}

/** What an agent carries, as icons; "knife only" when nothing is in the hand. */
export function GearIcons({ a }: { a: Agent }) {
  const c = carried(a);
  return (
    <span className="gear-icons">
      {[c.weapon, c.armour, c.head, ...c.stowed.map((x) => x.item)]
        .filter((x): x is ItemId => !!x)
        .map((x, i) => (
          <span key={i} title={ITEMS[x].name}>
            <Icon name={itemGlyph(x)} size={14} />
          </span>
        ))}
      {c.weapon === "knife" && (
        <span className="warn-text" data-tip="Nothing in the hand. Right-click them: kit">
          knife only
        </span>
      )}
    </span>
  );
}

/** An operative's kit, in the inventory window over whatever is open (right-click on them anywhere):
 *  ◀ ▶ step through the list it was opened from (a jet's cabin, a team to pick), else the operatives
 *  where this one is (operativesWith in sim/people/personnel.ts); ✕ or Esc closes it. */
export function KitWindow() {
  const g = useGame();
  const id = useStore((s) => s.kit);
  const group = useStore((s) => s.kitGroup);
  const openKit = useStore((s) => s.openKit);
  const closeKit = useStore((s) => s.closeKit);
  const a = g.agents.find((x) => x.id === id);
  if (!a) return null;
  const listed = group?.includes(a.id)
    ? g.agents
        .filter((x) => group.includes(x.id))
        .sort((u, v) => group.indexOf(u.id) - group.indexOf(v.id))
    : null;
  const squad = listed ?? operativesWith(g, a);
  const i = Math.max(0, squad.indexOf(a));
  return (
    <InventoryWindow
      name={agentName(a)}
      canStep={squad.length > 1}
      onStep={(d) => openKit(squad[(i + d + squad.length) % squad.length]!.id, group ?? undefined)}
      onClose={closeKit}
    >
      <Equip key={a.id} a={a} />
    </InventoryWindow>
  );
}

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
      <div className="courier-table">
        <span className="courier-head">Item</span>
        <span className="courier-head num">Held</span>
        <span className="courier-head send">Send</span>
        {sendable.map((x) => (
          <Fragment key={x}>
            <span className="courier-name">{ITEMS[x].name}</span>
            <span className="num">{stockAt(base, x)}</span>
            <Stepper
              value={items[x] ?? 0}
              max={stockAt(base, x)}
              onChange={(k) => setN({ ...n, [x]: k })}
            />
          </Fragment>
        ))}
      </div>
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
