#!/usr/bin/env node
/**
 * Plan 40: the Timeline changes from Matthew's 12-05 call, the page side. Runs the REAL model
 * (assets/js/hdlv2-healthspan-timeline.js) and the REAL v2 view in one vm with a stub document (no root, so
 * neither boots) and reads the REAL v2 stylesheet, as test-view-v2.js does. One section per group of matrix
 * rows; a later task appends its own section above finish() and adds its line to this list.
 *
 *   H1  the headings: "Probable path" and its subtitle, "Potential" with Matthew's paragraph directly under it
 *       and today's lead under that, "Time with loved ones", "Change your numbers"; no old heading left; the
 *       panel's result words kept; the old look's headings unchanged (rows 1, 2, 9, 17, 18, 24)
 *   R1  the plugin card's price line "{price} {note} (normally {was})": the note from the server, escaped;
 *       absent or empty = today's "your investment"; no amount typed in the view (row 31, addendum 10)
 *   S1  the side panel: a stronger two-layer shadow as a named token, kept on phones; a purple border all
 *       round; the wait group yellow with an orange border all round, the science group purple with a purple
 *       border all round; every text on the new fills >= 4.5:1, rings and borders >= 3:1, all from the
 *       stylesheet's own values (rows 21-25)
 *   B1  a line each year inside every lane bar and every stage bar (Probable path, Potential's two), a darker
 *       line at each of the person's decades; the decade line (it carries the age printed under it) >= 3:1 on
 *       every stage colour and on the purple; the tick row under the lanes is gone (rows 11, 50; addendum 9)
 *   B2  science above 0: purple stripes (stage bars) and purple tops (lanes) exactly on the years science adds,
 *       worked out here from the model alone; the key "Purple: years future science may add" and each lane's
 *       screen-reader count; nothing purple at 0 or on today's path (row 13; addendum 8)
 *   B3  the comparison strip under each lane stays, today's path, no purple (row 12)
 *   B4  no "Years ↔ Months" control (row 33)
 *   T   the trajectory (rows 3, 4, 5; addendum 1). H1's order: "Your trajectory" is the first block of the main
 *       column, before Potential, with the panel beside it. The page boots with the REAL shared engine and the
 *       REAL traj file in a small DOM written here. E1: the engine is drawn once, with the report's own options, and
 *       its markup is the 4c8a73e fixture byte for byte; it is drawn again only when the age or today's pace
 *       change. T1: the new path starts at today's dot, follows the pace slider and the path buttons, and is gone at
 *       today's pace (plan 45: no reset button; the slider dragged back to today's pace); future science and the wait never move it. T2: reduced motion
 *       sets it at once. T3: the free view draws today's curve only. T4: after every move the engine's history
 *       line, today's dot and its two projection lines are byte-identical to the first render, md5 unchanged.
 *       The screen-reader summary follows the figures, and is not a live region
 *   V   the section videos (rows 6, 7, 8, 28; addendum 7, 13). V1: a good id gives a small picture with a play mark in
 *       its section's heading row (the intro larger, beside "Your trajectory"; the panel's under its title), named
 *       for screen readers; plan 45: the picture is a button and the film plays in the page's one dialog
 *       (test-call-1206.js V1 pins the dialog): youtube-nocookie with captions on only when opened, an empty player
 *       when closed; nothing on the page names the video host before a press; no stored picture = a plain play card;
 *       a slider move leaves an open film playing. V2: no good id = no video, the page byte for byte the page
 *       without films. V3: the free view shows and plays every film, outside anything blurred or inert
 *   P   the free view, one veil and one pop-up (rows 26-30; addendum 2, 4, 5, 6). The pop-up is built from the server's
 *       offer.kind (test-lock-kind.php pins the server's side). P1 Stage-1-only ('full'): Probable path, the chart, every
 *       film, each heading row, Matthew's paragraph, the "You" lane, the invest section, the card, the notes and the
 *       disclaimer stay clear; Potential's bars and figures, the other lanes and the panel's controls are veiled (inert
 *       and aria-hidden there only); one pop-up over Potential's veil with row 30's words and button, the paid report
 *       named alike in both; today's lock box gone; Tab skips the veil and reaches the button; a redraw keeps both.
 *       P2 a buyer without the Timeline ('upgrade'): today's line and button. P3/P4 a buyer, or a practitioner's own
 *       client (the server sends full): no veil, no pop-up. P5 a buyer waiting for the report ('wait'): the waiting
 *       line, no button. P6 no link ('none', or no https address): the words only. P7 the open page: the visitor's
 *       numbers drive Probable path and the chart, the link as sent. T3, V3 in every free state. The stylesheet: a blur
 *       and a light mist, the pop-up centred, text 4.5:1, ring 3:1, no motion, no rail, no dialog
 *   N   plan 42: off today's pace (a path press or the slider) the box takes the class is-new-pace; one rule fades exactly the
 *       engine's two projections (lines, fills, callouts, "Peak") and one dims the legend's "With Changes" and "Without
 *       Changes"; one label on the new line in the engine's callout look with the engine's own words for the chosen pace,
 *       above a slower path and below a faster one, inside the plot, white words >= 4.5:1; Optimal, Healthy, Average and
 *       Poor give four lines; the slider at today's pace restores today's chart (plan 45: no reset button); the fade has
 *       no transition under reduced motion; the free view has neither; future science and the wait move neither (N8);
 *       the engine's markup and md5 unchanged (the test buyer's case, 52, F, 1.05×, model 3)
 *
 * Run:  node tests/healthspan-timeline-v2/test-call-1205.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

let PASS = 0, FAIL = 0;
function ok(cond, label) { if (cond) PASS++; else FAIL++; console.log((cond ? 'PASS  ' : 'FAIL  ') + label); }
function finish() { console.log('\nSCENARIO: ' + (FAIL ? 'FAIL' : 'PASS') + ' (' + PASS + '/' + (PASS + FAIL) + ')'); process.exit(FAIL ? 1 : 0); }

const plugin = path.join(__dirname, '..', '..');
const read = rel => { const f = path.join(plugin, rel); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''; };
const modelSrc = read('assets/js/hdlv2-healthspan-timeline.js');
const viewSrc = read('assets/js/hdlv2-healthspan-timeline-v2-view.js');
const css = read('assets/css/hdlv2-healthspan-timeline-v2.css');
ok(!!(modelSrc && viewSrc && css), 'the model, the v2 view and the v2 stylesheet exist');
if (!modelSrc || !viewSrc || !css) finish();

const ctx = { document: { getElementById: () => null, querySelector: () => null, readyState: 'complete', addEventListener() {} }, console, location: { hash: '', search: '' } };
ctx.window = ctx;
vm.runInNewContext(modelSrc, ctx);
vm.runInNewContext(viewSrc, ctx);
const M = ctx.HDLV2HealthspanTimeline, V = ctx.HDLV2HealthspanTimelineV2;
ok(!!(M && V && V.pageHtml), 'the model and the view load without a root element (no boot)');
if (!M || !V || !V.pageHtml) finish();

const OFFER = { line: 'Your loved ones unlock with the full report.', button: 'Get the full report', url: 'https://example.test/full-report' };
/** Reset the model for a made-up person and hand its state to the view; o.cfg overrides the page data. */
function person(age, sex, r0, o) {
  o = o || {};
  const cfg = Object.assign({ mode: o.mode || 'full', model: o.model || 2, show_science: true, title: 'Healthspan Timeline', offer: OFFER, store: 'hs-state-7',
    you: { name: 'Kim', born: M.NOW_Y - age, sex: sex, bio: Math.round(r0 * age * 10) / 10, rate0: r0, life_scores: [] } }, o.cfg || {});
  const S = M.reset(cfg);
  V.use(S, cfg);
  if (o.rate != null) S.you.rate = o.rate;
  return { S, cfg };
}
const text = h => h.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const headings = h => [...h.matchAll(/<h([1-6])( id="([^"]*)")?[^>]*>([\s\S]*?)<\/h\1>/g)].map(m => ({ id: m[3] || '', words: text(m[4]).trim() }));
const paras = h => [...h.matchAll(/<p(?:\s[^>]*)?>([\s\S]*?)<\/p>/g)].map(m => text(m[1]).trim()); // never an icon's <path>

/* ---------- H1. headings (rows 1, 2, 9, 17, 18, 24) ---------- */
const MATTHEW = 'No guarantees, but it might be possible to make a real impact on your future quality of life and change these probabilities. The body adapts to the demands we put on it (hormesis). If you ask more than you currently ask of your body, you start building excess capacity, redundancy and reserve capabilities. This is what makes the difference between decrepit at 70 or vigorous well into your 90s and beyond.';
const LEAD = 'What is left, stage by stage, on the new path. Today\'s path keeps its width, so the difference is visible.';
const OLD = ['Your current path', 'How shifting your path affects you', 'Time with the people you love', 'Shift your path'];
const WANT = [['htv2-current-h', 'Probable path'], ['htv2-side-h', 'Change your numbers'], ['htv2-shift-h', 'Potential'], ['htv2-loved-h', 'Time with loved ones']];
const pages = {
  'buyer, model 2': V.pageHtml(person(51, 'M', 1.10).cfg),
  'buyer, model 3': V.pageHtml(person(51, 'F', 1.10, { model: 3 }).cfg),
  'free view (preview)': V.pageHtml(person(51, 'F', 1.0, { mode: 'preview' }).cfg)
};
Object.keys(pages).forEach(who => {
  const page = pages[who], H = headings(page);
  WANT.forEach(([id, words]) => ok(H.some(h => h.id === id && h.words === words), `H1 ${who}: heading #${id} reads "${words}"`));
  ok(!H.some(h => OLD.includes(h.words)), `H1 ${who}: no old heading left (${OLD.join(' / ')})`);
  ok(['htv2-current', 'htv2-shift', 'htv2-loved'].every(id => page.includes('<section id="' + id + '"')), `H1 ${who}: every section id kept`);
  // the heading's row may hold the section's video (V); the subtitle comes straight after that row
  const afterCurrent = page.slice(page.indexOf('</h2>', page.indexOf('id="htv2-current-h"')) + 5).replace(/^(<details class="htv2-film[^"]*">[\s\S]*?<\/details>)?<\/div>/, '');
  ok(afterCurrent.startsWith('<p class="htv2-lead">The path your current data seems to be pointing to</p>'), `H1 ${who}: the subtitle sits directly under "Probable path"`);
  const shift = page.slice(page.indexOf('id="htv2-shift-h"'), page.indexOf('id="htv2-shift-body"'));
  const p = paras(shift);
  ok(p[0] === MATTHEW, `H1 ${who}: Matthew's paragraph, word for word, is the first paragraph under "Potential"`);
  ok(p[1] === LEAD, `H1 ${who}: today's lead stays under it as the bars' caption`);
  const at = s => page.indexOf(s);
  ok(at('id="htv2-current"') < at('id="htv2-shift"') && at('id="htv2-shift"') < at('id="htv2-loved"'), `H1 ${who}: Probable path, then Potential, then Time with loved ones`);
});
// the panel's result words are not a heading (plan 40 H1): kept, at today's pace
ok(/<div class="htv2-result" id="htv2-result"><b>Your current path<\/b>/.test(pages['buyer, model 2']), 'H1 the panel\'s result words "Your current path" are kept (not a heading)');
// addendum 18: LIVE's look keeps its own identical headings
ok(/'Time with the people you love<\/h2>/.test(modelSrc), 'H1 the old look still says "Time with the people you love" (LIVE)');

/* ---------- R1. the plugin card's founding line (row 31, addendum 10) ---------- */
const C = { url: 'https://example.test/comprehensive', price: '$123', was: '$456' };
const card = close => V.pageHtml(person(51, 'M', 1.10, { cfg: { close: close } }).cfg);
const priceLine = h => { const m = h.match(/<p class="htv2-offer-price">([\s\S]*?)<\/p>/); return m ? text(m[1]).replace(/\s+\)/g, ')').replace(/\(\s+/g, '(').trim() : null; };
ok(priceLine(card(Object.assign({ note: 'founding price' }, C))) === '$123 founding price (normally $456)', 'R1 note set: "{price} {note} (normally {was})"');
ok(/<s>\$456<\/s>/.test(card(Object.assign({ note: 'founding price' }, C))), 'R1 note set: the normal price is struck');
ok(priceLine(card(C)) === '$123 your investment (normally $456)', 'R1 no note: today\'s "your investment"');
ok(priceLine(card(Object.assign({ note: '' }, C))) === '$123 your investment (normally $456)', 'R1 empty note: today\'s "your investment"');
ok(priceLine(card({ url: C.url, price: '$123', was: '', note: 'founding price' })) === '$123 founding price', 'R1 note without a normal price: no brackets');
const evil = card(Object.assign({ note: '<img src=x onerror=alert(1)>' }, C));
ok(!/<img/i.test(evil) && /&lt;img src=x onerror=alert\(1\)&gt;/.test(evil), 'R1 the note is escaped');
ok(card(Object.assign({ note: 'founding price' }, C, { url: 'http://example.test/x' })).indexOf('htv2-offer-price') === -1, 'R1 still no card without an https address');
ok(!/\$\s?\d/.test(viewSrc), 'R1 no amount typed in the view');

/* ---------- S1. the side panel (rows 21-25, addendum 17) ---------- */
const tok = name => { const m = css.match(new RegExp('--' + name + ':\\s*([^;]+);')); return m ? m[1].trim().toLowerCase() : null; };
const isHex = v => /^#[0-9a-f]{6}$/.test(v || '');
const lum = hex => { const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const hue = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255), mx = Math.max(r, g, b), d = mx - Math.min(r, g, b); if (!d) return -1; const h = 60 * (mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4); return h < 0 ? h + 360 : h; };
const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
const media = bare.indexOf('@media (max-width:940px)');
const parse = s => [...s.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ sel: m[1].trim(), body: m[2] }));
const desk = parse(media > -1 ? bare.slice(0, media) : bare), phone = media > -1 ? parse(bare.slice(media)) : [];
const body = (rules, sel) => rules.filter(r => r.sel.split(',').some(x => x.trim() === '.hdlv2-ht--v2 ' + sel)).map(r => r.body).join(';');
const shown = (v, b) => (isHex(v) && isHex(b) ? ratio(v, b).toFixed(2) : '?');

