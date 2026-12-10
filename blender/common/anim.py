"""Canonical animation clips for the humanoid rig: idle, walk, turn (in place).

Every clip loops (last frame == first frame) at 24 fps and is keyed on every frame
from analytic curves, so output is deterministic. Rotations are given in degrees
around armature-rest axes (X = right->left, Y = front->back, Z = up) and converted
to each bone's local space; the character faces -Y, so a negative X rotation swings
a limb forward.
"""

import math

import bpy
from mathutils import Euler, Quaternion, Vector

FPS = 24
CLIP_NAMES = ("idle", "walk", "turn")


def _local_rotation(pb, deg_xyz):
    rest = pb.bone.matrix_local.to_3x3()
    world = Euler([math.radians(a) for a in deg_xyz], "XYZ").to_matrix()
    q = (rest.inverted() @ world @ rest).to_quaternion()
    if q.w < 0:
        q.negate()
    return q


def _local_offset(pb, xyz):
    return pb.bone.matrix_local.to_3x3().inverted() @ Vector(xyz)


def _bake(arm, name, frames, pose_fn):
    """pose_fn(phase in [0, 2pi)) -> {bone: {"rot": (x,y,z) deg, "loc": (x,y,z) m}}."""
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    arm.animation_data.action = action
    bones = [pb for pb in arm.pose.bones]
    for f in range(frames + 1):
        phase = 2 * math.pi * (f % frames) / frames
        pose = pose_fn(phase)
        for pb in bones:
            spec = pose.get(pb.name, {})
            pb.rotation_quaternion = _local_rotation(pb, spec.get("rot", (0, 0, 0)))
            pb.location = _local_offset(pb, spec.get("loc", (0, 0, 0)))
            pb.scale = (1, 1, 1)
            pb.keyframe_insert("rotation_quaternion", frame=f)
            pb.keyframe_insert("location", frame=f)
    for fc in _fcurves(action):
        for kp in fc.keyframe_points:
            kp.interpolation = "LINEAR"
    action.frame_range = (0, frames)
    return action


def _fcurves(action):
    # Blender >= 4.4 stores F-curves in layered channelbags
    if hasattr(action, "layers") and action.layers:
        for layer in action.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    yield from bag.fcurves
    else:
        yield from action.fcurves


def _idle(p):
    s = math.sin(p)
    return {
        "hips": {"loc": (0, 0, -0.004 * (1 - math.cos(p)))},
        "spine": {"rot": (1.0 * s, 0, 0)},
        "chest": {"rot": (1.5 * s, 0, 0)},
        "head": {"rot": (-1.0 * s, 0, 3.0 * math.sin(p + 0.8))},
        "upperarm_L": {"rot": (0, -(3 + 1.5 * s), 0)},
        "upperarm_R": {"rot": (0, 3 + 1.5 * s, 0)},
        "forearm_L": {"rot": (-4 - 2 * s, 0, 0)},
        "forearm_R": {"rot": (-4 - 2 * s, 0, 0)},
    }


def _walk(p):
    s, c = math.sin(p), math.cos(p)
    thigh_l, thigh_r = -25 * s, 25 * s
    shin_l, shin_r = 5 + 40 * max(0.0, c) ** 2, 5 + 40 * max(0.0, -c) ** 2
    return {
        "hips": {"loc": (0, 0, 0.012 * math.cos(2 * p)), "rot": (0, 0, 5 * s)},
        "spine": {"rot": (3, 0, -2.5 * s)},
        "chest": {"rot": (0, 0, -2.5 * s)},
        "head": {"rot": (-3, 0, 0)},
        "thigh_L": {"rot": (thigh_l, 0, 0)},
        "thigh_R": {"rot": (thigh_r, 0, 0)},
        "shin_L": {"rot": (shin_l, 0, 0)},
        "shin_R": {"rot": (shin_r, 0, 0)},
        "foot_L": {"rot": (-0.5 * (thigh_l + shin_l), 0, 0)},
        "foot_R": {"rot": (-0.5 * (thigh_r + shin_r), 0, 0)},
        "upperarm_L": {"rot": (22 * s, -3, 0)},
        "upperarm_R": {"rot": (-22 * s, 3, 0)},
        "forearm_L": {"rot": (-15 + 8 * s, 0, 0)},
        "forearm_R": {"rot": (-15 - 8 * s, 0, 0)},
    }


def _turn(p):
    s = math.sin(p)
    lift_l, lift_r = max(0.0, s) ** 2, max(0.0, -s) ** 2
    return {
        "hips": {"rot": (0, 0, 6 * s)},
        "chest": {"rot": (0, 0, 4 * s)},
        "head": {"rot": (0, 0, 6 * s)},
        "thigh_L": {"rot": (-18 * lift_l, 0, -6 * s)},
        "thigh_R": {"rot": (-18 * lift_r, 0, -6 * s)},
        "shin_L": {"rot": (32 * lift_l, 0, 0)},
        "shin_R": {"rot": (32 * lift_r, 0, 0)},
        "foot_L": {"rot": (-14 * lift_l, 0, 0)},
        "foot_R": {"rot": (-14 * lift_r, 0, 0)},
        "upperarm_L": {"rot": (-6 * s, -5, 0)},
        "upperarm_R": {"rot": (6 * s, 5, 0)},
        "forearm_L": {"rot": (-10, 0, 0)},
        "forearm_R": {"rot": (-10, 0, 0)},
    }


def create_clips(arm):
    """Create idle (2 s), walk (1 s cycle) and turn (1 s) actions with fake user."""
    bpy.context.scene.render.fps = FPS
    bpy.context.scene.render.fps_base = 1.0
    arm.animation_data_create()
    actions = [
        _bake(arm, "idle", 48, _idle),
        _bake(arm, "walk", 24, _walk),
        _bake(arm, "turn", 24, _turn),
    ]
    reset_pose(arm)
    return actions


def reset_pose(arm):
    if arm.animation_data:
        arm.animation_data.action = None
    for pb in arm.pose.bones:
        pb.rotation_quaternion = Quaternion()
        pb.location = (0, 0, 0)
        pb.scale = (1, 1, 1)
