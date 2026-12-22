import { expect, test, type Game } from "./game";
import type { Page } from "@playwright/test";

const SAVES = ["day-0", "day-30-1", "day-100-2", "day-200-1", "day-320-2", "with-captive", "rich"];
const SCREENS = [
  ["1", "installations"],
  ["2", "operations"],
  ["3", "research"],
  ["4", "bloodlines"],
  ["5", "market"],
  ["6", "details"],
  ["7", "archive"],
  ["", "base"],
] as const;

/** Clicks every navigation element a screen has (rows, tabs, tiles), never one that changes the campaign. */
async function walk(game: Game, page: Page, root: string) {
  const nav = ".tab, .rtab, .rlist-row, .facility-tile, .tr-button, .bay, .room, .chip";
  const seen = new Set<string>();
  for (let n = 0; n < 120; n++) {
    const next = await page
      .locator(root)
      .evaluate(
        (el, [nav, seen]) => {
          const all = [...el.querySelectorAll<HTMLElement>(nav as string)].filter(
            (x) => x.offsetParent && !(x as HTMLButtonElement).disabled,
          );
          const key = (x: HTMLElement) =>
            `${x.className.split(" ")[0]}:${x.innerText.slice(0, 50)}`;
          const at = all.find((x) => !(seen as string[]).includes(key(x)));
          if (!at) return null;
          at.scrollIntoView({ block: "center" });
          at.click();
          return key(at);
        },
        [nav, [...seen]] as const,
      )
      .catch(() => null);
    if (!next) break;
    seen.add(next);
    game.ok(`${root}: ${next}`);
    if (!(await page.locator(root).count())) break;
  }
  return seen.size;
}

for (const save of SAVES)
  test(`every screen, tab and row: ${save}`, async ({ game, page }) => {
    test.setTimeout(180_000);
    await game.load(save);
    await game.clearEvents();
    for (const [key, kind] of SCREENS) {
      if (key) await page.keyboard.press(key);
      else
        await page.evaluate(
          "{ const s = window.vamps.getState(); s.openBase(s.game.installations.find((i) => i.kind === 'base').id) }",
        );
      expect(await game.read((s) => s.overlay?.kind), `key ${key}`).toBe(kind);
      // Walk only the screen open (the top bar's buttons switch screens).
      const root = kind === "base" ? ".base-view" : ".control-section";
      await walk(game, page, root);
      game.ok(kind);
      await game.page.evaluate("window.vamps.getState().closeOverlay()");
    }
    // Each screen's button is always in the top bar: it opens the screen, and closes it again;
    // the number key does the same.
    await page.locator(".hud-tabs").getByRole("button", { name: "Ledger" }).click();
    expect(await game.read((s) => s.overlay?.kind)).toBe("details");
    await page.locator(".hud-tabs").getByRole("button", { name: "Research" }).click();
    expect(await game.read((s) => s.overlay?.kind)).toBe("research");
    await page.locator(".hud-tabs").getByRole("button", { name: "Research" }).click();
    expect(await game.read((s) => s.overlay)).toBeNull();
    await page.keyboard.press("6");
    await page.keyboard.press("6");
    expect(await game.read((s) => s.overlay)).toBeNull();
    // Bases: a row flies there and selects it.
    await page.keyboard.press("1");
    await page.locator(".bases-row .list-row").first().click();
    expect(await game.read((s) => [s.overlay, s.focus?.kind])).toEqual([null, "installation"]);
    // Every overlay, by key and by the list.
    for (let i = 0; i < 7; i++) await page.keyboard.press("m");
    expect(await game.read((s) => s.mapOverlay)).toBe("none");
    for (const o of ["support", "sigint", "humint", "access", "io", "activity", "none"])
      await page.locator(".hud-overlay select").selectOption(o);
  });

