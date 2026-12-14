// Every result for one design, shared by the scripts (Node) and the page (browser).
import type { Design, FlightResult, Motor } from './physics/types.ts';
import { barrowman, type Barrowman } from './physics/barrowman.ts';
import { cg } from './physics/cg.ts';
import { simulate } from './physics/flight.ts';

export type Prediction = Barrowman &
  FlightResult & { name: string; x_cg_liftoff: number; x_cg_burnout: number; cd: number; cd_source: string };

export type Outcome = Prediction | { name: string; error: string };

/** predictions.json, written by npm run predict and read by the page. */
export interface Published {
  date: string;
  commit: string;
  predictions: Prediction[];
}

/** All results for a design, or the reason they cannot be computed yet (e.g. the first missing input). */
export function predict(design: Design, getMotor: () => Motor): Outcome {
  try {
    const motor = getMotor();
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
