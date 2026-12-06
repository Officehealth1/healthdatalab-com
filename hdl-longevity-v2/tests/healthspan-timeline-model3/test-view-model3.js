#!/usr/bin/env node
/**
 * Plan 37 (Part B of plan 36), the view half of T2: the REAL model and the REAL new view
 * (assets/js/hdlv2-healthspan-timeline-v2-view.js) in one vm whose clock reads 4 Dec 2026, 12:00 (grid.js).
 *
 *   i  lanes: on model 3 every year cell is the model's stageAtRate (the buyer's new path carries the wait,
 *      today's path and loved ones never do) and agrees with yearsByStage within one year cell per stage
 *      (plus the month grid yearsByStage counts on); on model 2 the lanes are Part A's and ignore a wait
 *   j  the page on model 3: "What if you wait?" in the side panel after the "My current pace" line (plan 45), four named
 *      buttons with aria-pressed, the line under them in its three forms, the green and yellow words when no
 *      green years are left, the chosen path everywhere follows the wait (today's path never does), the green
 *      share tile, the 112-hour line, the disclaimer sentence, "years needing help" kept and no dependent share;
 *      a press updates the buttons in place and "Start now" sets the wait to 0 (plan 45: no reset button) (the view booted on
 *      a stub page); the wait is not saved; on model 2 none of it is in the page
 *
 * Run:  node tests/healthspan-timeline-model3/test-view-model3.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { load } = require('./grid');

let PASS = 0, FAIL = 0, QUIET = false;
function ok(cond, label) { if (cond) PASS++; else FAIL++; if (!cond || !QUIET) console.log((cond ? 'PASS  ' : 'FAIL  ') + label); }
function finish() { console.log('\nSCENARIO: ' + (FAIL ? 'FAIL' : 'PASS') + ' (' + PASS + '/' + (PASS + FAIL) + ')'); process.exit(FAIL ? 1 : 0); }
function all(label, list) { const bad = list.filter((x) => !x.ok); ok(list.length > 0 && !bad.length, label + ' (' + list.length + ' cases' + (bad.length ? ', ' + bad.length + ' fail: ' + bad.slice(0, 3).map((x) => x.why).join(' | ') : '') + ')'); }

const plugin = path.join(__dirname, '..', '..');
const modelSrc = fs.readFileSync(path.join(plugin, 'assets/js/hdlv2-healthspan-timeline.js'), 'utf8');
const viewSrc = fs.readFileSync(path.join(plugin, 'assets/js/hdlv2-healthspan-timeline-v2-view.js'), 'utf8');
const ctx = load(modelSrc, viewSrc);
const M = ctx.HDLV2HealthspanTimeline, V = ctx.HDLV2HealthspanTimelineV2;
ok(M.NOW_Y === 2026 && !!V, 'the fixed clock reaches the model, and the view loads without booting');
ok(typeof M.stageAtRate === 'function' && typeof M.waitCost === 'function', 'the model exports stageAtRate and waitCost');
if (typeof M.stageAtRate !== 'function' || typeof M.waitCost !== 'function') finish();

const NOW_Y = M.NOW_Y, NOW_F = M.NOW_F, EPS = 1e-9;
const sum = (a) => a.reduce((x, y) => x + y, 0);
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const f1 = (v) => v.toFixed(1);
const pct = (a, b) => (b ? Math.round(100 * a / b) : 0);
const text = (h) => h.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');
// test-view-v2.js:56-64
function cfgFor(o) {
  return Object.assign({ mode: 'full', model: 2, show_science: true, title: 'Healthspan Timeline', offer: { line: 'Your loved ones unlock with the full report.', button: 'Get the full report', url: 'https://example.test/full-report' }, partner_line: 'Powered by HealthDataLab', store: 'hs-state-7' }, o);
}
function person(age, sex, r0, o) {
  o = o || {};
  const cfg = cfgFor(Object.assign({ model: o.model || 2, mode: o.mode || 'full', you: { name: 'Kim', born: NOW_Y - age, sex: sex, bio: o.bio != null ? o.bio : Math.round(r0 * age * 10) / 10, rate0: r0, life_scores: o.life || [] } }, o.cfg || {}));
  const S = M.reset(cfg);
  V.use(S, cfg);
  if (o.rate != null) S.you.rate = o.rate;
  if (o.fs != null) S.fs = o.fs;
  return { S, cfg };
}
const cells = (p, from, to, r, r0, fsv, D) => { const a = []; for (let y = from; y < to; y++) a.push(M.stageAtRate(p, y + 0.5, r, r0, fsv, D)); return a; };

/* ---------- i. lanes ---------- */
QUIET = true;
{
  const same = [], agree = [];
  for (const age of [35, 58, 70, 85]) for (const sex of ['F', 'M']) for (const r0 of [1.00, 1.10, 1.30]) for (const rate of [0.70, 0.85, 1.25]) for (const fsv of [0, 60]) for (const D of [0, 5]) {
    const { S } = person(age, sex, r0, { model: 3, rate, fs: fsv }), Y = S.you, why = [age, sex, r0, rate, fsv, D].join('/');
    S.delay = D;
    const from = NOW_Y, to = NOW_Y + 140, fr = fsv / 100;
    const loved = S.people.every((p) => {
      const rP = p.rate === 'same' ? rate : +p.rate, r0P = p.rate === 'same' ? r0 : +p.rate;
      return eq(V.laneStages(p, from, to, false), cells(p, from, to, rP, r0P, fr, 0)) && eq(V.laneStages(p, from, to, true), cells(p, from, to, r0P, r0P, 0, 0));
    });
    same.push({ ok: eq(V.laneStages(Y, from, to, false), cells(Y, from, to, rate, r0, fr, D)) && eq(V.laneStages(Y, from, to, true), cells(Y, from, to, r0, r0, 0, 0)) && loved, why });
    // the cells from next year on (this year's cell is mostly past), against the model's months
    const c = V.laneStages(Y, NOW_Y + 1, to, false), yb = M.yearsByStage(Y, rate, r0, fr, D);
    agree.push({ ok: [1, 2, 3, 4, 5].every((s) => Math.abs(c.filter((v) => v === s).length - yb[s - 1]) <= 1 + 1 / 12 + EPS), why: why + ' ' + [1, 2, 3, 4, 5].map((s) => c.filter((v) => v === s).length + '~' + yb[s - 1].toFixed(2)).join(',') });
  }
  QUIET = false;
  all('i model 3: every lane cell is the model\'s stageAtRate (the buyer\'s new path with S.delay, today\'s path and loved ones at wait 0)', same);
  all('i model 3: the buyer\'s lane agrees with yearsByStage within one year cell per stage (plus the month grid)', agree);
  const m2 = [];
  QUIET = true;
  for (const age of [35, 58, 70]) for (const r0 of [1.00, 1.30]) for (const rate of [0.70, 1.25]) for (const fsv of [0, 60]) {
    const { S } = person(age, 'F', r0, { model: 2, rate, fs: fsv }), Y = S.you, from = NOW_Y, to = NOW_Y + 60;
    S.delay = 5; // model 2 never reads a wait
    const want = [];
    for (let y = from; y < to; y++) { const t = y + 0.5; want.push(t < Y.born ? 0 : M.stageOfBio(Y, M.bioAtRate(Y, t, rate, r0, fsv / 100), rate)); }
    m2.push({ ok: eq(V.laneStages(Y, from, to, false), want), why: [age, r0, rate, fsv].join('/') });
  }
  QUIET = false;
  all('i model 2: the lanes are Part A\'s (stageOfBio of bioAtRate) and ignore a wait', m2);
}

