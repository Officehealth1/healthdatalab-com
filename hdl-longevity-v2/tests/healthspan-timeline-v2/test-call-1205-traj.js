#!/usr/bin/env node
/**
 * Plan 40 (A4 with review addendum item 1): the trajectory's new-path line,
 * assets/js/hdlv2-healthspan-timeline-traj.js. Runs the REAL shared chart engine
 * (assets/js/hdl-trajectory-chart-hero.js, never edited: the report page, the consultation and today's Timeline
 * draw from it) and the REAL new file in one vm, with a small fake DOM written here that does what render() calls:
 * createElementNS, createElement, setAttribute, appendChild, textContent, innerHTML = '', style.cssText and
 * querySelector by id, attribute or tag.
 *
 *   E1  render() gives the markup it gave at 4c8a73e, byte for byte (fixtures/engine-render-4c8a73e.json), for the
 *       three report inputs with the options its callers pass; the engine's md5 is pinned
 *   T1  ages 40, 51, 65 x today's paces 0.80-1.30 x targets 0.70-1.50: the line starts at today's point; none at
 *       today's own pace; its steepest half-year fall is never in the first 3 years (the check catches the old look's
 *       blend); a slower target is never below a faster one; the rise grows with the shift and is near 0 for a 0.01
 *       shift (the check catches the engine's rise keyed to today's pace); at the engine's own targets the copies are
 *       the engine's own lines; the plot box mirrors the engine's source
 *   T2  reduced motion and no requestAnimationFrame: d at once, no frame; motion ends exactly on the final d; a second
 *       move mid-tween cancels the first and starts where the line is; null folds into, and grows out of, today's point
 *   T4  (engine side) the tween writes to its own path only; every engine element is byte-identical after the moves;
 *       the engine's md5 is unchanged at the end
 *
 * Run:    node tests/healthspan-timeline-v2/test-call-1205-traj.js
 * Write:  node tests/healthspan-timeline-v2/test-call-1205-traj.js --write-fixture   (refused unless the engine is
 *         byte for byte the 4c8a73e file, by md5)
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

let PASS = 0, FAIL = 0;
const fails = [];
function ok(cond, label) { if (cond) PASS++; else { FAIL++; fails.push(label); } console.log((cond ? 'PASS  ' : 'FAIL  ') + label); }
function finish() {
  if (fails.length) console.log('\nFailed:\n  ' + fails.join('\n  '));
  console.log('\nSCENARIO: ' + (FAIL ? 'FAIL' : 'PASS') + ' (' + PASS + '/' + (PASS + FAIL) + ')');
  process.exit(FAIL ? 1 : 0);
}

const plugin = path.join(__dirname, '..', '..');
const ENGINE = 'assets/js/hdl-trajectory-chart-hero.js';
const TRAJ_FILE = 'assets/js/hdlv2-healthspan-timeline-traj.js';
const FIXTURE = path.join(__dirname, 'fixtures', 'engine-render-4c8a73e.json');
const ENGINE_MD5 = '68c935e2b50f4277353d8e4d2a03a584'; // the engine at 4c8a73e
const read = rel => { const f = path.join(plugin, rel); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''; };
const md5 = rel => crypto.createHash('md5').update(fs.readFileSync(path.join(plugin, rel))).digest('hex');
const engineSrc = read(ENGINE);
const trajSrc = read(TRAJ_FILE);
const modelSrc = read('assets/js/hdlv2-healthspan-timeline.js');
const draftSrc = read('assets/js/hdlv2-draft-report.js');
const NS = 'http://www.w3.org/2000/svg';

/* ---------- the fake DOM ---------- */
class El {
  constructor(tag, doc) { this.tagName = tag; this.doc = doc; this.attrs = []; this.children = []; this.text = null; this.parentNode = null; this.style = { cssText: '' }; }
  setAttribute(k, v) { const a = this.attrs.find(x => x[0] === k); if (a) a[1] = String(v); else this.attrs.push([k, String(v)]); this.doc.writes.push(this); }
  getAttribute(k) { const a = this.attrs.find(x => x[0] === k); return a ? a[1] : null; }
  appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
  removeChild(c) { this.children = this.children.filter(x => x !== c); c.parentNode = null; return c; }
  set textContent(s) { this.text = String(s); this.children = []; }
  get textContent() { return this.text !== null ? this.text : this.children.map(c => c.textContent).join(''); }
  set innerHTML(s) { if (s !== '') throw new Error('fake DOM: innerHTML is only ever cleared'); this.children = []; this.text = null; }
  querySelectorAll(sel) {
    const tests = sel.split(',').map(parseSel), out = [];
    (function walk(e) { e.children.forEach(c => { if (tests.some(t => t(c))) out.push(c); walk(c); }); })(this);
    return out;
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}
function parseSel(s) {
  s = s.trim();
  let m = /^\[([\w-]+)="([^"]*)"\]$/.exec(s);
  if (m) return e => e.getAttribute(m[1]) === m[2];
  m = /^#([\w-]+)$/.exec(s);
  if (m) return e => e.getAttribute('id') === m[1];
  if (/^[\w-]+$/.test(s)) return e => e.tagName === s;
  throw new Error('fake DOM: selector not supported: ' + s);
}
function makeDoc() {
  const doc = { writes: [] };
  doc.body = new El('body', doc);
  doc.createElementNS = (ns, tag) => { const e = new El(tag, doc); e.namespaceURI = ns; return e; };
  doc.createElement = tag => new El(tag, doc);
  doc.querySelector = sel => doc.body.querySelector(sel);
  return doc;
}
const escA = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function ser(e) {
  let a = e.attrs.map(([k, v]) => ' ' + k + '="' + escA(v) + '"').join('');
  if (e.style.cssText) a += ' style="' + escA(e.style.cssText) + '"';
  return '<' + e.tagName + a + '>' + (e.text !== null ? escA(e.text) : e.children.map(ser).join('')) + '</' + e.tagName + '>';
}

