# DEV LIFE — Prototype 0.2

Third-person browser game: a realistic, rigged software engineer in an office campus. He walks, runs, jumps, sits
on benches, works at a laptop, talks, waves and takes phone calls, with facial expressions and body language.
His outfit, hair, skin tone, eye colour and sneakers can be customised in-game.
Plain HTML/CSS/JS + three.js. No build step, no backend.

## Run it

Browsers block model loading from `file://`, so serve the folder over HTTP:

```bash
cd rolelpay
npm start                          # = python3 tools/serve.py 8000 (no-cache server)
# no Python?  npx http-server -p 8000 -c-1 .
```

Use `npm start` rather than plain `python3 -m http.server`: that server lets the browser cache the ES modules, and
after an update it can mix old and new files and get stuck on "Loading… 0%". If that ever happens, press
**Ctrl+Shift+R** (hard refresh). The page now shows an error instead of hanging if a script fails to load.

Open **http://localhost:8000** in Chrome. The cursor is hidden over the game and the mouse always looks around.
Your first click or movement key captures the mouse for unlimited turning; Esc gives the cursor back.
**Follow camera** (default): once he walks, the camera swings round behind him. W runs straight, W+A / W+D keep
curving left / right while held, and A or D alone circles. Press **V** to switch to free look,
where the camera stays where you turned it, and V again to go back.

| Key | Action |
|---|---|
| W A S D (or arrows) | Move, relative to the camera |
| Shift | Run |
| Space | Jump |
| E | Sit on a bench / work at a laptop desk (press again, or move, to stand up) |
| T | Talk (gestures + lip movement) |
| G | Wave |
| F | Phone call |
| K | Customize (outfit, hair, skin tone, eyes, sneakers); also the button under the title |
| Mouse | Look around just by moving it; click for unlimited turning · Wheel = zoom |
| C | Credits |

There are two co-working desks in the courtyard, either side of the fountain. Every bench can be sat on.
At a desk he works on his own schedule: mostly long typing stretches, with an occasional pause to read (his eyes
scan the code), think (stops typing and looks up) or glance around. His hands stay on the laptop and his back
stays calm. Only his head and eyes move naturally. On a bench he sits still and only shifts now and then.
Everything runs offline: three.js r170 is vendored in `vendor/three/` and the model is in `public/models/`.

## Entering DEV LIFE Tower

The tall tower east of the courtyard is **DEV LIFE Tower**, and you can go inside it.

1. Walk up to its entrance (follow the paved forecourt from the courtyard). The prompt **E — Enter DEV LIFE
   Tower** appears; press E or click the prompt.
2. After a white flash you're in the **reception**: a double-height lobby with a reception desk (the receptionist
   waves and watches you; press E at the desk to talk), lounge, coffee bar, living wall, media screen, speed
   gates (the flaps open as you walk through). Through the front glass you see the real campus courtyard.
3. Go through the gates into the lift lobby. The **destination board** stands there; it is the only floor keypad
   and is on the ground floor only. Press E, type a floor and press GO. There is **no floor 13**: floors run
   1–12, then 14–39. The board says which lift to take, e.g. *"Floor 25 → go to lift E (right side) →"*.
4. The six lifts (A–F) show their current floor above their two-leaf doors. Yours comes down, its lantern lights
   up and the doors open. Walk in: the doors close and the ride indicator shows ▲ / ▼ (● when standing) and counts
   the floors.
5. The doors open on your **office floor** and stay open until you have walked out, or press E inside to close
   them. The empty lift then goes back down to G by itself. The office floor has open-plan desks you can sit at
   and work (E), a meeting room, kitchen, lounge, "LEVEL n" signage and a skyline view that matches the height.
   Outside the windows is the same campus you walked through, seen from that floor's real height.
   Upper floors have a **call button** at each lift (E at the door). Step in and press E for the lift's
   **number panel**: choose any floor, or G for the reception. You can walk around inside the car while it rides.
6. To leave, stand on the entrance mat in the reception and press E (**Exit to campus**).

## Milestone 1: First Day