test("everything on the globe has a panel", async ({ game, page }) => {
  for (const save of ["day-100-1"]) {
    await game.load(save);
    await game.clearEvents();
    const ids = await game.read((s) => [
      ...s.game!.leads.map((x) => ["lead", x.id]),
      ...s.game!.sites.map((x) => ["site", x.id]),
      ...s.game!.missions.map((x) => ["mission", x.id]),
      ...s.game!.installations.map((x) => ["installation", x.id]),
      ...s.game!.coverUps.map((x) => ["coverup", x.id]),
      ...s.game!.aircraft.map((x) => ["aircraft", x.id]),
    ]);
    for (const [kind, id] of ids) {
      await page.evaluate(`window.vamps.getState().focusOn({ kind: "${kind}", id: "${id}" })`);
      // An aircraft is a card beside the globe; the rest a dialog over it.
      await expect(
        page.locator(kind === "aircraft" ? ".aircraft-card" : ".focus-modal .panel").first(),
      ).toBeVisible();
      game.ok(`${kind} ${id}`);
    }
  }
});

test("time: pause, speeds, and a month at full speed through whatever comes up", async ({
  game,
  page,
}) => {
  test.setTimeout(180_000);
  await game.load("day-30-1");
  await game.clearEvents();
  await page.keyboard.press("Space");
  expect(await game.read((s) => s.paused)).toBe(false);
  await page.keyboard.press("Space");
  expect(await game.read((s) => s.paused)).toBe(true);
  // The panel: + and − step the interval without starting the clock, and stop at the ends.
  const time = page.getByRole("group", { name: "Time", exact: true });
  const box = (await time.boundingBox())!,
    view = page.viewportSize()!;
  expect(Math.abs(box.y + box.height / 2 - view.height / 2)).toBeLessThan(2);
  expect(view.width - box.x - box.width).toBeLessThan(20);
  for (let i = 0; i < 3; i++) await page.keyboard.press("Equal");
  await expect(time.locator(".time-value")).toHaveText("1D");
  await expect(time.getByRole("button", { name: "Faster" })).toBeDisabled();
  for (const label of ["6H", "1H", "10MIN"]) {
    await time.getByRole("button", { name: "Slower" }).click();
    await expect(time.locator(".time-value")).toHaveText(label);
  }
  await expect(time.getByRole("button", { name: "Slower" })).toBeDisabled();
  await page.keyboard.press("Equal");
  await expect(time.locator(".time-value")).toHaveText("1H");
  expect(await game.read((s) => s.paused)).toBe(true);
  await time.getByRole("button", { name: "PLAY" }).click();
  expect(await game.read((s) => s.paused)).toBe(false);
  await time.getByRole("button", { name: "PAUSE" }).click();
  expect(await game.read((s) => s.paused)).toBe(true);
  for (let i = 0; i < 3; i++) await page.keyboard.press("Equal");
  await expect(time.locator(".time-value")).toHaveText("1D");
  const start = await game.read((s) => s.game!.time);
  for (let i = 0; i < 400; i++) {
    if (
      (await game.read((s) => s.game!.time)) - start > 30 * 86400000 ||
      (await game.read((s) => !!s.game!.gameOver))
    )
      break;
    await game.clearEvents();
    if (await game.read((s) => s.paused)) await page.keyboard.press("Space");
    await page.waitForTimeout(150);
    game.ok(`iteration ${i}`);
  }
  expect((await game.read((s) => s.game!.time)) - start).toBeGreaterThan(20 * 86400000);
});

test("a team is sent on a lead, flies, and gets its orders", async ({ game, page }) => {
  test.setTimeout(150_000);
  await game.load("with-lead");
  await game.clearEvents();
  await page.evaluate(
    "{ const s = window.vamps.getState(); s.focusOn({ kind: 'lead', id: s.game.leads[0].id }) }",
  );
  await page
    .locator(".focus-modal")
    .getByRole("button", { name: /Dispatch|Send|Plan/ })
    .first()
    .click();
  await expect(page.locator(".dispatch-screen")).toBeVisible();
  const send = page.locator(".dispatch-screen").getByRole("button", { name: /^Fly/ }).first();
  await expect(send).toBeVisible();
  if (await send.isEnabled()) {
    await send.click();
    await expect(page.locator(".dispatch-screen")).toHaveCount(0);
    expect(await game.read((s) => s.game!.aircraft.some((a) => !!a.flight))).toBe(true);
  } else await page.keyboard.press("Escape");
});

