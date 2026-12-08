# CHIKORANT

A short first-person tactical shooter made as a private farewell gift for Chikero as she heads home to Abu Dhabi.
Built with Vite + three.js. Everything is procedural or bundled locally: all geometry, textures and sounds are generated at runtime. The only external request is Google Fonts.

## Run it

```bash
npm install
npm run dev       # http://localhost:5173
npm run build     # static site in dist/
npm run preview   # serve dist/ locally
```

## Adding a voice note (the only thing you should need to edit)

1. Drop the files in `public/vm/<name>.mp3` and `public/m/<name>.jpg`.
2. Add one line to `VOICE_NOTES` in `src/config.js`, with `map` set to the map whose match should unlock it (`'zyoin'` or `'garba'`, the ids in `MAPS`):

```js
{ map: 'zyoin', from: 'Name', photo: 'm/name.jpg', audio: 'vm/name.mp3', line: 'Danced like nobody was watching. Name checks in.' },
```

Notes are split per map: she picks one map per match and plays both to hear everything. In a match on a map, the first combat round with that `map` in `ROUNDS` unlocks the first note with that `map`, the second round the second note, and so on. Today ZYOIN HQ gives Berry (The Beige Office) and Tandon (Summit Season); GARBA NIGHT gives Omar (Garba Night) and Patil (Dandiya Rush). Both matches end with the final "Plant the Cake" round. A map with more notes than rounds gets bonus rounds automatically before the final round; a round with no note shows its "another voice note is on its way" placeholder. To add a round, add an entry with `map`, `title` and `bots` to `ROUNDS`.

Unlocked notes are remembered across matches in `localStorage` (`chikorant.unlocked`). The ending screen replays only the unlocked ones and says which map the rest are waiting on (and that unlocking them all earns the final cut); `unlockedNotes()` in `src/config.js` returns them in `VOICE_NOTES` order.

**The post-game film** (`src/slideshow.js`: the song "dorothea", the photo reel and a friend slide per voice note) does not play after every match. Matches before the last voice note unlocks go straight to the ending screen. The match that unlocks the last note plays the full film automatically, then the ending screen. Every later match skips it and the ending screen offers "REPLAY THE FILM" instead. "Seen" is remembered in `localStorage` (`chikorant.filmSeen`). For testing, add `?film` to the URL to force the film after the next match (`?debug` still exposes `window.G`).

Round titles, bot names and the ending text are also in `src/config.js`.

## Controls

Desktop: WASD to move, mouse to aim, click to fire, R to reload, Space to jump, Shift to walk, Q/E/X for abilities, F to plant, Esc to pause (volume, sensitivity, quality).
Phone (landscape): left stick to move, drag on the right half to aim, plus FIRE / JUMP / R / Q / E / X and PLANT buttons. Aim assist is stronger on phones.

## URL flags

- `?q=low` or `?q=high` forces a quality level. Phones default to low: no shadows, no bloom, lower pixel ratio.
- `?debug` exposes `window.G` for testing. `?skip` jumps straight into round 1 (add `&map=garba` to pick the map).

## Deploy (Vercel)

The project root for Vercel is this `chikorant/` folder (`vercel.json` is included).

```bash
cd chikorant
npx vercel --prod
npx vercel domains add chikero.1597.in
```

Then add this DNS record at the DNS host for `1597.in`:

| Type  | Name      | Value                  |
|-------|-----------|------------------------|
| CNAME | `chikero` | `cname.vercel-dns.com` |

`1597.in` uses Cloudflare DNS, so set the record to **DNS only** (grey cloud) so Vercel can issue the SSL certificate. Vercel also accepts its project-specific target `4083706a3192fd7b.vercel-dns-017.com` in place of `cname.vercel-dns.com`.

Live now at **https://chikorant.vercel.app/** (Vercel project `chikorant`, deployment protection off so the link is public). The custom domain is optional.

The game is served at the root URL, so the printed QR code can point straight at `https://chikero.1597.in/`.

## Code map

| File | What it does |
|------|--------------|
| `src/config.js` | Voice notes, rounds, bot names, ending text |
| `src/game.js` | Renderer, player controller, weapon, abilities, round flow, HUD |
| `src/maps/index.js` | Map registry + the map interface contract (read this before adding a map) |
| `src/maps/zyoin.js` | The ZYOIN HQ office map: reception, photo wall, pantry, open office, Summit Hall, nav graph |
| `src/mapselect.css` | Map-select screen (shown after LOCK IN) |
| `src/physics.js` | Capsule-vs-AABB collision and ray queries |
| `src/bots.js` | Deadline Bots: model, AI, projectiles, waypoint navigation |
| `src/weapon.js` | "The Aux Cord" viewmodel |
| `src/post.js` | Bloom, ACES tone mapping, golden grade, vignette, FXAA |
| `src/fx.js` | Particles, tracers, decals, confetti, fireworks |
| `src/audio.js` | Procedural WebAudio sound effects and music |
| `src/ui.js`, `src/style.css` | Agent select, HUD widgets, unlock card, ending |

Private, non-commercial fan gift. Not affiliated with any game studio.
