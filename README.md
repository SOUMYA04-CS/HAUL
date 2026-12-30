# HAUL — Burdwan Drive (v3 Upgraded)

Zero-build 3D truck simulator with WebGL 2 + software fallback rendering, procedural city and rough-road course, diesel audio synthesis, delivery missions, and desktop/mobile/gamepad controls.

## Project layout

- `dist/` — complete browser application and runtime assets. This is the deployable web root; its module paths are intentionally kept stable.
- `tests` — automated checks are currently kept at the repository root because they import files from `./dist/` directly. They are listed in `package.json`.
- `docs/` — development handoff, upgrade notes, and historical progress log.
- `data/bardhaman/` — OpenStreetMap extract and the Overpass query used for Bardhaman map work.
- `tools/` — one-off asset preparation utilities.
- `.github/workflows/` — GitHub Pages deployment workflow.

The project has no compile/bundling step. Do not rename or relocate files inside `dist/` without updating every dependent import, asset URL, and test.

## Run in browser

Because the app uses ES modules (`<script type="module">`), serve the `dist/` folder over HTTP (do not double-click `index.html`):

```bash
python3 -m http.server 8080 --directory dist
```

Then open **http://localhost:8080/**.

You can also upload the `dist/` folder directly to any static host such as GitHub Pages, Netlify, Vercel, or Cloudflare Pages.

## Run automated checks

```bash
npm test
```

The command runs the full regression suite defined in `package.json`. Run it from the repository root.

See [Upgrade notes](docs/UPGRADE.md), [Developer handoff](docs/HANDOFF.md), and [Development progress log](docs/DEVELOPMENT_PROGRESS.md) for further details.

## Eicher Pro 6048 XP model

Select **1** for the Eicher. Press **F** to inspect the bumper, **L** for the headlights and **X** for the hazard lights. Drag to examine the clear covers, split reflectors and amber indicators from different angles.

`dist/eicher.js` builds a separate 3D model using profiles drawn from two reference photos. Its dimensions are estimates. The sprung cab carries the curved windscreen, split side windows, door mirrors and grille. The bumper, lamp housings, steps and front wheel arches stay on the chassis. The lenses, bulbs and reflector bowls use separate materials in `dist/lights.js`. The cab uses the existing right-hand-drive interior, wheels and cargo body.

In Orbit view, look between the first two wheels on the left to see the two Exide batteries behind the guard rails. The translucent coolant bottle sits above them in the gap between cab and cargo body. Both are visual details.

## Volvo FMX model

[Volvo FMX](https://sketchfab.com/3d-models/volvo-fmx-3bce8f6c34c44b5ba06ebbc8c3880a0e) by [yarifmx](https://sketchfab.com/socolouy) is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The adaptation in `dist/fmx-full.glb.gz` retains all 555,856 source triangles. The positions and normals are 32-bit floats. Gzip only compresses the download. The duplicate left-hand-drive seats and wheel remain in the asset and are hidden in the game so the existing right-hand-drive cockpit works.

To rebuild from the original Sketchfab GLB, run `python3 tools/fit-fmx.py path/to/volvo_fmx.glb` at the repository root with NumPy and SciPy installed. The script is specific to this model's mesh order. Keep the geometry intact when making future edits.

`dist/fmx.js` reads the bundled indexed GLB and adds inner panels behind the cab seams. The cab follows its suspension and the tipper pivots independently on the chassis. If the asset fails to load, the original procedural cab remains available.

## Instruments and truck physics

Press **I** or tap the large gauges in Cockpit to enlarge the live readings, including individual tyre pressures. The Volvo also has a dedicated tyre monitor that you can tap. Tap the fuel gauge outside the cab for the same view. Press **I**, **Esc** or the close button to dismiss it. The gauge shows litres remaining and fitted tank capacity. **R** resets the truck with 30 L. Running dry cuts engine power while allowing the truck to coast and brake.

| Truck | Fitted tank | Cruise estimate | Tyres |
| --- | ---: | ---: | ---: |
| Eicher Pro 6048 XP | 350 L | 4.0 km/L | 16 |
| Volvo FMX D11 8×4 | 315 L | 2.75 km/L | 12 |

The [Eicher specification](https://www.eichertrucksandbuses.com/heavy-duty-trucks/haulage/pro-6048xp) and the [FMX 11 8×4 specification, R315S56](https://device.report/m/834e12e04ae5ad452339b884613297c158cc34a8fba452ba1a03499a938c5a1f) describe the single tanks used here. Other configurations exist. The estimates in `dist/telemetry.js` assume 60 km/h on level ground with 16 t of cargo in the Eicher or 10 t in the Volvo. They use the midpoint of the [Eicher mileage range](https://trucks.cardekho.com/en/trucks/eicher/pro-6048xp/specifications) and a [comparable FMX 460 8×4 tipper range](https://www.trucksbuses.com/trucks/tipper/volvo-fmx-460-8-4-20-3-cu-m/mileage) as a proxy for the D11. Consumption varies with acceleration, speed, grade, engine speed, load and idling.

The tyre monitor shows individual simulated gauge pressures in bar from front to rear. Read twin rows from left outer through left inner, right inner and right outer. Tyres warm during driving and braking and cool when stationary. The separate brake air reading is the reservoir pressure. Engine temperature is simulated coolant temperature in °C. These gameplay values are estimates and should not be used for servicing a real vehicle.

The Eicher starts empty with the third axle down. Press **I** while stopped to adjust cargo independently of the lift. Start the engine and press **U** to toggle the third axle. Raising requires a stop. With less than 10 t of cargo you can drive with it raised. The raised axle follows the frame over potholes. A rock or hump that touches a raised tyre briefly spins that side without loading the axle. Lowering restores normal rolling and progressive air spring support. The two black bellows sit inboard between the frame rails and third axle beam. They fold up when lifted and extend when lowered. The silver tank on the right feeds the suspension. Press **I** to see its pressure fall during operation and recover while the engine runs. At 10 t or more the truck stays parked until you press **U** or **Lower axle** and the axle is fully down. This cutoff is a game setting. Reset clears cargo and lowers the axle. With the Volvo, **U** operates the tipper outside the garage.

## Dashboard navigation

In Burdwan, press **C** to cycle cameras. Both trucks show the minimap on the dashboard tablet in Cockpit and on the HUD in Orbit and Chase. Tap the map or press **G** to toggle the route overview. Zoom, traffic and delivery markers follow the active truck across camera changes. There is no route map on the rough-road test or white pad.

## Cockpit mirrors

Both trucks have seven mirrors. Press **C** until you are in the cockpit and drag to look around. The upper door mirrors show traffic behind you. The lower pair show a wider, closer view for turns. The two smaller mirrors near the roof show the ground beside the front wheels. The mirror at the upper right of the windscreen shows the area immediately ahead of the bumper.

Live images run in cockpit mode only. The renderer skips mirrors outside the camera view and staggers updates to limit the cost of additional scene renders.

## Volvo tipper

Use **U** or **Dump** to raise or lower the bed. Press it again during travel to reverse direction. The tailgate swings from the upper pins under gravity and responds to acceleration. Its latch draws it closed during the last part of lowering. The hinge runs on the 120 Hz physics clock, so stopping the hydraulic ram does not freeze the door.
