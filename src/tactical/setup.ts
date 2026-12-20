// Setting up a battle: the squad and its kit, enemy pods, units placed on the map.
import { VITALITY_RANGE } from "../data/agents";
import { APTITUDE_ROLL } from "../data/aptitudes";
import { rng } from "../sim/core/rng";
import { T, tileAt, walkable, type BattleMap, type Pt3 } from "./map/map";
import { entryPoints } from "./map/spawns";
import { HORDE_WAVES, newWaves } from "./waves";
import { captiveSpot, purge, sampleSpot, staffSpot } from "./defence";
import { distance, WEAPONS, type WeaponId } from "./rules";
import { traitsOf } from "./traits";
import { LOADOUTS, roleGear } from "./loadouts";
import { dress, DRONES_FROM, threatFor, tiltOf, type ThreatState } from "./threat";
import { patrolRoute } from "./drones";
import { ELDERS } from "../data/people";
import { ITEMS, PERFECTI_SAMPLE, type ItemId } from "../data/equipment";
import {
  cloneGear,
  emptyGear,
  loadFrom,
  packGear,
  stowAnywhere,
  stowedOf,
  stowRounds,
  type Gear,
} from "../sim/people/inventory";
import { AMMO, isAmmo, PLAIN } from "../data/ammo";
import {
  type SkirmishOptions,
  DEFAULT_OPTIONS,
  type Battle,
  type Unit,
  type SquadMember,
  agentAim,
  agentTu,
  ELDER_WILL,
  ENEMY_TU,
  DRONE,
  VAMPIRE_WILL,
  type Loot,
  fireMode,
  TIERS,
  type Tier,
} from "./battle";

const AGENT_NAMES = [
  "Br. Tomasz",
  "Sr. Ines",
  "Fr. Malik",
  "Sr. Kateri",
  "Br. Anselm",
  "Sr. Miriam",
  "Fr. Diego",
  "Br. Kofi",
];

/** Groups spawns standing near each other into pods. */
function pods(points: Pt3[]): number[] {
  const out = points.map(() => -1);
  let next = 0;
  points.forEach((_, i) => {
    if (out[i]! >= 0) return;
    out[i] = next;
    const stack = [i];
    while (stack.length) {
      const j = stack.pop()!;
      points.forEach((q, k) => {
        if (out[k]! < 0 && distance(points[j]!, q) <= 6) {
          out[k] = next;
          stack.push(k);
        }
      });
    }
    next++;
  });
  return out;
}

