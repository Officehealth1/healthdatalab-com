#!/usr/bin/env node
/**
 * Plan 47 (BUILD 47): a guard on the numbers, a proposal behind hdlv2_ff_ht_caps (HDLV2_HT.caps; test-guard-flag.php
 * pins the server's side), model 3 only. Runs the REAL model file in a vm whose clock reads 4 Dec 2026, 12:00 (grid.js),
 * on the planner's grid of 11,340 made-up cases (guard-grid.js), people as the test page has them.
 *
 *   G0  the flag: only caps === true with model 3 turns it on; with models 1 and 2, or any other value, nothing
 *   Y3  guard off (and with models 1 and 2, on or off): yearsByStage, stageAtRate and weeksTogether equal build 46's
 *       model file over the grid (fixtures/guard-off-868d284e.json, made by make-guard-baseline.js), 0 differences
 *   Y4  guard on: no path past its limit (the 100th birthday plus 10 x the science slider's share, or the national
 *       table's years for a 100-year-old from today, whichever is later); a healthier pace never fewer years in total
 *       nor fewer green years; science on never fewer years than off; years needing help never larger with science;
 *       no negative stage; with science the four later stages equal the same path's without it (with bars_v2 on, the
 *       test site's, and off: G2 does not lean on R1-R3); the planner's named
 *       cases to 0.05 (planner-caps-47.txt); a loved one's lane and weeks follow their own ceiling; paths kept for one
 *       state are not served to the other
 *   Y6  (the model's part) ceilingAge: the age the ceiling cut the path at, exactly when it cut it, else 0; 0 with the
 *       guard off and with models 1 and 2
 *
 * Run:  node tests/healthspan-timeline-model3/test-guard.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { load } = require('./grid');
const { GRID47, person, each47, digests47 } = require('./guard-grid');

let PASS = 0, FAIL = 0;
const fails = [];
function ok(cond, label) { if (cond) PASS++; else { FAIL++; fails.push(label); } console.log((cond ? 'PASS  ' : 'FAIL  ') + label); }
function finish() {
  if (fails.length) console.log('\nFailed:\n  ' + fails.join('\n  '));
  console.log('\nSCENARIO: ' + (FAIL ? 'FAIL' : 'PASS') + ' (' + PASS + '/' + (PASS + FAIL) + ')');
  process.exit(FAIL ? 1 : 0);
}
/** Many cases, one line: the first few failures are named. */
function all(label, n, bad) { ok(n > 0 && !bad.length, label + ' (' + n + ' cases' + (bad.length ? ', ' + bad.length + ' fail: ' + bad.slice(0, 3).join(' | ') : '') + ')'); }

const plugin = path.join(__dirname, '..', '..');
const SRC = fs.readFileSync(path.join(plugin, 'assets/js/hdlv2-healthspan-timeline.js'), 'utf8');
const M = load(SRC).HDLV2HealthspanTimeline, NOW_Y = M.NOW_Y, NOW_F = M.NOW_F;
const sum = (a) => a.reduce((x, y) => x + y, 0);
const ON = { model: 3, bars_v2: true, caps: true }, OFF = { model: 3, bars_v2: true };
const hasAge = typeof M.ceilingAge === 'function';
ok(hasAge, 'the model exports ceilingAge(p, r, r0, fs, D)');
const ceil = (Y, r, r0, fs, D) => (hasAge ? M.ceilingAge(Y, r, r0, fs, D || 0) : NaN);
/** G1's limit in calendar years, worked out here from the plan: the later of the two. */
const limitOf = (p, fs) => Math.max(p.born + 100 + 10 * fs, NOW_F + M.ex(p.sex, 100));

/* ---------- G0: the flag ---------- */
console.log('--- G0 the flag');
{
  const at = (cfg) => { const S = person(M, cfg, 52, 'F', 1.05); S.you.bio = 55; return ceil(S.you, 0.6, 1.05, 0, 0); };
  ok(at(ON) === 100, 'G0 model 3 with caps true: the test buyer at 0.60× is cut at 100 (' + at(ON) + ')');
  ok([OFF, { model: 3, bars_v2: true, caps: 1 }, { model: 3, bars_v2: true, caps: '1' }, { model: 3, bars_v2: true, caps: 'true' }, { model: 3, bars_v2: true, caps: false }].every((c) => at(c) === 0),
    'G0 caps absent, 1, "1", "true" or false: off (only true counts, as the page\'s other switches)');
  ok([1, 2].every((m) => at({ model: m, bars_v2: true, caps: true }) === 0), 'G0 models 1 and 2 with caps true: off');
}

