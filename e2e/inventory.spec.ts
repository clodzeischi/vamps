import { expect, skirmish, test } from "./game";

test.describe.configure({ timeout: 240_000 });

test("the inventory: dragging things about, and letting go outside", async ({ game, page }) => {
  await skirmish(game, page, ["Town", "Heavy tactical"]);
  await page.keyboard.press("i");
  const win = page.locator(".inv-window");
  await expect(win).toBeVisible();
  const state = () =>
    page.evaluate(() => {
      const b = (
        window as unknown as {
          __skirmish: {
            b: {
              units: {
                name: string;
                tu: number;
                gear: {
                  weapon?: string;
                  stowed: { item: string; in: string; x: number; y: number }[];
                };
              }[];
              floor: unknown[];
            };
          };
        }
      ).__skirmish.b;
      const u = b.units.find(
        (x) => x.name === document.querySelector(".inv-head span")!.textContent,
      )!;
      return JSON.parse(
        JSON.stringify({
          tu: u.tu,
          weapon: u.gear.weapon ?? null,
          stowed: u.gear.stowed,
          floor: b.floor.length,
        }),
      );
    });
  const centre = async (sel: string) => {
    const r = (await page.locator(sel).first().boundingBox())!;
    return [r.x + r.width / 2, r.y + r.height / 2] as const;
  };
  const drag = async (from: string, to: readonly [number, number]) => {
    const [x, y] = await centre(from);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(...to, { steps: 8 });
  };
  const start = await state();
  // A plain click moves nothing and costs nothing.
  await page.mouse.click(...(await centre("[data-drop=pocket0] .inv-item")));
  expect(await state()).toEqual(start);
  // Pocket to ground: the pocket's cost and the ground's, as the item says on the way.
  await drag("[data-drop=pocket0] .inv-item", await centre("[data-drop=floor]"));
  await expect(page.locator(".inv-cursor-note")).toHaveText("9 TU");
  await page.mouse.up();
  let now = await state();
  expect([now.tu, now.floor, now.stowed.length]).toEqual([
    start.tu - 9,
    start.floor + 1,
    start.stowed.length - 1,
  ]);
  // And back, into the pack's far corner.
  const pack = (await page.locator("[data-drop=pack]").boundingBox())!;
  await drag("[data-drop=floor] .inv-item", [pack.x + pack.width - 10, pack.y + pack.height - 30]);
  await page.mouse.up();
  now = await state();
  expect(now.floor).toBe(start.floor);
  // Against the pack's right edge (where it lands depends on how wide it is).
  const there = now.stowed.at(-1);
  expect(there.in).toBe("pack");
  expect(there.x).toBeGreaterThanOrEqual(2);
  // Let go outside the window, or Esc: nothing moves, and the window stays.
  await drag("[data-drop=pack] .inv-item", [20, 450]);
  await page.mouse.up();
  await expect(win).toBeVisible();
  await drag("[data-drop=weapon] .inv-item", await centre("[data-drop=floor]"));
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(win).toBeVisible();
  expect(await state()).toEqual(now);
  // Armour stays on.
  await drag("[data-drop=armour] .inv-item", await centre("[data-drop=floor]"));
  await expect(page.locator(".inv-cursor")).toHaveCount(0);
  await page.mouse.up();
  // Equal margins.
  const m = await page.evaluate(() => {
    const w = document.querySelector(".inv-window")!.getBoundingClientRect(),
      k = [...document.querySelectorAll(".inv-sheet, .inv-col, .inv-bottom, .inv-menu")].map((e) =>
        e.getBoundingClientRect(),
      );
    return {
      left: Math.min(...k.map((r) => r.left)) - w.left,
      right: w.right - Math.max(...k.map((r) => r.right)),
    };
  });
  expect(Math.abs(m.left - m.right)).toBeLessThanOrEqual(2);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  // A press on the dark outside closes it.
  await page.mouse.click(20, 450);
  await expect(win).toHaveCount(0);
});

