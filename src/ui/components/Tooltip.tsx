// One tooltip for the whole game. Anything with `data-tip` (or a plain
// `title`, which is taken over so the browser's own doesn't show too) gets a
// styled tooltip on hover. Text may have several lines; a line starting with
// "!" is a warning (why the button can't be used). A light markup makes a
// card of it (an item's: ui/itemTip.ts): "## " a title, "~ " a dim
// subtitle, "@ label<tab>value<tab>tone" a figure row (the value coloured by
// tone), "* " an effect, "> " the closing description.
import { useEffect, useState } from "react";

interface Tip {
  lines: string[];
  x: number;
  y: number;
  below: boolean;
}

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
      const below = r.top < 140;
      setTip({
        lines: text.split("\n").filter(Boolean),
        x: r.left + r.width / 2,
        y: below ? r.bottom + 8 : r.top - 8,
        below,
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
  if (!tip) return null;
  // Keep it on screen: clamp the centre, and flip below when near the top.
  const left = Math.max(170, Math.min(window.innerWidth - 170, tip.x));
  return (
    <div
      className={`tooltip${tip.below ? " below" : ""}`}
      style={{ left, top: tip.y }}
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
