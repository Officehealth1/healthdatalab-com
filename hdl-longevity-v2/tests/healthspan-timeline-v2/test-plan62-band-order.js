#!/usr/bin/env node
/**
 * Plan 62 (BUILD 62), Matthew's call of 12-07 20:10: the Timeline's top band, the practitioner line and the order of
 * people; S1 rewritten by plan 74 (BUILD 74, 12-08). Runs the REAL model and the REAL v2 view in one vm (grid.js's clock, 4 Dec 2026 12:00) with a stub document.
 *
 *   S1  (plan 74, which replaces plan 62's band) the practitioner's logo sits in the line, above "Practitioner · <name>",
 *       left edges equal, 44 px high (34 px at 940 and below), alt "", no box round it; nothing goes into the site's
 *       header; a logo that fails to load takes itself away; no logo or a non-https one: the line alone; the open
 *       page's late answer goes the same way. The HealthDataLab logo 40 px (30 px), this page only, by one rule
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

/* ---------- S1: the logo above the line (plan 74, Matthew via Quim 12-08: replaces plan 62's band) ---------- */
console.log('--- S1 the logo above the line');
{
  /** A stub line element: keeps its html; querySelector('img') hands back the one img the html holds, whose remove()
   *  takes it out of the html. */
  function lineEl() {
    const el = { html: '', img: null, querySelector: sel => (sel === 'img' ? el.img : null) };
    Object.defineProperty(el, 'innerHTML', { get: () => el.html, set: v => { el.html = v;
      el.img = /<img/.test(v) ? { removed: false, remove() { this.removed = true; el.html = el.html.replace(/<img[^>]*>/, ''); el.img = null; } } : null; } });
    return el;
  }
  for (const [where, withRow, has] of [['header row, :has()', true, true], ['no header row', false, true], ['no :has()', true, false]]) {
    const { V, row } = boot(withRow, has);
    ok(typeof V.showBrand === 'function', 'S1 (' + where + ') the view has one place that draws the practitioner (showBrand)');
    if (typeof V.showBrand !== 'function') continue;
    const el = lineEl(); V.showBrand(el, { name: 'Sam Lee', logo: LOGO });
    ok(/^<p class="ht-brand"><img src="https:\/\/example\.org\/logo\.png" alt=""[^>]*><span>Practitioner · <b>Sam Lee<\/b><\/span><\/p>$/.test(el.innerHTML),
      'S1 (' + where + ') the logo is in the line, before its words (the stylesheet stacks it above them), alt "" (' + el.innerHTML + ')');
    ok(row.kids.length === 0, 'S2 (' + where + ') nothing is put into the site\'s header');
    const img = el.img;
    ok(!!img && typeof img.onerror === 'function' && (img.onerror(), img.removed && !/<img/.test(el.innerHTML) && /Practitioner · <b>Sam Lee<\/b>/.test(el.innerHTML)),
      'S4 (' + where + ') a logo that fails to load takes itself away; the line stands alone');
    const el2 = lineEl(); V.showBrand(el2, { name: 'Sam Lee', logo: '' });
    ok(!/<img/.test(el2.innerHTML) && /Practitioner · <b>Sam Lee<\/b>/.test(el2.innerHTML), 'S4 (' + where + ') no logo: the line alone');
    const el3 = lineEl(); V.showBrand(el3, { name: 'Sam Lee', logo: 'http://example.org/x.png' });
    ok(!/<img/.test(el3.innerHTML), 'S1 (' + where + ') a logo that is not https is not shown');
    const el4 = lineEl(); V.showBrand(el4, { name: '', logo: LOGO });
    ok(el4.innerHTML === '' && row.kids.length === 0, 'S1 (' + where + ') a logo with no name: nothing, as before plan 62');
  }
  ok(!/et-l--header|et_pb_row|htv2-band-logo|CSS\.supports/.test(viewSrc), 'S2 the view no longer reaches into the site\'s header (no Divi row, no band logo, no :has() test)');
  // the open page: loadBrand hands its late answer to the caller's drawer when one is given
  let drawn = null; const answer = { ok: true, json: () => ({ config: { practitioner_name: 'Ana', logo_url: LOGO } }) };
  const ctx = load(modelSrc, null, { setTimeout: () => 0, clearTimeout() {}, fetch: () => ({ then: f => { const j = f(answer); return { then: g => g(j) }; } }) });
  ctx.HDLV2HealthspanTimeline.loadBrand('https://x/wp-json/', '7', { innerHTML: '' }, p => { drawn = p; });
  ok(!!drawn && drawn.name === 'Ana' && drawn.logo === LOGO, 'S1 the open page: loadBrand gives the practitioner to the drawer it is handed');
  const el5 = { innerHTML: '' }; ctx.HDLV2HealthspanTimeline.loadBrand('https://x/wp-json/', '7', el5);
  ok(/Practitioner · <b>Ana<\/b>/.test(el5.innerHTML), 'S1 the open page with no drawer (the old look): the line as before');
}
{
  const H = 'body.hdlv2-wide-page:has(.hdlv2-ht--v2) .et-l--header';
  const rule = sel => { const i = css.indexOf(sel + '{'); return i < 0 ? '' : css.slice(i, css.indexOf('}', i) + 1); };
  ok(!/htv2-band-logo|\.et-l--header \.et_pb_(row|column|image_wrap)/.test(css), 'S2 no rule seats a logo in the site\'s header (plan 62\'s row, column and band rules are gone)');
  const img = rule(H + ' .et_pb_image img');
  ok(/height:var\(--v2-logo-site\)!important/.test(img) && /width:auto!important/.test(img) && /max-width:none!important/.test(img),
    'S3 the HealthDataLab logo, this page only: its height (var --v2-logo-site), its width following, never squeezed by Divi\'s column cap (960 px: 108 x 40 found)');
  ok(rule(H + ' .et_pb_image') === H + ' .et_pb_image{text-align:left!important}' && (css.match(/\.et-l--header/g) || []).length === 2,
    'S3 two rules left in the site\'s header: the logo above, and its box aligned left (Divi centres it at desktop: 236 px found, 163 before plan 62)');
  const media = (css.split('@media (max-width:940px){')[1] || '');
  ok(/body\.hdlv2-wide-page:has\(\.hdlv2-ht--v2\)\{--v2-logo-site:40px\}\n\.hdlv2-ht--v2\{--v2-logo-prac:44px\}/.test(css.split('@media (max-width:940px){')[0])
    && /\n  body\.hdlv2-wide-page:has\(\.hdlv2-ht--v2\)\{--v2-logo-site:30px\}\n  \.hdlv2-ht--v2\{--v2-logo-prac:34px\}/.test(media) && (css.match(/@media \(max-width:940px\)/g) || []).length === 1,
    'S1 S3 the four numbers: HealthDataLab 40 px, the practitioner 44 px; 30 px and 34 px in the file\'s one 940 px block');
  const line = rule('.hdlv2-ht--v2 .ht-brand'), logo = rule('.hdlv2-ht--v2 .ht-brand img');
  ok(/flex-direction:column/.test(line) && /align-items:flex-start/.test(line), 'S1 the line stacks: the logo above the words, left edges equal (' + line + ')');
  ok(/height:var\(--v2-logo-prac\)/.test(logo) && /width:auto/.test(logo) && /max-width:240px/.test(logo) && /object-fit:contain/.test(logo) && /object-position:left/.test(logo),
    'S1 the practitioner\'s logo: 44 px high (34 on a phone), its width following its shape up to 240 px, drawn from its left edge');
  ok(!/border|background|box-shadow|padding|outline/.test(logo), 'S1 no box, border or background round the logo');
  ok(/\.hdlv2-ht--v2 \.ht-brand-wait\{display:flow-root\}/.test(css) && /\.hdlv2-ht--v2 \.ht-brand-wait:empty\{min-height:calc\(var\(--v2-logo-prac\) \+ 43\.2px\)\}/.test(css),
    'S4 the line\'s place is held only while it is empty (the open page\'s late answer), at the line\'s own height (logo + 12 gap + 19.2 words + 12 under): nothing moves when it lands');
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
