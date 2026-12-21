import { placeOrder, onOrder } from "../economy/market";
import { stockAt } from "../people/equipment";
import {
  dispatch,
  homeward,
  unloadKit,
  exploitDens,
  interrogate,
  type Target,
  type BotStats,
} from "./bot";
import { isReady, type GameState } from "../core/state";
import { DAY } from "../core/time";
import { ownerOf, isDestroyed } from "../campaign/bloodlines";
import { regionById } from "../../data/regions";
import { build } from "../core/commands";
import {
  agentsAt,
  acquireAircraft,
  hire,
  staffAt,
  upgradeBase,
  candidatesOf,
  facilityCount,
} from "../people/personnel";
import { addTarget, removeTask } from "../intel/section";
import { confidence } from "../intel/intel";
import { startMission, decisionOptions } from "../missions/arrival";
import { availableAgents } from "../missions/dispatch";
import { monthlyIncome } from "../economy/economy";

// Two-month Novice opening. Spend January establishing a base and a return route
// before the loss of Padova. No lookups of hidden sites, enemy plans or story timers.
const order = ["huaca", "ashgrove"];
export function hunt(s: GameState, stats: BotStats) {
  const day = (s.time - s.startTime) / DAY;
  const base = s.installations.find((b) => b.kind === "base" && !b.cell && b.regionId !== "italy");
  if (!base) {
    for (const id of ["andean_north", "caribbean", "mexico_central", "brazil"])
      if (!build(s, "base", id, regionById(id)!.label)) break;
  }
  if (day === 0) {
    for (const id of ["brazil", "andes_south", "us_south", "caribbean", "us_midwest"])
      build(s, "fuel", id, regionById(id)!.label);
    for (const t of [...s.section.tasks]) removeTask(s, t.id);
    for (const id of order) addTarget(s, { kind: "house", id });
    for (const id of ["andean_north", "brazil", "andes_south", "southern_cone"])
      build(s, "sigint", id, regionById(id)!.label);
  }
  // Expand north after the first settlement and the lieutenant’s defeat.
  if (s.monthIndex === 1 && isDestroyed(s, "huaca") && !stats.north) {
    for (const id of [
      "caribbean",
      "us_south",
      "us_northeast",
      "us_midwest",
      "canada_east",
      "mexico_central",
      "us_west",
      "canada_west",
    ]) {
      if (s.funds > 950000) build(s, "sigint", id, regionById(id)!.label);
    }
    stats.north = 1;
  }
  const floor = Math.max(180000, -monthlyIncome(s).net);
  if (base && isReady(s, base)) {
    const id = base.id;
    if (!s.aircraft.some((a) => a.baseId === id)) acquireAircraft(s, id, "jet");
    if (s.funds > floor) {
      for (const item of ["incendiary", "frag", "rifle", "tactical-vest", "556-ball"] as const) {
        const consumable = item === "incendiary" || item === "frag";
        if (!consumable && stats[item]) continue;
        if (
          stockAt(base, item) < 10 &&
          !onOrder(s, id, item) &&
          !placeOrder(s, { baseId: id, items: { [item]: item === "556-ball" ? 30 : 16 }, info: [] })
        )
          stats[item] = (stats[item] ?? 0) + 1;
      }
      for (const k of ["storage", "fusion", "quarters"] as const)
        if (
          facilityCount(base, k) < (k === "quarters" ? 24 : 1) &&
          !base.upgrades?.some((u) => u.kind === k)
        )
          upgradeBase(s, id, k);
      if (staffAt(s, base, "analyst") < 4) hire(s, id, "analyst");
      if (agentsAt(s, id).length < 15) {
        const best = candidatesOf(s, "operator").sort(
          (a, b) => (b.aptitudes.combat ?? 0) - (a.aptitudes.combat ?? 0),
        )[0];
        if (best) hire(s, id, "operator", best.id);
      }
    }
  }
  if (
    s.sites.some((x) => x.bloodline === "huaca" && x.kind === "lair") ||
    isDestroyed(s, "huaca")
  ) {
    for (const t of [...s.section.tasks])
      if (t.kind === "target" && t.scope.id === "huaca") removeTask(s, t.id);
  }
  unloadKit(s);
  exploitDens(s);
  interrogate(s);
  for (const m of s.missions)
    if (
      m.waiting &&
      m.decision &&
      decisionOptions(s, m, m.decision.warning).some((o) => !o.closed && o.id !== "abort")
    )
      startMission(s, m.id);
  homeward(s, stats);
  if (!base || !isReady(s, base)) return;
  const targets: Target[] = [];
  for (const x of s.sites)
    if (
      !x.missionId &&
      x.bloodline &&
      order.includes(x.bloodline) &&
      (stats["_lairWait_" + x.id] ?? 0) <= s.time
    )
      targets.push({
        kind: "site",
        id: x.id,
        pos: x.pos,
        lk: null,
        house: x.bloodline,
        lair: x.kind === "lair",
        den: x.kind === "den",
      });
  for (const l of s.leads) {
    const house = ownerOf(l.regionId);
    if (
      !l.missionId &&
      house &&
      order.includes(house) &&
      !isDestroyed(s, house) &&
      confidence(s, l) >= 0.32 &&
      !["source", "double"].includes(l.kind)
    )
      targets.push({ kind: "lead", id: l.id, pos: l.pos, lk: l.kind, house });
  }
  // A fresh site can move. Raid before starting another multi-day stakeout.
  const rank = (t: Target) =>
    (t.lair ? 0 : t.den ? 2 : t.kind === "site" ? 4 : 6) + (t.house === "huaca" ? 0 : 1);
  for (const t of targets.sort((a, b) => rank(a) - rank(b))) {
    const n = availableAgents(s, base.id).length;
    if (n < (t.lair ? 11 : t.den ? 6 : t.kind === "site" ? 5 : 3)) continue;
    // Accept a civil fuel trace for a den or the short second hunt.
    if (
      dispatch(s, stats, t, base, {
        allowTrace: t.den || (t.house === "ashgrove" && isDestroyed(s, "huaca") && s.secrecy > 30),
        everyone: () => t.kind === "site" || t.lk === "feeding",
      })
    )
      break;
  }
}
