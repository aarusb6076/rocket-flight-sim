// Shapes of the input files and results. SI units: m, kg, s, N, K.
// Positions are measured from the nose tip, positive towards the tail.

export type Num = number | null;

export interface Design {
  name: string;
  nose: { shape?: 'ogive' | 'cone' | 'ellipse' | null; length: Num; cp_factor?: Num }; // cp_factor, when given, replaces the shape's factor; 'ellipse' needs one
  body: { diameter: Num; length: Num };
  fins: {
    count: Num;
    root_chord: Num;
    tip_chord: Num;
    span: Num; // body surface to fin tip
    sweep: Num; // along the body, root leading edge to tip leading edge
    root_le_from_nose: Num;
  };
  // Leave the block out for a rocket with no boat-tail. Its front diameter is the body's.
  boat_tail?: { aft_diameter: Num; length: Num; start_from_nose: Num };
  parts: { name: string | null; mass: Num; cg_from_nose: Num; measured_mass: Num }[]; // excludes the motor
  motor: {
    file: string | null;
    cg_from_nose: Num;
    delay: Num;
    expected_impulse: Num; // N s, from the motor's published data; checked against the .eng file
    measured_mass?: Num; // loaded, weighed or else the maker's figure; when not null it replaces the .eng header's total mass
  };
  drag: { cd: Num; cd_source: string | null };
  recovery: { chute_diameter: Num; chute_cd: Num };
  launch: { rod_length: Num; site_altitude: Num; ground_temp_c: Num }; // ground temperature in °C
}

export interface Motor {
  name: string;
  diameter: number;
  length: number;
  delays: number[]; // ejection delays the motor is sold with
  propMass: number;
  totalMass: number;
  points: [number, number][]; // (time, thrust)
}

export interface FlightResult {
  apogee: number;
  apogeeTime: number;
  maxVelocity: number;
  rodExitVelocity: number;
  burnoutTime: number;
  burnoutVelocity: number;
  ejectionTime: number; // burnout + motor.delay
  ejectionVelocity: number; // at the ejection charge; positive is upward
  landingSpeed: number;
  marginLiftoff: number;
  marginBurnout: number;
  series: { t: number[]; h: number[]; v: number[] }; // sampled every 0.01 s
}

export const g = 9.81; // MOTION: g = 9.81

/** Something is wrong with the inputs (a design or motor file), as opposed to a bug in the code. */
export class InputError extends Error {}

// Plausible range of each design field for a model rocket, in SI. These only catch slips such as
// millimetres or grams typed into a file that must be in metres and kilograms.
const LIMITS: Record<string, [min: number, max: number, unit: string]> = {
  'nose.length': [0.005, 1, 'm'],
  'nose.cp_factor': [0.3, 0.7, '(no unit)'],
  'body.diameter': [0.005, 0.3, 'm'],
  'body.length': [0.01, 3, 'm'],
  'fins.count': [3, 8, 'fins'],
  'fins.root_chord': [0.001, 1, 'm'],
  'fins.tip_chord': [0, 1, 'm'],
  'fins.span': [0.001, 0.5, 'm'],
  'fins.sweep': [-0.5, 1, 'm'],
  'fins.root_le_from_nose': [0, 3, 'm'],
  'boat_tail.aft_diameter': [0.001, 0.3, 'm'],
  'boat_tail.length': [0.001, 1, 'm'],
  'boat_tail.start_from_nose': [0, 3, 'm'],
  'parts[].mass': [1e-6, 1.5, 'kg'],
  'parts[].measured_mass': [1e-6, 1.5, 'kg'],
  'parts[].cg_from_nose': [0, 3, 'm'],
  'motor.cg_from_nose': [0, 3, 'm'],
  'motor.delay': [0, 20, 's'],
  'motor.expected_impulse': [0.1, 320, 'N s'],
  'motor.measured_mass': [0.0005, 0.5, 'kg'],
  // Up to 125 g of propellant is the usual definition of a model rocket motor. In grams even the smallest is over 0.125.
  '.eng header: propellant mass': [0.0001, 0.125, 'kg'],
  '.eng header: total mass': [0.0005, 0.5, 'kg'],
  'drag.cd': [0.01, 3, '(no unit)'],
  'recovery.chute_diameter': [0.02, 3, 'm'],
  'recovery.chute_cd': [0.1, 3, '(no unit)'],
  'launch.rod_length': [0.1, 5, 'm'],
  'launch.site_altitude': [-430, 5000, 'm'],
  'launch.ground_temp_c': [-40, 50, '°C'],
};

/** The value of an input, or an error naming the field. There are no defaults. */
export function need(value: Num | undefined, field: string): number {
  if (value === null || value === undefined) throw new InputError(`missing input: ${field}`);
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new InputError(`bad input: ${field} must be a number, not ${JSON.stringify(value)}`);
  }
  const limits = LIMITS[field.replace(/\[\d+\]/, '[]')];
  if (limits && (value < limits[0] || value > limits[1])) {
    const [min, max, unit] = limits;
    throw new InputError(`bad input: ${field} = ${value} is outside ${min} to ${max} ${unit}`);
  }
  return value;
}
