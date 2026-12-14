// Reads design and motor files from disk for the scripts and tests. Paths are relative to the repo root.
import { existsSync, readFileSync } from 'node:fs';
import type { Design, Motor } from '../src/physics/types.ts';
import { parseEng } from '../src/physics/motor.ts';
import { predict, type Outcome } from '../src/predict.ts';

export const DESIGNS = ['designs/r1.json', 'designs/r2.json', 'designs/r3.json'];

export function loadDesign(path: string): Design {
  return JSON.parse(readFileSync(path, 'utf8'));
}

export function loadMotor(design: Design): Motor {
  const file = design.motor.file;
  if (!file || !existsSync(file)) throw new Error(`missing input: motor.file "${file}" not found`);
  return parseEng(readFileSync(file, 'utf8'));
}

export function predictFile(path: string): Outcome {
  const design = loadDesign(path);
  return predict(design, () => loadMotor(design));
}