/** A skirmish: a team (four unless told) at the landing zone against the map's spawns. */
export function newSkirmish(
  map: BattleMap,
  seed: number,
  opts: SkirmishOptions = DEFAULT_OPTIONS,
): Battle {
  const r = rng({ rng: seed ^ 0x5bd1e995 });
  const tr = traitsOf(opts.bloodline);
  const units: Unit[] = [];
  const mods = opts.mods ?? { vampireDamage: 1, vampireAim: 0 };
  const threat: ThreatState = opts.threat ?? { level: threatFor(0), fallen: 0 };
  const stat = (k: "combat" | "tradecraft" | "insight" | "faith" | "vitality") =>
    r.int(...(k === "vitality" ? VITALITY_RANGE : APTITUDE_ROLL));
  const gears = opts.loadout
    ? LOADOUTS[opts.loadout].roles
        .slice(0, opts.team ?? 4)
        .map((role) => roleGear(role, opts.bloodline).gear)
    : loadout(opts.kit, opts.team).map((weapon) => kitGear(opts.kit, weapon));
  const squad: SquadMember[] =
    opts.squad ??
    gears.map((kit, i) => {
      const vitality = stat("vitality");
      // An agent's HP is their Vitality.
      const hp = vitality;
      const combat = stat("combat");
      return {
        id: `a${i}`,
        name: AGENT_NAMES[(seed + i) % AGENT_NAMES.length]!,
        female: AGENT_NAMES[(seed + i) % AGENT_NAMES.length]!.startsWith("Sr."),
        aim: agentAim(combat),
        hp,
        maxHp: hp,
        faith: stat("faith"),
        tradecraft: stat("tradecraft"),
        insight: stat("insight"),
        gear: kit,
        armour: kitArmour(kit),
        tu: agentTu(combat),
      };
    });
  // The team lines up on the landing zone, centre first (a big team spills round it); an escape's
  // starts where it was ambushed, at the far end.
  const spots =
    (opts.escape || opts.defence) && map.start?.length
      ? map.start
      : [4, 0, 2, 6, 8, 1, 3, 5, 7].map((i) => map.lz[i]!).filter(Boolean);
  squad.forEach((a, i) => {
    const p = spots[i] ?? nearFree(map, spots[0]!, units);
    const { tu, gear, ...rest } = a;
    const g = cloneGear(gear);
    const weapon = handWeapon(g);
    // An empty gun loads from what's carried for it before the fight (free).
    if (g.weapon && !g.ammo) {
      const s = stowedOf(g, (x) => isAmmo(x) && AMMO[x].calibre === WEAPONS[weapon].calibre)[0];
      if (s) loadFrom(g, s);
    }
    units.push(
      unit({
        ...rest,
        gear: g,
        weapon,
        ammo: g.weapon ? (g.ammo ?? 0) : WEAPONS[weapon].clip,
        ...(g.loaded ? { loaded: g.loaded, lastLoaded: g.loaded } : {}),
        kind: "agent",
        side: "agent",
        ...p,
        maxTu: tu,
        alerted: true,
        // Everyone goes in concealed, however they come (a burned team too: it slipped out first);
        // not at home, with the enemy at the gate.
        concealed: !opts.defence,
        // Looking into the map, toward its middle.
        facing: Math.atan2(map.h / 2 - p.y, map.w / 2 - p.x),
      }),
    );
  });
  const enemyUnits = map.spawns.filter((s) => s.side !== "civilian");
  const pod = pods(enemyUnits);
  let vampires = 0;
  let humans = 0;
  enemyUnits.forEach((s, i) => {
    const vampire = s.side === "vampire";
    const elder = vampire && !!s.elder;
    // Every so many people a familiar, the rest thralls; every so many vampires an elite guard.
    const share = (k: number, of: number) => Math.floor((k + 1) * of) > Math.floor(k * of);
    // A starving house's vampires come feral (half of them, or all but the elder); a house that
    // runs with ferals (the Huaca Line) brings its share whatever it has eaten.
    const ferals = Math.max(opts.feral ?? 0, tiltOf(opts.bloodline).ferals ?? 0);
    const feral = vampire && !elder && ferals > 0 && (ferals >= 1 || share(vampires++, ferals));
    const tier: Tier = elder
      ? "elder"
      : feral
        ? "feral"
        : vampire
          ? share(i, opts.guards ?? 0)
            ? "guard"
            : "vampire"
          : share(humans++, opts.familiars ?? 0.5)
            ? "familiar"
            : "thrall";
    const def = TIERS[tier];
    const d = dress(r, tier, opts.bloodline, threat, r.pick<WeaponId>(def.weapons));
    const weapon = d.weapon;
    const hp = r.int(...def.hp) + (def.vampire ? 0 : tr.thrallHp) + d.hp;
    units.push(
      unit({
        id: `e${i}`,
        kind: vampire ? "vampire" : "thrall",
        side: "enemy",
        tier,
        name: elder ? (ELDERS[opts.bloodline]?.short ?? def.name) : (d.name ?? def.name),
        x: s.x,
        y: s.y,
        z: s.z,
        hp,
        maxHp: hp,
        aim: def.aim + d.aim - (vampire ? mods.vampireAim : 0),
        will: vampire && !feral ? VAMPIRE_WILL + tr.will + (elder ? ELDER_WILL : 0) : 0,
        maxTu: def.tu + d.tu,
        ...(feral ? { feral: true } : {}),
        armour: def.armour + vestArmour(d.vest),
        weapon,
        pod: pod[i]!,
        alerted: false,
        facing: r.real(0, Math.PI * 2),
        // The house's stealth is its vampires' (its thralls and familiars are only people).
        hidden: tr.hidden && vampire,
        elder,
        ...(elder && opts.agnes ? { agnes: true, name: "Agnes of Toulouse" } : {}),
        // A gun is a real one, loaded: it can be picked up when they fall, with what's left of its rounds.
        ...enemyGear(weapon, r.chance(0.5), r.chance(d.ifak ?? def.ifak), d.vest, d.frags),
      }),
    );
  });
  // The prisoner, held near the vampires; the loot, in the rooms round them.
  const lair = enemyUnits.filter((s) => s.side === "vampire")[0] ?? enemyUnits[0];
  const taken = (p: Pt3) =>
    units.some((u) => u.x === p.x && u.y === p.y && u.z === p.z) ||
    map.spawns.some((q) => q.x === p.x && q.y === p.y && q.z === p.z);
  const near = (n: number): Pt3[] => {
    const out: Pt3[] = [];
    if (!lair) return out;
    for (let d = 1; d <= 6 && out.length < n; d++)
      for (let dy = -d; dy <= d && out.length < n; dy++)
        for (let dx = -d; dx <= d && out.length < n; dx++) {
          const p = { x: lair.x + dx, y: lair.y + dy, z: lair.z };
          if (
            Math.max(Math.abs(dx), Math.abs(dy)) !== d ||
            tileAt(map, p.x, p.y, p.z) !== T.FLOOR ||
            taken(p) ||
            out.some((q) => q.x === p.x && q.y === p.y)
          )
            continue;
          if (r.chance(0.5)) out.push(p);
        }
    return out;
  };
  if (opts.hostage) {
    const n = Math.max(1, opts.hostages ?? 1);
    const held = near(n);
    // The enemy the prisoners are held beside stands guard: it never leaves them.
    const guard = units.find(
      (u) => u.side === "enemy" && lair && u.x === lair.x && u.y === lair.y && u.z === lair.z,
    );
    if (held.length && guard) guard.post = { x: guard.x, y: guard.y, z: guard.z };
    held.forEach((p, i) =>
      units.push(
        unit({
          id: `h${i}`,
          kind: "hostage",
          side: "neutral",
          name: n === 1 ? "The prisoner" : `Prisoner ${i + 1}`,
          // The first is the one the lead was about.
          ...(i === 0 && opts.heldFemale !== undefined ? { female: opts.heldFemale } : {}),
          ...p,
          hp: PRISONER_HP,
          maxHp: PRISONER_HP,
          aim: 30,
          maxTu: ENEMY_TU.hostage,
          armour: 0,
          weapon: "knife",
        }),
      ),
    );
  }
  const loot: Loot[] = near(opts.loot ?? 0).map((p, i) => ({ id: `l${i}`, ...p, by: null }));
  // The last house watches its ground from the air: a patrol drone (two round a big site) flies a
  // loop round the hideout; what it sees, the whole house knows (ai.ts patrol).
  const vamps = enemyUnits.filter((s) => s.side === "vampire");
  const home = vamps.length ? vamps : enemyUnits;
  if (threat.level >= DRONES_FROM && home.length && !opts.defence && !opts.horde && !opts.dud) {
    const centre = {
      x: Math.round(home.reduce((t, s) => t + s.x, 0) / home.length),
      y: Math.round(home.reduce((t, s) => t + s.y, 0) / home.length),
      z: map.ground,
    };
    const route = patrolRoute(map, centre, Math.round(Math.min(map.w, map.h) * 0.28));
    const count = enemyUnits.length >= 12 ? 2 : 1;
    const pod = Math.max(0, ...units.map((u) => u.pod)) + 1;
    for (let k = 0; k < count && route.length >= 3; k++) {
      const leg = Math.floor((k * route.length) / count);
      const at = route[leg]!;
      if (units.some((u) => u.x === at.x && u.y === at.y && u.z === at.z)) continue;
      units.push(
        unit({
          id: `p${k}`,
          kind: "drone",
          side: "enemy",
          name: "Patrol drone",
          ...at,
          hp: DRONE.hp,
          maxHp: DRONE.hp,
          aim: 0,
          maxTu: DRONE.tu,
          armour: 0,
          weapon: "knife",
          faith: 100,
          drone: "recon",
          pod: pod + k,
          route,
          leg: (leg + 1) % route.length,
        }),
      );
    }
  }
  map.spawns
    .filter((s) => s.side === "civilian")
    .forEach((s, i) => {
      units.push(
        unit({
          id: `c${i}`,
          kind: "civilian",
          side: "neutral",
          name: "Civilian",
          x: s.x,
          y: s.y,
          z: s.z,
          hp: 18,
          maxHp: 18,
          aim: 0,
          maxTu: ENEMY_TU.civilian,
          armour: 0,
          weapon: "pistol",
          ammo: 0,
          // A feeding: the town's people are what they came for.
          ...(opts.horde ? { prey: true } : {}),
        }),
      );
    });
  const b: Battle = {
    map,
    units,
    turn: 1,
    side: "agent",
    rng: r.int(1, 2 ** 31),
    result: null,
    night: opts.night,
    moon: opts.moon ?? 0.5,
    bloodline: opts.bloodline,
    threat,
    fire: {},
    uv: {},
    heard: {},
    ...(opts.difficulty ? { difficulty: opts.difficulty } : {}),
    ...(opts.strain ? { strain: opts.strain } : {}),
    mods,
    loot,
    // The house musters at its hideout, where its vampires are (ai.ts rollCall).
    ...(lair ? { muster: { x: lair.x, y: lair.y, z: lair.z } } : {}),
    // Waves from the edges (waves.ts): a rescue's once a prisoner is cut loose; an escape's at once;
    // a horde's, a set number, from the second turn.
    ...(opts.defence
      ? {
          defence: {
            doomed: opts.defence.waves === undefined,
            ...(opts.defence.sample ? { sample: true } : {}),
          },
          waves: newWaves(
            entryPoints(map, [...map.lz, ...(map.start ?? [])]),
            1,
            opts.defence.waves,
          ),
        }
      : {}),
    ...(opts.hostage || opts.escape || opts.horde
      ? {
          waves: newWaves(
            entryPoints(map, [
              ...map.lz,
              ...(opts.escape ? (map.start ?? []) : []),
              ...units.filter((u) => u.kind === "hostage"),
            ]),
            opts.escape ? 1 : opts.horde ? 2 : null,
            opts.horde ? HORDE_WAVES[opts.difficulty ?? "inquisitor"] : undefined,
          ),
          ...(opts.hostage ? { rescue: true } : opts.escape ? { escape: true } : { horde: true }),
        }
      : {}),
    ...(map.devices?.length
      ? {
          devices: map.devices.map((p, i) => ({ id: `d${i}`, ...p, found: false, seen: false })),
        }
      : {}),
    ...(opts.dud
      ? {
          dud: true,
          evidence: (map.evidence ?? []).map((p, i) => ({
            id: `e${i}`,
            ...p,
            found: false,
            seen: false,
          })),
        }
      : {}),
    // Civilians who see us cost secrecy after (not the townspeople a horde is after: they know).
    ...(opts.horde ? {} : { witnesses: [], witnessProfile: {} }),
    floor: [],
    nextItem: 0,
  };
  if (opts.defence) furnishDefence(b, opts.defence);
  return b;
}