/* ---------- Y3: guard off, build 46's numbers ---------- */
console.log('--- Y3 guard off: build 46\'s numbers over the grid (about 45 s)');
{
  const want = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'guard-off-868d284e.json'), 'utf8'));
  ok(want.md5 === '868d284edb22065ab8ccc96d0711d859' && want.now === '2026-12-04 12:00 local', 'Y3 the fixture is named for the bb9c792 model file and the fixed clock');
  const runs = [[3, OFF, 'model 3, guard off'], [1, { model: 1, bars_v2: true }, 'model 1, guard off'], [1, { model: 1, bars_v2: true, caps: true }, 'model 1, caps true'],
    [2, { model: 2, bars_v2: true }, 'model 2, guard off'], [2, { model: 2, bars_v2: true, caps: true }, 'model 2, caps true']];
  runs.forEach(([m, cfg, words]) => {
    const got = digests47(M, cfg), base = want.models[m], diff = [];
    Object.keys(base.digests).forEach((f) => GRID47.ages.forEach((a) => { if (got.digests[f][a] !== base.digests[f][a]) diff.push(f + ' age ' + a); }));
    ok(!diff.length && JSON.stringify(got.counts) === JSON.stringify(base.counts),
      'Y3 ' + words + ': yearsByStage' + (m === 3 ? ' (and with a 5-year wait)' : '') + ', stageAtRate and weeksTogether equal build 46\'s on ' + base.counts.yearsByStage + ' cases (' + diff.length + ' groups differ' + (diff.length ? ': ' + diff.slice(0, 3).join(', ') : '') + ')');
  });
}

/* ---------- Y4: guard on over the grid ---------- */
/** The guard's guarantees over the planner's grid, with the page flags in cfg; words name the run. */
function guardGrid(cfg, words) {
  const bad = { past: [], total: [], green: [], sciFewer: [], help: [], neg: [], later: [] };
  let n = 0, nSci = 0, cut = 0, latest = 0;
  const key = (age, sex, r0, fsv) => age + sex + ' own ' + r0.toFixed(2) + ' sci ' + fsv;
  const prev = {}, offTot = {};
  each47((age, sex, r0, fsv, r) => {
    const S = person(M, cfg, age, sex, r0), Y = S.you, fs = fsv / 100, y = M.yearsByStage(Y, r, r0, fs, 0), tot = sum(y), k = key(age, sex, r0, fsv), tag = k + ' -> ' + r.toFixed(2);
    n++;
    const lim = limitOf(Y, fs), h = M.path3(Y, r, r0, fs, 0);
    latest = Math.max(latest, age + tot);
    if (NOW_F + tot > lim + 1 / 12 + 1e-9 || h.tg + sum(h.d) > lim + 1e-9) bad.past.push(tag + ' ends ' + (age + tot).toFixed(1));
    if (ceil(Y, r, r0, fs, 0) > 0) cut++;
    if (y.some((v) => v < -1e-9) || h.d.some((v) => v < -1e-9)) bad.neg.push(tag);
    const p = prev[k]; // paces run 0.60 up: the one before is healthier
    if (p && tot > p.tot + 0.09) bad.total.push(tag + ' ' + tot.toFixed(2) + ' after ' + p.tot.toFixed(2));
    if (p && y[0] > p.green + 0.09) bad.green.push(tag);
    prev[k] = { tot, green: y[0] };
    const k0 = age + sex + r0 + '|' + r;
    if (fsv === 0) offTot[k0] = { tot, help: y[2] + y[3] + y[4], d: h.d };
    else {
      nSci++;
      const o = offTot[k0];
      if (tot < o.tot - 0.09) bad.sciFewer.push(tag + ' ' + tot.toFixed(2) + ' < ' + o.tot.toFixed(2));
      if (y[2] + y[3] + y[4] > o.help + 0.09) bad.help.push(tag + ' ' + (y[2] + y[3] + y[4]).toFixed(2) + ' > ' + o.help.toFixed(2));
      if (h.d.some((v, i) => Math.abs(v - o.d[i]) > 1e-9)) bad.later.push(tag);
    }
  });
  ok(n === 11340, 'Y4 ' + words + ': the planner\'s grid, ' + n + ' cases, ' + cut + ' of them cut by the ceiling; latest end age ' + latest.toFixed(1));
  all('Y4 ' + words + ': no path past its limit (the 100th birthday + 10 x science, or a 100-year-old\'s table years from today)', n, bad.past);
  ok(latest < 110, 'Y4 ' + words + ': no one on the grid lives past 110 (latest ' + latest.toFixed(1) + '; the planner\'s trial: 109)');
  all('Y4 ' + words + ': a healthier pace never shows fewer years in total', n, bad.total);
  all('Y4 ' + words + ': a healthier pace never shows fewer green years', n, bad.green);
  all('Y4 ' + words + ': future science on never shows fewer years than off', nSci, bad.sciFewer);
  all('Y4 ' + words + ': the years needing help (orange, red, grey) are never larger with science', nSci, bad.help);
  all('Y4 ' + words + ': no negative stage, in the counted years or the path', n, bad.neg);
  all('Y4 ' + words + ': with science the four later stages are the same path\'s without it, exactly', nSci, bad.later);
}
console.log('--- Y4 guard on over the grid');
guardGrid(ON, 'bars_v2 on (the test site)');
guardGrid({ model: 3, caps: true }, 'bars_v2 off');

