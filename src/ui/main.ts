import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import type { Design } from '../physics/types.ts';
import { barrowman } from '../physics/barrowman.ts';
import { cg } from '../physics/cg.ts';
import { parseEng } from '../physics/motor.ts';
import type { Outcome, Prediction, Published } from '../predict.ts';
import { clearRocket, showRocket } from './viewer.ts';

// The page layer is the only place that converts metres to millimetres.
const mm = (x: number) => `${(x * 1000).toFixed(1)} mm`;
const COLORS = ['#1f6feb', '#d1661b'];
const BARROWMAN =
  'Barrowman assumptions: angle of attack near zero; steady, subsonic, attached flow; rigid, ' +
  'axially symmetric rocket; sharp nose tip; thin flat-plate fins. Only the nose and fins carry ' +
  'lift here: body tube, shoulders and boat-tail add nothing to the centre of pressure.';

const designs = Object.entries(import.meta.glob<Design>('/designs/*.json', { eager: true, import: 'default' }));
const stls = import.meta.glob<string>('/designs/*.stl', { eager: true, query: '?url', import: 'default' });
const motors = import.meta.glob<string>('/motors/*.eng', { eager: true, query: '?raw', import: 'default' });

function motorOf(d: Design) {
  const text = motors[`/${d.motor.file}`];
  if (text === undefined) throw new Error(`missing input: motor.file "${d.motor.file}" not found`);
  return parseEng(text);
}

// The table and graphs show only the published predictions (npm run predict), never a live run.
const published = import.meta.glob<Published>('/predictions.json', { eager: true, import: 'default' })[
  '/predictions.json'
];
const outcomes: Outcome[] = designs.map(
  ([, d]) =>
    published?.predictions.find((p) => p.name === d.name) ?? {
      name: d.name,
      error: `no published prediction${published ? ' in predictions.json' : 's yet'}: run npm run predict`,
    },
);
document.querySelector('#published')!.textContent = published
  ? `Published predictions from ${published.date}, git commit ${published.commit}.`
  : 'No predictions published yet.';

type Row = [label: string, value: (p: Prediction) => string, sub?: (p: Prediction) => string];
const ROWS: (Row | string)[] = [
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
    (p) => `Cd ${p.cd}, constant; source: ${p.cd_source || 'not recorded'}`,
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
    if (!('error' in o)) continue;
    const tr = el('tr');
    const td = el('td', `${o.name} cannot be computed yet: ${o.error}`, 'error');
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

/** The picked rocket's STL, with its CG (lift-off) and CP markers computed by the physics functions. */
function renderViewer(name: string) {
  const [path, design] = designs.find(([, d]) => d.name === name)!;
  const box = document.querySelector<HTMLElement>('#viewer')!;
  const legend = document.querySelector('#legend')!;
  const stl = stls[path.replace(/\.json$/, '.stl')];
  if (!stl) {
    clearRocket(box);
    legend.replaceChildren(el('span', `No STL for ${name} yet: run fusion/export_rocket.py to write it.`, 'note'));
    return;
  }
  try {
    const x_cg = cg(design, motorOf(design), 0).x_cg;
    const x_cp = barrowman(design).x_cp;
    showRocket(box, stl, [
      { x: x_cg, color: COLORS[0] },
      { x: x_cp, color: COLORS[1] },
    ]);
    legend.replaceChildren(
      el('span', `\u25CF Centre of gravity, lift-off: ${mm(x_cg)}`, 'cg'),
      el('span', `\u25CF Centre of pressure: ${mm(x_cp)}`, 'cp'),
    );
  } catch (e) {
    showRocket(box, stl, []);
    legend.replaceChildren(el('span', `No markers yet: ${(e as Error).message}`, 'error'));
  }
}

const pick = document.querySelector<HTMLSelectElement>('#pick')!;
const other = document.querySelector<HTMLSelectElement>('#other')!;
for (const o of outcomes) {
  pick.append(new Option(o.name, o.name));
  other.append(new Option(o.name, o.name));
}

function update() {
  const chosen = [pick.value, other.value].filter((name, i) => name && (i === 0 || name !== pick.value));
  const list = chosen.map((name) => outcomes.find((o) => o.name === name)!);
  renderTable(list);
  renderGraphs(list.filter((o): o is Prediction => !('error' in o)));
}

pick.addEventListener('change', () => {
  update();
  renderViewer(pick.value);
});
other.addEventListener('change', update);
addEventListener('resize', update);
update();
renderViewer(pick.value);
