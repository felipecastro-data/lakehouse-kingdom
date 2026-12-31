# Credits

| Asset | Source | License |
|---|---|---|
| Buildings, trees, hills, rocks and clouds in `src/assets/` | Rendered from the [KayKit Medieval Hexagon Pack 1.0](https://github.com/KayKit-Game-Assets/KayKit-Medieval-Hexagon-Pack-1.0) (commit `84fa4e9`) by [Kay Lousberg](https://www.kaylousberg.com) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Ground, ship, pier and volcano, and everything in `src/assets/life.webp`: wagons and their loads, horses, cattle, sheep, people, wheat field and arrow. Also the castle icon, `public/castle.png` | Made for this game in [`art/render.py`](art/render.py) | [MIT](LICENSE), like the code |
| Voice, music and sounds of the tutorial video, `public/tutorial.mp4` | Made for this game with [ElevenLabs](https://elevenlabs.io) (voice: "Quentin - Narrator and Educator"; music: ElevenLabs Music). The pictures are a recording of the game | [ElevenLabs terms](https://elevenlabs.io/terms-of-use) and [music terms](https://elevenlabs.io/music-terms), paid plan |
| Sounds and music of the game | Made for this game, synthesized in the browser by [`src/sound.ts`](src/sound.ts) and [`src/music.ts`](src/music.ts) | [MIT](LICENSE), like the code |

The 3D models are not in this repository. To render the images again, download the pack and run:

```bash
blender -b -P art/render.py -- "<pack folder>/addons/kaykit_medieval_hexagon_pack/Assets/gltf"
```

The wagons, people, animals and icon do not need the pack:

```bash
blender -b -P art/render.py -- - life icon
```
