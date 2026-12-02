// Builds the geoscape's medallions (docs/design/ui.md, "Geoscape models"):
// every map marker but the HUMINT asset (drawn by hand in Blender) is the same
// oval coin with a game-icons emblem in relief, in its kind's hologram colour.
//
//   node scripts/build-medallions.mjs [kind …]
//
// Writes public/assets/models/<kind>.glb, and the .blend beside the other
// geoscape sources (~/Documents/Blends/Vamps/geoscape/medallions).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const set = require("@iconify-json/game-icons/icons.json");
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const blender = process.env.BLENDER ?? "/Applications/Blender.app/Contents/MacOS/Blender";
const blends = path.join(os.homedir(), "Documents/Blends/Vamps/geoscape/medallions");

/** Marker kind → its emblem (game-icons name) and hologram material (render/globe/geoModels.ts). */
const MEDALLIONS = {
  base: ["castle", "Holo Brass"],
  sigint: ["radar-dish", "Holo Blue"],
  fuel: ["airplane-departure", "Holo Amber"],
  coverup: ["domino-mask", "Holo Ember"],
  lead: ["magnifying-glass", "Holo Red"],
  site: ["fangs", "Holo Red"],
  lair: ["vampire-dracula", "Holo Violet"],
};

const only = process.argv.slice(2);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "medallions-"));
fs.mkdirSync(blends, { recursive: true });
for (const [kind, [icon, material]] of Object.entries(MEDALLIONS)) {
  if (only.length && !only.includes(kind)) continue;
  const def = set.icons[icon];
  if (!def) throw new Error(`no game-icon ${icon}`);
  const w = def.width ?? set.width ?? 512;
  const h = def.height ?? set.height ?? 512;
  // Game-icons draw a square background path first in some sets; ours are bare shapes.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${def.body.replaceAll("currentColor", "#000")}</svg>`;
  const file = path.join(tmp, `${kind}.svg`);
  fs.writeFileSync(file, svg);
  const out = execFileSync(
    blender,
    [
      "-b",
      "--python",
      path.join(root, "scripts/build-medallion.py"),
      "--",
      file,
      path.join(root, `public/assets/models/${kind}.glb`),
      material,
      path.join(blends, `${kind}.blend`),
    ],
    { encoding: "utf8" },
  );
  console.log(out.split("\n").find((l) => l.startsWith("EXPORTED")) ?? out.slice(-2000));
}
