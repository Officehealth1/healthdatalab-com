#!/usr/bin/env node
/**
 * Plan 37, PR 2 (T6 a to d, the view half): "Invest a little now, or a lot later". The REAL model, the REAL
 * section file (assets/js/hdlv2-healthspan-timeline-invest.js) and the REAL new view in one vm (grid.js's clock).
 *
 *   a  switch: the section file loaded (the server enqueues it only with hdlv2_ff_ht_invest on, test-invest-page.php)
 *      puts the section after "Time with loved ones", before the disclaimer; without the file, nothing
 *   b  one currency: no £, € or "pounds" in the section but the one rate sentence the plan asks for; every
 *      amount carries $; each dollar figure is its UK price times the one dated rate
 *   c  checked figures only: every number in the section comes from the file's one data list; each entry that
 *      carries a number names its source, year, the page it was checked on and the date; the kept figures are
 *      there, the dropped ones never; the results and bar lengths follow from the list's own numbers
 *   d  compact: by default only the key, the three bar pairs, the button rows and one closing line show; every
 *      note sits behind a button that opens it in the page (aria-expanded, Escape closes, one at a time), no
 *      title=, nothing on hover; colours: scoped, no accent rail, text 4.5:1, the two groups not told apart by
 *      colour alone
 *
 * Run:  node tests/healthspan-timeline-invest/test-invest-view.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { load } = require('../healthspan-timeline-model3/grid');

let PASS = 0, FAIL = 0;
function ok(cond, label) { if (cond) PASS++; else FAIL++; console.log((cond ? 'PASS  ' : 'FAIL  ') + label); }
function finish() { console.log('\nSCENARIO: ' + (FAIL ? 'FAIL' : 'PASS') + ' (' + PASS + '/' + (PASS + FAIL) + ')'); process.exit(FAIL ? 1 : 0); }

const plugin = path.join(__dirname, '..', '..');
const read = (rel) => { try { return fs.readFileSync(path.join(plugin, rel), 'utf8'); } catch (e) { return ''; } };
const modelSrc = read('assets/js/hdlv2-healthspan-timeline.js');
const viewSrc = read('assets/js/hdlv2-healthspan-timeline-v2-view.js');
const investSrc = read('assets/js/hdlv2-healthspan-timeline-invest.js');
const css = read('assets/css/hdlv2-healthspan-timeline-invest.css');
const pageCss = read('assets/css/hdlv2-healthspan-timeline-v2.css');
ok(investSrc !== '' && css !== '', 'the section\'s script and stylesheet exist');
if (!investSrc || !css) finish();

const ctx = load(modelSrc, investSrc + '\n;\n' + viewSrc), ctx0 = load(modelSrc, viewSrc);
const M = ctx.HDLV2HealthspanTimeline, V = ctx.HDLV2HealthspanTimelineV2, I = ctx.HDLV2HealthspanTimelineInvest;
ok(!!I && typeof I.html === 'function' && typeof I.bind === 'function' && !!I.DATA, 'the section file exports its data list, html() and bind()');
if (!I || !I.DATA) finish();

const NOW_Y = M.NOW_Y;
const text = (h) => h.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
function page(c, o) {
  o = o || {};
  const cfg = { mode: o.mode || 'full', model: o.model || 3, show_science: true, title: 'Healthspan Timeline', offer: { line: 'Your loved ones unlock with the full report.' }, partner_line: 'Powered by HealthDataLab', store: 'hs-state-7',
    you: { name: 'Kim', born: NOW_Y - 58, sex: 'F', bio: 63.8, rate0: 1.10, life_scores: [] } };
  const S = c.HDLV2HealthspanTimeline.reset(cfg);
  c.HDLV2HealthspanTimelineV2.use(S, cfg);
  return c.HDLV2HealthspanTimelineV2.pageHtml(cfg);
}
const sectionOf = (h) => { const a = h.indexOf('<section id="htv2-invest"'); return a < 0 ? '' : h.slice(a, h.indexOf('</section>', a) + 10); };

/* ---------- a. where it sits, and only with the file ---------- */
const P = page(ctx), sec = sectionOf(P), T = text(sec);
const at = (s) => P.indexOf(s);
ok(sec !== '' && at('id="htv2-loved"') < at('id="htv2-invest"') && at('id="htv2-invest"') < at('id="htv2-disc"'), 'a the section sits after "Time with loved ones" and before the disclaimer');
const between = P.slice(P.lastIndexOf('<section', at('id="htv2-loved"')), at('<section id="htv2-invest"'));
ok(/<\/section>\s*$/.test(between) && (between.match(/<section/g) || []).length === (between.match(/<\/section>/g) || []).length, 'a it is its own section: the loved ones\' section has closed before it starts');
ok(/<section id="htv2-invest" class="htv2-sec htv2-band-invest" aria-labelledby="htv2-invest-h">/.test(sec) && /<h2 id="htv2-invest-h">[\s\S]*Invest a little now, or a lot later<\/h2>/.test(sec), 'a a named section with its heading: "Invest a little now, or a lot later"');
ok(['model 2', 'preview'].every((k) => sectionOf(page(ctx, k === 'preview' ? { mode: 'preview' } : { model: 2 })) === sec), 'a the same section on model 2 and on the open preview (its own switch, not the model\'s)');
const P0 = page(ctx0);
ok(!/htv2-inv|Invest a little now|Paying later|1\.3026/.test(P0), 'a without the section file (switch off): no markup, no words, no figures of the section');

