// The inventory screen (docs/design/inventory.md), shared by the base's
// equip window and the battlescape. Paradise Cracked style: a paperdoll
// (head gear, armour, the hand, two pockets, the backpack) over a source below,
// drawn as a grid of items at their size: the ground near the agent, or the
// stores within reach (the base's armoury, each kind one stack with its count;
// an aircraft's hold, a fixed grid where everything lies as packed).
// Drag an item to where it goes; dropped anywhere else (or Esc, or a right
// click) it goes back. The caller decides what a move means (stock, time units).
import { useMemo, useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { ITEMS, sampleOf, type ItemId } from "../../data/equipment";
import {
  CONTAINERS,
  packGrid,
  piecesOf,
  sizeOf,
  type Container,
  type Gear,
  type Place,
  type WornSlot,
} from "../../sim/people/inventory";
import type { HoldOrder } from "../../sim/base/load";
import { ActionButton } from "./ActionButton";
import { CELL, ItemBox, layoutGround, type GroundItem } from "./ItemBox";
import { useItemDrag, type Held } from "./useItemDrag";

export { InventoryWindow, StatSheet } from "./InventoryWindow";

/** Where a lifted item comes from, or goes: the agent's inventory, the ground, a store (by its id:
 *  "armoury", or an aircraft's for its hold; `count`, a stack lifted from a hold; `x`, `y`, the hold's
 *  cell it lies at or is dropped on). */
export type Ref =
  | Place
  | { floor: string }
  | { store: string; item: ItemId; count?: number; x?: number; y?: number };

/** A drag from one cell of a jet's hold to another. */
export function holdMove(craftId: string, from: Ref, to: Ref) {
  if (!("store" in from) || !("store" in to)) return null;
  if (from.store !== craftId || to.store !== craftId) return null;
  if (from.x === undefined || to.x === undefined) return null;
  return { from: { x: from.x, y: from.y! }, to: { x: to.x, y: to.y! } };
}
/** Into a jet's hold, the cell it's dropped on; out of it, the cell it's lifted from. */
export function holdCell(craftId: string, from: Ref, to: Ref) {
  const end = "store" in to && to.store === craftId ? to : from;
  return "store" in end && end.store === craftId && end.x !== undefined
    ? { x: end.x, y: end.y! }
    : undefined;
}

/** A store drawn below the paperdoll, or on the jet's sheet. */
export interface StoreView {
  id: string;
  name: string;
  /** `off`: can't go in this inventory (shown dim). */
  items: { item: ItemId; count: number; note?: string; off?: boolean }[];
  /** Rows drawn at the least, empty or not (an unfixed store; else 3). */
  minRows?: number;
  /** A fixed grid (an aircraft's hold): its width and height. What's in it lies as packed, rounds by
   *  the stack, the empty cells drawn: the room left shows. */
  grid?: [number, number];
  /** A grid's pieces where they lie (else packed here): rounds by the stack. */
  laid?: { item: ItemId; count?: number; x: number; y: number }[];
  /** A hold's Optimize and Sort buttons: why each can't be done now, and doing it. */
  arrange?: { blocker: (order: HoldOrder) => string | null; run: (order: HoldOrder) => void };
}

/** A hold's two ways of being put in order, as buttons. */
const ORDERS: { order: HoldOrder; label: string; tip: string }[] = [
  { order: "optimize", label: "Optimize", tip: "Pack everything from the left, filling the gaps" },
  { order: "sort", label: "Sort", tip: "Lay like items together, each kind in its own columns" },
];

interface InventoryProps {
  gear: Gear;
  /** The rounds in the weapon in hand (battle), else a full clip. */
  handAmmo?: number;
  /** Slots that can't change (armour mid-fight). */
  locked?: WornSlot[];
  /** Why a move can't happen (null: it can); `split`: a Shift-drag of part of a stack. */
  blocker: (from: Ref, to: Ref, split?: boolean) => string | null;
  /** What a move costs, if anything (time units). */
  cost?: (from: Ref, to: Ref) => number;
  onMove: (from: Ref, to: Ref, split?: boolean) => void;
  /** Unloads the gun in hand (its rounds back as a stack); none: no button. */
  onUnload?: () => void;
  /** Below the paperdoll: the ground (a grid), or the stores within reach. */
  ground?: GroundItem[];
  stores?: StoreView[];
  /** Beside the ground: what moving things costs. */
  menu?: [action: string, cost: string][];
  /** Over the paperdoll: buttons. */
  header?: ReactNode;
  /** The character sheet, left of the paperdoll (Paradise Cracked style). */
  sheet?: ReactNode;
}

const SLOT_BOX: Record<WornSlot, { w: number; h: number; name: string }> = {
  head: { w: 2, h: 2, name: "Head" },
  armour: { w: 2, h: 3, name: "Armour" },
  weapon: { w: 2, h: 5, name: "Hand" },
};

/** Columns of the ground grid and of the armoury's. */
const GROUND_COLS = 12;
const STOCK_COLS = 20;

/** What the boxes need to draw the drag: what's held, where it's over, and why it can't go there. */
export interface DragState {
  held: Held | null;
  target: Ref | null;
  why: string | null;
  lift: (e: ReactPointerEvent, from: Ref, item: ItemId) => void;
}

/** " good" or " bad" while the held item is over this box. */
const dropClass = (over: boolean, why: string | null) => (over ? (why ? " bad" : " good") : "");

export function Inventory({
  gear,
  handAmmo,
  locked = [],
  blocker,
  cost,
  onMove,
  ground,
  stores,
  header,
  sheet,
  menu,
  onUnload,
}: InventoryProps) {
  const root = useRef<HTMLDivElement>(null);
  const { held, target, mouse, lift } = useItemDrag(
    root,
    (from, to, split) => !blocker(from, to, split),
    onMove,
  );
  const why = held && target ? blocker(held.from, target, held.split) : null;
  const tu = held && target && !why && cost ? cost(held.from, target) : 0;
  const drag: DragState = { held, target, why, lift };

  return (
    <div className="inventory" ref={root}>
      {header && <div className="inv-header">{header}</div>}
      <div className="inv-doll">
        {sheet}
        <div className="inv-col">
          <WornSlotBox slot="head" gear={gear} locked={locked} drag={drag} />
          <WornSlotBox slot="armour" gear={gear} locked={locked} drag={drag} />
        </div>
        <div className="inv-col">
          <WornSlotBox slot="weapon" gear={gear} locked={locked} drag={drag} handAmmo={handAmmo} />
          {onUnload && (handAmmo ?? gear.ammo ?? 0) > 0 && (
            <button
              className="btn inv-unload"
              data-tip="The rounds back as a stack (half a reload's time in a fight)"
              onClick={onUnload}
            >
              Unload
            </button>
          )}
        </div>
        <div className="inv-col">
          <div className="inv-row">
            <ContainerGrid c="pocket0" gear={gear} drag={drag} />
            <ContainerGrid c="pocket1" gear={gear} drag={drag} />
          </div>
          <ContainerGrid c="pack" gear={gear} drag={drag} />
        </div>
      </div>
      {ground && <GroundBox ground={ground} menu={menu} drag={drag} />}
      {stores && stores.length > 0 && (
        <div className="inv-stores">
          {stores.map((st) => (
            <StoreBox key={`${st.id}:${st.name}`} store={st} drag={drag} />
          ))}
        </div>
      )}
      <div className="inv-status small">
        {held ? (
          <>
            <b>{ITEMS[held.item].name}</b>
            {why && (
              <>
                : <span className="warn-text">{why}</span>
              </>
            )}
            {!why && tu ? `: ${tu} TU` : ""}
          </>
        ) : (
          "Drag an item to move it."
        )}
      </div>
      {held && (
        <div className="inv-cursor" style={{ left: mouse.x - held.gx, top: mouse.y - held.gy }}>
          <ItemBox item={held.item} />
          {(why || tu > 0) && (
            <span className={`inv-cursor-note${why ? " bad" : ""}`}>{why ?? `${tu} TU`}</span>
          )}
        </div>
      )}
    </div>
  );
}

/** A worn slot (the head, armour, the hand): one item, or the knife when the hand is empty. */
function WornSlotBox({
  slot,
  gear,
  locked,
  drag,
  handAmmo,
}: {
  slot: WornSlot;
  gear: Gear;
  locked: WornSlot[];
  drag: DragState;
  handAmmo?: number;
}) {
  const { held, target, why, lift } = drag;
  const box = SLOT_BOX[slot];
  const item = gear[slot];
  const isLocked = locked.includes(slot);
  const over = !!target && "slot" in target && target.slot === slot;
  const isHeld = !!held && "slot" in held.from && held.from.slot === slot;
  return (
    <div className="inv-box">
      <div className="inv-box-title">
        {box.name}
        {isLocked ? " (stays on)" : ""}
      </div>
      <div
        className={`inv-grid inv-slot${dropClass(over, why)}${isLocked ? " locked" : ""}`}
        style={{ width: box.w * CELL, height: box.h * CELL }}
        data-drop={slot}
        onPointerDown={(e) => item && !isLocked && lift(e, { slot }, item)}
      >
        {item && (
          <ItemBox
            item={item}
            ammo={slot === "weapon" ? (handAmmo ?? gear.ammo) : undefined}
            loaded={slot === "weapon" ? gear.loaded : undefined}
            held={isHeld}
          />
        )}
        {!item && slot === "weapon" && <span className="inv-empty">Knife</span>}
      </div>
    </div>
  );
}

/** A pocket or the backpack: items at their place in its grid, and a ghost where the held one would land. */
function ContainerGrid({ c, gear, drag }: { c: Container; gear: Gear; drag: DragState }) {
  const { held, target, why, lift } = drag;
  const box = CONTAINERS[c];
  const anchored = gear.stowed.filter((s) => s.in === c);
  const ghost = target && "in" in target && target.in === c ? target : null;
  const [gw, gh] = held ? sizeOf(held.item) : [0, 0];
  const heldHere = (x: number, y: number) =>
    !!held && "in" in held.from && held.from.in === c && held.from.x === x && held.from.y === y;
  return (
    <div className="inv-box">
      <div className="inv-box-title">{box.name}</div>
      <div
        className="inv-grid inv-bag"
        data-drop={c}
        style={{ width: box.w * CELL, height: box.h * CELL }}
      >
        {anchored.map((s) => (
          <div
            key={`${s.x},${s.y}`}
            className="inv-place"
            style={{ left: s.x * CELL + 1, top: s.y * CELL + 1 }}
            onPointerDown={(e) => lift(e, { in: c, x: s.x, y: s.y }, s.item)}
          >
            <ItemBox
              item={s.item}
              ammo={s.ammo}
              stack={s.count}
              loaded={s.loaded}
              held={heldHere(s.x, s.y)}
            />
          </div>
        ))}
        {ghost && (
          <div
            className={`inv-ghost${why ? " bad" : ""}`}
            style={{
              left: ghost.x * CELL,
              top: ghost.y * CELL,
              width: gw * CELL,
              height: gh * CELL,
            }}
          />
        )}
      </div>
    </div>
  );
}

/** Rows a packed grid needs (at least 3). */
const rowsOf = (laid: { g: GroundItem; y: number }[]) =>
  Math.max(3, ...laid.map((l) => l.y + sizeOf(l.g.item)[1]));

const overGround = (target: Ref | null) => !!target && "floor" in target;

/** Below the paperdoll in battle: what lies on the ground near by, and what moving things costs. */
function GroundBox({
  ground,
  menu,
  drag,
}: {
  ground: GroundItem[];
  menu?: [string, string][];
  drag: DragState;
}) {
  const { held, target, why, lift } = drag;
  const laid = useMemo(() => layoutGround(ground, GROUND_COLS), [ground]);
  return (
    <div className="inv-bottom">
      <div className="inv-box inv-ground-box">
        <div className="inv-box-title">
          On the ground near by{ground.length ? ` (${ground.length})` : ": nothing"}
        </div>
        <div className="inv-ground-scroll">
          <div
            className={`inv-grid inv-ground${dropClass(overGround(target), why)}`}
            style={{ width: GROUND_COLS * CELL, height: rowsOf(laid) * CELL }}
            data-drop="floor"
          >
            {laid.map(({ g, x, y }) => (
              <div
                key={g.id}
                className="inv-place"
                style={{ left: x * CELL + 1, top: y * CELL + 1 }}
                onPointerDown={(e) => lift(e, { floor: g.id }, g.item)}
              >
                <ItemBox
                  item={g.item}
                  ammo={g.ammo}
                  stack={g.count}
                  loaded={g.loaded}
                  held={!!held && "floor" in held.from && held.from.floor === g.id}
                />
              </div>
            ))}
          </div>
        </div>
      </div>
      {menu && (
        <div className="inv-box inv-menu">
          <div className="inv-box-title">Time to move things</div>
          <dl>
            {menu.map(([action, price]) => (
              <div key={action}>
                <dt>{action}</dt>
                <i />
                <dd>{price}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </div>
  );
}

/** What a base holds, to look at (its Stores tab): one stack a kind with its count, packed in rows;
 *  tissue samples too, tagged by house. Nothing is lifted from here. */
export function StockGrid({
  items,
  cols = STOCK_COLS,
}: {
  items: { item: ItemId; count: number }[];
  cols?: number;
}) {
  const laid = useMemo(
    () =>
      packGrid(
        items.map((r) => ({ id: r.item, item: r.item })),
        cols,
      ).laid,
    [items, cols],
  );
  const count = new Map(items.map((r) => [r.item, r.count]));
  const rows = Math.max(2, ...laid.map(({ p, y }) => y + sizeOf(p.item)[1]));
  return (
    <div
      className="inv-grid inv-ground stock-grid"
      style={{ width: cols * CELL, height: rows * CELL }}
    >
      {laid.map(({ p, x, y }) => (
        <div key={p.id} className="inv-place" style={{ left: x * CELL + 1, top: y * CELL + 1 }}>
          <ItemBox item={p.item} count={count.get(p.item)} />
        </div>
      ))}
    </div>
  );
}

/** A jet's cold box, beside its hold: the tissue samples aboard, which take no cells. A store of the
 *  jet's own id, so a sample dragged in or out loads or unloads it as the hold does. */
export function coldBoxView(
  craftId: string,
  items: Partial<Record<ItemId, number>> | undefined,
): StoreView {
  return {
    id: craftId,
    name: "Cold box",
    minRows: 1,
    items: (Object.entries(items ?? {}) as [ItemId, number][])
      .filter(([x, n]) => n > 0 && !!sampleOf(x))
      .map(([item, count]) => ({ item, count })),
  };
}

/** A store: the armoury (one stack a kind, with its count) or a hold (a fixed grid, as packed). Lifting
 *  takes one, or a stack of rounds. */
export function StoreBox({
  store,
  drag,
  cols = STOCK_COLS,
  onDoubleClick,
}: {
  store: StoreView;
  drag: DragState;
  cols?: number;
  /** Double-clicking an item (the jet's sheet: all of its kind across). */
  onDoubleClick?: (item: ItemId) => void;
}) {
  const { held, target, why, lift } = drag;
  const grid = store.grid;
  const laid = useMemo(() => {
    if (grid && store.laid) return store.laid.map((l) => ({ id: `${l.item}@${l.x},${l.y}`, ...l }));
    if (grid)
      return packGrid(
        store.items.flatMap((r) =>
          piecesOf({ [r.item]: r.count }).map((p, i) => ({ ...p, id: `${r.item}#${i}` })),
        ),
        grid[0],
        grid[1],
      ).laid.map(({ p, x, y }) => ({ id: p.id!, item: p.item, count: p.count, x, y }));
    return packGrid(
      store.items.map((r) => ({ id: r.item, item: r.item })),
      cols,
    ).laid.map(({ p, x, y }) => ({ id: p.id!, item: p.item, count: undefined, x, y }));
  }, [store.items, store.laid, grid, cols]);
  const byItem = new Map(store.items.map((r) => [r.item, r]));
  const fromHere = !!held && "store" in held.from && held.from.store === store.id;
  const over = !!target && "store" in target && target.store === store.id;
  const ghost = over && grid && target.x !== undefined ? target : null;
  const [gw, gh] = held ? sizeOf(held.item) : [0, 0];
  let title = "";
  if (held && !fromHere) title = grid ? ": drop it in" : ": drop it here to put it back";
  else if (!store.items.length) title = ": empty";
  const w = grid ? grid[0] : cols;
  const rows = grid
    ? grid[1]
    : Math.max(store.minRows ?? 3, ...laid.map((l) => l.y + sizeOf(l.item)[1]));
  return (
    <div className={`inv-box inv-store${grid ? " inv-hold" : ""}`}>
      <div className="inv-box-title">
        {store.name}
        {title}
        {store.arrange && (
          <span className="inv-arrange">
            {ORDERS.map((o) => (
              <ActionButton
                key={o.order}
                mini
                label={o.label}
                tip={[o.tip]}
                blocker={store.arrange!.blocker(o.order)}
                onClick={() => store.arrange!.run(o.order)}
              />
            ))}
          </span>
        )}
      </div>
      <div className={grid ? "" : "inv-ground-scroll"}>
        <div
          className={`inv-grid inv-ground${dropClass(over, why)}`}
          style={{ width: w * CELL, height: rows * CELL }}
          data-drop={`store:${store.id}`}
          {...(grid ? { "data-cols": grid[0], "data-rows": grid[1] } : {})}
        >
          {laid.map((l) => {
            const r = byItem.get(l.item)!;
            // The last of a kind lifted leaves its place empty (in a hold, the stack lifted).
            const lifted =
              fromHere &&
              held!.item === l.item &&
              (grid
                ? "store" in held!.from && held!.from.x === l.x && held!.from.y === l.y
                : r.count <= 1);
            return (
              <div
                key={l.id}
                className="inv-place"
                style={{ left: l.x * CELL + 1, top: l.y * CELL + 1 }}
                onPointerDown={(e) =>
                  !r.off &&
                  lift(
                    e,
                    {
                      store: store.id,
                      item: l.item,
                      ...(grid ? { count: l.count, x: l.x, y: l.y } : {}),
                    },
                    l.item,
                  )
                }
                onDoubleClick={onDoubleClick && !r.off ? () => onDoubleClick(l.item) : undefined}
              >
                {grid ? (
                  <ItemBox item={l.item} stack={l.count} note={r.note} held={lifted} />
                ) : (
                  <ItemBox item={l.item} count={r.count} note={r.note} off={r.off} held={lifted} />
                )}
              </div>
            );
          })}
          {ghost && (
            <div
              className={`inv-ghost${why ? " bad" : ""}`}
              style={{
                left: ghost.x! * CELL,
                top: ghost.y! * CELL,
                width: gw * CELL,
                height: gh * CELL,
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
