#!/usr/bin/env node
/**
 * Plan 37 (Part B of plan 36): the Timeline number rules as model 3, behind hdlv2_ht_model = '3'.
 * Runs the REAL model file (assets/js/hdlv2-healthspan-timeline.js) in a vm whose clock reads
 * 4 Dec 2026, 12:00 (grid.js), over T2's grid of made-up people.
 *
 *   a  reset() keeps model 3; model 3 shares model 2's tables, bounds and sources
 *   b  model 2 untouched: its answers over the grid equal the dd9f689 file's (fixtures/model2-79828cf2.json,
 *      made by make-model2-baseline.js; weeksTogether on a slice of the grid, about 100 s on the whole of it)
 *   c  rule 2: the four later stages add up to model 2's W (split() stages 2-5 at today's biological age)
 *      on every path, within one month (the 140-year window cuts a very long green)
 *   d  rule 2's guard: a slower chosen pace never gives fewer years, fewer green years or more red + grey;
 *      red + grey on Healthy below the current path whenever the own pace is above 0.85 and the tables give
 *      yellow or orange years to move into (none from biological age about 96: finding 2 of the plan 37 report)
 *   e  rule 3: the current path's green years equal model 2's, to the month
 *   f  rule 4: science raises the green share, keeps the later total, changes nothing before 2035
 *   g  rule 1: the loss of a wait is zero or more and grows with the wait; a wait never gives more years;
 *      with no green years the loss is counted in green + yellow years; difficulty 10 today is finite
 *   h  no NaN or Infinity anywhere on the grid, biological age 100, a person past the last stage
 *   k  the old design: model 3 boots without an error, its sex select and cleanSex treat 3 as 2
 *   p  plan 38: a buyer with no green years today wins some back on a healthier path (Finding 3), no cliff at the
 *      green edge, waiting costs him something, today's path stays 0.0; with no wait model 3's green years are
 *      model 2's on every path; report-shaped people (biological age = age + shift) break nothing
 *
 * Run:  node tests/healthspan-timeline-model3/test-model3.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { GRID, WEEKS_SLICE, load, setPerson, each, model2Digests } = require('./grid');

let PASS = 0, FAIL = 0, QUIET = false;
function ok(cond, label) { if (cond) PASS++; else FAIL++; if (!cond || !QUIET) console.log((cond ? 'PASS  ' : 'FAIL  ') + label); }
function finish() { console.log('\nSCENARIO: ' + (FAIL ? 'FAIL' : 'PASS') + ' (' + PASS + '/' + (PASS + FAIL) + ')'); process.exit(FAIL ? 1 : 0); }
/** Many cases, one line: the first few failures are named. */
function all(label, list) { const bad = list.filter((x) => !x.ok); ok(list.length > 0 && !bad.length, label + ' (' + list.length + ' cases' + (bad.length ? ', ' + bad.length + ' fail: ' + bad.slice(0, 3).map((x) => x.why).join(' | ') : '') + ')'); }

const plugin = path.join(__dirname, '..', '..');
const SRC = fs.readFileSync(path.join(plugin, 'assets/js/hdlv2-healthspan-timeline.js'), 'utf8');
const M = load(SRC).HDLV2HealthspanTimeline;
ok(M.NOW_Y === 2026 && Math.abs(M.NOW_F - (2026 + 11.5 / 12)) < 1e-12, 'the fixed clock reaches the model (4 Dec 2026)');
const api = ['stageAtRate', 'path3', 'difficulty', 'waitCost'];
ok(api.every((k) => typeof M[k] === 'function'), 'the model exports ' + api.join(', '));
if (!api.every((k) => typeof M[k] === 'function')) finish();

const NOW_F = M.NOW_F, MONTH = 1 / 12, EPS = 1e-9;
const sum = (a) => a.reduce((x, y) => x + y, 0);
const tag = (age, sex, shift, own, chosen, sci, D) => [age, sex || '-', shift == null ? 'as' : shift, own, chosen, sci, D].join('/');
const B = (Y) => Math.max(0, M.bioAtRate(Y, NOW_F, 1, 1, 0)); // today's biological age, as the model reads it
const W = (Y) => sum(M.split(Y.sex, B(Y)).slice(1));
const FULL = { bioShift: GRID.bioShift, own: GRID.own, chosen: GRID.chosen, science: GRID.science };

