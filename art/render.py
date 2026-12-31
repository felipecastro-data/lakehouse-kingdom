"""Renders the art to 2D, always with the same camera angle and light.

    blender -b -P art/render.py -- <pack folder>/Assets/gltf [sprites] [life] [icon] [marketplace] [harbor] [world] ...

Without names it renders everything. A name from THEMES renders the board of that region, and "world" the map of the island.
The models are the KayKit Medieval Hexagon Pack (see CREDITS.md). The ground, the ship, the pier and the volcano are made here,
and so is everything in "life" (wagons, goods, people and animals) and "icon" (the castle of the browser tab). These two don't need the pack.
Writes src/assets/<region>-board.webp, sprites.webp, sprites.json, life.webp, life.json and public/castle.png.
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
PACK, PARTS = ARGS[0], ARGS[1:]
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
    "castle": [("buildings/blue/building_castle_blue", 0, 0, 0.62)],
    "keep": [("buildings/yellow/building_castle_yellow", 0, 0, 0.62)],
    "clock": [("buildings/yellow/building_church_yellow", 0, 0, 0.8)],
    "tavern": [("buildings/red/building_tavern_red", 0, 0, 0.72)],
    "home": [("buildings/green/building_home_B_green", 0, 0, 0.8)],
    "home_red": [("buildings/red/building_home_A_red", 0, 0, 0.85)],
    "barracks": [("buildings/red/building_barracks_red", 0, 0, 0.78)],
    "archery": [("buildings/green/building_archeryrange_green", 0, 0, 0.72)],
    "windmill": [("buildings/blue/building_windmill_blue", 0, 0, 0.8)],
    "vault": [("buildings/yellow/building_tower_B_yellow", 0, 0, 0.64)],
    "scaffold": [("buildings/neutral/building_dirt", 0, 0, 0.6), ("buildings/neutral/building_stage_B", 0, 0, 0.6)],
    "almost": [("buildings/neutral/building_dirt", 0, 0, 0.6), ("buildings/neutral/building_stage_C", 0, 0, 0.6)],
    "ruin": [("buildings/neutral/building_dirt", 0, 0, 0.6), ("buildings/neutral/building_destroyed", 0, 0, 0.6)],
    "tent": [("decoration/props/tent", 0, 0, 1.5), ("decoration/props/flag_blue", 0.42, 0.2, 1.3)],
    "crates": [("decoration/props/crate_A_big", -0.18, 0.12, 1.5), ("decoration/props/crate_B_big", 0.2, 0.1, 1.5), ("decoration/props/crate_open", 0.05, -0.25, 1.5), ("decoration/props/barrel", -0.32, -0.22, 1.5)],
    "ship": "ship",
    "pier": "pier",
    "volcano": "volcano",
}

# Column, row, scale and turn. The road crosses the middle of the board, so all of this stays near the back and front corners.
MARKETPLACE = [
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


def nature(tree, big, rock, extra=()):
    """Scenery around the nine places of a case board, which stand at columns and rows 1.5, 4.5 and 7.5."""
    return [
        (big, 0.1, 0.1, 0.85, 0),
        (f"decoration/nature/{tree}_medium", 3.0, 0.0, 0.7, 0),
        (f"decoration/nature/{tree}_small", 0.0, 3.0, 0.75, 40),
        (f"decoration/nature/{tree}_large", 6.1, 0.1, 0.66, 0),
        (f"decoration/nature/{tree}_medium", 0.0, 6.1, 0.66, 20),
        (rock, 3.0, 3.1, 1.0, 0),
        (rock, 6.1, 5.9, 0.9, 70),
        (f"decoration/nature/{tree}_small", 9.0, 9.0, 0.75, 0),
        (f"decoration/nature/{tree}_medium", 9.0, 6.0, 0.62, 90),
        (f"decoration/nature/{tree}_small", 6.0, 9.0, 0.7, 10),
        (rock, 9.0, 3.1, 0.9, 30),
        (rock, 3.0, 9.0, 0.9, 200),
        *extra,
    ]


# The turf, the earth under it, the four colors of the checker, the tufts, and what stands on it.
THEMES = {
    "marketplace": (0x6A9F43, 0x9A623F, (0x7DB353, 0x79AF50, 0x70A648, 0x6CA245), 0x568636, MARKETPLACE),
    "town-keep": (0x5F9A4B, 0x9A623F, (0x74B45C, 0x70B058, 0x68A851, 0x64A44D), 0x4C8036, nature("trees_A", "decoration/nature/hills_A_trees", "decoration/nature/rock_single_C", [("buildings/blue/building_well_blue", 6.0, 3.0, 0.55, 0), ("decoration/props/flag_blue", 3.1, 5.9, 1.4, 0)])),
    "harbor": (0xD9BE82, 0xA87B4E, (0xE8D29C, 0xE4CD96, 0xDCC48B, 0xD8C087), 0x9CA654, nature("trees_B", "decoration/nature/mountain_B", "decoration/nature/rock_single_D", [("decoration/props/barrel", 6.1, 3.0, 1.4, 0), ("decoration/props/crate_A_big", 2.9, 6.1, 1.3, 20), ("decoration/props/bucket_water", 3.2, 6.4, 1.4, 0)])),
    "clock-tower": (0xB98B3C, 0x8C5A38, (0xCFA04A, 0xCB9B46, 0xC2923F, 0xBE8E3C), 0x9A5F2A, nature("trees_B", "decoration/nature/hills_B", "decoration/nature/rock_single_E", [("buildings/neutral/building_grain", 6.0, 3.0, 0.45, 0), ("decoration/props/wheelbarrow", 2.9, 6.1, 1.3, 30)])),
    "shipyard": (0x8FA58A, 0x7C5B40, (0xA5BA9C, 0xA1B698, 0x98AD8F, 0x94A98B), 0x6C8468, nature("trees_A", "decoration/nature/mountain_C", "decoration/nature/rock_single_B", [("decoration/props/resource_lumber", 6.0, 3.0, 1.0, 0), ("decoration/props/pallet", 2.9, 6.1, 1.3, 20), ("decoration/props/resource_stone", 6.1, 6.6, 0.9, 0)])),
    "volcano": (0x5A5156, 0x4A3B3B, (0x6E6468, 0x6A6064, 0x62585D, 0x5E5459), 0xC4552D, [(name.replace("trees_B_small", "trees_B_cut").replace("trees_B_medium", "trees_B_cut").replace("trees_B_large", "trees_B_cut"), *spot) for name, *spot in nature("trees_B", "decoration/nature/mountain_A", "decoration/nature/rock_single_A", [("decoration/nature/rock_single_D", 6.0, 3.0, 1.3, 0), ("decoration/nature/rock_single_E", 2.9, 6.1, 1.3, 20)])]),
    "treasury": (0xB5A67E, 0x86765A, (0xCDBF97, 0xC9BB92, 0xC1B28A, 0xBDAE86), 0x7E9A56, nature("trees_A", "decoration/nature/hills_C", "decoration/nature/rock_single_C", [("decoration/props/sack", 6.0, 3.0, 1.6, 0), ("decoration/props/crate_long_A", 2.9, 6.1, 1.3, 20), ("decoration/props/flag_yellow", 6.1, 6.5, 1.4, 0)])),
}

# The map of the island: every tile takes the colors of the nearest region. The spots are REGION_STOPS in src/path.ts.
WORLD = {"town-keep": (4.5, 4.7), "harbor": (3.2, 8.2), "marketplace": (6.3, 7.6), "clock-tower": (8.4, 5), "shipyard": (8.2, 1.6), "volcano": (5, 0.9), "treasury": (1.2, 3)}
WORLD_SCENERY = [
    ("decoration/nature/mountain_A_grass_trees", 0.2, 0.2, 0.8, 0),
    ("decoration/nature/mountain_B", 2.6, 0.2, 0.7, 0),
    ("decoration/nature/trees_A_medium", 0.0, 5.0, 0.7, 0),
    ("decoration/nature/hills_A_trees", 2.0, 5.6, 0.62, 0),
    ("decoration/nature/trees_A_large", 0.6, 7.0, 0.62, 0),
    ("decoration/nature/trees_B_small", 0.8, 9.0, 0.7, 0),
    ("decoration/nature/trees_A_small", 8.6, 8.7, 0.8, 0),
    ("decoration/nature/trees_B_medium", 4.8, 9.0, 0.62, 0),
    ("decoration/nature/trees_B_cut", 7.0, 0.1, 0.7, 0),
    ("decoration/nature/rock_single_A", 3.6, 2.4, 1.2, 0),
    ("decoration/nature/rock_single_D", 6.6, 2.2, 1.2, 0),
    ("decoration/nature/trees_B_small", 6.6, 4.3, 0.7, 0),
    ("decoration/nature/trees_A_small", 3.0, 3.6, 0.62, 0),
    ("buildings/yellow/building_home_A_yellow", 8.0, 7.2, 0.55, 0),
    ("buildings/yellow/building_windmill_yellow", 7.6, 8.4, 0.55, 0),
    ("decoration/props/resource_lumber", 9.0, 2.9, 0.8, 0),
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
    # Keeps the graphics card ready between the many small images.
    scene.render.use_persistent_data = True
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

    for name in [*THEMES, "world"]:
        if not PARTS or name in PARTS:
            render_board(name)
    if not PARTS or "sprites" in PARTS:
        render_sprites()
    if not PARTS or "life" in PARTS:
        render_life()
    if not PARTS or "icon" in PARTS:
        render_icon()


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


def ship(x=0, y=0, scale=0.8):
    """A small trading ship: a hull that narrows at both ends, a mast and a sail."""
    wood, dark, cloth, stripe = material("hull", 0x9A6238), material("keel", 0x6B4226), material("sail", 0xF4ECD8), material("stripe", 0x3E78B2)
    outline = [(-0.62, 0), (-0.5, 0.2), (0.25, 0.24), (0.7, 0), (0.25, -0.24), (-0.5, -0.2)]
    low, high = [(px * 0.78, py * 0.6, 0.02) for px, py in outline], [(px, py, 0.3) for px, py in outline]
    sides = [(i, (i + 1) % 6, 6 + (i + 1) % 6, 6 + i) for i in range(6)]
    made = [
        mesh("hull", low + high, [(5, 4, 3, 2, 1, 0), *sides], [dark]),
        mesh("deck", [(px * 0.93, py * 0.9, 0.26) for px, py in outline], [(5, 4, 3, 2, 1, 0)], [wood]),
        block((-0.02, -0.02, 0.2), (0.03, 0.03, 1.25), wood, 0.005),
        block((0.0, -0.36, 0.52), (0.05, 0.36, 1.12), cloth, 0.02),
        block((-0.005, -0.365, 0.74), (0.055, 0.365, 0.9), stripe, 0.02),
    ]
    for item in made:
        item.matrix_world = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(math.radians(20), 4, "Z") @ Matrix.Scale(scale, 4)
    return made


def pier(x=0, y=0, scale=0.85):
    """A wooden pier with posts, and the goods that wait on it."""
    plank, post = material("plank", 0xB98A58), material("post", 0x7A5232)
    made = [block((-0.5, -0.42 + i * 0.17, 0.14), (0.5, -0.27 + i * 0.17, 0.2), plank, 0.01) for i in range(5)]
    made += [block((px - 0.05, py - 0.05, 0), (px + 0.05, py + 0.05, 0.42), post, 0.01) for px in (-0.48, 0.48) for py in (-0.4, 0.4)]
    for item in made:
        item.matrix_world = Matrix.Translation((x, y, 0)) @ Matrix.Scale(scale, 4)
    goods = place("decoration/props/crate_A_big", x - 0.12, y + 0.1, 1.2) + place("decoration/props/barrel", x + 0.2, y - 0.08, 1.2)
    for item in goods:
        if item.parent is None:
            item.matrix_world = Matrix.Translation((0, 0, 0.17)) @ item.matrix_world
    return made + goods


def volcano(x=0, y=0, scale=0.8):
    """A cone of dark rock with a glowing crater and streams of lava."""
    chance = random.Random(2)
    count, rings = 12, ((0.72, 0), (0.52, 0.34), (0.34, 0.7), (0.23, 0.95))
    points = []
    for radius, height in rings:
        for i in range(count):
            turn, reach = 2 * math.pi * i / count, radius * chance.uniform(0.9, 1.1)
            points.append((math.cos(turn) * reach, math.sin(turn) * reach, height * chance.uniform(0.95, 1.03)))
    faces, paints = [], []
    for ring in range(len(rings) - 1):
        for i in range(count):
            faces.append((ring * count + i, ring * count + (i + 1) % count, (ring + 1) * count + (i + 1) % count, (ring + 1) * count + i))
            # The camera looks from the lower right and front, so the streams run down that side.
            paints.append(1 if (i in (10, 7) and ring > 0) or i == 11 and ring == 2 else 0)
    crater = len(points)
    points.append((0, 0, 0.84))
    top = (len(rings) - 1) * count
    faces += [(top + i, top + (i + 1) % count, crater) for i in range(count)]
    paints += [1] * count
    made = mesh("volcano", points, faces, [material("basalt", 0x5D4F52), material("lava", 0xFF6A24, 0.6, 1.2)], paints)
    made.matrix_world = Matrix.Translation((x, y, 0)) @ Matrix.Scale(scale, 4)
    return [made]


OWN_MODELS = {"ship": ship, "pier": pier, "volcano": volcano}


def render_board(theme):
    """The ground with its scenery. Column runs along x and row along -y, so tile (0, 0) is at the back."""
    chance = random.Random(4)
    edge = GRID - 0.5
    turf, earth, checker, tuft, scenery = THEMES["marketplace" if theme == "world" else theme]
    if theme == "world":
        scenery = WORLD_SCENERY
    made = [
        block((-0.5, -edge, -0.2), (edge, 0.5, 0), material("turf", turf), 0.07),
        block((-0.46, -edge + 0.04, -0.62), (edge - 0.04, 0.46, -0.12), material("earth", earth), 0.05),
        block((-0.4, -edge + 0.1, -0.95), (edge - 0.1, 0.4, -0.55), material("stone", 0x7C838F), 0.05),
    ]
    # A quiet checker of slightly different shades shows the tiles.
    grounds = list(THEMES) if theme == "world" else [theme]
    greens = [material(f"{ground}{i}", color) for ground in grounds for i, color in enumerate(THEMES[ground][2])]
    points, faces, paints = [], [], []
    for row in range(GRID):
        for col in range(GRID):
            first = len(points)
            corners = [(col - 0.5, row + 0.5), (col + 0.5, row + 0.5), (col + 0.5, row - 0.5), (col - 0.5, row - 0.5)]
            # The outer tiles stop just before the rounded edge of the turf.
            points += [(min(max(x, -0.43), edge - 0.07), -min(max(y, -0.43), edge - 0.07), 0.004) for x, y in corners]
            faces.append((first, first + 1, first + 2, first + 3))
            nearest = min(range(len(grounds)), key=lambda i: math.dist((col, row), WORLD[grounds[i]]))
            paints.append(nearest * 4 + (row + col) % 2 * 2 + chance.randrange(2))
    made.append(mesh("grass", points, faces, greens, paints))

    # Tufts and flowers.
    tufts, tuft_faces, tuft_paints = [], [], []
    for _ in range(420):
        x, y, size = chance.uniform(-0.4, 9.4), -chance.uniform(-0.4, 9.4), chance.uniform(0.025, 0.05)
        first, flower = len(tufts), chance.random() < 0.14
        tufts += [(x - size, y, 0), (x + size, y, 0), (x, y + size, 0), (x, y, size * (1.6 if flower else 2.6))]
        tuft_faces += [(first, first + 1, first + 3), (first + 1, first + 2, first + 3), (first + 2, first, first + 3)]
        tuft_paints += [chance.choice((1, 2)) if flower else 0] * 3
    made.append(mesh("tufts", tufts, tuft_faces, [material("tuft", tuft), material("daisy", 0xFFF6DC), material("poppy", 0xF2B84B)], tuft_paints))

    for name, col, row, scale, turn in scenery:
        made += place(name, col, -row, scale, turn)
    path = os.path.join(TEMP, "board.png")
    # Tile (0, 0) is 160 world units from the top, which leaves room for the mountains behind it.
    shoot(path, 1320, 900, (660, 160), 2)
    save(read(path), os.path.join(OUT, f"{theme}-board.webp"), 88)
    remove(made)


def render_sprites():
    shots = {}
    bpy.ops.mesh.primitive_plane_add(size=6)
    ground = bpy.context.object
    ground.is_shadow_catcher = True
    for name, parts in SPRITES.items():
        ground.hide_render = name == "cloud"
        made = OWN_MODELS[parts]() if isinstance(parts, str) else [item for part in parts for item in place(*part)]
        path = os.path.join(TEMP, name + ".png")
        shoot(path, 300, 300, (150, 215), 2.5)
        shots[name] = (read(path), 2.5, (150, 215))
        remove(made)
    remove([ground])

    pack(shots, "sprites")


# --- Wagons, goods, people and animals ---

# The way a model faces: it is made facing along x, which is down to the right on the screen.
HEADINGS = {"se": 0, "sw": -90, "nw": 180, "ne": 90}
WOOD, LIGHT_WOOD, IRON, DARK = 0xA85E33, 0xE0A054, 0x8593A3, 0x4A3A33


def tube(start, end, r0, r1, paint, sides=8):
    """A round bar between two points, thinner at one end when r1 is smaller. With r1 = 0 it is a cone."""
    start, end = Vector(start), Vector(end)
    turn = (end - start).to_track_quat("Z", "Y").to_matrix()
    ring = [(math.cos(2 * math.pi * i / sides), math.sin(2 * math.pi * i / sides)) for i in range(sides)]
    points = [start + turn @ Vector((x * r0, y * r0, 0)) for x, y in ring] + [end + turn @ Vector((x * r1, y * r1, 0)) for x, y in ring]
    faces = [(i, (i + 1) % sides, sides + (i + 1) % sides, sides + i) for i in range(sides)]
    return mesh("tube", points, [*faces, tuple(range(sides))[::-1], tuple(range(sides, 2 * sides))], [paint])


def ball(center, size, paint, detail=2, smooth=True):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=detail, radius=1)
    made = bpy.context.object
    made.data.materials.append(paint)
    if smooth:
        made.data.polygons.foreach_set("use_smooth", [True] * len(made.data.polygons))
    size = size if isinstance(size, tuple) else (size,) * 3
    made.matrix_world = Matrix.Translation(center) @ Matrix.Diagonal((*size, 1))
    return made


def move(items, by):
    bpy.context.view_layer.update()
    for item in items:
        item.matrix_world = by @ item.matrix_world
    return items


def turned(items, degrees, at=(0, 0, 0), axis="Z"):
    return move(items, Matrix.Translation(at) @ Matrix.Rotation(math.radians(degrees), 4, axis) @ Matrix.Translation(-Vector(at)))


def wagon():
    """A small ore wagon with sloping sides, a thick rim and iron wheels."""
    wood, light, iron, dark = material("wall", WOOD), material("beam", LIGHT_WOOD), material("iron", IRON, 0.5), material("dark", DARK)
    low, high = [(-0.13, -0.085), (0.13, -0.085), (0.13, 0.085), (-0.13, 0.085)], [(-0.165, -0.115), (0.165, -0.115), (0.165, 0.115), (-0.165, 0.115)]
    points = [(x, y, 0.08) for x, y in low] + [(x, y, 0.2) for x, y in high]
    made = [mesh("box", points, [(3, 2, 1, 0), *[(i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i) for i in range(4)]], [wood])]
    made.append(block((-0.14, -0.09, 0.15), (0.14, 0.09, 0.16), dark, 0.002))
    for (x0, y0), (x1, y1) in zip(low, high):
        made.append(tube((x0, y0, 0.07), (x1 * 1.02, y1 * 1.02, 0.235), 0.022, 0.026, light, 4))
    for y in (-0.118, 0.118):
        made.append(block((-0.175, y - 0.014, 0.185), (0.175, y + 0.014, 0.218), light, 0.006))
        made.append(block((-0.185, y * 0.8 - 0.014, 0.055), (0.185, y * 0.8 + 0.014, 0.085), light, 0.006))
        for x in (-0.105, 0.105):
            side = 1 if y > 0 else -1
            made.append(tube((x, side * 0.108, 0.06), (x, side * 0.14, 0.06), 0.06, 0.06, iron, 14))
            made.append(tube((x, side * 0.138, 0.06), (x, side * 0.145, 0.06), 0.036, 0.036, dark, 12))
            made.append(tube((x, side * 0.14, 0.06), (x, side * 0.158, 0.06), 0.017, 0.013, iron, 8))
    for x in (-0.168, 0.168):
        made.append(block((x - 0.014, -0.125, 0.185), (x + 0.014, 0.125, 0.218), light, 0.006))
    made.append(tube((0.17, 0, 0.075), (0.27, 0, 0.09), 0.011, 0.011, iron, 6))
    return made


def ore():
    chance, paint = random.Random(3), material("ore", 0x2FA8F0, 0.25, 0.25)
    pale = material("ore light", 0x8FE3FF, 0.25, 0.35)
    made = []
    for x, y, tall in ((-0.09, 0.04, 0.1), (0.0, 0.05, 0.14), (0.09, 0.03, 0.11), (-0.1, -0.05, 0.09), (-0.03, -0.03, 0.17), (0.05, -0.05, 0.13), (0.11, -0.05, 0.08), (0.05, 0.0, 0.1)):
        lean = Vector((x * 0.35 + chance.uniform(-0.02, 0.02), y * 0.35 + chance.uniform(-0.02, 0.02), tall))
        foot, wide, color = Vector((x, y, 0)), chance.uniform(0.028, 0.038), chance.choice((paint, paint, pale))
        made += [tube(foot, foot + lean * 0.7, wide, wide, color, 6), tube(foot + lean * 0.7, foot + lean, wide, 0.003, color, 6)]
    return made


def gold():
    paint, bright = material("gold", 0xF5B921, 0.3, 0.1), material("coin", 0xFFD95A, 0.3, 0.15)
    made = [ball((0, 0, 0), (0.14, 0.095, 0.075), paint)]
    for x, y, z, turn in ((-0.05, -0.03, 0.06, 20), (0.045, 0.01, 0.065, -25), (-0.005, 0.0, 0.1, 70)):
        made += turned([block((x - 0.05, y - 0.024, z), (x + 0.05, y + 0.024, z + 0.036), bright, 0.008)], turn, (x, y, z))
    chance = random.Random(5)
    for _ in range(16):
        angle, reach = chance.uniform(0, 6.28), chance.uniform(0.6, 1)
        x, y = math.cos(angle) * 0.13 * reach, math.sin(angle) * 0.088 * reach
        z = 0.075 * math.sqrt(max(0, 1 - reach**2)) + 0.004
        made.append(tube((x, y, z), (x + chance.uniform(-0.006, 0.006), y, z + 0.011), 0.021, 0.021, bright, 10))
    return made


def stone():
    paints = [material("stone a", 0x9AA0A6), material("stone b", 0x868D95), material("stone c", 0xAEB3B7)]
    spots = ((-0.085, 0.035, 0.03, 0.062), (0.02, 0.05, 0.035, 0.06), (0.105, 0.03, 0.025, 0.05), (-0.09, -0.045, 0.025, 0.052), (0.0, -0.04, 0.05, 0.07), (0.095, -0.045, 0.03, 0.052), (0.02, 0.01, 0.1, 0.055))
    return [ball((x, y, z), (r, r * 0.9, r * 0.95), paints[i % 3], 1, False) for i, (x, y, z, r) in enumerate(spots)]


def lumber():
    bark, cut = material("bark", 0x8A5530), material("cut", 0xF0C98A)
    made = []
    for y, z in ((-0.07, 0.03), (0, 0.03), (0.07, 0.03), (-0.035, 0.09), (0.035, 0.09), (0, 0.15)):
        made += [tube((-0.15, y, z), (0.15, y, z), 0.034, 0.034, bark, 10), tube((-0.154, y, z), (0.154, y, z), 0.026, 0.026, cut, 10)]
    return made


def crates():
    plank, edge = material("crate", 0xC98F4E), material("crate edge", 0x8A5A30)
    made = []
    for x, y, z, r in ((-0.075, 0.0, 0, 0.062), (0.07, 0.01, 0, 0.066), (-0.005, 0.0, 0.125, 0.054)):
        made.append(block((x - r, y - r, z), (x + r, y + r, z + 2 * r), plank, 0.004))
        for low in (z, z + 2 * r - 0.022):
            made.append(block((x - r - 0.005, y - r - 0.005, low), (x + r + 0.005, y + r + 0.005, low + 0.022), edge, 0.003))
    return made


def sacks():
    cloth, tie, grain = material("sack", 0xDCC190), material("tie", 0x9A6A3A), material("grain", 0xF2C044)
    made = []
    for x, y, z in ((-0.085, 0.02, 0.05), (0.085, 0.025, 0.05), (0.0, -0.035, 0.06), (0.0, 0.05, 0.1)):
        made += [ball((x, y, z), (0.062, 0.052, 0.062), cloth), tube((x, y, z + 0.05), (x, y, z + 0.075), 0.02, 0.016, tie, 8), tube((x, y, z + 0.072), (x, y, z + 0.1), 0.014, 0.034, cloth, 8)]
    return made


def barrels():
    stave, hoop, lid = material("stave", 0xA9693A), material("hoop", IRON, 0.5), material("lid", 0xD19A5E)
    made = []
    for x, y in ((-0.08, 0.0), (0.075, 0.03), (0.055, -0.055)):
        made += [tube((x, y, 0), (x, y, 0.08), 0.045, 0.058, stave, 12), tube((x, y, 0.08), (x, y, 0.16), 0.058, 0.045, stave, 12), tube((x, y, 0.155), (x, y, 0.164), 0.038, 0.038, lid, 12)]
        made += [tube((x, y, z), (x, y, z + 0.014), r, r, hoop, 12) for z, r in ((0.03, 0.055), (0.115, 0.055))]
    return made


def scrolls():
    paper, end, seal = material("paper", 0xFFF3D2), material("paper end", 0xD9BF8A), material("ribbon", 0xC8392F)
    made = []
    for y, z, turn in ((-0.06, 0.03, 4), (0.0, 0.03, -5), (0.06, 0.03, 3), (-0.03, 0.082, -7), (0.03, 0.082, 8), (0.0, 0.133, 3)):
        roll = [tube((-0.13, y, z), (0.13, y, z), 0.029, 0.029, paper, 10), tube((-0.134, y, z), (0.134, y, z), 0.017, 0.017, end, 8), tube((-0.018, y, z), (0.018, y, z), 0.031, 0.031, seal, 10)]
        made += turned(roll, turn, (0, y, z))
    return made


GOODS = {"ore": ore, "gold": gold, "stone": stone, "lumber": lumber, "crates": crates, "sacks": sacks, "barrels": barrels, "scrolls": scrolls}


def legs(spots, top, swing, radius, paint, foot):
    """Legs that swing from their upper end. Legs across from each other move together, as in a trot."""
    made = []
    for i, (x, y) in enumerate(spots):
        reach = swing * (1 if i in (0, 3) else -1)
        made += [tube((x, y, top), (x + reach * 0.75, y, 0.03), radius, radius * 0.7, paint, 6), tube((x + reach * 0.75, y, 0.032), (x + reach * 0.8, y, 0), radius * 0.85, radius, foot, 6)]
    return made


def horse(swing):
    coat, mane, strap = material("coat", 0x9C5E34), material("mane", 0x45291B), material("strap", 0xC8392F)
    nose = material("nose", 0xE8CFAE)
    made = [ball((0, 0, 0.175), (0.125, 0.058, 0.062), coat), ball((-0.075, 0, 0.185), (0.06, 0.057, 0.06), coat), ball((0.07, 0, 0.185), (0.06, 0.055, 0.065), coat)]
    made += [tube((0.08, 0, 0.195), (0.14, 0, 0.275), 0.052, 0.036, coat), ball((0.17, 0, 0.272), (0.058, 0.032, 0.036), coat), ball((0.213, 0, 0.256), (0.028, 0.027, 0.027), nose)]
    made += [tube((0.135, y, 0.295), (0.133, y * 1.2, 0.335), 0.012, 0.002, coat, 5) for y in (-0.015, 0.015)]
    made += [tube((0.045, 0, 0.235), (0.128, 0, 0.318), 0.02, 0.018, mane, 5), tube((-0.125, 0, 0.21), (-0.165, 0, 0.09), 0.018, 0.012, mane, 6)]
    made += [tube((0.06, 0, 0.18), (0.09, 0, 0.195), 0.071, 0.066, strap, 12)]
    made += [tube((-0.18, y, 0.13), (0.08, y, 0.17), 0.007, 0.007, material("trace", DARK), 5) for y in (-0.066, 0.066)]
    return made + legs(((0.08, -0.035), (0.08, 0.035), (-0.085, -0.035), (-0.085, 0.035)), 0.15, swing, 0.02, coat, mane)


def cow(swing, grazing=False):
    white, patch, pink, horn = material("hide", 0xF6EFE2), material("patch", 0x7A4A2E), material("muzzle", 0xE9A79A), material("horn", 0xE6D3A6)
    made = [block((-0.12, -0.056, 0.1), (0.1, 0.056, 0.215), white, 0.04), ball((-0.05, -0.04, 0.18), (0.055, 0.022, 0.035), patch), ball((0.045, 0.042, 0.175), (0.045, 0.02, 0.036), patch), ball((-0.06, 0.02, 0.205), (0.05, 0.035, 0.015), patch)]
    head = [block((0.1, -0.034, 0.17), (0.185, 0.034, 0.24), patch, 0.018), block((0.17, -0.028, 0.168), (0.205, 0.028, 0.205), pink, 0.012)]
    head += [tube((0.125, y, 0.235), (0.13, y * 1.7, 0.275), 0.01, 0.002, horn, 6) for y in (-0.028, 0.028)]
    head += [ball((0.112, y, 0.222), (0.012, 0.024, 0.01), white) for y in (-0.05, 0.05)]
    if grazing:
        turned(head, 62, (0.09, 0, 0.2), "Y")
        head.append(tube((0.07, 0, 0.17), (0.125, 0, 0.12), 0.04, 0.03, white, 8))
    made += [tube((-0.118, 0, 0.2), (-0.14, 0, 0.09), 0.008, 0.012, patch, 5)]
    return made + head + legs(((0.065, -0.035), (0.065, 0.035), (-0.085, -0.035), (-0.085, 0.035)), 0.11, swing, 0.018, white, material("hoof", DARK))


def sheep(grazing):
    wool, face = material("wool", 0xFFFAEC), material("face", 0x4F4036)
    made = [ball((x, y, z), r, wool, 2) for x, y, z, r in ((0, 0, 0.11, 0.062), (-0.05, 0.015, 0.11, 0.05), (0.045, 0.015, 0.112, 0.048), (-0.02, -0.03, 0.115, 0.05), (0.03, -0.025, 0.105, 0.046), (0.0, 0.02, 0.135, 0.045))]
    z = 0.06 if grazing else 0.145
    made += [ball((0.1, 0, z), (0.034, 0.024, 0.028), face), ball((0.082, 0, z + 0.022), (0.022, 0.026, 0.018), wool)]
    return made + legs(((0.04, -0.028), (0.04, 0.028), (-0.045, -0.028), (-0.045, 0.028)), 0.08, 0, 0.011, face, face)


def person(kind, swing=0.0, work=None):
    """A peasant. `work` from 0 to 1 is how far the tool has come: a scythe for the farmer, and a hoe for the maid."""
    maid = kind == "maid"
    skin, boots = material("skin", 0xF0BE94), material("boots", 0x5A3B28)
    cloth, trim = material("cloth", 0x3F7FB5 if maid else 0xC9552F), material("trim", 0xFFF3DC if maid else 0x6B4226)
    made = []
    for side in (-1, 1):
        reach = swing * side
        made += [tube((0, side * 0.024, 0.11), (reach * 0.7, side * 0.024, 0.02), 0.019, 0.016, boots, 7), ball((reach * 0.7 + 0.012, side * 0.024, 0.014), (0.028, 0.017, 0.014), boots)]
    made += [tube((0, 0, 0.055 if maid else 0.095), (0, 0, 0.21), 0.066 if maid else 0.052, 0.036, cloth, 10), tube((0, 0, 0.135), (0, 0, 0.15), 0.052, 0.05, trim, 10)]
    if maid:
        made.append(block((0.035, -0.026, 0.07), (0.062, 0.026, 0.14), trim, 0.006))
    made.append(ball((0.004, 0, 0.255), 0.045, skin))
    if maid:
        made += [ball((-0.009, 0, 0.266), (0.047, 0.049, 0.046), trim), tube((-0.04, 0, 0.245), (-0.065, 0, 0.2), 0.022, 0.006, trim, 6)]
    else:
        straw = material("straw", 0xF0CB68)
        made += [tube((0, 0, 0.275), (0, 0, 0.287), 0.082, 0.076, straw, 14), tube((0, 0, 0.285), (0, 0, 0.325), 0.046, 0.034, straw, 12), tube((0, 0, 0.286), (0, 0, 0.296), 0.048, 0.047, material("band", 0xA33A2A), 12)]
    if work is None:
        for side in (-1, 1):
            hand = (-swing * side * 0.8 + 0.012, side * 0.066, 0.13)
            made += [tube((0, side * 0.04, 0.2), hand, 0.017, 0.013, cloth, 6), ball(hand, 0.015, skin)]
        if maid:
            basket = material("basket", 0xB98247)
            made += [tube((0.03, 0.09, 0.085), (0.03, 0.09, 0.125), 0.03, 0.042, basket, 10), ball((0.03, 0.09, 0.126), (0.034, 0.034, 0.018), material("apples", 0xD9412E))]
        else:
            made.append(tube((swing * 0.8 + 0.02, -0.07, 0.0), (swing * 0.8 + 0.012, -0.066, 0.3), 0.007, 0.007, material("stick", 0x7A5232), 6))
        return made
    grip, blade = material("handle", 0x9A6B3C), material("blade", 0xC9D3DC, 0.35)
    hands = [(0.075, -0.02, 0.16), (0.055, 0.03, 0.185)]
    made += [part for side, hand in zip((-1, 1), hands) for part in (tube((0, side * 0.04, 0.2), hand, 0.017, 0.013, cloth, 6), ball(hand, 0.015, skin))]
    if maid:
        tool = [tube((0.0, 0.03, 0.2), (0.21, -0.02, 0.15), 0.008, 0.008, grip, 6), block((0.195, -0.045, 0.09), (0.213, 0.005, 0.155), blade, 0.004)]
        turned(tool, -55 + 95 * work, (0.06, 0, 0.18), "Y")
        return made + tool
    tool = [tube((0.03, 0.05, 0.22), (0.17, -0.03, 0.03), 0.008, 0.008, grip, 6)]
    curve = [(0.17, -0.03), (0.2, 0.02), (0.205, 0.075), (0.185, 0.125)]
    tool += [tube((*a, 0.03), (*b, 0.03), 0.013 - i * 0.003, 0.01 - i * 0.003, blade, 4) for i, (a, b) in enumerate(zip(curve, curve[1:]))]
    return turned([*made, *tool], -38 + 76 * work)


def field():
    """A patch of wheat, half of it cut, with sheaves on the stubble."""
    chance = random.Random(8)
    soil, stalks, straw, tie = material("soil", 0xB98A4A), [material(f"wheat{i}", color) for i, color in enumerate((0xF2C044, 0xE8AE33, 0xF8D162))], material("stubble", 0xDDB65C), material("sheaf tie", 0xA33A2A)
    made = [block((-0.5, -0.4, -0.02), (0.5, 0.4, 0.012), soil, 0.02)]
    for row in range(9):
        for col in range(15):
            x, y = -0.45 + col * 0.0643 + chance.uniform(-0.012, 0.012), 0.36 - row * 0.09 + chance.uniform(-0.01, 0.01)
            if row < 5:
                tall = chance.uniform(0.13, 0.17)
                paint = chance.choice(stalks)
                made += [tube((x, y, 0), (x + chance.uniform(-0.015, 0.015), y, tall * 0.7), 0.008, 0.008, straw, 4), tube((x, y, tall * 0.6), (x + 0.008, y, tall), 0.024, 0.007, paint, 5)]
            else:
                made.append(tube((x, y, 0), (x, y, 0.035), 0.008, 0.006, straw, 4))
    for x, y in ((-0.28, -0.2), (0.12, -0.27)):
        made += [tube((x, y, 0), (x, y, 0.08), 0.05, 0.026, stalks[1], 9), tube((x, y, 0.075), (x, y, 0.09), 0.03, 0.03, tie, 9), tube((x, y, 0.085), (x, y, 0.16), 0.026, 0.06, stalks[0], 9)]
    return made


def arrow():
    """The golden arrow over the next level. It points down and faces the camera."""
    outline = [(0, -1), (0.85, 0), (0.36, 0), (0.36, 0.85), (-0.36, 0.85), (-0.36, 0), (-0.85, 0)]
    size, count, turn = 0.2, len(outline), CAMERA.to_matrix()
    points = [turn @ (Vector((x, y, z)) * size) for z in (-0.18, 0.18) for x, y in outline]
    faces = [tuple(range(count))[::-1], tuple(range(count, 2 * count)), *[(i, (i + 1) % count, count + (i + 1) % count, count + i) for i in range(count)]]
    made = mesh("arrow", points, faces, [material("arrow", 0xFFC93C, 0.35, 0.25)])
    change = made.modifiers.new("bevel", "BEVEL")
    change.width, change.segments = 0.016, 3
    return [made]


def render_life():
    """The wagon, its goods, the horse, the people and the animals, in every direction and step that the board needs."""
    shots = {}
    bpy.ops.mesh.primitive_plane_add(size=6)
    ground = bpy.context.object
    ground.is_shadow_catcher = True
    path = os.path.join(TEMP, "life.png")

    def take(name, made, shadow=True, size=(80, 80), anchor=(40, 52), density=3.6):
        ground.hide_render = not shadow
        shoot(path, *size, anchor, density)
        shots[name] = (read(path), density, anchor)
        remove(made)

    for heading, turn in HEADINGS.items():
        take(f"wagon_{heading}", turned(wagon(), turn))
        for name, goods in GOODS.items():
            # The wagon cuts its shape out of the goods, so they can be laid over it.
            holder = turned(wagon(), turn)
            for item in holder:
                item.is_holdout = True
            take(f"{name}_{heading}", turned(move(goods(), Matrix.Translation((0, 0, 0.165)) @ Matrix.Diagonal((0.88, 0.8, 0.95, 1))), turn) + holder, False)
        for step, swing in enumerate((0, 0.055, 0, -0.055)):
            if step != 2:
                take(f"horse_{heading}_{step}", turned(horse(swing), turn))
                take(f"cow_{heading}_{step}", turned(cow(swing * 0.6), turn))
                for kind in ("farmer", "maid"):
                    take(f"{kind}_{heading}_{step}", turned(person(kind, swing), turn))
        take(f"cow_{heading}_graze", turned(cow(0, True), turn))
    for name, goods in GOODS.items():
        take(name, goods(), False)
    for heading in ("se", "sw"):
        for step in range(2):
            take(f"sheep_{heading}_{step}", turned(sheep(step == 1), HEADINGS[heading]))
        for step in range(3):
            for kind in ("farmer", "maid"):
                take(f"{kind}_{heading}_work_{step}", turned(person(kind, 0, step / 2), HEADINGS[heading]))
    take("field", field(), True, (150, 110), (75, 60), 3)
    take("arrow", arrow(), False)
    remove([ground])
    pack(shots, "life")


def render_icon():
    """The castle of the browser tab: thick shapes, because it is only 16 to 32 pixels large there."""
    sand, door, flag, pole = material("sand", 0xF0C98F), material("door", 0x8A5A35), material("flag", 0xFF8A1F), material("pole", 0x7A4A2C)
    made = []

    def tower(x, y, half, tall, merlon):
        made.append(block((x - half, y - half, 0), (x + half, y + half, tall), sand, 0.05))
        wide = half + 0.07
        made.append(block((x - wide, y - wide, tall - 0.05), (x + wide, y + wide, tall + 0.13), sand, 0.05))
        for px in (-1, 1):
            for py in (-1, 1):
                at = (x + px * (wide - merlon), y + py * (wide - merlon))
                made.append(block((at[0] - merlon, at[1] - merlon, tall + 0.05), (at[0] + merlon, at[1] + merlon, tall + 0.34), sand, 0.04))

    tower(0, 0, 0.42, 1.0, 0.16)
    tower(0.18, 0.72, 0.27, 0.5, 0.12)
    tower(-0.02, -0.72, 0.27, 0.5, 0.12)
    made.append(block((0.4, -0.15, 0), (0.45, 0.15, 0.36), door, 0.01))
    made.append(tube((0.4, 0, 0.36), (0.45, 0, 0.36), 0.15, 0.15, door, 20))
    made.append(tube((0.4, 0, 0.76), (0.45, 0, 0.76), 0.075, 0.075, door, 16))
    made.append(tube((0, 0, 1.0), (0, 0, 2.0), 0.05, 0.05, pole, 12))
    turn = CAMERA.to_matrix()
    cloth = mesh("flag", [Vector((0, 0, 1.97)) + turn @ Vector(point) for point in ((0.03, 0, 0), (0.75, -0.04, 0), (0.58, -0.22, 0), (0.75, -0.42, 0), (0.03, -0.4, 0))], [(4, 3, 2, 1, 0)], [flag])
    made.append(cloth)
    path = os.path.join(os.path.dirname(os.path.dirname(OUT)), "public", "castle.png")
    shoot(path, 220, 220, (110, 160), 128 / 220)
    remove(made)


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
    return {"w": width, "h": height}


def pack(shots, sheet_name):
    """Puts the images on one sheet, <sheet_name>.webp, without their empty borders, in the format Phaser reads."""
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
    size = save(sheet, os.path.join(OUT, f"{sheet_name}.webp"), 92)
    with open(os.path.join(OUT, f"{sheet_name}.json"), "w") as file:
        json.dump({"frames": frames, "meta": {"scale": "1", "size": size}}, file, indent=1)
        file.write("\n")


main()
