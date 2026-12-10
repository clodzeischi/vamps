# Builds the drones as flown in battle and exports them to <dir>/recon.glb and
# <dir>/fpv.glb: in each one object "body" and four props,
# "prop_<corner>_<cw|ccw>", each with its origin on its motor's axis so the
# game spins it (render/battle/droneModels.ts). Low poly, placed vertex by
# vertex (no subdivision): under 500 faces a drone. Real size in metres; the
# game draws them larger. Materials are named for the game to swap for its own
# (COLOURS below).
#
# The recon drone, after a DJI Mavic / Air (a folding camera quad):
#   * Side: a flat top falling steeply to a raked sensor face on the nose and
#     more gently to the tail; a flat belly; the gimbal hung under the nose.
#   * Top: narrow nose and tail, widest at the arms' hinges.
#   * Front arms hinge high at the body's front corners and run straight out
#     and forward, level; the motors on their tips. Under each front motor
#     hangs the landing leg, a flat fin that holds the antenna.
#   * Rear arms hinge low under the tail and run back, out and down, so the
#     rear props turn below the front ones.
#   * The battery is the top's rear two thirds; sensor faces at nose, tail and
#     belly; red lights ahead on the front pods, green behind on the rear.
#
# The FPV, after the strike drones flown at the front (a 10-inch quad):
#   * A true-X carbon frame: a 5 mm bottom plate with four arms and round
#     motor pads, a top plate on four alloy standoffs, the stack between.
#   * 28-size motors, an anodised band on each bell; three-blade props.
#   * A 6S2P Li-ion pack in blue wrap strapped on top; its red and black
#     leads out of the back to a mated pair of XT60s, and on into the stack.
#   * The FPV camera in a cage up front, tilted up; a lollipop VTX antenna and
#     two receiver whips behind.
#   * A PG-7 warhead slung under on a printed saddle with zip ties, its
#     detonator lead run up to the frame.
#
# Axes (Blender): the nose toward +X, up +Z, the left side +Y (glTF: nose +X,
# up +Y, right +Z, as the game's units face). Built in millimetres.
#
# /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \
#   --python scripts/build-drone.py -- public/assets/drones [--preview <dir>]
import math, os, sys
import bpy, bmesh
from mathutils import Matrix, Vector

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


    # ----- The body: ten-point sections, tail to nose -----
    def section(x, w, t, bot, rake=0.0):
        """A section at x: half-width w, top t, bottom bot; the top chamfered, the sides near upright,
        the belly flat. `rake` leans it (x moves by rake per mm up), for the raked faces."""
        h = t - bot
        half = [(0, t), (.74 * w, t - .07 * h), (w, t - .36 * h), (.97 * w, bot + .3 * h), (.74 * w, bot + .02 * h)]
        yz = half + [(0, bot)] + [(-y, z) for y, z in reversed(half[1:])]
        mid = (t + bot) / 2
        return [V(x + rake * (z - mid), y, z) for y, z in yz]


    #          x    w    top  bottom  rake
    BODY = [
        (-114, 22, 14, -8, .25),  # the tail's face, raked
        (-102, 33, 24, -19, .12),
        (-78, 41, 30, -24, 0),
        (-20, 44, 33, -25, 0),
        (30, 45, 31, -25, 0),  # the front arms' hinges: widest
        (62, 38, 24, -23, -.1),
        (86, 27, 14, -20, -.2),
        (100, 17, 6, -15, -.35),  # the nose's face, narrow and raked back
    ]


    def body_paint(s, j):
        # The battery: the top's middle and shoulders from the tail's grip to just short of the hinges.
        if s in (1, 2, 3) and j in (9, 0):
            return "battery"
        # Downward sensors under the middle.
        if s == 3 and j in (4, 5):
            return "dark"
        return None


    b.band([section(*s) for s in BODY], "shell", ("dark", "dark"), body_paint)

    # ----- The gimbal under the nose: a mount, a side arm, the camera head with two lenses -----
    b.box((72, -12, -27), (92, 12, -18), "dark")
    b.box((90, -22, -48), (100, -17, -25), "dark")
    # The head: an octagonal block across, the lenses out of its face.
    b.prism(V(101, 17, -43), V(0, -1, 0), 17, 34, 8, "dark", turn=math.pi / 8)
    for z, r in ((-37, 7.5), (-50, 5.5)):
        b.prism(V(115, 0, z), V(1, 0, 0), r, 4, 6, "glass", (False, True))

    # ----- Arms, pods, motors; the front legs -----
    # corner: (motor, hinge, spin)
    MOTORS = {
        "fl": (V(98, 128, 22), V(32, 38, 18), "ccw"),
        "fr": (V(98, -128, 22), V(32, -38, 18), "cw"),
        "rl": (V(-104, 122, -10), V(-62, 30, -16), "cw"),
        "rr": (V(-104, -122, -10), V(-62, -30, -16), "ccw"),
    }
    PROP_Z = 16  # the prop's hub above the motor's base


    def arm(root, tip, w0, w1, h0, h1):
        """A flattened six-sided arm, root to tip, tapering."""
        d = (tip - root).normalized()
        side = d.cross(V(0, 0, 1)).normalized()
        up = side.cross(d).normalized()
        if up.z < 0:
            up = -up

        def ring(c, w, h):
            return [c + side * (y * w) + up * (z * h) for y, z in ((.55, 1), (1, 0), (.55, -1), (-.55, -1), (-1, 0), (-.55, 1))]

        mid = root.lerp(tip, .5)
        b.band([ring(root, w0, h0), ring(mid, (w0 + w1) / 2, (h0 + h1) / 2), ring(tip, w1, h1)], "shell")


    for k, (m, hinge, _) in MOTORS.items():
        front = k[0] == "f"
        arm(hinge, m - V(0, 0, 6), 13, 9, 7, 5.5)

        # The pod round the motor's base: a light on its front (red) or back (green).
        def pod_paint(s, j, front=front):
            if front and j == 0:
                return "lamp_red"
            if not front and j == 4:
                return "lamp_green"
            return None

        b.prism(m - V(0, 0, 14), V(0, 0, 1), 15, 15, 8, "shell", paint=pod_paint)
        # The motor's bell.
        b.prism(m + V(0, 0, 1), V(0, 0, 1), 12.5, 12, 8, "dark", (False, True), turn=math.pi / 8)
        if front:
            # The leg: a flat fin straight down under the motor, long front to back, thin across: the antenna.
            def fin(z, half_len, half_th, dx=0.0, m=m):
                c = m + V(dx, 0, z)
                return [c + V(half_len, 0, 0), c + V(0, half_th, 0), c + V(-half_len, 0, 0), c + V(0, -half_th, 0)]

            b.band([fin(-12, 11, 4), fin(-34, 9, 3, 1), fin(-52, 5, 2.5, 3)], "shell", (None, "shell"))

    body = b.object("body")


    # ----- Props: two swept, twisted blades, one object per motor -----
    def prop(name, spin):
        """Blades along ±X; a ccw prop's leading edge is toward +Y on the +X blade. One-sided (the game
        draws both sides)."""
        s = 1 if spin == "ccw" else -1
        p = Build()
        #          r    chord  pitch  swept back
        STATIONS = [(9, 10, 24, 0), (30, 21, 18, 1), (60, 20, 13, 4), (90, 13, 10, 9), (112, 5, 8, 14)]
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
    for k, (m, _, spin) in MOTORS.items():
        o = prop(f"prop_{k}_{spin}", spin)
        o.location = (m + V(0, 0, PROP_Z)) * MM
        props.append(o)

    return [body, *props]