/* ---------- a. the option, the model half ---------- */
{
  const S3 = setPerson(M, 3, 58, 'F', null, 1.10, 0.85, 0), Y3 = S3.you;
  const b3 = M.boundsFor(Y3, 0.85), d3 = M.discSources(), y3 = M.yearsByStage(Y3, 0.85, 1.10, 0, 0);
  const Y2 = setPerson(M, 2, 58, 'F', null, 1.10, 0.85, 0).you;
  const b2 = M.boundsFor(Y2, 0.85), d2 = M.discSources(), y2 = M.yearsByStage(Y2, 0.85, 1.10, 0);
  ok(JSON.stringify(b3) === JSON.stringify(b2), 'a model 3 reads model 2\'s bounds (the national tables)');
  ok(d3 === d2, 'a model 3 names model 2\'s sources in the small print');
  ok(JSON.stringify(y3) !== JSON.stringify(y2), 'a reset() keeps model 3: its years differ from model 2\'s on a healthier path');
  const Y1 = setPerson(M, 4, 58, 'F', null, 1.10, 0.85, 0).you;
  ok(JSON.stringify(M.boundsFor(Y1, 0.85)) === JSON.stringify(M.stagesFor(Y1, 0.85)), 'a any other model number (4) is model 1');
}

/* ---------- b. model 2 untouched ---------- */
{
  const want = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'model2-79828cf2.json'), 'utf8'));
  ok(want.md5 === '79828cf2d87f35ed4f9b9740414a0139' && want.now === '2026-12-04 12:00 local', 'b the fixture is named for the dd9f689 model file and the fixed clock');
  const got = model2Digests(M, M.stageAtRate);
  Object.keys(want.digests).forEach((f) => {
    ok(want.counts[f] === got.counts[f] && GRID.ages.every((a) => want.digests[f][a] === got.digests[f][a]), 'b model 2 ' + f + ' equals the dd9f689 file over the grid (' + got.counts[f] + ' calls' + (f === 'weeksTogether' ? ', the slice' : '') + ')');
  });
}

/* ---------- c. rule 2: the later stages keep their total ---------- */
QUIET = true;
{
  const out = [];
  each(FULL, (age, sex, shift, own, chosen, sci) => {
    if (sci) return;
    const S = setPerson(M, 3, age, sex, shift, own, chosen, 0), Y = S.you, y = M.yearsByStage(Y, chosen, own, 0, 0);
    const want = Math.min(W(Y), 140 - y[0]), got = sum(y.slice(1));
    const T = M.boundsFor(Y, 1); // model 2's bounds at pace 1.00: their stages 2-5 are W
    out.push({ ok: Math.abs(got - want) <= MONTH + EPS && Math.abs(T[4] - T[0] - W(Y)) < 1e-9, why: tag(age, sex, shift, own, chosen, 0, 0) + ' later ' + got.toFixed(3) + ' want ' + want.toFixed(3) });
  });
  QUIET = false;
  all('c the four later stages add up to model 2\'s W on every path, within one month (science off, no wait)', out);
}

