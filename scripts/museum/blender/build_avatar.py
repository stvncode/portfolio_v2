"""Converts a Rocketbox avatar, and optionally its gender's shared clips, to GLB (headless Blender 5.3).

Run by scripts/museum/build.mjs:
  Blender -b --factory-startup -P build_avatar.py -- --fbx <avatar.fbx> --name <Name> --out <dir>
      [--clips-out clips_m.glb --clip <id>=<anim.fbx>[@xy] ...]

Writes to --out:
- <Name>.glb: the mesh and its Bip01 skeleton in metres, with no animation. Parts whose textures weren't fetched
  are left out.
- <clips-out>: the skeleton alone with every clip, each rebased onto this avatar's rest pose. Clips marked @xy
  travel in the source; their travel is removed and reported as speed_mps.
- <Name>.json: triangle and bone counts, height, leg length, and per clip its frames and speed_mps.
"""
import argparse
import json
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Quaternion

FPS = 30


def main():
    args = _parse_args()
    os.makedirs(os.path.join(args.out, "tex"), exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS
    arm, mesh = _import_avatar(args.fbx, args.name)
    stats = {"name": args.name, "materials": [_fix_material(slot.material, args) for slot in mesh.material_slots]}
    stats.update(_bake_scale(arm, mesh))

    rest = {b.name: _rest_rotation(b) for b in arm.data.bones}
    stats["clips"] = []
    for spec in args.clip:
        name, path = spec.split("=", 1)
        travels = path.endswith("@xy")
        stats["clips"].append(_add_clip(arm, rest, name, path[:-3] if travels else path, travels))
    for action in list(bpy.data.actions):
        if not action.use_fake_user:
            bpy.data.actions.remove(action)

    _export(arm, mesh, os.path.join(args.out, f"{args.name}.glb"), with_mesh=True, animations=False)
    if args.clips_out and stats["clips"]:
        _export(arm, mesh, os.path.join(args.out, args.clips_out), with_mesh=False, animations=True)
    with open(os.path.join(args.out, f"{args.name}.json"), "w") as f:
        json.dump(stats, f, indent=1, default=str)
    print("STATS", json.dumps(stats, default=str))


def _import_avatar(path, name):
    """Imports the avatar FBX without animation; returns its armature and mesh, with the textures relinked."""
    objs = _import_fbx(path, animation=False)
    arm = next(o for o in objs if o.type == "ARMATURE")
    mesh = next(o for o in objs if o.type == "MESH")
    for o in objs:
        if o.type == "EMPTY":
            bpy.data.objects.remove(o)
    for action in list(bpy.data.actions):
        bpy.data.actions.remove(action)
    mesh.name = mesh.data.name = name
    # The FBX points at its author's temp folder; the textures sit in ../Textures.
    textures = os.path.join(os.path.dirname(os.path.dirname(path)), "Textures")
    for img in bpy.data.images:
        img.filepath = os.path.join(textures, os.path.basename(img.filepath))
        img.reload()
    _drop_untextured(mesh)
    return arm, mesh


def _drop_untextured(mesh):
    """Deletes the faces and slots of materials with a texture missing on disk."""
    def textured(material):
        return all(os.path.exists(n.image.filepath) for n in material.node_tree.nodes if n.type == "TEX_IMAGE")

    dropped = [i for i, slot in enumerate(mesh.material_slots) if not textured(slot.material)]
    if not dropped:
        return
    bm = bmesh.new()
    bm.from_mesh(mesh.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in dropped], context="FACES")
    bm.to_mesh(mesh.data)
    bm.free()
    for i in reversed(dropped):
        mesh.data.materials.pop(index=i)