/* ---------- Y4: the planner's named cases (planner-caps-47.txt, right columns), to 0.05 ---------- */
console.log('--- Y4 the planner\'s named cases');
{
  // [title, age, sex, own, biological age or null, science, chosen pace, green yellow orange red grey]
  const CASES = [
    ['the test buyer', 52, 'F', 1.05, 55.0, 0, 0.60, [34.3, 5.2, 7.2, 0.3, 0.0]], ['the test buyer', 52, 'F', 1.05, 55.0, 0, 0.70, [34.3, 5.0, 7.1, 0.5, 0.2]],
    ['the test buyer', 52, 'F', 1.05, 55.0, 0, 0.85, [26.0, 4.2, 7.2, 0.9, 0.6]], ['the test buyer', 52, 'F', 1.05, 55.0, 0, 1.05, [16.3, 2.2, 7.1, 1.3, 2.2]],
    ['the test buyer', 52, 'F', 1.05, 55.0, 100, 0.60, [44.3, 5.2, 7.2, 0.3, 0.0]], ['the test buyer', 52, 'F', 1.05, 55.0, 100, 0.70, [44.3, 5.0, 7.1, 0.5, 0.2]],
    ['the test buyer', 52, 'F', 1.05, 55.0, 100, 0.85, [30.6, 4.2, 7.2, 0.9, 0.6]], ['the test buyer', 52, 'F', 1.05, 55.0, 50, 0.60, [39.3, 5.2, 7.2, 0.3, 0.0]],
    ['aged 80', 80, 'F', 1.60, null, 0, 0.60, [17.0, 0.9, 1.1, 0.1, 0.0]], ['aged 80', 80, 'F', 1.60, null, 0, 0.70, [17.0, 0.8, 1.1, 0.2, 0.0]],
    ['aged 80', 80, 'F', 1.60, null, 0, 1.60, [0.0, 0.2, 1.1, 0.3, 0.6]],
    ['aged 30', 30, 'F', 0.70, null, 0, 0.70, [49.6, 12.2, 6.8, 0.4, 0.1]], ['aged 30', 30, 'F', 0.70, null, 0, 0.60, [49.6, 13.0, 6.2, 0.3, 0.0]],
    ['aged 99', 99, 'F', 1.00, null, 0, 0.60, [0.0, 0.8, 1.2, 0.1, 0.0]], ['aged 99', 99, 'F', 1.00, null, 0, 1.00, [0.0, 0.3, 1.3, 0.2, 0.4]],
    ['aged 99', 99, 'F', 1.00, null, 0, 1.60, [0.0, 0.2, 1.1, 0.3, 0.6]]
  ];
  CASES.forEach(([title, age, sex, r0, bio, fsv, r, want]) => {
    const S = person(M, ON, age, sex, r0);
    if (bio != null) S.you.bio = bio;
    const y = M.yearsByStage(S.you, r, r0, fsv / 100, 0), gap = Math.max(...y.map((v, i) => Math.abs(v - want[i])));
    ok(gap <= 0.0501, 'Y4 ' + title + ' (' + age + ' ' + sex + ', own ' + r0.toFixed(2) + ') at ' + r.toFixed(2) + '×, science ' + fsv + ': ' + y.map((v) => v.toFixed(1)).join(' ') + ' = ' + sum(y).toFixed(1) + ' years (the trial: ' + want.join(' ') + '; largest gap ' + gap.toFixed(3) + ')');
  });
  // the guard off, the same buyer: today's numbers stand (the trial's left columns)
  const S = person(M, OFF, 52, 'F', 1.05); S.you.bio = 55;
  const y = M.yearsByStage(S.you, 0.6, 1.05, 0, 0);
  ok(Math.abs(sum(y) - 60.1) <= 0.0501 && Math.abs(y[0] - 47.3) <= 0.0501, 'Y4 the guard off, the test buyer at 0.60×: ' + sum(y).toFixed(1) + ' years, ' + y[0].toFixed(1) + ' green, as build 46 (60.1, 47.3)');
}

