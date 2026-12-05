# DEV LIFE: free realistic character pipeline

**Result:** a realistic, fully rigged male software engineer with facial blend shapes, 13 game animations plus four generated desk animations, in-game customization, and a retargeting module for outside clips. It's a 3.2 MB GLB built only from free, open-source tools and CC0/permissive assets. Rebuild it with `npm run build:character`, which reproduces the shipped file byte for byte, and the customization parts with `npm run build:wardrobe`.

![In game: working at a desk](images/in-game-working.jpg)

## 1. Options compared

| | **Ara 3D Gen** (chosen) | **MPFB 2.0.18** (MakeHuman for Blender) | Casual Man (Prototype 0.2) |
|---|---|---|---|
| Cost / accounts | Free, MIT, no account | Free, GPL add-on, no account | Free, CC BY 4.0 |
| Base data | MakeHuman CC0 library | MakeHuman CC0 library (the same) | Hand-made mid-poly |
| Skins, hair, clothes | Bundled (20 skins, 10 hair, 13 outfits plus garments) | **Not bundled**: needs the separate system-assets download | Fixed |
| Rig | 65-bone game rig, Mixamo names, fingers, jaw and eye bones | game_engine (53, UE names), mixamo, default (face) | 17 bones, no fingers |
| Facial expressions | 34 blend shapes (ARKit-named) plus 14 visemes | None shipped (expressions folder is intentionally empty) | None |
| Animations | 261 clips, incl. idle, walk, run, jump, sit, talk, phone | None (T-pose only) | Idle, Walk, Run |
| glTF / three.js export | Native GLB, PBR textures | Blender glTF exporter; MPFB's "enhanced skin" and "procedural eyes" are procedural node graphs that don't survive glTF export | GLB |
| Extra tools needed | Node 20 | Blender 4.2+ (~350 MB) | None |

**Why Ara:** both MakeHuman-based options draw on the same CC0 asset library, so the visual ceiling in three.js is the same. Ara adds what MPFB doesn't ship: facial blend shapes, visemes, a game rig and a large animation library. It also exports web-ready materials. MPFB's better materials only exist inside Blender.

**How MPFB was assessed:** the add-on was downloaded from extensions.blender.org and checked against its SHA-256. Its bundled data, rig definitions and material node trees were inspected. A Blender render comparison wasn't possible: the Blender download ran at a few KB/s on this connection, so it was abandoned. The conclusion above rests on the add-on's contents, not on renders.

**Visual check (same lighting as the game):** the old Casual Man (left) against three Ara/MakeHuman outfits.

![Faces](images/faces-vs-old.jpg)

MakeHuman's photo-textured outfits looked more natural than Ara's procedural garments. Two outfits carry a MakeHuman logo and were excluded. The chosen look is outfit `male_casualsuit01` (navy button-down shirt, belted jeans) with Ara's white sneakers.

![Outfit line-up](images/outfit-lineup.jpg)

Stubble rendered as a grey mask, so it was dropped. Hairstyle `short02` was chosen.

![Hair](images/hair-options.jpg)

## 2. Animations

| Need | Clip | Source |
|---|---|---|
| Idle | Idle (+ "Look around" idle fidget after 9 s) | Ara keyframed |
| Walking, running | Walk, Run (in place, no root motion) | CMU mocap |
| Jumping | Jump start (entered at the push-off frame), Jump (in air), Jump land | Ara |
| Sitting | Sit down, Sit idle, Stand up (chair) | CMU mocap |
| Talking | Talk with gestures, plus procedural lip-sync visemes | Ara + `js/face.js` |
| Phone call | Phone call (with prop and baked visemes) | Ara |
| Wave | Wave (baked smile) | Ara |
| **Desk work** | **No free clips exist for this rig.** `js/deskwork.js` bakes four clips at load time from Sit idle, using two-bone IK for the hands and aimed eye bones. In all four, both hands rest on the laptop in the typing position. **Typing**: per-finger taps. **Reading**: hands still, eyes scan lines of code. **Thinking**: stops typing, head tilts up, eyes drift up and aside. **Looking around**: head turns. A contact pass then checks the hand's skinned vertices against the laptop and desk, and lifts the wrist until the whole hand sits 4 mm above them. The player switches between activities at random (weighted, with random durations). | This project (CC0) |

![Typing IK](images/typing-ik.jpg)

