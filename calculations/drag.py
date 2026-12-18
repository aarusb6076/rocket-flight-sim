"""Estimates drag.cd for every rocket in designs/ and writes it there. Run: python calculations/drag.py

Method: the subsonic drag build-up in section 3.4 of S. Niskanen, "OpenRocket technical documentation" (v13.05).
Real drag changes with speed and the simulator takes one number, so each rocket is flown here with the changing
drag, and the Cd written is the constant that reaches the same height.
"""
import json, math
from pathlib import Path

ROOT = Path(__file__).parent.parent
# Same on all ten rockets, from the v3 CAD parameters; the simulator's design files have no field for them.
FIN_THICKNESS, LUG_OD, LUG_ID, LUG_LENGTH = 0.0016, 0.0056, 0.0040, 0.030
ROUGHNESS = 60e-6  # regular paint. Assumes the printed layer lines are sanded and painted.
NU = 1.5e-5  # kinematic viscosity of air, m^2/s
SOURCE = ('Estimate, not a measurement: calculations/drag.py, OpenRocket technical documentation section 3.4, '
          '60 micrometre painted surface')


def read_motor(path):
    rows = [l.split() for l in path.read_text().splitlines() if l.strip() and not l.startswith(';')]
    return float(rows[0][4]), [(0.0, 0.0)] + [(float(t), float(f)) for t, f in rows[1:]]


def nose_radius(shape, u, length, R):
    if shape == 'cone':
        return R * u
    if shape == 'ellipse':
        return R * math.sqrt(1 - (1 - u) ** 2)
    assert shape == 'ogive', shape
    rho = (R * R + length * length) / (2 * R)
    return math.sqrt(rho ** 2 - (length * (1 - u)) ** 2) + R - rho


def drag_model(d):
    """Returns cd(v, burning) for one design."""
    nose, body, fins, tail = d['nose'], d['body'], d['fins'], d.get('boat_tail')
    R = body['diameter'] / 2
    area, length = math.pi * R * R, nose['length'] + body['length']
    n = 2000
    r = [nose_radius(nose['shape'], i / n, nose['length'], R) for i in range(n + 1)]
    wet_body = sum(math.pi * (a + b) * math.hypot(nose['length'] / n, b - a) for a, b in zip(r, r[1:]))
    r_base = tail['aft_diameter'] / 2 if tail else R
    tail_len = tail['length'] if tail else 0
    if tail:
        assert tail_len / (2 * (R - r_base)) > 3  # gentle enough to have no pressure drag of its own
    wet_body += 2 * math.pi * R * (body['length'] - tail_len) + math.pi * (R + r_base) * math.hypot(tail_len, R - r_base)
    cr, ct, s, N = fins['root_chord'], fins['tip_chord'], fins['span'], fins['count']
    wet_fins = N * (cr + ct) * s  # both sides
    mac = 2 / 3 * (cr + ct - cr * ct / (cr + ct))
    cos_sweep = math.cos(math.atan2(fins['sweep'], s))
    joint = math.sin(math.atan2(R, nose['length'])) if nose['shape'] == 'cone' else 0
    assert LUG_LENGTH > LUG_OD  # so the lug counts as a solid cylinder (eq. 3.95, 3.96)

    def cd(v, burning):
        v = max(v, 1.0)
        M, Re = v / 340, v * length / NU
        if Re < 1e4:
            cf = 1.48e-2
        elif Re < 51 * (ROUGHNESS / length) ** -1.039:
            cf = 1 / (1.50 * math.log(Re) - 5.6) ** 2
        else:
            cf = 0.032 * (ROUGHNESS / length) ** 0.2
        cf *= 1 - 0.1 * M * M
        friction = cf * ((1 + body['diameter'] / (2 * length)) * wet_body + (1 + 2 * FIN_THICKNESS / mac) * wet_fins) / area
        base = 0.12 + 0.13 * M * M
        base_area = math.pi * r_base ** 2 - (math.pi * 0.009 ** 2 if burning else 0)  # the exhaust fills the motor's area
        leading = ((1 - M * M) ** -0.417 - 1) * cos_sweep ** 2
        fin_edges = (leading + base / 2) * N * FIN_THICKNESS * s / area
        lug = 0.85 * (1 + M ** 2 / 4 + M ** 4 / 40) * math.pi * (LUG_OD / 2) ** 2 / area
        return friction + 0.8 * joint ** 2 + base * base_area / area + fin_edges + lug

    return cd


def apogee(d, prop, curve, cd, dt=0.005):
    area = math.pi * d['body']['diameter'] ** 2 / 4
    m0 = d['motor']['measured_mass'] + sum(p['mass'] for p in d['parts'])
    total = sum((f0 + f1) / 2 * (t1 - t0) for (t0, f0), (t1, f1) in zip(curve, curve[1:]))
    T0, site = d['launch']['ground_temp_c'] + 273.15, d['launch']['site_altitude']

    def motor(t):  # thrust, and impulse so far
        J = 0.0
        for (t0, f0), (t1, f1) in zip(curve, curve[1:]):
            if t < t1:
                f = f0 + (f1 - f0) * (t - t0) / (t1 - t0)
                return f, J + (f0 + f) / 2 * (t - t0)
            J += (f0 + f1) / 2 * (t1 - t0)
        return 0.0, J

    def acc(t, h, v):
        F, J = motor(t)
        rho = 101325 * (1 - 0.0065 * (site + h) / 288.15) ** 5.256 / (287.05 * (T0 - 0.0065 * h))
        return (F - 0.5 * rho * v * v * cd(v, t < curve[-1][0]) * area) / (m0 - prop * J / total) - 9.81

    t = h = v = 0.0
    while v > 0 or t < 0.5:
        if h == 0 and acc(t, 0, 0) < 0:
            t += dt
            continue
        a1 = acc(t, h, v)
        v2 = v + a1 * dt / 2; a2 = acc(t + dt / 2, h + v * dt / 2, v2)
        v3 = v + a2 * dt / 2; a3 = acc(t + dt / 2, h + v2 * dt / 2, v3)
        v4 = v + a3 * dt; a4 = acc(t + dt, h + v3 * dt, v4)
        h += dt * (v + 2 * v2 + 2 * v3 + v4) / 6
        v += dt * (a1 + 2 * a2 + 2 * a3 + a4) / 6
        t += dt
    return h


if __name__ == '__main__':
    print('       Cd    height m   Cd at 30, 60, 90 m/s (coasting)')
    for path in sorted((ROOT / 'designs').glob('r*.json')):
        d = json.loads(path.read_text(encoding='utf8'))
        prop, curve = read_motor(ROOT / d['motor']['file'])
        model = drag_model(d)
        goal = apogee(d, prop, curve, model)
        lo, hi = 0.2, 2.0
        while hi - lo > 1e-5:
            mid = (lo + hi) / 2
            lo, hi = (mid, hi) if apogee(d, prop, curve, lambda v, b: mid) > goal else (lo, mid)
        d['drag'] = {'cd': round(lo, 3), 'cd_source': SOURCE}
        path.write_text(json.dumps(d, indent=2) + '\n', encoding='utf8')
        print(f"{d['name']}  {lo:.3f}  {goal:7.1f}    " + ', '.join(f'{model(v, False):.3f}' for v in (30, 60, 90)))
