# HAUL Mechanical Physics & Reliability Upgrade — Progress Log

- **Repository:** `https://github.com/SOUMYA04-CS/HAUL`
- **Working directory:** `~/HAUL-wip`
- **Branch:** `mechanical-upgrade-wip` (base: `origin/main` at `daf8a50`)
- **Merge policy:** Do **not** merge into `main` until all upgrades have been tested and approved.

---

## Branch History (`origin/main..mechanical-upgrade-wip`)

- `f70c783`: Initial WIP mechanical physics upgrade (`dist/specs.js`, `dist/brakes.js`, updated drivetrain/grip/physics/audio/UI).
- `a6884c8`: Fixed Eicher sightline (`test-city.js:567`), manual-clutch stall RPM floor, `dirtFactor` precedence, dash switches & telemetry readouts.
- `f001995`: Independent review fixes (independent brake circuits, emergency spring brake guard, mobile/gamepad/analog clutch, stationary gear/reverse clutch checks, neutral after stall, per-wheel diff lock, `test-phase1.js`).
- **This revision:** Clutch disengagement threshold correction (`clutchBite <= 0.18`), individual front/rear brake circuit distribution in `grip()`, restored eight-phase roadmap (including configurable mechanical failure probability system), and completed **Phase 2 — Suspension and Vehicle Dynamics** + `test-phase2.js`.

---

## Phase 1 — Mechanical Drivetrain, Clutch, Engine Braking & Pneumatic Brakes (Completed)

- [x] Shared vehicle specs & RPM torque curves (`dist/specs.js`) for Eicher Pro 6048 XP and Volvo FMX D11.
- [x] Dual-circuit pneumatic air-brake system & emergency spring brakes (`dist/brakes.js`, `dist/physics.js`).
- [x] Individual front (`primaryBrakeForce`) / rear (`max(secondaryBrakeForce, parkForce)`) brake circuit force distribution passed directly into `grip()` (`dist/grip.js`) so single-circuit failure produces realistic axle yaw/steering behaviour.
- [x] Progressive S-curve clutch biting point (`clutchBite`), slip heat/wear, gearbox grind/wear, turbo boost/lag, soft rev limiter, lugging, over-rev wear, and forceful downshift engine braking.
- [x] Physical clutch disengagement threshold (`isClutchDisengaged`: `clutchBite(pedal, spec) <= 0.18`, ~68% pedal on Eicher / ~66% on Volvo) enforced uniformly across `canShiftCheck()`, downshifts, `selectDirection()`, and stalled-engine restart interlock (`dist/drive.js`).
- [x] Mobile `#clutchPad`, desktop telemetry `#clutchSlider`, and gamepad analog clutch (`axes[3]` / `buttons[10]`).
- [x] Neutral selection after stalling via both keyboard (`N`) and on-screen buttons (`#neutral`, `#lower`, `#higher`).
- [x] Per-wheel differential lock traction across driven axles (skipping lifted pusher axle 2 on Eicher).
- [x] Dedicated regression suite: `test-phase1.js` (included in `npm test`).

---

## Phase 2 — Suspension & Vehicle Dynamics (Completed)

- [x] **Raised tyre puncture isolation (`dist/physics.js`, `dist/telemetry.js`):** Punctured tyres on Eicher's raised pusher axle (`!t.v && t.lift > 0.02`, axle `2`) are tracked separately (`t.raisedFlatCount` vs `t.groundedFlatCount`) and isolated from rolling resistance, flat drag pull, flex excitation, rollover penalty, and rapid road-contact deflation (slow static leak `0.08 bar/s` vs grounded `1.4 bar/s`).
- [x] **Functional suspension components (`dist/course.js`, `dist/eicherExterior.js`):** `suspend()` records per-wheel `gap`, `rel`, `springForce`, `damperForce`, `bumpForce` and exposes `t.susp` (`frontCompression`, `rearCompression`, `frontDamper`, `rearDamper`, `maxTravel`, `raisedAxle`). Eicher leaf springs visibly compress/flatten (`scale.y`) alongside live shackle and telescopic shock absorber animation.
- [x] **Chassis twisting / torsional flex (`dist/physics.js`):** Frame torsional `flex` (`t.chassisTwist`) is driven directly by real cross-axle front-vs-rear left/right wheel height differentials (`(rDelta - fDelta) * 0.28`) plus cornering load and uneven road activity.
- [x] **Continuous cabin vibration (`dist/physics.js`, `dist/main.js`):** Continuous phase accumulator `t.vibPhase` driven by 6-cylinder 4-stroke diesel firing frequency (`(rpm / 60) * 3` pulses/rev), alive even at stationary idle, scaled by idle boost, engine load, lugging shudder, exhaust brake, and road roughness/grounded flats. Drives `vibY`, `vibR`, and `vibP` (wired to `cab.rotation.x` in `pose()`).
- [x] **Physical rollover simulation (`dist/physics.js`):** Real Lateral Load Transfer Ratio (`LTR = |ay| * cgEff / (g * effTrack * cos(|roll|))`) with outer grounded flat-tyre stability penalty (`0.88` effective track), progressive tipping boost above `LTR > 1.05`, automatic engine shutoff and clearing of `auto` / `ride.auto` on rollover.
- [x] Dedicated regression suite: `test-phase2.js` (included in `npm test`).

