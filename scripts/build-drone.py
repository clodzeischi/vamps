# Builds the drones as flown in battle and exports them to <dir>/recon.glb and
# <dir>/fpv.glb: in each one object "body" and four props,
# "prop_<corner>_<cw|ccw>", each with its origin on its motor's axis so the
# game spins it (render/battle/droneModels.ts). Low poly, placed vertex by
# vertex (no subdivision): under 500 faces a drone. Real size in metres; the
# game draws them larger. Materials are named for the game to swap for its own
# (COLOURS below).
#
# The Matrice 4T shares its airframe with the inventory model. Only the
# flight model has independent rotors and uses the battle materials.
#
# The flying FPV retains the inventory silhouette. Simplified rings,
# painted bands and a single surface for each blade keep it near 600 triangles.
#
# Axes (Blender): the nose toward +X, up +Z, the left side +Y (glTF: nose +X,
# up +Y, right +Z, as the game's units face). Built in millimetres.
#
# /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \
#   --python scripts/build-drone.py -- public/assets/drones [--preview <dir>]
import math, os, sys
import bpy, bmesh
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import matrice  # noqa: E402

args = sys.argv[sys.argv.index("--") + 1:]
OUT = os.path.abspath(args[0])  # the folder
PREVIEW = os.path.abspath(args[args.index("--preview") + 1]) if "--preview" in args else None
MM = .001

COLOURS = {
    "shell": (0.30, 0.31, 0.33),
    "battery": (0.15, 0.155, 0.17),
    "dark": (0.03, 0.032, 0.035),
    "glass": (0.006, 0.008, 0.012),
    "prop": (0.05, 0.052, 0.056),
    "lamp_red": (1, 0.05, 0.03),
    "lamp_green": (0.05, 1, 0.2),
    "carbon": (0.025, 0.026, 0.028),
    "alu": (0.55, 0.56, 0.58),
    "pcb": (0.03, 0.15, 0.09),
    "anodised": (0.6, 0.06, 0.04),
    "pack": (0.05, 0.22, 0.65),
    "strap": (0.02, 0.02, 0.02),
    "xt60": (0.85, 0.65, 0.05),
    "wire_red": (0.55, 0.03, 0.03),
    "wire_black": (0.015, 0.015, 0.015),
    "olive": (0.17, 0.2, 0.1),
    "printed": (0.08, 0.08, 0.085),
}
MATS = list(COLOURS)


def V(x, y, z):
    return Vector((x, y, z))


def material(name):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    c = COLOURS[name]
    m.diffuse_color = (*c, 1)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*c, 1)
    bsdf.inputs["Roughness"].default_value = .15 if name == "glass" else .55
    return m


class Build:
    """One mesh, faces added by hand, each with its material."""

    def __init__(self):
        self.bm = bmesh.new()

    def face(self, pts, mat):
        f = self.bm.faces.new([self.bm.verts.new(p) for p in pts])
        f.material_index = MATS.index(mat)
        return f

    def band(self, rings, mat, caps=None, paint=None):
        """Rings of equal count joined by quads (closed round), capped by `caps` (start, end materials).
        `paint(segment, j)` may give a face its own material."""
        vs = [[self.bm.verts.new(p) for p in r] for r in rings]
        n = len(rings[0])
        for s, (a, b) in enumerate(zip(vs, vs[1:])):
            for j in range(n):
                f = self.bm.faces.new((a[j], a[(j + 1) % n], b[(j + 1) % n], b[j]))
                f.material_index = MATS.index((paint and paint(s, j)) or mat)
        if caps:
            for ring, m in ((vs[0], caps[0]), (vs[-1], caps[1])):
                if m:
                    f = self.bm.faces.new(ring)
                    f.material_index = MATS.index(m)

    def prism(self, centre, axis, r, length, sides, mat, caps=(True, True), paint=None, turn=0.0):
        """A regular prism along `axis` from `centre` (its base) `length` long."""
        axis = axis.normalized()
        u = axis.orthogonal().normalized()
        w = axis.cross(u)
        ring = [
            u * (r * math.cos(turn + 2 * math.pi * i / sides)) + w * (r * math.sin(turn + 2 * math.pi * i / sides))
            for i in range(sides)
        ]
        rings = [[centre + p for p in ring], [centre + axis * length + p for p in ring]]
        self.band(rings, mat, (mat if caps[0] else None, mat if caps[1] else None), paint)

    def box(self, lo, hi, mat):
        x0, y0, z0 = lo
        x1, y1, z1 = hi
        ring = lambda x: [V(x, y0, z0), V(x, y1, z0), V(x, y1, z1), V(x, y0, z1)]
        self.band([ring(x0), ring(x1)], mat, (mat, mat))

    def object(self, name):
        bm = self.bm
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bmesh.ops.scale(bm, vec=(MM, MM, MM), verts=bm.verts)
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        for m in MATS:
            me.materials.append(material(m))
        ob = bpy.data.objects.new(name, me)
        bpy.context.collection.objects.link(ob)
        for p in me.polygons:
            p.use_smooth = True
        es = ob.modifiers.new("e", "EDGE_SPLIT")
        es.split_angle = math.radians(42)
        return ob


