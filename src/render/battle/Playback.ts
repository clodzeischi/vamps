// Playing battle events back: walking, shooting (tracers, muzzle flash, what each round struck, sound), blows, deaths, throws, blasts, glass and doors breaking, the numbers that pop up. The sparks, blood and smoke are the effects layer's (effects.ts).
import { FLAME_SIZE } from "./fire";
import * as THREE from "three";
import { sfx, type SoundId } from "../../audio/sfx";
import {
  doorStyleAt,
  E,
  EDGE_INFO,
  isFenceEdge,
  type EdgeKind,
  type Pt3,
} from "../../tactical/map/map";
import { chaikin, type V3 } from "../../tactical/map/path";
import { WEAPONS } from "../../tactical/rules";
import { DOOR_LINTEL, LEVEL_H, SILL, SLAB, TILE, wc, WINDOW_LINTEL } from "./scale";
import { UNSEEN_GAIN, GUN_SOUND, BLOW_SOUND } from "./sounds";
import { BattleView, type BattleEventLike, type Edge, type UnitView, LYING_Y } from "./BattleView";
import { NEXT_ACT } from "./playbackPieces";
import { MOVE_RATE } from "./figures";
import { itemMesh, loadItems } from "./items";
/** Milliseconds into the throw clip when the thing leaves the hand. */
const THROW_RELEASE = 700;

/** Playing battle events back: walking, shooting (tracers, muzzle flash, what each round struck, sound), blows, deaths, throws, blasts, glass and doors breaking, the numbers that pop up. */
/** The last of a unit's steps that was seen (-1: none). */
const lastSeen = (list: { seen: boolean }[]) => {
  for (let k = list.length - 1; k >= 0; k--) if (list[k]!.seen) return k;
  return -1;
};

/** A thrown item's model, this much larger than life (it's a hand's width; the camera is far off). */
const THROWN_SCALE = 1.6;
/** Seconds between the points of a thrown grenade's path (throwing.ts steps 0.01 s; every third is kept). */
const PATH_STEP = 0.03;

export class Playback {
  constructor(readonly view: BattleView) {}

  readonly anims: ((dt: number) => boolean)[] = [];

  readonly tmpV = new THREE.Vector3();

  /** A rocket's hits, shown when its blast plays. */
  blastHits: { unit: string; damage: number }[] = [];

  /** Told the moment harm lands on screen (its number pops up), so the health bars drop with it. */
  onHarm: ((hits: { unit: string; damage: number }[]) => void) | null = null;
  harm(hits: { unit: string; damage: number }[] | undefined) {
    if (hits?.length) this.onHarm?.(hits);
  }

