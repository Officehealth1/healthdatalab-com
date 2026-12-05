#!/usr/bin/env node
/**
 * Plan 40 A9 — the bar-maths proposal behind hdlv2_ff_ht_bars_v2 (the page data's bars_v2 === true), from the REAL
 * model script in a vm as test-model.js loads it. The clock is fixed (15 Dec 2026) so the snapshot holds on any day.
 *
 *   M1  model 3 (R1's model), every pace 0.70–1.50 (0.05 steps) against every slower today's pace, ages 40–85, both
 *       sexes: orange, red and grey never longer than today's path, green never shorter
 *   M2  models 2 and 3, science off → wild: where science adds a year or more, added green ≥ yellow ≥ orange ≥ red > 0
 *       and grey no longer (one month's slack: the page counts months); model 3's path exactly, no slack
 *   M3  yellow > 0 on today's path on the whole grid (models 2 and 3, ages 40–85, paces 0.70–1.50, both sexes,
 *       science off and wild); M3d no step in yellow from biological age 60 to 100
 *   M4  switch absent: every number equals the snapshot taken at 4c8a73e before any edit (fixtures/bars-v2-off-4c8a73e.json)
 *   A   switch on: the lanes (a stage a calendar year, as the view draws them) agree with yearsByStage
 *
 *   node tests/healthspan-timeline/scenario-bars-v2.js                    run
 *   node tests/healthspan-timeline/scenario-bars-v2.js --write-snapshot   write the M4 snapshot (base commit only)
 *   node tests/healthspan-timeline/scenario-bars-v2.js --table            print the before/after table for Matthew
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

let PASS = 0, FAIL = 0;
function ok(cond, label) { (cond ? PASS++ : FAIL++); console.log((cond ? 'PASS  ' : 'FAIL  ') + label); }

class FixedDate extends Date { constructor(...a) { if (a.length) super(...a); else super(Date.UTC(2026, 11, 15)); } }
const ctx = { document: { getElementById: () => null, querySelector: () => null }, console, Date: FixedDate };
ctx.window = ctx;
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', '..', 'assets', 'js', 'hdlv2-healthspan-timeline.js'), 'utf8'), ctx);
const M = ctx.HDLV2HealthspanTimeline;

const SNAP = path.join(__dirname, 'fixtures', 'bars-v2-off-4c8a73e.json');
const PACES = []; for (let k = 70; k <= 150; k += 5) PACES.push(k / 100);
const AGES = []; for (let a = 40; a <= 85; a++) AGES.push(a);
const SEXES = ['M', 'F'], WILD = 1, MONTH = 1 / 12;
const sum = (a) => a.reduce((x, y) => x + y, 0);

// The open page's person: biological age = pace × age, one decimal (readFragment). bars: true = switch on, else absent.
function you(model, bars, sex, age, r0) {
  const cfg = { mode: 'full', model: model, you: { name: 'You', born: M.NOW_Y - age, sex: sex, bio: Math.round(r0 * age * 10) / 10, rate0: r0 } };
  if (bars) cfg.bars_v2 = true;
  M.reset(cfg);
  return M.state().you;
}
const years = (p, r, r0, fs) => M.yearsByStage(p, r, r0, fs, 0);
// the view's lanes: one stage a calendar year at mid-year (v2-view laneStages), 120 years from this year (A: yearsByStage's 140)
function lane(p, r, r0, fs, n) { let s = ''; for (let y = M.NOW_Y; y < M.NOW_Y + (n || 120); y++) s += M.stageAtRate(p, y + 0.5, r, r0, fs, 0); return s; }

// M4's numbers: today's path and a path 0.20 slower, every grid point, science off and wild, models 2 and 3, one hash a group
function snapshot(bars) {
  const out = {};
  for (const model of [2, 3]) for (const fsv of [0, WILD]) for (const sex of SEXES) {
    const h = crypto.createHash('sha256'); let n = 0;
    for (const age of AGES) for (const r0 of PACES) for (const r of [r0, Math.round((r0 - 0.2) * 100) / 100]) {
      if (r < 0.7) continue;
      const p = you(model, bars, sex, age, r0);
      h.update(JSON.stringify(years(p, r, r0, fsv)) + lane(p, r, r0, fsv) + '\n'); n++;
    }
    out['m' + model + '|fs' + fsv + '|' + sex] = { cases: n, sha256: h.digest('hex') };
  }
  return out;
}

if (process.argv.includes('--write-snapshot')) {
  fs.mkdirSync(path.dirname(SNAP), { recursive: true });
  fs.writeFileSync(SNAP, JSON.stringify({ clock: '2026-12-15', note: 'switch absent; taken at 4c8a73e before plan 40 A9', groups: snapshot(false) }, null, 1) + '\n');
  console.log('wrote ' + SNAP);
  process.exit(0);
}

if (process.argv.includes('--table')) {
  const f1 = (y) => y.map((v) => v.toFixed(1)).join(' / ');
  console.log('| Sex | Age | Pace | Science | Model | Today: green / yellow / orange / red / grey (total) | Switch on (total) |');
  console.log('|---|---|---|---|---|---|---|');
  for (const sex of SEXES) for (const age of [45, 51, 60, 70, 80]) for (const r of [0.8, 1, 1.2]) for (const fsv of [0, WILD]) for (const model of [3, 2]) {
    const a = years(you(model, false, sex, age, r), r, r, fsv), b = years(you(model, true, sex, age, r), r, r, fsv);
    console.log('| ' + (sex === 'M' ? 'Man' : 'Woman') + ' | ' + age + ' | ' + r.toFixed(2) + ' | ' + (fsv ? 'wild' : 'off') + ' | ' + model + ' | ' + f1(a) + ' (' + sum(a).toFixed(1) + ') | ' + f1(b) + ' (' + sum(b).toFixed(1) + ') |');
  }
  process.exit(0);
}

// M4 — switch absent: byte for byte the snapshot
const snap = JSON.parse(fs.readFileSync(SNAP, 'utf8')).groups, now = snapshot(false);
Object.keys(snap).forEach((k) => ok(now[k] && now[k].sha256 === snap[k].sha256 && now[k].cases === snap[k].cases, 'M4 switch absent, ' + k + ': ' + snap[k].cases + ' cases equal the 4c8a73e snapshot'));
// the old look and an unset page: bars_v2 must be exactly true
M.reset({ mode: 'full', model: 3, bars_v2: 'true', you: { name: 'You', born: M.NOW_Y - 51, sex: 'M', bio: 51, rate0: 1 } });
const strict = years(M.state().you, 1, 1, 0);
ok(JSON.stringify(strict) === JSON.stringify(years(you(3, false, 'M', 51, 1), 1, 1, 0)), 'M4b bars_v2 "true" (a string) reads as absent');

// M3 — yellow > 0 on today's path; R3 acts only where the care years plus the healthy years exceed the years left
const K = M.KNOBS, roomless = (sex, B) => K.CARE[sex].low + K.CARE[sex].medium + K.CARE[sex].high + M.hle(sex, B) > M.ex(sex, B);
let m3n = 0, m3r = 0; const m3bad = [], m3open = [];
for (const model of [2, 3]) for (const fsv of [0, WILD]) for (const sex of SEXES) for (const age of AGES) for (const r0 of PACES) {
  const B = Math.round(r0 * age * 10) / 10, y = years(you(model, true, sex, age, r0), r0, r0, fsv), tag = [model, fsv, sex, age, r0, 'bio ' + B].join(' ');
  m3n++;
  if (roomless(sex, B)) { m3r++; if (!(y[1] > 0)) m3bad.push(tag); } else if (!(y[1] > 0)) m3open.push(tag);
}
ok(m3r > 0 && m3bad.length === 0, 'M3 yellow > 0 on today\'s path in all ' + m3r + ' cases past R3\'s first trigger (care plus healthy years over the years left)' + (m3bad.length ? ' (' + m3bad.length + ' not, e.g. ' + m3bad.slice(0, 3).join('; ') + ')' : ''));
// R3 as a floor from biological age 60 (handoff v1 task 2): yellow is never counted as 0 anywhere on the grid
ok(m3open.length === 0, 'M3 all ' + m3n + ' cases: yellow counted above 0 in every one' + (m3open.length ? ' (' + m3open.length + ' not, model/fs/sex/age/pace/bio: ' + m3open.slice(0, 5).join('; ') + ')' : ''));
// …and yellow has no step anywhere from 60 to 100: R3 as first worded added about 1.7 years in one step at its trigger
M.reset({ mode: 'full', model: 2, bars_v2: true, you: { name: 'You', born: M.NOW_Y - 60, sex: 'M', rate0: 1 } });
const steps = ['M', 'F', ''].map((s) => { let w = 0, at = 0; for (let b = 6000; b < 10000; b++) { const d = Math.abs(M.split(s, (b + 1) / 100)[1] - M.split(s, b / 100)[1]); if (d > w) { w = d; at = b / 100; } } return { s: s || 'not set', w: w, at: at }; });
ok(steps.every((t) => t.w < 0.05), 'M3d yellow moves by under 0.05 y for each 0.01 of biological age from 60 to 100 (largest: ' + steps.map((t) => t.s + ' ' + t.w.toFixed(3) + ' y at ' + t.at).join('; ') + ')');
// R3 reads each sex's split at 60: no sex may run out of room for yellow by then, or the rule would read itself
M.reset({ mode: 'full', model: 2, bars_v2: true, you: { name: 'You', born: M.NOW_Y - 60, sex: 'M', rate0: 1 } });
const on60 = ['M', 'F', ''].map((s) => JSON.stringify(M.split(s, 60)));
M.reset({ mode: 'full', model: 2, you: { name: 'You', born: M.NOW_Y - 60, sex: 'M', rate0: 1 } });
ok(['M', 'F', ''].every((s, i) => JSON.stringify(M.split(s, 60)) === on60[i]), 'M3c at biological age 60 the split is today\'s for men, women and sex not set (R3 not needed there)');

// M1 — model 3, a better pace against today's path
let m1n = 0; const m1 = { green: [], red: [], grey: [] }, orange = { n: 0, worst: 0, at: '' };
for (const sex of SEXES) for (const age of AGES) for (const r0 of PACES) {
  const p = you(3, true, sex, age, r0), ref = years(p, r0, r0, 0);
  for (const r of PACES) {
    if (!(r < r0)) continue;
    const cur = years(p, r, r0, 0); m1n++;
    const tag = sex + ' ' + age + ' ' + r0 + '→' + r;
    if (cur[0] < ref[0] - 1e-9) m1.green.push(tag);
    if (cur[3] > ref[3] + MONTH + 1e-9) m1.red.push(tag);
    if (cur[4] > ref[4] + MONTH + 1e-9) m1.grey.push(tag);
    const g = cur[2] - ref[2];
    if (g > MONTH + 1e-9) { orange.n++; if (g > orange.worst) { orange.worst = g; orange.at = tag; } }
  }
}
ok(m1.green.length === 0, 'M1 model 3, ' + m1n + ' pairs: green never shorter than today\'s path' + (m1.green.length ? ' (' + m1.green.length + ' not, e.g. ' + m1.green.slice(0, 3).join('; ') + ')' : ''));
ok(m1.red.length === 0, 'M1 model 3: red never longer than today\'s path (one month\'s slack)' + (m1.red.length ? ' (' + m1.red.length + ' not, e.g. ' + m1.red.slice(0, 3).join('; ') + ')' : ''));
ok(m1.grey.length === 0, 'M1 model 3: grey never longer than today\'s path (one month\'s slack)' + (m1.grey.length ? ' (' + m1.grey.length + ' not, e.g. ' + m1.grey.slice(0, 3).join('; ') + ')' : ''));
// R1 as a cap (handoff v1 task 2): a better pace never gives orange more than today's path, within the page's month
ok(orange.n === 0, 'M1 model 3: orange never longer than today\'s path (one month\'s slack)' + (orange.n ? ' (' + orange.n + ' of ' + m1n + ' not; worst +' + orange.worst.toFixed(2) + ' y, ' + orange.at + ')' : ''));

// M2 — science off → wild, where it adds a year or more
let m2n = 0; const m2 = [];
for (const model of [2, 3]) for (const sex of SEXES) for (const age of AGES) for (const r0 of PACES) {
  const p = you(model, true, sex, age, r0), y0 = years(p, r0, r0, 0), y1 = years(p, r0, r0, WILD), d = y1.map((v, i) => v - y0[i]);
  if (sum(d) < 1) continue;
  m2n++;
  const good = d[0] >= d[1] - MONTH - 1e-9 && d[1] >= d[2] - MONTH - 1e-9 && d[2] >= d[3] - MONTH - 1e-9 && d[3] > 0 && d[4] <= MONTH + 1e-9; // 1e-9: month sums carry float noise
  if (!good) m2.push(model + ' ' + sex + ' ' + age + ' ' + r0 + ' +' + d.map((v) => v.toFixed(2)).join('/'));
}
ok(m2n > 0 && m2.length === 0, 'M2 models 2 and 3, ' + m2n + ' cases where wild science adds a year or more: added green ≥ yellow ≥ orange ≥ red > 0, grey no longer' + (m2.length ? ' (' + m2.length + ' not, e.g. ' + m2.slice(0, 3).join('; ') + ')' : ''));
let m2x = 0, m2xbad = [];
for (const sex of SEXES) for (const age of AGES) for (const r0 of PACES) {
  const p = you(3, true, sex, age, r0), h0 = M.path3(p, r0, r0, 0, 0), h1 = M.path3(p, r0, r0, WILD, 0);
  const d = [h1.tg - h0.tg].concat(h1.d.map((v, i) => v - h0.d[i]));
  if (!(sum(d) > 1e-9)) continue;
  m2x++;
  if (!(d[0] >= d[1] && d[1] >= d[2] && d[2] >= d[3] && d[3] > 0 && Math.abs(d[4]) < 1e-9)) m2xbad.push(sex + ' ' + age + ' ' + r0);
}
ok(m2x > 0 && m2xbad.length === 0, 'M2b model 3\'s path itself, ' + m2x + ' cases where science adds: added green ≥ yellow ≥ orange ≥ red > 0, grey unchanged' + (m2xbad.length ? ' (' + m2xbad.length + ' not, e.g. ' + m2xbad.slice(0, 3).join('; ') + ')' : ''));

// A — switch on: the lanes count what yearsByStage counts, within the rounding of a year cell against month steps
let an = 0, worst = 0, base = 0;
for (const model of [2, 3]) for (const fsv of [0, WILD]) for (const sex of SEXES) for (let age = 40; age <= 85; age += 5) for (let k = 70; k <= 150; k += 10) {
  const r0 = k / 100;
  for (const r of [r0, Math.round((r0 - 0.2) * 100) / 100]) {
    if (r < 0.7) continue;
    for (const bars of [false, true]) {
      const p = you(model, bars, sex, age, r0), y = years(p, r, r0, fsv), l = lane(p, r, r0, fsv, 140);
      const gap = Math.max.apply(null, [1, 2, 3, 4, 5].map((s) => Math.abs(l.split(String(s)).length - 1 - y[s - 1])));
      if (bars) { an++; worst = Math.max(worst, gap); } else base = Math.max(base, gap);
    }
  }
}
ok(an > 0 && worst <= Math.max(base, 1) + 1e-9, 'A switch on, ' + an + ' paths: each stage\'s lane years equal yearsByStage within ' + Math.max(base, 1).toFixed(2) + ' y (switch off ' + base.toFixed(2) + ', on ' + worst.toFixed(2) + ')');

console.log('\nSCENARIO: ' + (FAIL ? 'FAIL' : 'PASS') + ' (' + PASS + '/' + (PASS + FAIL) + ')');
process.exit(FAIL ? 1 : 0);
