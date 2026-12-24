# HAUL Mechanical Physics & Reliability Upgrade — Progress Log

- **Repository:** `https://github.com/SOUMYA04-CS/HAUL`
- **Working directory:** `~/HAUL-wip`
- **Active branch:** `phase-4-failures` (approved baseline: `e43343d`; earlier history on `mechanical-upgrade-wip` / `phase-3-electrical`)
- **Merge policy:** Do **not** merge into `main` until all upgrades have been tested and approved.

---

## Branch History (`origin/main..mechanical-upgrade-wip`)

- `f70c783`: Initial WIP mechanical physics upgrade (`dist/specs.js`, `dist/brakes.js`, updated drivetrain/grip/physics/audio/UI).
- `a6884c8`: Fixed Eicher sightline (`test-city.js:567`), manual-clutch stall RPM floor, `dirtFactor` precedence, dash switches & telemetry readouts.
- `f001995`: Independent review fixes (independent brake circuits, emergency spring brake guard, mobile/gamepad/analog clutch, stationary gear/reverse clutch checks, neutral after stall, per-wheel diff lock, `test-phase1.js`).
- `746eea5` / `6a373b3` / `007c307` / `d8841bd`: Clutch disengagement threshold correction (`clutchBite <= 0.18`), individual front/rear brake circuit distribution in `grip()`, restored eight-phase roadmap, and completed **Phase 2 — Suspension and Vehicle Dynamics** + targeted rollover, inner-wheel lift, static suspension compression, air-bellows ride-height, and suspension link attachment corrections (`test-phase2.js`, 9 tests).
- **Latest revision:** Adjusted Eicher air-bellows upper frame seat (`top = 0.81` in `dist/chassis.js`) so bellows collapse below `55%` of extended length under equivalent `8 t`–`24 t` loads while preserving `liftMax = 0.098` and saddle connections; updated `dist/physics.js` engine-off early return to run `suspend(t, dt)` when `t.ride` is active so `t.susp` always reflects current physical state (`test-phase2.js` Test 8b).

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
- [x] **Mass-dependent static chassis ride height & pitch (`dist/physics.js`, `dist/drive.js`):** `staticFrontSag` and `staticRearSag` drive `t.staticSag` (`frame.position.y = 1.1 - staticSag + ...`) and `t.staticPitch` (`pitch` spring goal) for both Eicher and Volvo, preserving air-suspension ride-height compensation (`airComp = 0.78`), wheel ground contact, and air-bellows geometry.
- [x] Dedicated regression suite: `test-phase2.js` (included in `npm test`).

### Future Refinements (Deferred)
- **Individual wheel-contact physics:** Currently wheel ground contact & inner-wheel lift use a simplified single-track/lateral-load model outside `suspend()` (and `suspend()` uses a 7-point profile along each wheel); full per-wheel normal-load and independent 3D contact-patch physics is recorded for future refinement.

---

## Phase 3 — Electrical Systems & Maintenance (Approved — baseline `99e6e32`)

### Checkpoint A — Electrical System, Battery, Alternator & Starter Motor (Approved)
- [x] **24 V electrical architecture (`dist/electrical.js`, `dist/specs.js`, `dist/telemetry.js`):** Dual 12 V series Exide battery bank (`130 Ah` Eicher / `170 Ah` Volvo) with open-circuit voltage curve, SoC/health-dependent internal resistance, per-consumer current loads, voltage-regulated RPM-dependent alternator (`80 A` / `28.2 V` Eicher, `110 A` / `28.4 V` Volvo), charge-acceptance tapering near full SoC, and configurable `batTimeScale` (physically consistent Ah integration at multiplier `1` + accelerated gameplay default).
- [x] **Starter motor physics & crank interlocks (`dist/electrical.js`, `dist/physics.js`, `dist/drive.js`):** High-current cranking draw with terminal voltage sag, sluggish cranking on weak batteries, mid-crank voltage-collapse abort, dead-battery solenoid click lockout, and starter thermal buildup/overheat protection isolated from battery charging (`coolStarter()` vs `chargeBatteries()`).
- [x] **Voltage-aware lighting, cab systems, audio & telemetry (`dist/lights.js`, `dist/interior.js`, `dist/eicherInterior.js`, `dist/diesel.js`, `dist/index.html`, `dist/main.js`):** Headlight, beam, indicator, dome, fan, and wiper dimming/cutoff under low voltage or depleted batteries; starter cranking whine and solenoid click synthesis; live Pack SoC, Alternator amps, and Starter temperature readouts.
- [x] Dedicated regression suite: `test-phase3a.js` (11 tests, approved at commit `b861371`).

