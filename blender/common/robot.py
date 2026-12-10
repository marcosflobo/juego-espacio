"""Reusable voxel robot rig, placeholder body, sockets and shared clips.

Coordinates are Blender Z-up, -Y forward; the ground is Z=0.
"""
import math

import bpy
from mathutils import Vector

import anim
import voxel
from palette import idx

V = voxel.CHARACTER_VOXEL_SIZE
BONES = (
    ("root", None, (0, 0, 0), (0, -V, 0)),
    ("body", "root", (0, 0, 5*V), (0, 0, 11*V)),
    ("head", "body", (0, 0, 11*V), (0, 0, 16*V)),
    ("antenna", "head", (0, 0, 16*V), (0, 0, 18*V)),
    ("arm_L", "body", (4*V, 0, 10*V), (4*V, 0, 7*V)),
    ("hand_L", "arm_L", (4*V, 0, 7*V), (4*V, 0, 5*V)),
    ("arm_R", "body", (-4*V, 0, 10*V), (-4*V, 0, 7*V)),
    ("hand_R", "arm_R", (-4*V, 0, 7*V), (-4*V, 0, 5*V)),
    ("base", "root", (0, 0, 2*V), (0, 0, 5*V)),
)
BONE_NAMES = tuple(b[0] for b in BONES)
# Socket coordinates are in armature space in the rest pose.
SOCKETS = (
    ("socket_head", "head", (0, 0, 11*V)),
    ("socket_screen", "head", (0, -3*V, 14*V)),
    ("socket_accessory", "body", (0, 3*V, 9*V)),
)
SLOT_PALETTE = {"primary": "suit_white", "secondary": "suit_grey",
                "accent": "accent_yellow", "screen": "suit_teal"}


def create_armature():
    data = bpy.data.armatures.new("robot_rig")
    arm = bpy.data.objects.new("robot_rig", data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    for name, parent, head, tail in BONES:
        bone = data.edit_bones.new(name)
        bone.head, bone.tail = Vector(head), Vector(tail)
        bone.roll = 0
        bone.use_connect = False
        bone.use_deform = True
        if parent:
            bone.parent = data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    for bone in arm.pose.bones:
        bone.rotation_mode = "QUATERNION"
    return arm


def create_sockets(arm):
    sockets = []
    for name, bone, position in SOCKETS:
        obj = bpy.data.objects.new(name, None)
        bpy.context.scene.collection.objects.link(obj)
        # Preserve armature-space location while parenting to the bone.
        obj.parent = arm
        obj.parent_type = "BONE"
        obj.parent_bone = bone
        bpy.context.view_layer.update()
        obj.matrix_world.translation = Vector(position)
        sockets.append(obj)
    return sockets


def build_body(arm):
    c = {name: idx(palette) for name, palette in SLOT_PALETTE.items()}
    box = voxel.box
    body = box(-3, 3, -2, 3, 5, 11, c["primary"])
    box(-1, 1, -2, -1, 6, 8, c["accent"], body)
    head = box(-3, 3, -3, 3, 11, 16, c["primary"])
    box(-2, 2, -3, -2, 12, 15, c["screen"], head)
    parts = {
        "body": body, "head": head,
        "antenna": box(-1, 1, -1, 1, 16, 18, c["accent"]),
        "base": box(-3, 3, -2, 3, 2, 5, c["secondary"]),
        "arm_L": box(3, 5, -1, 1, 7, 10, c["secondary"]),
        "hand_L": box(3, 5, -1, 1, 5, 7, c["accent"]),
        "arm_R": box(-5, -3, -1, 1, 7, 10, c["secondary"]),
        "hand_R": box(-5, -3, -1, 1, 5, 7, c["accent"]),
    }
    mesh = voxel.build_mesh_object("robot_base", [(n, parts[n]) for n in BONE_NAMES if n in parts],
                                   material=voxel.vertex_color_material())
    unknown = [g.name for g in mesh.vertex_groups if g.name not in BONE_NAMES]
    if unknown:
        raise ValueError(f"vertex groups without robot bone: {unknown}")
    mesh.parent = arm
    mod = mesh.modifiers.new("Armature", "ARMATURE")
    mod.object = arm
    mod.use_vertex_groups = True
    mod.use_bone_envelopes = False
    return mesh


def _idle(p):
    return {"body": {"loc": (0, 0, 0.015 * (1-math.cos(p)))},
            "head": {"rot": (0, 0, 3*math.sin(p))},
            "antenna": {"rot": (3*math.sin(p), 0, 0)}}


def _turn(p):
    return {"body": {"rot": (0, 0, 8*math.sin(p))},
            "head": {"rot": (0, 0, 5*math.sin(p))}}


def _talk(p):
    return {"head": {"rot": (4*math.sin(p), 0, 3*math.sin(p))},
            "arm_L": {"rot": (-12*math.sin(p), 0, 0)},
            "arm_R": {"rot": (8*math.sin(p), 0, 0)},
            "antenna": {"rot": (5*math.sin(p), 0, 0)}}


def create_clips(arm):
    bpy.context.scene.render.fps = anim.FPS
    bpy.context.scene.render.fps_base = 1.0
    arm.animation_data_create()
    actions = [anim._bake(arm, "idle", 48, _idle),
               anim._bake(arm, "turn", 24, _turn),
               anim._bake(arm, "talk", 24, _talk)]
    anim.reset_pose(arm)
    return actions