A few seconds into the game your phone rings: **Ananya Iyer, HR Business Partner** at DEV LIFE. Press **E** to
answer; he holds the phone to his ear while she talks. You can keep walking during the call, and the phone stays at his ear. Choose answers with **1 / 2 / 3** (or click) and continue with **E**.

1. **The call.** Ask her to confirm the address, then repeat it back. "Floor 13" and "Tech Park" are wrong, and she
   corrects you. The right answer is **DEV LIFE Tower, Floor 25**. The address is saved and becomes your objective
   (top left), with a yellow marker over the target and the distance.
2. **Get there.** Go to the tower, type 25 on the destination board, take the lift it gives you.
3. **Meet her.** On floor 25 she waits by the lifts and waves. Talk to her (E), and she asks you to follow her. If
   you fall behind, she stops and calls you.
4. **Her cabin.** She hands you your **laptop** (it appears bottom right).
5. **Your desk.** She walks you to a window desk with your name plate. Nobody will ever ask you to leave it. You can
   sit at other people's desks and on sofas too, but the owner comes back after a while and asks for the seat:
   sharply if you're strangers, casually if you're friends. Then you have to stand up.

Progress is saved in the browser and reloading resumes at the last checkpoint. To play it again, run
`devlife.story.reset()` in the DevTools console.

### People

- **Office floors:** colleagues work at their desks (typing, reading, thinking), take coffee and lounge breaks,
  stand at the windows or the whiteboard, and walk around desks and sofas on a navigation grid built from the
  floor's collision. Vikram has a favourite sofa spot.
- **Reception:** the receptionist, a security guard, a visitor waiting on a sofa and a courier.
- **Campus:** a jogger, a man walking laps round the fountain, two colleagues chatting, someone on a call, an intern
  on a bench and Zoya, who waves you towards the tower.
- Walk up to anyone with a name and press **E** to chat. After a few chats you become **friends** (saved), and
  friends are relaxed about seats.
- The women are separate models (`public/models/people/`), generated with the same free pipeline as the player
  (`tools/character/build-people.sh`, character files in `tools/character/people/`).

## Sound

Sound starts with your first click or key press (browser rule). **M** mutes it, and the setting is remembered.

- **Footsteps** follow his feet (heel strikes from the animation) and change with the ground: courtyard paving,
  grass, road, the polished stone of the reception, office carpet, the metal floor of a lift. Running is faster
  and heavier, and jumps land with a thud. Colleagues' footsteps come from where they are walking.
- **Effects:** keyboard clicks while you (or someone next to you) type, lift chime and door motors, the hum of
  a moving lift, keypad beeps, the phone ringtone.
- **Ambience:** wind, birds and distant traffic on the campus; a softly murmuring, echoing hall in the reception;
  air conditioning and distant typing on the office floors.
- **Voice-over:** Ananya, the player and every named colleague speak their lines. During the phone call her voice
  sounds like a phone; in person, people sound louder or quieter and left or right depending on where they stand.
  Your chosen answers are spoken in your voice too.

The voices are rendered offline, once, with free tools (no online service is used, nothing is sent anywhere):

```bash
python3 -m venv tools/voice/.venv && tools/voice/.venv/bin/pip install piper-tts soundfile numpy   # once
npm run build:voice        # renders js/lines.js -> public/audio/vo/*.ogg (~3 MB)
```

The first run downloads the VCTK voice model (Piper 1.5+ format) into `tools/voice/.cache/`. After you edit
a line in `js/lines.js`, run it again: only new or changed lines are rendered. Without the voice files the game
works the same, just without speech.

## DEV LIFE Tech Tower (exterior preview)

A separate, highly detailed 3D office tower for IT companies: 218 m, with podium lobby, sky gardens, louvered
crown, helipad and spire. It has day/dusk/night lighting and camera presets. Open
**http://localhost:8000/tower/** with the same server. Details: [tower/README.md](tower/README.md).

## The character

`public/models/dev-engineer.glb` (3.2 MB) was generated with **Ara 3D Gen** from the **MakeHuman CC0** asset library.
It has a 65-bone game rig with fingers, jaw and eye bones, 34 facial blend shapes (ARKit-named) and 14 speech
visemes. Animations come from CMU motion capture and Ara keyframes. The typing animation is generated in-game.
All of it is free for commercial use. See `public/models/CREDITS.md`.

