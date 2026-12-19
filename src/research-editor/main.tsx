// The research editor (dev tool, `npm run research`): the research tree as a graph to rework by
// hand. Topics are cards in bands, one band a line of thought; an arrow runs from what a topic
// needs to the topic. Drag a card to move it, drag from its right-hand dot to another card to make
// that card need it (or to empty space for a new topic that needs it). Saves the draft to
// docs/research-tree.json through the dev server (scripts/research-file.mjs): a design document
// for changing the game, not read by it. Not part of the game's build.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { BLOODLINES } from "../data/bloodlines";
import {
  ancestors,
  CARD_H,
  CARD_W,
  changeOf,
  daysFor,
  descendants,
  idFor,
  isDraft,
  layout,
  pathPoints,
  problems,
  renameTopic,
  seedDraft,
  SKILLS,
  type Draft,
  type Line,
  type Topic,
} from "./model";

const BACKUP = "vamps-research-draft";
const SKILL_SHORT: Record<string, string> = {
  biology: "BIO",
  psychology: "PSY",
  physics: "PHY",
  humanities: "HUM",
};
/** Material the game knows (data/research.ts, Need): any vampire's, a captive, a house's sample. */
const NEEDS = [
  "vampire-material",
  "vampire-captive",
  "thrall-captive",
  "feral-sample",
  ...BLOODLINES.flatMap((b) => [`sample:${b.id}`, `elder:${b.id}`]),
];
const SNAP = 10;
const snap = (v: number) => Math.round(v / SNAP) * SNAP;
const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

type View = { x: number; y: number; k: number };
type Drag =
  | { kind: "pan"; sx: number; sy: number; vx: number; vy: number }
  | {
      kind: "move";
      sx: number;
      sy: number;
      start: Map<string, { x: number; y: number }>;
      moved: boolean;
    }
  | { kind: "link"; from: string; x: number; y: number }
  | { kind: "box"; x0: number; y0: number; x1: number; y1: number; add: boolean };

