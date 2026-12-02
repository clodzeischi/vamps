// Everything under way, with progress (bottom right, under the time dial).
import { FACILITIES, INSTALLATIONS } from "../../../data/installations";
import { projectById } from "../../../data/research";
import { regionById } from "../../../data/regions";
import { mediaCost, mediaLevel } from "../../../sim/campaign/media";
import { missionCraftName } from "../../../sim/missions/dispatch";
import { covertLabel } from "../../../sim/campaign/coverups";
import { runDays, stalled } from "../../../sim/base/research";
import {
  isReady,
  isWounded,
  type GameState,
  type MediaLevel,
  isDeployed,
  agentName,
  installationById,
} from "../../../sim/core/state";
import { DAY, formatDate } from "../../../sim/core/time";
import { Panel } from "../../components/Panel";
import { money } from "../../format";
import { globe } from "../../globe";
import { useGame, useStore, type BaseView, type Focus } from "../../store";
import { timeLeft } from "../../format";

export interface Item {
  key: string;
  dot: string;
  title: string;
  note: string;
  /** 0..1, or null when there's nothing to measure (healing, media). */
  progress: number | null;
  /** When it's done (for sorting); Infinity for ongoing things. */
  end: number;
  onClick?: () => void;
}

const frac = (now: number, start: number, end: number) =>
  end > start ? Math.min(1, Math.max(0, (now - start) / (end - start))) : 1;

export function underWay(
  g: GameState,
  focusOn: (f: Focus) => void,
  openBase: (id: string, view?: BaseView, item?: string) => void,
): Item[] {
  const nav: Nav = {
    focusOn,
    openBase,
    fly: (pos, f) => () => {
      globe()?.flyTo(pos, 2.0);
      focusOn(f);
    },
  };
  return [
    ...construction(g, nav),
    ...missions(g, nav),
    ...joiningTeams(g, nav),
    ...travel(g, nav),
    ...projects(g),
    ...coverUps(g, nav),
    ...interrogations(g),
    ...healing(g, nav),
    ...mediaCampaigns(g),
  ].sort((a, b) => a.end - b.end);
}

/** Clicking an item: fly the globe to it and focus it, or open its base. */
interface Nav {
  fly: (pos: { lat: number; lon: number }, f: Focus) => () => void;
  focusOn: (f: Focus) => void;
  openBase: (id: string, view?: BaseView, item?: string) => void;
}

/** Installations being built, and upgrades under way. */
function construction(g: GameState, nav: Nav): Item[] {
  const items: Item[] = [];
  for (const i of g.installations) {
    if (!isReady(g, i)) {
      const start = i.readyAt - INSTALLATIONS[i.kind].buildDays * DAY;
      items.push({
        key: i.id,
        dot: `dot-${i.kind} dot-pending`,
        title: i.name,
        note: `construction, ${timeLeft(i.readyAt - g.time)}`,
        progress: frac(g.time, start, i.readyAt),
        end: i.readyAt,
        onClick: nav.fly(i.pos, { kind: "installation", id: i.id }),
      });
    }
    (i.upgrades ?? []).forEach((u, n) => {
      const f = FACILITIES[u.kind];
      const days = f.days;
      const label =
        u.kind === "quarters"
          ? "Quarters"
          : f.article.replace(/^an? /, "").replace(/^./, (c) => c.toUpperCase());
      items.push({
        key: `${i.id}-up-${n}`,
        dot: "dot-base dot-pending",
        title: `${label}, ${i.name}`,
        note: timeLeft(u.readyAt - g.time),
        progress: frac(g.time, u.readyAt - days * DAY, u.readyAt),
        end: u.readyAt,
        onClick: () => nav.openBase(i.id, "construction"),
      });
    });
  }

  return items;
}