/* ---------- d. rule 2's guard ---------- */
QUIET = true;
{
  const mono = [], strict = [], strictMonths = [];
  const chosen = GRID.chosen.slice().sort((a, b) => a - b);
  each({ bioShift: GRID.bioShift, own: GRID.own, chosen: [1], science: GRID.science }, (age, sex, shift, own, _c, sci) => {
    const S = setPerson(M, 3, age, sex, shift, own, own, sci), Y = S.you, fsv = sci / 100;
    GRID.waits.forEach((D) => {
      const ys = chosen.map((r) => M.yearsByStage(Y, r, own, fsv, D));
      for (let i = 0; i + 1 < ys.length; i++) {
        const lo = ys[i], hi = ys[i + 1], why = tag(age, sex, shift, own, chosen[i] + '<' + chosen[i + 1], sci, D);
        mono.push({ ok: sum(lo) >= sum(hi) - EPS && lo[0] >= hi[0] - EPS && lo[3] + lo[4] <= hi[3] + hi[4] + EPS, why: why + ' tot ' + sum(lo).toFixed(2) + '/' + sum(hi).toFixed(2) + ' g ' + lo[0].toFixed(2) + '/' + hi[0].toFixed(2) + ' rg ' + (lo[3] + lo[4]).toFixed(2) + '/' + (hi[3] + hi[4]).toFixed(2) });
      }
      // only where the tables give yellow or orange years to move into: from biological age about 96 they give red and grey
      // alone, so a healthier path keeps red + grey equal (never more: strictMonths and the check above). Plan 37 report, finding 2.
      const q = M.split(Y.sex, B(Y));
      if (own > 0.85 && q[1] + q[2] > 0 && (D === 0 || M.waitCost(Y, 0.85, own, fsv, D).r < own - 1e-9)) {
        const h = M.path3(Y, 0.85, own, fsv, D), c = M.path3(Y, own, own, fsv, 0), why = tag(age, sex, shift, own, 0.85, sci, D);
        strict.push({ ok: h.d[2] + h.d[3] < c.d[2] + c.d[3], why: why + ' rg ' + (h.d[2] + h.d[3]).toFixed(3) + ' vs ' + (c.d[2] + c.d[3]).toFixed(3) });
        const hy = M.yearsByStage(Y, 0.85, own, fsv, D), cy = M.yearsByStage(Y, own, own, fsv, 0);
        strictMonths.push({ ok: hy[3] + hy[4] <= cy[3] + cy[4] + EPS, why: why });
      }
    });
  });
  QUIET = false;
  all('d a slower chosen pace never gives fewer years, fewer green years or more red + grey (same person, science, wait)', mono);
  all('d red + grey on Healthy is below the current path whenever the own pace is above 0.85 and the tables give yellow or orange years (the model\'s years, at wait 0 and every wait whose reachable pace is below the own)', strict);
  all('d the same, as the page counts them (months): never more on Healthy', strictMonths);
}

/* ---------- e. rule 3: the national tables, to the month ---------- */
QUIET = true;
{
  const out = [];
  each({ bioShift: GRID.bioShift, own: GRID.own, chosen: [1], science: [0] }, (age, sex, shift, own) => {
    const g2 = M.yearsByStage(setPerson(M, 2, age, sex, shift, own, own, 0).you, own, own, 0)[0];
    const g3 = M.yearsByStage(setPerson(M, 3, age, sex, shift, own, own, 0).you, own, own, 0, 0)[0];
    out.push({ ok: Math.abs(g2 - g3) < 1e-9, why: tag(age, sex, shift, own, own, 0, 0) + ' ' + g2.toFixed(3) + ' vs ' + g3.toFixed(3) });
  });
  QUIET = false;
  all('e model 3\'s current path, science off, no wait: green years equal model 2\'s to the month', out);
}

/* ---------- f. rule 4: science ---------- */
QUIET = true;
{
  const share = [], total = [], before = [];
  ok(M.KNOBS.fsStart === 2035 && M.KNOBS.fsMax === 0.6, 'f science starts in 2035 and slows by at most 60 % (today\'s knobs)');
  QUIET = true;
  each({ bioShift: GRID.bioShift, own: GRID.own, chosen: GRID.chosen, science: [0] }, (age, sex, shift, own, chosen) => {
    const Y = setPerson(M, 3, age, sex, shift, own, chosen, 0).you;
    GRID.waits.forEach((D) => {
      const sh = GRID.science.map((sci) => { const y = M.yearsByStage(Y, chosen, own, sci / 100, D), t = sum(y); return t ? y[0] / t : 0; });
      const why = tag(age, sex, shift, own, chosen, '0/50/100', D);
      share.push({ ok: sh[1] >= sh[0] - EPS && sh[2] >= sh[1] - EPS, why: why + ' ' + sh.map((x) => x.toFixed(3)).join('/') });
      const y1 = M.yearsByStage(Y, chosen, own, 1, D);
      total.push({ ok: Math.abs(sum(y1.slice(1)) - Math.min(W(Y), 140 - y1[0])) <= MONTH + EPS, why: why });
      let same = true;
      for (let t = NOW_F; t < 2035; t += MONTH) if (M.stageAtRate(Y, t, chosen, own, 1, D) !== M.stageAtRate(Y, t, chosen, own, 0, D)) { same = false; break; }
      before.push({ ok: same, why: why });
    });
  });
  QUIET = false;
  all('f the green share with science is at least the share without (0 ≤ 50 ≤ 100), every path and wait', share);
  all('f the later stages keep their total with science on, within one month', total);
  all('f nothing changes before 2035: every month before it shows the same stage with and without science', before);
}