function App() {
  const seed = useMemo(() => new Map(seedDraft().topics.map((t) => [t.id, t])), []);
  const [draft, setDraft] = useState<Draft | null>(null);
  /** The draft as last saved to the file, or null before it ever was. */
  const [saved, setSaved] = useState<string | null>(null);
  const fitted = useRef(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [edge, setEdge] = useState<{ from: string; to: string } | null>(null);
  const [focusLine, setFocusLine] = useState<string | null>(null);
  const [view, setView] = useState<View>({ x: 40, y: 40, k: 0.8 });
  const [drag, setDrag] = useState<Drag | null>(null);
  const [say, setSay] = useState("");
  const [search, setSearch] = useState("");
  const undo = useRef<string[]>([]);
  const redo = useRef<string[]>([]);
  const lastKey = useRef<{ key: string; at: number } | null>(null);
  const canvas = useRef<HTMLDivElement>(null);

  const flash = useCallback((text: string) => {
    setSay(text);
    window.setTimeout(() => setSay((s) => (s === text ? "" : s)), 2600);
  }, []);

  // The saved draft, else the game's tree; an unsaved backup from a closed tab wins.
  useEffect(() => {
    void (async () => {
      let fromFile: Draft | null = null;
      try {
        const r = await fetch("/__research");
        if (r.ok) {
          const j = (await r.json()) as unknown;
          if (isDraft(j)) fromFile = j;
        }
      } catch {
        /* no dev server: start from the game */
      }
      const base = fromFile ?? seedDraft();
      setSaved(fromFile ? JSON.stringify(fromFile) : null);
      const backup = localStorage.getItem(BACKUP);
      let start = base;
      if (backup) {
        try {
          const b = JSON.parse(backup) as unknown;
          if (isDraft(b) && JSON.stringify(b) !== JSON.stringify(base)) {
            start = b;
            flash("Unsaved changes from last time restored.");
          }
        } catch {
          /* a damaged backup: ignore it */
        }
      }
      setDraft(start);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!draft) return;
    if (!fitted.current && canvas.current) {
      fitted.current = true;
      fit(draft);
    }
    // Only a draft that differs from the file needs a backup.
    if (saved !== null && JSON.stringify(draft) === saved) localStorage.removeItem(BACKUP);
    else if (undo.current.length) localStorage.setItem(BACKUP, JSON.stringify(draft));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);

  /** Changes the draft, undoably. Typing into one field (the same key) within a second is one step. */
  const change = useCallback((fn: (d: Draft) => void, key?: string) => {
    setDraft((d) => {
      if (!d) return d;
      const now = Date.now();
      const same = key && lastKey.current?.key === key && now - lastKey.current.at < 1000;
      if (!same) {
        undo.current.push(JSON.stringify(d));
        if (undo.current.length > 200) undo.current.shift();
        redo.current = [];
      }
      lastKey.current = key ? { key, at: now } : null;
      const next = structuredClone(d);
      fn(next);
      return next;
    });
  }, []);

  const step = useCallback((back: boolean) => {
    setDraft((d) => {
      if (!d) return d;
      const from = back ? undo.current : redo.current;
      const to = back ? redo.current : undo.current;
      const prev = from.pop();
      if (!prev) return d;
      to.push(JSON.stringify(d));
      lastKey.current = null;
      return JSON.parse(prev) as Draft;
    });
  }, []);

  const save = useCallback(async () => {
    if (!draft) return;
    try {
      const r = await fetch("/__research", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      if (!r.ok) throw new Error(((await r.json()) as { error: string }).error);
      setSaved(JSON.stringify(draft));
      localStorage.removeItem(BACKUP);
      flash("Saved to docs/research-tree.json");
    } catch (err) {
      flash(`Couldn't save: ${String(err)}. Use Export instead.`);
    }
  }, [draft, flash]);

  const exportFile = () => {
    if (!draft) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(draft, null, 2)], { type: "application/json" }),
    );
    a.download = "research-tree.json";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const importFile = (f: File) => {
    void f.text().then((text) => {
      try {
        const j = JSON.parse(text) as unknown;
        if (!isDraft(j)) throw new Error("not a research draft");
        change((d) => Object.assign(d, j));
        setSel(new Set());
        flash(`Imported ${f.name}.`);
      } catch (err) {
        flash(`Couldn't import: ${String(err)}`);
      }
    });
  };

  function fit(d = draft) {
    const el = canvas.current;
    if (!d || !el || !d.topics.length) return;
    const xs = d.topics.map((t) => t.x),
      ys = d.topics.map((t) => t.y);
    const x0 = Math.min(...xs) - 60,
      y0 = Math.min(...ys) - 60;
    const x1 = Math.max(...xs) + CARD_W + 60,
      y1 = Math.max(...ys) + CARD_H + 60;
    const k = Math.min(1.2, el.clientWidth / (x1 - x0), el.clientHeight / (y1 - y0));
    setView({ k, x: -x0 * k + (el.clientWidth - (x1 - x0) * k) / 2, y: -y0 * k + 10 });
  }

  const toWorld = (cx: number, cy: number) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: (cx - r.left - view.x) / view.k, y: (cy - r.top - view.y) / view.k };
  };

  const newTopic = (x: number, y: number, needs?: string) => {
    if (!draft) return;
    const line =
      (needs && draft.topics.find((t) => t.id === needs)?.line) ||
      focusLine ||
      draft.lines[0]?.id ||
      "";
    const id = idFor(draft, "New topic");
    change((d) =>
      d.topics.push({
        id,
        title: "New topic",
        line,
        problem: "",
        benefit: "",
        makes: [],
        points: 150,
        skills: { biology: 1 },
        requires: needs ? [needs] : [],
        needs: "",
        findings: "",
        assessment: "",
        notes: "",
        origin: null,
        x: snap(x - CARD_W / 2),
        y: snap(y - CARD_H / 2),
      }),
    );
    setSel(new Set([id]));
    setEdge(null);
    window.setTimeout(() => {
      const el = document.getElementById("title-input") as HTMLInputElement | null;
      el?.focus();
      el?.select();
    }, 30);
  };

  const removeSelected = () => {
    if (edge) {
      change((d) => {
        const t = d.topics.find((x) => x.id === edge.to);
        if (t) t.requires = t.requires.filter((r) => r !== edge.from);
      });
      setEdge(null);
      return;
    }
    if (!sel.size) return;
    change((d) => {
      d.topics = d.topics.filter((t) => !sel.has(t.id));
      for (const t of d.topics) t.requires = t.requires.filter((r) => !sel.has(r));
      if (d.goal && sel.has(d.goal)) d.goal = null;
    });
    flash(
      sel.size > 1
        ? `${sel.size} topics deleted (Ctrl+Z to undo).`
        : "Topic deleted (Ctrl+Z to undo).",
    );
    setSel(new Set());
  };

  // Keys: delete, undo and redo, save, fit, deselect.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest("input, textarea, select");
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void save();
        return;
      }
      if (typing) return;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        step(!e.shiftKey);
      } else if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        step(false);
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        removeSelected();
      } else if (e.key === "Escape") {
        setSel(new Set());
        setEdge(null);
      } else if (e.key.toLowerCase() === "f") fit();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Dragging: the canvas (pan, or a box with shift), cards (move), a card's dot (link).
  useEffect(() => {
    if (!drag) return;
    const onMove = (e: MouseEvent) => {
      if (drag.kind === "pan")
        setView((v) => ({
          ...v,
          x: drag.vx + e.clientX - drag.sx,
          y: drag.vy + e.clientY - drag.sy,
        }));
      else if (drag.kind === "move") {
        const dx = (e.clientX - drag.sx) / view.k,
          dy = (e.clientY - drag.sy) / view.k;
        if (!drag.moved && Math.hypot(dx, dy) < 3) return;
        if (!drag.moved) {
          drag.moved = true;
          change(() => {}); // one undo step for the whole move
        }
        setDraft((d) => {
          if (!d) return d;
          const next = { ...d, topics: d.topics.map((t) => ({ ...t })) };
          for (const t of next.topics) {
            const s = drag.start.get(t.id);
            if (s) {
              t.x = snap(s.x + dx);
              t.y = snap(s.y + dy);
            }
          }
          return next;
        });
      } else if (drag.kind === "link") {
        const w = toWorld(e.clientX, e.clientY);
        setDrag({ ...drag, x: w.x, y: w.y });
      } else if (drag.kind === "box") {
        const w = toWorld(e.clientX, e.clientY);
        setDrag({ ...drag, x1: w.x, y1: w.y });
      }
    };
    const onUp = (e: MouseEvent) => {
      if (drag.kind === "link" && draft) {
        const card = (
          document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null
        )?.closest("[data-topic]") as HTMLElement | null;
        const to = card?.dataset.topic;
        if (to && to !== drag.from) {
          const target = draft.topics.find((t) => t.id === to)!;
          if (target.requires.includes(drag.from)) flash("It already needs that.");
          else if (ancestors(draft, drag.from).has(to))
            flash("That would make a loop: it already leads here.");
          else {
            change((d) => d.topics.find((t) => t.id === to)!.requires.push(drag.from));
            setSel(new Set([to]));
          }
        } else if (!to) newTopic(drag.x, drag.y, drag.from);
      } else if (drag.kind === "box" && draft) {
        const [x0, x1] = [Math.min(drag.x0, drag.x1), Math.max(drag.x0, drag.x1)];
        const [y0, y1] = [Math.min(drag.y0, drag.y1), Math.max(drag.y0, drag.y1)];
        const inside = draft.topics
          .filter((t) => t.x < x1 && t.x + CARD_W > x0 && t.y < y1 && t.y + CARD_H > y0)
          .map((t) => t.id);
        setSel(new Set([...(drag.add ? sel : []), ...inside]));
      }
      setDrag(null);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  });

  const onWheel = (e: React.WheelEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    const mx = e.clientX - r.left,
      my = e.clientY - r.top;
    const k = Math.max(0.15, Math.min(2.5, view.k * Math.exp(-e.deltaY * 0.0015)));
    setView({ k, x: mx - ((mx - view.x) / view.k) * k, y: my - ((my - view.y) / view.k) * k });
  };

  if (!draft) return <div className="loading">Loading the research tree…</div>;

  const by = new Map(draft.topics.map((t) => [t.id, t]));
  const lineBy = new Map(draft.lines.map((l) => [l.id, l]));
  const one = sel.size === 1 ? by.get([...sel][0]!) : undefined;
  const up = one ? ancestors(draft, one.id) : null;
  const down = one ? descendants(draft, one.id) : null;
  const q = search.trim().toLowerCase();
  const matches = (t: Topic) =>
    !q ||
    t.title.toLowerCase().includes(q) ||
    t.id.includes(q) ||
    t.benefit.toLowerCase().includes(q);
  const lit = (t: Topic) =>
    matches(t) &&
    (!focusLine || t.line === focusLine) &&
    (!one || t.id === one.id || up!.has(t.id) || down!.has(t.id));
  const issues = problems(draft);
  const dirty = saved !== null && JSON.stringify(draft) !== saved;
  const total = draft.topics.reduce((s, t) => s + t.points, 0);
  const goal = draft.goal ? by.get(draft.goal) : undefined;
  const goalPts = goal ? pathPoints(draft, goal.id) : 0;

  // Each line's band: the box round its cards.
  const bands = draft.lines
    .map((l) => {
      const ts = draft.topics.filter((t) => t.line === l.id);
      if (!ts.length) return null;
      const x0 = Math.min(...ts.map((t) => t.x)) - 16,
        y0 = Math.min(...ts.map((t) => t.y)) - 30;
      const x1 = Math.max(...ts.map((t) => t.x)) + CARD_W + 16,
        y1 = Math.max(...ts.map((t) => t.y)) + CARD_H + 14;
      return { l, x0, y0, x1, y1 };
    })
    .filter((b) => !!b);

  return (
    <>
      <header>
        <b>Research editor</b>
        <span className={dirty || (saved === null && undo.current.length) ? "dirty" : "dim"}>
          {saved === null
            ? undo.current.length
              ? "Not saved yet"
              : "From the game (not saved yet)"
            : dirty
              ? "Unsaved changes"
              : "Saved"}
        </span>
        <button onClick={() => void save()} title="Ctrl+S: to docs/research-tree.json">
          Save
        </button>
        <button onClick={exportFile} title="Download the draft as JSON">
          Export
        </button>
        <label className="button">
          Import
          <input
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => e.target.files?.[0] && importFile(e.target.files[0])}
          />
        </label>
        <span className="sep" />
        <button onClick={() => step(true)} title="Ctrl+Z">
          Undo
        </button>
        <button onClick={() => step(false)} title="Ctrl+Shift+Z">
          Redo
        </button>
        <span className="sep" />
        <button
          onClick={() => {
            change((d) => layout(d));
            window.setTimeout(() => fit(), 0);
          }}
          title="Lay every topic out again: a band per line, columns by depth"
        >
          Tidy layout
        </button>
        <button onClick={() => fit()} title="F">
          Fit
        </button>
        <span className="spacer" />
        <input
          type="search"
          placeholder="Find a topic…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button
          className="danger"
          onClick={() => {
            if (
              !confirm(
                "Start again from the game's research? Your draft is replaced (Undo brings it back).",
              )
            )
              return;
            const fresh = seedDraft();
            change((d) => Object.assign(d, fresh));
            setSel(new Set());
            window.setTimeout(() => fit(fresh), 0);
          }}
        >
          Reset from game
        </button>
      </header>
      <div className="body">
        <aside className="left">
          <section>
            <h3>The tree</h3>
            <div className="stat">
              <span>{draft.topics.length} topics</span>
              <span>{fmt(total)} points</span>
              <span>{fmt(daysFor(draft, total))} days for all</span>
            </div>
            <label className="field">
              <span>Story goal (its whole path is totalled)</span>
              <select
                value={draft.goal ?? ""}
                onChange={(e) => change((d) => void (d.goal = e.target.value || null))}
              >
                <option value="">None</option>
                {[...draft.topics]
                  .sort((a, b) => a.title.localeCompare(b.title))
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
              </select>
            </label>
            {goal && (
              <p className="goal">
                ★ {goal.title}: <b>{fmt(goalPts)}</b> points on its path,{" "}
                <b>{fmt(daysFor(draft, goalPts))} days</b> with every scientist on it.{" "}
                <button className="link" onClick={() => setSel(new Set([goal.id]))}>
                  Show
                </button>
              </p>
            )}
            <label className="field inline">
              <span>Scientists, for days</span>
              <input
                type="number"
                min={1}
                max={100}
                value={draft.scientists}
                onChange={(e) =>
                  change(
                    (d) => void (d.scientists = Math.max(1, Number(e.target.value) || 1)),
                    "sci",
                  )
                }
              />
            </label>
          </section>
          <section>
            <h3>Lines of thought</h3>
            <p className="help">Each topic is in one line. "Only" shows just that line.</p>
            {draft.lines.map((l) => (
              <LineRow
                key={l.id}
                l={l}
                topics={draft.topics.filter((t) => t.line === l.id)}
                focused={focusLine === l.id}
                onFocus={() => setFocusLine((f) => (f === l.id ? null : l.id))}
                onChange={(fn, key) =>
                  change((d) => fn(d.lines.find((x) => x.id === l.id)!), `line-${l.id}-${key}`)
                }
                onRemove={() => {
                  const n = draft.topics.filter((t) => t.line === l.id).length;
                  if (
                    n &&
                    !confirm(`${n} topics are in ${l.name}. They'll be in no line. Remove it?`)
                  )
                    return;
                  change((d) => {
                    d.lines = d.lines.filter((x) => x.id !== l.id);
                    for (const t of d.topics) if (t.line === l.id) t.line = "";
                  });
                  if (focusLine === l.id) setFocusLine(null);
                }}
              />
            ))}
            <button
              onClick={() =>
                change((d) => {
                  let id = "line";
                  for (let i = 2; d.lines.some((l) => l.id === id); i++) id = `line-${i}`;
                  d.lines.push({ id, name: "New line", question: "", color: "#b0b0b8" });
                })
              }
            >
              + Line
            </button>
          </section>
          <section>
            <h3>Problems {issues.length ? `(${issues.length})` : ""}</h3>
            {issues.length ? (
              <ul className="issues">
                {issues.map((p, i) => (
                  <li key={i} onClick={() => setSel(new Set([p.id]))}>
                    {p.text}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="ok">None.</p>
            )}
          </section>
          <section className="help">
            <h3>How</h3>
            <p>
              Drag the background to pan, the wheel to zoom, <kbd>F</kbd> to fit. Drag a card to
              move it; shift-click or shift-drag a box to pick several.
            </p>
            <p>
              Drag from a card's right-hand dot onto another card: that card now needs it. Drop on
              empty space: a new topic that needs it. Double-click empty space: a new topic. Click
              an arrow, then <kbd>Delete</kbd>, to remove it.
            </p>
            <p>
              <kbd>Ctrl+S</kbd> saves to <code>docs/research-tree.json</code>, which Claude reads. A
              dot on a card: <span className="badge new">new</span> or{" "}
              <span className="badge edited">changed</span> from the game.
            </p>
          </section>
        </aside>

        <div
          className={`canvas${drag?.kind === "pan" ? " panning" : ""}`}
          ref={canvas}
          onWheel={onWheel}
          onMouseDown={(e) => {
            if (e.button !== 0 || (e.target as HTMLElement).closest("[data-topic], .edge-hit"))
              return;
            if (e.shiftKey) {
              const w = toWorld(e.clientX, e.clientY);
              setDrag({ kind: "box", x0: w.x, y0: w.y, x1: w.x, y1: w.y, add: true });
              return;
            }
            setSel(new Set());
            setEdge(null);
            setDrag({ kind: "pan", sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y });
          }}
          onDoubleClick={(e) => {
            if ((e.target as HTMLElement).closest("[data-topic]")) return;
            const w = toWorld(e.clientX, e.clientY);
            newTopic(w.x, w.y);
          }}
        >
          <div
            className="world"
            style={
              {
                transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`,
                "--k": view.k,
              } as React.CSSProperties
            }
          >
            <svg className="edges" width="1" height="1">
              <defs>
                <marker
                  id="arrow"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="7"
                  markerHeight="7"
                  orient="auto"
                >
                  <path d="M0,0 L10,5 L0,10 z" fill="context-stroke" />
                </marker>
              </defs>
              {bands.map(({ l, x0, y0, x1, y1 }) => (
                <g key={l.id} opacity={focusLine && focusLine !== l.id ? 0.25 : 1}>
                  <rect
                    x={x0}
                    y={y0}
                    width={x1 - x0}
                    height={y1 - y0}
                    rx={8}
                    fill={l.color}
                    fillOpacity={0.06}
                    stroke={l.color}
                    strokeOpacity={0.35}
                  />
                  <text x={x0 + 10} y={y0 + 19} fill={l.color} className="band-label">
                    {l.name.toUpperCase()}
                    {l.question ? ` · ${l.question}` : ""}
                  </text>
                </g>
              ))}
              {draft.topics.flatMap((t) =>
                t.requires.map((r) => {
                  const a = by.get(r);
                  if (!a) return null;
                  const x0 = a.x + CARD_W,
                    y0 = a.y + CARD_H / 2,
                    x1 = t.x,
                    y1 = t.y + CARD_H / 2;
                  const dx = Math.max(40, Math.abs(x1 - x0) / 2);
                  const d = `M${x0},${y0} C${x0 + dx},${y0} ${x1 - dx},${y1} ${x1},${y1}`;
                  const on = edge?.from === r && edge.to === t.id;
                  const hot =
                    one &&
                    (one.id === t.id ||
                      up!.has(t.id) ||
                      (down!.has(t.id) && (one.id === r || down!.has(r))));
                  const dim = !on && ((one && !hot) || !lit(t) || !lit(a));
                  const color = on ? "#f0b848" : (lineBy.get(a.line)?.color ?? "#888");
                  return (
                    <g key={`${r}>${t.id}`}>
                      <path
                        d={d}
                        className="edge"
                        stroke={color}
                        strokeWidth={on || hot ? 2.6 : 1.4}
                        opacity={dim ? 0.12 : on || hot ? 1 : 0.55}
                        markerEnd="url(#arrow)"
                      />
                      <path
                        d={d}
                        className="edge-hit"
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          setEdge({ from: r, to: t.id });
                          setSel(new Set());
                        }}
                      >
                        <title>
                          {a.title} → {t.title}
                        </title>
                      </path>
                    </g>
                  );
                }),
              )}
              {drag?.kind === "link" && by.get(drag.from) && (
                <path
                  className="edge linking"
                  d={`M${by.get(drag.from)!.x + CARD_W},${by.get(drag.from)!.y + CARD_H / 2} L${drag.x},${drag.y}`}
                />
              )}
              {drag?.kind === "box" && (
                <rect
                  className="box"
                  x={Math.min(drag.x0, drag.x1)}
                  y={Math.min(drag.y0, drag.y1)}
                  width={Math.abs(drag.x1 - drag.x0)}
                  height={Math.abs(drag.y1 - drag.y0)}
                />
              )}
            </svg>
            {draft.topics.map((t) => {
              const l = lineBy.get(t.line);
              const ch = changeOf(t, seed);
              const skills = Object.entries(t.skills)
                .filter(([, w]) => w)
                .sort((a, b) => b[1]! - a[1]!)
                .map(([k]) => SKILL_SHORT[k] ?? k)
                .join(" ");
              return (
                <div
                  key={t.id}
                  data-topic={t.id}
                  className={`card${sel.has(t.id) ? " on" : ""}${lit(t) ? "" : " dim"}${draft.goal === t.id ? " goal" : ""}`}
                  style={{
                    left: t.x,
                    top: t.y,
                    width: CARD_W,
                    height: CARD_H,
                    borderLeftColor: l?.color ?? "#666",
                  }}
                  onMouseDown={(e) => {
                    if (e.button !== 0) return;
                    e.stopPropagation();
                    setEdge(null);
                    let next = sel;
                    if (e.shiftKey) {
                      next = new Set(sel);
                      if (next.has(t.id)) next.delete(t.id);
                      else next.add(t.id);
                      setSel(next);
                      return;
                    }
                    if (!sel.has(t.id)) {
                      next = new Set([t.id]);
                      setSel(next);
                    }
                    setDrag({
                      kind: "move",
                      sx: e.clientX,
                      sy: e.clientY,
                      moved: false,
                      start: new Map(
                        draft.topics
                          .filter((x) => next.has(x.id))
                          .map((x) => [x.id, { x: x.x, y: x.y }]),
                      ),
                    });
                  }}
                  title={t.benefit}
                >
                  <div className="card-title">
                    {draft.goal === t.id && <span className="star">★</span>}
                    {t.title || <i>untitled</i>}
                    {ch && (
                      <span
                        className={`badge ${ch}`}
                        title={ch === "new" ? "New" : "Changed from the game"}
                      />
                    )}
                  </div>
                  <div className="card-meta">
                    {t.points} pts · {fmt(daysFor(draft, t.points))} d · {skills}
                    {t.needs ? " · needs material" : ""}
                  </div>
                  <div className="card-benefit">{t.benefit || t.problem}</div>
                  <span
                    className="port"
                    title="Drag onto a topic that needs this one"
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      const w = toWorld(e.clientX, e.clientY);
                      setDrag({ kind: "link", from: t.id, x: w.x, y: w.y });
                    }}
                  />
                </div>
              );
            })}
          </div>
          {say && <div className="say">{say}</div>}
        </div>

        <aside className="right">
          {edge ? (
            <EdgePanel
              draft={draft}
              edge={edge}
              onRemove={removeSelected}
              onPick={(id) => {
                setEdge(null);
                setSel(new Set([id]));
              }}
            />
          ) : one ? (
            <TopicPanel
              key={one.id}
              draft={draft}
              t={one}
              seed={seed}
              change={change}
              pick={(id) => setSel(new Set([id]))}
              remove={removeSelected}
              flash={flash}
              renamed={(id) => setSel(new Set([id]))}
            />
          ) : sel.size > 1 ? (
            <ManyPanel draft={draft} sel={sel} change={change} remove={removeSelected} />
          ) : (
            <p className="help">
              Pick a topic to edit it. Its path lights up: what it needs, and what waits on it.
            </p>
          )}
        </aside>
      </div>
    </>
  );
}

function LineRow({
  l,
  topics,
  focused,
  onFocus,
  onChange,
  onRemove,
}: {
  l: Line;
  topics: Topic[];
  focused: boolean;
  onFocus: () => void;
  onChange: (fn: (l: Line) => void, key: string) => void;
  onRemove: () => void;
}) {
  return (
    <div className={`line-row${focused ? " on" : ""}`}>
      <div className="line-top">
        <input
          type="color"
          value={l.color}
          onChange={(e) => onChange((x) => void (x.color = e.target.value), "color")}
        />
        <input
          className="line-name"
          value={l.name}
          onChange={(e) => onChange((x) => void (x.name = e.target.value), "name")}
        />
        <button className="mini" onClick={onFocus} title="Show only this line">
          {focused ? "All" : "Only"}
        </button>
        <button className="mini danger" onClick={onRemove} title="Remove this line">
          ✕
        </button>
      </div>
      <input
        className="line-q"
        placeholder="The question it answers"
        value={l.question}
        onChange={(e) => onChange((x) => void (x.question = e.target.value), "q")}
      />
      <span className="dim small">
        {topics.length} topics · {fmt(topics.reduce((s, t) => s + t.points, 0))} points
      </span>
    </div>
  );
}

type Change = (fn: (d: Draft) => void, key?: string) => void;

function TopicPanel({
  draft,
  t,
  seed,
  change,
  pick,
  remove,
  flash,
  renamed,
}: {
  draft: Draft;
  t: Topic;
  seed: Map<string, Topic>;
  change: Change;
  pick: (id: string) => void;
  remove: () => void;
  flash: (s: string) => void;
  renamed: (id: string) => void;
}) {
  const [idText, setIdText] = useState(t.id);
  const edit = (fn: (x: Topic) => void, key: string) =>
    change((d) => fn(d.topics.find((x) => x.id === t.id)!), `${t.id}-${key}`);
  const by = new Map(draft.topics.map((x) => [x.id, x]));
  const below = descendants(draft, t.id);
  const path = pathPoints(draft, t.id);
  const leadsTo = draft.topics.filter((x) => x.requires.includes(t.id));
  const original = t.origin ? seed.get(t.origin) : undefined;
  const ch = changeOf(t, seed);
  const weight = Object.values(t.skills).reduce((s, w) => s + (w ?? 0), 0);
  return (
    <div className="panel">
      <div className="panel-head">
        <h2>{t.title || "Untitled"}</h2>
        {ch === "new" ? (
          <span className="badge-text new">New</span>
        ) : ch === "edited" ? (
          <span className="badge-text edited" title={`In the game: ${original?.title}`}>
            Changed
          </span>
        ) : (
          <span className="dim small">As in the game</span>
        )}
      </div>
      <label className="field">
        <span>Title</span>
        <input
          id="title-input"
          value={t.title}
          onChange={(e) => edit((x) => void (x.title = e.target.value), "title")}
        />
      </label>
      <div className="row2">
        <label className="field">
          <span>Line of thought</span>
          <select
            value={t.line}
            onChange={(e) => edit((x) => void (x.line = e.target.value), "line")}
          >
            <option value="">None</option>
            {draft.lines.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Id</span>
          <input
            value={idText}
            onChange={(e) => setIdText(e.target.value)}
            onBlur={() => {
              const next = idText.trim();
              if (next === t.id) return;
              if (!/^[a-z0-9][a-z0-9-]*$/.test(next)) {
                flash("An id is lower case, digits and dashes.");
                setIdText(t.id);
              } else if (draft.topics.some((x) => x.id === next)) {
                flash("Another topic has that id.");
                setIdText(t.id);
              } else {
                change((d) => renameTopic(d, t.id, next));
                renamed(next);
              }
            }}
          />
        </label>
      </div>
      <label className="field">
        <span>The problem it tries to solve (the proposal, shown before it's done)</span>
        <textarea
          rows={4}
          value={t.problem}
          onChange={(e) => edit((x) => void (x.problem = e.target.value), "problem")}
        />
      </label>
      <label className="field">
        <span>What it gives, plainly (shown once done)</span>
        <textarea
          rows={3}
          value={t.benefit}
          onChange={(e) => edit((x) => void (x.benefit = e.target.value), "benefit")}
        />
      </label>
      <label className="field">
        <span>The workshops can then make (one a line)</span>
        <textarea
          rows={Math.max(2, t.makes.length + 1)}
          value={t.makes.join("\n")}
          onChange={(e) =>
            edit(
              (x) =>
                void (x.makes = e.target.value
                  .split("\n")
                  .filter((s, i, a) => s || i < a.length - 1)),
              "makes",
            )
          }
        />
      </label>
      <div className="row2">
        <label className="field">
          <span>Points</span>
          <input
            type="number"
            min={0}
            step={10}
            value={t.points}
            onChange={(e) =>
              edit((x) => void (x.points = Math.max(0, Number(e.target.value) || 0)), "points")
            }
          />
        </label>
        <div className="field">
          <span>Time</span>
          <div className="calc">
            {fmt(daysFor(draft, t.points))} days alone
            <br />
            <b>{fmt(daysFor(draft, path))} days</b> from the start ({fmt(path)} pts)
          </div>
        </div>
      </div>
      <div className="field">
        <span>
          Leans on{" "}
          {weight && Math.abs(weight - 1) > 0.01 ? (
            <em className="warn">(weights add to {weight.toFixed(2)}, not 1)</em>
          ) : null}
        </span>
        <div className="skills">
          {SKILLS.map((k) => (
            <label key={k}>
              {SKILL_SHORT[k]}
              <input
                type="number"
                min={0}
                max={1}
                step={0.1}
                value={t.skills[k] ?? 0}
                onChange={(e) =>
                  edit((x) => {
                    const v = Math.max(0, Math.min(1, Number(e.target.value) || 0));
                    if (v) x.skills[k] = v;
                    else delete x.skills[k];
                  }, `skill-${k}`)
                }
              />
            </label>
          ))}
        </div>
      </div>
      <label className="field">
        <span>Needs material at a base</span>
        <input
          list="needs"
          value={t.needs}
          placeholder="Nothing"
          onChange={(e) => edit((x) => void (x.needs = e.target.value), "needs")}
        />
        <datalist id="needs">
          {NEEDS.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
      </label>
      <div className="field">
        <span>Needs done first</span>
        <div className="chips">
          {t.requires.map((r) => (
            <span key={r} className="chip">
              <button className="link" onClick={() => pick(r)}>
                {by.get(r)?.title ?? r}
              </button>
              <button
                className="x"
                title="Remove"
                onClick={() =>
                  edit((x) => void (x.requires = x.requires.filter((y) => y !== r)), `req-${r}`)
                }
              >
                ✕
              </button>
            </span>
          ))}
          <select
            value=""
            onChange={(e) => {
              const id = e.target.value;
              if (id) edit((x) => x.requires.push(id), `req+${id}`);
            }}
          >
            <option value="">+ Add…</option>
            {[...draft.topics]
              .filter((x) => x.id !== t.id && !below.has(x.id) && !t.requires.includes(x.id))
              .sort((a, b) => a.title.localeCompare(b.title))
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.title}
                </option>
              ))}
          </select>
        </div>
      </div>
      {leadsTo.length > 0 && (
        <div className="field">
          <span>Leads to</span>
          <div className="chips">
            {leadsTo.map((x) => (
              <button key={x.id} className="chip link" onClick={() => pick(x.id)}>
                {x.title}
              </button>
            ))}
          </div>
        </div>
      )}
      <details>
        <summary>Lore: findings and assessment</summary>
        <label className="field">
          <span>What the scientists found</span>
          <textarea
            rows={6}
            value={t.findings}
            onChange={(e) => edit((x) => void (x.findings = e.target.value), "findings")}
          />
        </label>
        <label className="field">
          <span>Assessment</span>
          <textarea
            rows={3}
            value={t.assessment}
            onChange={(e) => edit((x) => void (x.assessment = e.target.value), "assessment")}
          />
        </label>
      </details>
      <label className="field">
        <span>Notes for Claude (intent, doubts)</span>
        <textarea
          rows={3}
          value={t.notes}
          onChange={(e) => edit((x) => void (x.notes = e.target.value), "notes")}
        />
      </label>
      <div className="row-buttons">
        <button
          onClick={() => change((d) => void (d.goal = d.goal === t.id ? null : t.id))}
          title="The topic the story waits on: its whole path is totalled on the left"
        >
          {draft.goal === t.id ? "★ Story goal" : "☆ Make story goal"}
        </button>
        {original && ch && (
          <button
            onClick={() =>
              change((d) => {
                const x = d.topics.find((y) => y.id === t.id)!;
                const { x: px, y: py } = x;
                Object.assign(x, structuredClone(original), { x: px, y: py });
                if (x.id !== t.id) renameTopic(d, t.id, x.id);
              })
            }
            title="Back to how the game has it"
          >
            Revert
          </button>
        )}
        <span className="spacer" />
        <button className="danger" onClick={remove}>
          Delete
        </button>
      </div>
    </div>
  );
}

function ManyPanel({
  draft,
  sel,
  change,
  remove,
}: {
  draft: Draft;
  sel: Set<string>;
  change: Change;
  remove: () => void;
}) {
  const ts = draft.topics.filter((t) => sel.has(t.id));
  return (
    <div className="panel">
      <h2>{ts.length} topics</h2>
      <p className="dim">{fmt(ts.reduce((s, t) => s + t.points, 0))} points between them.</p>
      <label className="field">
        <span>Move them all to a line</span>
        <select
          value=""
          onChange={(e) =>
            e.target.value &&
            change((d) => {
              for (const t of d.topics) if (sel.has(t.id)) t.line = e.target.value;
            })
          }
        >
          <option value="">Choose…</option>
          {draft.lines.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </label>
      <ul className="small">
        {ts.map((t) => (
          <li key={t.id}>{t.title}</li>
        ))}
      </ul>
      <button className="danger" onClick={remove}>
        Delete all {ts.length}
      </button>
    </div>
  );
}

function EdgePanel({
  draft,
  edge,
  onRemove,
  onPick,
}: {
  draft: Draft;
  edge: { from: string; to: string };
  onRemove: () => void;
  onPick: (id: string) => void;
}) {
  const a = draft.topics.find((t) => t.id === edge.from);
  const b = draft.topics.find((t) => t.id === edge.to);
  return (
    <div className="panel">
      <h2>A requirement</h2>
      <p>
        <button className="link" onClick={() => onPick(edge.to)}>
          {b?.title}
        </button>{" "}
        needs{" "}
        <button className="link" onClick={() => onPick(edge.from)}>
          {a?.title}
        </button>{" "}
        done first.
      </p>
      <button className="danger" onClick={onRemove}>
        Remove it (Delete)
      </button>
    </div>
  );
}

// No StrictMode: it runs state updaters twice, and undo's updaters pop the history.
createRoot(document.getElementById("app")!).render(<App />);
