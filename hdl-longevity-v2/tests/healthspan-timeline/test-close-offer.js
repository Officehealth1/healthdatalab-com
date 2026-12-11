#!/usr/bin/env node
/**
 * Plan 39 (A1), the view half: the REAL model and the REAL new view in one vm (grid.js, clock 4 Dec 2026).
 *
 *   C1  `close` given: "You can do this. And you don't have to do it alone.", the three paragraphs and the card in the
 *       mock-up's words (no "Mock-up" line), the price and the struck price from the config, the button a plain link
 *       to close.url; after the loved ones (and the invest section) and before "How this is calculated"
 *   C2  the same in preview
 *   C6  no `close`: no section, no card word in the page
 *   C7  the struck price is left out when close.was is ''
 *   C11 the button is an <a href> (it keeps working once the page is translated); everything printed is escaped
 *   R6  no amount of money is typed in the view
 *   M1  `notes` on model 3: "Method notes" with bullets true to model 3; the model 3 later-stages sentence once
 *   M2  `notes` on model 2: the model 2 bullets, no model 3 sentence, no waiting bullet
 *   M3  every number in the bullets is the model's own constant (changing the constant changes the bullet), and no
 *       "mock-up", "October", "placeholder", "tune" or "sample"
 *   N0  no `notes`: the disclaimer exactly as before (model 3 sentence as its own paragraph, no list)
 *
 * Run:  node tests/healthspan-timeline/test-close-offer.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { load } = require('../healthspan-timeline-model3/grid');

let PASS = 0, FAIL = 0;
function ok(cond, label) { if (cond) PASS++; else FAIL++; console.log((cond ? 'PASS  ' : 'FAIL  ') + label); }

const plugin = path.join(__dirname, '..', '..');
const modelSrc = fs.readFileSync(path.join(plugin, 'assets/js/hdlv2-healthspan-timeline.js'), 'utf8');
const viewSrc = fs.readFileSync(path.join(plugin, 'assets/js/hdlv2-healthspan-timeline-v2-view.js'), 'utf8');
const ctx = load(modelSrc, viewSrc);
const M = ctx.HDLV2HealthspanTimeline, V = ctx.HDLV2HealthspanTimelineV2, K = M.KNOBS, NOW_Y = M.NOW_Y;
const text = (h) => h.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const CLOSE = { url: 'https://preview.example.test/comprehensive-report', price: '$297', was: '$397' };
const LATER3 = 'In this version, the years after the green stage keep the same length at any pace; a slower pace moves them out of dependent and bedridden into early limits. Future science is counted like a slower pace.';

function page(o) {
  o = o || {};
  const cfg = Object.assign({ mode: 'full', model: 3, show_science: true, title: 'Healthspan Timeline', partner_line: 'Powered by HealthDataLab', store: 'hs-state-7',
    offer: { line: 'Your loved ones unlock with the full report.' },
    you: { name: 'Kim', born: NOW_Y - 58, sex: 'F', bio: 63.8, rate0: 1.1, life_scores: [] } }, o);
  const S = M.reset(cfg);
  V.use(S, cfg);
  return V.pageHtml(cfg);
}
const sec = (h) => (h.match(/<section id="htv2-close"[\s\S]*?<\/section>/) || [''])[0];
const disc = (h) => (h.match(/<details class="htv2-disc">[\s\S]*?<\/details>/) || [''])[0];
const notes = (h) => (h.match(/<ul class="htv2-notes">[\s\S]*?<\/ul>/) || [''])[0];
const items = (h) => (notes(h).match(/<li>[\s\S]*?<\/li>/g) || []).map(text);

/* ---------- C1, C2: the section ---------- */
for (const mode of ['full', 'preview']) {
  const h = page({ mode, close: CLOSE }), s = sec(h), t = text(s), at = (x) => h.indexOf(x);
  const row = mode === 'full' ? 'C1' : 'C2';
  ok(s !== '' && /aria-labelledby="htv2-close-h"/.test(s) && /<h2 id="htv2-close-h">/.test(s), row + ' the section is there with its heading (' + mode + ')');
  ok(t.startsWith("You can do this. And you don't have to do it alone."), row + ' heading in the mock-up\'s words');
  ok(t.includes("Shifting your path is hard work, and it is work you can do. If you have tried before and it didn't last, that often says more about the plan than about you.")
    && t.includes('The people who are best at hard things rarely do them alone. Top athletes and business leaders work with coaches and experts, because it raises their odds.')
    && t.includes('That is what we are here for: helping people who are keen to change, and looking at you as a whole person. Your body, your routines and your reasons.'), row + ' the three paragraphs, word for word');
  ok(t.includes('Want the best odds of making it stick?') && /<h3[^>]*>The Comprehensive Longevity Report<\/h3>/.test(s), row + ' eyebrow and card title');
  ok(["Two consultations with a longevity expert, Matthew D'haemer", 'A more in-depth report on what is ageing you fastest', 'A 6-week flight plan that adapts to you'].every((b) => t.includes(b)) && (s.match(/<li>/g) || []).length === 3, row + ' the three bullets');
  ok(t.replace(/\s+\)/g, ')').includes('$297 your investment (normally $397)') && /<s>\$397<\/s>/.test(s), row + ' price from close.price, struck price from close.was with the word "normally" read aloud');
  // plan 45: it opens in a new tab and says so to screen readers
  ok(new RegExp('<a class="ht-btn htv2-offer-btn" href="' + CLOSE.url.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&') + '" target="_blank" rel="noopener noreferrer">Book my Comprehensive Report<span class="htv2-sr"> \\(opens in a new tab\\)</span></a>').test(s), row + ' the button: a link to close.url, in a new tab');
  ok(!/mock-?up|goes nowhere|not built/i.test(s), row + ' no mock-up line');
  ok(at('id="htv2-loved"') < at('id="htv2-close"') && at('id="htv2-close"') < at('id="htv2-disc"'), row + ' after the loved ones, before "How this is calculated"');
}
{
  ctx.HDLV2HealthspanTimelineInvest = { html: () => '<section id="htv2-invest"></section>' };
  const h = page({ close: CLOSE });
  ok(h.indexOf('id="htv2-invest"') < h.indexOf('id="htv2-close"') && h.indexOf('id="htv2-close"') < h.indexOf('id="htv2-disc"'), 'C1 with the invest section on: invest, then the closing section, then the disclaimer');
  delete ctx.HDLV2HealthspanTimelineInvest;
}

/* ---------- C6, C7, C11 ---------- */
{
  const h = page({});
  ok(sec(h) === '' && !/Comprehensive Longevity|htv2-offer|you don't have to do it alone/i.test(h), 'C6 no close: no section, no card word');
  const s = sec(page({ close: Object.assign({}, CLOSE, { was: '' }) }));
  ok(text(s).includes('$297 your investment') && !/normally|<s>/.test(s), 'C7 no struck price when close.was is empty');
  ok(['javascript:alert(1)', 'http://x.example.test/', ' https://x.example.test/', ''].every((u) => sec(page({ close: Object.assign({}, CLOSE, { url: u }) })) === ''), 'C7 the view links only to https, whatever it is fed (A6, defence in depth)');
  const e = sec(page({ close: { url: 'https://x.example.test/a?b=1&c="><script>', price: '<b>$297</b>', was: '"$397' } }));
  ok(!/<script>|<b>\$297/.test(e) && e.includes('href="https://x.example.test/a?b=1&amp;c=&quot;&gt;&lt;script&gt;"') && e.includes('&lt;b&gt;$297'), 'C11 the address and prices are escaped');
  ok(!/onclick|data-href|location\.href|window\.open/i.test(sec(page({ close: CLOSE }))), 'C11 the button needs no script');
}
{
  // C12 contrast from the stylesheet's tokens: white on the navy band, the eyebrow and button colour on the white card
  const css = fs.readFileSync(path.join(plugin, 'assets/css/hdlv2-healthspan-timeline-v2.css'), 'utf8'), tok = (n) => (css.match(new RegExp('--' + n + ':(#[0-9a-f]{6})', 'i')) || [])[1];
  const lum = (hex) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  ok(ratio(tok('v2-white'), tok('v2-navy')) >= 4.5 && ratio(tok('v2-btn'), tok('v2-white')) >= 4.5 && ratio(tok('v2-muted'), tok('v2-white')) >= 4.5 && ratio(tok('v2-focus'), tok('v2-white')) >= 3,
    'C12 contrast: white on navy ' + ratio(tok('v2-white'), tok('v2-navy')).toFixed(1) + ', button/eyebrow on white ' + ratio(tok('v2-btn'), tok('v2-white')).toFixed(1) + ', ring on white ' + ratio(tok('v2-focus'), tok('v2-white')).toFixed(1));
  ok(/\.htv2-band-close\{[^}]*background:var\(--v2-navy\)/.test(css) && !/htv2-(offer|band-close)[^{]*\{[^}]*border-left/.test(css), 'C12 the navy band, no accent rail on the card');
}
ok(!/\$\s?\d/.test(viewSrc.replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, '')), 'R6 no amount of money typed in the view');

/* ---------- N0: no notes, as before ---------- */
{
  const d3 = disc(page({ model: 3 })), d2 = disc(page({ model: 2 }));
  ok(!/Method notes|htv2-notes/.test(d3 + d2), 'N0 no notes: no "Method notes", no list');
  ok(text(d3).split(LATER3).length === 2 && new RegExp('<p>' + LATER3.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '</p>').test(d3.replace(/&#39;/g, "'")), 'N0 model 3: the later-stages sentence stays its own paragraph, once');
}

/* ---------- M1, M2, M3: the notes ---------- */
const BANNED = /mock-?up|october|placeholder|tune|sample/i;
{
  const h = page({ model: 3, notes: true }), d = disc(h), li = items(h), all = li.join(' ');
  ok(/<h3 class="htv2-notes-h">Method notes<\/h3>/.test(d) && li.length >= 6, 'M1 model 3: "Method notes" and its bullets (' + li.length + ')');
  ok(d.indexOf('<b>It is not medical advice.</b>') < d.indexOf('Method notes') && d.indexOf('Method notes') < d.indexOf('class="htv2-src"'), 'M1 after the three paragraphs, before the sources paragraph');
  ok(text(d).split(LATER3).length === 2 && all.includes(LATER3), 'M1 the model 3 later-stages sentence once, as a bullet');
  ok(/keep ageing at your current pace until you start/.test(all) && /do not come back/.test(all), 'M1 the waiting bullet says what the code does');
  ok(/UK national life tables/.test(all) && /England's healthy life expectancy/.test(all) && /care study from England/.test(all) && !/UK national tables/.test(all), 'M1 stage boundaries from the sources the model names: years left UK, healthy years England (A6 W1)');
  ok(!/like for like/.test(all) && /start from the same biological age, today/.test(all), 'M1 no "like for like": today\'s path never counts science (A6 W2)');
  ok(/added to the new path only; today's path never counts it/.test(all), 'M1 the science bullet says it counts on the new path only (A6 W2)');
  ok(!BANNED.test(text(d)), 'M3 no mock-up, October, placeholder, tune or sample in the disclaimer (model 3)');
  const hrs = ['spouse', 'child', 'grandchild', 'parent', 'sibling', 'friend', 'other'].map((r) => r + ' ' + K.DEFAULT_HRS[r]).join(', ');
  ok(all.includes(hrs), 'M3 hours together = the model\'s DEFAULT_HRS: "' + hrs + '"');
  const c = K.STAGE_TIME.close, f = K.STAGE_TIME.distant, pc = (v) => Math.round(v * 100) + '%';
  ok(all.includes(pc(c[1]) + ' of it in yellow, ' + pc(c[2]) + ' in orange, ' + pc(c[3]) + ' in red and ' + pc(c[4]) + ' in grey') && all.includes(pc(f[1]) + ', ' + pc(f[2]) + ', ' + pc(f[3]) + ' and ' + pc(f[4])), 'M3 time-together shares = the model\'s STAGE_TIME');
  ok(all.includes('starts in ' + K.fsStart) && all.includes(Math.round(K.fsMax * 100) + '% slower ageing'), 'M3 future science = the model\'s fsStart and fsMax');
  ok(all.includes('about ' + K.recovK + ' years for each 0.1 slower') && all.includes('first ' + K.recovT + ' years'), 'M3 the shift response = the model\'s recovK and recovT');
  // change the constants: the bullets follow
  const keep = JSON.stringify(K);
  K.DEFAULT_HRS.spouse = 36; K.fsStart = 2036; K.recovK = 2.4; K.STAGE_TIME.close[1] = 0.8;
  const moved = items(page({ model: 3, notes: true })).join(' ');
  ok(moved.includes('spouse 36') && moved.includes('starts in 2036') && moved.includes('about 2.4 years') && moved.includes('80% of it in yellow'), 'M3 a changed constant changes the bullet (read, not typed)');
  Object.assign(K, JSON.parse(keep));
}
{
  const h = page({ model: 2, notes: true }), d = disc(h), all = items(h).join(' ');
  ok(/Method notes/.test(d) && items(h).length >= 5, 'M2 model 2: the notes are there');
  ok(!d.replace(/&#39;/g, "'").includes(LATER3) && !/keep ageing at your current pace until you start/.test(all), 'M2 model 2: no model 3 sentence, no waiting bullet');
  ok(/slower pace starts them later/.test(all), 'M2 model 2: the later stages as model 2 draws them');
  ok(/England's healthy life expectancy/.test(all) && !/like for like/.test(all) && /new path only/.test(all), 'M2 model 2: the same source and science words (A6 W1, W2)');
  ok(!BANNED.test(text(d)), 'M3 no banned word (model 2)');
}
{
  const all = items(page({ model: 2, notes: true, show_science: false })).join(' ');
  ok(/Future science is not counted/.test(all) && !/starts in /.test(all), 'M2 no science slider: "Future science is not counted", no science bullet');
  ok(!/Method notes/.test(page({ model: 1, notes: true })), 'model 1: no notes (its boundaries are not the national tables)');
}

console.log('\nSCENARIO: ' + (FAIL ? 'FAIL' : 'PASS') + ' (' + PASS + '/' + (PASS + FAIL) + ')');
process.exit(FAIL ? 1 : 0);
