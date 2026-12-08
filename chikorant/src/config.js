// ─────────────────────────────────────────────────────────────────────────────
//  CHIKORANT · content config
//
//  ADDING A VOICE NOTE (the only thing you should ever need to touch):
//    1. Drop the files in   public/vm/<name>.mp3   and   public/m/<name>.jpg
//    2. Add ONE line to VOICE_NOTES below, with `map: 'zyoin'` or `map: 'garba'`
//       (an id from MAPS) to say which map's match unlocks it.
//
//  Notes are split per map: she picks one map per match, and has to play both to hear
//  them all. In a match on map M, the Nth combat round with `map: M` in ROUNDS unlocks the
//  Nth note with `map: M` in VOICE_NOTES. If a map has more notes than rounds, bonus rounds
//  are generated automatically before the final "Plant the Cake" round. If a round has no
//  note, its `pending` text shows. Unlocked notes persist across matches in localStorage
//  ('chikorant.unlocked'); unlockedNotes() lists them for the ending screen and the film.
//
//  WHEN THE POST-GAME FILM PLAYS: only once, automatically, after the match in which the LAST voice
//  note unlocks (every VOICE_NOTES entry unlocked). Matches before that go straight to the ending
//  screen; matches after it offer "REPLAY THE FILM" instead. "Seen" is stored in 'chikorant.filmSeen'
//  (filmSeen()/markFilmSeen() below). Add `?film` to the URL to force the film after the next match.
// ─────────────────────────────────────────────────────────────────────────────

export const VOICE_NOTES = [
  { map: 'zyoin', from: 'Berry',  photo: 'p/06-crew/berry-and-maria-car.jpg',  audio: 'vm/berry.mp3',  excerpt: [17.65, 11.2], line: 'First blood. Berry has something to say.' },
  { map: 'zyoin', from: 'Tandon', photo: 'p/02-office-gcc/hpe-mirror-selfie.jpg', audio: 'vm/tandon.mp3', excerpt: [139.03, 14.6], line: 'Partnerships, secured. Your accomplice checks in.' },
  { map: 'garba', from: 'Omar',   photo: 'p/04-garba/navratri-five.jpg', audio: 'vm/omar.mp3', excerpt: [95.09, 16.3], line: 'Serious, conventional, and somehow still in the circle. Omar checks in.' },
  { map: 'garba', from: 'Patil',  photo: 'p/04-garba/navratri-selfie-faces.jpg', audio: 'vm/patil.mp3', excerpt: [31.8, 16.05], line: 'Two months in and it already feels like years. Patil checks in.' },
  // { map: 'zyoin', from: 'Name', photo: 'm/name.jpg', audio: 'vm/name.mp3', line: 'Danced like nobody was watching. Name checks in.' },
];

// Combat rounds, in order within each map. `bots` are the Deadline Bots' name tags.
export const ROUNDS = [
  {
    map: 'zyoin',
    title: 'The Beige Office',
    bots: ['DEADLINE', 'PER MY LAST EMAIL', 'BEIGE WALL', 'MONDAY'],
  },
  {
    map: 'zyoin',
    title: 'Summit Season',
    bots: ['NO SPONSOR', 'CALENDAR CLASH', 'LANYARD TANGLE', 'REPLY ALL', 'SCOPE CREEP'],
  },
  {
    map: 'garba',
    title: 'Garba Night',
    bots: ['WRONG STEP', "WHO'S WATCHING", 'STAGE FRIGHT', 'OVERTHINKING', 'BAD ANGLE', 'SELF DOUBT'],
  },
  {
    map: 'garba',
    title: 'Dandiya Rush',
    bots: ['OFF BEAT', 'STICK TANGLE', 'SORE FEET', 'DUPATTA TRIP', 'ONE MORE ROUND'],
  },
];

// Used to name bots in auto-generated bonus rounds (when a map's notes outgrow its ROUNDS).
export const BONUS_BOT_NAMES = [
  'CIRCLE BACK', 'QUICK SYNC', 'OUT OF OFFICE', 'LOW BATTERY', 'TRAFFIC ON ORR',
  'VISA QUEUE', 'LAST MINUTE', 'UNREAD 99+', 'BAD WIFI', 'AUTO-REPLY',
];

