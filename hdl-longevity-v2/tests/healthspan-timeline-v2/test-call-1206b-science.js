#!/usr/bin/env node
/**
 * Plan 54, C1 and C3 (BUILD 54): future science as Matthew's Claude page works it out ("Healthspan Timeline working
 * mock-up", L597, L599, L609, L644-646), behind hdlv2_ff_ht_science_v2. The REAL model and the REAL v2 view
 * (lib-1206b.js: model 3, bars_v2 on).
 *
 *   C1  the knobs (start 2030, most 0.9, cap 0.85, doubling 7.5 years, span 30); dividend() with the cap; the growth
 *       curve; every stage is stretched (A and C at 0.74, science 100); one stage by hand (a stage that starts after
 *       2060 lasts its years without science / (1 - dividend), within a month); far more purple (A at 0.92, science
 *       100: at least five times the 3.08 years the base adds there); no ceiling (C at 0.60, science 100, past her
 *       120th year and past 140 years from today; with caps on as well, not stopped at 110); off: today's knobs
 *   C3  the words: "Future longevity science", the five words with a capital, the line under the slider when off, the
 *       Claude page's note in place of the three paragraphs, " · N without future science" beside the new path's bar;
 *       switch off: today's words
 *
 * Run:  node tests/healthspan-timeline-v2/test-call-1206b-science.js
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
const near = (a, b, e) => Math.abs(a - b) <= (e || 1e-9);

const { ctx, M } = world();
const SCI = { science_v2: true };
// the years the base (a48a445) adds for A at 0.92 with science at 100, no wait (probe on the base code, 2026-12-07)
const BASE_ADD_A_092 = 3.0833;

/* ---------- C1: knobs, dividend, growth ---------- */
ok(typeof M.fsKnobs === 'function' && typeof M.dividend === 'function' && typeof M.sciGrowth === 'function', 'C1 the model exports fsKnobs, dividend and sciGrowth');
if (typeof M.fsKnobs !== 'function' || typeof M.dividend !== 'function' || typeof M.sciGrowth !== 'function') finish();
person(M, 'A', SCI);
const k = M.fsKnobs();
ok(k.fsStart === 2030 && k.fsMax === 0.9 && k.fsCap === 0.85 && k.fsDouble === 7.5 && k.fsSpan === 30, 'C1 switch on: start 2030, most 0.9, cap 0.85, doubling 7.5, span 30');
ok(near(M.dividend(0.7, 1), 0.85, 0.001) && near(M.dividend(1.6, 1), 0.36, 0.001) && near(M.dividend(1.05, 0.5), 0.345, 0.001),
  'C1 dividend(0.7, 1) 0.85, (1.6, 1) 0.36, (1.05, 0.5) 0.345: ' + [M.dividend(0.7, 1), M.dividend(1.6, 1), M.dividend(1.05, 0.5)].map(v => v.toFixed(4)).join(', '));
ok(M.sciGrowth(0) === 0 && near(M.sciGrowth(7.5), 1 / 15) && near(M.sciGrowth(15), 3 / 15) && near(M.sciGrowth(30), 1) && M.sciGrowth(40) === 1 && M.sciGrowth(-3) === 0,
  'C1 growth: 0 at 0 years, 1/15 at 7.5, 3/15 at 15, 1 at 30 and 40');

/* ---------- C1: every stage stretched ---------- */
// on the model's path (the stage table reads it, and stops 300 years from today as Matthew's loop does)
['A', 'C'].forEach(kk => {
  const { Y, r0 } = person(M, kk, SCI), w = M.path3(Y, 0.74, r0, 1, 0), wo = M.path3(Y, 0.74, r0, 0, 0);
  ok(w.tg >= wo.tg && [0, 1, 2, 3].every(i => w.d[i] > wo.d[i]), 'C1 ' + kk + ' at 0.74, science 100: green as long or longer, yellow, orange, red, grey each longer (' + [w.tg - M.NOW_F].concat(w.d).map(v => v.toFixed(1)).join(' ') + ' against ' + [wo.tg - M.NOW_F].concat(wo.d).map(v => v.toFixed(1)).join(' ') + ')');
});
{
  const { Y, r0 } = person(M, 'A', SCI), w = M.yearsByStage(Y, 0.74, r0, 1, 0), wo = M.yearsByStage(Y, 0.74, r0, 0, 0);
  ok(w[0] >= wo[0] && [1, 2, 3, 4].every(i => w[i] > wo[i]), 'C1 A at 0.74, science 100: the stage table shows each stage longer (' + w.map(v => v.toFixed(1)).join(' ') + ' against ' + wo.map(v => v.toFixed(1)).join(' ') + ')');
}
{
  const { Y, r0 } = person(M, 'A', SCI), h = M.path3(Y, 0.74, r0, 1, 0), h0 = M.path3(Y, 0.74, r0, 0, 0);
  ok(h.tg > 2060, 'C1 by hand: A at 0.74, science 100, green ends after 2060 (' + h.tg.toFixed(2) + ')');
  ok(near(h.d[0], h0.d[0] / (1 - M.dividend(h.r, 1)), 1 / 12), 'C1 by hand: so yellow lasts ' + h0.d[0].toFixed(3) + ' / (1 - ' + M.dividend(h.r, 1).toFixed(3) + ') = ' + (h0.d[0] / (1 - M.dividend(h.r, 1))).toFixed(3) + ' years, within a month (' + h.d[0].toFixed(3) + ')');
}

