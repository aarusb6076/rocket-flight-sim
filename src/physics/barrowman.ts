import { need, type Design } from './types.ts';

export interface Barrowman {
  cn_nose: number;
  x_nose: number;
  cn_fins: number;
  x_fins: number;
  x_cp: number;
}

const NOSE_CP = { ogive: 0.466, cone: 0.666 }; // CP-NOSE: x = factor * L_n

/** Centre of pressure from the nose and fins only (CP-NOSE, CP-FINS, CP-FIN-X, CP-TOTAL). */
export function barrowman(design: Design): Barrowman {
  const { nose, fins } = design;
  if (nose.shape !== 'ogive' && nose.shape !== 'cone') {
    throw new Error(`missing input: nose.shape must be "ogive" or "cone", not ${JSON.stringify(nose.shape)}`);
  }
  const Ln = need(nose.length, 'nose.length');
  const d = need(design.body.diameter, 'body.diameter');
  const R = d / 2;
  const N = need(fins.count, 'fins.count');
  const Cr = need(fins.root_chord, 'fins.root_chord');
  const Ct = need(fins.tip_chord, 'fins.tip_chord');
  const S = need(fins.span, 'fins.span');
  const Xr = need(fins.sweep, 'fins.sweep');
  const Xb = need(fins.root_le_from_nose, 'fins.root_le_from_nose');

  // CP-NOSE: CN = 2 ; x = 0.466 * L_n (ogive) or 0.666 * L_n (cone)
  const cn_nose = 2;
  const x_nose = NOSE_CP[nose.shape] * Ln;

  // CP-FINS: L_f = sqrt(S^2 + (X_r + C_t/2 - C_r/2)^2), the fin mid-chord line length
  const Lf = Math.sqrt(S ** 2 + (Xr + Ct / 2 - Cr / 2) ** 2);
  // CP-FINS: CN = (1 + R/(S+R)) * 4*N*(S/d)^2 / (1 + sqrt(1 + (2*L_f/(C_r+C_t))^2))
  const cn_fins = ((1 + R / (S + R)) * 4 * N * (S / d) ** 2) / (1 + Math.sqrt(1 + ((2 * Lf) / (Cr + Ct)) ** 2));

  // CP-FIN-X: x = X_b + (X_r/3)*(C_r+2*C_t)/(C_r+C_t) + (1/6)*(C_r + C_t - C_r*C_t/(C_r+C_t))
  const x_fins = Xb + ((Xr / 3) * (Cr + 2 * Ct)) / (Cr + Ct) + (1 / 6) * (Cr + Ct - (Cr * Ct) / (Cr + Ct));

  // CP-TOTAL: x_cp = (CN_n*x_n + CN_f*x_f) / (CN_n + CN_f)
  const x_cp = (cn_nose * x_nose + cn_fins * x_fins) / (cn_nose + cn_fins);

  return { cn_nose, x_nose, cn_fins, x_fins, x_cp };
}

/** MARGIN: margin = (x_cp - x_cg) / d, in calibres. */
export function margin(x_cp: number, x_cg: number, diameter: number): number {
  return (x_cp - x_cg) / diameter;
}
