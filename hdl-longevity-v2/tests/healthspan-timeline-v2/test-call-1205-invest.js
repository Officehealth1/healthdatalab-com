#!/usr/bin/env node
/**
 * Plan 40, I1 (ledger rows 19 and 20, task A6, review addendum item 15): the invest bars carry the men's figures,
 * the "i" opens the women's figures and the explanation, and no slider moves the bars. The REAL model, the REAL
 * section file (assets/js/hdlv2-healthspan-timeline-invest.js) and the REAL new view in one vm (grid.js's clock),
 * as test-invest-view.js runs them.
 *
 *   a  the bars show the men's figures the notes quoted until now (Bachmann $7,569 against $12,811, Li 31.1
 *      against 23.5 years); each result and bar length follows from them
 *   b  those two notes read "Men shown. Women: …" with the women's figures the bars showed until now, then the
 *      source; copied, never recomputed: each pair's four figures are the same four as before
 *   c  the nursing-home bar (Gibson) gives one figure for men and women together, so it gets no sex label: its
 *      figures and its note are today's, byte for byte
 *   d  the "i" keeps its keyboard and screen-reader behaviour: today's button markup. Plan 54 (D2): its note is a
 *      pop-up above it, opened by hover, keyboard focus or a press; a press pins it; Escape, a second press, a press
 *      elsewhere, or the pointer (or the keyboard focus) leaving both closes it; one at a time; focus back after Escape
 *   e  no slider moves the bars: the section reads nothing from the model; the page draws the same section at every
 *      pace, science and wait; on a booted page the pace slider, the path buttons, the science slider
 *      and the wait buttons never write to the section or to anything that holds it
 *
 * Run:  node tests/healthspan-timeline-v2/test-call-1205-invest.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { load } = require('../healthspan-timeline-model3/grid');

let PASS = 0, FAIL = 0;
function ok(cond, label) { if (cond) PASS++; else FAIL++; console.log((cond ? 'PASS  ' : 'FAIL  ') + label); }
function finish() { console.log('\nSCENARIO: ' + (FAIL ? 'FAIL' : 'PASS') + ' (' + PASS + '/' + (PASS + FAIL) + ')'); process.exit(FAIL ? 1 : 0); }

const plugin = path.join(__dirname, '..', '..');
const read = (rel) => { try { return fs.readFileSync(path.join(plugin, rel), 'utf8'); } catch (e) { return ''; } };
const modelSrc = read('assets/js/hdlv2-healthspan-timeline.js');
const viewSrc = read('assets/js/hdlv2-healthspan-timeline-v2-view.js');
const investSrc = read('assets/js/hdlv2-healthspan-timeline-invest.js');
// the chart engine (read only) and the new-path line's file, for a page that draws the chart (plan 40, A4); '' if absent
const scripts = [read('assets/js/hdl-trajectory-chart-hero.js'), read('assets/js/hdlv2-healthspan-timeline-traj.js'), investSrc, viewSrc].join('\n;\n');
ok(investSrc !== '' && viewSrc !== '', 'the section file and the new view exist');
if (!investSrc || !viewSrc) finish();

const ctx = load(modelSrc, scripts);
const M = ctx.HDLV2HealthspanTimeline, V = ctx.HDLV2HealthspanTimelineV2, I = ctx.HDLV2HealthspanTimelineInvest;
const loaded = !!(M && V && I && I.DATA && Array.isArray(I.DATA.bars));
ok(loaded, 'the model, the section file and the view load in one vm');
if (!loaded) finish();

const BARS = I.DATA.bars, NOW_Y = M.NOW_Y;
const text = (h) => h.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const shown = (b, v) => (b.unit === '$' ? '$' + fmt(v) : b.unit === 'x' ? v.toFixed(2) + '×' : v.toFixed(1));
const sectionOf = (h) => { const a = h.indexOf('<section id="htv2-invest"'); return a < 0 ? '' : h.slice(a, h.indexOf('</section>', a) + 10); };
function cfgFor(model) {
  return { mode: 'full', model, show_science: true, title: 'Healthspan Timeline', offer: { line: 'Your loved ones unlock with the full report.' }, partner_line: 'Powered by HealthDataLab', store: 'hs-state-7',
    you: { name: 'Kim', born: NOW_Y - 58, sex: 'F', bio: 63.8, rate0: 1.10, life_scores: [] } };
}
function pageAt(model, rate, science, wait) {
  const cfg = cfgFor(model), S = M.reset(cfg);
  V.use(S, cfg);
  if (rate != null) S.you.rate = rate;
  if (science != null) S.fs = science;
  if (wait != null) S.delay = wait;
  return V.pageHtml(cfg);
}

const sec = sectionOf(pageAt(3));
ok(sec !== '', 'the page draws the invest section');
const cols = sec.split('class="htv2-inv-col"').slice(1);
const drawn = (i) => [...(cols[i] || '').matchAll(/<span class="htv2-inv-num">([^<]*)<\/span>/g)].map((m) => m[1]);
const widths = (i) => [...(cols[i] || '').matchAll(/width:([\d.]+)%/g)].map((m) => +m[1]);
const result = (i) => ((cols[i] || '').match(/<div class="htv2-inv-delta[^"]*">([^<]*)<\/div>/) || [])[1];
const noteOf = (i) => text(((cols[i] || '').match(/<p class="htv2-inv-note" id="htv2-inv-n\d+" hidden>([\s\S]*?)<\/p>/) || [])[1] || '');
const visible = text(sec.replace(/<(p|div)\b[^>]*\shidden[^>]*>[\s\S]*?<\/\1>/g, ' '));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* ---------- a. the men's figures on the bars ---------- */
// the figures each note quoted until today (invest.js at 4c8a73e, lines 24 and 29); men's on the bars now
const MEN = [[7569, 12811], [31.1, 23.5]], WOMEN = [[6065, 10029], [34.4, 23.7]];
ok(BARS.length === 3 && (BARS[0] || {}).title === 'Healthcare costs a year, after 65' && (BARS[1] || {}).title === 'Years free of major disease, from 50', 'a three bar pairs; the first two are the Bachmann and Li figures');
MEN.forEach((m, i) => {
  const b = BARS[i] || {}, want = m.map((v) => shown(b, v));
  ok(same(b.vals, m) && same(drawn(i), want), 'a "' + b.title + '": the bars show the men\'s figures, ' + want.join(' against ') + ' (drawn: ' + drawn(i).join(' / ') + ')');
});
ok(same(widths(0), [59.1, 100]) && same(widths(1), [100, 75.6]), 'a the bar lengths are the men\'s pairs: 59.1% and 100%, 100% and 75.6% (' + JSON.stringify([widths(0), widths(1)]) + ')');
ok(result(0) === '41% less' && result(1) === '+7.6 years' && result(2) === '43% higher', 'a each result follows from its bars: 41% less, +7.6 years, 43% higher (' + [0, 1, 2].map(result).join(', ') + ')');
ok(['$7,569', '$12,811', '31.1', '23.5'].every((s) => visible.includes(s)) && !['$6,065', '$10,029', '34.4', '23.7'].some((s) => visible.includes(s)), 'a shown by default: the men\'s figures; the women\'s only behind the "i"');

