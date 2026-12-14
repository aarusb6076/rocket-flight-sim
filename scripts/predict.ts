// npm run predict: freeze every result for every design into predictions.json, with the date and git commit.
import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import type { Published } from '../src/predict.ts';
import { DESIGNS, predictFile } from './load.ts';

const results = DESIGNS.map(predictFile);
const failed = results.filter((r) => 'error' in r);
if (failed.length > 0) {
  for (const r of failed) console.error(`${r.name}: ${r.error}`);
  console.error('predictions.json not written: every design must compute before predictions are frozen.');
  process.exit(1);
}

// "-dirty" is appended when the working tree has uncommitted changes, so the hash never overstates.
const commit = execSync('git describe --always --dirty --abbrev=40').toString().trim();
const published: Published = { date: new Date().toISOString(), commit, predictions: results as Published['predictions'] };
writeFileSync('predictions.json', JSON.stringify(published) + '\n');
console.log(`predictions.json: ${results.map((r) => r.name).join(', ')} at commit ${commit}`);