Playback rate follows ground speed. The slide-free speeds were measured by tracking the skinned outsole vertices in ground contact: Walk 1.92 m/s, Run 3.97 m/s. With movement at 2.4 and 5.0 m/s, the measured planted-foot drift is 18% (walk) and 12% (run).

## 3. Retargeting

Ara retargets the CMU motion capture onto the rig. For clips from other skeletons, `js/retarget.js` provides `retargetClip(sourceScene, clip, targetScene, { boneMap })`. It first rotates the target's bind pose to match the source's rest pose bone by bone, then applies world-space rest deltas, and scales hip translation by the hip-height ratio. Mixamo-style names, including the `mixamorig:` prefix, are matched automatically.

Validation:
- **T-pose rig to A-pose rig** (an Ara T-pose export of the same character; done during development): retargeted clips match the native clips to 2.25° mean on Walk/Run/Sit and 0.00° on Talk. 2.25° is exactly the difference between Ara's two exports themselves.
- **Different bone axis conventions** (`tests/retarget.test.mjs`, self-contained): a copy of the rig with a random local axis frame per bone. A naive name-based copy is off by 51° mean (108° max). Retargeting gives 0.00°.

## 4. Optimisation

- **GLB:** 8.8 MB to 3.2 MB through dedup, prune, keyframe resampling, 2K WebP textures and meshopt geometry. Visually identical in a side-by-side render.
- **GPU memory:** the export's 20 primitives all index one shared 35k-vertex buffer, and three.js builds a morph texture per geometry, which came to about 770 MB. The loader now compacts each primitive to its own vertices and drops morph data where every delta is zero, bringing that to **8.6 MB**.
- **Frame cost:** measured synchronously on Intel Iris Xe at 1600×900 while the GPU was shared with other desktop apps: 5.3 ms median for the full frame. The character costs about 1.4 ms, and game logic, mixer and face together cost 0.17 ms.

## 5. Licences

See `public/models/CREDITS.md`. Everything shipped is CC0, carries a commercial-use grant (Ara export terms, CMU mocap terms) or is MIT (three.js). CMU's requested acknowledgement is shown in the in-game credits.

## 6. Known limitations

- **Realism:** MakeHuman quality is believable game-character level, not photoreal. Hair is alpha-cut cards, and skin has no subsurface scattering.
- **Facial set:** 34 blend shapes, not the full ARKit 52 (Ara lists the full set as planned).
- **Desk animations** are procedural. They read clearly at game distance, but fingers don't hit specific keys.
- **Customization** covers outfit, hair, skin tone, eyes and sneakers. Body shape and face can't change, because all parts share one skeleton.

## 7. Fixes after play-testing

- **Eyes looked closed at the desk.** Two causes. First, baked face tracks in some clips, mixed with clips that have none, left the eyelids stuck at 0.42 (half shut): three's mixer skips writing unchanged values. Second, the focused expression squinted while the head tilted down. The fix: the face controller is now the only thing that drives the face (the loader strips baked morph tracks), the desk expressions use a little eyeWide instead of a squint, and the eye gaze is clamped so the iris never hides under the lid. Tested: lids rest at 0.1 while typing.
- **Fingers gripped the laptop edge.** The wrist target sat too far forward, so the fingertips reached the hinge. Wrists now rest on the palm rest, and the fingertips land on the keys (tested).
- **Walking through the chair.** The rolling chair now has a collider that moves with it. Fixing this exposed a movement bug: a collision push-out was being turned into velocity, which could fling the player. Fixed.
- **The chair couldn't plausibly roll.** It now has a five-spoke base on casters.
- **Robotic working.** Work is now four activities chosen at random.
- **Hands looked wrong.** An earlier hand-to-chin thinking pose pointed the fingers in the wrong direction, and the resting hands dipped up to 6.9 cm into the laptop or desk. Per feedback, the desk activities now keep both hands on the laptop: thinking is just stopping and looking up.
- **Too much back movement.** The looping 1.6 s sit-idle mocap rocked the torso on every loop, and activity switches changed the lean. Seated clips now keep the head, neck and eyes on the mocap motion, but only 15% of the body rocking, with slow breathing. All activities share one torso lean, typing runs in long stretches, and benches use a still pose with an occasional shift. A contact pass on the skinned hand vertices guarantees clearance, and a test checks it in all four activities.
- **Clicking to look around.** Moving the mouse now turns the view without a click (pointer lock on click is still available for unlimited turning).

![Working at the desk](images/in-game-working.jpg)
