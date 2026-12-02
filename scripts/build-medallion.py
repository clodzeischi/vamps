# Builds one geoscape medallion (docs/design/ui.md, "Geoscape models"): the
# HUMINT medallion's oval coin, raised rim and recessed face, with a
# game-icons emblem standing in relief, exported to glTF for the game.
# Run by scripts/build-medallions.mjs, which writes the emblem's SVG:
#
# /Applications/Blender.app/Contents/MacOS/Blender -b --python scripts/build-medallion.py -- \
#   <emblem.svg> <out.glb> "<Holo material name>" [<out.blend>]
import sys, bpy, bmesh
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
svg, out, material = args[0], args[1], args[2]
blend = args[3] if len(args) > 3 else None

# The HUMINT medallion's size (metres; 1 m = 0.001 globe units): 14.8 x 20 oval,
# the rim 1.2 high, the face recessed to 0.7, the emblem standing to 2.0.
RX, RY = 7.4, 10.0
INNER = 0.86
RIM, FACE, TOP = 1.2, 0.7, 2.0
EMBLEM = 11.0  # the emblem's longest side

bpy.ops.wm.read_factory_settings(use_empty=True)


def oval(rx, ry, z0, z1, name):
    bpy.ops.mesh.primitive_cylinder_add(vertices=72, radius=1, depth=z1 - z0, location=(0, 0, (z0 + z1) / 2))
    o = bpy.context.object
    o.name = name
    o.scale = (rx, ry, 1)
    bpy.ops.object.transform_apply(scale=True)
    return o


coin = oval(RX, RY, 0, RIM, "body")
# A rounded lip: bevel the top edge a little.
bev = coin.modifiers.new("lip", "BEVEL")
bev.width = 0.25
bev.segments = 2
bev.limit_method = "ANGLE"
cut = oval(RX * INNER, RY * INNER, FACE, RIM + 1, "cut")
b = coin.modifiers.new("face", "BOOLEAN")
b.operation = "DIFFERENCE"
b.object = cut
bpy.context.view_layer.objects.active = coin
bpy.ops.object.modifier_apply(modifier="lip")
bpy.ops.object.modifier_apply(modifier="face")
bpy.data.objects.remove(cut)

# The emblem: the icon's filled shapes, extruded.
before = set(bpy.data.objects)
bpy.ops.import_curve.svg(filepath=svg)
curves = [o for o in bpy.data.objects if o not in before and o.type == "CURVE"]
for c in curves:
    c.data.dimensions = "2D"
    c.data.fill_mode = "BOTH"
    c.data.extrude = 0.5
bpy.ops.object.select_all(action="DESELECT")
for c in curves:
    c.select_set(True)
bpy.context.view_layer.objects.active = curves[0]
bpy.ops.object.convert(target="MESH")
bpy.ops.object.join()
em = bpy.context.object
em.name = "emblem"
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
# Fit it: centred, its longest side EMBLEM, standing from the face to TOP.
pts = [v.co for v in em.data.vertices]
lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
size = hi - lo
k = EMBLEM / max(size.x, size.y)
kz = (TOP - FACE) / max(size.z, 1e-6)
for v in em.data.vertices:
    v.co = Vector((
        (v.co.x - (lo.x + hi.x) / 2) * k,
        (v.co.y - (lo.y + hi.y) / 2) * k,
        FACE + (v.co.z - lo.z) * kz,
    ))
# Merge the importer's doubled points so the relief shades cleanly.
bm = bmesh.new()
bm.from_mesh(em.data)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.001)
bm.to_mesh(em.data)
bm.free()

# One mesh named body, one Holo material (the game draws its shader by the name).
bpy.ops.object.select_all(action="DESELECT")
em.select_set(True)
coin.select_set(True)
bpy.context.view_layer.objects.active = coin
bpy.ops.object.join()
body = bpy.context.object
body.name = "body"
mat = bpy.data.materials.new(material)
body.data.materials.clear()
body.data.materials.append(mat)
bpy.ops.object.shade_flat()

if blend:
    bpy.ops.wm.save_as_mainfile(filepath=blend)
bpy.ops.object.select_all(action="DESELECT")
body.select_set(True)
bpy.ops.export_scene.gltf(
    filepath=out, export_format="GLB", use_selection=True, export_apply=True,
    export_materials="EXPORT", export_normals=True, export_texcoords=False, export_yup=True,
)
print(f"EXPORTED {material} -> {out} ({len(body.data.polygons)} faces)")
