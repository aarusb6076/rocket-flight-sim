// Test inputs: R01, its separately calculated answers, and a toy motor.
import { existsSync, readFileSync } from 'node:fs';
import { need, type Design } from '../src/physics/types.ts';
import { loadDesign, loadMotor } from '../scripts/load.ts';

export const r1 = loadDesign('designs/r01.json');
export const r1Motor = () => loadMotor(r1);

const FIXTURE = 'fixtures/r1_hand.json';

/** A value from fixtures/r1_hand.json. calculations/r01_check.py writes it without using the simulator's code. */
export function fixture(key: string): number {
  if (!existsSync(FIXTURE)) throw new Error(`${FIXTURE} is missing: run python calculations/r01_check.py`);
  return need(JSON.parse(readFileSync(FIXTURE, 'utf8'))[key], `${FIXTURE} ${key}`);
}

/**
 * A toy rocket with numbers picked for easy hand arithmetic, to check the equations and the integrator.
 * Not a real design. Barrowman by hand for this geometry: L_f = 0.05, CN_fins = 2.25,
 * x_fins = 0.3 + 7/300 + 7/720 (see barrowman.test.ts).
 */
export function toyRocket(): Design {
  const d = structuredClone(r1);
  d.nose = { shape: 'cone', length: 0.1 };
  d.body = { diameter: 0.06, length: 0.5 };
  d.fins = { count: 4, root_chord: 0.05, tip_chord: 0.025, span: 0.03, sweep: 0.0525, root_le_from_nose: 0.3 };
  d.parts = [{ name: 'airframe', mass: 0.2, cg_from_nose: 0.25, measured_mass: null }];
  d.motor.cg_from_nose = 0.45;
  d.motor.delay = 4;
  d.motor.measured_mass = null;
  d.drag = { cd: 0.5, cd_source: 'toy' };
  d.recovery = { chute_diameter: 0.3, chute_cd: 0.8 };
  d.launch = { rod_length: 1, site_altitude: 0, ground_temp_c: 15 };
  return d;
}

// Toy numbers chosen for easy hand arithmetic, to check the parser and the THRUST row. Not a real motor.
export const TOY_ENG = `; toy file
X1 18 70 3-5-P 0.010 0.020 Nobody
0.1 10
0.3 10
0.4 0
;`;
