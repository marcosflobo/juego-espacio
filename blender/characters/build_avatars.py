"""Generate six original voxel explorers and headless 256px previews.

blender -b --factory-startup -P blender/characters/build_avatars.py -- --out public/assets/characters
"""

import argparse
import json
import os
import struct
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "common")))

import bpy
from mathutils import Vector
import export
import rig
import voxel
from palette import idx
from voxel import box

# All colours use the shared append-only palette; joint positions are canonical.
DESIGNS = [
    dict(name="Luna", skin="skin_olive", hair="hair_red", style="short", suit="suit_orange", trim="suit_dark", accent="suit_white", width=4, pack="tank"),
    dict(name="Sol", skin="skin_deep", hair="hair_black", style="long", suit="suit_purple", trim="suit_dark", accent="accent_yellow", width=3, pack="roll"),
    dict(name="Ariel", skin="skin_light", hair="hair_black", style="locs", suit="suit_green", trim="suit_teal", accent="suit_orange", width=4, pack="twin"),
    dict(name="Noa", skin="skin_brown", hair="hair_brown", style="afro", suit="suit_blue", trim="suit_dark", accent="accent_yellow", width=6, pack="square"),
    dict(name="Vega", skin="skin_fair", hair="hair_blonde", style="bun", suit="suit_red", trim="suit_white", accent="suit_teal", width=4, pack="diamond"),
    dict(name="Kai", skin="skin_medium", hair="hair_black", style="wrap", suit="suit_yellow", trim="suit_dark", accent="suit_teal", width=5, pack="antenna"),
]


def parts(d, number):
    skin, hair, suit, trim, accent = (idx(d[k]) for k in ("skin", "hair", "suit", "trim", "accent"))
    dark, white, boot = idx("eye_dark"), idx("eye_white"), idx("boot")
    w = d["width"]
    p = {}
    for side, x in (("L", 1), ("R", -4)):
        p["foot_" + side] = box(x, x + 3, -4, 2, 0, 2, boot)
        box(x, x + 3, -4, -3, 1, 2, trim, p["foot_" + side])
        p["shin_" + side] = box(x, x + 3, -2, 2, 2, 6, suit)
        box(x, x + 3, -2, 2, 2, 3, trim, p["shin_" + side])
        p["thigh_" + side] = box(x, x + 3, -2, 2, 6, 11, suit)
        if number in (2, 4, 6):
            box(x, x + 3, -3, -2, 8, 10, trim, p["thigh_" + side])
    p["hips"] = box(-w, w, -2, 2, 11, 13, trim)
    box(-1, 1, -3, -2, 11, 13, accent, p["hips"])
    if number in (1, 3, 6):
        box(w-1, w+1, 0, 3, 10, 12, accent, p["hips"])
    p["spine"] = box(-w, w, -2, 2, 13, 16, suit)
    box(-w, -w+1, -2, -1, 13, 16, trim, p["spine"])
    chest = p["chest"] = box(-w, w, -2, 2, 16, 20, suit)
    box(-w+1, -w+3, -3, -2, 17, 19, accent, chest)
    box(w-2, w, -3, -2, 19, 20, trim, chest)
    # Distinct back silhouettes, integrated into chest and rigidly weighted.
    if d["pack"] == "tank":
        box(-2, 2, 2, 5, 15, 20, trim, chest)
        box(-1, 1, 5, 6, 16, 19, accent, chest)
    elif d["pack"] == "roll":
        box(-3, 3, 2, 4, 15, 19, trim, chest)
        box(-4, 4, 3, 5, 19, 20, accent, chest)
    elif d["pack"] == "twin":
        for x in (-3, 1):
            box(x, x+2, 2, 5, 15, 20, trim, chest)
            box(x, x+2, 5, 6, 17, 19, accent, chest)
    elif d["pack"] == "square":
        box(-4, 4, 2, 5, 14, 19, trim, chest)
        box(-2, 2, 5, 6, 16, 18, accent, chest)
    elif d["pack"] == "diamond":
        box(-3, 3, 2, 4, 15, 20, trim, chest)
        box(-1, 1, 4, 5, 15, 20, accent, chest)
        box(-3, 3, 4, 5, 17, 18, accent, chest)
    else:
        box(-3, 3, 2, 5, 15, 19, trim, chest)
        box(2, 3, 3, 4, 19, 22, accent, chest)
        box(-2, 2, 5, 6, 16, 18, accent, chest)
    p["neck"] = box(-1, 1, -1, 1, 20, 21, skin)
    head = p["head"] = box(-4, 4, -4, 4, 21, 27, skin)
    # A varied eye spacing, brows, a protruding nose and an understated smile.
    eyes = (-3, 1) if number % 2 else (-2, 1)
    for x in eyes:
        box(x, x+2, -4, -3, 24, 25, white, head)
        head[(x + (1 if x < 0 else 0), -4, 24)] = dark
        box(x, x+2, -4, -3, 25, 26, hair, head)
    box(-1, 1, -5, -4, 23, 24, skin, head)
    box(-1, 1, -4, -3, 22, 23, idx("mouth"), head)
    style = d["style"]
    if style == "short":
        box(-4, 4, -3, 4, 26, 27, hair, head)
        box(-4, 3, -4, -3, 26, 27, hair, head)
        box(-4, 4, 3, 4, 23, 27, hair, head)
        box(-4, -2, -4, -3, 25, 26, hair, head)
    elif style == "long":
        box(-4, 4, -3, 4, 26, 27, hair, head)
        box(-4, 4, 3, 5, 20, 27, hair, head)
        box(-4, -3, -3, 4, 22, 27, hair, head)
        box(3, 4, -3, 4, 22, 27, hair, head)
        # Two long locks frame the pack rather than intersecting its volume.
        box(-4, -3, 3, 5, 18, 22, hair, head)
        box(3, 4, 3, 5, 18, 22, hair, head)
    elif style == "locs":
        box(-4, 4, -2, 4, 26, 27, hair, head)
        for x in (-4, -2, 0, 2):
            box(x, x+1, 3, 5, 20 + (x % 3), 27, hair, head)
        box(-5, -4, 0, 3, 19, 26, hair, head)
        box(4, 5, 0, 3, 20, 26, hair, head)
        box(-5, -4, 0, 3, 19, 20, accent, head)
    elif style == "afro":
        box(-5, 5, -3, 4, 26, 28, hair, head)
        box(-5, 5, 1, 5, 23, 27, hair, head)
        box(-5, -4, -2, 3, 24, 27, hair, head)
        box(4, 5, -2, 3, 24, 27, hair, head)
    elif style == "bun":
        box(-4, 4, -3, 4, 26, 27, hair, head)
        box(-4, 4, 3, 4, 23, 27, hair, head)
        box(-2, 2, 3, 6, 25, 28, hair, head)
        box(-1, 1, 5, 6, 25, 26, accent, head)
    else:
        box(-4, 4, -4, 4, 26, 27, accent, head)
        box(-4, 4, 3, 4, 23, 27, accent, head)
        box(-4, 4, -4, -3, 26, 27, trim, head)
        box(-1, 1, 4, 6, 22, 26, accent, head)
    if number == 1:  # lifted visor frame
        box(-4, 4, -5, -4, 26, 27, trim, head)
        box(-4, -3, -5, -4, 25, 26, trim, head)
        box(3, 4, -5, -4, 25, 26, trim, head)
    if number == 2:  # scarf with a tail behind
        box(-4, 4, -3, 3, 20, 21, accent, head)
        box(2, 4, 3, 4, 18, 21, accent, head)
    if number == 5:  # spectacles
        box(-4, 4, -5, -4, 25, 26, trim, head)
        box(-4, -3, -5, -4, 24, 25, trim, head)
        box(3, 4, -5, -4, 24, 25, trim, head)
        box(0, 1, -5, -4, 24, 25, trim, head)
    for side, x in (("L", w), ("R", -w-3)):
        p["upperarm_"+side] = box(x, x+3, -2, 1, 16, 20, suit)
        box(x, x+3, -2, 1, 19, 20, trim, p["upperarm_"+side])
        p["forearm_"+side] = box(x, x+3, -2, 1, 12, 16, suit)
        box(x, x+3, -2, 1, 12, 13, accent, p["forearm_"+side])
        p["hand_"+side] = box(x, x+3, -2, 1, 10, 12, idx("glove") if number % 2 else skin)
    return p


