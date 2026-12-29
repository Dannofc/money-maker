#!/usr/bin/env python3
"""Generate voice-over, SRT subtitles and timeline metadata for an episode.

Reads  : src/config/episode.json
Writes : output/vo.mp3        (full VO timeline, silence-padded)
         output/rules.srt     (burn-in subtitles: one 2–4 word cue per line of subtitle_text)
         output/timing.json   (exact beat timing for the Three.js timeline + Kaggle ffmpeg mux)

Story rule: 4 acts in order — intro/hook, rule_01/escalation, rule_02/twist,
outro/cold_ending — total runtime 25–35 s. Every line of subtitle_text is one
short subtitle cue (2–4 words, max 36 chars), timed across the beat's VO window.
Beat rule: every beat lasts exactly (VO duration + vo_padding_sec), default 0.4 s.
Default voice: en-US-ChristopherNeural at rate -8% (override via episode.json or --voice/--rate).
Requires: edge-tts (`pip install edge-tts`) and ffmpeg on PATH (or FFMPEG_BINARY).
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import textwrap
import wave
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_EPISODE = ROOT / "src" / "config" / "episode.json"
DEFAULT_OUT_DIR = ROOT / "output"
CACHE_DIR = ROOT / ".cache" / "vo"
DEFAULT_VOICE = "en-US-ChristopherNeural"
DEFAULT_RATE = "-8%"
DEFAULT_VOLUME = "+0%"
DEFAULT_PADDING_SEC = 0.4
SAMPLE_RATE = 48000
CHANNELS = 2
SAMPLE_WIDTH = 2  # 16-bit PCM
BYTES_PER_FRAME = CHANNELS * SAMPLE_WIDTH
SUBTITLE_WRAP_WIDTH = 36
SUBTITLE_TAIL_GAP_SEC = 0.05


def find_ffmpeg() -> str:
    """Locate an ffmpeg binary (env override -> PATH -> imageio-ffmpeg fallback)."""
    candidates = [os.environ.get("FFMPEG_BINARY"), shutil.which("ffmpeg")]
    for candidate in candidates:
        if candidate and Path(candidate).exists():
            return str(candidate)
    try:
        import imageio_ffmpeg  # type: ignore

        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        pass
    raise RuntimeError(
        "ffmpeg tidak ditemukan. Install ffmpeg dan pastikan ada di PATH, "
        "atau set environment variable FFMPEG_BINARY."
    )


def find_ffprobe(ffmpeg_bin: str) -> str | None:
    candidate = os.environ.get("FFPROBE_BINARY") or shutil.which("ffprobe")
    if candidate and Path(candidate).exists():
        return str(candidate)
    sibling = Path(ffmpeg_bin).with_name("ffprobe.exe" if os.name == "nt" else "ffprobe")
    return str(sibling) if sibling.exists() else None


def run(cmd: list[str]) -> None:
    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    if proc.returncode != 0:
        raise RuntimeError(
            f"Command gagal ({proc.returncode}): {' '.join(cmd)}\n{proc.stderr.strip()}"
        )


def srt_timestamp(seconds: float) -> str:
    total_ms = max(0, int(round(seconds * 1000)))
    hours, rem = divmod(total_ms, 3_600_000)
    minutes, rem = divmod(rem, 60_000)
    secs, ms = divmod(rem, 1000)
    return f"{hours:02d}:{minutes:02d}:{secs:02d},{ms:03d}"


def wrap_subtitle(text: str, width: int = SUBTITLE_WRAP_WIDTH) -> str:
    """Wrap each explicit line so long rule subtitles stay readable in 9:16."""
    lines: list[str] = []
    for raw_line in text.splitlines():
        raw_line = raw_line.strip()
        if not raw_line:
            continue
        wrapped = textwrap.wrap(
            raw_line,
            width=width,
            break_long_words=False,
            break_on_hyphens=False,
        )
        # Avoid a lonely single-word last line by rebalancing the final two lines.
        if len(wrapped) >= 2 and len(wrapped[-1].split()) == 1:
            prev_words = wrapped[-2].split()
            if len(prev_words) > 1:
                candidate = f"{prev_words[-1]} {wrapped[-1]}"
                if len(candidate) <= width:
                    wrapped[-2] = " ".join(prev_words[:-1])
                    wrapped[-1] = candidate
        lines.extend(wrapped or [raw_line])
    return "\n".join(lines)


def parse_subtitle_cues(label: str, subtitle_text: str) -> list[str]:
    """Split subtitle_text into short cues (one per line, 2–4 words, <= 36 chars)."""
    cues = [line.strip() for line in subtitle_text.splitlines() if line.strip()]
    if not cues:
        raise ValueError(f"{label}: 'subtitle_text' wajib diisi.")
    for cue in cues:
        words = cue.split()
        if not (2 <= len(words) <= 4):
            raise ValueError(
                f"{label}: subtitle cue {cue!r} punya {len(words)} kata; "
                "wajib 2–4 kata per potongan cue."
            )
        if len(cue) > SUBTITLE_WRAP_WIDTH:
            raise ValueError(
                f"{label}: subtitle cue {cue!r} panjangnya {len(cue)} karakter; "
                f"maksimal {SUBTITLE_WRAP_WIDTH}."
            )
    return cues


def cue_windows(start: float, vo_duration: float, cues: list[str]) -> list[tuple[float, float, str]]:
    """Time cues sequentially across the beat's VO window, weighted by cue length."""
    weights = [max(1, len(re.sub(r"[^A-Za-z0-9]", "", cue))) for cue in cues]
    total_weight = float(sum(weights))
    windows: list[tuple[float, float, str]] = []
    cursor = start
    for index, (cue, weight) in enumerate(zip(cues, weights)):
        if index == len(cues) - 1:
            end = start + vo_duration
        else:
            end = cursor + vo_duration * (weight / total_weight)
        windows.append((cursor, end, cue))
        cursor = end
    return windows