  /** Plays a list of battle events in order; resolves when done. Unseen ones are skipped. */
  async play(events: BattleEventLike[]) {
    for (let i = 0; i < events.length; i++) {
      const e = events[i]!;
      if (e.kind === "shot") {
        // Each round with what it did (panes and doors broken, a blast, hurt, deaths: the events
        // after it, up to the next round of a burst or the next thing done), played as it lands.
        const rounds = [e];
        const did: BattleEventLike[][] = [[]];
        for (let j = i + 1; j < events.length; j++) {
          const n = events[j]!;
          if (n.kind === "shot") {
            if (!(e.burst && n.burst && n.unit === e.unit)) break;
            rounds.push(n);
            did.push([]);
          } else if (NEXT_ACT.has(n.kind)) break;
          else did.at(-1)!.push(n);
          i = j;
        }
        if (e.seen) await this.animateShots(rounds, did);
        else await this.hearShots(rounds, did);
        continue;
      }
      if (e.kind === "move" && e.group !== undefined) {
        // A pod moving as one (tactical/movement.ts moveTogether): each one's steps joined into its
        // way, all played at once, up to the next thing done (a reaction shot breaks it). Doors open
        // as they go; what they call out is shown once they're there.
        // Each one's steps in order, seen or not: what it walked before it came into view is jumped
        // (unseen), so it walks on from where it really is, never across the gap from where it was
        // last drawn (up through a floor from the basement); after it's last seen, the same.
        const steps = new Map<string, { path: Pt3[]; seen: boolean; crouched: boolean }[]>();
        const after: BattleEventLike[] = [];
        let j = i;
        for (; j < events.length; j++) {
          const n = events[j]!;
          if (n.kind === "move" && n.group === e.group) {
            if (n.path.length)
              steps.set(n.unit, [
                ...(steps.get(n.unit) ?? []),
                { path: n.path, seen: n.seen, crouched: !!n.crouched },
              ]);
          } else if (n.kind === "door")
            this.view.geometry.showEdges([n.at, ...(n.more ?? [])], E.DOOR);
          else if (n.kind === "status") after.push(n);
          else if (n.kind !== "heard") break;
        }
        i = j - 1;
        const ways = new Map<string, { path: Pt3[]; crouched: boolean }>();
        for (const [id, list] of steps) {
          const first = list.findIndex((x) => x.seen);
          if (first < 0) {
            this.jumpTo(id, list.at(-1)!.path.at(-1)!);
            continue;
          }
          if (first > 0) this.jumpTo(id, list[first - 1]!.path.at(-1)!);
          const last = lastSeen(list);
          ways.set(id, {
            path: list.slice(first, last + 1).flatMap((x) => x.path),
            crouched: list[first]!.crouched,
          });
        }
        await Promise.all(
          [...ways].map(([id, way]) => this.animateMove(id, way.path, way.crouched)),
        );
        for (const [id, list] of steps) {
          const last = lastSeen(list);
          if (last >= 0 && last < list.length - 1) this.jumpTo(id, list.at(-1)!.path.at(-1)!);
        }
        if (after.length) await this.play(after);
        continue;
      }
      if (e.kind === "move" && e.seen) await this.animateMove(e.unit, e.path, !!e.crouched);
      // Unseen: not shown walking, but where it is now, so its next seen move starts from there.
      else if (e.kind === "move" && e.path.length) this.jumpTo(e.unit, e.path.at(-1)!);
      else if (e.kind === "death") await this.animateDeath(e.unit, e.text);
      else if (e.kind === "torpor" && e.seen)
        await this.animateDeath(
          e.unit,
          this.view.units.get(e.unit)?.spec.side === "agent" ? undefined : "Torpor",
        );
      else if (e.kind === "burn" && !e.seen) this.harm([{ unit: e.unit, damage: e.damage }]);
      else if (e.kind === "burn" && e.seen) {
        this.harm([{ unit: e.unit, damage: e.damage }]);
        const v = this.view.units.get(e.unit);
        if (v)
          this.popup(
            v.group.position,
            `${e.why === "sun" ? "Sun" : e.why === "uv" ? "UV" : "Fire"} −${e.damage}`,
            "#ffa040",
          );
        await this.wait(450);
      } else if (e.kind === "throw")
        await this.animateThrow(e.unit, e.at, e.tiles, e.lean, e.item, e.hits, e.path);
      else if (e.kind === "door") {
        this.view.geometry.showEdges([e.at, ...(e.more ?? [])], E.DOOR);
        if (e.seen) await this.wait(250);
      } else if (e.kind === "blast") {
        // The rocket goes off: the bang, and the ground round it alight.
        const at = new THREE.Vector3(wc(e.at.x), e.at.z * LEVEL_H + SLAB + 0.5, wc(e.at.y));
        this.soundAt("explosion-rocket", at, {
          gain: e.seen ? 1.4 : 1.4 * UNSEEN_GAIN,
          rate: 1 + (Math.random() - 0.5) * 0.06,
        });
        this.view.fx.explosion(at, Math.max(1.5, Math.sqrt(e.tiles.length / Math.PI)), true);
        if (!e.seen) this.view.fx.shakeAmp *= 0.4;
        this.view.figures.setFire([...this.view.figures.fireTiles(), ...e.tiles]);
        this.view.figures.redrawWrecks(e.tiles);
        this.harm([...this.blastHits, ...(e.hits ?? [])]);
        for (const h of [...this.blastHits, ...(e.hits ?? [])]) {
          const v = this.view.units.get(h.unit);
          if (v) this.popup(v.group.position, `−${h.damage}`, "#ff6a5a");
        }
        this.blastHits = [];
        if (e.seen) await this.wait(450);
      } else if (e.kind === "break") {
        // Glass bursts (a window leaves its sill, a glass door an empty doorway); a fence splinters or tears.
        const was = e.edges.map((c) => this.view.geometry.shownEdge(c));
        const fence = (k: number) => isFenceEdge(k as EdgeKind);
        e.edges.forEach((c, i) => {
          const k = was[i]!;
          if (fence(k)) this.fenceBreaks(c, e.from, k as EdgeKind);
          else this.shards(c, e.from, k === E.WINDOW);
        });
        // One sound for them all: wood, wire, a window's small pane, or a big sheet (a glass door, a glass wall).
        const first = e.edges[0];
        if (first) {
          const at = new THREE.Vector3(wc(first.x), first.z * LEVEL_H + SLAB + 1.2, wc(first.y));
          const k0 = was[0]!;
          const jitter = (by: number) => 1 + (Math.random() - 0.5) * by;
          if (k0 === E.WIRE || k0 === E.BARBED)
            this.soundAt("thud", at, { gain: 0.8, rate: 1.3 * jitter(0.1) });
          else if (fence(k0)) this.soundAt("door-smash", at, { rate: jitter(0.1) });
          else
            this.soundAt(was.every((k) => k === E.WINDOW) ? "glass-small" : "glass-large", at, {
              rate: jitter(0.1),
            });
        }
        // Each edge as it now is: a glass door's doorway, otherwise what its rules say it breaks into.
        const into = (k: number) =>
          k === E.SHUT || k === E.DOOR ? E.DOOR : (EDGE_INFO[k as EdgeKind].breaks?.into ?? E.NONE);
        for (const to of new Set(was.map(into)))
          this.view.geometry.showEdges(
            e.edges.filter((_, i) => into(was[i]!) === to),
            to,
          );
      } else if (e.kind === "smash") {
        for (const c of e.doors) this.splinters(c, e.from);
        // A wooden door splintering; a garage's steel door, a heavy bang.
        const first = e.doors[0];
        const m = this.view.map;
        if (first) {
          const steel =
            !!m && doorStyleAt(m, first.x, first.y, first.z, first.dx, first.dy) === "garage";
          this.soundAt(
            steel ? "thud" : "door-smash",
            new THREE.Vector3(wc(first.x), first.z * LEVEL_H + SLAB + 1, wc(first.y)),
            steel
              ? { gain: 1.3, rate: 0.8 + (Math.random() - 0.5) * 0.1 }
              : { rate: 1 + (Math.random() - 0.5) * 0.1 },
          );
        }
        this.view.geometry.showEdges(e.doors, E.DOOR);
      } else if (e.kind === "status" && e.seen) {
        if (e.cue) this.soundAt(e.cue, this.view.units.get(e.unit)?.group.position);
        const v = this.view.units.get(e.unit);
        if (v && v.group.visible) this.popup(v.group.position, e.text, "#e8c987");
        await this.wait(350);
      }
    }
  }

