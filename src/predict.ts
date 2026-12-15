// Every result for one design, shared by the scripts (Node) and the page (browser).
import { InputError, need, type Design, type FlightResult, type Motor } from './physics/types.ts';
import { barrowman, type Barrowman } from './physics/barrowman.ts';
import { cg, loadedMotorMass } from './physics/cg.ts';
import { impulse } from './physics/motor.ts';
import { simulate } from './physics/flight.ts';

/** MARGIN: the smallest stability margin, in calibres, that is published. One calibre is the usual rule for model rockets. */
export const MIN_MARGIN = 1.0;

/** THRUST: the largest difference allowed between the .eng file's impulse and motor.expected_impulse. */
const IMPULSE_TOLERANCE = 0.01;

/** What a prediction was computed from, kept with it so a later change to the files can be seen. */
export interface Inputs {
  design: Design;
  motor: Motor;
}

export type Prediction = Barrowman &
  FlightResult & { name: string; x_cg_liftoff: number; x_cg_burnout: number; cd: number; cd_source: string | null } & Inputs;

export type Outcome = Prediction | { name: string; error: string };

/** predictions.json, written by npm run predict and read by the page. */
export interface Published {
  date: string;
  commit: string;
  predictions: Prediction[];
}

/** Nose tip to tail, m. The boat-tail may lie inside body.length or after it. */
export function rocketLength({ nose, body, boat_tail }: Design): number {
  const tube = need(nose.length, 'nose.length') + need(body.length, 'body.length');
  if (!boat_tail) return tube;
  const tail = need(boat_tail.start_from_nose, 'boat_tail.start_from_nose') + need(boat_tail.length, 'boat_tail.length');
  return Math.max(tube, tail);
}

/** Checks on the design file as a whole. Single values are checked by need() where they are used. */
function checkInputs(design: Design, motor: Motor) {
  if (!design.drag.cd_source?.trim()) throw new InputError('missing input: drag.cd_source');
  if (design.parts.length === 0) throw new InputError('missing input: parts');

  const end = rocketLength(design) + 0.001; // 1 mm of rounding
  const inside = (x: number, what: string) => {
    if (x > end) throw new InputError(`bad input: ${what} is behind the tail of the rocket (nose.length + body.length)`);
  };
  const { root_le_from_nose, root_chord } = design.fins;
  inside(need(root_le_from_nose, 'fins.root_le_from_nose') + need(root_chord, 'fins.root_chord'), 'the fin root');
  inside(need(design.motor.cg_from_nose, 'motor.cg_from_nose'), 'motor.cg_from_nose');
  design.parts.forEach((p, i) => inside(need(p.cg_from_nose, `parts[${i}].cg_from_nose`), `parts[${i}].cg_from_nose`));

  if (motor.diameter > need(design.body.diameter, 'body.diameter')) {
    throw new InputError(`bad input: motor ${motor.name} is wider than body.diameter`);
  }
  const expected = need(design.motor.expected_impulse, 'motor.expected_impulse');
  const J = impulse(motor);
  if (Math.abs(J - expected) > IMPULSE_TOLERANCE * expected) {
    throw new InputError(
      `bad input: ${design.motor.file} has an impulse of ${J.toFixed(3)} N s, more than 1% from motor.expected_impulse = ${expected}`,
    );
  }
  if (loadedMotorMass(design, motor) <= motor.propMass) {
    throw new InputError(`bad input: motor.measured_mass must be more than the ${motor.propMass} kg of propellant`);
  }
  const delay = need(design.motor.delay, 'motor.delay');
  if (!motor.delays.includes(delay)) {
    throw new InputError(`bad input: motor.delay = ${delay}, but ${motor.name} is sold with ${motor.delays.join(', ') || 'no delay'}`);
  }
}