/* ---------- Y4: loved ones follow their own ceiling ---------- */
console.log('--- Y4 loved ones');
{
  const house = (cfg) => {
    const S = person(M, cfg, 52, 'F', 1.05);
    S.you.bio = 55; S.you.rate = 0.6; S.fs = 100;
    S.people = [{ id: 'a', name: 'Alex', rel: 'spouse', born: NOW_Y - 47, sex: 'M', rate: 'same' }, { id: 'b', name: 'Sam', rel: 'child', born: NOW_Y - 27, sex: 'F', rate: 0.7 }];
    return S;
  };
  const lastAlive = (p, r, r0, fs) => { let t = NOW_Y; for (let k = 0; k < 140; k++) { const st = M.stageAtRate(p, NOW_Y + k + 0.5, r, r0, fs, 0); if (st >= 1 && st <= 5) t = NOW_Y + k + 0.5; } return t; };
  const S = house(ON), sp = S.people[0], ch = S.people[1];
  const spEnd = lastAlive(sp, 0.6, 1.05, 1), chEnd = lastAlive(ch, 0.7, 0.7, 1);
  ok(spEnd <= limitOf(sp, 1) + 1e-9 && spEnd > limitOf(sp, 1) - 2, 'Y4 a spouse on "Same as you" (47) at 0.60× with science at wild: the lane\'s last year is ' + (spEnd - sp.born).toFixed(1) + ', inside their own limit of ' + (limitOf(sp, 1) - sp.born).toFixed(0));
  ok(chEnd <= limitOf(ch, 1) + 1e-9 && chEnd > limitOf(ch, 1) - 2, 'Y4 a child with their own pace (27, 0.70×), science at wild: the lane\'s last year is ' + (chEnd - ch.born).toFixed(1) + ', inside their own limit of ' + (limitOf(ch, 1) - ch.born).toFixed(0));
  const wOn = sum(M.weeksTogether(sp, 'new')), cOn = sum(M.weeksTogether(ch, 'new'));
  const S0 = house(OFF), wOff = sum(M.weeksTogether(S0.people[0], 'new')), cOff = sum(M.weeksTogether(S0.people[1], 'new'));
  ok(wOn < wOff && cOn < cOff, 'Y4 their weeks together on the new path are fewer with the guard (spouse ' + wOn.toFixed(0) + ' against ' + wOff.toFixed(0) + ', child ' + cOn.toFixed(0) + ' against ' + cOff.toFixed(0) + ')');
  const chOff = lastAlive(S0.people[1], 0.7, 0.7, 1);
  ok(chOff > limitOf(ch, 1), 'Y4 the guard off, the same child\'s lane runs past that limit (to ' + (chOff - ch.born).toFixed(1) + '), so the check above can fail');
}

