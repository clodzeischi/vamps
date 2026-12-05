# Renders a unit .blend for checking: front, side and back with its texture,
# and the same three with the Head bone's weights painted (red = 1, blue = 0),
# side by side in one PNG. Optionally poses it with a clip first.
#
# B=/Applications/Blender.app/Contents/MacOS/Blender
# $B -b <unit>.blend --python scripts/check-unit.py -- out.png [--bone Head] [--clip walk.fbx --frame 10] [--head]
import math, os, sys
import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1 :]
OUT = os.path.abspath(args[0])
BONE = args[args.index("--bone") + 1] if "--bone" in args else "Head"
CLIP = args[args.index("--clip") + 1] if "--clip" in args else None
FRAME = int(args[args.index("--frame") + 1]) if "--frame" in args else 1
HEAD = "--head" in args  # frame the head and neck close
PX = 400

scene = bpy.context.scene
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
meshes = [o for o in bpy.data.objects if o.type == "MESH"]

if CLIP:
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import unit_kit

    src = unit_kit.import_clip(CLIP)
    act = unit_kit.retarget(src, arm, "check")
    unit_kit.drop(src)
    arm.animation_data_create()
    arm.animation_data.action = act
    scene.frame_set(FRAME)

# Bounds of the posed figure.
dg = bpy.context.evaluated_depsgraph_get()
lo, hi = Vector((1e9,) * 3), Vector((-1e9,) * 3)
for m in meshes:
    me = m.evaluated_get(dg).to_mesh()
    for v in me.vertices:
        w = m.matrix_world @ v.co
        lo, hi = Vector(map(min, lo, w)), Vector(map(max, hi, w))
    m.evaluated_get(dg).to_mesh_clear()
c = (lo + hi) / 2
size = max(hi.z - lo.z, hi.x - lo.x, hi.y - lo.y) * 1.08
if HEAD:
    hb = next(p for p in arm.pose.bones if p.name.split(":")[-1] == "Head")
    c = arm.matrix_world @ hb.head
    size = 0.5

scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in [
    e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items
] else "BLENDER_EEVEE"
scene.render.resolution_x = scene.render.resolution_y = PX
scene.render.film_transparent = False
scene.view_settings.view_transform = "Standard"
world = bpy.data.worlds.new("w") if not scene.world else scene.world
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.35, 0.35, 0.35, 1)
world.node_tree.nodes["Background"].inputs[1].default_value = 1.0

cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
scene.collection.objects.link(cam)
cam.data.type = "ORTHO"
cam.data.ortho_scale = size
scene.camera = cam
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
sun.data.energy = 3
scene.collection.objects.link(sun)

# Weight material: Head weights as a colour attribute.
for m in meshes:
    g = next((vg for vg in m.vertex_groups if vg.name.split(":")[-1] == BONE), None)
    attr = m.data.color_attributes.get("check") or m.data.color_attributes.new("check", "FLOAT_COLOR", "POINT")
    for v in m.data.vertices:
        w = 0.0
        if g:
            for e in v.groups:
                if e.group == g.index:
                    w = e.weight
        attr.data[v.index].color = (w, 0.1, 1 - w, 1)
wmat = bpy.data.materials.new("check")
wmat.use_nodes = True
nt = wmat.node_tree
ca = nt.nodes.new("ShaderNodeVertexColor")
ca.layer_name = "check"
nt.links.new(ca.outputs[0], nt.nodes["Principled BSDF"].inputs["Base Color"])
orig = {m: [s.material for s in m.material_slots] for m in meshes}

# The direction each camera looks: the figure faces −Y, its left toward +X.
views = [("front", (0, 1, 0)), ("left", (-1, 0, 0)), ("back", (0, -1, 0))]
tiles = []
for weights in (False, True):
    for m in meshes:
        for i, s in enumerate(m.material_slots):
            s.material = wmat if weights else orig[m][i]
    for vn, d in views:
        d = Vector(d)
        cam.location = c - d * 10
        cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        sun.rotation_euler = (d + Vector((0.3, 0, -0.6))).to_track_quat("-Z", "Y").to_euler()
        path = OUT + f".{vn}{int(weights)}.png"
        scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        tiles.append(path)

sheet = bpy.data.images.new("sheet", PX * 3, PX * 2)
px = [0.0] * (PX * 3 * PX * 2 * 4)
for k, p in enumerate(tiles):
    im = bpy.data.images.load(p)
    ip = list(im.pixels)
    col, row = k % 3, 1 - k // 3
    for y in range(PX):
        j = ((row * PX + y) * PX * 3 + col * PX) * 4
        px[j : j + PX * 4] = ip[y * PX * 4 : (y + 1) * PX * 4]
    os.remove(p)
sheet.pixels = px
sheet.filepath_raw = OUT
sheet.file_format = "PNG"
sheet.save()
print("WROTE", OUT, "bounds", tuple(round(x, 3) for x in hi - lo))
