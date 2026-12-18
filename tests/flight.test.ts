import { describe, expect, it } from 'vitest';
import { simulate } from '../src/physics/flight.ts';
import { parseEng } from '../src/physics/motor.ts';
import { g } from '../src/physics/types.ts';
import { fixture, r1, r1Motor, TOY_ENG, toyRocket } from './inputs.ts';

// Toy motor: constant 20 N from t = 0 to 1 s, 0.05 kg propellant, 0.1 kg total. Not a real motor.
// With the toy rocket's 0.2 kg airframe, lift-off mass m0 = 0.3 kg.
const F = 20;
const tb = 1;
const mp = 0.05;
const m0 = 0.3;
const motor = parseEng(`C 18 70 0 ${mp} 0.1 Nobody\n0 ${F}\n${tb} ${F}`);

// Closed form for the burn with no drag. Constant thrust, so J(t) grows linearly and
// MASS gives m(t) = m0 - k*t with k = mp/tb. Integrating dv/dt = F/m(t) - g with u = 1 - a*t, a = k/m0:
//   v(t) = -(F/k) ln(u) - g t
//   h(t) = (F/k) (u ln(u) - u + 1)/a - g t^2/2
const k = mp / tb;
const a = k / m0;
const vExact = (t: number) => -(F / k) * Math.log(1 - a * t) - g * t;
const hExact = (t: number) => {
  const u = 1 - a * t;
  return ((F / k) * (u * Math.log(u) - u + 1)) / a - (g * t * t) / 2;
};

describe('MOTION and RK4 rows against the closed form (toy, drag off)', () => {
  const r = simulate(toyRocket(), motor, { dragOff: true });
  const hb = hExact(tb);
  const vb = vExact(tb);
  const apogee = hb + vb ** 2 / (2 * g); // coasting with gravity only

  it('burnout velocity', () => {
    expect(r.burnoutTime).toBe(tb);
    expect(r.burnoutVelocity).toBeCloseTo(vb, 6);
  });
  it('ROD: v where h = rod_length', () => {
    let [lo, hi] = [0, tb]; // bisect the closed form for h(t) = 1 m
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (hExact(mid) < 1) lo = mid;
      else hi = mid;
    }
    // The straight line between steps is off by about (a*dt)^2 / (8*v) = 4e-5 m/s here.
    expect(r.rodExitVelocity).toBeCloseTo(vExact(hi), 4);
  });
  it('apogee, its time, and the fall back to h = 0', () => {
    // 0.1 %: the toy curve drops from 20 N to 0 inside the first coast step; real .eng curves end at 0 N.
    expect(Math.abs(r.apogee - apogee) / apogee).toBeLessThan(1e-3);
    expect(r.apogeeTime).toBeCloseTo(tb + vb / g, 1);
    expect(Math.abs(r.landingSpeed - Math.sqrt(2 * g * apogee)) / r.landingSpeed).toBeLessThan(1e-3);
    expect(Math.abs(r.maxVelocity - vb) / vb).toBeLessThan(1e-3);
  });
  it('series is sampled every 0.01 s', () => {
    expect(r.series.t[1]).toBeCloseTo(0.01, 12);
    expect(r.series.t[100]).toBeCloseTo(1, 12);
    expect(r.series.h[100]).toBeCloseTo(hb, 6);
    expect(r.series.v[100]).toBeCloseTo(vb, 6);
  });
  it('margins at lift-off and burnout', () => {
    // Barrowman by hand for the toy geometry: x_cp = (2*0.0666 + 2.25*x_f) / 4.25
    const xcp = (2 * 0.0666 + 2.25 * (0.3 + 7 / 300 + 7 / 720)) / 4.25;
    expect(r.marginLiftoff).toBeCloseTo((xcp - (0.2 * 0.25 + 0.1 * 0.45) / 0.3) / 0.06, 9);
    expect(r.marginBurnout).toBeCloseTo((xcp - (0.2 * 0.25 + 0.05 * 0.45) / 0.25) / 0.06, 9);
  });
});

describe('pad and drag (toy)', () => {
  it('holds h = 0 and v = 0 while thrust < weight', () => {
    // TOY_ENG ramps 0 -> 10 N over 0.1 s; weight is 0.22 kg * g = 2.16 N, reached at t = 0.0216 s.
    const toy = toyRocket();
    toy.motor.delay = 1; // this small motor lands before the toy rocket's usual 4 s delay
    const r = simulate(toy, parseEng(TOY_ENG), { dragOff: true });
    expect(r.series.h.slice(0, 3)).toEqual([0, 0, 0]);
    expect(r.series.v.slice(0, 3)).toEqual([0, 0, 0]);
    expect(r.series.h[3]).toBeGreaterThan(0);
  });
  it('drag lowers apogee and dt = 0.0005 changes it by less than 0.1%', () => {
    const withDrag = simulate(toyRocket(), motor).apogee;
    expect(withDrag).toBeLessThan(simulate(toyRocket(), motor, { dragOff: true }).apogee);
    const fine = simulate(toyRocket(), motor, { dt: 0.0005 }).apogee;
    expect(Math.abs(fine - withDrag) / withDrag).toBeLessThan(1e-3);
  });
  it('names a missing field', () => {
    const d = toyRocket();
    d.drag.cd = null;
    expect(() => simulate(d, motor)).toThrow('missing input: drag.cd');
  });
});

describe('T6 checkpoint: R01 against fixtures/r1_hand.json', () => {
  const within1pc = (got: number, key: string) =>
    expect(Math.abs(got - fixture(key)) / Math.abs(fixture(key))).toBeLessThan(0.01);
  it('burnout_velocity_no_drag within 1%', () => {
    within1pc(simulate(r1, r1Motor(), { dragOff: true }).burnoutVelocity, 'burnout_velocity_no_drag');
  });
  it('apogee_no_drag within 1%', () => {
    within1pc(simulate(r1, r1Motor(), { dragOff: true }).apogee, 'apogee_no_drag');
  });
  it('dt = 0.0005 changes apogee by less than 0.1%', () => {
    const m = r1Motor();
    const coarse = simulate(r1, m).apogee;
    expect(Math.abs(simulate(r1, m, { dt: 0.0005 }).apogee - coarse) / coarse).toBeLessThan(1e-3);
  }, 30_000); // two whole flights of a 13-part rocket take about 7 s
});
