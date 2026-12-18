import { renderChrome, fmt, COL, svg, text, scale, hBars, clear, hover } from './kit.js';
import { SYSTEMS, defaults, evaluate } from './model.js';

export const REPO = 'https://github.com/sanh2o/ropeway-corridors-india';

export async function loadData() {
  const r = await fetch('data/corridors.json');
  const d = await r.json();
  d.byId = Object.fromEntries(d.corridors.map((c) => [c.id, c]));
  return d;
}

export function chrome(active) {
  renderChrome({
    brandMain: 'Ropeway Corridors',
    brandSub: '· India',
    repo: REPO,
    tabs: [
      ['index', 'index.html', 'Corridors'],
      ['calc', 'calculator.html', 'Calculator'],
      ['methods', 'methods.html', 'Methods &amp; sources'],
    ],
    active,
    footerHtml: `Independent engineering study under <a href="https://sanh2o.github.io/">sanh2o / TeraIndia</a>.
      DEM profiles from Copernicus GLO-30/90, road distances from OSRM/OSM (ODbL), wind climate from ERA5 (Open-Meteo, CC BY 4.0).
      Computed in your browser from <a href="${REPO}/blob/main/web/js/model.js">one model file</a>. Code MIT, text and data CC BY 4.0.`,
  });
}

export function profileChart(host, corr, { W = 420, H = 155 } = {}) {
  const pts = corr.profile;
  const xs = pts.map((p) => p.dist_km);
  const ys = pts.map((p) => p.elev_m);
  const xMin = 0, xMax = Math.max(...xs);
  const yMin = Math.min(...ys) - 25, yMax = Math.max(...ys) + 40;
  const L = 46, R = 12, T = 14, B = 24;
  const xS = scale(xMin, xMax, L, W - R);
  const yS = scale(yMin, yMax, H - B, T);
  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': `Elevation profile for ${corr.name}` });
  const poly = pts.map((p) => `${xS(p.dist_km)},${yS(p.elev_m)}`).join(' ');
  svg('polygon', { points: `${xS(xMin)},${H - B} ${poly} ${xS(xMax)},${H - B}`, fill: COL.land }, s);
  svg('polyline', { points: poly, fill: 'none', stroke: COL.ink2, 'stroke-width': 2 }, s);
  // Straight-line catenary cable from A to B
  svg('line', {
    x1: xS(pts[0].dist_km), y1: yS(pts[0].elev_m) - 4,
    x2: xS(pts[pts.length - 1].dist_km), y2: yS(pts[pts.length - 1].elev_m) - 4,
    stroke: COL.teal, 'stroke-width': 2.5, 'stroke-dasharray': '5 3',
  }, s);
  text(s, L, T, `${Math.round(corr.max_elev_m)} m`, { class: 'lbl' });
  text(s, L + 4, H - B - 4, `${Math.round(corr.elev_a_m)} m`, { class: 'lbl' });
  text(s, W - R, H - 6, `${corr.horiz_km} km span (+${Math.round(corr.net_rise_m)} m rise)`, { 'text-anchor': 'end', class: 'lbl' });
  host.appendChild(s);
  return s;
}

export function verdictBadge(v) {
  if (v === 'pays-its-way') return ['good', 'pays its way'];
  if (v === 'close') return ['warn', 'close'];
  return ['bad', 'needs support'];
}

export { fmt, COL, svg, text, scale, hBars, clear, hover, SYSTEMS, defaults, evaluate };
