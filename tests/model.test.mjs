import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SYSTEMS, defaults, evaluate, demandCurve } from '../web/js/model.js';

const data = JSON.parse(readFileSync(new URL('../web/data/corridors.json', import.meta.url)));

test('corridors.json contains 6 Indian corridors and 4 sources', () => {
  assert.equal(data.corridors.length, 6);
  assert.equal(data.sources.length, 4);
});

test('every corridor has 25 DEM elevation samples and positive horizontal distance', () => {
  for (const c of data.corridors) {
    assert.equal(c.profile.length, 25);
    assert.ok(c.horiz_km > 1.5 && c.slope_km >= c.horiz_km);
  }
});

test('Sinhagad and Mussoorie cut distance dramatically vs OSRM mountain roads', () => {
  const sin = data.corridors.find((c) => c.id === 'sinhagad');
  const mus = data.corridors.find((c) => c.id === 'mussoorie');
  assert.ok(sin.road.km / sin.horiz_km > 4.0);
  assert.ok(mus.road.km / mus.horiz_km > 3.0);
});

test('3S gondola has higher wind tolerance and lower ERA5 downtime than MDG', () => {
  for (const c of data.corridors) {
    const rM = evaluate(c, SYSTEMS.mdg, defaults(c));
    const r3 = evaluate(c, SYSTEMS.tri3s, defaults(c));
    assert.ok(r3.windDowntimeShare <= rM.windDowntimeShare);
  }
});

test('3S capital cost exceeds MDG capital cost on every corridor', () => {
  for (const c of data.corridors) {
    const rM = evaluate(c, SYSTEMS.mdg, defaults(c));
    const r3 = evaluate(c, SYSTEMS.tri3s, defaults(c));
    assert.ok(r3.capexCr > rM.capexCr);
  }
});

test('higher load factor reduces cost per passenger monotonically', () => {
  const c = data.corridors[0];
  const r1 = evaluate(c, SYSTEMS.mdg, { ...defaults(c), load_factor: 0.30 });
  const r2 = evaluate(c, SYSTEMS.mdg, { ...defaults(c), load_factor: 0.60 });
  assert.ok(Math.abs(r1.costPerPax - 2 * r2.costPerPax) < 0.5);
});

test('steep Kedarnath climb requires higher gravitational lift power than flat Varanasi', () => {
  const ked = data.corridors.find((c) => c.id === 'kedarnath');
  const varanasi = data.corridors.find((c) => c.id === 'varanasi');
  const rk = evaluate(ked, SYSTEMS.tri3s, defaults(ked));
  const rv = evaluate(varanasi, SYSTEMS.tri3s, defaults(varanasi));
  assert.ok(rk.avgPowerKw > rv.avgPowerKw * 2);
});

test('door-to-door ropeway saves positive time on every hill corridor and >10 min on long climbs', () => {
  for (const c of data.corridors) {
    const r = evaluate(c, SYSTEMS.mdg, defaults(c));
    if (c.id !== 'varanasi') assert.ok(r.savedMin > 0, `${c.id} saved ${r.savedMin}`);
    if (['shimla', 'mussoorie', 'kedarnath'].includes(c.id)) {
      assert.ok(r.savedMin > 10, `${c.id} saved ${r.savedMin}`);
    }
  }
});

test('breakevenFare equals costPerPax * (1 + gst_rate)', () => {
  const c = data.corridors[0];
  const p = defaults(c);
  const r = evaluate(c, SYSTEMS.mdg, p);
  assert.ok(Math.abs(r.breakevenFare - r.costPerPax * (1 + p.gst_rate)) < 1e-6);
});

test('tighter headway increases hourly pphpd capacity', () => {
  const c = data.corridors[0];
  const rFast = evaluate(c, SYSTEMS.mdg, { ...defaults(c), headway_s: 15 });
  const rSlow = evaluate(c, SYSTEMS.mdg, { ...defaults(c), headway_s: 30 });
  assert.ok(Math.abs(rFast.pphpd - 2 * rSlow.pphpd) < 1e-6);
});

test('higher WACC increases annualized cost per passenger', () => {
  const c = data.corridors[0];
  const rLow = evaluate(c, SYSTEMS.mdg, { ...defaults(c), wacc: 0.06 });
  const rHigh = evaluate(c, SYSTEMS.mdg, { ...defaults(c), wacc: 0.14 });
  assert.ok(rHigh.costPerPax > rLow.costPerPax);
});

test('demandCurve returns decreasing cost per passenger as demand grows', () => {
  const c = data.corridors[0];
  const dc = demandCurve(c, SYSTEMS.mdg, defaults(c));
  assert.ok(dc.length >= 3);
  assert.ok(dc[0].costPerPax > dc[dc.length - 1].costPerPax);
});

test('every corridor evaluates cleanly for both MDG and 3S', () => {
  for (const c of data.corridors) {
    for (const sys of Object.values(SYSTEMS)) {
      const r = evaluate(c, sys, defaults(c));
      assert.ok(Number.isFinite(r.breakevenFare) && r.breakevenFare > 0);
      assert.ok(Number.isFinite(r.capexCr) && r.capexCr > 0);
    }
  }
});