def _fix_material(m, args):
    """Rebuilds a Rocketbox material as plain Principled: colour, normal, roughness from specular; hair blends."""
    nodes, links = m.node_tree.nodes, m.node_tree.links
    textures = {}
    for n in nodes:
        if n.type == "TEX_IMAGE":
            base = os.path.basename(n.image.filepath).lower()
            textures["normal" if "normal" in base else "spec" if "specular" in base else "color"] = n.image
    nodes.clear()
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    links.new(bsdf.outputs["BSDF"], nodes.new("ShaderNodeOutputMaterial").inputs["Surface"])
    # The FBX importer sets metallic 1, which renders as chrome in glTF.
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Specular IOR Level"].default_value = 0.5
    color = nodes.new("ShaderNodeTexImage")
    color.image = textures["color"]
    links.new(color.outputs["Color"], bsdf.inputs["Base Color"])
    info = {"name": m.name}
    if "opacity" in m.name:
        links.new(color.outputs["Alpha"], bsdf.inputs["Alpha"])
        bsdf.inputs["Roughness"].default_value = 0.55
        m.surface_render_method = "BLENDED"
        m.use_backface_culling = False
        info["alpha"] = "BLEND"
        return info
    m.surface_render_method = "DITHERED"
    m.use_backface_culling = True
    if "spec" in textures:
        rough = nodes.new("ShaderNodeTexImage")
        path = os.path.join(args.out, "tex", f"{args.name}_{m.name}_rough.png")
        rough.image = _roughness_from_specular(textures["spec"], path)
        split = nodes.new("ShaderNodeSeparateColor")
        links.new(rough.outputs["Color"], split.inputs["Color"])
        links.new(split.outputs["Green"], bsdf.inputs["Roughness"])
    if "normal" in textures:
        # Rocketbox normal maps are OpenGL (+Y), the same as glTF.
        textures["normal"].colorspace_settings.name = "Non-Color"
        normal = nodes.new("ShaderNodeTexImage")
        normal.image = textures["normal"]
        nmap = nodes.new("ShaderNodeNormalMap")
        links.new(normal.outputs["Color"], nmap.inputs["Color"])
        links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return info


def _roughness_from_specular(img, path):
    """Maps a grayscale specular-intensity map to a glTF roughness map (green channel)."""
    spec = _pixels(img)[..., 0]
    out = np.zeros(spec.shape + (4,), dtype=np.float32)
    out[..., 0] = out[..., 3] = 1.0
    out[..., 1] = np.clip(0.95 - 0.8 * np.sqrt(spec), 0.2, 0.95)
    new = bpy.data.images.new(os.path.basename(path), img.size[0], img.size[1], alpha=False)
    new.colorspace_settings.name = "Non-Color"
    new.pixels.foreach_set(out.ravel())
    new.filepath_raw = path
    new.file_format = "PNG"
    new.save()
    return new


def _bake_scale(arm, mesh):
    """Applies the FBX's centimetre scale so the GLB is metric with a unit root; returns the avatar's measurements."""
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    mesh.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bpy.context.view_layer.update()
    me = mesh.data
    me.calc_loop_triangles()
    zs = [(mesh.matrix_world @ v.co).z for v in me.vertices]
    return {"tris": len(me.loop_triangles), "verts": len(me.vertices), "bones": len(arm.data.bones),
            "height": round(max(zs) - min(zs), 3), "min_z": round(min(zs), 3), "leg_length": round(_leg_length(arm), 4),
            "hip_height": round(arm.location.z, 4)}


def _add_clip(arm, rest, name, path, travels):
    """Imports one clip, rebases its rotations onto the avatar's rest pose and parks it on a muted NLA track."""
    objs = _import_fbx(path, animation=True)
    src = next(o for o in objs if o.type == "ARMATURE")
    action = src.animation_data.action
    curves = action.layers[0].strips[0].channelbags[0].fcurves
    clip = {"name": name, "file": os.path.basename(path), "frames": tuple(action.frame_range),
            "src_leg_length": round(_leg_length(src) * src.scale.x, 4)}
    for fc in list(curves):
        if fc.data_path == "scale" or fc.data_path.endswith((".location", ".scale")):
            curves.remove(fc)
    # Every animation FBX imports with its own rest pose: C = R_avatarRest^-1 * R_clipRest carries each key across.
    for bone in src.data.bones:
        if bone.name in rest:
            _rebase(curves, bone.name, rest[bone.name].inverted() @ _rest_rotation(bone))
    if travels:
        clip["speed_mps"] = _strip_travel(curves, action)
    action.name = name
    for o in objs:
        bpy.data.objects.remove(o)
    arm.animation_data_create()
    track = arm.animation_data.nla_tracks.new()
    track.name = name
    strip = track.strips.new(name, int(action.frame_range[0]), action)
    strip.action_slot = action.slots[0]
    track.mute = True
    action.use_fake_user = True
    return clip


