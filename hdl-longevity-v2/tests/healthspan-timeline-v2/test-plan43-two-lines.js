#!/usr/bin/env node
/**
 * Plan 43 (v2): the trajectory's two lines stay and follow, one plain arc each, behind the switch
 * hdlv2_ff_ht_traj_two_lines (HDLV2_HT.traj_two_lines; test-traj-two-lines-flag.php pins the server's side). Runs the
 * REAL shared chart engine (assets/js/hdl-trajectory-chart-hero.js, never edited), the REAL traj file, the REAL model
 * and the REAL v2 view in one vm, with the small DOM of test-call-1205.js (copied here, so that file stays as it is)
 * plus insertBefore.
 *
 *   Q1  both lines' first point is (a0, h0), h0 the engine's own today value (|| 50, as its dot)
 *   Q2  each line's last point is at min(120, a0 + L), L the model's own figure for that path; its health there is 0
 *       within 0.05 whenever a0 + L is 120 or less
 *   Q3  one arc: health never rises; each half year's fall is at least the one before it (the last, shorter step left out)
 *   Q4  arc() follows L and nothing else: a change of 0.05 in L moves no point by more than 1.8 x h0 x 0.05 / L
 *       (the smaller L), plus 0.01
 *   Q5  at today's settings: "Without Changes" drawn, "With Changes" empty, no is-new-pace, no teal new-path; equal years
 *       at a different pace: both drawn, no error
 *   Q6  the engine's md5 unchanged at the end; switch off: build 42's page (the engine drawn with its projections, the
 *       teal new-path line, none of this plan's elements), and test-call-1205.js (N1-N8, T1-T4) and
 *       test-call-1205-traj.js pass unchanged
 *   Q7  moving future science or the wait moves the chosen line's end to a0 + F.tot
 *   Q8  reduced motion: d set at once, no frames
 *   Q9  the free view: today's line only; no chosen-path element in the chart
 *   Q10 the key reads, in order: Your Trajectory, Population Avg, With Changes, Without Changes; the label sits on the
 *       chosen line and reads the chosen pace (plan 47: above the lines at Poor too)
 *   Q11 age 85 at pace 1.40 and age 90 at pace 1.00 (no engine number today): both lines start at health 50 and end as Q2
 *   Q12 L not a number or under 0.5: no line, no error; a0 + L past 120: the last point is at 120
 *   Q13 the exponent in the traj file equals the engine's DECLINE_EXPONENT, read from the engine's source text; every
 *       point arc() returns equals plan 44's formula, worked out here from the engine's own numbers, within 1e-6
 *
 * Plan 44 (the lines carry on from the blue line; the label clears the pace box):
 *   Q14 today's line leaves the dot within 5° on screen of the blue line's own fall; its first drawn half year too, for
 *       every line of 10 years or more; it is never both 0.3 above and 0.3 below the band for today's pace
 *   Q15 a chosen line at the same years: a slower pace falls less at first, a faster one more (where s is not held by
 *       h0 / L); one 0.01 step of pace moves no point by more than 0.3
 *   Q16 the label on the page, switch on: never on the engine's pace box or today's dot, always inside the plot; its tie
 *       starts on the label's edge
 *
 * Grid for Q1-Q4: ages 30, 52, 70, 85 x today's pace 0.85, 1.05, 1.40 x chosen pace 0.70-1.65 by 0.01 x science 0 and
 * wild x wait 0 and 5, on model 3 (the test site's model), plus today's own path for each. Q14-Q16 use people as the test
 * page has them: a biological age (age x pace) and bars_v2 on.
 *
 * Run:  node tests/healthspan-timeline-v2/test-plan43-two-lines.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

let PASS = 0, FAIL = 0;
const fails = [];
function ok(cond, label) { if (cond) PASS++; else { FAIL++; fails.push(label); } console.log((cond ? 'PASS  ' : 'FAIL  ') + label); }
function finish() {
  if (fails.length) console.log('\nFailed:\n  ' + fails.join('\n  '));
  console.log('\nSCENARIO: ' + (FAIL ? 'FAIL' : 'PASS') + ' (' + PASS + '/' + (PASS + FAIL) + ')');
  process.exit(FAIL ? 1 : 0);
}

const plugin = path.join(__dirname, '..', '..');
const read = rel => { const f = path.join(plugin, rel); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''; };
const ENGINE = 'assets/js/hdl-trajectory-chart-hero.js', ENGINE_MD5 = '68c935e2b50f4277353d8e4d2a03a584'; // the 4c8a73e file
const engineMd5 = () => crypto.createHash('md5').update(fs.readFileSync(path.join(plugin, ENGINE))).digest('hex');
const engineSrc = read(ENGINE), trajSrc = read('assets/js/hdlv2-healthspan-timeline-traj.js');
const modelSrc = read('assets/js/hdlv2-healthspan-timeline.js'), viewSrc = read('assets/js/hdlv2-healthspan-timeline-v2-view.js');
ok(!!(engineSrc && trajSrc && modelSrc && viewSrc), 'the engine, the traj file, the model and the v2 view exist');
ok(engineMd5() === ENGINE_MD5, 'Q6 ' + ENGINE + ' md5 is ' + ENGINE_MD5 + ' at the start');

const sum = a => a.reduce((x, y) => x + y, 0);
const ectx = { console };
ectx.window = ectx;
vm.runInNewContext(engineSrc, ectx);
vm.runInNewContext(trajSrc, ectx);
const E = ectx.HDLTrajectoryChart, T = ectx.HDLV2HealthspanTimelineTraj;
const hasArc = !!T && typeof T.arc === 'function';
ok(hasArc, 'the traj file exposes arc(chronoAge, rate0, years)');
const todayH = (a0, r0) => E.interpolateHealthForRate(a0, r0) || 50;
const { load, setPerson } = require(path.join(plugin, 'tests/healthspan-timeline-model3/grid.js'));
const M = load(modelSrc).HDLV2HealthspanTimeline;

/* ---------- Q13: the bend is the engine's ---------- */
console.log('--- Q13 the exponent');
const DE = +((/var DECLINE_EXPONENT = ([\d.]+);/.exec(engineSrc) || [])[1]);
const BEND = +((/var BEND = ([\d.]+);/.exec(trajSrc) || [])[1]);
ok(DE === 1.8 && BEND === DE, 'Q13 the traj file\'s BEND (' + BEND + ') is the engine\'s DECLINE_EXPONENT (' + DE + '), read from both sources');
/** Plan 44's line, worked out from the engine's own numbers: it leaves today's dot at the blue line's fall x pace / r0
 *  (never more than h0 / L), then bends with the engine's exponent to the floor at a0 + L. */
