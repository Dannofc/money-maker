import * as THREE from 'three';

/**
 * Single-pass analog horror / VHS finishing pass. Runs after OutputPass so it
 * operates on final sRGB-encoded pixels. Everything is driven by uniforms
 * (uTime / uFrame / uGlitch) so identical frame indices render identically.
 */
export const VHSShader = {
  name: 'VHSShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uFrame: { value: 0 },
    uResolution: { value: new THREE.Vector2(1080, 1920) },
    uGlitch: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;

    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uFrame;
    uniform vec2 uResolution;
    uniform float uGlitch;

    varying vec2 vUv;

    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    void main() {
      vec2 uv = vUv;

      // --- Tape transport wobble / tracking jitter -------------------------
      float rowId = floor(uv.y * 270.0);
      float rowSeed = floor(uFrame * 0.5);
      float rowNoise = hash21(vec2(rowId, rowSeed));
      float lineJitter = (rowNoise - 0.5) * (0.0007 + 0.010 * uGlitch);
      float tearGate = step(0.70, rowNoise) * step(0.35, hash21(vec2(floor(uFrame / 3.0), 9.1)));
      uv.x += lineJitter + uGlitch * tearGate * (hash21(vec2(rowId, uFrame)) - 0.5) * 0.09;
      uv.y += 0.0008 * sin(uv.y * 21.0 + uTime * 1.4);

      // --- Chromatic aberration (radial, stronger at the edges) ------------
      vec2 centered = uv - 0.5;
      float edge = dot(centered, centered);
      vec2 ca = centered * (0.0026 + 0.010 * edge) * (1.0 + uGlitch * 5.0);
      float r = texture2D(tDiffuse, uv + ca).r;
      float g = texture2D(tDiffuse, uv).g;
      float b = texture2D(tDiffuse, uv - ca).b;
      vec3 col = vec3(r, g, b);
      col.r = mix(col.r, texture2D(tDiffuse, uv + ca * 4.0 + vec2(0.004, 0.0)).r, uGlitch * 0.32);
      col.b = mix(col.b, texture2D(tDiffuse, uv - ca * 4.0 - vec2(0.004, 0.0)).b, uGlitch * 0.32);

      // --- Cinematic color grade: cold shadows, warm highlights, S-curve ---
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(luma), col, 0.86);
      vec3 shadowTint = vec3(0.86, 0.96, 1.12);
      vec3 highlightTint = vec3(1.08, 1.01, 0.92);
      col *= mix(shadowTint, highlightTint, smoothstep(0.06, 0.66, luma));
      col = clamp(col, 0.0, 1.0);
      col = mix(col, col * col * (3.0 - 2.0 * col), 0.38);
      col = col * 0.985 + vec3(0.006, 0.010, 0.014);

      // --- Scanlines + rolling tracking band + head-switching noise --------
      float scan = 0.955 + 0.045 * sin(gl_FragCoord.y * 1.5707963);
      col *= scan;

      float bandCenter = fract(uTime * 0.105 + 0.17);
      float bandWidth = 0.045 + 0.015 * sin(uTime * 0.9);
      float band = smoothstep(bandWidth, 0.0, abs(uv.y - bandCenter));
      col += band * 0.032;

      float headY = 0.028 + 0.004 * sin(uTime * 2.1);
      float headSwitch = smoothstep(0.010, 0.0, abs(uv.y - headY));
      float headNoise = hash21(vec2(floor(uv.x * 190.0), uFrame));
      col = mix(col, col * 0.55 + vec3(0.07, 0.08, 0.09) * headNoise, headSwitch * 0.75);

      // --- Grain + tape specks ---------------------------------------------
      float grain = hash21(uv * uResolution + vec2(uFrame * 37.13, uFrame * 91.7));
      col += (grain - 0.5) * (0.075 + 0.02 * uGlitch);

      float speck = step(0.9978, hash21(gl_FragCoord.xy * 0.731 + uFrame * 13.37));
      col += speck * vec3(0.22, 0.25, 0.28) * (0.5 + uGlitch);

      // --- Brightness flicker + glitch wash ---------------------------------
      float flicker = 1.0 + 0.020 * sin(uTime * 41.0) + 0.012 * sin(uTime * 17.3 + 1.7);
      col *= flicker;
      float wash = uGlitch * 0.055 * hash21(vec2(floor(uFrame / 2.0), 3.3));
      col = mix(col, vec3(0.72, 0.77, 0.80), wash);

      // --- Vignette ---------------------------------------------------------
      vec2 q = uv * (1.0 - uv);
      float vig = clamp(pow(q.x * q.y * 17.0, 0.21), 0.0, 1.0);
      col *= vig;

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

export interface VhsUniforms {
  uTime: { value: number };
  uFrame: { value: number };
  uResolution: { value: THREE.Vector2 };
  uGlitch: { value: number };
}