def validate_story_structure(episode: dict[str, Any]) -> None:
    """Enforce the 4-act viral story formula: hook -> escalation -> twist -> cold ending."""
    intro = episode.get("intro")
    rules = episode.get("rules")
    outro = episode.get("outro")
    if not isinstance(intro, dict) or intro.get("act") != "hook":
        raise ValueError("episode.json wajib punya 'intro' dengan act 'hook' (Hook 0–3 dtk).")
    if not isinstance(rules, list) or len(rules) != 2:
        raise ValueError("episode.json wajib punya tepat 2 rules: Escalation lalu Twist.")
    if [rule.get("act") for rule in rules if isinstance(rule, dict)] != ["escalation", "twist"]:
        raise ValueError("rules wajib berurutan act 'escalation' lalu 'twist'.")
    if not isinstance(outro, dict) or outro.get("act") != "cold_ending":
        raise ValueError("episode.json wajib punya 'outro' dengan act 'cold_ending' (Cold Ending).")


def collect_beats(episode: dict[str, Any]) -> list[dict[str, Any]]:
    """Return ordered beats: optional intro, every rule, optional outro."""
    rules = episode.get("rules")
    if not isinstance(rules, list) or not rules:
        raise ValueError("episode.json harus punya minimal satu entri di 'rules'.")

    beats: list[dict[str, Any]] = []

    intro = episode.get("intro")
    if isinstance(intro, dict) and str(intro.get("vo_line", "")).strip():
        beats.append({**intro, "kind": "intro", "beat_id": "intro"})

    seen_ids: set[str] = set()
    for index, rule in enumerate(rules, start=1):
        if not isinstance(rule, dict):
            raise ValueError(f"rules[{index - 1}] harus berupa object.")
        rule_id = str(rule.get("rule_id") or f"rule_{index:02d}")
        if rule_id in seen_ids:
            raise ValueError(f"rule_id duplikat: {rule_id}")
        seen_ids.add(rule_id)
        if not str(rule.get("vo_line", "")).strip():
            raise ValueError(f"{rule_id}: 'vo_line' wajib diisi.")
        beats.append(
            {
                **rule,
                "rule_id": rule_id,
                "beat_id": rule_id,
                "kind": "rule",
                "sign_model": rule.get("sign_model") or f"sign_rule_{index:02d}",
            }
        )

    outro = episode.get("outro")
    if isinstance(outro, dict) and str(outro.get("vo_line", "")).strip():
        beats.append({**outro, "kind": "outro", "beat_id": "outro"})

    return beats