  /** The way a blow went through an edge, from `from` (tiles): flattened, and leaning out through the far side. */
  through(c: Edge, from: Pt3) {
    const at = new THREE.Vector3((c.x + 0.5 + c.dx / 2) * TILE, 0, (c.y + 0.5 + c.dy / 2) * TILE);
    const dir = new THREE.Vector3(at.x - wc(from.x), 0, at.z - wc(from.y));
    const normal = new THREE.Vector3(c.dx, 0, c.dy);
    if (dir.dot(normal) < 0) normal.negate();
    dir.lengthSq() < 0.01 ? dir.copy(normal) : dir.normalize();
    // Never along the pane: lean it out through the far side.
    dir.addScaledVector(normal, 0.6).normalize();
    // Along the edge, its width less the frame.
    const along = new THREE.Vector3(c.dx ? 0 : TILE - 0.2, 0, c.dx ? TILE - 0.2 : 0);
    return { at, dir, along };
  }

  /**
   * Glass bursting out of a shattered pane, struck from `from` (tiles; a
   * shooter's tile, a fire's centre): the effects layer's shatter, over the
   * height the glass filled (a window's only above its sill).
   */
  shards(c: Edge, from: Pt3, window: boolean) {
    const { at, dir, along } = this.through(c, from);
    const floor = c.z * LEVEL_H + SLAB;
    const lo = at.clone().setY(floor + (window ? SILL : 0.1));
    const hi = at.clone().setY(floor + LEVEL_H - SLAB - (window ? WINDOW_LINTEL : 0.1));
    this.view.fx.shatter(lo, hi, along, dir);
  }

  /** A door blown in from `from`: splinters (a garage's steel: sparks and scraps). */
  splinters(c: Edge, from: Pt3) {
    const { at, dir, along } = this.through(c, from);
    const m = this.view.map;
    const steel = !!m && doorStyleAt(m, c.x, c.y, c.z, c.dx, c.dy) === "garage";
    at.y = c.z * LEVEL_H + SLAB;
    this.view.fx.splinter(at, along, dir, LEVEL_H - SLAB - DOOR_LINTEL, steel);
  }

  /** A fence broken from `from`: a wooden one splinters, wire tears (sparks and scraps), its height. */
  fenceBreaks(c: Edge, from: Pt3, k: EdgeKind) {
    const { at, dir, along } = this.through(c, from);
    at.y = c.z * LEVEL_H + SLAB;
    this.view.fx.splinter(at, along, dir, EDGE_INFO[k].top ?? 1, k === E.WIRE || k === E.BARBED);
  }

