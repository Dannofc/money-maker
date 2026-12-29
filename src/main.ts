import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

import episodeJson from './config/episode.json';
import timingJson from '../output/timing.json';
import type { BeatInfo, BeatTiming, EpisodeConfig, Timing } from './types';
import { createTown, type Town } from './town';
import { VHSShader, type VhsUniforms } from './vhs';

const episode = episodeJson as unknown as EpisodeConfig;
const timing = timingJson as unknown as Timing;

const WIDTH = timing.width;
const HEIGHT = timing.height;
const FPS = timing.fps;
const TOTAL_FRAMES = timing.total_frames;
const TOTAL_DURATION = timing.total_duration;

const bootEl = document.getElementById('boot');
const stageEl = document.getElementById('stage');

function setBootMessage(message: string, isError = false): void {
  if (!bootEl) return;
  bootEl.textContent = message;
  bootEl.classList.toggle('error', isError);
  bootEl.classList.toggle('hidden', !isError && message.length === 0);
}

function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/* -------------------------------------------------------------------------- */
/* Timeline helpers                                                           */
/* -------------------------------------------------------------------------- */

function findBeatAt(t: number): BeatTiming {
  const beats = timing.beats;
  for (const beat of beats) {
    if (t >= beat.start && t < beat.end) return beat;
  }
  if (t < beats[0].start) return beats[0];
  return beats[beats.length - 1];
}

function ruleIndexForBeat(beat: BeatTiming): number {
  const idx = episode.rules.findIndex(
    (rule, i) => (rule.rule_id ?? `rule_${String(i + 1).padStart(2, '0')}`) === beat.rule_id,
  );
  return idx >= 0 ? idx : 0;
}

const KNOWN_PRESETS = [
  'cam_anchor_intro',
  'cam_anchor_01',
  'cam_anchor_02',
  'cam_anchor_03',
  'cam_anchor_outro',
];

function resolvePresetName(town: Town, beat: BeatTiming): string {
  if (town.presets[beat.camera_preset]) return beat.camera_preset;
  if (beat.kind === 'intro' && town.presets.cam_anchor_intro) return 'cam_anchor_intro';
  if (beat.kind === 'outro' && town.presets.cam_anchor_outro) return 'cam_anchor_outro';
  const fallback = `cam_anchor_0${(ruleIndexForBeat(beat) % 3) + 1}`;
  if (town.presets[fallback]) return fallback;
  return KNOWN_PRESETS.find((name) => town.presets[name]) ?? 'cam_anchor_01';
}

const glitchBoundaries: number[] = [0];
for (const beat of timing.beats) {
  glitchBoundaries.push(beat.start, beat.end);
}
glitchBoundaries.push(TOTAL_DURATION);

/** Deterministic tape-glitch impulse driven by beat cuts + seeded bursts. */
function glitchAt(t: number): number {
  let g = 0;
  for (const center of glitchBoundaries) {
    const d = Math.abs(t - center);
    if (d < 0.22) {
      const k = 1 - d / 0.22;
      g = Math.max(g, k * k * 0.9);
    }
  }
  const slotLength = 3.1;
  const slot = Math.floor(t / slotLength);
  for (const k of [slot - 1, slot, slot + 1]) {
    const r = hash(k * 12.9898 + 4.1);
    if (r > 0.6) {
      const center = k * slotLength + 0.6 + hash(k * 78.233 + 1.7) * 1.8;
      const d = Math.abs(t - center);
      if (d < 0.065) {
        g = Math.max(g, (1 - d / 0.065) * (0.3 + 0.35 * hash(k * 3.7)));
      }
    }
  }
  return Math.min(1, g);
}

/* -------------------------------------------------------------------------- */
/* GLB loading (optional assets, procedural fallback when absent)             */
/* -------------------------------------------------------------------------- */

async function tryLoadGlb(loader: GLTFLoader, name: string): Promise<THREE.Group | null> {
  const url = `/models/${name}.glb`;
  try {
    const head = await fetch(url, { method: 'HEAD' });
    if (!head.ok) return null;
    const contentType = (head.headers.get('content-type') ?? '').toLowerCase();
    if (contentType.includes('text/html')) return null;
    const gltf = await loader.loadAsync(url);
    const root = gltf.scene ?? gltf.scenes[0];
    if (!root) return null;
    console.info(`[models] loaded ${url}`);
    return root;
  } catch (error) {
    console.info(`[models] ${name}.glb tidak dapat dimuat, memakai fallback prosedural.`, error);
    return null;
  }
}

