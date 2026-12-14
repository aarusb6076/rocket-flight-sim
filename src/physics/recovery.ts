import { g } from './types.ts';

/** Parachute canopy area. The maths table leaves A_chute undefined; this is pi*D^2/4, as in the DRAG row. */
export function chuteArea(chuteDiameter: number): number {
  return (Math.PI * chuteDiameter ** 2) / 4;
}

/** DESCENT: v = sqrt(2*m*g / (rho * Cd_chute * A_chute)), the steady speed under the parachute. */
export function descentSpeed(mass: number, rho: number, chuteCd: number, chuteDiameter: number): number {
  return Math.sqrt((2 * mass * g) / (rho * chuteCd * chuteArea(chuteDiameter)));
}