  /**
   * What a round did where it ended: blood from whoever it struck (a blow's
   * from whoever was struck), or the surface's sparks, dust and chips; a gun's
   * flash at the muzzle as it fires.
   */
  strike(r: Extract<BattleEventLike, { kind: "shot" }>, a: THREE.Vector3) {
    const fx = this.view.fx;
    const dirTo = (p: { x: number; y: number; z: number }) =>
      new THREE.Vector3(p.x - a.x, p.y - a.y, p.z - a.z).normalize();
    const bleeder = (id: string) => this.view.units.get(id)?.spec.side === "vampire";
    if (r.melee) {
      const h = r.hits[0],
        v = h && this.view.units.get(h.unit);
      if (!v) return;
      const at = v.group.position.clone().add(new THREE.Vector3(0, 1.25, 0));
      fx.blood(at, dirTo(at), bleeder(h.unit), h.crit);
      return;
    }
    fx.muzzle(a, dirTo(r.aim), !!WEAPONS[r.weapon].suppressed);
    // A wall an armour-piercing round went through: its dust on both faces.
    for (const h of r.holes ?? []) {
      const at = new THREE.Vector3(h.at.x, h.at.y, h.at.z);
      const n = new THREE.Vector3(h.n.x, h.n.y, h.n.z);
      fx.impact(at, n, dirTo(at), h.struck);
      fx.impact(at, n.clone().negate(), dirTo(at), h.struck);
    }
    r.rays.forEach((ray, k) => {
      const end = r.ends?.[k];
      if (!end?.struck) return;
      const at = new THREE.Vector3(ray.x, ray.y, ray.z);
      const dir = dirTo(ray);
      if (end.struck !== "unit") {
        fx.impact(at, new THREE.Vector3(end.n.x, end.n.y, end.n.z), dir, end.struck);
        return;
      }
      // Whoever was hit nearest where the round ended.
      let best: { h: (typeof r.hits)[number]; d: number } | null = null;
      for (const h of r.hits) {
        const v = this.view.units.get(h.unit);
        if (!v) continue;
        const p = v.group.position;
        const d = (p.x - at.x) ** 2 + (p.z - at.z) ** 2;
        if (!best || d < best.d) best = { h, d };
      }
      if (best) fx.blood(at, dir, bleeder(best.h.unit), best.h.crit);
    });
  }

  wait(ms: number) {
    return new Promise<void>((res) => setTimeout(res, ms));
  }

  animate(step: (dt: number) => boolean) {
    return new Promise<void>((res) =>
      this.anims.push((dt) => {
        const done = step(dt);
        if (done) res();
        return done;
      }),
    );
  }

  /** Walks a unit along its path: the straight legs with their corners rounded (Chaikin), at a steady pace. */
  /** Puts a unit's figure on a tile at once, as it is (seen or hidden): a move nobody saw. */
  jumpTo(id: string, p: Pt3) {
    const v = this.view.units.get(id);
    if (!v) return;
    this.view.figures.placeUnit(v.group, p, -v.group.rotation.y);
    this.view.figures.placeAbove(v, p);
  }

  /** A walk along `path`: run, or crept crouched (the sneak clip, ending in a crouch). */
  animateMove(id: string, path: Pt3[], crouched = false) {
    const v = this.view.units.get(id);
    if (!v || !path.length) return Promise.resolve();
    v.group.visible = true;
    const from = {
      x: v.group.position.x / TILE - 0.5,
      y: v.group.position.z / TILE - 0.5,
      z: Math.round((v.group.position.y - SLAB) / LEVEL_H),
    };
    // In metres, so a stair climb takes its time.
    // A flight (foot to head, 3 or more tiles apart): flat to its bottom step, up it, flat off the top.
    const way: V3[] = [];
    let last: V3 = from;
    for (const p of path) {
      const dx = p.x - last.x,
        dy = p.y - last.y,
        d = Math.max(Math.abs(dx), Math.abs(dy));
      if (p.z !== last.z && d >= 3) {
        const ux = Math.sign(dx),
          uy = Math.sign(dy);
        way.push(
          { x: last.x + ux * 0.5, y: last.y + uy * 0.5, z: last.z },
          { x: p.x - ux * 0.5, y: p.y - uy * 0.5, z: p.z },
        );
      }
      way.push(p);
      last = p;
    }
    const legs: V3[] = [from, ...way].map((p) => ({
      x: p.x * TILE,
      y: p.y * TILE,
      z: p.z * LEVEL_H,
    }));
    const pts = chaikin(legs, 4, 0.45);
    const cum = [0];
    for (let i = 1; i < pts.length; i++)
      cum.push(
        cum[i - 1]! +
          Math.hypot(
            pts[i]!.x - pts[i - 1]!.x,
            pts[i]!.y - pts[i - 1]!.y,
            pts[i]!.z - pts[i - 1]!.z,
          ),
      );
    const total = cum.at(-1)!;
    let d = 0,
      seg = 0;
    // A figure runs at its run clip's own pace (quickened by MOVE_RATE, clip and all), so its
    // feet keep to the ground; the boxes at 10.5 tiles a second.
    const gait = crouched ? "sneak" : "move";
    const speed = v.figure?.speedFor(v.spec, gait) ?? (v.spec.side === "drone" ? 6 : 10.5) * TILE; // metres a second
    this.view.input.focus(path.at(-1)!);
    void v.figure?.play(v.spec, gait);
    v.figure?.setSpeed(MOVE_RATE);
    return this.animate((dt) => {
      d = Math.min(total, d + dt * speed);
      while (seg < pts.length - 2 && cum[seg + 1]! < d) seg++;
      const a = pts[seg]!,
        b = pts[seg + 1] ?? a;
      const span = cum[seg + 1]! - cum[seg]! || 1;
      const f = Math.min(1, Math.max(0, (d - cum[seg]!) / span));
      const p = {
        x: (a.x + (b.x - a.x) * f) / TILE,
        y: (a.y + (b.y - a.y) * f) / TILE,
        z: (a.z + (b.z - a.z) * f) / LEVEL_H,
      };
      const facing =
        b.x !== a.x || b.y !== a.y ? Math.atan2(b.y - a.y, b.x - a.x) : -v.group.rotation.y;
      this.view.figures.placeUnit(v.group, p, facing);
      v.group.visible = Math.ceil(p.z - 0.01) <= this.view.level || v.spec.side === "drone";
      this.view.figures.placeAbove(v, p);
      if (d < total) return false;
      v.figure?.setSpeed(1);
      void v.figure?.play(v.spec, crouched ? "crouch" : "idle");
      return true;
    });
  }

