# HAUL Mechanical Physics & Reliability Upgrade — Progress Log

- **Repository:** `https://github.com/SOUMYA04-CS/HAUL`
- **Working directory:** `~/HAUL-wip`
- **Branch:** `mechanical-upgrade-wip` (base: `origin/main` at `daf8a50`)
- **Merge policy:** Do **not** merge into `main` until all upgrades have been tested and approved.

---

## Branch Comparison (`origin/main..mechanical-upgrade-wip`)

- `f70c783`: Initial WIP mechanical physics upgrade (`dist/specs.js`, `dist/brakes.js`, updated `diesel.js`, `drive.js`, `drivetrain.js`, `eicher.js`, `eicherInterior.js`, `grip.js`, `interior.js`, `physics.js`, `telemetry.js`).
- `a6884c8`: Fixed Eicher sightline (`test-city.js:567`), manual-clutch stall RPM floor, `dirtFactor` precedence, dash switches & telemetry readouts.
- **This revision (Independent Review Fixes for `a6884c8`):** Addresses all 10 findings before starting the original Phase 2.

---

## Phase 1 — Mechanical Physics, Drivetrain & Pneumatic Brakes (Completed + Review Fixes)

### Original Phase 1 Tasks
- [x] Shared vehicle specifications & RPM torque curves (`dist/specs.js`) for Eicher Pro 6048 XP and Volvo FMX D11.
- [x] Dual-circuit pneumatic air-brake system & spring parking brake (`dist/brakes.js`).
- [x] Advanced drivetrain (`dist/drivetrain.js`): progressive S-curve clutch biting point (`clutchBite`), slip heat/wear, gearbox grind/wear, turbo boost/lag, soft rev limiter, lugging, over-rev wear, and forceful downshift engine braking.
- [x] Fixed manual-clutch RPM floor so stalling triggers reliably while preserving coasting speed.
- [x] Restart interlock requiring clutch or Neutral when stalled in gear (`dist/drive.js`).
- [x] Differential behaviour (`dist/grip.js`) and steering scrub resistance.
- [x] Audio integration (`dist/diesel.js`): turbo boost tied to `t.boost`, exhaust brake rush, diff lock whine, lugging rumble, gear grind, purge pop, and low-air warning buzzer.
- [x] Interior & UI wiring (`dist/eicherInterior.js`, `dist/main.js`, `dist/index.html`): sightline fix, clickable dash switches (`EXH`, `DIFF`), stalled restart notices, and live Boost/Brake/Clutch/Air Comp/Roll Risk/Air Leak controls.

### Independent Review Fixes (Commit after `a6884c8`)
- [x] **1. Independent primary & secondary brake circuits (`dist/brakes.js`):** Added `airPrimaryLow`, `airSecondaryLow`, `primaryBrakeForce`, `secondaryBrakeForce`, and targeted `leakCircuit: 'primary' | 'secondary'` draining. Primary (front bias) and secondary (rear bias) circuits now compute braking force independently so a single-circuit failure leaves the healthy circuit functional.
- [x] **2. Emergency spring brakes cannot be bypassed (`dist/brakes.js`, `dist/physics.js`):** Added `emergencySpringBrake` with release hysteresis (`< 4.2 bar` engage, `>= 4.8 bar` release). Active `emergencySpringBrake` can never be bypassed by `rolling`, `t.auto`, `t.ride.auto`, or `demoSpeed` — `physics.js` clears auto/demo/rolling and zeroes `gas`/`pedal` both before and after `updatePneumaticBrakes` (covering the trigger tick).
- [x] **3. Mobile, gamepad & analog clutch pedal support (`dist/index.html`, `dist/pad.css`, `dist/main.js`):**
  - Added mobile touch drag pad `#clutchPad` (`role="slider"`, drag up to press clutch, returns to 0 on release) inside `#touch`.
  - Added analog range slider `#clutchSlider` inside `#telemetry` so desktop/mouse users can hold any exact biting point.
  - Added gamepad analog clutch via right stick down (`axes[3]` with 0.08 deadzone) and L3 (`buttons[10]`).
  - Combined `max(ShiftLeft/Right, analogClutch, sliderClutch, padInput.clutch)` in `input()` and added `i.clutch` to `loop()` dirty checks.
