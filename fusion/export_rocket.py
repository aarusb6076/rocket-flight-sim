"""Export the open Fusion design into a design JSON (e.g. designs/r01.json) plus an STL.

Run inside Fusion: Utilities > Scripts and Add-Ins > Scripts > + > this file.

Model conventions:
  * The nose tip sits at the model origin.
  * TAIL_AXIS (below) names the model axis pointing from the nose tip to the tail.
  * Every part is one component. A component that only groups others (it has no
    bodies of its own) is opened up, and the components inside it are the parts.
  * Exactly one component is the motor: named "motor", or with the word "engine" in
    its name. It is left out of "parts" and gives motor.cg_from_nose.
  * User parameters are named after the JSON fields, "." becoming "_":
    nose_length, body_diameter, body_length, fins_count, fins_root_chord,
    fins_tip_chord, fins_span, fins_sweep, fins_root_le_from_nose.
    A length parameter must have a length unit (mm, cm, in...) in Fusion.

The script picks an existing design JSON, overwrites only the fields Fusion knows
(parameters found, parts, motor.cg_from_nose), keeps every other field as it was,
and writes the STL next to it (r01.json -> r01.stl). The STL is rewritten into the
rocket frame: metres, x from the nose tip towards the tail.
"""
import json
import math
import os
import re
import tempfile
import traceback

import adsk.core
import adsk.fusion

TAIL_AXIS = None  # set to '+X', '-X', '+Y', '-Y', '+Z' or '-Z' to match your model

AXES = {'+X': (0, 1), '-X': (0, -1), '+Y': (1, 1), '-Y': (1, -1), '+Z': (2, 1), '-Z': (2, -1)}
UNIT_SIZES_M = (0.001, 0.01, 0.0254, 0.3048, 1.0)  # mm, cm, in, ft, m: STL files carry no unit
# Text fields, motor data and weighed masses are typed in by hand.
NOT_FROM_FUSION = ('name', 'shape', 'file', 'cd_source', 'expected_impulse', 'measured_mass')
UNITLESS = ('cp_factor', 'count', 'cd', 'chute_cd', 'ground_temp_c')  # every other field is a length, except delay
TIP_TOLERANCE_M = 0.0001
MOTOR_NAME = re.compile(r'^motor$|\bengine\b', re.IGNORECASE)  # not "Motor retainer" or "18 mm motor mount"
VERTEX = re.compile(r'vertex\s+(\S+)\s+(\S+)\s+(\S+)')


def numeric_fields(node, path=()):
    """Paths of every number-or-null field, skipping text, the parts list and hand-typed values."""
    for key, value in node.items():
        if key in NOT_FROM_FUSION:
            continue
        if isinstance(value, dict):
            yield from numeric_fields(value, path + (key,))
        elif value is None or isinstance(value, (int, float)):
            yield path + (key,)


def leaf_parts(occurrences):
    """Every part, opening up components that hold other components but no bodies of their own."""
    for occ in occurrences:
        if occ.childOccurrences.count and not occ.bRepBodies.count:
            yield from leaf_parts(occ.childOccurrences)
        else:
            yield occ


def along_axis(point_cm, axis):
    """Distance from the nose tip (origin) along the tail axis, cm -> m."""
    k, s = axis
    return s * (point_cm.x, point_cm.y, point_cm.z)[k] / 100.0


def to_si(param, field, units):
    if field in UNITLESS:
        if param.unit == '':
            return param.value
        raise ValueError('%s must have no unit in Fusion, not "%s"' % (param.name, param.unit))
    if field == 'delay':
        if param.unit in ('', 's'):
            return param.value                  # Fusion stores times in seconds
        raise ValueError('%s must be in seconds, not "%s"' % (param.name, param.unit))
    if param.unit and units.isValidExpression('1 ' + param.unit, 'm'):
        return param.value / 100.0              # Fusion stores lengths in cm
    raise ValueError('%s needs a length unit such as mm, not "%s"' % (param.name, param.unit))


def to_rocket_frame(text, axis, model_extent_m):
    """Rewrite an ASCII STL so x = metres from the nose tip towards the tail.

    y and z are the other two model axes, ordered so this is a rotation, not a mirror.
    The STL unit is found by comparing its length with the model's length in metres.
    """
    k, s = axis
    coords = [float(m.group(k + 1)) for m in VERTEX.finditer(text)]
    ratio = model_extent_m / (max(coords) - min(coords))
    scale = min(UNIT_SIZES_M, key=lambda u: abs(math.log(ratio / u)))

    def fix(m):
        p = [float(v) for v in m.group(2).split()]
        q = (s * p[k], p[(k + 1) % 3], s * p[(k + 2) % 3])
        f = scale if m.group(1) == 'vertex' else 1.0   # normals are directions: no scaling
        return m.group(1) + ' ' + ' '.join('%.7g' % (f * c) for c in q)

    return re.sub(r'(vertex|facet normal)\s+(\S+\s+\S+\s+\S+)', fix, text)


def tidy(value):
    return float('%.9g' % value)  # drop floating-point noise from cm -> m