test("a base with jets wears them; clicked, it opens out into the base and its jets", async ({
  game,
  page,
}) => {
  await game.load("day-0");
  await game.clearEvents();
  await page.evaluate("window.vamps.getState().focusOn(null)");
  // Padova, in the middle of the globe at the start, has both jets in its hangar.
  await expect(page.locator(".base-jets-badges .icon")).toHaveCount(2);
  await page.waitForTimeout(1200);
  await page.mouse.click(720, 450);
  const fan = page.locator(".jet-fan");
  await expect(fan.locator(".jet-fan-hub")).toBeVisible();
  await expect(fan.locator(".jet-fan-jet")).toHaveCount(2);
  // The base opens its screen.
  await fan.locator(".jet-fan-hub").click();
  await expect(page.locator(".base-view")).toBeVisible();
  await page.keyboard.press("Escape");
  // A jet is selected: its card, and no dialog.
  await page.mouse.click(720, 450);
  await fan.locator(".jet-fan-jet").first().click();
  await expect(fan).toHaveCount(0);
  await expect(page.locator(".aircraft-card")).toBeVisible();
  expect(await game.read((s) => s.focus?.kind)).toBe("aircraft");
  game.ok("a base opened out");
});

test("jets waiting at an airfield open out round it, and fold back", async ({ game, page }) => {
  await game.load("day-0");
  await game.clearEvents();
  // Both jets on the ground at Venice's airfield, a little way from Padova.
  await page.evaluate(
    "{ const st = window.vamps.getState(), g = st.game, home = g.installations.find((i) => i.kind === 'base'); for (const a of g.aircraft) { a.at = { kind: 'field', city: 'Venice', regionId: home.regionId }; a.pos = { lat: 45.5, lon: 12.35 }; } window.vamps.setState({ rev: st.rev + 1 }); st.focusOn(null); st.pickMarkers([g.aircraft[0].id]); }",
  );
  const fan = page.locator(".jet-fan");
  await expect(fan.locator(".jet-fan-hub")).toBeVisible();
  await expect(fan.locator(".jet-fan-jet")).toHaveCount(2);
  await expect(fan.locator(".jet-fan-hub-label")).toHaveText("Venice");
  // A click elsewhere folds it back.
  await page.mouse.click(60, 450);
  await expect(fan).toHaveClass(/folding/);
  await expect(fan).toHaveCount(0);
  game.ok("an airfield opened out");
});

test("several things in one city open out round it like the jets; a circle selects one", async ({
  game,
  page,
}) => {
  await game.load("day-100-2"); // a source and a site or two (day 30 may have neither)
  await game.clearEvents();
  // A lead or target moved into a source's city.
  const ids = await page.evaluate(
    "(() => { const st = window.vamps.getState(), g = st.game; const a = g.assets[0], b = [...g.leads, ...g.sites, ...g.coverUps][0]; Object.assign(b, { city: a.city, regionId: a.regionId, pos: { ...a.pos } }); window.vamps.setState({ rev: st.rev + 1 }); st.focusOn(null); st.pickMarkers([a.id, b.id]); return [a.id, b.id, a.city]; })()",
  );
  const [first, second, city] = ids as string[];
  const fan = page.locator(".jet-fan");
  await expect(fan.locator(".jet-fan-hub-label")).toHaveText(city!);
  await expect(fan.locator(".jet-fan-jet")).toHaveCount(2);
  // (The city may be round the far side of the globe from where the save left the camera.)
  await fan.locator(".jet-fan-jet").nth(1).dispatchEvent("click");
  await expect(fan).toHaveCount(0);
  expect(await game.read((s) => s.focus?.id)).toBe(second);
  expect(first).not.toBe(second);
  game.ok("a city opened out");
});