/**
 * A defence: the staff in their rooms, a captive in containment. The fall of Padova (doomed): the
 * purge fires lit, and the helipad is the way out. An ordinary raid or assault is held or lost: no
 * fires, nobody leaves by the roof, the staff shelter where they are.
 */
function furnishDefence(b: Battle, d: NonNullable<SkirmishOptions["defence"]>) {
  if (b.defence?.doomed) purge(b);
  else b.map.lz = [];
  d.staff.forEach((s, i) => {
    const p = staffSpot(b, s.role);
    if (!p) return;
    b.units.push(
      unit({
        id: s.id ?? `s${i}`,
        kind: "staff",
        side: "neutral",
        name: s.name,
        ...(s.female !== undefined ? { female: s.female } : {}),
        role: s.role,
        ...p,
        hp: 16,
        maxHp: 16,
        aim: 0,
        maxTu: ENEMY_TU.staff,
        armour: 0,
        weapon: "knife",
        prey: true,
      }),
    );
  });
  const at = d.sample ? sampleSpot(b) : null;
  if (at) b.floor.push({ id: `i${b.nextItem++}`, item: PERFECTI_SAMPLE, ...at, ours: true });
  const c = d.captive ? captiveSpot(b) : null;
  if (c)
    b.units.push(
      unit({
        id: "captive",
        kind: "vampire",
        side: "neutral",
        name: "The captive",
        ...c,
        hp: 40,
        maxHp: 40,
        aim: 0,
        maxTu: 0,
        armour: 0,
        weapon: "claws",
        held: true,
      }),
    );
}