- [x] **4. Stationary forward gear & reverse engagement (`dist/drivetrain.js`, `dist/main.js`):** Updated `canShiftCheck()` to require `(t.clutchPedal || 0) >= 0.45` when engaging forward or reverse gear from rest (`km <= 1.5`) in `manualClutch` mode with engine running, and exported `selectDirection(t, targetDir)` used by `toggleDirection()`.
- [x] **5. Neutral selection after stalling (`dist/main.js`):** Enabled `#neutral`, `#lower`, and `#higher` on-screen controls and `inNeutral` indicator when `t.ignition === 'stalled'` (matching keyboard `N` which already called `neutralGear()`).
- [x] **6. Per-wheel differential lock traction (`dist/grip.js`):** Upgraded `diffBehaviour()` to evaluate individual driven-wheel traction across all driven axles (`axle >= 2` on Volvo, `axle >= 3` on Eicher, skipping lifted pusher axle 2) using `t.ride.w[...]` unloading, individual `ty.punctured`/`ty.bar / ty.cold` pressure loss, and per-wheel mud/roughness. Open diff is limited by the weakest side (`min(leftGrip, rightGrip)`); locked diff averages both sides (`(leftGrip + rightGrip) / 2`) with steering scrub and yaw opposition.
- [x] **7. Engine performance verification & calibration (`test-phase1.js`):** Verified RPM band ordering, torque curve taper, load-dependent 0–40/0–60/0–80, top speed, and turbo boost for both trucks (see table below).
- [x] **8. Dedicated regression suite (`test-phase1.js`, `package.json`):** Created `test-phase1.js` covering all 8 verification areas and appended it to `npm test`.
- [x] **9. Existing features & graphical details preserved:** All existing tests (`check.js`, `test-telemetry.js`, `test-road.js`, `test-city.js`, `test-missions.js`, `test-camera.js`) remain green.
- [x] **10. Branch isolation:** All work remains exclusively on `mechanical-upgrade-wip`; `main` is untouched.

---

## Verification Results

### Engine Performance Calibration (`node test-phase1.js`)
| Configuration | Top Speed | 0–40 km/h | 0–60 km/h | 0–80 km/h | End RPM | Boost |
|---|---:|---:|---:|---:|---:|---:|
| Eicher Pro 6048 XP (empty, 14.2 t) | 123.1 km/h | 4.22 s | 7.89 s | 12.99 s | 2233 | 1.85 bar |
| Eicher Pro 6048 XP (20 t load, 34.2 t) | 119.2 km/h | 9.08 s | 17.73 s | 30.85 s | 2163 | 1.85 bar |
| Volvo FMX D11 (10 t load, 23.8 t) | 133.0 km/h | 5.60 s | 10.56 s | 17.40 s | 2084 | 2.15 bar |

### `test-phase1.js` — **8/8 PASSED**
1. Independent primary & secondary brake circuits (single-circuit failure leaves healthy circuit braking; targeted leak drains only failed circuit).
2. Emergency spring brakes cannot be bypassed by `auto`, `ride.auto`, `demoSpeed`, or `rolling`; hysteresis holds at 4.5 bar and releases at >= 4.8 bar.
3. Analog clutch biting-point S-curve (monotone, smooth slip at mid-stroke).
4. Stationary forward gear & reverse engagement blocked without clutch in manual mode; succeed with clutch pressed.
5. Engine stalling preserves coasting speed; restart blocked in gear without clutch; Neutral selectable while stalled; restart succeeds in Neutral.
6. Per-wheel differential lock vs open diff (`open = 5040 N` vs `locked = 8645 N`, `turnScrub = 3195 N`).
7. Engine calibration & load-dependent acceleration verified.
8. Exhaust brake and forceful downshift engine braking verified.

### Existing Suites (`npm test`) — **PASSED (exit 0)**
- `check.js`: Eicher terminal `123.1 km/h` (`0–60: 8.1 s`), Volvo terminal `133.0 km/h` (`0–60: 10.8 s`); understeer, braking oversteer/recovery, sound bank correlation, PCM length, lights, and SAT overlaps all passed.
- `test-telemetry.js`: Passed.
- `test-road.js`: Passed.
- `test-city.js`: `city: 1.386s`, `264552 triangles`, all sightlines, mirror cameras, steering clearances, tipper/lift rigs, traffic, and skid buffers passed.
- `test-missions.js`: Passed.
- `test-camera.js`: Passed.

---

## Eight-Phase Roadmap (Original Plan)
- [x] **Phase 1:** Mechanical and driving physics (manual clutch/stall, engine & exhaust braking, load-dependent dynamics, dual-circuit air brakes & emergency spring brakes, per-wheel differential lock, chassis flex, cab vibration, rollover) + independent review fixes & `test-phase1.js`.
- [ ] **Phase 2:** Exterior & chassis detail upgrades (engine bay, tiltable cab, suspension/mudflaps, doors/windows, cargo panels, dirt/dust).
- [ ] **Phase 3:** Interior & cockpit systems (instrument cluster, analog gauges, switches, mirrors, seating, cabin lighting/controls).
- [ ] **Phase 4:** Sound & acoustics (six-cylinder diesel layering, turbo whistle, gear/diff whine, air-brake & compressor audio, window/door insulation).
- [ ] **Phase 5:** Electrical & maintenance systems (dual Exide batteries, alternator charging, battery drain, coolant/oil pressure, tyre/brake wear, refuelling/servicing).
- [ ] **Phase 6:** World, road surface & traffic systems (rough link road, mud/dirt interaction, dynamic hazards, AI traffic behaviour).
- [ ] **Phase 7:** Delivery missions, economy & progression.
- [ ] **Phase 8:** Polish, performance optimization, full QA & release readiness (merge to `main` only after approval).