Why this pipeline, the comparison with MPFB/MakeHuman, the measurements and the screenshots:
**[docs/character-pipeline.md](docs/character-pipeline.md)**.

Rebuild from scratch (free tools only, pinned versions; the base model rebuild reproduces the shipped file byte for byte):

```bash
npm install                     # build tools: glTF-Transform, sharp (and Playwright for tests)
npm run build:character         # base model  <- tools/character/dev-engineer.params.json
npm run build:wardrobe          # outfits, hair, skin and eye textures <- tools/character/wardrobe.json
```

### Customization

The customize panel (K) offers 5 outfits, 4 hairstyles, 4 skin tones, 4 eye colours and 5 sneaker colours. The
choice is saved in the browser and restored on the next visit.

- **Outfits** are whole-body variants (`public/models/wardrobe/outfit-*.glb`, 2.1–2.6 MB each). Ara removes the
  skin hidden under clothes, so the body has to change with the outfit.
- **Hair** parts are `hair-*.glb` (0.6–1.6 MB).
- **Skin tone and eyes** swap textures; MakeHuman skins share UVs (`textures/*.webp`, 40–220 KB).
- **Sneakers** are tinted at runtime.

Every variant is generated from the same body parameters, so its meshes bind to the base skeleton. All animations,
the face and the desk clips keep working. Parts download only when picked. If the wardrobe folder is missing, the
game runs with the default look and hides the button. To add options, edit `tools/character/wardrobe.json` and run
`npm run build:wardrobe`; the panel builds itself from that file.

### Using other animations

The rig uses Mixamo bone names. To play a clip made for a different skeleton (T-pose, different bone axes,
`mixamorig:` prefixes), retarget it first:

```js
import { retargetClip } from './js/retarget.js';
const clip = retargetClip(otherGltf.scene, otherGltf.animations[0], characterScene, { boneMap: { /* optional */ } });
animator.add('myClip', clip);
```

## Project layout

```
index.html            HUD, prompts, loading / error / credits overlays, import map
css/style.css
js/config.js          every tuning number (speeds, clip names, seats, camera, shadows)
js/main.js            renderer, lights, load flow, game loop
js/character.js       GLB loading (geometry compaction, hair AA), animation blender
js/player.js          movement, collision response, jumping, seats, emotes, state machine
js/face.js            blinking, expressions, procedural lip-sync, head look-at, phone prop
js/deskwork.js        generates the desk clips (typing, reading, thinking, looking around) with IK, eye gaze and a hand-contact pass
js/wardrobe.js        customization: loads outfit/hair parts, binds them to the skeleton, swaps textures
js/interior.js        DEV LIFE Tower interior: reception lobby and office floors (own collision worlds)
js/lifts.js           lift bank with destination dispatch, doors with sensors, floor displays, rides
js/npc.js             receptionist and security guard (cloned rig, dressed, animated, face and look-at)
js/desks.js           work desks + rolling chairs (seats), shared by the campus and office floors
js/retarget.js        humanoid clip retargeting between skeletons
js/camera.js          third-person camera: mouse look, follow (V toggles), pointer lock, wall avoidance
js/collision.js       circle-vs-box/cylinder collision, ground height, camera ray tests
js/world.js           office campus (procedural textures, instanced props, desks), sky
js/input.js, js/ui.js
public/models/        dev-engineer.glb, CREDITS.md, wardrobe/ (customization parts + textures)
tools/serve.py        local no-cache dev server (npm start)
tools/character/      build.sh, build-wardrobe.mjs, params, wardrobe.json, licence texts
docs/                 character pipeline write-up and images
vendor/three/         three.js r170 (MIT) + GLTFLoader, meshopt decoder, BufferGeometryUtils, RoomEnvironment
tests/                Playwright browser tests
```

## Behaviour

- **States:** Idle, Walking, Running, Jumping, Sitting, Working, Talking, Waving, On phone. Every clip change
  cross-fades. Weights always sum to 1, so the bind pose never shows, and walk↔run fades are phase-matched.