/* ---------- b. the women's figures and the explanation behind the "i" ---------- */
const STUDY = ['US study of 19,571 people. Fitness was measured at about age 49, and Medicare costs about 22 years later.',
  '111,562 US health professionals followed for up to 34 years. Years free of diabetes, cardiovascular disease and cancer.'];
const SOURCE = ['Bachmann and colleagues, 2015.', 'Li and colleagues, BMJ, 2020.'];
WOMEN.forEach((w, i) => {
  const b = BARS[i] || {}, n = noteOf(i), line = 'Men shown. Women: ' + w.map((v) => shown(b, v)).join(' against ') + (b.unit === 'y' ? ' years' : '') + '. ' + SOURCE[i];
  ok(n.startsWith(STUDY[i]) && n.endsWith(line) && n === text(b.info || ''), 'b "' + b.title + '" note: today\'s study words, then "' + line + '"' + (n.endsWith(line) ? '' : ' (got: ' + n + ')'));
});
ok(noteOf(1).includes('4 or 5 healthy habits against none') && !/Women with/.test(noteOf(1)), 'b the Li note keeps its comparison (4 or 5 healthy habits against none) and no longer names women as the bars\' group');
ok(!/Women shown|\bMen: /.test(sec) && (sec.match(/Men shown\. Women: /g) || []).length === 2, 'b no "Women shown" and no "Men: …" left; "Men shown. Women: …" on exactly the two notes that have both');
const FIG = '(\\$?[\\d,]+(?:\\.\\d+)?)', inNote = new RegExp('Women: ' + FIG + ' against ' + FIG);
[['$6,065', '$10,029', '$7,569', '$12,811'], ['34.4', '23.7', '31.1', '23.5']].forEach((four, i) => {
  const got = drawn(i).concat((noteOf(i).match(inNote) || []).slice(1, 3));
  ok(same(got.slice().sort(), four.slice().sort()), 'b copied, not recomputed: "' + (BARS[i] || {}).title + '" carries the same four figures as before, bars and note together (' + four.join(', ') + ')');
});

