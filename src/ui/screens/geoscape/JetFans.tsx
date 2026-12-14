// Our jets on the ground, over the globe (HTML laid on the canvas, following it every frame).
// A base with jets in its hangar wears a small jet icon per jet at its top right (jets away from
// home show as their model). Clicking a place where jets stand (a base, a refuelling station, a
// target, an airfield) opens it out (store.fan): the place in the middle and a circle per jet,
// joined to it by a line, unfolding from the middle and folding back into it. The middle opens
// the place; a jet is selected (its card, its rings, right-click orders).
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { installationById, type Aircraft, type GameState } from "../../../sim/core/state";
import { destInfo } from "../../../sim/missions/flight";
import type { LatLon } from "../../../sim/core/time";
import { Icon, type IconName } from "../../components/Icon";
import { globe } from "../../globe";
import { groundedJets, useGame, useStore } from "../../store";

/** How far the jets' circles stand from the middle (px), and their angles: up and to the right. */
const FAN_R = 82;
const ANGLES: Record<number, number[]> = { 1: [-45], 2: [-75, -15], 3: [-90, -45, 0] };
const anglesFor = (n: number) =>
  ANGLES[n] ?? Array.from({ length: n }, (_, i) => -90 + (i * 120) / (n - 1));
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
  const fan = useStore((s) => s.fan);
  const overlay = useStore((s) => s.overlay);
  const placing = useStore((s) => s.placing);
  const close = useStore((s) => s.closeFan);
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
      if (!(e.target as Element).closest?.(".jet-fan")) close();
    };
    window.addEventListener("pointerdown", away, true);
    return () => window.removeEventListener("pointerdown", away, true);
  }, [fan, close]);

  if (overlay || placing) return null;
  const places = [...groundedJets(g)].flatMap(([key, jets]) => {
    const hub = hubOf(g, jets);
    return hub ? [{ key, jets, hub }] : [];
  });
  where.current = new Map(places.map((p) => [p.key, p.hub.pos]));

  return (
    <div className="base-jets">
      {places.map(({ key, jets, hub }) => (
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
            <Fan hub={hub} jets={jets} folding={folding} />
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

function Fan({ hub, jets, folding }: { hub: Hub; jets: Aircraft[]; folding: boolean }) {
  const spotOn = useStore((s) => s.spotOn);
  const at = anglesFor(jets.length).map((deg) => {
    const r = (deg * Math.PI) / 180;
    return { x: Math.cos(r) * FAN_R, y: Math.sin(r) * FAN_R };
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
          useStore.getState().closeFan();
          hub.open();
        }}
      >
        <Icon name={hub.icon} size={20} />
      </button>
      {jets.map((c, i) => (
        <button
          key={c.id}
          className="jet-fan-node jet-fan-jet"
          role="menuitem"
          style={{ "--x": `${at[i]!.x}px`, "--y": `${at[i]!.y}px`, "--i": i } as CSSProperties}
          data-tip={`Select ${c.name}, then right-click where it should go`}
          onClick={() => spotOn({ kind: "aircraft", id: c.id })}
        >
          <Icon name="jet" size={16} />
          <span className="jet-fan-label">{c.name}</span>
        </button>
      ))}
      <span className="jet-fan-label jet-fan-hub-label">{hub.name}</span>
    </div>
  );
}
