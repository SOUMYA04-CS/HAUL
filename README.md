# HAUL — Burdwan Drive (v3 Upgraded)

Zero-build 3D truck simulator with WebGL 2 + software fallback rendering, procedural city & rough-road course, diesel audio synthesis, delivery missions, and desktop/mobile/gamepad controls.

## Run in Browser

Because the app uses ES modules (`<script type="module">`), serve the `dist/` folder over HTTP (do not double-click `index.html`):

```bash
python3 -m http.server 8080 --directory dist
```

Then open **http://localhost:8080/**.

You can also upload the `dist/` folder directly to any static host (GitHub Pages, Netlify, Vercel, Cloudflare Pages) with no build step.

## Run Automated Checks

```bash
npm test
```

(Runs `check.js`, `test-road.js`, `test-city.js`, `test-missions.js`, and `test-camera.js`.)

See [UPGRADE.md](UPGRADE.md) for what changed in this build and [HANDOFF.md](HANDOFF.md) for full controls and architecture notes.

## Eicher Pro 6048 XP model

Select **1** for the Eicher. Press **F** to inspect the bumper, **L** for the headlights and **X** for the hazard lights. Drag to examine the clear covers, split reflectors and amber indicators from different angles.

`dist/eicher.js` builds a separate 3D model using profiles drawn from two reference photos. Its dimensions are estimates. The sprung cab carries the curved windscreen, split side windows, door mirrors and grille. The bumper, lamp housings, steps and front wheel arches stay on the chassis. The lenses, bulbs and reflector bowls use separate materials in `dist/lights.js`. The cab uses the existing right-hand-drive interior, wheels and cargo body.

## Volvo FMX model

[volvo fmx](https://sketchfab.com/3d-models/volvo-fmx-3bce8f6c34c44b5ba06ebbc8c3880a0e) by [yarifmx](https://sketchfab.com/socolouy) is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The adaptation in `dist/fmx-full.glb.gz` retains all 555,856 source triangles. The positions and normals are 32-bit floats. Gzip only compresses the download. The duplicate left-hand-drive seats and wheel remain in the asset and are hidden in the game so the existing right-hand-drive cockpit works.

To rebuild from the original Sketchfab GLB, run `python3 tools/fit-fmx.py path/to/volvo_fmx.glb` at the repository root with NumPy and SciPy installed. The script is specific to this model's mesh order. It fits the frame to the existing wheel positions, retains the right-hand mirror arms, separates the clear covers from the reflectors and indicators, rigs the guards and omits unused texture coordinates. Keep the geometry intact when making future edits.

`dist/fmx.js` reads the bundled indexed GLB and adds inner panels behind the cab seams. The cab follows its suspension and the tipper pivots independently on the chassis. If the asset fails to load, the original procedural cab remains available.

## Dashboard navigation

In Burdwan, press **C** to cycle cameras. Both trucks show the minimap on the dashboard tablet in Cockpit and on the HUD in Orbit and Chase. Tap the map or press **G** to toggle the route overview. Zoom, traffic and delivery markers follow the active truck across camera changes. There is no route map on the rough-road test or white pad.

## Cockpit mirrors

Select the Volvo with **2**, press **C** until you are in the cockpit and drag to look around. The upper door mirrors show traffic behind you. The lower pair show a wider, closer view for turns. The two smaller mirrors near the roof show the ground beside the front wheels. The mirror at the upper right of the windscreen shows the area immediately ahead of the bumper.

The Eicher also uses separate upper and lower views. Live images run in cockpit mode only. The renderer skips mirrors outside the camera view and staggers updates to limit the cost of additional scene renders.


## Volvo tipper

Use **U** or **Dump** to raise or lower the bed. Press it again during travel to reverse direction. The tailgate swings from the upper pins under gravity and responds to acceleration. Its latch draws it closed during the last part of lowering. The hinge runs on the 120 Hz physics clock, so stopping the hydraulic ram does not freeze the door.