/* ---------- c. one figure for men and women together: no label ---------- */
const GIBSON = '127,108 Australians aged 60 and over, followed for about 11 years. The unhealthiest lifestyle group against the healthiest. For those aged 60 to 64 the risk roughly doubled. Gibson and colleagues, 2023.';
const g = BARS[2] || {};
ok(g.title === 'Risk of moving into a nursing home' && same(g.vals, [1, 1.43]) && g.warn === true && g.info === GIBSON && same(drawn(2), ['1.00×', '1.43×']) && noteOf(2) === GIBSON,
  'c the nursing-home bar (Gibson: men and women together) keeps today\'s figures and note byte for byte, with no "Men shown" or "Women shown"');

/* ---------- d. the "i": today's keyboard and screen-reader behaviour ---------- */
BARS.forEach((b, i) => {
  const want = '<button type="button" class="htv2-inv-i" aria-expanded="false" aria-controls="htv2-inv-n' + i + '" aria-label="About this figure: ' + b.title + '"><span aria-hidden="true">i</span></button></div><p class="htv2-inv-note" id="htv2-inv-n' + i + '" hidden>';
  ok((cols[i] || '').includes(want), 'd "' + b.title + '": the "i" is today\'s button (type, aria-expanded, aria-controls, its name), its note hidden until pressed');
});
// plan 54 (D2, Matthew's call row 26): the note is a pop-up above its button. A fake section built from the markup.
{
  const ids = [...sec.matchAll(/<button\b[^>]*aria-controls="([^"]+)"/g)].map((m) => m[1]);
  const docOn = {}, doc = { activeElement: null, addEventListener: (t, fn) => { docOn[t] = fn; } };
  const node = (attrs, rect) => ({ attrs, hidden: true, style: {}, getAttribute(k) { return this.attrs[k]; }, setAttribute(k, v) { this.attrs[k] = String(v); }, contains(e) { return e === this; }, getBoundingClientRect: () => rect });
  const scrolled = [];
  const notes = ids.map((id) => Object.assign(node({ id }, { top: 50 }), { offsetWidth: 300, offsetHeight: 120, scrollIntoView() { scrolled.push(id); } }));
  let focused = null;
  const btns = ids.map((id, i) => { const b = node({ 'aria-controls': id, 'aria-expanded': 'false' }, { left: 20 + 90 * i, top: 400 + 10 * i, width: 44, height: 44 }); b.kbd = false; b.focus = () => { focused = b; doc.activeElement = b; }; b.closest = (q) => (q === 'button[aria-controls]' ? b : null); b.matches = (q) => q === ':focus-visible' && b.kbd; return b; });
  const on = {}, F = { ownerDocument: doc, addEventListener: (t, fn) => { on[t] = fn; }, querySelector: (q) => notes[ids.indexOf(q.slice(1))] || null, querySelectorAll: () => btns,
    contains: (e) => btns.includes(e) || notes.includes(e), getBoundingClientRect: () => ({ left: 0, top: 0, width: 358, height: 900 }) };
  let timers = [];
  ctx.setTimeout = (fn) => timers.push(fn); ctx.clearTimeout = (n) => { timers[n - 1] = null; };
  const tick = () => { const t = timers; timers = []; t.forEach((fn) => fn && fn()); };
  const open = () => btns.map((x, i) => (x.attrs['aria-expanded'] === 'true' && !notes[i].hidden ? i : -1)).filter((i) => i >= 0).join();
  const closedRight = () => btns.every((x, i) => x.attrs['aria-expanded'] === (notes[i].hidden ? 'false' : 'true'));
  const mouse = (type, target, rel) => on[type]({ pointerType: 'mouse', target, relatedTarget: rel || null });
  const steps = [];
  let err = null;
  try {
    I.bind(F);
    mouse('pointerover', btns[0]); steps.push(['hover opens its note', open() === '0']);
    const n0 = notes[0], left = parseFloat(n0.style.left), top = parseFloat(n0.style.top);
    steps.push(['the note sits above its button, inside the section (left ' + n0.style.left + ', top ' + n0.style.top + ')', top + 120 <= 400 && left >= 8 && left + 300 <= 358 - 8]);
    mouse('pointerout', btns[0], n0); mouse('pointerover', n0); tick(); steps.push(['the pointer can move from the button onto the note', open() === '0']);
    mouse('pointerout', n0, null); tick(); steps.push(['it closes once the pointer has left both', open() === '']);
    on.pointerover({ pointerType: 'touch', target: btns[1] }); steps.push(['a finger passing over opens nothing (a tap is a press)', open() === '']);
    on.click({ target: btns[1] }); mouse('pointerout', btns[1], null); tick(); steps.push(['a press opens it and pins it: the pointer leaving does not close it', open() === '1']);
    on.click({ target: btns[1] }); steps.push(['a second press closes it', open() === '']);
    mouse('pointerover', btns[2]); on.click({ target: btns[2] }); mouse('pointerout', btns[2], null); tick(); steps.push(['a press on a note opened by hover pins it', open() === '2']);
    docOn.pointerdown({ target: {} }); steps.push(['a press elsewhere closes it', open() === '']);
    docOn.pointerdown({ target: {} }); steps.push(['a press elsewhere with nothing open changes nothing', open() === '']);
    mouse('pointerover', btns[0]); on.click({ target: btns[3] }); steps.push(['one at a time', open() === '3']);
    docOn.pointerdown({ target: notes[3] }); steps.push(['a press on the open note keeps it', open() === '3']);
    on.click({ target: btns[3] });
    on.focusin({ target: btns[4] }); steps.push(['focus from a press (not the keyboard) opens nothing', open() === '']);
    btns[4].kbd = true; doc.activeElement = btns[4]; on.focusin({ target: btns[4] }); steps.push(['keyboard focus opens it', open() === '4']);
    mouse('pointerover', btns[4]); mouse('pointerout', btns[4], null); tick(); steps.push(['a mouse passing over and off a keyboard-opened note leaves it open', open() === '4']);
    focused = null; docOn.keydown({ key: 'Escape' }); steps.push(['Escape closes it and puts focus back on its button', open() === '' && focused === btns[4]]);
    on.click({ target: btns[5] }); focused = null; docOn.keydown({ key: 'Escape' }); steps.push(['Escape closes a pinned note too, focus back on its button', open() === '' && focused === btns[5]]);
    btns[6].kbd = true; on.focusin({ target: btns[6] }); on.focusout({ target: btns[6], relatedTarget: {} }); steps.push(['keyboard focus moving off both closes an unpinned note', open() === '']);
    docOn.keydown({ key: 'Escape' }); docOn.keydown({ key: 'Enter' }); on.click({ target: { closest: () => null } }); steps.push(['Escape with nothing open, another key, a press outside a button: nothing changes', open() === '']);
    steps.push(['a note opened on the screen is not scrolled', scrolled.length === 0]);
    notes[0].getBoundingClientRect = () => ({ top: -40 }); mouse('pointerover', btns[0]); steps.push(['hover never scrolls, even with the note\'s top off the screen', scrolled.length === 0]);
    on.click({ target: btns[0] }); steps.push(['a press with the note\'s top off the screen scrolls it into view (a phone, its button near the top)', scrolled.join() === ids[0]]);
    on.click({ target: btns[0] });
    steps.push(['aria-expanded always says whether its note is shown, aria-controls kept', closedRight() && btns.every((x, i) => x.attrs['aria-controls'] === ids[i])]);
  } catch (e) { err = e; }
  ok(!err, 'd bind() runs on the section' + (err ? ': ' + err.message : ''));
  steps.forEach(([words, pass]) => ok(pass, 'd ' + words));
}

