// Expected numbers here come from outside this code: the reference cases in the project brief, the motor's
// ThrustCurve.org record, and a separately written flight solver (the December 2026 review's reference.py:
// step 1e-4 s, events found by bisection). Geometry and CG are the brief's R01; the mass split, Cd,
// parachute and rod are that review's test values, not a real rocket.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { barrowman, margin } from '../src/physics/barrowman.ts';
import { simulate } from '../src/physics/flight.ts';
import { burnoutTime, impulse, parseEng } from '../src/physics/motor.ts';
import type { Design } from '../src/physics/types.ts';
import { checkPublished, predict, type Prediction } from '../src/predict.ts';

const eng = readFileSync(new URL('./data/Estes_C6.eng', import.meta.url), 'utf8');
const c6 = parseEng(eng);

function rocket(edit: (d: Design) => void = () => {}): Design {
  const d: Design = {
    name: 'test',
    nose: { shape: 'ogive', length: 0.07, cp_factor: 0.462 },
    body: { diameter: 0.0248, length: 0.2665 },
    fins: { count: 3, root_chord: 0.05, tip_chord: 0.025, span: 0.045, sweep: 0.025, root_le_from_nose: 0.2865 },
    parts: [{ name: 'airframe', mass: 0.045, cg_from_nose: 0.211608, measured_mass: null }],
    motor: { file: 'tests/data/Estes_C6.eng', cg_from_nose: 0.3015, delay: 5, expected_impulse: 8.82 },
    drag: { cd: 0.75, cd_source: 'test value' },
    recovery: { chute_diameter: 0.3, chute_cd: 0.8 },
    launch: { rod_length: 0.9, site_altitude: 0, ground_temp_c: 15 },
  };
  edit(d);
  return d;
}
const within = (got: number, want: number, fraction: number) =>
  expect(Math.abs(got - want) / Math.abs(want), `${got} against ${want}`).toBeLessThan(fraction);
const outcome = (edit: (d: Design) => void, motor = c6) => predict(rocket(edit), () => motor);
const error = (edit: (d: Design) => void, motor = c6) => {
  const o = outcome(edit, motor);
  return 'error' in o ? o.error : 'no error';
};

describe('centre of pressure', () => {
  it('R01: fins, centre of pressure and margin', () => {
    const b = barrowman(rocket());
    expect(b.cn_fins).toBeCloseTo(18.4986, 3);
    expect(b.x_fins).toBeCloseTo(0.30733, 5);
    expect(b.x_cp).toBeCloseTo(0.280503, 6);
    expect(margin(b.x_cp, 0.2421, 0.0248)).toBeCloseTo(1.5485, 3);
  });
  it('R05: margin', () => {
    const b = barrowman(
      rocket((d) => {
        d.fins = { count: 3, root_chord: 0.06, tip_chord: 0.03, span: 0.054, sweep: 0.03, root_le_from_nose: 0.2765 };
      }),
    );
    expect(margin(b.x_cp, 0.2458, 0.0248)).toBeCloseTo(1.4706, 3);
  });
  it('boat-tail: 24.8 mm to 20.4 mm moves the centre of pressure forward', () => {
    const b = barrowman(
      rocket((d) => (d.boat_tail = { aft_diameter: 0.0204, length: 0.02, start_from_nose: 0.3165 })),
    );
    expect(b.cn_tail).toBeCloseTo(-0.6467, 4);
    expect(b.x_tail).toBeCloseTo(0.326176, 6);
    expect(b.x_cp).toBeCloseTo(0.279015, 6);
  });
  it('uses the shape when there is no cp_factor, and neither is an error', () => {
    expect(barrowman(rocket((d) => delete d.nose.cp_factor)).x_cp).toBeCloseTo(0.28053, 5);
    expect(error((d) => (d.nose = { length: 0.07 }))).toContain('nose.shape');
  });
});