---

## Original Eight-Phase Roadmap

- [x] **Phase 1:** Mechanical drivetrain, manual clutch, engine/exhaust braking & dual-circuit air brakes.
- [x] **Phase 2:** Suspension & vehicle dynamics (raised tyre puncture isolation, functional suspension components, chassis twisting, continuous cabin vibration & physical rollover simulation).
- [ ] **Phase 3:** Thermal, cooling, lubrication & engine health (coolant overheating, thermostat, radiator fan, oil pressure & wear coupling).
- [ ] **Phase 4:** Electrical system & maintenance (dual Exide batteries, alternator charging, battery discharge, tyre/brake/clutch wear & functional servicing/refuelling).
- [ ] **Phase 5:** Audio & acoustic realism (six-cylinder diesel layering, turbo whistle, gearbox/diff whine, air-brake release, compressor cut-off, chassis rattle & window/door sound insulation).
- [ ] **Phase 6:** **Individually configurable mechanical failure probability system** (per-subsystem failure probability toggles/rates for tyre punctures/blowouts, air-line leaks, brake fade/failure, clutch/gearbox failure, engine overheat/stall, and electrical faults).
- [ ] **Phase 7:** World, road surface, mud/dirt & traffic interaction (rough link road, dynamic dirt/mud pickup, off-road grip coupling, AI traffic behaviour).
- [ ] **Phase 8:** Full QA, visual/performance polish & release approval before merging `mechanical-upgrade-wip` into `main`.

---

## Verification Results

### Full Suite (`npm test`) — **PASSED (exit 0)**
- `check.js`: Eicher terminal `123.1 km/h` (`0–60: 8.1 s`), Volvo terminal `133.0 km/h` (`0–60: 10.8 s`); understeer, braking oversteer/recovery, sound bank correlation, PCM length, lights, and SAT overlaps all passed.
- `test-telemetry.js`: Passed.
- `test-road.js`: Passed.
- `test-city.js`: `city: 1.110s`, `264552 triangles`, all sightlines, mirror cameras, steering clearances, tipper/lift rigs, traffic, and skid buffers passed.
- `test-missions.js`: Passed.
- `test-camera.js`: Passed.
- `test-phase1.js`: **8/8 PASSED** (including `0.45` partial clutch rejection under corrected `clutchBite <= 0.18` threshold).
  - Eicher (empty, 14.2 t): `123.1 km/h`, `0–40: 4.22 s`, `0–60: 7.89 s`, `0–80: 12.99 s`, RPM `2233`, boost `1.85 bar`.
  - Eicher (20 t load, 34.2 t): `119.2 km/h`, `0–40: 9.08 s`, `0–60: 17.73 s`, `0–80: 30.85 s`, RPM `2163`, boost `1.85 bar`.
  - Volvo (10 t load, 23.8 t): `133.0 km/h`, `0–40: 5.60 s`, `0–60: 10.56 s`, `0–80: 17.40 s`, RPM `2084`, boost `2.15 bar`.
- `test-phase2.js`: **6/6 PASSED**:
  1. Raised tyre puncture isolation (`raisedLoss = 0.06 bar` vs `groundedLoss = 1.08 bar`).
  2. Functional suspension spring/damper telemetry & raised axle unloading.
  3. Chassis torsional twisting (`flat = 0.0000 rad` vs `twisted = 0.0028 rad`).
  4. Continuous cabin vibration at idle (`span = 0.00323 m`, zeroed on `off` including `vibP`).
  5. Physical LTR rollover (`light = 0.32`, `heavy = 0.40`, `outerFlat = 0.46`, `settledRoll = 1.23 rad`, `innerLoad = 0`, `innerLift = 0.45`; dry-tarmac extreme turn triggers rollover, cuts engine, and settles onto its side).
  6. Individual brake circuit dynamics in `grip()` (`pFail yawRate = 0.0585` vs `sFail yawRate = 0.0502`).