/* ---------- g. rule 1: waiting ---------- */
QUIET = true;
{
  const loss = [], fewer = [], unit = [], dz = [], same = [];
  each({ bioShift: GRID.bioShift, own: GRID.own, chosen: GRID.chosen, science: GRID.science }, (age, sex, shift, own, chosen, sci) => {
    if (Math.abs(chosen - own) <= 0.004) return; // no path picked
    const Y = setPerson(M, 3, age, sex, shift, own, chosen, sci).you, fsv = sci / 100, why = tag(age, sex, shift, own, chosen, sci, '1/5/10');
    const w = GRID.waits.map((D) => M.waitCost(Y, chosen, own, fsv, D));
    loss.push({ ok: w[0].loss === 0 && w.every((x) => x.loss >= 0) && w[2].loss >= w[1].loss - EPS && w[3].loss >= w[2].loss - EPS, why: why + ' ' + w.map((x) => x.loss.toFixed(3)).join('/') });
    const t0 = sum(M.yearsByStage(Y, chosen, own, fsv, 0));
    fewer.push({ ok: GRID.waits.slice(1).every((D) => sum(M.yearsByStage(Y, chosen, own, fsv, D)) <= t0 + EPS), why: why });
    if (w[0].green) {
      // the panel and "Details" (plan 45; was "See every stage") print the same green years: one sum, so a .x5 rounds alike (58 F 1.10 on
      // Optimal printed 35.3 under "Start now" against 35.2 in the table)
      const g = GRID.waits.map((D) => M.yearsByStage(Y, chosen, own, fsv, D)[0]);
      same.push({ ok: w[0].base === g[0] && w.every((x, i) => Math.abs(x.loss - Math.max(0, g[0] - g[i])) < 1e-9), why: why + ' ' + w[0].base + '/' + g[0] });
    }
    if (!w[0].green) {
      // no green years starting now: the loss is counted in green + yellow years (the model's yellow, d[0])
      const h0 = M.path3(Y, chosen, own, fsv, 0), hs = GRID.waits.slice(1).map((D) => M.path3(Y, chosen, own, fsv, D));
      const yellowGone = hs.map((h) => Math.max(0, (h0.tg - NOW_F + h0.d[0]) - (h.tg - NOW_F + h.d[0])));
      unit.push({ ok: Math.abs(w[0].base - (h0.tg - NOW_F + h0.d[0])) < 1e-9 && w.slice(1).every((x, i) => Math.abs(x.loss - yellowGone[i]) < 1e-9)
        && (chosen > own || yellowGone.every((v, i) => v > 0 || hs[i].d[0] >= h0.d[0] - 1e-12)), why: why });
    }
  });
  QUIET = false;
  all('g the loss of waiting 1, 5, 10 years is zero or more and never shrinks as the wait grows (starting now: none)', loss);
  all('g a wait never gives more years in total than starting now', fewer);
  all('g green years under "Start now" and each loss are the figures "Details" prints (same sum, same rounding)', same);
  all('g no green years starting now (under 0.05): the loss is counted in green + yellow years, above zero wherever the model has yellow years to lose', unit);
  // difficulty 10 today: own pace 1.60 at 85 (1 + 55/8 + 0.6 × 4 > 10)
  const Y = setPerson(M, 3, 85, 'M', null, 1.60, 0.85, 0).you, h = M.path3(Y, 0.85, 1.60, 0, 5), c = M.path3(Y, 1.60, 1.60, 0, 0), wc = M.waitCost(Y, 0.85, 1.60, 0, 5);
  ok(M.difficulty(85, 1.60) === 10 && h.reach === 0 && Math.abs(h.r - 1.60) < 1e-12 && Math.abs(h.tg - c.tg) < 1e-9 && Number.isFinite(wc.loss) && Number.isFinite(wc.base), 'g difficulty 10 today: reach 0, the reachable pace is the own pace, the result is finite');
}

