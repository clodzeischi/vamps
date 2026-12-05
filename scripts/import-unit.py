# Imports a rigged character from Tripo (FBX, Mixamo skeleton) into its own
# source .blend, ready for hand fixes and export by scripts/export-units.py
# (docs/design/characters.md):
#
# * keeps only the armature and the meshes it deforms (strays go);
# * applies Tripo's 0.01 armature scale, turns the figure to face −Y (read
#   off its feet), and scales it to --height metres (the top of the head),
#   feet on the ground, centred;
# * colour only: the base colour image halved down to TEX px and packed, every
#   other map dropped, the material matte (roughness 1, no metal);
# * the head fix: Tripo's rig sometimes weights the head and lower jaw to the
#   neck and chest. Everything above the jawline goes wholly to Head: level
#   with the Head joint at the back, sloping down in front to under the chin,
#   with a short fade into the neck below it. --no-head-fix skips it.
#
# --texture <png> uses that image as the colour map instead of the FBX's: for
# a rig export that dropped its material (Tripo does), or a hand-painted fix.
# The UVs must be the ones it was painted on.
#
# Rerunning overwrites the .blend: hand edits after this step, never before.
#
# B=/Applications/Blender.app/Contents/MacOS/Blender
# $B -b --python scripts/import-unit.py -- <in.fbx> ~/Documents/Blends/Vamps/battlescape/units/<name>.blend \
#   [--height 1.78] [--no-head-fix] [--texture colour.png]
import math, os, sys
import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1 :]
SRC, OUT = os.path.abspath(args[0]), os.path.abspath(os.path.expanduser(args[1]))
HEIGHT = float(args[args.index("--height") + 1]) if "--height" in args else 1.78
HEAD_FIX = "--no-head-fix" not in args
TEXTURE = os.path.abspath(os.path.expanduser(args[args.index("--texture") + 1])) if "--texture" in args else None
TEX = 512

# The jawline (the head fix): its slope in front of the Head joint (down per metre forward),
# its lowest point as a share of the head's height (joint to crown), and the fade below it (m).
JAW_SLOPE = 1.1  # (when no chin is found in the profile)
# The side profile's band either side of the middle (m), and the share of the mouth's reach
# under which the profile has left the chin for the throat.
PROFILE_BAND = 0.03
CHIN_SHARE = 0.7
JAW_DROP = 0.36
# Under the chin (lower than a quarter of the head's height below the joint), how far to the side
# of the head's middle the jawline reaches, as a share of the head's height (beyond: a collar).
JAW_WIDTH = 0.3
# Elsewhere below the joint (the jaw's angle by the ears): beyond it, a stand collar, a radio.
JAW_SIDE = 0.4
BLEND = 0.02


def unit_kit_short(name):
    return name.split(":")[-1]


def bone(name):
    """The Mixamo bone's real name in this rig (with or without the mixamorig: prefix)."""
    for b in ARM.data.bones:
        if b.name.split(":")[-1] == name:
            return b.name
    raise KeyError(name)


bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=SRC)

arms = [o for o in bpy.data.objects if o.type == "ARMATURE"]
if len(arms) != 1:
    sys.exit(f"expected one armature in {SRC}, found {len(arms)}")
ARM = arms[0]
MESHES = [
    o
    for o in bpy.data.objects
    if o.type == "MESH" and any(m.type == "ARMATURE" and m.object == ARM for m in o.modifiers)
]
if not MESHES:
    sys.exit("no mesh is deformed by the armature")
for o in list(bpy.data.objects):
    if o is not ARM and o not in MESHES:
        print("removed stray", o.name)
        bpy.data.objects.remove(o)
for a in list(bpy.data.actions):
    bpy.data.actions.remove(a)

name = os.path.splitext(os.path.basename(OUT))[0]
ARM.name = name
for i, m in enumerate(MESHES):
    m.name = name + ("_body" if i == 0 else f"_body{i}")

# Apply the import scale, then scale to height with the feet on the ground.
bpy.ops.object.select_all(action="DESELECT")
for o in [ARM] + MESHES:
    o.select_set(True)
bpy.context.view_layer.objects.active = ARM
bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)


def bounds():
    lo, hi = Vector((1e9,) * 3), Vector((-1e9,) * 3)
    for m in MESHES:
        for v in m.data.vertices:
            w = m.matrix_world @ v.co
            lo, hi = Vector(map(min, lo, w)), Vector(map(max, hi, w))
    return lo, hi


# Face −Y (glTF's +Z, the convention three.js figures face): Tripo's exports
# vary, so read the facing off the feet (heel to toe).
rest = {b.name: ARM.matrix_world @ b.head_local for b in ARM.data.bones}
toe = sum((rest[bone(s + "ToeBase")] - rest[bone(s + "Foot")] for s in ("Left", "Right")), Vector())
turn = math.atan2(-1, 0) - math.atan2(toe.y, toe.x)
turn = round(turn / (math.pi / 2)) * (math.pi / 2)  # exports are axis-aligned; a stance isn't
ARM.rotation_euler = (0, 0, turn)
bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
print(f"turned {math.degrees(turn) % 360:.0f}° to face -Y")

lo, hi = bounds()
s = HEIGHT / (hi.z - lo.z)
ARM.scale = (s, s, s)
ARM.location = (-(lo.x + hi.x) / 2 * s, -(lo.y + hi.y) / 2 * s, -lo.z * s)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
lo, hi = bounds()
print(f"height {hi.z - lo.z:.3f} m, width {hi.x - lo.x:.3f}, depth {hi.y - lo.y:.3f}")

