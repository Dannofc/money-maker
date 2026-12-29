import * as THREE from 'three';
import type { BeatInfo, EpisodeConfig } from './types';

export interface CameraPreset {
  position: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
  roll: number;
  dolly: number;
}

export interface Town {
  scene: THREE.Scene;
  presets: Record<string, CameraPreset>;
  applyModel(kind: 'character' | 'sign' | 'camera', key: string, object: THREE.Object3D): void;
  update(time: number, frame: number, info: BeatInfo): void;
}

/* -------------------------------------------------------------------------- */
/* Deterministic helpers                                                      */
/* -------------------------------------------------------------------------- */

function hash1(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function pulse(t: number, center: number, halfWidth: number): number {
  const d = Math.abs(t - center);
  if (d >= halfWidth) return 0;
  const x = 1 - d / halfWidth;
  return x * x * (3 - 2 * x);
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* -------------------------------------------------------------------------- */
/* Canvas texture helpers                                                     */
/* -------------------------------------------------------------------------- */

function canvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context tidak tersedia.');
  draw(ctx, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function makeRadialTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 256, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.16)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

function makeSignTexture(
  ruleId: string,
  title: string,
  body: string,
  series: string,
): THREE.CanvasTexture {
  return canvasTexture(720, 960, (ctx, w, h) => {
    const rand = mulberry32(1337 + ruleId.length * 31 + title.length * 7);
    ctx.fillStyle = '#cfc7b2';
    ctx.fillRect(0, 0, w, h);

    // aged paper stains + fibres
    for (let i = 0; i < 110; i += 1) {
      const x = rand() * w;
      const y = rand() * h;
      const r = 24 + rand() * 100;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(74,54,28,${0.03 + rand() * 0.05})`);
      g.addColorStop(1, 'rgba(74,54,28,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let i = 0; i < 1300; i += 1) {
      ctx.fillStyle = `rgba(30,24,14,${rand() * 0.08})`;
      ctx.fillRect(rand() * w, rand() * h, 1 + rand() * 3, 1 + rand() * 3);
    }

    ctx.strokeStyle = '#1d1a14';
    ctx.lineWidth = 10;
    ctx.strokeRect(26, 26, w - 52, h - 52);
    ctx.strokeStyle = 'rgba(29,26,20,0.5)';
    ctx.lineWidth = 2;
    ctx.strokeRect(44, 44, w - 88, h - 88);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#8d1f16';
    ctx.font = 'bold 30px "Courier New", Courier, monospace';
    ctx.fillText(series.toUpperCase(), w / 2, 102);

    ctx.fillStyle = '#15130f';
    ctx.font = 'bold 58px "Courier New", Courier, monospace';
    const titleLines = wrapLines(ctx, title.toUpperCase(), w - 140);
    let y = 180;
    for (const line of titleLines) {
      ctx.fillText(line, w / 2, y);
      y += 62;
    }

    ctx.fillStyle = '#1d1a14';
    ctx.fillRect(92, y - 30, w - 184, 4);

    const numMatch = /(\d+)/.exec(ruleId);
    const label = numMatch ? `RULE ${numMatch[1].padStart(2, '0')}` : ruleId.toUpperCase();
    ctx.fillStyle = '#8d1f16';
    ctx.font = 'bold 44px "Courier New", Courier, monospace';
    ctx.fillText(label, w / 2, y + 38);
    y += 108;

    ctx.fillStyle = '#1a1813';
    ctx.font = 'bold 33px "Courier New", Courier, monospace';
    ctx.textAlign = 'left';
    const bodyLines = wrapLines(ctx, body.toUpperCase(), w - 150);
    const maxBodyY = h - 112;
    let lineHeight = 46;
    if (y + bodyLines.length * lineHeight > maxBodyY) {
      lineHeight = Math.max(34, Math.floor((maxBodyY - y) / Math.max(1, bodyLines.length)));
    }
    for (const line of bodyLines) {
      ctx.fillText(line, 76, y + 18);
      y += lineHeight;
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(29,26,20,0.72)';
    ctx.font = 'bold 23px "Courier New", Courier, monospace';
    ctx.fillText('DO NOT REMOVE THIS NOTICE', w / 2, h - 58);
  });
}

function makeBusAdTexture(): THREE.CanvasTexture {
  return canvasTexture(512, 720, (ctx, w, h) => {
    ctx.fillStyle = '#0b1114';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#66736d';
    ctx.lineWidth = 7;
    ctx.strokeRect(16, 16, w - 32, h - 32);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#cfd5c5';
    ctx.font = 'bold 50px "Courier New", Courier, monospace';
    ctx.fillText('LAST BUS', w / 2, 120);
    ctx.fillStyle = '#c2412f';
    ctx.font = 'bold 118px "Courier New", Courier, monospace';
    ctx.fillText('2:13', w / 2, 260);
    ctx.fillStyle = '#cfd5c5';
    ctx.font = 'bold 44px "Courier New", Courier, monospace';
    ctx.fillText('A.M.', w / 2, 322);
    ctx.fillRect(70, 356, w - 140, 4);
    ctx.font = 'bold 32px "Courier New", Courier, monospace';
    const lines = [
      'NO DRIVER ON DUTY',
      'WINDOWS MUST REMAIN',
      'PAINTED BLACK',
      '',
      'WAVE ONCE. DO NOT',
      'BOARD. DO NOT SPEAK',
      'TO THE PASSENGERS.',
    ];
    let y = 420;
    for (const line of lines) {
      if (line) ctx.fillText(line, w / 2, y);
      y += 44;
    }
  });
}

function makeBusDestinationTexture(): THREE.CanvasTexture {
  return canvasTexture(640, 128, (ctx, w, h) => {
    ctx.fillStyle = '#080603';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffb648';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const text = '2:13 AM  LAST BUS';
    let size = 64;
    do {
      ctx.font = `bold ${size}px "Courier New", Courier, monospace`;
      size -= 2;
    } while (ctx.measureText(text).width > w - 48 && size > 20);
    ctx.fillText(text, w / 2, h / 2 + 4);
  });
}

function makeMoonTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 256, (ctx, w, h) => {
    const rand = mulberry32(99);
    ctx.fillStyle = '#cfd7e2';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 30; i += 1) {
      const x = rand() * w;
      const y = rand() * h;
      const r = 8 + rand() * 38;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const alpha = 0.05 + rand() * 0.13;
      g.addColorStop(0, `rgba(86,100,122,${alpha})`);
      g.addColorStop(1, 'rgba(86,100,122,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

/* -------------------------------------------------------------------------- */
/* Flicker handles                                                            */
/* -------------------------------------------------------------------------- */

interface WindowLight {
  material: THREE.MeshBasicMaterial;
  base: THREE.Color;
  seed: number;
}

interface LampHandle {
  light: THREE.PointLight | null;
  bulb: THREE.MeshBasicMaterial;
  glow: THREE.SpriteMaterial;
  cone: THREE.MeshBasicMaterial;
  pool: THREE.MeshBasicMaterial;
  baseColor: THREE.Color;
  baseIntensity: number;
  seed: number;
  flicker: boolean;
  ruleLamp: boolean;
}

/* -------------------------------------------------------------------------- */
/* Scene builders                                                             */
/* -------------------------------------------------------------------------- */

function createR6Fallback(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'char_r6_rig_fallback';

  const hoodie = new THREE.MeshStandardMaterial({ color: 0x2a2d34, roughness: 0.9 });
  const pants = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.95 });
  const skin = new THREE.MeshStandardMaterial({
    color: 0xa8a18d,
    roughness: 0.78,
    emissive: 0x17150f,
    emissiveIntensity: 0.5,
  });
  const faceDark = new THREE.MeshBasicMaterial({ color: 0x050505 });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.15, 0.5), hoodie);
  torso.name = 'Torso';
  torso.position.y = 1.48;
  root.add(torso);

  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.92, 0.44), pants);
    leg.name = side < 0 ? 'LeftLeg' : 'RightLeg';
    leg.position.set(side * 0.27, 0.46, 0);
    root.add(leg);

    const armPivot = new THREE.Group();
    armPivot.name = side < 0 ? 'LeftArm' : 'RightArm';
    armPivot.position.set(side * 0.74, 2.0, 0);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.38, 1.12, 0.4), hoodie);
    arm.position.y = -0.55;
    armPivot.add(arm);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.36), skin);
    hand.position.y = -1.18;
    armPivot.add(hand);
    root.add(armPivot);
  }

  const headPivot = new THREE.Group();
  headPivot.name = 'Head';
  headPivot.position.set(0, 2.06, 0);
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.5, 18), skin);
  head.position.y = 0.26;
  headPivot.add(head);

  // hollow eyes + too-wide smile
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), faceDark);
    eye.scale.set(1, 1.55, 0.35);
    eye.position.set(side * 0.108, 0.335, 0.285);
    headPivot.add(eye);
  }
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.152, 0.017, 6, 20, Math.PI), faceDark);
  smile.rotation.z = Math.PI;
  smile.scale.set(1.05, 0.5, 0.4);
  smile.position.set(0, 0.25, 0.288);
  headPivot.add(smile);

  root.add(headPivot);
  return root;
}

function createSignBoard(
  ruleId: string,
  title: string,
  body: string,
  series: string,
  radialTex: THREE.Texture,
): THREE.Group {
  const group = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x1a1d20, roughness: 0.65, metalness: 0.5 });
  const postGeo = new THREE.BoxGeometry(0.08, 1.3, 0.08);
  for (const x of [-0.58, 0.58]) {
    const post = new THREE.Mesh(postGeo, metal);
    post.position.set(x, 0.65, -0.05);
    group.add(post);
  }
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.68, 2.18, 0.08), metal);
  frame.position.set(0, 2.26, -0.04);
  group.add(frame);

  const texture = makeSignTexture(ruleId, title, body, series);
  const panel = new THREE.Mesh(
    new THREE.PlaneGeometry(1.54, 2.04),
    new THREE.MeshBasicMaterial({ map: texture, color: 0xa7aca3 }),
  );
  panel.position.set(0, 2.26, 0.012);
  group.add(panel);

  // tiny warm glow behind the paper so it reads under the fog
  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: radialTex,
      color: 0xffc98a,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  glow.scale.set(3.4, 4.2, 1);
  glow.position.set(0, 2.26, -0.12);
  group.add(glow);

  return group;
}

function addPine(
  scene: THREE.Scene,
  x: number,
  z: number,
  scale: number,
  material: THREE.Material,
): void {
  const group = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * scale, 0.18 * scale, 2.2 * scale, 6), material);
  trunk.position.y = 1.1 * scale;
  group.add(trunk);
  for (let i = 0; i < 3; i += 1) {
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry((1.5 - i * 0.35) * scale, 2.3 * scale, 7),
      material,
    );
    cone.position.y = (2.4 + i * 1.15) * scale;
    group.add(cone);
  }
  group.position.set(x, 0, z);
  scene.add(group);
}

/* -------------------------------------------------------------------------- */
/* Main town factory                                                          */
/* -------------------------------------------------------------------------- */

export function createTown(episode: EpisodeConfig): Town {
  const scene = new THREE.Scene();
  const fogColor = new THREE.Color(0x0a0f16);
  scene.background = fogColor;
  scene.fog = new THREE.FogExp2(fogColor.getHex(), 0.024);

  const radialTex = makeRadialTexture();
  // 4-sided cone pre-rotated so its square footprint is axis-aligned before scaling.
  const pyramidGeo = new THREE.ConeGeometry(1, 1, 4);
  pyramidGeo.rotateY(Math.PI / 4);

  // --- Ambient / moon lighting --------------------------------------------
  const hemi = new THREE.HemisphereLight(0x2a3c56, 0x05070a, 0.6);
  scene.add(hemi);
  const moonLight = new THREE.DirectionalLight(0x8ea8d8, 0.5);
  moonLight.position.set(-10, 18, 12);
  scene.add(moonLight);

  // --- Moon + halo ---------------------------------------------------------
  const moonPos = new THREE.Vector3(-13, 26, -72);
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(3.9, 24, 16),
    new THREE.MeshBasicMaterial({ map: makeMoonTexture(), color: 0xaebbcb, fog: false }),
  );
  moon.position.copy(moonPos);
  scene.add(moon);
  const moonHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: radialTex,
      color: 0x8fa8cc,
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }),
  );
  moonHalo.position.copy(moonPos);
  moonHalo.scale.set(34, 34, 1);
  scene.add(moonHalo);

  // --- Ground, road, sidewalks --------------------------------------------
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x121617, roughness: 1 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, 0, -45);
  scene.add(ground);

  const roadMat = new THREE.MeshStandardMaterial({
    color: 0x0b0d10,
    roughness: 0.52,
    metalness: 0.18,
  });
  const road = new THREE.Mesh(new THREE.PlaneGeometry(8, 190), roadMat);
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0.02, -45);
  scene.add(road);

  const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0x22272b, roughness: 0.95 });
  for (const side of [-1, 1]) {
    const walk = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.14, 190), sidewalkMat);
    walk.position.set(side * 5.2, 0.07, -45);
    scene.add(walk);
  }

  const dashGeo = new THREE.PlaneGeometry(0.15, 2.0);
  const dashMat = new THREE.MeshStandardMaterial({ color: 0x8b8668, roughness: 0.8 });
  for (let z = 14; z > -110; z -= 6.5) {
    const dash = new THREE.Mesh(dashGeo, dashMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(0, 0.034, z);
    scene.add(dash);
  }

  // --- Flickering data ------------------------------------------------------
  const flickerWindows: WindowLight[] = [];
  const lamps: LampHandle[] = [];

  // --- Houses ---------------------------------------------------------------
  const addGenericHouse = (
    x: number,
    z: number,
    side: 'left' | 'right',
    seed: number,
    width = 8.2,
    depth = 7.2,
    height = 5.2,
  ): void => {
    const rand = mulberry32(seed);
    const group = new THREE.Group();
    const wallShade = [0x1b1f24, 0x201d1a, 0x181d1c, 0x1d1c22][Math.floor(rand() * 4)];
    const wallMat = new THREE.MeshStandardMaterial({ color: wallShade, roughness: 0.95 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x121418, roughness: 0.85, flatShading: true });
    const body = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), wallMat);
    body.position.y = height / 2;
    group.add(body);

    const roofHeight = height * 0.44;
    const roof = new THREE.Mesh(pyramidGeo, roofMat);
    roof.scale.set((width / 2 + 0.35) * Math.SQRT2, roofHeight, (depth / 2 + 0.35) * Math.SQRT2);
    roof.position.y = height + roofHeight / 2;
    group.add(roof);

    const palette = [0xffb469, 0xffc98a, 0x9bd7a3, 0xa9c6e8];
    const floors = height > 4.8 ? [1.75, 4.05] : [1.85];
    const columns = [-width * 0.27, width * 0.27];
    for (const floorY of floors) {
      for (const cx of columns) {
        const ww = 0.95;
        const wh = 1.2;
        const frame = new THREE.Mesh(
          new THREE.PlaneGeometry(ww + 0.16, wh + 0.16),
          new THREE.MeshBasicMaterial({ color: 0x050607 }),
        );
        frame.position.set(cx, floorY, depth / 2 + 0.02);
        group.add(frame);
        const lit = rand() < 0.5;
        const base = new THREE.Color(lit ? palette[Math.floor(rand() * palette.length)] : 0x04060a);
        if (lit) base.multiplyScalar(0.42 + rand() * 0.3);
        const material = new THREE.MeshBasicMaterial({ color: base.clone() });
        const pane = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), material);
        pane.position.set(cx, floorY, depth / 2 + 0.03);
        group.add(pane);
        if (lit) {
          flickerWindows.push({ material, base: base.clone(), seed: rand() * 100 });
        }
      }
    }

    // front door
    const door = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 2.0),
      new THREE.MeshStandardMaterial({ color: 0x17120e, roughness: 0.85 }),
    );
    door.position.set(rand() < 0.5 ? -width * 0.06 : width * 0.06, 1.0, depth / 2 + 0.025);
    group.add(door);

    const frontX = side === 'left' ? -Math.abs(x) : Math.abs(x);
    group.position.set(frontX, 0, z);
    group.rotation.y = side === 'left' ? Math.PI / 2 : -Math.PI / 2;
    scene.add(group);
  };

  const leftZ = [2, -8, -18, -28, -38, -48, -59, -70, -82];
  leftZ.forEach((z, i) => addGenericHouse(-11.0, z, 'left', 100 + i * 13, 8.0 + hash1(i) * 0.8));
  const rightZ = [2, -7.5, -17, -26.5, -36, -45.5, -66, -76.5];
  rightZ.forEach((z, i) => addGenericHouse(11.0, z, 'right', 300 + i * 17, 8.0 + hash1(i + 5) * 0.8));

  // --- Special house for Rule 3 (door + porch light) -----------------------
  let porchLight: LampHandle | null = null;
  {
    const group = new THREE.Group();
    const width = 8.6;
    const depth = 8.4;
    const height = 5.6;
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x231e1a, roughness: 0.95 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x101216, roughness: 0.85, flatShading: true });
    const body = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), wallMat);
    body.position.y = height / 2;
    group.add(body);
    const roofHeight = height * 0.46;
    const roof = new THREE.Mesh(pyramidGeo, roofMat);
    roof.scale.set((width / 2 + 0.4) * Math.SQRT2, roofHeight, (depth / 2 + 0.4) * Math.SQRT2);
    roof.position.y = height + roofHeight / 2;
    group.add(roof);

    const front = depth / 2;
    // door frame + door + panels + knob
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(1.42, 2.5, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x0d0e10, roughness: 0.8 }),
    );
    frame.position.set(0, 1.25, front + 0.03);
    group.add(frame);
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x2c1d14, roughness: 0.82 });
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.18, 2.3, 0.08), doorMat);
    door.position.set(0, 1.15, front + 0.09);
    group.add(door);
    for (const py of [0.55, 1.7]) {
      const panel = new THREE.Mesh(
        new THREE.PlaneGeometry(0.78, 0.78),
        new THREE.MeshStandardMaterial({ color: 0x1e140d, roughness: 0.9 }),
      );
      panel.position.set(0, py, front + 0.135);
      group.add(panel);
    }
    const knob = new THREE.Mesh(
      new THREE.SphereGeometry(0.045, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x9a8350, roughness: 0.4, metalness: 0.7 }),
    );
    knob.position.set(0.42, 1.12, front + 0.15);
    group.add(knob);

    // porch overhang
    const overhang = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.12, 1.1), roofMat);
    overhang.position.set(0, 3.55, front + 0.55);
    group.add(overhang);
    for (const px of [-1.12, 1.12]) {
      const post = new THREE.Mesh(
        new THREE.BoxGeometry(0.09, 3.5, 0.09),
        new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.8 }),
      );
      post.position.set(px, 1.75, front + 1.0);
      group.add(post);
    }

    // windows: ground flanking + upper floor
    const rand = mulberry32(777);
    const palette = [0xffb469, 0xffc98a, 0x9bd7a3];
    const windowSpecs: Array<[number, number, boolean]> = [
      [-2.7, 1.85, true],
      [2.7, 1.85, true],
      [-2.2, 4.15, false],
      [0, 4.15, true],
      [2.2, 4.15, false],
    ];
    for (const [wx, wy, lit] of windowSpecs) {
      const wf = new THREE.Mesh(
        new THREE.PlaneGeometry(1.12, 1.36),
        new THREE.MeshBasicMaterial({ color: 0x050607 }),
      );
      wf.position.set(wx, wy, front + 0.02);
      group.add(wf);
      const base = new THREE.Color(lit ? palette[Math.floor(rand() * palette.length)] : 0x030507);
      if (lit) base.multiplyScalar(0.4 + rand() * 0.25);
      const mat = new THREE.MeshBasicMaterial({ color: base.clone() });
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 1.22), mat);
      pane.position.set(wx, wy, front + 0.032);
      group.add(pane);
      if (lit) flickerWindows.push({ material: mat, base: base.clone(), seed: rand() * 100 });
    }

    // lantern housing + glowing bulb + halo
    const lantern = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.3, 0.2),
      new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.6 }),
    );
    lantern.position.set(0, 3.14, front + 0.38);
    group.add(lantern);
    const porchColor = new THREE.Color(0xffb066);
    const bulbMat = new THREE.MeshBasicMaterial({ color: porchColor.clone() });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), bulbMat);
    bulb.position.set(0, 3.08, front + 0.44);
    group.add(bulb);
    const glowMat = new THREE.SpriteMaterial({
      map: radialTex,
      color: porchColor.clone(),
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const glow = new THREE.Sprite(glowMat);
    glow.scale.set(2.1, 2.1, 1);
    glow.position.set(0, 3.08, front + 0.5);
    group.add(glow);

    // steps in front of the door (local +Z = world -X)
    const stepMat = new THREE.MeshStandardMaterial({ color: 0x25292c, roughness: 0.95 });
    const step = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.16, 0.9), stepMat);
    step.position.set(0, 0.08, front + 0.75);
    group.add(step);

    group.position.set(11.2, 0, -54.8);
    group.rotation.y = -Math.PI / 2;
    scene.add(group);

    // world position of the porch bulb: local (0, 3.08, front + 0.44) -> (11.2 - (front+0.44), 3.08, -54.8)
    const bulbWorld = new THREE.Vector3(11.2 - (front + 0.44), 3.08, -54.8);
    const light = new THREE.PointLight(porchColor.getHex(), 32, 16, 2);
    light.position.copy(bulbWorld);
    scene.add(light);
    porchLight = {
      light,
      bulb: bulbMat,
      glow: glowMat,
      cone: new THREE.MeshBasicMaterial(),
      pool: new THREE.MeshBasicMaterial(),
      baseColor: porchColor.clone(),
      baseIntensity: 32,
      seed: 42.42,
      flicker: true,
      ruleLamp: false,
    };
  }

  // --- Street lamps ---------------------------------------------------------
  const addLamp = (
    poleX: number,
    z: number,
    armDir: 1 | -1,
    realLight: boolean,
    flicker: boolean,
    ruleLamp: boolean,
    seed: number,
    colorHex = 0xffb15c,
  ): void => {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x14171a, roughness: 0.6, metalness: 0.5 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.1, 4.7, 8), poleMat);
    pole.position.set(poleX, 2.35, z);
    scene.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.07, 0.07), poleMat);
    arm.position.set(poleX + armDir * 0.57, 4.66, z);
    scene.add(arm);
    const headX = poleX + armDir * 1.08;
    const housing = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.14, 0.28),
      new THREE.MeshStandardMaterial({ color: 0x101214, roughness: 0.6 }),
    );
    housing.position.set(headX, 4.6, z);
    scene.add(housing);

    const baseColor = new THREE.Color(colorHex);
    const bulbMat = new THREE.MeshBasicMaterial({ color: baseColor.clone() });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 8), bulbMat);
    bulb.position.set(headX, 4.5, z);
    scene.add(bulb);

    const glowMat = new THREE.SpriteMaterial({
      map: radialTex,
      color: baseColor.clone(),
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const glow = new THREE.Sprite(glowMat);
    glow.scale.set(2.8, 2.8, 1);
    glow.position.set(headX, 4.45, z);
    scene.add(glow);

    const coneMat = new THREE.MeshBasicMaterial({
      color: baseColor.clone(),
      transparent: true,
      opacity: 0.032,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
    });
    const cone = new THREE.Mesh(new THREE.ConeGeometry(2.7, 4.5, 20, 1, true), coneMat);
    cone.position.set(headX, 4.5 - 2.25, z);
    scene.add(cone);

    const poolMat = new THREE.MeshBasicMaterial({
      map: radialTex,
      color: baseColor.clone(),
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: true,
    });
    const pool = new THREE.Mesh(new THREE.CircleGeometry(3.3, 28), poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(headX, 0.045, z);
    scene.add(pool);

    let light: THREE.PointLight | null = null;
    if (realLight) {
      light = new THREE.PointLight(colorHex, 55, 26, 2);
      light.position.set(headX, 4.35, z);
      scene.add(light);
    }
    lamps.push({
      light,
      bulb: bulbMat,
      glow: glowMat,
      cone: coneMat,
      pool: poolMat,
      baseColor: baseColor.clone(),
      baseIntensity: 55,
      seed,
      flicker,
      ruleLamp,
    });
  };

  addLamp(-3.7, -11.8, 1, true, true, true, 1.1); // rule 1 hero lamp
  addLamp(3.7, -17.6, -1, true, false, false, 2.3);
  addLamp(-3.7, -27.4, 1, true, true, false, 3.7);
  addLamp(3.7, -38.8, -1, true, false, false, 4.9); // bus stop, behind sign 2
  addLamp(-3.7, -43.0, 1, false, false, false, 5.2);
  addLamp(3.7, -57.8, -1, true, true, false, 6.6); // rule 3 sign
  addLamp(-3.7, -61.0, 1, false, false, false, 7.4);
  addLamp(3.7, -70.0, -1, false, false, false, 8.1);
  addLamp(-3.7, -76.0, 1, false, false, false, 9.3);

  // --- Rule signs (procedural fallback; replaceable by sign_rule_XX.glb) ---
  const series = episode.series ?? 'In This Town';
  const signAnchors = [
    { x: -4.38, z: -11.4, rotY: 0.273 },
    { x: 3.72, z: -35.2, rotY: -0.316 },
    { x: 4.3, z: -57.0, rotY: -0.265 },
  ];
  const signEntries = new Map<string, { anchor: THREE.Group; procedural: THREE.Group }>();

  episode.rules.forEach((rule, index) => {
    const ruleId = rule.rule_id ?? `rule_${String(index + 1).padStart(2, '0')}`;
    const title = rule.title ?? `RULE ${String(index + 1).padStart(2, '0')}`;
    const subtitle = rule.subtitle_text ?? rule.vo_line;
    const parts = subtitle.split('\n');
    const body = parts.length > 1 ? parts.slice(1).join(' ') : subtitle;
    const anchorSpec = signAnchors[index] ?? {
      x: index % 2 === 0 ? -4.38 : 4.3,
      z: -11.4 - index * 13.5,
      rotY: 0.2,
    };
    const anchor = new THREE.Group();
    anchor.position.set(anchorSpec.x, 0, anchorSpec.z);
    anchor.rotation.y = anchorSpec.rotY;
    const procedural = createSignBoard(ruleId, title, body, series, radialTex);
    anchor.add(procedural);
    scene.add(anchor);

    const entry = { anchor, procedural };
    const keys = [
      rule.sign_model,
      `sign_${ruleId}`,
      `sign_rule_${String(index + 1).padStart(2, '0')}`,
    ];
    for (const key of keys) {
      if (key) signEntries.set(key, entry);
    }
  });

  // --- Bus stop + the 2:13 AM bus (Rule 2 set piece) ------------------------
  let waveArm: THREE.Group | null = null;
  let busSignMat: THREE.MeshBasicMaterial | null = null;
  {
    // shelter on right sidewalk
    const shelter = new THREE.Group();
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x1a1e21, roughness: 0.6, metalness: 0.5 });
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.1, 3.4), frameMat);
    roof.position.set(5.45, 2.55, -39.6);
    shelter.add(roof);
    for (const [px, pz] of [
      [4.7, -38.1],
      [4.7, -41.1],
      [6.1, -38.1],
      [6.1, -41.1],
    ] as Array<[number, number]>) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.55, 0.08), frameMat);
      post.position.set(px, 1.275, pz);
      shelter.add(post);
    }
    const backGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 1.9),
      new THREE.MeshStandardMaterial({
        color: 0x0c1216,
        roughness: 0.15,
        metalness: 0.4,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
      }),
    );
    backGlass.rotation.y = -Math.PI / 2;
    backGlass.position.set(6.12, 1.35, -39.6);
    shelter.add(backGlass);

    const bench = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.09, 2.4),
      new THREE.MeshStandardMaterial({ color: 0x2a2016, roughness: 0.85 }),
    );
    bench.position.set(5.75, 0.62, -39.6);
    shelter.add(bench);

    // glowing timetable panel facing the road
    const adTex = makeBusAdTexture();
    const ad = new THREE.Mesh(
      new THREE.PlaneGeometry(1.35, 1.9),
      new THREE.MeshBasicMaterial({ map: adTex, color: 0xb7beb4 }),
    );
    ad.rotation.y = -Math.PI / 2;
    ad.position.set(5.25, 1.55, -39.6);
    shelter.add(ad);
    scene.add(shelter);

    // bus body
    const bus = new THREE.Group();
    const busX = 2.2;
    const busFrontZ = -38.5;
    const busLength = 9.0;
    const busCenterZ = busFrontZ - busLength / 2;
    const busBodyMat = new THREE.MeshStandardMaterial({
      color: 0x1b222b,
      roughness: 0.55,
      metalness: 0.35,
    });
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.5, 3.0, busLength), busBodyMat);
    body.position.set(busX, 1.75, busCenterZ);
    bus.add(body);
    // roof strip
    const roofStrip = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.16, busLength * 0.86),
      new THREE.MeshStandardMaterial({ color: 0x12161b, roughness: 0.7 }),
    );
    roofStrip.position.set(busX, 3.32, busCenterZ);
    bus.add(roofStrip);

    // wheels
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x060708, roughness: 0.9 });
    for (const wz of [busFrontZ - 1.6, busFrontZ - 7.2]) {
      for (const wx of [busX - 1.22, busX + 1.22]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.28, 16), wheelMat);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(wx, 0.5, wz);
        bus.add(wheel);
      }
    }

    // windshield (semi-transparent so silhouettes inside are barely visible)
    const windshield = new THREE.Mesh(
      new THREE.PlaneGeometry(2.1, 1.15),
      new THREE.MeshStandardMaterial({
        color: 0x020304,
        roughness: 0.12,
        metalness: 0.65,
        transparent: true,
        opacity: 0.72,
      }),
    );
    windshield.position.set(busX, 2.08, busFrontZ + 0.015);
    bus.add(windshield);

    // destination blind
    const destTex = makeBusDestinationTexture();
    busSignMat = new THREE.MeshBasicMaterial({ map: destTex, color: 0xcaa46a });
    const dest = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.36), busSignMat);
    dest.position.set(busX, 2.82, busFrontZ + 0.03);
    bus.add(dest);

    // dim headlights (mostly off, just pale glass)
    const lampGlass = new THREE.MeshBasicMaterial({ color: 0x5b5d55 });
    for (const lx of [busX - 0.85, busX + 0.85]) {
      const headlight = new THREE.Mesh(new THREE.CircleGeometry(0.15, 14), lampGlass);
      headlight.position.set(lx, 0.95, busFrontZ + 0.02);
      bus.add(headlight);
    }

    // pale face + waving hand behind the glass
    const paleMat = new THREE.MeshBasicMaterial({ color: 0xbab4a2 });
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 10), paleMat);
    face.scale.set(0.9, 1.15, 0.5);
    face.position.set(busX - 0.45, 2.12, busFrontZ - 0.22);
    bus.add(face);

    waveArm = new THREE.Group();
    waveArm.position.set(busX + 0.38, 1.72, busFrontZ - 0.2);
    const upperArm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.52, 0.06), paleMat);
    upperArm.position.y = 0.26;
    waveArm.add(upperArm);
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.06), paleMat);
    palm.position.y = 0.58;
    waveArm.add(palm);
    bus.add(waveArm);

    // side windows: painted black
    const blackGlass = new THREE.MeshStandardMaterial({
      color: 0x010203,
      roughness: 0.1,
      metalness: 0.7,
    });
    for (let i = 0; i < 5; i += 1) {
      const sideWin = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 1.05), blackGlass);
      sideWin.rotation.y = -Math.PI / 2;
      sideWin.position.set(busX - 1.26, 2.15, busFrontZ - 1.35 - i * 1.55);
      bus.add(sideWin);
    }
    scene.add(bus);
  }

  // --- Distant pines for skyline depth --------------------------------------
  const pineMat = new THREE.MeshStandardMaterial({ color: 0x0b1210, roughness: 1 });
  const pineSpots: Array<[number, number, number]> = [
    [-15, -6, 1.5],
    [-16, -24, 1.8],
    [15.5, -12, 1.6],
    [16, -33, 1.5],
    [-15.5, -46, 1.7],
    [16, -62, 1.9],
    [-16, -68, 1.7],
    [15, -82, 1.8],
  ];
  for (const [px, pz, ps] of pineSpots) addPine(scene, px, pz, ps, pineMat);

  // --- Drifting fog sheets ---------------------------------------------------
  const fogSheets: Array<{ mesh: THREE.Mesh; material: THREE.MeshBasicMaterial; baseX: number; baseOpacity: number; seed: number }> = [];
  const fogPositions = [
    { z: -15, y: 2.6, s: 1.0, o: 0.075 },
    { z: -25, y: 2.1, s: 1.15, o: 0.065 },
    { z: -36, y: 2.9, s: 1.25, o: 0.08 },
    { z: -49, y: 2.4, s: 1.3, o: 0.07 },
    { z: -64, y: 3.2, s: 1.5, o: 0.07 },
  ];
  fogPositions.forEach((spec, i) => {
    const mat = new THREE.MeshBasicMaterial({
      map: radialTex,
      color: 0x93a8c2,
      transparent: true,
      opacity: spec.o,
      depthWrite: false,
      fog: false,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(30 * spec.s, 9 * spec.s), mat);
    mesh.position.set((i % 2 === 0 ? -1 : 1) * 2.5, spec.y, spec.z);
    mesh.renderOrder = 2;
    scene.add(mesh);
    fogSheets.push({ mesh, material: mat, baseX: mesh.position.x, baseOpacity: spec.o, seed: i * 3.7 + 1.3 });
  });

  // --- Character -------------------------------------------------------------
  const characterRoot = new THREE.Group();
  characterRoot.name = 'char_r6_rig';
  scene.add(characterRoot);
  const fallbackChar = createR6Fallback();
  characterRoot.add(fallbackChar);
  let characterHead: THREE.Object3D | null = fallbackChar.getObjectByName('Head') ?? null;

  // --- Camera presets --------------------------------------------------------
  const presets: Record<string, CameraPreset> = {
    cam_anchor_intro: {
      position: new THREE.Vector3(0.6, 1.9, 9.2),
      target: new THREE.Vector3(0.2, 3.1, -18.0),
      fov: 66,
      roll: 0.0,
      dolly: 0.12,
    },
    cam_anchor_01: {
      position: new THREE.Vector3(-2.7, 1.55, -5.4),
      target: new THREE.Vector3(-3.35, 2.02, -12.0),
      fov: 64,
      roll: 0.015,
      dolly: 0.05,
    },
    cam_anchor_02: {
      position: new THREE.Vector3(1.2, 1.5, -27.5),
      target: new THREE.Vector3(1.9, 2.0, -34.5),
      fov: 64,
      roll: -0.02,
      dolly: 0.05,
    },
    cam_anchor_03: {
      position: new THREE.Vector3(1.8, 1.55, -47.8),
      target: new THREE.Vector3(5.0, 1.95, -54.6),
      fov: 64,
      roll: 0.018,
      dolly: 0.05,
    },
    cam_anchor_outro: {
      position: new THREE.Vector3(0.3, 4.2, 2.0),
      target: new THREE.Vector3(0.3, 1.3, -18.0),
      fov: 62,
      roll: -0.012,
      dolly: 0.32,
    },
  };

  const characterSpots: Record<string, { x: number; z: number; rotY: number }> = {
    cam_anchor_intro: { x: 0.5, z: -21.5, rotY: 0 },
    cam_anchor_01: { x: -0.9, z: -16.8, rotY: -0.157 },
    cam_anchor_02: { x: 0.7, z: -35.4, rotY: 2.95 },
    cam_anchor_03: { x: 5.35, z: -54.0, rotY: -0.52 },
    cam_anchor_outro: { x: 0.4, z: -8.0, rotY: 0 },
  };

  // --- Per-frame update ------------------------------------------------------
  const update = (time: number, _frame: number, info: BeatInfo): void => {
    // lamps
    for (const lamp of lamps) {
      let f = 1;
      if (lamp.flicker) {
        const bucket = Math.floor(time * 9.0 + lamp.seed * 3.1);
        const n = hash1(bucket * 1.37 + lamp.seed * 7.13);
        if (n > 0.84) f *= 0.3 + 0.35 * hash1(time * 31.0 + lamp.seed);
      }
      if (lamp.ruleLamp && info.kind === 'rule' && info.ruleId === 'rule_01') {
        const l = info.local;
        const triple = pulse(l, 1.55, 0.1) + pulse(l, 2.0, 0.08) + pulse(l, 2.45, 0.11);
        f *= Math.max(0.06, 1 - 0.88 * Math.min(1, triple));
      }
      if (lamp.light) lamp.light.intensity = lamp.baseIntensity * f;
      lamp.bulb.color.copy(lamp.baseColor).multiplyScalar(0.25 + 0.75 * f);
      lamp.glow.opacity = 0.55 * f;
      lamp.cone.opacity = 0.032 * f;
      lamp.pool.opacity = 0.34 * f;
    }

    // porch light
    if (porchLight) {
      const bucket = Math.floor(time * 7.0 + 2.2);
      let f = 0.86 + 0.14 * hash1(bucket * 2.11 + 0.7);
      if (hash1(bucket * 1.73 + 5.1) > 0.8) f *= 0.28;
      if (info.kind === 'rule' && info.ruleId === 'rule_03') {
        const l = info.local;
        const knockPulse = pulse(l, 0.95, 0.09) + pulse(l, 2.15, 0.09) + pulse(l, 7.2, 0.4);
        f *= Math.max(0.15, 1 - 0.6 * Math.min(1, knockPulse));
      }
      if (porchLight.light) porchLight.light.intensity = porchLight.baseIntensity * f;
      porchLight.bulb.color.copy(porchLight.baseColor).multiplyScalar(0.25 + 0.75 * f);
      porchLight.glow.opacity = 0.75 * f;
    }

    // windows
    for (const win of flickerWindows) {
      const step = Math.floor(time * 2.6 + win.seed * 11.0);
      let f = 0.82 + 0.18 * hash1(step * 1.3 + win.seed);
      if (hash1(step * 1.91 + win.seed * 3.3) > 0.8) f *= 0.25;
      win.material.color.copy(win.base).multiplyScalar(f);
    }

    // fog sheets
    for (const sheet of fogSheets) {
      sheet.mesh.position.x = sheet.baseX + Math.sin(time * 0.055 + sheet.seed) * 2.4;
      sheet.material.opacity = sheet.baseOpacity * (0.82 + 0.18 * Math.sin(time * 0.12 + sheet.seed * 2.0));
    }

    // bus waving passenger + destination flicker
    if (waveArm) {
      const beatWave =
        info.kind === 'rule' && info.ruleId === 'rule_02'
          ? 0.55 + 0.45 * Math.min(1, Math.max(0, (info.local - 4.0) / 2.0))
          : 0.55;
      waveArm.rotation.z = -0.2 + Math.sin(time * 2.7) * 0.55 * beatWave;
      waveArm.rotation.x = 0.12 * Math.sin(time * 1.9 + 0.6);
    }
    if (busSignMat) {
      const s = 0.85 + 0.15 * hash1(Math.floor(time * 5.0) * 1.7 + 4.4);
      busSignMat.color.setRGB(0.79 * s, 0.64 * s, 0.41 * s);
    }

    // character placement + idle / twitch animation
    const spot = characterSpots[info.cameraPreset] ?? characterSpots.cam_anchor_01;
    characterRoot.position.set(spot.x, 0, spot.z);
    characterRoot.rotation.y = spot.rotY;
    fallbackChar.position.y = Math.sin(time * 1.15) * 0.006;
    if (characterHead) {
      const twitchPhase = (time + 1.37) % 4.7;
      const twitch = twitchPhase < 0.17 ? Math.sin((twitchPhase / 0.17) * Math.PI) : 0;
      characterHead.rotation.z = 0.035 * Math.sin(time * 0.7) + twitch * 0.45;
      characterHead.rotation.y = 0.05 * Math.sin(time * 0.43 + 1.0) - twitch * 0.2;
    } else {
      characterRoot.rotation.z = 0.008 * Math.sin(time * 0.8);
    }
  };

  // --- Optional GLB injection -------------------------------------------------
  const applyModel = (
    kind: 'character' | 'sign' | 'camera',
    key: string,
    object: THREE.Object3D,
  ): void => {
    if (kind === 'character') {
      fallbackChar.visible = false;
      object.updateMatrixWorld(true);
      characterRoot.add(object);
      characterHead = object.getObjectByName('Head') ?? null;
      return;
    }
    if (kind === 'sign') {
      const entry = signEntries.get(key);
      if (!entry) return;
      entry.procedural.visible = false;
      entry.anchor.add(object);
      return;
    }
    // camera anchor: position + forward (-Z) from the GLB root transform
    object.updateMatrixWorld(true);
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    object.matrixWorld.decompose(position, quaternion, new THREE.Vector3());
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(quaternion).multiplyScalar(10);
    const existing = presets[key];
    presets[key] = {
      position,
      target: position.clone().add(forward),
      fov: existing?.fov ?? 64,
      roll: existing?.roll ?? 0,
      dolly: existing?.dolly ?? 0.05,
    };
  };

  return { scene, presets, applyModel, update };
}