/* ---------- C1: far more purple, no ceiling ---------- */
{
  const { Y, r0 } = person(M, 'A', SCI), add = sum(M.yearsByStage(Y, 0.92, r0, 1, 0)) - sum(M.yearsByStage(Y, 0.92, r0, 0, 0));
  ok(add >= 5 * BASE_ADD_A_092, 'C1 far more purple: A at 0.92, science 100 adds ' + add.toFixed(2) + ' years, at least five times the base\'s ' + BASE_ADD_A_092);
}
{
  const { Y, r0 } = person(M, 'C', SCI), h = M.path3(Y, 0.6, r0, 1, 0), y = sum(M.yearsByStage(Y, 0.6, r0, 1, 0));
  ok(h.tg + sum(h.d) > 1996 + 120, 'C1 no ceiling: C at 0.60, science 100 runs past her 120th year (to age ' + (h.tg + sum(h.d) - 1996).toFixed(1) + ')');
  ok(y > 140 && near(y, Math.min(300, h.tg + sum(h.d) - M.NOW_F), 1 / 12 + 1e-9), 'C1 no ceiling: the stage table counts ' + y.toFixed(1) + ' years, past 140 from today, up to the 300 of Matthew\'s loop (the path: ' + (h.tg + sum(h.d) - M.NOW_F).toFixed(1) + ')');
  const c = person(M, 'C', { science_v2: true, caps: true }), hc = M.path3(c.Y, 0.6, c.r0, 1, 0);
  ok(hc.cut === 0 && hc.tg + sum(hc.d) - 1996 > 110, 'C1 caps and science_v2 on: a path with science is not stopped at 110 (to age ' + (hc.tg + sum(hc.d) - 1996).toFixed(1) + ', cut ' + hc.cut + ')');
}
person(M, 'A');
ok(M.fsKnobs().fsStart === 2035 && M.fsKnobs().fsMax === 0.6 && near(M.dividend(0.7, 1), 0.6), 'C1 switch off: today\'s knobs (2035, 0.6) and no cap');

/* ---------- C3: the words ---------- */
vm.runInNewContext(read('assets/js/hdlv2-healthspan-timeline-v2-view.js'), ctx);
const V = ctx.HDLV2HealthspanTimelineV2;
const NOTE = '<b>Speculative.</b> The purple areas show the possible impact of longevity science on your future, and the figures above now include it. Interesting discoveries are around the corner, with more to come in the decades ahead. The healthier your foundation, the more of their benefit you are likely to be able to use.</p>';
const OLD3 = 'Regenerative medicine, cellular reprogramming, better diagnostics.';
function page(sci, fsVal) {
  const cfg = { mode: 'full', model: 3, bars_v2: true, show_science: true, science_v2: sci };
  const S = M.reset(Object.assign({ you: { name: 'A', born: 1976, sex: 'F', rate0: 1.05, bio: 52.5 } }, cfg));
  S.you.rate = 0.9; S.fs = fsVal;
  V.use(S, cfg);
  return { html: V.pageHtml(cfg), S };
}
{
  const a = page(true, 0).html;
  ok(a.includes('<summary>Future longevity science <span id="htv2-fs-word">Off</span></summary>'), 'C3 on: the accordion reads "Future longevity science", "Off" with a capital');
  ok(a.includes('<p class="htv2-note" id="htv2-fs-note">Off. Slide to add a speculative scenario. Every figure on the page follows.</p>'), 'C3 on, slider off: the Claude page\'s line under the slider');
  ok(!a.includes(OLD3) && !a.includes('Speculative, not hocus-pocus'), 'C3 on: the three paragraphs and "Speculative, not hocus-pocus" are gone');
  ok(a.includes('<p class="htv2-note" id="htv2-fs-spec" hidden>' + NOTE), 'C3 on, slider off: the Claude page\'s note is there but hidden (it says the figures include science)');
  ok(['Off', 'Cautious', 'Likely', 'Bold', 'Wild'].join() === [0, 20, 50, 80, 100].map(V.fsLabel).join() && V.fsLabel === M.fsLabel, 'C3 on: the five words start with a capital, from the model\'s one fsLabel');
  const b = page(true, 100), w = b.html, S = b.S;
  ok(w.includes('<p class="htv2-note" id="htv2-fs-spec">' + NOTE), 'C3 on, slider on: the Claude page\'s note, "Speculative." in bold');
  const left = sum(M.yearsByStage(S.you, 0.9, 1.05, 0, 0)).toFixed(0);
  ok(new RegExp('<b>New path · 0\\.90× \\+ science</b><span>\\d+ years left, \\d+ of them green · ' + left + ' without future science</span>').test(w), 'C3 on, slider on: the new path\'s label gains " · ' + left + ' without future science"');
  ok(/fs-note">Wild: ageing eases from 2030, up to \d+% slower by 2060 on your foundation\.</.test(w), 'C3 on, slider on: the line under the slider reads the knobs ("Wild: ageing eases from 2030, up to N% slower by 2060")');
  ok(!/without future science/.test(page(true, 0).html.replace(/<details class="htv2-disc"[\s\S]*$/, '')), 'C3 on, slider off: no "without future science" beside the bar');
}
{
  const o = page(false, 100).html;
  ok(o.includes('<summary>Future science <span id="htv2-fs-word">wild</span></summary>') && o.includes(OLD3) && o.includes('Speculative, not hocus-pocus')
    && !o.includes('without future science') && o.includes('wild: pace eases from 2035, '), 'C3 off: today\'s words (heading, lower-case word, three paragraphs, the note)');
  ok(page(false, 0).html.includes('Off. Slide to imagine what research might add.'), 'C3 off, slider off: today\'s line under the slider');
}

finish();