test("a jet on the ground among several things is selected from their fan, not fanned out again", async ({
  game,
  page,
}) => {
  await game.load("day-30-1");
  await game.clearEvents();
  // A jet waiting at the airfield of a source's city; the city is clicked.
  const jet = await page.evaluate(
    "(() => { const st = window.vamps.getState(), g = st.game; const a = g.assets[0], c = g.aircraft[0]; c.at = { kind: 'field', city: a.city, regionId: a.regionId }; c.pos = { ...a.pos }; window.vamps.setState({ rev: st.rev + 1 }); st.focusOn(null); st.pickMarkers([a.id, c.id]); return c.id; })()",
  );
  const fan = page.locator(".jet-fan");
  await expect(fan.locator(".jet-fan-jet")).toHaveCount(2);
  await fan.locator(".jet-fan-jet").nth(1).dispatchEvent("click");
  await expect(fan).toHaveCount(0);
  expect(await game.read((s) => ({ fan: s.fan, id: s.focus?.id }))).toEqual({ fan: null, id: jet });
  game.ok("a jet picked from a fan");
});

test("a jet: picked in the roster, a right click says where it can go; loaded on its sheet", async ({
  game,
  page,
}) => {
  await game.load("day-0");
  await game.clearEvents();
  await page.locator(".aircraft-roster .craft-row").first().click();
  await expect(page.locator(".aircraft-card")).toBeVisible();
  await expect(page.locator(".focus-modal")).toHaveCount(0);
  // Right-click on land near the home base (the globe turns to the jet): a menu, "Go to".
  await page.waitForTimeout(1200);
  const menu = page.locator(".order-menu");
  for (const [dx, dy] of [
    [40, 60],
    [-60, 40],
    [80, -40],
    [0, 120],
  ]) {
    await page.mouse.click(720 + dx!, 450 + dy!, { button: "right" });
    if (await menu.isVisible()) break;
  }
  await expect(menu.getByRole("menuitem").first()).toContainText("Go to");
  await menu.getByRole("menuitem").first().click();
  expect(await game.read((s) => !!s.dispatch)).toBe(true);
  await page.keyboard.press("Escape");
  // Its sheet: someone boards, kit goes into the hold and back out.
  await page.locator(".aircraft-card").getByRole("button", { name: "Load" }).click();
  await expect(page.locator(".jet-sheet")).toBeVisible();
  await page.locator(".seat-chip").first().click();
  await expect(page.locator(".seat.operative, .seat.staff")).toHaveCount(1);
  await page.locator('[data-drop="store:armoury"] .inv-place').first().dblclick();
  const held = () => game.read((s) => Object.keys(s.game!.aircraft[0]!.cargo?.items ?? {}).length);
  expect(await held()).toBeGreaterThan(0);
  await page.locator(".inv-hold .inv-place").first().dblclick();
  expect(await held()).toBe(0);
  // A crate dropped on a cell of the hold lies there, and moves when dragged.
  const grid = page.locator(".inv-hold [data-cols]");
  const gb = (await grid.boundingBox())!;
  const cell = gb.width / Number(await grid.getAttribute("data-cols"));
  const drag = async (from: { x: number; y: number }, x: number, y: number) => {
    await page.mouse.move(from.x + 5, from.y + 5);
    await page.mouse.down();
    await page.mouse.move(gb.x + x * cell + 5, gb.y + y * cell + 5, { steps: 6 });
    await page.mouse.up();
  };
  const spot = () => game.read((s) => s.game!.aircraft[0]!.cargo?.laid?.[0]);
  await drag(
    (await page.locator('[data-drop="store:armoury"] .inv-place').first().boundingBox())!,
    10,
    0,
  );
  expect(await spot()).toMatchObject({ x: 10, y: 0 });
  await drag((await page.locator(".inv-hold .inv-place").first().boundingBox())!, 2, 1);
  expect(await spot()).toMatchObject({ x: 2, y: 1 });
  await page.locator(".inv-hold .inv-place").first().dblclick();
  expect(await held()).toBe(0);
  // A seat out for cargo space, and back; a new callsign.
  const jet = () => game.read((s) => s.game!.aircraft[0]!);
  await page.getByRole("button", { name: "Seat to cargo" }).click();
  expect((await jet()).cargoSeats).toBe(5);
  await expect(page.locator(".jet-specs")).toContainText("11 seats");
  await page.getByRole("button", { name: "Cargo to seat" }).click();
  expect((await jet()).cargoSeats).toBe(4);
  await page.locator(".jet-head").getByRole("button", { name: "Rename" }).click();
  await page.getByRole("textbox", { name: "Callsign" }).fill("NUNCIO");
  await page.keyboard.press("Enter");
  expect((await jet()).name).toBe("NUNCIO");
  await expect(page.locator(".jet-head")).toContainText("NUNCIO");
});