  /**
   * A shot: the shooter (leaning out first if it must) turns to the aim, and a
   * tracer streaks from the muzzle to where each round really ended (a
   * shotgun: a spray of them). Who was hit gets the damage over their head;
   * a target nobody hit, "Miss".
   */
  /** Where a sound comes from, as heard from the camera: louder close in (full within 22 m), and left or right. */
  soundAt(
    id: SoundId,
    at: THREE.Vector3 | undefined,
    o: { gain?: number; rate?: number; delay?: number } = {},
  ) {
    if (!at) return;
    const to = this.tmpV.subVectors(at, this.view.camera.position);
    const d = Math.max(1, to.length());
    const right = new THREE.Vector3().setFromMatrixColumn(this.view.camera.matrixWorld, 0);
    sfx.playAt(id, {
      ...o,
      gain: (o.gain ?? 1) * Math.min(1, 22 / d),
      pan: 0.8 * to.normalize().dot(right),
    });
  }

  /** The sound of rounds fired (one, or a burst's), starting `delay` seconds from now. Returns how long they take. */
  gunfire(
    rounds: Extract<BattleEventLike, { kind: "shot" }>[],
    at: THREE.Vector3 | undefined,
    gain = 1,
  ): number {
    const w = rounds[0]!.weapon,
      gun = GUN_SOUND[w];
    if (rounds[0]!.melee) return this.blow(rounds[0]!, at, gain);
    if (!gun) return 0;
    const pitch = () => 1 + (Math.random() - 0.5) * 0.08;
    // A machine gun's full burst is its own recording; a burst cut short, or any other gun, a round at a time.
    if (gun.burst && rounds.length === WEAPONS[w].burst && rounds.length > 1) {
      this.soundAt(gun.burst, at, { gain, rate: pitch() });
      return Math.max(sfx.duration(gun.burst) * 0.5, gun.every * rounds.length);
    }
    rounds.forEach((_, k) =>
      this.soundAt(gun.shot, at, { gain, rate: pitch(), delay: k * gun.every }),
    );
    return gun.every * rounds.length;
  }

  /** A blow's sound: where it lands if it lands, a swish from the striker if not. Returns how long it takes. */
  blow(
    e: Extract<BattleEventLike, { kind: "shot" }>,
    at: THREE.Vector3 | undefined,
    gain: number,
  ): number {
    const sounds = BLOW_SOUND[e.weapon];
    if (!sounds) return 0;
    const pitch = 1 + (Math.random() - 0.5) * 0.1;
    const struck = e.hits.length ? this.view.units.get(e.hits[0]!.unit)?.group.position : undefined;
    if (struck) {
      const id = sounds[Math.floor(Math.random() * sounds.length)]!;
      this.soundAt(id, struck, { gain, rate: pitch });
      return sfx.duration(id);
    }
    this.soundAt("swish", at, { gain, rate: pitch * (e.weapon === "claws" ? 0.8 : 1) });
    return sfx.duration("swish");
  }

  /** Shots fired out of sight: heard, not seen. */
  async hearShots(rounds: Extract<BattleEventLike, { kind: "shot" }>[], did: BattleEventLike[][]) {
    const s = this.view.units.get(rounds[0]!.unit);
    const at = s ? s.group.position.clone() : undefined;
    const took = this.gunfire(rounds, at, UNSEEN_GAIN);
    this.harm(rounds.flatMap((r) => r.hits));
    await Promise.all([
      took ? this.wait(Math.min(900, took * 1000 + 250)) : Promise.resolve(),
      ...did.map((d) => this.landed(d)),
    ]);
  }

  /**
   * What a round did, all at once as it lands: glass bursting, a door blown
   * in, the blast, the damage, a body falling. Resolves when the last is done.
   */
  landed(did: BattleEventLike[]): Promise<void> {
    return Promise.all(did.map((d) => this.play([d]))).then(() => undefined);
  }