describe('Estes C6 file', () => {
  it('total impulse 8.82 N s, burnout 1.86 s', () => {
    expect(impulse(c6)).toBeCloseTo(8.82, 2);
    expect(burnoutTime(c6)).toBe(1.86);
    expect(c6.delays).toEqual([0, 3, 5, 7]);
  });
  it('a typo is an error naming the line, never a shorter curve', () => {
    expect(() => parseEng(eng.replace('0.370 4.921', '0.37O 4.921'))).toThrow(/line 17.*0\.37O/);
    expect(() => parseEng(eng.replace('0.370 4.921', '0,370 4.921'))).toThrow(/line 17/);
    expect(() => parseEng(eng.replace('0.370 4.921', '0.270 4.921'))).toThrow(/does not come after/);
    expect(() => parseEng(eng.replace('0.370 4.921', '0.370 -4.921'))).toThrow(/negative/);
    expect(() => parseEng(eng.replace('.0108', '.0308'))).toThrow(/propellant mass/);
  });
  it('header masses typed in grams are an error that says kg', () => {
    expect(() => parseEng(eng.replace('.0108 .0231', '10.8 23.1'))).toThrow(/propellant mass = 10\.8 .* kg/);
    expect(() => parseEng(eng.replace('.0231', '23.1'))).toThrow(/total mass = 23\.1 .* kg/);
    expect(() => parseEng(eng.replace('.0108', '0.3'))).toThrow(/propellant mass = 0\.3 .* kg/); // the smallest motors
  });
  it('rejects zero impulse and reads only the first motor of a file', () => {
    expect(() => parseEng('Z 18 70 0 0.01 0.02 X\n0.5 0\n1 0')).toThrow(/no impulse/);
    expect(parseEng(`${eng}\n;\nD12 24 70 3-5 0.02 0.04 E\n0.1 20\n1 0`).points).toEqual(c6.points);
  });
});

describe('whole C6 flight with drag and parachute, against the separate solver', () => {
  it('5 s delay', () => {
    const r = simulate(rocket(), c6);
    within(r.apogee, 303.76709, 1e-4);
    within(r.apogeeTime, 7.2639, 1e-3);
    within(r.maxVelocity, 96.06974, 1e-4);
    within(r.burnoutVelocity, 95.5229, 1e-4);
    within(r.rodExitVelocity, 16.70433, 1e-4);
    within(r.landingSpeed, 4.02868, 1e-4);
    expect(r.ejectionTime).toBeCloseTo(6.86, 9); // 0.40 s before apogee
    expect(r.ejectionVelocity).toBeGreaterThan(0);
  });
  it('motor.measured_mass replaces the header mass: a 24.1 g motor', () => {
    const weighed = (kg: number | null) => simulate(rocket((d) => (d.motor.measured_mass = kg)), c6);
    within(weighed(0.0241).apogee, 301.62323, 1e-4);
    within(weighed(0.0241).rodExitVelocity, 16.6059, 1e-4);
    expect(weighed(null)).toEqual(simulate(rocket(), c6));
  });
  it('3 s delay, and a 1500 m site at 30 °C', () => {
    within(simulate(rocket((d) => (d.motor.delay = 3)), c6).apogee, 273.11667, 1e-4);
    const high = rocket((d) => Object.assign(d.launch, { site_altitude: 1500, ground_temp_c: 30 }));
    within(simulate(high, c6).apogee, 337.1164, 1e-4);
  });
});

