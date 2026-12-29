# AGENTS.md — In This Town pipeline

Instructions for AI coding agents working in this repository. Read this file before changing anything.

## What this repo is

**In This Town** is an analog-horror / weird-rules vertical video series.

- The **laptop is a lightweight authoring machine only**: edit JSON, generate VO/SRT with `edge-tts`, build the Vite bundle, commit/push, and push the Kaggle kernel.
- **All 3D frames are rendered on Kaggle GPUs** via Playwright/Chromium + WebGL (Three.js). The laptop must never run Blender, heavy 3D rendering, or a full-frame local render.

```
src/config/episode.json
        │  python scripts/gen_vo_srt.py  (edge-tts + ffmpeg)
        ▼
output/vo.mp3 + output/rules.srt + output/timing.json   (committed)
        │  git commit + git push origin main
        ▼
kaggle kernels push -p ./kaggle
        │  Kaggle clone → npm ci && npm run build → window.renderFrame() per frame
        ▼
/kaggle/working/output/final.mp4   (1080x1920, 30 FPS, VO + SFX + burn-in subtitles)
```

## Hard rules (never violate)

1. **Video format**: 9:16, **1080x1920 @ 30 FPS**. Frame count is derived from `timing.json` (`total_frames = ceil(total_samples * fps / sample_rate)`).
2. **Laptop never renders 3D**: no Blender, no full-episode local frame rendering, no local GPU workload. Local work is limited to `gen_vo_srt.py`, `npm run build`, short smoke tests, git and Kaggle CLI.
3. **Episode config** lives in `src/config/episode.json` and must contain **exactly 3 weird rules**. Every rule requires:
   - `rule_id` (e.g. `rule_01`)
   - `title` (short, used on the in-world sign)
   - `sign_model` (default `sign_rule_XX`)
   - `vo_line` (spoken narration, English; see rule 4)
   - `subtitle_text` (first line = heading, optional second line = rule text; burned in and rendered on the procedural sign; see rule 4)
   - `camera_preset` (`cam_anchor_01` … `cam_anchor_03`; intro/outro use `cam_anchor_intro` / `cam_anchor_outro`)
   - `sfx_cues` (`name`, `file`, `at` seconds relative to beat start, `volume`)
   Optional `intro` / `outro` follow the same shape. Default VO is `en-US-ChristopherNeural` at rate `-8%` (`voice` / `rate` in `episode.json`; `gen_vo_srt.py` falls back to the same defaults and accepts `--voice` / `--rate` overrides).
4. **Language & setting**: all `vo_line` and `subtitle_text` are written in natural, short, cold, punchy **English** — no Indonesian, no filler, no long exposition. Each subtitle is **at most 1–2 lines** (keep every explicit line ≤ 36 characters so the SRT wrapper at width 36 never adds a third line). The fictional town is always **Hollowbrook**: name it consistently in the intro, rules and outro; never switch to another town name.
5. **Beat duration rule**: every beat lasts exactly **VO duration + 0.4 s padding** (`vo_padding_sec: 0.4`). Do not hand-edit `output/timing.json` or `output/rules.srt`; regenerate them with `python scripts/gen_vo_srt.py`. Beat boundaries are the single source of truth for the Three.js timeline, the SRT cues and the ffmpeg SFX mix (`abs_at`).
6. **Deterministic frame API**: `window.renderFrame(frameIndex, totalFrames)` renders one frame at `t = index / FPS`, updates scene + camera + VHS uniforms from that time only, and returns a PNG data URL of the 1080x1920 canvas. No wall-clock time, no `Math.random()`, no frame-order state in the render path. Identical inputs must produce identical pixels. The headless notebook calls it once per frame with `totalFrames = timing.total_frames`.
7. **GLB naming conventions** (see `public/models/README.md`):
   - `char_r6_rig.glb` — main character (R6-style rig; optional node named `Head`)
   - `sign_rule_01.glb`, `sign_rule_02.glb`, `sign_rule_03.glb` (`sign_rule_XX`, matched via `sign_model`)
   - `cam_anchor_01.glb` … `cam_anchor_03.glb`, `cam_anchor_intro.glb`, `cam_anchor_outro.glb`
