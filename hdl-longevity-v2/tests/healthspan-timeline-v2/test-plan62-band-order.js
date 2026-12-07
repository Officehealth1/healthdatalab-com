#!/usr/bin/env node
/**
 * Plan 62 (BUILD 62), Matthew's call of 12-07 20:10: the Timeline's top band, the practitioner line and the order of
 * people. Runs the REAL model and the REAL v2 view in one vm (grid.js's clock, 4 Dec 2026 12:00) with a stub document.
 *
 *   S1  the practitioner's logo goes to the end of the site's header band (Divi's Theme Builder row), with alt "", and
 *       out of the line; no such row: it stays in the line as before; no logo or a non-https one: nothing in the band;
 *       a logo that fails to load takes itself away; the open page's late answer goes the same way. The stylesheet:
 *       on this page only, the band's row on the Timeline's content edges, the HealthDataLab logo 27 px (20 px at
 *       940 and below), the practitioner's 1.25 times that (34 px, 25 px), both centred on one row
 *   S3  the line reads "Practitioner · <name>", without "Your"
 *   S4  (what a unit test reaches) the line is plain text: no link, button, label, tab stop or handler in it
 *   S5  lanes and cards: the people of "Edit people" in their own order (a person added last is last), then the linked
 *       people in the server's order; the old look's own order is not touched
 *   S6  weeks together for a spouse, a child and a friend, switches off and on, science 0 and 50, pace 1.05 and 0.86:
 *       the numbers of 50a733e to 1e-6 (pins made on that file with this clock)
 *
 * Run:  node tests/healthspan-timeline-v2/test-plan62-band-order.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { load } = require('../healthspan-timeline-model3/grid');

let PASS = 0, FAIL = 0;
const fails = [];
function ok(cond, label) { if (cond) PASS++; else { FAIL++; fails.push(label); } console.log((cond ? 'PASS  ' : 'FAIL  ') + label); }
function finish() {
  if (fails.length) console.log('\nFailed:\n  ' + fails.join('\n  '));
  console.log('\nSCENARIO: ' + (FAIL ? 'FAIL' : 'PASS') + ' (' + PASS + '/' + (PASS + FAIL) + ')');
  process.exit(FAIL ? 1 : 0);
}

const plugin = path.join(__dirname, '..', '..');
const read = rel => fs.readFileSync(path.join(plugin, rel), 'utf8');
const modelSrc = read('assets/js/hdlv2-healthspan-timeline.js');
const viewSrc = read('assets/js/hdlv2-healthspan-timeline-v2-view.js');
const css = read('assets/css/hdlv2-healthspan-timeline-v2.css');
const LOGO = 'https://example.org/logo.png';

/** A stub document: an optional header row that records what is appended, and img elements that record remove(). */
function stubDoc(withRow) {
  const row = { kids: [], appendChild(n) { this.kids.push(n); n.parent = this; return n; } };
  return { row, doc: {
    getElementById: () => null, readyState: 'complete', addEventListener() {},
    querySelector: sel => (withRow && sel === '.et-l--header .et_pb_row' ? row : null),
    createElement: tag => ({ tag, removed: false, remove() { this.removed = true; if (this.parent) this.parent.kids = this.parent.kids.filter(k => k !== this); } })
  } };
}
function boot(withRow, hasSupport) {
  const s = stubDoc(withRow);
  const ctx = load(modelSrc, viewSrc, { document: s.doc, CSS: { supports: q => q === 'selector(:has(a))' && hasSupport !== false } });
  return { M: ctx.HDLV2HealthspanTimeline, V: ctx.HDLV2HealthspanTimelineV2, row: s.row };
}