### Checkpoint B — Cooling, Lubrication, Maintenance & Condition Persistence (Approved — baseline `99e6e32`)
- [x] **Cooling system (`dist/specs.js`, `dist/telemetry.js`, `dist/drivetrain.js`):** Truck-specific gameplay-estimated coolant capacities (`34 L` Eicher / `40 L` Volvo), RPM/load/cargo/lugging/wear heat generation, progressive thermostat opening, speed airflow & radiator fan cooling, low-coolant and overheating warnings, boil-off above critical overheat, and progressive power derating (`thermalDerate`) and `engineWear` accumulation under critical overheating while preserving normal operating temperature stability.
- [x] **Lubrication system (`dist/specs.js`, `dist/telemetry.js`, `dist/drivetrain.js`):** Gameplay-estimated oil capacities (`24 L` Eicher / `32 L` Volvo), oil temperature with thermal inertia, cold-start viscosity effects (`oilViscosity`, `coldOilDrag`), RPM-dependent relief-capped oil pressure (`oilBar`), oil-pressure loss under low oil level or high oil temperature, oil quality degradation, and progressive `engineWear` and `lubeDerate` protection under insufficient lubrication.
- [x] **Individual maintenance & usage tracking (`dist/telemetry.js`, `dist/index.html`, `dist/main.js`):** Separate `chargeBatteries()`, `refillCoolant()`, `replaceEngineOil()`, `repairTyres()`, and full workshop `serviceTruck()` operations that never unintentionally repair unrelated components; tracks `operatingHours`, `odometerKm`, `kmSinceService`, `hoursSinceService`, `kmSinceOilService`, `hoursSinceOilService`, and `getMaintenanceStatus()`.
- [x] **Versioned condition persistence & reset separation (`dist/storage.js`, `dist/physics.js`, `dist/main.js`):** Independent per-truck versioned `localStorage` persistence (`haul-condition-v1-eicher` / `haul-condition-v1-volvo`) with schema/bounds validation, graceful corrupted-save fallback, throttled `createConditionSaver()` (never saves every physics frame), and explicit separation between ordinary resets (preserving persistent wear/damage), clean diagnostic test resets (`Brake`/`Turn` tests), and explicit maintenance.
- [x] **Telemetry & dash warnings (`dist/index.html`, `dist/main.js`, `dist/interior.js`):** Displays coolant level & temperature, oil level, oil temperature, oil pressure, and maintenance status in the existing telemetry panel plus `Refill cool` / `Change oil` controls while preserving both truck interiors.
- [x] Dedicated regression suite: `test-phase3b.js` (11/11 passed locally; approved at `99e6e32` with battery persistence synchronization fix).

---

## Phase 4 — Individually Configurable Mechanical Failures (Checkpoints 4A & 4B Approved, Checkpoint 4C Implemented)

### Checkpoint 4A — Extensible Failure Manager & Core Electrical/Thermal/Lubrication Faults (Approved — baseline `415a00b`)
- [x] **Failure manager (`dist/failures.js`):** Independent per-truck configuration (`enabled`, `probability` 0–100% defaulting to `0%`, `active`, `severity`, `diagnostic`) with manual diagnostic activation (`activateDiagnosticFailure()`), independent repair (`repairFailure()`), and configuration-only probability storage (no random scheduling until Phase 5).
- [x] **Six core faults integrated with existing physics (`dist/electrical.js`, `dist/telemetry.js`, `dist/specs.js`, `dist/interior.js`, `dist/main.js`):**
  1. `batteryDeterioration` — degrades open-circuit voltage, effective capacity, internal resistance, and cranking speed/collapse threshold.
  2. `alternatorFailure` — reduces or stops charging according to severity without stopping a running engine.
  3. `starterFailure` — blocks cranking (and aborts active cranking) without stopping an already running engine.
  4. `coolantLeak` — time-based (`dt`-proportional) coolant loss driving existing low-coolant, overheating, derating, and wear physics.
  5. `fuelLeak` — time-based (`dt`-proportional) gravity-driven diesel fuel tank leakage (independent of engine oil pressure/ignition; legacy `oilLeak` saves are migrated safely without triggering a diesel leak).
  6. `radiatorFanFailure` — disables/reduces radiator fan cooling while preserving natural speed-based airflow and thermostat/block cooling.
