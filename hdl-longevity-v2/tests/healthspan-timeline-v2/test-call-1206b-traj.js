#!/usr/bin/env node
/**
 * Plan 54, A1 and A3 (BUILD 54): the better-pace line's small rise, behind hdlv2_ff_ht_paths_v2. Runs the REAL model,
 * the REAL shared chart engine (never edited), the REAL traj file and the REAL v2 view in one vm (lib-1206b.js); the
 * years of each line are the model's with the switch on, as the page passes them.
 *
 *   A1  T.bump(chronoAge, rate0, years, pace): at today's pace or a worse one, the points of T.arc with the same
 *       inputs (row 2). At a better pace: the first point is today's; for A, B and C at 0.75 of their own pace or
 *       better the highest point is 1.0 or more above today's and comes 2 to 8 years after today; after it no point
 *       is above the one before; no point above 95. The last point sits where arc's does (the year the bars end, or
 *       the chart's edge) and, uncut, at min(30, h0 / 2) x share: the same for A at 0.78 and 0.60, lower for A at
 *       0.90 than at 0.80 (row 3). No jump at the slider's smallest step: A at today's pace less 0.01 is within 2.0
 *       of arc at every point
 *   A3  (the label) switch on, two lines on: for A, B and C at 0.60, 0.74 and 0.90, no point of either dashed line
 *       under the label's 200-wide box is higher than 10 under the box's bottom edge
 *
 * Run:  node tests/healthspan-timeline-v2/test-call-1206b-traj.js
 */
'use strict';

const vm = require('vm');
const { world, person, sum, read } = require('./lib-1206b.js');

let PASS = 0, FAIL = 0;
const fails = [];
function ok(cond, label) { if (cond) PASS++; else { FAIL++; fails.push(label); } console.log((cond ? 'PASS  ' : 'FAIL  ') + label); }
function finish() {
  if (fails.length) console.log('\nFailed:\n  ' + fails.join('\n  '));
  console.log('\nSCENARIO: ' + (FAIL ? 'FAIL' : 'PASS') + ' (' + PASS + '/' + (PASS + FAIL) + ')');
  process.exit(FAIL ? 1 : 0);
}
const show = a => a.length ? ': ' + a.slice(0, 3).join('; ') + (a.length > 3 ? ' (+' + (a.length - 3) + ')' : '') : '';

const { ctx, M, T } = world(), E = ctx.HDLTrajectoryChart;
ok(typeof T.bump === 'function', 'A1 the traj file exports bump()');
if (typeof T.bump !== 'function') finish();

// the years the page passes for a pace: the model's, switch on, no science, no wait
const yearsAt = (k, r) => { const { Y, r0 } = person(M, k, { paths_v2: true }); return sum(M.yearsByStage(Y, r, r0, 0, 0)); };
const h0Of = (age, r0) => E.interpolateHealthForRate(age, r0) || 50;
// the engine's own shift (generateOptimistic): the share is the size of the move against it, never above 1
const shareOf = (r0, r) => { const e = r0 - Math.max(0.70, r0 * 0.75); return Math.min(1, (r0 - r) / (e > 0 ? e : r0 * 0.25)); };
const samePts = (a, b) => (a === null && b === null) || (!!a && !!b && a.length === b.length && a.every((p, i) => Math.abs(p.age - b[i].age) < 1e-9 && Math.abs(p.health - b[i].health) < 1e-9));

/* ---------- A1: today's pace or worse is arc ---------- */
const worse = [];
['A', 'B', 'C'].forEach(k => {
  const { age, r0 } = person(M, k, { paths_v2: true });
  [r0, r0 + 0.01, 1.2, 1.32, 1.6].filter(r => r >= r0).forEach(r => {
    const y = yearsAt(k, r);
    if (!samePts(T.bump(age, r0, y, r), T.arc(age, r0, y, r))) worse.push(k + ' ' + r);
  });
});
ok(!worse.length, 'A1 row 2: at today\'s pace or worse, bump() is arc() point for point' + show(worse));