/* ---------- S3 and S4: the line ---------- */
console.log('--- S3 S4 the line');
{
  const { M } = boot(false);
  const html = M.brandRowHtml({ name: "Matthew D'haemer", logo: '' });
  ok(/>Practitioner · <b>Matthew D&#39;haemer<\/b>/.test(html), 'S3 the line reads "Practitioner · Matthew D\'haemer" (' + html + ')');
  ok(!/Your/i.test(html), 'S3 the word "Your" is gone from the line');
  const withLogo = M.brandRowHtml({ name: 'Sam', logo: LOGO });
  ok(!/<(a|button|label)\b|tabindex|onclick|href=/i.test(html + withLogo), 'S4 the line holds no link, button, label, tab stop or handler');
}

/* ---------- S1: the logo in the band ---------- */
console.log('--- S1 the band');
{
  const { M, V, row } = boot(true);
  ok(typeof V.showBrand === 'function', 'S1 the view has one place that draws the practitioner (showBrand)');
  if (typeof V.showBrand === 'function') {
    const el = { innerHTML: '' };
    V.showBrand(el, { name: 'Sam Lee', logo: LOGO });
    const img = row.kids[0];
    ok(row.kids.length === 1 && img.tag === 'img' && img.src === LOGO && img.className === 'htv2-band-logo' && img.alt === '', 'S1 a logo: one img at the end of the band row, class htv2-band-logo, alt ""');
    ok(!/<img/.test(el.innerHTML) && /Practitioner · <b>Sam Lee<\/b>/.test(el.innerHTML), 'S1 the line keeps the name and drops the logo (' + el.innerHTML + ')');
    ok(typeof img.onerror === 'function' && (img.onerror(), img.removed && row.kids.length === 0), 'S1 a logo that fails to load takes itself away');
    const el2 = { innerHTML: '' }; V.showBrand(el2, { name: 'Sam Lee', logo: '' });
    ok(row.kids.length === 0 && /Practitioner · <b>Sam Lee<\/b>/.test(el2.innerHTML), 'S1 no logo: the band stays empty, the line still names the practitioner');
    const el3 = { innerHTML: '' }; V.showBrand(el3, { name: 'Sam Lee', logo: 'http://example.org/x.png' });
    ok(row.kids.length === 0, 'S1 a logo that is not https: nothing in the band');
  }
  { // final review W2: a browser without :has() would get the logo unsized in the band; it keeps the line
    const old = boot(true, false);
    if (typeof old.V.showBrand === 'function') { const el = { innerHTML: '' }; old.V.showBrand(el, { name: 'Sam Lee', logo: LOGO });
      ok(old.row.kids.length === 0 && /<img src="https:\/\/example.org\/logo.png"/.test(el.innerHTML), 'S1 no :has() support: nothing in the band, the logo stays in the line'); }
    // final review m3: a practitioner with a logo and no name: the band's logo is the only sign of them, so it is named
    const solo = boot(true); if (typeof solo.V.showBrand === 'function') { solo.V.showBrand({ innerHTML: '' }, { name: '', logo: LOGO });
      ok(solo.row.kids.length === 1 && solo.row.kids[0].alt === 'Practitioner logo', 'S1 a logo with no name: alt "Practitioner logo"'); }
  }
  const other = boot(false);
  if (typeof other.V.showBrand === 'function') {
    const el = { innerHTML: '' }; other.V.showBrand(el, { name: 'Sam Lee', logo: LOGO });
    ok(/<img src="https:\/\/example.org\/logo.png" alt=""/.test(el.innerHTML), 'S1 no header row (another theme or layout): the logo stays in the line, as before');
  } else ok(false, 'S1 no header row: the logo stays in the line (no showBrand)');
  // the open page: loadBrand hands its late answer to the caller's drawer when one is given
  let drawn = null; const answer = { ok: true, json: () => ({ config: { practitioner_name: 'Ana', logo_url: LOGO } }) };
  const ctx = load(modelSrc, null, { setTimeout: () => 0, clearTimeout() {}, fetch: () => ({ then: f => { const j = f(answer); return { then: g => g(j) }; } }) });
  ctx.HDLV2HealthspanTimeline.loadBrand('https://x/wp-json/', '7', { innerHTML: '' }, p => { drawn = p; });
  ok(!!drawn && drawn.name === 'Ana' && drawn.logo === LOGO, 'S1 the open page: loadBrand gives the practitioner to the drawer it is handed');
  const el4 = { innerHTML: '' }; ctx.HDLV2HealthspanTimeline.loadBrand('https://x/wp-json/', '7', el4);
  ok(/Practitioner · <b>Ana<\/b>/.test(el4.innerHTML), 'S1 the open page with no drawer (the old look): the line as before');
}
{
  const P = 'body.hdlv2-wide-page:has(.hdlv2-ht--v2) .et-l--header';
  const rule = sel => { const i = css.indexOf(sel + '{'); return i < 0 ? '' : css.slice(i, css.indexOf('}', i) + 1); };
  const media = (css.split('@media (max-width:940px){')[1] || '');
  ok(/max-width:1200px!important/.test(rule(P + ' .et_pb_row')) && /padding:26px 24px 0!important/.test(rule(P + ' .et_pb_row')) && /align-items:center!important/.test(rule(P + ' .et_pb_row')), 'S1 the band row, this page only: on the Timeline\'s content box (1200 px, 24 px sides), items centred');
  ok(/height:27px!important/.test(rule(P + ' .et_pb_image img')), 'S1 the HealthDataLab logo 27 px high (40 % of 68), this page only');
  ok(/height:34px/.test(rule('body.hdlv2-wide-page:has(.hdlv2-ht--v2) .htv2-band-logo')) && /margin-left:auto/.test(rule('body.hdlv2-wide-page:has(.hdlv2-ht--v2) .htv2-band-logo')), 'S1 the practitioner logo 34 px (1.25 x 27), at the row\'s end');
  ok(media.indexOf(P + ' .et_pb_image img{height:20px!important}') !== -1 && media.indexOf('body.hdlv2-wide-page:has(.hdlv2-ht--v2) .htv2-band-logo{height:25px}') !== -1 && media.indexOf(P + ' .et_pb_row{padding:26px 16px 0!important}') !== -1, 'S1 at 940 px and below: 20 px and 25 px, 16 px sides as the Timeline');
  ok(/order:0!important/.test(rule(P + ' .et_pb_row>.et_pb_column')), 'S1 Divi\'s desktop column order (1) is reset: the HealthDataLab logo first, the practitioner\'s last');
  ok(/display:none!important/.test(rule(P + ' .et_pb_row::after')), 'S1 Divi\'s clearfix ::after is not a flex item: the logo reaches the content edge');
  ok(/min-height:60px!important/.test(rule(P + ' .et_pb_row')), 'S1 the row holds the practitioner logo\'s height (26 + 34) before it lands: no shift');
  ok(!/^\s*\.et-l--header|[},]\s*\.et-l--header/m.test(css), 'S2 no rule reaches the header band without the page\'s own prefix');
}

