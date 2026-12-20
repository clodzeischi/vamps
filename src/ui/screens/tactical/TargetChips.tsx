// Above the action panel: a hint for what a click does now (throwing, force
// fire, patching), and a chip for each thing the selected agent can act on
// from where they stand: someone to patch, a body to finish or take, a
// bleeding agent, a door, a prisoner, an enemy to shoot.
import { launchBlocker, type Launchable } from "../../../tactical/drones";
import { WEAPONS } from "../../../tactical/rules";
import type { Pt3 } from "../../../tactical/map/map";
import {
  atRisk,
  biopsyBlocker,
  biopsyPlan,
  commandBiopsy,
  kitUses,
  samplable,
  commandCapture,
  commandFinish,
  commandFree,
  commandHeal,
  commandShoot,
  commandStabilize,
  commandInject,
  forceBlocker,
  forceIsBlind,
  injectable,
  injectBlocker,
  injectPlan,
  healBlocker,
  healOf,
  healPlan,
  patchable,
  shotCost,
  throwBlocker,
  type Throwable,
} from "../../../tactical/commands";
import { commandOpenDoor, type doorsInReach } from "../../../tactical/doors";
import {
  modesOf,
  TU_COST,
  finishCost,
  sleepersInReach,
  type Battle,
  type BattleEvent,
  type Unit,
} from "../../../tactical/battle";
import { ITEMS, type ItemId } from "../../../data/equipment";
import { stowedOf } from "../../../sim/people/inventory";
import { Icon, itemGlyph } from "../../components/Icon";
import { MODE_NAME, shotTip } from "./shotTip";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** What a click does while an item is held ready, or Ctrl is down. */
export function ActionHints({
  b,
  me,
  hover,
  activeItem,
  force,
}: {
  b: Battle;
  me: Unit;
  hover: Pt3 | null;
  activeItem: ItemId | undefined;
  force: boolean;
}) {
  if (activeItem && ITEMS[activeItem].use === "throw") {
    const what = hover
      ? (throwBlocker(b, me, hover, activeItem as Throwable) ?? "Click to throw")
      : "Click where to throw";
    return (
      <div className="warn-text small battle-throw-hint">{what} · right click: the weapon</div>
    );
  }
  if (activeItem && ITEMS[activeItem].use === "launch") {
    const what = hover
      ? (launchBlocker(b, me, hover, activeItem as Launchable) ?? "Click to launch")
      : "Click a free tile beside the operative";
    return (
      <div className="warn-text small battle-throw-hint">{what} · right click: the weapon</div>
    );
  }
  if (me.kind === "drone") {
    return (
      <div className="small dim battle-throw-hint">
        {me.drone === "fpv"
          ? "Right click: fly there. It goes off on touching an enemy, or at the end of its last turn"
          : "Right click: fly there. The wheel sets the level it flies at"}
      </div>
    );
  }
  if (activeItem && ITEMS[activeItem].use === "inject") {
    return (
      <div className="warn-text small battle-throw-hint">
        Click the enemy to sedate (next to them) · right click: the weapon
      </div>
    );
  }
  if (activeItem && ITEMS[activeItem].use === "heal") {
    return (
      <div className="warn-text small battle-throw-hint">
        Click the operative to {ITEMS[activeItem].stim ? "stim" : "patch"} (this one, or one next to
        them) · right click: the weapon
      </div>
    );
  }
  if (force && !activeItem && !WEAPONS[me.weapon].melee) {
    return (
      <div className="warn-text small battle-throw-hint">
        Force fire ({MODE_NAME[me.mode].toLowerCase()}): {forceHint(b, me, hover)} · let go of Ctrl
        to stop
      </div>
    );
  }
  return null;
}

