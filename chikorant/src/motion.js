// Motion-graphics layout for a friend slide (config.js: slide.motion; used by slideshow.js).
//
// A short, hand-built piece: the friend's own spoken words are the type (each word lands on its timestamp in
// the voice excerpt), the photos move under a slow camera, and a marker layer scribbles on them. Everything is
// a pure function of the slide clock `t` (seconds since the slide started), so F.hold / F.goto behave and
// nothing needs a timer. The voice excerpt starts LEAD seconds after the slide does; every `t` in the config
// is seconds into the excerpt unless it is a shot/ink time (those are slide seconds, flagged below).
//
// config shape (all optional except shots[0] and words):
//   shots:   [{ src, at, pos, wipe: 'left'|'up'|'down', cam: [[scale,x%,y%],[scale,x%,y%]], ink: [stroke], labels: [label] }]
//              `at` = slide seconds when the shot cuts in (snapped to the score's beat if one is close).
//              Photos are cover-cropped into a 3:4 frame (`pos` = object-position); ink / label coordinates are in
//              that frame's 960 x 1280 space, so they stay glued to the picture while the camera moves.
//   cutouts: [{ pts, who: 'b'|'m', drift: [x%, y%, scale] }]  hand-traced outlines (% of the slide's own photo)
//   cutAt:   slide seconds when the last shot (the slide's own photo) match-cuts into the cut-out + keyboard stage
//   keys:    [[slide seconds, key 0..13, 'b'|'m']]  who presses which white key; the keyboard lights up in silence
//   groups:  [{ out, layer: 'front'|'top', scale, rows: [[word, t, kind, flag?]]}]  `out` is voice seconds
//              kinds: q quiet sans, s serif italic, b big, g big gold, e big ember, d doodle (the Cheeto)
//              flags: ul = hand underline, zig = scribble underline
//   route:   { t, d, label }   BLR -> AUH line drawn across the stage (slide seconds)
//   credit:  { t, kbOut }      when the keyboard leaves and the credit sets in (slide seconds)
//   end:     seconds the segment wants the slide to last
const LEAD = 0.9;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// cubic-bezier easing (same maths as CSS), so every motion here is a designed curve and none is linear
function bez(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = (u) => ((ax * u + bx) * u + cx) * u, Y = (u) => ((ay * u + by) * u + cy) * u, dX = (u) => (3 * ax * u + 2 * bx) * u + cx;
  return (x) => {
    if (x <= 0) return 0; if (x >= 1) return 1;
    let u = x;
    for (let i = 0; i < 8; i++) { const e = X(u) - x, d = dX(u); if (Math.abs(e) < 1e-5) break; if (Math.abs(d) < 1e-6) break; u -= e / d; }
    return Y(clamp(u));
  };
}
const EZ = { out: bez(0.16, 1, 0.3, 1), soft: bez(0.22, 0.7, 0.28, 1), inout: bez(0.65, 0, 0.35, 1), draw: bez(0.45, 0.05, 0.2, 1), cam: bez(0.45, 0.1, 0.25, 1) };
const prog = (t, t0, d, e = EZ.out) => e(clamp((t - t0) / Math.max(1e-3, d)));
const lerp = (a, b, k) => a + (b - a) * k;

