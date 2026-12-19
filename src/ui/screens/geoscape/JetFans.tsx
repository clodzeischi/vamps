// Fans over the globe (HTML laid on the canvas, following it every frame): a place in the middle
// and a circle per thing there, joined to it by a line, unfolding from the middle and folding back
// into it.
// - Our jets on the ground. A base with jets in its hangar wears a small jet icon per jet at its top
//   right (jets away from home show as their model). Clicking a place where jets stand (a base, a
//   refuelling station, a target, an airfield) opens it out (store.fan). The middle opens the place;
//   a jet is selected (its card, its rings, right-click orders).
// - Several things in one click (store.picker): events in one city, drawn as one marker, or markers
//   that overlap. The middle is the city and folds the fan; each circle selects its thing.
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { installationById, type Aircraft, type GameState } from "../../../sim/core/state";
import { markerInfo } from "../../markers";
import { destInfo } from "../../../sim/missions/flight";
import { covertLabel } from "../../../sim/campaign/coverups";
import type { LatLon } from "../../../sim/core/time";
import { Icon, type IconName } from "../../components/Icon";
import { globe } from "../../globe";
import { focusFor, focusPos, groundedJets, useGame, useStore } from "../../store";

/** How far the circles stand from the middle (px), and their angles: up and to the right, going
 *  round clockwise 40° apart past three. */
const FAN_R = 82;
const ANGLES: Record<number, number[]> = { 1: [-45], 2: [-75, -15], 3: [-90, -45, 0] };
const anglesFor = (n: number) => ANGLES[n] ?? Array.from({ length: n }, (_, i) => -90 + i * 40);
const radiusFor = (n: number) => FAN_R + Math.max(0, n - 4) * 10;
/** How long the fan takes to fold back (theme.css, jet-fan-in), before it goes. */
const FOLD_MS = 170;

/** The place in the middle of a fan: where it is, what it's called, and what clicking it does. */
interface Hub {
  pos: LatLon;
  name: string;
  icon: IconName;
  tip: string;
  home: boolean;
  open(): void;
}

function hubOf(g: GameState, jets: Aircraft[]): Hub | null {
  const at = jets[0]?.at;
  if (!at) return null;
  const st = useStore.getState();
  if (at.kind === "field")
    return {
      pos: jets[0]!.pos,
      name: at.city,
      icon: "status-field",
      tip: `An airfield at ${at.city}: no fuel of ours`,
      home: false,
      open: () => st.closeFan(),
    };
  const info = destInfo(g, at);
  if (!info) return null;
  switch (at.kind) {
    case "base":
      return {
        pos: info.pos,
        name: info.name,
        icon: "bases",
        tip: `Open ${info.name}`,
        home: true,
        open: () => st.openBase(at.id),
      };
    case "fuel":
      return {
        pos: info.pos,
        name: installationById(g, at.id)?.name ?? info.name,
        icon: "fuel",
        tip: "Show the station",
        home: false,
        open: () => st.focusOn({ kind: "installation", id: at.id }),
      };
    case "lead":
      return {
        pos: info.pos,
        name: info.name,
        icon: "lead",
        tip: "Show the lead",
        home: false,
        open: () => st.focusOn({ kind: "lead", id: at.id }),
      };
    case "site":
      return {
        pos: info.pos,
        name: info.name,
        icon: "operations",
        tip: "Show the target",
        home: false,
        open: () => st.focusOn({ kind: "site", id: at.id }),
      };
  }
}

