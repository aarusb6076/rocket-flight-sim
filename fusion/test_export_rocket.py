"""Checks the parts of export_rocket.py that run without Fusion: python fusion/test_export_rocket.py"""
import json
import os
import sys
import types

for name in ('adsk', 'adsk.core', 'adsk.fusion'):  # stand-ins so the script imports outside Fusion
    sys.modules[name] = types.ModuleType(name)
sys.path.insert(0, os.path.dirname(__file__))
import export_rocket as ex  # noqa: E402

with open(os.path.join(os.path.dirname(__file__), '..', 'designs', 'r01.json')) as f:
    names = ['_'.join(p) for p in ex.numeric_fields(json.load(f))]
assert 'fins_root_chord' in names and 'fins_count' in names and 'launch_ground_temp_c' in names, names
assert not any(n.startswith(('parts', 'nose_shape', 'motor_file', 'drag_cd_source', 'motor_expected', 'motor_measured')) for n in names), names

# A model 300 mm long along -Y, exported in mm: tip at y=0, tail at y=-300.
stl = ('solid t\nfacet normal 0 -1 0\nouter loop\nvertex 0 0 0\nvertex 10 -300 0\n'
       'vertex 0 -300 5\nendloop\nendfacet\nendsolid t\n')
out = ex.to_rocket_frame(stl, ex.AXES['-Y'], 0.300)
verts = [[float(v) for v in m.groups()] for m in ex.VERTEX.finditer(out)]
assert verts == [[0, 0, 0], [0.3, 0, -0.01], [0.3, 0.005, 0]], verts  # x = 0.3 m at the tail
assert 'facet normal 1 0 -0' in out, out  # the -Y normal now points along +x (towards the tail)

# Units: a length needs a length unit, a count must not have one.
units = types.SimpleNamespace(isValidExpression=lambda e, u: e.split()[1] in ('mm', 'cm', 'm', 'in'))


def param(unit, value):
    return types.SimpleNamespace(name='p', unit=unit, value=value)


def fails(*args):
    try:
        ex.to_si(*args)
    except ValueError:
        return True
    return False


assert abs(ex.to_si(param('mm', 4.5), 'span', units) - 0.045) < 1e-12  # Fusion holds 45 mm as 4.5 cm
assert ex.to_si(param('', 3), 'count', units) == 3
assert ex.to_si(param('s', 5), 'delay', units) == 5
assert fails(param('', 45), 'span', units)  # 45 typed with no unit must not become 45 m
assert fails(param('mm', 3), 'count', units)


# Parts: a group with no bodies of its own is opened up, so a motor inside it is found.
class Occurrences(list):
    @property
    def count(self):
        return len(self)


def occ(name, bodies=1, children=()):
    return types.SimpleNamespace(name=name, bRepBodies=types.SimpleNamespace(count=bodies),
                                 childOccurrences=Occurrences(children))


model = Occurrences([occ('Nose'), occ('Motor retainer cap'), occ('Fin can, 18 mm motor mount'),
                     occ('Bought parts', 0, [occ('Estes C6-5 engine 18 x 70'), occ('Parachute')])])
names = [o.name for o in ex.leaf_parts(model)]
assert names == ['Nose', 'Motor retainer cap', 'Fin can, 18 mm motor mount', 'Estes C6-5 engine 18 x 70', 'Parachute'], names
assert [n for n in names + ['motor'] if ex.MOTOR_NAME.search(n)] == ['Estes C6-5 engine 18 x 70', 'motor']
print('export_rocket checks passed')