// ── hand-made marks: every one is a single open path, drawn on with stroke-dashoffset ──────────────────
function rnd(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const f1 = (n) => (+n).toFixed(1);
function openSpline(P) { // Catmull-Rom through the points, as one cubic path
  let d = `M${f1(P[0][0])} ${f1(P[0][1])}`;
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], e = P[Math.min(P.length - 1, i + 2)];
    d += ` C${f1(b[0] + (c[0] - a[0]) / 6)} ${f1(b[1] + (c[1] - a[1]) / 6)} ${f1(c[0] - (e[0] - b[0]) / 6)} ${f1(c[1] - (e[1] - b[1]) / 6)} ${f1(c[0])} ${f1(c[1])}`;
  }
  return d;
}
const MARK = {
  // a marker loop that overshoots where it started, like a quick circle round something
  loop({ c, r, rot = 0, seed = 3, turns = 1.12, from = -110 }) {
    const R = rnd(seed), n = 22, a0 = from * Math.PI / 180, cr = Math.cos(rot * Math.PI / 180), sr = Math.sin(rot * Math.PI / 180), P = [];
    for (let i = 0; i <= n; i++) {
      const k = i / n, a = a0 + k * turns * Math.PI * 2, grow = 1 + 0.07 * k + (R() - 0.5) * 0.045;
      const x = Math.cos(a) * r[0] * grow, y = Math.sin(a) * r[1] * grow;
      P.push([c[0] + x * cr - y * sr, c[1] + x * sr + y * cr]);
    }
    return openSpline(P);
  },
  // a curved arrow; the head is part of the same stroke
  arrow({ from, to, bend = 40 }) {
    const mx = (from[0] + to[0]) / 2, my = (from[1] + to[1]) / 2, dx = to[0] - from[0], dy = to[1] - from[1], L = Math.hypot(dx, dy) || 1;
    const qx = mx - dy / L * bend, qy = my + dx / L * bend;
    const ang = Math.atan2(to[1] - qy, to[0] - qx), h = 44, w = 0.5;
    const p1 = [to[0] - h * Math.cos(ang - w), to[1] - h * Math.sin(ang - w)], p2 = [to[0] - h * Math.cos(ang + w), to[1] - h * Math.sin(ang + w)];
    return `M${f1(from[0])} ${f1(from[1])} Q${f1(qx)} ${f1(qy)} ${f1(to[0])} ${f1(to[1])} L${f1(p1[0])} ${f1(p1[1])} M${f1(to[0])} ${f1(to[1])} L${f1(p2[0])} ${f1(p2[1])}`;
  },
  // a quick hand-drawn line (underlines, strike-throughs)
  line({ from, to, seed = 5 }) {
    const R = rnd(seed), n = 6, P = [];
    for (let i = 0; i <= n; i++) { const k = i / n; P.push([lerp(from[0], to[0], k) + (R() - 0.5) * 3, lerp(from[1], to[1], k) + Math.sin(k * 3.1 + seed) * 7 + (R() - 0.5) * 3]); }
    return openSpline(P);
  },
  // a few ticks fanning out of a point (a gesture, not a sparkle sticker)
  ticks({ c, a0 = -150, a1 = -30, n = 5, r0 = 40, r1 = 84 }) {
    let d = '';
    for (let i = 0; i < n; i++) {
      const a = (a0 + (a1 - a0) * (n === 1 ? 0.5 : i / (n - 1))) * Math.PI / 180, rr1 = r1 * (i % 2 ? 0.82 : 1);
      d += `${i ? ' ' : ''}M${f1(c[0] + Math.cos(a) * r0)} ${f1(c[1] + Math.sin(a) * r0)} L${f1(c[0] + Math.cos(a) * rr1)} ${f1(c[1] + Math.sin(a) * rr1)}`;
    }
    return d;
  },
};
const UNDERLINE = 'M3 15 C48 6 104 19 152 11 S250 7 297 13';
const SCRIBBLE = 'M3 10 L40 20 L76 6 L112 20 L148 6 L184 20 L220 7 L257 19 L297 9';
// a Cheeto in one stroke: the outline of a fat crunchy curl (bumpy edge), closed, then two flicks of heat
function cheetoPath() {
  const P = [], N = 17, R = rnd(11);
  const cl = (s) => { const a = lerp(3.5, 0.15, s); return [58 + Math.cos(a) * 40 - 6 * s, 54 + Math.sin(a) * 30 - 10 * Math.sin(s * Math.PI)]; };
  const wd = (s) => 3.5 + 9.5 * Math.pow(Math.sin(Math.PI * clamp(s * 0.9 + 0.05)), 0.7);
  const side = (sg) => { const o = []; for (let i = 0; i <= N; i++) { const s = i / N, p = cl(s), q = cl(Math.min(1, s + 0.01)), p0 = cl(Math.max(0, s - 0.01)), tx = q[0] - p0[0], ty = q[1] - p0[1], L = Math.hypot(tx, ty) || 1, w = wd(s) + (i % 2 ? 2.4 : -1) + (R() - 0.5) * 2; o.push([p[0] + sg * (-ty / L) * w, p[1] + sg * (tx / L) * w]); } return o; };
  const A = side(1), B = side(-1).reverse();
  P.push(...A, ...B);
  let d = `M${f1(P[0][0])} ${f1(P[0][1])}`;
  for (let i = 0; i < P.length; i++) { // closed loop, then we step off it with one more curve
    const a = P[(i + P.length - 1) % P.length], b = P[i], c = P[(i + 1) % P.length], e = P[(i + 2) % P.length];
    d += ` C${f1(b[0] + (c[0] - a[0]) / 6)} ${f1(b[1] + (c[1] - a[1]) / 6)} ${f1(c[0] - (e[0] - b[0]) / 6)} ${f1(c[1] - (e[1] - b[1]) / 6)} ${f1(c[0])} ${f1(c[1])}`;
  }
  return `${d} C${f1(P[0][0] - 6)} ${f1(P[0][1] - 20)} ${f1(P[0][0] + 14)} ${f1(P[0][1] - 26)} ${f1(P[0][0] + 20)} ${f1(P[0][1] - 40)} l8 10 l-2 -16 l12 8`;
}
// smooth closed curve for the cut-out outlines (0..1 box units)
function closedPath(P) {
  const n = P.length, f = (q) => `${q[0].toFixed(4)} ${q[1].toFixed(4)}`;
  let d = `M${f(P[0])}`;
  for (let i = 0; i < n; i++) {
    const a = P[(i + n - 1) % n], b = P[i], c = P[(i + 1) % n], e = P[(i + 2) % n];
    d += ` C${f([b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6])} ${f([c[0] - (e[0] - b[0]) / 6, c[1] - (e[1] - b[1]) / 6])} ${f(c)}`;
  }
  return d + 'Z';
}

