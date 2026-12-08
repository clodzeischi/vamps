// What a player can't reach or read on the screen as it stands: the page scrolling, things off
// the screen or cut by their box, controls on top of each other, labels cut short. Runs in the
// page (a plain function, no imports), so the screenshot scripts can use it too.

export interface LayoutProblem {
  kind: "page scrolls" | "off screen" | "clipped" | "covered" | "label cut";
  what: string;
}

/** Runs in the browser. Pass to page.evaluate. */
export function layoutProblems(): LayoutProblem[] {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const out: LayoutProblem[] = [];
  const name = (el: Element) => {
    const h = el as HTMLElement;
    const cls = typeof h.className === "string" ? h.className.trim().split(/\s+/)[0] : "";
    const text = (h.innerText || h.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ");
    return `${el.tagName.toLowerCase()}${cls ? "." + cls : ""} "${text.slice(0, 40)}"`;
  };
  const shown = (el: Element) => {
    const h = el as HTMLElement;
    if (!h.getClientRects().length) return false;
    const r = h.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    if (h.closest(".tooltip, .toast, .toasts, [aria-hidden='true']")) return false;
    const st = getComputedStyle(h);
    return st.visibility !== "hidden" && Number(st.opacity) > 0.05;
  };
  const SLACK = 1;

  const doc = document.documentElement;
  if (doc.scrollWidth > W + SLACK || doc.scrollHeight > H + SLACK)
    out.push({ kind: "page scrolls", what: `${doc.scrollWidth} × ${doc.scrollHeight}` });

  const CONTROLS = "button, a[href], input, select, textarea, [role='tab']";
  const THINGS = `${CONTROLS}, h1, h2, h3, h4, .panel-title, .section-title`;
  const things = [...document.querySelectorAll<HTMLElement>(THINGS)].filter(shown);

  for (const el of things) {
    const r = el.getBoundingClientRect();
    let reachable = false;
    let clipped: Element | null = null;
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      const st = getComputedStyle(a);
      const ox = st.overflowX;
      const oy = st.overflowY;
      if (ox === "visible" && oy === "visible") continue;
      const scrolls = /auto|scroll/.test(ox + oy);
      const ar = a.getBoundingClientRect();
      const outside =
        r.left < ar.left - SLACK ||
        r.right > ar.right + SLACK ||
        r.top < ar.top - SLACK ||
        r.bottom > ar.bottom + SLACK;
      if (scrolls) {
        reachable = true;
        break;
      }
      if (outside) {
        clipped = a;
        break;
      }
    }
    if (clipped) out.push({ kind: "clipped", what: `${name(el)} by ${name(clipped)}` });
    else if (
      !reachable &&
      (r.left < -SLACK || r.top < -SLACK || r.right > W + SLACK || r.bottom > H + SLACK)
    )
      out.push({ kind: "off screen", what: name(el) });
  }

  /** Inside another scrolling box, which brings it into view. */
  const scrollsWithin = (el: Element) => {
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement)
      if (/auto|scroll/.test(getComputedStyle(a).overflowX + getComputedStyle(a).overflowY))
        return true;
    return false;
  };
  // A scrolling box must itself be on the screen, or what's in it can't be reached.
  for (const a of document.querySelectorAll<HTMLElement>("*")) {
    const st = getComputedStyle(a);
    if (!/auto|scroll/.test(st.overflowX + st.overflowY) || !shown(a)) continue;
    if (a === document.scrollingElement || scrollsWithin(a)) continue;
    const r = a.getBoundingClientRect();
    if (r.right > W + SLACK || r.bottom > H + SLACK || r.left < -SLACK || r.top < -SLACK)
      out.push({ kind: "off screen", what: `scroller ${name(a)}` });
  }

  // Controls on top of each other: what sits over a control's middle is another control.
  const controls = things.filter((el) => el.matches(CONTROLS));
  for (const el of controls) {
    const r = el.getBoundingClientRect();
    const x = Math.min(W - 1, Math.max(0, r.left + r.width / 2));
    const y = Math.min(H - 1, Math.max(0, r.top + r.height / 2));
    if (x < r.left || y < r.top) continue;
    const hit = document.elementFromPoint(x, y);
    if (!hit || el.contains(hit) || hit.contains(el)) continue;
    const over = hit.closest(CONTROLS);
    if (!over || over === el || over.contains(el) || el.contains(over)) continue;
    // Behind a dialog or screen laid over it (a positioned layer that doesn't hold it): not a fault.
    let behind = false;
    for (let x: Element | null = hit; x && !x.contains(el); x = x.parentElement) {
      const st = getComputedStyle(x);
      if (/fixed|absolute/.test(st.position) || st.zIndex !== "auto") behind = true;
    }
    if (!behind) out.push({ kind: "covered", what: `${name(el)} under ${name(over)}` });
  }

  // A control's label cut short, or any text cut by a box with no ellipsis.
  for (const el of document.querySelectorAll<HTMLElement>("body *")) {
    if (!shown(el) || el.children.length > 3) continue;
    const st = getComputedStyle(el);
    if (st.overflowX === "visible" || /auto|scroll/.test(st.overflowX)) continue;
    if (el.scrollWidth <= el.clientWidth + SLACK) continue;
    if (!(el.innerText || "").trim()) continue;
    // Cut on purpose: an ellipsis, with the whole text in a tooltip (its own or its control's).
    const tipped = el.closest("[data-tip], [title]");
    if (st.textOverflow === "ellipsis" && (tipped || !el.closest(CONTROLS))) continue;
    out.push({ kind: "label cut", what: name(el) });
  }

  const seen = new Set<string>();
  return out.filter((p) => {
    const k = `${p.kind}|${p.what}`;
    return !seen.has(k) && !!seen.add(k);
  });
}
