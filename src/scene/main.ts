// The scene preview (scene.html, dev only): one setup of the battle view from
// the URL, for looking at models, materials and effects without playing to
// them. `npm run shot` screenshots it (scripts/shot.mjs).
//
//   blocks=house,shop,storage  bank blocks side by side (blockbank.ts ids)
//   empty                      the blocks without their vampire layer (as a neighbour, a dud)
//   bare                       open ground, no blocks (for looking at figures; &rural: grass)
//   map=urban&size=den&seed=3  a generated map instead (&long: the long layout)
//   map=lair&house=ashgrove    a house's lair (its block in its town; without a house, any)
//   doors=shut|open|broken     every door so (blocks: shut by default; a map keeps its own)
//   winter, rain, night        weather and light
//   level=1                    levels above the street shown
//   at=12,6                    the tile looked at (default: the middle)
//   dist=16  turn=0            camera distance (m) and turn about the vertical (degrees)
//   fx=blood,stone,…  t=0.25   effects set off at the tile looked at, frozen `t` seconds in:
//                              blood, vampire (a vampire's), crit, metal, stone, wood, soft
//                              (a round striking the floor; soft is grass), glass, door,
//                              steel (a garage door), blast, incendiary, fire, flashbang, smoke,
//                              pool (a body lying in its blood), muzzle, inferno (20 tiles
//                              burning); &live: left running, not frozen
//   units=agent:rifle,vampire:,civilian:,thrall:pistol:crouch
//   (staff by work: civilian::scientist:f)
//                              figures in a row east from the tile looked at, facing the
//                              camera: side, then the item held (blank: none), then any of
//                              crouch, dead, torpor, down (bleeding); agents also
//                              tac (a plate carrier; else low-vis); anyone f or m (a
//                              woman, a man; else by chance); thralls familiar;
//                              vampires feral, or elder=<bloodline> (jade, sahel, …);
//                              agents' kit: nvg, thermal or uas on the head (lowered: over
//                              the eyes), slung=rpg (a long gun on the back), belt=medkit
//                              (the kit on the belt: medkit or trauma-kit-adv);
//                              drone:recon or drone:fpv, a drone in flight
//   pose=fire&pt=0.33          the figures frozen that share of the way into a pose's clip
//                              (idle, crouch, move, sneak, fire, melee, throw, death, torpor)
//   facing=90                  every figure facing so (degrees; 0 is east)
//   look=1.2  tilt=0.2  fov=8  camera: aimed that high, that steep, that narrow (close-ups)
//   cover=2,1,0,1              a move's end marker at the tile looked at, with the cover shields
//                              on its +x, −x, +y, −y sides (0 none, 1 half, 2 full)
//   throw=4,6,0&tz=0&item=frag a grenade's throw from that tile (x, y, level) at the tile looked
//                              at (on level tz; default the street): its flight and blast bubble
//
// window.sceneReady is set once the view has drawn with the props in.
import { throwFlight } from "../tactical/throwing";
import { FLAME_SIZE } from "../render/battle/fire";
import { BattleView, type UnitSpec } from "../render/battle/BattleView";
import type { Pose } from "../render/battle/figures";
import { loadProps } from "../render/battle/props";
import { BANK } from "../tactical/map/blockbank";
import { stamp } from "../tactical/map/blocks";
import { generateMap, type SiteSize } from "../tactical/map/mapgen";
import {
  breakDoor,
  E,
  edgeAt,
  edgeSkinAt,
  emptyMap,
  isDoor,
  setEdge,
  type BattleMap,
  type Setting,
} from "../tactical/map/map";
import { LEVEL_H, SLAB, TILE } from "../render/battle/scale";
import * as THREE from "three";

const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => (q.has(k) && q.get(k) !== "" ? Number(q.get(k)) : d);
const label = document.getElementById("label")!;

