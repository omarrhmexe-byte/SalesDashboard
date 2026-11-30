// The photo wormhole: the post-game film's "here's everything" rush. Every photo in MONTAGE_PHOTOS
// becomes a rounded, white-bordered card on the wall of a gently curving, slowly rotating spiral
// tunnel. The camera accelerates down it (speed lines, drifting stars, a radial motion blur, a warm
// grade), slows near the end, emerges into light and lands on her leaf-crown portrait.
//
//   prepareAtlas(srcs, { phone, portrait }) -> atlas   (start early: photos load progressively)
//   createWormhole(host, { atlas, phone })  -> { update(t), dispose(), info(), duration } | null
//
// It has its own WebGLRenderer on its own canvas (the game's renderer is untouched and paused while
// the film covers the screen). Photos are decoded with createImageBitmap, cover-cropped and
// downscaled into one or two 2048² atlases, so the whole tunnel is two instanced draw calls per
// atlas. dispose() frees every texture, geometry, material, render target and the GL context.
import * as THREE from 'three';

export const WORMHOLE_SECONDS = 12.5;

// ── the tunnel's path: shared by JS (camera) and GLSL (cards) ───────────────
const PATH = { a: 3.2, f1: 0.031, a2: 1.1, f2: 0.083, b: 2.4, f3: 0.046 };
function pathAt(s, v = new THREE.Vector3()) {
  return v.set(PATH.a * Math.sin(s * PATH.f1) + PATH.a2 * Math.sin(s * PATH.f2 + 1.3), PATH.b * Math.cos(s * PATH.f3) - PATH.b, -s);
}
const GLSL_PATH = `
vec3 pathP(float s) { return vec3(${PATH.a.toFixed(3)} * sin(s * ${PATH.f1.toFixed(4)}) + ${PATH.a2.toFixed(3)} * sin(s * ${PATH.f2.toFixed(4)} + 1.3), ${PATH.b.toFixed(3)} * cos(s * ${PATH.f3.toFixed(4)}) - ${PATH.b.toFixed(3)}, -s); }`;

// ── photo atlas, filled progressively ───────────────────────────────────────
const PALETTE = [['#8a1d2a', '#3a0f1a'], ['#a8741c', '#5a3a10'], ['#1f6a66', '#0f2f35'], ['#1b2b3d', '#0F1923'], ['#c8643b', '#5a2214']];