def export(app, ui):
    if TAIL_AXIS not in AXES:
        raise ValueError('Set TAIL_AXIS at the top of export_rocket.py to the axis '
                         'that points from the nose tip to the tail, e.g. "-Y".')
    axis = AXES[TAIL_AXIS]
    design = adsk.fusion.Design.cast(app.activeProduct)
    if not design:
        raise ValueError('No active Fusion design.')

    dialog = ui.createFileDialog()
    dialog.title = 'Design JSON to update (e.g. designs/r01.json)'
    dialog.filter = 'JSON (*.json)'
    if dialog.showOpen() != adsk.core.DialogResults.DialogOK:
        return None
    json_path = dialog.filename
    with open(json_path) as f:
        rocket = json.load(f)

    lines = ['Wrote to %s (SI units):' % os.path.basename(json_path)]
    missing = []

    # User parameters named after the JSON fields.
    for path in numeric_fields(rocket):
        name = '_'.join(path)
        param = design.userParameters.itemByName(name)
        if param is None:
            if name != 'motor_cg_from_nose':  # measured from the motor component below
                missing.append(name)
            continue
        value = to_si(param, path[-1], design.unitsManager)
        value = int(round(value)) if path[-1] == 'count' else tidy(value)
        node = rocket
        for key in path[:-1]:
            node = node[key]
        node[path[-1]] = value
        lines.append('  %s = %s' % ('.'.join(path), value))

    # Mass and centre of mass of every part, and of the motor.
    root = design.rootComponent
    measured = {p['name']: p.get('measured_mass') for p in rocket.get('parts', [])}
    parts, total_mass, total_moment = [], 0.0, 0.0
    used = set()
    occurrences = list(leaf_parts(root.occurrences))
    motors = [occ.name for occ in occurrences if MOTOR_NAME.search(occ.component.name)]
    if len(motors) != 1:
        raise ValueError('The model must have exactly one motor: a component named "motor", or with "engine" in '
                         'its name. Found: %s. Nothing was written.' % (', '.join(motors) or 'none'))
    for occ in occurrences:
        props = occ.getPhysicalProperties(adsk.fusion.CalculationAccuracy.HighCalculationAccuracy)
        mass, x = tidy(props.mass), tidy(along_axis(props.centerOfMass, axis))
        total_mass += mass
        total_moment += mass * x
        if occ.name in motors:
            rocket['motor']['cg_from_nose'] = x
            lines.append('  motor.cg_from_nose = %s m   (component %s, %s kg, not a part)' % (x, occ.name, mass))
            continue
        # Fusion names the first copy of component "nose" "nose:1"; a weighed mass may be under either name.
        key = occ.name if occ.name in measured else occ.component.name
        used.add(key)
        parts.append({'name': occ.name, 'mass': mass, 'cg_from_nose': x,
                      'measured_mass': measured.get(key)})
        lines.append('  part %s: mass = %s kg, cg_from_nose = %s m' % (occ.name, mass, x))
    rocket['parts'] = parts
    lost = [n for n, m in measured.items() if m is not None and n not in used]
    if lost:
        raise ValueError('measured_mass is filled in for %s, but the model has no such component. '
                         'Rename the part in the JSON to match. Nothing was written.' % ', '.join(lost))

    # STL, rewritten into the rocket frame. Nothing is overwritten until the nose tip has been checked.
    stl_path = os.path.splitext(json_path)[0] + '.stl'
    raw_path = os.path.join(tempfile.mkdtemp(), 'rocket.stl')
    options = design.exportManager.createSTLExportOptions(root, raw_path)
    options.isBinaryFormat = False
    options.meshRefinement = adsk.fusion.MeshRefinementSettings.MeshRefinementMedium
    design.exportManager.execute(options)
    boxes = [o.boundingBox for o in root.occurrences] + [b.boundingBox for b in root.bRepBodies]
    lo = min(along_axis(b.minPoint, axis) * axis[1] for b in boxes)  # undo the sign: raw extent
    hi = max(along_axis(b.maxPoint, axis) * axis[1] for b in boxes)
    with open(raw_path) as f:
        text = to_rocket_frame(f.read(), axis, hi - lo)
    tip = min(float(m.group(1)) for m in VERTEX.finditer(text))
    if abs(tip) > TIP_TOLERANCE_M:
        raise ValueError('The nose tip is at %.2f mm along %s, not at the model origin, so every position '
                         'would be shifted. Move the model (or fix TAIL_AXIS). Nothing was written.'
                         % (tip * 1000, TAIL_AXIS))
    with open(json_path, 'w') as f:
        json.dump(rocket, f, indent=2)
        f.write('\n')
    with open(stl_path, 'w') as f:
        f.write(text)
    lines.append('Wrote %s (metres, x from the nose tip)' % os.path.basename(stl_path))

    lines.append('')
    if total_mass > 0:
        lines.append('Check against the root component Properties panel (every part and the motor):')
        lines.append('  mass = %s kg, centre of gravity = %s m from the nose tip'
                     % (tidy(total_mass), tidy(total_moment / total_mass)))
    if root.bRepBodies.count:
        lines.append('WARNING: %d bodies sit in the root component, outside any '
                     'component, and are not in parts.' % root.bRepBodies.count)
    if missing:
        lines.append('No user parameter for (left unchanged): ' + ', '.join(missing))
    return '\n'.join(lines)


def run(context):
    app = adsk.core.Application.get()
    ui = app.userInterface
    try:
        report = export(app, ui)
        if report:
            for line in report.splitlines():
                getattr(app, 'log', print)(line)
            ui.messageBox(report)
    except Exception:
        ui.messageBox('Export failed:\n' + traceback.format_exc())