  /** One shot, or a burst's rounds: lean out once, the tracers at the gun's rate of fire, then what each did. */
  async animateShots(
    rounds: Extract<BattleEventLike, { kind: "shot" }>[],
    did: BattleEventLike[][],
  ) {
    const e = rounds[0]!;
    const s = this.view.units.get(e.unit);
    if (!s) return;
    s.group.visible = s.group.visible || true;
    // Leaning round cover: out toward the corner the gun peeks round (the rules' muzzle).
    const back = await this.leanOut(s, e.lean, e.lean ? e.from : undefined);
    // The rounds leave from the rules' muzzle (at a lean, the corner, so a tracer never cuts the cover).
    const a = e.lean
      ? new THREE.Vector3(e.from.x, e.from.y, e.from.z)
      : new THREE.Vector3(s.group.position.x, e.from.y, s.group.position.z);
    s.group.rotation.y = -Math.atan2(e.aim.z - a.z, e.aim.x - a.x);
    void s.figure?.play(s.spec, e.melee ? "melee" : "fire");
    const every = rounds.length > 1 ? (GUN_SOUND[e.weapon]?.every ?? 0.1) : 0;
    this.gunfire(rounds, a);
    if (WEAPONS[e.weapon].blast) {
      // A rocket: a slow round you can watch, trailing a short flame.
      const end = new THREE.Vector3(e.rays[0]!.x, e.rays[0]!.y, e.rays[0]!.z);
      const rocket = new THREE.Mesh(this.view.boxGeo, this.view.lampMat);
      rocket.scale.set(0.12, 0.12, 0.12);
      this.view.scene.add(rocket);
      const trail = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([a, a]),
        new THREE.LineBasicMaterial({ color: 0xffb050, transparent: true, opacity: 0.8 }),
      );
      this.view.scene.add(trail);
      const len = a.distanceTo(end);
      let flown = 0,
        shed = 0;
      this.view.fx.muzzle(a, end.clone().sub(a).normalize(), false);
      await this.animate((dt) => {
        flown = Math.min(len, flown + dt * 45);
        const at = a.clone().lerp(end, len ? flown / len : 1);
        rocket.position.copy(at);
        // Smoke left hanging along its flight, a puff every 0.6 m.
        for (; shed < flown; shed += 0.6)
          this.view.fx.trail(a.clone().lerp(end, shed / (len || 1)));
        trail.geometry.setFromPoints([
          a.clone().lerp(end, Math.max(0, flown - 3) / (len || 1)),
          at,
        ]);
        return flown >= len;
      });
      this.view.scene.remove(rocket, trail);
      trail.geometry.dispose();
      (trail.material as THREE.Material).dispose();
      // What it did shows when it goes off (the blast, first of what it did).
      this.blastHits = e.hits;
      await Promise.all([this.landed(did[0] ?? []), back()]);
      return;
    }
    const FADE = 0.35;
    const live: { lines: THREE.Line[]; life: number }[] = [];
    let t = 0,
      next = 0;
    const landing: Promise<void>[] = [];
    const popups = (r: (typeof rounds)[number]) => {
      this.harm(r.hits);
      for (const h of r.hits) {
        const v = this.view.units.get(h.unit);
        if (v)
          this.popup(
            v.group.position,
            h.crit ? `Critical −${h.damage}` : `−${h.damage}`,
            h.crit ? "#ffd04a" : "#ff6a5a",
          );
      }
      const tg = r.target ? this.view.units.get(r.target) : undefined;
      if (tg && !r.hits.some((h) => h.unit === r.target))
        this.popup(tg.group.position, "Miss", "#c8c0a8");
    };
    await this.animate((dt) => {
      t += dt;
      // Each round's tracers when its time comes.
      while (next < rounds.length && t >= next * every) {
        const r = rounds[next]!;
        // The round is there at once: its hits, and what it broke and did.
        this.strike(r, a);
        popups(r);
        landing.push(this.landed(did[next] ?? []));
        const colour = r.melee ? 0xffffff : r.reaction ? 0xffb050 : 0xfff0c0;
        const lines = r.rays.map((ray) => {
          const l = new THREE.Line(
            new THREE.BufferGeometry().setFromPoints([a, new THREE.Vector3(ray.x, ray.y, ray.z)]),
            new THREE.LineBasicMaterial({ color: colour, transparent: true }),
          );
          this.view.scene.add(l);
          return l;
        });
        live.push({ lines, life: FADE });
        next++;
      }
      for (const g of live) {
        g.life -= dt;
        for (const l of g.lines)
          (l.material as THREE.LineBasicMaterial).opacity = Math.max(0, g.life / FADE);
      }
      return next >= rounds.length && live.every((g) => g.life <= 0);
    });
    for (const g of live)
      for (const l of g.lines) {
        this.view.scene.remove(l);
        l.geometry.dispose();
        (l.material as THREE.Material).dispose();
      }
    await Promise.all([this.wait(450), back(), ...landing]);
  }

  /**
   * Leaning out of cover to shoot or throw: the figure slides most of the way
   * toward the lean tile. Returns the step back in, to await after.
   */
  async leanOut(
    v: UnitView,
    lean?: Pt3,
    /** The gun's place (metres), if the rules put it somewhere particular: the figure leans most of the way to it. */
    gun?: { x: number; z: number },
  ): Promise<() => Promise<void>> {
    if (!lean) return () => Promise.resolve();
    const home = v.group.position.clone();
    const out = gun
      ? new THREE.Vector3(gun.x, home.y, gun.z).lerp(home, 0.25)
      : new THREE.Vector3(wc(lean.x), home.y, wc(lean.y)).lerp(home, 0.45);
    const slide = (a: THREE.Vector3, b: THREE.Vector3) => {
      let t = 0;
      return this.animate((dt) => {
        t = Math.min(1, t + dt * 6);
        v.group.position.lerpVectors(a, b, t * t * (3 - 2 * t));
        return t >= 1;
      });
    };
    await slide(home, out);
    return async () => {
      await this.wait(250);
      await slide(out, home);
    };
  }

  async animateDeath(id: string, text?: string) {
    const v = this.view.units.get(id);
    if (!v) return;
    if (text && v.group.visible)
      this.popup(v.group.position, text, text === "Torpor" ? "#ff8a6a" : "#e8c987");
    v.headHidden = true;
    // A drone shot down or gone off: gone (it leaves nothing to draw).
    if (v.spec.side === "drone") {
      v.group.visible = false;
      return void (await this.wait(250));
    }
    if (v.figure) {
      // Already down (one of ours bled out, a vampire in torpor finished): finished where it fell.
      if (v.figure.pose === "death" || v.figure.pose === "torpor")
        return void (await this.wait(500));
      // The fall plays out; the next event waits only for the body to reach the ground.
      void v.figure.play(v.spec, text === "Torpor" ? "torpor" : "death");
      await this.wait(1100);
      this.view.figures.bleed(v);
      this.soundAt("thud", v.group.position, {
        gain: v.group.visible ? 1 : UNSEEN_GAIN,
        rate: 1 + (Math.random() - 0.5) * 0.1,
      });
      await this.wait(200);
      return;
    }
    if (v.body.rotation.z > 1) return void (await this.wait(500)); // already lying: finished where it fell
    let t = 0;
    await this.animate((dt) => {
      t = Math.min(1, t + dt * 3);
      v.body.rotation.z = (t * Math.PI) / 2;
      v.body.position.y = t * LYING_Y;
      return t >= 1;
    });
    this.view.figures.bleed(v);
    // The body hits the ground (heard further off when out of sight).
    this.soundAt("thud", v.group.position, {
      gain: v.group.visible ? 1 : UNSEEN_GAIN,
      rate: 1 + (Math.random() - 0.5) * 0.1,
    });
    await this.wait(200);
  }

  /** An incendiary: an arc from the thrower, then the ground goes up. */
  async animateThrow(
    id: string,
    at: Pt3,
    tiles: Pt3[],
    lean?: Pt3,
    item?: "uv-flare" | "flashbang" | "strobe" | "sparkle" | "frag",
    hits: { unit: string; damage: number }[] = [],
    path?: { x: number; y: number; z: number }[],
  ) {
    const model = item ?? "incendiary";
    const loading = loadItems([model]); // on its way while the thrower winds up
    const v = this.view.units.get(id);
    const back = v ? await this.leanOut(v, lean) : () => Promise.resolve();
    const end = path?.[path.length - 1];
    const to = end
      ? new THREE.Vector3(end.x, end.y + 0.15, end.z)
      : new THREE.Vector3(wc(at.x), at.z * LEVEL_H + SLAB + 0.3, wc(at.y));
    if (v?.figure) {
      // Turn to the spot, wind up; the throw leaves the hand partway through the clip.
      v.group.rotation.y = -Math.atan2(to.z - v.group.position.z, to.x - v.group.position.x);
      void v.figure.play(v.spec, "throw");
      await this.wait(THROW_RELEASE);
    }
    const from = v ? v.group.position.clone().add(new THREE.Vector3(0, 1.6, 0)) : to.clone();
    // The thrown item's own model (public/assets/items/models/), a little larger than life to read
    // from the camera; a lamp-lit box only if the model failed to load.
    await loading;
    const ball = itemMesh(model) ?? new THREE.Mesh(this.view.boxGeo, this.view.lampMat);
    ball.scale.setScalar(ball.geometry === this.view.boxGeo ? 0.2 : THROWN_SCALE);
    this.view.scene.add(ball);
    let t = 0;
    if (path && path.length > 1) {
      // Its own flight (tactical/throwing.ts), in real time: a point every PATH_STEP seconds,
      // bounces and all, tumbling as it goes.
      const last = path.length - 1;
      await this.animate((dt) => {
        t = Math.min(last, t + dt / PATH_STEP);
        const i = Math.min(last - 1, Math.floor(t));
        const a = path[i]!,
          z = path[i + 1]!,
          f = t - i;
        ball.position.set(a.x + (z.x - a.x) * f, a.y + (z.y - a.y) * f, a.z + (z.z - a.z) * f);
        ball.rotation.x += dt * 9;
        ball.rotation.z += dt * 6;
        return t >= last;
      });
    } else
      await this.animate((dt) => {
        t = Math.min(1, t + dt * 1.6);
        ball.position.lerpVectors(from, to, t);
        ball.position.y += Math.sin(t * Math.PI) * 3.75;
        return t >= 1;
      });
    this.view.scene.remove(ball);
    if (item === "uv-flare") {
      // A UV flare: no bang, a violet glow where it lands.
      this.view.fx.flash(to, 0x9a5aff, 3);
      this.view.figures.setUv([...this.view.figures.uvLit(), ...tiles]);
      await Promise.all([this.wait(300), back()]);
      return;
    }
    if (item === "flashbang" || item === "strobe" || item === "sparkle") {
      // A flashbang's bang, a strobe's silent flicker: words where it went off, nothing left behind.
      if (item === "flashbang") {
        this.soundAt("explosion-grenade", to, { gain: 1.1, rate: 1.25 });
        this.view.fx.flash(to, 0xffffff, 7);
        this.view.fx.shake(0.15);
      } else if (item === "strobe") this.view.fx.flash(to, 0xf0f4ff, 3.5, 6);
      else this.view.fx.flash(to, 0xb07aff, 2.5, 3);
      this.popup(
        to.clone().add(new THREE.Vector3(0, 1, 0)),
        item === "flashbang" ? "BANG" : item === "sparkle" ? "UV" : "FLASH",
        "#f4f0d8",
      );
      await Promise.all([this.wait(400), back()]);
      return;
    }
    if (item === "frag") {
      // An M67: a sharp bang and a puff of smoke, nothing left burning; the harm over each it reached.
      this.soundAt("explosion-grenade", to, { gain: 1.4, rate: 1 + (Math.random() - 0.5) * 0.06 });
      this.view.fx.explosion(to, Math.max(1.2, Math.sqrt(tiles.length / Math.PI)), true);
      this.harm(hits);
      for (const h of hits) {
        const u = this.view.units.get(h.unit);
        if (u) this.popup(u.group.position, `−${h.damage}`, "#ff6a5a");
      }
      await Promise.all([this.wait(450), back()]);
      return;
    }
    // It goes off: the bang heard wherever the camera is, a little further than gunfire carries.
    this.soundAt("explosion-grenade", to, { gain: 1.3, rate: 1 + (Math.random() - 0.5) * 0.06 });
    // An incendiary: one big flame where it lies (tactical/battle.ts Flame).
    this.view.fx.explosion(to, 1.3, false);
    this.view.figures.setFire([...this.view.figures.fireTiles(), { ...at, size: FLAME_SIZE }]);
    this.view.figures.redrawWrecks(tiles);
    await Promise.all([this.wait(400), back()]);
  }

  /** When the last popup over each spot started (ms), so words over one spot follow one another. */
  readonly popped = new Map<string, number>();

  /** Floating words over a unit: rise, then fade. Over a spot that has words starting, a moment after them. */
  popup(at: THREE.Vector3, text: string, colour: string) {
    const key = `${Math.round(at.x)},${Math.round(at.y)},${Math.round(at.z)}`;
    const now = performance.now();
    const start = Math.max(now, (this.popped.get(key) ?? -Infinity) + 380);
    this.popped.set(key, start);
    if (start > now) {
      const where = at.clone();
      void this.wait(start - now).then(() => this.show(where, text, colour));
      return;
    }
    this.show(at, text, colour);
  }

  show(at: THREE.Vector3, text: string, colour: string) {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 96;
    const x = c.getContext("2d")!;
    x.font = "bold 54px ui-monospace, Menlo, monospace";
    x.textAlign = "center";
    x.lineWidth = 8;
    x.strokeStyle = "rgba(0,0,0,0.85)";
    x.strokeText(text, 256, 66);
    x.fillStyle = colour;
    x.fillText(text, 256, 66);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }),
    );
    sprite.scale.set(4.8, 0.9, 1);
    sprite.position.copy(at).add(new THREE.Vector3(0, 2.6, 0));
    sprite.renderOrder = 11;
    this.view.scene.add(sprite);
    let t = 0;
    this.anims.push((dt) => {
      t += dt;
      sprite.position.y += dt * 0.75;
      (sprite.material as THREE.SpriteMaterial).opacity = Math.max(
        0,
        1 - Math.max(0, t - 0.8) / 0.6,
      );
      if (t < 1.4) return false;
      this.view.scene.remove(sprite);
      tex.dispose();
      sprite.material.dispose();
      return true;
    });
  }

  /** Each frame: run the animations under way (an animation returns true when it's done). */
  update(dt: number) {
    if (this.anims.length) this.view.atmosphere.shadowsMoved();
    for (let i = this.anims.length - 1; i >= 0; i--)
      if (this.anims[i]!(dt)) this.anims.splice(i, 1);
  }
}
