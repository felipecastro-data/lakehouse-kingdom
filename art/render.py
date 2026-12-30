"""Renders the Marketplace art to 2D, always with the same camera angle and light.

    blender -b -P art/render.py -- <pack folder>/Assets/gltf [board] [sprites]

The models are the KayKit Medieval Hexagon Pack (see CREDITS.md). The crystals and the ground are made here.
Writes src/assets/marketplace-board.webp, marketplace-sprites.webp and marketplace-sprites.json.
"""
import json
import math
import os
import random
import sys
import tempfile

import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

ARGS = sys.argv[sys.argv.index("--") + 1 :]
PACK, PARTS = ARGS[0], ARGS[1:] or ["board", "sprites"]
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "src", "assets")
TEMP = tempfile.mkdtemp()

# One board tile is one Blender unit, and 128 world units wide on the screen (TILE_W in src/iso.ts).
UNIT = 128 / math.sqrt(2)
GRID = 10
# From this side and height a square tile looks twice as wide as it is tall.
CAMERA = Euler((math.radians(60), 0, math.radians(45)))
UP, BACK = CAMERA.to_matrix() @ Vector((0, 1, 0)), CAMERA.to_matrix() @ Vector((0, 0, 1))

BUILDING = 0.7
SPRITES = {
    "mine": [("buildings/yellow/building_mine_yellow", 0, 0, 0.74)],
    "store": [("buildings/blue/building_barracks_blue", 0, 0, 0.86)],
    "forge": [("buildings/yellow/building_blacksmith_yellow", 0, 0, 0.88)],
    "forge_strict": [("buildings/red/building_blacksmith_red", 0, 0, 0.88)],
    "tower": [("buildings/blue/building_tower_A_blue", 0, 0, BUILDING)],
    "tower_all": [("buildings/red/building_tower_B_red", 0, 0, 0.64)],
    "tower_word": [("buildings/green/building_tower_A_green", 0, 0, BUILDING)],
    "market": [("buildings/green/building_market_green", 0, 0, 0.72)],
    "mine_south": [("buildings/green/building_mine_green", 0, 0, 0.74)],
    "town": [("buildings/blue/building_home_B_blue", -0.16, 0.12, 0.62), ("buildings/blue/building_home_A_blue", 0.2, -0.16, 0.62)],
    "union": [("buildings/yellow/building_watermill_yellow", 0, 0, 0.8)],
    "join": [("buildings/neutral/wall_straight_gate", 0, 0, 0.62, 90)],
    "distinct": [("buildings/green/building_lumbermill_green", 0, 0, 0.8)],
    "plot": [("buildings/neutral/building_dirt", 0, 0, 0.5), ("buildings/neutral/building_stage_A", 0, 0, 0.5)],
    "cloud": [("decoration/nature/cloud_big", 0, 0, 0.62)],
}

