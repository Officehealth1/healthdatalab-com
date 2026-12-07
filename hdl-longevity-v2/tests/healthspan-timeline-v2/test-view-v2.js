#!/usr/bin/env node
/**
 * Plan 36 (Part A): the Healthspan Timeline in Matthew's design, the page side. Runs the REAL model
 * (assets/js/hdlv2-healthspan-timeline.js, unchanged) and the REAL new view
 * (assets/js/hdlv2-healthspan-timeline-v2-view.js) in one vm with a stub document (no root, so
 * neither boots), and reads the REAL new stylesheet.
 *
 *   c  number identity over a grid of made-up people: every figure the new view prints equals the
 *      model's functions, formatted as today's view formats it (renderAhead, renderLoved, the facts
 *      line and the moment panel at JS:398-432, 468-483, 542-546)
 *   d  section order, band classes and colours, no outlined boxes, icons are strokes, no filled tiles
 *   e  forbidden strings (no "Your why", no upsell, no native popups, no accent rail, none of the
 *      words that carry the mock-up's owner figures: the figures themselves are never written here)
 *   f  contrast from the stylesheet's own tokens
 *   g  "Edit people" and "Remove" are never hidden by a breakpoint
 *   h  storage: today's saved shape loads, and the new view saves the same shape
 *   i  today's path is the fixed reference
 *   j  year lines inside every lane bar (plan 40: they replace the tick row under it), decade numbers under it
 *   k  the disclaimer in a <details> with its summary named; today's sources sentence kept
 *   l  preview: loved ones veiled, today's lock box gone (plan 40: one pop-up, test-call-1205.js P); links and
 *      pack lines when on
 *
 * Run:  node tests/healthspan-timeline-v2/test-view-v2.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

let PASS = 0, FAIL = 0;
const fails = [];
function ok(cond, label) { if (cond) PASS++; else { FAIL++; fails.push(label); } if (!cond || !QUIET) console.log((cond ? 'PASS  ' : 'FAIL  ') + label); }
let QUIET = false;
function finish() { console.log('\nSCENARIO: ' + (FAIL ? 'FAIL' : 'PASS') + ' (' + PASS + '/' + (PASS + FAIL) + ')'); process.exit(FAIL ? 1 : 0); }

const plugin = path.join(__dirname, '..', '..');
const read = rel => { const f = path.join(plugin, rel); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''; };
const modelSrc = read('assets/js/hdlv2-healthspan-timeline.js');
const viewSrc = read('assets/js/hdlv2-healthspan-timeline-v2-view.js');
const css = read('assets/css/hdlv2-healthspan-timeline-v2.css');
ok(viewSrc !== '', 'assets/js/hdlv2-healthspan-timeline-v2-view.js exists');
ok(css !== '', 'assets/css/hdlv2-healthspan-timeline-v2.css exists');
if (!viewSrc || !css) finish();

const ctx = { document: { getElementById: () => null, querySelector: () => null, readyState: 'complete', addEventListener() {} }, console, location: { hash: '', search: '' } };
ctx.window = ctx;
vm.runInNewContext(modelSrc, ctx);
vm.runInNewContext(viewSrc, ctx);
const M = ctx.HDLV2HealthspanTimeline, V = ctx.HDLV2HealthspanTimelineV2;
const api = ['STAGES', 'pageHtml', 'figures', 'barScale', 'laneStages', 'laneHtml', 'restoreInto', 'keepOf', 'applyEdit', 'derivedBio', 'use'];
ok(!!V && api.every(k => k in V), 'the view exposes window.HDLV2HealthspanTimelineV2 (' + api.join(', ') + ') without a root element (no boot)');
if (!V) finish();

const NOW_Y = M.NOW_Y, NOW_F = M.NOW_F;
const sum = a => a.reduce((x, y) => x + y, 0);
const OFFER = { line: 'Your loved ones unlock with the full report (today $27).', button: 'Get the full report', url: 'https://example.test/full-report' };
function cfgFor(o) {
  return Object.assign({ mode: 'full', model: 2, show_science: true, title: 'Healthspan Timeline', offer: OFFER, partner_line: 'Powered by HealthDataLab', store: 'hs-state-7' }, o);
}
/** Reset the model, hand its state to the view, set the chosen pace and science. */
function person(age, sex, r0, o) {
  o = o || {};
  const cfg = cfgFor(Object.assign({ model: o.model || 2, mode: o.mode || 'full', you: { name: 'Kim', born: NOW_Y - age, sex: sex, bio: o.bio != null ? o.bio : Math.round(r0 * age * 10) / 10, rate0: r0, life_scores: o.life || [] } }, o.cfg || {}));
  const S = M.reset(cfg);
  V.use(S, cfg);
  if (o.rate != null) S.you.rate = o.rate;
  if (o.fs != null) S.fs = o.fs;
  return { S, cfg };
}
const text = h => h.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');

