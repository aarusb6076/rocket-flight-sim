import { InputError, need, type Design } from './types.ts';

export interface Barrowman {
  cn_nose: number;
  x_nose: number;
  cn_fins: number;
  x_fins: number;
  cn_tail: number; // 0 without a boat-tail
  x_tail: number;
  x_cp: number;
}

const NOSE_CP = { ogive: 0.466, cone: 0.666 }; // CP-NOSE: x = factor * L_n

/** CP-NOSE: the design's own cp_factor when it has one, else the factor of its shape. */
function noseFactor({ shape, cp_factor }: Design['nose']): number {
  if (cp_factor !== null && cp_factor !== undefined) return need(cp_factor, 'nose.cp_factor');
  if (shape !== 'ogive' && shape !== 'cone') {
    throw new InputError(`missing input: nose.shape must be "ogive" or "cone", not ${JSON.stringify(shape)}`);
  }
  return NOSE_CP[shape];
}

/** Centre of pressure from the nose, fins and boat-tail (CP-NOSE, CP-FINS, CP-FIN-X, CP-TAIL, CP-TOTAL). */
export function barrowman(design: Design): Barrowman {
  const { nose, fins } = design;
  const factor = noseFactor(nose);
  const Ln = need(nose.length, 'nose.length');
  const d = need(design.body.diameter, 'body.diameter');
  const R = d / 2;
  const N = need(fins.count, 'fins.count');
  if (!Number.isInteger(N)) throw new InputError(`bad input: fins.count = ${N} is not a whole number`);
  const Cr = need(fins.root_chord, 'fins.root_chord');
  const Ct = need(fins.tip_chord, 'fins.tip_chord');
  const S = need(fins.span, 'fins.span');
  const Xr = need(fins.sweep, 'fins.sweep');
  const Xb = need(fins.root_le_from_nose, 'fins.root_le_from_nose');

  // CP-NOSE: CN = 2 ; x = 0.466 * L_n (ogive) or 0.666 * L_n (cone)
  const cn_nose = 2;
  const x_nose = factor * Ln;

  // CP-FINS: L_f = sqrt(S^2 + (X_r + C_t/2 - C_r/2)^2), the fin mid-chord line length
  const Lf = Math.sqrt(S ** 2 + (Xr + Ct / 2 - Cr / 2) ** 2);
  // CP-FINS: CN = (1 + R/(S+R)) * 4*N*(S/d)^2 / (1 + sqrt(1 + (2*L_f/(C_r+C_t))^2))
  const cn_fins = ((1 + R / (S + R)) * 4 * N * (S / d) ** 2) / (1 + Math.sqrt(1 + ((2 * Lf) / (Cr + Ct)) ** 2));

  // CP-FIN-X: x = X_b + (X_r/3)*(C_r+2*C_t)/(C_r+C_t) + (1/6)*(C_r + C_t - C_r*C_t/(C_r+C_t))
  const x_fins = Xb + ((Xr / 3) * (Cr + 2 * Ct)) / (Cr + Ct) + (1 / 6) * (Cr + Ct - (Cr * Ct) / (Cr + Ct));

  // CP-TAIL (Barrowman's conical transition, front diameter = d; not in the original maths table):
  //   CN = 2 * ((d_aft/d)^2 - 1), negative because the body narrows
  //   x = X_t + (L_t/3) * (1 + (1 - d/d_aft) / (1 - (d/d_aft)^2)), where the last fraction is 1 / (1 + d/d_aft)
  let cn_tail = 0;
  let x_tail = 0;
  if (design.boat_tail) {
    const dAft = need(design.boat_tail.aft_diameter, 'boat_tail.aft_diameter');
    const Lt = need(design.boat_tail.length, 'boat_tail.length');
    const Xt = need(design.boat_tail.start_from_nose, 'boat_tail.start_from_nose');
    if (dAft >= d) throw new InputError('bad input: boat_tail.aft_diameter must be smaller than body.diameter');
    cn_tail = 2 * ((dAft / d) ** 2 - 1);
    x_tail = Xt + (Lt / 3) * (1 + 1 / (1 + d / dAft));
  }

  // CP-TOTAL: x_cp = (CN_n*x_n + CN_f*x_f + CN_t*x_t) / (CN_n + CN_f + CN_t)
  const x_cp = (cn_nose * x_nose + cn_fins * x_fins + cn_tail * x_tail) / (cn_nose + cn_fins + cn_tail);

  return { cn_nose, x_nose, cn_fins, x_fins, cn_tail, x_tail, x_cp };
}

/** MARGIN: margin = (x_cp - x_cg) / d, in calibres. */
export function margin(x_cp: number, x_cg: number, diameter: number): number {
  return (x_cp - x_cg) / diameter;
}
