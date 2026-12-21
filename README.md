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

## Volvo FMX model

[volvo fmx](https://sketchfab.com/3d-models/volvo-fmx-3bce8f6c34c44b5ba06ebbc8c3880a0e) by [yarifmx](https://sketchfab.com/socolouy) is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The adaptation in `dist/fmx.glb` simplifies and quantizes the geometry, adjusts the frame to HAUL's axle spacing and separates the cab, windows, lights, frame and six mudguards for animation and recolouring.

`dist/fmx.js` reads this asset's specific indexed KHR_mesh_quantization layout. Positions use padded signed shorts and normals use padded signed bytes. The cab follows the cab suspension, the frame supports the original tipper and each guard uses its existing wheel mount. Keep the mesh names and layout when re-exporting, or update the decoder and rig tests together. The original procedural Volvo is used if the model cannot load.
