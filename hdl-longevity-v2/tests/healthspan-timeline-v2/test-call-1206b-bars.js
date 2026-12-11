#!/usr/bin/env node
/**
 * Plan 54, B1, B3 and B4 (BUILD 54): yellow and orange move with the pace slider, the dependent-years bar shrinks, and
 * the one sentence about the years after green, all behind hdlv2_ff_ht_paths_v2. The REAL model and the REAL v2 view
 * (lib-1206b.js: model 3, bars_v2 on). Exact figures are read from path3, the path the page draws.
 *
 *   B1  today's path is unchanged; at every other pace of the T0 grid (no science, wait 0 and 5) yellow and orange are
 *       today's x (pace within reach / today's pace), and green, red and grey are the switch-off figures for that pace,
 *       except where the belt adds to yellow (listed); the slider moves both, smaller at today's pace less 0.05 and
 *       larger at plus 0.05, never smaller as the pace gets worse (0.60 to 1.60); Matthew's case, A from 1.05 to 0.60,
 *       orange is 0.57 of today's; a better pace never ends sooner than today's path (ages 30 to 90, both sexes, four
 *       paces today, every better pace in steps of 0.05, wait 0 and 5)
 *   B3  depBarHtml(y, ref): the bar is 100 x t / max(t, ref) per cent wide (7.9 against 10.6: 74.53 %), full at a worse
 *       pace; switch off, today's string
 *   B4  the sentence after "In this version": the four combinations of the two switches
 *
 * Run:  node tests/healthspan-timeline-v2/test-call-1206b-bars.js
 */
'use strict';

const vm = require('vm');
const { world, person, pacesFor, sum, PEOPLE, read } = require('./lib-1206b.js');

let PASS = 0, FAIL = 0;
const fails = [];
function ok(cond, label) { if (cond) PASS++; else { FAIL++; fails.push(label); } console.log((cond ? 'PASS  ' : 'FAIL  ') + label); }
const show = a => a.length ? ': ' + a.slice(0, 3).join('; ') + (a.length > 3 ? ' (+' + (a.length - 3) + ')' : '') : '';
const near = (a, b) => Math.abs(a - b) < 1e-9;

const { ctx, M } = world();
const on = k => person(M, k, { paths_v2: true }), off = k => person(M, k);
const pathOn = (k, r, D) => { const { Y, r0 } = on(k); return M.path3(Y, r, r0, 0, D); };
const pathOff = (k, r, D) => { const { Y, r0 } = off(k); return M.path3(Y, r, r0, 0, D); };
const end = h => h.tg + sum(h.d);

/* ---------- B1 ---------- */
const today = [], prop = [], rest = [], belt = [];
Object.keys(PEOPLE).forEach(k => {
  const r0 = PEOPLE[k].rate0, t0 = pathOn(k, r0, 0), t0off = pathOff(k, r0, 0);
  if (!(near(t0.tg, t0off.tg) && t0.d.every((v, i) => near(v, t0off.d[i])))) today.push(k);
  pacesFor(r0).filter(r => r !== r0).forEach(r => [0, 5].forEach(D => {
    const h = pathOn(k, r, D), h0 = pathOff(k, r, D), f = h.r / r0, tag = k + ' ' + r + ' wait ' + D;
    const beltYears = h.d[0] - t0.d[0] * f;
    if (beltYears > 1e-9) belt.push(tag + ' +' + beltYears.toFixed(2) + 'y');
    else if (!near(h.d[0], t0.d[0] * f)) prop.push(tag + ' yellow');
    if (!near(h.d[1], t0.d[1] * f)) prop.push(tag + ' orange');
    if (!(near(h.tg, h0.tg) && near(h.d[2], h0.d[2]) && near(h.d[3], h0.d[3]))) rest.push(tag);
  }));
});
ok(!today.length, 'B1 switch on: today\'s path is the switch-off path for A, B and C' + show(today));
ok(!prop.length, 'B1 every other pace: yellow and orange are today\'s x (pace within reach / today\'s pace)' + show(prop));
ok(!rest.length, 'B1 every other pace: green, red and grey are the switch-off figures' + show(rest));
console.log('      cells where the belt adds to yellow: ' + (belt.length ? belt.join('; ') : 'none'));

