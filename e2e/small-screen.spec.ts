// The smallest screen we promise (ui.md): a 1080p laptop at 150% scaling in a browser window,
// 1280 × 650 for the page. Every screen must fit: nothing off it or cut by its box, no controls on
// top of each other, no label cut short without its whole text in a tooltip (layout.ts).
import { expect, skirmish, test, type Game } from "./game";
import { layoutProblems } from "./layout";

test.use({ viewport: { width: 1280, height: 650 } });

/** Notes what doesn't fit on the screen as it stands, and goes on (the test fails at the end). */
async function fits(game: Game, where: string) {
  await game.page.mouse.move(1, 1);
  await game.page.waitForTimeout(150);
  const problems = await game.page.evaluate(layoutProblems);
  expect
    .soft(
      problems.map((p) => `${p.kind}: ${p.what}`),
      where,
    )
    .toEqual([]);
}

const BASE_VIEWS = [
  "overview",
  "personnel",
  "hiring",
  "hangars",
  "workshops",
  "containment",
  "stores",
  "armoury",
  "construction",
] as const;

for (const save of ["day-0", "day-100-1", "rich"])
  test(`the menu, the globe and every screen fit a small screen: ${save}`, async ({
    game,
    page,
  }) => {
    test.setTimeout(150_000);
    await game.open(save);
    for (const tab of ["New", "Load", "Skirmish", "Settings"]) {
      const t = page.getByRole("tab", { name: tab });
      if (!(await t.count())) continue;
      await t.click();
      await fits(game, `main menu: ${tab}`);
    }
    await game.loadAutosave();
    await expect(page.locator(".geoscape")).toBeVisible();
    await game.clearEvents();
    await fits(game, "the globe");
    const ids = await game.read((s) => ({
      bases: s.game!.installations.filter((i) => i.kind === "base").map((i) => i.id),
      craft: s.game!.aircraft.map((a) => a.id),
    }));
    await page.evaluate(
      (id) => (window as never as Vamps).vamps.getState().focusOn({ kind: "installation", id }),
      ids.bases[0]!,
    );
    await fits(game, "a base picked on the globe");
    if (ids.craft[0]) {
      await page.evaluate(
        (id) => (window as never as Vamps).vamps.getState().focusOn({ kind: "aircraft", id }),
        ids.craft[0],
      );
      await fits(game, "an aircraft picked");
    }
    await page.evaluate(() => (window as never as Vamps).vamps.getState().focusOn(null));
    for (const key of ["1", "2", "3", "4", "5", "6"]) {
      await page.keyboard.press(key);
      const kind = await game.read((s) => s.overlay?.kind);
      await fits(game, `screen ${kind}`);
      if (kind === "bloodlines")
        for (const tab of ["sources", "houses"] as const) {
          await page.evaluate(
            (tab) => (window as never as Vamps).vamps.getState().openBloodlines(tab),
            tab,
          );
          await fits(game, `intelligence: ${tab}`);
        }
      if (kind === "market") {
        await page.evaluate(() => (window as never as Vamps).vamps.getState().setMarketTab("sell"));
        await fits(game, "dark web: sell");
      }
      await page.evaluate(() => (window as never as Vamps).vamps.getState().closeOverlay());
    }
    for (const view of BASE_VIEWS) {
      await page.evaluate(
        ([id, view]) => (window as never as Vamps).vamps.getState().openBase(id, view),
        [ids.bases[0]!, view] as const,
      );
      await fits(game, `base: ${view}`);
    }
    await page.evaluate(() => (window as never as Vamps).vamps.getState().closeOverlay());
    await page.keyboard.press("Escape");
    await fits(game, "the pause menu");
  });

const EVENTS = [
  "event-arrival",
  "event-battle",
  "event-construction",
  "event-coverup",
  "event-coverup-result",
  "event-debrief",
  "event-debt",
  "event-defence",
  "event-evicted",
  "event-haul",
  "event-info",
  "event-lead",
  "event-monthly",
  "event-research",
  "event-sigil",
  "event-site",
  "event-story",
  "event-vampire",
];

for (const save of EVENTS)
  test(`the event fits a small screen: ${save}`, async ({ game, page }) => {
    await game.load(save);
    await expect(page.locator(".modal.event").first()).toBeVisible();
    await fits(game, save);
  });

test("the battle and its inventory fit a small screen", async ({ game, page, browserName }) => {
  test.skip(browserName !== "chromium", "battles run in Chromium only");
  await skirmish(game, page, ["Town", "Tactical"]);
  await fits(game, "the battle");
  await page.keyboard.press("i");
  await expect(page.locator(".inventory").first()).toBeVisible();
  await fits(game, "the battle's inventory");
});

type Vamps = import("./game").Vamps;