def build_fpv():
    """The FPV strike drone: returns its objects (the body, then the props)."""
    b = Build()
    L = 209  # a motor's distance from the middle: a 10-inch frame, 418 mm motor to motor across

    # ----- The bottom plate: a true X, the arms tapering to round pads -----
    outline = []
    for ang in (45, 135, 225, 315):
        a = math.radians(ang)
        d, n = V(math.cos(a), math.sin(a), 0), V(-math.sin(a), math.cos(a), 0)
        m = d * L
        outline += [d * 34 - n * 14, d * (L - 24) - n * 9]
        for rel in (-90, -45, 0, 45, 90):
            r = math.radians(rel)
            outline.append(m + (d * math.cos(r) + n * math.sin(r)) * 17)
        outline += [d * (L - 24) + n * 9, d * 34 + n * 14]
    b.band([[p + V(0, 0, z) for p in outline] for z in (0, 5)], "carbon", ("carbon", "carbon"))
    # The top plate on its standoffs, the stack between.
    top = [V(x, y, 0) for x, y in ((62, -16), (62, 16), (48, 28), (-48, 28), (-62, 16), (-62, -16), (-48, -28), (48, -28))]
    b.band([[p + V(0, 0, z) for p in top] for z in (30, 33)], "carbon", ("carbon", "carbon"))
    for x in (44, -44):
        for y in (20, -20):
            b.prism(V(x, y, 5), V(0, 0, 1), 3.5, 25, 4, "alu", (False, False))
    b.box((-16, -16, 6), (16, 16, 22), "dark")

    # ----- Motors: the stator's base, the bell with its anodised band -----
    MOTORS = {"fl": (45, "ccw"), "rl": (135, "cw"), "rr": (225, "ccw"), "fr": (315, "cw")}
    motor_at = {}
    for k, (ang, _) in MOTORS.items():
        a = math.radians(ang)
        m = V(math.cos(a) * L, math.sin(a) * L, 5)
        motor_at[k] = m
        b.prism(m, V(0, 0, 1), 15, 6, 6, "dark", (False, False))
        b.prism(m + V(0, 0, 6), V(0, 0, 1), 18, 7, 8, "anodised", (False, False), turn=math.pi / 8)
        b.prism(m + V(0, 0, 13), V(0, 0, 1), 18, 10, 8, "dark", (False, True), turn=math.pi / 8)

    # ----- The pack on top: a chamfered block of cells, two straps round it and the top plate -----
    def chamfered(hw, z0, z1, c):
        return [(hw - c, z0), (hw, z0 + c), (hw, z1 - c), (hw - c, z1), (-hw + c, z1), (-hw, z1 - c), (-hw, z0 + c), (-hw + c, z0)]

    pack = chamfered(30, 33, 76, 7)
    b.band([[V(x, y, z) for y, z in pack] for x in (-66, 64)], "pack", ("pack", "pack"))
    strap = chamfered(32, 28.5, 78, 7)
    for x in (-28, 26):
        b.band([[V(x + dx, y, z) for y, z in strap] for dx in (-9, 9)], "strap")

    # ----- Power: the pack's leads out of its back to the XT60s, the drone's on into the stack -----
    for y, wire in ((5, "wire_red"), (-5, "wire_black")):
        tube(b, [V(-62, y, 44), V(-82, y, 47), V(-97, y * .8, 38), V(-100, y * .8, 27)], 2.8, 4, wire)
        tube(b, [V(-100, y * .8, 5), V(-90, y, -1), V(-58, y, 6), V(-24, y, 14)], 2.8, 4, wire)
    # The connectors, mated: the pack's above, the drone's below; yellow, a D in section.
    d_shape = [(4.5, -8.5), (4.5, 8.5), (-2, 8.5), (-4.5, 6), (-4.5, -6), (-2, -8.5)]
    for z0, z1, grow in ((16, 28, 0), (4, 16.5, .6)):
        b.band([[V(-100 + x * (1 + grow / 4), y * (1 + grow / 8), z) for x, y in d_shape] for z in (z0, z1)], "xt60", ("xt60", "xt60"))

    # ----- The camera up front in its cage, tilted up -----
    for y0, y1 in ((14, 17), (-17, -14)):
        b.box((42, y0, 5), (70, y1, 30), "carbon")
    tilt = Matrix.Rotation(math.radians(-25), 3, "Y")
    cam = V(58, 0, 18)
    rotated_box(b, cam, (19, 19, 19), tilt, "dark")
    fwd = tilt @ V(1, 0, 0)
    b.prism(cam + fwd * 9.5, fwd, 7, 8, 6, "glass", (False, True))

    # ----- Antennas: the VTX's lollipop raked up behind, the receiver's two whips -----
    base, tip = V(-58, 0, 33), V(-96, 0, 92)
    tube(b, [base, tip], 2.2, 4, "dark")
    b.prism(tip, (tip - base).normalized(), 9, 7, 6, "dark")
    for y in (18, -18):
        tube(b, [V(-50, y, 33), V(-118, y * 3.6, 18)], 1.2, 3, "dark")

    # ----- The warhead slung under: a turned PG-7 head on a printed saddle, zip-tied -----
    AXIS = -48
    #          radius  x (tail to nose): the printed tail cap, the neck, the body, the ogive, the fuze
    PROFILE = [(18, -165), (18, -118), (45, -72), (46.5, -15), (40, 30), (27, 70), (13, 100), (8, 110), (7, 126)]
    rings = [
        [V(x, r * math.cos(2 * math.pi * k / 8 + math.pi / 8), AXIS + r * math.sin(2 * math.pi * k / 8 + math.pi / 8)) for k in range(8)]
        for r, x in PROFILE
    ]
    b.band(rings, "olive", ("printed", "alu"), lambda s, j: "printed" if s == 0 else "alu" if s == len(PROFILE) - 2 else None)
    b.box((-40, -18, -6), (40, 18, 0), "printed")
    tie = [(-20, 6), (20, 6), (48, -10), (48, -48), (34, -83), (0, -97), (-34, -83), (-48, -48), (-48, -10)]
    for x in (-25, 25):
        b.band([[V(x + dx, y, z) for y, z in tie] for dx in (-2.5, 2.5)], "strap")
    # The detonator's lead, from the tail cap up under the frame.
    tube(b, [V(-165, 0, AXIS), V(-150, 0, -14), V(-40, 0, -3)], 1.8, 4, "wire_red")

    body = b.object("body")

    # ----- Props: three swept blades on a hub, an alloy nut on top -----
    def prop(name, spin):
        s = 1 if spin == "ccw" else -1
        p = Build()
        #          r    chord  pitch  swept back
        STATIONS = [(9, 12, 26, 0), (35, 27, 20, 2), (70, 24, 15, 7), (105, 15, 11, 14), (127, 5, 9, 21)]
        for blade in range(3):
            rot = Matrix.Rotation(2 * math.pi * blade / 3, 3, "Z")
            rows = []
            for r, c, pitch, back in STATIONS:
                a = math.radians(pitch)
                rows.append([rot @ V(r, s * (f * c * math.cos(a) - back), f * c * math.sin(a)) for f in (.5, -.5)])
            for (le0, te0), (le1, te1) in zip(rows, rows[1:]):
                p.face([le0, te0, te1, le1], "prop")
        p.prism(V(0, 0, -4), V(0, 0, 1), 9, 8, 6, "prop", (False, True), lambda s, j: None)
        p.prism(V(0, 0, 4), V(0, 0, 1), 5, 5, 6, "alu", (False, True))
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


for name, build, dist in (("recon", build_recon, 1.25), ("fpv", build_fpv, 1.6)):
    clear()
    objs = build()
    export(objs, os.path.join(OUT, f"{name}.glb"))
    if PREVIEW:
        preview(name, dist)