8. **Missing assets must never block rendering.** Every GLB has a procedural fallback in `src/town.ts`; missing SFX files are skipped by the notebook; missing GLB files simply log 404s and the fallback stays visible. Do not introduce a hard dependency on an uncommitted asset.
9. **Generated outputs that must stay committed**: `output/vo.mp3`, `output/rules.srt`, `output/timing.json` (the Vite app imports `../output/timing.json` at build time, and the Kaggle notebook uses the committed files if they are newer than `episode.json`).
10. **Never commit**: `node_modules/`, `dist/`, `.cache/`, `output/frames/`, `output/final.mp4`, `output/kaggle/`, `output/*.wav`, logs (see `.gitignore`).
11. **Push order**: GitHub push first, Kaggle push second. The notebook clones `REPO_URL` from GitHub, so the commit with the new `episode.json` + regenerated `output/*` must already be on the remote branch before `kaggle kernels push -p ./kaggle`.
12. **Repo source of truth for Kaggle**: `DEFAULT_REPO_URL` / `REPO_BRANCH` in the `config` cell of `kaggle/render_notebook.ipynb` must match `git remote get-url origin` and the pushed branch (`main`). `kaggle/kernel-metadata.json` uses only standard fields (`enable_gpu: true`, `enable_internet: true`, `is_private: true`, `kernel_type: "notebook"`, `language: "python"`, `code_file: "render_notebook.ipynb"`) — it has no env-var field, so `REPO_URL` lives in the notebook config cell (env `REPO_URL` can still override at runtime).
13. **Kernel identity**: `id` is `jidancuy/in-this-town-render` (Kaggle username from `~/.kaggle/kaggle.json`). Only change it if the Kaggle account changes.

## Repository layout

```
src/config/episode.json     # episode: intro + 3 rules + outro, camera presets, SFX cues
src/main.ts                 # boot, GLB loading, timeline, window.renderFrame, post-processing
src/town.ts                 # procedural foggy town, rule signs, bus, character fallback, GLB injection
src/vhs.ts                  # VHS shader pass: grain, vignette, scanlines, chromatic aberration, glitches
src/types.ts                # shared types + global Window declarations
index.html                  # stage + boot overlay (1080x1920 canvas)
scripts/gen_vo_srt.py       # edge-tts → exact-timeline vo.mp3, rules.srt, timing.json
output/                     # generated & committed: vo.mp3, rules.srt, timing.json
public/models/              # optional GLBs (+ README.md, .gitkeep)
public/audio/sfx/           # optional SFX files (+ README.md, .gitkeep)
kaggle/kernel-metadata.json # kernel id, GPU/internet flags
kaggle/render_notebook.ipynb# install deps, clone repo, build, render frames, mux final.mp4
.opencode/command/buat-video.md  # /buat-video command: new episode → VO → push → Kaggle
```

## Commands

Local (lightweight, run from repo root):

```powershell
python scripts/gen_vo_srt.py     # regenerate output/vo.mp3, output/rules.srt, output/timing.json
npm ci                           # first time only
npm run build                    # tsc --noEmit && vite build (must pass after code/config changes)
npm run dev                      # Vite preview in browser (authoring only; never for full renders)
```

Kaggle (remote GPU render):

```powershell
kaggle kernels push -p ./kaggle
kaggle kernels status jidancuy/in-this-town-render
kaggle kernels logs jidancuy/in-this-town-render
kaggle kernels output jidancuy/in-this-town-render -p ./output/kaggle
```

Notebook behavior (`kaggle/render_notebook.ipynb`):

