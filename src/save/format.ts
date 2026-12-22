// Save file format: versioned JSON, validated on the way in so a damaged or
// hand-edited file is rejected with a clear message instead of crashing later.
import { AIRCRAFT } from "../data/aircraft";
import { aptitudeIds, ROLES, type Aptitude, type Role } from "../data/aptitudes";
import { BLOODLINES } from "../data/bloodlines";
import { isDifficultyId } from "../data/difficulty";
import { isItemId } from "../data/equipment";
import { FACILITIES, INSTALLATIONS, STAFF_KINDS } from "../data/installations";
import { isKitId } from "../data/kit";
import { CULTURES } from "../data/names";
import { isRegionId, REGIONS } from "../data/regions";
import { isProjectId, projectById } from "../data/research";
import { areAptitudes } from "../sim/people/aptitudes";
import { clearHalls, ROOM_KINDS } from "../sim/base/building";
import { exploitHours } from "../sim/intel/exploit";
import { HOUR } from "../sim/core/time";
import { reachOf } from "../data/aircraft";
import { cargoSeatsOf, holdFits, seatsLeft } from "../sim/base/load";
import { isCoverUpTemplate } from "../sim/campaign/coverups";
import { isAssetKind, US_STANCES } from "../sim/intel/humint";
import { PRIOR } from "../sim/intel/intel";
import { isGear } from "../sim/people/inventory";
import { aircraftAt, aircraftOnOrder } from "../sim/people/personnel";
import { TIER_DIFFICULTY } from "../sim/intel/judged";
import { isGoodId } from "../sim/economy/market";
import { isMediaLevel } from "../sim/campaign/media";
import { basesOf, STATE_VERSION, type Captive, type GameState } from "../sim/core/state";
import { unpackBattle } from "../tactical/save";

const SAVE_FORMAT = "vamps-save";

interface SaveFile {
  format: typeof SAVE_FORMAT;
  version: number;
  savedAt: string;
  state: GameState;
}

export class SaveError extends Error {}

export function serialize(state: GameState): string {
  const file: SaveFile = {
    format: SAVE_FORMAT,
    version: STATE_VERSION,
    savedAt: new Date().toISOString(),
    state,
  };
  return JSON.stringify(file);
}

export function deserialize(text: string): GameState {
  let file: Partial<SaveFile>;
  try {
    file = JSON.parse(text) as Partial<SaveFile>;
  } catch {
    throw new SaveError("This is not a Vamps save file (it isn't valid JSON).");
  }
  if (!file || file.format !== SAVE_FORMAT || typeof file.version !== "number" || !file.state)
    throw new SaveError("This is not a Vamps save file.");
  if (file.version > STATE_VERSION)
    throw new SaveError(
      "This save comes from a newer version of the game. Reload the page to update.",
    );
  // Saves from before 1.0 were never upgraded and still aren't (docs/WEB_PORT.md, Saves).
  if (file.version < FIRST_RELEASED)
    throw new SaveError(
      "This save comes from a version of the game before 1.0 and can no longer be loaded.",
    );
  return validate(migrate(file.state as unknown as Record<string, unknown>, file.version));
}

/** The state version Vamps 1.0.0 shipped with: every save from it on is upgraded, never refused. */
export const FIRST_RELEASED = 16;

/**
 * Since 1.0 a change to the saved shape bumps STATE_VERSION and adds a step here (user,
 * 2026-12-12): MIGRATIONS[v] takes a version-v state to v + 1, in place. A save is brought up
 * step by step to today's version, then validated as usual.
 */
