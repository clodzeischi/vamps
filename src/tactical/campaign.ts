// From a campaign mission to a battle and back (docs/design/tactical.md).
//
// The battle uses the mission's own agents (their stats and wounds), the
// kit they flew out with, what research has given them, the site they hit
// (its size and numbers), its bloodline and the local hour (night or day).
// They come by road from the jet's airfield, and everyone starts concealed.
// The same mission always gets the same map.
import { dronesRecovered } from "./drones";
import { rankOf } from "../data/ranks";
import { PERFECTI_SAMPLE, SAMPLE_HOUSES, sampleId, type SampleHouse } from "../data/equipment";
import { carriedOut } from "./defence";
import { carried } from "../sim/people/equipment";
import { agentName } from "../sim/core/state";
import { missionAgents, SITE_KINDS, threatOf } from "../sim/missions/common";
import { type TacticalOutcome } from "../sim/missions/plays";
import { combatMods, researched } from "../sim/base/research";
import { RESEARCH_EFFECTS } from "../data/research";
import { AGNES } from "../data/bloodlines";
import { feedingOf, feralShare } from "../sim/campaign/feeding";
import type { GameState, Mission } from "../sim/core/state";
import { isNight, moonPhase } from "../sim/core/time";
import { roomsOf } from "../sim/base/building";
import { defendersOf, type DefenceOutcome } from "../sim/campaign/defence";
import { HORDE_WAVES } from "./waves";
import {
  onMap,
  type Unit,
  agentAim,
  agentTu,
  DUD_EVIDENCE,
  DEN_DEVICES,
  HORDE_CIVILIANS,
  civiliansAbout,
  isDown,
  enemies,
  type Battle,
  type SquadMember,
  survey,
} from "./battle";
import type { Adversary } from "./adversary";
import { kitArmour, newSkirmish } from "./setup";
import type { Setting } from "./map/map";
import { generateMap, type SiteSize } from "./map/mapgen";
import { churchesIn } from "../data/regions";

/** A string's hash, for seeding a mission's map. */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Snow on the ground: in winter (December to February north of the equator,
 * June to August south of it, a month either side far from it), likelier
 * the farther from the equator; none within 35° of it.
 */
function snowy(time: number, lat: number, seed: number): boolean {
  const month = new Date(time).getUTCMonth();
  const north = lat >= 0,
    a = Math.abs(lat);
  const deep = north ? [11, 0, 1].includes(month) : [5, 6, 7].includes(month);
  const edge = north ? [10, 2].includes(month) : [4, 8].includes(month);
  const chance = deep ? Math.min(1, (a - 35) / 20) : edge && a > 48 ? (a - 48) / 20 : 0;
  return chance > 0 && ((seed >>> 8) % 100) / 100 < chance;
}

/**
 * Rain (a drizzle, wet streets): about one battle in four where there's no
 * snow, a little likelier far from the tropics' dry belts. The look only.
 */
function rainy(lat: number, seed: number): boolean {
  const a = Math.abs(lat);
  const chance = a < 12 ? 0.3 : a < 32 ? 0.15 : 0.28;
  return ((seed >>> 16) % 100) / 100 < chance;
}

/**
 * The battle an attack on a base becomes (sim/campaign/defence.ts): the base
 * as built (its floor plan), everyone at home in tactical kit, the staff in
 * their rooms, a vampire held in containment if there is one; the house's
 * waves, so many (an assault) or never-ending (the fall of Padova).
 */
