// Resolution: running a play to its end, the debrief, sites revealed, wounds and spoils.
import { gainOf } from "../people/aptitudes";
import { patronServed } from "../economy/patrons";
import { changeFeeding, FEEDING } from "../campaign/feeding";
import { useMedkits } from "../people/equipment";
import type { OperatorAptitude } from "../../data/aptitudes";
import { changeSupport, creditAround, PLEDGE } from "../economy/economy";
import { rng } from "../core/rng";
import { destroyBloodline } from "../campaign/bloodlines";
import { afterStrike, lairFromLieutenant } from "../intel/networks";
import { isReal } from "../intel/intel";
import { isAlarm } from "../intel/operations";
import { neighboursOf } from "../../data/regions";
import { freeCells, healPerDay } from "../people/personnel";
import { LOAD } from "../base/transfers";
import { findArtifact, shortName } from "../economy/market";
import { changeSecrecy } from "../campaign/secrecy";
import {
  addLog,
  improvementLine,
  post,
  train,
  type GameState,
  type Mission,
  type Captive,
  type Cargo,
  type Aircraft,
  agentName,
  installationById,
  leadById,
  missionById,
  siteById,
  remember,
} from "../core/state";
import { DAY } from "../core/time";
import { denBurned } from "../campaign/story";
import { type Result, type Play, type Ctx, tactical, BattleNeeded, pendingBattle } from "./plays";
import { battleBrief } from "./battles";
import { missionAgents, regionName } from "./common";
import { endMission, haulSeats } from "./haul";
import { nothingThere } from "./missions";
import { missionCraft } from "./dispatch";
import { SEDATION_HOURS } from "./flight";
import { ITEMS, sampleOf, type ItemId } from "../../data/equipment";
import { RESEARCH_EFFECTS } from "../../data/research";

const RESULT_WORDS: Record<Result, string> = {
  success: "Success",
  partial: "Partial success",
  fail: "Failure",
  abort: "Aborted",
};

/**
 * Runs a play to its end. With the tactical layer on, it first runs on a copy
 * of the campaign to find out whether it comes to a fight: if it does, the
 * fight is held for the player (and the play run for real once it's settled,
 * from the same random state, so it takes the same path there); if not, it
 * runs for real now, the same way. Nothing the probe does sticks.
 */
export function resolve(
  s: GameState,
  m: Mission,
  play: Play,
  mode: Ctx["mode"] = tactical.on ? "probe" : "auto",
) {
  if (mode === "probe") {
    const fight = firstFight(s, m, play);
    if (fight) return holdBattle(s, m, play, fight);
    mode = "auto";
  }
  run(s, m, play, mode);
}

/** Where a play would first come to a fight, found on a throwaway copy of the campaign (null: it wouldn't). */
function firstFight(s: GameState, m: Mission, play: Play): BattleNeeded | null {
  const copy = structuredClone(s);
  try {
    run(copy, missionById(copy, m.id)!, play, "probe");
    return null;
  } catch (e) {
    if (e instanceof BattleNeeded) return e;
    throw e;
  }
}

/** A fight waits for the player: command it, or let the team fight it out. */
function holdBattle(s: GameState, m: Mission, play: Play, fight: BattleNeeded) {
  m.option = null;
  m.battle = pendingBattle(s, m, play.id, fight);
  post(s, {
    kind: "battle",
    title: `Contact: ${m.title}`,
    body: battleBrief(s, m),
    regionId: m.regionId,
    pos: m.pos,
    refId: m.id,
  });
}

/** Everything a play works on and writes into, for one run. */
function newContext(s: GameState, m: Mission, mode: Ctx["mode"]): Ctx {
  return {
    s,
    m,
    r: rng(s),
    agents: missionAgents(s, m),
    lead: m.target.kind === "lead" ? (leadById(s, m.target.id) ?? null) : null,
    site: m.target.kind === "site" ? (siteById(s, m.target.id) ?? null) : null,
    text: [],
    secrecy: 0,
    seen: 0,
    support: 0,
    supportAround: 0,
    clues: [],
    fought: null,
    used: new Set(),
    revealed: null,
    captives: { vampire: 0, thrall: 0 },
    devices: false,
    lost: new Set(),
    spoils: 0,
    burned: null,
    mode,
  };
}