export const MIGRATIONS: Record<number, (state: Record<string, unknown>) => void> = {
  /** 16 → 17: the Lantern suit and the made-to-sell goods are gone (docs/DECISIONS.md,
   *  2026-12-13). Drop the suit wherever it is worn or stored, the goods from the market, and the
   *  jobs and topics that made them. */
  16(state) {
    const gone = new Set([
      "lantern-suit",
      "make-lantern-suit",
      "make-plasma",
      "make-blockers",
      "make-sterilisers",
      "make-inserts",
    ]);
    const market = state.market as
      { stock?: Record<string, unknown>; demand?: Record<string, unknown> } | undefined;
    for (const g of ["plasma", "blockers", "sterilisers", "inserts"]) {
      delete market?.stock?.[g];
      delete market?.demand?.[g];
    }
    for (const i of (state.installations ?? []) as { armoury?: Record<string, unknown> }[])
      delete i.armoury?.["lantern-suit"];
    for (const a of (state.agents ?? []) as {
      gear?: { armour?: string; stowed?: { item?: string }[] };
    }[]) {
      if (a.gear?.armour === "lantern-suit") delete a.gear.armour;
      if (a.gear?.stowed) a.gear.stowed = a.gear.stowed.filter((x) => x.item !== "lantern-suit");
    }
    state.projects = ((state.projects ?? []) as { projectId?: string }[]).filter(
      (p) => !gone.has(p.projectId ?? ""),
    );
    for (const key of ["research", "engineering"]) {
      const part = state[key] as { done?: string[] } | undefined;
      if (part?.done) part.done = part.done.filter((id) => !gone.has(id));
    }
  },
  /** 17 → 18: the Adversary, what battles teach of the enemy's ranks (docs/DECISIONS.md,
   *  2026-12-13). Nothing learned yet. */
  17(state) {
    state.adversary ??= {};
  },
  /** 18 → 19: the helmet is part of tactical armour, no longer an item, and its slot is the head's
   *  (optics, UAS goggles; docs/DECISIONS.md, 2026-12-14). Every gear's `helmet` becomes `head`,
   *  and helmets go wherever they are: worn, carried, stored, aboard, on order, on a battle's floor. */
  18(state) {
    const HELMET = "helmet";
    type G = { helmet?: string; head?: string; stowed?: { item?: string }[] };
    const gear = (g: G | undefined) => {
      if (!g) return;
      if (g.helmet && g.helmet !== HELMET) g.head = g.helmet;
      delete g.helmet;
      if (g.stowed) g.stowed = g.stowed.filter((x) => x.item !== HELMET);
    };
    for (const a of (state.agents ?? []) as { gear?: G }[]) gear(a.gear);
    for (const i of (state.installations ?? []) as { armoury?: Record<string, unknown> }[])
      delete i.armoury?.[HELMET];
    for (const c of (state.aircraft ?? []) as {
      cargo?: { items?: Record<string, unknown>; laid?: { item?: string }[] };
    }[]) {
      delete c.cargo?.items?.[HELMET];
      if (c.cargo?.laid) c.cargo.laid = c.cargo.laid.filter((p) => p.item !== HELMET);
    }
    for (const x of (state.shipments ?? []) as { items?: Record<string, unknown> }[])
      delete x.items?.[HELMET];
    delete (state.market as { demand?: Record<string, unknown> } | undefined)?.demand?.[
      `item:${HELMET}`
    ];
    // A battle under way: its units' gear and what lies on the floor.
    const battle = (b: { units?: { gear?: G }[]; floor?: { item?: string }[] } | undefined) => {
      for (const u of b?.units ?? []) gear(u.gear);
      if (b?.floor) b.floor = b.floor.filter((x) => x.item !== HELMET);
    };
    for (const m of (state.missions ?? []) as {
      battle?: { live?: { battle?: Parameters<typeof battle>[0] } };
    }[])
      battle(m.battle?.live?.battle);
    battle(
      (state.defence as { live?: { battle?: Parameters<typeof battle>[0] } } | undefined)?.live
        ?.battle,
    );
  },
  /** 19 → 20: the section searches for specialists (a "talent" task; candidates it found carry
   *  `spotted`; docs/DECISIONS.md, 2026-12-19). Both are new; nothing to convert. */
  19() {},
  /** 20 → 21: the research rework (docs/DECISIONS.md, 2026-12-19). Each house's Strain becomes its
   *  Analysis; History, Lineage, the Family Tree, the Root Strain, Antisense silencing and the topics
   *  the tree no longer has are gone (their work in progress too). The Perfecti strain is now the
   *  last step before her (Act III): done before the Root Strain, it was only her house analysed. */
  20(state) {
    const houses = ["ashgrove", "huaca", "carcassonne", "sahel", "jade", "nullarbor"];
    const gone = new Set([
      "family-tree",
      "root-strain",
      "antisense",
      "forensic-pathology",
      "domination-neurology",
      "led-arrays",
      "thermoregulation",
      "persistent-isr",
      "bite-weave",
      "make-lumen-365",
      "make-lumen-405",
      "make-thermal-sight",
      "make-isr-drone",
      "make-uhmwpe-vest",
      ...houses.flatMap((h) => [`strain-${h}`, `lineage-${h}`, `history-${h}`]),
    ]);
    const research = state.research as { done?: string[] } | undefined;
    // Before the Root Strain, the Perfecti strain was her house's analysis (under way: start again).
    const early = !research?.done?.includes("root-strain");
    if (research?.done) {
      const done = new Set(research.done);
      if (done.has("perfecti-strain") && early) {
        done.delete("perfecti-strain");
        done.add("analysis-carcassonne");
      }
      for (const h of houses) if (done.has(`strain-${h}`)) done.add(`analysis-${h}`);
      research.done = [...done].filter((id) => !gone.has(id));
    }
    const engineering = state.engineering as { done?: string[] } | undefined;
    if (engineering?.done) engineering.done = engineering.done.filter((id) => !gone.has(id));
    state.projects = ((state.projects ?? []) as { projectId?: string }[]).filter(
      (p) => !gone.has(p.projectId ?? "") && !(p.projectId === "perfecti-strain" && early),
    );
    const sold = (state.market as { sold?: Record<string, unknown> } | undefined)?.sold;
    for (const id of Object.keys(sold ?? {})) if (gone.has(id)) delete sold![id];
  },
  /** 21 → 22: crouching is a stance taken with C (docs/DECISIONS.md, 2026-12-20). A battle under
   *  way: each unit's `sneak` becomes `crouched`. */
  21(state) {
    type B = { units?: Record<string, unknown>[] } | undefined;
    const battle = (b: B) => {
      for (const u of b?.units ?? []) {
        u.crouched = !!u.sneak;
        delete u.sneak;
      }
    };
    for (const m of (state.missions ?? []) as { battle?: { live?: { battle?: B } } }[])
      battle(m.battle?.live?.battle);
    battle((state.defence as { live?: { battle?: B } } | undefined)?.live?.battle);
  },
  /** 22 → 23: the UHMWPE vest is gone (docs/DECISIONS.md, 2026-12-21). Wherever it is (worn,
   *  carried, stored, aboard, shipped, on a battle's units or floor), it becomes a soft vest. */
  22(state) {
    const GONE = "uhmwpe-vest",
      NOW = "soft-vest";
    const walk = (x: unknown): unknown => {
      if (x === GONE) return NOW;
      if (Array.isArray(x)) return x.map(walk);
      if (!x || typeof x !== "object") return x;
      const o = x as Record<string, unknown>;
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(o)) {
        const key = k === GONE ? NOW : k === `item:${GONE}` ? `item:${NOW}` : k;
        const val = walk(v);
        // A count of vests (an armoury, a hold): added to the soft vests already there.
        out[key] =
          typeof val === "number" && typeof out[key] === "number"
            ? (out[key] as number) + val
            : val;
      }
      for (const k of Object.keys(o)) delete o[k];
      return Object.assign(o, out);
    };
    walk(state);
  },
  /** 23 → 24: the UV flare and the strobe are gone, and their workshop jobs (docs/DECISIONS.md,
   *  2026-12-21). Wherever one is (stored, carried, aboard, shipped, in demand, on a battle's units or
   *  floor), it goes; a battle under way loses its lit tiles. */
  23(state) {
    const GONE = new Set(["uv-flare", "strobe", "make-uv-flare", "make-strobe"]);
    const gone = (x: unknown) =>
      (typeof x === "string" && GONE.has(x)) ||
      (!!x &&
        typeof x === "object" &&
        ["item", "projectId"].some((k) => GONE.has((x as Record<string, unknown>)[k] as string)));
    const walk = (x: unknown): void => {
      if (Array.isArray(x)) {
        const kept = x.filter((v) => !gone(v));
        x.splice(0, x.length, ...kept);
        kept.forEach(walk);
      } else if (x && typeof x === "object") {
        const o = x as Record<string, unknown>;
        for (const k of Object.keys(o)) {
          if (GONE.has(k) || GONE.has(k.replace(/^item:/, ""))) delete o[k];
          else walk(o[k]);
        }
      }
    };
    walk(state);
    type B = { uv?: unknown } | undefined;
    for (const m of (state.missions ?? []) as { battle?: { live?: { battle?: B } } }[])
      delete m.battle?.live?.battle?.uv;
    delete (state.defence as { live?: { battle?: B } } | undefined)?.live?.battle?.uv;
  },
  /** 24 → 25: the smoke grenade (docs/DECISIONS.md, 2026-12-21): a battle may carry `smoke`. New;
   *  nothing to convert. */
  24() {},
};

