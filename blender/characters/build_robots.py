"""Build the five complete, palette-slotted NPC robots.

blender -b --factory-startup -P blender/characters/build_robots.py -- --out public/assets/characters/robots
"""
import argparse
import json
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "common")))

import bpy
import export
import robot
import voxel
from palette import idx
from voxel import box


VARIANTS = [
    ("robot-red", "#c8553d", "#7a8288", "#f2c14e", "#2a9d8f"),
    ("robot-ochre", "#d9a441", "#6b5b4b", "#3d5a80", "#98c1d9"),
    ("robot-white", "#eceff1", "#8d99ae", "#9b5de5", "#00bbf9"),
    ("robot-teal", "#2a9d8f", "#264653", "#e9c46a", "#f4a261"),
    ("robot-blue", "#3a86ff", "#5c677d", "#ffbe0b", "#8ac926"),
]


def build_parts(style):
    c = {key: idx(name) for key, name in robot.SLOT_PALETTE.items()}
    p, s, a, screen = (c[key] for key in ("primary", "secondary", "accent", "screen"))
    parts = {
        "body": box(-3, 3, -2, 3, 5, 11, p),
        "base": box(-3, 3, -2, 3, 2, 5, s),
        "arm_L": box(3, 5, -1, 2, 7, 10, s),
        "arm_R": box(-5, -3, -1, 2, 7, 10, s),
        "hand_L": box(3, 5, -1, 2, 5, 7, a),
        "hand_R": box(-5, -3, -1, 2, 5, 7, a),
    }
    body = parts["body"]
    box(-1, 1, -3, -2, 7, 9, a, body)
    box(-2, 2, -3, -2, 5, 6, s, body)
    # Each head is a closed voxel shell; the front is negative Y.
    if style == 0:  # courier: broad helmet and backpack
        h = box(-3, 3, -3, 3, 11, 16, p)
        box(-4, 4, -2, 2, 12, 15, p, h)
        box(-3, 3, -4, -3, 12, 15, s, h)
        box(-2, 2, -5, -4, 13, 15, screen, h)
        for x in (-2, 1):
            box(x, x+1, -6, -5, 14, 15, a, h)
        box(-1, 1, -5, -4, 12, 13, a, h)
        antenna = box(-1, 1, 0, 1, 16, 17, s)
        box(-2, 2, -1, 2, 17, 18, a, antenna)
        box(-2, 2, 3, 5, 6, 10, s, body)
        box(-1, 1, 5, 6, 7, 9, a, body)
    elif style == 1:  # geologist: stepped dome, fork antenna, sampling tool
        h = box(-3, 3, -3, 3, 11, 15, p)
        box(-2, 2, -2, 2, 15, 16, p, h)
        box(-2, 2, -4, -3, 12, 15, s, h)
        for x in (-2, 1):
            box(x, x+1, -5, -4, 13, 15, screen, h)
        box(-1, 1, -5, -4, 12, 13, a, h)
        antenna = box(-2, -1, 0, 1, 16, 18, a)
        box(1, 2, 0, 1, 16, 18, a, antenna)
        box(-5, -3, -3, -1, 4, 6, s, parts["hand_R"])
        box(-5, -4, -4, -3, 3, 6, a, parts["hand_R"])
        box(-2, 2, 3, 5, 6, 10, p, body)
    elif style == 2:  # medic: tall rectangular head and cross-shaped aerial
        h = box(-2, 2, -3, 3, 11, 16, p)
        box(-3, 3, -2, 2, 12, 15, s, h)
        box(-2, 2, -4, -3, 12, 15, screen, h)
        for x in (-2, 1):
            box(x, x+1, -5, -4, 14, 15, a, h)
        box(-1, 1, -5, -4, 12, 13, a, h)
        antenna = box(-1, 1, 0, 1, 16, 18, s)
        box(-2, 2, 0, 1, 17, 18, a, antenna)
        box(-3, 3, 3, 5, 6, 10, s, body)
        box(-1, 1, 5, 6, 7, 9, a, body)
        box(-2, 2, -3, -2, 8, 9, a, body)
        box(-1, 1, -3, -2, 7, 10, a, body)
    elif style == 3:  # botanist: wide visor, side ears and solar backpack
        h = box(-4, 4, -2, 3, 12, 15, p)
        box(-3, 3, -2, 3, 11, 16, p, h)
        box(-3, 3, -3, -2, 12, 15, s, h)
        box(-3, 3, -4, -3, 13, 14, screen, h)
        for x in (-2, 1):
            box(x, x+1, -5, -4, 13, 14, s, h)
        box(-1, 1, -4, -3, 12, 13, a, h)
        box(-5, -4, 0, 2, 13, 15, a, h)
        box(4, 5, 0, 2, 13, 15, a, h)
        antenna = box(-1, 1, 0, 1, 16, 17, s)
        box(-2, 2, -1, 2, 17, 18, screen, antenna)
        box(-1, 1, 3, 5, 7, 10, s, body)
        box(-4, 4, 4, 5, 10, 13, s, body)
        box(-3, 3, 5, 6, 10, 13, screen, body)
    else:  # astronomer: asymmetrical sensor and stepped radio dish
        h = box(-3, 3, -2, 3, 11, 16, p)
        box(-2, 2, -3, -2, 12, 15, s, h)
        box(-1, 2, -4, -3, 12, 15, screen, h)
        for x in (-1, 1):
            box(x, x+1, -5, -4, 14, 15, s, h)
        box(-4, -3, -2, 1, 13, 16, s, h)
        box(-5, -4, -3, 0, 14, 16, a, h)
        box(2, 4, -3, -2, 12, 14, a, h)
        antenna = box(0, 1, 0, 1, 16, 17, s)
        box(-2, 3, -1, 2, 17, 18, a, antenna)
        box(-2, 2, 3, 5, 6, 10, s, body)
        box(1, 2, 4, 5, 10, 13, a, body)
    parts["head"], parts["antenna"] = h, antenna
    return parts


def main(argv):
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True)
    args = parser.parse_args(argv)
    os.makedirs(args.out, exist_ok=True)
    entries = []
    for i, (name, primary, secondary, accent, screen) in enumerate(VARIANTS):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        arm = robot.create_armature()
        parts = build_parts(i)
        mesh = voxel.build_mesh_object(name, [(n, parts[n]) for n in robot.BONE_NAMES if n in parts],
                                      material=voxel.vertex_color_material())
        mesh.parent = arm
        mod = mesh.modifiers.new("Armature", "ARMATURE")
        mod.object = arm
        mod.use_vertex_groups = True
        mod.use_bone_envelopes = False
        sockets = robot.create_sockets(arm)
        export._select_only([arm, mesh, *sockets])
        path = os.path.abspath(os.path.join(args.out, name + ".glb"))
        bpy.ops.export_scene.gltf(filepath=path, export_animations=False, **export._COMMON)
        print(f"{name}: {len(mesh.data.polygons) * 2} triangles, {os.path.getsize(path)} bytes")
        entries.append(dict(id=name, base=f"assets/characters/robots/{name}.glb",
                            palette=dict(primary=primary, secondary=secondary, accent=accent, screen=screen)))
    with open(os.path.join(args.out, "robots.json"), "w", encoding="utf-8") as file:
        json.dump(entries, file, indent=2)
        file.write("\n")


if __name__ == "__main__":
    try:
        main(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    except Exception:
        import traceback
        traceback.print_exc()
        sys.exit(1)