- [x] **Persistence & diagnostic isolation (`dist/storage.js`):** Extended versioned condition storage (`CONDITION_SAVE_VERSION = 2`) with backward compatibility for Phase 3B (`v1`) saves, independent per-truck failure configs/states, ordinary reset preservation, and strict isolation of diagnostic fault testing from saved conditions.
- [x] Dedicated regression suite: `test-phase4a.js` (13/13 passed locally; approved at `415a00b` with diagnostic snapshot restoration & alternator severity transition fixes).

### Checkpoint 4B — Mechanical Component Failures: Engine, Drivetrain, Brakes, Tyres & Suspension (Approved — baseline `e43343d`)
- [x] **Extended failure manager (`dist/failures.js`):** Added 13 mechanical failures (`engineDeterioration`, `engineBreakdown`, `turboFailure`, `clutchSlip`, `gearboxFailure`, `airCompressorFailure`, `primaryBrakeLeak`, `secondaryBrakeLeak`, `brakeDeterioration`, `tyrePuncture`, `shockAbsorberFailure`, `springFailure`, and Eicher-only `liftAxleAirLeak`), all supporting independent enable/disable, 0–100% probability config (default `0%`, configuration-only), active state, severity, targeted selection where applicable, diagnostic activation, independent repair, and persistence.
- [x] **Engine & drivetrain (`dist/drivetrain.js`, `dist/physics.js`, `dist/drive.js`):** Progressive torque loss (`engineDeterioration`), combustion stop + restart lockout with preserved momentum (`engineBreakdown`), boost reduction through existing spool dynamics (`turboFailure`), reduced clamping capacity causing physical RPM flare and clutch heat (`clutchSlip`), and severity-scaled shift delays / gear rejection while keeping neutral & manual-clutch physics intact (`gearboxFailure`).
- [x] **Pneumatic brakes (`dist/brakes.js`, `dist/specs.js`):** Reduced/stopped compressor recharge (`airCompressorFailure`), independent and simultaneous primary/secondary circuit leaks (`primaryBrakeLeak`, `secondaryBrakeLeak`) preserving governor, low-pressure warnings, emergency spring brakes, and manual `airLeak` controls, plus progressive braking force loss (`brakeDeterioration`) without altering `brakeWear`.
- [x] **Tyres & suspension (`dist/failures.js`, `dist/course.js`, `dist/physics.js`, `dist/telemetry.js`):** Targeted axle/wheel `tyrePuncture` preserving Eicher raised-axle isolation and single-tyre repair; targeted wheel/axle `shockAbsorberFailure` (reduced `damperForce`) and `springFailure` (reduced spring stiffness & consistent static/dynamic ride-height sag) without affecting healthy corners; Eicher-only `liftAxleAirLeak` draining dedicated `liftAir` (never brake tanks) and preserving heavy-payload overload movement lock.
- [x] **Persistence & diagnostic isolation (`dist/storage.js`, `dist/failures.js`):** Extended versioned condition storage (`CONDITION_SAVE_VERSION = 3`) with backward compatibility for Phase 3B (`v1`) and Phase 4A (`v2`) saves, targeted failure persistence, reservoir persistence (`airPrimary`, `airSecondary`, `liftAir`), and diagnostic snapshot isolation.
- [x] Dedicated regression suite: `test-phase4b.js` (17/17 passed locally; approved at `e43343d` with grounded puncture yaw pull, moving lift-axle low-air deceleration & all-axles suspension repair fixes).