/* ---------- h. no NaN, no Infinity, every loop ends ---------- */
QUIET = true;
{
  const bad = [];
  const fin = (x) => Array.isArray(x) ? x.every(fin) : Number.isFinite(x);
  const check = (Y, chosen, own, fsv, D, why) => {
    const y = M.yearsByStage(Y, chosen, own, fsv, D), h = M.path3(Y, chosen, own, fsv, D), w = M.waitCost(Y, chosen, own, fsv, D);
    const ok1 = fin(y) && sum(y) <= 140 + EPS && fin([h.tg, h.r, h.reach]) && fin(h.d) && fin([w.base, w.loss, w.r]) && typeof w.green === 'boolean';
    const st = [NOW_F - 1, NOW_F, NOW_F + 0.5, NOW_F + 30, NOW_F + 139].map((t) => M.stageAtRate(Y, t, chosen, own, fsv, D));
    if (!ok1 || !st.every((s) => Number.isInteger(s) && s >= 0 && s <= 6)) bad.push(why);
  };
  let n = 0;
  each(FULL, (age, sex, shift, own, chosen, sci) => {
    const Y = setPerson(M, 3, age, sex, shift, own, chosen, sci).you;
    GRID.waits.forEach((D) => { n++; check(Y, chosen, own, sci / 100, D, tag(age, sex, shift, own, chosen, sci, D)); });
  });
  [100, 120].forEach((bio) => GRID.own.forEach((own) => GRID.chosen.forEach((chosen) => GRID.waits.forEach((D) => {
    const S = M.reset({ mode: 'full', model: 3, you: { name: 'Kim', born: M.NOW_Y - 90, sex: 'M', bio: bio, rate0: own } }); S.you.rate = chosen;
    n++; check(S.you, chosen, own, 1, D, 'bio ' + bio + '/' + own + '/' + chosen + '/' + D);
  }))));
  let wk = 0;
  each(WEEKS_SLICE, (age, sex, shift, own, chosen, sci) => {
    const S = setPerson(M, 3, age, sex, shift, own, chosen, sci);
    GRID.waits.forEach((D) => { S.delay = D; wk++; const a = M.weeksTogether(S.people[0], 'new'), b = M.weeksTogether(S.people[0], 'ref'); if (!fin(a) || !fin(b)) bad.push('weeks ' + tag(age, sex, shift, own, chosen, sci, D)); });
    S.delay = 0;
  });
  QUIET = false;
  ok(!bad.length, 'h no NaN or Infinity, every stage 0-6, at most 140 years: ' + n + ' grid cases + bio 100 and 120, ' + wk + ' weeks cases' + (bad.length ? ' — ' + bad.length + ' bad: ' + bad.slice(0, 3).join(' | ') : ''));
}

/* ---------- the buyer's wait reaches the weeks; loved ones never wait ---------- */
{
  const S = setPerson(M, 3, 58, 'F', null, 1.10, 0.85, 0), spouse = S.people[0];
  const w0 = sum(M.weeksTogether(spouse, 'new')), r0 = sum(M.weeksTogether(spouse, 'ref'));
  S.delay = 10; const w10 = sum(M.weeksTogether(spouse, 'new')), r10 = sum(M.weeksTogether(spouse, 'ref'));
  S.wait = 'Your report is being written.'; const w10b = sum(M.weeksTogether(spouse, 'new'));
  S.delay = 0;
  ok(w10 <= w0 && w10 < w0 && r10 === r0 && w10b === w10, 'g the buyer\'s wait (S.delay, never S.wait) lowers the weeks on the new path, today\'s path never moves');
}

