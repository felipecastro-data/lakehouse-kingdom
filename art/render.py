"""Renders the art to 2D, always with the same camera angle and light.

    blender -b -P art/render.py -- <pack folder>/Assets/gltf [sprites] [marketplace] [harbor] [world] ...

Without names it renders everything. A name from THEMES renders the board of that region, and "world" the map of the island.
The models are the KayKit Medieval Hexagon Pack (see CREDITS.md). The crystals, the ground, the ship, the pier and the volcano are made here.
Writes src/assets/<region>-board.webp, sprites.webp and sprites.json.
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
    return {"w": width, "h": height}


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
    size = save(sheet, os.path.join(OUT, "sprites.webp"), 92)
    with open(os.path.join(OUT, "sprites.json"), "w") as file:
        json.dump({"frames": frames, "meta": {"scale": "1", "size": size}}, file, indent=1)
        file.write("\n")


main()