export function migrate(state: Record<string, unknown>, from: number): unknown {
  for (let v = from; v < STATE_VERSION; v++) {
    const step = MIGRATIONS[v];
    if (!step) throw new SaveError(`This save can't be upgraded (no step from version ${v}).`);
    step(state);
  }
  return state;
}

function num(v: unknown, what: string) {
  if (typeof v !== "number" || !Number.isFinite(v))
    throw new SaveError(`Save is damaged: ${what} is not a number.`);
}

function need(ok: unknown, what: string): asserts ok {
  if (!ok) throw new SaveError(`Save is damaged: ${what}.`);
}

/** One of a role's four aptitudes. */
const isTalentAptitude = (role: Role, id: unknown) => aptitudeIds(role).includes(id as Aptitude);
const isObject = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === "object" && !Array.isArray(x);
const isCount = (x: unknown) => Number.isInteger(x) && (x as number) >= 0;
const isTime = (x: unknown) => x === null || (typeof x === "number" && Number.isFinite(x));
const isBloodline = (id: string) => BLOODLINES.some((b) => b.id === id);
const areItems = (x: unknown) =>
  isObject(x) && Object.entries(x).every(([k, n]) => isItemId(k) && isCount(n));
const isCaptive = (c: Captive | null) =>
  !!c && (c.kind === "thrall" || c.kind === "vampire") && isBloodline(c.bloodline);