function fromBlocks(): BattleMap {
  const ids = (q.get("blocks") ?? "house,shop,storage,barn").split(",").filter(Boolean);
  const missing = ids.filter((id) => !BANK.some((b) => b.id === id));
  if (missing.length)
    throw new Error(`No block ${missing.join(", ")}. Blocks: ${BANK.map((b) => b.id).join(", ")}`);
  const blocks = ids.map((id) => BANK.find((b) => b.id === id)!);
  const ground = Math.max(...blocks.map((b) => b.below));
  const levels = ground + Math.max(...blocks.map((b) => b.lv.length - b.below));
  const w = blocks.reduce((s, b) => s + b.w + 1, -1);
  const h = Math.max(...blocks.map((b) => b.h));
  // The blocks' own terrain's look when they share one (kerbs and lamps in town, none in the country).
  const t = blocks[0]!.terrains[0];
  const setting: Setting =
    blocks.every((b) => b.terrains[0] === t) && t === "rural"
      ? "rural"
      : t === "industrial"
        ? "industrial"
        : "urban";
  const m = emptyMap(w, h, levels, ground, setting, 1);
  let x = 0;
  for (const b of blocks) {
    stamp(m, b, x, 0, 0, !q.has("empty"));
    x += b.w + 1;
  }
  m.lz = [{ x: Math.floor(w / 2), y: Math.floor(h / 2), z: ground }];
  return m;
}

function fromGenerator(): BattleMap {
  return generateMap({
    setting: q.get("map") as Setting,
    size: (q.get("size") ?? "den") as SiteSize,
    seed: num("seed", 1),
    thralls: 0,
    vampires: 0,
    layout: q.has("long") ? "long" : "square",
    bloodline: q.get("house") ?? undefined,
  });
}

/** Every door on the map shut, open or broken. */
function setDoors(m: BattleMap, how: string) {
  for (let z = 0; z < m.levels; z++)
    for (let y = 0; y < m.h; y++)
      for (let x = 0; x < m.w; x++)
        for (const [dx, dy] of [
          [1, 0],
          [0, 1],
        ] as const) {
          if (!isDoor(edgeAt(m, x, y, z, dx, dy))) continue;
          if (how === "broken") breakDoor(m, x, y, z, dx, dy);
          else
            setEdge(
              m,
              x,
              y,
              z,
              dx,
              dy,
              how === "open" ? E.DOOR : E.SHUT,
              edgeSkinAt(m, x, y, z, dx, dy),
            );
        }
}

/** Open ground and nothing else, for looking at figures. */
function bare(): BattleMap {
  const m = emptyMap(12, 8, 1, 0, q.has("rural") ? "rural" : "urban", 1);
  m.lz = [{ x: 6, y: 4, z: 0 }];
  return m;
}

