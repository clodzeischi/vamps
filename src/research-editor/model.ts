// The research editor's model (dev tool, `npm run research`): a draft of the research tree as
// lines of thought and topics, seeded from the game's own research (data/research.ts). The draft is
// a design document, saved to docs/research-tree.json: it says what the tree should become, and
// the game is changed to match by hand (with Claude), never read from it.
import { PROJECTS, type ProjectDef } from "../data/research";
import { POINTS_PER_DAY, RESEARCH_PACE } from "../data/aptitudes";

/** A line of thought: the problem a family of topics works on ("Killing them"). */
export interface Line {
  id: string;
  name: string;
  /** The question it answers, in the Order's words ("What puts a vampire down for good?"). */
  question: string;
  color: string;
}

/** The four scientist aptitudes a topic leans on. */
export const SKILLS = ["biology", "psychology", "physics", "humanities"] as const;
export type Skill = (typeof SKILLS)[number];

export interface Topic {
  id: string;
  title: string;
  line: string;
  /** The proposal: the problem the topic is trying to solve, before it's done. */
  problem: string;
  /** What it gives, plainly, once done. */
  benefit: string;
  /** What the workshops can make once it's done, one a line. */
  makes: string[];
  /** Staff-days of work at the middle (a scientist at 50). */
  points: number;
  skills: Partial<Record<Skill, number>>;
  /** Every one of these done first. */
  requires: string[];
  /** Material it needs at a base (a sample, a captive), as the game names it. */
  needs: string;
  /** What the scientists found: the lore, shown once done. */
  findings: string;
  /** The report's assessment, in the section's voice. */
  assessment: string;
  /** Notes for whoever changes the game to match (intent, doubts). */
  notes: string;
  /** The game's topic this began as, or null for a new one. */
  origin: string | null;
  x: number;
  y: number;
}

export interface Draft {
  version: 1;
  lines: Line[];
  topics: Topic[];
  /** The topic the story waits on (Agnes's lair): its path is totalled. */
  goal: string | null;
  /** Scientists assumed for days ("10 scientists: 41 days"). */
  scientists: number;
}

/** A scientist at the middle, a day: the game's research rate. */
export const POINTS_A_DAY = POINTS_PER_DAY * RESEARCH_PACE;

/** The lines proposed on 2026-12-19, each the problem it solves. */
const SEED_LINES: [Line, string][] = [
  [
    {
      id: "hunt",
      name: "The hunt for Agnes",
      question: "Who is she, and how do we end her?",
      color: "#e0675a",
    },
    "archives-1 archives-2 palaeography strain-* lineage-* history-* family-tree perfecti-strain root-strain antisense",
  ],
  [
    { id: "enemy", name: "Knowing the enemy", question: "What are they?", color: "#c9a14a" },
    "vampire-physiology vampire-physiology-2 biocontainment provirus forensic-pathology torpor-metabolism",
  ],
  [
    {
      id: "kill",
      name: "Killing them",
      question: "What puts a vampire down for good?",
      color: "#d9824a",
    },
    "haemolytic-chemistry metalloporphyrins pyrotechnics haem-chelation uv-weaponry pulsed-xenon led-arrays excimer",
  ],
  [
    {
      id: "alive",
      name: "Taking them alive",
      question: "How do we bring one home?",
      color: "#9a7fd0",
    },
    "vampire-sedation thrall-dependence tracking-tags",
  ],
  [
    {
      id: "stand",
      name: "Standing against them",
      question: "How do our people survive contact?",
      color: "#5aa0d8",
    },
    "composite-armour bite-weave stf boron-carbide pheromones domination-neurology spiritual-exercises discernment pastoral-theology field-medicine combat-surgery haematology tissue-regeneration",
  ],
  [
    {
      id: "see",
      name: "Seeing them",
      question: "How do we spot them before they strike?",
      color: "#5ac0a0",
    },
    "sensory-physiology thermoregulation image-intensification doppler persistent-isr",
  ],
  [
    {
      id: "find",
      name: "Finding them",
      question: "How does the section find where they are?",
      color: "#7ab05a",
    },
    "signal-analysis advanced-signals pattern-analysis cryptanalysis psychophysiology stable-isotopes genealogy fournier-register forensic-epidemiology feral-neuropathology trace-evidence",
  ],
];