/** Runs a play for real and deals with everything it leaves behind. */
export function run(s: GameState, m: Mission, play: Play, mode: Ctx["mode"]) {
  const c = newContext(s, m, mode);
  m.option = null;
  if (!c.lead && !c.site) {
    addLog(s, `${m.city}: nothing left to do. The team is back aboard.`);
    endMission(s, m);
    return;
  }
  if (c.lead && play.id !== "abort" && !isReal(s, c.lead)) return nothingThere(s, m, c.lead);

  const result = play.run(c);
  // On the battlescape secrecy is lost only to the civilians who saw us (user, 2026-12-05): what a
  // fight costs off-screen (its noise, a scuffle in the street) stays off-screen. Gains still count.
  // A fight left to the team (the auto-combat) costs what its noise does, as before.
  if (typeof mode === "object" && !mode.auto) c.secrecy = Math.max(0, c.secrecy);
  witnessed(c);
  c.secrecy -= c.seen;
  settleTarget(s, c, result);
  if (result === "abort") {
    addLog(s, `${m.city}: the team stands down and is back aboard.`);
    endMission(s, m);
    return;
  }

  const dead = new Set([...(c.fought?.dead ?? []), ...c.lost]);
  for (const a of missionCraft(s, m)) a.aboard = a.aboard.filter((id) => !dead.has(id));
  // A battle won by hand: whoever the team bound and carried out comes home, whatever the mission
  // (a rescue's guards, a lead that came to a fight), as a raid's captives do.
  if (typeof mode === "object" && !mode.auto && mode.won) {
    c.captives.vampire = Math.max(c.captives.vampire, mode.captured);
    c.captives.thrall = Math.max(c.captives.thrall, mode.thrallsTaken ?? 0);
  }
  const aboard = loadHaul(s, c);
  aboard.push(...takeDevices(s, c, result));
  // One of her dens burned: she comes for Padova (the fall, sim/campaign/story.ts).
  if (result === "success" && c.site?.kind === "den") denBurned(s, c.site.bloodline);

  if (c.support) changeSupport(s, m.regionId, c.support);
  if (c.supportAround)
    for (const n of neighboursOf(m.regionId)) changeSupport(s, n, c.supportAround);
  if (c.secrecy) changeSecrecy(s, c.secrecy, `operation in ${m.city}`, m);

  const people = settlePeople(s, c, result, dead);
  const effects = [...regionEffects(c), ...c.clues];
  const seized = takeSpoils(s, c);
  if (seized) effects.push(seized);
  if (typeof mode === "object") {
    const kit = armouryLine(mode.recovered ?? []);
    if (kit) effects.push(kit);
  }
  aboard.push(...takeRelics(s, c));
  if (result === "success") {
    let pledge = PLEDGE.success;
    if (c.burned) pledge += PLEDGE.strike;
    if (c.burned === "lair") pledge += PLEDGE.lair;
    creditAround(s, m.regionId, pledge);
    patronServed(s, m.regionId);
  }
  for (const h of aboard) effects.push(h.charAt(0).toUpperCase() + h.slice(1));

  post(s, {
    kind: "debrief",
    title: `${RESULT_WORDS[result]}: ${m.title}`,
    body: c.text.join("\n\n"),
    regionId: m.regionId,
    pos: c.revealed?.pos ?? m.pos,
    refId: c.revealed?.id ?? m.id,
    casualties: { dead: people.dead, wounded: people.wounded },
    effects: effects.join(" · "),
    improved: people.improved,
  });
  addLog(s, `${RESULT_WORDS[result]}: ${m.title}.`, RESULT_TONE[result]);
  if (c.site?.kind === "lair" && result === "success") {
    destroyBloodline(s, c.site.bloodline);
    // A lieutenant's lair gives up its head's (sim/campaign/fronts.ts).
    for (const line of lairFromLieutenant(s, c.site.bloodline)) addLog(s, `${line}.`, "good");
  }
  leaveSite(s, m);
}

/** Secrecy each witness costs for each point of the highest profile they saw (docs/design/inventory.md):
 *  an operative who passes for anyone costs nothing; a man in plate with a rifle, a story. */
export const WITNESS_SECRECY = 0.07;