/* ---------- j. the page, model 3 ---------- */
const side = (html) => (html.split('<aside')[1] || '').split('</aside>')[0];
const wbtns = (html) => side(html).match(/<button[^>]*class="htv2-wbtn"[^>]*>[\s\S]*?<\/button>/g) || [];
const subOf = (b) => text((b.match(/<small>([\s\S]*?)<\/small>/) || ['', ''])[1]).trim();
const lineOf = (html) => text((side(html).match(/<p class="htv2-note" id="htv2-wait-line" role="status">([\s\S]*?)<\/p>/) || ['', '\u0000'])[1]).trim();
const WORDS = ['Start now', 'Wait 1 year', 'Wait 5 years', 'Wait 10 years'], DS = [0, 1, 5, 10];
{
  // no path picked
  let P = person(58, 'F', 1.10, { model: 3 }), html = V.pageHtml(P.cfg), sd = side(html), b = wbtns(html);
  ok(sd.indexOf('class="htv2-now-line"') !== -1 && sd.indexOf('class="htv2-now-line"') < sd.indexOf('id="htv2-wait"')
    && /<details class="htv2-acc htv2-wait" id="htv2-wait"><summary>What if you wait\? <small id="htv2-wait-sum">Now<\/small><\/summary>/.test(sd), 'j "What if you wait?" is a disclosure in the side panel after the "My current pace" line, its summary "Now"');
  ok(/<div class="htv2-wgrid" id="htv2-wgrid" role="group" aria-label="When you start">/.test(sd), 'j the four buttons sit in a group named "When you start"');
  ok(b.length === 4 && b.every((x, i) => text(x).trim().startsWith(WORDS[i]) && /type="button"/.test(x) && /aria-pressed="(true|false)"/.test(x) && !/tabindex="-1"|disabled/.test(x) && x.includes('data-d="' + DS[i] + '"')),
    'j four buttons, "Start now", "Wait 1 year", "Wait 5 years", "Wait 10 years": each a real button named by its words, keyboard reachable, with aria-pressed');
  ok(b.length === 4 && /aria-pressed="true"/.test(b[0]) && b.slice(1).every((x) => /aria-pressed="false"/.test(x)), 'j "Start now" is pressed when the page opens');
  ok(lineOf(html) === 'Pick a path above first.' && b.every((x) => subOf(x) === ''), 'j no path picked: "Pick a path above first." and no figure under the buttons');

  // a path picked, starting now
  P = person(58, 'F', 1.10, { model: 3, rate: 0.85 }); html = V.pageHtml(P.cfg); b = wbtns(html);
  const Y = P.S.you, w = DS.map((D) => M.waitCost(Y, 0.85, 1.10, 0, D));
  ok(lineOf(html) === 'Starting now gives you everything this path offers.', 'j start now: "Starting now gives you everything this path offers."');
  ok(w[0].green && subOf(b[0]) === f1(w[0].base) + ' green years' && b.slice(1).every((x, i) => subOf(x) === (w[i + 1].loss > 0.05 ? '−' + f1(w[i + 1].loss) + ' green years' : 'no loss')) && w[3].loss > 0.05,
    'j the figures under the buttons: green years starting now, then "−X green years" for each wait (the model\'s waitCost)');

  // waiting 5 years: the line, the summary, the chosen path everywhere
  P.S.delay = 5; html = V.pageHtml(P.cfg); b = wbtns(html);
  const want = 'Costs ' + f1(w[2].loss) + ' green years (' + pct(w[2].loss, w[0].base) + '%). You keep ageing at 1.10× while you wait'
    + (w[2].r - 0.85 > 0.004 ? ', and by then the pace within reach is ' + w[2].r.toFixed(2) + '×, not 0.85×.' : '.') + ' Green years that pass do not come back.';
  ok(lineOf(html) === want && w[2].r - 0.85 > 0.004, 'j a wait: "' + want + '"');
  ok(/<small id="htv2-wait-sum">In 5 years<\/small>/.test(side(html)) && /aria-pressed="true"/.test(b[2]) && [0, 1, 3].every((i) => /aria-pressed="false"/.test(b[i])), 'j a wait: the summary says "In 5 years" and only "Wait 5 years" is pressed');
  P.S.delay = 1; ok(/<small id="htv2-wait-sum">In 1 year<\/small>/.test(side(V.pageHtml(P.cfg))), 'j the summary says "In 1 year" for one year'); P.S.delay = 5;
  const cur5 = M.yearsByStage(Y, 0.85, 1.10, 0, 5), cur0 = M.yearsByStage(Y, 0.85, 1.10, 0, 0), ref = M.yearsByStage(Y, 1.10, 1.10, 0), F = V.figures(), t = text(html);
  const dep5 = cur5[2] + cur5[3] + cur5[4];
  ok(eq(F.cur, cur5) && eq(F.ref, ref) && !eq(cur5, cur0), 'j a wait: the new path\'s years are the delayed ones, today\'s path does not move');
  ok(t.includes(sum(cur5).toFixed(0) + ' years left, ' + cur5[0].toFixed(0) + ' of them green') && t.includes(dep5.toFixed(1) + ' years needing help')
    && t.includes('Bedridden ' + ref[4].toFixed(1) + ' y ' + cur5[4].toFixed(1) + ' y'), 'j a wait: the bars, the stage table and the years needing help follow it');
  const spouse = P.S.people[0], wk5 = M.weeksTogether(spouse, 'new');
  P.S.delay = 0; const wk0 = M.weeksTogether(spouse, 'new'); P.S.delay = 5;
  const row = text((html.split('data-box="' + spouse.id + '"')[1] || '').split('data-box=')[0]); // plan 45: the weeks are in the person's box
  ok(row.includes(Math.round(sum(wk5)) + ' weeks together') && sum(wk5) < sum(wk0), 'j a wait: the weeks together follow it (' + Math.round(sum(wk0)) + ' → ' + Math.round(sum(wk5)) + ')');
  // the green share tile
  const A = pct(ref[0], sum(ref)), B = pct(cur5[0], sum(cur5));
  ok(t.includes('Share of your years that are green ' + A + '% → ' + B + '%'), 'j the green share tile: "Share of your years that are green ' + A + '% → ' + B + '%"');
  P.S.delay = 0;

  // a wait that costs nothing ("no loss" under the button) never reads "Costs 0.0 …" (review, T4): a worse path, and
  // a person with no green years left whose wait takes no yellow years
  const NOLOSS = 'No loss from waiting on this path.';
  P = person(58, 'F', 1.00, { model: 3, rate: 1.25 }); P.S.delay = 5; html = V.pageHtml(P.cfg);
  ok(lineOf(html) === NOLOSS && subOf(wbtns(html)[2]) === 'no loss', 'j a worse path, Wait 5 years: "' + NOLOSS + '", never "Costs 0.0"');
  // plan 38: on Healthy this man now wins green years back (Finding 3), so his wait costs; a path that does not bring
  // biological age down (1.00 from 1.10) keeps the "no green years, no loss" case
  P = person(85, 'M', 1.10, { model: 3, rate: 1.00, bio: 92 }); P.S.delay = 5; html = V.pageHtml(P.cfg);
  const z = M.waitCost(P.S.you, 1.00, 1.10, 0, 5);
  ok(!z.green && z.loss <= 0.05 && lineOf(html) === NOLOSS, 'j no green years and no loss (85, biological age 92, a path that does not bring it down): "' + NOLOSS + '", no pace clause');

  // no green years starting now: the words turn to "years before health takes priority". Plan 38: Healthy (0.85) now
  // wins this man green years back (Finding 3), so the case takes 1.10 from 1.20, which does not bring biological age down
  P = person(85, 'M', 1.20, { model: 3, rate: 1.10, bio: 85 }); html = V.pageHtml(P.cfg); b = wbtns(html);
  const wy = DS.map((D) => M.waitCost(P.S.you, 1.10, 1.20, 0, D));
  ok(!wy[0].green && subOf(b[0]) === f1(wy[0].base) + ' years before health takes priority' && b.slice(1).every((x, i) => subOf(x) === (wy[i + 1].loss > 0.05 ? '−' + f1(wy[i + 1].loss) + ' years before health takes priority' : 'no loss')),
    'j no green years left: the figures speak of "years before health takes priority"');
  P.S.delay = 10; html = V.pageHtml(P.cfg);
  // Finding 1, narrowed by plan 38 to paths that do not bring biological age down: under the national tables a wait
  // takes no yellow years from someone with no green years left, so the "Costs X years before health takes priority"
  // form is not reached (it read "Costs 0.0 …" before the T4 review)
  ok(wy.every((x) => x.loss <= 0.05) && lineOf(html) === NOLOSS && !/Costs/.test(lineOf(html)), 'j no green years left, Wait 10 years: "' + NOLOSS + '" (the loss is 0 under the national tables)');
  // plan 38: the same man on Healthy has green years starting now, so the panel speaks of green years and a wait costs them
  P = person(85, 'M', 1.20, { model: 3, rate: 0.85, bio: 85 }); html = V.pageHtml(P.cfg); b = wbtns(html);
  const wh = DS.map((D) => M.waitCost(P.S.you, 0.85, 1.20, 0, D));
  ok(wh[0].green && subOf(b[0]) === f1(wh[0].base) + ' green years' && wh.slice(1).every((x) => x.loss > 0.05 && x.loss === wh[0].base) && b.slice(1).every((x, i) => subOf(x) === '−' + f1(wh[i + 1].loss) + ' green years'),
    'j no green years today, Healthy: "' + f1(wh[0].base) + ' green years" starting now, every wait costs all of them (plan 38 Finding 5)');
  P.S.delay = 10; html = V.pageHtml(P.cfg);
  ok(lineOf(html).startsWith('Costs ' + f1(wh[3].loss) + ' green years') && lineOf(html).endsWith('Green years that pass do not come back.'), 'j the same, Wait 10 years: "' + lineOf(html) + '"');

  // plan 38 (Finding 3): P3, a man of 70, pace 1.20, biological age 84.0, no green years today, presses Healthy
  P = person(70, 'M', 1.20, { model: 3, rate: 0.85, bio: 84 }); html = V.pageHtml(P.cfg);
  const g38 = M.yearsByStage(P.S.you, 0.85, 1.20, 0, 0)[0], cmp38 = text((html.match(/<p class="htv2-cmp">[\s\S]*?<\/p>/) || [''])[0]);
  ok(g38 >= 0.5 && cmp38.includes('+' + f1(g38) + ' green years') && !/Pick a new path/.test(cmp38), 'j P3 on Healthy: "+' + f1(g38) + ' green years", never "Same as today\'s path. Pick a new path …" (plan 38)');

  // the rest of the page on model 3
  P = person(58, 'F', 1.10, { model: 3, rate: 0.85 }); html = V.pageHtml(P.cfg); const t3 = text(html);
  const loved = (html.split('id="htv2-loved"')[1] || '');
  ok(/<p class="htv2-note">A week here means 112 hours together: seven days of 16 waking hours\.<\/p>/.test(loved) && loved.indexOf('Full weeks of real time together') < loved.indexOf('112 hours'), 'j the 112-hour line follows the loved ones\' caption');
  ok(t3.includes('In this version, the years after the green stage keep the same length at any pace; a slower pace moves them out of dependent and bedridden into early limits. Future science is counted like a slower pace.'), 'j the disclaimer carries the model 3 sentence');
  ok(t3.includes('years needing help') && !/Share spent depending on others/i.test(html) && !/depending on others/i.test(html), 'j "years needing help" stays; no "Share spent depending on others", no "depending on others"');
  // preview: the buyer's own wait works too
  ok(/id="htv2-wait"/.test(V.pageHtml(person(58, 'F', 1.10, { model: 3, mode: 'preview' }).cfg)), 'j the open preview has the wait too');
  // the wait is not saved
  P.S.delay = 5; ok(!('delay' in V.keepOf()) && !/delay/.test(JSON.stringify(V.keepOf())), 'j the wait is not saved (keepOf has no delay)'); P.S.delay = 0;

  // model 2: none of it
  const h2 = V.pageHtml(person(58, 'F', 1.10, { model: 2, rate: 0.85 }).cfg);
  ok(!/htv2-wait|What if you wait|Share of your years that are green|112 hours|In this version, the years after/.test(h2), 'j model 2: no wait, no green share tile, no 112-hour line, no model 3 sentence');
}

