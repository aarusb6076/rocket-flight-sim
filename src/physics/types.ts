// Shapes of the input files and results. SI units: m, kg, s, N, K.
// Positions are measured from the nose tip, positive towards the tail.

export type Num = number | null;

export interface Design {
  name: string;
  nose: { shape: 'ogive' | 'cone' | null; length: Num };
  body: { diameter: Num; length: Num };
  fins: {
    count: Num;
    root_chord: Num;
    tip_chord: Num;
    span: Num; // body surface to fin tip
    sweep: Num; // along the body, root leading edge to tip leading edge
    root_le_from_nose: Num;
  };
  parts: { name: string; mass: Num; cg_from_nose: Num; measured_mass: Num }[]; // excludes the motor
  motor: { file: string; cg_from_nose: Num; delay: Num };
  drag: { cd: Num; cd_source: string };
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
  landingSpeed: number;
  marginLiftoff: number;
  marginBurnout: number;
  series: { t: number[]; h: number[]; v: number[] }; // sampled every 0.01 s
}

export const g = 9.81; // MOTION: g = 9.81

/** The value of an input, or an error naming the field. There are no defaults. */
export function need(value: Num | undefined, field: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`missing input: ${field}`);
  return value;
}