def frame_at(d):
    """Two axes square to the direction d: across, and up (as near world up as it goes)."""
    side = d.cross(V(0, 0, 1))
    if side.length < 1e-6:
        side = V(0, 1, 0)
    side.normalize()
    up = side.cross(d).normalized()
    return side, -up if up.z < 0 else up


def tube(b, path, r, sides, mat, caps=False):
    """A wire or rod along a polyline, `sides` round."""
    rings = []
    for i, p in enumerate(path):
        d = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        side, up = frame_at(d)
        rings.append(
            [p + side * (r * math.cos(2 * math.pi * k / sides + math.pi / 4)) + up * (r * math.sin(2 * math.pi * k / sides + math.pi / 4)) for k in range(sides)]
        )
    b.band(rings, mat, (mat, mat) if caps else None)


def rotated_box(b, centre, size, rot, mat):
    """A box of `size` turned by `rot` (a 3x3 matrix) about its centre."""
    hx, hy, hz = (s / 2 for s in size)
    ring = lambda x: [centre + rot @ V(x, y, z) for y, z in ((-hy, -hz), (hy, -hz), (hy, hz), (-hy, hz))]
    b.band([ring(-hx), ring(hx)], mat, (mat, mat))


def build_recon():
    """The recon drone: returns its objects (the body, then the props)."""
    b = Build()


    # Centre the airframe on the flight pivot and keep rotor origins local.
    def point(u, x, z):
        return V(u, x, z-80)

    def band(mat, rings):
        b.band([[point(*p) for p in ring] for ring in rings], mat, (mat, mat))

    matrice.airframe(band)
    body = b.object("body")

    # ----- Props: two swept, twisted blades, one object per motor -----
    def prop(name, spin):
        """Blades along ±X; a ccw prop's leading edge is toward +Y on the +X blade. One-sided (the game
        draws both sides)."""
        s = 1 if spin == "ccw" else -1
        p = Build()
        #          r    chord  pitch  swept back
        STATIONS = [(9, 10, 24, 0), (30, 21, 18, 1), (60, 20, 13, 4), (90, 13, 10, 9), (matrice.RADIUS, 5, 8, 14)]
        for blade in (0, 1):
            rot = Matrix.Rotation(math.pi * blade, 3, "Z")
            rows = []
            for r, c, pitch, back in STATIONS:
                a = math.radians(pitch)
                rows.append([rot @ V(r, s * (f * c * math.cos(a) - back), f * c * math.sin(a)) for f in (.5, -.5)])
            for (le0, te0), (le1, te1) in zip(rows, rows[1:]):
                p.face([le0, te0, te1, le1], "prop")
        return p.object(name)


    props = []
    for k, (m, _, spin) in matrice.MOTORS.items():
        o = prop(f"prop_{k}_{spin}", spin)
        o.location = (point(*m) + V(0, 0, matrice.HUB)) * MM
        props.append(o)

    return [body, *props]


