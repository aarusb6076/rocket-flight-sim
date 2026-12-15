import { InputError, need, type Motor } from './types.ts';

/**
 * Reads the first motor of a RASP .eng file.
 * Header: name diameter(mm) length(mm) delays propellant_mass(kg) total_mass(kg) maker
 * Then one "time thrust" pair per line (s, N). Lines starting with ";" are comments.
 * Any other line is an error, so a typo can never shorten the thrust curve unnoticed.
 */
export function parseEng(text: string): Motor {
  const lines = text
    .split(/\r?\n/)
    .map((l, i) => ({ n: i + 1, fields: l.trim().split(/\s+/) }))
    .filter(({ fields }) => fields[0] && !fields[0].startsWith(';'));
  const header = lines[0]?.fields ?? [];
  if (header.length < 7) throw new InputError('.eng: header needs name diameter length delays propMass totalMass maker');
  const num = (s: string, field: string) => {
    const v = Number(s);
    if (!(Number.isFinite(v) && v > 0)) throw new InputError(`.eng header: ${field} "${s}" is not a positive number`);
    return v;
  };

  const points: [number, number][] = [];
  for (const { n, fields } of lines.slice(1)) {
    if (fields.length >= 7 && [1, 2, 4, 5].every((i) => Number.isFinite(Number(fields[i])))) break; // next motor's header
    const [t, f] = fields.map(Number);
    const last = points.at(-1)?.[0] ?? -1;
    if (fields.length !== 2 || !Number.isFinite(t) || !Number.isFinite(f)) {
      throw new InputError(`.eng line ${n}: "${fields.join(' ')}" is not a time and a thrust`);
    }
    if (t < 0 || t <= last) throw new InputError(`.eng line ${n}: time ${t} does not come after the point before it`);
    if (f < 0) throw new InputError(`.eng line ${n}: thrust ${f} is negative`);
    points.push([t, f]);
  }

  const motor: Motor = {
    name: header[0],
    diameter: num(header[1], 'diameter') / 1000, // file gives mm
    length: num(header[2], 'length') / 1000, // file gives mm
    delays: header[3].split(/[-,]/).map(Number).filter(Number.isFinite), // "P" (plugged) has no delay
    propMass: need(num(header[4], 'propellant mass'), '.eng header: propellant mass'),
    totalMass: need(num(header[5], 'total mass'), '.eng header: total mass'),
    points,
  };
  if (!(impulse(motor) > 0)) throw new InputError('.eng: the thrust curve has no impulse');
  if (motor.propMass >= motor.totalMass) throw new InputError('.eng header: propellant mass must be less than total mass');
  return motor;
}

/** THRUST: linear interpolation of the points; a point (0,0) is implied; zero after the last point. */
export function thrust(motor: Motor, t: number): number {
  let t0 = 0;
  let f0 = 0; // the implied (0,0)
  for (const [t1, f1] of motor.points) {
    if (t <= t1) return t1 === t0 ? f1 : f0 + ((f1 - f0) * (t - t0)) / (t1 - t0);
    t0 = t1;
    f0 = f1;
  }
  return 0;
}

/**
 * THRUST: J = trapezoid integral of thrust from 0 to t (the total when t is omitted).
 * The curve is straight between points, so the trapezoid rule is exact here.
 */
export function impulse(motor: Motor, t = Infinity): number {
  let J = 0;
  let t0 = 0;
  let f0 = 0; // the implied (0,0)
  for (const [t1, f1] of motor.points) {
    if (t <= t1) {
      if (t <= t0) return J;
      const f = f0 + ((f1 - f0) * (t - t0)) / (t1 - t0); // thrust at t
      return J + 0.5 * (f0 + f) * (t - t0);
    }
    J += 0.5 * (f0 + f1) * (t1 - t0);
    t0 = t1;
    f0 = f1;
  }
  return J;
}

/** Burnout: the time of the last thrust point. */
export function burnoutTime(motor: Motor): number {
  return motor.points[motor.points.length - 1][0];
}