/* ---------- c. number identity ---------- */
QUIET = true;
let combos = 0;
for (const model of [1, 2]) for (const age of [35, 50, 58, 70]) for (const sex of ['F', 'M']) for (const r0 of [0.75, 1.00, 1.10, 1.30]) for (const fsv of [0, 60]) for (const rate of [0.70, 0.85, 1.00, 1.25]) {
  combos++;
  const { S, cfg } = person(age, sex, r0, { model, rate, fs: fsv });
  const Y = S.you, tag = `m${model} ${age}${sex} ${r0} fs${fsv} → ${rate}`;
  const html = V.pageHtml(cfg), t = text(html);
  // today's renderAhead (JS:420-432)
  const cur = M.yearsByStage(Y, rate, r0, fsv / 100), ref = M.yearsByStage(Y, r0, r0, 0), tot = sum(cur), rtot = sum(ref), dg = cur[0] - ref[0];
  const F = V.figures();
  ok(F.cur.every((v, i) => v === cur[i]) && F.ref.every((v, i) => v === ref[i]), 'c ' + tag + ': stage years = yearsByStage, new and today\'s path');
  ok(t.includes(tot.toFixed(0) + ' years left, ' + cur[0].toFixed(0) + ' of them green'), 'c ' + tag + ': "N years left, M of them green"');
  ok(t.includes(rtot.toFixed(0) + ' years, ' + ref[0].toFixed(0) + ' green'), 'c ' + tag + ': today\'s path "N years, M green"');
  ok(t.includes('New path · ' + rate.toFixed(2) + '×' + (fsv ? ' + science' : '')) && t.includes('Today\'s path · ' + r0.toFixed(2) + '×'), 'c ' + tag + ': both paths named with their pace');
  ok(Math.abs(dg) < 0.5 ? t.includes('Same as today\'s path.')
    : t.includes((dg > 0 ? '+' : '') + dg.toFixed(1) + ' green years') && t.includes(((tot - rtot) >= 0 ? '+' : '') + (tot - rtot).toFixed(1) + ' years in total'), 'c ' + tag + ': the difference sentence');
  for (let i = 0; i < 5; i++) {
    if (!t.includes(V.STAGES[i].label + ' ' + ref[i].toFixed(1) + ' y ' + cur[i].toFixed(1) + ' y')) { ok(false, 'c ' + tag + ': the stage table row ' + V.STAGES[i].label); }
  }
  // years needing help
  const dep = cur[2] + cur[3] + cur[4], rdep = ref[2] + ref[3] + ref[4];
  ok(t.includes(dep.toFixed(1) + ' years needing help'), 'c ' + tag + ': years needing help');
  ok(t.includes('Orange · others cover for you ' + cur[2].toFixed(1) + ' y') && t.includes('Red · others run parts of your life ' + cur[3].toFixed(1) + ' y')
    && t.includes('Grey · round-the-clock care ' + cur[4].toFixed(1) + ' y') && t.includes('On today\'s path ' + rdep.toFixed(1) + ' y'), 'c ' + tag + ': the dependence list');
  ok(dep < rdep - 0.3 ? t.includes((rdep - dep).toFixed(1) + ' fewer years your family carries you')
    : dep > rdep + 0.3 ? t.includes((dep - rdep).toFixed(1) + ' more years your family carries you') : true, 'c ' + tag + ': fewer / more years carried');
  // segment labels: today's rule (2 years or more), never a different value
  const labels = (html.match(/<span class="htv2-seg-l">(\d+)y<\/span>/g) || []).map(s => +s.match(/>(\d+)y</)[1]);
  const allowed = new Set(cur.concat(ref).filter(v => v >= 2).map(v => +v.toFixed(0)));
  ok(labels.every(v => allowed.has(v)), 'c ' + tag + ': every bar label is one of today\'s "Ny" values');
  // the facts (JS:542-546) and the moment panel at now (JS:400-412), on the current path
  const b = M.bioAtRate(Y, NOW_F, r0, r0, 0), cap = Math.round(M.capability(Y, b, r0));
  ok(t.includes('Age ' + (NOW_Y - Y.born) + ' ') && t.includes('Biological age ' + (+Y.bio).toFixed(1) + ' ') && t.includes('Pace of ageing ' + r0.toFixed(2) + '×'), 'c ' + tag + ': age, biological age, pace');
  const st = M.stageOfBio(Y, b, r0);
  ok(st === 6 ? t.includes('Capability –') : t.includes('Capability ' + cap + ' /100'), 'c ' + tag + ': capability = the moment panel\'s at now, current path');
  // loved ones (JS:468-479). Plan 45: the weeks together moved from the lane to the person's box; today's path's weeks and
  // the green / yellow / orange counts are no longer printed (the box's dots and label: test-call-1206.js V9)
  S.people.forEach(p => {
    const w = Math.round(sum(M.weeksTogether(p, 'new')));
    const box = text((html.split('data-box="' + p.id + '"')[1] || '').split('data-box=')[0]);
    ok(box.includes(w + (w === 1 ? ' week' : ' weeks') + ' together'), 'c ' + tag + ': ' + p.name + ' weeks together, in the box');
  });
  // lanes: every year's stage as today's view draws it (JS:343-345)
  [Y].concat(S.people).forEach(p => {
    const from = NOW_Y, to = NOW_Y + 40, rP = p === Y ? rate : (p.rate === 'same' ? rate : +p.rate), r0P = p === Y ? r0 : (p.rate === 'same' ? r0 : +p.rate);
    const want = [], wantRef = [];
    for (let yr = from; yr < to; yr++) {
      const tt = yr + 0.5;
      want.push(tt < p.born ? 0 : M.stageOfBio(p, M.bioAtRate(p, tt, rP, r0P, fsv / 100), rP));
      wantRef.push(tt < p.born ? 0 : M.stageOfBio(p, M.bioAtRate(p, tt, r0P, r0P, 0), r0P));
    }
    ok(JSON.stringify(V.laneStages(p, from, to, false)) === JSON.stringify(want) && JSON.stringify(V.laneStages(p, from, to, true)) === JSON.stringify(wantRef), 'c ' + tag + ': ' + p.name + '\'s lane, every year, new and today\'s path');
  });
}
QUIET = false;
ok(combos === 512, 'c the grid ran ' + combos + ' combinations (2 models × 4 ages × 2 sexes × 4 paces × science off/on × 4 chosen paces)');