def build_fpv():
    """The FPV strike drone: returns its objects (the body, then the props)."""
    b = Build()
    L = 209  # a motor's distance from the middle: a 10-inch frame, 418 mm motor to motor across

    # Taper the arms into one continuous X.
    outline = []
    for ang in (45, 135, 225, 315):
        a = math.radians(ang)
        d, n = V(math.cos(a), math.sin(a), 0), V(-math.sin(a), math.cos(a), 0)
        outline += [d*34 - n*14, d*(L+12) - n*12, d*(L+12) + n*12, d*34 + n*14]
    b.band([[p + V(0, 0, z) for p in outline] for z in (0, 5)], "carbon", ("carbon", "carbon"))
    b.box((-62, -28, 30), (62, 28, 33), "carbon")
    for x in (44, -44):
        for y in (20, -20):
            b.prism(V(x, y, 5), V(0, 0, 1), 4, 25, 3, "alu", (False, False))
    b.box((-21, -22, 5), (21, 22, 22), "dark")
    b.box((-23, -25, 22), (23, 25, 26), "pcb")

    # ----- Motors: the stator's base, the bell with its anodised band -----
    MOTORS = {"fl": (45, "ccw"), "rl": (135, "cw"), "rr": (225, "ccw"), "fr": (315, "cw")}
    motor_at = {}
    for k, (ang, _) in MOTORS.items():
        a = math.radians(ang)
        m = V(math.cos(a) * L, math.sin(a) * L, 5)
        motor_at[k] = m
        rings = [[m + V(r*math.cos(i*math.pi/2), r*math.sin(i*math.pi/2), z)
                  for i in range(4)] for r, z in ((17, 0), (21, 6), (21, 13), (18, 23))]
        b.band(rings, "dark", (None, "dark"), lambda segment, j: "anodised" if segment == 1 else None)

    # ----- The pack on top: a chamfered block of cells, two straps round it and the top plate -----
    def chamfered(hw, z0, z1, c):
        return [(hw - c, z0), (hw, z0 + c), (hw, z1 - c), (hw - c, z1), (-hw + c, z1), (-hw, z1 - c), (-hw, z0 + c), (-hw + c, z0)]

    pack = chamfered(30, 33, 76, 7)
    b.band([[V(x, y, z) for y, z in pack] for x in (-66, 64)], "pack", ("pack", "pack"))
    for x0, x1, mat in ((-15, 6, "alu"), (6, 13, "xt60")):
        b.face([V(x0,-19,76.5), V(x1,-19,76.5), V(x1,19,76.5), V(x0,19,76.5)], mat)
    strap = chamfered(32, 28.5, 78, 7)
    for x in (-28, 26):
        b.band([[V(x + dx, y, z) for y, z in strap] for dx in (-9, 9)], "strap")

    tube(b, [V(-64, 0, 44), V(-98, 0, 32), V(-93, 0, 10), V(-48, 0, 6)], 4, 3, "wire_red")
    b.box((-104, -8, 12), (-89, 8, 29), "xt60")

    tilt = Matrix.Rotation(math.radians(-25), 3, "Y")
    cam = V(58, 0, 18)
    rotated_box(b, cam, (23, 28, 23), tilt, "dark")
    fwd = tilt @ V(1, 0, 0)
    b.prism(cam + fwd * 9.5, fwd, 9, 8, 4, "glass", (False, True))

    base, tip = V(-58, 0, 33), V(-96, 0, 92)
    tube(b, [base, tip], 3, 3, "dark")
    b.prism(tip, (tip - base).normalized(), 10, 8, 4, "dark")

    AXIS = -48
    #          radius  x (tail to nose): the printed tail cap, the neck, the body, the ogive, the fuze
    PROFILE = [(18, -165), (18, -118), (45, -72), (46.5, -15), (35, 45), (9, 110), (7, 126)]
    rings = [
        [V(x, r * math.cos(2 * math.pi * k / 6), AXIS + r * math.sin(2 * math.pi * k / 6)) for k in range(6)]
        for r, x in PROFILE
    ]
    b.band(rings, "olive", ("printed", "alu"), lambda s, j: "printed" if s == 0 else "alu" if s == len(PROFILE) - 2 else None)
    tie = [(0, 8), (25, -6), (49, -48), (25, -90), (-25, -90), (-49, -48), (-25, -6)]
    for x in (-25, 25):
        scale = 1 if x < 0 else .92
        b.band([[V(x + dx, y * scale, -48 + (z + 48) * scale) for y, z in tie] for dx in (-3, 3)], "strap")

    body = b.object("body")

    # ----- Props: three swept blades on a hub, an alloy nut on top -----
    def prop(name, spin):
        s = 1 if spin == "ccw" else -1
        p = Build()
        #          r    chord  pitch  swept back
        STATIONS = [(9, 12, 26, 0), (39, 27, 20, 2), (90, 20, 13, 11), (127, 5, 9, 21)]
        for blade in range(3):
            rot = Matrix.Rotation(2 * math.pi * blade / 3, 3, "Z")
            rows = []
            for r, c, pitch, back in STATIONS:
                a = math.radians(pitch)
                rows.append([rot @ V(r, s * (f * c * math.cos(a) - back), f * c * math.sin(a)) for f in (.5, -.5)])
            for (le0, te0), (le1, te1) in zip(rows, rows[1:]):
                p.face([le0, te0, te1, le1], "prop")
        p.prism(V(0, 0, -4), V(0, 0, 1), 10, 8, 4, "prop", (False, True))
        p.prism(V(0, 0, 4), V(0, 0, 1), 6, 5, 4, "alu", (False, True))
        return p.object(name)

    props = []
    for k, (_, spin) in MOTORS.items():
        o = prop(f"prop_{k}_{spin}", spin)
        o.location = (motor_at[k] + V(0, 0, 27)) * MM
        props.append(o)
    return [body, *props]