describe('flights and inputs that must not be published', () => {
  it('the test rocket itself is fine and keeps its inputs', () => {
    const o = outcome(() => {});
    expect(o).toMatchObject({ design: rocket(), motor: c6 });
    expect(checkPublished(JSON.parse(JSON.stringify(o)))).toEqual(o);
  });
  it('a result lost in predictions.json is an error, not a crash', () => {
    const p = { ...(outcome(() => {}) as Prediction), rodExitVelocity: null } as unknown as Prediction;
    expect(checkPublished(p)).toMatchObject({ error: expect.stringContaining('rodExitVelocity') });
  });
  it.each<[string, (d: Design) => void, string]>([
    ['too heavy to leave the rod', (d) => (d.parts[0].mass = 0.6), 'never leaves the 0.9 m rod'],
    ['delay the motor is not sold with', (d) => (d.motor.delay = 4.2), 'motor.delay = 4.2'],
    ['negative delay', (d) => (d.motor.delay = -3), 'motor.delay'],
    ['no parts', (d) => (d.parts = []), 'missing input: parts'],
    ['a null part', (d) => d.parts.push(null as never), 'missing input: parts[1]'],
    ['no expected impulse', (d) => (d.motor.expected_impulse = null), 'missing input: motor.expected_impulse'],
    ['impulse over 1% above', (d) => (d.motor.expected_impulse = 8.72), 'has an impulse of 8.817 N s'],
    ['impulse over 1% below', (d) => (d.motor.expected_impulse = 8.92), 'has an impulse of 8.817 N s'],
    ['impulse within 1%', (d) => (d.motor.expected_impulse = 8.9), 'no error'],
    ['weighed motor in grams', (d) => (d.motor.measured_mass = 24.1), 'motor.measured_mass = 24.1'],
    ['weighed motor lighter than its propellant', (d) => (d.motor.measured_mass = 0.01), 'motor.measured_mass must be more'],
    ['weighed mass of zero', (d) => (d.parts[0].measured_mass = 0), 'parts[0].measured_mass'],
    ['mass typed as text', (d) => (d.parts[0].measured_mass = '0.045' as never), 'parts[0].measured_mass'],
    ['no fins section', (d) => delete (d as Partial<Design>).fins, 'missing input: fins'],
    ['no body length', (d) => (d.body.length = null), 'missing input: body.length'],
    ['no Cd source', (d) => (d.drag.cd_source = ''), 'missing input: drag.cd_source'],
    ['span in mm', (d) => (d.fins.span = 45), 'fins.span = 45'],
    ['rod in mm', (d) => (d.launch.rod_length = 900), 'launch.rod_length = 900'],
    ['temperature in kelvin', (d) => (d.launch.ground_temp_c = 288), 'launch.ground_temp_c = 288'],
    ['3.5 fins', (d) => (d.fins.count = 3.5), 'whole number'],
    ['fins behind the tail', (d) => (d.fins.root_le_from_nose = 0.45), 'fin root'],
    ['motor wider than the body', (d) => (d.body.diameter = 0.015), 'wider'],
    ['boat-tail with a missing value', (d) => (d.boat_tail = { aft_diameter: null, length: 0.02, start_from_nose: 0.3 }), 'boat_tail.aft_diameter'],
  ])('%s', (_name, edit, message) => expect(error(edit)).toContain(message));
  it('any key the Design type does not define, at the top level and in every section', () => {
    const add = (target: object, key: string) => Object.assign(target, { [key]: 1 });
    const tail = { aft_diameter: 0.0204, length: 0.02, start_from_nose: 0.3165 };
    expect(error((d) => Object.assign(d, { boattail: tail }))).toContain('unknown input: boattail ');
    for (const s of ['nose', 'body', 'fins', 'motor', 'drag', 'recovery', 'launch'] as const) {
      expect(error((d) => add(d[s], 'typo'))).toContain(`unknown input: ${s}.typo `);
    }
    expect(error((d) => add((d.boat_tail = tail), 'd_aft'))).toContain('unknown input: boat_tail.d_aft ');
    expect(error((d) => add(d.parts[0], 'weight'))).toContain('unknown input: parts[0].weight ');
    expect(error((d) => add(d, 'toString'))).toContain('unknown input: toString ');
    expect(error((d) => Object.assign(d, { boat_tail: null }))).toContain('missing input: boat_tail');
    const o = outcome((d) => (d.boat_tail = { aft_diameter: 0.0204, length: 0.02, start_from_nose: 0.3165 }));
    expect((o as Prediction).x_cp).toBeCloseTo(0.279015, 6); // spelled correctly, the tail is read
  });
  it('a margin under 1 calibre at lift-off or at burnout, naming both', () => {
    expect(error((d) => (d.parts[0].cg_from_nose = 0.262))).toMatch(/margin 0\.206 cal at lift-off and 0\.\d{3} cal at burnout/);
    // With the motor ahead of the airframe's CG, burning propellant moves the CG back: only burnout is too low.
    const front = (d: Design) => {
      d.motor.cg_from_nose = 0.2;
      d.parts[0].cg_from_nose = 0.2815;
    };
    const [liftoff, burnout] = error(front).match(/\d\.\d{3}/g)!.map(Number);
    expect(liftoff).toBeGreaterThan(1);
    expect(burnout).toBeLessThan(1);
    expect(error((d) => (d.parts[0].cg_from_nose = 0.23))).toBe('no error'); // 1.04 cal
  });
  it('landing before the ejection charge', () => {
    const slow = { ...c6, delays: [20] };
    expect(error((d) => (d.motor.delay = 20), slow)).toContain('before the ejection charge');
  });
  it('a bug is not reported as a missing input', () => {
    expect(() => predict(rocket(), () => { throw new TypeError('bug'); })).toThrow(TypeError);
  });
});
