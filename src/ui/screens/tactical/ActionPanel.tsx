// The action panel, bottom left (after Paradise Cracked): the agent's round
// buttons, the active item in its well with the weapon keys beside it, and
// above them the backpack strip when it's open.
import {
  INCENDIARY,
  INV_TU,
  UV_FLARE,
  SPARKLE,
  FRAG,
  TRACKER,
  ISR,
  DRONE,
  FLASHBANG,
  STROBE,
  type Unit,
} from "../../../tactical/battle";
import { healOf } from "../../../tactical/commands";
import { ITEMS, type ItemId } from "../../../data/equipment";
import { ActionButton } from "../../components/ActionButton";
import { ItemPicture } from "../../components/ItemPicture";
import type { BindingId } from "../../keys";
import { ActiveWell, type Usable } from "./activeItem";
import type { Command } from "./actionCommands";

interface Props {
  me: Unit;
  activeItem: ItemId | undefined;
  usable: Usable[];
  stripOpen: boolean;
  agentCmds: Command[];
  weaponCmds: Command[];
  keyOf: (id: BindingId) => string;
  /** Hold an item ready (or, with undefined, go back to the weapon) and close the strip. */
  choose: (item: ItemId | undefined) => void;
}

export function ActionPanel(p: Props) {
  const { me, activeItem, keyOf } = p;
  return (
    <div className="battle-panel">
      {p.stripOpen && (
        <BackpackStrip me={me} activeItem={activeItem} usable={p.usable} choose={p.choose} />
      )}
      <div className="battle-panel-body panel">
        <div className="pc-agent">
          {p.agentCmds.map((c) => (
            <ActionButton
              key={c.id}
              tile
              iconOnly
              className={`pc-round${c.on ? " on" : ""}`}
              icon={c.icon}
              label={c.label}
              badge={c.badge}
              hotkey={c.key ? keyOf(c.key) : undefined}
              tip={c.tip}
              blocker={c.blocker}
              onClick={c.run}
            />
          ))}
        </div>
        <div className="pc-weapon">
          <ActiveWell me={me} item={activeItem} />
          <div className="pc-tray">
            {p.weaponCmds.map((c) => (
              <ActionButton
                key={c.id}
                tile
                iconOnly
                className={`pc-key${c.id === "reload" ? " pc-reload" : ""}`}
                icon={c.icon}
                label={c.label}
                hotkey={c.key ? keyOf(c.key) : undefined}
                tip={c.tip}
                blocker={c.blocker}
                onClick={c.run}
                primary={c.on}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function usableTip(x: Usable): string {
  const where = `${ITEMS[x.item].name}: ${x.n} carried (${x.pockets} in pockets, ${x.n - x.pockets} in the backpack). Pockets first; from the backpack +${INV_TU.pack} TU.${ITEMS[x.item].use === "throw" ? " The arc shows where it will fly and come to rest, bounces and all." : ""}`;
  const how =
    x.item === "incendiary"
      ? `Click where to throw, up to ${INCENDIARY.range} tiles: one big flame where it comes to rest, for ${INCENDIARY.turns} turns. ${INCENDIARY.damage[0]}–${INCENDIARY.damage[1]} burns beside it, less out to ${INCENDIARY.radius} tiles; double to a vampire. A vampire in torpor burns to ash.`
      : x.item === "uv-flare"
        ? `Click where to throw, up to ${INCENDIARY.range} tiles: ultraviolet light ${UV_FLARE.radius} tiles round it for the rest of the fight. Vampires won't walk into it; people don't notice it.`
        : x.item === "flashbang"
          ? `Click where to throw, up to ${INCENDIARY.range} tiles: thralls within ${FLASHBANG.radius} tiles lose their next turn. Loud.`
          : x.item === "strobe"
            ? `Click where to throw, up to ${INCENDIARY.range} tiles: vampires within ${STROBE.range} tiles that see it lose half their next turn. Silent.`
            : x.item === "motion-tracker"
              ? `Click to sweep (${TRACKER.tu} TU): every enemy moving within ${TRACKER.range} tiles shows, through walls, until they move again. Not a clear shot.`
              : x.item === "recon-drone"
                ? `Click a free tile beside the operative to launch it (${DRONE.launch} TU). It flies under its own orders with ${DRONE.tu} TU a turn and ${DRONE.hp} health, sees in the dark, climbs or drops a level for ${DRONE.climb} TU, can't open doors or windows, and never attacks. Recovered at the end.`
                : x.item === "fpv-drone"
                  ? `Click a free tile beside the operative to launch it (${DRONE.launch} TU). Flown like a recon drone for ${DRONE.fpvTurns} turns, this one and the next: it goes off like a Carl Gustav HE round on touching an enemy, or at the end of its last turn wherever it is, ours too in reach. Not recovered.`
                  : x.item === "isr-drone"
                    ? `Click to launch (${ISR.tu} TU): it shows anyone in the open within ${ISR.range} tiles of here for ${ISR.turns} turns. Recovered with a win.`
                    : x.item === "frag"
                      ? `Click where to throw, up to ${INCENDIARY.range} tiles: fragments out to ${FRAG.radius} tiles, ${FRAG.damage[0]}–${FRAG.damage[1]} where it lands and less further out; armour helps, vampires shrug off a quarter. Anyone in reach is hit, ours too. Loud.`
                      : x.item === "sparkle"
                        ? `Click where to throw, up to ${INCENDIARY.range} tiles: a flash of ultraviolet that burns vampires within ${SPARKLE.radius} tiles (${SPARKLE.damage[0]}–${SPARKLE.damage[1]}, for good) and turns bodies in torpor to ash. People don't feel it.`
                        : `Click the operative to patch, this one or one next to them: up to ${healOf(x.item)} health back${(ITEMS[x.item].uses ?? 1) > 1 ? `, ${ITEMS[x.item].uses} times a kit` : ""}.`;
  return `${where}\n${how}`;
}

/** The weapon in hand, then each kind of usable thing carried. */
function BackpackStrip({
  me,
  activeItem,
  usable,
  choose,
}: Pick<Props, "me" | "activeItem" | "usable" | "choose">) {
  const weapon = me.gear.weapon;
  return (
    <div className="battle-strip panel">
      <button
        className={`strip-item${!activeItem ? " on" : ""}`}
        onClick={() => choose(undefined)}
        data-tip="Back to the weapon in hand"
      >
        <ItemPicture item={weapon ?? "knife"} w={72} h={26} lying />
        <span>{weapon ? ITEMS[weapon].name : "Knife"}</span>
      </button>
      {usable.map((x) => (
        <button
          key={x.item}
          className={`strip-item${activeItem === x.item ? " on" : ""}`}
          onClick={() => choose(x.item)}
          data-tip={usableTip(x)}
        >
          <ItemPicture item={x.item} w={72} h={26} />
          <span>{ITEMS[x.item].name}</span>
          <b>×{x.n}</b>
        </button>
      ))}
    </div>
  );
}