export function JetFans() {
  const g = useGame();
  const jetFan = useStore((s) => s.fan);
  const picker = useStore((s) => s.picker);
  const overlay = useStore((s) => s.overlay);
  const placing = useStore((s) => s.placing);
  // Open: a place with jets (its berth key), or a click on several things ("pick:" and their ids).
  const fan = jetFan ?? (picker ? `pick:${picker.ids.join(",")}` : null);
  const close = useStore((s) => s.closeFan);
  const closePicker = useStore((s) => s.closePicker);
  const anchors = useRef(new Map<string, HTMLDivElement>());
  const where = useRef(new Map<string, LatLon>());

  // The fan on show: the open one, or the one folding back for a moment after it closed.
  const [shown, setShown] = useState<string | null>(fan);
  const folding = !fan && !!shown;
  useEffect(() => {
    if (fan) return setShown(fan);
    const t = window.setTimeout(() => setShown(null), FOLD_MS);
    return () => clearTimeout(t);
  }, [fan]);

  // Follow the globe: every frame, each place's anchor moves to where it is on screen.
  useEffect(() => {
    let stop: (() => void) | null = null;
    let retry = 0;
    const attach = () => {
      const view = globe();
      if (!view) return void (retry = window.setTimeout(attach, 100));
      stop = view.onFrame(() => follow(view));
    };
    const follow = (view: NonNullable<ReturnType<typeof globe>>) => {
      for (const [key, el] of anchors.current) {
        const pos = where.current.get(key);
        const p = pos ? view.project(pos) : null;
        if (!p?.front) {
          el.style.visibility = "hidden";
          continue;
        }
        el.style.visibility = "";
        // Whole pixels: crisp, and still once the camera's damping has all but died away.
        el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
      }
    };
    attach();
    return () => {
      clearTimeout(retry);
      stop?.();
    };
  }, []);

  // A click anywhere else folds the fan back.
  useEffect(() => {
    if (!fan) return;
    const away = (e: PointerEvent) => {
      if ((e.target as Element).closest?.(".jet-fan")) return;
      close();
      closePicker();
    };
    window.addEventListener("pointerdown", away, true);
    return () => window.removeEventListener("pointerdown", away, true);
  }, [fan, close, closePicker]);

  if (overlay || placing) return null;
  const places = [...groundedJets(g)].flatMap(([key, jets]) => {
    const hub = hubOf(g, jets);
    return hub ? [{ key, jets, hub, spokes: jetSpokes(jets) }] : [];
  });
  // The fan of several things picked at once (or folding back for a moment after it closed).
  const pickKey = shown?.startsWith("pick:") ? shown : null;
  const pickIds = pickKey ? pickKey.slice(5).split(",") : [];
  const pick = pickKey ? pickFan(g, pickIds) : null;
  if (pickKey && pick) places.push({ key: pickKey, jets: [], hub: pick.hub, spokes: pick.spokes });
  where.current = new Map(places.map((p) => [p.key, p.hub.pos]));

  return (
    <div className="base-jets">
      {places.map(({ key, jets, hub, spokes }) => (
        <div
          key={key}
          className="base-jets-anchor"
          style={{ visibility: "hidden" }}
          ref={(el) => {
            if (el) anchors.current.set(key, el);
            else anchors.current.delete(key);
          }}
        >
          {shown === key ? (
            <Fan hub={hub} spokes={spokes} folding={folding} />
          ) : hub.home ? (
            <span className="base-jets-badges" aria-hidden>
              {jets.map((c) => (
                <Icon key={c.id} name="jet" size={12} />
              ))}
            </span>
          ) : null}
        </div>
      ))}
    </div>
  );
}

/** One circle of a fan: what it shows, and what clicking it does. */
interface Spoke {
  key: string;
  icon: IconName;
  name: string;
  tip: string;
  pick(): void;
}