// ── markup ──────────────────────────────────────────────────────────────────────────────────────────────
const inkPath = (k) => `<path class="mo-stroke" data-k="${k}" pathLength="100" fill="none"/>`;
function wordEl(w, gi) {
  const [text, t, kind = 'q', flag] = w;
  if (kind === 'd') return `<span class="mo-w k-d" data-g="${gi}" data-t="${+t}" data-d="1.0"><svg viewBox="0 0 150 100" aria-hidden="true"><path class="mo-stroke" data-doodle="1" pathLength="100" fill="none" d="${cheetoPath()}"/></svg></span>`;
  const ul = flag === 'ul' ? `<svg class="mo-ul" viewBox="0 0 300 24" preserveAspectRatio="none" aria-hidden="true"><path class="mo-stroke" data-ul="1" pathLength="100" fill="none" d="${UNDERLINE}"/></svg>`
    : flag === 'zig' ? `<svg class="mo-ul zig" viewBox="0 0 300 24" preserveAspectRatio="none" aria-hidden="true"><path class="mo-stroke" data-ul="1" pathLength="100" fill="none" d="${SCRIBBLE}"/></svg>` : '';
  return `<span class="mo-w k-${kind}" data-g="${gi}" data-t="${+t}" data-d="${kind === 'q' ? 0.5 : kind === 's' ? 0.7 : 0.8}"><i class="mo-wi">${esc(text)}</i>${ul}</span>`;
}
// the keyboard: 14 white keys (two octaves of C..B), black keys between, drawn on as one outline
const BLACK_AFTER = [0, 1, 3, 4, 5, 7, 8, 10, 11, 12];
function keyboardMarkup(label) {
  const wk = Array.from({ length: 14 }, (_, i) => `<g class="mo-key" data-k="${i}"><rect class="kw" x="${i * 50 + 1}" y="46" width="48" height="118" rx="3"/><rect class="kl" x="${i * 50 + 1}" y="46" width="48" height="118" rx="3"/></g>`).join('');
  const bk = BLACK_AFTER.map((i) => `<rect class="kb" x="${(i + 1) * 50 - 15}" y="46" width="30" height="72" rx="3"/>`).join('');
  const seams = Array.from({ length: 15 }, (_, i) => `M${i * 50} 46 V164`).join(' ');
  return `<div class="mo-kb"><svg viewBox="0 0 700 204" overflow="visible" aria-hidden="true">
    <g class="kb-keys">${wk}${bk}</g>
    <path class="mo-stroke kb-draw" data-kb="1" pathLength="100" fill="none" d="M0 46 H700 V164 H0 Z ${seams}"/>
    <g class="mo-mk" data-who="b"><text y="-6" text-anchor="middle">berry</text><circle r="12"/></g><g class="mo-mk" data-who="m"><text y="-6" text-anchor="middle">maria</text><circle r="12"/></g>
    <text class="kb-lab" x="2" y="196">${esc(label || '')}</text></svg></div>`;
}