function blueFall(a0, r0) {
  const now = E.interpolateHealthForRate(a0, r0), before = E.interpolateHealthForRate(a0 - 0.5, r0);
  return now === null || before === null ? null : Math.max(0, (before - now) / 0.5);
}
function formula(a0, r0, L, pace) {
  const h0 = todayH(a0, r0), sb = blueFall(a0, r0), s = sb === null ? h0 / L : Math.min(sb * pace / r0, h0 / L);
  return age => { const t = age - a0; return h0 - s * t - (h0 - s * L) * Math.pow(t / L, DE); };
}
if (hasArc) {
  let n = 0, worst = 0, ageBad = 0;
  for (const a0 of [20, 28, 30, 52, 70, 85, 90]) for (const r0 of [0.70, 1.05, 1.60]) for (const pace of [0.60, 1.00, 1.60]) for (const L of [0.5, 3, 10, 29.2, 90]) {
    const pts = T.arc(a0, r0, L, pace), f = formula(a0, r0, L, pace), end = Math.min(120, a0 + L);
    if (!pts) { ageBad++; continue; }
    pts.forEach((q, i) => { n++; worst = Math.max(worst, Math.abs(q.health - f(q.age))); if (i < pts.length - 1 ? q.age !== a0 + i * 0.5 : q.age !== end) ageBad++; });
  }
  ok(n > 0 && worst < 1e-6 && !ageBad, 'Q13 every point arc() returns is plan 44\'s formula from the engine\'s own numbers (' + n + ' points, largest gap ' + worst.toExponential(1) + '), every half year then the end');
}

/* ---------- Q1-Q4: the arc over the grid ---------- */
console.log('--- Q1-Q4 the arc, ages 30, 52, 70, 85 x paces 0.85, 1.05, 1.40 x chosen 0.70-1.65 x science 0, wild x wait 0, 5');
const bad = { miss: [], q1: [], q2: [], q2f: [], q3: [], q4: [] };
let lines = 0, past120 = 0, worstQ4 = 0;
/** Health on the half-year grid from today, 0 past a line's own end (the floor), by step index. */
function onGrid(pts, a0) {
  const m = new Map();
  pts.forEach(q => { const k = (q.age - a0) * 2; if (Math.abs(k - Math.round(k)) < 1e-9) m.set(Math.round(k), q.health); });
  return m;
}
function checkLine(a0, r0, L, pace, tag) {
  const pts = T.arc(a0, r0, L, pace), h0 = todayH(a0, r0);
  if (!pts || pts.length < 2) { bad.miss.push(tag + ' L ' + L); return; }
  lines++;
  if (pts[0].age !== a0 || pts[0].health !== h0) bad.q1.push(tag);
  const end = Math.min(120, a0 + L), last = pts[pts.length - 1];
  if (Math.abs(last.age - end) > 0.01) bad.q2.push(tag + ' ends ' + last.age + ' not ' + end.toFixed(2));
  if (a0 + L <= 120 && Math.abs(last.health) > 0.05) bad.q2f.push(tag + ' ends at ' + last.health.toFixed(2));
  if (a0 + L > 120) past120++;
  let prev = -Infinity;
  for (let i = 1; i < pts.length; i++) {
    const f = pts[i - 1].health - pts[i].health, full = Math.abs(pts[i].age - pts[i - 1].age - 0.5) < 1e-9;
    if (f < -1e-9) { bad.q3.push(tag + ' rises at ' + pts[i].age); break; }
    if (full && f < prev - 1e-9) { bad.q3.push(tag + ' falls less at ' + pts[i].age); break; }
    if (full) prev = f;
  }
  const g1 = onGrid(pts, a0), g2 = onGrid(T.arc(a0, r0, L + 0.05, pace), a0), lim = 1.8 * h0 * 0.05 / L + 0.01;
  const n = Math.max(...g1.keys(), ...g2.keys());
  for (let i = 0; i <= n; i++) {
    const d = Math.abs((g1.has(i) ? g1.get(i) : 0) - (g2.has(i) ? g2.get(i) : 0));
    worstQ4 = Math.max(worstQ4, d / lim);
    if (d > lim) { bad.q4.push(tag + ' moves ' + d.toFixed(3) + ' > ' + lim.toFixed(3) + ' at ' + (a0 + i / 2)); break; }
  }
}
if (hasArc) {
  for (const age of [30, 52, 70, 85]) for (const own of [0.85, 1.05, 1.40]) for (const sci of [0, 100]) for (const D of [0, 5]) {
    const Y = setPerson(M, 3, age, 'F', null, own, own, sci).you, tag = age + '/' + own.toFixed(2) + ' sci ' + sci + ' wait ' + D;
    checkLine(age, own, sum(M.yearsByStage(Y, own, own, 0)), own, tag + ' today\'s path');
    for (let k = 70; k <= 165; k++) checkLine(age, own, sum(M.yearsByStage(Y, k / 100, own, sci / 100, D)), k / 100, tag + ' -> ' + (k / 100).toFixed(2));
  }
}
const show = a => a.length ? ': ' + a.slice(0, 3).join('; ') + (a.length > 3 ? ' (+' + (a.length - 3) + ')' : '') : '';
ok(hasArc && lines === 4 * 3 * 2 * 2 * 97 && !bad.miss.length, 'Q1-Q4 a line for every setting (' + lines + ' lines, ' + past120 + ' run past 120)' + show(bad.miss));
ok(hasArc && !bad.q1.length, 'Q1 every line starts at (a0, h0), h0 the engine\'s own today value' + show(bad.q1));
ok(hasArc && !bad.q2.length, 'Q2 every line\'s last point is at min(120, a0 + L) within 0.01 year' + show(bad.q2));
ok(hasArc && !bad.q2f.length, 'Q2 where a0 + L is 120 or less, the line ends on the floor (0 within 0.05)' + show(bad.q2f));
ok(hasArc && !bad.q3.length, 'Q3 one arc: never rises, each half year falls at least as much as the one before' + show(bad.q3));
ok(hasArc && !bad.q4.length, 'Q4 a change of 0.05 in L moves no point by more than 1.8 x h0 x 0.05 / L + 0.01 (worst ' + (100 * worstQ4).toFixed(0) + '% of the limit)' + show(bad.q4));
{
  // the check catches a bent tail: a fall that halves for its last years fails Q3
  const bent = [{ age: 50, health: 40 }, { age: 50.5, health: 39 }, { age: 51, health: 37 }, { age: 51.5, health: 36 }, { age: 52, health: 35.5 }];
  let caught = false, prev = -Infinity;
  for (let i = 1; i < bent.length; i++) { const f = bent[i - 1].health - bent[i].health; if (f < prev - 1e-9) caught = true; prev = f; }
  ok(caught, 'Q3 the check catches a bent tail (a fall of 2 then 1 then 0.5 a half year)');
}

