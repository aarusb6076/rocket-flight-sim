# Model rocket flight simulator

A browser-based simulator for single-stage model rockets, written in TypeScript. It takes a rocket's dimensions, masses and motor file, and predicts its stability, apogee, speeds and landing speed. The physics is written out by hand, with no physics or integration libraries.

## Status

All ten rockets, R01 to R10, are loaded from the v3 CAD package and give predictions. Nothing has been built, weighed or flown yet, so every number is a calculation.

| | R01 | R02 | R03 | R04 | R05 | R06 | R07 | R08 | R09 | R10 |
|---|---|---|---|---|---|---|---|---|---|---|
| Margin at lift-off (cal) | 1.73 | 1.68 | 1.77 | 1.59 | 1.65 | 1.89 | 1.85 | 2.64 | 1.36 | 1.52 |
| Margin at burnout (cal) | 2.24 | 2.18 | 2.28 | 2.15 | 2.10 | 2.39 | 2.31 | 3.33 | 1.91 | 2.22 |
| Apogee (m) | 305.3 | 305.7 | 302.2 | 325.8 | 279.9 | 305.5 | 286.1 | 288.5 | 308.1 | 326.7 |
| Speed at ejection (m/s) | 9.67 | 9.35 | 9.35 | 11.72 | 7.29 | 9.70 | 7.70 | 7.69 | 10.56 | 11.99 |
| Landing speed (m/s) | 4.26 | 4.23 | 4.28 | 4.15 | 4.44 | 4.26 | 4.38 | 4.34 | 4.30 | 4.16 |

The 3D models, `designs/r01.stl` to `r10.stl`, come from the same package, in metres. Pieces under 10 mm, such as chips on the boards, are left out.

### Where the inputs come from

| Input | Value | Source |
|---|---|---|
| Dimensions, part masses, balance points | in each file | v3 CAD package, 15 Dec 2026. Masses are calculated or estimated, not weighed |
| Thrust curve | `motors/Estes_C6.eng` | [ThrustCurve.org](https://www.thrustcurve.org/motors/Estes/C6/), certification file, 8.82 N s |
| Loaded motor mass | 24.1 g | [Estes](https://estesrockets.com/products/c6-5-engines). The thrust file says 23.1 g |
| Drag coefficient | 0.565 to 0.680 | Calculated by `calculations/drag.py` |
| Parachute drag coefficient | 0.8 | [OpenRocket's default](https://github.com/openrocket/openrocket/blob/master/core/src/main/java/info/openrocket/core/rocketcomponent/Parachute.java) |
| Launch rod | 0.8 m | Estes 1/8 in two-piece rod |
| Launch site | sea level, 15 °C | **Assumed**, the standard atmosphere. Replace with the real site and day |

`calculations/r01_check.py` works out R01's balance, stability, motor impulse, no-drag flight and landing speed without the simulator's code, and writes `fixtures/r1_hand.json`. The tests compare the simulator with it. These values were calculated by a program, not by hand.

To update the drag and the R01 check after changing a design, run `python calculations/drag.py`, then `python calculations/r01_check.py`.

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
- `motor.measured_mass` is optional: the mass of the loaded motor, weighed or else the maker's figure, which replaces the mass in the `.eng` file.
- `drag.cd_source` says where the drag coefficient came from. It is required.
- `nose.cp_factor` replaces the standard factor for the nose shape. It is optional for `ogive` and `cone`, and required for `ellipse`.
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
