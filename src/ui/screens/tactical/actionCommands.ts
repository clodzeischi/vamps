// The buttons of the action panel, bottom left (after Paradise Cracked): the
// weapon console (fire modes, reload), the agent's own (crouch, backpack,
// inventory), and Evacuate beside End turn. Each is a plain description; the
// screen draws them and the keyboard runs them.
import { AMMO, CALIBRES, isAmmo } from "../../../data/ammo";
import { WEAPONS } from "../../../tactical/rules";
import {
  commandEvacuate,
  commandReload,
  onLandingZone,
  reloadBlocker,
  commandCrouch,
  reloadPlan,
  shotCost,
} from "../../../tactical/commands";
import {
  CROUCH,
  modesOf,
  TU_COST,
  type Battle,
  type BattleEvent,
  type ShotMode,
  type Unit,
} from "../../../tactical/battle";
import { setMode } from "../../../tactical/inventory";
import { SOUND, stepSound } from "../../../tactical/movement";
import type { IconName } from "../../components/Icon";
import type { BindingId } from "../../keys";

export interface Command {
  id: string;
  icon: IconName;
  label: string;
  badge?: string;
  key?: BindingId;
  on?: boolean;
  blocker: string | null;
  tip: string[];
  run: () => void;
}

/** What the commands need from the screen. */
export interface CommandContext {
  b: Battle;
  me: Unit;
  /** The item held ready in place of the weapon, if any. */
  activeItem: string | undefined;
  /** How many usable things are carried (grenades, trauma kits). */
  usableCount: number;
  stripOpen: boolean;
  act: (result: BattleEvent[] | string) => void;
  /** Redraw after a change made in place (fire mode). */
  bump: () => void;
  toggleStrip: () => void;
  openInventory: () => void;
}

const MODE_LABEL: Record<ShotMode, string> = { snap: "Snap", aimed: "Aimed", burst: "Burst" };

/** A mode's own line: only a burst has more to say than its name. */
const modeTip = (me: Unit, mode: ShotMode) =>
  mode === "burst" ? [`${WEAPONS[me.weapon].burst} rounds at one target.`] : [];

/** Fire modes (when the weapon has more than one) and reload. */
export function weaponCommands(c: CommandContext): Command[] {
  const { b, me } = c;
  const modes = c.activeItem ? [] : modesOf(me);
  const modeCommands = modes.length > 1 ? modes.map((mode) => fireModeCommand(c, mode)) : [];

  const plan = reloadPlan(me);
  const cal = WEAPONS[me.weapon].calibre;
  const carried = cal
    ? me.gear.stowed
        .filter((x) => isAmmo(x.item) && AMMO[x.item].calibre === cal)
        .reduce((n, x) => n + (x.count ?? 1), 0)
    : 0;
  const loaded = me.loaded ? AMMO[me.loaded].name : "nothing";
  const reload: Command = {
    id: "reload",
    icon: "reload",
    label: "Reload",
    key: "reload",
    blocker: reloadBlocker(me),
    tip: [
      `${plan?.cost ?? TU_COST.reload} TU${plan?.mag.in === "pack" ? " (from the backpack)" : ""}.`,
      `${me.ammo} of ${WEAPONS[me.weapon].clip} rounds of ${loaded}. ${cal ? CALIBRES[cal].name : "Rounds"} carried: ${carried}.`,
    ],
    run: () => c.act(commandReload(b, me)),
  };
  return [...modeCommands, reload];
}

function fireModeCommand(c: CommandContext, mode: ShotMode): Command {
  const { me } = c;
  const chosen = me.mode === mode;
  return {
    id: `mode-${mode}`,
    icon: mode as IconName,
    label: MODE_LABEL[mode],
    key: chosen ? "fireMode" : undefined,
    on: chosen,
    blocker: null,
    tip: [
      `Fire mode, ${shotCost(me, mode)} TU ${mode === "burst" ? "a burst" : "a shot"}.`,
      ...modeTip(me, mode),
      "Reaction fire comes in this mode too, at its cost.",
      "Ctrl-click to target a spot.",
    ],
    run: () => {
      setMode(me, mode);
      c.bump();
    },
  };
}

/** Why crouching or standing up can't be done now (the same checks as the command, none of its effect). */
function commandCrouchBlocker(c: CommandContext): string | null {
  const r = commandCrouch(c.b, { ...c.me }, !c.me.crouched);
  return typeof r === "string" ? r : null;
}

/** Crouch, the backpack strip, the inventory. */
export function agentCommands(c: CommandContext): Command[] {
  const { me } = c;
  const crouch: Command = {
    id: "crouch",
    icon: "status-covert",
    label: "Crouch",
    key: "crouch",
    on: me.crouched,
    blocker: commandCrouchBlocker(c),
    tip: [
      me.crouched ? "Crouched." : "Standing.",
      `${me.crouched ? "Standing up" : "Crouching"}: ${TU_COST.stance} TU.`,
      "A smaller target, and a steadier aim.",
      `Moves at ${CROUCH.move}× TU, heard at ${SOUND.crouched} tile (${stepSound({ ...me, crouched: false })} walking).`,
      "Unseen, holds reaction fire. Comes up behind for knife takedowns.",
    ],
    run: () => c.act(commandCrouch(c.b, me, !me.crouched)),
  };
  const backpack: Command = {
    id: "backpack",
    icon: "use-item",
    label: "Backpack",
    key: "useItem",
    on: c.stripOpen,
    badge: c.usableCount ? `${c.usableCount}` : undefined,
    blocker: c.usableCount ? null : "Nothing to use in the pockets or the backpack",
    tip: ["Cycle through items in the backpack."],
    run: c.toggleStrip,
  };
  const inventory: Command = {
    id: "inventory",
    icon: "inventory",
    label: "Inventory",
    key: "inventory",
    blocker: null,
    tip: ["The operator's kit and stats."],
    run: c.openInventory,
  };
  return [crouch, backpack, inventory];
}

/** Leave the battle from the landing zone. */
export function evacuateCommand(c: CommandContext): Command {
  const { b, me } = c;
  let blocker: string | null = null;
  if (!onLandingZone(b, me)) blocker = "Only from the landing zone";
  else if (me.tu < TU_COST.evacuate) blocker = `Needs ${TU_COST.evacuate} TU (${me.tu} left)`;
  return {
    id: "evacuate",
    icon: "evacuate",
    label: "Evacuate",
    key: "evacuate",
    blocker,
    tip: [`${TU_COST.evacuate} TU. Extract the operator from the battle.`],
    run: () => c.act(commandEvacuate(b, me)),
  };
}