/* ---------- p. plan 38: green won back with no green years today (plan 37 report, Finding 3) ---------- */
// Person 3 of the figures file: a man of 70, pace 1.20, biological age 84.0. Model 2 gives him 9.8 green years on Healthy.
QUIET = true;
{
  // reset() replaces the model's state, so each person is used before the next setPerson: model 2 first, then model 3
  const g2 = M.yearsByStage(setPerson(M, 2, 70, 'M', 14, 1.20, 0.85, 0).you, 0.85, 1.20, 0)[0];
  const P3 = setPerson(M, 3, 70, 'M', 14, 1.20, 0.85, 0).you, g3 = M.yearsByStage(P3, 0.85, 1.20, 0, 0)[0], cur = M.yearsByStage(P3, 1.20, 1.20, 0, 0)[0];
  const w5 = M.waitCost(P3, 0.85, 1.20, 0, 5), g5 = M.yearsByStage(P3, 0.85, 1.20, 0, 5)[0]; // the Should, checked below
  const wAll = [1, 5, 10].map((D) => ({ w: M.waitCost(P3, 0.85, 1.20, 0, D), g: M.yearsByStage(P3, 0.85, 1.20, 0, D)[0] })); // Finding 5, below
  QUIET = false;
  ok(cur === 0 && g3 > 0, 'p P3 (man 70, pace 1.20, biological age 84.0) has no green years today and wins some back on Healthy: ' + g3.toFixed(2) + ' (model 2: ' + g2.toFixed(2) + ')');
  QUIET = true;

  // the cliff: a hair of biological age across the line where the tables give no green years must not take them all away
  const cliff = [];
  [['pace 1.20', () => 1.20], ['pace = bio / 70', (b) => b / 70]].forEach(([how, ownOf]) => [0, 1, 5].forEach((D) => {
    let prev = null;
    for (let k = 810; k <= 840; k++) {
      const bio = k / 10, own = ownOf(bio), g = M.yearsByStage(setPerson(M, 3, 70, 'M', bio - 70, own, 0.85, 0).you, 0.85, own, 0, D)[0];
      if (prev) cliff.push({ ok: Math.abs(g - prev.g) < 0.5, why: how + ' wait ' + D + ' bio ' + prev.bio.toFixed(1) + ' → ' + bio.toFixed(1) + ': ' + prev.g.toFixed(2) + ' → ' + g.toFixed(2) });
      prev = { bio, g };
    }
  }));
  QUIET = false;
  all('p no cliff: a man of 70 on Healthy, biological age 81.0 to 84.0 in steps of 0.1, neighbours differ by less than 0.5 green years (waits 0, 1, 5, over this range only; the wait buttons\' own jump lower down, about 72 to 79, predates plan 38: its Finding 6)', cliff);
  QUIET = true;

  // plan 37's grid of 120 (report-checks/reach.js): biological age as the page works it out, round(pace × age, 1)
  const won = [], stay = [];
  for (const sex of ['F', 'M']) for (let age = 40; age <= 85; age += 5) for (const own of [1.00, 1.10, 1.20, 1.30, 1.40, 1.50]) {
    const shift = Math.round(own * age * 10) / 10 - age, Y = setPerson(M, 3, age, sex, shift, own, own, 0).you;
    if (M.yearsByStage(Y, own, own, 0, 0)[0] >= MONTH / 2) continue;
    stay.push({ ok: GRID.waits.every((D) => M.yearsByStage(Y, own, own, 0, D)[0] === 0), why: tag(age, sex, shift.toFixed(1), own, own, 0, 'all') });
    [0.85, 0.70].forEach((r) => {
      if (!(M.bioAtRate(Y, NOW_F + MONTH, r, own, 0) < B(Y))) return; // a path that does not bring biological age down wins nothing back
      const g = M.yearsByStage(Y, r, own, 0, 0)[0];
      won.push({ ok: g > 0, why: tag(age, sex, shift.toFixed(1), own, r, 0, 0) + ' green ' + g.toFixed(2) });
    });
  }
  QUIET = false;
  all('p no green years today and a healthier path that brings biological age down: green years above 0.0 (plan 37\'s grid of 120, Healthy and Optimal)', won);
  all('p no green years today, today\'s path (no change), any wait: green stays 0.0', stay);
  QUIET = true;

  // the Should: waiting costs a buyer with no green years today something (w5, g5 read with P3 above)
  QUIET = false;
  ok(w5.green && w5.loss > 0.05 && g3 - g5 > 0.05, 'p P3 on Healthy, Wait 5 years: green falls by more than 0.05 (' + g3.toFixed(2) + ' → ' + g5.toFixed(2) + ', the panel\'s loss ' + w5.loss.toFixed(2) + ')');
  // pinned so a change is a decision, not an accident: only the run of months that starts now counts (Finding 5, Matthew's call)
  ok(wAll.every((x) => x.g === 0 && x.w.green && x.w.loss === x.w.base && Math.abs(x.w.base - g3) < MONTH / 2), 'p Finding 5: P3 on Healthy loses all ' + g3.toFixed(2) + ' green years on Wait 1, 5 and 10 years');
}