// Every key a design file may have. The compiler checks this list against the Design type in both directions.
const KEYS: { [S in keyof Design]-?: NonNullable<Design[S]> extends string ? true : Record<KeysOf<Design[S]>, true> } = {
  name: true,
  nose: { shape: true, length: true, cp_factor: true },
  body: { diameter: true, length: true },
  fins: { count: true, root_chord: true, tip_chord: true, span: true, sweep: true, root_le_from_nose: true },
  boat_tail: { aft_diameter: true, length: true, start_from_nose: true },
  parts: { name: true, mass: true, cg_from_nose: true, measured_mass: true }, // the keys of each part
  motor: { file: true, cg_from_nose: true, delay: true, expected_impulse: true, measured_mass: true },
  drag: { cd: true, cd_source: true },
  recovery: { chute_diameter: true, chute_cd: true },
  launch: { rod_length: true, site_altitude: true, ground_temp_c: true },
};
type KeysOf<T> = keyof (NonNullable<T> extends (infer Part)[] ? Part : NonNullable<T>);

/** A key the Design type does not define is a typo or a value this code would ignore, so it is an error. */
function rejectUnknown(value: unknown, allowed: object | true, prefix = '') {
  if (typeof value !== 'object' || value === null || allowed === true) return;
  const unknown = Object.keys(value).find((key) => !Object.hasOwn(allowed, key));
  if (unknown !== undefined) {
    throw new InputError(`unknown input: ${prefix}${unknown} (expected one of: ${Object.keys(allowed).join(', ')})`);
  }
}

/** The shape of the design file: no unknown keys, and every section present, so a missing one is named. */
export function checkSections(design: Design) {
  rejectUnknown(design, KEYS);
  for (const key of Object.keys(KEYS) as (keyof Design)[]) {
    if (key !== 'parts') rejectUnknown(design[key], KEYS[key], `${key}.`);
  }
  if (!design.name) throw new InputError('missing input: name');
  if ('boat_tail' in design && (typeof design.boat_tail !== 'object' || design.boat_tail === null)) {
    throw new InputError('missing input: boat_tail (leave the key out for a rocket with no boat-tail)');
  }
  for (const key of ['nose', 'body', 'fins', 'motor', 'drag', 'recovery', 'launch'] as const) {
    if (typeof design[key] !== 'object' || design[key] === null) throw new InputError(`missing input: ${key}`);
  }
  if (!Array.isArray(design.parts)) throw new InputError('missing input: parts');
  design.parts.forEach((p, i) => {
    if (typeof p !== 'object' || p === null) throw new InputError(`missing input: parts[${i}]`);
    rejectUnknown(p, KEYS.parts, `parts[${i}].`);
  });
}

/**
 * All results for a design, or what is wrong with its inputs (e.g. the first missing one).
 * Any other error is a bug and is not caught.
 */
export function predict(design: Design, getMotor: () => Motor): Outcome {
  try {
    checkSections(design);
    const motor = getMotor();
    checkInputs(design, motor);
    const flight = simulate(design, motor);
    if (flight.marginLiftoff < MIN_MARGIN || flight.marginBurnout < MIN_MARGIN) {
      const cal = `${flight.marginLiftoff.toFixed(3)} cal at lift-off and ${flight.marginBurnout.toFixed(3)} cal at burnout`;
      throw new InputError(`not stable enough: margin ${cal}, and both must be at least ${MIN_MARGIN.toFixed(1)}`);
    }
    return {
      name: design.name,
      x_cg_liftoff: cg(design, motor, 0).x_cg,
      x_cg_burnout: cg(design, motor, flight.burnoutTime).x_cg,
      ...barrowman(design),
      cd: design.drag.cd as number, // simulate() has already checked it
      cd_source: design.drag.cd_source,
      ...flight,
      design,
      motor,
    };
  } catch (e) {
    if (!(e instanceof InputError)) throw e;
    return { name: design.name, error: e.message };
  }
}

const NUMBERS = [
  'x_cg_liftoff', 'x_cg_burnout', 'x_cp', 'cd', 'marginLiftoff', 'marginBurnout', 'rodExitVelocity', 'maxVelocity',
  'burnoutTime', 'burnoutVelocity', 'apogee', 'apogeeTime', 'ejectionTime', 'ejectionVelocity', 'landingSpeed',
] as const satisfies (keyof Prediction)[];

/** A prediction read back from predictions.json: an error if any number is missing (JSON turns NaN into null). */
export function checkPublished(p: Prediction): Outcome {
  const bad = NUMBERS.find((key) => !Number.isFinite(p[key]));
  const complete = p.design && p.motor && p.series;
  if (!bad && complete) return p;
  return { name: p.name, error: `predictions.json has no ${bad ?? 'inputs'} for it: run npm run predict again` };
}