/** A fresh vm with the engine, the new file when it exists, and frames that run only when the test says. */
function boot(withTraj) {
  const doc = makeDoc();
  const ctx = { document: doc, console };
  ctx.window = ctx;
  vm.runInNewContext(engineSrc, ctx);
  if (withTraj && trajSrc) vm.runInNewContext(trajSrc, ctx);
  return { ctx, doc, E: ctx.HDLTrajectoryChart, T: ctx.HDLV2HealthspanTimelineTraj };
}
function frames(ctx, reduced) {
  let id = 0;
  const q = new Map(), F = { cancelled: [] };
  ctx.requestAnimationFrame = cb => { id++; q.set(id, cb); return id; };
  ctx.cancelAnimationFrame = i => { F.cancelled.push(i); q.delete(i); };
  ctx.matchMedia = m => ({ matches: !!reduced && m === '(prefers-reduced-motion: reduce)' });
  F.run = ts => { const cbs = [...q.values()]; q.clear(); cbs.forEach(cb => cb(ts)); return cbs.length; };
  F.pending = () => q.size;
  F.ids = () => [...q.keys()];
  return F;
}
// the three callers pass these options (checked against their source in E1)
const OPTIONS = { showBands: true, showProjections: true };
const CASES = [[40, 0.85], [51, 1.00], [70, 1.30]];
function renderCase(age, pace, bySelector) {
  const { doc, E } = boot(false);
  const box = doc.createElement('div');
  box.setAttribute('id', 'hdlv2-dr-trajectory-container');
  doc.body.appendChild(box);
  E.render(bySelector ? '#hdlv2-dr-trajectory-container' : box, Object.assign({ chronoAge: age, agingRate: pace }, OPTIONS));
  return box.children.map(ser).join('');
}