/** Teams in the field: flying out, on site, coming home. */
function missions(g: GameState, nav: Nav): Item[] {
  const items: Item[] = [];
  for (const m of g.missions) {
    const air = missionCraftName(g, m);
    const f: Focus = { kind: "mission", id: m.id };
    if (m.phase === "outbound")
      items.push({
        key: m.id,
        dot: "dot-team",
        title: `${air} to ${m.city}`,
        note: `lands in ${timeLeft(m.arriveAt - g.time)}`,
        progress: frac(g.time, m.departAt, m.arriveAt),
        end: m.arriveAt,
        onClick: nav.fly(m.pos, f),
      });
    else if (m.phase === "on-site")
      items.push({
        key: m.id,
        dot: "dot-team",
        title: `Team in ${m.city}`,
        note: m.option
          ? `at work, ${timeLeft(m.workUntil - g.time)}`
          : m.haul
            ? "loading the haul"
            : m.waiting
              ? "holding for the others"
              : "waiting for orders",
        progress: m.option ? frac(g.time, m.arriveAt, m.workUntil) : null,
        end: m.option ? m.workUntil : g.time,
        onClick: nav.fly(m.pos, f),
      });
    else
      items.push({
        key: m.id,
        dot: "dot-team",
        title: `${air} home from ${m.city}`,
        note: timeLeft(m.returnAt - g.time),
        progress: frac(g.time, m.returnStart, m.returnAt),
        end: m.returnAt,
        onClick: nav.fly(m.from, f),
      });
  }

  return items;
}

/** Teams flying to join a mission. */
function joiningTeams(g: GameState, nav: Nav): Item[] {
  const items: Item[] = [];
  for (const m of g.missions)
    for (const w of m.wings ?? []) {
      if (w.landed) continue;
      items.push({
        key: w.id,
        dot: "dot-team",
        title: `${missionCraftName(g, w)} to join in ${m.city}`,
        note: `lands in ${timeLeft(w.arriveAt - g.time)}`,
        progress: frac(g.time, w.departAt, w.arriveAt),
        end: w.arriveAt,
        onClick: nav.fly(m.pos, { kind: "mission", id: m.id }),
      });
    }
  return items;
}

/** Transfer flights between bases, people travelling by airline, parcels on their way. */
function travel(g: GameState, nav: Nav): Item[] {
  const items: Item[] = [];
  for (const c of g.aircraft) {
    if (!c.ferry) continue;
    const to = installationById(g, c.baseId);
    items.push({
      key: `ferry-${c.id}`,
      dot: "dot-team",
      title: `${c.name} to ${to?.name ?? "?"}`,
      note: `lands in ${timeLeft(c.ferry.arriveAt - g.time)}`,
      progress: frac(g.time, c.ferry.departAt, c.ferry.arriveAt),
      end: c.ferry.arriveAt,
      onClick: nav.fly(to?.pos ?? { lat: 0, lon: 0 }, { kind: "aircraft", id: c.id }),
    });
  }
  const aboard = new Set(g.aircraft.flatMap((c) => c.ferry?.people ?? []));
  const byAirline = new Map<string, { n: number; at: number }>();
  for (const x of [...g.agents, ...g.staff]) {
    if (!x.arriveAt || aboard.has(x.id)) continue;
    const e = byAirline.get(x.baseId) ?? { n: 0, at: 0 };
    byAirline.set(x.baseId, { n: e.n + 1, at: Math.max(e.at, x.arriveAt) });
  }
  for (const x of g.shipments ?? []) {
    const to = installationById(g, x.toBaseId);
    const n = Object.values(x.items).reduce((t: number, k) => t + (k ?? 0), 0);
    items.push({
      key: x.id,
      dot: "dot-team",
      title: `Courier: ${n} items to ${to?.name ?? "?"}`,
      note: `arrives in ${timeLeft(x.arriveAt - g.time)}`,
      progress: null,
      end: x.arriveAt,
      onClick: () => to && nav.openBase(to.id, "armoury"),
    });
  }
  for (const [baseId, e] of byAirline) {
    const to = installationById(g, baseId);
    items.push({
      key: `airline-${baseId}`,
      dot: "dot-team",
      title: `${e.n} by airline to ${to?.name ?? "?"}`,
      note: `arrive in ${timeLeft(e.at - g.time)}`,
      progress: null,
      end: e.at,
      onClick: () => to && nav.openBase(to.id, "personnel"),
    });
  }

  return items;
}

