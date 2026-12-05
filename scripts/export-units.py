# Exports characters to the game (docs/design/characters.md):
#
# * every unit .blend in a folder (made by scripts/import-unit.py, then fixed
#   by hand) to <out>/<name>.glb: the skinned mesh and its armature, the
#   packed colour texture embedded as JPEG, no animations;
# * with --clips <dir>, every Mixamo clip there (FBX, "Without Skin") to
#   <out>/animations.glb: one armature, one animation per clip named by its
#   file (walk.fbx → "walk"), shared by every character (they share the
#   Mixamo skeleton). Mixamo's clips rest in a T-pose and ours in an A-pose,
#   so each is retargeted (unit_kit.retarget), not copied by bone name.
#
# B=/Applications/Blender.app/Contents/MacOS/Blender
# $B -b --python scripts/export-units.py -- ~/Documents/Blends/Vamps/battlescape/units \
#   public/assets/characters [--only civilian_m,thrall] [--clips <dir>]
import glob, os, sys
import bpy
from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import unit_kit

args = sys.argv[sys.argv.index("--") + 1 :]
SRC, OUT = (os.path.abspath(os.path.expanduser(a)) for a in args[:2])
ONLY = set(args[args.index("--only") + 1].split(",")) if "--only" in args else None
CLIPS = os.path.abspath(os.path.expanduser(args[args.index("--clips") + 1])) if "--clips" in args else None
os.makedirs(OUT, exist_ok=True)


def export(path, animations):
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=False,
        export_image_format="JPEG",
        export_jpeg_quality=88,
        export_skins=True,
        export_animations=animations,
        export_animation_mode="ACTIONS",
        export_force_sampling=False,  # only what is keyed: bone rotations and the hips' travel
        export_frame_step=1,
        export_def_bones=False,
        export_apply=False,
        export_yup=True,
        export_extras=False,
        export_cameras=False,
        export_lights=False,
    )
    print(f"wrote {path} ({os.path.getsize(path) // 1024} KB)")


units = sorted(glob.glob(os.path.join(SRC, "*.blend")))
for f in units:
    name = os.path.splitext(os.path.basename(f))[0]
    if ONLY and name not in ONLY:
        continue
    bpy.ops.wm.open_mainfile(filepath=f)
    if not any(o.type == "ARMATURE" for o in bpy.data.objects):
        print("skipped (no armature)", f)
        continue
    for o in list(bpy.data.objects):
        if o.type not in ("ARMATURE", "MESH"):
            bpy.data.objects.remove(o)
    for o in bpy.data.objects:
        if o.type == "ARMATURE":
            o.animation_data_clear()
            o.data.pose_position = "REST"
    export(os.path.join(OUT, name + ".glb"), False)

if CLIPS:
    # The reference rig: any unit (they share the skeleton); its hips height scales the clips.
    ref = next((f for f in units if not ONLY or os.path.splitext(os.path.basename(f))[0] in ONLY), units[0])
    bpy.ops.wm.open_mainfile(filepath=ref)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    for o in list(bpy.data.objects):
        if o is not arm:
            bpy.data.objects.remove(o)
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)
    arm.animation_data_create()
    for f in sorted(glob.glob(os.path.join(CLIPS, "*.fbx"))):
        clip = os.path.splitext(os.path.basename(f))[0]
        src = unit_kit.import_clip(f)
        if not src or not (src.animation_data and src.animation_data.action):
            print("skipped (no animation)", f)
            if src:
                unit_kit.drop(src)
            continue
        act = unit_kit.retarget(src, arm, clip)
        # Fingers: only the keys a straight blend can't give (most of the file otherwise).
        n0, n1 = unit_kit.thin(act)
        print(f"  fingers {n0} -> {n1} keys")
        bpy.data.actions.remove(unit_kit.drop(src))
        t = arm.animation_data.nla_tracks.new()
        t.name = clip
        t.strips.new(clip, 1, act)
        t.mute = True
        print(f"clip {clip}: {int(act.frame_range[1])} frames")
    arm.animation_data.action = None
    for pb in arm.pose.bones:
        pb.matrix_basis = Matrix()
    export(os.path.join(OUT, "animations.glb"), True)