/* ---------- Y4: one state's paths are not served to the other ---------- */
console.log('--- Y4 kept paths');
{
  const tot = (cfg) => { const S = person(M, cfg, 52, 'F', 1.05); S.you.bio = 55; return sum(M.yearsByStage(S.you, 0.6, 1.05, 0, 0)); };
  const a = tot(ON), b = tot(OFF), c = tot(ON), d = tot(OFF);
  ok(Math.abs(a - 47.1) <= 0.0501 && Math.abs(b - 60.1) <= 0.0501 && a === c && b === d, 'Y4 on, off, on, off in one page: ' + [a, b, c, d].map((v) => v.toFixed(1)).join(', ') + ' (each state its own kept paths)');
}

/* ---------- Y6 (the model's part): ceilingAge ---------- */
console.log('--- Y6 ceilingAge');
{
  const buyer = (cfg) => { const S = person(M, cfg, 52, 'F', 1.05); S.you.bio = 55; return S.you; };
  const Y = buyer(ON);
  const got = [[0.6, 0], [0.6, 0.3], [0.6, 1], [1.05, 0], [0.85, 0], [0.6, 0.5]].map(([r, fs]) => ceil(Y, r, 1.05, fs, 0));
  ok(got[0] === 100 && got[1] === 103 && got[2] === 110 && got[3] === 0 && got[4] === 0 && got[5] === 105,
    'Y6 the test buyer: at 0.60× cut at 100, at science 30 at 103, at wild at 110, at 50 at 105; own pace and 0.85× not cut (' + got.join(', ') + ')');
  const Yoff = buyer(OFF);
  ok([[0.6, 0], [0.6, 1]].every(([r, fs]) => ceil(Yoff, r, 1.05, fs, 0) === 0), 'Y6 the guard off: 0 everywhere');
  ok([1, 2].every((m) => { const P = buyer({ model: m, bars_v2: true, caps: true }); return ceil(P, 0.6, 1.05, 0, 0) === 0; }), 'Y6 models 1 and 2 with caps true: 0');
  // exactly when the path is cut: over the grid a cut path ends on its limit and an uncut one before it; with science
  // off, a cut path is one that ran past the limit with the guard off, and an uncut one did not
  let n = 0, n0 = 0;
  const bad = [], bad0 = [];
  each47((age, sex, r0, fsv, r) => {
    const S = person(M, ON, age, sex, r0), fs = fsv / 100, h = M.path3(S.you, r, r0, fs, 0), a = ceil(S.you, r, r0, fs, 0), lim = limitOf(S.you, fs), ends = h.tg + sum(h.d);
    const tag = age + sex + ' own ' + r0 + ' sci ' + fsv + ' -> ' + r + ': ' + a;
    n++;
    if (a ? Math.abs(a - (lim - S.you.born)) > 1e-9 || Math.abs(ends - lim) > 1e-6 : !(ends < lim)) bad.push(tag);
    if (fsv) return;
    n0++;
    const O = person(M, OFF, age, sex, r0), h0 = M.path3(O.you, r, r0, 0, 0), wasOver = h0.tg + sum(h0.d) > lim;
    if (!!a !== wasOver) bad0.push(tag + (wasOver ? ' (ran past with the guard off)' : ''));
  });
  all('Y6 ceilingAge is the limit\'s age on a cut path, which ends on the limit; 0 on a path that ends before it', n, bad);
  all('Y6 science off: cut exactly where the guard-off path runs past the limit', n0, bad0);
  const old = person(M, ON, 99, 'F', 1.0), a99 = ceil(old.you, 1.0, 1.0, 0, 0), lim99 = NOW_F + M.ex('F', 100) - old.you.born;
  ok(Math.abs(a99 - lim99) < 1e-9 && Math.round(a99) === 102, 'Y6 aged 99: the floor (a 100-year-old\'s table years from today) sets the age, ' + a99.toFixed(2) + ' (rounded ' + Math.round(a99) + ')');
}

finish();
