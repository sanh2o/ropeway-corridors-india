// Canonical engineering, lift-physics & financial model for Ropeway Corridors · India.

export const SYSTEMS = {
  mdg: {
    id: 'mdg',
    name: 'Monocable Detachable Gondola (10-seat)',
    short: 'MDG · 10-seat',
    cabin_seats: 10,
    speed_ms: 6.0,           // 21.6 km/h
    wind_limit_kmh: 65,      // shuts above ~65 km/h gust
    capex_per_km_cr: 55,     // ₹ crore / km line + towers (Indian hills)
    terminal_capex_cr: 32,   // ₹ crore for 2 drive/return stations
    opex_pct_capex: 0.045,   // annual maintenance, staffing, rope/grip inspection
    cabin_tare_kg: 720,
    drive_eff: 0.84,
    regen_eff: 0.68,
    min_headway_s: 12,
    status: 'Standard Indian Parvatmala urban & hill gondola class (e.g. Varanasi, Shimla)',
  },
  tri3s: {
    id: 'tri3s',
    name: 'Tricable Detachable Gondola 3S (30-seat)',
    short: '3S · 30-seat',
    cabin_seats: 30,
    speed_ms: 8.5,           // 30.6 km/h
    wind_limit_kmh: 90,      // high wind stability (two track ropes + haul rope)
    capex_per_km_cr: 125,    // ₹ crore / km (heavy towers, long spans)
    terminal_capex_cr: 68,   // ₹ crore for 2 heavy 3S stations
    opex_pct_capex: 0.040,
    cabin_tare_kg: 2100,
    drive_eff: 0.86,
    regen_eff: 0.72,
    min_headway_s: 36,
    status: 'High-capacity, high-wind class for deep gorges & pilgrimage trunks (e.g. Sonprayag–Kedarnath)',
  },
};

export const PARAMS = {
  headway_s:         [24,   12,   120,  2,    's',       'ops',     'Cabin dispatch interval',       'ours',    'Seconds between cabins; sets hourly line capacity'],
  load_factor:       [0.50, 0.15, 0.90, 0.05, 'share',   'ours',    'Year-average cabin load',       'ours',    'Share of seats occupied averaged over all operating hours'],
  ops_hours_day:     [14,   8,    18,   1,    'h/day',   'ours',    'Daily operating window',        'ours',    'E.g., 06:00–20:00 daily'],
  monsoon_close_d:   [15,   0,    90,   5,    'days/yr', 'ours',    'Planned maintenance / storms',  'ours',    'Annual inspection + severe monsoon stoppage days'],
  access_min:        [16,   5,    40,   1,    'min',     'ours',    'Access + terminal boarding',    'ours',    'Combined walk/feeder + queue + boarding at both ends'],
  road_congestion:   [1.45, 1.00, 2.50, 0.05, '×',       'ours',    'Road hill-traffic multiplier',  'ours',    'Actual bus/taxi time vs. OSRM free-flow'],
  elec_rs_kwh:       [9.5,  5.0,  16.0, 0.5,  '₹/kWh',   'sourced', 'Commercial HT tariff',          'sourced', 'State utility HT commercial tariff'],
  wacc:              [0.10, 0.05, 0.16, 0.01, 'share',   'ours',    'Real cost of capital (WACC)',   'ours',    'Real project discount rate'],
  life_yr:           [30,   15,   40,   5,    'yr',      'sourced', 'Asset life',                    'sourced', 'Civil towers + mechanical drive economic life'],
  gst_rate:          [0.05, 0.00, 0.18, 0.01, 'share',   'sourced', 'GST on fare',                   'sourced', 'Passenger ropeway GST vs. 18% tourism tier'],
  road_capex_km_cr:  [45,   15,   120,  5,    '₹ cr/km', 'sourced', 'Mountain road widening cost',   'sourced', '2-lane hill-road widening + slope stabilization comparator'],
};

export function defaults(c = null) {
  const o = {};
  for (const [k, v] of Object.entries(PARAMS)) o[k] = v[0];
  if (c) o.headway_s = Math.max(12, Math.round(c.headway_min * 60));
  return o;
}