export function battleForDefence(s: GameState): { battle: Battle; title: string; night: boolean } {
  const d = s.defence!;
  const base = s.installations.find((i) => i.id === d.baseId)!;
  const seed = hash(`${base.id}:${d.rng}`);
  const map = generateMap({
    setting: "urban",
    size: "den",
    seed,
    thralls: 0,
    vampires: 0,
    winter: snowy(s.time, base.pos.lat, seed),
    rain: rainy(base.pos.lat, seed),
    churches: churchesIn(base.regionId),
    base: { rooms: roomsOf(base).map((r) => ({ kind: r.kind, floor: r.floor, slot: r.slot })) },
  });
  const mods = combatMods(s, "tactical", d.bloodline);
  const squad: SquadMember[] = defendersOf(s, base).map((a) => {
    const { gear } = carried(a);
    return {
      id: a.id,
      name: agentName(a),
      female: a.female,
      rank: rankOf(a).index,
      aim: agentAim(a.aptitudes.combat),
      maxHp: a.vitality,
      hp: Math.max(1, Math.min(a.vitality, Math.round(a.hp))),
      faith: a.aptitudes.faith,
      tradecraft: a.aptitudes.tradecraft,
      insight: a.aptitudes.insight,
      gear,
      armour: kitArmour(gear),
      tu: agentTu(a.aptitudes.combat),
    };
  });
  const night = isNight(s.time, base.pos.lon);
  const strain = s.bloodlines[d.bloodline]?.strain;
  const battle = newSkirmish(map, seed, {
    bloodline: d.bloodline,
    night,
    moon: moonPhase(s.time).lit,
    kit: "tactical",
    difficulty: s.difficulty,
    threat: threatOf(s),
    guards: Object.values(s.bloodlines).some((x) => x.destroyedAt !== null) ? 0.34 : 0,
    squad,
    mods: {
      vampireDamage: mods.vampireDamage ?? 1,
      vampireAim: Math.round((mods.vampireHit ?? 0) * 100),
      ...(researched(s, "domination-neurology") ? { will: RESEARCH_EFFECTS.will } : {}),
      ...(researched(s, "discernment") ? { discern: true } : {}),
      ...(researched(s, "torpor-metabolism") ? { finishLess: RESEARCH_EFFECTS.finishLess } : {}),
    },
    ...(strain
      ? { strain: { silver: strain.silver, band: strain.band, weaknesses: [...strain.weaknesses] } }
      : {}),
    feral: feralShare(feedingOf(s, d.bloodline)),
    defence: {
      staff: s.staff
        .filter((p) => p.baseId === base.id && !p.arriveAt)
        .map((p) => ({ id: p.id, name: p.name, female: p.female, role: p.role })),
      captive: (base.captives ?? []).some((c) => c.kind === "vampire"),
      ...(d.sample ? { sample: true } : {}),
      // An assault comes in waves until it's beaten; the Serpenta Sigil doesn't stop.
      ...(d.kind === "assault" ? { waves: HORDE_WAVES[s.difficulty] } : {}),
      // A raid from afar is a strike party: fewer waves.
      ...(d.kind === "raid" ? { waves: Math.max(1, HORDE_WAVES[s.difficulty] - 2) } : {}),
    },
  });
  const title =
    d.kind === "fall"
      ? `The fall of ${base.name}`
      : d.kind === "raid"
        ? `${base.name}: a raid`
        : `${base.name} under attack`;
  return { battle, title, night };
}

/** What a fought defence hands back (sim/campaign/defence.ts). */
export function defenceOutcome(b: Battle): DefenceOutcome {
  const ours = b.units.filter((u) => u.kind === "agent");
  // Out by the roof, or standing at a win: alive. Down and left behind, or dead: lost.
  const lost = (a: Unit) => !a.alive || (isDown(a) && !(a.evacuated || b.result === "won"));
  const health: Record<string, number> = {};
  for (const a of ours) if (!lost(a)) health[a.id] = isDown(a) ? 0.1 : a.hp / a.maxHp;
  const staff = b.units.filter((u) => u.kind === "staff");
  const w = b.waves;
  return {
    won: b.result === "won",
    turns: b.turn,
    dead: ours.filter(lost).map((a) => a.id),
    health,
    waves: w ? Math.max(0, w.sent - (b.units.some((u) => u.wave && onMap(u)) ? 1 : 0)) : 0,
    staffOut: staff.filter((u) => u.alive && u.evacuated).map((u) => u.id),
    sampleOut: carriedOut(b, PERFECTI_SAMPLE),
    // At a win the staff still inside live; otherwise only those out do.
    staffDead: staff
      .filter((u) => !u.alive || (b.result !== "won" && !u.evacuated))
      .map((u) => u.id),
    thrallsKilled: b.units.filter((u) => u.kind === "thrall" && u.side === "enemy" && !u.alive)
      .length,
    vampiresKilled: b.units.filter((u) => u.kind === "vampire" && u.side === "enemy" && !u.alive)
      .length,
    adversary: learned(b),
  };
}