export const FINAL_ROUND = {
  title: 'Plant the Cake',
  defenders: ['FAREWELL SPEECH', 'PACKING LIST'],
  rushers: ['CHECK-IN COUNTER', 'EXCESS BAGGAGE', 'BOARDING CALL', 'GOODBYE', 'JET LAG', 'SEPARATION ANXIETY'],
  plantSeconds: 4,
  defendSeconds: 25,
};

export const PLAYER_NAME = 'CHIKERO';
export const PORTRAIT = 'm/chikero.jpg';

export const ENDING = {
  title: 'GG · WP',
  lines: [
    'Safe flight home, Chikero.',
    'Abu Dhabi gets its girl back.',
    'Bangalore keeps the light on.',
    "You know you'll miss us.",
  ],
  signoff: 'XOXO',
};

// Build the round list for a match on `mapId`: that map's combat rounds (each with the
// matching note), any bonus rounds for leftover notes, then the final round.
export function buildRoundList(mapId) {
  const notes = VOICE_NOTES.filter((n) => n.map === mapId);
  const list = ROUNDS.filter((r) => r.map === mapId).map((r, i) => ({ ...r, index: i, note: notes[i] || null }));
  let b = 0;
  for (let i = list.length; i < notes.length; i++) {
    const n = 4 + (i % 3);
    const bots = [];
    for (let k = 0; k < n; k++) bots.push(BONUS_BOT_NAMES[(b++) % BONUS_BOT_NAMES.length]);
    list.push({ map: mapId, title: `Bonus Round · ${notes[i].from}`, bots, index: i, note: notes[i] });
  }
  list.push({ ...FINAL_ROUND, final: true, index: list.length, note: null });
  return list;
}

// ── unlocked voice notes (persist across matches) ──
const UNLOCK_KEY = 'chikorant.unlocked';
const noteKey = (n) => `${n.map}:${n.from}`;
const memUnlocked = new Set(); // fallback when storage is blocked, so this session still works
function readUnlocked() {
  let a = [];
  try { a = JSON.parse(localStorage.getItem(UNLOCK_KEY) || '[]'); if (!Array.isArray(a)) a = []; } catch (e) { a = []; }
  return [...new Set([...a, ...memUnlocked])];
}
// Mark a note as unlocked (called when its round is won). Safe if storage is unavailable.
export function unlockNote(note) {
  if (!note) return;
  const have = readUnlocked(), k = noteKey(note);
  if (have.includes(k)) return;
  memUnlocked.add(k);
  try { localStorage.setItem(UNLOCK_KEY, JSON.stringify([...have, k])); } catch (e) { /* storage unavailable */ }
}
// Post-game film "seen" flag ('chikorant.filmSeen'), with an in-memory fallback if storage is blocked.
const FILM_KEY = 'chikorant.filmSeen';
let memFilmSeen = false;
export function filmSeen() {
  try { if (localStorage.getItem(FILM_KEY) === '1') return true; } catch (e) { /* storage unavailable */ }
  return memFilmSeen;
}
export function markFilmSeen() {
  memFilmSeen = true;
  try { localStorage.setItem(FILM_KEY, '1'); } catch (e) { /* storage unavailable */ }
}
// The unlocked VOICE_NOTES entries, in VOICE_NOTES order.
export function unlockedNotes() {
  const have = new Set(readUnlocked());
  return VOICE_NOTES.filter((n) => have.has(noteKey(n)));
}

// ─────────────────────────────────────────────────────────────────────────────
//  MAPS, PHOTOS, SLIDESHOW
//
//  Photos: drop .jpg/.png files into  public/p/  and list them below.
//  A missing file never breaks anything: it shows a styled placeholder instead.
// ─────────────────────────────────────────────────────────────────────────────

// Zyoin logo (transparent PNG). Use ZYOIN_LOGO on light surfaces (navy text),
// ZYOIN_LOGO_LIGHT on dark surfaces (cream text). Missing file → text logo.
export const ZYOIN_LOGO = 'p/zyoin-logo.png';
export const ZYOIN_LOGO_LIGHT = 'p/zyoin-logo-light.png';