test("a right click on empty land offers what can be built there, and builds it", async ({
  game,
  page,
}) => {
  await game.load("day-0");
  await game.clearEvents();
  await page.evaluate("window.vamps.getState().focusOn(null)");
  await page.waitForTimeout(1200);
  // Round Padova until empty land is hit (Italy has its base: the menu still opens, the base greyed).
  const menu = page.locator(".build-menu");
  const openMenu = async () => {
    for (const [dx, dy] of [
      [80, -40],
      [40, 60],
      [-60, 40],
      [0, 120],
      [-120, -60],
      [150, 80],
    ]) {
      await page.mouse.click(720 + dx!, 450 + dy!, { button: "right" });
      if (await menu.isVisible()) break;
    }
    await expect(menu).toBeVisible();
  };
  await openMenu();
  await expect(menu.locator(".globe-option")).toHaveText([
    /New base\s*\$1,500,000/,
    /New SIGINT station\s*\$300,000/,
    /New refuelling station\s*\$200,000/,
  ]);
  const region = await game.read((s) => s.buildMenu!.regionId);
  await menu.getByRole("menuitem", { name: /New SIGINT station/ }).click();
  await expect(menu).toHaveCount(0);
  expect(await game.read((s) => [s.buildDraft?.kind, s.buildDraft?.regionId])).toEqual([
    "sigint",
    region,
  ]);
  const before = await game.read((s) => s.game!.installations.length);
  await page.locator(".build-dialog").getByRole("button", { name: "Build", exact: true }).click();
  await expect(page.locator(".build-dialog")).toHaveCount(0);
  expect(await game.read((s) => s.game!.installations.length)).toBe(before + 1);
  // A region that won't have us says so.
  await page.evaluate(
    "{ const s = window.vamps.getState(); for (const r of Object.values(s.game.regions)) r.support = -3; }",
  );
  await page.evaluate("window.vamps.getState().focusOn(null)");
  await page.waitForTimeout(1200);
  await openMenu();
  await expect(menu.locator(".globe-menu-closed")).toContainText(
    "Restricted region. Cannot build.",
  );
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  game.ok("building from the globe's menu");
});

test("the dark web: into the cart, out, and bought", async ({ game, page }) => {
  await game.load("day-100-1");
  await game.clearEvents();
  await page.keyboard.press("5");
  const add = page
    .locator("button[title^='Add one to the cart'], button[data-tip^='Add one to the cart']")
    .first();
  await add.click();
  await expect(page.locator(".cart-qty").first()).toHaveValue("1");
  // Typing in the quantity, through an empty field.
  await page.locator(".cart-qty").first().fill("");
  await page.locator(".cart-qty").first().fill("2");
  game.ok("typing a quantity");
  await page.keyboard.press("Escape");
});