const lineOf = (id: string): string => {
  for (const [line, ids] of SEED_LINES)
    for (const pat of ids.split(" "))
      if (pat.endsWith("*") ? id.startsWith(pat.slice(0, -1)) : pat === id) return line.id;
  return "";
};

/** The draft as the game stands: every research topic, in the proposed lines, laid out. */
export function seedDraft(): Draft {
  const research = PROJECTS.filter((p) => p.kind === "research");
  const makes: Record<string, string[]> = {};
  for (const p of PROJECTS)
    if (p.kind === "engineering") for (const r of p.requires) (makes[r] ??= []).push(p.name);
  const topics = research.map((p) => topicFrom(p, makes[p.id] ?? []));
  const draft: Draft = {
    version: 1,
    lines: SEED_LINES.map(([l]) => ({ ...l })),
    topics,
    goal: topics.some((t) => t.id === "root-strain") ? "root-strain" : null,
    scientists: 10,
  };
  layout(draft);
  return draft;
}

function topicFrom(p: ProjectDef, makes: string[]): Topic {
  const requires = [...p.requires];
  // "Any n of": drawn as plain requirements, the rule kept in the notes.
  if (p.requiresAny)
    for (const id of p.requiresAny.of) if (!requires.includes(id)) requires.push(id);
  return {
    id: p.id,
    title: p.name,
    line: lineOf(p.id),
    problem: p.proposal,
    benefit: p.outcome,
    makes,
    points: p.points,
    skills: { ...(p.skills ?? { biology: 1 }) } as Topic["skills"],
    requires,
    needs: p.needs ?? "",
    findings: p.findings,
    assessment: p.assessment ?? "",
    notes: p.requiresAny ? `Needs any ${p.requiresAny.n} of: ${p.requiresAny.of.join(", ")}.` : "",
    origin: p.id,
    x: 0,
    y: 0,
  };
}

export const CARD_W = 210;
export const CARD_H = 64;
const COL = 270;
const ROW = 82;
const LANE_GAP = 70;

/** Lays every topic out: a band per line, top to bottom, columns by how deep it sits in the tree. */
export function layout(d: Draft) {
  const depth = depths(d);
  let y = 0;
  const order = [...d.lines.map((l) => l.id), ""];
  for (const line of order) {
    const here = d.topics.filter(
      (t) => (d.lines.some((l) => l.id === t.line) ? t.line : "") === line,
    );
    if (!here.length) continue;
    const rows = new Map<number, number>();
    for (const t of here.sort((a, b) => a.title.localeCompare(b.title))) {
      const col = depth.get(t.id) ?? 0;
      const row = rows.get(col) ?? 0;
      rows.set(col, row + 1);
      t.x = col * COL;
      t.y = y + row * ROW;
    }
    y += Math.max(...rows.values()) * ROW + LANE_GAP;
  }
}

/** How deep each topic sits: the longest chain of requirements under it (0: needs nothing). */
export function depths(d: Draft): Map<string, number> {
  const by = new Map(d.topics.map((t) => [t.id, t]));
  const memo = new Map<string, number>();
  const visit = (id: string, path: Set<string>): number => {
    if (memo.has(id)) return memo.get(id)!;
    const t = by.get(id);
    if (!t || path.has(id)) return 0; // a cycle: problems() reports it
    path.add(id);
    const d = t.requires.reduce((m, r) => Math.max(m, by.has(r) ? visit(r, path) + 1 : 0), 0);
    path.delete(id);
    memo.set(id, d);
    return d;
  };
  for (const t of d.topics) visit(t.id, new Set());
  return memo;
}

/** Everything a topic needs done first, all the way down (itself not included). */
export function ancestors(d: Draft, id: string): Set<string> {
  const by = new Map(d.topics.map((t) => [t.id, t]));
  const out = new Set<string>();
  const stack = [...(by.get(id)?.requires ?? [])];
  while (stack.length) {
    const r = stack.pop()!;
    if (out.has(r) || !by.has(r)) continue;
    out.add(r);
    stack.push(...by.get(r)!.requires);
  }
  out.delete(id);
  return out;
}

