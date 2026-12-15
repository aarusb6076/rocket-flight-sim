// npm run predict: freeze every result for every design into predictions.json, with the date and git commit.
import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Published } from '../src/predict.ts';
import { predictAll, ROOT } from './load.ts';

const results = predictAll();
const failed = results.filter((r) => 'error' in r);
if (failed.length > 0) {
  for (const r of failed) console.error(`${r.name}: ${r.error}`);
  console.error('predictions.json not written: every design must compute before predictions are frozen.');
  process.exit(1);
}

// The commit must hold everything the predictions came from, so nothing may be uncommitted or untracked.
const git = (args: string) => execSync(`git ${args}`, { cwd: ROOT }).toString().trim();
const changed = git('status --porcelain --untracked-files=all -- . ":(exclude)predictions.json"');
if (changed) {
  console.error(`predictions.json not written: commit these first.\n${changed}`);
  process.exit(1);
}
const commit = git('rev-parse HEAD');
const published: Published = { date: new Date().toISOString(), commit, predictions: results as Published['predictions'] };
writeFileSync(resolve(ROOT, 'predictions.json'), JSON.stringify(published) + '\n');
console.log(`predictions.json: ${results.map((r) => r.name).join(', ')} at commit ${commit}`);
