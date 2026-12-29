# In This Town — analog horror vertical video pipeline

Weird-rules / analog-horror shorts in 9:16 (**1080×1920 @ 30 FPS**).
Authoring is lightweight and local (OpenCode); **all 3D frames render on Kaggle GPUs** with
Playwright/Chromium + WebGL (Three.js) and are muxed with ffmpeg into `output/final.mp4`.

```
src/config/episode.json
  └─ python scripts/gen_vo_srt.py  → output/vo.mp3 + output/rules.srt + output/timing.json
       └─ git commit + push (GitHub)
            └─ kaggle kernels push -p ./kaggle
                 └─ Kaggle: clone → npm ci && npm run build → window.renderFrame() × N frames
                      → ffmpeg (PNG + VO + SFX + burn-in SRT) → /kaggle/working/output/final.mp4
```

## Quick start

```powershell
# 1) authoring (laptop, lightweight)
python scripts/gen_vo_srt.py      # needs edge-tts + ffmpeg on PATH
npm ci
npm run build                     # tsc --noEmit && vite build

# 2) publish episode + push kernel
git add -A
git commit -m "episode: new rules"
git push origin main
kaggle kernels push -p ./kaggle

# 3) monitor + download
kaggle kernels status jidancuy/in-this-town-render
kaggle kernels logs jidancuy/in-this-town-render
kaggle kernels output jidancuy/in-this-town-render -p ./output/kaggle
```

Or, from OpenCode, run `/buat-video <brief episode>` — it rewrites `episode.json`, regenerates VO/SRT,
commits + pushes, pushes the Kaggle kernel, and prints the monitoring/download commands.

## What is in the box

| Path | Purpose |
| --- | --- |
| `src/config/episode.json` | Episode: 4-act story (hook `intro` → `rule_01` escalation → `rule_02` twist → `outro` cold ending) with `act`, `title`, `vo_line`, 2–4-word `subtitle_text` cues, `sign_text`, `camera_preset`, `sfx_cues` |
| `src/main.ts` | Three.js boot, GLB loading with fallbacks, timeline, VHS post-processing, deterministic `window.renderFrame(frameIndex, totalFrames)` |
| `src/town.ts` | Procedural foggy night town: lamps, houses, rule signs, 2:13 AM bus, porch, character fallback, camera presets, GLB injection |
| `src/vhs.ts` | VHS shader pass (grain, vignette, scanlines, chromatic aberration, glitch bursts) |
| `scripts/gen_vo_srt.py` | edge-tts VO → exact beat timing (`VO + 0.4 s` padding per beat), `output/vo.mp3`, `output/rules.srt`, `output/timing.json` |
| `public/models/` | Optional GLBs (`char_r6_rig.glb`, `sign_rule_01.glb`, `cam_anchor_01.glb`, …); see its README |
| `public/audio/sfx/` | Optional SFX files mixed by the Kaggle notebook; see its README |
| `kaggle/kernel-metadata.json` | Kernel `jidancuy/in-this-town-render` (GPU + internet enabled) |
| `kaggle/render_notebook.ipynb` | Kaggle notebook: deps → clone/pull repo → build → serve → render frames → burn-in mux → `output/final.mp4` |
| `.opencode/command/buat-video.md` | `/buat-video` command for end-to-end episode production |
| `AGENTS.md` | Hard rules, schema, conventions, checklist for agents |

## Notes

- The laptop must never run Blender or a full 3D render. Local checks are `gen_vo_srt.py`, `npm run build`
  and optionally a few sampled frames.
- `output/vo.mp3`, `output/rules.srt`, `output/timing.json` are committed on purpose: the Vite app imports
  `timing.json` at build time and the notebook reuses committed outputs while `episode_sha256` in `timing.json`
  still matches `episode.json`.
- Missing GLB/SFX assets are optional: procedural 3D fallbacks and VO-only audio keep the pipeline working.
- `DEFAULT_REPO_URL` / `REPO_BRANCH` live in the `config` cell of the notebook (Kaggle metadata has no env-var
  field). Keep them in sync with `git remote get-url origin` and the pushed branch.
- Every episode is a 4-act story in **Hollowbrook** (25–35 s total); `gen_vo_srt.py` enforces the 4-act order,
  the 2–4-word subtitle cues, and the runtime window.
- Current episode: *In This Town — The Last Bus* (`in-this-town-hollowbrook-last-bus`), 33.09 s, 993 frames.
