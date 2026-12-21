# Builds the inventory items from code into one .blend, one object per item
# named by its ItemId (src/data/equipment.ts), all on the shared palette
# material (docs/design/item-art.md). scripts/export-items.py then exports
# each to public/assets/items/<id>.glb and renders its inventory icon.
#
# The rule each item follows:
#   * Real scale: 1 Blender unit = 1 metre. Builders work in millimetres.
#   * Held items (slot weapon): Z up, the muzzle (or the knife's tip) toward
#     -Y, the left side (the side the icon shows) toward +X. The origin is
#     the firing hand: the middle of the pistol grip. Child empties
#     <id>_muzzle (the bore's end, for flashes and tracers) and, on long
#     guns, <id>_support (where the other hand holds).
#   * Worn items (armour, helmet): the wearer faces -Y, Z up. Armour's
#     origin is the top of the shoulders on the body's centre line; the
#     helmet's is the centre of the shell (about the temples). They're
#     shaped as worn: the characters will wear these meshes.
#   * Carried items stand as they would on a table (magazines feed lips up,
#     the front toward -Y); the origin is the middle of their base.
#   * Weapons are modelled loaded (magazine, box or belt in).
#   * One material, the props palette (scripts/blender_kit.py): each face on
#     one swatch.
#
# Two builds from the same builders: the detailed one, for the icons, and the
# low-detail one (--low) for the game.
#
# /Applications/Blender.app/Contents/MacOS/Blender -b --python scripts/build-items.py -- \
#   ~/Documents/Blends/Vamps/battlescape/items.blend
# /Applications/Blender.app/Contents/MacOS/Blender -b --python scripts/build-items.py -- \
#   ~/Documents/Blends/Vamps/battlescape/items-low.blend --low
import math, os, sys
from contextlib import contextmanager
import bpy, bmesh
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import matrice  # noqa: E402
from blender_kit import Kit, make_images, make_material  # noqa: E402

args = sys.argv[sys.argv.index("--") + 1:]
BLEND = os.path.expanduser(args[0])
LOW = "--low" in args  # the in-game build: fewer sides, no fine detail
MM = .001


def hull2(pts):
    """The convex hull of 2D points (monotone chain), counter-clockwise."""
    pts = sorted(set(pts))
    if len(pts) < 3:
        return pts

    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, hi = [], []
    for p in pts:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0:
            lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(hi) >= 2 and cross(hi[-2], hi[-1], p) <= 0:
            hi.pop()
        hi.append(p)
    return lo[:-1] + hi[:-1]


def spow(v, p):
    return math.copysign(abs(v) ** p, v)


def smooth_tab(tab, v):
    """Lookup in [(key, value)] eased between keys (cosine), clamped at the ends."""
    if v <= tab[0][0]:
        return tab[0][1]
    for (a, fa), (b, fb) in zip(tab, tab[1:]):
        if v <= b:
            t = (1 - math.cos(math.pi * (v - a) / (b - a))) / 2
            return fa + (fb - fa) * t
    return tab[-1][1]


def lerp_tab(tab, v):
    """Piecewise-linear lookup in [(key, value)], clamped."""
    if v <= tab[0][0]:
        return tab[0][1]
    for (a, fa), (b, fb) in zip(tab, tab[1:]):
        if v <= b:
            return fa + (fb - fa) * (v - a) / (b - a)
    return tab[-1][1]


# Cartridges: case length, case radius, neck radius, bullet length (out of the case), bullet radius.
CART = {
    "9mm": (19.2, 4.9, 4.8, 10.5, 4.5),
    "556": (44.7, 4.8, 3.2, 12.7, 2.85),
    "762": (51.2, 6.0, 4.3, 20.0, 3.9),
    "338": (69.2, 7.45, 4.7, 24.3, 4.3),
}