// where the belt adds to yellow (a person with no green left: a better pace may not end sooner) yellow is not today's
// share, so the two checks below read orange there and list the cells
const beltAt = (k, r) => { const r0 = PEOPLE[k].rate0, h = pathOn(k, r, 0); return r < r0 && h.d[0] - pathOn(k, r0, 0).d[0] * h.r / r0 > 1e-9; };
const moves = [], mono = [], skipped = [];
Object.keys(PEOPLE).forEach(k => {
  const r0 = PEOPLE[k].rate0, rl = Math.round((r0 - 0.05) * 100) / 100, t = pathOn(k, r0, 0), lo = pathOn(k, rl, 0), hi = pathOn(k, Math.round((r0 + 0.05) * 100) / 100, 0);
  [0, 1].forEach(i => {
    if (i === 0 && beltAt(k, rl)) { skipped.push(k + ' yellow at ' + rl); return; }
    if (!(lo.d[i] < t.d[i] && hi.d[i] > t.d[i])) moves.push(k + (i ? ' orange ' : ' yellow ') + [lo.d[i], t.d[i], hi.d[i]].map(v => v.toFixed(3)).join(' / '));
  });
  let prev = null;
  for (let n = 60; n <= 160; n++) {
    const h = pathOn(k, n / 100, 0), belt = beltAt(k, n / 100);
    if (prev && ((!belt && !prev.belt && h.d[0] < prev.d[0] - 1e-9) || h.d[1] < prev.d[1] - 1e-9)) { mono.push(k + ' at ' + n / 100); break; }
    if (belt) skipped.push(k + ' yellow at ' + n / 100);
    prev = { d: h.d, belt };
  }
});
ok(!moves.length, 'B1 the slider moves both: smaller at today\'s pace less 0.05, larger at plus 0.05' + show(moves));
ok(!mono.length, 'B1 from 0.60 to 1.60 neither yellow nor orange gets smaller as the pace gets worse' + show(mono));
console.log('      yellow not checked where the belt fires: ' + (skipped.length ? skipped.length + ' paces of ' + [...new Set(skipped.map(x => x.split(' ')[0]))].join(', ') + ' (' + skipped.slice(0, 4).join('; ') + (skipped.length > 4 ? ' …' : '') + ')' : 'none'));
{
  const o = pathOn('A', 0.6, 0).d[1] / pathOn('A', 1.05, 0).d[1];
  ok(Math.abs(o - 0.57) < 0.005, 'B1 Matthew\'s case: A from 1.05 to 0.60, orange is ' + o.toFixed(3) + ' of today\'s (0.57)');
}
const sooner = [];
let cells = 0;
for (let age = 30; age <= 90; age += 5) ['F', 'M'].forEach(sex => [0.8, 1.05, 1.32, 1.6].forEach(r0 => {
  const S = M.reset({ mode: 'full', model: 3, bars_v2: true, paths_v2: true, you: { name: 'G', born: M.NOW_Y - age, sex, rate0: r0, bio: Math.round(r0 * age * 10) / 10 } });
  const base = end(M.path3(S.you, r0, r0, 0, 0));
  for (let n = Math.round(r0 * 100) - 5; n >= 60; n -= 5) [0, 5].forEach(D => { cells++; const e = end(M.path3(S.you, n / 100, r0, 0, D)); if (e < base - 1e-9) sooner.push(age + sex + ' ' + r0 + ' at ' + n / 100 + ' wait ' + D); });
}));
ok(cells > 1000 && !sooner.length, 'B1 a better pace never ends sooner than today\'s path (' + cells + ' cells)' + show(sooner));

/* ---------- B3 ---------- */
on('A');
const y = { orange: 5.0, red: 1.9, grey: 1.0 }, bar = M.depBarHtml(y, 10.6);
ok(/^<div class="ht-sbar ht-depbar" style="width:74\.53%"/.test(bar), 'B3 7.9 against 10.6: the bar is 74.53 % wide');
ok(/style="width:100\.00%"/.test(M.depBarHtml(y, 6)), 'B3 a worse pace (7.9 against 6): the bar is full width');
const inner = s => s.replace(/ style="width:[\d.]+%"/, '');
ok(inner(bar) === (off('A'), M.depBarHtml(y)), 'B3 the three colours keep their shares inside the bar');
off('A');
ok(M.depBarHtml(y, 10.6) === M.depBarHtml(y), 'B3 switch off: today\'s string, whatever the second figure');

/* ---------- B4 ---------- */
vm.runInNewContext(read('assets/js/hdlv2-healthspan-timeline-v2-view.js'), ctx);
const V = ctx.HDLV2HealthspanTimelineV2;
const TODAY1 = 'In this version, the years after the green stage keep the same length at any pace; a slower pace moves them out of dependent and bedridden into early limits.';
const TODAY2 = 'Future science is counted like a slower pace.';
const NEW1 = 'A slower pace shortens the years after the green stage: yellow and orange shrink in step with your pace, red and grey shrink faster. A faster pace stretches them.';
const NEW2 = 'Future science slows ageing in every stage, so each stage lasts longer.';
[[false, false, TODAY1 + ' ' + TODAY2], [true, false, NEW1 + ' ' + TODAY2], [false, true, TODAY1 + ' ' + NEW2], [true, true, NEW1 + ' ' + NEW2]].forEach(([p, s, want]) => {
  [false, true].forEach(notes => {
    const cfg = { mode: 'full', model: 3, bars_v2: true, show_science: true, notes, paths_v2: p, science_v2: s };
    const S = M.reset(Object.assign({ you: { name: 'A', born: 1976, sex: 'F', rate0: 1.05, bio: 52.5 } }, cfg));
    V.use(S, cfg);
    const html = V.pageHtml(cfg);
    ok(html.includes((notes ? '<li>' : '<p>') + want + (notes ? '</li>' : '</p>')), 'B4 paths_v2 ' + (p ? 'on' : 'off') + ', science_v2 ' + (s ? 'on' : 'off') + ', notes ' + (notes ? 'on' : 'off') + ': the sentence reads as written');
  });
});

if (fails.length) console.log('\nFailed:\n  ' + fails.join('\n  '));
console.log('\nSCENARIO: ' + (FAIL ? 'FAIL' : 'PASS') + ' (' + PASS + '/' + (PASS + FAIL) + ')');
process.exit(FAIL ? 1 : 0);