// Report-shaped people (plan 38 F6): a Full Report's biological age is age + shift, not pace × age.
const REPORT = { sexes: ['F', 'M'], ages: [40, 45, 50, 55, 60, 65, 70, 75, 80, 85], own: [1.00, 1.10, 1.20, 1.30, 1.40, 1.50], shifts: [-5, 0, 5, 10, 15, 20] };
function eachReport(fn) { for (const sex of REPORT.sexes) for (const age of REPORT.ages) for (const own of REPORT.own) for (const shift of REPORT.shifts) fn(age, sex, shift, own); }

/* ---------- p. model 3's green years with no wait are model 2's (rule 3), on every path ---------- */
QUIET = true;
{
  const t2 = [], rep = [];
  each(FULL, (age, sex, shift, own, chosen, sci) => {
    const g2 = M.yearsByStage(setPerson(M, 2, age, sex, shift, own, chosen, sci).you, chosen, own, sci / 100)[0];
    const g3 = M.yearsByStage(setPerson(M, 3, age, sex, shift, own, chosen, sci).you, chosen, own, sci / 100, 0)[0];
    t2.push({ ok: Math.abs(g2 - g3) <= MONTH + EPS, why: tag(age, sex, shift, own, chosen, sci, 0) + ' ' + g2.toFixed(2) + ' vs ' + g3.toFixed(2) });
  });
  eachReport((age, sex, shift, own) => [own, 0.85, 0.70, 1.25, 1.60].forEach((chosen) => [0, 100].forEach((sci) => {
    const g2 = M.yearsByStage(setPerson(M, 2, age, sex, shift, own, chosen, sci).you, chosen, own, sci / 100)[0];
    const g3 = M.yearsByStage(setPerson(M, 3, age, sex, shift, own, chosen, sci).you, chosen, own, sci / 100, 0)[0];
    rep.push({ ok: Math.abs(g2 - g3) <= MONTH + EPS, why: tag(age, sex, shift, own, chosen, sci, 0) + ' ' + g2.toFixed(2) + ' vs ' + g3.toFixed(2) });
  })));
  QUIET = false;
  all('p no wait: model 3\'s green years equal model 2\'s within one month on every path and science (T2\'s grid)', t2);
  all('p the same for report-shaped people (biological age = age + shift, −5 to +20)', rep);
}

