# HAUL · Burdwan Drive

This package contains the editable game, its locally bundled dependencies, and automated checks. Keep an untouched copy as a rollback point. The starting version before this expansion was c919fb6669ffd6c52ae6b2bf0af2a34c5dc22b97. If the project has been updated, compare changes against the current hosted source before replacing anything.

## Run and verify

From the extracted folder run `python3 -m http.server 8080 --directory dist` (or `npm start`) and open http://localhost:8080/ in a WebGL 2 browser. Use a local server because the page imports ES modules. No package installation or build is needed. Run `npm test` to execute all five Node.js checks (`check.js`, `test-road.js`, `test-city.js`, `test-missions.js`, `test-camera.js`).

- `node check.js` checks manual gear retention, neutral, downshift protection, top speed, braking and rebound, full-lock understeer, braking oversteer in both directions, reverse, indicators, lighting, and synthesis.
- `node test-road.js` tests both trucks at 10, 20, 30 and 40 km/h. Its columns are truck, speed, maximum absolute suspension deflection in mm, maximum vertical cab displacement in mm and peak road-induced cab roll in degrees.
- `node test-city.js` checks the route for intrusive prop vertices, then tests engine interlock, startup, scripted manual and demo garage departures for both trucks, checks steering takeover, builds the geometry, simulates full automatic laps and station approaches, checks traffic separation and surface switching, and exercises the articulated rigs. Canvas drawing is stubbed out. This test cannot validate the rendered appearance or frame rate.

## Controls

W / S for throttle and brakes, A / D to steer, Q for reverse at rest, 1 / 2 to switch truck, C for camera, F for bumper detail, T for surface, P for the separate demo, R for reset and M for sound. L toggles lights. Z / V select indicators and X toggles hazards. The help button lists gamepad controls. Changing the location or truck starts a new run.

Burdwan opens in Bay 01 on an open field outside town, engine off. Follow the 193 m link road into GT Market on the left of GT Road. Choose GT Market in the location menu to start beside the stalls. Start engine with E, the on-screen button or D-pad right. Engine audio starts muted and can be enabled with M or the speaker button. Once M1 appears, hold W, Drive or RT. Steer through the bends. Press K to shift up or J to shift down, or use the + and − buttons. On a standard gamepad use A for up, X for down, B for reverse, Back to change trucks and D-pad left to toggle the HUD. Press N for neutral or shift down from M1. The automatic clutch handles launch and gear engagement. P after ignition starts the demo from the bay. R, changing trucks and returning to Burdwan all start back in the garage. Explicit route jumps still start at the selected location with the engine running. Choose a location to jump to it. Outside the parked bay, the demo starts fresh at the selected location and completes a lap or a separate station approach. Steer or use a pedal to take manual control. The station access is on the right after the gate, before the flyover. On Rough road, pick a speed before Auto run. White pad retains the two parked trucks and the previous braking and steering tests.

Use H or the eye icon for minimal mode. The city map follows the truck with north at the top. Tap it or press G for the route overview. Cyan dots show traffic and the orange arrow shows the truck.

## Source map

- dist/main.js orchestrates scene assembly, input, cameras, fixed simulation steps and UI. dist/drive.js routes environments, traffic interactions, auto drive and articulation.
- dist/garage.js builds the garage and rural link, defines its terrain and scripts the demo departure. The front of the bay points along local negative Z. The distance parameter follows the rear bogie, so changing the wheelbase, gate or road alignment requires a clearance check for both trucks. City traffic yields during departure. Roof and walls stay solid; `holdCamera()` keeps the outside camera from passing through them.
- dist/market.js builds nine shops and seven static handcarts. All stalls are scenery. Raised kerbs, trees, shop walls and ground-level fixtures are registered before batching. Open shoulders are drivable. dist/garage.js computes the smooth approach using a length table. Keep the final tangent aligned with the city lane, and leave the merge clear when editing the loop.
- dist/city.js builds shops, the arch, bridge, station, train, trees and vehicles. dist/course.js is the shared route centreline, elevation and suspension solver. dist/land.js builds road geometry and materials. dist/render.js contains GPU and software rendering.
- dist/physics.js handles driveline, steering, braking, weight transfer and original cab response. Keep the 120 Hz physics step and the two suspension substeps. The former speed assist and automatic shifting have been removed. Preserve manual control even at high steering lock.
- dist/drivetrain.js sets simulated redline speeds, clutch timing, throttle response and downshift checks. dist/grip.js uses a single-track model with separate tyre slip, longitudinal weight transfer, combined grip and low-speed kinematics. dist/minimap.js draws the route and nearby traffic.
- dist/chassis.js, cab.js, front.js, parts.js, interior.js and lights.js build the trucks. dist/diesel.js plus engines.wav handle engine and suspension audio. Run `node audio-bank.js` only if changing the synthesized loops.

- dist/contact.js indexes roadside shapes before mesh batching, sweeps truck footprints and compares vehicle elevation. Keep the city physics step at 120 Hz. The accepted truck pose is used for NPC movement. Render-only culling goes through city.refresh().
- dist/fleet.js defines the eight stylised passenger vehicles. Keep the footprint and distance model in dist/city.js aligned with the full model.
- dist/skid.js draws bounded rubber trails using axle slip and estimated braking demand. dist/tracks.js handles mud transfer separately. Use the white pad rolling turn test at 80 km/h to inspect the trails.

## Results and limits

With scripted shifts near 93% of each gear, the Eicher reached 123.1 km/h and the Volvo reached 133.2 km/h. Simulated 0–60 km/h took 13.8 s and 9.4 s respectively. The game uses boosted power and illustrative tyre parameters. It does not predict real truck performance or rollover. The driving demos start in a preset gear and use a programmed path or speed. In ordinary play, the driver operates the throttle, brakes, steering and gears.

The city is a fictional 1.53 km loop with a station forecourt. The district's public description of Curzon Gate, GT Road, Burdwan Junction and NH 19 informed the design. See https://purbabardhaman.nic.in/tourist-place/lord-curzon-gate/. All meshes are procedural. The distances and alignment are invented. There is no Google map data. Traffic follows fixed lanes, slows for approaching obstructions and validates its next pose. Contacts stop the truck without simulating damage or impulse exchange. Some small decorative props and the animated train lack individual collision shapes. The auto tour follows a mathematical line. The suspension model uses estimated parameters, with no real vehicle validation.

At 20 km/h, simulated Eicher travel / cab movement / roll reached 125 mm / 148 mm / 3.5 degrees. The Volvo reached 132 mm / 197 mm / 3.0 degrees. Both settled on the runout. These figures are for the centreline of the 120 m course.

## Review order for the next model

1. Check the final build in Android Chrome portrait and landscape, then on desktop with a controller. The desktop software-rendered preview was checked for garage framing, ignition, parked cockpit visibility, link road, GT Market location jump, minimap, minimal HUD, shifting and the 80 km/h rolling turn test. The fallback renderer now clips triangles at the near plane to keep the garage roof out of the cab view. Retest that case after any camera or renderer edits. Check startup, visibility of the street and station, cab mirrors, lighting and performance on the flyover. Test changing environment during a run. Keep a screenshot of each issue.
2. Test manual entry and exit at the station and impatient overtakes. For more realistic traffic, extend the lane-following code with intersection logic and passing decisions. Add route branches to the existing centreline only after verifying both directions.
3. If the software renderer is slow, profile triangles and draw calls in the visible city blocks. Reduce distant geometry first. Keep physics independent of render frequency.
4. Run all five checks on a copy before publishing. Record the change list, failed tests and the last passing version. For regressions compare against this checkpoint and revert only the affected changes.
