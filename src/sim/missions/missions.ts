// Teams on the ground. Our aircraft fly to a target (flight.ts) and a mission
// begins there:
//
//   flight.ts ──▶ arrival.ts (who goes in, and how; or hold and let the clock run)
//                    │
//                    ▼
//   resolution.ts (plays.ts, battles.ts): debrief, sites, wounds, the haul aboard
//                    │
//                    ▼
//   haul.ts: the mission ends; its aircraft wait there for orders
//
// This file moves them along: the hourly tick, targets going cold, and raids on nothing.
import { changeSupport, creditRegion, PLEDGE } from "../economy/economy";
import { NEVER, siteLapsed } from "../intel/networks";
import { dropLeadTasks } from "../intel/intel";
import { changeSecrecy } from "../campaign/secrecy";
import { addLog, post, type GameState, type Lead, type Mission, missionById } from "../core/state";
import { endMission } from "./haul";
import { playsFor } from "./plays";
import { resolve } from "./resolution";
import { SITE_KINDS, regionName } from "./common";

export function hourlyMissions(s: GameState) {
  for (const m of [...s.missions]) {
    if (s.events.some((e) => e.kind === "arrival")) break; // one decision at a time
    // Holding on the ground: the target can still go cold (it doesn't notice us; it just ends).
    if (m.decision && targetGone(s, m)) {
      post(s, {
        kind: "info",
        title: `Gone cold: ${m.city}`,
        body: `The team held in ${m.city} too long: the trail is cold. They wait aboard for orders.`,
        regionId: m.regionId,
        pos: m.pos,
        refId: m.id,
      });
      endMission(s, m);
      continue;
    }
    if (m.option && m.workUntil <= s.time) {
      const play = playsFor(m).find((p) => p.id === m.option);
      if (play) resolve(s, m, play);
      else endMission(s, m);
    }
  }
  // Sites the bloodline abandons (unless a team is working them right now).
  for (const site of [...s.sites]) {
    if (site.expiresAt > s.time) continue;
    const m = missionById(s, site.missionId);
    if (m && !m.decision) continue; // a team at work holds it; one only waiting doesn't
    if (site.moved) continue;
    // A team on its way finds it empty (a dud); otherwise it's gone from the map.
    const bound = s.aircraft.some(
      (a) => a.flight?.to.kind === "site" && a.flight.to.id === site.id,
    );
    if (bound) {
      site.moved = true;
      site.expiresAt = NEVER;
    } else s.sites = s.sites.filter((x) => x !== site);
    siteLapsed(s, site);
    addLog(
      s,
      `The ${SITE_KINDS[site.kind].name.toLowerCase()} in ${site.city} has gone quiet. They moved on.`,
    );
    creditRegion(s, site.regionId, PLEDGE.lapsed);
  }
}

/** Support and secrecy a raid in full tactical kit costs when there was nothing there. */
export const FALSE_RAID = { support: 0.3, secrecy: 1 } as const;

/** The lead was noise: the team looks, finds people living their lives, and leaves. Quiet kit costs
 *  nothing; a tactical team kicking in an innocent door is a story. */
export function nothingThere(s: GameState, m: Mission, lead: Lead) {
  s.leads = s.leads.filter((l) => l !== lead);
  dropLeadTasks(s, [lead.id]);
  const loud = m.kit === "tactical";
  const text = [
    `There was nothing in ${m.city}. ${lead.kind === "source" ? "Nobody came to the meeting, and nobody there had ever heard of us." : "The address is what it looks like: ordinary people, ordinary lives."} Whatever we read into it, it wasn't there.`,
    loud
      ? "A team in full kit doesn't go unnoticed. By morning the neighbours have filmed it, and the local news is asking who."
      : "Nobody noticed a few quiet visitors. The team leaves the way it came.",
  ];
  if (loud) {
    changeSupport(s, m.regionId, -FALSE_RAID.support);
    changeSecrecy(s, -FALSE_RAID.secrecy, `a raid on the wrong door in ${m.city}`, m);
  }
  post(s, {
    kind: "debrief",
    title: `Nothing there: ${m.title}`,
    body: text.join("\n\n"),
    regionId: m.regionId,
    pos: m.pos,
    refId: m.id,
    casualties: { dead: [], wounded: [] },
    effects: loud
      ? `Support in ${regionName(m.regionId)} −${FALSE_RAID.support} · Secrecy −${FALSE_RAID.secrecy}`
      : "A false lead, and no harm done",
  });
  addLog(s, `Nothing there: ${m.title}.`);
  endMission(s, m);
}

/** Leads being worked by a team on site don't expire (a team holding, not yet begun, doesn't count). */
export const leadEngaged = (s: GameState, l: Lead) =>
  !!l.missionId && s.missions.some((m) => m.id === l.missionId && !m.decision);

const targetGone = (s: GameState, m: Mission) =>
  m.target.kind === "lead"
    ? !s.leads.some((l) => l.id === m.target.id)
    : !s.sites.some((x) => x.id === m.target.id);