async function main() {
  const m = q.has("map") ? fromGenerator() : q.has("bare") ? bare() : fromBlocks();
  const doors = q.get("doors") ?? (q.has("map") ? "" : "shut");
  if (doors) setDoors(m, doors);
  m.winter = q.has("winter");
  m.rain = !m.winter && q.has("rain");
  m.spawns = [];
  await loadProps();
  const view = new BattleView(document.getElementById("view")!);
  (window as unknown as { view: BattleView }).view = view; // for scripts (a benchmark)
  view.setMap(m, false);
  view.showLandingZone(false);
  view.setDaylight(q.has("night"));
  view.setLevel(m.ground + num("level", 0));
  const [tx, ty] = (q.get("at") ?? `${m.w / 2},${m.h / 2}`).split(",").map(Number);
  const dist = num("dist", 16),
    turn = (num("turn", 0) * Math.PI) / 180;
  const cx = (tx! + 0.5) * TILE,
    cz = (ty! + 0.5) * TILE,
    cy = m.ground * LEVEL_H;
  // `look=1.2`: aim the camera that high over the floor (a figure's hands, say). The camera
  // eases its target to the level's plane, so the plane is raised too.
  view.baseY = cy + num("look", 0);
  view.controls.target.set(cx, cy + num("look", 0), cz);
  // Over the shoulder from the south-east, as the battle camera starts; `turn` swings it round,
  // `tilt` sets how high it sits for its distance (0.8 as the battle starts; 0.2 nearly level).
  const out = { x: 0.3, z: 0.6 };
  view.camera.position.set(
    cx + dist * (out.x * Math.cos(turn) + out.z * Math.sin(turn)),
    cy + num("look", 0) + dist * num("tilt", 0.8),
    cz + dist * (out.z * Math.cos(turn) - out.x * Math.sin(turn)),
  );
  // `fov=8`: a narrow lens, for close-ups (the controls keep the camera 12 m off).
  if (q.has("fov")) {
    view.camera.fov = num("fov", 45);
    view.camera.updateProjectionMatrix();
  }
  view.controls.update();
  label.textContent = `${location.search.slice(1) || "defaults"}   ${m.w}×${m.h}`;
  const units = (q.get("units") ?? "").split(",").filter(Boolean);
  if (units.length) {
    view.setUnits(
      units.map((s, i) => {
        const [side, held, ...how] = s.split(":");
        return {
          id: `u${i}`,
          x: tx! + i,
          y: ty!,
          z: m.ground,
          side: side as UnitSpec["side"],
          ...(side === "drone"
            ? { drone: (held || "recon") as "recon" | "fpv" }
            : { held: held || undefined }),
          facing: Math.PI / 2 - turn * 0.9 + 0.4, // toward the camera, a little turned
          crouched: how.includes("crouch"),
          dead: how.includes("dead"),
          torpor: how.includes("torpor") ? 2 : undefined,
          bleeding: how.includes("down") ? 2 : undefined,
          kit: how.includes("tac") ? "tactical" : "lowvis",
          ...(how.includes("f") || how.includes("m") ? { female: how.includes("f") } : {}),
          ...(how.includes("familiar") ? { tier: "familiar" as const } : {}),
          ...(["scientist", "engineer", "analyst"].includes(how[0] ?? "")
            ? { role: how[0] as "scientist" | "engineer" | "analyst" }
            : {}),
          ...(how.includes("feral") ? { tier: "feral" as const } : {}),
          ...(side === "agent" ? wornFrom(how) : {}),
          ...(how.find((h) => h.startsWith("elder="))
            ? { elder: how.find((h) => h.startsWith("elder="))!.slice(6) }
            : {}),
        };
      }),
    );
    await new Promise((r) => setTimeout(r, num("wait", 2500))); // the figures fetched and posed
    // pose=fire&pt=0.33: every figure frozen that far into the pose's clip.
    const pose = q.get("pose") as Pose | null;
    if (pose) for (const v of view.units.values()) v.figure?.freeze(v.spec, pose, num("pt", 0.33));
    if (q.has("facing"))
      for (const v of view.units.values())
        view.figures.placeUnit(v.group, v.spec, (num("facing", 0) * Math.PI) / 180);
  }
  if (q.has("cover")) {
    const cover = q.get("cover")!.split(",").map(Number);
    const end = { x: tx!, y: ty!, z: m.ground };
    view.overlays.setPath([{ ...end, x: end.x - 3 }, end], false, cover);
  }
  if (q.has("throw")) {
    const [fx0, fy0, fz0] = q.get("throw")!.split(",").map(Number);
    const to = { x: tx!, y: ty!, z: num("tz", m.ground) };
    const f = throwFlight(m, { x: fx0!, y: fy0!, z: fz0 ?? m.ground }, to);
    const end = f.path[f.path.length - 1]!;
    const item = q.get("item") ?? "incendiary";
    const radius = { incendiary: 2, frag: 2, flashbang: 2, sparkle: 2, smoke: 1 }[item] ?? 2;
    const colour =
      item === "sparkle"
        ? 0x8a4dff
        : item === "frag" || item === "incendiary"
          ? 0xff6a30
          : 0xf4f0d8;
    view.setThrow({
      path: f.path,
      at: { x: end.x, y: f.land.z * LEVEL_H + SLAB, z: end.z },
      radius: (radius + 0.5) * TILE,
      colour,
    });
    label.textContent += `   lands ${f.land.x},${f.land.y},${f.land.z} after ${f.bounces} bounces`;
  }
  const fx = (q.get("fx") ?? "").split(",").filter(Boolean);
  if (fx.length) {
    await new Promise((r) => setTimeout(r, 600)); // the level drawn first
    setOff(view, fx, { x: tx!, y: ty!, z: m.ground });
    await new Promise((r) => setTimeout(r, num("t", 0.25) * 1000));
    if (!q.has("live")) view.fx.frozen = true;
  }
  // Two frames to draw, then ready for a screenshot.
  requestAnimationFrame(() =>
    requestAnimationFrame(() => ((window as unknown as { sceneReady: boolean }).sceneReady = true)),
  );
}