function Fan({ hub, spokes, folding }: { hub: Hub; spokes: Spoke[]; folding: boolean }) {
  const r = radiusFor(spokes.length);
  const at = anglesFor(spokes.length).map((deg) => {
    const a = (deg * Math.PI) / 180;
    return { x: Math.cos(a) * r, y: Math.sin(a) * r };
  });
  return (
    <div className={folding ? "jet-fan folding" : "jet-fan"} role="menu" aria-label={hub.name}>
      <svg className="jet-fan-lines" width="1" height="1" aria-hidden>
        {at.map((p, i) => (
          <g key={i} style={{ "--i": i } as CSSProperties}>
            <line className="under" x1={0} y1={0} x2={p.x} y2={p.y} />
            <line x1={0} y1={0} x2={p.x} y2={p.y} />
          </g>
        ))}
      </svg>
      <button
        className="jet-fan-node jet-fan-hub"
        role="menuitem"
        data-tip={hub.tip}
        onClick={() => {
          const st = useStore.getState();
          st.closeFan();
          st.closePicker();
          hub.open();
        }}
      >
        <Icon name={hub.icon} size={20} />
      </button>
      {spokes.map((c, i) => (
        <button
          key={c.key}
          className="jet-fan-node jet-fan-jet"
          role="menuitem"
          style={{ "--x": `${at[i]!.x}px`, "--y": `${at[i]!.y}px`, "--i": i } as CSSProperties}
          data-tip={c.tip}
          onClick={c.pick}
        >
          <Icon name={c.icon} size={16} />
          <span className="jet-fan-label">{c.name}</span>
        </button>
      ))}
      <span className="jet-fan-label jet-fan-hub-label">{hub.name}</span>
    </div>
  );
}

const jetSpokes = (jets: Aircraft[]): Spoke[] =>
  jets.map((c) => ({
    key: c.id,
    icon: "jet",
    name: c.name,
    tip: `Select ${c.name}, then right-click where it should go`,
    pick: () => useStore.getState().spotOn({ kind: "aircraft", id: c.id }),
  }));

/** A thing on the globe as a fan's circle: its icon and a word for it (the full line is its tip). */
function spokeOf(g: GameState, id: string): { icon: IconName; name: string } {
  const site = g.sites.find((x) => x.id === id);
  if (site)
    return {
      icon: site.kind === "lair" ? "bloodlines" : "operations",
      name: site.kind[0]!.toUpperCase() + site.kind.slice(1),
    };
  if (g.leads.some((x) => x.id === id)) return { icon: "lead", name: "Lead" };
  const covert = g.coverUps.find((x) => x.id === id);
  if (covert)
    return {
      icon: covert.kind === "meeting" || covert.kind === "spot" ? "asset" : "secrecy",
      name: covertLabel(covert),
    };
  const asset = g.assets.find((x) => x.id === id);
  if (asset) return { icon: "asset", name: asset.stage === "contact" ? "Contact" : "Source" };
  const craft = g.aircraft.find((x) => x.id === id);
  if (craft) return { icon: "jet", name: craft.name };
  if (g.missions.some((x) => x.id === id)) return { icon: "status-covert", name: "Team" };
  const inst = installationById(g, id);
  if (inst)
    return {
      icon: inst.kind === "base" ? "bases" : inst.kind === "fuel" ? "fuel" : "sigint",
      name: inst.name,
    };
  return { icon: "lead", name: "" };
}

/** The fan of a click on several things: the nearest one's city in the middle, a circle each. */
function pickFan(g: GameState, ids: string[]): { pos: LatLon; hub: Hub; spokes: Spoke[] } | null {
  const first = focusFor(g, ids[0] ?? "");
  const at = first && focusPos(g, first);
  if (!at) return null;
  const city =
    [...g.leads, ...g.sites, ...g.coverUps, ...g.assets, ...g.missions].find((x) => x.id === ids[0])
      ?.city ??
    installationById(g, ids[0]!)?.name ??
    g.aircraft.find((x) => x.id === ids[0])?.name ??
    "Here";
  const spokes = ids.flatMap((id): Spoke[] => {
    const info = markerInfo(g, id);
    if (!info) return [];
    return [
      {
        key: id,
        ...spokeOf(g, id),
        tip: `${info.kind}: ${info.label}`,
        // One of several, picked: as if it had been clicked alone (a base with jets opens out), but a
        // jet is selected there and then: it has fanned out once already.
        pick: () =>
          g.aircraft.some((x) => x.id === id)
            ? useStore.getState().spotOn({ kind: "aircraft", id })
            : useStore.getState().pickMarkers([id]),
      },
    ];
  });
  return {
    pos: at.pos,
    hub: { pos: at.pos, name: city, icon: "map", tip: "Close", home: false, open: () => {} },
    spokes,
  };
}