// Maps she can pick on the map-select screen. `id` must match a builder in src/maps/.
export const MAPS = [
  { id: 'zyoin', name: 'ZYOIN HQ', sub: 'The office. Pantry raids, summit season, beige walls she refused to be.', tag: 'OFFICE' },
  { id: 'garba', name: 'GARBA NIGHT', sub: 'Festival grounds. Lights, dandiya, dancing without knowing a single step.', tag: 'FESTIVAL' },
];

// Framed photos hung around each map (walls, notice boards, stage screens).
const P = (f) => `p/${f}.jpg`;
export const MAP_PHOTOS = {
  zyoin: [
    { src: P('01-early/conference-table-laugh'), caption: 'Day one. Already the loudest laugh' },
    { src: P('02-office-gcc/meeting-room-trio'), caption: 'Meeting room, main character' },
    { src: P('02-office-gcc/tech-summit-sculpture'), caption: 'Summit season' },
    { src: P('02-office-gcc/conference-lobby-talk'), caption: 'Closing sponsors in the lobby' },
    { src: P('02-office-gcc/office-selfie-green-jersey'), caption: 'Desk neighbours' },
    { src: P('01-early/office-formals-bench'), caption: 'Formals. Briefly.' },
    { src: P('02-office-gcc/lanyard-palm-selfie'), caption: 'Lanyards + palms' },
    { src: P('02-office-gcc/hpe-mirror-wide'), caption: 'Event-hotel mirror tradition' },
    { src: P('02-office-gcc/white-waistcoat-portrait'), caption: 'Partnerships lead energy' },
    { src: P('03-cat-rescue/kitchen-counter-1'), caption: 'The cat rescue (1/3)' },
    { src: P('03-cat-rescue/kitchen-counter-2'), caption: 'The cat rescue (2/3)' },
    { src: P('03-cat-rescue/kitchen-counter-wide'), caption: 'The cat rescue (3/3)' },
    { src: P('01-early/polaroids-two'), caption: 'Pinned to the board forever' },
  ],
  garba: [
    { src: P('04-garba/navratri-big-group'), caption: 'Navratri, the whole gang' },
    { src: P('04-garba/navratri-five'), caption: 'Dressed for the circle' },
    { src: P('04-garba/navratri-selfie-faces'), caption: 'Zero steps known. Full commitment' },
    { src: P('06-crew/leaf-wall-crowns-1'), caption: 'Crowned' },
    { src: P('06-crew/leaf-wall-crowns-2'), caption: 'Rock on' },
    { src: P('07-nights/booth-group-hug'), caption: 'The crew' },
    { src: P('07-nights/night-stairs-group'), caption: 'One more song' },
    { src: P('07-nights/bandana-bar-selfie'), caption: 'Bandana night' },
    { src: P('07-nights/beer-poster-booth'), caption: 'Booth regulars' },
    { src: P('05-tandon/photobooth-strip'), caption: 'Photobooth, 14.08' },
    { src: P('05-tandon/halloween-interview-flash'), caption: 'Live from Halloween' },
    { src: P('05-tandon/sofa-film-laugh'), caption: 'Sofa, film, bread' },
    { src: P('06-crew/berry-and-maria-car'), caption: 'Back seat besties' },
    { src: P('06-crew/bows-selfie'), caption: 'Bows on' },
    { src: P('05-tandon/saree-mirror'), caption: 'Saree mirror check' },
    { src: P('06-crew/car-selfie-3'), caption: 'Peace from the back seat' },
  ],
};