// a lifestyle score prints as today's facts line; preview without one says it comes with the Full Report
let P = person(50, 'F', 1.0, { life: [3, 4, 4, 3] });
ok(text(V.pageHtml(P.cfg)).includes('lifestyle ' + M.lifestyleFromScores([3, 4, 4, 3]) + '/5'), 'c lifestyle n/5 as today');
P = person(50, 'F', 1.0, { mode: 'preview' });
ok(text(V.pageHtml(P.cfg)).includes('lifestyle · with the Full Report'), 'c preview with no score: "lifestyle · with the Full Report"');
// no biological age on file: the age stands in (today's facts line)
P = person(50, 'F', 1.0, { bio: '' });
ok(text(V.pageHtml(P.cfg)).includes('Biological age 50 '), 'c no biological age: the age stands in');
// the free check's biological age: pace × age, as readFragment and the widget
P = person(40, 'M', 1.2, { mode: 'preview' });
ok(V.derivedBio() === M.readFragment('#a=40&s=M&r=1.2').bio, 'c derivedBio() = readFragment\'s pace × age');

// the stage names and words are today's (JS:67-73), and the presets are the knobs' four
const todayStages = [...modelSrc.matchAll(/\{ k: (\d), name: '([^']+)', label: '([^']+)', c: '[^']+', hex: '(#[0-9a-f]{6})'/g)].map(m => [m[2], m[3], m[4]]);
ok(todayStages.length === 5 && JSON.stringify(V.STAGES.map(s => [s.name, s.label, s.hex])) === JSON.stringify(todayStages), 'c the five stages: today\'s names, labels and colours');
P = person(50, 'F', 1.0);
let page = V.pageHtml(P.cfg);
ok(M.KNOBS.PROFILES.every(p => page.includes('data-r="' + p.r + '"') && text(page).includes(p.n) && text(page).includes(p.d)), 'c the four presets: today\'s names, paces and words');
// the top picture (Quim, 2026-12-03): a named image, both copies in the plugin and light enough for a phone
ok(/<div class="htv2-hero-img" role="img" aria-label="[^"]{20,}"><\/div>/.test(page), 'd the top picture is named for screen readers');
['healthspan-fork-2026-12.jpg', 'healthspan-fork-2026-12-phone.jpg'].forEach(f => {
  const file = path.join(__dirname, '../../assets/images', f);
  ok(css.includes('url(../images/' + f + ')') && fs.existsSync(file) && fs.statSync(file).size < 250000, 'd ' + f + ' is in the stylesheet, in the plugin and under 250 KB');
});
// review warnings W3 and W4: the group switch shows its state; tile labels and the lanes box are different classes
ok(!/ht-group-btn|\.htv2-group\{/.test(css), 'g plan 45: no group switch on the new design, so no style for it');
ok(/\.ht-row \.ht-sex-note\{[^}]*order:1/.test(css), 'g the sex note sits under the row, after its Remove button');
ok(/<span class="htv2-tile-l">Age<\/span>/.test(page) && !/class="htv2-tl">/.test(page.replace('<div class="htv2-tl"><div class="htv2-axis"', '')), 'd tile labels have their own class, not the lanes box\'s');
// plan 54: dividend and fsLabel have one home, the model's, which the view uses; off its science switch they are today's
const pick = re => (modelSrc.match(re) || [''])[0];
const todayDividend = (r, f) => M.KNOBS.fsMax * f * (0.4 + 0.6 * Math.max(0, Math.min(1, (1.6 - r) / 0.9)));
const todayLabel = v => (v === 0 ? 'off' : v <= 25 ? 'cautious' : v <= 55 ? 'likely' : v <= 85 ? 'bold' : 'wild');
ok(V.dividend === M.dividend && [0.6, 0.85, 1, 1.25, 1.6].every(r => [0, 0.3, 0.6, 1].every(f => todayDividend(r, f) === V.dividend(r, f))), 'c dividend() is the model\'s, today\'s formula (JS:110)');
ok(V.fsLabel === M.fsLabel && [0, 1, 25, 26, 55, 56, 85, 86, 100].every(v => todayLabel(v) === V.fsLabel(v)), 'c fsLabel() is the model\'s, today\'s words (JS:266)');
const noteSrc = pick(/\$\('#ht-rate-note'\)\.textContent = [^\n]*;/).replace("$('#ht-rate-note').textContent = ", 'this.n = ');
[0.7, 0.99, 1.0, 1.01, 1.3].forEach(r => { P.S.you.rate = r; const box = { K: M.KNOBS, dr: r - P.S.you.rate0 }; vm.runInNewContext(noteSrc, box); ok(noteSrc && box.n === V.rateNote(), 'c the pace note at ' + r + ' equals today\'s (JS:576)'); });
P.S.you.rate = P.S.you.rate0;
// ledger row 18, the mock-up's choice 7: a lane named by its relationship does not repeat the word
{
  const P2 = person(58, 'F', 1.10);
  const g = { id: 'g1', name: 'Grandchild', rel: 'grandchild', born: NOW_Y - 3, sex: '', rate: 'same' };
  const lane = V.laneHtml(g, NOW_Y, NOW_Y + 90, V.figures());
  const nameBlock = (lane.match(/<div class="htv2-ln-name">[\s\S]*?<\/div>/) || [''])[0];
  // plan 45: a lane is the name alone; the relationship rule moved to the person's box (test-call-1206.js V9)
  ok(nameBlock === '<div class="htv2-ln-name"><b title="Grandchild">Grandchild</b></div>', 'j a lane named "Grandchild" says the name alone');
  const a = Object.assign({}, g, { name: 'Ava' });
  ok((V.laneHtml(a, NOW_Y, NOW_Y + 90).match(/<div class="htv2-ln-name">[\s\S]*?<\/div>/) || [''])[0] === '<div class="htv2-ln-name"><b title="Ava">Ava</b></div>', 'j a lane with its own name says the name alone, whole in its title');
}
// plan 37 changed the model file behind model 3; model 2's answers stay the base file's, pinned by its digests
ok(/"md5": "79828cf2d87f35ed4f9b9740414a0139"/.test(read('tests/healthspan-timeline-model3/fixtures/model2-79828cf2.json')), 'c model 2 is pinned to the base file (79828cf2…) by tests/healthspan-timeline-model3 (b)');

/* ---------- d. order, bands, boxes, icons ---------- */
const at = s => page.indexOf(s);
ok(at('class="ht-top"') > -1 && at('class="ht-top"') < at('htv2-hero') && at('htv2-hero') < at('id="htv2-current"') && at('id="htv2-current"') < at('id="htv2-shift"')
  && at('id="htv2-shift"') < at('id="htv2-loved"') && at('id="htv2-loved"') < at('id="htv2-disc"'), 'd sections in the mock-up\'s order: header, hero, current path, shifting, loved ones, disclaimer');
ok(at('id="htv2-current"') < at('class="htv2-side"') && at('class="htv2-side"') < at('id="htv2-shift"'), 'd the side panel comes right after "Probable path" (its place on a phone)');
ok(/<h2[^>]*>.*Probable path<\/h2>/.test(page) && /<h2[^>]*>.*Potential<\/h2>/.test(page) && /<h2[^>]*>.*Time with loved ones<\/h2>/.test(page), 'd the headings from Matthew\'s 12-05 call (plan 40; the mock-up\'s were "Your current path", "How shifting your path affects you", "Time with the people you love")');
ok(/id="htv2-shift" class="[^"]*htv2-band-shift/.test(page) && /id="htv2-loved" class="[^"]*htv2-band-loved/.test(page) && /id="htv2-disc" class="[^"]*htv2-band-off/.test(page), 'd band classes on the three bands');
const tok = name => { const m = css.match(new RegExp('--' + name + ':\\s*(#[0-9a-fA-F]{6})')); return m ? m[1].toLowerCase() : null; };
ok(tok('v2-band-shift') === '#e9f4f1' && tok('v2-band-loved') === '#fbeeee' && tok('v2-off') === '#f9f7f4', 'd band colours: faint teal-green #e9f4f1, faint pink #fbeeee, off-white #f9f7f4');
ok(/\.htv2-band-shift\{[^}]*var\(--v2-band-shift\)/.test(css) && /\.htv2-band-loved\{[^}]*var\(--v2-band-loved\)/.test(css), 'd the bands use their tokens');
ok(tok('v2-g') === '#3fae4a' && tok('v2-y') === '#e0b128' && tok('v2-o') === '#e5761f' && tok('v2-r') === '#c93437' && tok('v2-x') === '#b4bcb9', 'd the five stage colours unchanged (F8)');
const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ sel: m[1].trim(), body: m[2] }));
ok(rules.length > 20 && rules.every(r => /^(from|to|\d+%)$/.test(r.sel) || r.sel.split(',').every(x => /\.hdlv2-ht--v2/.test(x))), 'd every selector is scoped under .hdlv2-ht--v2');
ok(!rules.some(r => /htv2-(sec|band|hero|tiles|tile|stack|dep)\b/.test(r.sel) && /(^|;)\s*border(-top|-bottom|-left|-right)?\s*:/.test(r.body)), 'd no outlined boxes: sections, bands, tiles and stacks carry no border');
const icons = page.match(/<svg class="htv2-ico"[^>]*>[\s\S]*?<\/svg>/g) || [];
ok(icons.length >= 4 && icons.every(s => /fill="none"/.test(s) && /stroke="currentColor"/.test(s) && !/<rect/.test(s)), 'd section icons are line drawings (fill none, stroke), no filled tile (' + icons.length + ')');
ok(!/ht-ico|HT_ICONS|iconHtml\(/.test(viewSrc), 'd today\'s filled duotone icons are not used');
ok(/--v2-display:\s*"Cormorant Garamond"/.test(css) && /--v2-body:\s*"Inter"/.test(css) && /\.htv2-tv\{[^}]*var\(--v2-body\)/.test(css), 'd fonts: Cormorant Garamond headings, Inter body and figures (choice 5)');

/* ---------- e. forbidden ---------- */
const files = viewSrc + '\n' + css;
const outputs = [page, V.pageHtml(person(50, 'F', 1.0, { mode: 'preview' }).cfg)].join('\n');
[/your why/i, /upsell/i, /\balert\(/, /\bconfirm\(/, /\bprompt\(/, /module\.exports/, /screenshot/i, /tuned so/i, /sample figures/i, /typical buyer/i, /whoB|whoA/, /mock-up/i]
  .forEach(re => ok(!re.test(files) && !re.test(outputs), 'e no ' + re + ' in the view, the stylesheet or the page'));
// plan 39 (Quim, 2026-12-04): the method notes and the closing card (which names Matthew) are built, each only when the
// server sends `notes` / `close`; a page without them still carries neither
[/method notes/i, /D'haemer/].forEach(re => ok(!re.test(outputs), 'e no ' + re + ' in a page without the plan 39 switch'));
ok(!rules.some(r => /border-left\s*:\s*[2-9]/.test(r.body) || (/::?before/.test(r.sel) && /background/.test(r.body) && /width:\s*[2-6]px/.test(r.body))), 'e no accent rail (no thick left border, no thin coloured bar before an item)');
ok(!/@keyframes\s+\w*spin|border-top-color[^;]*;[^}]*animation/i.test(css), 'e no spinner');

/* ---------- f. contrast from the tokens ---------- */
const lum = hex => { const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const bands = ['v2-white', 'v2-off', 'v2-band-shift', 'v2-band-loved'];
ok(bands.every(b => tok(b)), 'f band tokens present: ' + bands.join(', '));
[['v2-ink', 4.5], ['v2-muted', 4.5], ['v2-navy', 4.5]].forEach(([t, min]) => bands.forEach(b => ok(tok(t) && tok(b) && ratio(tok(t), tok(b)) >= min, `f text ${t} on ${b} ≥ ${min}:1 (${tok(t) && tok(b) ? ratio(tok(t), tok(b)).toFixed(2) : '?'})`)));
[['v2-focus', 3], ['v2-ctl', 3], ['v2-accent', 3]].forEach(([t, min]) => bands.forEach(b => ok(tok(t) && ratio(tok(t), tok(b)) >= min, `f ${t} on ${b} ≥ ${min}:1 (${tok(t) ? ratio(tok(t), tok(b)).toFixed(2) : '?'})`)));
ok(tok('v2-btn') && ratio('#ffffff', tok('v2-btn')) >= 4.5, 'f white on the button colour ≥ 4.5:1 (' + (tok('v2-btn') ? ratio('#ffffff', tok('v2-btn')).toFixed(2) : '?') + ')');
ok(tok('v2-btn') === '#a84d24', 'f the button colour is the sales site\'s accent-dark token #a84d24');
['v2-g', 'v2-y', 'v2-o', 'v2-x'].forEach(s => ok(ratio(tok('v2-on-light'), tok(s)) >= 4.5, `f bar label ink on ${s} ≥ 4.5:1 (${ratio(tok('v2-on-light'), tok(s)).toFixed(2)})`));
ok(ratio(tok('v2-on-red'), tok('v2-r')) >= 4.5, 'f bar label on red ≥ 4.5:1 (' + ratio(tok('v2-on-red'), tok('v2-r')).toFixed(2) + ')');
ok(/:focus-visible\{[^}]*outline:[^;]*var\(--v2-focus\)[^}]*outline-offset:\s*[2-9]px/.test(css), 'f a focus ring in the focus token, set off the control so it sits on the band');
ok(/\.htv2-seg-r \.htv2-seg-l\{[^}]*color:\s*var\(--v2-on-red\)/.test(css) && /\.htv2-seg-l\{[^}]*color:\s*var\(--v2-on-light\)/.test(css), 'f bar labels: dark ink, white on red only');

/* ---------- g. never hidden ---------- */
const media = [...css.matchAll(/@media[^{]*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)].map(m => m[1]);
ok(media.length >= 1, 'g the stylesheet has its breakpoint');
const hides = body => /display\s*:\s*none|visibility\s*:\s*hidden|clip-path|font-size\s*:\s*0|opacity\s*:\s*0(?![.\d])/.test(body);
ok(!rules.some(r => /htv2-edit|ht-x\b|htv2-reset|htv2-rows|htv2-editor|ht-row/.test(r.sel) && hides(r.body)), 'g no rule hides "Edit people", "Remove", the rows or "Back to my current path"');
ok(media.every(m => ![...m.matchAll(/([^{}]+)\{([^{}]*)\}/g)].some(r => hides(r[2]) && /edit|remove|ht-x|reset|link|htv2-side|preset/.test(r[1]))), 'g no breakpoint hides a control or the side panel');
ok(!media.some(m => /position\s*:\s*fixed/.test(m)), 'g the side panel never becomes a fixed overlay on a phone');
ok(/htv2-edit/.test(page) && /aria-expanded="false"/.test(page) && /aria-controls="htv2-editor"/.test(page), 'g "Edit people" is a named button that says if the editor is open');
const ed = P.S && V.editorHtml ? V.editorHtml() : '';
ok(/class="ht-x"[^>]*aria-label="Remove /.test(ed) && (ed.match(/class="ht-x"/g) || []).length === P.S.people.length, 'g each row has a named Remove button');
ok(V.applyEdit(P.S.people[0], 0, '  Jo  ') && P.S.people[0].name === 'Jo' && P.S.people[0].sample === undefined, 'g a name edit applies to the person and drops the sample mark');
ok(!V.applyEdit(P.S.people[0], 2, '1700') && V.applyEdit(P.S.people[0], 2, '1990') && P.S.people[0].born === 1990, 'g a year born outside 1851–2199 is refused, as today');
ok(V.applyEdit(P.S.people[0], 1, 'friend') && P.S.people[0].rel === 'friend' && !V.applyEdit(P.S.people[0], 1, 'boss') && P.S.people[0].rel === 'friend', 'g a relationship outside the list is refused');

/* ---------- h. storage ---------- */
P = person(50, 'F', 1.0);
// the shape today's save() writes in full mode (JS:748-749)
const todayFull = { zoom: 40, tab: 'people', people: [{ id: 'p9', name: 'Ana', rel: 'parent', born: 1950, sex: 'F', rate: 'same' }, { id: 'x', name: 'Bad', rel: 'friend', born: 1700, sex: 'M', rate: 1 }], rate: 0.85, fs: 30, group: true };
V.restoreInto(JSON.parse(JSON.stringify(todayFull)));
ok(P.S.people.length === 1 && P.S.people[0].name === 'Ana' && P.S.you.rate === 1.0 && P.S.fs === 30 && P.S.group === true && P.S.zoom === 40 && P.S.tab === 'people', 'h today\'s saved state loads: people (cleaned), science, grouping, zoom and tab; the kept pace (0.85) is not put back, the page opens on the reader\'s own 1.0 (plan 46)');
ok(JSON.stringify(Object.keys(V.keepOf())) === JSON.stringify(['zoom', 'tab', 'people', 'rate', 'fs', 'group']) && V.keepOf().zoom === 40 && V.keepOf().tab === 'people', 'h the view saves today\'s shape, zoom and tab passed through');
P = person(50, 'F', 1.0, { cfg: { show_science: false } });
V.restoreInto({ rate: 0.9, fs: 50 });
ok(P.S.fs === 0 && P.S.you.rate === 1.0, 'h science is not restored when its slider is off (as today); nor is the kept pace (plan 46)');
P = person(50, 'F', 1.0, { mode: 'preview' });
V.use(P.S, P.cfg, { fixedYou: false });
V.restoreInto({ zoom: 0, tab: 'you', you: { name: 'Sam', born: 1970, sex: 'M', rate0: 1.2 } });
ok(P.S.you.name === 'Sam' && P.S.you.born === 1970 && P.S.you.sex === 'M' && P.S.you.rate0 === 1.2 && P.S.you.rate === 1.2 && P.S.you.bio === Math.round(1.2 * (NOW_Y - 1970) * 10) / 10, 'h preview: today\'s saved "you" loads with the derived biological age');
ok(JSON.stringify(V.keepOf()) === JSON.stringify({ zoom: 0, tab: 'you', you: { name: 'Sam', born: 1970, sex: 'M', rate0: 1.2 } }), 'h preview saves today\'s shape');
V.use(P.S, P.cfg, { fixedYou: true });
ok(JSON.stringify(V.keepOf()) === JSON.stringify({ zoom: 0, tab: 'you' }), 'h a page with its own numbers keeps no "you" (as today)');

/* ---------- i. fixed reference ---------- */
let sc = V.barScale(20, 20);
ok(sc.ref === 50 && sc.cur === 50, 'i on load both bars sit at half the track: room for a path twice as long');
sc = V.barScale(30, 20);
ok(sc.ref === 50 && sc.cur === 75, 'i a longer chosen path that fits: today\'s bar keeps its width, the chosen bar grows');
sc = V.barScale(12, 20);
ok(sc.ref === 50 && sc.cur === 30, 'i a shorter chosen path: today\'s bar keeps its width');
sc = V.barScale(50, 20);
ok(sc.cur === 100 && sc.ref === 40, 'i a chosen path that would not fit: both rescale, the chosen bar fills the track');
P = person(50, 'F', 1.0, { rate: 0.70, fs: 0 });
let F0 = V.figures(), w0 = V.barScale(sum(F0.cur), sum(F0.ref));
ok(sum(F0.cur) / sum(F0.ref) < 2 && w0.ref === 50, 'i pace 0.70, science off (50 F 1.00): today\'s bar keeps its width (' + (sum(F0.cur) / sum(F0.ref)).toFixed(2) + '× longer)');
ok(new RegExp('htv2-bar-ref" style="width:50(\\.0+)?%').test(V.pageHtml(P.cfg)), 'i the page draws today\'s bar at that width');
P = person(50, 'F', 1.0, { rate: 0.70, fs: 100 });
F0 = V.figures(); w0 = V.barScale(sum(F0.cur), sum(F0.ref));
ok(sum(F0.cur) / sum(F0.ref) > 2 && w0.cur === 100 && w0.ref < 50, 'i pace 0.70, science wild: the chosen bar would not fit, both rescale (' + (sum(F0.cur) / sum(F0.ref)).toFixed(2) + '×)');

/* ---------- j. ticks and decade numbers ---------- */
P = person(58, 'F', 1.1);
page = V.pageHtml(P.cfg);
const lanes = page.split('class="htv2-lane').slice(1);
ok(lanes.length === 1 + P.S.people.length, 'j one lane for you and one for each loved one (' + lanes.length + ')');
ok(lanes.every(l => /<div class="htv2-lbar"[^>]*>[\s\S]*?<i class="htv2-yl" style="left:[\d.]+%;width:[\d.]+%;--n:\d+"><\/i>[\s\S]*?<\/div>/.test(l) && !/htv2-ticks/.test(l)), 'j year lines inside every lane bar, no tick row under it (plan 40, test-call-1205 B1)');
const you = P.S.you, lh = V.laneHtml(you, NOW_Y, NOW_Y + 40);
const decs = (lh.match(/class="htv2-dec" style="left:[\d.]+%">(\d+)</g) || []).map(s => +s.match(/>(\d+)</)[1]);
const lc = V.laneStages(you, NOW_Y, NOW_Y + 40, false), lr = V.laneStages(you, NOW_Y, NOW_Y + 40, true), alive = v => v >= 1 && v <= 5;
const wantDecs = []; for (let yr = NOW_Y; yr < NOW_Y + 40; yr++) if ((yr - you.born) % 10 === 0 && yr - you.born > 0 && (alive(lc[yr - NOW_Y]) || alive(lr[yr - NOW_Y]))) wantDecs.push(yr - you.born);
ok(decs.length > 0 && JSON.stringify(decs) === JSON.stringify(wantDecs), 'j decade numbers are the person\'s ages at each decade while alive on either path: ' + decs.join(', '));
ok(lanes.slice(1).every(l => /class="htv2-dec"/.test(l)), 'j loved ones\' lanes carry their own decade numbers');
ok(/role="img" aria-label="[^"]*Free and capable \d+ years/.test(lh), 'j each lane says its stages in words, not by colour alone');
ok(/class="htv2-legend"/.test(page) && V.STAGES.every(s => page.includes(s.name + ' · ' + s.label)), 'j a legend with every stage\'s name beside the bars');

/* ---------- k. disclaimer ---------- */
const disc = (page.match(/<details class="htv2-disc">[\s\S]*?<\/details>/) || [''])[0];
ok(/<summary>How this is calculated, and what it cannot tell you<\/summary>/.test(disc), 'k a <details> with its summary named');
ok(/These are estimates, not predictions\./.test(disc) && /It was built from published statistics/.test(disc) && /It is not medical advice\./.test(disc) && /never change or stop a medication without their advice/.test(disc), 'k the three paragraphs drafted from Matthew\'s message');
const todayDisc = (modelSrc.match(/\$\('#ht-disc'\)\.textContent = '((?:[^'\\]|\\.)*)'/) || [])[1];
const want = todayDisc && todayDisc.replace(/\\'/g, "'").replace('Stage boundaries use UK life and healthy-life expectancy (Office for National Statistics, 2021–23); the', M.discSources());
ok(want && text(disc).includes(text(want.replace(/'/g, '&#39;'))), 'k today\'s note, with the model\'s sources sentence, kept beneath');

/* ---------- l. preview, lock, links, pack ---------- */
P = person(58, 'F', 1.1, { mode: 'preview' });
page = V.pageHtml(P.cfg);
const others = (page.match(/<div class="htv2-others[^"]*"[^>]*>/) || [''])[0];
ok(/htv2-veil/.test(others) && /aria-hidden="true"/.test(others) && / inert/.test(others), 'l preview: the loved ones are veiled, hidden from screen readers and inert');
ok(!page.includes(M.lockHtml(OFFER)) && !/class="htv2-lock"/.test(page) && (page.match(/class="htv2-pop"/g) || []).length === 1, 'l preview: today\'s lock box is gone, one pop-up in its place (plan 40 A8; its words: test-call-1205.js P)');
ok(!/htv2-edit/.test(page), 'l preview: no "Edit people" (nothing to edit until bought)');
ok(!page.includes('id="htv2-y-rate0"') && !page.includes('id="htv2-y-born"') && page.includes('<p class="htv2-who"><b>Kim</b> · Female · Born '), 'l preview with the reader\'s own numbers: name, sex, year and pace as text, no boxes (plan 54, E1; the boxes: E1 below)');
P = person(58, 'F', 1.1, { mode: 'preview', cfg: { wait_line: 'Your report is being written.' } });
ok(V.pageHtml(P.cfg).includes(M.waitHtml('Your report is being written.')), 'l preview: the buyer\'s waiting line');
P = person(58, 'F', 1.1);
V.use(P.S, P.cfg, { links: true, family: true });
P.S.links = [{ id: 4, label: 'Mum', relationship: 'parent', born_guess: 1950, sex_guess: 'F', status: 'accepted', shared: { rate: 1.08, age: 76, sex: 'F' } }];
P.S.pack = { status: 'active', seats_total: 5, seats_used: 2 };
const edl = V.editorHtml();
ok(P.S.people.every(p => edl.includes(M.inviteLineHtml(p.name, P.S.pack, ''))), 'l links on: an invite line under each person');
ok(P.S.links.every(l => edl.includes(M.linkedRowHtml(l))), 'l links on: the linked people, read-only (plan 53: each in its own block)');
ok(edl.includes(M.packLine(P.S.pack)), 'l pack on: "Family pack · 5 seats · 3 left"');
page = V.pageHtml(P.cfg);
ok(page.includes('data-lane="L4"') && !page.includes('ht-group') && !page.includes('Group by relationship'), 'l a shared link draws its own lane; the family pack shows no group switch (plan 45)');
V.use(P.S, P.cfg, { links: false, family: false });
ok(!/Invite /.test(V.editorHtml()) && !/Family pack/.test(V.editorHtml()), 'l links and pack off: no invite line, no pack line');
// Plan 53 (W1): no report page → the invite goes, the shared people and the way to remove them stay
ok(typeof M.canInvite === 'function' && M.canInvite({ url: 'https://x', invite: true }) && M.canInvite(true) && M.canInvite({ url: 'https://x' })
  && !M.canInvite({ url: 'https://x', invite: false }) && !M.canInvite(null), 'l canInvite: true unless the page says invite false (a page cached before plan 53 has no key)');
V.use(P.S, P.cfg, { links: { url: 'https://stby.test/wp-json/hdl-v2/v1/timeline/links', nonce: 'n', invite: false }, family: false });
const edn = V.editorHtml();
ok(!/Invite /.test(edn) && !/htv2-invite/.test(edn), 'l no report page: no invite line under anyone');
ok(P.S.links.every(l => edn.includes(M.linkedRowHtml(l))) && /data-act="remove"[^>]*data-id="4"/.test(edn), 'l no report page: the shared person\'s row and its remove control (plan 53: the row\'s ×) still show');

/* ---------- plan 54, E1: a sample person in the open page's address is text, never boxes ---------- */
{
  const FIELDS = ['htv2-y-name', 'htv2-y-born', 'htv2-y-sex', 'htv2-y-rate0'];
  const Pf = person(50, 'F', 1.07, { mode: 'preview' });
  Object.assign(Pf.S.you, { name: 'Sam', born: NOW_Y - 50 });
  V.use(Pf.S, Pf.cfg, { fixedYou: true });
  const withP = V.pageHtml(Pf.cfg);
  ok(FIELDS.every(id => !withP.includes('id="' + id + '"')) && !/<input id="htv2-y-|<select id="htv2-y-/.test(withP), 'E1 a person in the address: no box for name, year, sex or pace');
  ok(withP.includes('<p class="htv2-who"><b>Sam</b> · Female · Born ' + (NOW_Y - 50) + ' · Pace of ageing 1.07×</p>'), 'E1 a person in the address: the name, sex, year and pace as text, the way the full view names the buyer');
  V.use(Pf.S, Pf.cfg, { fixedYou: false });
  const without = V.pageHtml(Pf.cfg);
  ok(FIELDS.every(id => without.includes('id="' + id + '"')) && !without.includes('<p class="htv2-who">'), 'E1 no person in the address: the four boxes as today');
}

if (fails.length) console.log('\nfirst failures:\n  ' + fails.slice(0, 12).join('\n  '));
finish();
