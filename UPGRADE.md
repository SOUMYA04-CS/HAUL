# Upgrade notes (read with HANDOFF.md)
Run: python -m http.server 8080 --directory dist
Tests: node check.js; node test-road.js; node test-city.js; node test-missions.js  (all passed)

## Done
1. Portrait garage camera no longer blocked by a tree (dist/main.js, render()).
2. Desktop cockpit shifter moved bottom-left (dist/pad.css, end of file).
3. Delivery missions (new dist/missions.js, hooked into main.js): 3 jobs, stop 2 s at pickup and drop,
   score = 1000 - 150 per hit - 3 per second over par (min 100), best score in localStorage.
   Demo, reset, location jump, truck or surface change cancels the job.

## Not verified / to do
- No full job has been driven by hand in a browser; only the logic is unit tested.
- Tune par times after playing.
- No 3D or minimap marker for the target (distance text only).
- On landscape phones the job card covers part of the speedometer.
- Later: analog touch steering, save settings, collisions and traffic.

## Garage camera
- Roof and walls no longer hide. holdCamera() in dist/garage.js pulls the outside camera in before it
  passes through them (used in dist/main.js render()). Test: node test-camera.js