/** A fight the player commanded: the civilians who saw us, by what they saw. */
function witnessed(c: Ctx) {
  const o = c.mode;
  if (typeof o !== "object" || !o.witnesses) return;
  // Narrative control: each witness's story is drowned out by others, half the time.
  const drowned = c.s.research.done.includes("narrative-control")
    ? Array.from({ length: o.witnesses }).filter(() =>
        c.r.chance(RESEARCH_EFFECTS.narrativeControl),
      ).length
    : 0;
  const told = (o.witnesses - drowned) / o.witnesses;
  const cost = Math.round((o.witnessed ?? 0) * told * WITNESS_SECRECY * 10) / 10;
  c.seen += cost;
  c.text.push(
    (o.witnesses === 1 ? "One civilian saw the team" : `${o.witnesses} civilians saw the team`) +
      (cost ? "." : ", and saw nothing worth telling.") +
      (drowned && cost
        ? ` The accounts we put out drowned ${drowned === 1 ? "one of them" : `${drowned} of them`} out.`
        : ""),
  );
}

const RESULT_TONE = { success: "good", partial: "neutral", fail: "bad", abort: "neutral" } as const;

/** The lead is used up (or freed, on an abort); the site is gone, unless a lair held. */
function settleTarget(s: GameState, c: Ctx, result: Result) {
  if (c.lead) {
    const lead = c.lead;
    if (result === "abort") lead.missionId = null;
    else {
      s.leads = s.leads.filter((l) => l.id !== lead.id);
      const op = s.operations.find((o) => o.id === lead.opId);
      if (op && result === "success") {
        s.operations = s.operations.filter((o) => o !== op);
        // Foiled: the house goes hungrier.
        changeFeeding(
          s,
          op.bloodline,
          op.kind === "feeding" ? -FEEDING.foiledFeeding : -FEEDING.foiled,
        );
        // A feeding alarm pays its own way (plays.ts, FEEDING_STOPPED).
        if (!isAlarm(op)) c.support += 0.15;
      } else if (op) op.handled = true;
    }
  }
  if (c.site?.moved) {
    // They'd gone: it was only on the map for this team. The network site is wherever it went.
    s.sites = s.sites.filter((x) => x !== c.site);
  } else if (c.site) {
    // A lair that holds stays where it is, waiting for the next assault.
    const holds = c.site.kind === "lair" && result !== "success";
    if (result === "abort" || holds) c.site.missionId = null;
    else s.sites = s.sites.filter((x) => x !== c.site);
    c.clues.push(...afterStrike(s, c.site, result));
  }
}

/** Everyone taken alive goes aboard (a seat each), the vampires first, on an aircraft whose base has a
 *  free cell, as far as seats and cells go. Returns the lines for the debrief. */
function loadHaul(s: GameState, c: Ctx): string[] {
  const out: string[] = [];
  for (const kind of ["vampire", "thrall"] as const) {
    const n = c.captives[kind];
    if (n > 0) out.push(...loadCaptives(s, c, kind, n));
  }
  return out;
}

const cargoOf = (a: Aircraft): Cargo => (a.cargo ??= { captives: [] });

const SMALL = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight"];
const count = (n: number) => SMALL[n] ?? String(n);
const thralls = (n: number, more = "") =>
  n === 1 ? (more ? "one more thrall" : "a thrall") : `${count(n)} ${more}thralls`;
const vampires = (n: number, more = "") =>
  n === 1 ? (more ? "one more vampire" : "a vampire") : `${count(n)} ${more}vampires`;

