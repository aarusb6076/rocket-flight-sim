import type { Motor } from './types.ts';

/**
 * Reads the first motor of a RASP .eng file.
 * Header: name diameter(mm) length(mm) delays propellant_mass(kg) total_mass(kg) maker
 * Then one "time thrust" pair per line (s, N). Lines starting with ";" are comments.
 */
export function parseEng(text: string): Motor {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith(';'));
  const header = lines[0]?.split(/\s+/) ?? [];
  if (header.length < 7) throw new Error('.eng: header needs name diameter length delays propMass totalMass maker');
  const num = (s: string, field: string) => {
    const v = Number(s);
    if (!Number.isFinite(v)) throw new Error(`.eng header: ${field} "${s}" is not a number`);
    return v;
  };

  const points: [number, number][] = [];
  for (const line of lines.slice(1)) {
    const [t, f] = line.split(/\s+/).map(Number);
    if (!Number.isFinite(t) || !Number.isFinite(f)) break; // end of this motor's data
    points.push([t, f]);
  }
  if (points.length === 0) throw new Error('.eng: no (time, thrust) points');

  return {
    name: header[0],
    diameter: num(header[1], 'diameter') / 1000, // file gives mm
    length: num(header[2], 'length') / 1000, // file gives mm
    delays: header[3].split('-').map(Number).filter(Number.isFinite), // "P" (plugged) has no delay
    propMass: num(header[4], 'propellant mass'),
    totalMass: num(header[5], 'total mass'),
    points,
  };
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