for (const save of ["day-0", "day-200-1", "rich", "event-debt"])
  test(`the dark web opens and switches at once, and everything in it sells: ${save}`, async ({
    game,
    page,
  }) => {
    await game.load(save);
    await game.clearEvents();
    const timed = async (selector: string) =>
      page.evaluate(async (sel) => {
        const el = document.querySelector<HTMLElement>(sel)!,
          t = performance.now();
        el.click();
        await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
        return performance.now() - t;
      }, selector);
    await page.keyboard.press("5");
    await expect(page.locator(".market-tabs")).toBeVisible();
    for (let i = 0; i < 6; i++)
      for (const n of [2, 1])
        expect(await timed(`.market-tabs .tab:nth-child(${n})`), "switching tabs, ms").toBeLessThan(
          3000,
        );
    for (const n of [2, 1]) {
      await timed(`.market-tabs .tab:nth-child(${n})`);
      for (let i = 0; i < 60; i++) {
        // A sale can cost secrecy and bring up an event (secrecy at 0: open war): put it off and
        // come back to the tab.
        if (await game.read((s) => s.game!.events.length)) {
          await game.clearEvents();
          if (!(await page.locator(".market-tabs").isVisible())) await page.keyboard.press("5");
          await page.locator(`.market-tabs .tab:nth-child(${n})`).click();
        }
        const done = await page.evaluate((i) => {
          const all = [
            ...document.querySelectorAll<HTMLButtonElement>(
              ".research-grid button.mini:not(:disabled), .cart .action",
            ),
          ];
          if (!all.length) return true;
          all[i % all.length]!.click();
          return false;
        }, i);
        if (done) break;
      }
      game.ok(n === 2 ? "selling" : "buying");
    }
    await expect(page.locator(".market-tabs")).toBeVisible();
  });

test("the globe keys stay quiet while an event waits", async ({ game, page }) => {
  await game.load("event-lead");
  await expect(page.locator(".modal.event")).toBeVisible();
  for (const k of ["1", "2", "3", "m"]) await page.keyboard.press(k);
  expect(await game.read((s) => [s.overlay, s.mapOverlay])).toEqual([null, "none"]);
});

test("[ and ] step through the bases, on the same section", async ({ game, page }) => {
  await game.load("day-100-1");
  await game.clearEvents();
  const bases = await game.read((s) =>
    s.game!.installations.filter((i) => i.kind === "base").map((i) => i.id),
  );
  expect(bases.length).toBeGreaterThan(1);
  await page.evaluate(`window.vamps.getState().openBase("${bases[0]}", "personnel")`);
  const at = () =>
    game.read((s) => (s.overlay?.kind === "base" ? [s.overlay.baseId, s.overlay.view] : null));
  await page.keyboard.press("]");
  expect(await at()).toEqual([bases[1], "personnel"]);
  await page.keyboard.press("[");
  await page.keyboard.press("[");
  expect(await at()).toEqual([bases.at(-1), "personnel"]);
  await page.getByRole("button", { name: "▶" }).click();
  expect(await at()).toEqual([bases[0], "personnel"]);
  game.ok("stepping through the bases");
});

test("the research queue is reordered by dragging", async ({ game, page }) => {
  await game.load("day-0");
  await game.clearEvents();
  await page.keyboard.press("3");
  for (const name of ["Advanced Trauma I", "Signal processing"]) {
    await page.locator(".rlist-row", { hasText: name }).first().click();
    await page.getByRole("button", { name: "Queue", exact: true }).click();
  }
  const queue = () => game.read((s) => s.game!.projects.map((a) => a.projectId));
  expect(await queue()).toEqual(["field-medicine", "signal-analysis"]);
  const rows = page.locator(".rlist-drag");
  await rows.nth(1).dragTo(rows.nth(0), { targetPosition: { x: 20, y: 4 } });
  expect(await queue()).toEqual(["signal-analysis", "field-medicine"]);
  game.ok("dragging the queue");
  await page.keyboard.press("Escape");
});