/** What the team learned of the enemy's ranks, with a last look round as it ends. */
function learned(b: Battle): Adversary {
  survey(b);
  return structuredClone(b.adversary ?? {});
}

/** The battle a mission's pending fight becomes. */
export function battleForMission(
  s: GameState,
  m: Mission,
): { battle: Battle; title: string; night: boolean } {
  const pending = m.battle!;
  const seed = hash(`${m.id}:${pending.rng}`);
  const size: SiteSize =
    pending.site === "nest" || !pending.site
      ? "nest"
      : pending.site === "den"
        ? "den"
        : pending.site === "lair"
          ? "lair"
          : "haven";
  // Where: a rescue is mostly from a hospital or a supermarket in town; otherwise
  // mostly town or country, now and then an apartment block or a works yard.
  // Where the lead says they're held, the map is that place.
  const roll = seed % 20;
  const place = pending.held?.place;
  const landmark: "hospital" | "store" | undefined =
    place === "hospital" || place === "store"
      ? place
      : pending.hostage && !place && roll < 14
        ? roll % 2
          ? "hospital"
          : "store"
        : undefined;
  // An escape is from a meeting in town (a café, a flat): mostly the town, now and then the flats.
  const setting: Setting =
    size === "lair"
      ? "lair"
      : pending.escape || pending.horde
        ? roll < 15
          ? "urban"
          : "apartments"
        : landmark
          ? "urban"
          : place === "apartments"
            ? "apartments"
            : place === "basement"
              ? "urban"
              : roll < 11
                ? "urban"
                : roll < 13
                  ? "apartments"
                  : roll < 15
                    ? "industrial"
                    : "rural";
  // People about (more in town, far more by day); a dud's neighbours at home. A horde: the town's
  // people, out on the streets, the ones the team is there to keep alive.
  const night = isNight(s.time, m.pos.lon);
  const civilians = pending.horde
    ? HORDE_CIVILIANS
    : setting === "lair"
      ? 0
      : civiliansAbout({
          night,
          town: setting === "urban" || setting === "apartments",
          dud: pending.dud,
        });
  const map = generateMap({
    setting,
    size,
    seed,
    churches: churchesIn(m.regionId),
    // An escape's ambushers and a horde all come as waves, from the edges.
    thralls: pending.escape || pending.horde ? 0 : pending.thralls,
    vampires: pending.escape || pending.horde ? 0 : pending.vampires,
    civilians,
    ...(pending.dud ? { evidence: DUD_EVIDENCE } : {}),
    // A den: its phones and laptops, for DOMEX (sim/intel/exploit.ts).
    ...(pending.site === "den" && !pending.dud ? { devices: DEN_DEVICES } : {}),
    ...(pending.escape ? { start: missionAgents(s, m).length } : {}),
    ...(pending.horde ? { horde: true } : {}),
    basement:
      place === "basement"
        ? true
        : pending.site
          ? pending.site !== "nest" || seed % 2 === 0
          : false,
    landmark,
    // A rescue or an escape is an extraction: the long map, in (or ambushed) at one end, out at the other.
    layout: (pending.hostage || pending.escape) && size !== "lair" ? "long" : "square",
    winter: snowy(s.time, m.pos.lat, seed),
    rain: rainy(m.pos.lat, seed),
    bloodline: m.bloodline,
  });
  const mods = combatMods(s, m.kit, m.bloodline);
  const people = missionAgents(s, m);
  const squad: SquadMember[] = people.map((a) => {
    const { gear } = carried(a);
    // HP is Vitality; a wounded agent goes in with what they have left.
    const maxHp = a.vitality;
    return {
      id: a.id,
      name: `${agentName(a)}`,
      female: a.female,
      rank: rankOf(a).index,
      aim: agentAim(a.aptitudes.combat),
      maxHp,
      hp: Math.max(1, Math.min(maxHp, Math.round(a.hp))),
      faith: a.aptitudes.faith,
      tradecraft: a.aptitudes.tradecraft,
      insight: a.aptitudes.insight,
      gear,
      armour: kitArmour(gear),
      tu: agentTu(a.aptitudes.combat),
    };
  });
  const strain = s.bloodlines[m.bloodline]?.strain;
  const battle = newSkirmish(map, seed, {
    bloodline: m.bloodline,
    night,
    moon: moonPhase(s.time).lit,
    kit: m.kit,
    // An escape ends at the road out (the car), however the team came.
    difficulty: s.difficulty,
    threat: threatOf(s),
    // Elite guards show up once the first elder has fallen.
    guards: Object.values(s.bloodlines).some((x) => x.destroyedAt !== null) ? 0.34 : 0,
    squad,
    loot: pending.site && !pending.dud ? LOOT_CRATES[pending.site] : 0,
    hostage: !!pending.hostage,
    ...(pending.held ? { heldFemale: pending.held.female } : {}),
    ...(pending.dud ? { dud: true } : {}),
    ...(pending.escape ? { escape: true } : {}),
    ...(pending.horde ? { horde: true } : {}),
    mods: {
      vampireDamage: mods.vampireDamage ?? 1,
      vampireAim: Math.round((mods.vampireHit ?? 0) * 100),
      ...(researched(s, "domination-neurology") ? { will: RESEARCH_EFFECTS.will } : {}),
      ...(researched(s, "discernment") ? { discern: true } : {}),
      ...(researched(s, "pheromones") ? { blockers: true } : {}),
      ...(researched(s, "torpor-metabolism") ? { finishLess: RESEARCH_EFFECTS.finishLess } : {}),
    },
    ...(strain
      ? { strain: { silver: strain.silver, band: strain.band, weaknesses: [...strain.weaknesses] } }
      : {}),
    ...(size === "lair" && m.bloodline === AGNES ? { agnes: true } : {}),
    feral: feralShare(feedingOf(s, m.bloodline)),
  });
  const title = pending.site ? `${SITE_KINDS[pending.site].name}, ${m.city}` : m.title;
  return { battle, title, night };
}

