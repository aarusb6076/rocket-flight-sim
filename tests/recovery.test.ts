import { describe, expect, it } from 'vitest';
import { density } from '../src/physics/atmosphere.ts';
import { cg } from '../src/physics/cg.ts';
import { simulate } from '../src/physics/flight.ts';
import { burnoutTime, parseEng } from '../src/physics/motor.ts';
import { descentSpeed } from '../src/physics/recovery.ts';
import { fixture, r1, r1Motor, toyRocket } from './inputs.ts';

describe('DESCENT row (toy numbers)', () => {
  it('terminal speed under the parachute', () => {
    // A = pi*0.3^2/4 = 0.070686 ; v = sqrt(2*0.25*9.81 / (1.225*0.8*0.070686)) = sqrt(70.808)
    expect(descentSpeed(0.25, 1.225, 0.8, 0.3)).toBeCloseTo(8.4147, 4);
  });
});

describe('parachute event in simulate (toy)', () => {
  const motor = parseEng('C 18 70 0 0.05 0.1 Nobody\n0 20\n1 20'); // toy, not a real motor
  const rocket = toyRocket(); // delay 4 s, chute 0.3 m, Cd 0.8

  it('lands at the DESCENT speed', () => {
    const r = simulate(rocket, motor);
    const steady = descentSpeed(cg(rocket, motor, burnoutTime(motor)).mass, density(0, 0, 15), 0.8, 0.3);
    expect(Math.abs(r.landingSpeed - steady) / steady).toBeLessThan(0.01);
  });
  it('opens at burnout + delay: falls faster when the delay is longer', () => {
    const late = toyRocket();
    late.motor.delay = 10;
    const early = simulate(rocket, motor);
    const lateR = simulate(late, motor);
    const at = (r: typeof early, t: number) => r.series.v[Math.round(t / 0.01)];
    expect(at(early, 4.9)).toBeCloseTo(at(lateR, 4.9), 9); // same flight before either chute opens (t = 5 s)
    expect(at(lateR, 9)).toBeLessThan(at(early, 9) - 5); // still falling on its own drag
  });
  it('names a missing field', () => {
    const d = toyRocket();
    d.recovery.chute_cd = null;
    expect(() => simulate(d, motor)).toThrow('missing input: recovery.chute_cd');
  });
});

describe('T7 checkpoint: R01 against fixtures/r1_hand.json', () => {
  it('landingSpeed matches descent_speed within 1%', () => {
    const expected = fixture('descent_speed');
    expect(Math.abs(simulate(r1, r1Motor()).landingSpeed - expected) / expected).toBeLessThan(0.01);
  });
});
