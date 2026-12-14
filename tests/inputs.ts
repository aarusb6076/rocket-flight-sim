// Test inputs: R1, the student's hand-calculated answers, and a toy motor.
import { existsSync, readFileSync } from 'node:fs';
import { need } from '../src/physics/types.ts';
import { loadDesign, loadMotor } from '../scripts/load.ts';

export const r1 = loadDesign('designs/r1.json');
export const r1Motor = () => loadMotor(r1);

const FIXTURE = 'fixtures/r1_hand.json';

/** A value from fixtures/r1_hand.json. The student writes that file by hand; it is never generated. */
export function fixture(key: string): number {
  if (!existsSync(FIXTURE)) throw new Error(`${FIXTURE} is missing: the student writes it by hand`);
  return need(JSON.parse(readFileSync(FIXTURE, 'utf8'))[key], `${FIXTURE} ${key}`);
}

// Toy numbers chosen for easy hand arithmetic, to check the parser and the THRUST row. Not a real motor.
export const TOY_ENG = `; toy file
X1 18 70 3-5-P 0.010 0.020 Nobody
0.1 10
0.3 10
0.4 0
;`;
