// Turns: the end of a side's turn, the start of the next, and whether the battle is over.
import { enemyTurn } from "./ai";
import {
  type Battle,
  type BattleEvent,
  isDown,
  enemies,
  onMap,
  heatAt,
  RISE_HEALTH,
  seenByAgents,
  agents,
  daze,
  unstoppable,
  AGNES_HEAL,
  TIERS,
  inSun,
  survey,
  patrolDrones,
} from "./battle";
import { healed } from "./adversary";
import { burn, dropLoot } from "./harm";
import { holdForReactions } from "./commands";
import { rehide } from "./movement";
import { sendWave, wavesDone } from "./waves";
import { staffTurn } from "./defence";
import { fusesOut } from "./drones";

/**
 * Won when every enemy is gone (a body in torpor still counts); lost when every agent is; aborted
 * when the survivors have all left. A dud has no enemies: it's done (won) when the survivors have left.
 */
export function checkEnd(b: Battle): BattleEvent[] {
  if (b.result) return [];
  const live = b.units.filter((u) => u.kind === "agent" && u.alive && !isDown(u));
  if (b.dud || b.escape) {
    // Nothing to win by fighting: it's over when the team is out.
    if (!live.length) b.result = "lost";
    else if (live.every((u) => u.evacuated)) b.result = "won";
  } else if (b.defence) {
    // Held when the last wave is beaten (never, if they don't stop); out by the roof (only in the
    // fall: no way out of an ordinary raid) is the base given up.
    if (!live.length) b.result = "lost";
    else if (!b.defence.doomed && wavesDone(b) && !enemies(b).length) b.result = "won";
    else if (live.every((u) => u.evacuated)) b.result = "aborted";
  } else if (b.horde) {
    // Held when the last wave is beaten; out early is a withdrawal.
    if (!live.length) b.result = "lost";
    else if (wavesDone(b) && !enemies(b).length) b.result = "won";
    else if (live.every((u) => u.evacuated)) b.result = "aborted";
  } else if (b.rescue) {
    // Over when the team is out: won if a prisoner got out with it.
    const out = b.units.some((u) => u.kind === "hostage" && u.alive && u.evacuated);
    if (!live.length) b.result = "lost";
    else if (live.every((u) => u.evacuated)) b.result = out ? "won" : "aborted";
  } else if (!enemies(b).length) b.result = "won";
  else if (!live.length) b.result = "lost";
  else if (live.every((u) => u.evacuated)) b.result = "aborted";
  // A pod wiped out takes what it knew of the team with it.
  return b.result ? [{ kind: "end", result: b.result }] : rehide(b);
}

/** The start of a side's turn: fire burns whoever stands in it; the sun finds vampires outdoors; torpor wears off. */
function startOfTurn(b: Battle, side: "agent" | "enemy"): BattleEvent[] {
  const events: BattleEvent[] = [];
  survey(b);
  for (const u of b.units.filter((x) => x.side === side && onMap(x))) {
    const heat = heatAt(b, u);
    if (heat > 0) events.push(...burn(b, u, "fire", heat));
    if (!onMap(u)) continue;
    if (inSun(b, u)) events.push(...burn(b, u, "sun"));
    if (!onMap(u)) continue;
    if (u.bleeding > 0 && --u.bleeding === 0) {
      u.alive = false;
      dropLoot(b, u);
      events.push({ kind: "death", unit: u.id, text: "Bled out" });
      continue;
    }
    // Cut by a broadhead: it loses its share of what's left each turn, the last of it on the last.
    if (u.haemorrhage) {
      const loss = Math.ceil(u.hp / u.haemorrhage--);
      u.hp -= loss;
      if (u.hp <= 0) {
        u.hp = 0;
        u.alive = false;
        delete u.haemorrhage;
        dropLoot(b, u);
        events.push({ kind: "death", unit: u.id, text: "Bled out" });
        continue;
      }
      events.push({
        kind: "status",
        unit: u.id,
        text: `Bleeding (−${loss})`,
        seen: seenByAgents(b, u, u),
      });
    }
    if (u.regen && u.alive && !isDown(u)) {
      u.hp = Math.min(u.maxHp, u.hp + u.regen.per);
      if (--u.regen.turns <= 0) delete u.regen;
    }
    if (unstoppable(u) && u.torpor === 0 && u.hp < u.maxHp)
      u.hp = Math.min(u.maxHp, u.hp + AGNES_HEAL);
    if (u.torpor > 0 && --u.torpor === 0) {
      if (u.doomed && !unstoppable(u)) {
        // Its blood won't clot, or its repair is stalled: it never wakes.
        u.alive = false;
        events.push({ kind: "death", unit: u.id, text: "Never rises" });
        continue;
      }
      u.hp = Math.max(1, Math.ceil(u.maxHp * RISE_HEALTH));
      u.alerted = true;
      events.push({ kind: "status", unit: u.id, text: "Rises!", seen: seenByAgents(b, u) });
    }
  }
  if (side === "agent")
    for (const [i, n] of Object.entries(b.fire)) {
      if (n <= 1) delete b.fire[+i];
      else b.fire[+i] = n - 1;
    }
  if (side === "agent" && b.flames) {
    for (const f of b.flames) f.turns--;
    b.flames = b.flames.filter((f) => f.turns > 0);
  }
  // Smoke thins with each of the team's turns.
  if (side === "agent" && b.smoke)
    for (const [i, n] of Object.entries(b.smoke)) {
      if (n <= 1) delete b.smoke[+i];
      else b.smoke[+i] = n - 1;
    }
  events.push(...checkEnd(b));
  return events;
}