async def synthesize(text: str, voice: str, rate: str, volume: str, out_path: Path) -> None:
    try:
        import edge_tts  # type: ignore
    except ImportError as exc:  # pragma: no cover
        raise RuntimeError(
            "Package 'edge-tts' belum terpasang. Jalankan: pip install edge-tts"
        ) from exc

    last_error: Exception | None = None
    for attempt in range(1, 4):
        try:
            communicate = edge_tts.Communicate(text, voice, rate=rate, volume=volume)
            wrote_audio = False
            with out_path.open("wb") as handle:
                async for chunk in communicate.stream():
                    if chunk.get("type") == "audio" and chunk.get("data"):
                        handle.write(chunk["data"])
                        wrote_audio = True
            if wrote_audio and out_path.stat().st_size > 512:
                return
            last_error = RuntimeError("edge-tts mengembalikan audio kosong")
        except Exception as exc:  # network hiccups are common; retry
            last_error = exc
        if attempt < 3:
            await asyncio.sleep(1.5 * attempt)
            print(f"  ! percobaan {attempt} gagal, mengulang sintesis VO...", file=sys.stderr)
    raise RuntimeError(f"Gagal sintesis VO dengan edge-tts: {last_error}")


def cached_cache_path(text: str, voice: str, rate: str, volume: str) -> Path:
    key = json.dumps(
        {"v": 2, "text": text, "voice": voice, "rate": rate, "volume": volume},
        sort_keys=True,
    )
    digest = hashlib.sha256(key.encode("utf-8")).hexdigest()[:24]
    return CACHE_DIR / f"{digest}.mp3"


async def resolve_vo_mp3(
    beat: dict[str, Any], voice: str, rate: str, volume: str, tmp_dir: Path, index: int
) -> Path:
    text = str(beat["vo_line"]).strip()
    cache_path = cached_cache_path(text, voice, rate, volume)
    if cache_path.exists() and cache_path.stat().st_size > 512:
        return cache_path
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    target = tmp_dir / f"beat_{index:02d}.mp3"
    await synthesize(text, voice, rate, volume, target)
    try:
        shutil.copyfile(target, cache_path)
    except OSError:
        pass
    return target


def mp3_to_wav(ffmpeg_bin: str, src: Path, dst: Path) -> None:
    run(
        [
            ffmpeg_bin,
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            str(src),
            "-ar",
            str(SAMPLE_RATE),
            "-ac",
            str(CHANNELS),
            "-c:a",
            "pcm_s16le",
            str(dst),
        ]
    )


def read_wav_frames(path: Path) -> tuple[bytes, int]:
    with wave.open(str(path), "rb") as wav:
        if (
            wav.getnchannels() != CHANNELS
            or wav.getsampwidth() != SAMPLE_WIDTH
            or wav.getframerate() != SAMPLE_RATE
        ):
            raise RuntimeError(f"Format WAV tidak terduga untuk {path.name}")
        frames = wav.readframes(wav.getnframes())
        return frames, wav.getnframes()


def silence(samples: int) -> bytes:
    return b"\x00" * (samples * BYTES_PER_FRAME)


