// Reads design and motor files from disk for the scripts and tests. Paths are relative to the repo root.
import { existsSync, readFileSync } from 'node:fs';
import type { Design, FlightResult, Motor } from '../src/physics/types.ts';
import { barrowman, type Barrowman } from '../src/physics/barrowman.ts';
import { cg } from '../src/physics/cg.ts';
import { simulate } from '../src/physics/flight.ts';
import { parseEng } from '../src/physics/motor.ts';

export const DESIGNS = ['designs/r1.json', 'designs/r2.json', 'designs/r3.json'];

export function loadDesign(path: string): Design {
  return JSON.parse(readFileSync(path, 'utf8'));
}

export function loadMotor(design: Design): Motor {
  const file = design.motor.file;
  if (!file || !existsSync(file)) throw new Error(`missing input: motor.file "${file}" not found`);
  return parseEng(readFileSync(file, 'utf8'));
}

export type Prediction = Barrowman &
  FlightResult & { name: string; x_cg_liftoff: number; x_cg_burnout: number; cd: number; cd_source: string };

/** Every result for one design file, or the reason it cannot be computed yet. */
export function predict(path: string): Prediction | { name: string; error: string } {
  const design = loadDesign(path);
  try {
    const motor = loadMotor(design);
    const flight = simulate(design, motor);
    return {
      name: design.name,
      x_cg_liftoff: cg(design, motor, 0).x_cg,
      x_cg_burnout: cg(design, motor, flight.burnoutTime).x_cg,
      ...barrowman(design),
      cd: design.drag.cd as number, // simulate() has already checked it
      cd_source: design.drag.cd_source,
      ...flight,
    };
  } catch (e) {
    return { name: design.name, error: (e as Error).message };
  }
}