/** Everything that waits on a topic, all the way up. */
export function descendants(d: Draft, id: string): Set<string> {
  const out = new Set<string>();
  const stack = [id];
  while (stack.length) {
    const cur = stack.pop()!;
    for (const t of d.topics)
      if (t.requires.includes(cur) && !out.has(t.id) && t.id !== id) {
        out.add(t.id);
        stack.push(t.id);
      }
  }
  return out;
}

/** The work to reach a topic: its own points and every one under it, once each. */
export function pathPoints(d: Draft, id: string): number {
  const by = new Map(d.topics.map((t) => [t.id, t]));
  let sum = by.get(id)?.points ?? 0;
  for (const a of ancestors(d, id)) sum += by.get(a)?.points ?? 0;
  return sum;
}

/** Days for points with the draft's scientists, all at the middle. */
export const daysFor = (d: Draft, points: number) =>
  points / (POINTS_A_DAY * Math.max(1, d.scientists));

/** What's wrong with the draft: requirements on nothing, cycles, empty titles, lost lines, twin ids. */
export function problems(d: Draft): { id: string; text: string }[] {
  const out: { id: string; text: string }[] = [];
  const ids = new Set<string>();
  for (const t of d.topics) {
    if (ids.has(t.id)) out.push({ id: t.id, text: `Two topics are called "${t.id}".` });
    ids.add(t.id);
  }
  for (const t of d.topics) {
    if (!t.title.trim()) out.push({ id: t.id, text: `${t.id} has no title.` });
    if (!d.lines.some((l) => l.id === t.line))
      out.push({ id: t.id, text: `${t.title || t.id} is in no line.` });
    for (const r of t.requires)
      if (!ids.has(r))
        out.push({ id: t.id, text: `${t.title} needs "${r}", which isn't in the draft.` });
    if (!(t.points > 0)) out.push({ id: t.id, text: `${t.title} has no points.` });
  }
  // A loop: a topic that its own requirements lead back to.
  for (const t of d.topics) {
    const seen = new Set<string>();
    const stack = [...t.requires];
    while (stack.length) {
      const r = stack.pop()!;
      if (r === t.id) {
        out.push({ id: t.id, text: `${t.title} needs itself (a loop).` });
        break;
      }
      if (seen.has(r)) continue;
      seen.add(r);
      stack.push(...(d.topics.find((x) => x.id === r)?.requires ?? []));
    }
  }
  return out;
}

/** A fresh id from a title: "Pulsed xenon II" → "pulsed-xenon-ii", unique in the draft. */
export function idFor(d: Draft, title: string, except?: string): string {
  const base =
    title
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "topic";
  let id = base;
  for (let i = 2; d.topics.some((t) => t.id === id && t.id !== except); i++) id = `${base}-${i}`;
  return id;
}

/** Renames a topic's id everywhere it's named. */
export function renameTopic(d: Draft, from: string, to: string) {
  for (const t of d.topics) {
    if (t.id === from) t.id = to;
    t.requires = t.requires.map((r) => (r === from ? to : r));
  }
  if (d.goal === from) d.goal = to;
}

/** How a topic differs from the game's: "new", "edited", or "" when it's as the game has it. */
export function changeOf(t: Topic, seed: Map<string, Topic>): "new" | "edited" | "" {
  if (!t.origin) return "new";
  const s = seed.get(t.origin);
  if (!s) return "new";
  const keys: (keyof Topic)[] = [
    "id",
    "title",
    "line",
    "problem",
    "benefit",
    "makes",
    "points",
    "skills",
    "requires",
    "needs",
    "findings",
    "assessment",
    "notes",
  ];
  return keys.some((k) => JSON.stringify(t[k]) !== JSON.stringify(s[k])) ? "edited" : "";
}

/** Is this a draft (an imported or saved file)? */
export function isDraft(x: unknown): x is Draft {
  const d = x as Draft;
  return (
    !!d &&
    d.version === 1 &&
    Array.isArray(d.lines) &&
    Array.isArray(d.topics) &&
    d.topics.every((t) => typeof t.id === "string" && Array.isArray(t.requires))
  );
}