function loadCaptives(s: GameState, c: Ctx, kind: Captive["kind"], n: number): string[] {
  const { m } = c;
  const what = kind === "vampire" ? vampires : thralls;
  const loaded: Record<string, number> = {};
  let noCell = 0;
  let noRoom = 0;
  for (let i = 0; i < n; i++) {
    // Its id is taken now, whether or not it can be held (later ids stay the same).
    const taken: Captive = {
      id: `captive-${s.nextId++}`,
      kind,
      bloodline: m.bloodline,
      takenAt: s.time,
      city: m.city,
      regionId: m.regionId,
      ...(c.site?.netId ? { siteId: c.site.netId } : {}),
    };
    // Seats and cells counted afresh: each captive loaded takes one of each (freeCells counts those aboard).
    const hold = haulSeats(s, m);
    const withCell = hold.filter((h) => {
      const b = installationById(s, h.a.baseId);
      return !!b && freeCells(b, s) > 0;
    });
    const craft = withCell.find((h) => h.room >= LOAD.captive)?.a;
    if (!withCell.length) noCell++;
    else if (!craft) noRoom++;
    else {
      cargoOf(craft).captives.push(taken);
      loaded[craft.name] = (loaded[craft.name] ?? 0) + 1;
    }
  }
  const held = n - noCell - noRoom;
  if (held === 1)
    c.text.push(
      kind === "vampire"
        ? `One of them was taken alive, sedated, chained and hooded. It will keep ${SEDATION_HOURS} hours under sedation: get it to a cell before then.`
        : `${noCell || noRoom ? "One thrall" : "The thrall"} is coming back with them for longer questioning.`,
    );
  else if (held > 1)
    c.text.push(
      kind === "vampire"
        ? `${count(held)[0]!.toUpperCase()}${count(held).slice(1)} of them were taken alive, sedated, chained and hooded. They will keep ${SEDATION_HOURS} hours under sedation: get them to cells before then.`
        : `${count(held)[0]!.toUpperCase()}${count(held).slice(1)} thralls are coming back with them for longer questioning.`,
    );
  // Those there was no holding: a vampire destroyed where it lies, a thrall let go.
  const fate = kind === "vampire" ? "destroyed on site" : "let go";
  if (noCell && (kind === "vampire" || m.leadKind !== "capture")) {
    const home = installationById(s, haulSeats(s, m)[0]?.a.baseId ?? "");
    c.text.push(
      held
        ? `They took ${what(noCell, "more ")} alive, but ${home?.name ?? "our base"} had no cell left to hold ${noCell > 1 ? "them, so they were" : "it, so it was"} ${fate}. Build containment.`
        : `They could have taken ${what(noCell)} alive, but ${home?.name ?? "our base"} has no free cell to hold ${noCell > 1 ? "them" : "one"}. Build containment.`,
    );
  }
  if (noRoom)
    c.text.push(
      `They could have taken ${what(noRoom, held || noCell ? "more " : "")} alive, but there was no room aboard, so ${noRoom > 1 ? "they were" : "it was"} ${fate}. A second aircraft would have carried ${noRoom > 1 ? "them" : "it"}.`,
    );
  return Object.entries(loaded).map(([name, k]) => `${what(k)} taken alive, aboard ${name}`);
}

/**
 * A den burned: its phones and laptops come home with the team, for DOMEX
 * (sim/intel/exploit.ts). With neither them nor a vampire taken alive, what
 * the den knew of the lair burned with it.
 */
function takeDevices(s: GameState, c: Ctx, result: Result): string[] {
  const site = c.site;
  if (result !== "success" || site?.kind !== "den" || !site.netId) return [];
  if (s.bloodlines[site.bloodline]?.lairId) return [];
  // A vampire from it actually taken (in a cell, or aboard for one), not merely caught.
  const held = (x: { kind: string; siteId?: string }) =>
    x.kind === "vampire" && x.siteId === site.netId;
  const captive =
    s.installations.some((i) => i.captives?.some(held)) ||
    s.aircraft.some((a) => a.cargo?.captives.some(held));
  const craft = missionCraft(s, c.m)[0];
  if (c.devices && craft) {
    (cargoOf(craft).devices ??= []).push({
      id: `devices-${s.nextId++}`,
      bloodline: site.bloodline,
      siteId: site.netId,
      city: site.city,
      takenAt: s.time,
    });
    c.text.push(
      "Their phones and laptops came out in a bag: whatever the den knew is on them, for whoever can get it off.",
    );
    return ["phones and laptops seized, for DOMEX"];
  }
  if (!captive)
    c.text.push(
      "Nobody was taken alive, and nothing they kept came out: whatever this den knew of its elder burned with it. We will need another den.",
    );
  return [];
}