/** Vehicles that fire reaches burn out (the look: their tiles' cover stays). */
export function wreckVehicles(map: BattleMap, tiles: readonly Pt3[]) {
  for (const v of map.vehicles ?? [])
    if (
      !v.wrecked &&
      tiles.some(
        (q) => q.z === v.z && q.x >= v.x && q.y >= v.y && q.x < v.x + v.w && q.y < v.y + v.h,
      )
    )
      v.wrecked = true;
}

/** What each kit carries into a fight (data/kit.ts): knives, pistols, or rifles with a shotgun. */
export function loadout(kit: SkirmishOptions["kit"], n = 4): WeaponId[] {
  const set: WeaponId[] =
    kit === "tactical"
      ? ["rifle", "m110", "shotgun", "rifle"]
      : kit === "plainclothes"
        ? ["pistol"]
        : ["knife"];
  return Array.from({ length: n }, (_, i) => set[i % set.length]!);
}

/** A skirmish agent's loadout for a kit and a weapon: magazines, armour, and with tactical kit an
 *  incendiary and a trauma kit (and a drone and UAS goggles for the marksman and the breacher). */
export function kitGear(kit: SkirmishOptions["kit"], weapon: WeaponId): Gear {
  const item = (Object.keys(ITEMS) as ItemId[]).find(
    (x) => x !== "knife" && ITEMS[x].weapon === weapon,
  );
  const items: ItemId[] = item ? [item] : [];
  if (kit === "tactical") items.push("tactical-vest", "incendiary", "medkit");
  if (kit === "plainclothes") items.push("soft-vest", "medkit");
  // The marksman scouts with a recon drone; the breacher carries an FPV.
  if (kit === "tactical" && weapon === "m110") items.push("recon-drone", "uas-goggles");
  if (kit === "tactical" && weapon === "shotgun") items.push("fpv-drone", "uas-goggles");
  const g = packGear(items).gear;
  // Its plain round: loaded, and three loads more.
  const cal = WEAPONS[weapon].calibre;
  if (cal) {
    const round = PLAIN[cal];
    g.ammo = WEAPONS[weapon].clip;
    g.loaded = round;
    stowRounds(g, round, WEAPONS[weapon].clip * 3);
  }
  return g;
}