const isBook = (b: unknown) =>
  isObject(b) && Array.isArray(b.secrecy) && isObject(b.support) && isObject(b.contribution);

const LISTS = [
  "installations",
  "agents",
  "staff",
  "candidates",
  "cases",
  "aircraft",
  "operations",
  "leads",
  "missions",
  "sites",
  "fallen",
  "coverUps",
  "exploits",
  "interrogations",
  "assets",
  "projects",
  "events",
  "log",
] as const;
const OBJECTS = [
  "regions",
  "section",
  "networks",
  "bloodlines",
  "adversary",
  "nextOperation",
  "media",
  "market",
  "research",
  "engineering",
  "story",
  "ledger",
] as const;
const NUMBERS = [
  "seed",
  "rng",
  "startTime",
  "time",
  "funds",
  "secrecy",
  "heat",
  "mediaSpent",
  "debtMonths",
  "nextId",
  "monthIndex",
  "monthStartSupport",
] as const;

function validate(raw: unknown): GameState {
  need(isObject(raw), "state");
  const s = raw as unknown as GameState;
  check(s);
  settle(s);
  return s;
}

/** Is everything there, of the right shape, and known to the game? If not the save is refused. */
function check(s: GameState) {
  checkTopLevel(s);
  checkWorld(s);
  checkBases(s);
  checkPeopleAndAircraft(s);
  checkHouses(s);
  checkFieldWork(s);
  checkResearchAndMarket(s);
  checkStory(s);
}

/** The state's lists, objects, numbers and flags are all there. */
function checkTopLevel(s: GameState) {
  for (const k of LISTS)
    need(Array.isArray(s[k]) && (s[k] as unknown[]).every((x) => isObject(x)), k);
  for (const k of OBJECTS) need(isObject(s[k]), k);
  for (const k of NUMBERS) num(s[k], k);
  need(isDifficultyId(s.difficulty), "unknown difficulty");
  need(s.brutal === undefined || typeof s.brutal === "boolean", "brutal");
  need(typeof s.openWar === "boolean" && typeof s.hostileWarned === "boolean", "flags");
  need(s.gameOver === null || typeof s.gameOver === "string", "gameOver");
  need(s.lastReport === null || isObject(s.lastReport), "lastReport");
  need(
    s.lastIncident === null || (isObject(s.lastIncident) && isRegionId(s.lastIncident.regionId)),
    "lastIncident",
  );
  need(
    isBook(s.ledger.current) && (s.ledger.previous === null || isBook(s.ledger.previous)),
    "ledger",
  );
}

/** The world: regions, support, pledges, media campaigns; everything in a known region. */
function checkWorld(s: GameState) {
  for (const r of REGIONS) num(s.regions[r.id]?.support, `support in ${r.id}`);
  for (const [id, r] of Object.entries(s.regions)) {
    need(isRegionId(id), `unknown region "${id}"`);
    if (r.pledge !== undefined) num(r.pledge, `pledge of ${id}`);
    if (r.credit !== undefined) num(r.credit, `record of ${id}`);
    if (r.activity !== undefined) num(r.activity, `activity in ${id}`);
    if (r.bled !== undefined) num(r.bled, `harm in ${id}`);
    if (r.offeredAt !== undefined) num(r.offeredAt, `offer from ${id}`);
    if (r.patron !== undefined) {
      need(isObject(r.patron), `cooperation with ${id}`);
      num(r.patron.since, `cooperation with ${id}`);
      num(r.patron.strikes, `cooperation with ${id}`);
    }
  }
  for (const key of [
    "installations",
    "operations",
    "leads",
    "missions",
    "sites",
    "coverUps",
    "assets",
  ] as const)
    for (const x of s[key]) need(isRegionId(x.regionId), `unknown region "${x.regionId}" (${key})`);
  for (const [id, level] of Object.entries(s.media))
    need(isRegionId(id) && isMediaLevel(level), `media campaign in ${id}`);
}

