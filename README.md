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