- **Movement:** camera-relative, delta-time based, with smooth acceleration. Diagonals are normalised. He turns to
  face where he's going and slows to turn around rather than moonwalking. Jumping has coyote time and an input
  buffer; take-off starts from the push-off frame, so it responds instantly. Walk 2.4 m/s and run 5.0 m/s, with
  clip speed matched to ground speed.
- **Seats:** pressing E walks him onto the seat's standing spot, then he sits. At a desk the rolling chair (five
  casters) slides in and he starts working. He picks activities at random: typing, reading, thinking, looking
  around. Standing reverses the sequence. The chair has a collider that moves with it.
- **Face and body language:** the face controller is the only thing that drives the face. Blinking is natural,
  including occasional double blinks. Expressions follow the state: focused or reading at the desk (eyes kept open,
  gaze limited so the iris never hides under the lid), thinking, relaxed when seated, effort when running or
  jumping, smiling when waving. Lips move while talking. His
  head turns toward the camera when idle or chatting, but never past the shoulder. After standing still for 9 s
  he looks around.
- **Collision:** buildings, cars, desks, desk chairs, lamps, trees, the fountain and the boundary. He slides along walls and can
  jump onto benches and planters.

## Verified

Tested in Google Chrome (Linux) with Playwright. Run `npm install && npm start`, then `npm test` in a second
terminal. All 182 checks pass, across nine suites (including `tests/people.test.mjs`: the cast and Milestone 1, and `tests/sound.test.mjs`) including the tower viewer (`tests/tower.test.mjs`) and entering the
tower (`tests/tower-interior.test.mjs`):

- `movement`: idle, walk and run speeds, release behaviour, diagonals, camera-relative directions, jump, wall and
  car collision, wall sliding, camera wall avoidance, jumping onto a bench, boundary.
- `interaction`: bench sit and stand with no position pop. At the desk: fingertips on the keys (not the hinge),
  moving fingers, eyes open (lids at rest, gaze within 10°), hands never dipping into the laptop or desk in any
  activity (checked on the skinned vertices), thinking tilts the head up without moving the hands, the back
  staying calm (chest moves under 2 cm in 3 minutes) while the head still moves, and random but unhurried
  activity changes. On a bench he sits still most of the time. The chair
  blocks the player. Talking with moving lips and eye contact, wave with a smile, phone prop shown and hidden,
  natural blink rate, look-at limits, idle fidget, all three jump clips.
- `customize`: every outfit renders a full body with the head under the hair; variant skin stays on the hand bone
  through a wave; the variant face blinks; every hairstyle sits on the head; skin, eye and sneaker swaps apply; the
  panel shows the worn look; the look survives a reload; reset works; missing wardrobe files fall back cleanly.
- `retarget`: clips from a rig with different bone axes retarget with 0.00° error (a naive copy is off by 51°).
- `quality`: planted-foot drift (walk 18%, run 12%), no blend pops under rapid key tapping, smooth camera, free
  mouse look without clicking (paused over the customize panel), drag fallback, credits, the body rendering at human size, a clear error if the model can't load, no console errors.

**Performance** (Intel Iris Xe, 1600×900, shadows on, measured while sharing the GPU with other desktop apps):
5.3 ms median per frame, with the character about 1.4 ms of that and logic 0.17 ms. The GLB is 3.2 MB, and
morph-target GPU memory is 8.6 MB after the loader's geometry compaction (about 770 MB without it).

## Known limitations

- MakeHuman realism is believable game-character level, not photoreal (hair cards, no subsurface skin).
- 34 facial blend shapes, not the full ARKit 52.
- Desk animations are procedural. They read clearly at game distance, but fingers don't press specific keys.
- Customization can't change body shape or face: every part must share one skeleton. Hair colour isn't adjustable
  yet (each hairstyle keeps its own colour).
- Collision uses simple shapes, with no slopes or stairs.
- Prototype 0.1's source wasn't in this folder, so the campus was rebuilt to the described layout.

## Credits

- Character: generated with Ara 3D Gen (MIT) from MakeHuman assets, CC0 1.0.
- Motion capture: The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with
  funding from NSF EIA-0196217.
- three.js: MIT License (`vendor/three/LICENSE`).
# roleplay
