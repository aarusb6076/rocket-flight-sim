import { need, type Design } from './types.ts';

export interface Barrowman {
  cn_nose: number;
  x_nose: number;
  cn_fins: number;
  x_fins: number;
  x_cp: number;
}

/** Centre of pressure from the nose and fins only (CP-NOSE, CP-FINS, CP-FIN-X, CP-TOTAL). */
export function barrowman(design: Design): Barrowman {
  throw new Error('barrowman: body not written yet');
}

/** MARGIN: stability margin in calibres. */
export function margin(x_cp: number, x_cg: number, diameter: number): number {
  throw new Error('margin: body not written yet');
}