/** Sets off effects at a tile, as the playback would. */
function setOff(view: BattleView, kinds: string[], p: { x: number; y: number; z: number }) {
  const V = THREE.Vector3;
  const floor = p.z * LEVEL_H + SLAB;
  const mid = new V((p.x + 0.5) * TILE, floor, (p.y + 0.5) * TILE);
  const up = (h: number) => mid.clone().setY(floor + h);
  const east = new V(1, 0, 0);
  const along = new V(0, 0, TILE - 0.2);
  for (const k of kinds) {
    if (k === "blood" || k === "vampire" || k === "crit")
      view.fx.blood(up(1.3), new V(1, -0.1, 0.2).normalize(), k === "vampire", k === "crit");
    else if (k === "metal" || k === "stone" || k === "wood" || k === "soft")
      view.fx.impact(
        up(0),
        new V(0, 1, 0),
        new V(0.8, -0.5, 0.2).normalize(),
        ({ metal: "metal", stone: "concrete", wood: "planks", soft: "grass" } as const)[k],
      );
    else if (k === "glass") view.fx.shatter(up(0.9), up(2.6), along, east);
    else if (k === "door" || k === "steel") view.fx.splinter(mid, along, east, 2.2, k === "steel");
    else if (k === "blast") {
      view.fx.explosion(up(0.5), 2, true);
      view.setFire([
        p,
        { ...p, x: p.x + 1 },
        { ...p, y: p.y + 1 },
        { ...p, x: p.x - 1 },
        { ...p, y: p.y - 1 },
      ]);
    } else if (k === "incendiary") {
      // One big flame (tactical/battle.ts Flame).
      view.fx.explosion(up(0.5), 1.3, false);
      view.setFire([{ ...p, size: FLAME_SIZE }]);
    } else if (k === "fire") view.setFire([p, { ...p, x: p.x + 1 }, { ...p, y: p.y + 1 }]);
    else if (k === "inferno") {
      // Twenty tiles burning (a stress test for the fire's cost: bench).
      const tiles = [];
      for (let dy = -2; dy < 2; dy++)
        for (let dx = -2; dx < 3; dx++) tiles.push({ ...p, x: p.x + dx, y: p.y + dy });
      view.setFire(tiles);
    } else if (k === "flashbang") view.fx.flash(up(0.3), 0xffffff, 7);
    else if (k === "smoke") {
      // A smoke grenade's screen, 3 × 3.
      const tiles = [];
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) tiles.push({ ...p, x: p.x + dx, y: p.y + dy });
      view.setSmoke(tiles);
    } else if (k === "muzzle") view.fx.muzzle(up(1.4), east, false);
    else if (k === "pool")
      view.setUnits([
        { id: "a", x: p.x, y: p.y, z: p.z, side: "thrall", dead: true, facing: 0 },
        { id: "b", x: p.x + 2, y: p.y, z: p.z, side: "vampire", dead: true, facing: 1.5 },
      ]);
  }
}

main().catch((e: Error) => {
  label.textContent = String(e.message);
  (window as unknown as { sceneReady: boolean }).sceneReady = true;
});

/** An agent's kit from a unit's words: nvg, thermal or uas on the head (lowered), slung=…, belt=…. */
function wornFrom(how: string[]): Partial<UnitSpec> {
  const head = how.includes("nvg")
    ? "night-optics"
    : how.includes("thermal")
      ? "thermal-sight"
      : how.includes("uas")
        ? "uas-goggles"
        : undefined;
  const val = (k: string) => how.find((h) => h.startsWith(`${k}=`))?.slice(k.length + 1);
  return {
    ...(head ? { head, lowered: how.includes("lowered") } : {}),
    ...(val("slung") ? { slung: val("slung") } : {}),
    ...(val("belt") ? { belt: val("belt") } : {}),
  };
}
