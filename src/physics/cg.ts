import { need, type Design, type Motor } from './types.ts';
import { impulse } from './motor.ts';

/** The loaded motor's mass: motor.measured_mass when it is not null, else the .eng header's total mass. */
export function loadedMotorMass(design: Design, motor: Motor): number {
  const { measured_mass } = design.motor;
  return measured_mass === null || measured_mass === undefined ? motor.totalMass : need(measured_mass, 'motor.measured_mass');
}

/** Mass and centre of gravity at time t (s after ignition). The mass is the MASS row's m(t). */
export function cg(design: Design, motor: Motor, t: number): { mass: number; x_cg: number } {
  // MASS: motor mass at time t = motor_total - m_prop * J(t)/J_total, held at the motor's cg
  const motorMass = loadedMotorMass(design, motor) - (motor.propMass * impulse(motor, t)) / impulse(motor);
  let mass = motorMass;
  let moment = motorMass * need(design.motor.cg_from_nose, 'motor.cg_from_nose');

  design.parts.forEach((p, i) => {
    // measured_mass, when not null, replaces mass
    const weighed = p.measured_mass !== null && p.measured_mass !== undefined;
    const m = weighed ? need(p.measured_mass, `parts[${i}].measured_mass`) : need(p.mass, `parts[${i}].mass`);
    mass += m;
    moment += m * need(p.cg_from_nose, `parts[${i}].cg_from_nose`);
  });

  // CG: x_cg = sum(m_i * x_i) / sum(m_i), parts plus motor
  return { mass, x_cg: moment / mass };
}
