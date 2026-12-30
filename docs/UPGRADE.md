# Upgrade notes (v3 — read with HANDOFF.md)

Run: `npm start` (or `python3 -m http.server 8080 --directory dist`) and open http://localhost:8080/
Tests: `npm test` (runs `check.js`, `test-road.js`, `test-city.js`, `test-missions.js`, `test-camera.js`)

## Fixed & Upgraded in this build
1. **Wheel zoom fix** (`dist/main.js`): replaced broken comma-operator `canvas.onwheel = ..., {passive:false}` with `canvas.addEventListener('wheel', ..., {passive:false})`.
2. **Garage camera polish** (`dist/garage.js`, `dist/main.js`):
   - Extended `solid(p)` to cover the front fascia beam (`y = 4.95–6.7`, `f = 10.2–11.3`).
   - Clamped `holdCamera()` pull-in to stay outside a 2.6 m radius from the truck center and capped FOV inflation at 68° (no fisheye snap or clipping into the truck).
   - Removed unused `walls` array and dead `garageView()` callbacks from `garage.js`, `city.js`, and `main.js`.
   - Added `garageDistance(x, z)` for accurate depot-exit mission distance readouts.
3. **Delivery mission upgrades** (`dist/missions.js`, `dist/minimap.js`, `dist/pad.css`, `dist/main.js`):
   - Added a **3D pulsing waypoint marker** (ring + light column + spinning beacon) at the active pickup/drop point, turning green while holding at the stop.
   - Added a **pulsing minimap marker** with an off-map directional edge arrow.
   - Added a **2 s hold progress bar** inside the job card.
   - Fixed `ahead()` / `direction()` to report `"Exit garage · X m"` inside the depot and `"Missed stop · X m back"` on overshoot.
   - Fixed `s.hit()` so hits are ignored after delivery and scraping doesn't endlessly reset cooldown without counting.
   - Tuned par times to realistic city speeds (Rice sacks 35 s, Steel rods 60 s, Vegetables 120 s).
   - Replaced per-frame `getBoundingClientRect()` JS positioning with pure CSS responsive rules — eliminates layout thrashing and fixes landscape-phone overlap with the speedometer.
   - Cleaned up duplicate `#job button` and `#shifter#shifter` CSS rules.
4. **Analog touch steering** (`dist/index.html`, `dist/pad.css`, `dist/main.js`):
   - Replaced binary `◀` / `▶` touch buttons with a self-centering drag steering pad (`#steerPad`) outputting proportional steer values in `[-1, 1]`.
5. **Saved settings** (`dist/main.js`):
   - Persists active truck, minimal HUD state, and headlights in `localStorage` (`haul-settings`).
   - Removed duplicate startup `render(); hud()` calls and merged truck visibility loops.
6. **Collisions, traffic & culling** (`dist/drive.js`, `dist/city.js`):
   - Road-edge collision now checks **all four truck corners** (`±1.28 m`), not just front/rear center points.
   - Traffic collision now uses **oriented bounding boxes (SAT)** so angled trucks collide accurately.
   - Traffic vehicles now ramp speed smoothly when yielding/braking instead of snapping instantaneously to `0`.
   - Split railway tracks/sleepers into a separate culling block from the station building and reduced sleeper density slightly for faster software rendering.
7. **Tooling & tests** (`package.json`, `test-missions.js`, `test-camera.js`, `README.md`):
   - Added `npm start` and `npm test` scripts.
   - Expanded `test-missions.js` and `test-camera.js` to cover the new behavior.
8. **False traffic-contact fix** (`dist/drive.js`, `dist/physics.js`, `check.js`, `test-city.js`):
   - Fixed the separating-axis (SAT) projection sign from `(cos k, +sin k)` to `(cos k, -sin k)` to match Three.js `rotation.y`, eliminating phantom sideways hits when angled trucks pass oncoming vehicles across the divider.
   - Added a vertical separation guard (`abs(p.y - ty) > 2.5`) computed via `bridge(-t.z)` so cars beneath a flyover cannot collide with trucks above (and headless Node tests keep working).
9. **Dedicated Neutral gear (`N`)** (`dist/drivetrain.js`, `dist/index.html`, `dist/pad.css`, `dist/main.js`, `check.js`):
   - Added a dedicated `N` button on the shifter and `N` keyboard shortcut (`KeyN`), working from both forward gears and Reverse (`R`).
   - Shifting up (`K` / `+`) or toggling `N` back while rolling forward auto-matches the appropriate gear (`gearFor`) instead of rejecting with `"Too fast for M1"`.
10. **Rough garage link road** (`dist/garage.js`, `dist/course.js`, `dist/drive.js`, `test-city.js`):
    - Replaced the smooth rural link road (`z = 158` to `z = 0`) with a sculpted, dusty rough road using the same potholes, boulders, washboard corrugations, and offset humps as the `Rough road` test track (with a `ROUGH ROAD` sign at the garage exit).
    - Reused the axle/cab suspension solver (`linkRide()`) in world space so wheels, chassis, cab motion, grip, and rumble audio respond directly to the exact same `linkHeight()` grid rendered on screen.
    - Aligned rough-road texture V orientation with Three.js `flipY = true` so painted potholes and boulders match the 3D mesh pixel-for-pixel.