# Colour only, matte.
for m in MESHES:
    for slot in m.material_slots:
        mat = slot.material
        if not mat or not mat.use_nodes:
            continue
        nt = mat.node_tree
        bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        base = bsdf.inputs["Base Color"]
        img = None
        if base.is_linked and base.links[0].from_node.type == "TEX_IMAGE":
            img = base.links[0].from_node.image
        if TEXTURE:
            img = bpy.data.images.load(TEXTURE)
            tex = nt.nodes.new("ShaderNodeTexImage")
            tex.image = img
            tex.location = (bsdf.location.x - 300, bsdf.location.y)
            nt.links.new(tex.outputs["Color"], base)
        if not img:
            print("warning: no colour map (pass --texture)")
        for n in list(nt.nodes):
            if n.type == "TEX_IMAGE" and n.image is not img:
                nt.nodes.remove(n)
            elif n.type in ("NORMAL_MAP", "BUMP", "SEPARATE_COLOR", "SEPARATE_RGB"):
                nt.nodes.remove(n)
        for k in ("Metallic", "Roughness", "Normal"):
            for l in list(bsdf.inputs[k].links):
                nt.links.remove(l)
        bsdf.inputs["Metallic"].default_value = 0
        bsdf.inputs["Roughness"].default_value = 1
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = 0.2
        if img:
            img.name = name
            if img.size[0] > TEX:
                img.scale(TEX, TEX)
            img.pack()
            print(f"texture {img.size[0]}x{img.size[1]}")
        mat.name = name
for i in list(bpy.data.images):
    if i.users == 0:
        bpy.data.images.remove(i)

# The head fix.
if HEAD_FIX:
    rest = {b.name: ARM.matrix_world @ b.head_local for b in ARM.data.bones}
    H, N = rest[bone("Head")], rest[bone("Neck")]
    foot, toe = rest[bone("LeftFoot")], rest[bone("LeftToeBase")]
    fwd = Vector((toe.x - foot.x, toe.y - foot.y, 0)).normalized()
    # The jawline, in the head's side view: level with the Head joint behind it, sloping down
    # in front to under the chin, no lower than JAW_DROP of the head's height below the
    # joint. Above it, all Head; a band of BLEND metres below it fades into the neck.
    top = rest[bone("HeadTop_End")].z if any(unit_kit_short(b.name) == "HeadTop_End" for b in ARM.data.bones) else H.z + 0.18
    hh = top - H.z
    side = fwd.cross(Vector((0, 0, 1)))
    for m in MESHES:
        head = m.vertex_groups.get(bone("Head")) or m.vertex_groups.new(name=bone("Head"))
        hi_ = head.index
        # The chin, off the face's own side profile: down the middle, how far forward the
        # face reaches at each centimetre below the joint, down to the Neck joint (below it,
        # a collar or the chest reaches forward again). Walking down from the mouth, the
        # chin is the last height before the profile falls back under CHIN_SHARE of the
        # mouth's reach for two samples running (one alone is a stray vertex; a low-poly
        # face skips heights).
        prof = {}
        floor = (N.z - H.z) + 0.01
        for v in m.data.vertices:
            w = m.matrix_world @ v.co
            f, z = (w - H).dot(fwd), w.z - H.z
            if abs((w - H).dot(side)) < PROFILE_BAND and floor < z <= 0.005 and f > 0:
                k = round(-z * 100)
                prof[k] = max(prof.get(k, 0.0), f)
        chin = None
        mouth = [prof[k] for k in range(0, 4) if k in prof]
        if mouth and len(prof) > 2:
            reach = max(mouth)
            cut = CHIN_SHARE * reach
            ks = sorted(prof)
            last, low = ks[0], 0
            for k in ks:
                if prof[k] >= cut:
                    last, low = k, 0
                else:
                    low += 1
                    if low == 2:
                        break
            chin = (reach, -(last + 0.5) / 100)
        if chin:
            print(f"chin {chin[0]:.3f} m forward, {-chin[1]:.3f} m below the Head joint")
        moved = 0
        for v in m.data.vertices:
            w = m.matrix_world @ v.co
            f, z = (w - H).dot(fwd), w.z - H.z
            across = abs((w - H).dot(side))
            if z < 0 and across > (JAW_WIDTH if z < -0.25 * hh else JAW_SIDE) * hh:
                continue
            if chin:
                # From the base of the skull (behind the joint, level) down to under the chin.
                line = chin[1] * min(1.0, max(0.0, f / chin[0]))
            else:
                line = max(-JAW_SLOPE * max(f, 0.0), -JAW_DROP * hh)
            t = min(1.0, max(0.0, (z - (line - BLEND)) / (BLEND + 0.005)))
            t = t * t * (3 - 2 * t)
            if t <= 0:
                continue
            now = next((g.weight for g in v.groups if g.group == hi_), 0.0)
            if t <= now + 1e-3:
                continue
            others = [(g.group, g.weight) for g in v.groups if g.group != hi_ and g.weight > 0]
            total = sum(wt for _, wt in others)
            for gi, wt in others:
                if t >= 0.999 or total <= 0:
                    m.vertex_groups[gi].remove([v.index])
                else:
                    m.vertex_groups[gi].add([v.index], wt / total * (1 - t), "REPLACE")
            head.add([v.index], t, "REPLACE")
            moved += 1
        print(f"head fix: {moved} vertices weighted to Head on {m.name}")

faces = sum(len(m.data.polygons) for m in MESHES)
print(f"{name}: {faces} faces, {len(ARM.data.bones)} bones")
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=OUT, compress=True)
print("saved", OUT)