function irrSolve(flows) {
  let lo = -0.5, hi = 0.8;
  const npvAt = (r) => flows.reduce((s, f, t) => s + f / Math.pow(1 + r, t), 0);
  if (npvAt(lo) <= 0 || npvAt(hi) >= 0) return null;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (npvAt(mid) > 0) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

export function evaluate(corr, sys = SYSTEMS.mdg, p = defaults(corr)) {
  const effHeadway = Math.max(sys.min_headway_s, p.headway_s);
  const slopeM = corr.slope_km * 1000;
  const rideMin = (slopeM / sys.speed_ms) / 60;
  const doorRopeMin = p.access_min + (effHeadway / 60) / 2 + rideMin;
  const roadMin = corr.no_motor_road
    ? corr.reported_road_min
    : Math.max(corr.reported_road_min || 0, corr.road.osrm_min * p.road_congestion);
  const savedMin = roadMin - doorRopeMin;

  // Weather downtime from ERA5 2020-2024 wind gusts
  const windDowntimeShare = sys.wind_limit_kmh >= 85 ? corr.wind.share_gt_85_kmh : corr.wind.share_gt_65_kmh;
  const availDays = Math.max(1, (365 - p.monsoon_close_d) * (1 - windDowntimeShare));
  const opHoursYr = availDays * p.ops_hours_day;

  const cabinsPerHrDir = 3600 / effHeadway;
  const pphpd = cabinsPerHrDir * sys.cabin_seats;
  // Two-way daily trips & passengers
  const annualPax = opHoursYr * cabinsPerHrDir * 2 * sys.cabin_seats * p.load_factor;
  const paxDay = annualPax / 365;

  // Lift physics: gravitational potential power + friction/aerodynamic line losses
  // Peak uphill payload demand (assuming directional 65% uphill / 35% downhill split at peak, symmetric over day)
  const paxMassKg = 72;
  const activeCabinsEachWay = Math.max(1, slopeM / (sys.speed_ms * effHeadway));
  const netPayloadUpKg = activeCabinsEachWay * sys.cabin_seats * p.load_factor * 0.30 * paxMassKg; // net imbalance
  const climbMs = (corr.net_rise_m / slopeM) * sys.speed_ms;
  const gravKw = (netPayloadUpKg * 9.81 * Math.max(0, climbMs)) / 1000 / sys.drive_eff;
  // Line & bullwheel friction ~ 18 kW per km + 1.2 kW per active cabin
  const dragKw = 18 * corr.slope_km + 1.2 * (activeCabinsEachWay * 2);
  const avgPowerKw = gravKw + dragKw;
  const energyKwhYr = avgPowerKw * opHoursYr;
  const elecCostYr = energyKwhYr * p.elec_rs_kwh;

  const capexCr = corr.slope_km * sys.capex_per_km_cr + sys.terminal_capex_cr;
  const capexRs = capexCr * 1e7;
  const fixedOpexRsYr = capexRs * sys.opex_pct_capex;
  const totalOpexYr = fixedOpexRsYr + elecCostYr;

  // Capital recovery factor (CRF)
  const r = p.wacc;
  const crf = (r * Math.pow(1 + r, p.life_yr)) / (Math.pow(1 + r, p.life_yr) - 1);
  const annualizedTotalRs = capexRs * crf + totalOpexYr;
  const costPerPax = annualizedTotalRs / Math.max(1, annualPax);
  const breakevenFare = costPerPax * (1 + p.gst_rate);

  const netFare = corr.fare_rs / (1 + p.gst_rate);
  const revYr = annualPax * netFare;
  const ebitdaYr = revYr - totalOpexYr;
  const flows = [-capexRs, ...Array(p.life_yr).fill(ebitdaYr)];
  const npvRs = flows.reduce((s, f, t) => s + f / Math.pow(1 + r, t), 0);
  const irr = irrSolve(flows);
  const breakevenLF = annualPax > 0 ? (annualizedTotalRs / (opHoursYr * cabinsPerHrDir * 2 * sys.cabin_seats * netFare)) : null;

  // Mountain road widening comparator CapEx
  const roadCapexCr = corr.no_motor_road ? null : corr.road.km * p.road_capex_km_cr;

  let verdict = 'needs-support';
  if (npvRs >= 0) verdict = 'pays-its-way';
  else if (breakevenFare <= corr.fare_rs * 1.4) verdict = 'close';

  return {
    corr, sys, p,
    effHeadway,
    rideMin,
    doorRopeMin,
    roadMin,
    savedMin,
    windDowntimeShare,
    availDays,
    pphpd,
    paxDay,
    annualPax,
    avgPowerKw,
    energyKwhYr,
    capexCr,
    roadCapexCr,
    totalOpexCrYr: totalOpexYr / 1e7,
    costPerPax,
    breakevenFare,
    breakevenLF,
    npvCr: npvRs / 1e7,
    irr,
    verdict,
  };
}

export function demandCurve(corr, sys, p, demands = [1000, 2500, 5000, 10000, 15000, 25000, 40000]) {
  const out = [];
  for (const d of demands) {
    // Pick tightest feasible headway or lower load factor; keep <= 85% avg load
    const targetAnnual = d * 365;
    const availHours = Math.max(1, (365 - p.monsoon_close_d) * (1 - (sys.wind_limit_kmh >= 85 ? corr.wind.share_gt_85_kmh : corr.wind.share_gt_65_kmh)) * p.ops_hours_day);
    const maxAnnualAtMinHw = availHours * (3600 / sys.min_headway_s) * 2 * sys.cabin_seats * 0.85;
    if (targetAnnual > maxAnnualAtMinHw) break;
    const neededCapHr = targetAnnual / (availHours * 2 * 0.80);
    const hw = Math.min(120, Math.max(sys.min_headway_s, Math.floor((3600 * sys.cabin_seats) / neededCapHr)));
    const lf = Math.min(0.85, targetAnnual / (availHours * (3600 / hw) * 2 * sys.cabin_seats));
    const ev = evaluate(corr, sys, { ...p, headway_s: hw, load_factor: lf });
    out.push({ demand: d, headway_s: hw, lf, costPerPax: ev.costPerPax, breakevenFare: ev.breakevenFare });
  }
  return out;
}