/* ---------- e. no slider moves the bars ---------- */
ok(I.html.length === 0 && !/HDLV2HealthspanTimeline(V2)?\b|HDLV2_HT\b|localStorage|\.state\(/.test(investSrc), 'e the section reads nothing: html() takes no input, and the file never names the model, the page data or the saved state');
{
  let all = 0, kept = 0, first = '';
  [2, 3].forEach((model) => {
    for (let r = 70; r <= 150; r += 5) [0, 100].forEach((science) => (model === 3 ? [0, 5] : [0]).forEach((wait) => {
      all++;
      if (sectionOf(pageAt(model, r / 100, science, wait)) === sec) kept++;
      else if (!first) first = 'model ' + model + ', pace ' + (r / 100).toFixed(2) + ', science ' + science + ', wait ' + wait;
    }));
  });
  ok(all === 102 && kept === all, 'e the page draws the same section, byte for byte, at every pace 0.70-1.50 (step 0.05), science off and wild, and a wait of 0 or 5 years (model 3): ' + kept + '/' + all + (first ? ' (first change: ' + first + ')' : ''));
}

// the ids and classes of every element that holds the section, read from the booted page's markup
function holdersOf(h) {
  const at = h.indexOf('<section id="htv2-invest"'), open = [], re = /<(\/?)([a-zA-Z][\w-]*)([^>]*)>/g;
  let m;
  while ((m = re.exec(h)) && m.index < at) {
    if (/^(area|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/i.test(m[2]) || /\/$/.test(m[3])) continue;
    if (!m[1]) open.push(m);
    else { const i = open.map((x) => x[2].toLowerCase()).lastIndexOf(m[2].toLowerCase()); if (i >= 0) open.length = i; }
  }
  const out = new Set();
  open.forEach((x) => {
    const id = x[3].match(/\sid="([^"]+)"/), cl = x[3].match(/\sclass="([^"]+)"/);
    if (id) out.add('#' + id[1]);
    if (cl) cl[1].split(/\s+/).forEach((c) => { if (c) out.add('.' + c); });
  });
  return out;
}
const lastNames = (sel) => sel.replace(/ >.*$/, '').trim().split(/\s+/).pop().match(/[#.][\w-]+/g) || [];
{
  // any element: a property set is kept (and noted once the page has booted), anything else is a no-op (test-view-model3.js's stub)
  const after = [], MARKUP = new Set(['innerHTML', 'outerHTML', 'textContent', 'innerText']);
  let live = false;
  const el = (sel) => { const kept = {}, on = {}; return new Proxy(function () {}, {
    get: (t, k) => (k === '__kept' ? kept : k === '__on' ? on : k in kept ? kept[k]
      : k === 'addEventListener' ? (type, fn) => { (on[type] = on[type] || []).push(fn); }
      : k === Symbol.toPrimitive ? () => 0 : k === 'length' ? 0 : k === 'then' ? undefined : el(sel + ' >')),
    set: (t, k, v) => { if (live) after.push([sel, String(k)]); kept[k] = v; return true; }, apply: () => el(sel + ' >') }); };
  const map = new Map(), rootEl = el('#hdlv2-ht-root-v2');
  rootEl.querySelector = (s) => { if (!map.has(s)) map.set(s, el(s)); return map.get(s); };
  rootEl.querySelectorAll = () => [];
  const $ = (s) => rootEl.querySelector(s);
  let err = null, B = null;
  try {
    B = load(modelSrc, scripts, {
      document: { getElementById: (id) => (id === 'hdlv2-ht-root-v2' ? rootEl : null), querySelector: () => null, createElement: () => el('new'), createElementNS: () => el('new'), readyState: 'complete', addEventListener() {} },
      HDLV2_HT: cfgFor(3), localStorage: { getItem: () => null, setItem() {} }, addEventListener() {},
      // reduced motion, so any redraw is immediate; a queued frame never runs
      matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }),
      requestAnimationFrame: () => 0, cancelAnimationFrame() {}, setTimeout: () => 0, clearTimeout() {}, performance: { now: () => 0 }
    });
  } catch (e) { err = e; }
  const page = String(rootEl.__kept.innerHTML || '');
  ok(!err && /<section id="htv2-invest"/.test(page), 'e the view boots on a stub page and draws the section' + (err ? ': ' + err.message : ''));
  if (B && !err) {
    const S = B.HDLV2HealthspanTimeline.state(), fired = { pace: 0, paths: 0, science: 0, wait: 0 }; // plan 45: no reset button
    const fire = (sel, type, ev) => {
      const e = $(sel), fns = [e.__kept['on' + type]].concat(e.__on[type] || []).filter((f) => typeof f === 'function');
      fns.forEach((f) => f.call(e, ev || { target: e }));
      return fns.length;
    };
    const press = (cls, data) => ({ target: { closest: (s) => (s === cls ? { dataset: data } : null) } });
    let e2 = null, pace = null;
    live = true;
    try {
      [0.7, 1.5, 0.85].forEach((v) => { $('#htv2-rate').value = v; fired.pace += fire('#htv2-rate', 'input'); });
      pace = S.you.rate;
      fired.paths = fire('.htv2-presets', 'click', press('.htv2-preset', { r: '0.85' }));
      [0, 100, 60].forEach((v) => { $('#htv2-fs').value = v; fired.science += fire('#htv2-fs', 'input'); });
      fired.wait = fire('#htv2-wgrid', 'click', press('.htv2-wbtn', { d: '5' }));
    } catch (e) { e2 = e; }
    ok(!e2 && fired.pace >= 3 && fired.science >= 3 && pace === 0.85 && S.fs === 60 && after.some(([, k]) => MARKUP.has(k)),
      'e the pace slider and the science slider ran on the booted page and redrew it (presses: ' + JSON.stringify(fired) + ')' + (e2 ? ': ' + e2.message : ''));
    const touched = after.filter(([s]) => /htv2-inv/.test(s));
    ok(!touched.length, 'e no move writes to the invest section or to anything in it' + (touched.length ? ' (' + touched.map((x) => x.join(' ')).join(', ') + ')' : ''));
    const holders = holdersOf(page);
    const rewrote = after.filter(([s, k]) => MARKUP.has(k) && (s.indexOf('#hdlv2-ht-root-v2') === 0 || lastNames(s).some((t) => holders.has(t))));
    ok(!rewrote.length, 'e no move rewrites the page or a block that holds the section (' + [...holders].join(' ') + ')' + (rewrote.length ? ': ' + rewrote.map((x) => x.join(' ')).join(', ') : ''));
  }
}

finish();