export function motionMarkup(s) {
  const m = s.motion, ar = s.aspect || 0.75, id = s.i;
  const shots = (m.shots || []).filter((x) => x && x.src);
  const defs = [], cos = [];
  (m.cutouts || []).forEach((c, k) => {
    const pts = (c.pts || []).filter((q) => Array.isArray(q) && q.length > 1).map((q) => [q[0] / 100, q[1] / 100]);
    if (pts.length < 3) return;
    const x0 = Math.max(0, Math.min(...pts.map((q) => q[0])) - 0.01), x1 = Math.min(1, Math.max(...pts.map((q) => q[0])) + 0.01);
    const y0 = Math.max(0, Math.min(...pts.map((q) => q[1])) - 0.01), y1 = Math.min(1, Math.max(...pts.map((q) => q[1])) + 0.01);
    const bw = x1 - x0, bh = y1 - y0, cid = `moc${id}_${k}`;
    defs.push(`<clipPath id="${cid}" clipPathUnits="objectBoundingBox"><path d="${closedPath(pts.map((q) => [(q[0] - x0) / bw, (q[1] - y0) / bh]))}"/></clipPath>`);
    cos.push(`<div class="mo-co" data-k="${k}" style="left:${(x0 * 100).toFixed(2)}%;top:${(y0 * 100).toFixed(2)}%;width:${(bw * 100).toFixed(2)}%;height:${(bh * 100).toFixed(2)}%">
      <div class="mo-clip" style="clip-path:url(#${cid})"><img src="${esc(s.src)}" alt="" style="left:${(-x0 / bw * 100).toFixed(2)}%;top:${(-y0 / bh * 100).toFixed(2)}%;width:${(100 / bw).toFixed(2)}%;height:${(100 / bh).toFixed(2)}%"></div></div>`);
  });
  const shotEls = shots.map((sh, i) => `<div class="mo-box mo-shot" data-i="${i}"><div class="mo-cam"><img src="${esc(sh.src)}" alt="" decoding="async" style="object-position:${esc(sh.pos || '50% 50%')}">
      <svg class="mo-ink" viewBox="0 0 960 1280" aria-hidden="true">${(sh.ink || []).map((_, k) => inkPath(k)).join('')}</svg>
      ${(sh.labels || []).map((l, k) => `<span class="mo-lb" data-k="${k}" style="left:${+l.x}%;top:${+l.y}%;--rot:${+l.rot || 0}deg">${esc(l.text)}</span>`).join('')}</div></div>`);
  const groups = (m.groups || []).map((g, gi) => `<div class="mo-g" data-g="${gi}" style="--sc:${+g.scale || 1}">${(g.rows || []).map((row) => `<div class="mo-row">${row.map((w) => wordEl(w, gi)).join('')}</div>`).join('')}</div>`);
  const inLayer = (layer) => (m.groups || []).map((g, gi) => ((g.layer || 'front') === layer ? groups[gi] : '')).join('');
  const rt = m.route;
  return `<div class="mo-plate">${shots.map((sh) => `<img src="${esc(sh.src)}" alt="">`).join('')}</div>
    <svg class="mo-defs" width="0" height="0" aria-hidden="true"><defs>${defs.join('')}</defs></svg>
    ${shotEls.join('')}
    <div class="mo-box mo-cut" style="--ar:${ar}">${cos.join('')}</div>
    ${keyboardMarkup(m.keyLabel)}
    <div class="mo-type top">${inLayer('top')}</div>
    <div class="mo-type front">${inLayer('front')}
      <div class="mo-credit"><div class="mo-rule"></div><div class="mo-name">${esc(s.title)}</div>${s.caption ? `<div class="mo-sub">${esc(s.caption)}</div>` : ''}</div></div>
    ${rt ? `<svg class="mo-route" aria-hidden="true"><path class="mo-stroke" data-route="1" pathLength="100" fill="none"/><circle class="mo-dot" r="5"/><circle class="mo-dot b" r="5"/><text class="mo-rl" text-anchor="middle">${esc(rt.label || '')}</text></svg>` : ''}
    <div class="fs-text mo-head">${s.kicker ? `<div class="fs-kicker">${esc(s.kicker)}</div>` : ''}</div>
    <div class="mo-shade"></div>`;
}

