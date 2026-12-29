# Sound Effects (SFX)

Optional audio cues mixed into `output/final.mp4` by `kaggle/render_notebook.ipynb`. The browser
scene does not play audio; the notebook's ffmpeg step places each cue at `abs_at` seconds
(beat start + `at` from `episode.json`) with the cue's `volume`.

**Every cue is optional.** The notebook looks for files in this folder in this order:

1. `public/audio/sfx/<cue.file>` (from `sfx_cues[].file`)
2. `public/audio/sfx/<cue.name>.mp3`
3. `public/audio/sfx/<cue.name>.wav`
4. `public/audio/sfx/<cue.name>.ogg`

Missing files are reported in the log and skipped — the render still succeeds with VO only.

## Filenames expected by the current episode

| File | Cue name | Where it plays | Suggested sound |
| --- | --- | --- | --- |
| `ambient_hum.mp3` | `ambient_hum` | Intro, rule 01 and outro (from beat start) | Low night wind / electrical hum, loopable |
| `streetlight_buzz.mp3` | `streetlight_buzz` | Rule 01 at +6.0 s (lamp stutter) | Fluorescent/streetlight buzz, crackle |
| `bus_brake_hiss.mp3` | `bus_brake_hiss` | Rule 01 at +9.5 s | Air brake hiss, heavy vehicle stopping |
| `distant_horn.mp3` | `distant_horn` | Rule 02 at +7.5 s | Faraway bus horn / low horn swell |
| `door_creak.mp3` | `door_creak` | Rule 02 at +1.8 s | Slow hinge creak / door movement (bus doors closing) |
| `bell_toll.mp3` | `bell_toll` | Optional (any beat) | Distant church/fog bell, single slow toll |
| `door_knock.mp3` | `door_knock` | Optional (any beat) | Three slow knocks on a wooden door |

Exact `at` timestamps for the current episode live in `src/config/episode.json` (and `abs_at` in `output/timing.json`).

Adding a new cue: add an entry to the beat's `sfx_cues` in `src/config/episode.json`
(`name`, `file`, `at` in seconds relative to the beat start, `volume` 0.0–1.0+), then run
`python scripts/gen_vo_srt.py` so `output/timing.json` gets the recomputed `abs_at`.

## Format tips

- 48 kHz sample rate, stereo (the notebook resamples with `aresample=48000` and `aformat=fltp:stereo` anyway).
- Keep cues short (0.5–6 s) and files small (< 1–2 MB each); keep peaks below 0 dBFS.
- Ambience beds should be loopable and quiet (`volume` ≈ 0.3–0.4) so they do not mask the voice-over.
- Mix is limited with `alimiter=limit=0.95` in the notebook, so layered cues will not clip.

## Free SFX sources

Check the license of each individual sound before committing it; note the source/author in the commit
message or a `CREDITS.md`.

- **Freesound** — https://freesound.org — filter by license (prefer CC0; CC-BY needs attribution).
- **Pixabay Sound Effects** — https://pixabay.com/sound-effects/ — free under the Pixabay Content License.
- **Mixkit** — https://mixkit.co/free-sound-effects/ — free under the Mixkit Sound Effects License.
- **Zapsplat** — https://www.zapsplat.com — free with account; attribution/license terms apply.
- **BBC Sound Effects** — https://sound-effects.bbcrewind.co.uk — RemArc license (personal/educational use; check before publishing).

Do not commit ripped or unlicensed audio.
