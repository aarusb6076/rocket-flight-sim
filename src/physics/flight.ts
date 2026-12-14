import type { Design, FlightResult, Motor } from './types.ts';

export interface FlightOptions {
  dt?: number; // RK4 step, s
  dragOff?: boolean; // no aerodynamic drag at all, for checking against no-drag hand calculations
}

/** Vertical flight: pad, powered ascent, coast, apogee, descent; stops when h returns to 0. */
export function simulate(design: Design, motor: Motor, opts: FlightOptions = {}): FlightResult {
  throw new Error('simulate: body not written yet');
}