/** Research and engineering: progress in staff-days, time at current staffing. */
function projects(g: GameState): Item[] {
  const items: Item[] = [];
  for (const a of g.projects) {
    const p = projectById(a.projectId);
    if (!p) continue;
    const left = runDays(g, a);
    const where = installationById(g, a.baseId)?.name ?? "";
    items.push({
      key: a.id,
      dot: "dot-research",
      title: p.name,
      note: `${where}, ${stalled(a) ? (a.full ? "waiting for storage space" : "waiting for a free hangar") : a.short ? "no money for the materials" : Number.isFinite(left) ? `${left} day${left === 1 ? "" : "s"} left` : p.kind === "engineering" ? "no engineers" : "nobody on it"}`,
      progress: a.progress / p.points,
      end: Number.isFinite(left) ? g.time + left * 86_400_000 : Infinity,
      onClick: () =>
        p.kind === "research"
          ? useStore.getState().openResearch(p.id)
          : useStore.getState().openBase(a.baseId, "workshops", p.id),
    });
  }

  return items;
}

/** Cover-ups and asset calls under way. */
function coverUps(g: GameState, nav: Nav): Item[] {
  const items: Item[] = [];
  for (const c of g.coverUps)
    if (c.startedAt)
      items.push({
        key: c.id,
        dot: "dot-coverup on",
        title: c.title,
        note: `${covertLabel(c).toLowerCase()}, ${timeLeft(c.doneAt - g.time)}`,
        progress: frac(g.time, c.startedAt, c.doneAt),
        end: c.doneAt,
        onClick: nav.fly(c.pos, { kind: "coverup", id: c.id }),
      });

  return items;
}

/** Detainees in session: opens their file. */
function interrogations(g: GameState): Item[] {
  return g.interrogations.map((x) => {
    const c = g.installations.flatMap((b) => b.captives ?? []).find((y) => y.id === x.captiveId);
    return {
      key: x.id,
      dot: "dot-asset",
      title: `${c?.kind === "vampire" ? "Vampire" : "Thrall"}, ${c?.city ?? ""}`,
      note: `${x.purpose === "flip" ? "turning" : "interrogation"}, ${timeLeft(x.doneAt - g.time)}`,
      progress: frac(g.time, x.startedAt, x.doneAt),
      end: x.doneAt,
      onClick: () => useStore.getState().openSource(x.captiveId),
    };
  });
}

/** Operatives healing. */
function healing(g: GameState, nav: Nav): Item[] {
  const items: Item[] = [];
  for (const a of g.agents)
    if (isWounded(g, a) && !isDeployed(g, a))
      items.push({
        key: a.id,
        dot: "dot-wounded",
        title: `${agentName(a)}`,
        note: `recovering, fit ${formatDate(a.woundedUntil)}`,
        progress: null,
        end: a.woundedUntil,
        onClick: () => nav.openBase(a.baseId, "personnel", a.id),
      });

  return items;
}

/** Media campaigns running. */
function mediaCampaigns(g: GameState): Item[] {
  const items: Item[] = [];
  for (const [id, l] of Object.entries(g.media)) {
    const region = regionById(id);
    items.push({
      key: `media-${id}`,
      dot: "dot-media",
      title: `${mediaLevel(l as MediaLevel).name} media campaign, ${region?.name}`,
      note: `${money(mediaCost(id, l as MediaLevel))}/mo, ongoing`,
      progress: null,
      end: Infinity,
      onClick: () => {
        if (!region) return;
        globe()?.flyTo(region.label, 2.4);
        useStore.getState().selectRegion(id, region.label);
        useStore.getState().focusOn(null);
      },
    });
  }
  return items;
}

export function UnderWayPanel() {
  const g = useGame();
  const focusOn = useStore((s) => s.focusOn);
  const openBase = useStore((s) => s.openBase);
  const items = underWay(g, focusOn, openBase);
  return (
    <Panel title="Under way" className="underway">
      {items.length === 0 ? (
        <p className="small dim">Nothing under way.</p>
      ) : (
        <ul className="list underway-list">
          {items.map((it) => (
            <li key={it.key}>
              <button className="list-row underway-row" onClick={it.onClick}>
                <span className={`dot ${it.dot}`} />
                <span className="underway-body">
                  <span className="underway-title">{it.title}</span>
                  <span className="underway-note">{it.note}</span>
                  {it.progress !== null && (
                    <span className="progress">
                      <span style={{ width: `${Math.round(it.progress * 100)}%` }} />
                    </span>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