if (process.argv.includes('--write-fixture')) {
  if (md5(ENGINE) !== ENGINE_MD5) { console.error('Refused: ' + ENGINE + ' is not the 4c8a73e file (md5 ' + md5(ENGINE) + ').'); process.exit(1); }
  const out = {
    commit: '4c8a73e', engine: ENGINE, md5: ENGINE_MD5,
    options: OPTIONS,
    callers: ['assets/js/hdlv2-draft-report.js renderTrajectory (report page and consultation)', 'assets/js/hdlv2-healthspan-timeline.js renderTraj (old look)'],
    cases: CASES.map(([chronoAge, agingRate]) => ({ chronoAge, agingRate, html: renderCase(chronoAge, agingRate, true) })),
  };
  fs.writeFileSync(FIXTURE, JSON.stringify(out, null, 1) + '\n');
  console.log('Wrote ' + path.relative(plugin, FIXTURE) + ' (' + fs.statSync(FIXTURE).size + ' bytes)');
  process.exit(0);
}

/* ---------- E1: the shared engine draws as at 4c8a73e ---------- */
console.log('--- E1 the shared chart engine is untouched');
ok(md5(ENGINE) === ENGINE_MD5, 'E1 ' + ENGINE + ' md5 is ' + ENGINE_MD5 + ' (the 4c8a73e file)');
ok(/HDLTrajectoryChart\.render\('#hdlv2-dr-trajectory-container', \{\s*chronoAge: calc\.chronoAge,\s*agingRate: calc\.rate,\s*showBands: true,\s*showProjections: true\s*\}\)/.test(draftSrc),
  'E1 the report page and the consultation (hdlv2-draft-report.js renderTrajectory) pass chronoAge, agingRate, showBands: true, showProjections: true');
ok(modelSrc.includes('E.render(el, { chronoAge: age, agingRate: r0, showBands: true, showProjections: true })'),
  'E1 the old look (hdlv2-healthspan-timeline.js renderTraj) passes the same options');
const fixture = fs.existsSync(FIXTURE) ? JSON.parse(fs.readFileSync(FIXTURE, 'utf8')) : null;
ok(!!fixture && fixture.md5 === ENGINE_MD5 && fixture.cases.length === CASES.length, 'E1 the fixture exists and was taken from the 4c8a73e engine');
CASES.forEach(([age, pace], i) => {
  const bySel = renderCase(age, pace, true), byEl = renderCase(age, pace, false);
  ok(bySel === byEl, 'E1 age ' + age + ', pace ' + pace.toFixed(2) + ': a selector and an element draw the same markup');
  ok(!!fixture && fixture.cases[i].chronoAge === age && fixture.cases[i].agingRate === pace && fixture.cases[i].html === bySel,
    'E1 age ' + age + ', pace ' + pace.toFixed(2) + ': render() markup equals the fixture byte for byte (' + bySel.length + ' chars)');
});