/** Bases: the building and what it holds. */
function checkBases(s: GameState) {
  for (const i of s.installations) {
    need(i.kind in INSTALLATIONS, `unknown installation type "${i.kind}"`);
    num(i.pos?.lat, "installation position");
    num(i.pos?.lon, "installation position");
    num(i.readyAt, "installation readyAt");
    for (const k of ["hangars", "sigintCentre"] as const)
      if (i[k] !== undefined) num(i[k], `${i.name} ${k}`);
    need(i.armoury === undefined || areItems(i.armoury), `armoury at ${i.name}`);
    need(
      i.captives === undefined || (Array.isArray(i.captives) && i.captives.every(isCaptive)),
      `captives at ${i.name}`,
    );
    need(
      i.devices === undefined ||
        (Array.isArray(i.devices) &&
          i.devices.every(
            (d) => isObject(d) && isBloodline(d.bloodline) && typeof d.siteId === "string",
          )),
      `devices at ${i.name}`,
    );
    need(
      i.kind !== "base" ||
        (Array.isArray(i.rooms) &&
          i.rooms.every(
            (r) =>
              isObject(r) &&
              ROOM_KINDS.includes(r.kind) &&
              Number.isInteger(r.floor) &&
              r.floor >= -1 &&
              r.floor <= 1 &&
              Number.isInteger(r.slot) &&
              r.slot >= 0 &&
              r.slot < 8,
          )),
      `rooms at ${i.name}`,
    );
  }
}

/** People (names, cultures, roles, aptitudes, gear) and aircraft (cargo, transfers). */
function checkPeopleAndAircraft(s: GameState) {
  for (const p of [...s.agents, ...s.staff, ...s.candidates]) {
    need(
      typeof p.id === "string" &&
        typeof p.name === "string" &&
        p.culture in CULTURES &&
        ROLES.includes(p.role),
      "a person's name, culture or role",
    );
    need(areAptitudes(p.aptitudes, p.role), `${p.name}'s aptitudes`);
  }
  for (const c of s.candidates)
    need(
      c.spotted === undefined ||
        (isObject(c.spotted) &&
          isTalentAptitude(c.role, c.spotted.aptitude) &&
          typeof c.spotted.background === "string" &&
          Number.isFinite(c.spotted.until)),
      `${c.name}'s file`,
    );
  for (const p of [...s.agents, ...s.staff])
    if (p.arriveAt !== undefined) num(p.arriveAt, `${p.name}'s arrival`);
  for (const p of s.staff) need(STAFF_KINDS.includes(p.role), `${p.name}'s role`);
  for (const a of s.agents) {
    num(a.vitality, `${a.name}'s Vitality`);
    num(a.hp, `${a.name}'s health`);
    need(a.gear === undefined || isGear(a.gear, isItemId), `${a.name}'s gear`);
  }
  for (const c of s.aircraft) {
    need(c.kind in AIRCRAFT, `unknown aircraft "${c.kind}"`);
    need(c.tanks === undefined || typeof c.tanks === "boolean", `fuel tanks of ${c.name}`);
    need(c.surgery === undefined || typeof c.surgery === "boolean", `surgical module of ${c.name}`);
    need(
      !c.cargo ||
        (Array.isArray(c.cargo.captives) &&
          c.cargo.captives.every(isCaptive) &&
          (c.cargo.items === undefined || areItems(c.cargo.items)) &&
          (c.cargo.laid === undefined ||
            (Array.isArray(c.cargo.laid) &&
              c.cargo.laid.every(
                (p) => isObject(p) && isItemId(p.item) && isCount(p.x) && isCount(p.y),
              )))),
      `cargo of ${c.name}`,
    );
    need(
      isObject(c.pos) &&
        Number.isFinite(c.pos.lat) &&
        Number.isFinite(c.pos.lon) &&
        Number.isFinite(c.fuelNm) &&
        Array.isArray(c.aboard) &&
        (c.at === null || (isObject(c.at) && typeof c.at.kind === "string")),
      `position of ${c.name}`,
    );
    need(
      !c.flight ||
        (Number.isFinite(c.flight.arriveAt) &&
          Array.isArray(c.flight.legs) &&
          c.flight.legs.length > 0),
      `flight of ${c.name}`,
    );
  }
  need(
    s.shipments === undefined ||
      (Array.isArray(s.shipments) &&
        s.shipments.every(
          (x) =>
            isObject(x) &&
            Number.isFinite(x.arriveAt) &&
            areItems(x.items) &&
            (x.aircraft === undefined ||
              (isObject(x.aircraft) &&
                Object.entries(x.aircraft).every(
                  ([k, n]) => k in AIRCRAFT && Number.isInteger(n) && (n as number) >= 0,
                ))),
        )),
    "shipments",
  );
}