def _rebase(curves, bone, correction):
    """Left-multiplies a bone's rotation keys by `correction`."""
    fcs = [curves.find(f'pose.bones["{bone}"].rotation_quaternion', index=i) for i in range(4)]
    if any(f is None for f in fcs):
        return
    n = len(fcs[0].keyframe_points)
    co = [np.empty(n * 2, dtype=np.float32) for _ in range(4)]
    for f, c in zip(fcs, co):
        f.keyframe_points.foreach_get("co", c)
    for k in range(n):
        q = correction @ Quaternion((co[0][2 * k + 1], co[1][2 * k + 1], co[2][2 * k + 1], co[3][2 * k + 1]))
        for i in range(4):
            co[i][2 * k + 1] = q[i]
    for f, c in zip(fcs, co):
        f.keyframe_points.foreach_set("co", c)
        f.update()


def _strip_travel(curves, action):
    """Removes the root's straight-line travel in x and y, keeping the sway within the cycle; returns metres per second."""
    travel = 0.0
    for i in (0, 1):
        fc = curves.find("location", index=i)
        c = np.empty(len(fc.keyframe_points) * 2, dtype=np.float32)
        fc.keyframe_points.foreach_get("co", c)
        frames, values = c[0::2], c[1::2]
        d = values[-1] - values[0]
        travel += d * d
        c[1::2] = values - (values[0] + d * (frames - frames[0]) / (frames[-1] - frames[0]))
        fc.keyframe_points.foreach_set("co", c)
        fc.update()
    seconds = (action.frame_range[1] - action.frame_range[0]) / FPS
    return round(float(np.sqrt(travel)) / seconds, 3)


def _export(arm, mesh, path, with_mesh, animations):
    """Exports the armature, with or without the mesh, and every parked clip as its own animation."""
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    mesh.select_set(with_mesh)
    if arm.animation_data:
        arm.animation_data.action = None
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True,
        export_animations=animations, export_animation_mode="ACTIONS", export_force_sampling=True,
        export_optimize_animation_size=True, export_reset_pose_bones=True,
        export_skins=True, export_morph=False, export_yup=True, export_apply=False,
        export_image_format="AUTO", export_texcoords=True, export_normals=True, export_tangents=False,
        export_extras=False, export_cameras=False, export_lights=False,
    )


def _import_fbx(path, animation):
    """Imports an FBX; returns the new objects."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=path, use_anim=animation)
    return [o for o in bpy.data.objects if o not in before]


def _rest_rotation(bone):
    """A bone's rest rotation relative to its parent."""
    m = bone.matrix_local if bone.parent is None else bone.parent.matrix_local.inverted() @ bone.matrix_local
    return m.to_3x3().normalized().to_quaternion()


def _leg_length(arm):
    """Hip to ankle along the left leg, in the armature's units."""
    b = arm.data.bones
    return ((b["Bip01 L Calf"].head_local - b["Bip01 L Thigh"].head_local).length +
            (b["Bip01 L Foot"].head_local - b["Bip01 L Calf"].head_local).length)


def _pixels(img):
    """An image's float RGBA pixels, bottom row first."""
    a = np.empty(img.size[0] * img.size[1] * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(img.size[1], img.size[0], 4)


def _parse_args():
    """The command line after Blender's `--`."""
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--fbx", required=True)
    p.add_argument("--name", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--clips-out")
    p.add_argument("--clip", action="append", default=[], help="<id>=<anim.fbx>, with @xy for clips that travel")
    return p.parse_args(argv)


if __name__ == "__main__":
    main()