/* ---------- b. one currency ---------- */
const RATE = 'UK prices, converted at £1 = $1.3026 on 2 December 2026.';
ok(T.includes(RATE) && I.DATA.rate.text === RATE, 'b the rate sentence, word for word: "' + RATE + '"');
const noRate = T.split(RATE).join(' ');
ok(!/[£€]|\bpounds?\b|\beuros?\b|\bGBP\b|\bEUR\b|\bsterling\b/i.test(noRate), 'b no £, € or "pounds" in the section outside the rate sentence');
const MONEY = ['6,065', '10,029', '7,569', '12,811', '2,610', '10,420', '130,300'];
ok(MONEY.every((m) => T.includes('$' + m) && T.split(m).length - 1 === T.split('$' + m).length - 1), 'b every amount carries $ (' + MONEY.join(', ') + ')');
ok(T.includes('$14 for every $1 '), 'b the return reads "$14 for every $1" (a ratio, one currency)');
const rate = +RATE.match(/\$(\d+\.\d+)/)[1];
const near = (x, step) => Math.round(x / step) * step;
const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
ok(fmt(near(2000 * rate, 10)) === '2,610' && fmt(near(8000 * rate, 10)) === '10,420' && fmt(near(100000 * rate, 100)) === '130,300', 'b each dollar price is its UK price × ' + rate + ' (£2,000 → $2,610, £8,000 → $10,420, £100,000 → $130,300)');

/* ---------- c. checked figures only ---------- */
const D = I.DATA;
const entries = [].concat(D.bars, D.later, D.early, [D.rate, D.close]);
const words = (e) => [e.title, e.info, e.text].filter(Boolean).join(' ');
const hasNum = (e) => /\d/.test(words(e)) || Array.isArray(e.vals);
const https = (u) => typeof u === 'string' && /^https:\/\/[^\s]+$/.test(u);
const bad = entries.filter(hasNum).filter((e) => !(typeof e.source === 'string' && e.source.trim() && Number.isInteger(e.year) && e.year >= 1990 && e.year <= 2030
  && [].concat(e.page || []).length > 0 && [].concat(e.page).every(https) && e.checked === '2026-12-04'));
