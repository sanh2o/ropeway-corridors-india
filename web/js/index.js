import { chrome, loadData, fmt, COL, hBars, profileChart, verdictBadge, SYSTEMS, defaults, evaluate } from './common.js';

chrome('index');
const data = await loadData();

const rows = data.corridors.map((c) => {
  const sys = c.id === 'kedarnath' ? SYSTEMS.tri3s : SYSTEMS.mdg;
  return { c, sys, r: evaluate(c, sys, defaults(c)) };
});

hBars(document.getElementById('detour-chart'), rows.map(({ c }) => [
  c.short,
  c.road.km / c.horiz_km,
  c.no_motor_road ? COL.indigo : COL.teal,
  `<b>${c.name}</b><br>Air span: ${c.horiz_km} km · Road/trek: ${c.road.km} km`,
]), { W: 540, left: 145, unit: (v) => `${fmt.n(v, 1)}× detour` });

hBars(document.getElementById('time-chart'), rows.map(({ c, r }) => [
  c.short,
  r.savedMin,
  r.savedMin > 15 ? COL.sage : COL.ochre,
  `<b>${c.name}</b><br>Road/trek: ${fmt.min(r.roadMin)} · Ropeway door-to-door: ${fmt.min(r.doorRopeMin)}`,
]), { W: 540, left: 145, unit: (v) => `${Math.round(v)} min saved` });

const host = document.getElementById('cards');
for (const { c, sys, r } of rows) {
  const [cls, word] = verdictBadge(r.verdict);
  const el = document.createElement('article');
  el.className = 'card cor';
  el.innerHTML = `
    <div>
      <span class="chip ${cls}">${word} · ${sys.short}</span>
      <h3 style="margin-top:8px">${c.name}</h3>
      <div class="where">${c.state} · ${c.type}</div>
    </div>
    <div class="mini"></div>
    <div class="stats">
      <div class="stat"><b>${c.horiz_km} / ${c.road.km}</b><span>air / road km</span></div>
      <div class="stat"><b>+${Math.round(c.net_rise_m)} m</b><span>net climb</span></div>
      <div class="stat"><b>${fmt.min(r.savedMin)}</b><span>time saved</span></div>
      <div class="stat"><b>${fmt.rs(r.breakevenFare)}</b><span>break-even fare</span></div>
      <div class="stat"><b>₹${fmt.n(r.capexCr, 0)} cr</b><span>ropeway CapEx</span></div>
      <div class="stat"><b>${r.roadCapexCr ? '₹' + fmt.n(r.roadCapexCr, 0) + ' cr' : 'no road'}</b><span>road widen CapEx</span></div>
    </div>
    <div><a class="btn ghost" href="calculator.html?c=${c.id}&s=${sys.id}">Open corridor in calculator →</a></div>
  `;
  profileChart(el.querySelector('.mini'), c);
  host.appendChild(el);
}

document.getElementById('findings').innerHTML = [
  ['1. Switchback ratio decides viability', 'On steep escarpments (Sinhagad 5.2× road/air detour, Shimla 4.8×, Mussoorie 3.5×), a cable skips hours of hairpin bends while costing less CapEx than widening the mountain highway.'],
  ['2. Flat urban corridors struggle on fare', 'In flat Varanasi (5.1 km road vs. 3.1 km cable), door-to-door time savings shrink once terminal queue + boarding are counted—urban ropeways need very high ridership to stay under ₹60.'],
  ['3. Wind dictates MDG vs. 3S class', 'ERA5 2020–2024 gust data shows exposed ridges need 3S tricable cabins (90 km/h gust limit vs. 65 km/h for monocable), doubling CapEx/km unless daily pilgrim/tourist demand is high.'],
].map(([t, b]) => `<div class="card"><h3>${t}</h3><p class="small" style="color:var(--ink2)">${b}</p></div>`).join('');