/** Where a targeting task looks: a house, or a region. */
const isFindTarget = (find: unknown) =>
  isObject(find) &&
  ((find.kind === "house" && isBloodline(find.id as string)) ||
    (find.kind === "region" && isRegionId(find.id as string)));

/** The houses and the hunt for them: networks, cases, leads, the section's work. */
function checkHouses(s: GameState) {
  for (const b of BLOODLINES) {
    const n = s.networks[b.id];
    need(
      n &&
        Array.isArray(n.sites) &&
        n.sites.length &&
        n.sites.every(
          (x) =>
            isObject(x) &&
            typeof x.id === "string" &&
            isRegionId(x.regionId) &&
            ["nest", "den", "lair"].includes(x.kind) &&
            typeof x.known === "boolean" &&
            typeof x.raided === "boolean",
        ) &&
        isCount(n.clues) &&
        isCount(n.pages) &&
        Array.isArray(n.lairIntel) &&
        n.lairIntel.every((x) => typeof x === "string") &&
        isTime(n.nextAssaultAt),
      `network of ${b.name}`,
    );
    need(
      isObject(s.bloodlines[b.id]) &&
        isTime(s.bloodlines[b.id]!.destroyedAt) &&
        isObject(s.bloodlines[b.id]!.strain),
      `war with ${b.name}`,
    );
  }
  for (const x of [...s.operations, ...s.sites])
    need(isBloodline(x.bloodline), `unknown bloodline "${x.bloodline}"`);
  for (const x of s.sites) need(typeof x.netId === "string", "site netId");
  for (const c of s.cases)
    need(
      typeof c.id === "string" &&
        typeof c.real === "boolean" &&
        c.prior > 0 &&
        c.prior < 1 &&
        Array.isArray(c.evidence) &&
        c.evidence.every(
          (e) => isObject(e) && Number.isFinite(e.lr) && e.lr > 0 && typeof e.text === "string",
        ),
      "cases",
    );
  const cases = new Set(s.cases.map((c) => c.id));
  for (const l of s.leads)
    need(
      l.via in PRIOR && cases.has(l.caseId) && (l.asset === undefined || isAssetKind(l.asset)),
      "leads",
    );
  need(Array.isArray(s.section?.tasks), "section tasks");
  for (const t of s.section.tasks)
    need(
      isObject(t) &&
        typeof t.id === "string" &&
        Number.isFinite(t.points) &&
        ((t.kind === "target" && isFindTarget(t.scope)) ||
          (t.kind === "source" &&
            isAssetKind(t.asset) &&
            isRegionId(t.regionId) &&
            isCount(t.found)) ||
          (t.kind === "talent" &&
            ROLES.includes(t.role) &&
            isTalentAptitude(t.role, t.aptitude) &&
            isCount(t.found)) ||
          (t.kind === "lead" && typeof t.leadId === "string")),
      "section task",
    );
}

/** Teams in the field, cover-ups and HUMINT assets. */
function checkFieldWork(s: GameState) {
  for (const m of s.missions) {
    need(isKitId(m.kit) && Array.isArray(m.agentIds) && Array.isArray(m.craftIds), "missions");
  }
  for (const c of s.coverUps) {
    need(
      isCoverUpTemplate(c.template) &&
        Array.isArray(c.agentIds) &&
        ["coverup", "call", "disinfo", "meeting", "spot"].includes(c.kind) &&
        c.tier in TIER_DIFFICULTY &&
        isObject(c.weights),
      "coverUps",
    );
    for (const k of ["cost", "days", "agents", "gain", "expiresAt", "startedAt", "doneAt"] as const)
      num(c[k], `cover-up ${k}`);
  }
  for (const a of s.assets)
    need(
      isAssetKind(a.kind) &&
        (a.stage === "contact" || a.stage === "agent") &&
        Number.isFinite(a.monthly) &&
        Number.isFinite(a.meetings) &&
        Number.isFinite(a.lastMet) &&
        typeof a.habits === "string" &&
        US_STANCES.includes(a.us) &&
        isObject(a.known) &&
        isObject(a.read) &&
        Number.isFinite(a.pos?.lat),
      "assets",
    );
}

