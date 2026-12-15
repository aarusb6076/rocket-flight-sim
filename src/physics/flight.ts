import { g, InputError, need, type Design, type FlightResult, type Motor } from './types.ts';
import { density } from './atmosphere.ts';
import { barrowman, margin } from './barrowman.ts';
import { cg } from './cg.ts';
import { burnoutTime, thrust } from './motor.ts';
import { chuteArea } from './recovery.ts';

export interface FlightOptions {
  dt?: number; // RK4 step, s
  dragOff?: boolean; // no aerodynamic drag at all, for checking against no-drag hand calculations
}

type State = [number, number]; // y = [h, v]

/** RK4: one classic fourth-order Runge-Kutta step of y' = f(t, y). */
function rk4(f: (t: number, y: State) => State, t: number, y: State, dt: number): State {
  const k1 = f(t, y);
  const k2 = f(t + dt / 2, [y[0] + (dt / 2) * k1[0], y[1] + (dt / 2) * k1[1]]);
  const k3 = f(t + dt / 2, [y[0] + (dt / 2) * k2[0], y[1] + (dt / 2) * k2[1]]);
  const k4 = f(t + dt, [y[0] + dt * k3[0], y[1] + dt * k3[1]]);
  return [
    y[0] + (dt / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]),
    y[1] + (dt / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]),
  ];
}

/**
 * Vertical flight: pad, powered ascent, coast, apogee, descent; stops when h returns to 0.
 * The parachute opens at burnout + motor.delay. Before that the rocket falls with its own drag.
 */
export function simulate(design: Design, motor: Motor, opts: FlightOptions = {}): FlightResult {
  const dt = opts.dt ?? 0.001; // RK4: fixed dt = 0.001 s
  const d = need(design.body.diameter, 'body.diameter');
  const rodLength = need(design.launch.rod_length, 'launch.rod_length');
  const tBurnout = burnoutTime(motor);
  const ejectionTime = tBurnout + need(design.motor.delay, 'motor.delay');

  const { x_cp } = barrowman(design);
  const marginLiftoff = margin(x_cp, cg(design, motor, 0).x_cg, d);
  const marginBurnout = margin(x_cp, cg(design, motor, tBurnout).x_cg, d);

  // DRAG: D = 0.5 * rho * v^2 * Cd * A ; A = pi*d^2/4. Drag inputs are only read when drag is on.
  // The parachute opens at burnout + delay; from then on the parachute's Cd and area replace the rocket's.
  let drag = (_t: number, _h: number, _v: number) => 0;
  if (!opts.dragOff) {
    const cdA = need(design.drag.cd, 'drag.cd') * ((Math.PI * d ** 2) / 4);
    const site = need(design.launch.site_altitude, 'launch.site_altitude');
    const tempC = need(design.launch.ground_temp_c, 'launch.ground_temp_c');
    const chuteCdA =
      need(design.recovery.chute_cd, 'recovery.chute_cd') *
      chuteArea(need(design.recovery.chute_diameter, 'recovery.chute_diameter'));
    drag = (t, h, v) => 0.5 * density(h, site, tempC) * v ** 2 * (t < ejectionTime ? cdA : chuteCdA);
  }

  // MOTION: dh/dt = v ; dv/dt = (T - D*sign(v))/m - g, with m = m(t) from the MASS row
  const f = (t: number, [h, v]: State): State => [
    v,
    (thrust(motor, t) - drag(t, h, v) * Math.sign(v)) / cg(design, motor, t).mass - g,
  ];

  const every = Math.round(0.01 / dt); // series sampled every 0.01 s
  if (every < 1 || Math.abs(every * dt - 0.01) > 1e-12) throw new RangeError(`dt = ${dt} does not divide 0.01 s`);
  const series: FlightResult['series'] = { t: [], h: [], v: [] };
  let y: State = [0, 0];
  let before: State = y; // the state one step earlier
  let launched = false;
  let apogee = 0;
  let apogeeTime = 0;
  let maxVelocity = 0;
  let rodExitVelocity = NaN;
  let burnoutVelocity = NaN;
  let ejectionVelocity = NaN;

  for (let i = 0; ; i++) {
    const t = i * dt;
    const [h, v] = y;
    if (!Number.isFinite(v)) throw new Error(`the simulation diverged at t = ${t} s`);
    if (i % every === 0) {
      series.t.push(t);
      series.h.push(h);
      series.v.push(v);
    }
    if (h > apogee) {
      apogee = h;
      apogeeTime = t;
    }
    maxVelocity = Math.max(maxVelocity, v); // upward
    if (Number.isNaN(rodExitVelocity) && h >= rodLength) {
      // ROD: v where h = rod_length, on a straight line between the two steps either side of it
      const [h0, v0] = before;
      rodExitVelocity = v0 + ((v - v0) * (rodLength - h0)) / (h - h0);
    }
    if (Number.isNaN(burnoutVelocity) && t >= tBurnout) burnoutVelocity = v;
    if (Number.isNaN(ejectionVelocity) && t >= ejectionTime) ejectionVelocity = v;
    if (launched && h <= 0 && v < 0) {
      if (Number.isNaN(rodExitVelocity)) {
        throw new InputError(`the rocket never leaves the ${rodLength} m rod: it only reaches ${apogee.toFixed(2)} m`);
      }
      if (Number.isNaN(burnoutVelocity)) throw new InputError('the rocket comes down before the motor burns out');
      if (Number.isNaN(ejectionVelocity)) {
        throw new InputError(
          `the rocket lands at ${t.toFixed(2)} s, before the ejection charge fires at ${ejectionTime.toFixed(2)} s`,
        );
      }
      return {
        apogee, apogeeTime, maxVelocity, rodExitVelocity, burnoutTime: tBurnout, burnoutVelocity,
        ejectionTime, ejectionVelocity, landingSpeed: -v, marginLiftoff, marginBurnout, series,
      };
    }

    if (!launched) {
      // MOTION: hold h = 0 and v = 0 while T < m*g (on the pad)
      if (!(thrust(motor, t) >= cg(design, motor, t).mass * g)) {
        if (t > tBurnout) throw new InputError('thrust never exceeds weight, the rocket stays on the pad');
        continue;
      }
      launched = true;
    }
    before = y;
    y = rk4(f, t, y, dt);
  }
}