/* ---------- Q14, Q15 (plan 44): the lines carry on from the blue line ---------- */
console.log('--- Q14, Q15 ages 20-90 x paces 0.70-1.60, as the test page has them (biological age, bars_v2 on)');
// A fall of s points a year as an angle on screen, below level.
const deg = s => Math.atan(s * (T.TRAJ.h / 100) / (T.TRAJ.w / 120)) * 180 / Math.PI;
const pagePerson = (age, own) => M.reset({ mode: 'full', model: 3, bars_v2: true, you: { name: 'Kim', born: M.NOW_Y - age, sex: 'F', bio: Math.round(age * own * 10) / 10, rate0: own } }).you;
/** The first fall s, read back from what arc() drew: h(0.5) = h0 - s/2 - (h0 - s L)(0.5 / L)^1.8, solved for s. */
const firstFall = (pts, L) => { const c = Math.pow(0.5 / L, DE), h0 = pts[0].health; return (h0 - pts[1].health - h0 * c) / (0.5 - L * c); };
if (hasArc) {
  const q14 = { n: 0, tan: [], chord: [], band: [], worstTan: 0, worstChord: 0 }, q15 = { n: 0, order: [], level: [], step: 0, held: 0 };
  for (const age of [20, 25, 28, 30, 40, 52, 60, 70, 80, 85, 90]) for (const own of [0.70, 0.85, 1.05, 1.25, 1.40, 1.60]) {
    const Y = pagePerson(age, own), sb = blueFall(age, own), tag = age + '/' + own.toFixed(2);
    if (sb === null) continue;
    q14.n++;
    const L = sum(M.yearsByStage(Y, own, own, 0, 0)), pts = T.arc(age, own, L, own);
    if (!pts) { q14.tan.push(tag + ' no line'); continue; }
    const bendT = Math.abs(deg(firstFall(pts, L)) - deg(sb)), bendC = Math.abs(deg((pts[0].health - pts[1].health) / (pts[1].age - pts[0].age)) - deg(sb));
    q14.worstTan = Math.max(q14.worstTan, bendT);
    if (bendT > 5) q14.tan.push(tag + ' ' + bendT.toFixed(1) + '°');
    if (L >= 10) { q14.worstChord = Math.max(q14.worstChord, bendC); if (bendC > 5) q14.chord.push(tag + ' ' + bendC.toFixed(1) + '°'); }
    let above = false, below = false;
    for (let i = 1; age + i * 0.5 < age + L && i < pts.length - 1; i++) {
      const hb = E.interpolateHealthForRate(age + i * 0.5, own);
      if (hb === null) break;
      if (pts[i].health > hb + 0.3) above = true;
      if (pts[i].health < hb - 0.3) below = true;
    }
    if (above && below) q14.band.push(tag);
    // Q15: the chosen pace at the same years; at 28 and under the blue line is not falling, so both start level
    const s0 = firstFall(pts, L), h0 = pts[0].health;
    for (let k = 60; k <= 160; k++) {
      const r = k / 100, c = T.arc(age, own, L, r), s = firstFall(c, L);
      if (Math.abs(r - own) < 0.005) continue;
      q15.n++;
      if (sb === 0) { if (Math.abs(s) > 1e-9 || Math.abs(s0) > 1e-9) q15.level.push(tag + ' -> ' + r.toFixed(2)); continue; }
      if (Math.abs(s - h0 / L) < 1e-9 || Math.abs(s0 - h0 / L) < 1e-9) { q15.held++; continue; }
      if (r < own ? !(s < s0) : !(s > s0)) q15.order.push(tag + ' -> ' + r.toFixed(2) + ' falls ' + s.toFixed(3) + ' vs ' + s0.toFixed(3));
    }
    for (const sci of [0, 100]) for (let k = 60; k < 160; k++) {
      const r = k / 100, Ls = sum(M.yearsByStage(Y, r, own, sci / 100, 0));
      const p1 = T.arc(age, own, Ls, r), p2 = T.arc(age, own, Ls, r + 0.01);
      if (!p1) continue;
      p1.forEach((q, i) => { q15.step = Math.max(q15.step, Math.abs(q.health - p2[i].health)); });
    }
  }
  ok(q14.n === 57, 'Q14 people with an engine number today: ' + q14.n + ' of 66 (57 as the plan measured)');
  ok(!q14.tan.length, 'Q14 today\'s line leaves the dot within 5° on screen of the blue line\'s fall (largest ' + q14.worstTan.toFixed(1) + '°)' + show(q14.tan));
  ok(!q14.chord.length, 'Q14 its first drawn half year is within 5° of the blue line for every line of 10 years or more (largest ' + q14.worstChord.toFixed(1) + '°)' + show(q14.chord));
  ok(!q14.band.length, 'Q14 today\'s line is never both 0.3 above and 0.3 below the band for today\'s pace' + show(q14.band));
  ok(q15.n > 0 && !q15.order.length, 'Q15 a slower chosen pace falls less at first than today\'s line, a faster one more (' + q15.n + ' lines, ' + q15.held + ' held by h0 / L)' + show(q15.order));
  ok(!q15.level.length, 'Q15 at 28 and under (the blue line not yet falling) both lines start level, as plan 44 decides' + show(q15.level));
  ok(q15.step <= 0.3, 'Q15 one 0.01 step of pace at the same years moves no point by more than 0.3 (largest ' + q15.step.toFixed(3) + ')');
}

/* ---------- Q11, Q12: the edges ---------- */
console.log('--- Q11, Q12 the edges');
if (hasArc) {
  [[85, 1.40], [90, 1.00]].forEach(([a0, r0]) => {
    const Y = setPerson(M, 3, a0, 'F', null, r0, r0, 0).you, Lr = sum(M.yearsByStage(Y, r0, r0, 0)), Lc = sum(M.yearsByStage(Y, 0.85, r0, 0, 0));
    const ref = T.arc(a0, r0, Lr, r0), cho = T.arc(a0, r0, Lc, 0.85), endOk = (p, L) => !!p && Math.abs(p[p.length - 1].age - Math.min(120, a0 + L)) <= 0.01 && (a0 + L > 120 || Math.abs(p[p.length - 1].health) <= 0.05);
    ok(E.interpolateHealthForRate(a0, r0) === null && !!ref && !!cho && ref[0].health === 50 && cho[0].health === 50 && endOk(ref, Lr) && endOk(cho, Lc),
      'Q11 age ' + a0 + ' at ' + r0.toFixed(2) + '× (no engine number today): both lines start at 50 and end at ' + (a0 + Lr).toFixed(1) + ' and ' + (a0 + Lc).toFixed(1));
  });
  const nope = [NaN, undefined, null, 'x', Infinity, -3, 0, 0.4, 0.49];
  let threw = null;
  const got = nope.map(L => { try { return T.arc(52, 1.05, L, 0.9); } catch (e) { threw = e; return 'threw'; } });
  ok(!threw && got.every(x => x === null), 'Q12 L not a number or under 0.5 (' + nope.map(String).join(', ') + '): no line, no error' + (threw ? ': ' + threw.message : ''));
  ok(T.arc(52, 1.05, 0.5, 0.9) !== null && T.arc(52, 1.05, 0.5, 0.9).length === 2, 'Q12 L of exactly 0.5: today\'s point and the floor half a year on');
  const far = T.arc(100, 0.85, 40, 0.85), fl = far && far[far.length - 1];
  ok(!!fl && fl.age === 120 && fl.health > 0 && far.every(p => p.age <= 120), 'Q12 a0 + L past 120 (100 + 40): the last point is at the chart\'s edge, 120 (health ' + (fl ? fl.health.toFixed(1) : '-') + ')');
  ok([NaN, undefined].every(a => T.arc(a, 1.05, 30, 0.9) === null) && T.arc(52, NaN, 30, 0.9) === null && [NaN, undefined].every(v => T.arc(52, 1.05, 30, v) === null) && T.arc(120, 1.05, 10, 0.9) === null, 'Q12 a missing age, today\'s pace or the path\'s pace, or an age at the chart\'s edge: no line');
  const bare = { console }; bare.window = bare; vm.runInNewContext(trajSrc, bare);
  ok(bare.HDLV2HealthspanTimelineTraj.arc(52, 1.05, 30, 0.9) === null, 'Q12 without the chart engine on the page: no line, no error');
  ok(T.points(51, 1.00, 0.90).length > 2 && typeof T.generateOptimistic === 'function' && typeof T.generatePessimistic === 'function', 'the switch-off path keeps points() and the two copied generators');
}

