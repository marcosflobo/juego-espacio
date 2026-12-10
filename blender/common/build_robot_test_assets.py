"""Build robot test GLBs headlessly; see docs/art/PIPELINE.md."""
import argparse
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy
import export
import robot


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def main(argv):
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True)
    args = parser.parse_args(argv)
    os.makedirs(args.out, exist_ok=True)
    reset_scene()
    arm = robot.create_armature()
    robot.create_clips(arm)
    export.export_animations(os.path.join(args.out, "robot-animations.glb"), arm)
    reset_scene()
    arm = robot.create_armature()
    mesh = robot.build_body(arm)
    sockets = robot.create_sockets(arm)
    export._select_only([arm, mesh, *sockets])
    bpy.ops.export_scene.gltf(filepath=os.path.abspath(os.path.join(args.out, "robot-base.glb")),
                              export_animations=False, **export._COMMON)
    print(f"[build_robot_test_assets] {len(mesh.data.polygons)} quads; wrote {args.out}")


if __name__ == "__main__":
    try:
        main(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    except Exception:
        import traceback
        traceback.print_exc()
        sys.exit(1)