/* ---------- j. the two handlers, the view booted on a stub page ---------- */
{
  // any element: a property set is kept, anything else is a no-op function or 0; one shared map per selector
  const el = () => { const kept = {}; return new Proxy(function () {}, {
    get: (t, k) => (k in kept ? kept[k] : k === Symbol.toPrimitive ? () => 0 : k === 'length' ? 0 : k === 'then' ? undefined : el()),
    set: (t, k, v) => { kept[k] = v; return true; }, apply: () => el() }); };
  const btn = (d) => { const attrs = {}, small = { textContent: '' }; return { dataset: { d: String(d) }, attrs, small, setAttribute(k, v) { attrs[k] = String(v); }, querySelector: (s) => (s === 'small' ? small : null) }; };
  const map = new Map(), buttons = DS.map(btn), root = el(), store = { 'hs-state-7': JSON.stringify({ rate: 0.85 }) };
  root.querySelector = (s) => { if (!map.has(s)) map.set(s, el()); return map.get(s); };
  root.querySelectorAll = (s) => (s === '.htv2-wbtn' ? buttons : []);
  const cfg = cfgFor({ model: 3, you: { name: 'Kim', born: NOW_Y - 58, sex: 'F', bio: 63.8, rate0: 1.10 } });
  let err = null, B = null;
  try {
    B = load(modelSrc, viewSrc, { document: { getElementById: (id) => (id === 'hdlv2-ht-root-v2' ? root : null), querySelector: () => null, readyState: 'complete', addEventListener() {} },
      HDLV2_HT: cfg, localStorage: { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; } }, addEventListener() {} });
  } catch (e) { err = e; }
  ok(!err, 'j the view boots on model 3 without an error' + (err ? ': ' + err.message : ''));
  if (B) {
    const S = B.HDLV2HealthspanTimeline.state(), $ = root.querySelector, grid = $('#htv2-wgrid');
    ok(typeof grid.onclick === 'function' && Math.abs(S.you.rate - 1.10) < EPS, 'j the wait grid has its handler; the kept path (0.85×) is not put back, the page opens on the reader\'s own 1.10× (plan 46)');
    S.you.rate = 0.85; // the scene: the reader has slid to 0.85×, as the slider's input sets it
    if (typeof grid.onclick === 'function') {
      grid.onclick({ target: { closest: (s) => (s === '.htv2-wbtn' ? buttons[2] : null) } });
      const w = B.HDLV2HealthspanTimeline.waitCost(S.you, 0.85, 1.10, 0, 5), w0 = B.HDLV2HealthspanTimeline.waitCost(S.you, 0.85, 1.10, 0, 0);
      ok(S.delay === 5 && buttons[2].attrs['aria-pressed'] === 'true' && [0, 1, 3].every((i) => buttons[i].attrs['aria-pressed'] === 'false'), 'j pressing "Wait 5 years" sets the wait and moves aria-pressed in place');
      ok(buttons[0].small.textContent === f1(w0.base) + ' green years' && buttons[2].small.textContent === '−' + f1(w.loss) + ' green years', 'j the figures under the buttons are rewritten in place');
      ok($('#htv2-wait-sum').textContent === 'In 5 years' && /^Costs /.test($('#htv2-wait-line').textContent), 'j the summary and the line follow the press');
      ok(typeof grid.innerHTML !== 'string', 'j the press never replaces the grid\'s HTML (keyboard focus stays on the button)');
      ok(!/delay/.test(store['hs-state-7'] || ''), 'j the wait is never written to the saved state');
      grid.onclick({ target: { closest: (s) => (s === '.htv2-wbtn' ? buttons[0] : null) } });
      ok(S.delay === 0 && buttons[0].attrs['aria-pressed'] === 'true' && $('#htv2-wait-sum').textContent === 'Now', 'j "Start now" sets the wait back to 0 (plan 45: no reset button)');
    }
  }
}

finish();
