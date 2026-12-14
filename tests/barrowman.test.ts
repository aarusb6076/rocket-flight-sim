import { describe, expect, it } from 'vitest';
import { barrowman, margin } from '../src/physics/barrowman.ts';
import { cg } from '../src/physics/cg.ts';
import { burnoutTime } from '../src/physics/motor.ts';
import { need } from '../src/physics/types.ts';
import { fixture, r1, r1Motor } from './inputs.ts';

// Toy geometry picked so the maths table gives clean numbers by hand. Not a real rocket.
//   d = 0.06, R = 0.03, S = 0.03, N = 4, C_r = 0.05, C_t = 0.025, X_r = 0.0525, X_b = 0.3, cone L_n = 0.1
//   L_f = sqrt(0.03^2 + (0.0525 + 0.0125 - 0.025)^2) = sqrt(0.03^2 + 0.04^2) = 0.05
//   CN_f = (1 + 0.03/0.06) * 4*4*(0.5)^2 / (1 + sqrt(1 + (0.1/0.075)^2)) = 1.5 * 4 / (1 + 5/3) = 2.25
//   x_f = 0.3 + (0.0525/3)*(0.1/0.075) + (0.075 - 0.00125/0.075)/6 = 0.3 + 7/300 + 7/720
const toy = structuredClone(r1);
toy.nose = { shape: 'cone', length: 0.1 };
toy.body.diameter = 0.06;
toy.fins = { count: 4, root_chord: 0.05, tip_chord: 0.025, span: 0.03, sweep: 0.0525, root_le_from_nose: 0.3 };

describe('Barrowman rows (toy geometry)', () => {
  it('CP-NOSE', () => {
    expect(barrowman(toy)).toMatchObject({ cn_nose: 2 });
    expect(barrowman(toy).x_nose).toBeCloseTo(0.0666, 12);
    const ogive = structuredClone(toy);
    ogive.nose.shape = 'ogive';
    expect(barrowman(ogive).x_nose).toBeCloseTo(0.0466, 12);
  });
  it('CP-FINS and CP-FIN-X', () => {
    expect(barrowman(toy).cn_fins).toBeCloseTo(2.25, 12);
    expect(barrowman(toy).x_fins).toBeCloseTo(0.3 + 7 / 300 + 7 / 720, 12);
  });
  it('CP-TOTAL', () => {
    const xf = 0.3 + 7 / 300 + 7 / 720;
    expect(barrowman(toy).x_cp).toBeCloseTo((2 * 0.0666 + 2.25 * xf) / 4.25, 12);
  });
  it('MARGIN', () => {
    expect(margin(0.3, 0.2, 0.05)).toBeCloseTo(2, 12);
  });
  it('names a missing field', () => {
    const d = structuredClone(toy);
    d.fins.span = null;
    expect(() => barrowman(d)).toThrow('missing input: fins.span');
    d.nose.shape = null;
    expect(() => barrowman(d)).toThrow('nose.shape');
  });
});

describe('T4 checkpoint: R1 against fixtures/r1_hand.json, within 0.0001', () => {
  const close = (got: number, key: string) => expect(Math.abs(got - fixture(key))).toBeLessThan(1e-4);
  it('cn_fins', () => close(barrowman(r1).cn_fins, 'cn_fins'));
  it('x_fins', () => close(barrowman(r1).x_fins, 'x_fins'));
  it('x_cp', () => close(barrowman(r1).x_cp, 'x_cp'));
  it('margin_liftoff', () => {
    const d = need(r1.body.diameter, 'body.diameter');
    close(margin(barrowman(r1).x_cp, cg(r1, r1Motor(), 0).x_cg, d), 'margin_liftoff');
  });
  it('margin_burnout', () => {
    const motor = r1Motor();
    const d = need(r1.body.diameter, 'body.diameter');
    close(margin(barrowman(r1).x_cp, cg(r1, motor, burnoutTime(motor)).x_cg, d), 'margin_burnout');
  });
});
