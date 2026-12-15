# Model rocket flight simulator

A browser-based simulator for single-stage model rockets, written in TypeScript. It takes a rocket's dimensions, masses and motor file, and predicts its stability, apogee, speeds and landing speed. The physics is written out by hand, with no physics or integration libraries.

## Status

The simulator works, but the real rocket data is not in yet. `designs/` holds ten templates, R01 to R10, with every value `null`, and `motors/` has no motor file. Until they are filled in:

- the page shows no predictions
- `npm run compare` and `npm run predict` stop and name the first missing input
- 13 of the 93 tests fail, because they compare rocket R01 with hand calculations that are not written yet

The other 80 tests pass. They include a full Estes C6 flight that agrees with a separately written solver to within 0.01% on apogee.

## Run it

Needs Node 22.18 or later.

```
npm install
npm run dev
```

| Command | What it does |
|---|---|
| `npm run dev` | Opens the page on a local server |
| `npm test` | Runs the tests |
| `npm run compare` | Prints one results table for every design |
| `npm run predict` | Saves every result to `predictions.json`, with the date and git commit |
| `npm run build` | Builds the page to static files in `dist/` |

The page only shows numbers from `predictions.json`, so run `npm run predict` first. It refuses to run if there are uncommitted changes or if any of the ten designs has a missing or bad input.

## Add a rocket

1. Put the motor's RASP `.eng` file in `motors/`. [ThrustCurve.org](https://www.thrustcurve.org) has them.
2. Fill in that rocket's file in `designs/`, for example `r01.json` for R01.
3. Commit, then run `npm run predict`.

Design files use **metres, kilograms and seconds**, with ground temperature in °C. Positions are measured from the nose tip towards the tail.

Any key the simulator does not know is an error, so a misspelt field cannot be ignored. A few fields that need explaining:

- `fins.span` runs from the body surface to the fin tip.
- `fins.sweep` is the distance along the body from the root leading edge to the tip leading edge.
- `parts` leaves out the motor. `measured_mass`, when filled in, replaces `mass`.
- `motor.expected_impulse` is the motor's published total impulse in N s. The `.eng` file must agree with it to within 1%.
- `motor.measured_mass` is optional: the weighed mass of the loaded motor, which replaces the mass in the `.eng` file.
- `drag.cd_source` says where the drag coefficient came from. It is required.
- `nose.cp_factor` is optional and replaces the standard factor for the nose shape.
- `boat_tail` is optional. If the rocket has one, add it, or its stability will be overstated:

```json
"boat_tail": { "aft_diameter": null, "length": null, "start_from_nose": null }
```

`fusion/export_rocket.py` runs inside Fusion and fills in the dimensions, masses and 3D model from a CAD design. The instructions are at the top of the file. It has been run inside Fusion on R01; the report it printed is in `fusion/report_r01.txt`.

## How it works

- **Stability:** the Barrowman equations give the centre of pressure from the nose, fins and boat-tail.
- **Motor:** thrust is interpolated from the `.eng` file, and propellant burns off in proportion to the impulse delivered.
- **Flight:** fourth-order Runge-Kutta with a 0.001 s step, from the launch rod to landing.
- **Air:** density changes with height, site altitude and ground temperature.
- **Parachute:** it opens at burnout plus the motor's delay.

The equations are in `src/physics/`, each with a comment naming it.

## Limits

- Flight is straight up. There is no wind, tilt or weathercocking.
- The drag coefficient is constant and has to be supplied. Apogee depends heavily on it.
- The parachute opens instantly, and its area is taken as a flat circle of the given diameter.
- Rockets with a stability margin under 1 calibre at lift-off or burnout are rejected, because the straight flight assumed here needs a stable rocket.

These are predictions from a simplified model, not a safety check for a launch.
