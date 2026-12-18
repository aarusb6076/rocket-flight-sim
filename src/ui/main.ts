import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import type { Design } from '../physics/types.ts';
import { loadedMotorMass } from '../physics/cg.ts';
import { impulse, parseEng } from '../physics/motor.ts';
import { checkPublished, rocketLength, type Outcome, type Prediction, type Published } from '../predict.ts';
import { clearRocket, showRocket, type Marker } from './viewer.ts';

// The page layer is the only place that converts metres to millimetres.
const mm = (x: number) => `${(x * 1000).toFixed(1)} mm`;
const COLORS = ['#1f6feb', '#d1661b'];
const BARROWMAN =
  'Barrowman assumptions: angle of attack near zero; steady, subsonic, attached flow; rigid, ' +
  'axially symmetric rocket; sharp nose tip; thin flat-plate fins. The nose, the fins ' +
  'and the boat-tail (if the design file has one) carry lift here: body tube and shoulders add nothing.';

const designs = Object.entries(import.meta.glob<Design>('/designs/*.json', { eager: true, import: 'default' }));
const stls = import.meta.glob<string>('/designs/*.stl', { eager: true, query: '?url', import: 'default' });
const motors = import.meta.glob<string>('/motors/*.eng', { eager: true, query: '?raw', import: 'default' });

/** True when the design or motor file no longer holds what the prediction was computed from. */
function changedSince(p: Prediction, d: Design): boolean {
  try {
    const now = [d, parseEng(motors[`/${d.motor.file}`])];
    return JSON.stringify(now) !== JSON.stringify([p.design, p.motor]);
  } catch {
    return true; // the motor file is gone or no longer readable
  }
}

// The table, graphs and markers show only the published predictions (npm run predict), never a live run.
const published = import.meta.glob<Published>('/predictions.json', { eager: true, import: 'default' })[
  '/predictions.json'
];
const outcomes: Outcome[] = designs.map(([, d]) => {
  const p = published?.predictions.find((q) => q.name === d.name);
  if (p) return checkPublished(p);
  return {
    name: d.name,
    error: `no published prediction${published ? ' in predictions.json' : 's yet'}: run npm run predict`,
  };
});
document.querySelector('#published')!.textContent = published
  ? `Published predictions from ${published.date}, git commit ${published.commit}.`
  : 'No predictions published yet.';

type Row = [label: string, value: (p: Prediction) => string, sub?: (p: Prediction) => string];
const ejection = (p: Prediction) => {
  const gap = p.ejectionTime - p.apogeeTime;
  return `${Math.abs(gap).toFixed(2)} s ${gap < 0 ? 'before' : 'after'} apogee`;
};
const ROWS: (Row | string)[] = [
  [
    'Motor',
    (p) => `${p.motor.name}, ${p.motor.delays.length ? `${p.design.motor.delay} s delay` : 'no delay'}`,
    (p) => `${impulse(p.motor).toFixed(2)} N s, ${(loadedMotorMass(p.design, p.motor) * 1000).toFixed(1)} g loaded${p.design.motor.measured_mass ? ' (set in the design file)' : ''}, from ${p.design.motor.file}`,
  ],
  ['Centre of gravity, lift-off', (p) => mm(p.x_cg_liftoff)],
  ['Centre of gravity, burnout', (p) => mm(p.x_cg_burnout)],
  ['Centre of pressure', (p) => mm(p.x_cp)],
  ['Stability margin, lift-off', (p) => `${p.marginLiftoff.toFixed(2)} cal`],
  ['Stability margin, burnout', (p) => `${p.marginBurnout.toFixed(2)} cal`],
  BARROWMAN,
  ['Rod exit velocity', (p) => `${p.rodExitVelocity.toFixed(1)} m/s`],
  ['Maximum velocity', (p) => `${p.maxVelocity.toFixed(1)} m/s`],
  ['Burnout', (p) => `${p.burnoutVelocity.toFixed(1)} m/s at ${p.burnoutTime.toFixed(2)} s`],
  [
    'Apogee',
    (p) => `${p.apogee.toFixed(1)} m at ${p.apogeeTime.toFixed(2)} s`,
    (p) => `Cd ${p.cd}, constant; source: ${p.cd_source}`,
  ],
  [
    'Ejection charge',
    ejection,
    (p) => `at ${p.ejectionTime.toFixed(2)} s, moving ${p.ejectionVelocity > 0 ? 'up' : 'down'} at ${Math.abs(p.ejectionVelocity).toFixed(1)} m/s`,
  ],
  ['Landing speed', (p) => `${p.landingSpeed.toFixed(1)} m/s`],
];

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.textContent = text;
  e.className = className;
  return e;
}

