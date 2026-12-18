import { chrome, loadData } from './common.js';
import { PARAMS, SYSTEMS } from './model.js';

chrome('methods');
const data = await loadData();

document.getElementById('param-rows').innerHTML = Object.entries(PARAMS).map(([k, [def, lo, hi, , unit, , label, kind, note]]) =>
  `<tr><td><code>${k}</code></td><td>${label}</td><td class="n">${def} ${unit}</td><td class="n">${lo}–${hi}</td><td><span class="kind ${kind}">${kind}</span></td><td class="small">${note}</td></tr>`
).join('');

document.getElementById('sys-rows').innerHTML = Object.values(SYSTEMS).map((v) =>
  `<tr><td><strong>${v.name}</strong></td><td class="n">${v.cabin_seats}</td><td class="n">${v.speed_ms} m/s</td><td class="n">${v.wind_limit_kmh} km/h</td><td class="n">₹${v.capex_per_km_cr} cr/km + ₹${v.terminal_capex_cr} cr</td><td class="small">${v.status}</td></tr>`
).join('');

document.getElementById('source-rows').innerHTML = data.sources.map((s) =>
  `<tr><td><strong>${s.label}</strong></td><td class="small">${s.detail}</td></tr>`
).join('');
