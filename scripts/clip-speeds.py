# Measures how fast each locomotion clip travels (docs/design/characters.md):
# the clips are In Place, so the speed is read off the feet. While a foot is
# planted (the lower foot, near its lowest), it slides backward under the
# hips at the speed the body would move over the ground. Prints metres a
# second and tiles a second (1.5 m tiles) per clip, on a unit's rig.
#
# B=/Applications/Blender.app/Contents/MacOS/Blender
# $B -b ~/Documents/Blends/Vamps/battlescape/units/civilian_m.blend --python scripts/clip-speeds.py -- \
#   <clips dir> run sneak walk
import glob, os, statistics, sys
import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import unit_kit

args = sys.argv[sys.argv.index("--") + 1 :]
DIR, WORDS = os.path.expanduser(args[0]), args[1:] or ["run", "sneak", "walk"]
FPS = 30
TILE = 1.5

arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
P = {unit_kit.short(p.name): p for p in arm.pose.bones}
scene = bpy.context.scene

for f in sorted(glob.glob(os.path.join(DIR, "*.fbx"))):
    clip = os.path.splitext(os.path.basename(f))[0]
    if not any(w in clip for w in WORDS):
        continue
    src = unit_kit.import_clip(f)
    act = unit_kit.retarget(src, arm, clip)
    unit_kit.drop(src)
    arm.animation_data_create()
    arm.animation_data.action = act
    n = int(act.frame_range[1])
    feet = {s: [] for s in ("Left", "Right")}
    for fr in range(1, n + 1):
        scene.frame_set(fr)
        hips = arm.matrix_world @ P["Hips"].head
        for s in feet:
            p = arm.matrix_world @ P[s + "ToeBase"].head
            feet[s].append(Vector((p.x - hips.x, p.y - hips.y, p.z)))
    lowest = min(min(v.z for v in feet[s]) for s in feet)
    # Planted: the lower of the two feet, within 3 cm of the lowest any foot gets.
    speeds = []
    for i in range(1, n):
        s = min(feet, key=lambda s: feet[s][i].z)
        a, b = feet[s][i - 1], feet[s][i]
        if b.z - lowest > 0.03 or a.z - lowest > 0.03:
            continue
        v = (b - a) * FPS
        # The figure faces −Y: a planted foot slides toward +Y as the body goes forward.
        speeds.append(v.y)
    if not speeds:
        print(f"SPEED {clip}: no planted frames")
    else:
        m = statistics.median(speeds)
        print(f"SPEED {clip}: {m:.2f} m/s = {m / TILE:.2f} tiles/s  (cycle {n / FPS:.2f} s, {len(speeds)} planted frames)")
    arm.animation_data.action = None
    bpy.data.actions.remove(act)
