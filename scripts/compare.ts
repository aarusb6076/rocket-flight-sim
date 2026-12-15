// npm run compare: one table for every design (SI units), to check against OpenRocket by hand.
import type { Prediction } from '../src/predict.ts';
import { predictAll } from './load.ts';

const ROWS: [string, (p: Prediction) => string][] = [
  ['Centre of gravity, lift-off (m)', (p) => p.x_cg_liftoff.toFixed(4)],
  ['Centre of pressure (m)', (p) => p.x_cp.toFixed(4)],
  ['Margin at lift-off (cal)', (p) => p.marginLiftoff.toFixed(2)],
  ['Margin at burnout (cal)', (p) => p.marginBurnout.toFixed(2)],
  ['Rod exit velocity (m/s)', (p) => p.rodExitVelocity.toFixed(2)],
  ['Maximum velocity (m/s)', (p) => p.maxVelocity.toFixed(2)],
  ['Apogee (m)', (p) => p.apogee.toFixed(1)],
  ['Ejection minus apogee time (s)', (p) => (p.ejectionTime - p.apogeeTime).toFixed(2)],
  ['Speed at ejection (m/s)', (p) => Math.abs(p.ejectionVelocity).toFixed(2)],
  ['Landing speed (m/s)', (p) => p.landingSpeed.toFixed(2)],
];

const results = predictAll();
const cell = (s: string) => s.padStart(10);
console.log(''.padEnd(34) + results.map((r) => cell(r.name)).join(''));
for (const [label, value] of ROWS) {
  console.log(label.padEnd(34) + results.map((r) => cell('error' in r ? '-' : value(r))).join(''));
}
for (const r of results) {
  if ('error' in r) {
    console.log(`${r.name}: ${r.error}`);
    process.exitCode = 1;
  }
}
