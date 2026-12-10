"""Canonical humanoid armature shared by every avatar and by animations.glb.

Blender space: Z up, character faces -Y, left side = +X. Origin at feet centre.
Rest pose: standing, arms straight down. Names use underscores (three.js strips
dots from node names). Changing this file changes the contract for all avatars.
"""

import bpy
from mathutils import Vector

V = 0.0625  # character voxel size (m); joints sit on the voxel grid

_SHOULDER_X = 6 * V
_LEG_X = 2.5 * V

# (name, parent, head, tail) in metres, armature space
BONES = (
    ("root", None, (0, 0, 0), (0, -4 * V, 0)),
    ("hips", "root", (0, 0, 11 * V), (0, 0, 13 * V)),
    ("spine", "hips", (0, 0, 13 * V), (0, 0, 16 * V)),
    ("chest", "spine", (0, 0, 16 * V), (0, 0, 20 * V)),
    ("neck", "chest", (0, 0, 20 * V), (0, 0, 21 * V)),
    ("head", "neck", (0, 0, 21 * V), (0, 0, 27 * V)),
    ("upperarm_L", "chest", (_SHOULDER_X, 0, 19.5 * V), (_SHOULDER_X, 0, 16 * V)),
    ("forearm_L", "upperarm_L", (_SHOULDER_X, 0, 16 * V), (_SHOULDER_X, 0, 12 * V)),
    ("hand_L", "forearm_L", (_SHOULDER_X, 0, 12 * V), (_SHOULDER_X, 0, 10 * V)),
    ("upperarm_R", "chest", (-_SHOULDER_X, 0, 19.5 * V), (-_SHOULDER_X, 0, 16 * V)),
    ("forearm_R", "upperarm_R", (-_SHOULDER_X, 0, 16 * V), (-_SHOULDER_X, 0, 12 * V)),
    ("hand_R", "forearm_R", (-_SHOULDER_X, 0, 12 * V), (-_SHOULDER_X, 0, 10 * V)),
    ("thigh_L", "hips", (_LEG_X, 0, 11 * V), (_LEG_X, 0, 6 * V)),
    ("shin_L", "thigh_L", (_LEG_X, 0, 6 * V), (_LEG_X, 0, 2 * V)),
    ("foot_L", "shin_L", (_LEG_X, 0, 2 * V), (_LEG_X, -4 * V, 2 * V)),
    ("thigh_R", "hips", (-_LEG_X, 0, 11 * V), (-_LEG_X, 0, 6 * V)),
    ("shin_R", "thigh_R", (-_LEG_X, 0, 6 * V), (-_LEG_X, 0, 2 * V)),
    ("foot_R", "shin_R", (-_LEG_X, 0, 2 * V), (-_LEG_X, -4 * V, 2 * V)),
)

BONE_NAMES = tuple(b[0] for b in BONES)
ARMATURE_NAME = "rig"


def create_armature(name=ARMATURE_NAME):
    """Create the canonical armature object at the origin and return it."""
    data = bpy.data.armatures.new(name)
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    for bone_name, parent, head, tail in BONES:
        eb = data.edit_bones.new(bone_name)
        eb.head = Vector(head)
        eb.tail = Vector(tail)
        eb.roll = 0.0
        eb.use_connect = False
        eb.use_deform = True
        if parent:
            eb.parent = data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    for pb in obj.pose.bones:
        pb.rotation_mode = "QUATERNION"
    return obj


def bind_rigid(mesh_obj, arm_obj):
    """Parent a mesh to the armature using its vertex groups as rigid (100%) weights.

    Vertex groups must be named after bones (see voxel.build_mesh_object parts)."""
    unknown = [vg.name for vg in mesh_obj.vertex_groups if vg.name not in BONE_NAMES]
    if unknown:
        raise ValueError(f"vertex groups without bone: {unknown}")
    mesh_obj.parent = arm_obj
    mod = mesh_obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm_obj
    mod.use_vertex_groups = True
    mod.use_bone_envelopes = False
    return mod