/* ---------- S5: the order of people ---------- */
console.log('--- S5 order');
{
  const { M, V } = boot(false);
  const NOW_Y = M.NOW_Y;
  const cfg = { mode: 'full', model: 3, show_science: true, title: 'Healthspan Timeline', store: 'hs-state-62',
    you: { name: 'Jane', born: NOW_Y - 52, sex: 'F', bio: 55, rate0: 1.05, life_scores: [] } };
  const S = M.reset(cfg);
  V.use(S, cfg, { links: true, family: false });
  S.people = [{ id: 'a', name: 'Alex', rel: 'spouse', born: 1979, sex: 'M', rate: 'same' }, { id: 'j', name: 'Jo', rel: 'child', born: 1999, sex: 'F', rate: 'same' }];
  S.people.push({ id: 'b', name: 'Bob', rel: 'friend', born: 1975, sex: 'M', rate: 'same' }); // added last, born first
  S.links = [{ id: 9, label: 'Kim', relationship: 'parent', born_guess: 1950, sex_guess: 'F', status: 'accepted', shared: { rate: 1.1, age: 76, sex: 'F' } },
    { id: 4, label: 'Sam', relationship: 'sibling', born_guess: 1970, sex_guess: 'M', status: 'invited', shared: null }];
  const page = V.pageHtml(cfg);
  const boxes = [...page.matchAll(/data-box="([^"]+)"/g)].map(m => m[1]);
  ok(boxes.join(',') === 'a,j,b,L9,L4', 'S5 cards: the list\'s order, the new person last, then the linked people (' + boxes.join(',') + ')');
  const lanes = [...page.matchAll(/data-lane="([^"]+)"/g)].map(m => m[1]);
  ok(lanes.join(',') === 'you,a,j,b,L9,L4', 'S5 lanes: the buyer, then the same order (' + lanes.join(',') + ')');
  const old = read('assets/js/hdlv2-healthspan-timeline.js');
  ok(/var people = function \(\) \{ return \[S\.you\]\.concat\(others\(\)\)\.sort\(function \(a, b\) \{ return a\.born - b\.born; \}\); \};/.test(old), 'S5 the old look keeps its own order (model :362)');
}