def build_episode(episode_path: Path, out_dir: Path, args: argparse.Namespace) -> dict[str, Any]:
    ffmpeg_bin = find_ffmpeg()
    ffprobe_bin = find_ffprobe(ffmpeg_bin)
    episode = json.loads(episode_path.read_text(encoding="utf-8"))
    validate_story_structure(episode)

    fps = int(episode.get("fps", 30))
    resolution = episode.get("resolution", {})
    width = int(resolution.get("width", 1080))
    height = int(resolution.get("height", 1920))
    voice = args.voice or str(episode.get("voice", DEFAULT_VOICE))
    rate = args.rate or str(episode.get("rate", DEFAULT_RATE))
    volume = args.volume or str(episode.get("volume", DEFAULT_VOLUME))
    padding_sec = float(
        args.padding
        if args.padding is not None
        else episode.get("vo_padding_sec", DEFAULT_PADDING_SEC)
    )
    if padding_sec < 0:
        raise ValueError("vo_padding_sec tidak boleh negatif.")
    lead_in_sec = max(0.0, float(episode.get("lead_in_sec", 1.0)))
    tail_sec = max(0.0, float(episode.get("tail_sec", 1.0)))
    padding_samples = int(round(padding_sec * SAMPLE_RATE))
    lead_samples = int(round(lead_in_sec * SAMPLE_RATE))
    tail_samples = int(round(tail_sec * SAMPLE_RATE))

    beats_raw = collect_beats(episode)
    out_dir.mkdir(parents=True, exist_ok=True)
    CACHE_DIR.mkdir(parents=True, exist_ok=True)

    print(f"[vo] episode  : {episode.get('title', episode.get('episode_id', episode_path.name))}")
    print(f"[vo] voice    : {voice} (rate {rate}, volume {volume})")
    print(f"[vo] padding  : {padding_sec:.3f}s per beat (VO + padding)")
    print(f"[vo] beats    : {len(beats_raw)}")

    pcm_chunks: list[bytes] = [silence(lead_samples)]
    cursor = lead_samples
    beats_out: list[dict[str, Any]] = []
    srt_entries: list[tuple[float, float, str]] = []

    with tempfile.TemporaryDirectory(prefix="itt_vo_") as tmp:
        tmp_dir = Path(tmp)
        for index, beat in enumerate(beats_raw):
            label = beat["beat_id"]
            print(f"  - {label}: sintesis VO...", end="", flush=True)
            mp3_path = asyncio.run(
                resolve_vo_mp3(beat, voice, rate, volume, tmp_dir, index)
            )
            wav_path = tmp_dir / f"beat_{index:02d}.wav"
            mp3_to_wav(ffmpeg_bin, mp3_path, wav_path)
            frames, nframes = read_wav_frames(wav_path)
            if nframes <= 0:
                raise RuntimeError(f"{label}: file VO kosong.")

            vo_duration = nframes / SAMPLE_RATE
            start_sample = cursor
            end_sample = cursor + nframes + padding_samples
            start = start_sample / SAMPLE_RATE
            end = end_sample / SAMPLE_RATE
            beat_duration = (nframes + padding_samples) / SAMPLE_RATE

            pcm_chunks.append(frames)
            pcm_chunks.append(silence(padding_samples))
            cursor = end_sample

            subtitle_text = str(beat.get("subtitle_text") or "").strip()
            cues_text = parse_subtitle_cues(label, subtitle_text)
            cue_entries = cue_windows(start, vo_duration, cues_text)
            srt_entries.extend(cue_entries)

            cues: list[dict[str, Any]] = []
            for raw_cue in beat.get("sfx_cues") or []:
                if not isinstance(raw_cue, dict):
                    continue
                name = str(raw_cue.get("name") or "").strip()
                if not name:
                    continue
                rel_at = float(raw_cue.get("at", 0.0))
                cues.append(
                    {
                        "name": name,
                        "file": str(raw_cue.get("file") or f"{name}.mp3"),
                        "at": round(rel_at, 4),
                        "abs_at": round(start + rel_at, 6),
                        "volume": float(raw_cue.get("volume", 0.5)),
                    }
                )

            beats_out.append(
                {
                    "index": index,
                    "beat_id": label,
                    "kind": beat["kind"],
                    "act": beat.get("act"),
                    "rule_id": beat.get("rule_id"),
                    "title": beat.get("title") or label,
                    "vo_line": beat["vo_line"],
                    "subtitle_text": subtitle_text,
                    "subtitle_cues": [
                        {"text": cue_text, "start": round(cue_start, 6), "end": round(cue_end, 6)}
                        for cue_start, cue_end, cue_text in cue_entries
                    ],
                    "camera_preset": beat.get("camera_preset") or "cam_anchor_01",
                    "sign_model": beat.get("sign_model"),
                    "start": round(start, 6),
                    "vo_duration": round(vo_duration, 6),
                    "beat_duration": round(beat_duration, 6),
                    "end": round(end, 6),
                    "sfx_cues": cues,
                }
            )
            print(f" {vo_duration:.2f}s VO + {beat_duration - vo_duration:.2f}s pad = {beat_duration:.2f}s")

    total_samples = cursor + tail_samples
    pcm_chunks.append(silence(tail_samples))
    total_duration = total_samples / SAMPLE_RATE
    total_frames = math.ceil(total_samples * fps / SAMPLE_RATE)
    if not (25.0 <= total_duration <= 35.0):
        raise ValueError(
            f"Total durasi {total_duration:.2f} dtk di luar rentang wajib 25–35 dtk. "
            "Sesuaikan vo_line / lead_in_sec / tail_sec agar masuk rentang."
        )

    # --- Write vo.mp3 (sample-accurate timeline) -----------------------------
    vo_mp3 = out_dir / "vo.mp3"
    with tempfile.TemporaryDirectory(prefix="itt_mux_") as tmp:
        full_wav = Path(tmp) / "vo_full.wav"
        with wave.open(str(full_wav), "wb") as wav:
            wav.setnchannels(CHANNELS)
            wav.setsampwidth(SAMPLE_WIDTH)
            wav.setframerate(SAMPLE_RATE)
            wav.writeframes(b"".join(pcm_chunks))
        cmd = [
            ffmpeg_bin,
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            str(full_wav),
            "-c:a",
            "libmp3lame",
            "-b:a",
            "192k",
            "-ar",
            str(SAMPLE_RATE),
            "-ac",
            str(CHANNELS),
            "-id3v2_version",
            "3",
            "-metadata",
            f"title={episode.get('title', 'In This Town')}",
            str(vo_mp3),
        ]
        run(cmd)
        probe_duration = None
        if ffprobe_bin:
            probe = subprocess.run(
                [
                    ffprobe_bin,
                    "-v",
                    "error",
                    "-show_entries",
                    "format=duration",
                    "-of",
                    "default=nw=1:nk=1",
                    str(vo_mp3),
                ],
                capture_output=True,
                text=True,
            )
            if probe.returncode == 0:
                try:
                    probe_duration = float(probe.stdout.strip())
                except ValueError:
                    probe_duration = None

    # --- Write rules.srt -----------------------------------------------------
    srt_path = out_dir / "rules.srt"
    srt_blocks: list[str] = []
    for number, (start, end, text) in enumerate(srt_entries, start=1):
        srt_blocks.append(
            f"{number}\n{srt_timestamp(start)} --> {srt_timestamp(end)}\n{wrap_subtitle(text)}\n"
        )
    srt_path.write_text("\n".join(srt_blocks), encoding="utf-8", newline="\n")

    # --- Write timing.json ---------------------------------------------------
    timing = {
        "episode_id": episode.get("episode_id", "episode"),
        "episode_sha256": hashlib.sha256(episode_path.read_bytes()).hexdigest(),
        "series": episode.get("series", "In This Town"),
        "title": episode.get("title", "In This Town"),
        "fps": fps,
        "width": width,
        "height": height,
        "voice": voice,
        "rate": rate,
        "vo_padding_sec": round(padding_samples / SAMPLE_RATE, 6),
        "lead_in_sec": round(lead_samples / SAMPLE_RATE, 6),
        "tail_sec": round(tail_samples / SAMPLE_RATE, 6),
        "total_duration": round(total_duration, 6),
        "total_frames": total_frames,
        "audio_sample_rate": SAMPLE_RATE,
        "vo_file": "output/vo.mp3",
        "srt_file": "output/rules.srt",
        "beats": beats_out,
    }
    timing_path = out_dir / "timing.json"
    timing_path.write_text(
        json.dumps(timing, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n"
    )

    print("")
    print(f"[vo] OK  vo.mp3      : {vo_mp3} ({vo_mp3.stat().st_size / 1024:.0f} KB)")
    if probe_duration is not None:
        print(f"[vo]     durasi mp3  : {probe_duration:.3f}s (timeline {total_duration:.3f}s)")
    print(f"[vo] OK  rules.srt   : {srt_path} ({len(srt_entries)} cue)")
    print(f"[vo] OK  timing.json : {timing_path}")
    print(
        f"[vo] TOTAL {total_duration:.2f}s @ {fps} fps = {total_frames} frames "
        f"({width}x{height})"
    )
    return timing


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--episode", type=Path, default=DEFAULT_EPISODE)
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR)
    parser.add_argument(
        "--voice",
        default=None,
        help=f"Override voice (edge-tts name, default {DEFAULT_VOICE})",
    )
    parser.add_argument(
        "--rate",
        default=None,
        help=f"Override rate, e.g. {DEFAULT_RATE} or +0%% (default {DEFAULT_RATE})",
    )
    parser.add_argument(
        "--volume",
        default=None,
        help=f"Override volume, e.g. {DEFAULT_VOLUME} (default {DEFAULT_VOLUME})",
    )
    parser.add_argument("--padding", type=float, default=None, help="Override VO padding (s)")
    args = parser.parse_args()
    try:
        build_episode(args.episode.resolve(), args.out_dir.resolve(), args)
    except Exception as exc:
        print(f"[vo] ERROR: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