def export(objs, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_normals=True,
        export_texcoords=False,
    )
    faces = sum(len(o.data.polygons) for o in objs)
    tris = sum(len(p.vertices) - 2 for o in objs for p in o.data.polygons)
    print(f"wrote {path}: {faces} faces, {tris} triangles")


def preview(name, dist):
    """Workbench renders from round about, for looking at the shape."""
    os.makedirs(PREVIEW, exist_ok=True)
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "STUDIO"
    sc.display.shading.color_type = "MATERIAL"
    sc.display.shading.show_cavity = True
    sc.render.resolution_x, sc.render.resolution_y = 1200, 800
    cam = bpy.data.objects.get("cam")
    if not cam:
        cam_data = bpy.data.cameras.new("cam")
        cam_data.lens = 85
        cam = bpy.data.objects.new("cam", cam_data)
        sc.collection.objects.link(cam)
    sc.camera = cam
    for view, (az, el) in {
        "front-quarter": (35, 25),
        "side": (90, 2),
        "top": (0, 89.5),
        "front-low": (0, 2),
        "rear-quarter": (210, 30),
    }.items():
        a, e = math.radians(az), math.radians(el)
        target = Vector((0, 0, -0.01))
        cam.location = target + Vector((math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e))) * dist
        cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = os.path.join(PREVIEW, f"{name}-{view}.png")
        bpy.ops.render.render(write_still=True)


def clear():
    for o in list(bpy.data.objects):
        if o.name != "cam":
            bpy.data.objects.remove(o)
    for me in list(bpy.data.meshes):
        bpy.data.meshes.remove(me)


for name, build, dist in (("recon", build_recon, 2.45), ("fpv", build_fpv, 1.6)):
    clear()
    objs = build()
    export(objs, os.path.join(OUT, f"{name}.glb"))
    if PREVIEW:
        preview(name, dist)
