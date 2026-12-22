# HAUL Mechanical Physics & Reliability Upgrade — Progress Log

- **Repository:** `https://github.com/SOUMYA04-CS/HAUL`
- **Working directory:** `~/HAUL-wip`
- **Branch:** `mechanical-upgrade-wip` (base: `origin/main` at `daf8a50`)
- **Merge policy:** Do **not** merge into `main` until all upgrades are tested and approved.

---

## Branch Comparison (`origin/main..mechanical-upgrade-wip`)

Starting WIP commit: `f70c783` (`WIP: Mechanical physics upgrade`, 11 files, +670 / -140):
- **Added:** `dist/specs.js`, `dist/brakes.js`
- **Modified:** `dist/diesel.js`, `dist/drive.js`, `dist/drivetrain.js`, `dist/eicher.js`, `dist/eicherInterior.js`, `dist/grip.js`, `dist/interior.js`, `dist/physics.js`, `dist/telemetry.js`

---

## Phase 1 — Mechanical Physics, Drivetrain & Pneumatic Brakes (Completed)

### Completed Tasks
- [x] Shared vehicle specifications & RPM torque curves (`dist/specs.js`) for Eicher Pro 6048 XP and Volvo FMX D11.
- [x] Dual-circuit pneumatic air-brake system & spring parking brake (`dist/brakes.js`):
  - Independent primary/secondary air reservoirs, governor cut-in/cut-out recovery, purge pop event.
  - Air consumed only on brake application/release (not steady hold or engaged park brake).
  - Air-line leak simulation (`airLeak`), brake thermal buildup, fade, wear, and spring-brake auto-engage on low air.
- [x] Advanced drivetrain (`dist/drivetrain.js`):
  - Progressive S-curve clutch biting point (`clutchBite`), clutch slip heat/wear, and gearbox grind/wear.
  - Fixed manual-clutch RPM floor so stalling triggers reliably in high gear at low speed while preserving coasting speed.
  - Restart interlock requiring clutch or Neutral when stalled in gear (`dist/drive.js`).
  - Turbo boost/spool lag, soft rev limiter, engine lugging, over-rev wear, and forceful downshift engine braking.
- [x] Differential behaviour (`dist/grip.js`):
  - Open vs locked differential traction & turning scrub resistance; cleaned up `dirtFactor` precedence bug.
- [x] Audio integration (`dist/diesel.js`):
  - Turbo boost tied to simulated `t.boost`, exhaust-brake rush, differential lock whine, lugging rumble, gear grind, purge pop, and low-air warning buzzer.
- [x] Interior & UI wiring (`dist/eicherInterior.js`, `dist/interior.js`, `dist/main.js`, `dist/index.html`):
  - Fixed `test-city.js:567` sightline failure by shifting Eicher cabin fan mount to `(0.26, 2.89, 0.62)`.
  - Wired clickable Eicher dash switches for `exhaust` (`EXH`) and `diff` (`DIFF`).
  - Wired stalled-engine key restart and `startBlocked` notices in `startEngine()` / `toggleIgnitionKey()`.
  - Added HUD notices for stall, rollover, emergency spring-brake engagement, and gear pop-out.
  - Added live **Boost**, **Brake Temp**, **Clutch Temp**, **Air Comp (`CHG`/`CUT`/`LOW!`/`SPR!`)**, **Roll Risk**, **Clutch %**, and **Air leak** toggle inside Instruments (`I`).

---

## Verification Results

### Targeted Phase 1 Checks (`node -e`)
- **Manual clutch stall:** `ignition: 'stalled', stalled: true, speedAfter: 0.26 m/s` (coasting momentum preserved).
- **Restart interlock:** Blocked in gear without clutch (`"Press clutch or select Neutral to restart"`), succeeds with clutch pressed (`starting`).
- **Air-line leak (`1.8`):** Drained from `8.2` → `4.1 bar` in 16 s, triggering `lowAirWarning: true` and `springBrake: true`.
- **Exhaust brake (60 km/h, 1.5 s off-throttle):** `56.0 km/h` (OFF) vs `50.3 km/h` (ON).

### Full Suite (`npm test`) — **PASSED (exit 0)**
- `check.js`: Eicher terminal `123.1 km/h` (`0–60: 8.1 s`), Volvo terminal `133.0 km/h` (`0–60: 10.8 s`); understeer, braking oversteer/recovery, sound bank correlation, PCM length, lights, and SAT overlaps all passed.
- `test-telemetry.js`: Idle, 1 km cruise, acceleration, hill, dry tank, pressure/temp, lift axle, and overload lock/release all passed.
- `test-road.js`: Passed.
- `test-city.js`: `city: 1.025s`, `264552 triangles`, **all** sightlines (`Cab sightlines, individual mirror cameras and refresh scheduling passed`), mirror cameras, steering clearances, tipper/lift rigs, traffic, and skid buffers passed.
- `test-missions.js`: Passed.
- `test-camera.js`: Passed.

---

## Pending Tasks (Next Phases)
- [ ] Phase 2: Dedicated automated unit tests for clutch bite/stall/restart, gearbox grind/wear, dual-circuit air leak & spring-brake release hysteresis, brake fade, and diff-lock traction.
- [ ] Phase 3: Browser visual QA of Eicher & Volvo cockpit/telemetry UI (new Boost, Brake/Clutch temp, Air Leak, Exhaust/Diff switches) and performance check.
- [ ] Phase 4: User review & approval before merging `mechanical-upgrade-wip` into `main`.