test("an operative's kit, by a right click in Personnel: from the stock to the pack and back", async ({
  game,
  page,
}) => {
  await game.load("rich");
  await game.clearEvents();
  await page.evaluate(
    "{ const s = window.vamps.getState(); s.openBase(s.game.installations.find((i) => i.kind === 'base').id) }",
  );
  await page.evaluate(
    "{ const s = window.vamps.getState(), g = s.game, a = g.agents.find((x) => x.baseId === s.overlay.baseId && !g.coverUps.some((c) => c.agentIds.includes(x.id)) && !g.missions.some((m) => m.agentIds.includes(x.id)) && !g.aircraft.some((c) => c.aboard.includes(x.id) && (c.flight || c.at?.id !== c.baseId))); a.gear = { stowed: [] }; window.__kitName = a.name; s.openBase(a.baseId, 'personnel'); window.vamps.setState({ rev: s.rev + 1 }) }",
  );
  const name = (await page.evaluate("window.__kitName")) as string;
  await page.locator(".table.people .tr", { hasText: name }).first().click({ button: "right" });
  await expect(page.locator(".inv-window .inventory")).toBeVisible();
  const carried = () =>
    page.evaluate(
      "(() => { const s = window.vamps.getState(); return s.game.agents.find((x) => x.id === s.kit).gear.stowed.length })()",
    );
  const stock = (await page
      .locator('[data-drop="store:armoury"] .inv-item:not(.off)')
      .first()
      .boundingBox())!,
    pack = (await page.locator("[data-drop=pack]").boundingBox())!;
  await page.mouse.move(stock.x + 8, stock.y + 8);
  await page.mouse.down();
  await page.mouse.move(pack.x + 68, pack.y + 85, { steps: 8 });
  await page.mouse.up();
  expect(await carried()).toBe(1);
  const item = (await page.locator("[data-drop=pack] .inv-item").boundingBox())!,
    armoury = (await page.locator('[data-drop="store:armoury"]').boundingBox())!;
  await page.mouse.move(item.x + 10, item.y + 10);
  await page.mouse.down();
  await page.mouse.move(armoury.x + 40, armoury.y + 40, { steps: 8 });
  await page.mouse.up();
  expect(await carried()).toBe(0);
  // One loadout: what they carry sets their profile, shown over it.
  await expect(page.locator(".loadout-profile .profile-bar")).toBeVisible();
  if (process.env.SHOT2) await page.screenshot({ path: process.env.SHOT2 });
  // ▶ steps to the next operative at the base; Esc closes the window, and the base stays open.
  const first = await page.evaluate("window.vamps.getState().kit");
  await page.getByRole("button", { name: "Next operative" }).click();
  expect(await page.evaluate("window.vamps.getState().kit")).not.toBe(first);
  await page.keyboard.press("Escape");
  await expect(page.locator(".inv-window")).toHaveCount(0);
  await expect(page.locator(".base-view")).toBeVisible();
});