def render_thumbnail(out):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "VERTEX"
    scene.display.shading.show_shadows = True
    scene.display.shading.show_cavity = True
    scene.display.shading.cavity_type = "BOTH"
    scene.render.film_transparent = True
    scene.render.resolution_x = scene.render.resolution_y = 256
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    bpy.ops.object.camera_add(location=(3.0, -6.5, 2.8))
    camera = bpy.context.object
    camera.rotation_euler = (Vector((0, 0, 0.9)) - camera.location).to_track_quat("-Z", "Y").to_euler()
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = 2.15
    scene.camera = camera
    scene.render.filepath = out
    bpy.ops.render.render(write_still=True)
    # Blender writes wall-clock Date and RenderTime metadata even with stamping
    # disabled. Remove only those volatile PNG text chunks, preserving pixels
    # and all color profiles so previews are reproducible byte-for-byte.
    with open(out, "rb") as f:
        data = f.read()
    result, offset = bytearray(data[:8]), 8
    while offset < len(data):
        length = struct.unpack_from(">I", data, offset)[0]
        end = offset + length + 12
        kind, payload = data[offset + 4:offset + 8], data[offset + 8:offset + 8 + length]
        if kind != b"tEXt" or payload.split(b"\0", 1)[0] not in (b"Date", b"RenderTime"):
            result.extend(data[offset:end])
        offset = end
    with open(out, "wb") as f:
        f.write(result)


def main(argv):
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True)
    out = os.path.abspath(parser.parse_args(argv).out)
    os.makedirs(out, exist_ok=True)
    entries = []
    for number, design in enumerate(DESIGNS, 1):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        arm = rig.create_armature()
        model_parts = parts(design, number)
        mesh = voxel.build_mesh_object("explorer_%d" % number,
            [(bone, model_parts[bone]) for bone in rig.BONE_NAMES if bone in model_parts],
            material=voxel.vertex_color_material())
        rig.bind_rigid(mesh, arm)
        ident = "explorer-%d" % number
        export.export_character(os.path.join(out, ident + ".glb"), mesh, arm)
        print(ident, len(mesh.data.polygons) * 2, "triangles")
        render_thumbnail(os.path.join(out, ident + ".png"))
        entries.append(dict(id=ident, name={"es": design["name"]},
                            model="assets/characters/" + ident + ".glb",
                            thumbnail="assets/characters/" + ident + ".png"))
    with open(os.path.join(out, "avatars.json"), "w", encoding="utf-8") as f:
        json.dump(entries, f, ensure_ascii=False, indent=2)
        f.write("\n")


if __name__ == "__main__":
    try:
        main(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    except Exception:
        import traceback
        traceback.print_exc()
        sys.exit(1)
