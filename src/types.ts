export interface SfxCueConfig {
  name: string;
  file?: string;
  at: number;
  volume?: number;
}

export interface BeatConfig {
  kind?: string;
  act?: string;
  rule_id?: string;
  title?: string;
  sign_model?: string;
  sign_text?: string;
  vo_line: string;
  subtitle_text?: string;
  camera_preset?: string;
  sfx_cues?: SfxCueConfig[];
}

export interface EpisodeConfig {
  episode_id: string;
  series?: string;
  title: string;
  fps: number;
  resolution: { width: number; height: number };
  voice?: string;
  rate?: string;
  volume?: string;
  vo_padding_sec?: number;
  lead_in_sec?: number;
  tail_sec?: number;
  intro?: BeatConfig;
  rules: BeatConfig[];
  outro?: BeatConfig;
}

export interface SfxCueTiming {
  name: string;
  file: string;
  at: number;
  abs_at: number;
  volume: number;
}

export interface SubtitleCueTiming {
  text: string;
  start: number;
  end: number;
}

export interface BeatTiming {
  index: number;
  beat_id: string;
  kind: 'intro' | 'rule' | 'outro' | string;
  act?: string | null;
  rule_id: string | null;
  title: string;
  vo_line: string;
  subtitle_text: string;
  subtitle_cues?: SubtitleCueTiming[];
  camera_preset: string;
  sign_model: string | null;
  start: number;
  vo_duration: number;
  beat_duration: number;
  end: number;
  sfx_cues: SfxCueTiming[];
}

export interface Timing {
  episode_id: string;
  series: string;
  title: string;
  fps: number;
  width: number;
  height: number;
  voice: string;
  rate: string;
  vo_padding_sec: number;
  lead_in_sec: number;
  tail_sec: number;
  total_duration: number;
  total_frames: number;
  audio_sample_rate: number;
  vo_file: string;
  srt_file: string;
  beats: BeatTiming[];
}

export interface BeatInfo {
  index: number;
  kind: string;
  act: string;
  beatId: string;
  ruleId: string | null;
  cameraPreset: string;
  local: number;
  beatDuration: number;
  ruleIndex: number;
}

declare global {
  interface Window {
    renderFrame?: (frameIndex: number, totalFrames?: number) => string;
    __SCENE_READY__?: boolean;
    __SCENE_ERROR__?: string | null;
    __LAST_RENDERED_FRAME__?: number;
    __TOTAL_FRAMES__?: number;
    __FPS__?: number;
    __TOTAL_DURATION__?: number;
  }
}