async function loadModels(town: Town): Promise<void> {
  const loader = new GLTFLoader();
  const jobs: Array<Promise<void>> = [];

  const characterPromise = tryLoadGlb(loader, 'char_r6_rig').then((model) => {
    if (model) town.applyModel('character', 'char_r6_rig', model);
  });
  jobs.push(characterPromise);

  episode.rules.forEach((rule, index) => {
    const name = rule.sign_model ?? `sign_rule_${String(index + 1).padStart(2, '0')}`;
    jobs.push(
      tryLoadGlb(loader, name).then((model) => {
        if (model) town.applyModel('sign', name, model);
      }),
    );
  });

  for (const name of KNOWN_PRESETS) {
    jobs.push(
      tryLoadGlb(loader, name).then((model) => {
        if (model) town.applyModel('camera', name, model);
      }),
    );
  }

  await Promise.all(jobs);
}

/* -------------------------------------------------------------------------- */
/* Renderer + deterministic frame API                                         */
/* -------------------------------------------------------------------------- */

async function boot(): Promise<void> {
  if (!stageEl) throw new Error('Elemen #stage tidak ditemukan di index.html.');

  const town = createTown(episode);
  const camera = new THREE.PerspectiveCamera(64, WIDTH / HEIGHT, 0.05, 320);

  const renderer = new THREE.WebGLRenderer({
    antialias: false,
    alpha: false,
    depth: true,
    stencil: false,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(1);
  renderer.setSize(WIDTH, HEIGHT, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.domElement.setAttribute('width', String(WIDTH));
  renderer.domElement.setAttribute('height', String(HEIGHT));
  stageEl.appendChild(renderer.domElement);

  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(1);
  composer.setSize(WIDTH, HEIGHT);
  composer.addPass(new RenderPass(town.scene, camera));
  composer.addPass(new OutputPass());
  const vhsPass = new ShaderPass(VHSShader);
  const vhsUniforms = vhsPass.uniforms as unknown as VhsUniforms;
  vhsUniforms.uResolution.value.set(WIDTH, HEIGHT);
  composer.addPass(vhsPass);

  setBootMessage('Memuat aset dan menyiapkan timeline…');
  await loadModels(town);

  const cameraTarget = new THREE.Vector3();
  const cameraDir = new THREE.Vector3();
  const cameraRight = new THREE.Vector3();
  const worldUp = new THREE.Vector3(0, 1, 0);

  /**
   * Dynamic per-beat camera: eased slow dolly-in, low-angle tilt (camera sinks
   * while the look target rises), gentle lateral drift, and subtle handheld
   * shake. Everything is a pure function of `t` + beat metadata (deterministic).
   */
  function updateCamera(t: number, info: BeatInfo): void {
    const resolved = town.presets[info.cameraPreset] ?? town.presets.cam_anchor_01;
    if (!town.presets[info.cameraPreset]) info.cameraPreset = 'cam_anchor_01';

    const local = Math.max(0, info.local);
    const duration = Math.max(0.5, info.beatDuration || 1);
    const progress = Math.min(1, local / duration);
    const ease = progress * progress * (3 - 2 * progress);
    const easeOut = 1 - Math.pow(1 - progress, 2.2);

    cameraDir.copy(resolved.target).sub(resolved.position).normalize();
    cameraRight.crossVectors(cameraDir, worldUp).normalize();

    // Slow dolly-in: accelerates through the beat instead of a constant slide.
    const push = resolved.dolly * local * (0.35 + 0.65 * ease);
    // Low-angle tilt: drop the camera and lift the target as the beat develops.
    const tilt = (resolved.tilt ?? 0) * easeOut;
    // Slow lateral drift across the beat + gentle exhale sway.
    const drift =
      (resolved.drift ?? 0) * (ease - 0.5) +
      0.035 * Math.sin(t * 0.31 + info.index * 1.7);
    // Subtle handheld shake: incommensurate sines, scaled per camera preset.
    const shake = resolved.shake ?? 1;
    const shakeX =
      (0.02 * Math.sin(t * 1.13 + 0.4) +
        0.013 * Math.sin(t * 2.31 + 2.0) +
        0.007 * Math.sin(t * 3.77 + 4.2)) *
      shake;
    const shakeY =
      (0.016 * Math.sin(t * 1.47 + 1.9) +
        0.01 * Math.sin(t * 2.73 + 0.7) +
        0.006 * Math.sin(t * 4.19 + 3.1)) *
      shake;
    const shakeRoll =
      (0.0022 * Math.sin(t * 1.71 + 0.9) + 0.0013 * Math.sin(t * 3.11 + 2.6)) * shake;

    camera.position.copy(resolved.position).addScaledVector(cameraDir, push);
    camera.position.x += cameraRight.x * drift + shakeX;
    camera.position.y += -tilt * 0.55 + shakeY;
    camera.position.z += cameraRight.z * drift;

    cameraTarget.copy(resolved.target).addScaledVector(cameraDir, push);
    cameraTarget.x += cameraRight.x * drift * 0.35 + shakeX * 0.5 + 0.02 * Math.sin(t * 0.37);
    cameraTarget.y += tilt * 0.9 + shakeY * 0.5;
    cameraTarget.z += cameraRight.z * drift * 0.35;

    camera.fov = resolved.fov + 0.22 * Math.sin(t * 0.23 + 0.5) - 0.25 * ease;
    camera.up.set(0, 1, 0);
    camera.lookAt(cameraTarget);
    camera.rotateZ(resolved.roll + shakeRoll + 0.0035 * Math.sin(t * 0.47 + 0.2) + (ease - 0.5) * 0.006);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
  }

  function renderAt(t: number, frameIndex: number): void {
    const beat = findBeatAt(t);
    const info: BeatInfo = {
      index: beat.index,
      kind: beat.kind,
      act: beat.act ?? '',
      beatId: beat.beat_id,
      ruleId: beat.rule_id,
      cameraPreset: beat.camera_preset,
      local: t - beat.start,
      beatDuration: beat.beat_duration,
      ruleIndex: beat.kind === 'rule' ? ruleIndexForBeat(beat) : 0,
    };
    // Resolve preset names (incl. cam_anchor_* GLB overrides) before updating town.
    if (!town.presets[info.cameraPreset]) {
      info.cameraPreset = resolvePresetName(town, beat);
    }
    updateCamera(t, info);
    town.update(t, frameIndex, info);

    vhsUniforms.uTime.value = t;
    vhsUniforms.uFrame.value = frameIndex;
    vhsUniforms.uGlitch.value = glitchAt(t);

    composer.render();
  }

  /**
   * Deterministic frame render. Returns a PNG data URL of the 1080x1920 canvas.
   * Headless renderers call this for each frame index; identical inputs produce
   * identical pixels (no wall-clock time, no Math.random).
   */
  function renderFrame(frameIndex: number, totalFrames?: number): string {
    const total = Math.max(1, Math.floor(totalFrames ?? TOTAL_FRAMES));
    const index = ((Math.floor(frameIndex) % total) + total) % total;
    const t = Math.min(index / FPS, Math.max(0, TOTAL_DURATION - 0.0001));
    renderAt(t, index);
    window.__LAST_RENDERED_FRAME__ = index;
    return renderer.domElement.toDataURL('image/png');
  }

  window.renderFrame = renderFrame;
  window.__TOTAL_FRAMES__ = TOTAL_FRAMES;
  window.__FPS__ = FPS;
  window.__TOTAL_DURATION__ = TOTAL_DURATION;

  // First frame so the canvas is never empty when the page is inspected.
  renderAt(0, 0);

  const params = new URLSearchParams(window.location.search);
  const autoPreview = !params.has('headless') && !navigator.webdriver;
  if (autoPreview) {
    let previewFrame = 0;
    let last = performance.now();
    let accumulator = 0;
    const frameMs = 1000 / FPS;
    const tick = (now: number): void => {
      accumulator += now - last;
      last = now;
      if (accumulator >= frameMs) {
        const steps = Math.min(3, Math.floor(accumulator / frameMs));
        accumulator -= steps * frameMs;
        previewFrame = (previewFrame + steps) % TOTAL_FRAMES;
        const t = Math.min(previewFrame / FPS, Math.max(0, TOTAL_DURATION - 0.0001));
        renderAt(t, previewFrame);
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  setBootMessage('');
  window.__SCENE_ERROR__ = null;
  window.__SCENE_READY__ = true;
  console.info(
    `[in-this-town] ready: ${WIDTH}x${HEIGHT} @ ${FPS}fps, ${TOTAL_FRAMES} frames (${TOTAL_DURATION.toFixed(2)}s)`,
  );
}

boot().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error('[in-this-town] boot failed:', error);
  window.__SCENE_ERROR__ = message;
  setBootMessage(`Renderer error: ${message}`, true);
});
