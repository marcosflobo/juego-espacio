"""Build the pipeline test assets (avatar-a.glb, avatar-b.glb, animations.glb).

Usage:
  blender -b --factory-startup -P blender/common/build_test_assets.py -- --out public/assets/test
"""

import argparse
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402

import anim  # noqa: E402
import export  # noqa: E402
import rig  # noqa: E402
import voxel  # noqa: E402
from palette import idx  # noqa: E402
from voxel import box  # noqa: E402

AVATARS = {
    "avatar-a": dict(skin="skin_light", hair="hair_brown", hair_style="short",
                     suit="suit_orange", trim="suit_dark", accent="suit_white", half_width=4),
    "avatar-b": dict(skin="skin_dark", hair="hair_black", hair_style="ponytail",
                     suit="suit_teal", trim="suit_grey", accent="accent_yellow", half_width=5),
}


def avatar_parts(skin, hair, hair_style, suit, trim, accent, half_width):
    """Voxel parts per bone (voxel units, Blender axes, faces -Y)."""
    skin, hair, suit, trim, accent = idx(skin), idx(hair), idx(suit), idx(trim), idx(accent)
    w = half_width
    boot, glove = idx("boot"), idx("glove")
    parts = {}

    for side, x0 in (("L", 1), ("R", -4)):
        parts["foot_" + side] = box(x0, x0 + 3, -4, 2, 0, 2, boot)
        parts["shin_" + side] = box(x0, x0 + 3, -2, 2, 2, 6, suit)
        box(x0, x0 + 3, -2, 2, 2, 3, trim, parts["shin_" + side])
        parts["thigh_" + side] = box(x0, x0 + 3, -2, 2, 6, 11, suit)

    hips = box(-w, w, -2, 2, 11, 13, trim)
    box(-1, 1, -2, -1, 11, 13, accent, hips)  # belt buckle
    parts["hips"] = hips
    parts["spine"] = box(-w, w, -2, 2, 13, 16, suit)
    chest = box(-w, w, -2, 2, 16, 20, suit)
    box(-w + 1, -w + 3, -2, -1, 17, 19, accent, chest)  # badge (right chest)
    box(-3, 3, 2, 4, 14, 19, idx("suit_grey"), chest)  # backpack
    box(-3, 3, 4, 5, 15, 18, trim, chest)
    parts["chest"] = chest
    parts["neck"] = box(-1, 1, -1, 1, 20, 21, skin)

    head = box(-4, 4, -4, 4, 21, 27, skin)
    for x in (-3, -2, 1, 2):
        head[(x, -4, 24)] = idx("eye_white")
    head[(-2, -4, 24)] = head[(1, -4, 24)] = idx("eye_dark")
    for x in (-1, 0):
        head[(x, -4, 22)] = idx("mouth")
    if hair_style == "short":
        for (x, y, z) in list(head):
            if z == 26 or (y == 3 and z >= 23) or (x in (-4, 3) and z >= 25 and y >= -2):
                head[(x, y, z)] = hair
    else:  # ponytail: extra top layer, fringe, back and tail
        box(-4, 4, -4, 4, 27, 28, hair, head)
        for (x, y, z) in list(head):
            if (y == -4 and z == 26) or y == 3 or (x in (-4, 3) and z >= 24):
                head[(x, y, z)] = hair
        box(-1, 1, 4, 6, 22, 26, hair, head)
    parts["head"] = head

    for side, x0 in (("L", w), ("R", -w - 3)):
        parts["upperarm_" + side] = box(x0, x0 + 3, -2, 1, 16, 20, suit)
        fore = box(x0, x0 + 3, -2, 1, 12, 16, suit)
        box(x0, x0 + 3, -2, 1, 12, 13, accent, fore)  # cuff
        parts["forearm_" + side] = fore
        parts["hand_" + side] = box(x0, x0 + 3, -2, 1, 10, 12, glove)
    return parts


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = anim.FPS


def main(argv):
    parser = argparse.ArgumentParser(prog="build_test_assets")
    parser.add_argument("--out", required=True, help="output directory")
    parser.add_argument("--no-merge", action="store_true", help="disable greedy face merging")
    args = parser.parse_args(argv)
    out = os.path.abspath(args.out)

    reset_scene()
    arm = rig.create_armature()
    anim.create_clips(arm)
    export.export_animations(os.path.join(out, "animations.glb"), arm)

    for name in sorted(AVATARS):
        reset_scene()
        arm = rig.create_armature()
        mat = voxel.vertex_color_material()
        parts = avatar_parts(**AVATARS[name])
        mesh = voxel.build_mesh_object(
            name.replace("-", "_"), [(b, parts[b]) for b in rig.BONE_NAMES if b in parts],
            merge=not args.no_merge, material=mat)
        rig.bind_rigid(mesh, arm)
        export.export_character(os.path.join(out, name + ".glb"), mesh, arm)
        print(f"[build_test_assets] {name}: {len(mesh.data.polygons)} quads")
    print(f"[build_test_assets] wrote {out}")


if __name__ == "__main__":
    try:
        main(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    except Exception:
        import traceback

        traceback.print_exc()
        sys.exit(1)
