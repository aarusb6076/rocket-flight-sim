import { describe, expect, it } from 'vitest';
import { cg } from '../src/physics/cg.ts';
import { burnoutTime, parseEng } from '../src/physics/motor.ts';
import { fixture, r1, r1Motor, TOY_ENG } from './inputs.ts';

describe('CG and MASS rows (toy numbers)', () => {
  const motor = parseEng(TOY_ENG); // total 0.020 kg, propellant 0.010 kg
  const toy = structuredClone(r1);
  toy.parts = [{ name: 'p', mass: 0.1, cg_from_nose: 0.2, measured_mass: null }];
  toy.motor.cg_from_nose = 0.5;
  toy.motor.measured_mass = null;

  it('lift-off: full motor', () => {
    const r = cg(toy, motor, 0);
    expect(r.mass).toBeCloseTo(0.12, 12);
    expect(r.x_cg).toBeCloseTo((0.1 * 0.2 + 0.02 * 0.5) / 0.12, 12);
  });
  it('burnout: propellant gone', () => {
    const r = cg(toy, motor, burnoutTime(motor));
    expect(r.mass).toBeCloseTo(0.11, 12);
    expect(r.x_cg).toBeCloseTo((0.1 * 0.2 + 0.01 * 0.5) / 0.11, 12);
  });
  it('propellant burns in proportion to impulse delivered', () => {
    expect(cg(toy, motor, 0.35).mass).toBeCloseTo(0.12 - (0.01 * 2.875) / 3, 12);
  });
  it('measured_mass replaces mass', () => {
    const d = structuredClone(toy);
    d.parts[0].measured_mass = 0.12;
    expect(cg(d, motor, 0).mass).toBeCloseTo(0.14, 12);
  });
  it('names a missing field', () => {
    const d = structuredClone(toy);
    d.parts[0].cg_from_nose = null;
    expect(() => cg(d, motor, 0)).toThrow('missing input: parts[0].cg_from_nose');
  });
});

describe('T3 checkpoint: R01 against fixtures/r1_hand.json, within 0.0001 m', () => {
  it('cg_liftoff', () => {
    expect(Math.abs(cg(r1, r1Motor(), 0).x_cg - fixture('cg_liftoff'))).toBeLessThan(1e-4);
  });
  it('cg_burnout', () => {
    const motor = r1Motor();
    expect(Math.abs(cg(r1, motor, burnoutTime(motor)).x_cg - fixture('cg_burnout'))).toBeLessThan(1e-4);
  });
});