ok(entries.filter(hasNum).length === 8 && !bad.length, 'c every entry with a figure names its source, year, page(s) checked and the date read, 2026-12-04 (' + entries.filter(hasNum).length + ' entries' + (bad.length ? '; missing: ' + bad.map(words).join(' | ').slice(0, 200) : '') + ')');
const shown = (b, v) => (b.unit === '$' ? '$' + fmt(v) : b.unit === 'x' ? v.toFixed(2) + '×' : v.toFixed(1));
const deltaOf = (b) => { const [x, y] = b.vals; return b.unit === '$' ? Math.round(100 * (y - x) / y) + '% less' : b.unit === 'x' ? Math.round(100 * (y / x - 1)) + '% higher' : '+' + (x - y).toFixed(1) + ' years'; };
const allowed = new Set();
const nums = (s) => (s.match(/\d+(?:,\d{3})*(?:\.\d+)?/g) || []); // "49, and" reads 49, not "49,"
entries.forEach((e) => nums(words(e)).forEach((n) => allowed.add(n)));
D.bars.forEach((b) => { b.vals.forEach((v) => nums(shown(b, v)).forEach((n) => allowed.add(n))); nums(deltaOf(b)).forEach((n) => allowed.add(n)); });
const stray = nums(T).filter((n) => !allowed.has(n));
ok(nums(T).length > 30 && !stray.length, 'c every number in the section comes from the data list (' + nums(T).length + ' numbers' + (stray.length ? '; not in the list: ' + stray.join(', ') : '') + ')');
const KEPT = ['6,065', '10,029', '7,569', '12,811', '19,571', '49', '22', '111,562', '34', '34.4', '23.7', '31.1', '23.5', '127,108', '60', '11', '1.00', '1.43', '64', '2,610', '10,420', '65', '130,300', '2.5', '2', '14', '2017', '1.3026'];
const tokens = new Set(nums(T));
ok(KEPT.every((k) => tokens.has(k)), 'c the kept figures are on the page: ' + KEPT.filter((k) => !tokens.has(k)).join(', '));
const DROPPED = ['31', '22,600', '1,500', '67,600', '52', '2,000', '8,000', '4,000', '100,000'];
ok(DROPPED.every((k) => !tokens.has(k)) && !/Lottie|Help at home|Live-in carer|heart disease|in the UK\. One in seven/.test(T), 'c the dropped figures are not: no Lottie price, no "52 studies", no unconverted UK price, no "heart disease"');
ok(T.includes('across 34 studies') && T.includes('cardiovascular disease') && T.includes('65-year-olds in England') && T.includes('$10,420 or more'), 'c the words the sources asked for: "across 34 studies", "cardiovascular disease", "in England", "or more"');
ok(D.bars.length === 3 && D.bars.every((b) => T.includes(deltaOf(b))) && ['41% less', '+7.6 years', '43% higher'].every((d) => T.includes(d)), 'c each result follows from its bars (plan 40: men\'s figures on the first two): 41% less, +7.6 years, 43% higher');
const widthsOk = D.bars.every((b) => {
  const col = sec.split('class="htv2-inv-col"')[D.bars.indexOf(b) + 1] || '', w = [...col.matchAll(/width:([\d.]+)%/g)].map((m) => +m[1]), mx = Math.max(...b.vals);
  return w.length === 2 && b.vals.every((v, i) => Math.abs(w[i] - 100 * v / mx) < 0.06);
});
ok(widthsOk, 'c each bar\'s length is its figure over the larger of its pair');
ok(D.bars.map((b) => b.vals.map((v) => shown(b, v)).join(' / ')).join(' · ') === '$7,569 / $12,811 · 31.1 / 23.5 · 1.00× / 1.43×', 'c the three bar pairs, as drawn (plan 40: men\'s figures on the first two): $7,569 / $12,811 · 31.1 / 23.5 · 1.00× / 1.43×');

/* ---------- d. compact, in-page notes ---------- */
const visible = text(sec.replace(/<(p|div)\b[^>]*\shidden[^>]*>[\s\S]*?<\/\1>/g, ' '));
['Invest a little now, or a lot later', 'Looked after their health in midlife', 'Did not', 'Healthcare costs a year, after 65', 'Years free of major disease, from 50', 'Risk of moving into a nursing home',
  '$7,569', '$12,811', '31.1', '23.5', '1.00×', '1.43×', '41% less', '+7.6 years', '43% higher', 'Paying later can mean', 'Stairlift', 'Care home', 'Investing early asks for', 'Time', 'Effort', 'across 34 studies']
  .forEach((s) => ok(visible.includes(s), 'd shown by default: "' + s + '"'));