function renderTable(list: Outcome[]) {
  const head = el('tr');
  head.append(el('th'), ...list.map((o) => el('th', o.name)));
  const rows = [head];
  for (const o of list) {
    const design = designs[outcomes.indexOf(o)][1];
    let warning = '';
    if ('error' in o) warning = `${o.name} has no results: ${o.error}`;
    else if (changedSince(o, design)) {
      warning = `${o.name}: its design or motor file has changed since this prediction was published. These are the published numbers.`;
    }
    if (!warning) continue;
    const tr = el('tr');
    const td = el('td', warning, 'error');
    td.colSpan = list.length + 1;
    tr.append(td);
    rows.push(tr);
  }
  for (const row of ROWS) {
    const tr = el('tr');
    if (typeof row === 'string') {
      const td = el('td', row, 'note');
      td.colSpan = list.length;
      tr.append(el('td'), td);
    } else {
      const [label, value, sub] = row;
      tr.append(el('th', label));
      for (const o of list) {
        const td = el('td', 'error' in o ? '-' : value(o));
        if (sub && !('error' in o)) td.append(el('span', sub(o), 'sub'));
        tr.append(td);
      }
    }
    rows.push(tr);
  }
  document.querySelector('#results')!.replaceChildren(...rows);
}

function renderGraphs(list: Prediction[]) {
  const graphs = [
    ['altitude', 'h', 'Altitude (m)'],
    ['velocity', 'v', 'Velocity (m/s)'],
  ] as const;
  for (const [id, key, label] of graphs) {
    const box = document.getElementById(id)!;
    box.replaceChildren();
    if (list.length === 0) continue;
    const opts: uPlot.Options = {
      title: `${label} against time`,
      width: box.clientWidth,
      height: 280,
      scales: { x: { time: false } },
      axes: [{ label: 'Time (s)' }, { label }],
      series: [{ label: 'Time (s)' }, ...list.map((p, i) => ({ label: p.name, stroke: COLORS[i], width: 2 }))],
    };
    new uPlot(opts, uPlot.join(list.map((p) => [p.series.t, p.series[key]])), box);
  }
}

/** The picked rocket's STL, with its CG (lift-off) and CP markers from the published prediction. */
async function renderViewer(i: number) {
  const [path] = designs[i];
  const o = outcomes[i];
  const box = document.querySelector<HTMLElement>('#viewer')!;
  const legend = document.querySelector('#legend')!;
  const stl = stls[path.replace(/\.json$/, '.stl')];
  if (!stl) {
    clearRocket(box);
    legend.replaceChildren(el('span', `No STL for ${o.name} yet: run fusion/export_rocket.py to write it.`, 'note'));
    return;
  }
  const notes: HTMLElement[] = [];
  const markers: Marker[] = [];
  if ('error' in o) notes.push(el('span', `No markers: ${o.error}`, 'error'));
  else {
    markers.push({ x: o.x_cg_liftoff, color: COLORS[0] }, { x: o.x_cp, color: COLORS[1] });
    notes.push(
      el('span', `\u25CF Centre of gravity, lift-off: ${mm(o.x_cg_liftoff)}`, 'cg'),
      el('span', `\u25CF Centre of pressure: ${mm(o.x_cp)}`, 'cp'),
    );
  }
  legend.replaceChildren(...notes);
  try {
    const span = await showRocket(box, stl, markers);
    if (!span || 'error' in o) return;
    // 10%: swept fins or the motor may stick out past the tail. A unit or origin mistake is far larger.
    const length = rocketLength(o.design);
    if (Math.abs(span.min) > 0.1 * length || Math.abs(span.max - length) > 0.1 * length) {
      const text = `The STL runs from ${mm(span.min)} to ${mm(span.max)} but the design from 0 to ${mm(length)}: the markers are not where they seem.`;
      legend.append(el('span', text, 'error'));
    }
  } catch (e) {
    if (pick.value !== String(i)) return; // another rocket is on screen by now
    clearRocket(box);
    legend.replaceChildren(el('span', `Could not show the STL: ${(e as Error).message}`, 'error'));
  }
}

const pick = document.querySelector<HTMLSelectElement>('#pick')!;
const other = document.querySelector<HTMLSelectElement>('#other')!;
outcomes.forEach((o, i) => {
  pick.append(new Option(o.name, String(i)));
  other.append(new Option(o.name, String(i)));
});

function update() {
  const chosen = [pick.value, other.value].filter((v, i) => v && (i === 0 || v !== pick.value));
  const list = chosen.map((v) => outcomes[Number(v)]);
  renderTable(list);
  renderGraphs(list.filter((o): o is Prediction => !('error' in o)));
}

pick.addEventListener('change', () => {
  update();
  void renderViewer(Number(pick.value));
});
other.addEventListener('change', update);
addEventListener('resize', update);
update();
void renderViewer(Number(pick.value));