// Post-game film (plays once, after the match that unlocks the last voice note; see the note at the top). Story order.
// Each slide: { src, title, caption } or { video, title, caption }.
// `music`: optional mp3 you add yourself (public/music/ending.mp3); it is optional: when the file is
//   absent, an original procedural piano score is generated and the reel cuts on its beat clock.
// `musicBpm` / `musicReelDropAt`: only used with an mp3. The reel cuts every 60/musicBpm seconds and its
//   drop lands `musicReelDropAt` seconds after the reel starts (set it to when the track's drop hits
//   relative to the reel). Leave both unset and the reel uses a fixed 0.9s beat with the drop at 1.8s.
// A video slide may carry `rotate: -90` (degrees) if the clip was filmed sideways; the reel turns it upright.
export const SLIDESHOW = {
  // The film's song ("dorothea"), played start to finish: `music` is the mp3, `musicMeta` its beat grid / chorus times
  // (public/music/dorothea.json). The reel cuts on that grid. If either fails to load, the procedural piano score plays instead.
  music: 'music/dorothea.mp3',
  musicMeta: 'music/dorothea.json',
  // musicBpm: 128,
  // musicReelDropAt: 4.6,
  slides: [
    { src: P('01-early/charminar-night-with-friend'), title: 'Before all this', caption: 'A girl, a city at night, and no idea what was coming.' },
    { src: P('01-early/conference-table-laugh'), title: 'Zyoin, day one', caption: 'Too loud for our beige little office. We were told she was "too much".' },
    { src: P('02-office-gcc/meeting-room-trio'), title: 'Turns out', caption: 'she was exactly what the place was missing.' },
    { src: P('02-office-gcc/tech-summit-sculpture'), title: 'Summit season', caption: 'Most sponsors on record. Biggest GCC events in the country. Casually.' },
    { src: P('02-office-gcc/hpe-mirror-tongues'), title: 'Every event hotel', caption: 'got the same mirror selfie. Tradition is tradition.' },
    { src: P('03-cat-rescue/kitchen-counter-2'), title: 'Barefoot on the counter', caption: 'because a cat was scared. Of course she climbed.' },
    { src: P('04-garba/navratri-big-group'), title: 'Garba night', caption: "Didn't know a single step. Danced till they turned the lights off." },
    { src: P('06-crew/berry-and-maria-car'), title: 'Berry', caption: 'Back seats, loud songs, louder opinions.',
      // Motion-graphics layout (motion.js renders it for any slide with `motion`). Berry's own words are the type;
      // each word's `t` is seconds into her voice excerpt (word timestamps from faster-whisper, small model; the
      // excerpt starts 0.9 s after the slide does). Shots, ink strokes, labels, key presses, `cutAt`, `route` and
      // `credit` are in slide seconds. Ink / label coordinates live in the photo frame's 960 x 1280 space.
      // Three shared memories, in order: garba nights, the girls' nights out, and playing keyboard together
      // (no photo of that one, so it is drawn). Excerpt: "Going back to your hometown, meeting your friends, the
      // career opportunities, everything is insane, and then of course like unlimited supply of Flaming Hot Cheetos."
      motion: {
        end: 15.2,
        keyLabel: 'berry & maria · keys',
        route: { t: 3.65, d: 0.85, label: 'BLR → AUH · 2,750 km' },
        credit: { t: 13.9, kbOut: 13.45 },
        shots: [
          { src: P('04-garba/navratri-five'), at: 0, pos: '50% 58%', cam: [[1.03, 1, 2], [1.13, -1.5, -2]],
            labels: [{ text: 'garba nights', x: 7, y: 6, rot: -2, t: 0.7 }, { text: 'no idea what the steps are', x: 7, y: 13.5, rot: -2, t: 1.9 }],
            ink: [{ kind: 'line', from: [70, 214], to: [560, 208], seed: 4, t: 2.9, d: 0.6 }, { kind: 'arrow', from: [330, 236], to: [380, 560], bend: -60, t: 3.2, d: 0.7 }] },
          { src: P('07-nights/bandana-bar-selfie'), at: 4.5, wipe: 'left', pos: '50% 50%', cam: [[1.13, 0, 2], [1.02, 0, 0]],
            labels: [{ text: 'girls’ nights out', x: 6, y: 5.5, rot: -2, t: 4.9 }, { text: 'berry', x: 44, y: 16, rot: -3, t: 5.5 }],
            ink: [{ kind: 'arrow', from: [470, 250], to: [600, 500], bend: 50, t: 5.35, d: 0.6 }] },
          { src: P('06-crew/berry-and-maria-car'), at: 6.4, wipe: 'up', pos: '50% 50%', cam: [[1, 0, 0], [1, 0, 0]],
            labels: [{ text: 'back seat', x: 38, y: 79, rot: -3, t: 7.0 }],
            ink: [{ kind: 'loop', c: [480, 540], r: [450, 330], rot: -4, seed: 7, t: 6.55, d: 0.8 }] },
        ],
        cutAt: 7.38,
        cutouts: [
          { who: 'b', drift: [-3.5, 0, 0.05],
            pts: [[13.3, 20.7], [20.8, 19.8], [34.4, 20.9], [45.8, 24.8], [48.1, 29.7], [49.2, 35.2], [50.2, 43.8], [51.2, 50.8], [52.7, 57.4], [55.2, 60.9], [62.5, 65.0], [66.7, 70.3], [70.0, 77.0], [71.9, 85.9], [72.5, 90.2], [62.5, 93.1], [46.9, 95.2], [29.2, 95.8], [12.5, 93.1], [0.0, 86.3], [0.0, 48.4], [0.8, 42.2], [2.6, 35.2], [5.7, 29.7], [10.4, 25.0], [12.5, 22.8]] },
          { who: 'm', drift: [3.5, 0, 0.08],
            pts: [[59.9, 22.3], [68.8, 16.7], [77.6, 15.3], [87.5, 15.9], [94.3, 20.5], [97.9, 27.0], [99.0, 34.4], [100.0, 43.8], [100.0, 93.0], [86.5, 93.0], [72.9, 90.6], [71.9, 85.9], [70.8, 77.0], [67.5, 70.7], [63.3, 66.4], [56.2, 61.7], [53.1, 58.2], [51.7, 53.9], [50.4, 46.1], [49.8, 39.1], [50.4, 32.8], [51.9, 26.6], [54.7, 23.8]] },
        ],
        // white keys 0..13 (C..B, two octaves). Berry plays the lower half, Maria the upper; call and answer, then a chord.
        keys: [[8.2, 2, 'b'], [8.62, 9, 'm'], [9.05, 4, 'b'], [9.46, 11, 'm'], [9.82, 5, 'b'], [10.3, 9, 'm'], [10.48, 7, 'b'], [10.7, 12, 'm'],
          [10.98, 4, 'b'], [10.98, 11, 'm'], [11.5, 2, 'b'], [11.65, 9, 'm'], [12.1, 0, 'b'], [12.1, 7, 'm'], [12.6, 4, 'b'], [12.6, 11, 'm'], [13.05, 0, 'b'], [13.05, 4, 'b'], [13.05, 7, 'm'], [13.05, 11, 'm']],
        groups: [
          { out: 1.85, rows: [[['Going', 0, 'q'], ['back', 0.62, 'q'], ['to', 0.92, 'q'], ['your', 1.08, 'q']], [['hometown', 1.26, 'b', 'ul']]] },
          { out: 3.55, rows: [[['and', 1.82, 'q'], ['meeting', 2.28, 'q'], ['your', 2.44, 'q']], [['friends', 2.66, 'g']]] },
          { out: 5.25, rows: [[['the', 3.74, 'q']], [['career', 3.94, 'b']], [['opportunities,', 4.54, 's']]] },
          { out: 7.5, layer: 'top', rows: [[['everything', 5.54, 's'], ['is', 5.84, 's']], [['insane', 6.48, 'e', 'zig']]] },
          { out: 8.5, layer: 'top', rows: [[['and', 7.56, 's'], ['then', 7.78, 's'], ['of', 7.9, 's'], ['course', 8.08, 's'], ['like', 8.34, 's']]] },
          { out: 12.6, layer: 'top', scale: 0.6, rows: [[['unlimited', 8.56, 'S']], [['supply', 8.92, 'q'], ['of', 9.4, 'q']], [['flaming', 9.58, 'e'], ['hot', 9.8, 'e']], [['cheetos', 10.08, 'e'], ['', 10.08, 'd']]] },
        ],
      } },
    { src: P('05-tandon/photobooth-strip'), title: 'Tandon', caption: 'Four frames, one friendship, zero serious faces.' },
    { src: P('05-tandon/halloween-interview-film'), title: 'Breaking news', caption: 'Local legend interviewed. Refuses to be normal.' },
    { src: P('04-garba/navratri-five'), title: 'Omar', caption: 'Serious by nature, until some of her rubbed off.' },
    { src: P('04-garba/navratri-selfie-faces'), title: 'Patil', caption: 'Two months, and it already felt like years.' },
    { src: P('06-crew/leaf-wall-crowns-1'), title: 'The crew', caption: 'Leaf crowns were never optional.' },
    { video: 'v/clip-1.mp4', rotate: -90, title: 'Nights like these', caption: '' },
    { src: P('07-nights/booth-group-hug'), title: '', caption: 'The booth, the hug, the noise.' },
    { video: 'v/clip-2.mp4', title: '', caption: 'We were there for all of it.' },
    { src: P('05-tandon/sofa-film-laugh'), title: 'The quiet ones too', caption: 'Sofa, film camera, bread. Perfect days.' },
    { src: P('08-maria-solo/park'), title: 'Abu Dhabi', caption: 'gets its girl back.' },
    { src: P('08-maria-solo/leaf-crown-laugh'), title: 'Bangalore', caption: 'keeps the light on for you.' },
    { src: P('08-maria-solo/leaf-crown-portrait'), title: 'Welcome home, Chikero', caption: "Not goodbye. Just see you later. You know you'll miss us." },
  ],
};