/* ---------- A1: the rise at a better pace ---------- */
const start = [], rise = [], when = [], after = [], top = [], tail = [];
['A', 'B', 'C'].forEach(k => {
  const { age, r0 } = person(M, k, { paths_v2: true }), h0 = h0Of(age, r0);
  const deep = [];
  for (let r = Math.floor(r0 * 0.75 * 100) / 100; r >= 0.6 - 1e-9; r -= 0.05) deep.push(Math.round(r * 100) / 100);
  if (deep[deep.length - 1] !== 0.6) deep.push(0.6);
  for (let r = 0.6; r < r0 - 0.005; r += 0.01) {
    r = Math.round(r * 100) / 100;
    const y = yearsAt(k, r), pts = T.bump(age, r0, y, r), arc = T.arc(age, r0, y, r), tag = k + ' ' + r.toFixed(2);
    if (!pts || Math.abs(pts[0].age - age) > 1e-9 || Math.abs(pts[0].health - h0) > 1e-9) { start.push(tag); continue; }
    let hi = 0;
    pts.forEach((p, i) => { if (p.health > pts[hi].health) hi = i; });
    if (deep.indexOf(r) >= 0) {
      if (!(pts[hi].health - h0 >= 1.0)) rise.push(tag + ' rise ' + (pts[hi].health - h0).toFixed(2));
      const t = pts[hi].age - age;
      if (!(t >= 2 && t <= 8)) when.push(tag + ' at ' + t.toFixed(1) + 'y');
    }
    for (let i = hi + 1; i < pts.length; i++) if (pts[i].health > pts[i - 1].health + 1e-9) { after.push(tag + ' at ' + pts[i].age); break; }
    if (pts.some(p => p.health > 95 + 1e-9)) top.push(tag);
    const last = pts[pts.length - 1], cut = age + y > 120;
    if (Math.abs(last.age - arc[arc.length - 1].age) > 1e-9 || pts.length !== arc.length) tail.push(tag + ' ends at ' + last.age);
    else if (!cut && Math.abs(last.health - Math.min(30, h0 / 2) * shareOf(r0, r)) > 1e-6) tail.push(tag + ' ends at ' + last.health.toFixed(2));
  }
});
ok(!start.length, 'A1 a better pace starts on today\'s point (the engine\'s, x = today\'s age)' + show(start));
ok(!rise.length, 'A1 row 1: at 0.75 of today\'s pace or better the highest point is 1.0 or more above today\'s' + show(rise));
ok(!when.length, 'A1 row 1: ... and comes 2 to 8 years after today' + show(when));
ok(!after.length, 'A1 after the highest point no point is above the one before' + show(after));
ok(!top.length, 'A1 no point above 95' + show(top));
ok(!tail.length, 'A1 row 3: the last point sits where arc\'s does, at min(30, h0 / 2) x share when the chart does not cut it' + show(tail));

const endAt = r => { const { age, r0 } = person(M, 'A', { paths_v2: true }), p = T.bump(age, r0, yearsAt('A', r), r); return p[p.length - 1].health; };
ok(Math.abs(endAt(0.78) - endAt(0.60)) < 1e-9 && endAt(0.60) > 0, 'A1 row 3: A ends at the same height at 0.78 and 0.60 (' + endAt(0.78).toFixed(2) + ', ' + endAt(0.60).toFixed(2) + ')');
ok(endAt(0.90) < endAt(0.80), 'A1 row 3: A ends lower at 0.90 than at 0.80 (' + endAt(0.90).toFixed(2) + ' < ' + endAt(0.80).toFixed(2) + ')');
{
  const { age, r0 } = person(M, 'A', { paths_v2: true }), r = Math.round((r0 - 0.01) * 100) / 100, y = yearsAt('A', r);
  const b = T.bump(age, r0, y, r), a = T.arc(age, r0, y, r), far = b.reduce((m, p, i) => Math.max(m, Math.abs(p.health - a[i].health)), 0);
  ok(b.length === a.length && far <= 2.0, 'A1 no jump: A at today\'s pace less 0.01 stays within 2.0 of arc (' + far.toFixed(2) + ')');
}

/* ---------- A3: the label clears both lines across its width ---------- */
vm.runInNewContext(read('assets/js/hdlv2-healthspan-timeline-v2-view.js'), ctx);
const V = ctx.HDLV2HealthspanTimelineV2;
ok(typeof V.placeLabel === 'function', 'A3 the view exposes placeLabel for this test');
if (typeof V.placeLabel === 'function') {
  const fake = () => { const a = {}; return { a, setAttribute(k, v) { a[k] = +v; } }; };
  const clash = [];
  ['A', 'B', 'C'].forEach(k => [0.60, 0.74, 0.90].forEach(r => {
    const { S, age, r0 } = person(M, k, { paths_v2: true, traj_two_lines: true });
    if (r >= r0) return;
    V.use(S, { model: 3, bars_v2: true, traj_two_lines: true, paths_v2: true, mode: 'full' });
    const line = fake(), rect = fake(), text = fake();
    const g = { querySelector: t => ({ line, rect, text })[t], removeAttribute() {} };
    text.textContent = '';
    const pts = T.bump(age, r0, yearsAt(k, r), r), ref = T.arc(age, r0, yearsAt(k, r0), r0);
    V.placeLabel(g, pts, r, r0, ref);
    // the view writes the box to one decimal, so its edges are read within 0.05
    const x0 = rect.a.x, x1 = x0 + 200, bottom = rect.a.y + 24;
    [pts, ref].forEach(L => L.forEach(p => { const q = T.xy(p); if (q.x >= x0 && q.x <= x1 && q.y < bottom + 10 - 0.051) clash.push(k + ' ' + r + ' at age ' + p.age); }));
  }));
  ok(!clash.length, 'A3 A, B, C at 0.60, 0.74, 0.90: no point of either line under the label is higher than 10 under its bottom edge' + show(clash));
}

finish();