/* ---------- p. report-shaped people: nothing breaks, stories 1 and 3 hold ---------- */
QUIET = true;
{
  const bad = [], won = [], today = [];
  const fin = (x) => Array.isArray(x) ? x.every(fin) : Number.isFinite(x);
  eachReport((age, sex, shift, own) => {
    const g2 = M.yearsByStage(setPerson(M, 2, age, sex, shift, own, own, 0).you, own, own, 0)[0]; // before model 3's reset (see P3)
    const Y = setPerson(M, 3, age, sex, shift, own, own, 0).you;
    [own, 0.85, 0.70, 1.25, 1.60].forEach((chosen) => [0, 100].forEach((sci) => GRID.waits.forEach((D) => {
      const y = M.yearsByStage(Y, chosen, own, sci / 100, D), w = M.waitCost(Y, chosen, own, sci / 100, D);
      if (!(fin(y) && y.every((v) => v >= 0) && sum(y) <= 140 + EPS && fin([w.base, w.loss]) && w.loss >= 0)) bad.push(tag(age, sex, shift, own, chosen, sci, D));
    })));
    const g3 = M.yearsByStage(Y, own, own, 0, 0)[0];
    today.push({ ok: Math.abs(g2 - g3) < 1e-9, why: tag(age, sex, shift, own, own, 0, 0) + ' ' + g2.toFixed(3) + ' vs ' + g3.toFixed(3) });
    if (g3 >= MONTH / 2) return;
    [0.85, 0.70].forEach((r) => { if (r < own && M.bioAtRate(Y, NOW_F + MONTH, r, own, 0) < B(Y)) won.push({ ok: M.yearsByStage(Y, r, own, 0, 0)[0] > 0, why: tag(age, sex, shift, own, r, 0, 0) }); });
  });
  QUIET = false;
  ok(!bad.length, 'p report-shaped people: no NaN, no negative years, at most 140 years, a loss never below 0 (' + (REPORT.sexes.length * REPORT.ages.length * REPORT.own.length * REPORT.shifts.length) + ' people × 5 paths × 2 science × 4 waits)' + (bad.length ? ' — ' + bad.length + ' bad: ' + bad.slice(0, 3).join(' | ') : ''));
  all('p report-shaped people with no green years today win some back on a healthier path that brings biological age down', won);
  all('p report-shaped people, today\'s path: green years equal model 2\'s to the month', today);
}

/* ---------- k. the old design with model 3 ---------- */
{
  const S = M.reset({ mode: 'full', model: 3, you: { name: 'Kim', born: 1968, sex: 'F', rate0: 1.1 }, key_people: [{ name: 'Tom', rel: 'spouse' }] });
  ok(/<select id="ht-a-sex" aria-label="Sex"><option value="" selected>Not set<\/option>/.test(M.shellHtml({ mode: 'full' })) && S.people[0].sex === '', 'k model 3: the old design\'s sex select starts on "Not set" and named people keep no sex, as model 2');
  ok(M.cleanPerson({ name: 'Ann', rel: 'friend', born: 1990, sex: '', rate: 'same' }).sex === '', 'k model 3: cleanSex keeps "not set", as model 2');
  // boot the old design on a stub page: no throw
  let err = null;
  try {
    // any element: a property set is kept, anything else is a no-op function or 0 (canvas, classList, style, events)
    const stub = () => { const kept = {}; return new Proxy(function () {}, {
      get: (t, k) => (k in kept ? kept[k] : k === Symbol.toPrimitive ? () => 0 : k === 'length' ? 0 : k === 'then' ? undefined : stub()),
      set: (t, k, v) => { kept[k] = v; return true; }, apply: () => stub() }); };
    const root = stub();
    const doc = { getElementById: (id) => (id === 'hdlv2-ht-root' ? root : null), querySelector: () => null, readyState: 'complete', addEventListener() {}, createElement: () => stub(), fonts: null };
    load(SRC, null, { document: doc, HDLV2_HT: { mode: 'full', model: 3, you: { name: 'Kim', born: 1968, sex: 'F', rate0: 1.1, bio: 60 }, title: 'Healthspan Timeline', offer: {} }, localStorage: { getItem: () => null, setItem() {} }, devicePixelRatio: 1, innerWidth: 1200, setTimeout, clearTimeout, getComputedStyle: () => ({ getPropertyValue: () => '#000' }), requestAnimationFrame: (f) => f(), addEventListener() {} });
  } catch (e) { err = e; }
  ok(!err, 'k the old design boots with model 3 without an error' + (err ? ': ' + err.message : ''));
}

finish();
