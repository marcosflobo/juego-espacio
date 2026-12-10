"""glTF (GLB) export helpers. Option names verified against Blender 5.3.1
(bpy.ops.export_scene.gltf.get_rna_type().properties)."""

import os

import bpy

_COMMON = dict(
    export_format="GLB",
    check_existing=False,
    use_selection=True,
    export_yup=True,
    export_apply=False,
    export_texcoords=False,
    export_normals=True,
    export_tangents=False,
    export_materials="EXPORT",
    export_vertex_color="ACTIVE",
    export_all_vertex_colors=False,
    export_attributes=False,
    export_cameras=False,
    export_lights=False,
    export_extras=False,
    export_skins=True,
    export_def_bones=False,
    export_leaf_bone=False,
    export_rest_position_armature=True,
    export_reset_pose_bones=True,
    export_morph=False,
    export_draco_mesh_compression_enable=False,
    export_copyright="",
)


def _select_only(objs):
    for o in bpy.context.scene.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]


def export_character(filepath, mesh_obj, arm_obj):
    """Character GLB: skinned mesh + armature, no animations."""
    os.makedirs(os.path.dirname(os.path.abspath(filepath)), exist_ok=True)
    _select_only([arm_obj, mesh_obj])
    bpy.ops.export_scene.gltf(filepath=filepath, export_animations=False, **_COMMON)


def export_animations(filepath, arm_obj):
    """Animations-only GLB: armature (bone nodes) + every action, no meshes."""
    os.makedirs(os.path.dirname(os.path.abspath(filepath)), exist_ok=True)
    _select_only([arm_obj])
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_animations=True,
        export_animation_mode="ACTIONS",
        export_frame_range=False,
        export_force_sampling=True,
        export_frame_step=1,
        export_anim_slide_to_zero=False,
        export_optimize_animation_size=True,
        export_optimize_animation_keep_anim_armature=True,
        export_anim_single_armature=True,
        export_bake_animation=False,
        export_nla_strips=True,
        export_merge_animation="ACTION",
        **_COMMON,
    )
