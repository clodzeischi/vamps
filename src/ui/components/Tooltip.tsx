// One tooltip for the whole game. Anything with `data-tip` (or a plain
// `title`, which is taken over so the browser's own doesn't show too) gets a
// styled tooltip on hover. Text may have several lines; a line starting with
// "!" is a warning (why the button can't be used). A light markup makes a
// card of it (an item's: ui/itemTip.ts): "## " a title, "~ " a dim
// subtitle, "@ label<tab>value<tab>tone" a figure row (the value coloured by
// tone), "* " an effect, "> " the closing description.
import { useEffect, useLayoutEffect, useRef, useState } from "react";

interface Tip {
  lines: string[];
  /** The element's box on screen: the tip goes above it, else below, never off the screen. */
  at: { left: number; top: number; bottom: number; width: number };
}

/** Kept this far from the screen's edges and from the element (px). */
const EDGE = 8;
const GAP = 8;

export function TooltipLayer() {
  const [tip, setTip] = useState<Tip | null>(null);
  useEffect(() => {
    let current: HTMLElement | null = null;
    const show = (el: HTMLElement) => {
      if (el.hasAttribute("title")) {
        el.dataset.tip = el.getAttribute("title") ?? "";
        el.removeAttribute("title");
      }
      const text = el.dataset.tip;
      if (!text) return setTip(null);
      const r = boxOf(el);
      setTip({
        lines: text.split("\n").filter(Boolean),
        at: { left: r.left, top: r.top, bottom: r.bottom, width: r.width },
      });
    };
    const over = (e: PointerEvent) => {
      const el = (e.target as Element | null)?.closest?.(
        "[data-tip],[title]",
      ) as HTMLElement | null;
      if (el === current) return;
      current = el;
      if (el) show(el);
      else setTip(null);
    };
    const hide = () => {
      current = null;
      setTip(null);
    };
    document.addEventListener("pointerover", over);
    document.addEventListener("pointerdown", hide);
    window.addEventListener("blur", hide);
    return () => {
      document.removeEventListener("pointerover", over);
      document.removeEventListener("pointerdown", hide);
      window.removeEventListener("blur", hide);
    };
  }, []);
  // Placed once it's drawn and its size is known: above the element if it fits there, else below,
  // else on whichever side has more room, held inside the screen; centred on the element.
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const box = ref.current;
    if (!tip || !box) return setPos(null);
    const { width: w, height: h } = box.getBoundingClientRect();
    const vw = window.innerWidth,
      vh = window.innerHeight;
    const a = tip.at;
    const above = a.top - GAP - h,
      below = a.bottom + GAP;
    const top =
      above >= EDGE
        ? above
        : below + h <= vh - EDGE
          ? below
          : Math.max(EDGE, Math.min(vh - h - EDGE, a.top > vh - a.bottom ? above : below));
    const left = Math.max(EDGE, Math.min(vw - w - EDGE, a.left + a.width / 2 - w / 2));
    setPos({ left, top });
  }, [tip]);
  if (!tip) return null;
  return (
    <div
      ref={ref}
      className="tooltip"
      style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: "hidden" }}
      role="tooltip"
    >
      {tip.lines.map((l, i) => (
        <TipLine key={i} line={l} head={i === 0 && tip.lines.length > 1} />
      ))}
    </div>
  );
}

/** One line of a tooltip, by its markup. */
function TipLine({ line, head }: { line: string; head: boolean }) {
  if (line.startsWith("!")) return <div className="tooltip-warn">{line.replace(/^!\s*/, "")}</div>;
  if (line.startsWith("## ")) return <div className="tooltip-title">{line.slice(3)}</div>;
  if (line.startsWith("~ ")) return <div className="tooltip-sub">{line.slice(2)}</div>;
  if (line.startsWith("* ")) return <div className="tooltip-bullet">{line.slice(2)}</div>;
  if (line.startsWith("> ")) return <div className="tooltip-prose">{line.slice(2)}</div>;
  if (line.startsWith("@ ")) {
    const [label, value, tone] = line.slice(2).split("\t");
    return (
      <div className="tooltip-row">
        <span>{label}</span>
        <span className={tone ? `tip-${tone}` : ""}>{value}</span>
      </div>
    );
  }
  return <div className={head ? "tooltip-head" : ""}>{line}</div>;
}

/** Where an element is on screen. A `display: contents` row (a grid table's) has no box of its own: its cells' together. */
function boxOf(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  if (r.width || r.height || !el.children.length) return r;
  const cells = [...el.children].map((c) => c.getBoundingClientRect());
  const left = Math.min(...cells.map((c) => c.left)),
    right = Math.max(...cells.map((c) => c.right)),
    top = Math.min(...cells.map((c) => c.top)),
    bottom = Math.max(...cells.map((c) => c.bottom));
  return { left, top, bottom, width: right - left, height: bottom - top };
}

/** Joins tooltip lines; a blocker becomes a warning line. */
export const tipLines = (...lines: (string | null | undefined | false)[]) =>
  lines.filter(Boolean).join("\n");
export const warn = (blocker: string | null | undefined) => (blocker ? `! ${blocker}` : null);
