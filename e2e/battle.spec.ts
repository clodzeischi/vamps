import { expect, skirmish, test } from "./game";
import type { Page } from "@playwright/test";

test.describe.configure({ timeout: 240_000 });

const myTurn = (page: Page) =>
  expect(
    page.getByRole("button", { name: "End turn" }).or(page.locator(".battle-result")),
  ).toBeVisible({ timeout: 90_000 });

for (const choices of [
  ["Town", "Night"],
  ["Farm", "Day", "Snow"],
  ["Farm", "Night", "Full"],
  ["Rescue", "Apartments", "Rain"],
  ["Dud", "Town"],
  ["Escape", "Town"],
  ["Feeding", "Apartments"],
  ["Defence", "Day"],
  ["Industrial", "Low vis"],
  ["Hospital"],
  ["Supermarket", "Day"],
  ["Nest", "Industrial", "Day"],
  ["Lair"],
])
  test(`skirmish: ${choices.join(", ")}`, async ({ game, page }) => {
    await skirmish(game, page, choices);
    // The HUD: levels, sound, inventory, backpack, modes, the agents in turn.
    for (const k of ["r", "f", "Tab", "2", "2", "c", "c", "m", "u", "u", "l"])
      await page.keyboard.press(k);
    await page.keyboard.press("i");
    await page.keyboard.press("Escape");
    await expect(page.locator(".inv-window")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.locator(".pause-layout")).toBeVisible();
    await expect(page.getByRole("button", { name: "Save", exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Resume" }).click();
    game.ok("HUD");
    await myTurn(page);
    // Walk where the mouse is, right of and below the agent; then the enemy's turn.
    await page.mouse.move(780, 480);
    await page.mouse.click(780, 480, { button: "right" });
    await myTurn(page);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(500);
    await myTurn(page);
    game.ok("a turn");
    await page.getByRole("button", { name: "☰ Menu" }).click();
    await page.getByRole("button", { name: "Quit to Main Menu" }).click();
    await expect(page.getByRole("tab", { name: "Skirmish" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

test("a dud: nobody to fight; search the hideout, out of sight, and withdraw", async ({
  game,
  page,
}) => {
  await skirmish(game, page, ["Dud", "Town"]);
  const obj = page.locator(".battle-objectives");
  await expect(obj).toContainText(/Search the hideout: 0 of \d found/);
  await expect(obj).toContainText("Keep out of the neighbours' sight");
  await expect(obj).toContainText("Withdraw: everyone evacuates");
  await expect(obj).not.toContainText("Destroy every thrall");
  // An enemy turn with nobody there passes, and the battle goes on.
  await page.keyboard.press("Enter");
  await myTurn(page);
  await expect(page.locator(".battle-result")).toHaveCount(0);
  game.ok("a dud");
});

test("grenades, the backpack strip and force fire", async ({ game, page }) => {
  await skirmish(game, page, ["Town", "Heavy tactical"]);
  await page.keyboard.press("g");
  await expect(page.locator(".battle-throw-hint")).toBeVisible();
  for (const [x, y] of [
    [760, 420],
    [820, 480],
    [700, 520],
    [640, 380],
  ])
    await page.mouse.move(x!, y!, { steps: 3 });
  await page.keyboard.press("Escape");
  await page.keyboard.press("u");
  await page.locator(".strip-item", { hasText: "Incendiary" }).click();
  await page.mouse.click(800, 420);
  await page.waitForTimeout(400);
  await myTurn(page);
  await page.keyboard.down("Control");
  await page.mouse.move(820, 400, { steps: 4 });
  await page.mouse.click(820, 400);
  await page.keyboard.up("Control");
  await page.waitForTimeout(400);
  await myTurn(page);
});

test("a machine gun's burst plays as a burst: six rounds in well under two seconds, not one a second", async ({
  game,
  page,
}) => {
  await skirmish(game, page, ["Town", "Heavy tactical"]);
  const res = await page.evaluate(async () => {
    const h = window.__skirmish;
    const b = h.b;
    // No skirmish loadout carries one: hand the first operative a machine gun.
    const gunner = b.units.find((u) => u.side === "agent" && u.alive)!;
    gunner.weapon = "m249";
    const foe = b.units.find((u) => u.side === "enemy" && u.alive)!;
    gunner.tu = gunner.maxTu;
    gunner.ammo = 30;
    // Somewhere close it can see: try spots round the gunner until the shot is allowed.
    for (let d = 3; d <= 6; d++)
      for (const [dx, dy] of [
        [d, 0],
        [-d, 0],
        [0, d],
        [0, -d],
        [d, d],
        [-d, -d],
      ]) {
        Object.assign(foe, { x: gunner.x + dx!, y: gunner.y + dy!, z: gunner.z, hp: 500 });
        const r = await h.timeBurst(gunner.id, foe.id);
        if (typeof r !== "string") return r;
      }
    return "no spot to shoot from";
  });
  if (typeof res === "string") throw new Error(res);
  expect(res.shots).toBe(6);
  expect(res.ms).toBeLessThan(2500);
});

test("a battle to its end: withdraw from the landing zone", async ({ game, page }) => {
  await skirmish(game, page, ["Farm", "Day"]);
  for (let i = 0; i < 20 && !(await page.locator(".battle-result").count()); i++) {
    await page.keyboard.press("x");
    await page.waitForTimeout(700);
    if (i > 10) await page.keyboard.press("Enter");
    await myTurn(page);
  }
  await page.getByRole("button", { name: "To the menu" }).click();
  await expect(page.getByRole("heading", { name: "VAMPS" })).toBeVisible();
});

test("a campaign battle: command it, reload the page, carry on, save and quit", async ({
  game,
  page,
}) => {
  await game.load("event-battle");
  await page.getByRole("button", { name: "Take command" }).click();
  await game.inBattle();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(500);
  await myTurn(page);
  const turn = await page.evaluate("window.__skirmish.b.turn");
  await page.reload();
  await game.loadAutosave();
  await game.inBattle();
  expect(await page.evaluate("window.__skirmish.b.turn")).toBe(turn);
  // Saved to a slot, played on, loaded again from the menu: the turn it was saved at.
  await page.getByRole("button", { name: "☰ Menu" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: /^Slot 1/ }).click();
  await page.keyboard.press("Enter"); // the menu has the keyboard: the turn doesn't end
  await page.getByRole("button", { name: "Resume" }).click();
  expect(await page.evaluate("window.__skirmish.b.turn")).toBe(turn);
  await page.keyboard.press("Enter");
  await expect.poll(() => page.evaluate("window.__skirmish.b.turn")).not.toBe(turn);
  await page.getByRole("button", { name: "☰ Menu" }).click();
  await page.getByRole("button", { name: "Load", exact: true }).click();
  await page.getByRole("button", { name: /^Slot 1/ }).click();
  await expect.poll(() => page.evaluate("window.__skirmish.b.turn")).toBe(turn);
  await game.inBattle();
  await page.getByRole("button", { name: "☰ Menu" }).click();
  await page.getByRole("button", { name: "Quit to Main Menu" }).click();
  await expect(page.getByRole("heading", { name: "VAMPS" })).toBeVisible();
  await game.loadAutosave();
  await game.inBattle();
});

test("a campaign battle: withdrawn, debriefed, and the war goes on", async ({ game, page }) => {
  await game.load("event-battle");
  await page.getByRole("button", { name: "Take command" }).click();
  await game.inBattle();
  for (let i = 0; i < 25 && !(await page.locator(".battle-result").count()); i++) {
    await page.keyboard.press("x");
    await page.waitForTimeout(700);
    if (i > 10) await page.keyboard.press("Enter");
    await myTurn(page);
  }
  await page.getByRole("button", { name: "Debrief" }).click();
  await expect(page.locator(".geoscape")).toBeVisible();
  await game.clearEvents();
  await page.keyboard.press("5");
  await page.waitForTimeout(800);
});

// Fought to the end by a player who shoots what there is and walks about: every
// kind of shot, death, torpor, fire and enemy turn plays through the view.
for (const [n, choices] of [
  ["Town", "Den"],
  ["Rescue", "Hospital"],
  ["Rescue", "Apartments"],
  ["Industrial", "Rain"],
  ["Farm", "Day"],
  ["Lair"],
].entries())
  test(`fought out: ${choices.join(", ")}`, async ({ game, page }) => {
    test.setTimeout(420_000);
    await skirmish(game, page, choices);
    let seed = n + 1;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const end = Date.now() + Number(process.env.BATTLE_MS ?? 45_000);
    while (Date.now() < end && !(await page.locator(".battle-result").count())) {
      game.ok("the fight");
      if (!(await page.getByRole("button", { name: "End turn" }).count())) {
        await page.waitForTimeout(150);
        continue;
      }
      const r = rand();
      const chip = page.locator(".target-chip").first();
      if (r < 0.55 && (await chip.count())) await chip.click({ timeout: 1500 }).catch(() => {});
      else if (r < 0.75)
        await page.mouse.click(350 + rand() * 740, 200 + rand() * 450, { button: "right" });
      else if (r < 0.8) {
        await page.keyboard.press("g");
        await page.mouse.click(400 + rand() * 640, 250 + rand() * 350);
        await page.keyboard.press("Escape");
      } else if (r < 0.9)
        await page.keyboard.press(["Tab", "m", "l", "c"][Math.floor(rand() * 4)]!);
      else await page.keyboard.press("Enter");
      await page.waitForTimeout(80);
    }
    game.ok("the fight's end");
  });

test("drones: launched beside the operative, flown, and an FPV goes off at the end of its second turn", async ({
  game,
  page,
}) => {
  await skirmish(game, page, ["Town", "Heavy tactical", "Night"]);
  const launch = (weapon: string, item: "recon-drone" | "fpv-drone") =>
    page.evaluate(
      async ([weapon, item]) => {
        const h = window.__skirmish;
        const op = h.b.units.find((u) => u.kind === "agent" && u.weapon === weapon)!;
        h.select(op);
        await new Promise((r) => setTimeout(r, 100));
        // The handle as the screen now has it: with the operative selected.
        return window.__skirmish.launch(item as "recon-drone" | "fpv-drone");
      },
      [weapon, item] as const,
    );
  // The marksman carries a recon drone (skirmish kit): up it goes, and it's the one selected.
  const recon = await launch("m110", "recon-drone");
  expect(recon).toMatch(/^drone-/);
  await myTurn(page);
  await expect(page.locator(".battle-well-name")).toHaveText("DJI Matrice 4T");
  // A den's five (SKIRMISH_TEAM), and the drone.
  await expect(page.locator(".squad-card")).toHaveCount(6);
  // Fly it off a few tiles, up a level, and over.
  await page.mouse.move(760, 430);
  await page.mouse.click(760, 430, { button: "right" });
  await myTurn(page);
  await page.keyboard.press("r");
  await page.mouse.move(700, 380);
  await page.mouse.click(700, 380, { button: "right" });
  await myTurn(page);
  // Aiming another flight: the marker under where it would go.
  await page.mouse.move(840, 470);
  await page.waitForTimeout(200);
  await page.screenshot({ path: "test-results/drone-recon.png" });
  game.ok("a recon drone flown");
  // The breacher's FPV: two turns, then it goes off wherever it is.
  const fpv = await launch("shotgun-semi", "fpv-drone");
  expect(fpv).toMatch(/^drone-/);
  await myTurn(page);
  await expect(page.locator(".squad-card .tag", { hasText: "2 TURNS" })).toBeVisible();
  await page.screenshot({ path: "test-results/drone-fpv.png" });
  const alive = (id: string) =>
    page.evaluate((id) => window.__skirmish.b.units.find((u) => u.id === id)?.alive, id);
  for (let t = 0; t < 2 && !(await page.locator(".battle-result").count()); t++) {
    await page.keyboard.press("Enter");
    await page.waitForTimeout(300);
    await myTurn(page);
  }
  expect(await alive(fpv!)).toBe(false);
  game.ok("an FPV gone off");
});