/** Research, engineering and the dark web. */
function checkResearchAndMarket(s: GameState) {
  for (const key of ["research", "engineering"] as const)
    need(
      Array.isArray(s[key].done) && s[key].done.every((id) => projectById(id)?.kind === key),
      key,
    );
  for (const p of s.projects) {
    need(isProjectId(p.projectId), `unknown project "${p.projectId}"`);
    num(p.progress, "project progress");
    need(p.count === undefined || isCount(p.count), "project count");
  }
  const mk = s.market;
  need(
    isObject(mk.stock) &&
      Object.entries(mk.stock).every(([k, n]) => isGoodId(k) && Number.isFinite(n)),
    "market stock",
  );
  need(
    isObject(mk.demand) &&
      Object.entries(mk.demand).every(
        ([k, n]) =>
          (k === "artifacts" ||
            isGoodId(k) ||
            (k.startsWith("item:") && isItemId(k.slice(5))) ||
            (k.startsWith("aircraft:") && k.slice(9) in AIRCRAFT)) &&
          Number.isFinite(n),
      ),
    "market demand",
  );
  need(
    Array.isArray(mk.artifacts) &&
      mk.artifacts.every(
        (a) => typeof a?.name === "string" && Number.isFinite(a.value) && isRegionId(a.regionId),
      ),
    "artifacts",
  );
  need(Array.isArray(mk.found) && mk.found.every((n) => typeof n === "string"), "artifacts found");
  num(mk.earned, "market earned");
  need(
    mk.sold === undefined ||
      (isObject(mk.sold) &&
        Object.entries(mk.sold).every(
          ([k, v]) => isProjectId(k) && Number.isFinite(v?.soldAt) && Number.isFinite(v?.publicAt),
        )),
    "research sold",
  );
}

/** The story: the act, its flags and times. */
function checkStory(s: GameState) {
  const st = s.story;
  need(
    [1, 2, 3].includes(st.act) &&
      typeof st.exposed === "boolean" &&
      typeof st.won === "boolean" &&
      typeof st.guidance === "boolean" &&
      Array.isArray(st.beats),
    "story",
  );
  num(st.fallAt, "story fallAt");
  num(st.dispatches, "story dispatches");
  need(
    isTime(st.fellAt) && isTime(st.returnedAt) && isTime(st.nextDispatchAt) && isTime(st.tissueAt),
    "story times",
  );
  need(
    !!st.guided &&
      typeof st.guided === "object" &&
      Object.values(st.guided).every((t) => Number.isFinite(t)),
    "story guided",
  );
}

/**
 * Loose ends, not damage: play itself leaves references to things that are
 * gone (a lead whose operation is over, a parcel for a lost base, a lead
 * scientist who left) until the next tick clears them. They're dropped.
 */