/** The player is done: the enemy moves, then a new turn begins. */
/** The end of a side's turn: its blinded units are a turn nearer seeing again. */
function unblind(b: Battle, side: "agent" | "enemy") {
  for (const u of b.units)
    if (u.blind && (side === "agent" ? u.side === "agent" : u.side !== "agent") && --u.blind <= 0)
      delete u.blind;
}

export function endTurn(b: Battle): BattleEvent[] {
  if (b.result) return [];
  const events: BattleEvent[] = [];
  // An FPV whose last turn this was goes off (drones.ts).
  events.push(...fusesOut(b));
  if (b.result) return events;
  holdForReactions(b);
  unblind(b, "agent");
  // The fall of Padova: the staff run for the roof before the enemy moves (elsewhere they shelter).
  if (b.defence?.doomed) events.push(...staffTurn(b));
  b.side = "enemy";
  // What the team heard last time is old news: the markers start again.
  b.heard = {};
  events.push({ kind: "turn", side: "enemy", turn: b.turn });
  // More of them, from the edges, if a wave is due.
  events.push(...sendWave(b));
  for (const e of enemies(b)) {
    e.tu = e.torpor ? 0 : e.maxTu;
    e.overwatch = false;
    if (!e.torpor) events.push(...daze(b, e));
    if (e.feralTurns && --e.feralTurns === 0) delete e.feralTurns;
    // A vampire's blood repairs it (not in torpor, not once silenced, not out in the daylight).
    const regen = e.tier ? TIERS[e.tier].regen : 0;
    if (regen && !e.torpor && !e.silenced && !inSun(b, e) && e.hp < e.maxHp) {
      const was = e.hp;
      e.hp = Math.min(e.maxHp, e.hp + regen);
      // A full tick, in sight: what it heals a turn (topping up near full tells nothing).
      if (e.hp - was === regen && seenByAgents(b, e, e))
        healed((b.adversary ??= {}), e, b.bloodline, regen);
    }
  }
  for (const d of patrolDrones(b)) d.tu = d.maxTu;
  events.push(...startOfTurn(b, "enemy"));
  if (!b.result) events.push(...enemyTurn(b));
  if (b.result) return events;
  unblind(b, "enemy");
  b.side = "agent";
  b.turn++;
  events.push({ kind: "turn", side: "agent", turn: b.turn });
  // Agents the enemy hasn't seen or heard for a while are hidden again.
  events.push(...rehide(b));
  for (const a of agents(b)) {
    a.tu = a.maxTu;
    a.overwatch = false;
    events.push(...daze(b, a));
  }
  events.push(...startOfTurn(b, "agent"));
  // A dominated agent stands slack-jawed through this turn (half of it, with Discernment of spirits).
  for (const a of agents(b))
    if (a.dominated) {
      a.dominated = false;
      a.tu = b.mods.discern ? Math.floor(a.tu / 2) : 0;
      events.push({
        kind: "status",
        unit: a.id,
        text: b.mods.discern ? "Dominated: loses half the turn" : "Dominated: loses the turn",
        seen: true,
      });
    }
  return events;
}