/** Deaths, wounds and experience. Trauma kits patch the worst wounds first. */
function settlePeople(s: GameState, c: Ctx, result: Result, dead: Set<string>) {
  const { m, r } = c;
  if (c.fought)
    useMedkits(
      s,
      c.agents.filter((a) => !dead.has(a.id)),
    );
  const out = { dead: [] as string[], wounded: [] as string[], improved: [] as string[] };
  for (const a of c.agents) {
    if (dead.has(a.id)) {
      out.dead.push(agentName(a));
      remember(s, a, m.city);
      continue;
    }
    a.missions++;
    const gains: Partial<Record<OperatorAptitude, number>> = {};
    for (const stat of c.used)
      gains[stat] = train(a, stat, gainOf(s, r, result === "success" ? r.int(1, 3) : r.int(0, 1)));
    const line = improvementLine(a, gains);
    if (line) out.improved.push(line);
    if (a.hp < a.vitality * 0.75) {
      a.woundedUntil = s.time + Math.ceil((a.vitality - a.hp) / healPerDay(s)) * DAY;
      out.wounded.push(agentName(a));
    }
  }
  // Kills go to the survivors, at random.
  const survivors = c.agents.filter((a) => !dead.has(a.id));
  const kills = (c.fought?.thrallsKilled ?? 0) + (c.fought?.vampiresKilled ?? 0);
  for (let i = 0; i < kills && survivors.length; i++) r.pick(survivors).kills++;
  if (dead.size) {
    s.agents = s.agents.filter((a) => !dead.has(a.id));
    m.agentIds = m.agentIds.filter((id) => !dead.has(id));
    c.text.push(`We lost ${out.dead.join(", ")}. Requiescat in pace.`);
    for (const n of out.dead) addLog(s, `${n} fell in ${m.city}.`, "bad");
  }
  return out;
}

const signed = (n: number, digits: number) => `${n > 0 ? "+" : ""}${n.toFixed(digits)}`;

/** "Support in Italy +0.20 · Secrecy -1.0", when they moved enough to mention. */
function regionEffects(c: Ctx): string[] {
  const out: string[] = [];
  if (Math.abs(c.support) >= 0.05)
    out.push(`Support in ${regionName(c.m.regionId)} ${signed(c.support, 2)}`);
  if (c.supportAround >= 0.05)
    out.push(`Support in the regions around ${signed(c.supportAround, 2)}`);
  if (Math.abs(c.secrecy) >= 0.1) out.push(`Secrecy ${signed(c.secrecy, 1)}`);
  return out;
}

/** What a won fight left on the ground and went aboard (samples are said elsewhere). */
function armouryLine(items: ItemId[]): string | null {
  const n = new Map<string, number>();
  for (const id of items)
    if (!sampleOf(id)) n.set(ITEMS[id].name, (n.get(ITEMS[id].name) ?? 0) + 1);
  if (!n.size) return null;
  return `Aboard: ${[...n].map(([name, k]) => (k > 1 ? `${name} ×${k}` : name)).join(", ")}`;
}

/** The money found on site: a won site gives it all (the survivors carry it out between them). */
function takeSpoils(s: GameState, c: Ctx): string | null {
  if (c.spoils <= 0) return null;
  // Fought by hand: what the team actually got out (all of it with a win).
  let share = 1;
  if (typeof c.mode === "object" && c.mode.lootShare !== null) share = c.mode.lootShare;
  const seized = Math.round((c.spoils * share) / 1_000) * 1_000;
  s.funds += seized;
  if (seized <= 0) return "The spoils were left behind";
  const carried = share >= 1 ? "" : " (what the team could carry)";
  return `Seized $${seized.toLocaleString("en-US")}${carried}`;
}

/** Eight hundred years of keeping things: from a site burned, some of it comes out with the team. */
function takeRelics(s: GameState, c: Ctx): string[] {
  if (!c.burned) return [];
  const { m } = c;
  return findArtifact(s, m.bloodline, c.burned, m.regionId, m.city).map((a) => {
    c.text.push(
      a.treasure
        ? `In the deepest room, under glass: ${a.name.toLowerCase()}.`
        : `Among what they kept: ${a.name.charAt(0).toLowerCase() + a.name.slice(1)}.`,
    );
    return `${shortName(a)} to the vault (Market)`;
  });
}

/**
 * Sensitive site exploitation: with more than one aircraft on the ground and
 * captives aboard, the player may move them between aircraft. Otherwise the
 * mission is over, and the aircraft wait there for orders.
 */
function leaveSite(s: GameState, m: Mission) {
  const craftHere = missionCraft(s, m);
  if (craftHere.length > 1 && craftHere.some((a) => a.cargo?.captives.length)) {
    m.haul = true;
    post(s, {
      kind: "haul",
      title: `The haul: ${m.title}`,
      body: "Everything is aboard. Choose which aircraft carries what.",
      regionId: m.regionId,
      pos: m.pos,
      refId: m.id,
    });
    return;
  }
  endMission(s, m);
}
