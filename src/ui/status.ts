// What an agent or aircraft is doing right now, in words, with when it ends.
// Shared by the base view and the operations dashboard so both say the same thing.
import { VITALITY } from "../data/agents";
import { APTITUDES, type Aptitude, type Role } from "../data/aptitudes";
import { aptitude } from "../sim/people/aptitudes";
import type { Person } from "../sim/core/state";
import { hasIcon, type IconName } from "./components/Icon";
import { covertLabel } from "../sim/campaign/coverups";
import {
  isWounded,
  type Agent,
  type Aircraft,
  type GameState,
  type Mission,
  installationById,
  isCraftDeployed,
} from "../sim/core/state";
import { placeName } from "../sim/missions/flight";
import { formatDate } from "../sim/core/time";
import { timeLeft } from "./format";

type StatusKind = "ready" | "field" | "covert" | "wounded";

export interface Status {
  kind: StatusKind;
  /** "Ready", "Outbound to Lyon", "Wounded". */
  label: string;
  /** "lands in 3 h", "fit 12 March". */
  note: string;
  /** When it ends (game time), if known. */
  until?: number;
  missionId?: string;
  coverUpId?: string;
}

/** A mission on the ground, for the team or its aircraft. */
function missionStatus(g: GameState, m: Mission): Omit<Status, "kind"> {
  const base = { missionId: m.id };
  return m.option
    ? {
        ...base,
        label: `On the ground, ${m.city}`,
        note: `at work, ${timeLeft(m.workUntil - g.time)} left`,
        until: m.workUntil,
      }
    : {
        ...base,
        label: `On the ground, ${m.city}`,
        note: m.battle
          ? "in contact"
          : m.haul
            ? "loading the haul"
            : m.waiting
              ? "holding"
              : "waiting for orders",
      };
}

/** Where an aircraft is and what it's doing, without its mission. */
function craftWhere(g: GameState, c: Aircraft): Omit<Status, "kind"> | null {
  if (c.flight)
    return {
      label: `Flying to ${c.flight.city}`,
      note: `lands in ${timeLeft(c.flight.arriveAt - g.time)}`,
      until: c.flight.arriveAt,
    };
  if (!isCraftDeployed(g, c)) return null;
  return { label: `On the ground, ${placeName(g, c)}`, note: "waiting for orders" };
}

export function agentStatus(g: GameState, a: Agent): Status {
  const m = g.missions.find((x) => x.agentIds.includes(a.id));
  if (m) return { kind: "field", ...missionStatus(g, m) };
  const craft = g.aircraft.find((c) => c.aboard.includes(a.id) && isCraftDeployed(g, c));
  if (craft) {
    const at = g.missions.find((x) => x.craftIds.includes(craft.id));
    return { kind: "field", ...(at ? missionStatus(g, at) : craftWhere(g, craft)!) };
  }
  const c = g.coverUps.find((x) => x.startedAt && x.agentIds.includes(a.id));
  if (c)
    return {
      kind: "covert",
      label: `${covertLabel(c)}: ${c.title}`,
      note: `back in ${timeLeft(c.doneAt - g.time)}`,
      until: c.doneAt,
      coverUpId: c.id,
    };
  const x = g.interrogations.find((i) => i.agentIds.includes(a.id));
  if (x) {
    const c = g.installations.flatMap((b) => b.captives ?? []).find((y) => y.id === x.captiveId);
    return {
      kind: "covert",
      label: `${x.purpose === "flip" ? "Turning" : "Interrogating"} the ${c?.kind ?? "detainee"} taken in ${c?.city ?? "the field"}`,
      note: `done in ${timeLeft(x.doneAt - g.time)}`,
      until: x.doneAt,
    };
  }
  if (a.arriveAt) {
    const to = installationById(g, a.baseId)?.name ?? "a new base";
    return {
      kind: "field",
      label: `In transit to ${to}`,
      note: `arrives in ${timeLeft(a.arriveAt - g.time)}`,
      until: a.arriveAt,
    };
  }
  if (isWounded(g, a))
    return {
      kind: "wounded",
      label: "Wounded",
      note: `fit ${formatDate(a.woundedUntil)}`,
      until: a.woundedUntil,
    };
  return { kind: "ready", label: "Ready", note: "" };
}

export function aircraftStatus(g: GameState, c: Aircraft): Status {
  const m = g.missions.find((x) => x.craftIds.includes(c.id));
  if (m) return { kind: "field", ...missionStatus(g, m) };
  const where = craftWhere(g, c);
  if (where) return { kind: "field", ...where };
  return { kind: "ready", label: "In the hangar", note: "ready to fly" };
}

export const STATUS_TONE: Record<StatusKind, string> = {
  ready: "good",
  field: "field",
  covert: "covert",
  wounded: "warn",
};

export { agentName } from "../sim/core/state";

/** One bar a person shows: an aptitude, or an operator's Vitality. */
interface Trait {
  id: string;
  name: string;
  short: string;
  covers: string;
  icon?: IconName;
}

/** The bars a role shows: its four aptitudes, and for an operator their Vitality. */
export const traitsOf = (role: Role): Trait[] => [
  ...APTITUDES[role].map((a) => ({
    ...a,
    ...(hasIcon(`stat-${a.id}`) ? { icon: `stat-${a.id}` as IconName } : {}),
  })),
  ...(role === "operator"
    ? [{ id: "vitality", ...VITALITY, icon: "stat-vitality" as IconName }]
    : []),
];

/** Each aptitude's colour, by its place in its role (the same four hues in every role, so a column keeps its
 *  colour), and Vitality its own. Shown on bars, column heads, and wherever a task names what it tests. */
const APT_HUES = ["#c8694e", "#5f9fc0", "#c9a55a", "#9b85c9"];
export const aptColor = (id: string): string => {
  if (id === "vitality") return "#86ad6c";
  for (const list of Object.values(APTITUDES)) {
    const i = list.findIndex((a) => a.id === id);
    if (i >= 0) return APT_HUES[i]!;
  }
  return "var(--gold)";
};

/** A trait's value for a person (whole numbers on screen; staff grow in fractions). */
export const traitValue = (p: Person & { vitality?: number }, id: string): number =>
  Math.floor(id === "vitality" ? (p.vitality ?? 0) : aptitude(p, id as Aptitude));