/* ---------- the new file ---------- */
console.log('--- the new file');
ok(trajSrc !== '', TRAJ_FILE + ' exists');
const B = boot(true), E = B.E, T = B.T;
const api = ['TRAJ', 'generateOptimistic', 'generatePessimistic', 'points', 'pathD', 'tween'];
ok(!!T && api.every(k => k in T), 'it exposes window.HDLV2HealthspanTimelineTraj (' + api.join(', ') + ')');
if (!T) finish();
ok(!/\bgsap\b|\bGSAP\b|require\(|import /.test(trajSrc), 'no GSAP and no dependency');
ok(!/\b(alert|confirm|prompt)\s*\(/.test(trajSrc), 'no native popups');
ok(T.points.length === 3, 'points(chronoAge, rate0, target) takes no science or wait input: those leave the line as it is');

/* ---------- T1 ---------- */
console.log('--- T1 the new path, ages 40, 51, 65 x paces 0.80-1.30 x targets 0.70-1.50');
const AGES = [40, 51, 65], PACES = [0.80, 0.90, 1.00, 1.10, 1.20, 1.30];
const TARGETS = [];
for (let i = 0; i <= 16; i++) TARGETS.push(Math.round((0.70 + 0.05 * i) * 100) / 100);
const todayH = (age, r0) => E.interpolateHealthForRate(age, r0) || 50;
/** The largest half-year fall and the age its step ends at. */
function steepest(pts) {
  let fall = 0, at = null;
  for (let i = 1; i < pts.length; i++) { const f = pts[i - 1].health - pts[i].health; if (f > fall) { fall = f; at = pts[i].age; } }
  return { fall, at };
}
const bad = { start: [], same: [], grid: [], steep: [], order: [], short: [] };
let lines = 0;
AGES.forEach(age => PACES.forEach(r0 => {
  const h0 = todayH(age, r0);
  const got = TARGETS.map(t => T.points(age, r0, t));
  got.forEach((pts, i) => {
    const t = TARGETS[i], tag = age + '/' + r0.toFixed(2) + '->' + t.toFixed(2);
    if (Math.abs(t - r0) < 0.005) { if (pts !== null) bad.same.push(tag); return; }
    if (!pts || pts.length < 2) { bad.short.push(tag); return; }
    lines++;
    if (pts[0].age !== age || pts[0].health !== h0) bad.start.push(tag);
    if (pts.some((p, k) => Math.abs(p.age - (age + 0.5 * k)) > 1e-9)) bad.grid.push(tag);
    const s = steepest(pts);
    if (s.at !== null && s.at - age <= 3) bad.steep.push(tag + ' falls ' + s.fall.toFixed(2) + ' at ' + s.at);
  });
  for (let i = 0; i < got.length; i++) for (let j = i + 1; j < got.length; j++) {
    const a = got[i], b = got[j];
    if (!a || !b) continue;
    for (let k = 0; k < Math.min(a.length, b.length); k++) {
      if (a[k].health < b[k].health - 1e-9) { bad.order.push(age + '/' + r0.toFixed(2) + ': ' + TARGETS[i] + ' below ' + TARGETS[j] + ' at ' + a[k].age); break; }
    }
  }
}));
ok(lines === 3 * 6 * 16 && !bad.short.length, 'T1 a line for every target off today\'s pace (' + lines + ' lines)' + (bad.short.length ? ': ' + bad.short.slice(0, 3).join('; ') : ''));
ok(!bad.same.length, 'T1 no line at today\'s own pace (the panel\'s "Same as today\'s path")' + (bad.same.length ? ': ' + bad.same.join('; ') : ''));
ok(!bad.start.length, 'T1 every line starts at today\'s point, the engine\'s own (interpolateHealthForRate || 50)' + (bad.start.length ? ': ' + bad.start.slice(0, 3).join('; ') : ''));
ok(!bad.grid.length, 'T1 every line is sampled at the same half-year ages from today, so two lines tween point by point' + (bad.grid.length ? ': ' + bad.grid.slice(0, 3).join('; ') : ''));
ok(!bad.steep.length, 'T1 the steepest half-year fall is never inside the first 3 years after today' + (bad.steep.length ? ': ' + bad.steep.slice(0, 3).join('; ') : ''));
ok(!bad.order.length, 'T1 where two targets\' lines both exist, the slower target is never below the faster one' + (bad.order.length ? ': ' + bad.order.slice(0, 3).join('; ') : ''));

// the same check catches the old look's blend into the band curve (F3)
const recovT = +((/recovT:\s*([\d.]+)/.exec(modelSrc) || [])[1]);
ok(modelSrc.includes('h0 + (h1 - h0) * (1 - Math.exp(-(a - age) / K.recovT))') && recovT > 0, 'T1 the old look\'s blend is still the one this test copies (recovT ' + recovT + ')');
function oldBlend(age, r0, r) {
  const pts = [];
  for (let a = age; a <= 120; a += 0.5) {
    const h1 = E.interpolateHealthForRate(a, r); if (h1 === null) break;
    const h0 = E.interpolateHealthForRate(a, r0);
    pts.push({ age: a, health: h0 === null ? h1 : h0 + (h1 - h0) * (1 - Math.exp(-(a - age) / recovT)) });
  }
  return pts;
}
const blend = steepest(oldBlend(51, 1.00, 1.50));
ok(blend.at === 51.5 && Math.abs(blend.fall - 3.4) < 0.05 && blend.at - 51 <= 3,
  'T1 the check catches the old blend: 51, 1.00 -> 1.50 falls ' + blend.fall.toFixed(2) + ' at ' + blend.at + ' (inside the first 3 years)');
const ours = steepest(T.points(51, 1.00, 1.50));
ok(ours.at - 51 > 3, 'T1 the new line for 51, 1.00 -> 1.50: steepest fall ' + ours.fall.toFixed(2) + ' at ' + ours.at + ', not in the first 3 years');

// a small move makes a small change: the rise height follows the shift
const riseBad = [], keyedBad = [];
AGES.forEach(age => PACES.forEach(r0 => {
  const h0 = todayH(age, r0);
  const rise = [0.01, 0.02, 0.05, 0.10].map(s => T.generateOptimistic(age, h0, r0, r0 - s).peakHealth - h0);
  const tag = age + '/' + r0.toFixed(2) + ' rises ' + rise.map(x => x.toFixed(3)).join(', ');
  if (!(rise[0] >= 0 && rise[0] < 0.5 && rise[1] >= rise[0] && rise[2] >= rise[1] && rise[3] > rise[0])) riseBad.push(tag);
  const pts = T.points(age, r0, r0 - 0.01), top = Math.max.apply(null, pts.map(p => p.health));
  if (top - h0 > rise[0] + 1e-9) riseBad.push(tag + ' (line above its peak)');
  // the engine's own rise is keyed to today's pace: the same height at every shift, so it fails "near 0"
  if (!(E.generateOptimistic(age, h0, r0).peakHealth - h0 >= 0.5)) keyedBad.push(age + '/' + r0);
}));
ok(!riseBad.length, 'T1 the rise height grows with the shift and is under 0.5 (of 100) for a 0.01 shift' + (riseBad.length ? ': ' + riseBad.slice(0, 3).join('; ') : ''));
ok(!keyedBad.length, 'T1 the check catches the engine\'s rise keyed to today\'s pace (0.5 or more at any shift, every grid case)' + (keyedBad.length ? ': ' + keyedBad.join('; ') : ''));

// at the engine's own targets (today's pace x 0.75 floored at 0.70, x 1.30 capped at 1.65) the copies are the engine
const idBad = [];
AGES.forEach(age => PACES.forEach(r0 => {
  const h0 = todayH(age, r0);
  const o = JSON.stringify(T.generateOptimistic(age, h0, r0, Math.max(0.70, r0 * 0.75))), oe = JSON.stringify(E.generateOptimistic(age, h0, r0));
  const p = JSON.stringify(T.generatePessimistic(age, h0, r0, Math.min(1.65, r0 * 1.30))), pe = JSON.stringify(E.generatePessimistic(age, h0, r0));
  if (o !== oe) idBad.push('optimistic ' + age + '/' + r0);
  if (p !== pe) idBad.push('pessimistic ' + age + '/' + r0);
}));
ok(!idBad.length, 'T1 at the engine\'s own targets the two copies return exactly the engine\'s generateOptimistic / generatePessimistic' + (idBad.length ? ': ' + idBad.slice(0, 4).join('; ') : ''));

// the one rule the copies add: the floor never sits above today's point (older, faster agers)
const h70 = todayH(70, 1.30), late = T.points(70, 1.30, 1.00);
ok(h70 < 30 && E.generateOptimistic(70, h70, 1.30).points.length === 0 && !!late && late.length > 2 && late[0].health === h70,
  'T1 at 70, pace 1.30 (today ' + h70.toFixed(1) + ', under the engine\'s floor of 30, where its own line has no point) the new line still starts at today\'s point');

ok(T.points(51, 1.00, NaN) === null && T.points(NaN, 1.00, 0.90) === null && T.points(51, undefined, 0.90) === null, 'T1 a missing or non-number input draws no line');
const bare = { console }; bare.window = bare; vm.runInNewContext(trajSrc, bare);
ok(bare.HDLV2HealthspanTimelineTraj.points(51, 1.00, 0.90) === null, 'T1 without the chart engine on the page: no line, no error');

// the plot box mirrors the engine's own constants, and pathD draws exactly as the engine's makePath
const num = re => +((re.exec(engineSrc) || [])[1]);
const mg = /var MARGIN = \{ top: (\d+), right: (\d+), bottom: (\d+), left: (\d+) \};/.exec(engineSrc) || [];
const CW = num(/var CW = (\d+);/), CH = num(/var CH = (\d+);/), MAXA = num(/var CHART_MAX_AGE = (\d+);/);
ok(mg.length === 5 && T.TRAJ.left === +mg[4] && T.TRAJ.top === +mg[1] && T.TRAJ.w === CW - mg[4] - mg[2] && T.TRAJ.h === CH - mg[1] - mg[3] && T.TRAJ.maxAge === MAXA,
  'T1 TRAJ mirrors the engine\'s MARGIN, CW, CH and CHART_MAX_AGE (' + JSON.stringify(T.TRAJ) + ')');
{
  const { doc, E: E2 } = boot(false), box = doc.createElement('div');
  E2.render(box, Object.assign({ chronoAge: 51, agingRate: 1.00 }, OPTIONS));
  const h0 = todayH(51, 1.00);
  ok(box.querySelector('[data-hdl="optimistic-line"]').getAttribute('d') === T.pathD(E.generateOptimistic(51, h0, 1.00).points)
    && box.querySelector('[data-hdl="pessimistic-line"]').getAttribute('d') === T.pathD(E.generatePessimistic(51, h0, 1.00).points),
  'T1 pathD() of the engine\'s own points equals the d of the engine\'s drawn projection lines');
}
ok(T.pathD(null) === '' && T.pathD([]) === '', 'T1 pathD() of no points is an empty d');

/* ---------- T2: motion ---------- */
console.log('--- T2 the tween');
const pairs = d => (d.match(/-?\d+(\.\d+)?,-?\d+(\.\d+)?/g) || []);
const squeeze = a => a.filter((p, i) => i === 0 || p !== a[i - 1]);
const A = T.points(51, 1.00, 0.85), Bp = T.points(51, 1.00, 1.30), C = T.points(51, 1.00, 0.70);
{
  const { ctx, doc } = B, F = frames(ctx, true), p = doc.createElementNS(NS, 'path');
  T.tween(p, A, Bp);
  ok(p.getAttribute('d') === T.pathD(Bp) && F.pending() === 0, 'T2 reduced motion: d is set at once, no frame requested');
  T.tween(p, Bp, null);
  ok(p.getAttribute('d') === '' && F.pending() === 0, 'T2 reduced motion, back to today\'s pace: the line goes at once');
  ctx.requestAnimationFrame = undefined; ctx.matchMedia = undefined;
  const q = doc.createElementNS(NS, 'path');
  T.tween(q, A, C);
  ok(q.getAttribute('d') === T.pathD(C), 'T2 no requestAnimationFrame (and no matchMedia): d is set at once');
}
{
  const { ctx, doc } = B, F = frames(ctx, false), p = doc.createElementNS(NS, 'path');
  p.setAttribute('d', T.pathD(A));
  T.tween(p, A, Bp);
  ok(F.pending() === 1 && p.getAttribute('d') === T.pathD(A), 'T2 motion: one frame requested, nothing drawn before it');
  F.run(1000);
  ok(squeeze(pairs(p.getAttribute('d'))).join(' ') === squeeze(pairs(T.pathD(A))).join(' '), 'T2 the first frame draws where the line was (no jump)');
  F.run(1150);
  const mid = p.getAttribute('d');
  ok(mid !== T.pathD(A) && mid !== T.pathD(Bp), 'T2 half way the line is between the two');
  F.run(1299);
  ok(F.pending() === 1, 'T2 still moving at 299 ms');
  F.run(1300);
  ok(p.getAttribute('d') === T.pathD(Bp) && F.pending() === 0, 'T2 at about 300 ms the motion ends exactly on the final d, and stops');

  // a second move mid-tween cancels the first (no queue) and starts where the line is
  T.tween(p, Bp, A);
  F.run(2000); F.run(2100);
  const shown = p.getAttribute('d'), first = F.ids();
  T.tween(p, A, C);
  ok(first.length === 1 && F.cancelled.includes(first[0]) && F.pending() === 1 && !F.ids().includes(first[0]), 'T2 a second move mid-tween cancels the first: one frame pending, the old one gone');
  F.run(3000);
  ok(squeeze(pairs(p.getAttribute('d'))).join(' ') === squeeze(pairs(shown)).join(' '), 'T2 the second move starts where the line was when it came');
  F.run(3300);
  ok(p.getAttribute('d') === T.pathD(C) && F.pending() === 0, 'T2 and ends exactly on the second move\'s d');

  // today's own pace: the line folds back into today's point, then grows out of it
  T.tween(p, C, null);
  F.run(4000); F.run(4150);
  const fold = squeeze(pairs(p.getAttribute('d')));
  const today = pairs(T.pathD([C[0]]))[0];
  ok(fold[0] === today && fold.length > 1, 'T2 back to today\'s pace: the line folds toward today\'s point, which stays put');
  F.run(4300);
  ok(p.getAttribute('d') === '' && F.pending() === 0, 'T2 and is gone at the end (empty d)');
  T.tween(p, null, A);
  F.run(5000);
  ok(squeeze(pairs(p.getAttribute('d'))).join(' ') === today, 'T2 off today\'s pace again: the line grows out of today\'s point');
  F.run(5300);
  ok(p.getAttribute('d') === T.pathD(A), 'T2 and ends exactly on its d');
  T.tween(p, null, null);
  ok(p.getAttribute('d') === '' && F.pending() === 0, 'T2 no line before or after: empty d, no frame');
}

/* ---------- T4: the engine's own elements never move ---------- */
console.log('--- T4 engine side');
{
  const { ctx, doc, E: E3, T: T3 } = boot(true), F = frames(ctx, false);
  const box = doc.createElement('div');
  E3.render(box, Object.assign({ chronoAge: 51, agingRate: 1.10 }, OPTIONS));
  const svg = box.querySelector('svg');
  const p = doc.createElementNS(NS, 'path');
  p.setAttribute('data-ht', 'new-path'); p.setAttribute('fill', 'none');
  svg.appendChild(p);
  const snap = () => { svg.removeChild(p); const s = ser(box); svg.appendChild(p); return s; };
  const pick = () => ['user-line', 'optimistic-line', 'pessimistic-line'].map(k => box.querySelector('[data-hdl="' + k + '"]').getAttribute('d'))
    .concat(box.querySelectorAll('[data-hdl="anchor-dot"]').map(c => c.getAttribute('cx') + ',' + c.getAttribute('cy'))).join('|');
  const before = snap(), named = pick();
  doc.writes.length = 0;
  let last = null, ts = 0;
  [0.90, 0.80, 1.30, 1.10, 1.00, 0.70].forEach((t, i) => {
    const next = T3.points(51, 1.10, t);
    T3.tween(p, last, next); last = next;
    F.run(ts += 16); F.run(ts += 120); // interrupted half way on purpose
    if (i % 2) { F.run(ts += 400); }
  });
  F.run(ts += 400);
  frames(ctx, true);
  T3.tween(p, last, T3.points(51, 1.10, 1.45));
  ok(doc.writes.length > 0 && doc.writes.every(e => e === p), 'T4 the tween writes to its own path only (' + doc.writes.length + ' writes)');
  ok(pick() === named, 'T4 the engine\'s history line d, today\'s dot cx/cy and its two projection lines are byte-identical after the moves');
  ok(snap() === before, 'T4 every engine element is byte-identical to the first render');
}
ok(md5(ENGINE) === ENGINE_MD5, 'T4 ' + ENGINE + ' md5 still ' + ENGINE_MD5);

finish();