// the shadow: two layers, each darker than plan 36's 0 10px 28px rgba(27,42,74,.14), 0 2px 6px rgba(27,42,74,.08)
const shadow = tok('v2-panel-shadow') || '';
const alphas = [...shadow.matchAll(/rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*([\d.]+)\s*\)/g)].map(m => +m[1]);
ok(alphas.length === 2 && alphas[0] > 0.14 && alphas[1] > 0.08, 'S1 --v2-panel-shadow is two layers, each stronger than today\'s (' + (shadow || 'missing') + ')');
const cardCss = body(desk, '.htv2-card');
ok(/box-shadow:\s*var\(--v2-panel-shadow\)/.test(cardCss), 'S1 the panel card wears --v2-panel-shadow');
ok(!/box-shadow:\s*none/.test(body(phone, '.htv2-card')), 'S1 the panel card keeps its shadow on phones');
ok(/(^|;)\s*border:\s*2px solid var\(--v2-purple\)/.test(cardCss), 'S1 the panel card has a purple border all round');
const PURPLE = tok('v2-purple');
ok(isHex(PURPLE) && hue(PURPLE) >= 250 && hue(PURPLE) <= 300, 'S1 --v2-purple is a purple (' + PURPLE + ')');
['v2-white', 'v2-band-shift', 'v2-band-loved', 'v2-off', 'v2-navy'].forEach(b => ok(isHex(PURPLE) && isHex(tok(b)) && ratio(PURPLE, tok(b)) >= 3, `S1 the purple border on the page's ${b} >= 3:1 (${shown(PURPLE, tok(b))})`));