async function decode(src, signal) {
  if (typeof createImageBitmap === 'function') {
    const r = await fetch(src, { signal });
    const ct = r.headers.get('content-type') || '';
    if (!r.ok || /text\/html/i.test(ct)) throw new Error('missing');
    return createImageBitmap(await r.blob());
  }
  return new Promise((ok, bad) => { const im = new Image(); im.decoding = 'async'; im.onload = () => (im.naturalWidth ? ok(im) : bad(new Error('empty'))); im.onerror = bad; im.src = src; });
}
// draw `img` cover-cropped into (x, y, w, h); faces tend to sit in the upper half of these photos
function drawCover(ctx, img, x, y, w, h, focusY = 0.4) {
  const iw = img.width || img.naturalWidth, ih = img.height || img.naturalHeight;
  const k = Math.max(w / iw, h / ih), sw = w / k, sh = h / k;
  const sx = (iw - sw) / 2, sy = Math.max(0, Math.min(ih - sh, ih * focusY - sh / 2));
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

export function prepareAtlas(srcs, { phone = false, portrait = null } = {}) {
  const SIZE = 2048;
  const cw = phone ? 240 : 336, ch = phone ? 320 : 448; // 3:4 cells, ~512px class, small on phones
  const cols = Math.floor(SIZE / cw), rows = Math.floor(SIZE / ch), per = cols * rows;
  const n = srcs.length;
  const atlas = {
    srcs, n, cw, ch, cols, rows, per, size: SIZE,
    canvases: [], status: srcs.map(() => 'wait'), dirty: new Set(), loaded: 0, failed: 0,
    portrait: { src: portrait, canvas: null, status: portrait ? 'wait' : 'none', dirty: false },
    disposed: false,
  };
  const ac = typeof AbortController === 'function' ? new AbortController() : null;
  for (let a = 0; a < Math.ceil(n / per); a++) {
    const c = document.createElement('canvas'); c.width = SIZE; c.height = SIZE;
    const x = c.getContext('2d');
    x.fillStyle = '#120a0c'; x.fillRect(0, 0, SIZE, SIZE);
    for (let i = 0; i < per && a * per + i < n; i++) {
      // placeholder until the photo arrives: a warm gradient card
      const px = (i % cols) * cw, py = Math.floor(i / cols) * ch, [c0, c1] = PALETTE[(a * per + i) % PALETTE.length];
      const g = x.createLinearGradient(px, py, px + cw, py + ch); g.addColorStop(0, c0); g.addColorStop(1, c1);
      x.fillStyle = g; x.fillRect(px, py, cw, ch);
    }
    atlas.canvases.push(c);
  }
  const cellOf = (i) => ({ a: Math.floor(i / per), x: (i % per % cols) * cw, y: Math.floor((i % per) / cols) * ch });
  // when a photo is missing, its cell gets a copy of one that did load (so no card is ever blank)
  function patchFailed() {
    const ok = atlas.status.map((s, i) => (s === 'ok' ? i : -1)).filter((i) => i >= 0);
    if (!ok.length) return;
    atlas.status.forEach((s, i) => {
      if (s !== 'err') return;
      const from = cellOf(ok[(i * 7) % ok.length]), to = cellOf(i);
      atlas.canvases[to.a].getContext('2d').drawImage(atlas.canvases[from.a], from.x, from.y, cw, ch, to.x, to.y, cw, ch);
      atlas.status[i] = 'copied'; atlas.dirty.add(to.a);
    });
  }
  let next = 0, active = 0;
  const pump = () => {
    while (!atlas.disposed && active < 4 && next < n) {
      const i = next++; active++;
      decode(srcs[i], ac && ac.signal).then((img) => {
        if (atlas.disposed) { if (img.close) img.close(); return; }
        const c = cellOf(i);
        drawCover(atlas.canvases[c.a].getContext('2d'), img, c.x, c.y, cw, ch);
        if (img.close) img.close();
        atlas.status[i] = 'ok'; atlas.loaded++; atlas.dirty.add(c.a);
      }).catch(() => { if (!atlas.disposed) { atlas.status[i] = 'err'; atlas.failed++; } })
        .finally(() => { active--; if (!atlas.disposed && atlas.loaded + atlas.failed === n) patchFailed(); pump(); });
    }
  };
  pump();
  if (portrait) {
    decode(portrait, ac && ac.signal).then((img) => {
      if (atlas.disposed) { if (img.close) img.close(); return; }
      const c = document.createElement('canvas'); c.width = phone ? 576 : 768; c.height = phone ? 768 : 1024;
      drawCover(c.getContext('2d'), img, 0, 0, c.width, c.height, 0.45);
      if (img.close) img.close();
      atlas.portrait.canvas = c; atlas.portrait.status = 'ok'; atlas.portrait.dirty = true;
    }).catch(() => { atlas.portrait.status = 'err'; });
  }
  atlas.dispose = () => {
    if (atlas.disposed) return; atlas.disposed = true;
    try { if (ac) ac.abort(); } catch (e) { /* */ }
    for (const c of atlas.canvases) { c.width = c.height = 0; }
    if (atlas.portrait.canvas) atlas.portrait.canvas.width = atlas.portrait.canvas.height = 0;
    atlas.canvases.length = 0;
  };
  return atlas;
}

// ── shaders ─────────────────────────────────────────────────────────────────
const CARD_VS = `
precision highp float;
attribute vec4 aCard; // s along the tunnel, angle, atlas cell, seed
uniform float uTime, uSpin, uTilt, uR, uFar, uPad, uPhoto;
uniform vec2 uCard;
varying vec2 vP; varying float vFog, vCell, vSeed;
${GLSL_PATH}
void main() {
  vec2 q = position.xy * uCard * uPad;
  vec3 wp;
#ifdef SINGLE
  wp = (modelMatrix * vec4(q, 0.0, 1.0)).xyz;
  vCell = 0.0; vSeed = 0.37;
#else
  float s = aCard.x;
  vec3 c = pathP(s);
  vec3 T = normalize(pathP(s + 0.5) - pathP(s - 0.5));
  vec3 rgt = normalize(cross(T, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(rgt, T);
  float a = aCard.y + uTime * uSpin;
  vec3 radial = cos(a) * rgt + sin(a) * up;
  vec3 tang = -sin(a) * rgt + cos(a) * up;
  vec3 n = normalize(-radial * cos(uTilt) - T * sin(uTilt)); // faces inward, leaning back toward the camera
  vec3 Y = normalize(cross(tang, n));
  vec3 X = cross(Y, n);
  float roll = sin(uTime * 0.7 + aCard.w * 6.2832) * 0.1;
  vec3 X2 = cos(roll) * X + sin(roll) * Y, Y2 = -sin(roll) * X + cos(roll) * Y;
  wp = c + radial * uR + X2 * q.x + Y2 * q.y;
  vCell = aCard.z; vSeed = aCard.w;
#endif
  vP = q;
  vec4 mv = viewMatrix * vec4(wp, 1.0);
  gl_Position = projectionMatrix * mv;
  float d = -mv.z;
  vFog = smoothstep(uFar, uFar * 0.45, d) * smoothstep(-0.5, 1.5, d);
}`;

const CARD_FS = `
precision highp float;
uniform sampler2D uMap;
uniform vec2 uCard, uCellUV;
uniform float uCols, uRadius, uBorder, uGlow, uTime, uVis, uInset;
uniform vec3 uGlowCol;
varying vec2 vP; varying float vFog, vCell, vSeed;
float sdRound(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main() {
  float d = sdRound(vP, uCard * 0.5, uRadius);
#ifdef GLOW
  if (d <= 0.0) discard;
  float g = exp(-d * 9.0) * uGlow * vFog * uVis;
  gl_FragColor = vec4(uGlowCol * g, 0.0);
#else
  float aa = max(fwidth(d), 1e-4);
  float alpha = 1.0 - smoothstep(-aa, aa, d);
  if (alpha <= 0.01) discard;
  vec2 uv = clamp(vP / uCard + 0.5, 0.0, 1.0);
  uv = uv * (1.0 - 2.0 * uInset) + uInset;
  // the cell index arrives as an interpolated float: round it, or texels of the neighbouring photo leak in
  float ci = floor(vCell + 0.5);
  float row = floor((ci + 0.5) / uCols), col = ci - row * uCols;
  vec2 auv = vec2((col + uv.x) * uCellUV.x, 1.0 - (row + 1.0 - uv.y) * uCellUV.y);
  vec3 photo = texture2D(uMap, auv).rgb;
  float border = smoothstep(-uBorder - aa, -uBorder + aa, d);
  vec3 c = mix(photo, vec3(1.0, 0.975, 0.94), border);
  // a soft sheen sweeping across each card
  float sw = fract(uTime * 0.22 + vSeed) * 3.0 - 1.0;
  c += smoothstep(0.12, 0.0, abs(uv.x * 0.7 + uv.y * 0.5 - sw)) * 0.16;
  c *= mix(0.08, 1.0, vFog);
  gl_FragColor = vec4(c, alpha * uVis);
#endif
}`;

const STAR_VS = `
attribute vec4 aStar; // radius, angle, z0, seed
uniform float uTravel, uScale, uTime;
varying float vA;
void main() {
  float d = mod(aStar.z - uTravel * (0.55 + aStar.w * 0.6), 90.0) + 0.6;
  vec3 p = vec3(cos(aStar.y) * aStar.x, sin(aStar.y) * aStar.x, -d);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(uScale * (0.6 + aStar.w) / d, 1.0, 9.0);
  vA = smoothstep(90.0, 55.0, d) * smoothstep(0.6, 4.0, d) * (0.65 + 0.35 * sin(uTime * (2.0 + aStar.w * 4.0) + aStar.w * 40.0));
}`;
const STAR_FS = `
uniform float uAmt;
varying float vA;
void main() {
  vec2 c = gl_PointCoord - 0.5; float r = length(c);
  float a = smoothstep(0.5, 0.0, r); a *= a;
  gl_FragColor = vec4(vec3(1.0, 0.88, 0.68) * a * vA * uAmt, 0.0);
}`;

const LINE_VS = `
attribute vec4 aLine; // radius, angle, z0, seed
uniform float uTravel, uSpeed;
varying float vA;
void main() {
  float d = mod(aLine.z - uTravel * 1.4, 70.0) + 1.0;
  float len = 0.4 + uSpeed * (3.5 + aLine.w * 5.0);
  vec2 dir = vec2(cos(aLine.y), sin(aLine.y));
  vec2 tng = vec2(-dir.y, dir.x);
  float w = 0.018 + aLine.w * 0.03;
  vec3 p = vec3(dir * aLine.x + tng * position.x * w, -(d + position.y * len));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  vA = (1.0 - position.y) * smoothstep(70.0, 40.0, d) * smoothstep(1.0, 5.0, d);
}`;
const LINE_FS = `
uniform float uAmt;
varying float vA;
void main() { gl_FragColor = vec4(vec3(1.0, 0.84, 0.6) * vA * uAmt, 0.0); }`;

const SUN_FS = `
uniform float uAmt;
varying vec2 vUv;
void main() {
  float r = length(vUv - 0.5) * 2.0;
  float a = exp(-r * r * 5.5) + 0.35 * exp(-r * 2.6);
  gl_FragColor = vec4(vec3(1.0, 0.86, 0.62) * a * uAmt, 0.0);
}`;
const SIMPLE_VS = `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const POST_VS = `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const POST_FS = `
uniform sampler2D tScene;
uniform float uBlur, uLight, uFade, uEmerge, uAspect;
varying vec2 vUv;
void main() {
  vec2 c = vec2(0.5);
  vec2 dir = c - vUv;
  vec4 acc = vec4(0.0); float ws = 0.0;
  for (int i = 0; i < 9; i++) {
    float k = float(i) / 8.0, w = 1.0 - k * 0.65;
    acc += texture2D(tScene, vUv + dir * k * uBlur) * w; ws += w;
  }
  acc /= ws;
  float r = length((vUv - c) * vec2(uAspect, 1.0));
  vec3 bgDark = mix(vec3(0.13, 0.05, 0.06), vec3(0.012, 0.008, 0.016), smoothstep(0.0, 0.85, r));
  vec3 bgLight = mix(vec3(1.0, 0.9, 0.7), vec3(0.93, 0.52, 0.36), smoothstep(0.05, 1.1, r));
  vec3 col = acc.rgb + mix(bgDark, bgLight, uEmerge) * (1.0 - clamp(acc.a, 0.0, 1.0));
  // warm grade: a touch of saturation, plum shadows, golden highlights
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(l), col, 1.1);
  col *= mix(vec3(0.95, 0.84, 0.92), vec3(1.07, 0.98, 0.84), smoothstep(0.0, 0.75, l));
  col += vec3(0.02, 0.008, 0.0);
  // the light at the end
  vec3 lc = vec3(1.0, 0.94, 0.82);
  col = mix(col, lc, uLight) + lc * uLight * 0.25 * (1.0 - r);
  col *= mix(1.0, smoothstep(1.1, 0.3, r), 0.6 * (1.0 - 0.6 * uEmerge));
  gl_FragColor = vec4(col * uFade, 1.0);
}`;

// additive light that leaves the alpha channel alone (alpha marks "photo here" for the background)
const ADD = { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };

// ── the camera's speed over time (normalised; integrated into a distance table) ──
const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const T_LAND = 10.6;
function speedShape(t) {
  if (t < 1.0) return 0.07;
  if (t < 3.4) return 0.07 + 0.93 * ss(1.0, 3.4, t);
  if (t < 8.2) return 1 + 0.06 * Math.sin((t - 3.4) * 2.1);
  if (t < T_LAND) return 0.5 + 0.5 * Math.cos(Math.PI * (t - 8.2) / (T_LAND - 8.2));
  return 0;
}

export function createWormhole(host, { atlas, phone = false } = {}) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, depth: true, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  } catch (e) { return null; }
  if (!renderer || !renderer.getContext()) return null;
  const canvas = renderer.domElement;
  canvas.className = 'wh-canvas';
  host.appendChild(canvas);
  const pr = Math.min(window.devicePixelRatio || 1, phone ? 1 : 1.5);
  renderer.setPixelRatio(pr);
  renderer.setClearColor(0x000000, 0);
  renderer.autoClear = true;

  const VMAX = phone ? 28 : 30, DS = phone ? 0.5 : 0.42, PER_TURN = 7, TWIST = 0.1; // TWIST curls the rings into a spiral
  // distance table
  const STEP = 1 / 240, table = [0];
  for (let t = STEP, s = 0; t <= T_LAND + STEP; t += STEP) { s += speedShape(t) * VMAX * STEP; table.push(s); }
  const S_STOP = table[table.length - 1];
  const sAt = (t) => {
    if (t >= T_LAND) return S_STOP + (t - T_LAND) * 0.14;
    const f = Math.max(0, t) / STEP, i = Math.floor(f), k = f - i;
    return (table[i] ?? S_STOP) * (1 - k) + (table[i + 1] ?? S_STOP) * k;
  };
  const LAND_DIST = 2.95, S_PORTRAIT = S_STOP + LAND_DIST, S_END = S_STOP - 2;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, 1, 0.05, 160);
  scene.add(camera);
  const disposables = [];
  const keep = (x) => { disposables.push(x); return x; };

  // cards: one InstancedMesh per atlas for the photos, one for their glow (same geometry/attributes)
  const CARD = new THREE.Vector2(1.5, 2.0);
  const nPhotos = atlas ? atlas.n : 0;
  const texs = (atlas ? atlas.canvases : []).map((c) => {
    const t = keep(new THREE.CanvasTexture(c));
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.anisotropy = 1; t.colorSpace = THREE.NoColorSpace;
    return t;
  });
  if (atlas) { atlas.dirty.clear(); atlas.portrait.dirty = false; } // the first upload takes the canvases as they are now
  const shared = {
    uTime: { value: 0 }, uSpin: { value: 0.16 }, uTilt: { value: 0.95 }, uR: { value: 3.5 }, uFar: { value: 78 },
    uCard: { value: CARD }, uRadius: { value: 0.12 }, uBorder: { value: 0.055 }, uGlow: { value: 0.4 },
    uGlowCol: { value: new THREE.Color(1.0, 0.72, 0.42) }, uVis: { value: 1 }, uPhoto: { value: 1 },
  };
  const meshes = [];
  if (atlas && nPhotos) {
    const cards = [];
    const count = Math.ceil((S_END + 6) / DS);
    for (let j = 0; j < count; j++) {
      const s = -6 + j * DS;
      const p = j % nPhotos; // story order, round and round: every photo appears again and again
      cards.push({ s, ang: j * (Math.PI * 2 / PER_TURN + TWIST) + Math.sin(j * 12.9898) * 0.06, a: Math.floor(p / atlas.per), cell: p % atlas.per, seed: (Math.sin(j * 78.233) * 43758.5453) % 1 });
    }
    texs.forEach((tex, a) => {
      const list = cards.filter((c) => c.a === a);
      if (!list.length) return;
      const geo = keep(new THREE.InstancedBufferGeometry());
      const base = new THREE.PlaneGeometry(1, 1);
      geo.index = base.index; geo.setAttribute('position', base.getAttribute('position')); geo.setAttribute('uv', base.getAttribute('uv'));
      base.dispose();
      const arr = new Float32Array(list.length * 4);
      list.forEach((c, i) => { arr.set([c.s, c.ang, c.cell, Math.abs(c.seed)], i * 4); });
      geo.setAttribute('aCard', new THREE.InstancedBufferAttribute(arr, 4));
      geo.instanceCount = list.length;
      const uni = { ...shared, uMap: { value: tex }, uCellUV: { value: new THREE.Vector2(atlas.cw / atlas.size, atlas.ch / atlas.size) }, uCols: { value: atlas.cols }, uInset: { value: 1.5 / atlas.cw }, uPad: { value: 1 } };
      const body = keep(new THREE.ShaderMaterial({ vertexShader: CARD_VS, fragmentShader: CARD_FS, uniforms: uni, transparent: true, depthWrite: true, side: THREE.DoubleSide }));
      const glow = keep(new THREE.ShaderMaterial({ vertexShader: CARD_VS, fragmentShader: CARD_FS, defines: { GLOW: 1 }, uniforms: { ...uni, uPad: { value: 1.5 } }, transparent: true, depthWrite: false, ...ADD, side: THREE.DoubleSide }));
      const m1 = new THREE.Mesh(geo, body), m2 = new THREE.Mesh(geo, glow);
      m1.frustumCulled = m2.frustumCulled = false; m1.renderOrder = 1; m2.renderOrder = 2;
      scene.add(m1, m2); meshes.push(m1, m2);
    });
  }

  // the portrait at the end of the tunnel (+ the light behind it)
  const pCanvas = document.createElement('canvas'); pCanvas.width = pCanvas.height = 4;
  { const x = pCanvas.getContext('2d'); x.fillStyle = '#c8643b'; x.fillRect(0, 0, 4, 4); }
  const pTex = keep(new THREE.CanvasTexture(atlas && atlas.portrait.canvas ? atlas.portrait.canvas : pCanvas));
  pTex.minFilter = THREE.LinearMipmapLinearFilter; pTex.colorSpace = THREE.NoColorSpace;
  let pHasPhoto = !!(atlas && atlas.portrait.canvas);
  const PCARD = new THREE.Vector2(1.8, 2.4);
  const pUni = { ...shared, uCard: { value: PCARD }, uRadius: { value: 0.1 }, uBorder: { value: 0.06 }, uGlow: { value: 1.1 }, uMap: { value: pTex }, uCellUV: { value: new THREE.Vector2(1, 1) }, uCols: { value: 1 }, uInset: { value: 0.002 }, uPad: { value: 1 }, uVis: { value: 1 } };
  const planeGeo = keep(new THREE.PlaneGeometry(1, 1));
  const pBody = keep(new THREE.ShaderMaterial({ vertexShader: CARD_VS, fragmentShader: CARD_FS, defines: { SINGLE: 1 }, uniforms: pUni, transparent: true, side: THREE.DoubleSide }));
  const pGlow = keep(new THREE.ShaderMaterial({ vertexShader: CARD_VS, fragmentShader: CARD_FS, defines: { SINGLE: 1, GLOW: 1 }, uniforms: { ...pUni, uPad: { value: 1.6 } }, transparent: true, depthWrite: false, ...ADD, side: THREE.DoubleSide }));
  const portrait = new THREE.Group();
  const pm1 = new THREE.Mesh(planeGeo, pBody), pm2 = new THREE.Mesh(planeGeo, pGlow);
  pm1.renderOrder = 1; pm2.renderOrder = 2; pm1.frustumCulled = pm2.frustumCulled = false;
  portrait.add(pm1, pm2); scene.add(portrait);
  const camEnd = pathAt(S_STOP);
  portrait.position.copy(pathAt(S_PORTRAIT));
  portrait.lookAt(camEnd);
  const sunMat = keep(new THREE.ShaderMaterial({ vertexShader: SIMPLE_VS, fragmentShader: SUN_FS, uniforms: { uAmt: { value: 0 } }, transparent: true, depthWrite: false, ...ADD }));
  const sun = new THREE.Mesh(planeGeo, sunMat); sun.scale.setScalar(34); sun.renderOrder = 0;
  sun.position.copy(pathAt(S_PORTRAIT + 4)); sun.lookAt(camEnd); scene.add(sun);

  // stars and speed lines live in camera space
  const rnd = (() => { let a = 1234; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; })();
  const nStars = phone ? 380 : 700;
  const starGeo = keep(new THREE.BufferGeometry());
  const sp = new Float32Array(nStars * 3), sa = new Float32Array(nStars * 4);
  for (let i = 0; i < nStars; i++) { const inside = i % 3 !== 0; sa.set([inside ? 0.5 + rnd() * 2.6 : 5 + rnd() * 12, rnd() * Math.PI * 2, rnd() * 90, rnd()], i * 4); }
  starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  starGeo.setAttribute('aStar', new THREE.BufferAttribute(sa, 4));
  const starMat = keep(new THREE.ShaderMaterial({ vertexShader: STAR_VS, fragmentShader: STAR_FS, uniforms: { uTravel: { value: 0 }, uScale: { value: 60 }, uTime: shared.uTime, uAmt: { value: 1 } }, transparent: true, depthWrite: false, ...ADD }));
  const stars = new THREE.Points(starGeo, starMat); stars.frustumCulled = false; stars.renderOrder = 3; camera.add(stars);

  const nLines = phone ? 70 : 130;
  const lineGeo = keep(new THREE.InstancedBufferGeometry());
  lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0]), 3));
  lineGeo.setIndex([0, 1, 2, 2, 1, 3]);
  const la = new Float32Array(nLines * 4);
  for (let i = 0; i < nLines; i++) la.set([0.7 + rnd() * 2.6, rnd() * Math.PI * 2, rnd() * 70, rnd()], i * 4);
  lineGeo.setAttribute('aLine', new THREE.InstancedBufferAttribute(la, 4));
  lineGeo.instanceCount = nLines;
  const lineMat = keep(new THREE.ShaderMaterial({ vertexShader: LINE_VS, fragmentShader: LINE_FS, uniforms: { uTravel: { value: 0 }, uSpeed: { value: 0 }, uAmt: { value: 0 } }, transparent: true, depthWrite: false, ...ADD, side: THREE.DoubleSide }));
  const lines = new THREE.Mesh(lineGeo, lineMat); lines.frustumCulled = false; lines.renderOrder = 4; camera.add(lines);

  // post: radial motion blur + warm grade + the light
  const rt = keep(new THREE.WebGLRenderTarget(4, 4, { depthBuffer: true, stencilBuffer: false }));
  const postScene = new THREE.Scene(), postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const postGeo = keep(new THREE.PlaneGeometry(2, 2));
  const postMat = keep(new THREE.ShaderMaterial({ vertexShader: POST_VS, fragmentShader: POST_FS, depthTest: false, depthWrite: false, uniforms: { tScene: { value: rt.texture }, uBlur: { value: 0 }, uLight: { value: 0 }, uFade: { value: 0 }, uEmerge: { value: 0 }, uAspect: { value: 1 } } }));
  postScene.add(new THREE.Mesh(postGeo, postMat));

  function resize() {
    const w = Math.max(2, host.clientWidth || innerWidth), h = Math.max(2, host.clientHeight || innerHeight);
    renderer.setSize(w, h, false);
    const db = renderer.getDrawingBufferSize(new THREE.Vector2());
    rt.setSize(db.x, db.y);
    camera.aspect = w / h;
    // keep the landing portrait comfortably inside a narrow (portrait/phone) frame too
    camera.fov = w / h < 1 ? 78 : 62;
    camera.updateProjectionMatrix();
    postMat.uniforms.uAspect.value = w / h;
    starMat.uniforms.uScale.value = 60 * (db.y / 720);
  }
  resize();
  addEventListener('resize', resize);

  const tmp = new THREE.Vector3(), look = new THREE.Vector3(), pc = new THREE.Vector3();
  let lastUpload = -1, disposed = false, frames = 0;
  function uploads(now) {
    if (!atlas || atlas.disposed) return;
    if (atlas.dirty.size && now - lastUpload > 0.45) {
      lastUpload = now;
      atlas.dirty.forEach((a) => { if (texs[a]) texs[a].needsUpdate = true; });
      atlas.dirty.clear();
    }
    if (atlas.portrait.dirty && atlas.portrait.canvas) { atlas.portrait.dirty = false; pTex.image = atlas.portrait.canvas; pTex.needsUpdate = true; pHasPhoto = true; }
  }

  function update(t) {
    if (disposed) return;
    frames++;
    uploads(t);
    const s = sAt(t), v = speedShape(t);
    shared.uTime.value = t;
    pathAt(s, camera.position);
    // look ahead along the curve; in the last seconds, turn toward the portrait
    pathAt(s + 9, look);
    pc.copy(portrait.position);
    look.lerp(pc, ss(7.6, 10.2, t));
    let roll = 0.1 * Math.sin(t * 0.55) + (pathAt(s + 6, tmp).x - camera.position.x) * 0.04;
    roll += (0.03 - roll) * ss(9.4, 11.4, t); // settle almost level (a polaroid tilt) for the landing
    camera.up.set(Math.sin(roll), Math.cos(roll), 0);
    camera.lookAt(look);
    // the tunnel only exists up to its end (the cards stop where the light begins)
    const vis = 1 - ss(10.0, 10.35, t);
    shared.uVis.value = vis;
    meshes.forEach((m) => { m.visible = vis > 0.001; });
    pUni.uVis.value = 1;
    starMat.uniforms.uTravel.value = s; starMat.uniforms.uAmt.value = 0.55 + 0.45 * vis;
    lineMat.uniforms.uTravel.value = s; lineMat.uniforms.uSpeed.value = v; lineMat.uniforms.uAmt.value = v * vis * 0.9;
    sunMat.uniforms.uAmt.value = 0.25 + ss(5.5, 10.2, t) * 1.4 * (1 - 0.45 * ss(10.4, 11.6, t));
    const light = ss(9.35, 10.25, t) * (1 - ss(10.45, 11.7, t)) * 0.93;
    const pu = postMat.uniforms;
    pu.uBlur.value = 0.05 * v * vis;
    pu.uLight.value = light;
    pu.uEmerge.value = ss(10.05, 10.4, t);
    pu.uFade.value = ss(0, 0.9, t);
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(postScene, postCam);
  }

  function info() {
    return { memory: { ...renderer.info.memory }, render: { ...renderer.info.render }, programs: (renderer.info.programs || []).length, pixelRatio: pr, cards: meshes.reduce((n, m, i) => n + (i % 2 ? 0 : m.geometry.instanceCount), 0), atlases: texs.length, loaded: atlas ? atlas.loaded : 0, failed: atlas ? atlas.failed : 0, portrait: pHasPhoto, frames, disposed };
  }

  let after = null;
  function dispose() {
    if (disposed) return after;
    disposed = true;
    removeEventListener('resize', resize);
    scene.traverse((o) => { if (o.isMesh || o.isPoints) o.geometry && o.geometry.dispose(); });
    disposables.forEach((d) => { try { d.dispose(); } catch (e) { /* */ } });
    renderer.renderLists.dispose();
    after = { ...renderer.info.memory };
    renderer.dispose();
    try { renderer.forceContextLoss(); } catch (e) { /* */ }
    canvas.remove();
    canvas.width = canvas.height = 1;
    if (atlas) atlas.dispose();
    return after;
  }

  return {
    update, dispose, info, duration: WORMHOLE_SECONDS, canvas,
    get photoCount() { return atlas ? atlas.n - atlas.failed : 0; },
    get disposed() { return disposed; },
    get afterDispose() { return after; },
  };
}