/* ---------- the page: a small DOM, copied from test-call-1205.js (section T), with insertBefore added ---------- */
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const dec = s => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => (e[0] !== '#' ? (e in ENT ? ENT[e] : m) : String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1))));
function compound(s) {
  const t = { cls: [], at: [] };
  const rest = s.replace(/^[a-z][\w-]*|#[\w-]+|\.[\w-]+|\[[\w-]+(?:="[^"]*")?\]/gi, x => {
    if (x[0] === '#') t.id = x.slice(1);
    else if (x[0] === '.') t.cls.push(x.slice(1));
    else if (x[0] === '[') { const m = /^\[([\w-]+)(?:="([^"]*)")?\]$/.exec(x); t.at.push([m[1], m[2]]); }
    else t.tag = x.toLowerCase();
    return '';
  });
  if (rest) throw new Error('fake DOM: selector not supported: ' + s);
  return e => e.nodeType === 1 && (!t.tag || e.tagName.toLowerCase() === t.tag) && (!t.id || e.getAttribute('id') === t.id)
    && t.cls.every(c => (' ' + (e.getAttribute('class') || '') + ' ').includes(' ' + c + ' '))
    && t.at.every(([k, v]) => (v === undefined ? e.getAttribute(k) !== null : e.getAttribute(k) === v));
}
function matcher(sel) {
  const groups = sel.split(',').map(g => g.trim().split(/\s+/).map(compound));
  return e => groups.some(parts => {
    if (!parts[parts.length - 1](e)) return false;
    let i = parts.length - 2;
    for (let a = e.parentNode; a && i >= 0; a = a.parentNode) if (parts[i](a)) i--;
    return i < 0;
  });
}
const VOID = /^(area|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/;
class Nd {
  constructor(doc, tag, data) {
    this.doc = doc; this.tagName = tag; this.nodeType = tag ? 1 : 3; this.data = data;
    this.attrs = []; this.childNodes = []; this.parentNode = null; this.val = null;
    const st = { cssText: '', setProperty(k, v) { st[k] = v; } };
    this.style = st;
  }
  get children() { return this.childNodes.filter(c => c.nodeType === 1); }
  setAttribute(k, v) { const a = this.attrs.find(x => x[0] === k); if (a) a[1] = String(v); else this.attrs.push([k, String(v)]); this.doc.writes.push(this); this.doc.keys.push([this, k]); }
  getAttribute(k) { const a = this.attrs.find(x => x[0] === k); return a ? a[1] : null; }
  removeAttribute(k) { this.attrs = this.attrs.filter(x => x[0] !== k); this.doc.writes.push(this); this.doc.keys.push([this, k]); }
  hasAttribute(k) { return this.getAttribute(k) !== null; }
  cloneNode(deep) { const c = new Nd(this.doc, this.tagName, this.data); c.attrs = this.attrs.map(a => a.slice()); c.style.cssText = this.style.cssText; if (deep) this.childNodes.forEach(x => c.appendChild(x.cloneNode(true))); return c; }
  replaceChild(n, o) { const i = this.childNodes.indexOf(o); if (i < 0) throw new Error('fake DOM: not a child'); if (n.parentNode) n.parentNode.removeChild(n); this.childNodes[this.childNodes.indexOf(o)] = n; n.parentNode = this; o.parentNode = null; return o; }
  appendChild(c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; this.childNodes.push(c); return c; }
  // added for plan 43: as the DOM's own, a null reference appends
  insertBefore(c, ref) { if (ref == null) return this.appendChild(c); const i = this.childNodes.indexOf(ref); if (i < 0) throw new Error('fake DOM: not a child'); if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; this.childNodes.splice(this.childNodes.indexOf(ref), 0, c); return c; }
  removeChild(c) { this.childNodes = this.childNodes.filter(x => x !== c); c.parentNode = null; return c; }
  clear() { this.childNodes.forEach(c => { c.parentNode = null; }); this.childNodes = []; }
  get textContent() { return this.nodeType === 3 ? this.data : this.childNodes.map(c => c.textContent).join(''); }
  set textContent(s) { this.clear(); if (String(s) !== '') this.appendChild(new Nd(this.doc, null, String(s))); }
  set innerHTML(h) { this.clear(); parse(this, String(h)); }
  get value() { return this.val !== null ? this.val : this.getAttribute('value') || ''; }
  set value(v) { this.val = String(v); }
  get min() { return this.getAttribute('min'); }
  get max() { return this.getAttribute('max'); }
  get open() { return this.getAttribute('open') !== null; }
  set open(v) { if (v) this.setAttribute('open', ''); else this.removeAttribute('open'); }
  get hidden() { return this.getAttribute('hidden') !== null; }
  set hidden(v) { if (v) this.setAttribute('hidden', ''); else this.removeAttribute('hidden'); }
  get dataset() { const o = {}; this.attrs.forEach(([k, v]) => { if (k.indexOf('data-') === 0) o[k.slice(5).replace(/-(\w)/g, (m, c) => c.toUpperCase())] = v; }); return o; }
  get classList() {
    const list = () => (this.getAttribute('class') || '').split(/\s+/).filter(Boolean);
    const add = c => { if (!list().includes(c)) this.setAttribute('class', list().concat(c).join(' ')); }, remove = c => this.setAttribute('class', list().filter(x => x !== c).join(' '));
    return { contains: c => list().includes(c), add, remove, toggle: (c, on) => { on = on === undefined ? !list().includes(c) : !!on; if (on) add(c); else remove(c); return on; } };
  }
  querySelectorAll(sel) { const m = matcher(sel), out = []; (function walk(e) { e.childNodes.forEach(c => { if (c.nodeType === 1) { if (m(c)) out.push(c); walk(c); } }); })(this); return out; }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  closest(sel) { const m = matcher(sel); for (let e = this; e && e.nodeType === 1; e = e.parentNode) if (m(e)) return e; return null; }
  focus() {}
  addEventListener() {}
}
function parse(into, html) {
  const stack = [into], re = /<!--[\s\S]*?-->|<\/([\w-]+)\s*>|<([\w-]+)((?:\s+[^\s"'>\/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*(\/?)>|([^<]+)/g;
  for (let m; (m = re.exec(html));) {
    const top = stack[stack.length - 1];
    if (m[1]) { const i = stack.map(e => e.tagName).lastIndexOf(m[1].toLowerCase()); if (i > 0) stack.length = i; }
    else if (m[2]) {
      const e = new Nd(into.doc, m[2].toLowerCase());
      for (const a of m[3].matchAll(/([^\s"'>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) e.setAttribute(a[1], dec(a[2] != null ? a[2] : a[3] != null ? a[3] : a[4] != null ? a[4] : ''));
      top.appendChild(e);
      if (!m[4] && !VOID.test(e.tagName)) stack.push(e);
    } else if (m[5]) top.appendChild(new Nd(into.doc, null, dec(m[5])));
  }
  if (stack.length > 1) throw new Error('fake DOM: <' + stack[stack.length - 1].tagName + '> left open');
}
function makeDoc() {
  const doc = { writes: [], keys: [], readyState: 'complete', addEventListener() {} };
  doc.body = new Nd(doc, 'body');
  doc.createElement = t => new Nd(doc, String(t).toLowerCase());
  doc.createElementNS = (ns, t) => new Nd(doc, t);
  doc.getElementById = id => doc.body.querySelector('#' + id);
  doc.querySelector = s => doc.body.querySelector(s);
  return doc;
}
const escA = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ser = (e, skip) => (e.nodeType === 3 ? escA(e.data) : '<' + e.tagName + e.attrs.map(([k, v]) => ' ' + k + '="' + escA(v) + '"').join('')
  + (e.style.cssText ? ' style="' + escA(e.style.cssText) + '"' : '') + '>' + e.childNodes.filter(c => !skip.includes(c)).map(c => ser(c, skip)).join('') + '</' + e.tagName + '>');
function frames(ctx, reduced) {
  let id = 0, ts = 0;
  const q = new Map();
  ctx.requestAnimationFrame = cb => { q.set(++id, cb); return id; };
  ctx.cancelAnimationFrame = i => { q.delete(i); };
  ctx.matchMedia = m => ({ matches: !!reduced && m === '(prefers-reduced-motion: reduce)' });
  return {
    pending: () => q.size,
    step() { const cbs = [...q.values()]; q.clear(); ts += 120; cbs.forEach(cb => cb(ts)); },
    settle() { for (let k = 0; k < 20 && q.size; k++) this.step(); }
  };
}
function bootPage(cfg, reduced) {
  const doc = makeDoc(), ctx = { document: doc, console, location: { hash: '', search: '' }, HDLV2_HT: cfg };
  ctx.window = ctx;
  const F = frames(ctx, reduced), rootEl = doc.createElement('div');
  rootEl.setAttribute('id', 'hdlv2-ht-root-v2');
  doc.body.appendChild(rootEl);
  vm.runInNewContext(modelSrc, ctx);
  vm.runInNewContext(engineSrc, ctx);
  const calls = [], render = ctx.HDLTrajectoryChart.render;
  ctx.HDLTrajectoryChart.render = (el, o) => { calls.push(Object.assign({}, o)); return render(el, o); };
  vm.runInNewContext(trajSrc, ctx);
  vm.runInNewContext(viewSrc, ctx);
  const $ = s => rootEl.querySelector(s);
  return { ctx, doc, F, calls, $, cfg, root: rootEl, box: $('#htv2-traj-box'), T: ctx.HDLV2HealthspanTimelineTraj, V: ctx.HDLV2HealthspanTimelineV2, E: ctx.HDLTrajectoryChart };
}
const tryBoot = (cfg, reduced) => { try { return { P: bootPage(cfg, reduced) }; } catch (e) { return { err: e }; } };
const OFFER = { line: 'Your loved ones unlock with the full report.', button: 'Get the full report', url: 'https://example.test/full-report' };
/** A made-up person's page data; the switch on unless o.two === false. */
const cfgOf = (age, sex, r0, o) => {
  o = o || {};
  return JSON.parse(JSON.stringify(Object.assign({ mode: o.mode || 'full', model: o.model || 3, show_science: true, title: 'Healthspan Timeline', offer: OFFER, store: 'hs-state-7',
    you: { name: 'Kim', born: M.NOW_Y - age, sex: sex, bio: Math.round(r0 * age * 10) / 10, rate0: r0, life_scores: [] } }, o.two === false ? {} : { traj_two_lines: true })));
};
const VIEW_OWN = '[data-ht="with-changes"],[data-ht="without-changes"],[data-ht="with-changes-key"],[data-ht="without-changes-key"],[data-ht="new-path-label"],[data-ht="new-path"],[data-ht="new-path-key"]';
const drawn = P => P.box.childNodes.map(c => ser(c, P.box.querySelectorAll(VIEW_OWN))).join(''); // the engine's own markup
const W = P => P.box.querySelector('[data-ht="with-changes"]'), WO = P => P.box.querySelector('[data-ht="without-changes"]');
const lab = P => P.box.querySelector('[data-ht="new-path-label"]');
const seen = P => !!lab(P) && lab(P).getAttribute('display') !== 'none';
const keyWords = P => { const k = P.box.querySelector('[data-hdl="legend"]'); return k ? k.children.map(c => c.textContent) : []; };
const writesTo = (P, el, from) => P.doc.writes.slice(from).filter(e => e === el).length;
const preset = (P, v) => P.root.querySelectorAll('.htv2-preset').find(b => +b.dataset.r === v);
const press = (P, v) => { P.$('.htv2-presets').onclick({ target: preset(P, v).querySelector('b') }); P.F.settle(); };
const slide = (P, v) => { const r = P.$('#htv2-rate'); r.value = String(v); r.oninput(); };
const science = (P, v) => { const f = P.$('#htv2-fs'); f.value = String(v); f.oninput(); };
const wait = (P, d) => P.$('#htv2-wgrid').onclick({ target: P.root.querySelectorAll('.htv2-wbtn').find(x => x.dataset.d === String(d)) });
const arcD = (P, L, pace) => { const f = P.V.figures(); return P.T.pathD(P.T.arc(f.age, f.r0, L, pace)); }; // the view's own age and today's pace
const lastXY = d => { const m = d.match(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/); return m ? m[1] + ',' + m[2] : ''; };
const atXY = (P, age, h) => { const p = P.T.xy({ age, health: h }); return p.x.toFixed(1) + ',' + p.y.toFixed(1); };

/* ---------- Q5, Q10, U1: Demo Buyer's case (52, F, 1.05x, model 3), the switch on ---------- */
console.log('--- Q5, Q10 the page, switch on, 52 F 1.05x model 3');
const a = tryBoot(cfgOf(52, 'F', 1.05)), A = a.P;
ok(!!A && !!A.box, 'the view boots with the switch on' + (a.err ? ': ' + a.err.message : ''));
if (A && A.box && hasArc) {
  const F0 = A.V.figures();
  ok(A.calls.length === 1 && A.calls[0].showProjections === false && A.calls[0].chronoAge === 52 && A.calls[0].agingRate === 1.05 && A.calls[0].showBands === true,
    'the engine is drawn once, without its own projections (' + JSON.stringify(A.calls[0]) + ')');
  ok(!A.box.querySelector('[data-hdl="optimistic-line"],[data-hdl="pessimistic-line"],[data-hdl="green-callout"],[data-hdl="red-callout"],[data-hdl="optimistic-peak"]'),
    'none of the engine\'s projections, callouts or "Peak" is drawn');
  ok(!!WO(A) && WO(A).getAttribute('d') === arcD(A, F0.rtot, F0.r0) && WO(A).getAttribute('d') !== '', 'Q5 today\'s settings: "Without Changes" is drawn, the arc to 52 + ' + F0.rtot.toFixed(1) + ' (today\'s path)');
  ok(!!W(A) && W(A).getAttribute('d') === '' && A.F.pending() === 0, 'Q5 today\'s settings: "With Changes" is empty, no frame runs');
  ok(!(A.box.getAttribute('class') || '').includes('is-new-pace') && !A.box.querySelector('[data-ht="new-path"]') && !A.box.querySelector('[data-ht="new-path-key"]') && !seen(A),
    'Q5 no is-new-pace, no teal new-path line or key, the label hidden');
  // the two lines take the engine's own two styles, read from the engine's own drawing with its projections
  const d2 = makeDoc(), c2 = { document: d2, console }; c2.window = c2; vm.runInNewContext(engineSrc, c2);
  const div = d2.createElement('div'); c2.HDLTrajectoryChart.render(div, { chronoAge: 52, agingRate: 1.05, showBands: true, showProjections: true });
  const STYLE = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'opacity', 'filter'];
  const same = (mine, theirs) => !!mine && !!theirs && STYLE.every(k => mine.getAttribute(k) === theirs.getAttribute(k) && mine.getAttribute(k) !== null);
  ok(same(W(A), div.querySelector('[data-hdl="optimistic-line"]')), 'U1 "With Changes" in the engine\'s own green dashed style (' + STYLE.map(k => W(A).getAttribute(k)).join(', ') + ')');
  ok(same(WO(A), div.querySelector('[data-hdl="pessimistic-line"]')), 'U1 "Without Changes" in the engine\'s own red dashed style (' + STYLE.map(k => WO(A).getAttribute(k)).join(', ') + ')');
  const svg = A.box.querySelector('svg'), kids = svg.childNodes, user = A.box.querySelector('[data-hdl="user-line"]');
  ok(kids.indexOf(W(A)) < kids.indexOf(user) && kids.indexOf(WO(A)) < kids.indexOf(user) && kids.indexOf(lab(A)) === kids.length - 1,
    'U1 both lines sit under today\'s blue line and dot, as the engine stacks its own; the label on top');
  ok(['url(#hdl-hero-greenGlow)', 'url(#hdl-hero-redGlow)'].every(u => svg.querySelector('#' + u.slice(5, -1))), 'U1 the two glows the lines name are in the engine\'s own defs');
  // Q10 the key
  ok(keyWords(A).join(' | ') === 'Your Trajectory | Population Avg | With Changes | Without Changes', 'Q10 the key reads: ' + keyWords(A).join(', '));
  const eKey = div.querySelector('[data-hdl="legend"]').children, mine = ['with-changes-key', 'without-changes-key'].map(k => A.box.querySelector('[data-ht="' + k + '"]'));
  const bareSer = e => ser(e, []).replace(/ data-ht="[^"]*"/, '');
  ok(mine.every(Boolean) && bareSer(mine[0]) === ser(eKey[2], []) && bareSer(mine[1]) === ser(eKey[3], []), 'Q10 the two key items are the engine\'s own, mark and words');
  ok(A.$('#htv2-traj-sum').textContent === 'Today\'s path at 1.05×: ' + F0.rtot.toFixed(0) + ' years, ' + F0.ref[0].toFixed(0) + ' green.', 'the summary at today\'s settings: ' + A.$('#htv2-traj-sum').textContent);

  // U1: the slider moves the chosen line, today's stays
  const before = drawn(A), w0 = A.doc.writes.length, refD = WO(A).getAttribute('d');
  slide(A, 0.9);
  ok(A.F.pending() === 1 && W(A).getAttribute('d') === '', 'U1 the slider at 0.90×: one frame asked for, nothing drawn before it');
  A.F.settle();
  let F = A.V.figures();
  ok(W(A).getAttribute('d') === arcD(A, F.tot, F.r) && W(A).getAttribute('d') !== '', 'U1 "With Changes" glides to the arc to 52 + ' + F.tot.toFixed(1) + ' (the panel\'s years)');
  ok(WO(A).getAttribute('d') === refD && writesTo(A, WO(A), w0) === 0, 'U1 "Without Changes" stays: nothing written to it');
  ok(W(A).getAttribute('d').indexOf('M' + atXY(A, 52, todayH(52, 1.05)) + ' ') === 0 && refD.indexOf('M' + atXY(A, 52, todayH(52, 1.05)) + ' ') === 0, 'Q1 on the page both lines start at today\'s dot');
  const dot = A.box.querySelectorAll('[data-hdl="anchor-dot"]')[0];
  ok((+dot.getAttribute('cx')).toFixed(1) + ',' + (+dot.getAttribute('cy')).toFixed(1) === atXY(A, 52, todayH(52, 1.05)), 'Q1 today\'s dot is where both lines start');
  // Q10 the label rides the chosen line, the chosen pace's words
  const labelOn = (v, up) => {
    const pts = A.T.arc(52, 1.05, A.V.figures().tot, v), mid = A.T.xy(pts[Math.floor(pts.length / 2)]), g = lab(A), tie = g.querySelector('line'), rect = g.querySelector('rect');
    const cy = +rect.getAttribute('y') + 12;
    ok(seen(A) && g.querySelector('text').textContent === A.E.rateLabel(v) && Math.abs(+tie.getAttribute('x2') - mid.x) < 0.06 && Math.abs(+tie.getAttribute('y2') - mid.y) < 0.06 && (up ? cy < mid.y : cy > mid.y),
      'Q10 at ' + v.toFixed(2) + '× the label reads "' + g.querySelector('text').textContent + '" and ties to the chosen line\'s middle point, ' + (up ? 'above' : 'below') + ' it');
  };
  labelOn(0.9, true);
  ok(/ New path at 0\.90×: \d+ years left, \d+ of them green\.$/.test(A.$('#htv2-traj-sum').textContent), 'the summary names the chosen path: ' + A.$('#htv2-traj-sum').textContent);
  // the four paths
  const ds = [0.7, 0.85, 1, 1.25].map(v => { press(A, v); const f = A.V.figures(); return { v, ok: W(A).getAttribute('d') === arcD(A, f.tot, f.r) && W(A).getAttribute('d') !== '' && seen(A), tot: f.tot }; });
  ok(ds.every(o => o.ok) && writesTo(A, WO(A), w0) === 0, 'U1 Optimal, Healthy, Average, Poor: "With Changes" is the arc to each path\'s years (' + ds.map(o => (52 + o.tot).toFixed(1)).join(', ') + '); "Without Changes" never written');
  labelOn(1.25, true); // plan 47 (on purpose): the label sits above both dashed lines on a faster path too (test-plan47-chart.js Y2)
  // mid-move press takes over
  A.$('.htv2-presets').onclick({ target: preset(A, 0.85).querySelector('b') }); A.F.step();
  A.$('.htv2-presets').onclick({ target: preset(A, 0.7).querySelector('b') });
  ok(A.F.pending() === 1, 'U1 a path pressed mid-move takes over: one frame pending');
  A.F.settle();
  ok(W(A).getAttribute('d') === arcD(A, A.V.figures().tot, A.V.figures().r), 'U1 and ends on its own arc');
  // back to today
  slide(A, 1.05); A.F.settle(); // plan 45: no reset button; the slider back on today's pace
  ok(W(A).getAttribute('d') === '' && !seen(A) && WO(A).getAttribute('d') === refD, 'U4 the slider back at today\'s pace: one line again, the label hidden');
  slide(A, 0.8); A.F.settle(); slide(A, 1.05); A.F.settle();
  ok(W(A).getAttribute('d') === '' && !seen(A), 'U4 the slider back at today\'s 1.05×: one line');
  // science at today's pace draws the chosen line, and the summary says so
  science(A, 100); A.F.settle(); F = A.V.figures();
  ok(Math.abs(F.tot - F.rtot) >= 0.05 && W(A).getAttribute('d') === arcD(A, F.tot, F.r) && / New path at 1\.05× with future science: /.test(A.$('#htv2-traj-sum').textContent),
    'Q7 future science at today\'s pace: "With Changes" draws (52 + ' + F.tot.toFixed(1) + ') and the summary names it: ' + A.$('#htv2-traj-sum').textContent);
  science(A, 0); A.F.settle();
  ok(W(A).getAttribute('d') === '' && !/New path/.test(A.$('#htv2-traj-sum').textContent), 'U4 science back at off: one line, the summary today\'s path only');
  ok(A.box.querySelectorAll('[data-ht="new-path-label"]').length === 1 && A.box.querySelectorAll('[data-ht="with-changes"]').length === 1 && A.box.querySelectorAll('[data-ht="without-changes"]').length === 1, 'one label and one of each line, never two');
  ok(A.calls.length === 1 && drawn(A) === before, 'Q6 every element the engine drew is byte-identical after every move; one render call');
}

/* ---------- Q5: equal years at a different pace ---------- */
// The page's person carries a biological age (cfgOf: age x pace), so G6's flat years at 85, 0.85× (a person with none)
// do not hold here; at 70, 1.40× -> 1.30× this person's years are equal (run 2, second session).
{
  const b = tryBoot(cfgOf(70, 'F', 1.40)), B = b.P;
  if (B && B.box && hasArc) {
    let err = null;
    try { slide(B, 1.3); B.F.settle(); } catch (e) { err = e; }
    const F = B.V.figures();
    ok(!err && Math.abs(F.r - F.r0) >= 0.005 && Math.abs(F.tot - F.rtot) < 0.05 && W(B).getAttribute('d') === arcD(B, F.tot, F.r) && W(B).getAttribute('d') !== '' && WO(B).getAttribute('d') !== '' && seen(B),
      'Q5 equal years at a different pace (70, 1.40× -> 1.30×, ' + F.tot.toFixed(1) + ' and ' + F.rtot.toFixed(1) + ' years): both lines drawn, no error' + (err ? ': ' + err.message : ''));
  } else ok(false, 'Q5 the 70, 1.40× page boots' + (b.err ? ': ' + b.err.message : ''));
}

/* ---------- Q7, Q8: model 3, reduced motion; science and the wait move the chosen line's end ---------- */
console.log('--- Q7, Q8 reduced motion, science and the wait');
{
  const c = tryBoot(cfgOf(52, 'F', 1.05), true), C = c.P;
  ok(!!C && !!C.box, 'the view boots with reduced motion' + (c.err ? ': ' + c.err.message : ''));
  if (C && C.box && hasArc) {
    const a0 = 52, end = f => atXY(C, Math.min(120, a0 + f.tot), a0 + f.tot <= 120 ? 0 : C.T.arc(a0, 1.05, f.tot, f.r).slice(-1)[0].health);
    slide(C, 0.85);
    let F = C.V.figures();
    ok(C.F.pending() === 0 && W(C).getAttribute('d') === arcD(C, F.tot, F.r), 'Q8 reduced motion: the slider sets "With Changes" at once, no frame');
    const tots = [F.tot];
    science(C, 100); F = C.V.figures(); tots.push(F.tot);
    ok(C.F.pending() === 0 && W(C).getAttribute('d') === arcD(C, F.tot, F.r) && lastXY(W(C).getAttribute('d')) === end(F) && tots[1] !== tots[0],
      'Q7 future science "wild": the chosen line\'s end moves from ' + (a0 + tots[0]).toFixed(1) + ' to ' + Math.min(120, a0 + F.tot).toFixed(1) + ' (a0 + F.tot)');
    wait(C, 5); F = C.V.figures(); tots.push(F.tot);
    ok(C.F.pending() === 0 && W(C).getAttribute('d') === arcD(C, F.tot, F.r) && lastXY(W(C).getAttribute('d')) === end(F) && tots[2] !== tots[1],
      'Q7 a 5-year wait: the end moves again, to ' + Math.min(120, a0 + F.tot).toFixed(1));
    science(C, 0); wait(C, 0); F = C.V.figures();
    ok(C.F.pending() === 0 && W(C).getAttribute('d') === arcD(C, F.tot, F.r), 'Q7 both back: the line is the 0.85× arc again');
    C.$('.htv2-presets').onclick({ target: preset(C, 1).querySelector('b') });
    ok(C.F.pending() === 0 && W(C).getAttribute('d') === arcD(C, C.V.figures().tot, C.V.figures().r), 'Q8 reduced motion: a path button sets the line at once');
    slide(C, C.V.figures().r0);
    ok(C.F.pending() === 0 && W(C).getAttribute('d') === '' && !seen(C), 'Q8 reduced motion: the slider back at today\'s pace takes the line away at once');
  }
}

/* ---------- Q9: the free view ---------- */
console.log('--- Q9 the free view');
{
  const f = tryBoot(Object.assign(cfgOf(51, 'F', 1.00, { mode: 'preview' }), { you: undefined })), Fv = f.P; // the open page, no person (plan 54, E1)
  ok(!!Fv && !!Fv.box, 'the free view boots with the switch on' + (f.err ? ': ' + f.err.message : ''));
  if (Fv && Fv.box && hasArc) {
    const F = Fv.V.figures();
    ok(!!WO(Fv) && WO(Fv).getAttribute('d') === arcD(Fv, F.rtot, F.r0) && !W(Fv) && !lab(Fv) && !Fv.box.querySelector('[data-ht="with-changes-key"],[data-ht="new-path"]'),
      'Q9 the free view: today\'s line only; no chosen line, label or key item in the chart');
    ok(keyWords(Fv).join(' | ') === 'Your Trajectory | Population Avg | Without Changes', 'Q9 its key: ' + keyWords(Fv).join(', '));
    slide(Fv, 0.8); Fv.F.settle();
    ok(!W(Fv) && WO(Fv).getAttribute('d') === arcD(Fv, F.rtot, F.r0), 'Q9 a pace move draws no chosen line');
    const sx = Fv.$('#htv2-y-sex'); sx.value = 'M'; sx.onchange({ target: sx }); Fv.F.settle();
    const F2 = Fv.V.figures();
    ok(Fv.calls.length === 1 && F2.rtot !== F.rtot && WO(Fv).getAttribute('d') === arcD(Fv, F2.rtot, F2.r0), 'Q9 a new sex changes today\'s years (' + F.rtot.toFixed(1) + ' -> ' + F2.rtot.toFixed(1) + '): today\'s line follows, the engine is not drawn again');
    const born = Fv.$('#htv2-y-born'); born.value = String(M.NOW_Y - 60); born.onchange({ target: born });
    ok(Fv.calls.length === 2 && Fv.calls[1].showProjections === false && WO(Fv).getAttribute('d') === arcD(Fv, Fv.V.figures().rtot, Fv.V.figures().r0) && Fv.box.querySelectorAll('[data-ht="without-changes"]').length === 1,
      'Q9 a new year of birth draws the chart again at 60, with today\'s line from the new dot');
  }
}

/* ---------- Q11: no engine number today ---------- */
console.log('--- Q11 the page, no engine number today');
[[85, 1.40], [90, 1.00]].forEach(([age, r0]) => {
  const g = tryBoot(cfgOf(age, 'F', r0)), G = g.P;
  if (!G || !G.box || !hasArc) { ok(false, 'Q11 the ' + age + ', ' + r0.toFixed(2) + '× page boots' + (g.err ? ': ' + g.err.message : '')); return; }
  slide(G, 0.85); G.F.settle();
  const F = G.V.figures(), start = 'M' + atXY(G, age, 50) + ' ', dot = G.box.querySelectorAll('[data-hdl="anchor-dot"]')[0];
  ok((+dot.getAttribute('cy')).toFixed(1) === atXY(G, age, 50).split(',')[1] && WO(G).getAttribute('d').indexOf(start) === 0 && W(G).getAttribute('d').indexOf(start) === 0
    && WO(G).getAttribute('d') === arcD(G, F.rtot, F.r0) && W(G).getAttribute('d') === arcD(G, F.tot, F.r),
  'Q11 age ' + age + ' at ' + r0.toFixed(2) + '×: the engine\'s dot at 50, both lines start there and end at ' + (age + F.rtot).toFixed(1) + ' and ' + Math.min(120, age + F.tot).toFixed(1));
});

/* ---------- Q16 (plan 44): the label clears the pace box, today's dot and the plot's edge ---------- */
console.log('--- Q16 the label, switch on: ages 30-95 x paces 0.70-1.60 x chosen 0.60-1.60 by 0.02 x science off, wild');
{
  const box = el => ({ x: +el.getAttribute('x'), y: +el.getAttribute('y'), w: +el.getAttribute('width'), h: +el.getAttribute('height') });
  const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const res = { cases: 0, pages: 0, badge: [], dot: [], out: [], tie: [], boot: [] };
  for (const age of [30, 40, 52, 60, 70, 80, 85, 90, 95]) for (const own of [0.70, 0.85, 1.05, 1.10, 1.25, 1.40, 1.60]) {
    const g = tryBoot(Object.assign(cfgOf(age, 'F', own), { bars_v2: true }), true), P = g.P, tag = age + '/' + own.toFixed(2);
    if (!P || !P.box || !hasArc) { res.boot.push(tag + (g.err ? ' ' + g.err.message : '')); continue; }
    res.pages++;
    const B = P.T.TRAJ, plot = { x: B.left, y: B.top, w: B.w, h: B.h }, badge = box(P.box.querySelector('[data-hdl="badge"] rect'));
    const d = P.box.querySelectorAll('[data-hdl="anchor-dot"]')[0], dot = { x: +d.getAttribute('cx') - 8, y: +d.getAttribute('cy') - 8, w: 16, h: 16 };
    for (const sci of [0, 100]) {
      science(P, sci);
      for (let k = 60; k <= 160; k += 2) {
        slide(P, k / 100);
        if (!seen(P)) continue;
        res.cases++;
        const L = lab(P), r = box(L.querySelector('rect')), tie = L.querySelector('line'), at = tag + ' sci ' + sci + ' -> ' + (k / 100).toFixed(2);
        if (hit(r, badge)) res.badge.push(at);
        if (hit(r, dot)) res.dot.push(at);
        if (r.x < plot.x || r.y < plot.y || r.x + r.w > plot.x + plot.w || r.y + r.h > plot.y + plot.h) res.out.push(at);
        const tx = +tie.getAttribute('x1'), ty = +tie.getAttribute('y1'), onEdge = v => Math.abs(ty - v) < 0.06;
        if (!(tx >= r.x - 0.06 && tx <= r.x + r.w + 0.06 && (onEdge(r.y) || onEdge(r.y + r.h)))) res.tie.push(at);
      }
    }
  }
  ok(!res.boot.length && res.pages === 63, 'Q16 all 63 pages boot (' + res.pages + ')' + show(res.boot));
  // 6,369 settings: the planner's 6,390 less 21 at today's pace where future science adds under 0.05 years (one line)
  ok(res.cases === 6369 && !res.badge.length, 'Q16 the label never meets the engine\'s pace box (' + res.cases + ' settings with a label)' + show(res.badge));
  ok(!res.dot.length, 'Q16 the label never meets the 16 x 16 square on today\'s dot' + show(res.dot));
  ok(!res.out.length, 'Q16 the label lies inside the plot box' + show(res.out));
  ok(!res.tie.length, 'Q16 the tie\'s label end is on the label\'s edge' + show(res.tie));
}

/* ---------- Q6: the switch off is build 42's page ---------- */
console.log('--- Q6 the switch off');
{
  const o = tryBoot(cfgOf(52, 'F', 1.05, { two: false })), O = o.P;
  ok(!!O && !!O.box && O.calls.length === 1 && O.calls[0].showProjections === true && !!O.box.querySelector('[data-ht="new-path"]') && !O.box.querySelector('[data-ht="with-changes"],[data-ht="without-changes"],[data-ht="with-changes-key"],[data-ht="without-changes-key"]'),
    'Q6 switch off: the engine draws its projections, the teal new-path line is there, none of this plan\'s elements' + (o.err ? ': ' + o.err.message : ''));
  if (O && O.box) {
    slide(O, 0.85); O.F.settle();
    ok((O.box.getAttribute('class') || '').includes('is-new-pace') && O.box.querySelector('[data-ht="new-path"]').getAttribute('d') === O.T.pathD(O.T.points(52, 1.05, 0.85)), 'Q6 switch off, a new pace: build 42\'s fade class and its line');
    // plan 42's place for the label, worked out here: centred on the line's middle point, 25 above a slower path, 22
    // below a faster one, kept inside the plot; the tie from the label's edge straight down or up to the point
    [0.85, 1.25].forEach(v => {
      slide(O, v); O.F.settle();
      const B = O.T.TRAJ, pts = O.T.points(52, 1.05, v), p = O.T.xy(pts[Math.floor(pts.length / 2)]), up = v < 1.05;
      const cx = Math.max(B.left + 100, Math.min(B.left + B.w - 100, p.x)), cy = Math.max(B.top + 12, Math.min(B.top + B.h - 12, p.y + (up ? -25 : 22)));
      const g = lab(O), rect = g.querySelector('rect'), tie = g.querySelector('line'), words = g.querySelector('text');
      const want = [rect.getAttribute('x') === (cx - 100).toFixed(1), rect.getAttribute('y') === (cy - 12).toFixed(1), words.getAttribute('x') === cx.toFixed(1),
        tie.getAttribute('x1') === p.x.toFixed(1), tie.getAttribute('y1') === (cy + (up ? 12 : -12)).toFixed(1), tie.getAttribute('x2') === p.x.toFixed(1)];
      ok(seen(O) && want.every(Boolean), 'Q6 switch off at ' + v.toFixed(2) + '×: the label is where plan 42 put it (box at ' + rect.getAttribute('x') + ',' + rect.getAttribute('y') + ')');
    });
  }
  const t1 = tryBoot(Object.assign(cfgOf(52, 'F', 1.05, { two: false }), { traj_two_lines: 1 })), T1 = t1.P;
  ok(!!T1 && !T1.box.querySelector('[data-ht="without-changes"]'), 'Q6 only a true switch counts (1 is not true): build 42\'s page');
  [['test-call-1205.js', 'N1-N8, T1-T4'], ['test-call-1205-traj.js', 'E1, T1, T2, T4']].forEach(([file, what]) => {
    const r = spawnSync(process.execPath, [path.join(__dirname, file)], { encoding: 'utf8' });
    const tail = (r.stdout.match(/SCENARIO: (\w+) \((\d+)\/(\d+)\)/) || []);
    ok(r.status === 0 && tail[1] === 'PASS', 'Q6 ' + file + ' (' + what + ') passes unchanged: ' + (tail[0] || 'no result'));
  });
}

ok(engineMd5() === ENGINE_MD5, 'Q6 ' + ENGINE + ' md5 still ' + ENGINE_MD5 + ' at the end');
finish();