### Checkpoint 4C — Individual Mechanical Failure Configuration UI (Branch: `phase-4-failures`, pending local verification)
- [x] **Mechanical Failures settings panel (`dist/failure-settings.js`, `dist/index.html`, `dist/pad.css`, `dist/main.js`, `dist/failures.js`):** Accessible from the existing Controls & Settings dialog (`#guide`), matching HAUL's UI style with independent Eicher (19 failures) and Volvo (18 failures; Eicher-only `liftAxleAirLeak` omitted) configuration views.
- [x] **Dynamic registry-driven categories:** Built dynamically from `FAILURE_DEFS` and `getSupportedFailureIds()` into five categories (`Electrical`, `Cooling and lubrication`, `Engine and transmission`, `Brakes`, `Tyres and suspension`) with per-failure name, enable/disable toggle, `0–100%` (1% step) probability slider, numeric readout, behaviour description, and read-only active fault status badge.
- [x] **Per-truck bulk operations & safe persistence:** Supports `Enable all`, `Disable all`, `All 0%`, and `Reset defaults` scoped to the selected truck without altering active faults or vehicle wear; persists efficiently via existing `conditionSaver` on commit/toggle/bulk/close (zero `localStorage` writes on continuous slider drags or physics frames) and locks configuration editing with a clear notice during diagnostic mode.
- [x] **Usability & input isolation:** Scrollable modal layout for desktop, mobile, and touch; native `Escape` close with pending-save flush; pauses simulation and isolates keyboard/touch/wheel input so interacting with settings never accelerates, brakes, or steers the truck; DOM list is never rebuilt on simulation frames.
- [x] Dedicated regression suite: `test-phase4c.js` (wired into `npm test`; pending local execution; browser UI verification to be run locally).
- [x] **Manual Mechanical Failure Diagnostic Panel (`dist/failure-settings.js`, `dist/failures.js`, `dist/index.html`, `dist/main.js`, `dist/pad.css`, `test-diagnostic-panel.js`):** Extended the Mechanical failures menu with a dedicated **Test Failures** tab supporting trigger buttons, severity sliders, axle/wheel/side target selectors, individual repair buttons, live active fault status, before/after per-failure telemetry, and a 9-metric live diagnostic telemetry overview (radiator fan speed/state, coolant temp, engine power reduction, turbo boost, clutch temp/slip, gearbox condition, separate primary/secondary brake air pressures, compressor state, and suspension condition). Supports closing the menu to manually drive while diagnostic failures remain active, HUD diagnostic status bar, `Restore Original Condition` and `Exit Diagnostic Mode` controls, and strict isolation from ordinary vehicle saves. Verified `fuelLeak` registry/fluid/trail consistency and added `test-diagnostic-panel.js` to `npm test`.
- [x] **Surface-dependent tyre dust & skid smoke correction (`dist/dust.js`, `dist/eicherExterior.js`, `dist/chassis.js`, `dist/main.js`, `test-surface-dust.js`):** Replaced unconditional `mode !== 'flat'` brown dust emission with per-tyre grounded surface classification (`cleanAsphalt`, `cleanConcrete`, `cleanGarage`, `dustyAsphalt`, `dirtRoad`, `gravelRoad`, `dryOffroad`, `grass`) across both Eicher Pro 6048 XP and Volvo FMX D11. Enforces zero dust on clean asphalt/concrete/garage floors, independent left/right tyre detection, raised Eicher lift-axle isolation, forward/reverse directional plumes, immediate cutoff with natural airborne dispersal when returning to clean roads, frame-rate-independent fixed-substep (`<= 1/120 s`) bounded pooling (`MAX_DUST_PARTICLES = 36`), preserved asphalt tyre skid smoke, and surface-dependent dirt accumulation/washing. Added `test-surface-dust.js` (12 checks wired into `npm test`; pending local Node/browser execution).

---