/** The armour a vest adds on the battlescape (as kitArmour counts it). */
/** A prisoner's health: starved and beaten, unarmoured, but holding on (it takes more than a single
 *  hit to kill them; docs/design/levels.md, Rescue). */
export const PRISONER_HP = 30;

export const vestArmour = (vest?: ItemId) =>
  vest ? Math.round((ITEMS[vest].armour ?? 0) * 15) : 0;

/** The armour value on the battlescape for a loadout (its armour: tactical kit's includes the helmet). */
export const kitArmour = (g: Gear): number => vestArmour(g.armour);

/** An enemy's gear and the rounds in its gun. */
export function enemyGear(
  weapon: WeaponId,
  spare: boolean,
  ifak: boolean,
  vest?: ItemId,
  frags = 0,
) {
  const gear = weapon === "claws" ? emptyGear() : thrallGear(weapon, spare);
  if (vest) gear.armour = vest;
  if (ifak) stowAnywhere(gear, "medkit");
  for (let i = 0; i < frags; i++) stowAnywhere(gear, "frag");
  return gear.loaded
    ? { gear, loaded: gear.loaded, lastLoaded: gear.loaded, ammo: gear.ammo ?? 0 }
    : { gear };
}

/** A thrall's gear: its gun, and perhaps a spare magazine. */
function thrallGear(weapon: WeaponId, spare: boolean): Gear {
  const item = (Object.keys(ITEMS) as ItemId[]).find(
    (x) => x !== "knife" && ITEMS[x].weapon === weapon,
  );
  if (!item) return emptyGear();
  // Loaded with the plain round, and a stack of it (two loads; three now and then).
  const cal = WEAPONS[weapon].calibre;
  const g: Gear = { weapon: item, stowed: [] };
  if (cal) {
    g.ammo = WEAPONS[weapon].clip;
    g.loaded = PLAIN[cal];
    stowRounds(g, PLAIN[cal], WEAPONS[weapon].clip * (spare ? 3 : 2));
  }
  return g;
}

/** What a loadout puts in the hand on the battlescape. */
export const handWeapon = (g: Gear): WeaponId =>
  g.weapon ? (ITEMS[g.weapon].weapon ?? "knife") : "knife";

/** A free walkable tile near `p` (for a squad bigger than the landing zone). */
function nearFree(map: BattleMap, p: Pt3, units: Unit[]): Pt3 {
  for (let d = 1; d < 8; d++)
    for (let dy = -d; dy <= d; dy++)
      for (let dx = -d; dx <= d; dx++) {
        const q = { x: p.x + dx, y: p.y + dy, z: p.z };
        if (
          walkable(map, q.x, q.y, q.z) &&
          !units.some((u) => u.x === q.x && u.y === q.y && u.z === q.z)
        )
          return q;
      }
  return p;
}

type UnitInit = Partial<Unit> &
  Pick<
    Unit,
    | "id"
    | "kind"
    | "side"
    | "name"
    | "x"
    | "y"
    | "z"
    | "hp"
    | "maxHp"
    | "aim"
    | "maxTu"
    | "armour"
    | "weapon"
  >;

export function unit(u: UnitInit): Unit {
  const out: Unit = {
    ammo: WEAPONS[u.weapon].clip,
    tu: u.maxTu,
    overwatch: false,
    crouched: false,
    alive: true,
    evacuated: false,
    alerted: false,
    pod: -1,
    facing: 0,
    gear: emptyGear(),
    mode: "snap",
    faith: 50,
    tradecraft: 0,
    insight: 0,
    will: 0,
    torpor: 0,
    dominated: false,
    dominatedOnce: false,
    hidden: false,
    captured: false,
    carrying: false,
    elder: false,
    bleeding: 0,
    stable: false,
    ...u,
  };
  out.mode = fireMode(out, out.mode);
  return out;
}