1. `apt`/pip installs `ffmpeg`, `xvfb`, `fonts-dejavu-core`, `playwright` + Chromium, `edge-tts`; downloads Node 22 if missing.
2. Clones/pulls `REPO_URL` (branch `REPO_BRANCH`) into `/kaggle/working/repo`.
3. Re-runs `scripts/gen_vo_srt.py` if `output/*` is missing or `episode_sha256` in `timing.json` no longer matches `episode.json` (falls back to mtime when the hash field is absent), then `npm ci && npm run build`.
4. Serves `dist/` on localhost; opens Chromium (`?headless=1`) on a dedicated worker thread (Kaggle/IPython cells can run inside a live asyncio loop, which Playwright's sync API rejects) — tries Xvfb + ANGLE/EGL GPU first, falls back to SwiftShader (slow).
5. Renders every frame via `window.renderFrame(i, total_frames)` → `/kaggle/working/frames/frame_XXXXX.png` (resumable, supports `FRAME_LIMIT` for debug).
6. ffmpeg muxes PNG sequence + `output/vo.mp3` + available SFX from `public/audio/sfx/` + burned-in `output/rules.srt` into `/kaggle/working/output/final.mp4`, copies `rules.srt`, `timing.json`, `vo.mp3` next to it, removes frames afterwards.

Local notebook test overrides (env vars read by the config cell): `ITT_REPO_DIR` (use local repo instead of clone), `ITT_WORK`, `FRAME_LIMIT` (render only N frames for a smoke test), `KEEP_FRAMES=1`, `FORCE_REGENERATE_VO=1`, `CHROMIUM_EXECUTABLE_PATH`, `ITT_PORT`.

## Rendering architecture notes

- Three.js (`three@0.188`), Vite + TypeScript. `main.ts` builds a `WebGLRenderer` (`preserveDrawingBuffer: true`, pixel ratio 1, ACES tone mapping, sRGB output) + `EffectComposer`: `RenderPass → OutputPass → VHS ShaderPass`.
- Scene: `FogExp2` night street, moonlight + hemisphere light, lamps (hero lamp triple-flickers during `rule_01`), houses, pine trees, in-world rule signs, the 2:13 AM bus with a waving pale passenger + destination sign, a porch house for `rule_03`, R6 fallback character (head twitch), drifting fog sheets, VHS grain/vignette/scanlines/chromatic aberration and deterministic glitch bursts at beat boundaries.
- `main.ts` imports `episode.json` and `../output/timing.json`; `timing.json` must exist before `npm run build`.
- `window.__SCENE_READY__`, `window.__SCENE_ERROR__`, `window.__TOTAL_FRAMES__`, `window.__FPS__`, `window.__TOTAL_DURATION__` are the handshake with the headless notebook.
- Camera presets are tuned for the narrow 9:16 horizontal FOV (~37–39° at vertical FOV 64–66): keep hero elements within the central ~35°.
- Current episode timing: 5 beats, 69.18 s, 2076 frames @ 30 FPS. Local CPU SwiftShader measured ~2.9–3.1 s/frame, so keep VO lines compact; on a Kaggle GPU with Xvfb/ANGLE it is far faster.

## Adding a new episode (checklist)

1. Rewrite `src/config/episode.json` (3 new rules in natural, short, cold, punchy English set in **Hollowbrook**, subtitles ≤ 1–2 lines; new `episode_id` / `title`; keep `fps: 30`, `1080x1920`, `vo_padding_sec: 0.4`, default voice `en-US-ChristopherNeural` at rate `-8%`).
2. Optionally add SFX files under `public/audio/sfx/` (names listed in its README; missing files are skipped).
3. Run `python scripts/gen_vo_srt.py`; confirm each beat is `vo_duration + 0.4 s` in `output/timing.json`.
4. Run `npm run build`.
5. Commit `episode.json` + regenerated `output/vo.mp3`, `output/rules.srt`, `output/timing.json`; push to `origin main`.
6. Verify `DEFAULT_REPO_URL` in `kaggle/render_notebook.ipynb` still matches `git remote get-url origin`.
7. Run `kaggle kernels push -p ./kaggle`; monitor with `kaggle kernels status`, `kaggle kernels logs`, download with `kaggle kernels output … -p ./output/kaggle`.

The `/buat-video` OpenCode command (`.opencode/command/buat-video.md`) automates steps 1–7 from a short brief.
