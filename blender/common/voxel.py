"""Voxel -> Blender mesh conversion.

A voxel model is a dict {(x, y, z): palette_index} with integer coordinates; voxel
(x, y, z) occupies [x, x+1] * size on each axis (Blender space, Z up, metres).
Only exposed faces are emitted (hidden-face culling), as quads, with one flat colour
per face stored in a CORNER colour attribute. Output is fully deterministic.
"""

import bpy

from palette import srgb

CHARACTER_VOXEL_SIZE = 0.0625

# (axis, sign) in fixed order: +X, -X, +Y, -Y, +Z, -Z
_DIRECTIONS = ((0, 1), (0, -1), (1, 1), (1, -1), (2, 1), (2, -1))


def box(x0, x1, y0, y1, z0, z1, color, into=None):
    """Fill the half-open range [x0,x1) x [y0,y1) x [z0,z1) with a colour index."""
    vox = {} if into is None else into
    for x in range(x0, x1):
        for y in range(y0, y1):
            for z in range(z0, z1):
                vox[(x, y, z)] = color
    return vox


def exposed_quads(voxels, merge=True):
    """Return [(corners(4 int tuples, CCW from outside), color)] for exposed faces.

    merge=True greedily merges coplanar, adjacent, same-colour faces into
    rectangles (fewer triangles; may introduce T-junctions inside a part).
    """
    quads = []
    for axis, sign in _DIRECTIONS:
        u_ax, v_ax = (axis + 1) % 3, (axis + 2) % 3
        # slices[plane] = {(u, v): color}
        slices = {}
        for p in sorted(voxels):
            n = list(p)
            n[axis] += sign
            if tuple(n) in voxels:
                continue
            plane = p[axis] + (1 if sign > 0 else 0)
            slices.setdefault(plane, {})[(p[u_ax], p[v_ax])] = voxels[p]
        for plane in sorted(slices):
            cells = slices[plane]
            done = set()
            for (u, v) in sorted(cells, key=lambda c: (c[1], c[0])):
                if (u, v) in done:
                    continue
                col = cells[(u, v)]
                w = h = 1
                if merge:
                    while (u + w, v) in cells and (u + w, v) not in done and cells[(u + w, v)] == col:
                        w += 1
                    while all(
                        (u + i, v + h) in cells and (u + i, v + h) not in done and cells[(u + i, v + h)] == col
                        for i in range(w)
                    ):
                        h += 1
                for i in range(w):
                    for j in range(h):
                        done.add((u + i, v + j))
                rect = ((u, v), (u + w, v), (u + w, v + h), (u, v + h))
                if sign < 0:
                    rect = tuple(reversed(rect))
                corners = []
                for (cu, cv) in rect:
                    c = [0, 0, 0]
                    c[axis], c[u_ax], c[v_ax] = plane, cu, cv
                    corners.append(tuple(c))
                quads.append((tuple(corners), col))
    return quads


def build_mesh_object(name, parts, size=CHARACTER_VOXEL_SIZE, merge=True, material=None):
    """Create a single mesh object from voxel parts.

    parts: list of (group_name_or_None, voxels). Each part is culled independently
    (closed shell) so rigidly skinned parts stay watertight when animated. If a
    group name is given, all part vertices get weight 1.0 in that vertex group.
    """
    verts, faces, colors, groups = [], [], [], {}
    for group, voxels in parts:
        index = {}
        part_verts = []
        for corners, col in exposed_quads(voxels, merge):
            face = []
            for c in corners:
                if c not in index:
                    index[c] = len(verts)
                    verts.append((c[0] * size, c[1] * size, c[2] * size))
                    part_verts.append(index[c])
                face.append(index[c])
            faces.append(face)
            colors.append(col)
        if group is not None:
            groups.setdefault(group, []).extend(part_verts)

    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.shade_flat()
    attr = mesh.color_attributes.new(name="Color", type="BYTE_COLOR", domain="CORNER")
    flat = []
    for col in colors:
        flat.extend(srgb(col) * 4)
    attr.data.foreach_set("color_srgb", flat)
    mesh.color_attributes.active_color = attr
    mesh.color_attributes.render_color_index = mesh.color_attributes.active_color_index
    mesh.update()
    if material is not None:
        mesh.materials.append(material)

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    for group in sorted(groups):
        vg = obj.vertex_groups.new(name=group)
        vg.add(sorted(groups[group]), 1.0, "REPLACE")
    return obj


def vertex_color_material(name="voxel_palette"):
    """Single opaque material driven by the 'Color' attribute (exported as COLOR_0)."""
    mat = bpy.data.materials.get(name)
    if mat is not None:
        return mat
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = True  # closed shells: export as single-sided
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = 0.9
    bsdf.inputs["Metallic"].default_value = 0.0
    attr = nt.nodes.new("ShaderNodeVertexColor")
    attr.layer_name = "Color"
    nt.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
    return mat
