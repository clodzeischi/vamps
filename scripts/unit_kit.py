# Shared by the unit scripts (docs/design/characters.md): retargeting a Mixamo
# clip onto a unit's armature.
#
# Mixamo hands clips back on a T-posed skeleton (and its own bone rolls); our
# Tripo rigs rest in an A-pose. Copying rotations by bone name would leave every
# arm 56° off, so each bone is driven by how its source bone turned from rest,
# in world space, after lining the two rest directions up:
#
#   target(f) = source(f) · source_rest⁻¹ · align · target_rest
#
# where align turns the target bone's rest direction onto the source's. The hips
# also take the source's position, scaled by the ratio of the two hips heights.
import bpy
from mathutils import Matrix, Quaternion, Vector


def short(name):
    return name.split(":")[-1]


def import_clip(path):
    """Imports a clip's FBX; returns its armature (posed by its action). Delete with drop()."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=path, automatic_bone_orientation=False)
    new = [o for o in bpy.data.objects if o not in before]
    arm = next((o for o in new if o.type == "ARMATURE"), None)
    for o in new:
        if o is not arm:
            bpy.data.objects.remove(o)
    return arm


def drop(arm):
    act = arm.animation_data.action if arm.animation_data else None
    bpy.data.objects.remove(arm)
    return act


def _rot(m):
    return m.to_3x3().normalized().to_quaternion()


def retarget(src, tgt, name, in_place=False):
    """A new action on tgt following src's action, frame by frame. in_place: drop the hips' travel across the ground."""
    sact = src.animation_data.action
    f0, f1 = (int(round(x)) for x in sact.frame_range)
    scene = bpy.context.scene

    sw = src.matrix_world
    sw_rot = _rot(sw)
    S = {short(b.name): b for b in src.data.bones}
    T = [b for b in tgt.data.bones if short(b.name) in S]  # parents before children (bones are listed so)
    tw_rot = _rot(tgt.matrix_world)

    # Rest orientations in world space, and the alignment of each pair.
    s_rest, t_rest, align = {}, {}, {}
    for tb in T:
        n = short(tb.name)
        sb = S[n]
        s_rest[n] = sw_rot @ _rot(sb.matrix_local)
        t_rest[n] = tw_rot @ _rot(tb.matrix_local)
        sd = (sw.to_3x3() @ (sb.tail_local - sb.head_local)).normalized()
        td = (tgt.matrix_world.to_3x3() @ (tb.tail_local - tb.head_local)).normalized()
        align[n] = td.rotation_difference(sd)

    hips = next(b for b in T if short(b.name) == "Hips")
    s_hips_rest = sw @ S["Hips"].head_local
    t_hips_rest = tgt.matrix_world @ hips.head_local
    k = t_hips_rest.z / s_hips_rest.z

    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    curves = {}
    for tb in T:
        p = f'pose.bones["{tb.name}"]'
        curves[tb.name] = [act.fcurves.new(p + ".rotation_quaternion", index=i, action_group=tb.name) for i in range(4)]
    loc = [act.fcurves.new(f'pose.bones["{hips.name}"].location', index=i, action_group=hips.name) for i in range(3)]
    for tb in T:
        tgt.pose.bones[tb.name].rotation_mode = "QUATERNION"

    start = None
    last = {}
    for f in range(f0, f1 + 1):
        scene.frame_set(f)
        world = {}  # the target bones' wanted world rotations this frame
        for tb in T:
            n = short(tb.name)
            sp = src.pose.bones[S[n].name]
            s_now = sw_rot @ _rot(sp.matrix)
            world[n] = s_now @ s_rest[n].inverted() @ align[n] @ t_rest[n]
        for tb in T:
            n = short(tb.name)
            # pose = parent_pose · (parent_rest⁻¹ · rest) · basis, all as world rotations here.
            if tb.parent and short(tb.parent.name) in world:
                pn = short(tb.parent.name)
                frame = world[pn] @ t_rest[pn].inverted() @ t_rest[n]
            else:
                frame = t_rest[n]
            basis = frame.inverted() @ world[n]
            if n in last and basis.dot(last[n]) < 0:
                basis.negate()  # stay on one hemisphere, so keys interpolate the short way
            last[n] = basis
            for i, fc in enumerate(curves[tb.name]):
                fc.keyframe_points.insert(f - f0 + 1, basis[i], options={"FAST"})
        # The hips: the source's position, scaled.
        sp = src.pose.bones[S["Hips"].name]
        pos = sw @ sp.head
        rel = Vector(((pos.x - s_hips_rest.x) * k, (pos.y - s_hips_rest.y) * k, pos.z * k - t_hips_rest.z))
        if in_place:
            if start is None:
                start = rel.copy()
            rel.x, rel.y = start.x, start.y
        local = t_rest["Hips"].inverted() @ rel  # into the hips' rest frame
        for i, fc in enumerate(loc):
            fc.keyframe_points.insert(f - f0 + 1, local[i], options={"FAST"})
    # A key every frame, so linear: the export writes them as they are (Bézier keys become
    # cubic splines with tangents, three times the size).
    for fc in act.fcurves:
        for k in fc.keyframe_points:
            k.interpolation = "LINEAR"
        fc.update()
    return act


FINGERS = ("Thumb", "Index", "Middle", "Ring", "Pinky")


def thin(act, bones=lambda n: any(f in n for f in FINGERS), eps=0.002):
    """Drops a bone's rotation keys that a straight blend between the keys kept either side
    already gives (every quaternion component within eps, about 0.2°): fingers mostly hold
    still or curl evenly, and every frame was keyed. Returns (keys before, after)."""
    groups = {}
    for fc in act.fcurves:
        if fc.data_path.endswith(".rotation_quaternion"):
            name = fc.data_path.split('"')[1]
            if bones(short(name)):
                groups.setdefault(name, [None] * 4)[fc.array_index] = fc
    before = after = 0
    for fcs in groups.values():
        if None in fcs:
            continue
        frames = [k.co[0] for k in fcs[0].keyframe_points]
        vals = [[k.co[1] for k in fc.keyframe_points] for fc in fcs]
        n = len(frames)
        keep = [0]
        i = 0
        while i < n - 1:
            j = i + 1
            # Stretch the span from i while every frame inside it stays on the line i..j+1.
            while j + 1 < n:
                a, b = i, j + 1
                ok = True
                for m in range(a + 1, b):
                    t = (frames[m] - frames[a]) / (frames[b] - frames[a])
                    if any(abs(v[a] + (v[b] - v[a]) * t - v[m]) > eps for v in vals):
                        ok = False
                        break
                if not ok:
                    break
                j += 1
            keep.append(j)
            i = j
        before += n
        after += len(keep)
        if len(keep) == n:
            continue
        kept = set(keep)
        for fc, v in zip(fcs, vals):
            pts = [(frames[k], v[k]) for k in sorted(kept)]
            fc.keyframe_points.clear()
            fc.keyframe_points.add(len(pts))
            for kp, (f, val) in zip(fc.keyframe_points, pts):
                kp.co = (f, val)
                kp.interpolation = "LINEAR"
            fc.update()
    return before, after


LEG_PARTS = ("UpLeg", "Leg", "Foot", "ToeBase", "Toe_End")


def tidy(arm, meshes, apply=True, finger_reach=0.08, hand_reach=0.2, leg_above=0.25):
    """Drop weights Tripo leaves on bones far from the vertex: a finger's on
    a coat flap beside the hand (it goes to the hand if it's near, else it's
    dropped), a leg's above the hips (on an armpit). The rest are scaled back
    to a whole. Returns {mesh: (fingers moved, legs dropped)}."""
    from mathutils.geometry import intersect_point_line

    seg = {b.name: (arm.matrix_world @ b.head_local, arm.matrix_world @ b.tail_local) for b in arm.data.bones}
    hips_z = next(h.z for n, (h, t) in seg.items() if short(n) == "Hips")

    def dist(p, n):
        h, t = seg[n]
        q, f = intersect_point_line(p, h, t)
        f = min(max(f, 0.0), 1.0)
        return (p - (h + (t - h) * f)).length

    hands = {s: next((n for n in seg if short(n) == s + "Hand"), None) for s in ("Left", "Right")}
    out = {}
    for m in meshes:
        names = {g.index: g.name for g in m.vertex_groups}
        nf = nl = 0
        for v in m.data.vertices:
            p = m.matrix_world @ v.co
            w = {g.group: g.weight for g in v.groups if names[g.group] in seg}
            new = dict(w)
            for gi, wt in w.items():
                n = short(names[gi])
                if any(f in n for f in FINGERS) and dist(p, names[gi]) > finger_reach:
                    del new[gi]
                    hand = hands["Left" if n.startswith("Left") else "Right"]
                    if hand and dist(p, hand) < hand_reach:
                        hg = m.vertex_groups.get(hand) or m.vertex_groups.new(name=hand)
                        names[hg.index] = hand
                        new[hg.index] = new.get(hg.index, w.get(hg.index, 0.0)) + wt
                    nf += 1
                elif n.replace("Left", "").replace("Right", "") in LEG_PARTS and p.z > hips_z + leg_above:
                    del new[gi]
                    nl += 1
            if new == w:
                continue
            total = sum(new.values())
            if total <= 1e-4:
                continue  # nothing else holds it: leave it be
            if apply:
                for gi in w:
                    if gi not in new:
                        m.vertex_groups[gi].remove([v.index])
                for gi, wt in new.items():
                    m.vertex_groups[gi].add([v.index], wt / total, "REPLACE")
        out[m.name] = (nf, nl)
    return out
