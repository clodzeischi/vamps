// Jets on the ground at a base, over the globe (HTML laid on the canvas,
// following it every frame). Each base with jets wears a small jet icon per
// jet at its top right. Clicking such a base opens it out (store.baseFan):
// the base in the middle and a circle per jet, joined to it by a line. The
// base opens its screen; a jet is selected (its card, its rings, right-click
// orders).
import { useEffect, useRef } from "react";
import { basesOf, installationById, jetsAt, type Aircraft } from "../../../sim/core/state";
import { Icon } from "../../components/Icon";
import { globe } from "../../globe";
import { useGame, useStore } from "../../store";

/** How far the jets' circles stand from the base's (px), and their angles: up and to the right. */
const FAN_R = 82;
const ANGLES: Record<number, number[]> = { 1: [-45], 2: [-75, -15], 3: [-90, -45, 0] };
const anglesFor = (n: number) =>
  ANGLES[n] ?? Array.from({ length: n }, (_, i) => -90 + (i * 120) / (n - 1));

export function BaseJets() {
  const g = useGame();
  const fan = useStore((s) => s.baseFan);
  const overlay = useStore((s) => s.overlay);
  const placing = useStore((s) => s.placing);
  const close = useStore((s) => s.closeBaseFan);
  const anchors = useRef(new Map<string, HTMLDivElement>());

  // Follow the globe: every frame, each base's anchor moves to where the base is on screen.
  useEffect(() => {
    let stop: (() => void) | null = null;
    let retry = 0;
    const attach = () => {
      const view = globe();
      if (!view) return void (retry = window.setTimeout(attach, 100));
      stop = view.onFrame(() => follow(view));
    };
    const follow = (view: NonNullable<ReturnType<typeof globe>>) => {
      const st = useStore.getState();
      for (const [id, el] of anchors.current) {
        const base = st.game && installationById(st.game, id);
        const p = base ? view.project(base.pos) : null;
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

  // A click anywhere else folds the base back.
  useEffect(() => {
    if (!fan) return;
    const away = (e: PointerEvent) => {
      if (!(e.target as Element).closest?.(".base-fan")) close();
    };
    window.addEventListener("pointerdown", away, true);
    return () => window.removeEventListener("pointerdown", away, true);
  }, [fan, close]);

  if (overlay || placing) return null;
  const bases = basesOf(g)
    .map((b) => ({ base: b, jets: jetsAt(g, b.id) }))
    .filter((x) => x.jets.length);

  return (
    <div className="base-jets">
      {bases.map(({ base, jets }) => (
        <div
          key={base.id}
          className="base-jets-anchor"
          style={{ visibility: "hidden" }}
          ref={(el) => {
            if (el) anchors.current.set(base.id, el);
            else anchors.current.delete(base.id);
          }}
        >
          {fan === base.id ? (
            <Fan baseId={base.id} name={base.name} jets={jets} />
          ) : (
            <span className="base-jets-badges" aria-hidden>
              {jets.map((c) => (
                <Icon key={c.id} name="jet" size={12} />
              ))}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

function Fan({ baseId, name, jets }: { baseId: string; name: string; jets: Aircraft[] }) {
  const openBase = useStore((s) => s.openBase);
  const spotOn = useStore((s) => s.spotOn);
  const at = anglesFor(jets.length).map((deg) => {
    const r = (deg * Math.PI) / 180;
    return { x: Math.cos(r) * FAN_R, y: Math.sin(r) * FAN_R };
  });
  return (
    <div className="base-fan" role="menu" aria-label={name}>
      <svg className="base-fan-lines" width="1" height="1" aria-hidden>
        {at.map((p, i) => (
          <g key={i}>
            <line className="under" x1={0} y1={0} x2={p.x} y2={p.y} />
            <line x1={0} y1={0} x2={p.x} y2={p.y} />
          </g>
        ))}
      </svg>
      <button
        className="base-fan-node base-fan-base"
        role="menuitem"
        data-tip={`Open ${name}`}
        onClick={() => {
          useStore.getState().closeBaseFan();
          openBase(baseId);
        }}
      >
        <Icon name="bases" size={20} />
      </button>
      {jets.map((c, i) => (
        <button
          key={c.id}
          className="base-fan-node base-fan-jet"
          role="menuitem"
          style={{ transform: `translate(${at[i]!.x}px, ${at[i]!.y}px)` }}
          data-tip={`Select ${c.name}, then right-click where it should go`}
          onClick={() => spotOn({ kind: "aircraft", id: c.id })}
        >
          <Icon name="jet" size={16} />
          <span className="base-fan-label">{c.name}</span>
        </button>
      ))}
      <span className="base-fan-label base-fan-base-label">{name}</span>
    </div>
  );
}
