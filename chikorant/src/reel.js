// The reel: a fast-cut, vertical (9:16) montage near the end of the film's crew / nights section.
// Hard cuts land on the score's beat clock (half-beats after the drop, whole beats before it), every
// cut punches in, a few whip-pan between shots, there are flash frames, a 3-up and a 2-up split,
// both video clips, and bold animated caption stickers. A blurred copy of the current shot fills
// the screen around the frame. All styling is our own (no platform UI, no logos).
//
//   const reel = createReel({ videos: [{ src, label }] })  // build early: media starts loading
//   reel.start({ dropAt, beat })   // seconds from the slide's start to the drop; beat length (s)
//   reel.update(t)                 // t = seconds since the slide started (the film's clock)
//   reel.dispose()
//
// Missing photos become coloured cards; a missing video falls back to a still of the same night.
const P = (f) => `p/${f}.jpg`;

// Before the drop: one cut per beat (the song's 4 s intro = 4 cuts), "the crew" sticker over all of it.
const PRE = [
  P('06-crew/leaf-wall-crowns-2'), P('06-crew/bows-selfie'), P('06-crew/berry-and-maria-car'), P('07-nights/beer-poster-booth'),
  P('05-tandon/sofa-film-peace'), // only reached by the procedural score's longer (5-beat) intro; the song's intro is exactly 4 cuts
];
// After the drop: n = length in half-beats. fx: flash | whip. 32 half-beats = 8 bars of the reel song, in four 8-half-beat
// phrases (the song's 2 s bars in public/music/dorothea.json): longer holds and the videos open phrases (half-beats 8, 16, 24),
// fast single cuts carry the rest. The procedural score's groove loops, so 32 half-beats is simply 4 bars there.
const POST = [
  // phrase 1 (0-8): garba, the cat, the summit
  { n: 1, src: P('04-garba/navratri-selfie-faces'), fx: 'flash' },
  { n: 1, src: P('04-garba/navratri-five') },
  { n: 1, src: P('04-garba/navratri-big-group') },
  { n: 1, src: P('03-cat-rescue/kitchen-counter-1'), fx: 'whip' },
  { n: 1, src: P('03-cat-rescue/kitchen-counter-2') },
  { n: 1, src: P('03-cat-rescue/kitchen-counter-wide') },
  { n: 1, src: P('02-office-gcc/white-waistcoat-portrait'), fx: 'flash' },
  { n: 1, src: P('02-office-gcc/tech-summit-sculpture') },
  // phrase 2 (8-16): the first night clip, then the office and the back seat
  { n: 4, video: 0, fx: 'whip' },
  { n: 2, src: P('01-early/conference-table-laugh'), pos: '30% 50%' },
  { n: 2, split: [P('06-crew/car-selfie-1'), P('06-crew/car-selfie-3'), P('06-crew/car-selfie-2')], fx: 'whip' },
  // phrase 3 (16-24): the second clip, then the last fast run of nights
  { n: 4, video: 1, fx: 'whip' },
  { n: 1, src: P('07-nights/bandana-bar-selfie'), fx: 'flash' },
  { n: 1, src: P('07-nights/bottle-face') },
  { n: 1, src: P('07-nights/tongue-selfie-wavy-wall') },
  { n: 1, src: P('02-office-gcc/hpe-mirror-tongues') },
  // phrase 4 (24-32): slow down into her, hold the last one to the end of the song
  { n: 2, split: [P('07-nights/booth-group-hug'), P('07-nights/night-stairs-group')], fx: 'flash' },
  { n: 2, src: P('08-maria-solo/curls-selfie') },
  { n: 4, src: P('08-maria-solo/leaf-crown-laugh') },
];
// Stickers: [from, to) in half-beats after the drop (from < 0 = before the drop). x/y in % of the frame.
const STICKERS = [
  { from: -99, to: 0, text: 'the crew', style: 'tag', x: 8, y: 74, rot: -5 },
  { from: 0, to: 3, text: 'garba MVP', style: 'burst', x: 62, y: 4, rot: 8 },
  { from: 3, to: 6, text: 'barefoot cat rescue', style: 'tape', x: 8, y: 70, rot: -3 },
  { from: 6, to: 8, text: '★ WOW Champ ★', style: 'tag', x: 10, y: 14, rot: 4, alt: true },
  { from: 8, to: 12, text: '{video0}', style: 'tape', x: 12, y: 76, rot: -2 },
  { from: 12, to: 14, text: 'too much (approved)', style: 'tape', x: 10, y: 72, rot: 3, stamp: true },
  { from: 14, to: 16, text: 'back seat besties', style: 'outline', x: 8, y: 32, rot: -4 },
  { from: 20, to: 22, text: 'one more song', style: 'tag', x: 30, y: 16, rot: -6 },
  { from: 24, to: 99, text: 'see you in|Abu Dhabi', style: 'big', x: 6, y: 8, rot: -3 },
];
const VIDEO_FALLBACK = [P('05-tandon/red-dress-mirror'), P('02-office-gcc/hpe-mirror-wide')];
const PALS = [['#8a1d2a', '#3a0f1a'], ['#a8741c', '#5a3a10'], ['#1f6a66', '#0f2f35'], ['#c8643b', '#5a2214']];
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function createReel({ videos = [] } = {}) {
  const el = document.createElement('div');
  el.className = 'reel';
  el.innerHTML = `<canvas class="rl-fill" width="40" height="24" aria-hidden="true"></canvas><div class="rl-fillshade"></div>
    <div class="rl-frame"><div class="rl-shots"></div><div class="rl-flash"></div><div class="rl-stks"></div>
    <div class="rl-top"><span class="rl-dot"></span><span class="rl-lbl">THE CREW CUT</span><span class="rl-prog"><i></i></span></div></div>`;
  const frame = el.querySelector('.rl-frame'), shotsEl = el.querySelector('.rl-shots'), stkEl = el.querySelector('.rl-stks');
  const flash = el.querySelector('.rl-flash'), prog = el.querySelector('.rl-prog i'), fill = el.querySelector('.rl-fill');
  const fctx = fill.getContext('2d');
  let fillBlur = false; try { fctx.filter = 'blur(1.5px)'; fillBlur = fctx.filter === 'blur(1.5px)'; } catch (e) { /* */ }

  const img = (src, pos) => {
    const im = document.createElement('img'); im.alt = ''; im.decoding = 'async'; im.draggable = false;
    if (pos) im.style.objectPosition = pos;
    im.onerror = () => { const host = im.closest('.rl-cell, .rl-shot'); if (host) host.classList.add('missing'); im.remove(); };
    im.src = src; return im;
  };
  const mkShot = (spec, i) => {
    const d = document.createElement('div'); d.className = 'rl-shot';
    const pal = PALS[i % PALS.length]; d.style.setProperty('--c0', pal[0]); d.style.setProperty('--c1', pal[1]);
    if (spec.split) {
      d.classList.add('split', `n${spec.split.length}`);
      spec.split.forEach((s, k) => { const c = document.createElement('div'); c.className = 'rl-cell'; c.style.setProperty('--k', k); c.appendChild(img(s)); d.appendChild(c); });
    } else if (spec.video != null) {
      const v = videos[spec.video];
      const fb = VIDEO_FALLBACK[spec.video % VIDEO_FALLBACK.length];
      if (v && v.src) {
        const vid = document.createElement('video');
        vid.muted = true; vid.playsInline = true; vid.preload = 'auto'; vid.loop = false; vid.setAttribute('data-manual', '');
        vid.setAttribute('muted', ''); vid.setAttribute('playsinline', '');
        if (v.rotate) { d.classList.add('rot'); d.style.setProperty('--vrot', `${+v.rotate}deg`); } // filmed sideways: SLIDESHOW slide `rotate`
        vid.onerror = () => { d.classList.remove('rot'); vid.remove(); d.appendChild(img(fb)); d.video = null; };
        vid.src = v.src; d.appendChild(vid); d.video = vid;
      } else d.appendChild(img(fb));
      d.classList.add('vid');
    } else d.appendChild(img(spec.src, spec.pos));
    d.spec = spec;
    shotsEl.appendChild(d);
    return d;
  };
  const preEls = PRE.map((s, i) => mkShot({ src: s }, i));
  const postEls = POST.map((s, i) => mkShot(s, i + 2));
  const stickers = STICKERS.map((s) => {
    const d = document.createElement('div');
    const label = s.text.replace(/\{video(\d)\}/, (m, k) => (videos[+k] && videos[+k].label) || 'nights like these');
    d.className = `rl-stk st-${s.style}${s.alt ? ' alt' : ''}${s.stamp ? ' stamp' : ''}`;
    d.style.left = `${s.x}%`; d.style.top = `${s.y}%`; d.style.setProperty('--rot', `${s.rot}deg`);
    const html = label.split('|').map(esc).join('<br>'); // '|' = line break
    d.innerHTML = s.style === 'burst' ? `<span>${html}</span>` : html;
    stkEl.appendChild(d);
    return { ...s, el: d, on: false };
  });

  // layout: a 9:16 frame, as tall as the screen allows; text scales with it (--u = 1% of its 9:16-equivalent height, so a taller phone frame never overflows sideways)
  function layout() {
    const W = innerWidth, H = innerHeight;
    let fh = Math.min(H * 0.94, W * 0.94 * 16 / 9), fw = fh * 9 / 16;
    if (W < H) { fh = H; fw = W; } // a portrait phone: the frame IS the screen (media is object-fit: cover)
    el.style.setProperty('--fw', `${fw.toFixed(1)}px`); el.style.setProperty('--fh', `${fh.toFixed(1)}px`); el.style.setProperty('--u', `${(Math.min(fh, fw * 16 / 9) / 100).toFixed(2)}px`);
  }
  layout(); addEventListener('resize', layout);

  let timeline = [], stk = [], duration = 15, dropAt = 2, beat = 0.9375, started = false, cur = -1, disposed = false;
  const timers = new Set();
  const later = (fn, ms) => { const id = setTimeout(() => { timers.delete(id); fn(); }, ms); timers.add(id); };
  const anim = (node, frames, opt) => { try { return node.animate(frames, opt); } catch (e) { return null; } };

  function start(clock) {
    dropAt = Math.max(0.6, clock.dropAt); beat = clock.beat || 0.9375;
    const hb = beat / 2;
    // pre-drop cuts on whole beats, counted back from the drop
    const pre = [];
    for (let k = 1; dropAt - k * beat > 0.3 && k < 12; k++) pre.unshift(dropAt - k * beat);
    pre.unshift(0);
    timeline = pre.map((t0, i) => ({ t0, el: preEls[i % preEls.length], fx: i ? 'punch' : 'enter' }));
    let t = dropAt;
    POST.forEach((s, i) => { timeline.push({ t0: t, el: postEls[i], fx: s.fx || 'punch' }); t += s.n * hb; });
    duration = t;
    stk = stickers.map((s) => ({ ...s, t0: s.from < 0 ? 0.15 : dropAt + s.from * hb + 0.04, t1: s.to >= 99 ? duration + 5 : dropAt + s.to * hb }));
    started = true;
    el.classList.add('live');
  }

  function drawFill(src) {
    if (!src) return;
    try {
      const w = src.videoWidth || src.naturalWidth, h = src.videoHeight || src.naturalHeight;
      if (!w || !h) return;
      const k = Math.max(40 / w, 24 / h), sw = 40 / k, sh = 24 / k;
      fctx.drawImage(src, (w - sw) / 2, (h - sh) / 2, sw, sh, 0, 0, 40, 24);
    } catch (e) { /* not ready / tainted */ }
  }
  const mediaOf = (shot) => shot.video || shot.querySelector('img');

  function cut(i) {
    const prev = cur >= 0 ? timeline[cur] : null, next = timeline[i];
    cur = i;
    if (!next) return;
    const nel = next.el;
    if (prev && prev.el !== nel) {
      const pel = prev.el;
      if (pel.video) { try { pel.video.pause(); } catch (e) { /* */ } }
      if (next.fx === 'whip') {
        // whip-pan: the old shot smears out to the left while the new one smears in from the right
        pel.classList.add('leaving');
        anim(pel, [{ transform: 'translateX(0) scale(1)', filter: 'blur(0px)' }, { transform: 'translateX(-70%) scale(1.05)', filter: 'blur(14px)' }], { duration: 210, easing: 'cubic-bezier(.6,0,.9,.4)', fill: 'forwards' });
        later(() => { pel.classList.remove('on', 'leaving'); pel.getAnimations && pel.getAnimations().forEach((a) => a.cancel()); }, 220);
      } else { pel.classList.remove('on'); }
    }
    nel.classList.add('on');
    if (next.fx === 'whip') {
      anim(nel, [{ transform: 'translateX(85%) scale(1.12)', filter: 'blur(16px)' }, { transform: 'translateX(-3%) scale(1.06)', filter: 'blur(2px)', offset: 0.7 }, { transform: 'translateX(0) scale(1)', filter: 'blur(0px)' }], { duration: 260, easing: 'cubic-bezier(.2,.7,.2,1)' });
    } else if (next.fx === 'enter') {
      anim(nel, [{ transform: 'scale(1.25)', opacity: 0.4 }, { transform: 'scale(1)', opacity: 1 }], { duration: 520, easing: 'cubic-bezier(.2,.8,.2,1)' });
    } else {
      // punch-zoom on every cut
      anim(nel, [{ transform: 'scale(1.17)' }, { transform: 'scale(1)' }], { duration: 340, easing: 'cubic-bezier(.15,.85,.25,1)' });
    }
    if (nel.classList.contains('split')) {
      nel.querySelectorAll('.rl-cell').forEach((c, k) => anim(c, [{ transform: `translateX(${k % 2 ? 105 : -105}%)` }, { transform: 'translateX(0)' }], { duration: 230, delay: k * 70, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' }));
    }
    if (next.fx === 'flash') anim(flash, [{ opacity: 0.95 }, { opacity: 0 }], { duration: 170, easing: 'ease-out' });
    if (nel.video) { try { nel.video.currentTime = 0; const p = nel.video.play(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* */ } }
    drawFill(mediaOf(nel));
    // a little kick of the frame itself on the downbeat of the drop
    if (i > 0 && Math.abs(next.t0 - dropAt) < 0.01) anim(frame, [{ transform: 'scale(1.045)' }, { transform: 'scale(1)' }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }

  let fillT = 0;
  function update(t) {
    if (!started || disposed) return;
    let i = 0;
    while (i + 1 < timeline.length && t >= timeline[i + 1].t0) i++;
    if (i !== cur) cut(i);
    for (const s of stk) {
      const on = t >= s.t0 && t < s.t1;
      if (on !== s.on) { s.on = on; s.el.classList.toggle('on', on); }
    }
    // beat pulse on the little dot (and a faint breath on the frame's glow)
    const ph = (((t - dropAt) / (t < dropAt ? beat : beat / 2)) % 1 + 1) % 1;
    el.style.setProperty('--pulse', (Math.exp(-ph * 5)).toFixed(3));
    prog.style.transform = `scaleX(${Math.min(1, t / duration).toFixed(4)})`;
    const sh = timeline[cur];
    if (sh && sh.el.video && t - fillT > 0.12) { fillT = t; drawFill(sh.el.video); }
  }

  function dispose() {
    if (disposed) return; disposed = true;
    removeEventListener('resize', layout);
    timers.forEach(clearTimeout); timers.clear();
    el.querySelectorAll('video').forEach((v) => { try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) { /* */ } });
    el.querySelectorAll('img').forEach((im) => { im.onerror = null; im.removeAttribute('src'); });
    fill.width = fill.height = 1;
    el.remove();
  }

  return {
    el, start, update, dispose,
    get duration() { return duration; }, get dropAt() { return dropAt; }, get started() { return started; }, get disposed() { return disposed; },
    info() { return { duration, dropAt, beat, shots: timeline.length, cur, fillBlur, stickers: stk.filter((s) => s.on).map((s) => s.el.textContent) }; },
  };
}