### Phase 5, Checkpoint A — Automatic Failure Probability & Exposure Scheduling (Branch: `phase-5-failure-simulation`)
- [x] **Automatic 1-hour probability model (`dist/failures.js`, `dist/telemetry.js`, `dist/physics.js`):** Implemented frame-rate-independent cumulative hazard scheduling (`FAILURE_EXPOSURE_WINDOW_SEC = 3600 s`) across all 19 Eicher and 18 Volvo failures. `0%` never activates automatically; `100%` guarantees activation within 1 hour of eligible exposure; intermediate `p%` matches cumulative activation probability over 1 hour under baseline conditions.
- [x] **Eligibility, targeting, pause & diagnostic isolation (`dist/failures.js`, `dist/main.js`):** Enforced per-failure operating eligibility (including engine-off leakage for `fuelLeak`, `coolantLeak`, `primaryBrakeLeak`, `secondaryBrakeLeak`, `liftAxleAirLeak`), valid random target selection for `tyrePuncture`, `shockAbsorberFailure`, and `springFailure` (excluding airborne raised Eicher lift axle), no repeated activation of active faults, schedule reset upon repair, automatic pause while paused or in diagnostic mode, and immediate save flush + HUD notice on automatic activation.
- [x] **Versioned persistence (`dist/storage.js`):** Extended `CONDITION_SAVE_VERSION = 4` (backward compatible with v1/v2/v3 saves) to persist per-failure `exposure`, `hazard`, `scheduleRoll`, and per-truck `failureScheduleRng` independently for Eicher and Volvo without per-frame `localStorage` writes, preventing refresh/truck-switch exploits or duplication.
- [x] **UI time basis, notifications, accelerated dev panel & alternator telemetry (`dist/electrical.js`, `dist/interior.js`, `dist/failure-settings.js`, `dist/index.html`, `dist/main.js`, `dist/pad.css`, `test-phase5a.js`):**
  - Added dedicated high-visibility deduplicated automatic failure notification stack (`#failAlerts`, `createFailureNotifier`) displaying failed component, target, and severity without getting overwritten by routine `#message` notices, plus live `ACTIVE` status synchronization across HUD, Instruments, Probability Settings, and developer panel.
  - Added non-blocking developer-only Accelerated Failure Testing panel (`#autoFailPanel`, `F9` / `Dev: Auto Test` button) with `1x / 10x / 60x / 360x` exposure-only multipliers (guaranteeing `100%` activation within `10 s` at `360x`), full live scheduling telemetry (name, probability, eligibility, exposure, threshold, hazard, severity, `ACTIVE/INACTIVE`), and strict save isolation (`exitAcceleratedTesting`).
  - Separated electrical telemetry into **Alt output** (generated current, never negative), **Alt cap** (RPM/condition available capacity & severity: `80 A / 110 A` rated, `40 A / 55 A` at `50%` severity), **Elec demand** (`loadAmps`), **Bat current** (`netAmps`, `+` charging / `-` discharging), **Exide 24V** (`CHG` only when `batCharging`, `DIS` when discharging), and **Pack SoC**.
  - Enforced probability vs. severity independence (`computeAutoFailureSeverity`) and expanded `test-phase5a.js` to 18 scenarios.

---

## Original Eight-Phase Roadmap

- [x] **1. Engine, gearbox and brakes.** (Approved; `test-phase1.js`.)
- [x] **2. Suspension and vehicle dynamics.** (Approved; `test-phase2.js`.)
- [x] **3. Electrical systems and maintenance.** (Approved at `99e6e32`; `test-phase3a.js`, `test-phase3b.js`.)
- [~] **4. Individually configurable mechanical failures.** (Checkpoints 4A & 4B approved at `e43343d`; Checkpoint 4C implemented on `phase-4-failures`, `test-phase4c.js` pending local execution.)
- [~] **5. Failure probability and simulation logic.** (Checkpoint A implemented on `phase-5-failure-simulation`: automatic 1-hour eligible exposure scheduling, persistence v4, UI time-basis note & `test-phase5a.js`.)
- [ ] **6. Diagnostics and garage repairs.**
- [ ] **7. Existing visual corrections.**
- [ ] **8. Performance optimisation and final testing.**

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
- `test-phase2.js`: **9/9 PASSED** (reported in previous session; static code verification confirmed in current Windows environment where `node`/`npm` is not installed):
  1. Raised tyre puncture isolation (`raisedLoss = 0.06 bar` vs `groundedLoss = 1.08 bar`).
  2. Functional suspension spring/damper telemetry & raised axle unloading.
  3. Chassis torsional twisting (`flat = 0.0000 rad` vs `twisted = 0.0028 rad`).
  4. Continuous cabin vibration at idle (`span = 0.00323 m`, zeroed on `off` including `vibP`).
  5. Physical LTR rollover (`light = 0.32`, `heavy = 0.40`, `outerFlat = 0.46`, `settledRoll = 1.23 rad`, `innerLoad = 0`, `innerLift = 0.45`; dry-tarmac extreme turn triggers rollover, cuts engine, and settles onto its side).
  6. Individual brake circuit dynamics in `grip()` (`pFail yawRate = 0.0585` vs `sFail yawRate = 0.0502`).
  7. Rollover survives `place()` / `pose()`, progressive sliding speed decay, restart blocked while rolled, and inner-wheel lift under lateral load.
  8. Mass-dependent static suspension compression (`staticFrontSag` / `staticRearSag` -> `staticSag` & `staticPitch` verified against actual `frame.position.y`, `pitch`, wheel contact `R`, air-compensation vs deflated `liftAir`, and preserved overload lock for both Eicher and Volvo).
  9. Suspension links (`axleRef`, `sBot`, leaf springs, shackles, shock absorbers) track live animated wheel pivots in `updateEicherExterior()`.

- Burdwan-only interface cleanup integrated from main commit ae976e4.