test("an operative's kit: Tactical and Low-vis kit from the stock; the hold put in order", async ({
  game,
  page,
}) => {
  await game.load("rich");
  await game.clearEvents();
  await page.evaluate(
    "{ const s = window.vamps.getState(), g = s.game, jet = g.aircraft.find((c) => !c.flight && c.at?.kind === 'base' && c.at.id === c.baseId), a = g.agents.find((x) => x.baseId === jet.baseId && !g.coverUps.some((c) => c.agentIds.includes(x.id)) && !g.missions.some((m) => m.agentIds.includes(x.id)) && !g.aircraft.some((c) => c.aboard.includes(x.id))); a.gear = { stowed: [] }; jet.aboard.push(a.id); jet.cargo = { captives: [], items: { 'thermal-sight': 2, 'tactical-vest': 1 }, laid: [{ item: 'thermal-sight', x: 6, y: 2 }, { item: 'thermal-sight', x: 12, y: 0 }, { item: 'tactical-vest', x: 9, y: 0 }] }; for (const b of g.installations) if (b.armoury) { delete b.armoury['tactical-vest']; delete b.armoury['heavy-plate']; delete b.armoury['thermal-sight']; } window.__kitId = a.id; window.__jetId = jet.id; window.vamps.setState({ rev: s.rev + 1 }); s.openKit(a.id) }",
  );
  const inv = page.locator(".inv-window .inventory");
  await expect(inv).toBeVisible();
  const worn = () =>
    page.evaluate(
      "(() => { const g = window.vamps.getState().game, a = g.agents.find((x) => x.id === window.__kitId); return [a.gear.weapon ?? null, a.gear.armour ?? null, a.gear.head ?? null] })()",
    ) as Promise<(string | null)[]>;
  // The buttons stay put when clicked (ui.md).
  const tacticalBtn = inv.getByRole("button", { name: "Tactical kit" });
  // Once the window has finished opening.
  await page.evaluate(
    "Promise.all(document.querySelector('.inv-backdrop').getAnimations({ subtree: true }).map((a) => a.finished))",
  );
  const before = await tacticalBtn.boundingBox();
  // Tactical kit from the jet's hold, though the armoury has none.
  await tacticalBtn.click();
  const tactical = await worn();
  expect(tactical[0]).not.toBeNull();
  expect(tactical.slice(1)).toEqual(["tactical-vest", "thermal-sight"]);
  expect(await tacticalBtn.boundingBox()).toEqual(before);
  await inv.getByRole("button", { name: "Low-vis kit" }).click();
  const lowVis = await worn();
  expect(lowVis[0]).not.toBeNull();
  expect(lowVis[1]).not.toBe("tactical-vest");
  expect(lowVis[2]).not.toBe("thermal-sight"); // a thermal sight is tactical kit
  expect(await tacticalBtn.boundingBox()).toEqual(before);
  // The hold's two thermal sights, packed from the left.
  const hold = inv.locator(".inv-hold");
  await hold.getByRole("button", { name: "Optimize" }).click();
  const spots = await page.evaluate(
    "(() => window.vamps.getState().game.aircraft.find((c) => c.id === window.__jetId).cargo.laid.map((l) => l.x + ',' + l.y).sort())()",
  );
  // Packed from the left: nothing beyond the first few columns.
  expect((spots as string[]).every((p) => Number(p.split(",")[0]) < 6)).toBe(true);
  game.ok("quick kits and the hold in order");
});

test("tissue samples show: in a base's storage, and dragged aboard a jet into its cold box", async ({
  game,
  page,
}) => {
  // Tall enough that the hold and the armoury below it are both on screen.
  await page.setViewportSize({ width: 1440, height: 1300 });
  await game.load("rich");
  await game.clearEvents();
  // A jet at home, and an elder's sample in its base's armoury.
  await page.evaluate(
    "{ const s = window.vamps.getState(), g = s.game, c = g.aircraft.find((a) => !a.flight && a.at?.id === a.baseId) ?? g.aircraft.find((a) => !a.flight); const b = g.installations.find((i) => i.id === c.baseId); b.armoury['sample-elder-huaca'] = 1; window.__jet = c.id; window.__base = b.id; window.vamps.setState({ rev: s.rev + 1 }); s.openBase(b.id, 'stores') }",
  );
  await expect(page.locator(".stock-grid .inv-item", { hasText: "HUA E" })).toBeVisible();
  await page.evaluate(
    "{ const s = window.vamps.getState(); s.openBase(window.__base, 'hangars', window.__jet) }",
  );
  const cold = page.locator(".jet-cold-box");
  await expect(cold).toBeVisible();
  const inArmoury = page.locator('[data-drop="store:armoury"] .inv-item', { hasText: "HUA E" });
  await inArmoury.scrollIntoViewIfNeeded();
  const sample = (await inArmoury.boundingBox())!,
    box = (await cold.locator(".inv-grid").boundingBox())!;
  await page.mouse.move(sample.x + 8, sample.y + 8);
  await page.mouse.down();
  await page.mouse.move(box.x + 60, box.y + 15, { steps: 8 });
  await page.mouse.up();
  await expect(cold.locator(".inv-item", { hasText: "HUA E" })).toBeVisible();
  expect(
    await page.evaluate(
      "window.vamps.getState().game.aircraft.find((a) => a.id === window.__jet).cargo.items['sample-elder-huaca']",
    ),
  ).toBe(1);
  game.ok("loading a sample");
});