const notes = entries.filter((e) => e.info || (e.label && e.text));
ok(notes.length === 7 && notes.every((e) => !visible.includes(e.info || e.text)) && !visible.includes(RATE), 'd every note is hidden by default: the three study notes, the four button notes and the rate (' + notes.length + ')');
const btns = [...sec.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map((m) => ({ attrs: m[1], label: text(m[2]), id: (m[1].match(/aria-controls="([^"]+)"/) || [])[1] }));
const noteIds = [...sec.matchAll(/<p class="htv2-inv-note" id="([^"]+)" hidden>/g)].map((m) => m[1]);
ok(btns.length === 7 && noteIds.length === 7 && btns.every((b) => /type="button"/.test(b.attrs) && /aria-expanded="false"/.test(b.attrs) && noteIds.includes(b.id)) && new Set(btns.map((b) => b.id)).size === 7,
  'd seven buttons, each type="button", aria-expanded="false" and aria-controls naming its own hidden note');
ok(btns.every((b) => (b.label && b.label !== 'i') || /aria-label="About this figure: [^"]+"/.test(b.attrs)), 'd every button has a name (the study buttons: "About this figure: <title>")');
ok(!/\stitle=|onmouse|class="tip"/.test(sec) && !/:hover[^{]*\{[^}]*(display|visibility|opacity|clip)/.test(css), 'd no title=, no inline mouse handler, no CSS hover rule (plan 54: hover opens a note through bind(), tested below)');

// the notes open in the page: a fake section built from the markup
const made = { focused: null };
function fakeSection(h) {
  const el = (attrs) => ({ attrs, hidden: true, style: {}, offsetWidth: 280, offsetHeight: 100, getBoundingClientRect: () => ({ top: 10 }), getAttribute(k) { return this.attrs[k]; }, setAttribute(k, v) { this.attrs[k] = String(v); }, contains(e) { return e === this; } });
  const notesBy = {};
  noteIds.forEach((id) => { notesBy[id] = el({ id }); });
  const buttons = btns.map((b) => { const x = el({ 'aria-controls': b.id, 'aria-expanded': 'false' }); x.label = b.label; x.focus = () => { made.focused = x; }; x.closest = (s) => (s === 'button[aria-controls]' ? x : null); x.contains = (e) => e === x; x.getBoundingClientRect = () => ({ left: 300, top: 300, width: 44, height: 44 }); return x; });
  const on = {};
  const docOn = {};
  return { buttons, notesBy, on, docOn, ownerDocument: { activeElement: null, addEventListener: (t, fn) => { docOn[t] = fn; } }, addEventListener: (t, fn) => { on[t] = fn; },
    contains: (e) => buttons.includes(e), getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 600 }),
    querySelectorAll: (s) => (s === 'button[aria-controls]' ? buttons : []), querySelector: (s) => (s[0] === '#' ? notesBy[s.slice(1)] || null : null) };
}
const F = fakeSection(sec);
ctx.setTimeout = () => 0; ctx.clearTimeout = () => {}; // the page's timers (the pointer leaving); not run here
let err = null;
try { I.bind(F); } catch (e) { err = e; }
ok(!err && ['click', 'pointerover', 'pointerout', 'focusin', 'focusout'].every((t) => typeof F.on[t] === 'function') && typeof F.docOn.keydown === 'function' && typeof F.docOn.pointerdown === 'function',
  'd bind() listens on the section for presses, the pointer and the focus, and on the page for Escape and a press elsewhere (plan 54)' + (err ? ': ' + err.message : ''));
if (!err && F.on.click) {
  const B = (label) => (label === 'i0' ? F.buttons[0] : F.buttons.find((b) => b.label === label));
  const state = () => F.buttons.map((b) => b.attrs['aria-expanded'] + (F.notesBy[b.attrs['aria-controls']].hidden ? 'h' : 's')).join(',');
  F.on.click({ target: B('i0') });
  ok(state() === ['trues'].concat(Array(6).fill('falseh')).join(','), 'd a press opens its note in the page (aria-expanded true, the note shown), the rest stay closed');
  F.on.click({ target: B('Care home') });
  ok(B('Care home').attrs['aria-expanded'] === 'true' && !F.notesBy[B('Care home').attrs['aria-controls']].hidden && F.buttons[0].attrs['aria-expanded'] === 'false' && F.notesBy[F.buttons[0].attrs['aria-controls']].hidden, 'd one note at a time: opening "Care home" closes the study note');
  F.on.click({ target: B('Care home') });
  ok(state() === Array(7).fill('falseh').join(','), 'd a second press closes it');
  F.on.click({ target: B('Time') }); made.focused = null; F.ownerDocument.activeElement = B('Time');
  F.docOn.keydown({ key: 'Escape' });
  ok(state() === Array(7).fill('falseh').join(',') && made.focused === B('Time'), 'd Escape closes the open note and puts focus back on its button');
  let e2 = null; try { F.docOn.keydown({ key: 'Escape' }); F.docOn.keydown({ key: 'Enter' }); F.on.click({ target: { closest: () => null } }); } catch (e) { e2 = e; }
  ok(!e2 && state() === Array(7).fill('falseh').join(','), 'd Escape with nothing open, another key, or a press outside a button: nothing changes, no error');
}

// the view hands the drawn section to bind() once it is in the page
{
  // any element: a property set is kept, anything else is a no-op function (test-view-model3.js's stub)
  const el = () => { const kept = {}; return new Proxy(function () {}, {
    get: (t, k) => (k in kept ? kept[k] : k === Symbol.toPrimitive ? () => 0 : k === 'length' ? 0 : k === 'then' ? undefined : el()),
    set: (t, k, v) => { kept[k] = v; return true; }, apply: () => el() }); };
  const seen = [], mark = { id: 'htv2-invest' }, map = new Map(), rootEl = el();
  rootEl.querySelector = (s) => { if (s === '#htv2-invest') return mark; if (!map.has(s)) map.set(s, el()); return map.get(s); };
  rootEl.querySelectorAll = () => [];
  const kept = { get html() { return rootEl.innerHTML; } };
  const cfg = { mode: 'preview', model: 3, show_science: false, title: 'Healthspan Timeline', offer: { line: 'x' }, partner_line: 'p', you: { name: 'Kim', born: NOW_Y - 58, sex: 'F', bio: 63.8, rate0: 1.10, life_scores: [] } };
  const B2 = load(modelSrc, investSrc, { document: { getElementById: (id) => (id === 'hdlv2-ht-root-v2' ? rootEl : null), querySelector: () => null, readyState: 'complete', addEventListener() {} }, HDLV2_HT: cfg, localStorage: { getItem: () => null, setItem() {} }, addEventListener() {} });
  B2.HDLV2HealthspanTimelineInvest.bind = (s) => seen.push(s);
  let e3 = null; try { vm.runInNewContext(viewSrc, B2); } catch (e) { e3 = e; }
  ok(!e3 && /<section id="htv2-invest"/.test(kept.html || '') && seen.length === 1 && seen[0] === mark, 'd the booted view draws the section and hands it to bind() once' + (e3 ? ': ' + e3.message : ''));
}

// colours, from the two stylesheets
const tok = (name) => { const m = (css + '\n' + pageCss).match(new RegExp('--' + name + ':\\s*(#[0-9a-fA-F]{6})')); return m ? m[1].toLowerCase() : null; };
const lum = (hex) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));
ok(rules.length > 10 && rules.every((r) => r.sel.split(',').every((x) => /\.hdlv2-ht--v2 /.test(x))), 'd every selector of the section\'s stylesheet is scoped under .hdlv2-ht--v2');
ok(!rules.some((r) => /border-left\s*:\s*[2-9]/.test(r.body) || (/::?before/.test(r.sel) && /background/.test(r.body))), 'd no accent rail');
[['v2-ink', 'inv-band'], ['v2-muted', 'inv-band'], ['inv-good', 'inv-band'], ['inv-warn', 'inv-band'], ['inv-warn', 'inv-later-bg'], ['inv-early-ink', 'inv-early-bg'], ['v2-ink', 'v2-white']]
  .forEach(([a, b]) => ok(tok(a) && tok(b) && ratio(tok(a), tok(b)) >= 4.5, `d text ${a} on ${b} ≥ 4.5:1 (${tok(a) && tok(b) ? ratio(tok(a), tok(b)).toFixed(2) : '?'})`));
ok(tok('v2-focus') && ratio(tok('v2-focus'), tok('inv-band')) >= 3 && tok('v2-ctl') && ratio(tok('v2-ctl'), tok('inv-band')) >= 3, 'd the focus ring and the button outline ≥ 3:1 on the band');
// T4 review: the bar fills are 2.4:1 (green) and 2.5:1 (amber) on the band, so each bar and key swatch carries a dark edge
const ruleFor = (s) => rules.filter((r) => r.sel.split(',').some((x) => x.trim().endsWith(s))).map((r) => r.body).join(';');
const edge = (ink) => new RegExp('box-shadow:\\s*inset 0 0 0 1px var\\(--' + ink + '\\)');
ok(edge('inv-good').test(ruleFor('.htv2-inv-trk i')) && edge('inv-good').test(ruleFor('.htv2-inv-key i')) && edge('inv-warn').test(ruleFor('i.htv2-inv-not'))
  && ratio(tok('inv-good'), tok('inv-band')) >= 3 && ratio(tok('inv-warn'), tok('inv-band')) >= 3, 'd each bar and key swatch has a dark edge ≥ 3:1 on the band (green edge, amber edge on "Did not")');
const srs = sec.match(/<span class="htv2-inv-sr">[^<]*<\/span>/g) || [];
ok(srs.length === 6 && srs.filter((s) => s.includes('Looked after their health in midlife')).length === 3 && srs.filter((s) => s.includes('Did not')).length === 3
  && /\.htv2-inv-sr\{[^}]*clip/.test(css) && (sec.match(/class="htv2-inv-not"/g) || []).length === 4 && /\.htv2-inv-not\{[^}]*repeating-linear-gradient/.test(css),
  'd the two groups are not told apart by colour alone: each bar is named for a screen reader, "Did not" also hatched (bars and key)');
[/\balert\(/, /\bconfirm\(/, /\bprompt\(/, /mock-up/i, /module\.exports/, /D'haemer/].forEach((re) => ok(!re.test(investSrc) && !re.test(css) && !re.test(sec), 'd no ' + re + ' in the section\'s files or markup'));

finish();
