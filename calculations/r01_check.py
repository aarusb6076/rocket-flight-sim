"""The R01 check values, worked out step by step without the simulator's code. Run: python calculations/r01_check.py
Prints the working and writes fixtures/r1_hand.json, which the tests compare the simulator with."""
import json, math
from pathlib import Path

ROOT = Path(__file__).parent.parent
d = json.loads((ROOT / 'designs/r01.json').read_text(encoding='utf8'))
rows = [l.split() for l in (ROOT / d['motor']['file']).read_text().splitlines() if l.strip() and not l.startswith(';')]
prop = float(rows[0][4])
curve = [(0.0, 0.0)] + [(float(t), float(f)) for t, f in rows[1:]]
g = 9.81
out = {}


def put(key, value, working):
    out[key] = round(value, 6)
    print(f'{key:26} {value:10.6f}   {working}')


# Balance point
motor, xm = d['motor']['measured_mass'], d['motor']['cg_from_nose']
mp = sum(p['mass'] for p in d['parts'])
mx = sum(p['mass'] * p['cg_from_nose'] for p in d['parts'])
m0, m1 = mp + motor, mp + motor - prop
print(f'parts {mp * 1000:.3f} g, mass x position {mx * 1e6:.2f} g mm; motor {motor * 1000:.1f} g, {prop * 1000:.1f} g of it propellant')
put('cg_liftoff', (mx + motor * xm) / m0, f'm: (parts + motor) / {m0 * 1000:.3f} g')
put('cg_burnout', (mx + (motor - prop) * xm) / m1, f'm: the same with the propellant gone / {m1 * 1000:.3f} g')

# Centre of pressure (Barrowman)
f, D, R = d['fins'], d['body']['diameter'], d['body']['diameter'] / 2
cr, ct, s, sw = f['root_chord'], f['tip_chord'], f['span'], f['sweep']
lf = math.hypot(s, sw + ct / 2 - cr / 2)
cn = (1 + R / (s + R)) * 4 * f['count'] * (s / D) ** 2 / (1 + math.sqrt(1 + (2 * lf / (cr + ct)) ** 2))
xf = f['root_le_from_nose'] + sw / 3 * (cr + 2 * ct) / (cr + ct) + (cr + ct - cr * ct / (cr + ct)) / 6
xn = d['nose']['cp_factor'] * d['nose']['length']
xcp = (2 * xn + cn * xf) / (2 + cn)
put('cn_fins', cn, f'(no unit): mid-chord line {lf * 1000:.3f} mm')
put('x_fins', xf, 'm')
put('x_cp', xcp, f'm: (2 x {xn * 1000:.3f} mm + CN x fins) / (2 + CN)')
put('margin_liftoff', (xcp - out['cg_liftoff']) / D, 'calibres')
put('margin_burnout', (xcp - out['cg_burnout']) / D, 'calibres')

# Motor: area under the thrust curve, one trapezium per pair of points
J = [0.0]
for (t0, f0), (t1, f1) in zip(curve, curve[1:]):
    J.append(J[-1] + (f0 + f1) / 2 * (t1 - t0))
put('total_impulse', J[-1], 'N s: area under the thrust curve')

# Air at the launch site
rho = 101325 * (1 - 0.0065 * d['launch']['site_altitude'] / 288.15) ** 5.256 / (287.05 * (d['launch']['ground_temp_c'] + 273.15))
put('rho_ground', rho, 'kg/m^3: p / (287.05 T)')

# No-drag flight from the rocket equation, so no step-by-step integration of the motion:
# v(t) = c ln(m_lift / m(t)) - g (t - t_lift), with c = impulse / propellant mass
c, tb = J[-1] / prop, curve[-1][0]


def at(t):  # thrust and mass
    for (t0, f0), (t1, f1), j in zip(curve, curve[1:], J):
        if t <= t1:
            F = f0 + (f1 - f0) * (t - t0) / (t1 - t0)
            return F, m0 - (j + (f0 + F) / 2 * (t - t0)) / c


lo, hi = 0.0, curve[2][0]  # thrust first equals weight in here
for _ in range(60):
    mid = (lo + hi) / 2
    F, m = at(mid)
    lo, hi = (lo, mid) if F > m * g else (mid, hi)
t_lift, m_lift = lo, at(lo)[1]
speed = lambda t: c * math.log(m_lift / at(t)[1]) - g * (t - t_lift)
n = 20000  # Simpson's rule for the height at burnout
w = (tb - t_lift) / n
h = w / 3 * sum((1 if i in (0, n) else 4 if i % 2 else 2) * speed(min(t_lift + i * w, tb)) for i in range(n + 1))
vb = speed(tb)
put('burnout_velocity_no_drag', vb, f'm/s: lift-off at {t_lift:.4f} s, c = {c:.2f} m/s')
put('apogee_no_drag', h + vb ** 2 / (2 * g), f'm: {h:.2f} m at burnout + v^2 / 2g')

# Landing: parachute drag equals weight
chute = math.pi * d['recovery']['chute_diameter'] ** 2 / 4
put('descent_speed', math.sqrt(2 * m1 * g / (rho * d['recovery']['chute_cd'] * chute)), f'm/s: canopy area {chute:.5f} m^2')

note = 'Calculated by calculations/r01_check.py, separately from the simulator. Not worked by hand.'
(ROOT / 'fixtures').mkdir(exist_ok=True)
(ROOT / 'fixtures/r1_hand.json').write_text(json.dumps({'note': note, **out}, indent=2) + '\n', encoding='utf8')