class ItemKit(Kit):
    """Kit in a gun's design space, in millimetres: u forward along the bore
    from the rear of the item, z up, x toward the left side. Stored in metres
    with the muzzle toward -Y.

    low: the in-game build. Cylinders take at most 4 sides (under 7 mm
    radius: rounds, rods), 5 (barrels, tubes), 6 or 8 (big); curves take
    fewer sections; what's built in a `detail()` block, rail teeth, bores and
    belt links are left out."""

    def __init__(self, low=False):
        super().__init__()
        self.low = low

    @contextmanager
    def detail(self):
        """Geometry made in this block is fine detail: the low build drops it."""
        if not self.low:
            yield
            return
        keep = self.bm, self.uv
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new("UVMap")
        try:
            yield
        finally:
            self.bm.free()
            self.bm, self.uv = keep

    def cyl(self, sw, p0, p1, r0, r1=None, segs=8, smooth=True, rot=0.0):
        if self.low:
            r = max(r0, r1 or 0)
            segs = min(segs, 4 if r < .007 else 5 if r < .015 else 6 if r < .03 else 8)
        super().cyl(sw, p0, p1, r0, r1, segs=segs, smooth=smooth, rot=rot)

    def ring(self, sw, c, axis, r_out, r_in, w, segs=10):
        super().ring(sw, c, axis, r_out, r_in, w, segs=min(segs, 6) if self.low else segs)

    @staticmethod
    def P(x, u, z):
        return (x * MM, -u * MM, z * MM)

    def side(self, sw, w, pts, x=0):
        """A slab w thick (across x) from the convex hull of (u, z) points: a side-on profile."""
        prof = [(-u * MM, z * MM) for u, z in hull2(pts)]
        self.extrude_x(sw, (x - w / 2) * MM, (x + w / 2) * MM, prof)

    def bar(self, sw, u0, u1, z0, z1, w, x=0):
        self.box(sw, (x - w / 2) * MM, -u1 * MM, z0 * MM, (x + w / 2) * MM, -u0 * MM, z1 * MM)

    def tube(self, sw, u0, u1, z, r, r1=None, segs=12, x=0, smooth=True):
        """A cylinder (or cone) along the bore."""
        self.cyl(sw, self.P(x, u0, z), self.P(x, u1, z), r * MM, None if r1 is None else r1 * MM, segs=segs, smooth=smooth)

    def vcyl(self, sw, z0, z1, r, r1=None, segs=16, x=0, u=0):
        """A cylinder (or cone) standing up."""
        self.cyl(sw, self.P(x, u, z0), self.P(x, u, z1), r * MM, None if r1 is None else r1 * MM, segs=segs)

    def rod(self, sw, a, b, r, segs=6, smooth=True):
        """A cylinder between two (x, u, z) points."""
        self.cyl(sw, self.P(*a), self.P(*b), r * MM, segs=segs, smooth=smooth)

    def hexa(self, sw, pts):
        """A six-sided solid from 8 (x, u, z) points: one end's four, then the other's, same order."""
        self.hull(sw, [self.P(*p) for p in pts])

    def octo(self, sw, u0, u1, w, z0, z1, ch=.3, x=0):
        """An octagonal prism along the bore: handguards, forends, grips."""
        hw, c = w / 2, ch * min(w, z1 - z0)
        prof = [(x - hw + c, z0), (x + hw - c, z0), (x + hw, z0 + c), (x + hw, z1 - c),
                (x + hw - c, z1), (x - hw + c, z1), (x - hw, z1 - c), (x - hw, z0 + c)]
        self.extrude_y(sw, -u1 * MM, -u0 * MM, [(a * MM, b * MM) for a, b in prof])

    def curved_mag(self, sw, top, depth, w, length, bend=0, tilt=0, n=5, base=(6, 4, 9), base_sw="plastic_black"):
        """A box magazine from the middle of its top (u, z) down its spine for `length`, its front edge
        toward +u, curving forward by `bend` degrees (leaning `tilt` at the top). Every section, the base
        plate's too, is square to the spine. Returns the middle of the base."""
        if self.low:
            n = 2 if bend else 1
        u, z = top
        secs = []
        for i in range(n + 1):
            if i:
                am = math.radians(tilt + bend * (i - .5) / n)
                u += length / n * math.sin(am)
                z -= length / n * math.cos(am)
            secs.append((u, z, math.radians(tilt + bend * i / n)))

        def ends(u, z, a, half):
            return (u - math.cos(a) * half, z - math.sin(a) * half), (u + math.cos(a) * half, z + math.sin(a) * half)

        def slab(sw, sa, sb, ha, hb, h):
            (ra, fa), (rb, fb) = ends(*sa, ha), ends(*sb, hb)
            self.hexa(sw, [(-h, *ra), (h, *ra), (h, *fa), (-h, *fa), (-h, *rb), (h, *rb), (h, *fb), (-h, *fb)])
        for sa, sb in zip(secs, secs[1:]):
            slab(sw, sa, sb, depth / 2, depth / 2, w / 2)
        u, z, a = secs[-1]
        if not base:
            return (u, z, a)
        bd, bw, bh = base
        end = (u + math.sin(a) * bh, z - math.cos(a) * bh, a)
        slab(base_sw, (u - math.sin(a) * 2, z + math.cos(a) * 2, a), end, depth / 2 + bd / 2, depth / 2 + bd / 2, (w + bw) / 2)
        return end

    def pillow(self, sw, c, r, n=4.0, nu=24, nv=10, bulge=0.0):
        """A soft rounded box (a superquadric, exponent n: 2 an ellipsoid, higher boxier) centred on c
        (x, u, z) with half-sizes r (x, u, z); bulge swells the middle of its front and back. Smooth."""
        cx, cu, cz = c
        a, b, h = r
        if self.low:
            nu, nv = max(8, nu // 2), max(4, nv // 2)
        bm = self.bm
        rows = []
        for j in range(1, nv):
            psi = -math.pi / 2 + math.pi * j / nv
            cp = spow(math.cos(psi), 2 / n)
            row = []
            for i in range(nu):
                th = 2 * math.pi * i / nu
                x, z = a * cp * spow(math.cos(th), 2 / n), h * cp * spow(math.sin(th), 2 / n)
                u = b * spow(math.sin(psi), 2 / n) * (1 + bulge * (1 - (x / a) ** 2) * (1 - (z / h) ** 2))
                row.append(bm.verts.new(self.P(cx + x, cu + u, cz + z)))
            rows.append(row)
        faces = [bm.faces.new(rows[0]), bm.faces.new(rows[-1])]
        for ra, rb in zip(rows, rows[1:]):
            for i in range(nu):
                i2 = (i + 1) % nu
                faces.append(bm.faces.new((ra[i], ra[i2], rb[i2], rb[i])))
        self._paint(faces, sw, smooth=True)

    def cartridge(self, kind, u, z, x=0, link=False, forward=1):
        """A round lying along u, its base at u, the bullet toward +u (or -u with forward=-1)."""
        cl, cr, nr, bl, br = CART[kind]
        f = forward
        body = cl * (.82 if nr < cr and not self.low else 1)
        self.tube("brass", u, u + f * body, z, cr, segs=8, x=x)
        if nr < cr and not self.low:
            self.tube("brass", u + f * body, u + f * cl, z, cr, nr, segs=8, x=x)
        self.tube("copper", u + f * cl, u + f * (cl + bl), z, br, br * .25, segs=8, x=x)
        if link and not self.low:
            a, b = sorted((u + f * cl * .2, u + f * cl * .55))
            self.bar("iron", a, b, z - cr - 1, z + cr + 1, 2 * cr + 2.6, x=x)

    def grip(self, sw, u_rear, u_front, z_top, z_bot, w=30, rake=22, rake_rear=None):
        """A pistol grip raked back toward the bottom (degrees from vertical)."""
        h = z_top - z_bot
        dr = math.tan(math.radians(rake if rake_rear is None else rake_rear)) * h
        df = math.tan(math.radians(rake)) * h
        self.side(sw, w, [(u_rear, z_top), (u_front, z_top), (u_front - df, z_bot + 4), (u_front - df - 4, z_bot),
                          (u_rear - dr + 4, z_bot), (u_rear - dr, z_bot + 4)])
        return ((u_rear + u_front - (dr + df) / 2) / 2, (z_top + z_bot) / 2)

    def guard(self, sw, u_rear, u_front, z_bot, z_top, w=10, t=6, trig=None, trig_sw="iron"):
        """A trigger guard (bottom bar, front post) and a trigger at u = trig."""
        self.side(sw, w, [(u_rear, z_bot + t), (u_rear + 6, z_bot), (u_front, z_bot), (u_front, z_bot + t)])
        self.side(sw, w, [(u_front - t, z_bot), (u_front, z_bot), (u_front, z_top), (u_front - t, z_top)])
        if trig is not None:
            self.side(trig_sw, 6, [(trig, z_top), (trig + 5, z_top), (trig + 1, z_bot + t + 3), (trig - 3, z_bot + t + 5)])

    def rail(self, u0, u1, z, w=21, pitch=10, sw="black_paint", down=False):
        """A Picatinny rail from z: a base and its cross-slots' teeth (up, or down under a handguard)."""
        s = -1 if down else 1
        if self.low:
            self.bar(sw, u0, u1, *sorted((z, z + s * 8)), w)
            return
        self.bar(sw, u0, u1, *sorted((z, z + s * 5)), w)
        u = u0 + 2
        while u + pitch / 2 < u1 - 1:
            self.bar(sw, u, u + pitch / 2, *sorted((z + s * 5, z + s * 9.5)), w)
            u += pitch

    def bore(self, u, z, r, x=0):
        """A dark disc a hair beyond the muzzle face: the bore seen end on."""
        if self.low:
            return
        self.tube("glass_dark", u, u + .6, z, r, segs=10, x=x)


# ---------------------------------------------------------------- items
ITEMS = []  # (id, builder, view, base): base is the ItemId whose grid size the icon takes


def item(view="side"):
    def deco(fn):
        name = fn.__name__.replace("_", "-")
        ITEMS.append((name, fn, view, name))
        return fn
    return deco


# Magazines, as the guns carry them: (depth, width, length, bend, tilt, base).
MAGS = {
    "glock": (32, 22, 113, 0, 0, (4, 3, 9)),
    "mpx": (38, 25, 138, 7, 2, (5, 4, 9)),
    "stanag": (64, 24, 192, 20, 6, (6, 4, 10)),
    "sr25": (88, 27, 150, 6, 3, (6, 4, 10)),
}


def mag(k, kind, top, sw="plastic_black"):
    d, w, ln, bend, tilt, base = MAGS[kind]
    return k.curved_mag(sw, top, d, w, ln, bend, tilt, base=base)


def eotech(k, u0, z):
    """A holographic sight (EOTech EXPS3 class) on a rail top at z, u0 its rear: 96 mm long, 58 wide,
    64 high. The battery lies across the front; the hood and its window are toward the eye."""
    k.bar("black_paint", u0 + 6, u0 + 90, z, z + 12, 36)
    with k.detail():
        k.bar("black_paint", u0 + 24, u0 + 38, z + 2, z + 10, 5, x=21)
        k.bar("black_paint", u0 + 62, u0 + 76, z + 2, z + 10, 5, x=21)
    k.side("black_paint", 50, [(u0, z + 12), (u0 + 96, z + 12), (u0 + 96, z + 28), (u0 + 92, z + 32), (u0, z + 30)])
    k.tube("black_paint", u0 + 66, u0 + 90, z + 22, 11, segs=10, x=0)
    for x in (-24, 24):
        k.side("black_paint", 6, [(u0, z + 30), (u0 + 66, z + 30), (u0 + 58, z + 60), (u0 + 4, z + 58)], x=x)
    k.side("black_paint", 54, [(u0 + 2, z + 55), (u0 + 60, z + 56), (u0 + 56, z + 64), (u0 + 4, z + 64)])
    k.bar("glass_light", u0 + 32, u0 + 34, z + 32, z + 55, 42)
    with k.detail():
        for i in range(2):  # the buttons, on the back face under the hood
            k.bar("rubber", u0 - 2, u0, z + 15 + i * 8, z + 20 + i * 8, 10)


@item()
def knife(k, flat="black_paint", edge="steel"):
    """A KA-BAR-style fighting knife: 302 mm, a 178 mm clip-point blade, stacked-leather handle."""
    k.side("iron", 24, [(0, -12), (3, -15), (9, -15), (11, -12), (11, 12), (9, 15), (3, 15), (0, 12)])
    if k.low:
        k.octo("leather", 11, 113, 23, -14, 14)
    for i in range(0 if k.low else 6):  # leather washers, a slight swell in the middle
        u0, u1 = 11 + i * 17, 11 + (i + 1) * 17
        s = 1 + .08 * math.sin(math.pi * (i + .5) / 6)
        k.octo("leather", u0, u1 - 1.2, 22 * s, -13.5 * s, 13.5 * s)
        k.octo("wood_dark", u1 - 1.2, u1, 21 * s, -13 * s, 13 * s)
    k.side("iron", 9, [(113, -21), (119, -21), (119, 22), (113, 22), (112, 0)])
    # The blade: a flat with a ground bevel to the edge, station by station (u, spine, grind line, edge).
    st = [(119, 12, -5, -22), (200, 12, -5, -21.5), (240, 12, -4.5, -20), (268, 7.5, -4, -16.5), (290, 2, -3, -9.5), (302, -1, -1.5, -2)]
    for (ua, sa, ga, ea), (ub, sb, gb, eb) in zip(st, st[1:]):
        ha, hb = 2.6 if ua < 290 else 1.6, 2.6 if ub < 290 else .3
        k.hexa(flat, [(-ha, ua, ga), (ha, ua, ga), (ha, ua, sa), (-ha, ua, sa),
                      (-hb, ub, gb), (hb, ub, gb), (hb, ub, sb), (-hb, ub, sb)])
        k.hexa(edge, [(-ha, ua, ga), (ha, ua, ga), (.35, ua, ea), (-.35, ua, ea),
                         (-hb, ub, gb), (hb, ub, gb), (.2, ub, eb), (-.2, ub, eb)])
    return dict(grip=(0, 62, 0), muzzle=(0, 302, -2))


@item()
def crossbow(k):
    """A compact recurve crossbow (after the Barnett and Excalibur compacts): 760 mm, cocked, a bolt on
    the rail, a 1-4x scope; the limbs stand out across x and the string is drawn back to the latch."""
    rz = 150  # the top of the flight rail, where the bolt lies
    # Butt and stock, a thumbhole cut under the comb.
    k.side("rubber", 42, [(0, 60), (12, 58), (12, 170), (0, 168)])
    k.side("plastic_black", 40, [(12, 58), (150, 96), (230, 110), (230, rz - 4), (12, 172)])
    k.side("black_paint", 34, [(200, 110), (720, 118), (720, rz), (200, rz)])  # the barrel and its rail
    k.side("plastic_black", 40, [(380, 92), (640, 100), (640, 120), (380, 118)])  # the fore-grip
    with k.detail():
        k.bar("iron", 230, 700, rz - 2, rz, 6)  # the flight groove's edges
    # The riser, the limbs (recurved, swept back), the foot stirrup.
    k.side("black_paint", 60, [(690, 96), (760, 104), (760, 170), (690, 168)])
    for sx in (-1, 1):
        k.hexa("plastic_black", [(sx * 28, 744, 128), (sx * 28, 768, 128), (sx * 28, 768, 160), (sx * 28, 744, 160),
                                 (sx * 220, 722, 132), (sx * 220, 738, 132), (sx * 220, 738, 154), (sx * 220, 722, 154)])
        k.hexa("plastic_black", [(sx * 220, 722, 132), (sx * 220, 738, 132), (sx * 220, 738, 154), (sx * 220, 722, 154),
                                 (sx * 290, 742, 136), (sx * 290, 752, 136), (sx * 290, 752, 150), (sx * 290, 742, 150)])
        k.rod("linen", (sx * 288, 744, 143), (0, 330, rz + 4), 1.6, segs=4)  # the string, drawn
        k.rod("iron", (sx * 30, 762, rz + 4), (sx * 30, 750, rz + 4), 3, segs=6)  # limb bolts
    k.side("black_paint", 12, [(760, 100), (810, 96), (812, 106), (770, 112)])
    k.side("black_paint", 12, [(770, 160), (812, 166), (810, 176), (760, 172)])
    k.side("black_paint", 12, [(800, 96), (812, 96), (812, 176), (800, 176)])
    # The latch box, the safety, the grip and the guard.
    k.side("black_paint", 36, [(300, rz - 6), (380, rz - 6), (380, rz + 18), (306, rz + 18)])
    with k.detail():
        k.bar("safety_yellow", 330, 344, rz + 18, rz + 24, 10)
    cu, cz = k.grip("plastic_black", 248, 296, 108, 10, w=30, rake=20)
    k.guard("black_paint", 290, 350, 84, 108, w=10, t=6, trig=312)
    # The scope on its rings.
    k.tube("black_paint", 360, 560, rz + 58, 13, segs=12)
    k.tube("black_paint", 340, 380, rz + 58, 17, 13, segs=12)
    k.tube("black_paint", 540, 590, rz + 58, 13, 19, segs=12)
    k.tube("glass_dark", 589, 591, rz + 58, 17, segs=12)
    for u in (400, 520):
        k.bar("black_paint", u, u + 16, rz + 18, rz + 50, 22)
    # The bolt on the rail: shaft, vanes, the haemolytic head past the riser.
    bolt_on_rail(k, 330, rz + 5)
    return dict(grip=(0, cu, cz), muzzle=(0, 800, rz + 5), support=(0, 520, 100))


def bolt_on_rail(k, u0, z):
    """A 330 mm bolt lying along the rail from u0, nock back."""
    k.tube("aluminium", u0, u0 + 300, z, 4.2, segs=8)
    k.tube("signal_red", u0 + 300, u0 + 316, z, 5, 4.2, segs=8)
    k.tube("steel", u0 + 316, u0 + 334, z, 5, .5, segs=8)
    with k.detail():
        for a in (90, 210, 330):
            x, h = 10 * math.cos(math.radians(a)), 10 * math.sin(math.radians(a))
            k.rod("plastic_grey", (x * .4, u0 + 8, z + h * .4), (x, u0 + 50, z + h), 1, segs=3)


def glock(k, sd):
    """G19 Gen5, with the same compact frame for both slide variants."""
    slide, frame, dark = "iron", "asphalt", "rubber"
    # Chamfered slide, with a rolled nose and a narrow seam over the frame.
    k.octo(slide, 1, 173, 25.5, 102, 125, .12)
    k.octo(slide, 172, 175, 24, 102.5, 124.5, .16)
    k.octo(slide, 174, 176, 22, 103, 124, .22)
    k.octo(dark, 0, 2, 21, 103, 123, .18)
    k.bar(dark, 2, 174, 101, 102.3, 25)
    for start in (11, 131):
        for i in range(6):
            u = start+i*5.6
            k.bar(dark, u, u+2.4, 103, 122, 26)
            for sign in (-1, 1):
                k.extrude_z(slide, [(sign*x*MM, -d*MM) for x, d in
                                   ((12.6, u+1.9), (13.4, u+2.7), (12.6, u+3.2))], .103, .122)
    k.bar("black_paint", 62, 100, 124.6, 125.3, 18)
    k.bar("black_paint", 64, 100, 111, 122, 1, x=-12.6)
    k.tube("black_paint", 174, 177, 112, 6.4, segs=18)
    k.tube(dark, 173, 176.5, 104, 3.2, segs=12)
    if sd:
        k.tube(slide, 176, 191, 112, 6.8, segs=14)
        k.tube("black_paint", 189, 205, 112, 15, 18, segs=20)
        k.tube("asphalt", 204, 373, 112, 19, segs=24)
        k.tube("black_paint", 372, 381, 112, 19, 17, segs=24)
        for u in (205, 208, 211, 214, 229, 337, 362, 365, 368):
            k.tube(dark, u, u+1.7, 112, 19.3, segs=24)
    k.bore(381 if sd else 177, 112, 4.5)
    sight = 136 if sd else 129
    k.side("black_paint", 19, [(7, 124), (20, 124), (18, sight), (10, sight)])
    k.side("black_paint", 4, [(163, 124), (171, 124), (170, sight), (166, sight)])
    k.bar("paint_white", 166, 169, sight-2.7, sight-.6, 4.4)

    # A scooped tang, rounded backstrap and flared heel. Preserve the recess
    # between the front strap and guard when extruding the outline.
    gun_profile(k, frame, 29, [(-2, 101), (101, 101), (101, 87), (82, 86), (74, 81),
                               (68, 66), (65, 61), (60, 59), (55, 50), (47, 29),
                               (44, 16), (44, 9), (39, 7), (-6, 10), (-10, 16),
                               (-6, 29), (8, 56), (14, 72), (15, 81), (12, 88),
                               (6, 92), (-2, 93)])
    k.bar(frame, 99, 173, 88, 101, 27)
    k.bar(dark, 134, 171, 92, 94, 27.4)
    k.bar(frame, 107, 162, 86, 89, 22)
    k.bar(frame, 166, 173, 86, 89, 22)
    k.side("plastic_black", 31, [(-4, 10), (43, 8), (39, 0), (0, 3)])
    k.side(dark, 32, [(-4, 10), (42, 7), (42, 9), (-4, 12)])
    gun_profile(k, frame, 15, [(61, 59), (71, 64), (79, 63), (103, 64), (109, 67),
                               (111, 73), (111, 81), (107, 86), (99, 88), (128, 90),
                               (120, 86), (117, 80), (117, 67), (119, 58), (82, 57),
                               (75, 58), (68, 61)])
    gun_profile(k, dark, 8, [(75, 89), (86, 89), (85, 79), (91, 70), (88, 68),
                            (78, 75), (75, 81)])
    k.side("iron", 3, [(84, 80), (91, 71), (93, 72), (87, 81)])
    # Stippled panels and the small raised controls interrupt the black polymer.
    for s in (-1, 1):
        k.side("black_paint", 1, [(0, 18), (35, 16), (53, 66), (22, 69)], x=14.5*s)
        for row in range(13):
            for col in range(9):
                u = 3+col*3.6+row*1.65+(row%2)*1.2
                k.bar("asphalt", u, u+1.4, 20+row*3.6, 21.4+row*3.6, .6, x=15*s)
        k.side(dark, 2, [(50, 68), (61, 65), (63, 73), (53, 76)], x=s*15)
        k.bar("black_paint", 50, 61, 94, 102, 3, x=s*15)
        for z in (95, 97, 99):
            k.bar(slide, 51, 60, z, z+.8, 1, x=s*16.5)
        k.side("iron", 2, [(92, 100), (97, 100), (100, 90), (95, 90)], x=s*14.5)
        k.rod(dark, (s*14, 83, 91), (s*15, 83, 91), 2.3, segs=10)
    # Both variants share the original firing-hand pivot.
    cu = 52.5 - 21*(math.tan(math.radians(18))+math.tan(math.radians(22)))
    return dict(grip=(0, cu, 51), muzzle=(0, 381 if sd else 177, 112))


@item()
def pistol(k):
    return glock(k, False)


@item()
def pistol_sd(k):
    return glock(k, True)


@item()
def smg(k):
    return mpx(k, False)


@item()
def smg_sd(k):
    return mpx(k, True)


def mpx(k, sd):
    """Eight-inch MPX with the game's compact stock and short magazine."""
    muzzle = 700 if sd else 540
    markers = dict(grip=(0, 190-43*math.tan(math.radians(24)), 43),
                   muzzle=(0, muzzle, 137), support=(0, 410, 110))
    if k.low:
        return markers
    black, metal, dark = "black_paint", "iron", "rubber"

    # Retracting cheek rails and scalloped butt.
    gun_profile(k, dark, 39, [(0,51),(13,49),(18,61),(18,146),(12,154),(0,152)])
    gun_profile(k, "plastic_black", 35, [(12,52),(34,60),(43,105),(62,119),(62,151),(12,154)])
    for z in range(58,151,8):
        k.bar("asphalt", 0, 11, z, z+3, 41)
    k.octo(black, 105, 132, 46, 100, 155, ch=.13)
    for sign in (-1, 1):
        k.bar(metal, 38, 193, 119, 132, 6, x=sign*21)
        k.bar(black, 55, 190, 121, 125, 1, x=sign*24)
        for u in (33,117):
            mg_pin(k, u, 137, sign*(18 if u==33 else 23), 6, dark)
    # Upper, rail, charging handle and folded sights.
    k.octo(black, 129, 315, 37, 111, 161, ch=.21)
    k.octo(metal, 136, 311, 39, 143, 158, ch=.28)
    k.bar(black, 125, 142, 149, 158, 53)
    k.rail(132, 479, 160, sw=metal)
    for u in (141,447):
        k.side(black, 27, [(u,168),(u+30,168),(u+24,176),(u+4,176)])
        mg_pin(k, u+9, 173, 14, 4)
    k.bar(dark, 242, 301, 122, 144, 39)
    k.bar(metal, 247, 294, 126, 141, 40)
    k.bar(black, 281, 293, 126, 139, 41)
    k.tube(metal, 239, 302, 120, 2.5, x=20)
    k.side(black, 46, [(225,121),(239,120),(239,144),(231,144)])
    # Two rows of inset vents and the keyhole-shaped side slots.
    k.octo(metal, 307, 480, 48, 106, 161, ch=.24)
    for sign in (-1, 1):
        for i in range(9):
            u = 316+i*18
            mg_pin(k, u+3, 134, sign*24, 5, dark)
            k.bar(dark, u+3, u+13, 131, 137, 2, x=sign*24)
            for z in (112,151):
                k.side(dark, 4, [(u,z),(u+10,z),(u+15,z+6),(u+5,z+6)], x=sign*20)
    k.bar(black, 310, 476, 104, 108, 20)
    k.side("plastic_black", 20, [(434,105),(456,105),(455,85),(449,87)])
    k.tube(metal, 478, 504, 137, 9)
    if sd:
        k.tube(black, 500, 516, 137, 14, 18, segs=24)
        k.tube("asphalt", 516, 695, 137, 18, segs=24)
        for u in (518,524,530,536,673,679,685,691):
            k.tube(black, u, u+3, 137, 18.4, segs=24)
        k.tube(black, 695, 700, 137, 18, 15, segs=24)
    else:
        k.tube(black, 497, 540, 137, 11)
        k.tube(metal, 500, 506, 137, 12)
        k.bar(dark, 514, 540, 134, 140, 23)
    k.bore(muzzle, 137, 5)

    gun_profile(k, black, 32, [(130,114),(313,114),(302,96),(309,57),(254,51),
                               (250,85),(172,85),(158,95),(133,101)])
    k.side(metal, 36, [(250,58),(307,64),(310,55),(252,49)])
    k.side("asphalt", 35, [(256,65),(301,70),(295,99),(255,100)])
    for u,z,r in ((151,106,4),(183,99,6),(219,105,3),(245,98,5),(297,106,4)):
        mg_pin(k, u, z, 17, r)
    k.bar(metal, 166, 185, 96, 102, 4, x=20)
    k.bar(metal, 236, 259, 98, 104, 4, x=19)
    gun_profile(k, dark, 30, [(164,92),(212,87),(202,62),(176,10),
                                         (177,2),(132,0),(135,20),(166,73)])
    k.side(dark, 32, [(144,12),(169,14),(193,65),(170,68)])
    for i in range(9):
        k.bar("asphalt", 145+i*2.7, 170+i*2.7, 14+i*6, 16+i*6, 33)
    k.guard(black, 196, 254, 55, 86, trig=221)
    # Curved magazine with recessed ribs and a sloped floorplate.
    gun_profile(k, metal, 26, [(261,58),(295,62),(307,19),(327,-27),
                               (294,-41),(274,8)])
    for u in (265,273,281):
        gun_profile(k, black, 27, [(u,55),(u+5,56),(u+17,14),(u+37,-29+(u-266)*.38),
                                   (u+32,-31+(u-266)*.38),(u+12,12)])
    k.side(dark, 30, [(289,-36),(328,-20),(332,-30),(293,-46)])
    return markers


def hk416(k, sd):
    """HK416 D14.5RS profile (HK operator’s manual, fig. 4), extended stock, game optic and folded sights."""
    bz, top = 185, 212
    # Keep the original rig datum even though the grip now has a flared heel.
    cu = 361 - 50 * math.tan(math.radians(23))
    muzzle = 1008 if sd else 872
    markers = dict(grip=(0, cu, 80), muzzle=(0, muzzle, bz), support=(0, 650, 155))
    if k.low:
        return markers

    def pin(u, z, x, r, sw="iron"):
        k.rod(sw, (x - 2, u, z), (x + 2, u, z), r, segs=12)

    # Telescoping stock: canted pad, slim web, cheekpiece, ribbing and release lever.
    k.side("rubber", 43, [(0, 205), (12, 208), (25, 68), (11, 65)])
    k.side("plastic_black", 23, [(12, 200), (162, 181), (144, 150),
                                  (32, 80), (22, 78)])
    k.side("rubber", 25, [(32, 142), (106, 142), (35, 100)])
    k.side("iron", 29, [(35, 92), (41, 92), (134, 150), (119, 150)])
    k.side("black_paint", 30, [(84, 98), (86, 138), (128, 138)])
    k.side("plastic_black", 28, [(84, 98), (147, 141), (164, 157), (87, 138)])
    k.bar("iron", 122, 134, 126, 153, 17)
    k.tube("iron", 195, 280, bz, 15.5)
    k.tube("black_paint", 251, 270, bz, 19)
    k.octo("plastic_black", 12, 226, 50, 158, 204, ch=.26)
    for sign in (-1, 1):
        k.bar("rubber", 24, 213, 171, 185, 2, x=25*sign)
        k.bar("iron", 24, 216, 187, 190, 3, x=25*sign)
        for u in range(29, 218, 34):
            k.bar("plastic_black", u, u+5, 165, 192, 4, x=26*sign)
    k.bar("black_paint", 42, 64, 127, 135, 28)
    k.bar("plastic_black", 12, 170, 151, 160, 31)

    # Stepped upper and lower. Side controls sit proud of the receiver.
    k.octo("black_paint", 274, 497, 36, 162, top, ch=.28)
    k.octo("iron", 282, 490, 39, 174, 201, ch=.17)
    k.bar("black_paint", 305, 389, 175, 183, 3, x=20)
    k.bar("rubber", 283, 483, 166, 171, 3, x=18)
    k.bar("black_paint", 269, 315, 197, 205, 43)
    k.bar("rubber", 264, 282, 195, 208, 52)
    k.side("black_paint", 34, [(262, 184), (267, 158), (322, 144), (332, 130),
                               (478, 130), (486, 163), (279, 174)])
    k.side("iron", 37, [(408, 164), (486, 164), (485, 102), (415, 100)])
    k.bar("black_paint", 412, 490, 95, 104, 41)
    k.bar("black_paint", 404, 488, 159, 166, 41)
    k.bar("rubber", 412, 484, 107, 155, 2, x=19)
    # Small pale receiver markings and the red selector index.
    for u, z, length in [(424, 146, 48), (424, 140, 35)]:
        k.bar("enamel_grey", u, u+length, z, z+2.5, 1, x=20.5)
    # Block lettering on the magazine well.
    for u in (442, 448, 458):
        k.bar("plastic_grey", u, u+3, 114, 129, 1, x=20.5)
    k.bar("plastic_grey", 449, 460, 120, 123, 1, x=20.5)
    for end in (114, 129):
        k.side("plastic_grey", 1, [(444, 120), (444, 124), (436, end), (431, end)], x=20.5)
    for u, z in [(302, 158), (397, 142), (479, 156), (497, 188)]:
        pin(u, z, 19, 4)
    pin(352, 148, 19, 7, "enamel_grey")
    k.bar("plastic_black", 332, 354, 145, 151, 5, x=21)
    k.bar("signal_red", 345, 353, 157, 160, 2, x=18)
    k.bar("iron", 391, 409, 161, 183, 6, x=20)
    k.bar("black_paint", 397, 403, 144, 162, 6, x=20)
    k.bar("iron", 424, 460, 168, 175, 3, x=18)

    # Full-height quad rail. The distinct dark slots remain legible in the small icon.
    k.octo("black_paint", 490, 699, 49, 156, top, ch=.25)
    k.rail(280, 699, top)
    k.rail(498, 697, 156, down=True)
    for sign in (-1, 1):
        k.bar("rubber", 493, 697, 175, 194, 6, x=26*sign)
        for u in range(500, 694, 10):
            k.bar("iron", u, u+6, 175, 194, 5, x=30*sign)
            k.bar("plastic_black", u, u+6, 176, 191, 2, x=32*sign)
        for u in range(520, 678, 18):
            for z in (167, 201):
                k.bar("rubber", u, u+12, z-3, z+3, 2, x=23*sign)
        for u in (511, 680):
            pin(u, 167, 25*sign, 8)
            pin(u, 167, 27*sign, 4, "rubber")
    for u in (290, 654):
        k.bar("black_paint", u, u+39, 221, 229, 24)
        pin(u+30, 227, 12, 6)
    eotech(k, 362, 221.5)
    pin(441, 244, 26, 12)
    pin(441, 244, 29, 9, "rubber")
    for u in (376, 407):
        pin(u, 258, 27, 4)
    k.bar("rubber", 369, 422, 234, 248, 3, x=26)

    k.tube("iron", 695, 717, bz, 16)
    k.tube("iron", 715, 826, bz, 10)
    for u in (716, 746, 811):
        k.tube("black_paint", u, u+7, bz, 11.5)
    if sd:
        k.tube("black_paint", 820, 840, bz, 20, segs=16)
        k.tube("black_paint", 840, 1000, bz, 22, segs=16)
        k.tube("black_paint", 1000, 1008, bz, 22, 19, segs=16)
    else:
        k.tube("black_paint", 824, 872, bz, 12)
        for u in (826, 834, 865):
            k.tube("iron", u, u+4, bz, 13)
        for angle in range(0, 181, 45):
            a = math.radians(angle)
            k.tube("rubber", 842, 862, bz+11*math.sin(a), 2.2, x=11*math.cos(a))
    k.bore(muzzle, bz, 4)

    k.side("rubber", 31, [(317, 134), (371, 134), (363, 104), (335, 27),
                                  (281, 43), (326, 110)])
    k.side("rubber", 34, [(280, 43), (335, 26), (336, 34), (284, 51)])
    for i in range(6):
        u, z = 323-i*4, 99-i*9
        k.side("iron", 33, [(u, z), (u+28, z-8), (u+29, z-5), (u+1, z+3)])
    k.guard("black_paint", 358, 420, 98, 132, w=13, t=6, trig=386)
    mag(k, "stanag", (445, 165), "iron")
    # Stamped magazine ribs follow the same five curved sections as the loose magazine.
    depth, _, length, bend, tilt, _ = MAGS["stanag"]
    u, z = 445, 165
    for i in range(5):
        a = math.radians(tilt + bend*i/5)
        b = a + math.radians(bend/5)
        v = u + length/5*math.sin((a+b)/2)
        h = z - length/5*math.cos((a+b)/2)
        for offset in (-depth/3, 0, depth/3):
            k.side("rubber", 26, [(p+d*math.cos(t), q+d*math.sin(t))
                                       for p, q, t in [(u,z,a), (v,h,b)]
                                       for d in (offset-3, offset+3)])
        u, z = v, h
    return markers


@item()
def rifle(k):
    return hk416(k, False)


@item()
def rifle_sd(k):
    return hk416(k, True)


def shotgun_action(k, semi):
    """Common small parts of the two 12-gauge actions, in the firing-hand frame."""
    black, steel, dark = "black_paint", "iron", "rubber"
    z, tip, cap = (158, 1010, 997) if semi else (160, 1003, 953)
    k.tube(steel, 509, tip, z, 11.5, 10.5, segs=18)
    k.bore(tip, z, 9)
    k.tube(black, 513, cap-18, z-32, 13, segs=16)
    k.tube(steel, cap-20, cap, z-32, 15, 13, segs=16)
    for u in range(cap-16, cap-2, 3):
        k.tube(black, u, u+1, z-32, 15, segs=16)
    for u in ((742, 966) if semi else (916,)):
        k.octo(black, u, u+14, 29, z-48, z+10, .34)
        mg_pin(k, u+7, z-15, 14, 4)
    # Recessed bolt face and the pins visible on the right side.
    x = 18 if semi else 17
    port = 417 if semi else 421
    gun_profile(k, dark, 2, [(port, z-9), (port+4, z-14), (499, z-14),
                             (503, z-10), (503, z+8), (port+5, z+8), (port, z+4)], x=x)
    k.bar(steel, port+4, 500, z-10, z+5, 2, x=x+1)
    k.bar(black, port+10, 498, z-9, z-6, 2, x=x+2)
    for u in (353, 447, 490):
        mg_pin(k, u, 124, x, 3, dark)
    k.guard(black, 340 if semi else 352, 417 if semi else 427, 81, 116, w=13, t=6,
            trig=371 if semi else 386)
    k.bar(black, 307, 423, 106, 117, 24)
    for i in range(8):
        u = (296 if semi else 308) + i*3
        k.bar(dark, u-18, u+15, 30+i*8, 33+i*8, 33)
    return dict(muzzle=(0, tip, z), support=(0, 640 if semi else 665, z-52))


@item()
def shotgun(k):
    """Mossberg 590 with olive six-position furniture and a ribbed pump."""
    olive, black = "olive", "black_paint"
    anchors = shotgun_action(k, False)
    k.side("rubber", 43, [(70, 22), (80, 18), (94, 26), (87, 155), (70, 152)])
    gun_profile(k, olive, 38, [(86, 23), (117, 39), (110, 56), (103, 104),
                               (232, 119), (250, 135), (248, 168), (84, 155)])
    gun_profile(k, olive, 22, [(100, 49), (150, 53), (188, 93), (226, 98),
                               (236, 124), (223, 123), (216, 109), (181, 104),
                               (143, 65), (99, 62)])
    k.tube(black, 242, 303, 150, 15, segs=14)
    for u in range(117, 239, 19):
        k.side("ranger", 40, [(u, 110+(u-117)*.1), (u+8, 111+(u-117)*.1),
                              (u+4, 155+(u-117)*.075), (u-3, 154+(u-117)*.075)])
    mg_pin(k, 105, 105, 20, 9, black)
    mg_pin(k, 105, 105, 22, 4)
    k.side(black, 40, [(285, 130), (316, 112), (355, 119), (346, 175), (285, 166)])
    k.side("iron", 34, [(310, 114), (520, 114), (520, 177), (373, 177), (342, 173), (310, 157)])
    k.bar(black, 332, 353, 172, 179, 12)
    cu, cz = k.grip(olive, 314, 362, 108, 10, w=32, rake=21)
    k.side(olive, 35, [(274, 9), (276, 22), (329, 21), (332, 8)])
    k.bar(black, 512, 596, 129, 135, 34)
    k.octo(olive, 560, 770, 48, 102, 148, .28)
    for u in range(591, 739, 10):
        k.octo("ranger", u, u+4, 51, 100, 149, .28)
    for u in (558, 761):
        k.octo(olive, u, u+11, 52, 99, 149, .3)
    k.bar(black, 979, 998, 169, 173, 7)
    k.tube("brass", 986, 992, 175, 3, segs=8)
    return dict(grip=(0, cu, cz), **anchors)


@item()
def shotgun_semi(k):
    """Benelli M4 with the telescoping skeleton stock and raised comb."""
    black, polymer = "black_paint", "plastic_black"
    anchors = shotgun_action(k, True)
    k.side("rubber", 43, [(0, 117), (22, 120), (31, 5), (7, -3)])
    gun_profile(k, polymer, 32, [(18, 119), (55, 123), (55, 115), (31, 111),
                                 (35, 63), (64, 63), (48, 42), (36, 7), (24, 4)])
    k.rod(black, (0, 30, 49), (0, 302, 120), 11, segs=16)
    k.rod("iron", (0, 32, 49), (0, 194, 92), 15, segs=14)
    k.side(polymer, 41, [(53, 119), (58, 89), (77, 71), (128, 79), (219, 130), (222, 142)])
    mg_pin(k, 145, 102, 21, 12, black)
    mg_pin(k, 145, 102, 23, 8)
    k.side(black, 36, [(282, 111), (293, 139), (350, 171), (361, 175), (520, 175), (520, 111)])
    k.rail(395, 517, 175)
    k.bar(black, 344, 389, 174, 182, 24)
    for x in (-9, 9):
        k.side(black, 4, [(343, 180), (390, 180), (366, 198), (355, 198)], x=x)
        k.side(black, 4, [(950, 168), (995, 168), (975, 190), (961, 190)], x=x)
    mg_pin(k, 361, 188, 12, 5)
    k.bar(black, 964, 970, 168, 193, 5)
    k.bar("rubber", 369, 482, 146, 151, 3, x=19)
    k.rod(black, (18, 476, 149), (45, 476, 149), 5, segs=10)
    mg_pin(k, 469, 128, 19, 6)
    cu, cz = k.grip(polymer, 300, 350, 112, 18, w=32, rake=20)
    k.side("rubber", 36, [(261, 18), (266, 30), (318, 26), (321, 13)])
    k.side(polymer, 49, [(518, 161), (646, 156), (739, 147), (742, 107),
                          (706, 101), (575, 100), (518, 106)])
    for x in (-25, 25):
        gun_profile(k, "asphalt", 2, [(541, 110), (578, 137), (718, 136),
                                       (733, 122), (724, 111)], x=x)
        for u in range(584, 719, 7):
            k.bar(black, u, u+2, 113, 134, 2, x=x+1 if x > 0 else x-1)
    k.tube("iron", 751, 769, 126, 16, segs=14)
    k.bar(black, 763, 769, 101, 125, 8)
    return dict(grip=(0, cu, cz), **anchors)


def folded_bipod(k, u0, u1, z, spread=16, r=5):
    for x in (-spread, spread):
        k.tube("iron", u0, u1, z, r, segs=6, x=x)
        k.tube("rubber", u0 - 12, u0, z, r + 1.5, segs=6, x=x)
    k.side("iron", 2 * spread + 12, [(u1 - 8, z - 6), (u1 + 14, z - 6), (u1 + 14, z + 22), (u1 - 8, z + 12)])


def carry_handle(k, u0, u1, z0, z1, x=0, sw="plastic_black"):
    k.side(sw, 14, [(u0, z0), (u0 + 16, z0), (u0 + 10, z1), (u0, z1)], x=x)
    k.side(sw, 14, [(u1 - 16, z0), (u1, z0), (u1, z1), (u1 - 10, z1)], x=x)
    k.octo(sw, u0, u1, 18, z1 - 4, z1 + 12, ch=.35, x=x)


def saw_box(k, x0, u0, z0):
    """The M249's 200-round plastic box, 80 wide, 154 long, 108 high, from its rear bottom left corner."""
    x1, u1, z1 = x0 + 80, u0 + 154, z0 + 108
    k.hexa("olive", [(x0, u0, z0), (x1, u0, z0), (x1, u1, z0), (x0, u1, z0),
                     (x0, u0, z1), (x1, u0, z1), (x1, u1, z1), (x0, u1, z1)])
    k.bar("olive", u0 - 3, u1 + 3, z1 - 14, z1, 86, x=(x0 + x1) / 2)  # the lid's lip
    k.bar("olive", u0 - 2, u1 + 2, z0 + 40, z0 + 46, 84, x=(x0 + x1) / 2)  # a moulded rib
    k.bar("plastic_black", u1 + 3, u1 + 8, z1 - 30, z1 - 8, 26, x=(x0 + x1) / 2)  # latch
    return x1, u1, z1


def gun_profile(k, sw, width, outline, x=0):
    """Extrude the ordered outline without filling the stock and receiver cutouts."""
    k.extrude_x(sw, (x-width/2)*MM, (x+width/2)*MM, [(-u*MM, z*MM) for u, z in outline])


def mg_pin(k, u, z, x, r, sw="iron"):
    k.rod(sw, (x-3, u, z), (x+2, u, z), r, segs=10)


def mg_handle(k, heavy):
    """Single upright on the B, swept-back ribbed handle on the SAW."""
    base, end, rear, bottom, z, rise = ((685, 682, 568, 221, 300, 2) if heavy else
                                       (612, 631, 541, 216, 260, 30))
    if k.low:
        gun_profile(k, "rubber", 19, [(base-8, bottom), (base+8, bottom),
                                             (end+6, z+12), (rear, z+rise+12),
                                             (rear, z+rise-12), (end-9, z-12)])
        return
    k.tube("iron", base-22, base+20, bottom, 14)
    k.rod("iron", (0, base, bottom), (0, end, z), 6)
    k.rod("plastic_black", (0, end, z), (0, rear, z+rise), 13, segs=14)
    for i in range(9):
        t = i/9
        a = (0, end+(rear-end)*t, z+rise*t)
        b = (0, a[1]-4, a[2]+rise*4/(end-rear))
        k.rod("rubber", a, b, 16 if i in (0, 8) else 14, segs=12)
    mg_pin(k, base, bottom, 14, 8)


def mg_front(k, heavy):
    """Vented jacket, gas tube, stowed bipod, sight ears and stepped muzzle."""
    B, I = "black_paint", "iron"
    z, start, jacket, block, sight, tip = ((210, 713, 946, 993, 1156, 1245) if heavy else
                                          (200, 529, 736, 789, 815, 1040))
    k.tube(I, start-10, tip-42, z, 12 if heavy else 10, segs=16)
    k.tube(I, start-8, block+51, z-36, 11)
    k.tube(B, block+33, block+57, z-36, 14)
    k.octo("iron", start, jacket, 56, z-12, z+29, ch=.19)
    for i in range(1, 12):
        u = start+(jacket-start)*i/12
        mg_pin(k, u, z+9, 28, 7, "enamel_grey")
        mg_pin(k, u, z+9, 30, 6, "rubber")
        k.bar("rubber", u-5, u+5, z+28, z+30, 16)
    k.octo("plastic_black", start+2, jacket-34, 61, z-61, z-12, ch=.19)
    k.bar("enamel_grey", start+10, jacket-42, z-47, z-24, 66)
    for u in range(start+12, jacket-47, 11):
        k.bar(B, u, u+7, z-48, z-23, 72)
    for u in (start+18, jacket-56):
        mg_pin(k, u, z-35, 36, 5)
    k.octo(I, block-11, block+12, 32, z-49, z+16)
    k.tube(B, block-25, block+18, z-36, 15)
    k.tube(I, sight-12, sight+13, z, 16)
    k.side(I, 16, [(sight-15, z+8), (sight+10, z+8), (sight+8, z+45), (sight-6, z+45)])
    for x in (-10, 10):
        k.bar(B, sight-6, sight+9, z+33, z+58, 5, x=x)
    k.vcyl(I, z+39, z+56, 2, u=sight)
    mg_pin(k, sight, z+20, 9, 5, B)
    folded_bipod(k, start+20, block-7, z-67, spread=23, r=7)
    for x in (-23, 23):
        k.tube(B, start+36, block-92, z-67, 9, x=x)
        k.octo("rubber", start+6, start+28, 19, z-80, z-54, x=x)
    mg_pin(k, block-5, z-56, 29, 12)
    mg_pin(k, block-5, z-56, 32, 6, B)
    k.tube(I, tip-64, tip-42, z, 12, 15)
    k.tube(B, tip-42, tip, z, 14, 16 if heavy else 14)
    for u in (tip-49, tip-39, tip-6):
        k.tube(I, u, u+4, z, 16)
    for a in range(0, 360, 60):
        k.tube("rubber", tip-32, tip-9, z+14*math.sin(math.radians(a)), 2.5,
               x=14*math.cos(math.radians(a)))
    k.bore(tip, z, 5 if heavy else 4)


@item()
def m249(k):
    """Fixed-stock FN M249 SAW with a hard olive box and the bipod folded back."""
    markers = dict(grip=(0, 325-49*math.tan(math.radians(18)), 101),
                   muzzle=(0, 1040, 200), support=(0, 640, 150))
    if k.low:
        return markers
    B, I, P = "black_paint", "iron", "plastic_black"
    # Raised heel and hooked toe, with a deep relieved wrist in between.
    k.side("rubber", 49, [(0, 208), (15, 211), (23, 82), (9, 80)])
    gun_profile(k, P, 43, [(11, 82), (144, 88), (137, 114), (146, 128), (207, 141),
                            (269, 142), (249, 222), (207, 197), (130, 179),
                            (101, 201), (12, 209)])
    k.side(I, 46, [(14, 204), (102, 194), (122, 180), (100, 202), (14, 210)])
    k.side("rubber", 45, [(74, 162), (126, 175), (211, 192), (249, 214), (244, 198)])
    mg_pin(k, 17, 212, 23, 10)
    mg_pin(k, 17, 212, 26, 5, "rubber")
    k.octo(B, 252, 540, 60, 135, 222)
    k.side(I, 65, [(236, 218), (252, 136), (279, 135), (273, 224)])
    k.side(I, 67, [(261, 217), (283, 241), (493, 241), (533, 220)])
    k.rail(314, 500, 239)
    k.side(B, 32, [(264, 233), (338, 233), (331, 252), (288, 264), (272, 259)])
    mg_pin(k, 299, 248, 17, 12)
    mg_pin(k, 299, 248, 20, 7, B)
    k.bar(I, 272, 528, 170, 184, 63)
    k.bar("rubber", 285, 471, 173, 178, 65)
    k.bar(I, 414, 524, 195, 211, 92)
    k.side(B, 39, [(419, 161), (496, 162), (512, 193), (434, 193)], x=38)
    k.side("iron", 4, [(426, 164), (490, 164), (495, 186), (436, 186)], x=58)
    for u, z in [(253, 198), (264, 151), (290, 192), (344, 151), (397, 150),
                 (450, 208), (493, 210), (521, 149)]:
        mg_pin(k, u, z, 33, 5, "enamel_grey")
    k.grip("rubber", 307, 359, 139, 39, w=33, rake=21)
    for i in range(8):
        u, z = 310-4*i, 119-10*i
        k.side("rubber", 35, [(u, z), (u+35, z-6), (u+36, z-3), (u+1, z+3)])
    k.guard(B, 338, 419, 97, 140, w=14, t=6, trig=374)
    # A ribbed lid, recessed moulding and a short visible run of links.
    saw_box(k, -14, 402, 29)
    k.bar("olive", 405, 552, 128, 140, 82, x=26)
    k.bar("foliage", 412, 546, 46, 113, 3, x=68)
    for u, w in [(429, 25), (495, 18), (519, 10)]:
        k.bar("sandstone", u, u+w, 82, 86, 2, x=70)
    for u in (417, 477, 537):
        k.bar("olive", u, u+6, 39, 122, 6, x=71)
    for z in (39, 112):
        k.bar("olive", 409, 550, z, z+6, 5, x=70)
    k.bar("rubber", 461, 493, 101, 132, 5, x=74)
    k.bar(I, 468, 486, 116, 124, 3, x=77)
    for i, x in enumerate((50, 62, 72, 77, 78, 75, 70)):
        z = 212-i*12
        k.cartridge("556", 438, z, x=x, link=True)
        if i:
            k.rod(B, (prev, 453, z+12), (x, 453, z), 4)
        prev = x
    mg_front(k, False)
    mg_handle(k, False)
    return markers


@item()
def m240b(k):
    """FN M240B, dished fixed stock, long riveted receiver and hanging 7.62 belt."""
    markers = dict(grip=(0, 360-51*math.tan(math.radians(18)), 99),
                   muzzle=(0, 1245, 210), support=(0, 762, 150))
    if k.low:
        return markers
    B, I, P = "black_paint", "iron", "plastic_black"
    k.side("rubber", 50, [(0, 225), (22, 228), (52, 102), (36, 99)])
    gun_profile(k, P, 48, [(19, 217), (43, 99), (158, 115), (170, 139),
                            (191, 148), (279, 151), (272, 235), (232, 211),
                            (184, 201), (115, 202), (58, 213)])
    k.side(I, 37, [(4, 229), (25, 211), (98, 208), (29, 222), (13, 239)])
    mg_pin(k, 14, 228, 21, 10)
    mg_pin(k, 14, 228, 23, 5, B)
    for i in range(7):
        u = 49+10*i
        k.side("rubber", 51, [(u, 193-i*4), (u+6, 190-i*4), (u+18, 114+i), (u+12, 114+i)])
    k.octo(I, 267, 722, 63, 149, 235, ch=.15)
    k.side(B, 67, [(275, 231), (286, 250), (628, 250), (648, 232)])
    k.rail(355, 556, 248)
    k.bar(I, 289, 353, 249, 258, 32)
    k.bar(B, 298, 316, 253, 269, 36)
    k.bar(B, 301, 659, 162, 169, 66)
    k.bar("black_paint", 350, 623, 183, 191, 67)
    k.bar(P, 525, 633, 201, 231, 68)
    k.bar(I, 544, 619, 206, 226, 71)
    k.bar(B, 637, 652, 152, 236, 69)
    for u in range(296, 705, 46):
        for z in (157, 225):
            mg_pin(k, u, z, 33, 4, "enamel_grey")
    for u in (321, 353, 398, 439, 562, 601, 642, 698):
        mg_pin(k, u, 187, 34, 6, "iron")
        mg_pin(k, u, 187, 36, 3, "enamel_grey")
    k.bar(B, 418, 530, 208, 237, 36, x=46)
    k.bar(I, 411, 539, 231, 240, 40, x=46)
    for i in range(8):
        x, z = 54+33*math.sin(i*.35), 228-i*15
        k.cartridge("762", 436, z, x=x, link=True)
        if i:
            k.rod(B, (x, 453, z), (prev, 453, z+15), 4)
        prev = x
    gun_profile(k, "rubber", 34, [(338, 156), (390, 149), (389, 101), (358, 97),
                            (333, 51), (333, 40), (296, 40), (296, 68), (327, 119)])
    k.bar(I, 327, 391, 135, 150, 40)
    k.guard(B, 371, 436, 96, 150, w=13, t=7, trig=402)
    for u, z in [(317, 64), (350, 116), (376, 141)]:
        mg_pin(k, u, z, 19, 5)
    mg_front(k, True)
    mg_handle(k, True)
    return markers


def precision_scope(k, rear, front, z, rail, *, large=False):
    """Two rings, tapered objective, rubber eyepiece and knurled dial caps."""
    body = "black_paint" if large else "iron"
    mount = "iron" if large else "upholstery_tan"
    radius, bell = (17, 31) if large else (15, 24)
    dial = (rear + front) / 2 - 10
    if k.low:
        # Four shared pentagonal cross sections (36 triangles), with the turret
        # and central mount combined. Keep a clear gap under the objective.
        sections = [(rear, 23), (rear+87, radius), (front-107, radius), (front, bell)]
        angles = [math.tau*i/5 for i in range(5)]
        rings = [[k.bm.verts.new(k.P(r*math.sin(a), u, z+r*math.cos(a))) for a in angles]
                 for u, r in sections]
        for a, b in zip(rings, rings[1:]):
            for j in range(5):
                k._paint([k.bm.faces.new([a[j-1], a[j], b[j], b[j-1]])], body, True)
        for ring in (rings[0], rings[-1]):
            k._paint([k.bm.faces.new(ring)], "glass_dark")
        k.bar("black_paint", dial-19, dial+19, rail-2, z+40, 37)
        return

    k.tube(body, rear, rear+66, z, 22, segs=20)
    k.tube(body, rear+66, rear+86, z, 22, radius, segs=20)
    k.tube(body, rear+86, front-106, z, radius, segs=20)
    k.tube(body, front-106, front-45, z, radius, bell, segs=20)
    k.tube(body, front-45, front, z, bell, segs=20)
    for u, r in [(rear, 23), (rear+56, 24), (front-9, bell+1)]:
        k.tube("rubber", u, u+9, z, r, segs=20)
    k.tube("glass_dark", rear-1, rear, z, 18)
    k.tube("glass_dark", front, front+1, z, bell-3)
    for u in (rear+40, rear+48, front-15):
        k.tube("iron" if large else "black_paint", u, u+3, z, 23 if u < dial else bell+1)
    for u in (dial-56, dial+56):
        k.bar(mount, u-17, u+17, rail-1, rail+9, 39)
        k.bar(mount, u-11, u+11, rail+7, z-9, 29)
        k.tube(mount, u-11, u+11, z, radius+5, segs=16)
        k.bar(mount, u-12, u+12, z-4, z+4, 48)
        for du in (-6, 6):
            k.rod("black_paint", (23, u+du, z), (26, u+du, z), 2.6)
    k.octo(body, dial-24, dial+24, 40, z-19, z+19)
    for h, end, r, sw in [(16, 28, 14, body), (28, 40, 18, "plastic_black"),
                          (40, 44, 16, "iron")]:
        k.vcyl(sw, z+h, z+end, r, u=dial)
        k.rod(sw, (h, dial, z), (end, dial, z), r, segs=16)
    for a in range(0, 360, 30):
        angle = math.radians(a)
        k.vcyl("enamel_grey", z+30, z+36, 1.1, u=dial+18*math.sin(angle),
               x=18*math.cos(angle), segs=5)


@item()
def m110(k, sd=False):
    """KAC M110 SASS, fixed adjustable stock, folded bipod and optional over-barrel can."""
    T, L, B = "upholstery_tan", "sandstone", "black_paint"
    bz = 190
    muzzle = 1181 if sd else 1029
    markers = dict(grip=(0, 331-49*math.tan(math.radians(23)), 91),
                   muzzle=(0, muzzle, bz), support=(0, 680, 160))
    if k.low:
        return markers

    def pin(u, z, x, radius, sw="iron"):
        k.rod(sw, (x-2, u, z), (x+2, u, z), radius, segs=12)

    # Fixed comb with an adjustable buttplate and recessed adjustment wheel.
    k.side("rubber", 43, [(0, 205), (12, 210), (26, 80), (13, 78)])
    k.side(T, 42, [(12, 210), (250, 210), (251, 158), (195, 147), (25, 80)])
    k.octo(T, 16, 253, 44, 175, 211, ch=.31)
    k.side(L, 45, [(12, 206), (19, 206), (33, 85), (26, 81)])
    pin(49, 142, 22, 20, B)
    pin(49, 142, 25, 14)
    pin(49, 142, 28, 6, "rubber")
    pin(229, 164, 22, 7)
    k.vcyl(B, 73, 99, 5, u=47)
    k.tube(L, 245, 264, bz, 22)
    k.side(T, 35, [(250, 168), (287, 139), (471, 139), (481, 174), (253, 184)])
    k.octo(T, 256, 501, 38, 171, 215, ch=.22)
    k.bar(B, 249, 278, 199, 211, 47)
    k.bar(L, 282, 481, 176, 182, 40)
    k.bar(T, 312, 464, 183, 202, 42)
    k.bar("weathered", 370, 441, 161, 166, 39)
    k.bar(L, 374, 393, 152, 187, 44)
    pin(308, 156, 18, 7)
    k.bar(B, 302, 328, 153, 159, 4, x=21)
    for u, z in [(290, 164), (352, 149), (453, 165), (489, 185)]:
        pin(u, z, 19, 4)
    k.side(T, 39, [(383, 154), (468, 154), (465, 121), (382, 109)])
    k.side(L, 44, [(380, 115), (469, 127), (468, 119), (380, 106)])
    for i, length in enumerate([42, 34, 24]):
        k.bar("weathered", 399, 399+length, 143-i*6, 146-i*6, 2, x=20)
    k.guard(T, 327, 389, 107, 141, w=13, t=6, trig=349)
    k.side(T, 32, [(300, 146), (346, 143), (288, 39), (238, 52)])
    k.side("weathered", 34, [(238, 52), (288, 39), (291, 45), (242, 57)])
    for i in range(6):
        u, z = 292-5*i, 113-9*i
        k.side("sandstone", 34, [(u, z), (u+29, z-8), (u+31, z-5), (u+2, z+3)])
    # Straight steel box, with the floorplate angled up toward the muzzle.
    k.side("enamel_grey", 28, [(385, 130), (463, 130), (463, 46), (385, 32)])
    for u in range(396, 460, 16):
        k.bar("iron", u, u+5, 41+(u-396)*.18, 109+(u-396)*.14, 30)
    k.side("iron", 32, [(383, 30), (465, 44), (465, 50), (383, 36)])

    # URX rail, ribbed cover on the rear portion and exposed slots toward the front.
    k.octo(T, 496, 799, 54, 161, 215, ch=.22)
    k.rail(267, 793, 215, sw=T)
    k.rail(501, 794, 161, down=True, sw=T)
    k.bar(B, 265, 312, 224, 235, 31)
    k.bar(T, 752, 797, 223, 230, 25)
    for sign in (-1, 1):
        k.bar(T, 510, 666, 165, 209, 9, x=27*sign)
        for u in range(516, 664, 12):
            k.bar(L, u, u+7, 167, 207, 5, x=32*sign)
        for u in range(676, 787, 21):
            for z in (174, 202):
                k.bar("rubber", u, u+14, z-4, z+4, 3, x=26*sign)
        for u in range(667, 791, 10):
            k.bar(T, u, u+6, 179, 197, 7, x=29*sign)
    pin(520, 185, 34, 5)
    pin(739, 188, 33, 8)
    precision_scope(k, 289, 637, 263, 224)
    # Folded legs and rubber feet sit clear of the support hand.
    k.bar(B, 705, 782, 139, 156, 38)
    for x in (-18, 18):
        k.rod("iron", (x, 730, 136), (x, 824, 143), 9)
        k.rod(B, (x, 819, 143), (x, 907, 145), 7)
        for u in (824, 885, 902):
            k.tube("rubber", u, u+10, 144, 12, x=x)
    pin(733, 137, 26, 15, B)
    pin(733, 137, 29, 7)
    k.tube(T, 797, 841 if sd else 967, bz, 10)
    k.octo(T, 799, 827, 34, 172, 211)
    k.tube("iron", 823, 840, bz, 14)
    if sd:
        k.tube("iron", 840, 865, bz, 24)
        k.tube(T, 865, 1174, bz, 22, segs=20)
        for u in (868, 880, 1149):
            k.tube("weathered", u, u+4, bz, 23)
        k.tube("iron", 1174, muzzle, bz, 22, 18)
    else:
        k.tube("iron", 962, 984, bz, 12)
        k.tube(B, 984, muzzle, bz, 13)
        for z in (184, 194):
            k.tube("iron", 990, 1023, z, 3, x=11)
    k.bore(muzzle, bz, 4)
    return markers


def cadex_frame(k):
    """Slim frame and dropped grip seat, traced from the CDX-TAC catalogue spread."""
    T = "upholstery_tan"
    k.side("rubber", 42, [(3, 195), (46, 190), (45, 48), (5, 49)])
    k.side(T, 20, [(38, 62), (58, 55), (81, 160), (44, 160)])
    k.bar(T, 71, 148, 126 if k.low else 147, 159, 21)
    k.bar(T, 56, 134, 49, 64, 22)
    if not k.low:
        k.bar(T, 65, 150, 124, 135, 21)
    k.side(T, 21, [(122, 54), (134, 54), (154, 154), (141, 154)])
    # Open square between the rear frame and the narrow neck above the grip.
    gun_profile(k, T, 20, [(139, 95), (177, 95), (214, 134), (204, 139),
                              (171, 104), (140, 104)])
    gun_profile(k, T, 20, [(141, 102), (151, 102), (151, 162),
                              (222, 162), (222, 171), (141, 171)])
    if k.low:
        k.bar("iron", 102, 119, 157, 187, 12)
    else:
        for u in (93, 125):
            k.bar("iron", u, u+6, 157, 186, 12)
    k.side("rubber", 36, [(44, 220), (198, 220), (157, 185), (60, 185)])
    k.side("rubber", 30, [(269, 125), (315, 109), (284, 19), (232, 23)])


@item()
def cadex(k):
    """CDX-33 TAC, tan chassis. Retain the two original Blender rigs' local marker coordinates."""
    # These markers were placed by hand in grip-local coordinates. Preserve
    # each export's values without rounding through the chassis origin.
    markers = dict(grip=(0, 280, 66), local_markers=True,
                   muzzle=(0, 1033.071637, 119.232051), support=(0, 474.185646, 88.835426))
    if k.low:
        return markers
    markers.update(muzzle=(0, 1033.071637, 119.232222), support=(0, 474.185646, 88.835500))
    T, B = "upholstery_tan", "black_paint"
    cadex_frame(k)

    def pin(u, z, x, r, sw="iron"):
        k.rod(sw, (x-5, u, z), (x+2, u, z), r, segs=12)

    # Stock adjustment wheels and the sliding cheekpiece supports.
    for z in (62, 142):
        k.bar("weathered", 76, 126, z-7, z+7, 23)
        for u in (99, 109, 119):
            pin(u, z, 12, 3, B)
        pin(86, z, 14, 11, B)
        pin(86, z, 17, 5)
    k.side("iron", 10, [(86, 62), (91, 62), (110, 130), (104, 130)])
    k.side("iron", 33, [(232, 23), (284, 19), (287, 25), (235, 30)])
    for i in range(6):
        u, z = 264-4*i, 86-9*i
        k.side("plastic_black", 33, [(u, z), (u+29, z-5), (u+31, z-1), (u+2, z+4)])

    # Narrow wrist, dropped action and two distinct steps climbing to the fore-end.
    gun_profile(k, T, 31, [(204, 134), (226, 134), (245, 121), (307, 120),
                              (312, 140), (351, 140), (344, 178), (302, 177),
                              (275, 171), (242, 175), (204, 171)])
    gun_profile(k, T, 40, [(289, 139), (308, 136), (365, 136), (369, 116),
                              (399, 116), (409, 125), (437, 125), (449, 116),
                              (477, 116), (477, 125), (505, 137), (519, 137),
                              (534, 152), (591, 152), (602, 168), (602, 190),
                              (348, 190), (312, 176)])
    k.bar(T, 294, 310, 98, 126, 26)
    gun_profile(k, T, 14, [(302, 113), (314, 99), (352, 99), (369, 116),
                              (377, 116), (357, 93), (312, 93), (302, 99)])
    k.side("iron", 6, [(323, 138), (330, 138), (325, 106), (320, 111)])
    k.side("iron", 29, [(377, 128), (459, 128), (459, 63), (377, 57)])
    k.side(B, 32, [(375, 56), (461, 62), (461, 67), (375, 61)])
    k.bar(B, 424, 429, 93, 124, 31)
    k.side(B, 13, [(364, 93), (370, 91), (375, 116), (370, 116)])
    # Exposed bolt housing. The top rail bridges a real slot above the action.
    k.tube("iron", 299, 520, 185, 14)
    k.rod(B, (-11, 328, 187), (-43, 308, 146), 6)
    k.rod("rubber", (-43, 308, 146), (-52, 302, 133), 11)
    k.side("weathered", 42, [(338, 176), (363, 172), (498, 172), (524, 199), (338, 199)])
    k.side(B, 3, [(358, 178), (374, 195), (497, 195), (480, 178)], x=22)
    for u in (384, 414, 444):
        k.side("enamel_grey", 2, [(u, 181), (u+7, 181), (u+21, 191), (u+14, 191)], x=24)
    k.side(T, 28, [(332, 198), (388, 198), (404, 214), (341, 216)])
    k.bar(T, 482, 521, 198, 216, 28)
    k.bar(T, 341, 980, 213, 217, 21)
    k.rail(341, 980, 216, sw=T)
    for u, v in [(351, 418), (425, 474)]:
        for x, sw, inset in [(21, "weathered", 0), (22, T, 3)]:
            k.side(sw, 2, [(u+inset, 144+inset), (u+17, 164-inset),
                           (v-inset, 164-inset), (v-12, 144+inset)], x=x)
    gun_profile(k, "iron", 6, [(481, 157), (488, 151), (530, 176), (593, 176),
                                   (593, 193), (526, 193)], x=22)
    for u, z in [(493, 161), (552, 185), (585, 185)]:
        pin(u, z, 25, 6, B)
        pin(u, z, 28, 3, "enamel_grey")
    for u, w in [(395, 32), (432, 14), (450, 10)]:
        k.bar("plastic_beige", u, u+w, 130, 134, 2, x=21)
    # Stepped lower edge, with the upper lip extending past the scalloped nose.
    gun_profile(k, T, 43, [(516, 186), (593, 185), (602, 164), (969, 164),
                              (959, 185), (982, 202), (982, 214), (516, 214)])
    for sign in (-1, 1):
        for row, z in enumerate((173, 193)):
            for u in range(616+row*18, 922, 56):
                k.side(B, 3, [(u, z), (u+4, z-4), (u+38, z-4), (u+42, z),
                              (u+38, z+4), (u+4, z+4)], x=22*sign)
        k.bar("iron", 805, 905, 174, 195, 7, x=24*sign)
        for u in range(808, 903, 10):
            k.bar(B, u, u+6, 175, 194, 6, x=29*sign)
        for u in (814, 894):
            pin(u, 184, 32*sign, 6)
    k.bar(B, 882, 952, 157, 165, 22)
    precision_scope(k, 239, 679, 268, 225, large=True)
    # Three open swept ports in the brake.
    bz = markers["grip"][2] + markers["muzzle"][2]
    k.tube("iron", 955, 1214, bz, 14, 12, segs=16)
    k.tube(B, 1199, 1220, bz, 16)
    for z in (bz-14, bz+10):
        k.bar(B, 1212, 1313, z, z+5, 35)
    for u in (1212, 1240, 1269, 1297):
        k.side(B, 35, [(u, bz-12), (u+9, bz-12), (u+16, bz+13), (u+7, bz+13)])
    return markers


def turned_profile(k, sections, sides, axis_z=None, *, offset_x=0, offset_u=0):
    """Revolve a coloured silhouette upright or along a weapon's bore.
    Each (distance, radius, swatch) paints the span ending at that ring."""
    rings = []
    for d, r, _ in sections:
        ring = []
        for i in range(sides):
            a = math.tau*i/sides
            x, y = r*math.cos(a), r*math.sin(a)
            p = k.P(x+offset_x, y+offset_u, d) if axis_z is None else k.P(x+offset_x, d+offset_u, axis_z+y)
            ring.append(k.bm.verts.new(p))
        rings.append(ring)
    for i, (a, b) in enumerate(zip(rings, rings[1:])):
        faces = [k.bm.faces.new([a[j-1], b[j-1], b[j], a[j]]) for j in range(sides)]
        k._paint(faces, sections[i+1][2], smooth=not k.low and sections[i][1] == sections[i+1][1])
    for end in (0, -1):
        k._paint([k.bm.faces.new(rings[end])], sections[end][2])


@item()
def rpg(k):
    """Carl-Gustaf M4 with an olive shroud, padded shoulder and offset sight."""
    green, dark, steel = "olive", "black_paint", "iron"
    turned_profile(k, [(0, 68, "rubber"), (13, 68, steel), (24, 65, dark),
                       (143, 43, green), (163, 43, steel), (171, 51, dark),
                       (214, 53, green), (220, 56, steel), (515, 56, green),
                       (527, 51, dark), (959, 51, green), (971, 57, green),
                       (993, 57, dark), (1000, 51, steel)], 32, 200)
    for u, radius in ((0, 61), (1000, 43)):
        k.tube("rubber", u-1, u+1, 200, radius, segs=32)
        k.ring(steel, k.P(0, u, 200), (0, 1, 0), (radius+2)*MM, radius*MM, .004, segs=32)
    for u in (181, 225, 339, 496, 741, 932):
        r = 59 if 220 <= u <= 510 else 54
        k.tube(dark, u, u+11, 200, r, segs=24)
        k.tube(steel, u+2, u+5, 200, r+1, segs=24)
    # Breech latch, folding lever, and padded shroud with a longitudinal seam.
    k.side(steel, 27, [(153, 238), (181, 231), (199, 272), (176, 277)])
    k.rod(dark, (47, 151, 192), (57, 222, 198), 9, segs=12)
    for u in (162, 206):
        mg_pin(k, u, 199, 59, 11, steel)
    k.bar("asphalt", 235, 495, 153, 214, 21, x=46)
    k.bar("rubber", 235, 495, 209, 217, 24, x=46)
    for u in range(244, 490, 14):
        k.bar(dark, u, u+3, 157, 209, 3, x=57)
    for u in (260, 456):
        k.tube(dark, u, u+10, 200, 58, segs=24)
        k.bar(dark, u, u+10, 150, 218, 9, x=57)
    gun_profile(k, "rubber", 48, [(411, 148), (488, 148), (481, 73), (463, 56),
                                   (443, 56), (448, 96), (438, 119), (411, 126)])
    k.rod(steel, (0, 475, 65), (0, 522, 143), 7)
    for z in range(78, 126, 15):
        k.bar(steel, 472, 476+(z-65)*.6, z, z+5, 11)
    # Offset optic and stepped mounting bracket.
    k.bar(dark, 513, 719, 185, 214, 37, x=58)
    k.bar(steel, 568, 661, 201, 238, 40, x=73)
    k.rail(522, 713, 249)
    k.tube(dark, 513, 705, 251, 23, segs=18, x=84)
    for u, end, r in ((493, 535, 31), (561, 581, 26), (646, 721, 29)):
        k.tube(steel, u, end, 251, r, segs=18, x=84)
    for u in (492, 721):
        k.tube("glass_dark", u, u+1, 251, 24, segs=18, x=84)
    k.octo(dark, 585, 650, 38, 267, 308, .2, x=84)
    k.bar("glass_dark", 649, 652, 278, 301, 29, x=84)
    mg_pin(k, 608, 249, 108, 14)
    for u in (537, 675, 713):
        mg_pin(k, u, 199, 78, 7)
    k.bar(steel, 535, 701, 135, 159, 42)
    cu, cz = k.grip("plastic_black", 560, 612, 146, 44, w=32, rake=14)
    k.guard(dark, 595, 672, 91, 140, w=14, t=7, trig=625)
    k.rail(733, 928, 151, down=True)
    k.bar(dark, 761, 822, 129, 148, 39)
    k.vcyl("plastic_black", 41, 136, 19, u=790)
    for z in range(49, 128, 11):
        k.vcyl("rubber", z, z+4, 21, u=790)
    k.vcyl(steel, 36, 44, 22, u=790)
    k.rod("rubber", (0, 794, 151), (0, 863, 131), 8)
    k.bar(steel, 858, 951, 188, 209, 25, x=50)
    k.side(green, 22, [(947, 151), (993, 139), (993, 280), (975, 278), (952, 246)])
    k.bar(dark, 904, 921, 247, 274, 17)
    return dict(grip=(0, cu, cz), muzzle=(0, 1000, 200), support=(0, 790, 100))


# ----- Worn items: built round a torso and a head, metres.
def wrap(k, sw, a, b, r0, r1, th0, th1, n, zb, zt):
    """A band round an elliptical torso (half-width a across X, half-depth b, the front at -Y), from
    offset r0 to r1 outside it, between angles th0 and th1 (degrees; 270 is the front centre), from
    zb(x) to zt(x)."""
    def p(th, r, z):
        return ((a + r) * math.cos(th), (b + r) * math.sin(th), z)
    if k.low:
        n = max(1, (n + 1) // 2)
    for i in range(n):
        ta = math.radians(th0 + (th1 - th0) * i / n)
        tb = math.radians(th0 + (th1 - th0) * (i + 1) / n)
        xa, xb = a * math.cos(ta), a * math.cos(tb)
        ba, bb, ta_, tb_ = zb(xa), zb(xb), zt(xa), zt(xb)
        k.hull(sw, [p(ta, r0, ba), p(ta, r1, ba), p(tb, r1, bb), p(tb, r0, bb),
                    p(ta, r0, ta_), p(ta, r1, ta_), p(tb, r1, tb_), p(tb, r0, tb_)])


def theta_at(a, x, front=True):
    """The angle (degrees) on the torso ellipse at x, on the front or the back."""
    c = math.degrees(math.acos(max(-1, min(1, x / a))))
    return 360 - c if front else c


def molle(k, sw, a, b, r, th0, th1, zs, slot=.036, gap=.012, h=.004):
    """Laser-cut webbing: rows of slots round the torso between angles th0 and th1, at heights zs."""
    if k.low:
        return
    per_deg = math.radians(1) * (a + b) / 2
    for z in zs:
        th = th0 + gap / per_deg / 2
        while th + slot / per_deg <= th1:
            wrap(k, sw, a, b, r - .001, r + .0006, th, th + slot / per_deg, 1, lambda x, z=z: z - h / 2, lambda x, z=z: z + h / 2)
            th += (slot + gap) / per_deg


def strap(k, sw, x, w, t, path):
    """A strap over the shoulder at x, w wide, t thick, through (y, z) points (its underside)."""
    for (ya, za), (yb, zb) in zip(path, path[1:]):
        k.hull(sw, [(x - w / 2, ya, za), (x + w / 2, ya, za), (x + w / 2, yb, zb), (x - w / 2, yb, zb),
                    (x - w / 2, ya, za + t), (x + w / 2, ya, za + t), (x + w / 2, yb, zb + t), (x - w / 2, yb, zb + t)])


# LV-MBAV cloth, binding, loop field, closures and print swatches.
GREY = ("fabric_grey", "iron", "concrete_dark", "plastic_grey", ("fabric_grey",)*5)
MIDNIGHT = ("asphalt", "rubber", "plastic_black", "asphalt",
            ("rubber", "black_paint", "asphalt", "iron", "concrete_dark"))
RANGER = dict(main="ranger", web="ranger_web", slot="rubber")
COYOTE = dict(main="coyote", web="coyote_web", slot="wood_dark")
# Black for the STF vest.
BLACK = dict(main="leather_black", web="plastic_black", slot="rubber", elastic="fabric_grey")


def variant(name, fn, view, base, **kw):
    """Registers a builder under name; base is the ItemId whose grid size it shares."""
    def build(k):
        return fn(k, **kw)
    build.__name__ = name
    ITEMS.append((name, build, view, base))


def soft_vest(k, C):
    """Low-visibility soft armour after the FirstSpear Ragnar: slim front and back panels with rounded
    corners and a shallow neck, narrow shoulder straps with buckles, a wide elastic cummerbund. C is
    the colourway."""
    a, b, t = .165, .115, .014
    top_f = [(0, -.128), (.05, -.112), (.085, -.08), (.115, -.07), (.14, -.088), (.152, -.115)]
    top_b = [(0, -.062), (.06, -.056), (.09, -.066), (.12, -.072), (.14, -.09), (.152, -.115)]
    bottom = lambda z: (lambda x: lerp_tab([(0, z), (.11, z), (.135, z + .014), (.152, z + .04)], abs(x)))
    wrap(k, C["main"], a, b, 0, t, theta_at(a, -.152), theta_at(a, .152), 14, bottom(-.40), lambda x: lerp_tab(top_f, abs(x)))
    wrap(k, C["main"], a, b, 0, t, theta_at(a, .152, False), theta_at(a, -.152, False), 14, bottom(-.42), lambda x: lerp_tab(top_b, abs(x)))
    # The cummerbund: wide elastic round each side, its velcro tab over the front panel.
    for th0, th1 in ((145, 218), (322, 395)):
        wrap(k, C["elastic"], a, b, .002, .011, th0, th1, 7, lambda x: -.385, lambda x: -.205)
    for sx in (-1, 1):
        x0, x1 = sorted((sx * .152, sx * .118))
        wrap(k, C["elastic"], a, b, t - .001, t + .004, theta_at(a, x0), theta_at(a, x1), 3, lambda x: -.38, lambda x: -.21)
        strap(k, C["main"], sx * .1, .038, .005,
              [(-.105, -.074), (-.098, -.035), (-.07, -.01), (-.03, .002), (.03, .002), (.07, -.01), (.098, -.035), (.108, -.07)])
        k.box("plastic_black", sx * .1 - .022, -.112, -.062, sx * .1 + .022, -.099, -.04)  # buckle
    # A flat zip pocket low on the front.
    with k.detail():
        wrap(k, C["main"], a, b, t - .001, t + .003, theta_at(a, -.1), theta_at(a, .1), 6, lambda x: -.37, lambda x: -.27)
        wrap(k, "iron", a, b, t + .002, t + .0045, theta_at(a, -.095), theta_at(a, .095), 6, lambda x: -.276, lambda x: -.271)
    return {}


def lv_mbav(k, C):
    """Crye LV-MBAV. The same panel grid carries either solid grey or a night print."""
    main, edge, loop, tab, print_colours = C
    a, b = .165, .115
    # A continuous shell with a shallow scoop and flared shoulders. Subdivide
    # only the outside for the print, keeping the lining and edges simple.
    for side in (-1, 1):
        n, rows = (6, 3) if k.low else (64, 74)
        def point(i, j, depth):
            u, v = 2*i/n-1, j/rows
            x = u*(.136 + .012*max(0, 4*v-3))
            z = -.402 + v*(.302 + .047*min(1, (abs(u)/.75)**2) + (.022 if side == 1 else 0))
            return (x, side*(b*math.sqrt(1-(x/a)**2)+depth), z)

        def face(col, *verts):
            k._paint([k.bm.faces.new(verts)], col)

        outer = [[k.bm.verts.new(point(i, j, .014)) for i in range(n+1)] for j in range(rows+1)]
        lining = [[k.bm.verts.new(point(i, j, 0)) for i in range(n+1)] for j in (0, rows)]
        for i in range(n):
            face(edge, lining[0][i], lining[0][i+1], lining[1][i+1], lining[1][i])
            for j in (0, -1):
                face(edge, lining[j][i], lining[j][i+1], outer[j][i+1], outer[j][i])
        for i in (0, -1):
            face(edge, lining[0][i], lining[1][i], *(row[i] for row in reversed(outer)))
        for j in range(rows):
            for i in range(n):
                p, q = outer[j][i:i+2]
                s, r = outer[j+1][i:i+2]
                for tri in ((p, q, r), (r, s, p)):
                    x, _, z = sum((v.co for v in tri), Vector()) / 3
                    # Overlapping bands at three scales, stretched across the fabric.
                    f = (math.sin(62*x+3*math.sin(89*z)) + math.cos(134*z+2*math.sin(53*x))
                         + .55*math.sin(125*x+213*z) + .32*math.cos(343*z-181*x))
                    face(print_colours[sum(f > h for h in (-1.35, -.22, .9, 2.05))], *tri)
    for sx in (-1, 1):
        x = sx*.105
        strap(k, main, x, .061, .008, [(-.098, -.071), (-.081, -.025), (0, 0),
                                         (.081, -.019), (.099, -.068)])
        for h in (-.365, -.309, -.253):
            start = 320 if sx == 1 else 140
            wrap(k, tab, a, b, .002, .009, start, start+80, 4, lambda x: h, lambda x: h+.026)
        if not k.low:
            strap(k, tab, x, .062, .004, [(-.101, -.057), (-.089, -.031)])
            for sign in (-1, 1):
                strap(k, edge, x+sign*.029, .002, .002,
                      [(-.105, -.068), (-.081, -.016), (0, .009), (.081, -.010)])
            for h in (-.054, -.059):
                for i in range(12):
                    u = sx*(.047+i*.007)
                    w = u+sx*.007
                    def seam(x):
                        return (x, -b*math.sqrt(1-(x/a)**2)-.014, h-.035-(abs(x)-.047)*1.1)
                    k.cyl(edge, seam(u), seam(w), .0009, segs=4)
    # Split loop field and the two broad hook tabs with clipped inner corners.
    for sx in (-1, 1):
        def band(col, lo, hi, depth, z0, z1, cut=0):
            x0, x1 = sorted((sx*lo, sx*hi))
            wrap(k, col, a, b, depth-.006, depth, theta_at(a, x0), theta_at(a, x1), 4,
                 lambda x: z0+max(0, cut+lo-abs(x)), lambda x: z1-max(0, cut+lo-abs(x)))
        band(loop, .001, .117, .022, -.389, -.226)
        band(tab, .041, .132, .029, -.376, -.239, .017)
        if not k.low:
            for z in (-.395, -.222):
                band(edge, 0, .122, .019, z, z+.003)
            for z in (-.369, -.248):
                band(loop, .059, .11, .030, z, z+.002)
            band(edge, .109, .114, .031, -.376, -.239)
    return {}


def tactical_vest(k, C):
    """Plate carrier after the FirstSpear Strandhögg (C the colourway): SAPI-medium plates with shooter's cuts,
    laser-cut webbing, a padded yoke, cummerbund; the triple magazine pouch takes the lower half of the
    front and nearly its whole width."""
    a, b, t = .17, .12, .03
    hw = .135  # the panels' half-width
    z_top, z_bot = -.06, -.40
    cut = lambda top: (lambda x: lerp_tab([(0, top), (.06, top), (hw, top - .07), (.2, top - .07)], abs(x)))
    wrap(k, C["main"], a, b, 0, t, theta_at(a, -hw), theta_at(a, hw), 8, lambda x: z_bot, cut(z_top))
    wrap(k, C["main"], a, b, 0, t, theta_at(a, hw, False), theta_at(a, -hw, False), 8, lambda x: z_bot - .02, cut(z_top + .01))
    for th0, th1 in ((140, 220), (320, 400)):  # the cummerbund
        wrap(k, C["main"], a, b, .002, .014, th0, th1, 6, lambda x: -.39, lambda x: -.225)
        molle(k, C["slot"], a, b, .014, th0 + 8, th1 - 8, (-.25, -.275, -.30, -.325, -.35))
    molle(k, C["slot"], a, b, t, theta_at(a, hw - .01, False), theta_at(a, -hw + .01, False), [-.12 - .025 * i for i in range(10)])
    cloth, web, dark = C["main"], C["web"], C["slot"]
    for sx in (-1, 1):
        x = sx*.097
        strap(k, cloth, x, .064, .021, [(-.131, -.104), (-.108, -.031),
                                        (0, .001), (.108, -.031), (.131, -.085)])
        # Horizontal shoulder Tubes and vertical side releases.
        k.box(dark, x-.029, -.143, -.082, x+.029, -.121, -.058)
        k.box(dark, sx*.136-.011, -.123, -.365, sx*.136+.011, -.076, -.218)
        with k.detail():
            for y, z in [(-.118, -.034), (-.085, -.007)]:
                k.box(web, x-.034, y-.008, z-.014, x+.034, y+.012, z+.009)
            k.rod(web, (x*1000-31, 144, -70), (x*1000+31, 144, -70), 6)
            for dx in (-.018, .018):
                k.box(cloth, x+dx-.006, -.151, -.084, x+dx+.006, -.14, -.057)
            k.vcyl(web, -363, -221, 7, x=sx*136, u=123)
            for z in (-.353, -.313, -.273, -.233):
                k.box(cloth, sx*.136-.011, -.132, z, sx*.136+.011, -.122, z+.014)
            k.rod(dark, (sx*136, 128, -275), (sx*152, 141, -307), 3)
    with k.detail():
        wrap(k, web, a, b, t-.001, t+.004, theta_at(a, -.061), theta_at(a, .061), 8,
             lambda x: -.129, lambda x: -.076)
        for count, radius, heights in [(3, t+.005, (-.091, -.113)), (7, t+.001, (-.155, -.179))]:
            for i in range(count):
                centre = 270 + (i-count//2)*11
                for z in heights:
                    wrap(k, dark, a, b, radius-.002, radius+.001, centre-4, centre+4, 1,
                         lambda x: z-.002, lambda x: z+.002)
        wrap(k, dark, a, b, t, t+.002, 237, 303, 12, lambda x: -.137, lambda x: -.133)

    # Three open magazine shingles, bound rims and shock cord retainers.
    for i in (-1, 0, 1):
        x, u = i*81, 195-abs(i)*14
        k.octo(cloth, u-57, u, 78, -391, -237, .1, x=x)
        if k.low:
            k.bar("plastic_black", u-39, u-10, -239, -201, 65, x=x)
            continue
        k.octo("plastic_black", u-39, u-10, 65, -239, -201, .09, x=x)
        k.octo("asphalt", u-41, u-8, 69, -213, -201, .18, x=x)
        k.octo(web, u-51, u+2, 80, -251, -236, .2, x=x)
        for z in (-288, -331, -374):
            k.octo(web, u-5, u+3, 76, z, z+24, .12, x=x)
            for dx in (-29, 0, 29):
                k.bar(cloth, u+3, u+4, z, z+24, 3, x=x+dx)
        for s in (-1, 1):
            k.rod(dark, (x+s*23, u+4, -271), (x+s*5, u+5, -215), 2.6)
            k.rod(dark, (x+s*5, u+5, -215), (x+s*5, u-30, -201), 2.6)
        k.octo(cloth, u+3, u+10, 19, -231, -205, .17, x=x)

    # A zippered utility pouch and a narrower lidded radio pouch.
    for x, w, top in [(-178, 68, -233), (172, 50, -189)]:
        if k.low:
            k.bar(cloth, 14, 115, -380, top, w, x=x)
            continue
        k.octo(cloth, 14, 115, w, -380, top, .14, x=x)
        if x < 0:
            k.octo(dark, 85, 89, w+3, -379, top+2, .14, x=x)
            k.octo(web, 112, 124, w-9, -365, -269, .19, x=x)
            k.rod(dark, (x-34, 89, -257), (x-38, 93, -298), 3)
            for z in (-348, -316):
                k.bar(cloth, 123, 126, z, z+17, w-10, x=x)
        else:
            k.octo(web, 28, 123, w+3, -254, top+3, .16, x=x)
            k.bar(dark, 113, 125, -301, -230, 18, x=x)
            k.octo("plastic_black", 122, 131, 24, -287, -262, .16, x=x)
            k.vcyl("rubber", -191, -116, 5, x=x+11, u=52)
    k.box("plastic_black", -.04, b + t - .004, -.075, .04, b + t + .018, -.06)
    if k.low:
        return {}
    k.box("plastic_black", -.04, b + t + .012, -.075, -.028, b + t + .018, -.035)
    k.box("plastic_black", .028, b + t + .012, -.075, .04, b + t + .018, -.035)
    k.box("plastic_black", -.04, b + t + .012, -.045, .04, b + t + .018, -.035)
    return {}


variant("m110-sd", m110, "side", "m110-sd", sd=True)
variant("soft-vest", lv_mbav, "front", "soft-vest", C=GREY)
variant("soft-vest-coyote", lv_mbav, "front", "soft-vest", C=MIDNIGHT)
variant("tactical-vest", tactical_vest, "front", "tactical-vest", C=COYOTE)
variant("tactical-vest-grey", tactical_vest, "front", "tactical-vest", C=RANGER)
variant("stf-vest", soft_vest, "front", "stf-vest", C=BLACK)
# The coated knife: the same knife, its blade bonded with tin porphyrin, a dull red-brown.
variant("coated-knife", knife, "side", "coated-knife", flat="rust", edge="copper")


# Not an item: tactical armour comes with its helmet, drawn on the ops-core figures. Kept for a figure
# that wears one as a piece.
def helmet(k):
    """High-cut maritime helmet after the Ops-Core FAST Maritime, urban tan: a squarish dome, longer behind than in
    front, flaring a little at the nape; the cut rising steeply at the temple and running high over the
    ear; ARC rails along the cut, a one-hole shroud, round vents, loop panels, a shock cord behind."""
    rx, ryf, ryb, rz, t = .118, .124, .136, .168, .008
    nh, nv = 2.25, 2.35
    NA, NL = (18, 5) if k.low else (36, 8)

    def S(phi, e, d=0.0):
        s, c = math.sin(phi), math.cos(phi)
        ry = ryf if c > 0 else ryb
        ce = abs(math.cos(e)) ** (2 / nv)
        flare = 1 + (.08 * -math.sin(e) * max(0, -c) if e < 0 else 0)
        return Vector(((rx - d) * spow(s, 2 / nh) * ce * flare, -(ry - d) * spow(c, 2 / nh) * ce * flare,
                       (rz - d) * spow(math.sin(e), 2 / nv)))

    rim_tab = [(0, .03), (28, .032), (46, .045), (60, .08), (74, .094), (100, .096), (116, .085),
               (134, .054), (152, .024), (168, .006), (180, .002)]

    def z_rim(phi):
        return smooth_tab(rim_tab, abs(math.degrees(math.atan2(math.sin(phi), math.cos(phi)))))

    def e_of(z):
        return math.asin(max(-1, min(1, spow(z / rz, nv / 2))))

    def normal(phi, e):
        p = S(phi, e)
        du = S(phi + 1e-3, e) - p
        dv = S(phi, e + 1e-3) - p
        n = du.cross(dv).normalized()
        return n if n.dot(p) > 0 else -n

    e_top = math.radians(84)
    bm = k.bm
    phis = [-math.pi + 2 * math.pi * i / NA for i in range(NA)]
    rings = {}
    for d in (0, t):
        rows = []
        for j in range(NL + 1):
            f = (j / NL) ** .85
            rows.append([bm.verts.new(S(phi, e_top - (e_top - e_of(z_rim(phi))) * f, d)) for phi in phis])
        rings[d] = rows
    outer, inner, rimf = [], [], []
    for d, out in ((0, outer), (t, inner)):
        R = rings[d]
        out.append(bm.faces.new(R[0]))
        for j in range(NL):
            for i in range(NA):
                i2 = (i + 1) % NA
                out.append(bm.faces.new((R[j][i], R[j][i2], R[j + 1][i2], R[j + 1][i])))
    for i in range(NA):
        i2 = (i + 1) % NA
        o, n = rings[0][NL], rings[t][NL]
        rimf.append(bm.faces.new((o[i], o[i2], n[i2], n[i])))
    k._paint(outer, "plastic_beige", smooth=True)
    k._paint(inner, "plastic_black", smooth=True)
    k._paint(rimf, "rubber")

    def patch(sw, ph0, ph1, ef, nph, nt, d0, d1):
        """A slab on the shell between azimuths ph0 and ph1 (degrees), elevation ef(phi, t) for t in 0..1."""
        if k.low:
            nph, nt = max(1, nph // 2), 1
        for i in range(nph):
            pa = math.radians(ph0 + (ph1 - ph0) * i / nph)
            pb = math.radians(ph0 + (ph1 - ph0) * (i + 1) / nph)
            for j in range(nt):
                ta, tb = j / nt, (j + 1) / nt
                q = [(pa, ef(pa, ta)), (pb, ef(pb, ta)), (pb, ef(pb, tb)), (pa, ef(pa, tb))]
                k.hull(sw, [S(p, e, d0) for p, e in q] + [S(p, e, d1) for p, e in q])

    # ARC rails following the cut, from the temple to behind the ear.
    for s in (-1, 1):
        a0, a1 = sorted((s * 50, s * 138))
        patch("plastic_black", a0, a1, lambda p, tt: e_of(z_rim(p) + .005 + .02 * tt), 10, 1, .002, -.008)
        with k.detail():
            for u in (70, 96, 122):  # the rail's slots
                ph = math.radians(s * u)
                c = S(ph, e_of(z_rim(ph) + .015), -.0085)
                n = normal(ph, e_of(z_rim(ph) + .015))
                k.cyl("black_paint", c - n * .001, c + n * .0008, .0045, segs=6)
    # The shroud, its hole; loop panels on the crown and the back; vents; the shock cord.
    patch("black_paint", -16, 16, lambda p, tt: e_of(.05 + .04 * tt), 2, 1, .002, -.006)
    patch("glass_dark", -6, 6, lambda p, tt: e_of(.06 + .02 * tt), 1, 1, -.005, -.0065)
    patch("upholstery_tan", -38, 38, lambda p, tt: e_of(.143) + (math.radians(80) - e_of(.143)) * tt, 8, 2, .001, -.0018)
    patch("upholstery_tan", 152, 208, lambda p, tt: e_of(.075 + .055 * tt), 6, 2, .001, -.0018)
    with k.detail():
        for ph, z in [(s * a, z) for s in (-1, 1) for a, z in ((48, .128), (68, .136), (90, .14), (112, .136), (134, .118), (62, .158), (118, .156))]:
            p, e = math.radians(ph), e_of(z)
            c, n = S(p, e, -.0005), normal(p, e)
            k.cyl("glass_dark", c - n * .002, c + n * .0005, .0075, segs=8)
        for z in (.03, .052):
            pts = [S(math.radians(a), e_of(z), -.005) for a in range(130, 235, 15)]
            for p0, p1 in zip(pts, pts[1:]):
                k.cyl("rubber", p0, p1, .0022, segs=4, smooth=False)
    return {}


# ----- The game's weapons: a handful of boxes each, the silhouette only. Same design space and
# sizes as the detailed builders above; their markers (grip, muzzle, support) are kept. Triggers,
# guards, rails, sights and small parts are left out; a part that sits inside another's outline
# merges into it.
GAME = {}  # ItemId -> builder for the low build


def game(*names, **kw):
    def deco(fn):
        for n in names:
            GAME[n] = (lambda k, fn=fn, n=n: fn(k, **{a: v(n) if callable(v) else v for a, v in kw.items()}))
        return fn
    return deco


def low_mag(k, top, depth, w, length, bend, tilt, sw="plastic_black"):
    """A magazine as one tapered box: the top level, the bottom square to its curve."""
    k.curved_mag(sw, top, depth, w, length, bend, tilt, n=1, base=None)


@game("knife")
def knife_game(k):
    k.bar("leather", 0, 113, -14, 14, 24)
    k.bar("iron", 113, 119, -21, 22, 9)
    k.side("steel", 4, [(119, 12), (240, 12), (302, -1), (268, -16.5), (119, -22)])


@game("pistol", "pistol-sd", sd=lambda n: n.endswith("-sd"))
def glock_game(k, sd):
    k.side("iron", 26, [(0, 93), (177, 87), (177, 125), (1, 125)])
    k.side("asphalt", 30, [(21, 95), (80, 95), (43, 0), (-8, 6)])
    # Triangular sections keep the guard open at tactical scale.
    rings = [[k.bm.verts.new(k.P(x, u, z)) for x, u, z in section] for section in (
        [(-7, 61, 58), (7, 61, 58), (0, 61, 65)],
        [(-7, 119, 58), (7, 119, 58), (0, 111, 65)],
        [(-7, 119, 92), (7, 119, 92), (0, 111, 92)])]
    faces = [k.bm.faces.new(rings[0]), k.bm.faces.new(rings[-1][::-1])]
    for a, b in zip(rings, rings[1:]):
        for i in range(3):
            faces.append(k.bm.faces.new([a[i-1], b[i-1], b[i], a[i]]))
    k._paint(faces, "plastic_black")
    if sd:
        k.tube("black_paint", 176, 381, 112, 19, segs=6)


@game("smg", "smg-sd", sd=lambda n: n.endswith("-sd"))
def mpx_game(k, sd):
    gun_profile(k, "rubber", 38, [(0,51),(26,56),(46,119),(46,152),(0,152)])
    k.bar("iron", 39, 135, 117, 135, 42)
    gun_profile(k, "black_paint", 38, [(127,167),(480,167),(480,106),(318,106),(301,96),
                                      (310,55),(252,49),(249,85),(168,85),(127,104)])
    k.side("rubber", 30, [(166,90),(212,86),(175,4),(131,0)])
    k.bar("black_paint", 197, 255, 55, 62, 12)
    gun_profile(k, "iron", 26, [(261,58),(295,62),(307,19),(332,-30),(293,-46),(274,8)])
    k.tube("black_paint", 480, 700 if sd else 540, 137, 18 if sd else 11,
           segs=5 if sd else 4, smooth=False)


@game("rifle", "rifle-sd", sd=lambda n: n.endswith("-sd"))
def hk416_game(k, sd):
    # One continuous side profile each for the stock and curved magazine.
    # Keep the guard open and spend the remaining triangles on the muzzle step.
    def profile(sw, w, pts):
        k.extrude_x(sw, -w*MM/2, w*MM/2, [(-u*MM, z*MM) for u, z in pts])

    profile("plastic_black", 42, [(0, 206), (224, 204), (224, 158), (149, 154),
                                  (15, 66)])
    k.bar("iron", 222, 276, 170, 200, 29)
    k.side("black_paint", 35, [(265, 221), (490, 221), (490, 130), (320, 130), (265, 158)])
    k.bar("black_paint", 490, 702, 148, 221, 56)
    k.side("plastic_black", 52, [(362, 221), (458, 221), (458, 251), (420, 284), (362, 284)])
    k.side("rubber", 31, [(321, 133), (371, 133), (335, 27), (281, 43)])
    k.bar("black_paint", 355, 425, 97, 104, 12)
    profile("iron", 30, [(409, 134), (484, 134), (491, 62), (522, -11),
                         (457, -42), (425, 47)])
    k.tube("iron", 701, 828, 185, 10, segs=4, smooth=False)
    k.tube("black_paint", 824, 1008 if sd else 872, 185, 22 if sd else 13, segs=6 if sd else 4, smooth=False)


@game("shotgun")
def mossberg_game(k):
    gun_profile(k, "olive", 39, [(70, 152), (248, 168), (246, 119), (104, 105),
                                 (115, 36), (78, 19)])
    k.side("olive", 20, [(99, 42), (110, 42), (218, 120), (196, 120)])
    k.tube("black_paint", 240, 327, 149, 16, segs=3)
    k.side("iron", 35, [(304, 110), (520, 110), (520, 177), (360, 177), (304, 155)])
    k.side("olive", 32, [(314, 111), (362, 111), (326, 9), (275, 12)])
    k.tube("iron", 519, 1003, 160, 12, segs=4, smooth=False)
    k.tube("black_paint", 519, 953, 128, 14, segs=4, smooth=False)
    k.bar("olive", 560, 770, 100, 148, 49)
    k.side("black_paint", 23, [(912, 118), (934, 118), (926, 163)])


@game("shotgun-semi")
def benelli_game(k):
    k.side("rubber", 43, [(0, 118), (34, 121), (41, 7), (7, -3)])
    k.side("plastic_black", 40, [(30, 119), (222, 142), (219, 129), (87, 64), (36, 65)])
    k.rod("iron", (0, 28, 48), (0, 312, 122), 14, segs=4)
    k.side("black_paint", 36, [(280, 110), (520, 110), (520, 182), (354, 182), (290, 138)])
    k.side("plastic_black", 34, [(300, 112), (350, 112), (316, 15), (262, 21)])
    k.tube("iron", 518, 1010, 158, 12, segs=4, smooth=False)
    k.tube("black_paint", 519, 997, 126, 14, segs=4, smooth=False)
    k.side("plastic_black", 49, [(518, 161), (742, 145), (742, 100), (518, 104)])
    k.side("black_paint", 18, [(950, 165), (993, 165), (962, 194)])


def mg_belt(k, heavy):
    """Individual brass silhouettes held by a single slanted strip of dark links."""
    u, z, length, pitch = (436, 228, 71, 18) if heavy else (438, 210, 56, 16)
    offsets = (37, 60, 73, 81, 86, 88) if heavy else (34, 55, 66, 73, 74)
    for i, x in enumerate(offsets):
        h = z-i*pitch
        # A triangular section gives each round a highlight for eight triangles.
        k.extrude_y("brass", -(u+length)*MM, -u*MM,
                    [((x-7)*MM, (h-6)*MM), ((x+7)*MM, (h-4)*MM), (x*MM, (h+6)*MM)])
    end = z-(len(offsets)-1)*pitch
    left, right = (448, 466) if heavy else (449, 464)
    k.extrude_y("black_paint", -right*MM, -left*MM,
                [(x*MM, h*MM) for x, h in [(26, z+5), (65, z+5),
                                             (offsets[-1]+21, end-6), (offsets[-1]-8, end-6)]])


def mg_body(k, heavy):
    """Separate the jacket, barrel and folded legs so the gaps read from above."""
    B, I = "black_paint", "iron"
    rear, hinge, z, jacket, block, sight, tip = ((268, 714, 210, 946, 993, 1156, 1245)
                                                 if heavy else (248, 530, 200, 736, 789, 815, 1040))
    gun_profile(k, B, 62, [(rear, z-63), (hinge, z-63), (hinge, z+25),
                             (hinge-90, z+48), (rear+31, z+51), (rear, z+28)])
    k.bar("plastic_black", hinge-1, jacket-27, z-60, z-9, 68)
    k.bar(I, hinge-1, jacket, z-10, z+25, 51)
    k.tube(I, jacket-8, tip-40, z, 12, segs=4, smooth=False)
    k.tube(B, tip-42, tip, z, 16, segs=4, smooth=False)
    k.side(B, 18, [(sight-15, z+6), (sight+10, z+6), (sight+7, z+56), (sight-6, z+56)])
    k.extrude_y(I, -(block+40)*MM, -(jacket-30)*MM, [(-.014, (z-26)*MM), (.014, (z-26)*MM), (0, (z-50)*MM)])
    k.bar(B, block-12, block+10, z-69, z+8, 34)
    for x in (-21, 21):
        k.extrude_y(I, -(block+6)*MM, -(hinge+8)*MM,
                    [((x-9)*MM, (z-58)*MM), ((x+9)*MM, (z-58)*MM), (x*MM, (z-76)*MM)])
    mg_handle(k, heavy)
    mg_belt(k, heavy)


@game("m249")
def m249_game(k):
    gun_profile(k, "plastic_black", 45, [(0, 210), (11, 81), (144, 88), (144, 128),
                                          (264, 144), (252, 223), (129, 179), (101, 201)])
    mg_body(k, False)
    k.bar("olive", 400, 557, 29, 139, 84, x=26)
    k.side("rubber", 32, [(307, 139), (359, 139), (320, 39), (267, 43)])
    k.extrude_y("black_paint", -.419, -.338, [(-.007, .106), (.007, .106), (0, .095)])


@game("m240b")
def m240b_game(k):
    gun_profile(k, "plastic_black", 48, [(0, 225), (38, 99), (157, 114), (179, 146),
                                          (281, 151), (270, 235), (167, 204)])
    mg_body(k, True)
    k.side("rubber", 34, [(333, 150), (392, 150), (331, 40), (295, 40)])
    gun_profile(k, "black_paint", 14, [(356, 96), (438, 96), (435, 151),
                                       (426, 104), (356, 104)])


@game("m110", "m110-sd", sd=lambda n: n.endswith("-sd"))
def m110_game(k, sd):
    T = "upholstery_tan"
    k.side(T, 43, [(0, 208), (257, 208), (257, 154), (14, 78)])
    # A shallow five-sided wheel, eight triangles including the back.
    wheel = [k.P(21, 49+24*math.cos(a), 142-24*math.sin(a))
             for a in (i*math.tau/5 for i in range(5))]
    k.hull_pts("black_paint", wheel+[k.P(26, 49, 142)])
    k.bar(T, 250, 497, 139, 224, 37)
    k.bar(T, 496, 824, 152, 224, 56)
    k.side(T, 32, [(300, 145), (346, 143), (288, 39), (238, 52)])
    k.side("enamel_grey", 32, [(383, 144), (466, 144), (466, 44), (383, 30)])
    k.extrude_y(T, -.393, -.318, [(-.007, .114), (.007, .114), (0, .106)])
    k.side("black_paint", 40, [(710, 126), (910, 135), (910, 152), (710, 155)])
    precision_scope(k, 289, 637, 263, 224)
    k.tube("iron", 820, 846 if sd else 1029, 190, 11, segs=4, smooth=False)
    if sd:
        k.tube(T, 840, 1181, 190, 22, segs=6)


@game("cadex")
def cadex_game(k):
    T = "upholstery_tan"
    cadex_frame(k)
    gun_profile(k, T, 36, [(204, 134), (306, 111), (306, 137), (369, 137),
                              (369, 115), (478, 115), (533, 151), (595, 151),
                              (606, 164), (972, 164), (982, 222), (340, 222),
                              (340, 185), (300, 172), (204, 171)])
    gun_profile(k, T, 16, [(298, 93), (383, 93), (383, 102), (309, 102),
                              (309, 118), (298, 118)])
    # Dark bolt recess breaks up the action at battle scale.
    window = [(357, 177), (374, 196), (498, 196), (480, 177)]
    k.hull_pts("iron", [k.P(17.8, u, z) for u, z in window]+[k.P(21, 427, 187)])
    k.side("iron", 30, [(377, 128), (459, 128), (459, 63), (377, 57)])
    precision_scope(k, 239, 679, 268, 222, large=True)
    k.tube("iron", 969, 1210, 185, 14, 12, segs=4, smooth=False)
    k.side("black_paint", 36, [(1204, 170), (1305, 170), (1313, 201), (1204, 201)])


@game("rpg")
def carl_gustav_game(k):
    # Joined rings leave room for the offset optic without internal end caps.
    turned_profile(k, [(0, 68, "rubber"), (158, 43, "olive"),
                       (184, 56, "iron"), (510, 56, "asphalt"), (955, 51, "olive"),
                       (1000, 59, "iron")], 6, 200)
    k.side("rubber", 45, [(415, 160), (490, 160), (478, 59), (449, 59)])
    k.side("plastic_black", 34, [(560, 163), (612, 163), (587, 44), (535, 44)])
    k.bar("plastic_black", 769, 811, 39, 164, 38)
    gun_profile(k, "iron", 64, [(495, 220), (717, 220), (717, 278),
                                (651, 278), (645, 302), (585, 302), (581, 278), (495, 278)], x=65)


GRENADES = {  # the game's grenades: body, height, radius, a glowing band (from, to) or none
    "incendiary": ("enamel_grey", 118, 32, None),
    "frag": ("olive", 66, 32, None),
    "smoke": ("foliage_light", 118, 32, None),
    "uv-flare": ("plastic_black", 118, 25, (65, 93)),
}


@game(*GRENADES, g=lambda n: GRENADES[n])
def grenade_game(k, g):
    """A grenade: a six-sided can and the spoon bent over its top and down its side; the UV flare's
    lamp glows through a band."""
    sw, h, r, glow = g
    if glow:
        k.vcyl(sw, 0, glow[0], r, segs=6)
        k.vcyl("neon_pink", glow[0], glow[1], r - 1, segs=6)
        k.vcyl(sw, glow[1], h, r, segs=6)
    else:
        k.vcyl(sw, 0, h, r, segs=6)
    k.bar("galvanised", -6, r + 4, h, h + 22, 16)
    k.bar("galvanised", r - 2, r + 4, h * .5, h + 22, 14)


# Kits on the ground say what they are from across the room: a cross on the lid (docs/design/item-art.md).
def kit_cross(k, sw, z, arm=56, w=20):
    k.bar(sw, -w / 2, w / 2, z, z + 3, 2 * arm)
    k.bar(sw, -arm, arm, z, z + 3, w)


@game("medkit")
def medkit_game(k):
    """The IFAK: the coyote pouch, a red cross on top."""
    k.bar("upholstery_tan", -42, 42, 0, 120, 190)
    kit_cross(k, "signal_red", 120, arm=40, w=16)


@game("trauma-kit-adv")
def trauma_kit_game(k):
    """The trauma kit: a bigger red bag, a white cross on top."""
    k.bar("fabric_red", -55, 55, 0, 130, 230)
    kit_cross(k, "paint_white", 130, arm=48, w=20)


# Shared game models: one model for several items (equipment.ts, `model`).
SHARED = {"ammo-can": ("9mm-ball",)}


def ammo_can_game(k):
    """Every round on the ground but the 84 mm (after the M2A1 can): olive, 305 x 155 x 190 mm, the lid's
    lip, the latch at one end, the handle folded on top, a yellow stencil band."""
    k.bar("olive", -152, 152, 0, 175, 155)
    k.bar("olive", -156, 156, 175, 190, 162)  # the lid
    k.bar("safety_yellow", -60, 60, 70, 100, 156)  # the stencil
    k.bar("iron", 150, 162, 120, 192, 60)  # the latch
    k.bar("black_paint", -50, 50, 190, 198, 26)  # the handle


# ----- Carried items, standing as on a table: millimetres in the guns' space (front toward +u).
def gustaf_round(k, kind):
    """Black case and colour-coded projectile. Readable by shape even in silhouette."""
    case, rim, body = "black_paint", "iron", "olive"
    profile = [(0, 46, rim), (9, 46, rim), (13, 42, case), (228, 42, case),
               (234, 43, rim), (240, 42, "copper")]
    if kind == "shrapnel":
        profile += [(253, 40, "coyote"), (262, 40, "paint_white"), (269, 39, "coyote"),
                    (275, 39, "paint_white"), (341, 39, "coyote"), (350, 42, "coyote"),
                    (363, 42, "coyote_web"), (366, 39, "iron")]
    elif kind == "he":
        profile += [(317, 42, body), (337, 42, "safety_yellow"), (345, 42, body),
                    (351, 42, "safety_yellow"), (380, 42, body), (396, 38, body),
                    (413, 25, body), (421, 12, "iron"), (423, 8, "iron")]
    else:
        # The game's incendiary variant has an extended orange shoulder.
        profile += [(320, 42, body), (332, 42, "hazard_orange"), (346, 42, body),
                    (385, 42, "hazard_orange"), (425, 28, body), (453, 16, "iron"),
                    (461, 15, "iron"), (466, 10, "hazard_orange")]
    turned_profile(k, profile, 8 if k.low else 32)
    if not k.low:
        for z in (16, 220, 224):
            k.vcyl(rim, z, z+2, 42.5, segs=32)
        # Stencilled 84, following the case around the visible (+X) side.
        for u in (-13, -3, 3, 13):
            k.bar("concrete", u-1, u+1, 186 if u == -3 else 177, 197, 2, x=42-u*u/84)
        for z in (177, 186, 195):
            k.bar("concrete", 3, 13, z, z+2, 2, x=41)
        k.bar("concrete", -13, -3, 186, 188, 2, x=41)
        for z, w in ((156, 21), (163, 29)):
            k.bar("fabric_grey", -w/2, w/2, z, z+3, 2, x=41.5)
        if kind == "shrapnel":
            for i in range(24):
                angle = math.tau*i/24
                k.vcyl("paint_white", 282, 296, 1.6, x=39*math.cos(angle), u=39*math.sin(angle))
        else:
            for z in (248, 254):
                k.vcyl("ranger", z, z+3, 42.8, segs=32)
    return {}


def fuze(k, z, spoon_sw="olive", spoon_to=60, reach=34.5):
    """A grenade fuze on top at z: the body, the striker housing, the spoon down the front (to
    spoon_to, `reach` out from the axis), the pin and its ring to the left."""
    k.vcyl("galvanised", z, z + 22, 9.5, segs=10)
    k.bar("galvanised", -8, 8, z + 4, z + 18, 26)
    for a, b in (((0, 10, z + 25), (0, 28, z + 22)), ((0, 28, z + 22), (0, reach, z + 2)), ((0, reach, z + 2), (0, reach - .5, spoon_to))):
        k.hexa(spoon_sw, [(-7, a[1], a[2]), (7, a[1], a[2]), (7, a[1] + 2, a[2]), (-7, a[1] + 2, a[2]),
                          (-7, b[1], b[2]), (7, b[1], b[2]), (7, b[1] + 2, b[2]), (-7, b[1] + 2, b[2])])
    k.rod("galvanised", (8, 0, z + 12), (22, 0, z + 12), 1.2, segs=4)
    k.ring("galvanised", ItemKit.P(33, 0, z + 12), (0, 1, 0), .0125, .0102, .002, segs=10)


def can_grenade(k, body, band):
    """The US can grenades (AN-M14, AN-M8): a 64 mm can 118 mm high, a band, the M201 fuze."""
    k.vcyl(body, 0, 3, 32.5, segs=18)
    k.vcyl(body, 3, 115, 31.75, segs=18)
    k.vcyl(body, 115, 118, 30, segs=18)
    k.vcyl(band, 74, 84, 32.2, segs=18)
    fuze(k, 118)


@item(view="three-quarter")
def incendiary(k):
    """AN-M14 TH3 incendiary grenade: a grey can 146 mm high with a red band, its fuze, spoon and ring."""
    can_grenade(k, "enamel_grey", "signal_red")
    return {}


def extra_grenade(name):
    """A grenade the game doesn't have yet: its icon takes the incendiary's grid size."""
    def deco(fn):
        ITEMS.append((name, fn, "three-quarter", "incendiary"))
        return fn
    return deco


def bolt(k, head="signal_red", tip="steel"):
    """A crossbow bolt standing on its nock: a 330 mm aluminium shaft, three vanes, the head on top."""
    k.vcyl("plastic_black", 0, 8, 4.6, segs=10)  # the nock
    k.vcyl("aluminium", 8, 290, 4.2, segs=10)
    for a in (90, 210, 330):
        x, u = math.cos(math.radians(a)), math.sin(math.radians(a))
        k.hexa("plastic_grey", [(x * 4, u * 4, 12), (x * 4.6, u * 4.6, 12), (x * 4.6, u * 4.6, 66), (x * 4, u * 4, 66),
                                (x * 16, u * 16, 18), (x * 16.6, u * 16.6, 18), (x * 16.6, u * 16.6, 50), (x * 16, u * 16, 50)])
    k.vcyl(head, 290, 306, 5.4, 4.2, segs=10)
    k.vcyl(tip, 306, 330, 5.4, .5, segs=10)
    return {}


@item(view="upright")
def bolt_haemolytic(k):
    """The haemolytic bolt: a red head holding the gelling agent, a steel point."""
    return bolt(k)


variant("bolt-coated", bolt, "upright", (1, 2), head="rust", tip="copper")
# Silencer bolts (one model for every house's): a blue head; the Montségur silencer's is gold, chrome-tipped.
variant("bolt-silencer", bolt, "upright", (1, 2), head="municipal_blue", tip="steel")
variant("montsegur-silencer", bolt, "upright", (1, 2), head="brass", tip="chrome")
variant("bolt-chelation", bolt, "upright", (1, 2), head="bin_green", tip="steel")


# ----- Loose rounds (src/data/ammo.ts), one icon a type, read by one colour code across calibres
# (docs/design/item-art.md, "Ammunition"): ball plain; hollow-point a nickel case and an open nose;
# armour-piercing a black tip; incendiary orange; match a white tip; silver a silver bullet;
# haemolytic a red tip and a red band at the case mouth. Icons only: on the ground they share the
# magazine's model (equipment.ts, `model`).
ICON_ONLY = set()
BULLET_LOOK = {
    "ball": {},
    "hp": {"case": "chrome", "hollow": True},
    "ap": {"tip": "black_paint"},
    "incendiary": {"tip": "hazard_orange"},
    "match": {"tip": "paint_white", "long": True},
    "silver": {"bullet": "chrome"},
    "haemolytic": {"tip": "signal_red", "band": "signal_red"},
}


def ammo(name, view, size):
    """A loose-round icon: its own grid size; not built for the game."""
    def deco(fn):
        ITEMS.append((name, fn, view, tuple(size)))
        ICON_ONLY.add(name)
        return fn
    return deco


def standing_round(k, kind, x, u, case="brass", bullet="copper", tip=None, band=None, hollow=False, long=False):
    """A cartridge standing on its head at (x, u): the case, the bullet, its painted tip."""
    cl, cr, nr, bl, br = CART[kind]
    body = cl * (.82 if nr < cr else 1)
    k.vcyl(case, 0, 1.2, cr * .92, segs=14, x=x, u=u)  # the extractor groove under the rim
    k.vcyl(case, 1.2, body, cr, segs=14, x=x, u=u)
    if nr < cr:
        k.vcyl(case, body, cl, cr, nr, segs=14, x=x, u=u)
    if band:
        k.vcyl(band, cl - 2.4, cl + .2, nr + .25, segs=14, x=x, u=u)
    bl = bl * (1.15 if long else 1)
    if hollow:  # blunt, the nose open
        k.vcyl(bullet, cl, cl + bl * .7, br, br * .72, segs=14, x=x, u=u)
        k.vcyl("glass_dark", cl + bl * .7, cl + bl * .7 + .3, br * .42, segs=10, x=x, u=u)
        return
    ogive = [(0, 1), (.35, .97), (.6, .82), (.8, .58), (.93, .33), (1, .1)]
    for (a, ra), (b, rb) in zip(ogive, ogive[1:]):
        sw = tip if tip and a >= .35 else bullet
        k.vcyl(sw, cl + a * bl, cl + b * bl, br * ra, br * rb, segs=14, x=x, u=u)


def handful(kind):
    """Where the rounds of a calibre stand: a staggered row along u, about as wide as tall."""
    cl, cr, nr, bl, br = CART[kind]
    n = {"9mm": 3, "556": 5, "762": 5, "338": 4}[kind]
    pitch = cr * 2.15
    return [((i % 2) * cr * 1.2, (i - (n - 1) / 2) * pitch) for i in range(n)]


def bullet_icon(kind, look):
    def fn(k):
        for x, u in handful(kind):
            standing_round(k, kind, x, u, **look)
        return {}
    return fn


for _cal in ("9mm", "556", "762", "338"):
    for _t, _look in BULLET_LOOK.items():
        ammo(f"{_cal}-{_t}", "rounds", (1, 1))(bullet_icon(_cal, _look))


# 12 gauge: the hull's colour is the type (buckshot green, slug blue, dragon's breath black with an
# orange crimp); a slug shows its lead nose.
SHELL_LOOK = {
    "buckshot": {"hull": "bin_green", "top": "bin_green"},
    "slug": {"hull": "municipal_blue", "top": "galvanised"},
    "incendiary": {"hull": "black_paint", "top": "hazard_orange", "head": "chrome"},
}


def shell_icon(hull, top, head="brass"):
    def fn(k):
        for x, u in ((7, -12), (-7, 0), (7, 12)):
            k.vcyl(head, 0, 1.5, 11.2, segs=16, x=x, u=u)
            k.vcyl(head, 1.5, 14, 10.6, segs=16, x=x, u=u)
            k.vcyl(hull, 14, 64, 10.3, segs=16, x=x, u=u)
            k.vcyl(hull, 64, 68, 10.3, 9, segs=16, x=x, u=u)  # the crimp rolled in
            k.vcyl(top, 68, 68.8, 9, 6, segs=16, x=x, u=u)
        return {}
    return fn


for _t, _look in SHELL_LOOK.items():
    ammo(f"12g-{_t}", "rounds", (1, 1))(shell_icon(**_look))

# Bolts: the head's colour (standard plain steel, explosive yellow with a black point, incendiary orange).
for _name, _head, _tip in (("bolt-standard", "steel", "steel"), ("bolt-explosive", "safety_yellow", "black_paint"),
                           ("bolt-incendiary", "hazard_orange", "steel"), ("bolt-sedative", "paint_white", "steel"),
                           ("bolt-vampire-sedative", "black_paint", "chrome")):
    ammo(_name, "upright", (1, 2))(lambda k, h=_head, t=_tip: bolt(k, head=h, tip=t))


# Unlike loose small-arms rounds, each 84 mm item also has its own floor mesh.
for _kind in ("he", "shrapnel", "incendiary"):
    variant(f"84mm-{_kind}", gustaf_round, "upright", (1, 3), kind=_kind)



def mount_band(k, sw="black_paint"):
    """A skeleton head mount, worn: a band round the head at the brow, one over the crown, the shroud at
    the forehead (origin the centre of the head, the face toward -Y)."""
    for i in range(0 if k.low else 16):
        a0, a1 = math.radians(i * 22.5), math.radians((i + 1) * 22.5)
        k.rod(sw, (95 * math.sin(a0), 110 * math.cos(a0), 20), (95 * math.sin(a1), 110 * math.cos(a1), 20), 6, segs=4)
    if k.low:
        k.vcyl(sw, 14, 26, 100, segs=12)
    for i in range(8):
        a0, a1 = math.radians(-90 + i * 22.5), math.radians(-90 + (i + 1) * 22.5)
        k.rod(sw, (95 * math.sin(a0), 0, 20 + 130 * math.cos(a0)), (95 * math.sin(a1), 0, 20 + 130 * math.cos(a1)), 6, segs=4)
    k.hexa(sw, [(-22, 100, 20), (22, 100, 20), (22, 112, 20), (-22, 112, 20),
                (-22, 100, 60), (22, 100, 60), (22, 112, 60), (-22, 112, 60)])


# Where an optic's arm hinges on the shroud (x, u, z): it flips up about this, across the head.
OPTIC_HINGE = (0, 112, 40)


def mount_arm(k, sw="black_paint"):
    """The arm from the shroud's hinge down to the optic before the eyes."""
    k.hexa(sw, [(-10, 110, 20), (10, 110, 20), (10, 130, 20), (-10, 130, 20),
                (-10, 128, -10), (10, 128, -10), (10, 148, -10), (-10, 148, -10)])


def thermal_monocular(k):
    """A thermal monocular on its arm before the right eye: a boxy body, a wide germanium lens."""
    mount_arm(k, "olive")
    k.hexa("olive", [(-50, 130, -55), (10, 130, -55), (10, 220, -55), (-50, 220, -55),
                     (-50, 130, 0), (10, 130, 0), (10, 220, 0), (-50, 220, 0)])
    k.rod("black_paint", (-20, 220, -28), (-20, 240, -28), 26, segs=14)
    k.rod("glass_dark", (-20, 240, -28), (-20, 243, -28), 22, segs=14)


def multispectral_goggles(k):
    """Multispectral goggles: a sleek ski goggle, not a tube on a mount. A black shell wraps the face
    from temple to temple, its one smoked lens across the front with a notch over the nose; on each
    half a small camera module (three apertures: low light, short-wave and long-wave infrared) sits
    proud of the lens, red LED dots beside it and over the bridge; a wide strap round the back of the
    head, as a ski goggle's (origin the centre of the head, the face toward -Y; worn as the UAS
    goggles are, pushed up on the forehead by day)."""
    m = math
    n = 8 if k.low else 18          # sections across the wrap
    t0 = m.radians(62)              # the wrap reaches round to the temples
    deep = 1.1                      # the shell stands 10% further off the face, clear of brows and noses

    def at(th, a, b):
        return a * m.sin(th), b * deep * m.cos(th)

    def z_of(x, top):
        # The shell is a little shallower toward the temples; a notch rises over the nose.
        taper = 6 * (x / 95) ** 2
        if top:
            return -6 - taper
        return -56 + taper + 15 * m.exp(-(x / 17) ** 2)

    def band(sw, a0, b0, a1, b1, zt=None, zb=None, inset=0):
        """A wrapped strip from the ellipse (a0, b0) out to (a1, b1), section by section."""
        for i in range(n):
            ta, tb = -t0 + 2 * t0 * i / n, -t0 + 2 * t0 * (i + 1) / n
            xa0, ua0 = at(ta, a0, b0)
            xb0, ub0 = at(tb, a0, b0)
            xa1, ua1 = at(ta, a1, b1)
            xb1, ub1 = at(tb, a1, b1)
            def zz(x, top):
                if zt is not None and top:
                    return zt(x)
                if zb is not None and not top:
                    return zb(x)
                return z_of(x, top) + (-inset if top else inset)
            k.hexa(sw, [(xa0, ua0, zz(xa0, False)), (xb0, ub0, zz(xb0, False)),
                        (xb1, ub1, zz(xb1, False)), (xa1, ua1, zz(xa1, False)),
                        (xa0, ua0, zz(xa0, True)), (xb0, ub0, zz(xb0, True)),
                        (xb1, ub1, zz(xb1, True)), (xa1, ua1, zz(xa1, True))])

    # Foam against the face, the shell, then the lens a skin proud of it inside a thin rim.
    band("rubber", 88, 100, 92, 108, inset=3)
    band("plastic_black", 92, 108, 100, 124)
    band("glass_dark", 100, 124, 101.5, 126.5, inset=5)

    def surface(th, out=0.0):
        """A point on the lens at angle th, `out` mm proud along its normal; and that normal."""
        x, u = at(th, 101.5 + out, 126.5 + out)
        nx, nu = m.sin(th) / 101.5, m.cos(th) / (126.5 * deep)
        ln = m.hypot(nx, nu)
        return (x, u), (nx / ln, nu / ln)

    # A camera module on each half: a low pod proud of the lens, three apertures in a triangle.
    zc = -31
    for side in (-1, 1):
        th = side * m.radians(30)
        (x, u), (nx, nu) = surface(th)
        tx, tu = nu, -nx  # along the lens, toward the temple on the right side
        k.rod("plastic_black", (x, u, zc), (x + nx * 7, u + nu * 7, zc), 12.5, segs=14)
        fx, fu = x + nx * 7, u + nu * 7
        # A machined face ring, so the apertures read against the black.
        k.rod("aluminium", (fx, fu, zc), (fx + nx * 0.8, fu + nu * 0.8, zc), 11.5, segs=14)
        fx, fu = fx + nx * 0.8, fu + nu * 0.8
        for (dl, dz, r) in ((-4.6, 3.4, 3.6), (4.6, 3.4, 3.6), (0, -4.8, 3.0)):
            cx, cu = fx + tx * dl, fu + tu * dl
            k.rod("glass_dark", (cx, cu, zc + dz), (cx + nx * 1.2, cu + nu * 1.2, zc + dz), r, segs=10)
        # Red LED dots: two outboard of the module.
        for dz in (5, -5):
            (lx, lu), _ = surface(th + side * m.radians(13))
            k.rod("led_red", (lx, lu, zc + dz), (lx + nx * 2, lu + nu * 2, zc + dz), 2.2, segs=8)
    # Three more over the bridge, on the rim.
    for dx in (-9, 0, 9):
        th = m.asin(dx / 100)
        x, u = at(th, 100, 124)
        k.rod("led_red", (x, u - 1, -11), (x, u + 2.5, -11), 1.8, segs=8)

    # The strap: wide and flat, round the back of the head at the eyes' height, clipped at the
    # temples.
    step = 2 if k.low else 1
    for i in range(0, 14, step):
        a0 = t0 + (2 * m.pi - 2 * t0) * i / 14
        a1 = t0 + (2 * m.pi - 2 * t0) * min(14, i + step) / 14
        p = [(96 * m.sin(a), 106 * m.cos(a)) for a in (a0, a1)]
        q = [(99 * m.sin(a), 109.5 * m.cos(a)) for a in (a0, a1)]
        k.hexa("rubber",
               [(p[0][0], p[0][1], -44), (p[1][0], p[1][1], -44), (q[1][0], q[1][1], -44), (q[0][0], q[0][1], -44),
                (p[0][0], p[0][1], -18), (p[1][0], p[1][1], -18), (q[1][0], q[1][1], -18), (q[0][0], q[0][1], -18)])
    for side in (-1, 1):
        x, u = at(side * t0, 101, 112)
        k.rod("plastic_black", (x - side * 4, u + 6, -31), (x + side * 2, u - 6, -31), 11, segs=8)


@item(view="front")
def night_optics(k):
    """The multispectral goggles (the item keeps its id): see multispectral_goggles."""
    multispectral_goggles(k)
    return {}


@item(view="front")
def thermal_sight(k):
    """Thermal sight: the head mount and a thermal monocular before the right eye, a boxy body with a
    wide germanium lens."""
    mount_band(k, "olive")
    thermal_monocular(k)
    return {}


@item(view="front")
def uas_goggles(k):
    """Original DJI FPV headset. Head pivot at the origin, front toward -Y."""
    shell, mask, pad = "enamel_grey", "iron", "rubber"

    def join_rings(col, rings):
        faces = [k.bm.faces.new(rings[0]), k.bm.faces.new(rings[-1][::-1])]
        for a, b in zip(rings, rings[1:]):
            for i in range(len(a)):
                faces.append(k.bm.faces.new([a[i-1], b[i-1], b[i], a[i]]))
        k._paint(faces, col)

    def loft(col, profile, sections, centre=(0, -30), side=1, rake=0):
        """Join XZ outlines at successive depths, scaling about the local centre."""
        rings = []
        cx, cz = centre
        for u, scale in sections:
            rings.append([k.bm.verts.new(k.P(side*(cx+(x-cx)*scale), u-rake*(x-cx)*scale, cz+(z-cz)*scale))
                          for x, z in profile])
        join_rings(col, rings)

    # Sweep closed cross sections around the brow. Each station gives the
    # width from centre, back and front depths, brow height and lower edge.
    def sweep(col, stations):
        rings = []
        for x, rear, front, top, bottom in [(-x, *v) for x, *v in stations[:0:-1]] + stations:
            flare = (abs(x)/92)**3
            rings.append([k.bm.verts.new(k.P(x, u, z)) for u, z in
                          ((rear, top), (front, top-5),
                           (front-6*flare, bottom+6), (rear+15*flare, bottom))])
        join_rings(col, rings)

    # The centre of the brow is almost straight. Most of the turn is
    # behind the front covers, where the shell returns to the strap lugs.
    casing = [(0, 131, 181, 19, -86), (15, 130, 180, 19, -84),
              (26, 129, 178, 24, -81), (45, 122, 173, 23, -76),
              (62, 112, 166, 21, -82), (76, 98, 155, 14, -78),
              (86, 86, 145, 3, -67), (92, 83, 139, -4, -43)]
    foam = [(0, 109, 135, 15, -72), (38, 105, 132, 16, -72),
            (56, 96, 123, 14, -70), (73, 74, 111, 9, -65), (87, 63, 95, -12, -43)]
    sweep(shell, [casing[i] for i in (0, 2, 4, 5, 7)] if k.low else casing)
    sweep(pad, [foam[i] for i in (0, 2, 4)] if k.low else foam)
    if k.low:
        k.bar(shell, 178, 191, -32, -6, 19)
    else:
        k.octo(shell, 177, 191, 20, -32, -6, .2)
        k.octo(shell, 179, 185, 32, -8, 16, .2)
        k.octo("iron", 184, 186, 24, 4, 8, .2)
    # Smaller inset covers framed by the four forward-facing antenna sockets.
    shield = [(6, -25), (8, -9), (19, 9), (55, 7), (73, -8), (68, -39),
              (49, -57), (32, -52), (23, -43)]
    sections = [(155, 1.02), (180, 1), (187, .83)]
    if k.low:
        shield = [shield[i] for i in (0, 2, 3, 4, 5, 6, 7)]
        sections = [(155, 1.02), (186, .91)]
    for s in (-1, 1):
        loft(mask, shield, sections, (39, -23), s, rake=.24)
        with k.detail():
            face = [(8, -24), (10, -12), (17, -7), (52, -2), (64, -13),
                    (60, -36), (35, -43), (29, -42)]
            loft(pad, face, [(185, 1), (188, 1)], (39, -23), s, rake=.24)
            loft("asphalt", face, [(187, .93), (189, .90)], (39, -23), s, rake=.24)
            k.tube(pad, 152, 161, -26, 2, x=s*76)
            k.octo("plastic_black", 73, 91, 11, -44, -11, x=s*90)
            k.bar("iron", 74, 78, -41, -14, 13, x=s*90)
            k.rod(pad, (s*66, 149, -70), (s*77, 159, -58), 7, segs=12)
            k.rod(mask, (s*10, 182, -32), (s*15, 182, -76), 1.4, segs=5)
            for j in range(5):
                k.bar(pad, 147+j*2, 150+j*2, 15, 23, 2, x=s*(32+5*j))
        for z, rise, run in ((0, 23, 28), (-49, -18, 33)):
            def along(t):
                return (s*(73+22*t), 152+run*t, z+rise*t)
            if k.low:
                k.rod("plastic_black", along(-.08), along(1), 7.3)
                continue
            k.rod("iron", along(-.08), along(.3), 7, segs=16)
            k.rod("plastic_black", along(.22), along(1), 7.3, segs=20)
            with k.detail():
                k.rod("plastic_grey", along(.03), along(.1), 10, segs=20)
                k.rod(pad, along(.17), along(.23), 8, segs=20)
                k.rod(pad, along(.94), along(1.02), 8, segs=20)
                k.rod("asphalt", along(1.02), along(1.035), 6, segs=16)

    # A flat elastic band runs around the temples to the rear crown strap.
    n = 6 if k.low else 20
    path = [(88, 104), *[(93*math.cos(math.pi*i/n), -107*math.sin(math.pi*i/n))
                        for i in range(n+1)], (-88, 104)]
    rings = []
    for x, u in path:
        rings.append([k.bm.verts.new(k.P(x*r, u*r, z)) for r, z in
                      ((1, -44), (.96, -44), (.96, -14), (1, -14))])
    join_rings("asphalt", rings)
    if k.low:
        return {}
    # Lay the loose crown strap back over the band for the inventory view.
    strap(k, "asphalt", 0, .025, .004, [(-.146, .019), (-.105, .028), (-.045, .024),
                                        (.051, .007), (.105, -.026)])
    k.octo("iron", 134, 155, 35, 15, 27, .25)
    k.octo(pad, 143, 156, 28, 19, 25, .25)
    k.bar("plastic_black", 26, 49, 19, 30, 31)
    for u, z in ((105, 0), (117, 2), (129, 4)):
        k.vcyl("plastic_black", z-5, z+7, 4, x=-87, u=u)
    for u in (106, 114, 122, 130):
        for z in (-12, -19, -26):
            k.rod(pad, (91, u, z), (93, u, z), 2.4, segs=8)
    loft("iron", [(6, -69), (13, -82), (-13, -82), (-6, -69)], [(179, 1), (182, 1)])
    return {}


# Pieces the figures wear, built only for the game (no icon): head gear split where it moves, its
# origin the centre of the head as the whole item's (characters.md, "Worn").
LOW_PARTS = {
    "worn-band-olive": lambda k: mount_band(k, "olive"),
    "worn-thermal": thermal_monocular,
    "worn-medkit": lambda k: medkit(k),
    "worn-trauma": lambda k: medkit(k, main="fabric_red", panel="fabric_grey"),
}


@item(view="upright")
def motion_tracker(k):
    """A handheld through-wall radar: a black unit 90 x 44 x 210 mm standing up, its screen showing a
    green sweep on the side the icon sees, the antenna panel on top."""
    k.hexa("plastic_black", [(-22, -45, 0), (22, -45, 0), (22, 45, 0), (-22, 45, 0),
                             (-22, -45, 170), (22, -45, 170), (22, 45, 170), (-22, 45, 170)])
    k.hexa("plastic_grey", [(-24, -50, 170), (24, -50, 170), (24, 50, 170), (-24, 50, 170),
                            (-24, -50, 210), (24, -50, 210), (24, 50, 210), (-24, 50, 210)])
    k.bar("glass_dark", -36, 36, 90, 160, 2, x=22.5)
    with k.detail():
        k.bar("led_green", -20, 20, 118, 122, 1, x=23.6)
        k.bar("led_green", -4, 4, 100, 150, 1, x=23.6)
    for z in (30, 50):
        k.bar("rubber", -30, -10, z, z + 12, 3, x=22.5)
    return {}


@item(view="three-quarter")
def isr_drone(k):
    """A small ISR quadcopter: a black body 120 mm across, four arms to rotors 300 mm apart, the thermal
    gimbal under the nose, standing on its skids."""
    k.vcyl("plastic_black", 40, 76, 50, segs=12)
    k.hexa("plastic_black", [(-30, -70, 40), (30, -70, 40), (30, 70, 40), (-30, 70, 40),
                             (-30, -70, 76), (30, -70, 76), (30, 70, 76), (-30, 70, 76)])
    for sx in (-1, 1):
        for su in (-1, 1):
            k.rod("plastic_black", (0, 0, 66), (sx * 150, su * 150, 76), 7, segs=6)
            k.vcyl("iron", 70, 90, 12, segs=10, x=sx * 150, u=su * 150)
            k.vcyl("glass_light", 92, 94, 95, segs=18, x=sx * 150, u=su * 150)
        k.rod("plastic_grey", (sx * 50, -60, 40), (sx * 70, -60, 0), 3, segs=4)
        k.rod("plastic_grey", (sx * 50, 60, 40), (sx * 70, 60, 0), 3, segs=4)
        k.rod("plastic_grey", (sx * 70, -70, 0), (sx * 70, 70, 0), 3, segs=4)
    k.vcyl("black_paint", 24, 40, 18, segs=10, u=60)
    k.rod("glass_dark", (0, 70, 30), (0, 80, 30), 10, segs=10)
    return {}


@item(view="three-quarter")
def recon_drone(k):
    """Matrice 4T with stopped, swept propellers. Nose toward -Y."""
    palette = dict(shell="plastic_grey", battery="enamel_grey", dark="plastic_black",
                   glass="glass_dark", lamp_red="signal_red", lamp_green="bin_green")

    def band(mat, rings):
        loops = [[k.bm.verts.new(k.P(-x, u, z)) for u, x, z in ring] for ring in rings]
        faces = [k.bm.faces.new(loops[0]), k.bm.faces.new(loops[-1][::-1])]
        for a, b in zip(loops, loops[1:]):
            for i in range(len(a)):
                faces.append(k.bm.faces.new([a[i-1], b[i-1], b[i], a[i]]))
        k._paint(faces, palette[mat])

    matrice.airframe(band, detailed=not k.low, folded=k.low)
    for (u, x, z), _, _ in matrice.motors(k.low).values():
        r = matrice.RADIUS
        h = z+matrice.HUB
        if k.low:
            # A pair of blades stacked lengthwise beside the battery.
            end = u - math.copysign(r, u)
            k.bar("plastic_black", min(u, end), max(u, end), h-3, h+4, 18, x=-x)
            continue
        a = math.copysign(math.radians(43 if u > 0 else 25), x)
        for angle in (a, a+math.pi):
            def blade(sw, points):
                k.extrude_z(sw, [((-x+d*math.cos(angle)-w*math.sin(angle))*MM,
                                  -(u+d*math.sin(angle)+w*math.cos(angle))*MM)
                                 for d, w in points], h*MM, (h+3)*MM)
            blade("plastic_black", [(3, -5), (46, -14), (103, -17), (r-10, -17),
                                    (r-10, -7), (77, 8), (36, 10), (3, 5)])
            blade("hazard_orange", [(r-10, -17), (r, -17), (r, -10), (r-10, -7)])
    if not k.low:
        k.vcyl("plastic_grey", 132, 137, 25, x=0, u=matrice.RTK, segs=24)
        k.vcyl("glass_light", 112, 118, 5, u=-75, segs=12)
        for u in range(-134, -91, 6):
            k.bar("iron", u, u+3, 113, 114, 45)
        for x in (-1, 1):
            k.tube("rubber", 110, 117, 100, 12, x=x*35)
            k.tube("glass_dark", 117, 120, 100, 8, x=x*35)
            k.rod("iron", (x*39, 104, 46), (x*46, 104, 46), 16, segs=16)
            k.bar("plastic_black", 96, 110, 46, 89, 7, x=x*41)
            k.bar("rubber", -92, -15, 72, 87, 4, x=x*44)
            for u in range(-90, -16, 7):
                k.bar("enamel_grey", u, u+2, 73, 86, 5, x=x*45)
        for x, z in ((-19, 61), (17, 39), (21, 17)):
            k.tube("enamel_grey", 140, 141, z, 5, x=x)
            k.tube("glass_dark", 141, 142, z, 4, x=x)
    return {}


@item(view="three-quarter")
def fpv_drone(k):
    """Static counterpart of build_fpv, with the lower deck 98 mm above ground."""
    carbon = "plastic_black"
    k.bar(carbon, -62, 66, 98, 103, 56)
    k.bar(carbon, -62, 62, 128, 131, 56)
    for sx in (-1, 1):
        for su in (-1, 1):
            x, u = sx*148, su*148
            k.hexa(carbon, [(sx*(d+w), su*(d-w), z) for z in (98, 103)
                            for d, w in ((12,-11), (155,-6), (155,6), (12,11))])
            k.vcyl("aluminium", 103, 128, 3.5, segs=8, x=sx*20, u=su*44)
            if k.low:
                turned_profile(k, [(102,18,"iron"), (110,20,"iron"), (117,20,"signal_red"),
                                   (132,16,"iron")], 4, offset_x=x, offset_u=u)
            else:
                for a, b, r, sw in [(98,104,19,carbon), (104,109,15,"iron"), (109,116,18,"signal_red"),
                                    (116,124,18,"iron"), (124,127,15,carbon), (127,135,10,"rubber"),
                                    (135,140,6,"aluminium")]:
                    k.vcyl(sw, a, b, r, segs=6 if r == 6 else 16, x=x, u=u)
                for j in range(8):
                    t = j*math.pi/4
                    k.vcyl("rubber", 126, 128, 2, segs=6, x=x+12*math.cos(t), u=u+12*math.sin(t))
                k.rod("rubber", (sx*28,su*28,105), (x,u,105), 3)
                k.vcyl("aluminium", 103, 106, 4, x=sx*86, u=su*86)
            for i in range(3):
                a = sx*(.42 if su > 0 else -.76) + (math.pi if sx < 0 else 0) + i*math.tau/3
                c, s = math.cos(a), math.sin(a)
                def blade(sw, points):
                    k.extrude_z(sw, [((x+d*c-w*s*sx*su)*MM, -(u+d*s+w*c*sx*su)*MM)
                                     for d,w in points], 129*MM, 132*MM)
                if k.low:
                    blade(carbon, [(0,-7),(125,-23),(125,-15),(25,12)])
                else:
                    blade(carbon, [(4,-6),(35,-16),(70,-20),(116,-23),(116,-13),
                                   (105,-6),(70,5),(35,12),(4,6)])
                    blade("hazard_orange", [(116,-23),(127,-23),(127,-18),(116,-13)])

    k.octo("municipal_blue", -66, 64, 60, 131, 174, ch=.16)
    for u in (-28, 26):
        if k.low:
            k.bar("rubber", u-9, u+9, 127, 176, 64)
        else:
            k.octo("rubber", u-9, u+9, 64, 127, 176, ch=.145)
            k.bar("iron", u-11, u+11, 174, 179, 10, x=15)
            k.bar(carbon, u-8, u+8, 178, 180, 7, x=15)
    k.bar("enamel_grey", -15, 13, 173, 175, 38)
    k.bar("bin_green", -23, 23, 108, 113, 49)
    k.bar(carbon, 43, 70, 103, 128, 32)
    k.tube("glass_dark", 70, 81, 117, 10)
    k.rod(carbon, (0,-62,133), (0,-96,190), 3, segs=6)
    if not k.low:
        k.bar("hazard_orange", 6, 13, 175, 176, 38)
        for u in (-11,-6,-1):
            k.bar("iron", u, u+2, 175, 176, 23, x=-4)
        k.bar("bin_green", -23, 23, 120, 123, 49)
        k.bar("iron", -19, 19, 103, 120, 36)
        for sx in (-1, 1):
            for u in range(-17, 18, 8):
                k.bar("aluminium", u, u+4, 113, 117, 5, x=sx*22)
            k.bar("iron", 42, 72, 103, 128, 4, x=sx*17)
            k.rod(carbon, (sx*18,-50,129), (sx*65,-118,116), 1.6)
            lead = [(sx*5,-64,143),(sx*5,-85,146),(sx*5,-100,129),(sx*5,-100,106),(sx*5,-55,103)]
            for p, q in zip(lead, lead[1:]):
                k.rod("signal_red" if sx == 1 else "rubber", p, q, 3)
        k.bar("safety_yellow", -106, -94, 103, 126, 19)
        k.rod("iron", (0,-93,185), (0,-99,195), 10, segs=16)
        k.tube("iron", 69, 78, 117, 13)
        k.tube("screen", 81, 82, 119, 3, x=-3)
        k.bar("led_green", 69, 71, 106, 110, 4, x=12)

    # Match the silhouette and colour breaks of the airborne model.
    turned_profile(k, [(-165,18,carbon), (-118,18,carbon), (-72,45,"olive"),
                       (-15,46.5,"olive"), (30,40,"olive"), (100,13,"olive"),
                       (110,8,"olive"), (126,7,"aluminium")], 6 if k.low else 24, axis_z=50)
    k.bar(carbon, -40, 40, 90, 98, 36)
    if not k.low:
        for u, r in ((-25,48),(25,43)):
            k.tube("rubber", u-3, u+3, 50, r, segs=24)
    return {}


def injector(k, cap="signal_red", body="plastic_grey", dose="fabric_red"):
    """An autoinjector (after the EpiPen): a 16 mm pen 150 mm long standing cap down, a dark window
    showing the dose, a safety cap on top. The colours tell which: haem serum red, sedative blue, the
    vampire sedative a black pen with yellow caps."""
    k.vcyl(cap, 0, 16, 7.5, 6.5, segs=12)
    k.vcyl(body, 16, 120, 8, segs=12)
    k.vcyl("glass_dark", 70, 100, 8.3, segs=12)
    with k.detail():
        k.vcyl(dose, 74, 96, 8.5, segs=12)
    k.vcyl(body, 120, 140, 8, 7, segs=12)
    k.vcyl(cap, 140, 152, 7, 6, segs=12)
    return {}


@item(view="upright")
def haem_serum(k):
    """The haem serum: the autoinjector in grey with red caps, the dose red."""
    return injector(k)


variant("sedative", injector, "upright", "haem-serum", cap="municipal_blue", dose="fabric_blue")
variant("vampire-sedative", injector, "upright", "haem-serum", cap="safety_yellow", body="plastic_black",
        dose="bin_green")


@item(view="three-quarter")
def sparkle(k):
    """The Sparkle: a xenon flash tube in a clear quartz body 50 mm across, the capacitor in the black base,
    the fuze on top."""
    k.vcyl("plastic_black", 0, 46, 25, segs=16)
    with k.detail():
        k.vcyl("safety_yellow", 36, 40, 25.3, segs=16)
    k.vcyl("glass_light", 46, 100, 23, segs=16)
    k.vcyl("lamp_cool", 50, 96, 8, segs=10)
    for a in range(0, 360, 90):
        x, u = 23 * math.cos(math.radians(a + 45)), 23 * math.sin(math.radians(a + 45))
        k.rod("plastic_black", (x, u, 46), (x, u, 100), 2.4, segs=4, smooth=False)
    k.vcyl("plastic_black", 100, 110, 25, segs=16)
    fuze(k, 110, spoon_sw="black_paint", reach=29)
    return {}


def lumen(k, lens):
    """A lumen lamp: a 70 mm finned head on a 40 mm body, a pistol grip and a fore-grip, 450 mm long;
    the lens glows in its band."""
    bz = 120
    k.side("plastic_black", 36, [(0, 96), (40, 96), (40, 150), (0, 146)])  # the battery cap
    k.tube("black_paint", 40, 300, bz, 22, segs=14)
    k.tube("black_paint", 300, 340, bz, 22, 36, segs=16)
    k.tube("black_paint", 340, 440, bz, 36, segs=16)
    with k.detail():
        for u in range(350, 430, 14):
            k.tube("iron", u, u + 6, bz, 38, segs=16)
    k.tube("iron", 440, 450, bz, 37, segs=16)
    k.tube(lens, 448, 451, bz, 31, segs=16)
    k.bar("black_paint", 120, 280, bz + 18, bz + 34, 18)  # the top rail
    cu, cz = k.grip("plastic_black", 90, 136, bz - 18, bz - 118, w=30, rake=18)
    k.guard("black_paint", 130, 184, bz - 44, bz - 18, w=10, t=6, trig=150)
    k.side("plastic_black", 30, [(230, bz - 20), (272, bz - 20), (268, bz - 100), (236, bz - 100)])
    return dict(grip=(0, cu, cz), muzzle=(0, 451, bz), support=(0, 252, bz - 60))


variant("lumen-365", lumen, "side", "lumen-365", lens="neon_pink")
variant("lumen-405", lumen, "side", "lumen-405", lens="screen")


@item(view="upright")
def lamp_battery(k):
    """A lumen lamp's battery: a black pack 60 x 40 x 120 mm, a yellow band, the contacts on top."""
    k.hexa("plastic_black", [(-30, -20, 0), (30, -20, 0), (30, 20, 0), (-30, 20, 0),
                             (-30, -20, 120), (30, -20, 120), (30, 20, 120), (-30, 20, 120)])
    k.bar("safety_yellow", -21, -19, 70, 90, 61)
    k.vcyl("brass", 120, 126, 5, segs=8, x=-12)
    k.vcyl("brass", 120, 126, 5, segs=8, x=12)
    return {}


def lance_capacitor(k):
    """Four-charge cartridge, shared with the mounted bank."""
    k.octo("iron", -25, 25, 70, 0, 140, ch=.12)
    for z in (0, 115):
        k.bar("rubber", -27, 27, z, z+15, 74)
    k.bar("signal_red", -26, 26, 100, 115, 73)
    k.vcyl("black_paint", 139, 150, 20)
    if not k.low:
        k.vcyl("iron", 150, 154, 16)
        for u in (-8,8):
            for x in (-7,7):
                k.vcyl("brass", 154, 160, 3, x=x, u=u)
        for sign in (-1,1):
            x = 35*sign
            k.bar("enamel_grey", -22, 22, 17, 98, 2, x=x)
            k.bar("plastic_black", -17, 17, 26, 72, 3, x=x)
            for z in range(30,70,10):
                k.bar("safety_yellow", -12, 12, z, z+6, 4, x=x)
            k.bar("rubber", -14, 14, 79, 91, 4, x=x)
            k.bar("signal_red", -9, 9, 82, 88, 5, x=x)
            for u in (-17,17):
                mg_pin(k, u, 8, sign*37, 3)
    return {}


# Ammunition has no equipment grid entry.
ITEMS.append(("lance-capacitor", lance_capacitor, "upright", (1, 2)))


@item()
def excimer_lance(k):
    """Workshop UV projector. Retain the existing grip, support and beam origin."""
    dark, frame, shell = "black_paint", "iron", "paint_white"
    markers = dict(grip=(0, 265-50*math.tan(math.radians(20)), 80),
                   muzzle=(0, 1081, 190), support=(0, 830, 90))
    # Open stock, overhanging cheek rest and rubber pad.
    k.side("rubber", 50, [(0,72),(26,78),(26,215),(0,210)])
    k.side(frame, 33, [(18,76),(18,100),(209,159),(209,137)])
    k.side(dark, 48, [(19,179),(195,179),(209,222),(19,214)])
    k.octo("enamel_grey", 32, 171, 56, 205, 230, ch=.22)
    # Structural spine, ceramic covers and exposed cooling block.
    k.octo(frame, 174, 915, 78, 130, 244, ch=.21)
    k.octo(shell, 201, 462, 86, 135, 253, ch=.20)
    k.octo(shell, 470, 629, 86, 150, 253, ch=.22)
    k.octo(shell, 838, 918, 88, 138, 246, ch=.20)
    gun_profile(k, "rubber", 34, [(297,250),(338,311),(534,311),(591,250),
                              (551,250),(521,286),(354,286),(332,250)])
    k.side(frame, 48, [(352,308),(368,338),(461,338),(483,308)])
    k.grip("rubber", 240, 290, 130, 30, w=32, rake=20)
    k.bar(dark, 271, 347, 89, 98, 15)
    k.bar(dark, 337, 351, 93, 132, 15)
    k.side("rubber", 42, [(797,133),(862,133),(846,45),(808,49)])
    if k.low:
        k.bar(dark, 596, 766, 113, 131, 78)
        k.bar(frame, 603, 743, 63, 114, 70)
        k.bar(frame, 742, 777, 59, 114, 77)
        k.bar("signal_red", 703, 719, 62, 115, 74)
        turned_profile(k, [(916,48,dark),(941,48,dark),(953,48,"safety_yellow"),(965,32,frame),(1022,32,frame),
                           (1030,43,dark),(1081,43,dark)], 6, axis_z=190)
        return markers

    k.bar(dark, 592, 777, 113, 133, 80)
    k.bar(frame, 742, 777, 59, 114, 77)
    previous = set(k.bm.verts)
    lance_capacitor(k)
    for v in k.bm.verts:
        if v not in previous:
            x,y,z = v.co
            v.co = (x, -.603-z, .088+y)

    for u in range(642,833,14):
        k.octo(dark, u, u+7, 92, 146, 258, ch=.16)
    k.bar(frame, 634, 837, 244, 251, 41)
    k.bar("rubber", 208, 610, 129, 139, 81)
    k.bar("enamel_grey", 465, 604, 138, 153, 79)
    k.side(dark, 10, [(298,132),(310,132),(307,105),(300,103)])
    k.tube(dark, 343, 488, 323, 17, segs=20)
    k.tube("glass_dark", 488, 490, 323, 14)
    k.tube("glass_light", 341, 343, 323, 13)
    for u in (356,457):
        k.tube("rubber", u, u+12, 323, 21)
    for sign in (-1,1):
        def panel(sw, a, b, lo, hi, x, w=2):
            k.bar(sw, a, b, lo, hi, w, x=sign*x)
        panel(frame, 226, 361, 166, 218, 43)
        panel(dark, 234, 353, 172, 212, 44)
        for u in range(243,345,12):
            panel("enamel_grey", u, u+5, 177, 207, 45)
        panel(frame, 384, 440, 182, 211, 43)
        panel("signal_red", 391, 433, 189, 204, 44)
        panel("enamel_grey", 490, 606, 174, 223, 43)
        panel(dark, 495, 601, 179, 218, 44)
        for u in range(504,590,22):
            panel("glass_light", u, u+14, 188, 209, 45)
        panel("safety_yellow", 851, 904, 170, 212, 44)
        k.side(dark, 2, [(862,176),(893,176),(877,206)], x=sign*45)
        mg_pin(k, 877, 186, sign*46, 4, "safety_yellow")
        for u in (217,445,487,611,851,905):
            for z in (168,228):
                mg_pin(k, u, z, sign*44, 3.5)
        panel(frame, 723, 759, 80, 101, 39)
        panel("signal_red", 728, 754, 84, 98, 40)
        for u,z in ((50,194),(154,193),(317,262),(559,263)):
            mg_pin(k, u, z, sign*(24 if z<200 else 17), 6)
    for z in range(56,116,10):
        k.bar(dark, 811, 844, z, z+4, 44)
    # Stepped objective with a recessed glass face and concentric retaining rings.
    turned_profile(k, [(914,49,dark),(941,49,dark),(944,50,"safety_yellow"),
                       (953,50,"safety_yellow"),(957,49,dark),(973,34,frame),
                       (1015,34,frame),(1027,43,dark),(1069,43,dark),
                       (1072,45,frame),(1081,45,frame),(1081,34,dark),
                       (1068,32,dark),(1067,30,"glass_dark")], 32, axis_z=190)
    for u in range(979,1013,8):
        k.tube(dark, u, u+4, 190, 36, segs=24)
    return markers


@item(view="three-quarter")
def flashbang(k):
    """M84-style stun grenade: a 44 mm steel tube 130 mm high, rows of ports, the fuze on top."""
    k.vcyl("galvanised", 0, 4, 22.5, segs=16)
    k.vcyl("enamel_grey", 4, 104, 22, segs=16)
    k.vcyl("galvanised", 104, 108, 22.5, segs=16)
    with k.detail():
        for z in (22, 44, 66, 88):
            for a in range(0, 360, 45):
                x, u = 22.2 * math.cos(math.radians(a)), 22.2 * math.sin(math.radians(a))
                k.vcyl("black_paint", z, z + 8, 3.4, segs=6, x=x, u=u)
    k.vcyl("safety_yellow", 96, 100, 22.3, segs=16)
    fuze(k, 108, reach=26)
    return {}


@item(view="three-quarter")
def strobe(k):
    """The strobe: a black polymer canister 50 mm across, the lamp under a clear dome on top, a cool
    band of windows round it; the fuze at the side so the dome looks every way."""
    k.vcyl("plastic_black", 0, 4, 26, segs=16)
    k.vcyl("plastic_black", 4, 70, 25, segs=16)
    with k.detail():
        for z in (12, 24, 36):
            k.vcyl("rubber", z, z + 6, 25.8, segs=16)
    k.vcyl("lamp_cool", 70, 90, 23, segs=16)
    for a in range(0, 360, 60):
        x, u = 25 * math.cos(math.radians(a)), 25 * math.sin(math.radians(a))
        k.rod("plastic_black", (x, u, 68), (x, u, 92), 2.6, segs=4, smooth=False)
    k.vcyl("plastic_black", 90, 96, 25, segs=16)
    k.pillow("glass_light", (0, 0, 96), (21, 21, 16), n=2.0, nu=16, nv=8)
    k.bar("plastic_black", -8, 8, 30, 60, 10, x=29)  # the switch
    return {}


@extra_grenade("frag")
def frag(k):
    """M67 fragmentation grenade: a 64 mm olive steel ball, a yellow band, the M213 fuze: 90 mm high."""
    k.pillow("olive", (0, 0, 33), (32, 32, 33), n=2.0, nu=18, nv=10)
    k.vcyl("safety_yellow", 44, 48, 30.6, segs=18)
    k.vcyl("olive", 60, 66, 12, segs=12)  # the neck
    fuze(k, 64, spoon_to=36, reach=24)
    return {}


@extra_grenade("smoke")
def smoke(k):
    """AN-M8 HC smoke grenade: the can in light green with a black band, emission holes on top."""
    can_grenade(k, "foliage_light", "black_paint")
    with k.detail():
        for a in range(0, 360, 90):
            x, u = 21 * math.cos(math.radians(a + 45)), 21 * math.sin(math.radians(a + 45))
            k.vcyl("glass_dark", 117.6, 118.3, 4, segs=8, x=x, u=u)
    return {}


@extra_grenade("uv-flare")
def uv_flare(k):
    """UV flare: a black polymer canister 50 mm across, 120 high, its UV lamp glowing through a band
    of windows and the top lens; a grip of rubber rings; the fuze and spoon as on the others."""
    k.vcyl("plastic_black", 0, 4, 26, segs=16)
    k.vcyl("plastic_black", 4, 66, 25, segs=16)
    k.vcyl("plastic_black", 92, 112, 25, segs=16)
    with k.detail():
        for z in (14, 26, 38):
            k.vcyl("rubber", z, z + 6, 25.8, segs=16)
    k.vcyl("neon_pink", 65, 93, 23, segs=16)
    for a in range(0, 360, 60):  # the cage bars across the windows
        x, u = 25 * math.cos(math.radians(a)), 25 * math.sin(math.radians(a))
        k.rod("plastic_black", (x, u, 64), (x, u, 94), 2.6, segs=4, smooth=False)
    k.vcyl("plastic_black", 112, 118, 22, segs=16)
    fuze(k, 118, spoon_sw="black_paint", reach=29)
    return {}


@item(view="three-quarter")
def medkit(k, main="upholstery_tan", panel="cardboard"):
    """Individual first-aid kit: a rip-away nylon pouch, coyote, 190 x 85 x 120 mm, stuffed full (soft
    edges, bulging faces), a clamshell zip with red pulls; a CAT tourniquet stowed on top. The
    advanced trauma kit is the same pouch in red with a grey panel."""
    n = 4.5
    k.pillow(main, (0, 0, 60), (95, 40, 60), n=n, bulge=.14)
    k.pillow(panel, (0, 43, 58), (58, 5, 32), n=6, nu=20, nv=6)  # the loop panel on the front
    # The clamshell zip round the top and sides, at mid-depth; its two red pulls at the top corners.
    with k.detail():
        zp = []
        for d in range(-30, 211, 12):
            th = math.radians(d)
            zp.append((96.5 * spow(math.cos(th), 2 / n), 0, 60 + 61.5 * spow(math.sin(th), 2 / n)))
        for p0, p1 in zip(zp, zp[1:]):
            k.rod("plastic_black", p0, p1, 2.4, segs=4, smooth=False)
        for sx in (-1, 1):
            k.bar("plastic_black", -4, 4, 117, 125, 10, x=sx * 62)
            k.ring("fabric_red", ItemKit.P(sx * 62, 0, 132), (1, 0, 0), .009, .0055, .004, segs=8)
    # The tourniquet (CAT): the folded black band, the windlass rod across it like a T-handle with
    # ridged ends, the C-shaped windlass clip at one end, a narrow white time strap, the red tip.
    k.pillow("rubber", (0, 0, 134), (58, 20, 15), n=4, nu=16, nv=6)
    k.rod("plastic_black", (6, -46, 156), (6, 46, 156), 6, segs=6, smooth=False)
    with k.detail():
        for u in (-46, -36, 36, 46):
            k.rod("plastic_black", (6, u - 2.5, 156), (6, u + 2.5, 156), 7.5, segs=6, smooth=False)
    k.bar("plastic_black", -8, 8, 147, 154, 16, x=6)  # the rod's seat on the band
    for u in (-22, 16):  # the clip: two horns and the bridge between them
        k.side("plastic_black", 10, [(u, 146), (u + 6, 146), (u + 6, 168), (u + 2, 170), (u, 166)], x=42)
    k.bar("plastic_black", -22, 22, 146, 152, 10, x=42)
    k.bar("paint_white", -21.5, 21.5, 118.5, 150, 15, x=-24)
    k.bar("fabric_red", -9, 9, 124, 146, 18, x=-66)
    k.bar(main, -23, 23, 117, 150, 10, x=-44)  # the holder's elastic
    return {}


variant("trauma-kit-adv", medkit, "three-quarter", "trauma-kit-adv", main="fabric_red", panel="fabric_grey")


def extra(name, view, size):
    """An item the game doesn't have yet: its icon takes the grid size (w, h) given here."""
    def deco(fn):
        ITEMS.append((name, fn, view, tuple(size)))
        return fn
    return deco


@extra("biopsy-kit", "three-quarter", (2, 1))
def biopsy_kit(k):
    """Field biopsy kit in a small hard case after the Peli 1150: 237 x 181 x 105 mm, grey, the lid
    seam a third of the way down, two black latches and a fold-down handle on the front, a pressure
    valve and a yellow biohazard label on the lid."""
    k.pillow("plastic_grey", (0, 0, 52.5), (118.5, 90.5, 52.5), n=10, nu=24, nv=8)
    k.pillow("plastic_black", (0, 0, 70), (119.5, 91.5, 2.5), n=10, nu=24, nv=4)  # the seam's gasket
    for sx in (-1, 1):  # the latches, over the seam
        k.bar("plastic_black", 89, 95, 48, 86, 34, x=sx * 62)
        with k.detail():
            k.bar("plastic_grey", 94, 96, 54, 62, 20, x=sx * 62)
    k.rod("plastic_black", (-34, 98, 60), (34, 98, 60), 5.5, segs=6)  # the handle, folded down
    for sx in (-1, 1):
        k.bar("plastic_black", 88, 98, 55, 66, 10, x=sx * 40)
    k.bar("safety_yellow", -42, 42, 104.6, 105.4, 120)  # the label
    with k.detail():
        k.bar("black_paint", -34, -26, 105.3, 105.7, 112)
        k.bar("black_paint", 26, 34, 105.3, 105.7, 112)
        k.vcyl("black_paint", 105.3, 105.8, 15, segs=12)
        k.vcyl("safety_yellow", 105.5, 106, 8, segs=12)
    k.vcyl("plastic_black", 105, 111, 11, segs=10, x=-88, u=-60)  # the valve
    return {}


@extra("tissue-sample", "upright", (1, 1))
def tissue_sample(k):
    """A tissue sample in its transport canister (UN 3373 secondary packaging): an aluminium tube
    44 mm across and 125 high, a ribbed white screw cap, a yellow band where the label goes."""
    k.vcyl("aluminium", 0, 3, 21, segs=16)
    k.vcyl("aluminium", 3, 96, 22, segs=16)
    k.vcyl("aluminium", 96, 100, 22, 19.5, segs=16)
    k.vcyl("safety_yellow", 30, 70, 22.4, segs=16)
    with k.detail():
        k.vcyl("black_paint", 42, 58, 22.6, segs=16)
        k.vcyl("safety_yellow", 44, 56, 22.8, segs=16)
    k.vcyl("paint_white", 100, 122, 23, segs=16)
    k.vcyl("paint_white", 122, 125, 23, 21, segs=16)
    with k.detail():  # the cap's grip ribs
        for a in range(0, 360, 20):
            x, u = 23 * math.cos(math.radians(a)), 23 * math.sin(math.radians(a))
            k.rod("enamel_white", (x, u, 102), (x, u, 120), 1.4, segs=4, smooth=False)
    return {}


@extra("phone", "top", (1, 1))
def phone(k):
    """A smartphone, face up: 147 x 72 x 8 mm in a black rubber case, the dark glass screen with a
    hole-punch camera, the camera block standing off the back."""
    k.pillow("rubber", (0, 0, 5), (37.5, 75, 5), n=8, nu=20, nv=6)
    k.bar("glass_dark", -70, 70, 9.4, 10.2, 66)
    with k.detail():
        k.vcyl("black_paint", 10.1, 10.4, 1.8, segs=8, u=-64)
        for u in (-30, 10):  # the buttons on the right side
            k.bar("rubber", u, u + 24, 4, 7, 2, x=-38.5)
    k.bar("plastic_black", -72, -40, 0, 2.5, 32, x=14)  # the camera block, under
    return {}


@extra("laptop", "three-quarter", (2, 2))
def laptop(k):
    """A 13-inch laptop, open at 110 degrees: an aluminium base 304 x 212 x 15 mm with a black
    keyboard and a grey trackpad, the lid 6 mm thick with its dark screen and bezel. The hinge is at
    the back (u = 0), the front edge toward the viewer."""
    W, D = 152, 212
    k.bar("aluminium", 0, D, 0, 15, 2 * W)
    k.bar("plastic_black", 14, 112, 15, 15.6, 270)  # the keyboard
    with k.detail():
        for r in range(6):
            k.bar("plastic_grey", 16 + r * 16, 28 + r * 16, 15.5, 16, 262)
    k.bar("plastic_grey", 128, 196, 15, 15.5, 112)  # the trackpad
    a = math.radians(110)
    d = (math.cos(a), math.sin(a))  # up the lid, (u, z)
    n = (math.sin(a), -math.cos(a))  # out of the screen, toward the front
    L, T = 212, 6

    def quad(x, s0, s1, o0, o1):
        """(x, u, z) corners of a lid slab between s0..s1 up it and o0..o1 off its back."""
        base = (0, 15)
        pt = lambda s, o: (x, base[0] + s * d[0] + o * n[0], base[1] + s * d[1] + o * n[1])
        return [pt(s0, o0), pt(s1, o0), pt(s1, o1), pt(s0, o1)]
    k.hexa("aluminium", quad(-W, 0, L, -T, 0) + quad(W, 0, L, -T, 0))
    k.hexa("black_paint", quad(-W + 4, 3, L - 3, 0, .6) + quad(W - 4, 3, L - 3, 0, .6))  # the bezel
    k.hexa("glass_dark", quad(-W + 10, 10, L - 12, .6, 1.1) + quad(W - 10, 10, L - 12, .6, 1.1))
    return {}


# ---------------------------------------------------------------- build
def finish(k, name, mat, coll, pts, view):
    """Moves the item's origin to its place (the grip, or the middle of its base); adds the marker empties."""
    if view == "side":
        off = Vector(ItemKit.P(*pts["grip"]))
    elif view == "front":
        off = Vector()
    else:
        vs = [v.co for v in k.bm.verts]
        off = Vector(((min(v.x for v in vs) + max(v.x for v in vs)) / 2, (min(v.y for v in vs) + max(v.y for v in vs)) / 2, min(v.z for v in vs)))
    bmesh.ops.translate(k.bm, vec=-off, verts=k.bm.verts)
    ob = k.finish(name, mat, coll)
    ob["item"] = name
    ob["icon_view"] = view
    marker_offset = Vector() if pts.get("local_markers") else off
    for key in ("muzzle", "support"):
        if key in pts:
            e = bpy.data.objects.new(f"{name}_{key}", None)  # three.js strips dots from node names
            e.empty_display_type = "SPHERE"
            e.empty_display_size = .015
            e.location = Vector(ItemKit.P(*pts[key])) - marker_offset
            e.parent = ob
            coll.objects.link(e)
    return ob


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat = make_material(make_images(bpy.app.tempdir or "/tmp"))
    built = []
    colls = {}
    rows = {"side": ("weapons", 0), "front": ("worn", 2), "upright": ("carried", 4), "three-quarter": ("carried", 4), "top": ("carried", 4), "rounds": ("carried", 4)}
    shared = {n for ns in SHARED.values() for n in ns}
    jobs = [j for j in ITEMS if not (LOW and (j[0] in shared or j[0] in ICON_ONLY))]
    if LOW:  # the shared models stand in for their items; the figures' worn pieces
        jobs += [(name, lambda k: {}, "upright", ns[0]) for name, ns in SHARED.items()]
        jobs += [(name, lambda k, fn=fn: fn(k) or {}, "front", (2, 2)) for name, fn in LOW_PARTS.items()]
        GAME["ammo-can"] = ammo_can_game
    for i, (name, fn, view, base) in enumerate(jobs):
        group, y = rows[view]
        if group not in colls:
            colls[group] = bpy.data.collections.new(group)
            bpy.context.scene.collection.children.link(colls[group])
        k = ItemKit(LOW)
        if LOW and name in GAME:
            with k.detail():  # the detailed builder, for its markers only
                pts = fn(k)
            GAME[name](k)
        else:
            pts = fn(k)
        ob = finish(k, name, mat, colls[group], pts, view)
        if isinstance(base, tuple):
            ob["size_wh"] = list(base)
        else:
            ob["size_of"] = base
        ob.location = (i * .5, y, 0)
        built.append(ob)
    os.makedirs(os.path.dirname(BLEND), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND)
    for ob in built:
        tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
        dims = ob.dimensions
        print(f"ITEM {ob.name:14s} {tris:5d} tris  {dims.x * 1000:6.0f} x {dims.y * 1000:6.0f} x {dims.z * 1000:6.0f} mm")


main()