const GROUPS = [
  { sel: '.htv2-wait', name: 'the wait group', fill: 'v2-wait-fill', line: 'v2-wait-line', fillHue: [30, 60], lineHue: [15, 40] },
  { sel: '.htv2-sci', name: 'the science group', fill: 'v2-sci-fill', line: 'v2-purple', fillHue: [250, 300], lineHue: [250, 300] }
];
// every colour a text in the groups can take: the page's own colour, which paragraphs inherit, and each group rule's colour
const rootColour = (desk.find(r => r.sel === '.hdlv2-ht--v2' && /(^|;)\s*color:/.test(r.body)) || { body: '' }).body.match(/(?:^|;)\s*color:\s*var\(--([\w-]+)\)/);
const inks = new Set(rootColour ? [rootColour[1]] : []);
desk.filter(r => /htv2-(acc|wait|sci|sl|note|spec)\b/.test(r.sel)).forEach(r => { const m = r.body.match(/(?:^|;)\s*color:\s*var\(--([\w-]+)\)/); if (m) inks.add(m[1]); });
ok(inks.size >= 2 && rootColour, 'S1 the text colours inside the groups are read from the stylesheet (' + [...inks].join(', ') + ')');
GROUPS.forEach(g => {
  const css1 = body(desk, g.sel), fill = tok(g.fill), line = tok(g.line);
  ok(new RegExp('(^|;)\\s*background:\\s*var\\(--' + g.fill + '\\)').test(css1), `S1 ${g.name} is filled with --${g.fill}`);
  ok(new RegExp('(^|;)\\s*border:\\s*2px solid var\\(--' + g.line + '\\)').test(css1), `S1 ${g.name} has a --${g.line} border all round`);
  ok(!/border-(left|right|top|bottom)\s*:/.test(css1), `S1 ${g.name}: no border on one side only (no accent rail)`);
  ok(isHex(fill) && hue(fill) >= g.fillHue[0] && hue(fill) <= g.fillHue[1], `S1 ${g.name}'s fill has the asked colour (${fill})`);
  ok(isHex(line) && hue(line) >= g.lineHue[0] && hue(line) <= g.lineHue[1], `S1 ${g.name}'s border has the asked colour (${line})`);
  ok(isHex(line) && isHex(fill) && ratio(line, fill) >= 3 && ratio(line, tok('v2-white')) >= 3, `S1 ${g.name}'s border >= 3:1 on its fill (${shown(line, fill)}) and on the white card (${shown(line, tok('v2-white'))})`);
  inks.forEach(t => ok(isHex(tok(t)) && isHex(fill) && ratio(tok(t), fill) >= 4.5, `S1 text --${t} on ${g.name}'s fill >= 4.5:1 (${shown(tok(t), fill)})`));
  ['v2-focus', 'v2-ctl', 'v2-navy'].forEach(t => ok(isHex(tok(t)) && isHex(fill) && ratio(tok(t), fill) >= 3, `S1 --${t} (rings, control outlines, slider thumb) on ${g.name}'s fill >= 3:1 (${shown(tok(t), fill)})`));
});
ok(/:focus-visible\{outline:3px solid var\(--v2-focus\)/.test(bare), 'S1 the keyboard ring is the page\'s own 3px --v2-focus outline, also inside the groups');
const m3 = pages['buyer, model 3'];
ok(/<details class="htv2-acc htv2-wait" id="htv2-wait">/.test(m3), 'S1 the wait group carries .htv2-wait (model 3)');
ok(/<details class="htv2-acc htv2-sci"[^>]*><summary>Future science/.test(m3), 'S1 the science group carries .htv2-sci');

/* ---------- B. year lines and the purple science years (rows 11, 12, 13, 33; addendum 8, 9) ---------- */
{
  const HEX = V.STAGES.map(s => s.hex), alive = s => s >= 1 && s <= 5, NOW_Y = M.NOW_Y, NOW_F = M.NOW_F;
  const total = a => a.reduce((x, y) => x + y, 0);
  const KEY = 'Purple: years future science may add';
  // From the model alone, not the view's helpers. A lane: one stage a year at mid-year, as the lanes draw it. The years
  // future science adds: stage by stage, the years the lane has in a stage on the new path with science beyond the
  // years it has in that stage at the same pace and wait without science; the later ones (mock-up L771).
  function laneWant(S, model, p, n) {
    const you = p === S.you, same = you || p.rate === 'same', r = same ? +S.you.rate : +p.rate, r0 = same ? +S.you.rate0 : +p.rate;
    const D = you && model === 3 ? +S.delay || 0 : 0, f = S.fs / 100, cur = [], base = [], ref = [];
    for (let y = NOW_Y; y < NOW_Y + n; y++) { cur.push(M.stageAtRate(p, y + 0.5, r, r0, f, D)); base.push(M.stageAtRate(p, y + 0.5, r, r0, 0, D)); ref.push(M.stageAtRate(p, y + 0.5, r0, r0, 0)); }
    const have = [0, 0, 0, 0, 0, 0, 0], seen = [0, 0, 0, 0, 0, 0, 0];
    base.forEach(s => { have[s]++; });
    return { cur, ref, plus: cur.map(s => S.fs > 0 && alive(s) && seen[s]++ >= have[s]) };
  }
  // what a lane bar or strip draws: one cell a year, { colour, purple }, from its absolutely placed runs
  function cellsOf(inner, n) {
    const cells = new Array(n).fill(null);
    for (const m of inner.matchAll(/<i class="htv2-seg( htv2-plus)?" style="--c:(#[0-9a-f]{6});left:([\d.]+)%;width:([\d.]+)%"><\/i>/g)) {
      const a = Math.round(+m[3] * n / 100), b = Math.round((+m[3] + +m[4]) * n / 100);
      for (let k = a; k < b; k++) cells[k] = { hex: m[2], plus: !!m[1] };
    }
    return cells;
  }
  let sawLane = 0, sawBar = 0, sawDec = 0, sawNone = 0;
  function checkLane(tag, S, model, p, n) {
    const h = V.laneHtml(p, NOW_Y, NOW_Y + n, V.figures()), W = laneWant(S, model, p, n);
    const bar = h.match(/<div class="htv2-lbar" role="img" aria-label="([^"]*)">([\s\S]*?)<\/div>/) || ['', '', ''];
    const strip = h.match(/<div class="htv2-lbar"[^>]*>[\s\S]*?<\/div><div class="htv2-ref" aria-hidden="true">([\s\S]*?)<\/div>/);
    const who = tag + ' ' + p.name, cells = cellsOf(bar[2], n), nAdd = W.plus.filter(Boolean).length;
    if (nAdd) sawLane++; else if (S.fs > 0) sawNone++;
    ok(cells.every((c, k) => alive(W.cur[k]) ? !!c && c.hex === HEX[W.cur[k] - 1] && c.plus === W.plus[k] : !c), `B2 ${who}: each year in its stage, purple top exactly on the ${nAdd} years science adds`);
    const per = HEX.map((x, i) => { const c = W.cur.filter((s, k) => W.plus[k] && s === i + 1).length; return c ? V.STAGES[i].label + ' ' + c : ''; }).filter(Boolean).join(', ');
    ok(S.fs > 0 ? bar[1].endsWith('. Future science may add ' + nAdd + ' of these years' + (nAdd ? ': ' + per : '')) : bar[1] !== '' && !/science/i.test(bar[1]),
      `B2 ${who}: the screen-reader label says how many years science adds, none included (${S.fs > 0 ? nAdd + (per ? ': ' + per : '') : 'science off: not named'})`);
    const rc = strip ? cellsOf(strip[1], n) : null;
    ok(!!rc && rc.every((c, k) => alive(W.ref[k]) ? !!c && c.hex === HEX[W.ref[k] - 1] && !c.plus : !c), `B3 ${who}: the comparison strip sits right under the lane bar, today's path, no purple`);
    const on = W.cur.map(alive), a = on.indexOf(true), b = on.lastIndexOf(true);
    const yl = [...bar[2].matchAll(/<i class="htv2-yl" style="left:([\d.]+)%;width:([\d.]+)%;--n:(\d+)"><\/i>/g)];
    ok(a < 0 ? yl.length === 0 : yl.length === 1 && yl[0][1] === (100 * a / n).toFixed(2) && yl[0][2] === (100 * (b - a + 1) / n).toFixed(2) && +yl[0][3] === b - a + 1, `B1 ${who}: a line each year inside the lane bar, over the ${a < 0 ? 0 : b - a + 1} years it draws`);
    const want = [];
    for (let y = NOW_Y; y < NOW_Y + n; y++) if (y - p.born > 0 && (y - p.born) % 10 === 0 && alive(W.cur[y - NOW_Y])) want.push((100 * (y - NOW_Y) / n).toFixed(2));
    const got = [...bar[2].matchAll(/<i class="htv2-dl" style="left:([\d.]+)%"><\/i>/g)].map(m => m[1]);
    sawDec += got.length;
    ok(JSON.stringify(got) === JSON.stringify(want), `B1 ${who}: a darker line inside the bar at each of their decades (${want.length})`);
  }
  // a stage bar as drawn: its parts in order, its year lines (--n) and decade lines
  function barOf(page, cls) {
    const m = page.match(new RegExp('<div class="htv2-bar ' + cls + '" style="width:[\\d.]+%">([\\s\\S]*?)</div>'));
    if (!m) return null;
    const segs = [...m[1].matchAll(/<i class="htv2-seg(?: htv2-seg-r)?( htv2-plus)?" style="--c:(#[0-9a-f]{6});width:([\d.]+)%">(<span class="htv2-seg-l">\d+y<\/span>)?<\/i>/g)].map(x => ({ plus: !!x[1], hex: x[2], w: +x[3], label: !!x[4] }));
    const yl = [...m[1].matchAll(/<i class="htv2-yl" style="--n:([\d.]+)"><\/i>/g)].map(x => x[1]);
    return { segs, yl, dl: [...m[1].matchAll(/<i class="htv2-dl" style="left:([\d.]+)%"><\/i>/g)].map(x => x[1]) };
  }
  function checkBar(who, got, vals, add, born) {
    const t = total(vals) || 1, want = [];
    vals.forEach((v, i) => { const a = add ? add[i] : 0; want.push({ plus: false, hex: HEX[i], w: 100 * (v - a) / t }); if (a > 0) want.push({ plus: true, hex: HEX[i], w: 100 * a / t }); });
    const nPlus = want.filter(x => x.plus).length;
    ok(!!got && got.segs.length === want.length && got.segs.every((g, k) => g.plus === want[k].plus && g.hex === want[k].hex && Math.abs(g.w - want[k].w) <= 0.011 && !(g.plus && g.label)),
      `B2 ${who}: each stage solid, then ${nPlus ? 'purple stripes for the ' + nPlus + ' stages science lengthens' : 'no purple'}`);
    const age = NOW_F - born, dl = [];
    for (let d = Math.ceil((age + 0.5) / 10) * 10; d - age < total(vals); d += 10) dl.push((100 * (d - age) / t).toFixed(2));
    ok(!!got && got.yl.length === 1 && got.yl[0] === total(vals).toFixed(3), `B1 ${who}: a line each year inside the bar (--n = its ${total(vals).toFixed(1)} years)`);
    if (got) sawDec += got.dl.length;
    ok(!!got && JSON.stringify(got.dl) === JSON.stringify(dl), `B1 ${who}: a darker line at each decade of age (${dl.join(', ') || 'none in its years'})`);
    return nPlus;
  }
  const slice = (page, from, to) => { const a = page.indexOf(from); return a < 0 ? '' : page.slice(a, page.indexOf(to, a) < 0 ? undefined : page.indexOf(to, a)); };
  const CASES = [
    ['m2 51M 1.10→0.90 fs0', 51, 'M', 1.10, { rate: 0.90 }, 0],
    ['m2 51M 1.10→0.90 fs30', 51, 'M', 1.10, { rate: 0.90 }, 30],
    ['m2 40F 1.00→0.85 wild', 40, 'F', 1.00, { rate: 0.85 }, 100],
    ['m2 58F 1.10 today wild', 58, 'F', 1.10, {}, 100],
    ['m3 51F 1.10→0.90 fs0', 51, 'F', 1.10, { model: 3, rate: 0.90 }, 0],
    ['m3 51F 1.10→0.90 wild', 51, 'F', 1.10, { model: 3, rate: 0.90 }, 100],
    ['m3 45M 1.20→0.85 wait 5 wild', 45, 'M', 1.20, { model: 3, rate: 0.85, delay: 5 }, 100],
    ['m3 65M 1.20 today fs60', 65, 'M', 1.20, { model: 3 }, 60],
    ['bars_v2 m3 51M 1.10→0.90 wild', 51, 'M', 1.10, { model: 3, rate: 0.90, cfg: { bars_v2: true } }, 100],
    ['bars_v2 m2 45F 1.00→0.85 wild', 45, 'F', 1.00, { rate: 0.85, cfg: { bars_v2: true } }, 100],
    ['m2 80M 1.30 wild', 80, 'M', 1.30, {}, 100]
  ];
  CASES.forEach(([tag, age, sex, r0, o, fsv]) => {
    const model = o.model || 2, P = person(age, sex, r0, o), S = P.S;
    S.fs = fsv; if (o.delay) S.delay = o.delay;
    const page = V.pageHtml(P.cfg), F = V.figures();
    const cur = slice(page, 'id="htv2-current-body"', 'id="htv2-shift"'), shift = slice(page, 'id="htv2-shift-body"', 'id="htv2-loved"'), lanes = slice(page, 'id="htv2-lanes"', '</section>');
    // the new path's years science adds, stage by stage, against the same pace and wait without science
    const base = M.yearsByStage(S.you, F.r, F.r0, 0, model === 3 ? +S.delay || 0 : 0);
    const add = fsv ? F.cur.map((v, i) => (v - base[i] > 0.04 ? v - base[i] : 0)) : null;
    if (checkBar(tag + ' New path', barOf(page, 'htv2-bar-new'), F.cur, add, S.you.born)) sawBar++;
    checkBar(tag + ' Potential, today\'s path', barOf(page, 'htv2-bar-ref'), F.ref, null, S.you.born);
    checkBar(tag + ' Probable path', barOf(page, 'htv2-bar-now'), F.ref, null, S.you.born);
    ok(!cur.includes(KEY) && !/htv2-plus/.test(cur), `B2 ${tag}: the Probable path shows no purple and no purple key (today's path never counts science)`);
    ok(fsv ? shift.includes(KEY) && lanes.includes(KEY) && (page.match(new RegExp('<i style="--c:var\\(--v2-purple\\)"></i>' + KEY, 'g')) || []).length === 2
      : !page.includes(KEY) && !/htv2-plus/.test(page), `B2 ${tag}: the key "${KEY}" under Potential's bars and under the lanes ${fsv ? 'with a purple swatch' : 'only when science is above 0'}`);
    [S.you].concat(S.people).forEach(p => checkLane(tag, S, model, p, 90));
    const lanesOnPage = page.split('<div class="htv2-lane').slice(1);
    ok(lanesOnPage.length === 1 + S.people.length && lanesOnPage.every(l => /<div class="htv2-lbar"[^>]*>[\s\S]*?<i class="htv2-yl" style="left:[\d.]+%;width:[\d.]+%;--n:\d+"><\/i>[\s\S]*?<\/div><div class="htv2-ref" aria-hidden="true">/.test(l)),
      `B1/B3 ${tag}: every lane on the page has its year lines inside the bar and the comparison strip under it`);
  });
  ok(sawBar > 0 && sawLane > 0 && sawNone > 0 && sawDec > 0, `B1/B2 the cases draw decade lines (${sawDec}) and purple in a stage bar (${sawBar} cases) and in lanes (${sawLane} lanes), and science on adds no year to ${sawNone} lanes`);
  // the free view: the visitor's own lane and bars carry the lines too
  { const P = person(51, 'F', 1.0, { mode: 'preview' }); P.S.fs = 0; checkLane('free view', P.S, 2, P.S.you, 90); }

  // the stylesheet: lines and purple as the mock-up draws them (L342-343, L718, L771), in the page's own tokens
  const yl = body(desk, '.htv2-yl'), dl = body(desk, '.htv2-dl');
  ok(/linear-gradient\(to right,\s*transparent calc\(100% - 1px\),\s*var\(--v2-yl\) calc\(100% - 1px\)\)/.test(yl) && /calc\(100% \/ var\(--n\)\)/.test(yl) && /(^|;)\s*position:\s*absolute/.test(yl), 'B1 .htv2-yl draws a 1px line at the end of each year, one tile per year');
  ok(/(^|;)\s*width:\s*2px/.test(dl) && /(^|;)\s*background:\s*var\(--v2-ink\)/.test(dl) && /(^|;)\s*position:\s*absolute/.test(dl), 'B1 .htv2-dl is a 2px line in the page ink');
  ok(/(^|;)\s*position:\s*relative/.test(body(desk, '.htv2-bar')) && /(^|;)\s*position:\s*relative/.test(body(desk, '.htv2-lbar')), 'B1 both kinds of bar hold their lines (position:relative)');
  const ylA = (css.match(/--v2-yl:\s*rgba\(\s*255\s*,\s*255\s*,\s*255\s*,\s*([\d.]+)\s*\)/) || [])[1];
  ok(+ylA > 0 && +ylA < 1, 'B1 --v2-yl is a see-through white, the mock-up\'s fine year line (' + ylA + ')');
  const over = (hex, a) => '#' + [1, 3, 5].map(i => Math.round(a * 255 + (1 - a) * parseInt(hex.slice(i, i + 2), 16)).toString(16).padStart(2, '0')).join('');
  const INK = tok('v2-ink');
  ['v2-g', 'v2-y', 'v2-o', 'v2-r', 'v2-x'].forEach(s => {
    const c = tok(s);
    ok(isHex(INK) && isHex(c) && ratio(INK, c) >= 3, `B1 the decade line (--v2-ink) on --${s} >= 3:1 (${shown(INK, c)})`);
    ok(isHex(c) && +ylA > 0 && lum(over(c, +ylA)) > lum(c) && lum(INK) < lum(c), `B1 darker each decade on --${s}: the year line is lighter than the bar, the decade line darker`);
  });
  ok(isHex(INK) && ratio(INK, PURPLE) >= 3, `B1 the decade line on a purple year >= 3:1 (${shown(INK, PURPLE)})`);
  ok(PURPLE === '#8a6ad1', 'B2 the purple is the mock-up\'s (#8a6ad1, L688)');
  ok(/(^|;)\s*background:\s*repeating-linear-gradient\(135deg,\s*var\(--c\) 0 5px,\s*var\(--v2-purple\) 5px 10px\)/.test(body(desk, '.htv2-bar .htv2-plus')), 'B2 the stage bars draw science years as purple stripes (mock-up L718)');
  ok(/(^|;)\s*background:\s*linear-gradient\(var\(--v2-purple\) 0 42%,\s*var\(--c\) 42%\)/.test(body(desk, '.htv2-lbar .htv2-plus')), 'B2 the lanes draw science years with a purple top (mock-up L771)');
  ok(!/htv2-ticks/.test(css) && !Object.keys(pages).some(w => /htv2-ticks/.test(pages[w])), 'B1 the separate tick row under each lane is gone: the lines inside the bars replace it');
  ok(/The thin bar under each lane is today's path\./.test(text(pages['buyer, model 2'])), 'B3 the lead still names the comparison strip');

  // B4: Matthew turned the "Years ↔ Months" slider down; the only sliders are the pace and future science
  Object.keys(pages).forEach(w => {
    const pg = pages[w], ranges = [...pg.matchAll(/<input[^>]*type="range"[^>]*>/g)].map(m => (m[0].match(/id="([^"]+)"/) || [])[1]);
    ok(!/Years\s*(?:↔|&harr;)\s*Months|ht-zoom|id="[^"]*zoom/i.test(pg) && ranges.length > 0 && ranges.every(id => id === 'htv2-rate' || id === 'htv2-fs'), `B4 ${w}: no "Years ↔ Months" control; sliders: ${ranges.join(', ')}`);
  });
}

let FAKE = null; // T's small DOM and boot, lent to V
/* ---------- T. the trajectory on the page (rows 3, 4, 5; addendum 1); its maths: test-call-1205-traj.js ---------- */
{
  const crypto = require('crypto');
  const ENGINE = 'assets/js/hdl-trajectory-chart-hero.js', ENGINE_MD5 = '68c935e2b50f4277353d8e4d2a03a584'; // the 4c8a73e file
  const engineSrc = read(ENGINE), trajSrc = read('assets/js/hdlv2-healthspan-timeline-traj.js');
  const fixture = JSON.parse(read('tests/healthspan-timeline-v2/fixtures/engine-render-4c8a73e.json') || 'null');
  const engineMd5 = () => crypto.createHash('md5').update(fs.readFileSync(path.join(plugin, ENGINE))).digest('hex');
  const NEW = '#3d8da0';
  ok(!!(engineSrc && trajSrc && fixture), 'T the shared engine, the traj file and the engine fixture taken at 4c8a73e exist');

  // A small DOM, enough for the view's boot and the engine: innerHTML is parsed; the selectors they use (tag, #id, .class,
  // [attr], [attr="v"], descendants, comma lists); the properties the view reads; every attribute write is noted.
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  const dec = s => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => (e[0] !== '#' ? (e in ENT ? ENT[e] : m) : String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1))));
  function compound(s) {
    const t = { cls: [], at: [] };
    const rest = s.replace(/^[a-z][\w-]*|#[\w-]+|\.[\w-]+|\[[\w-]+(?:="[^"]*")?\]/gi, x => {
      if (x[0] === '#') t.id = x.slice(1);
      else if (x[0] === '.') t.cls.push(x.slice(1));
      else if (x[0] === '[') { const m = /^\[([\w-]+)(?:="([^"]*)")?\]$/.exec(x); t.at.push([m[1], m[2]]); }
      else t.tag = x.toLowerCase();
      return '';
    });
    if (rest) throw new Error('fake DOM: selector not supported: ' + s);
    return e => e.nodeType === 1 && (!t.tag || e.tagName.toLowerCase() === t.tag) && (!t.id || e.getAttribute('id') === t.id)
      && t.cls.every(c => (' ' + (e.getAttribute('class') || '') + ' ').includes(' ' + c + ' '))
      && t.at.every(([k, v]) => (v === undefined ? e.getAttribute(k) !== null : e.getAttribute(k) === v));
  }
  function matcher(sel) {
    const groups = sel.split(',').map(g => g.trim().split(/\s+/).map(compound));
    return e => groups.some(parts => {
      if (!parts[parts.length - 1](e)) return false;
      let i = parts.length - 2;
      for (let a = e.parentNode; a && i >= 0; a = a.parentNode) if (parts[i](a)) i--;
      return i < 0;
    });
  }
  const VOID = /^(area|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/;
  class Nd {
    constructor(doc, tag, data) {
      this.doc = doc; this.tagName = tag; this.nodeType = tag ? 1 : 3; this.data = data;
      this.attrs = []; this.childNodes = []; this.parentNode = null; this.val = null;
      const st = { cssText: '', setProperty(k, v) { st[k] = v; } };
      this.style = st;
    }
    get children() { return this.childNodes.filter(c => c.nodeType === 1); }
    setAttribute(k, v) { const a = this.attrs.find(x => x[0] === k); if (a) a[1] = String(v); else this.attrs.push([k, String(v)]); this.doc.writes.push(this); this.doc.keys.push([this, k]); }
    getAttribute(k) { const a = this.attrs.find(x => x[0] === k); return a ? a[1] : null; }
    removeAttribute(k) { this.attrs = this.attrs.filter(x => x[0] !== k); this.doc.writes.push(this); this.doc.keys.push([this, k]); }
    hasAttribute(k) { return this.getAttribute(k) !== null; }
    cloneNode(deep) { const c = new Nd(this.doc, this.tagName, this.data); c.attrs = this.attrs.map(a => a.slice()); c.style.cssText = this.style.cssText; if (deep) this.childNodes.forEach(x => c.appendChild(x.cloneNode(true))); return c; }
    replaceChild(n, o) { const i = this.childNodes.indexOf(o); if (i < 0) throw new Error('fake DOM: not a child'); if (n.parentNode) n.parentNode.removeChild(n); this.childNodes[this.childNodes.indexOf(o)] = n; n.parentNode = this; o.parentNode = null; return o; }
    appendChild(c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; this.childNodes.push(c); return c; }
    removeChild(c) { this.childNodes = this.childNodes.filter(x => x !== c); c.parentNode = null; return c; }
    clear() { this.childNodes.forEach(c => { c.parentNode = null; }); this.childNodes = []; }
    get textContent() { return this.nodeType === 3 ? this.data : this.childNodes.map(c => c.textContent).join(''); }
    set textContent(s) { this.clear(); if (String(s) !== '') this.appendChild(new Nd(this.doc, null, String(s))); }
    set innerHTML(h) { this.clear(); parse(this, String(h)); }
    get value() { return this.val !== null ? this.val : this.getAttribute('value') || ''; }
    set value(v) { this.val = String(v); }
    get min() { return this.getAttribute('min'); }
    get max() { return this.getAttribute('max'); }
    get open() { return this.getAttribute('open') !== null; }
    set open(v) { if (v) this.setAttribute('open', ''); else this.removeAttribute('open'); }
    get hidden() { return this.getAttribute('hidden') !== null; }
    set hidden(v) { if (v) this.setAttribute('hidden', ''); else this.removeAttribute('hidden'); }
    get dataset() { const o = {}; this.attrs.forEach(([k, v]) => { if (k.indexOf('data-') === 0) o[k.slice(5).replace(/-(\w)/g, (m, c) => c.toUpperCase())] = v; }); return o; }
    get classList() {
      const list = () => (this.getAttribute('class') || '').split(/\s+/).filter(Boolean);
      const add = c => { if (!list().includes(c)) this.setAttribute('class', list().concat(c).join(' ')); }, remove = c => this.setAttribute('class', list().filter(x => x !== c).join(' '));
      return { contains: c => list().includes(c), add, remove, toggle: (c, on) => { on = on === undefined ? !list().includes(c) : !!on; if (on) add(c); else remove(c); return on; } };
    }
    querySelectorAll(sel) { const m = matcher(sel), out = []; (function walk(e) { e.childNodes.forEach(c => { if (c.nodeType === 1) { if (m(c)) out.push(c); walk(c); } }); })(this); return out; }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    closest(sel) { const m = matcher(sel); for (let e = this; e && e.nodeType === 1; e = e.parentNode) if (m(e)) return e; return null; }
    focus() {}
    addEventListener() {}
  }
  function parse(into, html) {
    const stack = [into], re = /<!--[\s\S]*?-->|<\/([\w-]+)\s*>|<([\w-]+)((?:\s+[^\s"'>\/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*(\/?)>|([^<]+)/g;
    for (let m; (m = re.exec(html));) {
      const top = stack[stack.length - 1];
      if (m[1]) { const i = stack.map(e => e.tagName).lastIndexOf(m[1].toLowerCase()); if (i > 0) stack.length = i; }
      else if (m[2]) {
        const e = new Nd(into.doc, m[2].toLowerCase());
        for (const a of m[3].matchAll(/([^\s"'>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) e.setAttribute(a[1], dec(a[2] != null ? a[2] : a[3] != null ? a[3] : a[4] != null ? a[4] : ''));
        top.appendChild(e);
        if (!m[4] && !VOID.test(e.tagName)) stack.push(e);
      } else if (m[5]) top.appendChild(new Nd(into.doc, null, dec(m[5])));
    }
    if (stack.length > 1) throw new Error('fake DOM: <' + stack[stack.length - 1].tagName + '> left open');
  }
  function makeDoc() {
    const doc = { writes: [], keys: [], readyState: 'complete', addEventListener() {} }; // keys: [element, attribute] per write
    doc.body = new Nd(doc, 'body');
    doc.createElement = t => new Nd(doc, String(t).toLowerCase());
    doc.createElementNS = (ns, t) => new Nd(doc, t);
    doc.getElementById = id => doc.body.querySelector('#' + id);
    doc.querySelector = s => doc.body.querySelector(s);
    return doc;
  }
  // the traj test's serialiser, so the engine's markup compares with its fixture
  const escA = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const ser = (e, skip) => (e.nodeType === 3 ? escA(e.data) : '<' + e.tagName + e.attrs.map(([k, v]) => ' ' + k + '="' + escA(v) + '"').join('')
    + (e.style.cssText ? ' style="' + escA(e.style.cssText) + '"' : '') + '>' + e.childNodes.filter(c => !skip.includes(c)).map(c => ser(c, skip)).join('') + '</' + e.tagName + '>');
  // frames run only when the test says, 120 ms apart
  function frames(ctx, reduced) {
    let id = 0, ts = 0;
    const q = new Map();
    ctx.requestAnimationFrame = cb => { q.set(++id, cb); return id; };
    ctx.cancelAnimationFrame = i => { q.delete(i); };
    ctx.matchMedia = m => ({ matches: !!reduced && m === '(prefers-reduced-motion: reduce)' });
    return {
      pending: () => q.size,
      step() { const cbs = [...q.values()]; q.clear(); ts += 120; cbs.forEach(cb => cb(ts)); },
      settle() { for (let k = 0; k < 20 && q.size; k++) this.step(); }
    };
  }
  /** Boot the REAL view on a page: the model, the engine (render() watched), the traj file, any extra files, then the view. */
  function bootPage(cfg, reduced, extra) {
    const doc = makeDoc(), ctx = { document: doc, console, location: { hash: '', search: '' }, HDLV2_HT: cfg };
    ctx.window = ctx;
    const F = frames(ctx, reduced), rootEl = doc.createElement('div');
    rootEl.setAttribute('id', 'hdlv2-ht-root-v2');
    doc.body.appendChild(rootEl);
    vm.runInNewContext(modelSrc, ctx);
    vm.runInNewContext(engineSrc, ctx);
    const calls = [], render = ctx.HDLTrajectoryChart.render;
    ctx.HDLTrajectoryChart.render = (el, o) => { calls.push(Object.assign({}, o)); return render(el, o); };
    vm.runInNewContext(trajSrc, ctx);
    (extra || []).forEach(s => vm.runInNewContext(s, ctx));
    vm.runInNewContext(viewSrc, ctx);
    const $ = s => rootEl.querySelector(s);
    return { ctx, doc, F, calls, $, cfg, root: rootEl, box: $('#htv2-traj-box'), T: ctx.HDLV2HealthspanTimelineTraj, V: ctx.HDLV2HealthspanTimelineV2, S: () => ctx.HDLV2HealthspanTimeline.state() };
  }
  const tryBoot = (cfg, reduced, extra) => { try { return { P: bootPage(cfg, reduced, extra) }; } catch (e) { return { err: e }; } };
  FAKE = { tryBoot, cfgOf: (...a) => cfgOf(...a), drawn: P => drawn(P), engineMd5: () => engineMd5(), ENGINE_MD5 };
  const cfgOf = (age, sex, r0, o) => JSON.parse(JSON.stringify(person(age, sex, r0, o).cfg));
  const optsOk = (o, age, r0) => !!o && Object.keys(o).sort().join() === 'agingRate,chronoAge,showBands,showProjections' && o.chronoAge === age && o.agingRate === r0 && o.showBands === true && o.showProjections === true;
  const named = P => ['user-line', 'optimistic-line', 'pessimistic-line'].map(k => { const e = P.box.querySelector('[data-hdl="' + k + '"]'); return e ? e.getAttribute('d') : 'none'; })
    .concat(P.box.querySelectorAll('[data-hdl="anchor-dot"]').map(c => c.getAttribute('cx') + ',' + c.getAttribute('cy'))).join('|');
  const drawn = P => P.box.childNodes.map(c => ser(c, P.box.querySelectorAll('[data-ht="new-path"],[data-ht="new-path-key"],[data-ht="new-path-label"]'))).join(''); // the engine's own markup
  const inside = (box, e) => { for (; e; e = e.parentNode) if (e === box) return true; return false; };
  const sumOf = P => { const e = P.$('#htv2-traj-sum'); return e ? e.textContent : null; };
  function wantSum(P) {
    const F = P.V.figures(), S = P.S();
    return 'Today\'s path at ' + F.r0.toFixed(2) + '×: ' + F.rtot.toFixed(0) + ' years, ' + F.ref[0].toFixed(0) + ' green.'
      + (S.mode === 'full' && Math.abs(F.r - F.r0) >= 0.005 ? ' New path at ' + F.r.toFixed(2) + '×' + (S.fs ? ' with future science' : '')
        + (P.cfg.model === 3 && S.delay > 0 && F.r < F.r0 ? ', starting in ' + S.delay + (S.delay === 1 ? ' year' : ' years') : '') // the model's rule 1
        + ': ' + F.tot.toFixed(0) + ' years left, ' + F.cur[0].toFixed(0) + ' of them green.' : '');
  }

  ok(!/id="htv2-traj"/.test(pages['buyer, model 2']), 'T without the chart engine on the page (its file did not load): no trajectory section, no empty box');

  // a buyer, model 2, 51, today's pace 1.00 (the fixture's second case)
  const a = tryBoot(cfgOf(51, 'M', 1.00)), A = a.P;
  ok(!!A && !!A.box, 'T the view boots on a page with the engine and draws #htv2-traj-box' + (a.err ? ': ' + a.err.message : ''));
  if (A && A.box) {
    const main = A.$('.htv2-main'), grid = A.$('.htv2-grid'), sec = A.$('#htv2-traj'), h = A.$('#htv2-traj-h');
    ok(!!main && main.children[0] === sec, 'H1 "Your trajectory" (#htv2-traj) is the first block of the main column');
    ok(!!grid && grid.children.length === 2 && grid.children[0].getAttribute('class') === 'htv2-side' && grid.children[1] === main, 'H1 the panel shares the grid with that column: beside the chart on a laptop, above it on a phone');
    const secs = A.root.querySelectorAll('section'), order = ['htv2-current', 'htv2-traj', 'htv2-shift', 'htv2-loved'].map(id => secs.indexOf(A.$('#' + id)));
    ok(order.every((x, i) => x >= 0 && (i === 0 || x > order[i - 1])), 'H1 Probable path, Your trajectory, Potential, Time with loved ones, in that order (' + order.join(', ') + ')');
    ok(!!h && h.tagName === 'h2' && h.textContent.trim() === 'Your trajectory' && h.parentNode.getAttribute('class') === 'htv2-head-row' && sec.getAttribute('aria-labelledby') === 'htv2-traj-h',
      'H1 the heading "Your trajectory" (h2) sits in a head row like the loved ones\' (room for the intro film beside it)');

    ok(A.calls.length === 1 && optsOk(A.calls[0], 51, 1), 'E1 the engine is drawn once, with the report\'s own options (' + JSON.stringify(A.calls) + ')');
    (fixture ? fixture.cases : []).forEach(c => {
      const b = c.chronoAge === 51 ? a : tryBoot(cfgOf(c.chronoAge, 'F', c.agingRate)), got = b.P ? drawn(b.P).replace(/(data-hdl="(?:green|red)-callout" opacity=)"1"/g, '$1"0"') : '';
      ok(got === c.html, `E1 age ${c.chronoAge}, pace ${c.agingRate.toFixed(2)}: the engine's markup on the page equals the 4c8a73e fixture byte for byte (the view's line and key aside, its callouts back at 0; ${got.length} chars)`);
    });
    const callouts = A.box.querySelectorAll('[data-hdl="green-callout"],[data-hdl="red-callout"]');
    ok(callouts.length === 2 && callouts.every(g => g.getAttribute('opacity') === '1'), 'T the engine\'s two callouts are made visible, as the old look does (the engine leaves them at 0 for the landing page\'s fade)');

    const svg0 = A.box.querySelector('svg'), line = A.box.querySelector('[data-ht="new-path"]'), key = A.box.querySelector('[data-ht="new-path-key"]'), lg = A.box.querySelector('[data-hdl="legend"]');
    const label0 = A.box.querySelector('[data-ht="new-path-label"]'), n0 = svg0.childNodes.length;
    ok(!!line && svg0.childNodes[n0 - 2] === line && svg0.childNodes[n0 - 1] === label0 && line.getAttribute('fill') === 'none' && line.getAttribute('stroke') === NEW && line.getAttribute('stroke-width') === '3' && A.box.querySelectorAll('[data-ht="new-path"]').length === 1,
      'T one new-path line, ' + NEW + ', 3 wide, no fill; it and then its label (plan 42) are the chart\'s last children');
    ok(!!key && !!lg && lg.children[lg.children.length - 1] === key && key.textContent === 'New path' && ser(key, []).includes('border-top:3px solid ' + NEW), 'T the legend ends with a "New path" item in the same colour');
    ok(!!line && line.getAttribute('d') === '' && A.F.pending() === 0, 'T1 at today\'s own pace there is no new path (empty d) and no frame runs');
    const sumEl = A.$('#htv2-traj-sum');
    ok(!!sumEl && sumEl.getAttribute('class') === 'htv2-sr' && sumEl.parentNode === sec && sumEl.getAttribute('aria-live') === null && sumEl.getAttribute('role') === null, 'T the summary is a visually hidden paragraph in the section, not a live region');
    ok(A.box.getAttribute('aria-hidden') === 'true', 'T the drawing is hidden from screen readers; the summary carries its figures');
    ok(sumOf(A) === wantSum(A), 'T the summary at today\'s pace: ' + sumOf(A));

    if (line) {
      const before = drawn(A), named0 = named(A), want = t => A.T.pathD(A.T.points(51, 1.00, t));
      const dot = () => { const d = A.box.querySelector('[data-hdl="anchor-dot"]'); return 'M' + (+d.getAttribute('cx')).toFixed(1) + ',' + (+d.getAttribute('cy')).toFixed(1) + ' '; };
      const preset = r => A.root.querySelectorAll('.htv2-preset').find(b => +b.dataset.r === r);
      const press = r => A.$('.htv2-presets').onclick({ target: preset(r).querySelector('b') });
      A.doc.writes.length = 0; A.doc.keys.length = 0;
      const rate = A.$('#htv2-rate');
      rate.value = '0.9'; rate.oninput();
      ok(A.F.pending() === 1 && line.getAttribute('d') === '', 'T2 the pace slider asks for one frame and draws nothing before it');
      A.F.settle();
      ok(want(0.9) !== '' && line.getAttribute('d') === want(0.9), 'T1 slider at 0.90×: the line is the traj file\'s for age 51, today\'s pace 1.00, target 0.90');
      ok(line.getAttribute('d').indexOf(dot()) === 0, 'T1 it starts at today\'s dot (' + dot().trim() + ')');
      ok(sumOf(A) === wantSum(A) && / New path at 0\.90×: \d+ years left, \d+ of them green\.$/.test(sumOf(A)), 'T the summary follows the slider: ' + sumOf(A));
      press(1.25); A.F.settle();
      ok(line.getAttribute('d') === want(1.25) && line.getAttribute('d').indexOf(dot()) === 0, 'T1 path button "Poor" 1.25×: the faster path, from today\'s dot');
      press(0.85); A.F.step(); press(0.7);
      ok(A.F.pending() === 1, 'T1 a path pressed mid-move takes over: one frame pending');
      A.F.settle();
      ok(line.getAttribute('d') === want(0.7), 'T1 path button "Optimal" 0.70×: the line ends on its own d');
      rate.value = '1'; rate.oninput(); A.F.settle(); // plan 45: no reset button; the slider back on today's pace
      ok(line.getAttribute('d') === '' && sumOf(A) === wantSum(A) && !/New path/.test(sumOf(A)), 'T1 the slider back at today\'s pace: the line folds away, the summary gives today\'s path only');
      rate.value = '0.8'; rate.oninput(); A.F.settle();
      const fsEl = A.$('#htv2-fs'), keep = line.getAttribute('d'), w0 = A.doc.writes.length;
      fsEl.value = '100'; fsEl.oninput();
      ok(keep === want(0.8) && A.F.pending() === 0 && line.getAttribute('d') === keep && !A.doc.writes.slice(w0).includes(line), 'T1 future science "wild": the line stays as it is, no frame, nothing written to it');
      ok(/ New path at 0\.80× with future science: /.test(sumOf(A)) && sumOf(A) === wantSum(A), 'T the summary says when the new path\'s figures include future science');
      fsEl.value = '0'; fsEl.oninput();
      ok(A.calls.length === 1 && A.box.querySelector('svg') === svg0, 'T4 no move drew the engine again (one render call, the same svg)');
      ok(named(A) === named0, 'T4 the history line d, today\'s dot cx/cy and the two projection lines are byte-identical to the first render');
      ok(drawn(A) === before, 'T4 every element the engine drew is byte-identical to the first render (' + before.length + ' chars)');
      // plan 42: the box's class and the label's place and display are the view's own too; nothing else is written
      const LABEL_KEYS = ['x', 'y', 'x1', 'y1', 'x2', 'y2', 'display'];
      const stray = A.doc.keys.filter(([e, k]) => inside(A.box, e) && !(e === line && k === 'd') && !(e === A.box && k === 'class') && !(inside(label0, e) && LABEL_KEYS.includes(k)));
      ok(!stray.length, 'T4 every write inside the chart is the new path\'s d, the box\'s class or the label\'s place and display (' + A.doc.writes.filter(e => e === line).length + ' to the line, ' + stray.length + ' elsewhere: ' + stray.map(([e, k]) => e.tagName + '.' + k).join(', ') + ')');
    }
  }

  // a buyer, model 3, reduced motion
  const b = tryBoot(cfgOf(45, 'F', 1.20, { model: 3 }), true), B = b.P;
  ok(!!B && !!B.box, 'T model 3 with reduced motion boots and draws the chart' + (b.err ? ': ' + b.err.message : ''));
  if (B && B.box && B.box.querySelector('[data-ht="new-path"]')) {
    const line = B.box.querySelector('[data-ht="new-path"]'), want = t => B.T.pathD(B.T.points(45, 1.20, t)), before = drawn(B), named0 = named(B);
    const rate = B.$('#htv2-rate');
    rate.value = '0.85'; rate.oninput();
    ok(B.F.pending() === 0 && line.getAttribute('d') === want(0.85), 'T2 reduced motion: the slider sets the line at once, no frame');
    const keep = line.getAttribute('d'), w0 = B.doc.writes.length;
    B.$('#htv2-wgrid').onclick({ target: B.root.querySelectorAll('.htv2-wbtn').find(x => x.dataset.d === '5') });
    ok(B.S().delay === 5 && B.F.pending() === 0 && line.getAttribute('d') === keep && !B.doc.writes.slice(w0).includes(line), 'T1 the wait "5 years" (model 3): the line stays as it is, nothing written to it');
    ok(sumOf(B) === wantSum(B) && /^Today's path at 1\.20×: \d+ years, \d+ green\. New path at 0\.85×, starting in 5 years: \d+ years left, \d+ of them green\.$/.test(sumOf(B)), 'T the summary names the wait its figures include (model 3): ' + sumOf(B));
    rate.value = '1.3'; rate.oninput();
    ok(sumOf(B) === wantSum(B) && / New path at 1\.30×: /.test(sumOf(B)) && !/starting in/.test(sumOf(B)), 'T a faster path ignores the wait (the model\'s rule 1), so the summary does not name it: ' + sumOf(B));
    B.$('.htv2-presets').onclick({ target: B.root.querySelectorAll('.htv2-preset').find(x => +x.dataset.r === 1) });
    ok(B.F.pending() === 0 && line.getAttribute('d') === want(1), 'T2 reduced motion: a path button sets the line at once');
    rate.value = '1.2'; rate.oninput();
    ok(B.F.pending() === 0 && line.getAttribute('d') === '', 'T2 reduced motion: the slider back at today\'s pace removes the line at once');
    ok(B.calls.length === 1 && named(B) === named0 && drawn(B) === before, 'T4 model 3, reduced motion: the engine is untouched after every move');
  }

  // the free view (and P7's open page): today's curve only; the visitor's own fields redraw it
  const c = tryBoot(Object.assign(cfgOf(51, 'F', 1.00, { mode: 'preview' }), { you: undefined })), C = c.P; // the open page, no person (plan 54, E1)
  ok(!!C && !!C.box, 'T the free view boots and draws the chart' + (c.err ? ': ' + c.err.message : ''));
  if (C && C.box) {
    const today = () => !!C.box.querySelector('svg') && !!C.box.querySelector('[data-hdl="user-line"]') && !C.box.querySelector('[data-ht="new-path"]') && !C.box.querySelector('[data-ht="new-path-key"]') && !/New path/.test(C.box.textContent);
    ok(today(), 'T3 the free view: today\'s curve, no new-path line, no "New path" key');
    ok(sumOf(C) === wantSum(C) && !/New path/.test(sumOf(C)), 'T3 the summary gives today\'s path only: ' + sumOf(C));
    const rate = C.$('#htv2-rate');
    rate.value = '0.8'; rate.oninput();
    ok(C.F.pending() === 0 && today() && sumOf(C) === wantSum(C) && !/New path/.test(sumOf(C)), 'T3 the free view: a pace move (before the panel is locked) draws no new path');
    const svg1 = C.box.querySelector('svg'), born = C.$('#htv2-y-born');
    born.value = String(M.NOW_Y - 60); born.onchange({ target: born });
    ok(C.calls.length === 2 && optsOk(C.calls[1], 60, 1) && C.box.querySelector('svg') !== svg1 && today(), 'T the open page: a new year of birth draws the chart again at the new age (60)');
    const r0 = C.$('#htv2-y-rate0');
    r0.value = '1.30'; r0.onchange({ target: r0 });
    ok(C.calls.length === 3 && optsOk(C.calls[2], 60, 1.3) && today(), 'T the open page: a new pace of ageing draws the chart again at that pace (1.30)');
    const nm = C.$('#htv2-y-name'), sx = C.$('#htv2-y-sex');
    nm.value = 'Ana'; nm.onchange({ target: nm }); sx.value = 'M'; sx.onchange({ target: sx });
    ok(C.calls.length === 3, 'T the open page: the name and the sex do not draw the chart again (the engine has no input for them)');
    ok(sumOf(C) === wantSum(C), 'T the summary follows the open page\'s fields: ' + sumOf(C));
  }

  // the stylesheet: the column's width on every screen, a summary hidden from sight only, no rail
  const tb = body(desk, '.htv2-traj-box svg');
  ok(/(^|;)\s*display:\s*block/.test(tb) && /(^|;)\s*width:\s*100%/.test(tb) && /(^|;)\s*height:\s*auto/.test(tb), 'T the chart takes the main column\'s width and scales by its viewBox');
  ok(/(^|;)\s*min-width:\s*0/.test(body(desk, '.htv2-main')) && !/min-width:\s*[1-9]/.test(body(desk, '.htv2-traj-box') + body(phone, '.htv2-traj-box')), 'T no sideways scroll at 390 px: the column may shrink (min-width:0) and the chart sets no minimum width');
  const sr = body(desk, '.htv2-sr');
  ok(/position:\s*absolute/.test(sr) && /width:\s*1px/.test(sr) && /height:\s*1px/.test(sr) && /overflow:\s*hidden/.test(sr) && /clip-path:\s*inset\(50%\)/.test(sr) && !/display:\s*none/.test(sr), 'T .htv2-sr hides the summary from sight only: screen readers still read it');
  ok(!/border-(left|right|top|bottom)\s*:/.test(body(desk, '.htv2-traj-box') + body(desk, '#htv2-traj')), 'T no accent rail on the chart');
  ok(engineMd5() === ENGINE_MD5, 'T4 ' + ENGINE + ' md5 is still ' + ENGINE_MD5);
}

/* ---------- V. the section videos (rows 6, 7, 8, 28; plan A5; addendum 7, 13) ---------- */
{
  const investSrc = read('assets/js/hdlv2-healthspan-timeline-invest.js');
  const ID = 'AbCdEfGh_-1'; // made up, in a YouTube id's shape
  const PIC = 'https://example.test/wp-content/plugins/hdl-longevity-v2/assets/images/film-cover.jpg';
  const KEYS = ['intro', 'probable', 'potential', 'loved', 'invest', 'panel'];
  const PLAYER = id => 'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1&playsinline=1&rel=0&cc_load_policy=1';
  // each film is named for its section by the section's heading; the intro, for the page, in the mock-up's words (L442)
  const NAMES = { intro: 'how to use your timeline', probable: 'Probable path', potential: 'Potential', loved: 'Time with loved ones', invest: 'Invest a little now, or a lot later', panel: 'Change your numbers' };
  const HEAD = { intro: 'htv2-traj-h', probable: 'htv2-current-h', potential: 'htv2-shift-h', loved: 'htv2-loved-h', invest: 'htv2-invest-h', panel: 'htv2-side-h' };
  // what comes straight after each film: the rest of its heading row, then the section's body (the part redraws rewrite)
  const NEXT = { intro: '</div><p class="htv2-sr" id="htv2-traj-sum">', probable: '</div><p class="htv2-lead">The path your current data', potential: '</div><p class="htv2-lead">No guarantees',
    loved: '<button type="button" class="ht-btn htv2-edit"', invest: '</div><div class="htv2-inv-key">', panel: '<p class="htv2-hint" id="htv2-facts-line">' }; // plan 46: the facts line comes before the hint
  const ALL = Object.fromEntries(KEYS.map(k => [k, { id: ID }]));
  // the page as a string, with the invest section and a chart engine on it (the trajectory prints only then); no root, no boot
  const vctx = { document: { getElementById: () => null, querySelector: () => null, readyState: 'complete', addEventListener() {} }, console, location: { hash: '', search: '' }, HDLTrajectoryChart: {} };
  vctx.window = vctx;
  [modelSrc, investSrc, viewSrc].forEach(s => vm.runInNewContext(s, vctx));
  const VM = vctx.HDLV2HealthspanTimeline, VV = vctx.HDLV2HealthspanTimelineV2, VI = vctx.HDLV2HealthspanTimelineInvest;
  const vcfg = (films, mode) => {
    const c = { mode: mode || 'full', model: 2, show_science: true, title: 'Healthspan Timeline', offer: OFFER, store: 'hs-state-7', you: { name: 'Kim', born: VM.NOW_Y - 51, sex: 'F', bio: 56.1, rate0: 1.1, life_scores: [] } };
    if (films !== undefined) c.films = films;
    return JSON.parse(JSON.stringify(c));
  };
  const vpage = (films, mode) => { const c = vcfg(films, mode); VV.use(VM.reset(c), c); return VV.pageHtml(c); };
  // plan 45: each film is a button; the player is the page's one dialog
  const filmsOf = h => [...h.matchAll(/<button type="button" class="htv2-film(?: htv2-film-intro)?" data-film="[a-z]+" aria-haspopup="dialog">[\s\S]*?<\/button>/g)].map(m => ({ html: m[0], at: m.index }));
  const nameOf = f => (f.html.match(/<span class="htv2-sr">Watch me: the video for ([^<]*)<\/span>/) || [])[1];
  const attr = (tag, n) => (tag.match(new RegExp('\\s' + n + '="([^"]*)"')) || [])[1];
  ok(!!(VM && VV && VI) && VI.html.length === 0, 'V the model, the invest section and the view load; the section\'s html() still takes no input');
  ok(!!VI && VI.FILM_SLOT === '<!--htv2-film-->' && /<div class="htv2-head-row"><h2 id="htv2-invest-h">[\s\S]*?<\/h2><!--htv2-film--><\/div>/.test(VI.html()), 'V the invest section\'s heading sits in a heading row with one film slot');

  // V1: one good id per section
  const P1 = vpage(Object.assign({}, ALL, { intro: { id: ID, image: PIC } })), F1 = filmsOf(P1), HS = headings(P1);
  ok(F1.length === 6, 'V1 a good id for each of the six sections: six videos (' + F1.length + ')');
  KEYS.forEach(k => {
    const f = F1.find(x => nameOf(x) === NAMES[k]);
    ok(!!f, `V1 ${k}: a video named "${NAMES[k]}"`);
    if (!f) return;
    const h = f.html, before = P1.slice(0, f.at), h2 = before.lastIndexOf('<h2 id="');
    ok(before.endsWith('</h2>') && before.startsWith('<h2 id="' + HEAD[k] + '"', h2), `V1 ${k}: right after its heading (#${HEAD[k]})`);
    ok(k === 'intro' || HS.some(x => x.id === HEAD[k] && x.words === NAMES[k]), `V1 ${k}: its name is its section's heading`);
    ok((k === 'panel' || before.slice(0, h2).endsWith('<div class="htv2-head-row">')) && P1.startsWith(NEXT[k], f.at + h.length),
      k === 'panel' ? 'V1 panel: under the panel\'s title, before its facts line and hint (plan 46)' : `V1 ${k}: in its heading's own row, before the section's body`);
    ok((k === 'intro') === h.startsWith('<button type="button" class="htv2-film htv2-film-intro"'), `V1 ${k}: ${k === 'intro' ? 'the larger picture (htv2-film-intro)' : 'the small picture'}`);
    ok(h.startsWith('<button type="button" class="htv2-film' + (k === 'intro' ? ' htv2-film-intro' : '') + '" data-film="' + k + '" aria-haspopup="dialog">'), `V1 ${k}: a button that opens the page's video dialog (plan 45)`);
    const sum = (h.match(/^<button[^>]*>([\s\S]*?)<\/button>$/) || [])[1] || '';
    ok(!/<(a|button|input|select|textarea|iframe)[\s>]|tabindex/.test(sum), `V1 ${k}: the button is the only control: Tab reaches it, Enter or Space presses it, nothing focusable inside`);
    ok(sum.includes('<span class="htv2-sr">Watch me: the video for ' + NAMES[k] + '</span>'), `V1 ${k}: screen readers hear "Watch me: the video for ${NAMES[k]}" (the Close button is the dialog's own)`);
    ok(/<svg aria-hidden="true" focusable="false"/.test(sum), `V1 ${k}: the play mark is hidden from screen readers`);
    ok(k === 'intro' ? sum.startsWith('<span class="htv2-film-pic"><img src="' + PIC + '" alt=""') : sum.startsWith('<span class="htv2-film-pic htv2-film-plain"><svg ') && !/<img/.test(sum),
      `V1 ${k}: ${k === 'intro' ? 'the stored picture, alt=""' : 'no stored picture: the plain play card, nothing fetched'}`);
    ok(!/<iframe|data-src|youtube/.test(h), `V1 ${k}: the button holds no player and no address: the film's address is made on the press (plan 45)`);
  });
  const dlgs = P1.match(/<dialog [^>]*>[\s\S]*?<\/dialog>/g) || [], fr = ((dlgs[0] || '').match(/<iframe [^>]*><\/iframe>/) || [''])[0];
  ok(dlgs.length === 1 && /\sallowfullscreen[\s>]/.test(fr) && /autoplay/.test(attr(fr, 'allow') || '') && /encrypted-media/.test(attr(fr, 'allow') || '') && attr(fr, 'referrerpolicy') === 'strict-origin-when-cross-origin' && !/\ssrc=/.test(fr),
    'V1 the page\'s one player (plan 45: in its dialog) may go full screen and plays on the press; no src before it');
  const addrs = [...P1.matchAll(/\s(?:src|href|poster|srcset)="([^"]*)"/g)].map(m => m[1]);
  ok(addrs.length > 0 && addrs.every(s => !/youtube|youtu\.be|ytimg|googlevideo/i.test(s)), 'V1 nothing on the page points at the video host before a press: no src, href, poster or srcset (' + addrs.length + ' addresses read)');
  ok(!/youtube/.test(P1), 'V1 the page never names the video host before a press (plan 45: not even in a data-src)');
  ok(!/ytimg|img\.youtube|hqdefault|maxresdefault|\/vi\//.test(viewSrc), 'V1 the view never makes a YouTube thumbnail address');
  ok(!/<!--htv2-film-->/.test(P1) && !/<!--htv2-film-->/.test(vpage(undefined)), 'V1 the invest section\'s slot is filled or emptied, never left in the page');
  const ev = vpage({ potential: { id: ID, image: 'https://example.test/a.jpg" onerror="alert(1)' } });
  ok(!/onerror="/.test(ev) && ev.includes('src="https://example.test/a.jpg&quot; onerror=&quot;alert(1)"'), 'V1 the picture\'s address is escaped: it cannot leave its attribute');
  ['http://example.test/a.jpg', 'javascript:alert(1)', '//example.test/a.jpg', 'assets/images/a.jpg', '', 42].forEach(img => {
    const f = filmsOf(vpage({ potential: { id: ID, image: img } }))[0];
    ok(!!f && !/<img/.test(f.html) && /htv2-film-pic htv2-film-plain/.test(f.html), 'V1 a picture that is not an https address (' + JSON.stringify(img) + '): the plain play card');
  });

  // V2: no good id, no video, no empty space
  const none = vpage(undefined);
  [{}, null, 'x', [ID], { hero: { id: ID } }, { intro: { id: 'AbCdEfGh_-' } }, { probable: { id: ID + 'x' } }, { potential: { id: 'AbCd fGh_-1' } }, { loved: { id: '<i>AbCdEf</i>' } },
    { invest: { id: 12345678901 } }, { panel: { id: ID + '\n' } }, { intro: { image: PIC } }, { potential: ID }, { loved: { id: 'https://youtu.be/' + ID } }]
    .forEach(b => ok(vpage(b) === none, 'V2 no good id (' + JSON.stringify(b) + '): no video, no empty space: the page byte for byte the page without films'));
  const two = filmsOf(vpage({ potential: { id: ID }, loved: { id: 'nope' }, panel: { id: ID } }));
  ok(two.length === 2 && two.map(nameOf).join() === 'Change your numbers,Potential', 'V2 only the sections with a good id get a video (' + two.map(nameOf).join(', ') + ')');

  // V1 on a booted page: the press loads the film, a redraw leaves it playing, closing stops it
  const vb = FAKE ? FAKE.tryBoot(vcfg(ALL), false, [investSrc]) : { err: new Error('T did not run') }, VB = vb.P;
  ok(!!VB, 'V the view boots with six films' + (vb.err ? ': ' + vb.err.message : ''));
  if (VB) {
    // plan 45: this file's small DOM has no <dialog>; its two calls are stood in here (test-call-1206.js runs them as the browser does)
    const dlg = VB.$('#htv2-film-dlg'), btns = () => VB.root.querySelectorAll('.htv2-film'), players = () => VB.root.querySelectorAll('iframe'), b0 = btns();
    if (dlg) { dlg.showModal = function () { this.setAttribute('open', ''); }; dlg.close = function () { this.removeAttribute('open'); this.onclose(); }; }
    ok(!!dlg && b0.length === 6 && b0.every(b => typeof b.onclick === 'function'), 'V1 every film answers its own press, which a click, Enter and Space all fire');
    ok(players().length === 1 && !players()[0].hasAttribute('src'), 'V1 one player on the page; before any press it has no address');
    const pot = b0.find(b => b.querySelector('.htv2-sr').textContent === 'Watch me: the video for Potential'), fr = dlg && dlg.querySelector('iframe');
    if (pot && dlg) {
      pot.onclick();
      ok(fr.getAttribute('src') === PLAYER(ID) && dlg.open && fr.getAttribute('title') === 'Video: Potential', 'V1 pressing "Potential" opens the dialog and gives its player the film\'s address: the film starts');
      const rate = VB.$('#htv2-rate'), fsEl = VB.$('#htv2-fs');
      rate.value = '0.9'; rate.oninput();
      VB.$('.htv2-presets').onclick({ target: VB.root.querySelectorAll('.htv2-preset').find(b => +b.dataset.r === 0.7).querySelector('b') });
      fsEl.value = '60'; fsEl.oninput();
      rate.value = '1.1'; rate.oninput();
      ok(btns().every((b, i) => b === b0[i]) && dlg.querySelector('iframe') === fr && fr.getAttribute('src') === PLAYER(ID), 'V1 the open film keeps playing through the pace slider, a path button, future science and the slider back at today\'s pace');
      dlg.close();
      const fr2 = dlg.querySelector('iframe');
      ok(fr.parentNode === null && !!fr2 && fr2 !== fr && !fr2.hasAttribute('src') && !dlg.open, 'V1 closing swaps in an empty player: the film stops');
      pot.onclick();
      ok(fr2.getAttribute('src') === PLAYER(ID), 'V1 pressing it again plays it again');
      dlg.close();
    }
  }

  // V3: the free view shows and plays every film, outside anything veiled
  const free = filmsOf(vpage(ALL, 'preview'));
  ok(free.length === 6, 'V3 the free view (preview) prints every film (' + free.length + ')');
  const fb = FAKE ? FAKE.tryBoot(vcfg(ALL, 'preview'), false, [investSrc]) : { err: new Error('T did not run') }, FB = fb.P;
  ok(!!FB, 'V3 the free view boots' + (fb.err ? ': ' + fb.err.message : ''));
  if (FB) {
    const dets = FB.root.querySelectorAll('.htv2-film'), fdlg = FB.$('#htv2-film-dlg');
    const veiled = e => { for (let a = e; a && a !== FB.root; a = a.parentNode) if (a.getAttribute('inert') !== null || a.getAttribute('aria-hidden') === 'true' || / htv2-blur /.test(' ' + (a.getAttribute('class') || '') + ' ')) return true; return false; };
    ok(dets.length === 6 && !dets.some(veiled) && !!fdlg && !veiled(fdlg), 'V3 all six films and the dialog, none inside a blurred, inert or hidden part');
    if (fdlg) fdlg.showModal = function () { this.setAttribute('open', ''); };
    const pr = dets.find(d => d.querySelector('.htv2-sr').textContent === 'Watch me: the video for Probable path');
    if (pr && fdlg) pr.onclick();
    ok(!!pr && !!fdlg && fdlg.querySelector('iframe').getAttribute('src') === PLAYER(ID), 'V3 a free visitor can play a film');
  }

  // the stylesheet: the Stage 1 guide's way in the page's tokens
  const vr = sel => body(desk, sel), sumCss = vr('.htv2-film');
  ok(/(^|;)\s*border:\s*0/.test(sumCss) && /(^|;)\s*background:\s*none/.test(sumCss), 'V1 the button has no frame of its own: the picture and its play mark are the control (plan 45)');
  ok(/(^|;)\s*min-height:\s*44px/.test(sumCss) && /(^|;)\s*cursor:\s*pointer/.test(sumCss), 'V1 the control is at least 44px tall');
  ok(/(^|;)\s*margin-right:\s*auto/.test(vr('.htv2-head-row .htv2-film')), 'V1 in a heading row the film sits right after the heading; the row\'s buttons stay at its end');
  ok(!/\.htv2-film\[open\]|htv2-film-off|\.htv2-film iframe/.test(css), 'V1 nothing opens in the row any more: the film plays in the dialog (plan 45)');
  const ifr = vr('.htv2-dlg iframe');
  ok(/(^|;)\s*width:\s*100%/.test(ifr) && /(^|;)\s*height:\s*100%/.test(ifr) && /(^|;)\s*border:\s*0/.test(ifr),
    'V1 the player fills the dialog\'s frame, which takes the film\'s own shape (plan 45; test-call-1206.js V2)');
  const wOf = s => +((vr(s).match(/(?:^|;)\s*width:\s*(\d+)px/) || [])[1] || 0);
  ok(wOf('.htv2-film-pic') >= 96 && wOf('.htv2-film-intro .htv2-film-pic') > wOf('.htv2-film-pic') && wOf('.htv2-film-intro .htv2-film-pic') <= 200, 'V1 a small picture (' + wOf('.htv2-film-pic') + 'px), the intro\'s a little larger (' + wOf('.htv2-film-intro .htv2-film-pic') + 'px)');
  const NAVY = tok('v2-navy'), WHITE = tok('v2-white');
  ok(/(^|;)\s*background:\s*var\(--v2-navy\)/.test(vr('.htv2-film-plain')) && /(^|;)\s*fill:\s*var\(--v2-white\)/.test(vr('.htv2-film-pic path')) && isHex(NAVY) && isHex(WHITE) && ratio(WHITE, NAVY) >= 3,
    'V1 the plain play card: the page\'s navy, a white play mark (' + shown(WHITE, NAVY) + ')');
  ok(/(^|;)\s*fill:\s*var\(--ht-red\)/.test(vr('.htv2-film-pic circle')) && !/fill-opacity/.test(vr('.htv2-film-pic circle')), 'V1 the play mark sits on a solid red disc, the page\'s own --ht-red (plan 54, D3)');
  const RED = tok('v2-r');
  ok(vr('.htv2-film-plain circle') === '' && isHex(RED) && ratio(WHITE, RED) >= 3, 'V1 the plain card keeps the same red disc, and the white triangle is >= 3:1 on it (' + shown(WHITE, RED) + '; plan 54, D3)');
  const band = ((read('assets/css/hdlv2-healthspan-timeline-invest.css').match(/--inv-band:\s*(#[0-9a-f]{6})/i) || [])[1] || '').toLowerCase(), BTN = tok('v2-btn');
  const grounds = ['v2-white', 'v2-band-shift', 'v2-band-loved', 'v2-off'].map(tok).concat(band);
  ok(/class="ht-btn htv2-dlg-x">Close the video</.test(viewSrc) && isHex(BTN) && ratio(WHITE, BTN) >= 4.5 && grounds.every(g => isHex(g)), 'V1 "Close the video" is the page\'s own button in the dialog, white on the buttons\' colour (' + shown(WHITE, BTN) + '; plan 45)');
  const filmRules = desk.concat(phone).filter(r => /htv2-film/.test(r.sel)).map(r => r.body).join(';');
  ok(filmRules.length > 0 && !/border-(left|right|top|bottom)\s*:/.test(filmRules) && !/transition|animation/.test(filmRules) && !/outline:\s*(none|0)/.test(filmRules), 'V1 no rail, no motion (nothing to calm under reduced motion), and the page\'s own keyboard ring on the films');
}

/* ---------- P. the free view: one veil, one pop-up (rows 26-30; plan A8; addendum 2, 4, 5, 6; P1-P7, T3, V3) ---------- */
{
  const investSrc = read('assets/js/hdlv2-healthspan-timeline-invest.js');
  const ID = 'AbCdEfGh_-1'; // made up, in a YouTube id's shape
  const FILMS = Object.fromEntries(['intro', 'probable', 'potential', 'loved', 'invest', 'panel'].map(k => [k, { id: ID }]));
  const ROW30 = paid => 'Get the ' + paid + ' plus the Timeline to get a much clearer idea of your different future possible paths.';
  const GO30 = paid => 'Take me to the ' + paid + ' plus Timeline';
  // each lock array as the server sends it, `kind` included; made-up amounts and addresses
  const LOCK = {
    full: { line: 'Your loved ones unlock with the full report (today $123).', button: 'Get the full report', url: 'https://example.test/full-report', kind: 'full' },
    upgrade: { line: 'Your loved ones unlock with the Timeline upgrade: $45 until 9 December 2026.', button: 'Upgrade for $45', url: 'https://buy.example.test/upgrade', kind: 'upgrade' },
    wait: { line: 'Your Full Report is being written. Your loved ones unlock the moment it lands.', wait: true, kind: 'wait' },
    none: { line: 'Your loved ones unlock with the full report.', kind: 'none' }
  };
  // a free page with every block that must stay clear: films, the invest section, the card, the notes
  const pcfg = (offer, o) => JSON.parse(JSON.stringify(Object.assign({ mode: 'preview', model: 2, show_science: true, title: 'Healthspan Timeline', offer: offer, partner_line: 'p', films: FILMS, notes: true,
    close: { url: 'https://example.test/comprehensive', price: '$123', was: '$456' }, you: { name: 'Kim', born: M.NOW_Y - 51, sex: 'F', bio: 56.1, rate0: 1.1, life_scores: [] } }, o || {})));
  const spage = (offer, o) => { const c = pcfg(offer, o); V.use(M.reset(c), c); return V.pageHtml(c); };
  const popOf = h => { const m = h.match(/<div class="htv2-pop"><div class="htv2-pop-card"><p>([\s\S]*?)<\/p>([\s\S]*?)<\/div><\/div>/); return m ? { words: text(m[1]).trim(), btn: m[2] } : null; };
  const btnOf = b => { const m = b.match(/^<a class="ht-btn" href="([^"]*)" target="_blank" rel="noopener noreferrer">([^<]*)<\/a>$/); return m ? { href: m[1].replace(/&amp;/g, '&'), words: text(m[2]).trim() } : null; };
  const VEIL = /class="[^"]*\bhtv2-veil\b[^"]*" aria-hidden="true" inert>/g;
  /** The pop-up's words and its button ([words, href]) or none (null), for one lock array. */
  const say = (label, offer, o, words, btn) => {
    const h = spage(offer, o), p = popOf(h), b = p && p.btn ? btnOf(p.btn) : null;
    ok(!!p && p.words === words && (btn ? !!b && b.words === btn[0] && b.href === btn[1] : p.btn === ''),
      label + ': "' + (p ? p.words : 'no pop-up') + '"' + (b ? ' + "' + b.words + '" to ' + b.href : p && p.btn ? ' + a button that is not the pop-up\'s' : ', no button'));
    return h;
  };

  let h = say('P1 Stage-1-only (kind full): row 30\'s words and button, to the offer link', LOCK.full, null, ROW30('Full Report'), [GO30('Full Report'), LOCK.full.url]);
  ok(!h.includes(LOCK.full.line) && !h.includes(M.lockHtml(LOCK.full)) && !/class="htv2-lock"|htv2-blur/.test(h), 'P1 today\'s lock box and its line are gone (row 29)');
  ok((h.match(VEIL) || []).length === 4 && (h.match(/class="htv2-pop"/g) || []).length === 1, 'P1 four veiled parts (plan 45: the loved ones\' boxes the fourth), one pop-up');
  say('P1 report names on: the words and the button name the same report (addendum 4)', LOCK.full, { report_names: { paid: 'Longevity Report' } }, ROW30('Longevity Report'), [GO30('Longevity Report'), LOCK.full.url]);
  say('P1 an older server\'s data (no kind): the line and button it sends', OFFER, null, OFFER.line, [OFFER.button, OFFER.url]);
  say('P1 no offer at all: row 30\'s words, no button', undefined, null, ROW30('Full Report'), null);
  h = say('P2 a buyer without the Timeline (kind upgrade): today\'s line and button', LOCK.upgrade, null, LOCK.upgrade.line, [LOCK.upgrade.button, LOCK.upgrade.url]);
  ok(h.split(LOCK.upgrade.line).length === 2 && !/much clearer idea|Take me to/.test(h) && !h.includes(M.lockHtml(LOCK.upgrade)) && (h.match(VEIL) || []).length === 4, 'P2 the line once, in the pop-up; no row 30 words; no lock box; the same veil');
  say('P2 the Timeline line with no link: the words only', { line: 'Your loved ones unlock with the Healthspan Timeline.', kind: 'upgrade' }, null, 'Your loved ones unlock with the Healthspan Timeline.', null);
  say('P2 an upgrade link that is not https: no button', Object.assign({}, LOCK.upgrade, { url: 'http://buy.example.test/upgrade' }), null, LOCK.upgrade.line, null);
  const ev = spage({ line: '<img src=x onerror=alert(1)>', button: '<b>Go</b>', url: 'https://example.test/a" onmouseover="alert(1)', kind: 'upgrade' });
  ok(!/<img|<b>Go|onmouseover="/.test(ev) && ev.includes('&lt;img src=x onerror=alert(1)&gt;') && ev.includes('href="https://example.test/a&quot; onmouseover=&quot;alert(1)"'), 'P2 the line, the button and the link are escaped');
  h = say('P5 a buyer waiting for the report (kind wait): the waiting line, no button', LOCK.wait, { wait_line: LOCK.wait.line }, LOCK.wait.line, null);
  ok(!/much clearer idea|Take me to/.test(h) && (h.match(VEIL) || []).length === 4, 'P5 no row 30 words; the veil stays');
  say('P5 a waiting buyer\'s data with a button and a link: still no buy button', Object.assign({}, LOCK.wait, { button: 'Get the full report', url: LOCK.full.url }), null, LOCK.wait.line, null);
  say('P6 no offer link (kind none): row 30\'s words, no button', LOCK.none, null, ROW30('Full Report'), null);
  ['http://example.test/full-report', 'javascript:alert(1)', '//example.test/full-report', ''].forEach(u =>
    say('P6 kind full with the link ' + JSON.stringify(u) + ': the words only', Object.assign({}, LOCK.full, { url: u }), null, ROW30('Full Report'), null));
  ['model 2', 'model 3'].forEach(m => {
    const f = spage(LOCK.full, { mode: 'full', model: m === 'model 3' ? 3 : 2 });
    ok(!/htv2-veil|htv2-pop|htv2-lockwrap|\sinert[\s>]/.test(f) && f.includes('<div class="htv2-others">'), 'P3/P4 a buyer, or a practitioner\'s own client (the server sends full), ' + m + ': no veil, no pop-up, nothing inert');
  });
  const m3 = spage(LOCK.full, { model: 3 }), side = m3.slice(m3.indexOf('<aside class="htv2-side"'), m3.indexOf('</aside>')), sv3 = side.indexOf('<div class="htv2-veil" aria-hidden="true" inert>');
  ok(sv3 > side.indexOf('id="htv2-side-h"') && sv3 < side.indexOf('id="htv2-rate"') && sv3 < side.indexOf('id="htv2-wait"') && sv3 < side.indexOf('id="htv2-fs"'), 'P1 model 3: "What if you wait?" and future science sit under the panel\'s veil with the pace');

  // on a booted page, every free state
  const STATES = { 'P1 Stage-1-only': [LOCK.full], 'P2 a buyer without the Timeline': [LOCK.upgrade], 'P5 a waiting buyer': [LOCK.wait, { wait_line: LOCK.wait.line }], 'P6 no link': [LOCK.none], 'P7 the open page': [LOCK.full, { you: [] }] };
  const isVeil = e => (' ' + (e.getAttribute('class') || '') + ' ').includes(' htv2-veil ');
  const above = (P, e, test) => { for (let a = e; a && a !== P.root; a = a.parentNode) if (test(a)) return true; return false; };
  const shut = (P, e) => above(P, e, a => isVeil(a) || a.getAttribute('inert') !== null);
  // clear: not veiled, inert or hidden from screen readers (itself or above), and nothing inside veiled or inert
  const clear = (P, e) => !!e && !shut(P, e) && !above(P, e, a => a.getAttribute('aria-hidden') === 'true') && !e.querySelectorAll('[inert]').length && !e.querySelectorAll('.htv2-veil').length;
  const tabOrder = P => P.root.querySelectorAll('a, button, input, select, textarea, summary').filter(e => !shut(P, e) && !above(P, e, a => a.getAttribute('hidden') !== null) && !(e.tagName === 'a' && !e.hasAttribute('href')));
  const boots = {};
  Object.keys(STATES).forEach(name => {
    const b = FAKE ? FAKE.tryBoot(pcfg(STATES[name][0], STATES[name][1]), false, [investSrc]) : { err: new Error('T did not run') }, P = b.P;
    ok(!!P, name + ': the free view boots' + (b.err ? ': ' + b.err.message : ''));
    if (!P) return;
    boots[name] = P;
    const inert = P.root.querySelectorAll('[inert]'), pops = P.root.querySelectorAll('.htv2-pop'), pop = pops[0];
    ok(P.root.querySelectorAll('.htv2-veil').length === 4 && inert.length === 4 && inert.every(e => isVeil(e) && e.getAttribute('aria-hidden') === 'true'), name + ': four veiled parts (plan 45: the loved ones\' boxes the fourth), each inert and hidden from screen readers; nothing else inert');
    const pv = P.$('.htv2-card .htv2-veil');
    ok(!!pv && ['#htv2-rate', '.htv2-presets', '#htv2-result', '.htv2-now-line', '#htv2-fs'].every(s => pv.querySelector(s)) && clear(P, P.$('#htv2-side-h')) && clear(P, P.$('.htv2-card .htv2-film')),
      name + ': the panel\'s controls are veiled; its title and its film stay clear');
    const sv = P.$('#htv2-shift .htv2-veil'), wrap = P.$('#htv2-shift .htv2-lockwrap'), kids = wrap ? wrap.children : [];
    ok(pops.length === 1 && !!sv && !!sv.querySelector('#htv2-shift-body .htv2-bar-new') && !!sv.querySelector('#htv2-shift-body .htv2-dep') && kids.length === 2 && kids[0] === sv && kids[1] === pop,
      name + ': Potential\'s bars and figures are veiled; the one pop-up sits on them, after the veil in the same block');
    const lanes = P.root.querySelectorAll('.htv2-lane'), you = P.$('[data-lane="you"]');
    ok(lanes.length >= 4 && lanes.every(l => (l === you) !== shut(P, l)) && clear(P, you), name + ': the "You" lane is sharp and not inert; every other lane is veiled (' + (lanes.length - 1) + ')');
    const shift = P.$('#htv2-shift'), leads = shift ? shift.children.filter(c => c.getAttribute('class') === 'htv2-lead') : [];
    ok(['#htv2-current', '#htv2-traj', '#htv2-shift .htv2-head-row', '#htv2-loved .htv2-head-row', '#htv2-invest', '#htv2-close', '#htv2-disc'].every(s => clear(P, P.$(s)))
      && leads.length === 2 && leads.every(l => clear(P, l)) && leads[0].textContent === MATTHEW && !!P.$('#htv2-disc .htv2-notes'),
      name + ': clear: Probable path, the chart, each heading row, Matthew\'s paragraph and the caption, the invest section, the card, the notes and the disclaimer');
    ok(clear(P, pop) && pop.getAttribute('role') === null && !pop.querySelector('[role]'), name + ': the pop-up is part of the page: not veiled, not hidden, not a dialog');
    const order = tabOrder(P), link = pop ? pop.querySelector('a') : null, film = k => P.root.querySelectorAll('.htv2-film').find(s => s.querySelector('.htv2-sr').textContent === 'Watch me: the video for ' + k);
    const veiledCtl = P.root.querySelectorAll('.htv2-veil a, .htv2-veil button, .htv2-veil input, .htv2-veil select, .htv2-veil textarea, .htv2-veil summary');
    ok(veiledCtl.length > 5 && !veiledCtl.some(e => order.includes(e)) && (P.$('#htv2-y-born') ? order.includes(P.$('#htv2-y-born')) : !!P.$('#htv2-current .htv2-who')) && (!link || order.indexOf(link) === order.indexOf(film('Potential')) + 1),
      name + ': Tab skips every veiled control (' + veiledCtl.length + '), reaches the reader\'s own boxes or, with a person given (plan 54, E1), shows them as text' + (link ? ' and reaches the pop-up\'s button straight after Potential\'s film' : ''));
    ok(!!P.box && !!P.box.querySelector('[data-hdl="user-line"]') && !P.box.querySelector('[data-ht="new-path"]') && clear(P, P.$('#htv2-traj')), name + ': T3 the chart is clear and draws today\'s curve only');
    const films = P.root.querySelectorAll('.htv2-film');
    ok(films.length === 6 && films.every(f => clear(P, f)), name + ': V3 all six films clear (' + films.length + ')');
    const rate = P.$('#htv2-rate'); // a redraw (plan 54: with a person given there are no boxes to type in)
    rate.value = '0.8'; rate.oninput();
    ok(P.root.querySelectorAll('.htv2-veil').length === 4 && P.root.querySelectorAll('[inert]').length === 4 && P.$('.htv2-pop') === pop && P.$('#htv2-shift .htv2-veil #htv2-shift-body') && clear(P, P.$('[data-lane="you"]')),
      name + ': a redraw keeps the veil, the same pop-up and the sharp "You" lane');
  });

  // P7: the open page (no token, `you` empty): the visitor's numbers drive Probable path and the chart; the link as sent
  const O = boots['P7 the open page'];
  if (O) {
    const born = O.$('#htv2-y-born'), r0 = O.$('#htv2-y-rate0'), n0 = O.calls.length;
    born.value = String(M.NOW_Y - 45); born.onchange({ target: born });
    r0.value = '1.30'; r0.onchange({ target: r0 });
    const tv = O.root.querySelectorAll('#htv2-current-body .htv2-tv').map(e => e.textContent), last = O.calls[O.calls.length - 1] || {};
    ok(tv[0] === '45' && tv[2] === '1.30×' && O.$('#htv2-traj-sum').textContent.indexOf('Today\'s path at 1.30×') === 0 && last.chronoAge === 45 && last.agingRate === 1.3 && O.calls.length > n0,
      'P7 the open page: the visitor\'s year of birth and pace drive the tiles (' + tv.slice(0, 3).join(', ') + ') and the chart (age ' + last.chronoAge + ', pace ' + last.agingRate + ')');
    const a = O.$('.htv2-pop a');
    ok(!!a && a.getAttribute('href') === LOCK.full.url && a.textContent === GO30('Full Report') && O.root.querySelectorAll('.htv2-film').length === 6,
      'P7 the button goes to the offer link exactly as sent (no code word added); the films stay');
  }
  const o2 = popOf(spage(LOCK.none, { you: [] }));
  ok(!!o2 && o2.words === ROW30('Full Report') && o2.btn === '', 'P7 the open page with no offer link: the words only, no button');

  // the stylesheet: a blur and a light mist, the pop-up centred on its block, the page's tokens, no motion, no rail
  const pb = sel => body(desk, sel), veil = pb('.htv2-veil'), pop = pb('.htv2-pop');
  const op = +((veil.match(/(?:^|;)\s*opacity:\s*([\d.]+)/) || [])[1] || 1);
  ok(/(^|;)\s*filter:\s*blur\(\s*[3-9]px\s*\)/.test(veil) && op >= 0.3 && op < 1 && /pointer-events:\s*none/.test(veil) && /user-select:\s*none/.test(veil), 'P1 the veil: a blur and a light mist (opacity ' + op + '), not pressable, not selectable');
  ok(/(^|;)\s*position:\s*relative/.test(pb('.htv2-lockwrap')) && /(^|;)\s*position:\s*absolute/.test(pop) && /(^|;)\s*inset:\s*0/.test(pop) && /(^|;)\s*display:\s*flex/.test(pop) && /align-items:\s*center/.test(pop) && /justify-content:\s*center/.test(pop),
    'P1 the pop-up is centred over Potential\'s veil');
  const INK = tok('v2-ink'), WHITE = tok('v2-white'), FOCUS = tok('v2-focus'), BTN = tok('v2-btn');
  ok(/(^|;)\s*background:\s*var\(--v2-white\)/.test(pb('.htv2-pop-card')) && /(^|;)\s*color:\s*var\(--v2-ink\)/.test(pb('.htv2-pop-card p')) && isHex(INK) && isHex(WHITE) && ratio(INK, WHITE) >= 4.5,
    'P1 the pop-up\'s words: ink on its white card (' + shown(INK, WHITE) + ')');
  ok(/(^|;)\s*background:\s*var\(--v2-btn\)/.test(pb('.ht-btn')) && /(^|;)\s*color:\s*#fff\b/.test(pb('.ht-btn')) && isHex(BTN) && ratio('#ffffff', BTN) >= 4.5, 'P1 its button: white on the buttons\' colour (' + shown('#ffffff', BTN) + ')');
  ok(/:focus-visible\{outline:3px solid var\(--v2-focus\);outline-offset:2px\}/.test(bare) && isHex(FOCUS) && ratio(FOCUS, WHITE) >= 3, 'P1 the page\'s keyboard ring shows on the card (' + shown(FOCUS, WHITE) + ')');
  const mine = desk.concat(phone).filter(r => /htv2-(veil|pop|lockwrap)/.test(r.sel));
  ok(mine.length >= 4 && !mine.some(r => /transition|animation/.test(r.body) || /border-(left|right|top|bottom)\s*:/.test(r.body) || /::?(before|after)/.test(r.sel)) && !/transition|animation/.test(pb('.ht-btn')),
    'P1 no motion (nothing to calm under reduced motion) and no rail on the veil or the pop-up');
  ok(!/htv2-blur/.test(bare) && !/\.htv2-lock(?![\w-])/.test(bare) && !/\bhtv2-lock"/.test(viewSrc) && !/lockHtml/.test(viewSrc), 'P1 today\'s lock box is gone from the view, its rules from the stylesheet');
  // plan 45: the page's one <dialog> is the video player's (these pages carry films; test-call-1206.js V1); the pop-up is not one
  const popNoModal = s => { const pop = (s.match(/<div class="htv2-pop">[\s\S]*?<\/div><\/div>/) || [''])[0]; return !!pop && !/<dialog|aria-modal|role="dialog"/.test(pop) && (s.match(/<dialog /g) || []).length === 1 && /<dialog class="htv2-dlg" id="htv2-film-dlg"/.test(s); };
  ok([spage(LOCK.full), spage(LOCK.upgrade)].every(popNoModal) && !/\balert\(|\bconfirm\(|\bprompt\(/.test(viewSrc) && (viewSrc.match(/<dialog /g) || []).length === 1,
    'P1 no native popup and no modal: the pop-up is part of the page');
}

/* ---------- N. plan 42: off today's pace the engine's two projections fade and the new line carries its own words ---------- */
{
  const OLD7 = ['optimistic-line', 'optimistic-fill', 'optimistic-peak', 'green-callout', 'pessimistic-line', 'pessimistic-fill', 'red-callout'];
  const LEG = n => '[data-hdl="legend"]>:nth-child(' + n + ')';
  const sels = r => r.sel.split(',').map(x => x.trim()).sort();
  const want = pre => OLD7.map(t => pre + '[data-hdl="' + t + '"]').concat([3, 4].map(n => pre + LEG(n))).sort().join('|');
  const BASE = '.hdlv2-ht--v2 .htv2-traj-box ', ON = '.hdlv2-ht--v2 .htv2-traj-box.is-new-pace ';
  // N1 the stylesheet: one rule fades exactly the seven, one dims the legend's third and fourth items, nothing else
  const onNew = desk.concat(phone).filter(r => /is-new-pace/.test(r.sel));
  const fade = onNew.filter(r => /(^|;)\s*opacity:\s*0\s*(;|$)/.test(r.body)), dim = onNew.filter(r => /legend/.test(r.sel));
  ok(fade.length === 1 && sels(fade[0]).join('|') === OLD7.map(t => ON + '[data-hdl="' + t + '"]').sort().join('|'),
    'N1 one rule under .htv2-traj-box.is-new-pace gives opacity 0 to exactly ' + OLD7.join(', '));
  const dimOp = dim.length === 1 ? +((dim[0].body.match(/(?:^|;)\s*opacity:\s*([\d.]+)/) || [])[1]) : NaN;
  ok(dim.length === 1 && sels(dim[0]).join('|') === [3, 4].map(n => ON + LEG(n)).join('|') && dimOp > 0 && dimOp < 1, 'N1 one rule dims the legend\'s third and fourth items (opacity ' + dimOp + ')');
  ok(onNew.length === 2, 'N1 the class touches nothing else (' + onNew.length + ' rules)');
  // N6 the stylesheet: the fade is a transition, and reduced motion takes it away
  const glide = desk.concat(phone).filter(r => /(^|;)\s*transition:\s*opacity\s/.test(r.body) && /htv2-traj-box/.test(r.sel));
  ok(glide.length === 1 && sels(glide[0]).join('|') === want(BASE), 'N6 the seven and the two legend items fade with an opacity transition');
  const rm = (bare.match(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/) || [])[1] || '';
  const rmRules = [...rm.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ sel: m[1].trim(), body: m[2] })).filter(r => /htv2-traj-box/.test(r.sel));
  ok(rmRules.length === 1 && /(^|;)\s*transition:\s*none/.test(rmRules[0].body) && sels(rmRules[0]).join('|') === want(BASE), 'N6 under prefers-reduced-motion: reduce the same elements have no transition');

  if (FAKE && FAKE.cfgOf) {
    const { tryBoot, cfgOf, drawn, engineMd5, ENGINE_MD5 } = FAKE;
    const DARK = '#004f59';
    const ser8 = g => g ? g.attrs.map(a => a.join('=')).join(' ') + '|' + g.children.map(c => c.attrs.map(a => a.join('=')).join(' ') + ':' + c.textContent).join('|') : 'none';
    const inside8 = (b, e) => { for (; e; e = e.parentNode) if (e === b) return true; return false; };
    const blend = (hex, a) => '#' + [1, 3, 5].map(i => Math.round(a * parseInt(hex.slice(i, i + 2), 16) + (1 - a) * 255).toString(16).padStart(2, '0')).join('');
    [false, true].forEach(reduced => {
      const tag = reduced ? ' (reduced motion)' : '', r = tryBoot(cfgOf(52, 'F', 1.05, { model: 3 }), reduced), P = r.P;
      ok(!!P && !!P.box, 'N boots the test buyer\'s case (52, F, 1.05×, model 3)' + tag + (r.err ? ': ' + r.err.message : ''));
      if (!P || !P.box) return;
      const E = P.ctx.HDLTrajectoryChart, T = P.T, B = T.TRAJ, box = P.box, line = box.querySelector('[data-ht="new-path"]');
      const lab = () => box.querySelector('[data-ht="new-path-label"]');
      const on = () => box.classList.contains('is-new-pace'), seen = () => !!lab() && lab().getAttribute('display') !== 'none';
      const preset = v => P.root.querySelectorAll('.htv2-preset').find(b => +b.dataset.r === v);
      const tap = v => P.$('.htv2-presets').onclick({ target: preset(v).querySelector('b') });
      const press = v => { tap(v); P.F.settle(); };
      const before = drawn(P), legend = box.querySelector('[data-hdl="legend"]');
      ok(!on() && !!lab() && !seen(), 'N2 at today\'s pace: no class on the box, the label is there and hidden' + tag);
      ok(!!legend && legend.children.length === 5 && legend.children[2].textContent === 'With Changes' && legend.children[3].textContent === 'Without Changes',
        'N1 the legend\'s third and fourth items are the engine\'s "With Changes" and "Without Changes" (the order the rule relies on)' + tag);

      // N6 the class and the label come at once; with motion the line still glides into place
      tap(0.7);
      ok(on() && seen() && P.F.pending() === (reduced ? 0 : 1), 'N6 a press of Optimal sets the class and the label at once (' + P.F.pending() + ' frame pending for the line)' + tag);
      P.F.settle();

      // N3 the label's words, colours and place, at a slower and a faster pace
      [[0.7, true], [1.25, false]].forEach(([v, slower]) => {
        press(v);
        const g = lab(), rect = g && g.querySelector('rect'), txt = g && g.querySelector('text'), tie = g && g.querySelector('line');
        if (!rect || !txt || !tie) { ok(false, 'N3 at ' + v.toFixed(2) + '× a label with its box, words and tie' + tag); return; }
        const pts = T.points(52, 1.05, v), mid = pts[Math.floor(pts.length / 2)];
        const px = B.left + mid.age / B.maxAge * B.w, py = B.top + B.h - mid.health / 100 * B.h;
        const x = +rect.getAttribute('x'), y = +rect.getAttribute('y'), cy = y + 12, fill = rect.getAttribute('fill');
        ok(!!txt && txt.textContent === E.rateLabel(v), 'N3 at ' + v.toFixed(2) + '× the label reads the engine\'s own words: "' + (txt && txt.textContent) + '"' + tag);
        ok(rect.getAttribute('width') === '200' && rect.getAttribute('height') === '24' && rect.getAttribute('rx') === '4' && fill === DARK && rect.getAttribute('opacity') === '0.9'
          && txt.getAttribute('fill') === 'white' && txt.getAttribute('font-size') === '11' && txt.getAttribute('font-weight') === '500' && txt.getAttribute('text-anchor') === 'middle',
          'N3 the engine\'s callout look: 200 × 24, rx 4, white 11 px words, weight 500' + tag);
        const bg = blend(DARK, 0.9);
        ok(ratio('#ffffff', bg) >= 4.5 && tie.getAttribute('stroke') === '#3d8da0' && tie.getAttribute('stroke-dasharray') === '3,2',
          'N3 its box in the brand\'s dark teal, white words ' + ratio('#ffffff', bg).toFixed(2) + ':1 (the line\'s own teal gives ' + ratio('#ffffff', blend('#3d8da0', 0.9)).toFixed(2) + ':1); its dashed tie in the line\'s teal' + tag);
        ok(slower ? cy < py : cy > py, 'N3 ' + (slower ? 'a slower pace: the label sits above' : 'a faster pace: the label sits below') + ' the line\'s middle point (' + cy.toFixed(1) + ' vs ' + py.toFixed(1) + ')' + tag);
        ok(x >= B.left && x + 200 <= B.left + B.w && y >= B.top && y + 24 <= B.top + B.h, 'N3 the label\'s box is inside the plot (' + x.toFixed(1) + ', ' + y.toFixed(1) + ')' + tag);
        ok(Math.abs(+tie.getAttribute('x2') - px) < 0.06 && Math.abs(+tie.getAttribute('y2') - py) < 0.06, 'N3 its tie ends on the line\'s middle point' + tag);
      });
      const xy = T.xy && T.xy({ age: 60, health: 50 });
      ok(!!xy && T.pathD([{ age: 60, health: 50 }]) === 'M' + xy.x.toFixed(1) + ',' + xy.y.toFixed(1), 'N3 the traj file\'s xy() is the plot maths its pathD() uses' + tag);

      // N7 four paths, four lines, the class on at each
      const ds = [0.7, 0.85, 1, 1.25].map(v => { press(v); return { v, d: line.getAttribute('d'), on: on(), seen: seen() }; });
      ok(ds.every(o => o.on && o.seen && o.d) && new Set(ds.map(o => o.d)).size === 4, 'N7 Optimal, Healthy, Average, Poor: four different lines, the class and one label at each' + tag);

      // N2 back to today's chart, by the button and by the slider
      { const r = P.$('#htv2-rate'); r.value = String(P.S().you.rate0); r.oninput(); P.F.settle(); } // plan 45: no reset button
      ok(!on() && !seen() && line.getAttribute('d') === '', 'N2 the slider back at today\'s pace: no class, the label hidden, no new line' + tag);
      press(0.7);
      const rate = P.$('#htv2-rate'); rate.value = '1.05'; rate.oninput(); P.F.settle();
      ok(!on() && !seen() && line.getAttribute('d') === '', 'N2 the slider back at today\'s 1.05×: the same' + tag);
      ok(box.querySelectorAll('[data-ht="new-path-label"]').length === 1, 'N3 one label, never two' + tag);

      // N8 future science and the wait (model 3) at a new pace: the class, the label and every write inside the chart stay as they are
      press(0.85);
      const g8 = lab(), at8 = ser8(g8), w8 = P.doc.writes.length, fs8 = P.$('#htv2-fs');
      fs8.value = '100'; fs8.oninput();
      P.$('#htv2-wgrid').onclick({ target: P.root.querySelectorAll('.htv2-wbtn').find(x => x.dataset.d === '5') });
      P.F.settle();
      ok(P.S().fs === 100 && P.S().delay === 5 && on() && seen() && ser8(lab()) === at8 && !P.doc.writes.slice(w8).some(e => inside8(box, e)),
        'N8 future science "wild" and a 5-year wait at 0.85×: the class and the label as they were, nothing written inside the chart' + tag);
      fs8.value = '0'; fs8.oninput();
      P.$('#htv2-wgrid').onclick({ target: P.root.querySelectorAll('.htv2-wbtn').find(x => x.dataset.d === '0') });

      // N5 the engine is untouched
      ok(drawn(P) === before && P.calls.length === 1 && engineMd5() === ENGINE_MD5, 'N5 every element the engine drew is byte-identical after every press; one render; engine md5 ' + ENGINE_MD5 + tag);
    });

    // N4 the free view: no class, no label
    const f = tryBoot(cfgOf(52, 'F', 1.05, { model: 3, mode: 'preview' })), Fv = f.P;
    if (Fv && Fv.box) {
      const rate = Fv.$('#htv2-rate'); rate.value = '0.7'; rate.oninput(); Fv.F.settle();
      ok(!Fv.box.classList.contains('is-new-pace') && !Fv.box.querySelector('[data-ht="new-path-label"]'), 'N4 the free view: no class and no label, even after a pace move');
    } else ok(false, 'N4 the free view boots' + (f.err ? ': ' + f.err.message : ''));
  } else ok(false, 'N the trajectory section lent its page boot');
}

finish();
