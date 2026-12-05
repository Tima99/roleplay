# DEV LIFE Tech Tower: exterior preview

A standalone 3D viewer for a highly detailed Grade-A office tower for IT companies. It shows the outside only
(this is the first step). The tower is built procedurally in three.js: no model files, no downloads, no online
services. Everything is in this folder and `../vendor/three/`.

## Run

From the project root:

```bash
python3 -m http.server 8000      # or: npm start
```

Open **http://localhost:8000/tower/** in Chrome. Drag to orbit, scroll to zoom, right-drag to pan.

- **Lighting:** Day, Dusk, Night.
- **Views:** Hero, Street, Entrance, Sky garden, Crown, Aerial.
- **Auto-rotate** button.

![Day](screenshots/day-hero.jpg)

## What's modelled

| Part | Details |
|---|---|
| Podium (13.5 m) | Stone colonnade (instanced columns), soffit with downlights, recessed double-height glass lobby with visible interior (timber lift core and doors, reception desk with LED strip, lobby sign, planters and trees, lit ceiling), cantilevered entrance canopy with "WELCOME" fascia and downlights, two revolving doors (animated), illuminated "DEV LIFE TECH TOWER" fascia sign, LED media wall (code and live dashboard), green roof with trees, benches, skylights and glass parapet |
| Tower shafts | Two stepped sections (21 + 15 floors, 4 m floor-to-floor) with chamfered corners. Unitised glass curtain wall on a 1.5 m module, with office interiors behind the glass (lit by floor at night). Aluminium mullions, deep champagne vertical fins, floor-slab bands and LED corner strips |
| Sky gardens | Terraces at each setback: timber deck, glass balustrade with handrail, planters and trees, LED cove at the edge |
| Crown | Four mechanical floors behind horizontal louvers, illuminated "DEV LIFE" logos (south and north), champagne fin screen with an LED top ring, helipad on columns with perimeter lights, 42 m spire with rings, blinking red aviation lights |
| Site | Granite plaza, reflecting pool, stacked metal sculpture, three waving flags, drop-off lane with taxis, two streets with markings, crosswalks and curbs, street lamps, bollards, benches, ~400 trees, people for scale, background city blocks |
| Lighting | Physical sky with matching reflections (re-generated per lighting mode), sun shadows (4096 map), bloom for lights. At dusk and night the offices, LEDs, signs, lamps and car lights come on, along with real lobby and canopy lights; at night, stars |

Height: 218 m to the spire tip. 42 levels.

![Night](screenshots/night-hero.jpg)
![Entrance at night](screenshots/night-lobby.jpg)
![Crown](screenshots/day-crown.jpg)

## Files

```
tower/index.html          page, UI
tower/css/tower.css
tower/js/main.js          renderer, sky/environment, lighting modes, bloom, camera presets, loop
tower/js/tower.js         the building (podium, shafts, sky gardens, crown, helipad, spire)
tower/js/site.js          plaza, roads, drop-off, landscaping, context city
tower/js/props.js         instanced trees, lamps, bollards, benches, cars, people
tower/js/textures.js      procedural textures (office interiors, stone, paving, signage, helipad…)
tower/screenshots/        preview images
```

Uses three.js r170 from `../vendor/three/`: OrbitControls, Sky, RoundedBoxGeometry and the bloom post-processing
passes (MIT). These were copied there from the local npm cache.

## Performance and tests

On integrated Intel Iris Xe at 1600×900, with shadows and bloom: 2.4–5.6 ms per frame (p90 under 8 ms). The
scene builds in about 0.25 s.

`npm test` (with the server running) includes `tests/tower.test.mjs`. It checks that the page loads, that all
18 lighting × view renders are non-blank, that day/dusk/night brightness is ordered correctly, that the doors
turn and the aviation lights blink, that the night lights switch on and off, and that there are no console errors.

## Next steps (not built yet)

Interiors you can enter, more tenant branding, and placing the tower in the DEV LIFE campus.
