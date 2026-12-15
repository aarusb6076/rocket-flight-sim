// Reads design and motor files from disk for the scripts and tests. Paths are relative to the repo root.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { InputError, type Design, type Motor } from '../src/physics/types.ts';
import { parseEng } from '../src/physics/motor.ts';
import { predict, type Outcome } from '../src/predict.ts';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));

export function loadDesign(path: string): Design {
  return JSON.parse(readFileSync(resolve(ROOT, path), 'utf8'));
}

export function loadMotor(design: Design): Motor {
  const file = design.motor.file;
  if (!file) throw new InputError('missing input: motor.file');
  if (!existsSync(resolve(ROOT, file))) throw new InputError(`missing input: motor.file "${file}" not found`);
  return parseEng(readFileSync(resolve(ROOT, file), 'utf8'));
}

/** One outcome per file in designs/, the same files the page lists. */
export function predictAll(): Outcome[] {
  const files = readdirSync(resolve(ROOT, 'designs')).filter((f) => f.endsWith('.json'));
  files.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  const designs = files.map((f) => loadDesign(`designs/${f}`));
  const names = designs.map((d) => d.name);
  const twice = names.find((name, i) => names.indexOf(name) !== i);
  if (twice !== undefined) throw new InputError(`two files in designs/ have the name "${twice}"`);
  return designs.map((d) => predict(d, () => loadMotor(d)));
}
