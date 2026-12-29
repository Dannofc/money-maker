# 3D Models (GLB)

Drop optional `.glb` files in this folder. They are loaded by `GLTFLoader` from `/models/<name>.glb`
(see `src/main.ts` → `loadModels()` and `src/town.ts` → `applyModel()`).

**Every model is optional.** If a file is missing (HTTP 404) or fails to load, the procedural fallback
in `src/town.ts` stays visible and the video still renders. Adding a GLB replaces the fallback for that slot.

## Required naming conventions

| File | Slot | Replaces |
| --- | --- | --- |
| `char_r6_rig.glb` | Character (`char_r6_rig`) | Procedural R6-style figure; `Head` node gets the twitch/idle animation |
| `sign_rule_01.glb`, `sign_rule_02.glb`, `sign_rule_03.glb` | Rule signs (`sign_rule_XX`) | Procedural sign board for that rule; matched via `sign_model` in `episode.json` (default `sign_rule_XX`) |
| `cam_anchor_intro.glb` | Intro camera | Built-in `cam_anchor_intro` preset |
| `cam_anchor_01.glb` … `cam_anchor_03.glb` | Rule cameras | Built-in `cam_anchor_01` … `cam_anchor_03` presets (the 4-act format uses `cam_anchor_01` and `cam_anchor_02`; cycles if more rules exist) |
| `cam_anchor_outro.glb` | Outro camera | Built-in `cam_anchor_outro` preset |

File names are case-sensitive and must stay lowercase `snake_case` exactly as above.

## Authoring conventions

- **Units**: meters, **+Y up** (glTF standard), 1 unit = 1 m. Apply transforms/scale in the exporter.
- **Single-file GLB**: embed textures and buffers (no external `.bin` / image files).
- **Character (`char_r6_rig.glb`)**: origin between the feet on the ground (`y = 0`), faces **+Z**, about 1.7 m tall. Root/scene name `char_r6_rig`. A node named `Head` (optional) is animated with slow look-around and occasional twitches; without it the whole model sways slightly. Animations are not played by the app — export a static pose.
- **Rule signs (`sign_rule_XX.glb`)**: origin at ground level between the posts; **front faces +Z**; reference size ≈ 1.7 m wide × 3.3 m tall with the panel centre around `y = 2.26 m`. The anchor is already placed and rotated to face the camera path, so build the model in local space. Bake readable text/contrast into the material (the procedural board renders `title` + `sign_text` from `episode.json`); under heavy fog/moonlight, use emissive or light materials so the sign stays legible. The sign is viewed from about 4–8 m away in a narrow 9:16 frame, so large, high-contrast lettering works best.
- **Camera anchors (`cam_anchor_XX.glb`)**: the GLB root's world transform **is** the camera: position = root position, view direction = local **−Z** (glTF/Blender camera forward). FOV, roll, dolly, tilt, shake and drift are kept from the built-in preset for the same name (e.g. rules: fov 64; intro: fov 66; outro: fov 62; see `cameraPresets` in `src/town.ts`). Compose for a 9:16 frame — horizontal FOV is only ~37–39°, so keep subjects near the view axis. Use an empty or camera object named `cam_anchor_XX` at the desired pose.
- **Lighting**: the scene is a dark foggy night with cold `FogExp2` (density 0.034), low ambient + cold blue moon light, warm sodium lamp pools, ACES tone mapping (exposure 1.12) and a VHS shader pass. Avoid pure black materials; rely on `MeshStandardMaterial` PBR and modest emissive accents.
- **Budget**: keep each file small (ideally < 2–5 MB), textures ≤ 2048 px, low-poly geometry (the whole episode is rendered frame-by-frame on Kaggle). No physics, no huge rigs, no morph targets needed.

## Free GLB sources

Always check the license on the specific asset page before committing it, and record the source +
author + license in your commit message (or a `CREDITS.md`) for CC-BY assets.

- **Kenney** — https://kenney.nl/assets — CC0, low-poly characters/props/kits.
- **Quaternius** — https://quaternius.com — CC0, low-poly characters, nature, urban packs.
- **Poly Pizza** — https://poly.pizza — CC0 and CC-BY models (check each model).
- **Sketchfab** — https://sketchfab.com — filter by downloadable + CC0/CC-BY; re-export as `.glb`.
- **glTF Sample Assets (Khronos)** — https://github.com/KhronosGroup/glTF-Sample-Assets — reference/test models.
- **Ready Player Me** — https://readyplayer.me — rigged avatar creator (export `.glb`; review their license/attribution terms), if a more human character is wanted.

Do not commit ripped or unlicensed game assets.

## Verification

1. `npm run build` (must still compile; no code changes needed to add a model).
2. `public/models/<name>.glb` must be served with a non-HTML content type (Vite dev/preview and the
   notebook's static server both serve `.glb` as `model/gltf-binary`; the loader rejects `text/html`).
3. Smoke-test locally with a single sampled frame only if needed; the full render runs on Kaggle.