# Column, row, scale and turn. The road crosses the middle of the board, so all of this stays near the back and front corners.
SCENERY = [
    ("decoration/nature/mountain_A_grass_trees", 0.3, 0.3, 0.95, 0),
    ("decoration/nature/hills_A_trees", 2.1, 0.1, 0.9, 60),
    ("decoration/nature/mountain_B", 0.1, 2.3, 0.75, 0),
    ("decoration/nature/trees_A_medium", 3.9, 0.2, 0.75, 0),
    ("decoration/nature/trees_B_large", 0.2, 4.0, 0.72, 30),
    ("buildings/yellow/building_windmill_yellow", 2.4, 1.9, 0.8, 0),
    ("buildings/neutral/building_grain", 1.5, 1.7, 0.5, 0),
    ("buildings/yellow/building_home_A_yellow", 3.6, 1.2, 0.72, 0),
    ("decoration/nature/tree_single_B", 1.3, 3.2, 0.7, 0),
    ("decoration/nature/tree_single_A", 4.6, 0.6, 0.75, 0),
    ("decoration/nature/rock_single_C", 2.9, 2.6, 1.0, 0),
    ("decoration/nature/tree_single_A", 5.6, 0.0, 0.7, 40),
    ("decoration/nature/tree_single_B", 0.0, 5.4, 0.7, 0),
    ("decoration/nature/trees_B_medium", 8.7, 8.8, 0.8, 0),
    ("decoration/nature/hill_single_A", 7.4, 9.0, 0.9, 0),
    ("decoration/nature/tree_single_A", 7.2, 8.9, 0.75, 0),
    ("decoration/nature/trees_A_small", 9.0, 7.6, 0.8, 0),
    ("decoration/nature/tree_single_B", 5.9, 9.1, 0.75, 0),
    ("buildings/blue/building_well_blue", 8.0, 7.7, 0.62, 0),
    ("decoration/nature/rock_single_D", 8.2, 8.7, 1.1, 0),
    ("decoration/props/resource_lumber", 7.9, 6.8, 0.8, 0),
    ("decoration/nature/rock_single_E", 7.2, 8.1, 1.1, 0),
]


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    # The art is flat colors, so few samples are enough once the noise is removed. A Mac's graphics card is much faster.
    scene.cycles.samples = 12
    if sys.platform == "darwin":
        cycles = bpy.context.preferences.addons["cycles"].preferences
        cycles.compute_device_type = "METAL"
        cycles.get_devices()
        for device in cycles.devices:
            device.use = device.type == "METAL"
        scene.cycles.device = "GPU"
    scene.cycles.use_denoising = True
    scene.view_settings.view_transform = "Standard"
    scene.render.film_transparent = True
    scene.render.image_settings.color_mode = "RGBA"

    world = scene.world = bpy.data.worlds.new("sky")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.62, 0.74, 0.95, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.75
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy, sun.data.angle, sun.data.color = 3.6, math.radians(4), (1, 0.93, 0.8)
    # From the upper left of the screen, so shadows fall to the lower right.
    sun.rotation_euler = Vector((0.75, 0.15, -1)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(sun)
    scene.camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    scene.camera.data.type, scene.camera.data.clip_end = "ORTHO", 500
    scene.camera.rotation_euler = CAMERA
    scene.collection.objects.link(scene.camera)

    if "board" in PARTS:
        render_board()
    if "sprites" in PARTS:
        render_sprites()


def shoot(path, width, height, anchor, density, origin=Vector((0, 0, 0))):
    """Renders `width` by `height` world units, with `origin` at `anchor` from the top left."""
    scene = bpy.context.scene
    scene.render.resolution_x, scene.render.resolution_y = round(width * density), round(height * density)
    scene.camera.data.sensor_fit = "HORIZONTAL"
    scene.camera.data.ortho_scale = width / UNIT
    right = CAMERA.to_matrix() @ Vector((1, 0, 0))
    scene.camera.location = origin + right * ((width / 2 - anchor[0]) / UNIT) + UP * ((anchor[1] - height / 2) / UNIT) + BACK * 60
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def place(name, x, y, scale, turn=0):
    """Adds a model from the pack and returns its objects."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(PACK, name + ".gltf"))
    added = [item for item in bpy.data.objects if item not in before]
    move = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(math.radians(turn), 4, "Z") @ Matrix.Scale(scale, 4)
    for item in added:
        if item.parent is None:
            item.matrix_world = move @ item.matrix_world
    return added


def remove(items):
    for item in items:
        bpy.data.objects.remove(item, do_unlink=True)


def material(name, color, roughness=0.9, glow=0.0):
    made = bpy.data.materials.new(name)
    made.use_nodes = True
    shader = made.node_tree.nodes["Principled BSDF"]
    rgb = [((color >> shift) & 255) / 255 for shift in (16, 8, 0)]
    linear = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb]
    shader.inputs["Base Color"].default_value = (*linear, 1)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Emission Color"].default_value = (*linear, 1)
    shader.inputs["Emission Strength"].default_value = glow
    return made


def mesh(name, points, faces, materials, face_materials=None):
    data = bpy.data.meshes.new(name)
    data.from_pydata(points, [], faces)
    for item in materials:
        data.materials.append(item)
    if face_materials:
        data.polygons.foreach_set("material_index", face_materials)
    made = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(made)
    return made


def block(low, high, paint, bevel):
    x0, y0, z0 = low
    x1, y1, z1 = high
    points = [(x, y, z) for z in (z0, z1) for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]
    faces = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    made = mesh("block", points, faces, [paint])
    change = made.modifiers.new("bevel", "BEVEL")
    change.width, change.segments = bevel, 3
    return made


def render_board():
    """The ground with its scenery. Column runs along x and row along -y, so tile (0, 0) is at the back."""
    chance = random.Random(4)
    edge = GRID - 0.5
    made = [
        block((-0.5, -edge, -0.2), (edge, 0.5, 0), material("turf", 0x6A9F43), 0.07),
        block((-0.46, -edge + 0.04, -0.62), (edge - 0.04, 0.46, -0.12), material("earth", 0x9A623F), 0.05),
        block((-0.4, -edge + 0.1, -0.95), (edge - 0.1, 0.4, -0.55), material("stone", 0x7C838F), 0.05),
    ]
    # A quiet checker of slightly different greens shows the tiles.
    greens = [material(f"grass{i}", color) for i, color in enumerate((0x7DB353, 0x79AF50, 0x70A648, 0x6CA245))]
    points, faces, paints = [], [], []
    for row in range(GRID):
        for col in range(GRID):
            first = len(points)
            corners = [(col - 0.5, row + 0.5), (col + 0.5, row + 0.5), (col + 0.5, row - 0.5), (col - 0.5, row - 0.5)]
            # The outer tiles stop just before the rounded edge of the turf.
            points += [(min(max(x, -0.43), edge - 0.07), -min(max(y, -0.43), edge - 0.07), 0.004) for x, y in corners]
            faces.append((first, first + 1, first + 2, first + 3))
            paints.append((row + col) % 2 * 2 + chance.randrange(2))
    made.append(mesh("grass", points, faces, greens, paints))

    # Tufts and flowers.
    tufts, tuft_faces, tuft_paints = [], [], []
    for _ in range(420):
        x, y, size = chance.uniform(-0.4, 9.4), -chance.uniform(-0.4, 9.4), chance.uniform(0.025, 0.05)
        first, flower = len(tufts), chance.random() < 0.14
        tufts += [(x - size, y, 0), (x + size, y, 0), (x, y + size, 0), (x, y, size * (1.6 if flower else 2.6))]
        tuft_faces += [(first, first + 1, first + 3), (first + 1, first + 2, first + 3), (first + 2, first, first + 3)]
        tuft_paints += [chance.choice((1, 2)) if flower else 0] * 3
    made.append(mesh("tufts", tufts, tuft_faces, [material("tuft", 0x568636), material("daisy", 0xFFF6DC), material("poppy", 0xF2B84B)], tuft_paints))

    for name, col, row, scale, turn in SCENERY:
        made += place(name, col, -row, scale, turn)
    path = os.path.join(TEMP, "board.png")
    # Tile (0, 0) is 160 world units from the top, which leaves room for the mountains behind it.
    shoot(path, 1320, 900, (660, 160), 2)
    save(read(path), os.path.join(OUT, "marketplace-board.webp"), 88)
    remove(made)


def render_sprites():
    shots = {}
    bpy.ops.mesh.primitive_plane_add(size=6)
    ground = bpy.context.object
    ground.is_shadow_catcher = True
    for name, parts in SPRITES.items():
        ground.hide_render = name == "cloud"
        made = [item for part in parts for item in place(*part)]
        path = os.path.join(TEMP, name + ".png")
        shoot(path, 300, 300, (150, 215), 2.5)
        shots[name] = (read(path), 2.5, (150, 215))
        remove(made)
    remove([ground])

    whole = [(math.sin(math.radians(a)), math.cos(math.radians(a))) for a in range(0, 360, 60)]
    # A broken crystal has a bite out of its top, so it reads without color.
    broken = [(0.18, 0.42), (0.42, 0.8), (0.87, 0.5), (0.87, -0.5), (0, -1), (-0.87, -0.5), (-0.87, 0.5), (-0.42, 0.95), (-0.2, 0.5)]
    for name, outline, color in (("gem", whole, 0x45D3EE), ("gem_broken", broken, 0xFF9A3D), ("gem_wrong", whole, 0xB286FF)):
        made = crystal(outline, material(name, color, 0.25, 0.35))
        path = os.path.join(TEMP, name + ".png")
        shoot(path, 48, 48, (24, 24), 6)
        shots[name] = (read(path), 6, (24, 24))
        remove([made])
    pack(shots)


def crystal(outline, paint):
    """A cut gem that faces the camera, with a flat front for the row's number."""
    count, size = len(outline), 19 / UNIT
    rim = [Vector((x, y, 0)) for x, y in outline]
    front = [Vector((x * 0.66, y * 0.66, 0.42)) for x, y in outline]
    turn = CAMERA.to_matrix()
    points = [turn @ (point * size) for point in rim + front]
    faces = [(i, (i + 1) % count, count + (i + 1) % count, count + i) for i in range(count)] + [tuple(range(count, 2 * count))]
    # The order of the corners decides which way a face points. Clockwise outlines need turning around.
    return mesh("gem", points, [face[::-1] for face in faces], [paint])


def read(path):
    """The pixels of an image, top row first."""
    image = bpy.data.images.load(path)
    image.alpha_mode = "STRAIGHT"
    pixels = np.empty(image.size[0] * image.size[1] * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    pixels = pixels.reshape(image.size[1], image.size[0], 4)[::-1].copy()
    bpy.data.images.remove(image)
    # The sky darkens the ground a little all around a building. Fade that out, so the image ends where the shadow does.
    alpha = pixels[..., 3]
    pixels[..., 3] = np.where(alpha < 0.5, np.clip((alpha - 0.09) / 0.41, 0, 1) * 0.5, alpha)
    pixels[pixels[..., 3] < 0.01] = 0
    return pixels


def save(pixels, path, quality):
    # The browser can only shrink images smoothly when both sides are a power of two, so fill up with empty space.
    height, width = (2 ** math.ceil(math.log2(side)) for side in pixels.shape[:2])
    padded = np.zeros((height, width, 4), dtype=np.float32)
    padded[: pixels.shape[0], : pixels.shape[1]] = pixels
    pixels = padded
    image = bpy.data.images.new("out", width, height, alpha=True)
    image.alpha_mode = "STRAIGHT"
    image.pixels.foreach_set(pixels[::-1].ravel())
    image.filepath_raw, image.file_format = path, "WEBP"
    image.save(quality=quality)
    print("WROTE", path, width, height, os.path.getsize(path))


def pack(shots):
    """Puts the images on one sheet, without their empty borders, in the format Phaser reads."""
    trimmed = {}
    for name, (pixels, density, anchor) in shots.items():
        rows, cols = np.where(pixels[..., 3].any(1))[0], np.where(pixels[..., 3].any(0))[0]
        trimmed[name] = (pixels[rows[0] : rows[-1] + 1, cols[0] : cols[-1] + 1], int(cols[0]), int(rows[0]), pixels.shape, density, anchor)

    gap, width = 4, 2048
    x = y = shelf = 0
    frames, spots = {}, []
    for name, (pixels, left, top, full, density, anchor) in sorted(trimmed.items(), key=lambda item: -item[1][0].shape[0]):
        h, w = pixels.shape[:2]
        if x + w > width:
            x, y, shelf = 0, y + shelf + gap, 0
        spots.append((pixels, x, y))
        frames[name] = {
            "frame": {"x": x, "y": y, "w": w, "h": h},
            "rotated": False,
            "trimmed": True,
            "spriteSourceSize": {"x": left, "y": top, "w": w, "h": h},
            "sourceSize": {"w": full[1], "h": full[0]},
            # Pixels per world unit, where the sprite stands on the ground, and how far it rises above that point.
            "density": density,
            "anchor": {"x": anchor[0] * density / full[1], "y": anchor[1] * density / full[0]},
            "height": round(anchor[1] - top / density),
        }
        x, shelf = x + w + gap, max(shelf, h)
    sheet = np.zeros((y + shelf, width, 4), dtype=np.float32)
    for pixels, x, y in spots:
        sheet[y : y + pixels.shape[0], x : x + pixels.shape[1]] = pixels
    save(sheet, os.path.join(OUT, "marketplace-sprites.webp"), 92)
    with open(os.path.join(OUT, "marketplace-sprites.json"), "w") as file:
        json.dump({"frames": frames, "meta": {"scale": "1"}}, file, indent=1)
        file.write("\n")


main()