// Every photo in public/p/ (the logos excluded), in story order. The post-game film's photo
// wormhole flies through all of them. A missing file is simply skipped.
export const MONTAGE_PHOTOS = [
  P('01-early/charminar-night-with-friend'),
  P('01-early/conference-table-laugh'),
  P('01-early/office-formals-bench'),
  P('01-early/polaroids-two'),
  P('02-office-gcc/conference-lobby-talk'),
  P('02-office-gcc/hpe-mirror-selfie'),
  P('02-office-gcc/hpe-mirror-tongues'),
  P('02-office-gcc/hpe-mirror-wide'),
  P('02-office-gcc/lanyard-palm-selfie'),
  P('02-office-gcc/meeting-room-trio'),
  P('02-office-gcc/office-selfie-green-jersey'),
  P('02-office-gcc/tech-summit-sculpture'),
  P('02-office-gcc/white-waistcoat-portrait'),
  P('03-cat-rescue/kitchen-counter-1'),
  P('03-cat-rescue/kitchen-counter-2'),
  P('03-cat-rescue/kitchen-counter-wide'),
  P('04-garba/navratri-big-group'),
  P('04-garba/navratri-five'),
  P('04-garba/navratri-selfie-faces'),
  P('05-tandon/halloween-interview-film'),
  P('05-tandon/halloween-interview-flash'),
  P('05-tandon/photobooth-strip'),
  P('05-tandon/red-dress-mirror'),
  P('05-tandon/saree-mirror'),
  P('05-tandon/sofa-film-bread'),
  P('05-tandon/sofa-film-laugh'),
  P('05-tandon/sofa-film-peace'),
  P('05-tandon/white-olive-mirror'),
  P('06-crew/berry-and-maria-car'),
  P('06-crew/bows-selfie'),
  P('06-crew/car-selfie-1'),
  P('06-crew/car-selfie-2'),
  P('06-crew/car-selfie-3'),
  P('06-crew/leaf-wall-crowns-1'),
  P('06-crew/leaf-wall-crowns-2'),
  P('07-nights/bandana-bar-selfie'),
  P('07-nights/beer-poster-booth'),
  P('07-nights/booth-group-hug'),
  P('07-nights/bottle-face'),
  P('07-nights/night-stairs-group'),
  P('07-nights/tongue-selfie-wavy-wall'),
  P('08-maria-solo/curls-selfie'),
  P('08-maria-solo/leaf-crown-laugh'),
  P('08-maria-solo/leaf-crown-portrait'),
  P('08-maria-solo/park-collage'),
  P('08-maria-solo/park'),
  P('08-maria-solo/red-dress-story'),
];
