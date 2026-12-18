import { chrome, loadData, fmt, COL, svg, text, scale, clear, hBars, profileChart, verdictBadge, SYSTEMS, defaults, evaluate } from './common.js';
import { PARAMS, demandCurve } from './model.js';

chrome('calc');
const data = await loadData();
const $ = (id) => document.getElementById(id);

const q = new URLSearchParams(location.search);
const state = {
  c: data.byId[q.get('c')] ? q.get('c') : 'shimla',
  s: SYSTEMS[q.get('s')] ? q.get('s') : 'mdg',
  p: defaults(),
};
state.p = defaults(data.byId[state.c]);
for (const k of Object.keys(PARAMS)) if (q.has(k) && isFinite(+q.get(k))) state.p[k] = +q.get(k);

function buildControls() {
  $('c').innerHTML = data.corridors.map((c) => `<option value="${c.id}">${c.name}</option>`).join('');
  $('s').innerHTML = Object.values(SYSTEMS).map((s) => `<option value="${s.id}">${s.name}</option>`).join('');
  const host = $('params');
  host.innerHTML = '';
  for (const [k, [def, lo, hi, step, unit, , label, kind, note]] of Object.entries(PARAMS)) {
    const d = document.createElement('div');
    d.className = 'ctl';
    d.innerHTML = `<label for="p-${k}">${label} <span class="v" id="pv-${k}"></span></label>`
      + `<input type="range" id="p-${k}" min="${lo}" max="${hi}" step="${step}">`
      + `<div class="src"><span class="kind ${kind}">${kind}</span> ${note}</div>`;
    host.appendChild(d);
    $('p-' + k).oninput = () => { state.p[k] = +$('p-' + k).value; render(); };
  }
  $('c').onchange = () => { state.c = $('c').value; state.p = defaults(data.byId[state.c]); render(); };
  $('s').onchange = () => { state.s = $('s').value; render(); };
  $('reset').onclick = () => { state.p = defaults(data.byId[state.c]); render(); };
}

function syncUI() {
  $('c').value = state.c;
  $('s').value = state.s;
  for (const [k, [, , , , unit]] of Object.entries(PARAMS)) {
    $('p-' + k).value = state.p[k];
    const val = state.p[k];
    const disp = unit === 'share' ? fmt.pct(val, 0) : `${fmt.n(val, val % 1 ? 2 : 0)} ${unit}`;
    $('pv-' + k).textContent = disp;
  }
  const base = defaults(data.byId[state.c]);
  const u = new URLSearchParams({ c: state.c, s: state.s });
  for (const [k, v] of Object.entries(state.p)) if (v !== base[k]) u.set(k, v);
  history.replaceState(null, '', '?' + u.toString());
}

function render() {
  syncUI();
  const c = data.byId[state.c], sys = SYSTEMS[state.s], r = evaluate(c, sys, state.p);
  const [cls, word] = verdictBadge(r.verdict);
  $('title').textContent = c.name;
  $('lede').textContent = `${c.source_note} (${c.dem_source}; ERA5 95th-pct gust ${c.wind.gust_p95_kmh} km/h).`;

  const kpis = [
    [fmt.rs(r.breakevenFare), 'break-even fare incl. GST', r.breakevenFare <= c.fare_rs ? 'good' : 'bad'],
    [fmt.rs(r.costPerPax), 'full cost / passenger', ''],
    [fmt.min(r.savedMin), 'door-to-door saved vs road', r.savedMin > 10 ? 'good' : 'warn'],
    [fmt.n(r.paxDay, 0), `pax/day (${fmt.n(r.pphpd, 0)} pphpd cap)`, ''],
    [`₹${fmt.n(r.capexCr, 0)} cr`, r.roadCapexCr ? `vs ₹${fmt.n(r.roadCapexCr, 0)} cr road widen` : 'no motor road comparator', ''],
    [`₹${fmt.n(r.npvCr, 0)} cr`, `30-yr NPV${r.irr != null ? ` · IRR ${(r.irr * 100).toFixed(1)}%` : ''}`, r.npvCr >= 0 ? 'good' : 'bad'],
    [`${fmt.n(r.avgPowerKw, 0)} kW`, `mean traction + friction power`, ''],
  ];
  $('kpis').innerHTML = kpis.map(([b, s, cl]) => `<div class="kpi ${cl}"><b>${b}</b><span>${s}</span></div>`).join('')
    + `<div class="kpi"><b><span class="chip ${cls}">${word}</span></b><span>at ${fmt.rs(c.fare_rs)}</span></div>`;

  profileChart(clear($('dem-chart')), c, { W: 540, H: 200 });

  const capHost = clear($('capex-chart'));
  const capRows = [['Ropeway CapEx', r.capexCr, COL.teal, 'Stations + towers + rope + cabins']];
  if (r.roadCapexCr) capRows.push(['Road widening CapEx', r.roadCapexCr, COL.terra, `${c.road.km} km × ₹${state.p.road_capex_km_cr} cr/km`]);
  hBars(capHost, capRows, { W: 540, left: 155, unit: (v) => `₹${fmt.n(v, 0)} cr` });

  // Demand curve SVG
  const dHost = clear($('demand-chart'));
  const dc = demandCurve(c, sys, state.p);
  const W = 540, H = 200, L = 58, R = 16, T = 16, B = 28;
  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart' }, dHost);
  if (dc.length >= 2) {
    const xMax = Math.max(...dc.map((d) => d.demand));
    const yMax = Math.max(c.fare_rs * 1.4, ...dc.map((d) => d.breakevenFare)) * 1.05;
    const xS = scale(0, xMax, L, W - R);
    const yS = scale(0, yMax, H - B, T);
    svg('line', { x1: L, y1: yS(c.fare_rs), x2: W - R, y2: yS(c.fare_rs), stroke: COL.ochre, 'stroke-dasharray': '4 3', 'stroke-width': 1.5 }, s);
    text(s, W - R - 4, yS(c.fare_rs) - 5, `Target fare ${fmt.rs(c.fare_rs)}`, { 'text-anchor': 'end', fill: COL.ochre, class: 'lbl' });
    svg('polyline', { points: dc.map((d) => `${xS(d.demand)},${yS(d.breakevenFare)}`).join(' '), fill: 'none', stroke: COL.teal, 'stroke-width': 2.5 }, s);
    for (const d of dc) {
      svg('circle', { cx: xS(d.demand), cy: yS(d.breakevenFare), r: 3.5, fill: COL.teal }, s);
      text(s, xS(d.demand), H - 8, `${Math.round(d.demand / 1000)}k`, { 'text-anchor': 'middle', class: 'lbl' });
    }
    text(s, L, T, fmt.rs(yMax), { class: 'lbl' });
  }
}

buildControls();
render();