/** Crates of what a site kept, by site. */
const LOOT_CRATES = { nest: 2, den: 3, haven: 4, lair: 5 } as const;

/**
 * The team held the field: won with no enemy left standing, so it has the
 * place to itself to gather everything up. A win by getting out (a rescue
 * out with its prisoner, an escape) with the enemy still about is not.
 */
export const heldField = (b: Battle) => b.result === "won" && !enemies(b).length;
/** A den's phones and laptops that come out: all of them with the field held (the place is
 *  searched), otherwise only those an operative picked up. */
export const devicesOut = (b: Battle) =>
  heldField(b) ? (b.devices ?? []).length : (b.devices ?? []).filter((e) => e.found).length;

/**
 * The share of the loot that comes home: all of it if the field is held (the
 * survivors cross-load it and carry it out); otherwise only the crates in the
 * hands of agents who got out (evacuated).
 */
export function lootShare(b: Battle): number {
  if (!b.loot.length) return 0;
  if (heldField(b)) return 1;
  const out = b.loot.filter((l) => {
    const u = l.by ? b.units.find((x) => x.id === l.by) : undefined;
    return u && u.alive && u.evacuated;
  }).length;
  return out / b.loot.length;
}

/** A rescue's prisoners: how many got out (freed, and out with the team), of how many. */
export function hostagesOut(b: Battle): { out: number; of: number } {
  const hs = b.units.filter((u) => u.kind === "hostage");
  return {
    out: hs.filter((h) => h.alive && h.side === "agent" && h.evacuated).length,
    of: hs.length,
  };
}

