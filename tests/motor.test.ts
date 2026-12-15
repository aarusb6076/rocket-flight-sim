import { describe, expect, it } from 'vitest';
import { burnoutTime, impulse, parseEng, thrust } from '../src/physics/motor.ts';
import { fixture, r1Motor, TOY_ENG } from './inputs.ts';

describe('T5 checkpoint: R01 motor against fixtures/r1_hand.json', () => {
  it('impulse() matches total_impulse within 0.5%', () => {
    const expected = fixture('total_impulse');
    expect(Math.abs(impulse(r1Motor()) - expected) / expected).toBeLessThan(0.005);
  });
});

describe('parseEng', () => {
  const m = parseEng(TOY_ENG);
  it('reads the header in SI', () => {
    expect(m).toMatchObject({ name: 'X1', delays: [3, 5], propMass: 0.01, totalMass: 0.02 });
    expect(m.diameter).toBeCloseTo(0.018, 12);
    expect(m.length).toBeCloseTo(0.07, 12);
    expect(m.points).toEqual([[0.1, 10], [0.3, 10], [0.4, 0]]);
    expect(burnoutTime(m)).toBe(0.4);
  });
  it('rejects a broken header', () => {
    expect(() => parseEng('X1 18 70 3 abc 0.02 Nobody\n0.1 1')).toThrow(/propellant mass/);
  });
});

describe('THRUST row', () => {
  const m = parseEng(TOY_ENG);
  it('interpolates from the implied (0,0) and is zero after the last point', () => {
    expect(thrust(m, 0)).toBe(0);
    expect(thrust(m, 0.05)).toBeCloseTo(5, 12);
    expect(thrust(m, 0.2)).toBe(10);
    expect(thrust(m, 0.35)).toBeCloseTo(5, 12);
    expect(thrust(m, 0.5)).toBe(0);
  });
  it('integrates with the trapezoid rule', () => {
    expect(impulse(m)).toBeCloseTo(3.0, 12); // 0.5 + 2.0 + 0.5
    expect(impulse(m, 0.05)).toBeCloseTo(0.125, 12);
    expect(impulse(m, 0.35)).toBeCloseTo(2.875, 12);
    expect(impulse(m, 1)).toBeCloseTo(3.0, 12);
  });
  it('adds no (0,0) when the file already starts at t = 0', () => {
    const flat = parseEng('F 18 70 0 0.01 0.02 Nobody\n0 4\n1 4');
    expect(thrust(flat, 0)).toBe(4);
    expect(impulse(flat)).toBe(4);
  });
});