function forceHint(b: Battle, me: Unit, hover: Pt3 | null): string {
  if (!hover) return "click a spot";
  const why = forceBlocker(b, me, hover, me.mode);
  if (why) return why;
  const risk = atRisk(b, me, hover);
  if (risk.length) return `in the line of fire: ${risk.map((u) => u.name).join(", ")}`;
  return forceIsBlind(b, me, hover)
    ? "a blind shot: can't see there, the cone twice as wide"
    : "click to fire at it";
}

interface ChipProps {
  b: Battle;
  me: Unit;
  activeItem: ItemId | undefined;
  foes: Unit[];
  bodies: Unit[];
  bleeder: Unit | undefined;
  prisoner: Unit | undefined;
  doors: ReturnType<typeof doorsInReach>;
  act: (result: BattleEvent[] | string) => void;
  /** Hovering an enemy's chip points the camera at it. */
  focus: (u: Unit) => void;
}

export function TargetChips(p: ChipProps) {
  const { b, me, act } = p;
  const healing = !!p.activeItem && ITEMS[p.activeItem].use === "heal";
  const healCost = healPlan(me, p.activeItem)?.cost ?? TU_COST.heal;
  const heals = p.activeItem ? healOf(p.activeItem) : 10;
  const kits = stowedOf(me.gear, (x) => x === "biopsy-kit");
  const samples = kits.length ? samplable(b, me) : [];
  const biopsy = biopsyPlan(me);
  const left = kits.reduce((n, k) => n + kitUses(k), 0);
  const injecting = !!p.activeItem && ITEMS[p.activeItem].use === "inject";
  const injectCost = injectPlan(me, p.activeItem)?.cost ?? TU_COST.inject;
  const sleepers = sleepersInReach(b, me);
  return (
    <div className="battle-targets">
      {injecting &&
        injectable(b, me).map((t) => {
          const why = injectBlocker(b, me, t, p.activeItem);
          return (
            <button
              key={`sedate-${t.id}`}
              className={`target-chip finish${why ? " short" : ""}`}
              data-tip={`${ITEMS[p.activeItem!].description}${why ? `\n${why}` : ""}`}
              onClick={() => act(commandInject(b, me, t, p.activeItem))}
            >
              <Icon name={itemGlyph(p.activeItem!)} size={14} /> Sedate {t.name}{" "}
              <span className="tu-cost">{injectCost} TU</span>
            </button>
          );
        })}
      {sleepers.map((f) => (
        <button
          key={`take-${f.id}`}
          className={`target-chip finish${me.tu < TU_COST.capture ? " short" : ""}`}
          data-tip={`Cuffs, a hood, out to the aircraft. A captive for containment, if a base has a free cell. With a win the team carries out any still asleep.`}
          onClick={() => act(commandCapture(b, me, f))}
        >
          <Icon name="capture" size={14} /> Take {f.name} alive{" "}
          <span className="tu-cost">{TU_COST.capture} TU</span>
        </button>
      ))}
      {healing &&
        patchable(b, me, p.activeItem ?? undefined).map((t) => {
          const stim = p.activeItem ? ITEMS[p.activeItem].stim : undefined;
          const why = healBlocker(b, me, t, p.activeItem);
          return (
            <button
              key={`patch-${t.id}`}
              className={`target-chip finish${why ? " short" : ""}`}
              data-tip={`${stim ? `${stim} TU at once.` : `Up to ${Math.min(heals, t.maxHp - t.hp)} health back.`}${why ? `\n${why}` : ""}`}
              onClick={() => act(commandHeal(b, me, t, p.activeItem))}
            >
              <Icon name="medkit" size={14} /> {stim ? "Stim" : "Patch"}{" "}
              {t === me ? "self" : t.name} <span className="tu-cost">{healCost} TU</span>
            </button>
          );
        })}
      {p.bodies.map((f) => (
        <button
          key={f.id}
          className="target-chip finish"
          data-tip={`A quiet injection of the haemolytic agent turns its blood to gel. It rises in ${plural(f.torpor, "turn")} otherwise.`}
          onClick={() => act(commandFinish(b, me, f))}
        >
          <Icon name="destroy" size={14} /> Finish the vampire{" "}
          <span className="tu-cost">{finishCost(b)} TU</span>
        </button>
      ))}
      {p.bleeder && (
        <button
          className="target-chip finish"
          data-tip={`A field dressing. ${p.bleeder.name} stays down, but stops bleeding (${plural(p.bleeder.bleeding, "turn")} left otherwise). The down come home if we win; left behind, they're lost.`}
          onClick={() => act(commandStabilize(b, me, p.bleeder!))}
        >
          <Icon name="field-medicine" size={14} /> Stabilize {p.bleeder.name}{" "}
          <span className="tu-cost">{TU_COST.stabilize} TU</span>
        </button>
      )}
      {p.doors.map((d) => (
        <button
          key={`door-${d.x},${d.y},${d.z},${d.dx}`}
          className={`target-chip finish${me.tu < TU_COST.door ? " short" : ""}`}
          data-tip={`Open it, and see in (and be seen). It stays open. Walking through a closed door opens it too, for the same.`}
          onClick={() => act(commandOpenDoor(b, me, d))}
        >
          <Icon name="door" size={14} /> Open the door{" "}
          <span className="tu-cost">{TU_COST.door} TU</span>
        </button>
      ))}
      {p.prisoner && (
        <button
          className="target-chip finish"
          data-tip={`Cut them loose. From next turn they move with the team; get them to the landing zone, or keep them alive to the end.`}
          onClick={() => act(commandFree(b, me, p.prisoner!))}
        >
          <Icon name="release" size={14} /> Free the prisoner{" "}
          <span className="tu-cost">{TU_COST.free} TU</span>
        </button>
      )}
      {p.bodies.map((f) => (
        <button
          key={`take-${f.id}`}
          className="target-chip finish"
          data-tip={`Bind it, hood it, carry it to the aircraft. A captive for containment, if a base has a free cell (otherwise it's burned before the team leaves).`}
          onClick={() => act(commandCapture(b, me, f))}
        >
          <Icon name="capture" size={14} /> Take it alive{" "}
          <span className="tu-cost">{TU_COST.capture} TU</span>
        </button>
      ))}
      {samples.map((f) => {
        const why = biopsyBlocker(b, me, f);
        return (
          <button
            key={`sample-${f.id}`}
            className={`target-chip finish${why ? " short" : ""}`}
            data-tip={`A needle and a bone drill, the tissue into a cold vial and the vial into the pack. A sample for the laboratories (${plural(left, "sample")} left in the kit).${why ? `\n${why}` : ""}`}
            onClick={() => act(commandBiopsy(b, me, f))}
          >
            <Icon name="biopsy-kit" size={14} /> Take a sample{" "}
            <span className="tu-cost">{biopsy?.cost ?? TU_COST.biopsy} TU</span>
          </button>
        );
      })}
      {!p.activeItem && p.foes.map((f) => <ShootChip key={f.id} {...p} foe={f} />)}
    </div>
  );
}

function ShootChip({ b, me, act, focus, foe }: ChipProps & { foe: Unit }) {
  const cost = shotCost(me, me.mode);
  const showMode = modesOf(me).length > 1 && me.mode !== "snap";
  return (
    <span className="target-group" onMouseEnter={() => focus(foe)}>
      <button
        className={`target-chip${me.tu < cost ? " short" : ""}`}
        data-tip={shotTip(b, me, foe, me.mode).join("\n")}
        onClick={() => act(commandShoot(b, me, foe, me.mode))}
      >
        <Icon name={foe.kind === "vampire" ? "claws" : "shoot"} size={14} /> {foe.name}
        {showMode ? ` · ${MODE_NAME[me.mode].toLowerCase()}` : ""}
        <span className="tu-cost">{cost} TU</span>
      </button>
    </span>
  );
}