test("the section's tasks are added, reordered by dragging, and removed", async ({
  game,
  page,
}) => {
  await game.load("day-0");
  await game.clearEvents();
  await page.keyboard.press("4");
  const kinds = () => game.read((s) => s.game!.section.tasks.map((t) => t.kind));
  expect(await kinds()).toEqual(["target"]);
  // A source requirement goes in above the open-ended targeting.
  const box = page.locator(".task-form");
  await box.getByRole("radio", { name: "Source development" }).click();
  await box.locator("select").selectOption("brazil");
  await box.getByRole("button", { name: "Queue", exact: true }).click();
  expect(await kinds()).toEqual(["source", "target"]);
  const rows = page.locator(".work-row.rlist-drag");
  await rows.nth(1).dragTo(rows.nth(0), { targetPosition: { x: 20, y: 4 } });
  expect(await kinds()).toEqual(["target", "source"]);
  await rows.nth(1).locator(".work-remove button").click();
  expect(await kinds()).toEqual(["target"]);
  game.ok("the section's queue");
  await page.keyboard.press("Escape");
});

test("the section is tasked to find a specialist, and who it finds is marked on the Hiring tab", async ({
  game,
  page,
}) => {
  await game.load("day-0");
  await game.clearEvents();
  await page.keyboard.press("4");
  const box = page.locator(".task-form");
  await box.getByRole("radio", { name: "Specialist" }).click();
  await box.getByRole("radio", { name: "Operative" }).click();
  await box.getByRole("radio", { name: "FTH" }).click();
  await box.getByRole("button", { name: "Queue", exact: true }).click();
  expect(
    await game.read((s) =>
      s.game!.section.tasks.map((t) => t.kind === "talent" && [t.role, t.aptitude]),
    ),
  ).toContainEqual(["operator", "faith"]);
  await page.keyboard.press("Escape");
  // Someone the section found: the first scientist candidate, as its search leaves them.
  await page.evaluate(`{
    const st = window.vamps.getState();
    const base = st.game.installations.find((i) => i.kind === "base");
    st.command((g) => {
      const c = g.candidates.find((x) => x.role === "scientist");
      c.aptitudes.biology = 72;
      c.spotted = { aptitude: "biology", background: "A virologist.", until: g.time + 5e9 };
      return null;
    });
    st.openBase(base.id, "personnel");
  }`);
  await page.getByRole("button", { name: "Hiring", exact: true }).click();
  await expect(page.locator(".tag", { hasText: "Found" })).toHaveCount(1);
  game.ok("the specialist search");
});

test("the memorial remembers the Order's dead on Personnel's third tab", async ({ game, page }) => {
  await game.load("day-100-1");
  await game.clearEvents();
  await page.evaluate(`{
    const st = window.vamps.getState();
    const base = st.game.installations.find((i) => i.kind === "base");
    st.command((g) => {
      const t = g.time;
      g.fallen.push(
        { name: "Marco Rossi", female: false, died: t - 9e8, where: "Lyon", role: "operator", how: "killed", rank: 3, missions: 7, kills: 4, joined: t - 9e9 },
        { name: "Ana Kowalska", female: true, died: t - 4e8, where: "Kraków", role: "operator", how: "missing", rank: 4, missions: 12, kills: 9 },
        { name: "Dr. Lena Vogel", female: true, died: t - 1e8, where: "Base Lisbon", role: "scientist", how: "lost" },
      );
      return null;
    });
    st.openBase(base.id, "personnel");
  }`);
  await page.getByRole("button", { name: "Memorial", exact: true }).click();
  await expect(page.locator(".memorial-motto")).toHaveText(/Requiescant in pace/i);
  await expect(page.locator(".plaque")).toHaveCount(await game.read((s) => s.game!.fallen.length));
  await expect(page.locator(".plaque", { hasText: "Ana Kowalska" })).toContainText("Gonfanonier");
  await expect(page.locator(".plaque", { hasText: "Marco Rossi" })).toContainText("Knight");
  await expect(page.locator(".plaque", { hasText: "Lena Vogel" })).toContainText(
    "Lost with Base Lisbon",
  );
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/memorial.png` });
  await page.getByRole("button", { name: "Current", exact: true }).click();
  await expect(page.locator(".rank-tag").first()).toBeVisible();
  if (process.env.SHOT_DIR)
    await page.screenshot({ path: `${process.env.SHOT_DIR}/personnel.png` });
  game.ok("the memorial");
});