/** A rescue: saved if any prisoner got out with the team. */
export function hostageFate(b: Battle): "saved" | "lost" | null {
  const { out, of } = hostagesOut(b);
  if (!of) return null;
  return out > 0 ? "saved" : "lost";
}

/** What a finished battle hands back to the mission. */
export function battleOutcome(b: Battle): TacticalOutcome {
  const ours = b.units.filter((u) => u.kind === "agent");
  // The down come home with a win, badly hurt; left on the field otherwise, they are lost.
  const lost = (a: (typeof ours)[number]) => !a.alive || (isDown(a) && b.result !== "won");
  const health: Record<string, number> = {};
  for (const a of ours) if (!lost(a)) health[a.id] = isDown(a) ? 0.1 : a.hp / a.maxHp;
  return {
    won: b.result === "won",
    turns: b.turn,
    dead: ours.filter(lost).map((a) => a.id),
    health,
    thrallsKilled: b.units.filter((u) => u.kind === "thrall" && !u.alive).length,
    vampiresKilled: b.units.filter((u) => u.kind === "vampire" && !u.alive).length,
    captured: b.units.filter((u) => u.captured && u.kind === "vampire").length,
    // Thralls bound and carried out; with a win, those still asleep too.
    thrallsTaken: b.units.filter(
      (u) =>
        u.kind === "thrall" &&
        u.alive &&
        (u.captured || (b.result === "won" && u.sedated && !u.evacuated)),
    ).length,
    ...(b.devices ? { devices: devicesOut(b) } : {}),
    lootShare: b.loot.length ? lootShare(b) : null,
    hostage: hostageFate(b),
    gear: Object.fromEntries(
      ours
        .filter((a) => !lost(a))
        .map((a) => [a.id, { ...a.gear, stowed: a.gear.stowed.map((x) => ({ ...x })) }]),
    ),
    // Holding the field, the team picks up everything on the ground (our dead's kit, the enemy's guns
    // and rounds) and what the enemy taken alive still hold: it all goes to the armoury, to keep or
    // sell. Out under fire, it leaves it.
    recovered: heldField(b)
      ? [
          ...b.floor.map((f) => f.item),
          ...b.units
            .filter((u) => u.alive && (u.kind === "thrall" || u.kind === "vampire"))
            .flatMap((u) => [
              ...(u.gear.weapon ? [u.gear.weapon] : []),
              ...u.gear.stowed.map((x) => x.item),
            ]),
          ...(b.drones ?? []).map(() => "isr-drone" as const),
          // A lair's elder, beaten, always comes home as a sample (if nobody took one in the fight).
          ...b.units
            .filter((u) => u.elder && !u.sampled && b.bloodline in SAMPLE_HOUSES)
            .map(() => sampleId("elder", b.bloodline as SampleHouse)),
          ...dronesRecovered(b),
        ]
      : // Withdrawing (or out under fire), a recon drone still flying comes out with the team.
        dronesRecovered(b),
    noticed: [...(b.noticed ?? [])],
    adversary: learned(b),
    ...(b.dud
      ? {
          evidence: {
            found: (b.evidence ?? []).filter((e) => e.found).length,
            of: (b.evidence ?? []).length,
          },
        }
      : {}),
    witnesses: (b.witnesses ?? []).length,
    witnessed: Object.values(b.witnessProfile ?? {}).reduce((t, p) => t + p, 0),
    civiliansKilled: b.units.filter((u) => u.kind === "civilian" && !u.alive).length,
    ...(b.horde
      ? {
          civilians: {
            alive: b.units.filter((u) => u.kind === "civilian" && u.alive).length,
            of: b.units.filter((u) => u.kind === "civilian").length,
          },
        }
      : {}),
  };
}