function settle(s: GameState) {
  const ids = (xs: readonly { id: string }[]) => new Set(xs.map((x) => x.id));
  // No room stands in a ground-floor hall (the security hall came after rooms could go there).
  for (const b of basesOf(s)) clearHalls(b);
  // A jet on the ground at one of our bases is full (auxiliary tanks were once fitted empty).
  for (const a of s.aircraft)
    if (a.at?.kind === "base" && !a.flight) a.fuelNm = Math.max(a.fuelNm, reachOf(a));
  // With its base go its people, aircraft, parcels and jobs (the Order's research has no base).
  const bases = ids(basesOf(s));
  s.agents = s.agents.filter((a) => bases.has(a.baseId));
  s.staff = s.staff.filter((p) => bases.has(p.baseId));
  s.aircraft = s.aircraft.filter((a) => bases.has(a.baseId));
  if (s.shipments) s.shipments = s.shipments.filter((x) => bases.has(x.toBaseId));
  s.projects = s.projects.filter((p) =>
    projectById(p.projectId)!.kind === "research" && !p.captiveId
      ? p.baseId === ""
      : bases.has(p.baseId),
  );
  // A real lead is about an operation.
  const ops = ids(s.operations);
  const noise = new Set(s.cases.filter((c) => !c.real).map((c) => c.id));
  s.leads = s.leads.filter((l) => ops.has(l.opId ?? "") || noise.has(l.caseId));
  const leads = ids(s.leads);
  s.section.tasks = s.section.tasks.filter((t) => t.kind !== "lead" || leads.has(t.leadId));
  const sites = ids(s.sites);
  for (const b of Object.values(s.bloodlines))
    if (b.lairId && !sites.has(b.lairId)) b.lairId = null;

  // Teams: without the dead and the aircraft lost.
  const agents = ids(s.agents),
    craft = ids(s.aircraft);
  for (const m of s.missions) m.craftIds = m.craftIds.filter((id) => craft.has(id));
  s.missions = s.missions.filter((m) => m.craftIds.length);
  const people = new Set([...agents, ...ids(s.staff)]);
  for (const a of s.aircraft) a.aboard = a.aboard.filter((id) => people.has(id));
  for (const m of s.missions) {
    m.agentIds = m.agentIds.filter((id) => agents.has(id));
    // A battle under way that doesn't unpack starts over from its Contact event.
    if (m.battle?.live) {
      try {
        unpackBattle(m.battle.live.battle);
      } catch {
        delete m.battle.live;
      }
    }
  }
  const missions = ids(s.missions);
  for (const x of [...s.leads, ...s.sites])
    if (x.missionId && !missions.has(x.missionId)) x.missionId = null;
  // An operator's work on a den's captive or devices stops if they are gone.
  s.exploits = s.exploits.filter(
    (x) =>
      agents.has(x.agentId) &&
      (x.kind === "domex"
        ? s.installations.some((i) => i.devices?.some((d) => d.id === x.materialId))
        : s.installations.some((i) => i.captives?.some((c) => c.id === x.materialId))),
  );
  // DOMEX is measured in hours now (2026-12-13): a job begun on the old, slower clock ends as a new
  // one would.
  for (const x of s.exploits) {
    const a = s.agents.find((y) => y.id === x.agentId);
    if (a) x.doneAt = Math.min(x.doneAt, x.startedAt + exploitHours(a, x.kind) * HOUR);
  }
  // An interrogation stops if its detainee or any of its operators is gone.
  s.interrogations = s.interrogations.filter(
    (x) =>
      x.agentIds.length > 0 &&
      x.agentIds.every((id) => agents.has(id)) &&
      s.installations.some(
        (i) => i.id === x.baseId && i.captives?.some((c) => c.id === x.captiveId),
      ),
  );
  // A running cover-up that lost its agents can't go on.
  for (const c of s.coverUps) c.agentIds = c.agentIds.filter((id) => agents.has(id));
  s.coverUps = s.coverUps.filter((c) => !c.startedAt || c.agentIds.length === c.agents);
  // An event waiting for orders needs its decision or its battle.
  s.events = s.events.filter(
    (e) =>
      (e.kind !== "arrival" || s.missions.some((m) => m.id === e.refId && m.decision)) &&
      (e.kind !== "battle" || s.missions.some((m) => m.id === e.refId && m.battle)) &&
      (e.kind !== "defence" || !!s.defence),
  );
  // An attack on a base without its base (or its event) can't be settled; one under way that
  // doesn't unpack starts over from its event.
  if (s.defence && !s.installations.some((i) => i.id === s.defence!.baseId)) delete s.defence;
  if (s.defence?.live)
    try {
      unpackBattle(s.defence.live.battle);
    } catch {
      delete s.defence.live;
    }

  // Saves from before two hangars a base and seats that turn into hold space: a base keeps the
  // hangars its jets need, and a jet takes out empty seats until its cargo fits the hold.
  const cap = FACILITIES.hangar.max;
  for (const b of s.installations)
    if ((b.hangars ?? 0) > cap)
      b.hangars = Math.max(cap, aircraftAt(s, b.id).length + aircraftOnOrder(s, b.id));
  for (const c of s.aircraft)
    while (!holdFits(c, c.cargo?.items) && seatsLeft(c) > 0) c.cargoSeats = cargoSeatsOf(c) + 1;
  // Saves from before ranks: what they joined with is guessed as the middle of the roll (50), or
  // less where they're still below it, so a veteran keeps the rank their record shows.
  for (const a of s.agents)
    a.enlisted ??= Object.fromEntries(
      Object.entries(a.aptitudes).map(([k, v]) => [k, Math.min(v, 50)]),
    ) as typeof a.aptitudes;
  // Retired: staff leads.
  const old = s as GameState & { leadScientist?: string; leadAnalyst?: string };
  delete old.leadScientist;
  delete old.leadAnalyst;
  for (const b of s.installations) delete (b as { leadEngineer?: string }).leadEngineer;
}