/* ---------- S6: weeks together, pinned on 50a733e ---------- */
console.log('--- S6 weeks together');
{
  const PINS = {"off fs0 r1.05":[[265.416666667,32.90625,65.4875,5.633333333,1.144270833],[106.166666667,13.1625,29.927083333,3.466666667,0.704166667],[15.166666667,1.3203125,1.655758929,0.068869048,0.001795238]],"off fs0 r0.86":[[413.020833333,45.09375,76.226041667,3.872916667,0.352083333],[165.208333333,18.0375,34.504166667,2.383333333,0.216666667],[23.601190476,1.784598214,1.911696429,0.041785714,0.000464286]],"off fs50 r1.05":[[269.479166667,35.34375,69.932552083,5.28125,0.92421875],[107.791666667,14.1375,31.335416667,3.25,0.56875],[15.398809524,1.421875,1.749776786,0.069642857,0.00195]],"off fs50 r0.86":[[440.104166667,54.84375,81.507291667,2.383333333,0.088020833],[176.041666667,21.9375,35.560416667,1.3,0.054166667],[25.148809524,2.161830357,2.0109375,0.026309524,0.000340476]],"on fs0 r1.05":[[265.416666667,32.90625,65.4875,5.633333333,1.144270833],[106.166666667,13.1625,29.927083333,3.466666667,0.704166667],[15.166666667,1.3203125,1.655758929,0.068869048,0.001795238]],"on fs0 r0.86":[[413.020833333,26.8125,58.005729167,4.685416667,0.352083333],[165.208333333,10.725,24.645833333,2.383333333,0.216666667],[23.601190476,1.131696429,1.399821429,0.065,0.002197619]],"on fs50 r1.05":[[270.833333333,35.34375,74.99375,7.041666667,1.540364583],[108.333333333,14.1375,34.504166667,4.333333333,0.947916667],[15.476190476,1.407366071,1.880357143,0.08125,0.002011905]],"on fs50 r0.86":[[441.458333333,35.34375,93.478125,8.04375,0.572135417],[176.583333333,14.1375,39.785416667,4.116666667,0.352083333],[25.226190476,1.494419643,2.240758929,0.11297619,0.003466667]]};
  let worst = 0, n = 0;
  for (const [tag, flags] of [['off', {}], ['on', { bars_v2: true, paths_v2: true, science_v2: true }]]) for (const fsv of [0, 50]) for (const r of [1.05, 0.86]) {
    const M = load(modelSrc).HDLV2HealthspanTimeline, Y = M.NOW_Y;
    const S = M.reset(Object.assign({ mode: 'full', model: 3, show_science: true, store: 'hs-state-62', you: { name: 'Jane', born: Y - 52, sex: 'F', bio: 55, rate0: 1.05, life_scores: [] } }, flags));
    S.fs = fsv; S.you.rate = r;
    S.people = [{ id: 'a', name: 'Alex', rel: 'spouse', born: 1979, sex: 'M', rate: 'same' }, { id: 'j', name: 'Jo', rel: 'child', born: 1999, sex: 'F', rate: 'same' }, { id: 'b', name: 'Bob', rel: 'friend', born: 1975, sex: 'M', rate: 'same' }];
    const want = PINS[tag + ' fs' + fsv + ' r' + r];
    S.people.forEach((p, i) => M.weeksTogether(p, 'new').forEach((w, k) => { n++; worst = Math.max(worst, Math.abs(w - want[i][k])); }));
  }
  ok(n === 120 && worst < 1e-6, 'S6 weeks together (spouse, child, friend; 8 states; 120 figures) = 50a733e\'s to 1e-6 (largest gap ' + worst.toExponential(1) + ')');
}

finish();