// ── the live segment ────────────────────────────────────────────────────────────────────────────────────
export function mountMotion(el, s, { phone = false, clk = null } = {}) {
  const m = s.motion, RM = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fast = (d) => (RM ? Math.min(d, 0.25) : d);
  // beat clock: a cut moves onto the score's beat if one is within 0.2 s of the word it belongs to
  const snap = (x, tol = 0.2) => { if (!clk || !(clk.beat > 0)) return x; const k = Math.round((x - clk.g0) / clk.beat), y = clk.g0 + k * clk.beat; return Math.abs(y - x) <= tol ? y : x; };

  const shots = (m.shots || []).filter((x) => x && x.src).map((sh, i) => {
    const o = { cfg: sh, at: i === 0 ? 0 : snap(sh.at), el: el.querySelector(`.mo-shot[data-i="${i}"]`), dead: false };
    o.cam = o.el.querySelector('.mo-cam');
    o.strokes = [...o.el.querySelectorAll('.mo-ink .mo-stroke')].map((p, k) => {
      const ink = sh.ink[k], d = ink.kind === 'loop' ? MARK.loop(ink) : ink.kind === 'arrow' ? MARK.arrow(ink) : ink.kind === 'line' ? MARK.line(ink) : MARK.ticks(ink);
      p.setAttribute('d', d); return { p, t: ink.t, d: ink.d || 0.8, v: -1 };
    });
    o.labels = [...o.el.querySelectorAll('.mo-lb')].map((l, k) => ({ l, t: sh.labels[k].t, v: -1 }));
    o.el.querySelector('img').addEventListener('error', () => { o.dead = true; });
    return o;
  });
  const dAt = snap(m.cutAt), plates = [...el.querySelectorAll('.mo-plate img')], plateEl = el.querySelector('.mo-plate');
  const cutEl = el.querySelector('.mo-cut'), cuts = [...el.querySelectorAll('.mo-co')];
  const co = cuts.map((n, k) => ({ n, who: (m.cutouts[k] && m.cutouts[k].who) || 'b', drift: (m.cutouts[k] && m.cutouts[k].drift) || [0, 0, 0] }));
  [...el.querySelectorAll('.mo-co img')].forEach((im) => im.addEventListener('error', () => { cutEl.style.display = 'none'; }));

  // words
  const words = [...el.querySelectorAll('.mo-w')].map((n) => ({ n, t: +n.dataset.t + LEAD - 0.05, d: fast(+n.dataset.d), v: -1, ul: n.querySelector('[data-ul]'), doodle: n.querySelector('[data-doodle]') }));
  words.forEach((w) => { w.ulT = w.t + 0.55; });
  const groups = (m.groups || []).map((g, gi) => ({ n: el.querySelector(`.mo-g[data-g="${gi}"]`), out: g.out != null ? g.out + LEAD : 1e9, x: -1 }));
  const credit = el.querySelector('.mo-credit'), crT = snap((m.credit && m.credit.t) || 13.8), kbOut = (m.credit && m.credit.kbOut) || crT - 0.5;
  const cr = { v: -1 };

  // keyboard: key presses come from config (slide seconds); the beat grid nudges them when it is close
  const kb = el.querySelector('.mo-kb'), kbDraw = kb.querySelector('[data-kb]');
  const keyEls = [...kb.querySelectorAll('.mo-key')].map((g) => ({ g, l: g.querySelector('.kl'), v: -1, who: '' }));
  const presses = (m.keys || []).map(([t, k, who]) => ({ t: snap(t, 0.09), k, who })).sort((a, b) => a.t - b.t);
  const mk = { b: kb.querySelector('.mo-mk[data-who="b"]'), m: kb.querySelector('.mo-mk[data-who="m"]') };
  const kx = (k) => k * 50 + 25;
  const env = (tt) => (tt < 0 ? 0 : tt < 0.05 ? tt / 0.05 : Math.exp(-(tt - 0.05) / 0.5));
  const lastOf = {};
  const bobs = { b: 0, m: 0 };

  // route across the stage (BLR -> AUH), sized to the screen
  const route = el.querySelector('.mo-route'), rt = m.route || {};
  let rp = null, rdots = null, rlab = null;
  function layoutRoute() {
    if (!route) return;
    const W = Math.max(1, el.clientWidth), H = Math.max(1, el.clientHeight), ptr = H > W;
    route.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const a = ptr ? [W * 0.14, H * 0.9] : [W * 0.08, H * 0.82], b = ptr ? [W * 0.86, H * 0.2] : [W * 0.92, H * 0.2];
    rp = route.querySelector('[data-route]'); rp.setAttribute('d', `M${a[0].toFixed(1)} ${a[1].toFixed(1)} Q${(W * 0.42).toFixed(1)} ${(H * (ptr ? 0.62 : 0.02)).toFixed(1)} ${b[0].toFixed(1)} ${b[1].toFixed(1)}`);
    rp.style.strokeWidth = Math.max(2, Math.min(W, H) * 0.004);
    rdots = route.querySelectorAll('.mo-dot'); rdots[0].setAttribute('cx', a[0]); rdots[0].setAttribute('cy', a[1]); rdots[1].setAttribute('cx', b[0]); rdots[1].setAttribute('cy', b[1]);
    rdots.forEach((d) => d.setAttribute('r', Math.max(4, Math.min(W, H) * 0.008)));
    rlab = route.querySelector('.mo-rl'); const fs = Math.max(11, Math.min(W, H) * 0.026);
    rlab.style.fontSize = `${fs}px`; rlab.setAttribute('x', (a[0] + b[0]) / 2 + (ptr ? 20 : 0)); rlab.setAttribute('y', (a[1] + b[1]) / 2 + (ptr ? 0 : H * 0.12));
  }
  // match-cut: the cut-outs start exactly over the photo they were cut from, then settle into their own frame
  let flip = { dx: 0, dy: 0, s: 1 };
  function layoutFlip() {
    const last = shots[shots.length - 1]; if (!last) return;
    cutEl.style.transform = '';
    const a = cutEl.getBoundingClientRect(), b = last.el.getBoundingClientRect();
    if (a.width > 1) flip = { dx: (b.left + b.width / 2) - (a.left + a.width / 2), dy: (b.top + b.height / 2) - (a.top + a.height / 2), s: b.width / a.width };
  }
  const layout = () => { layoutRoute(); layoutFlip(); };
  layout(); addEventListener('resize', layout);
  const setV = (o, key, v, fn) => { const q = Math.round(v * 500); if (o[key] !== q) { o[key] = q; fn(v); } };

  const active = (t) => { let k = 0; shots.forEach((sh, i) => { if (!sh.dead && t >= sh.at - 0.02) k = i; }); return k; };
  const nextLive = (i) => { for (let j = i + 1; j < shots.length; j++) if (!shots[j].dead) return shots[j]; return null; };

  function update(t) {
    const D = t >= dAt, k = active(t);
    // photos: each cuts in with a mask wipe (settling out of a slight over-zoom) while the camera keeps drifting
    shots.forEach((sh, i) => {
      const nxt = nextLive(i), start = sh.at, end = nxt ? nxt.at + 0.9 : dAt;
      const enter = i === 0 ? prog(t, 0, fast(1.4), EZ.out) : prog(t, sh.at, fast(0.8), EZ.out);
      const covered = nxt && t >= nxt.at + 0.85;
      const vis = !sh.dead && t >= start - 0.02 && !covered && !(!nxt && D);
      sh.el.style.visibility = vis ? 'visible' : 'hidden';
      if (!vis) return;
      const cam = sh.cfg.cam || [[1.04, 0, 0], [1.12, 0, 0]], span = Math.max(1, end - start);
      const c = RM ? 0.5 : EZ.cam(clamp((t - start) / span));
      const sc = lerp(cam[0][0], cam[1][0], c) + (RM || (i === shots.length - 1 && i > 0) ? 0 : 0.1 * (1 - enter));
      sh.cam.style.transform = `translate3d(${lerp(cam[0][1], cam[1][1], c).toFixed(3)}%,${lerp(cam[0][2], cam[1][2], c).toFixed(3)}%,0) scale(${sc.toFixed(4)})`;
      let clip = 'none', op = 1;
      if (i > 0) {
        const w = sh.cfg.wipe || 'left';
        if (RM) op = enter; else if (enter < 1) clip = w === 'up' ? `inset(${((1 - enter) * 100).toFixed(2)}% 0 0 0)` : w === 'down' ? `inset(0 0 ${((1 - enter) * 100).toFixed(2)}% 0)` : `inset(0 ${((1 - enter) * 100).toFixed(2)}% 0 0)`;
      }
      sh.el.style.clipPath = clip; sh.el.style.opacity = op;
      sh.strokes.forEach((st) => { const p = t < st.t ? 0 : prog(t, st.t, fast(st.d), EZ.draw); setV(st, 'v', p, (v) => { st.p.style.strokeDashoffset = (100 * (1 - v)).toFixed(2); st.p.style.opacity = v > 0 ? 1 : 0; }); });
      sh.labels.forEach((lb) => { const p = prog(t, lb.t, fast(0.5), EZ.out); setV(lb, 'v', p, (v) => lb.l.style.setProperty('--p', v.toFixed(3))); });
    });
    // blurred plate: crossfades to each shot's plate; it is what the cut-outs stand in front of
    plates.forEach((im, i) => { im.style.opacity = i === 0 ? 1 : prog(t, shots[i] ? shots[i].at : 0, fast(0.7), EZ.soft).toFixed(3); });
    if (!phone && !RM) plateEl.style.transform = `scale(${(1.08 + 0.05 * clamp(t / 16)).toFixed(4)})`;
    el.classList.toggle('mo-d', D);

    // keyboard presses -> light + a bob for whoever played
    let kbIn = prog(t, dAt + 0.35, fast(0.9), EZ.out), kbGone = prog(t, kbOut, fast(0.9), EZ.inout);
    kb.style.opacity = (kbIn * (1 - kbGone)).toFixed(3); kb.style.visibility = kbIn > 0 && kbGone < 1 ? 'visible' : 'hidden';
    kb.style.transform = `translate3d(0,${((1 - kbIn) * 40 + kbGone * 30).toFixed(2)}%,0)`;
    if (kbIn > 0 && kbGone < 1) {
      kbDraw.style.strokeDashoffset = (100 * (1 - prog(t, dAt + 0.35, fast(1.0), EZ.draw))).toFixed(2);
      const lit = new Array(14).fill(0), who = new Array(14).fill('b');
      bobs.b = bobs.m = 0; lastOf.b = lastOf.m = null; const nextOf = { b: null, m: null };
      presses.forEach((p) => {
        const e = env(t - p.t);
        if (e > lit[p.k]) { lit[p.k] = e; who[p.k] = p.who; }
        if (p.t <= t) { lastOf[p.who] = p; if (e > bobs[p.who]) bobs[p.who] = e; } else if (!nextOf[p.who]) nextOf[p.who] = p;
      });
      keyEls.forEach((ke, i) => setV(ke, 'v', lit[i], (v) => { ke.l.style.opacity = v.toFixed(3); ke.g.dataset.who = who[i]; ke.g.style.transform = v > 0.5 ? 'translateY(3px)' : ''; }));
      ['b', 'm'].forEach((w) => { // each marker glides to the key it plays next (eased), and dips as it presses
        const a = lastOf[w], b = nextOf[w], home = w === 'b' ? 3 : 10;
        const x0 = a ? kx(a.k) : kx(home), x1 = b ? kx(b.k) : x0, t0 = a ? a.t : 0, t1 = b ? b.t : t0 + 1;
        const g = b ? EZ.inout(clamp((t - Math.max(t0 + 0.1, t1 - 0.4)) / 0.4)) : 0;
        mk[w].setAttribute('transform', `translate(${(x0 + (x1 - x0) * g).toFixed(1)},${(26 + bobs[w] * 10).toFixed(1)})`);
      });
    }
    // the cut-outs: lifted off the photo at different rates (parallax), bobbing when their part plays
    cutEl.style.visibility = D ? 'visible' : 'hidden';
    const k2 = RM ? 1 : prog(t, dAt, 1.5, EZ.inout), drift = prog(t, dAt + 0.1, 5.5, EZ.soft);
    cutEl.style.transform = `translate3d(${(flip.dx * (1 - k2)).toFixed(1)}px,${(flip.dy * (1 - k2)).toFixed(1)}px,0) scale(${lerp(flip.s, 1, k2).toFixed(4)})`;
    co.forEach((c) => {
      const [dx, dy, ds] = c.drift, dd = RM ? 0 : drift;
      c.n.style.transform = `translate3d(${(dx * dd).toFixed(3)}%,${(dy * dd - (RM ? 0 : (bobs[c.who] || 0) * 1.1)).toFixed(3)}%,0) scale(${(1 + ds * dd).toFixed(4)})`;
    });

    // type: each word lands on its timestamp; a group leaves when its phrase is done
    groups.forEach((g) => { const x = t >= g.out ? prog(t, g.out, fast(0.45), EZ.inout) : 0; setV(g, 'x', x, (v) => { g.n.style.setProperty('--x', v.toFixed(3)); g.n.style.visibility = v >= 1 ? 'hidden' : 'visible'; }); });
    words.forEach((w) => {
      const p = prog(t, w.t, w.d, EZ.out);
      setV(w, 'v', p, (v) => { w.n.style.setProperty('--p', v.toFixed(3)); w.n.style.setProperty('--pw', prog(t, w.t + 0.03, w.d + 0.1, EZ.soft).toFixed(3)); });
      if (w.ul) { const u = prog(t, w.ulT, fast(0.55), EZ.draw); w.ul.style.strokeDashoffset = (100 * (1 - u)).toFixed(2); w.ul.style.opacity = u > 0 ? 1 : 0; }
      if (w.doodle) { const u = prog(t, w.t + 0.02, fast(1.0), EZ.draw); w.doodle.style.strokeDashoffset = (100 * (1 - u)).toFixed(2); w.doodle.style.opacity = u > 0 ? 1 : 0; }
    });
    // route (BLR -> AUH): the hand-over from the garba night to the nights out
    if (route && rp) {
      const r = prog(t, rt.t, fast(rt.d || 0.9), EZ.draw), fade = 1 - prog(t, rt.t + (rt.d || 0.9) + 0.7, fast(0.6), EZ.inout);
      rp.style.strokeDashoffset = (100 * (1 - r)).toFixed(2);
      route.style.opacity = r > 0 ? fade.toFixed(3) : 0;
      rdots[0].style.opacity = prog(t, rt.t - 0.1, 0.4, EZ.out).toFixed(2); rdots[1].style.opacity = prog(t, rt.t + (rt.d || 0.9) - 0.2, 0.4, EZ.out).toFixed(2);
      rlab.style.opacity = prog(t, rt.t + 0.35, 0.5, EZ.out).toFixed(2);
    }
    // the credit: "Berry" set like the end of a film, a rule drawing in first
    setV(cr, 'v', prog(t, crT, fast(0.9), EZ.out), (v) => credit.style.setProperty('--p', v.toFixed(3)));
  }
  update(0);
  return { kind: 'motion', inner: null, end: m.end || 15.6, update, dispose() { removeEventListener('resize', layout); shots.length = words.length = groups.length = co.length = presses.length = 0; } };
}
