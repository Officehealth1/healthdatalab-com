#!/usr/bin/env node
/**
 * Plan 17 (v0.49.14), T1.5 and T1.5b: red-flag rows on the consultation screen, with no prompt change.
 * The health analysis is one text (HDLV2_Health_Analysis::to_html: paragraphs, <br> lines, <strong>). The REAL
 * redFlags() and flagRows() are cut from assets/js/hdlv2-consultation.js and run in vm.
 *   R1 the prompt's own shape (the heading "RED FLAG", then What, Why, When, Who, How in that order): one row a
 *      block; left What and Why, right "Recommended actions" with the When line first, then Who and How.
 *   R2 every character of a recognised block is drawn once: rows plus the rest hold each line once, unchanged.
 *   R3 any other shape (a label missing, another order, a line with no label, free text, the heading lower down):
 *      not recognised, so nothing is cut and the analysis shows whole.
 *   R4 "Red flags: none identified.": not recognised, no row.
 *   R5 the model's bold and a heading in its own paragraph are still the prompt's shape; two blocks give two rows.
 *   R6 the panel in the one-column page: named "Consultation analysis", "Analyze" then "Analyze again" under it (plan 92
 *      Addendum 8: the analysis is one view of the consultation box); with the listen
 *      switch off the panel is plan 13's, word for word.
 * Run: node tests/consultation-one-column/test-red-flags.mjs   Exit: 0 all pass, 1 any fail
 */
import fs from 'node:fs';
import vm from 'node:vm';

let PASS = 0, FAIL = 0;
const ok = (c, l) => { c ? PASS++ : FAIL++; console.log((c ? '  PASS  ' : '  FAIL  ') + l); };
const js = fs.readFileSync(new URL('../../assets/js/hdlv2-consultation.js', import.meta.url), 'utf8');
const cut = (head, end) => { const at = js.indexOf(head); return at < 0 ? '' : js.slice(at, js.indexOf(end, at) + end.length); };
const fn = (name) => cut('  function ' + name + '(', '\n  }\n');
const NAMES = ['drawsFlags', 'redFlags', 'flagRows', 'healthStatus', 'healthWord', 'healthButton', 'healthPanel'];
const missing = NAMES.filter((n) => fn(n) === '');
ok(missing.length === 0, 'redFlags, flagRows and the panel are top-level in the consultation script' + (missing.length ? ' (missing: ' + missing.join(', ') + ')' : ''));
if (missing.length) { console.log(`\nPASS=${PASS} FAIL=${FAIL}`); process.exit(1); }
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ctx = { esc, CFG: { live_listen: 1, health_analysis: 1 }, JSON };
vm.createContext(ctx);
vm.runInContext(NAMES.map(fn).join('\n'), ctx);
const run = (code) => vm.runInContext(code, ctx);
const flags = (html) => run('redFlags(' + JSON.stringify(html) + ')');
const rows = (html) => run('(function () { var f = redFlags(' + JSON.stringify(html) + '); return f ? flagRows(f.flags) : ""; })()');
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const count = (s, n) => String(s).split(n).length - 1;
const para = (lines) => '<p>' + lines.join('<br>') + '</p>';
// Plan 101 L2: on the card a label is bold without the list dash; every other character of the line is kept.
const L2 = (l) => l.replace(/^- (<strong>)?(What|Why|When|Who|How):(<\/strong>)?\s*/, '<b>$2:</b> ');

// The block as the model wrote it in plan 13's real run (2026-11-24), made-up person.
const B = ['RED FLAG', '- What: Blood on the toilet paper twice in the last month, no pain, not yet seen by GP.',
  '- Why: Rectal bleeding can be a simple cause, but it can also signal serious disease &amp; must never be assumed benign.',
  '- When: Within a few days.', '- Who: General Practitioner (GP).',
  '- How: Tell Daniel clearly that any rectal bleeding needs a doctor to look at it. Ask him to book a GP appointment.'];
const REST = '<p>1. Bottom line<br>The leading explanation is <strong>late, large evening meals.</strong></p><p>2. Do first<br>- Eat earlier: it eases the bloating.</p>';

console.log('── R1 the prompt\'s own shape ──');
let f = flags(para(B) + REST);
ok(!!f && f.flags.length === 1 && f.rest === REST, 'R1.1 one block is recognised; the rest of the analysis is what follows it, untouched');
ok(!!f && f.flags[0].head === B[0] && JSON.stringify(f.flags[0].lines) === JSON.stringify(B.slice(1)), 'R1.2 the heading and the five lines are kept as written');
let r = rows(para(B) + REST);
const cells = r.split('<div class="hdlv2-flag-cell">').slice(1).map(text);
ok(count(r, 'class="hdlv2-flag-row"') === 1 && cells.length === 2, 'R1.3 one row, two cells');
ok(cells.length === 2 && cells[0] === text(L2(B[1]) + ' ' + L2(B[2])), 'R1.4 left: the What and Why lines');
ok(cells.length === 2 && cells[1].startsWith('Recommended actions ' + text(L2(B[3])) + ' ' + text(L2(B[4])) + ' ' + text(L2(B[5]))), 'R1.5 right: "Recommended actions", the When line first, then Who and How');
ok(/class="hdlv2-flag-when"[^>]*><b>When:<\/b> Within a few days\.</.test(r), 'R1.6 the When line is set apart, its label bold (plan 101 L2)');
ok(!/This is what you said|You said/.test(r), 'R1.7 the left cell is not titled as the client\'s words (the prompt writes the sign there)');

console.log('── R2 every character once ──');
ok([B[0]].concat(B.slice(1).map(L2)).every((l) => count(r + f.rest, l) === 1), 'R2.1 each line of the block is drawn once (rows plus the rest), only its dash dropped and its label bold (plan 101 L2)');
ok(text(r + f.rest).replace('Recommended actions ', '') === text(para([B[0]].concat(B.slice(1).map(L2))) + REST), 'R2.2 the screen\'s words are the analysis\'s words plus the one title of ours, less the list dashes');
ok(/&amp; must never/.test(r) && !/&amp;amp;/.test(r), 'R2.3 the server\'s escaping is kept as it is: not undone, not done twice');

console.log('── R3 any other shape: nothing is cut ──');
const odd = {
  'a label missing': para([B[0], B[1], B[3], B[4], B[5]]) + REST,
  'another order': para([B[0], B[1], B[3], B[2], B[4], B[5]]) + REST,
  'a line with no label inside the block': para([B[0], B[1], 'and it happened again on Tuesday.', B[2], B[3], B[4], B[5]]) + REST,
  'free text under the heading': para([B[0], 'Blood on the paper twice. See the GP within a few days.']) + REST,
  'the heading lower down': REST + para(B),
  'a sixth line with no label': para(B.concat(['Also mention the family history.'])) + REST,
  'no heading': para(B.slice(1)) + REST,
};
for (const [name, html] of Object.entries(odd)) ok(flags(html) === null, 'R3 ' + name + ': not recognised, the analysis shows whole');
ok(flags('') === null && flags('<p>1. Bottom line<br>Fine.</p>') === null, 'R3 an empty analysis, an analysis with no red flag: nothing');

console.log('── R4 none identified ──');
ok(flags('<p>Red flags: none identified.</p>' + REST) === null, 'R4 "Red flags: none identified.": no row, the line stays in the analysis');

console.log('── R5 the same shape, written a little differently ──');
const bold = ['<strong>RED FLAG</strong>'].concat(B.slice(1).map((l) => l.replace(/^- (\w+):/, '- <strong>$1:</strong>')));
f = flags(para(bold) + REST);
ok(!!f && f.flags.length === 1 && [bold[0]].concat(bold.slice(1).map(L2)).every((l) => count(rows(para(bold) + REST) + f.rest, l) === 1), 'R5.1 the model\'s bold on the heading and the labels: recognised, every line once, the label bold once');
f = flags('<p>' + B[0] + '</p>' + para(B.slice(1)) + REST);
ok(!!f && f.flags.length === 1 && f.rest === REST, 'R5.2 the heading in its own paragraph: recognised');
const B2 = ['RED FLAG', '- What: Four kilos lost in two months without trying.', '- Why: Unplanned weight loss needs a cause.', '- When: Within two weeks', '- Who: GP.', '- How: Ask her to book a visit and bring the dates.'];
f = flags(para(B) + para(B2) + REST);
const two = rows(para(B) + para(B2) + REST);
ok(!!f && f.flags.length === 2 && count(two, 'class="hdlv2-flag-row"') === 2 && B.slice(1).concat(B2.slice(1)).every((l) => count(two, L2(l)) === 1) && count(two, 'RED FLAG') === 2, 'R5.3 two blocks: two rows, each with its own heading and lines');
f = flags(para(B.concat(B2.slice(1))) + REST);
ok(!!f && f.flags.length === 2 && count(rows(para(B.concat(B2.slice(1))) + REST), 'RED FLAG') === 1, 'R5.4 two blocks under one heading: two rows, the heading once, as written');
ok(flags(para(['RED FLAG:'].concat(B.slice(1))) + REST) !== null && flags(para(['RED FLAGS'].concat(B.slice(1))) + REST) !== null, 'R5.5 "RED FLAG:" and "RED FLAGS" are still the heading');
ok(!/border-left/.test(fn('flagRows')), 'R5.6 no bar is drawn beside a row');

console.log('── R6 the panel ──');
const H = { analysis_html: para(B) + REST, written: '28 Nov 2026, 10:00', note: 'A note.', approved: '' };
const panel = (h) => run('healthPanel(' + JSON.stringify(h) + ')');
let p = panel(H);
ok(/aria-label="Consultation analysis"/.test(p) && !/Health analysis/.test(p), 'R6.1 (T1.7) the analysis is named "Consultation analysis" (plan 92 Addendum 8: its tab reads "Analysis")');
ok(!/RED FLAG|- What:/.test(p) && p.includes(REST), 'R6.2 a recognised block is not drawn again inside the analysis; the rest is');
ok(run('healthWord(' + JSON.stringify(H) + ')') === 'Analyze again' && run('healthWord({ analysis_html: "" })') === 'Analyze again', 'R6.3 the analysis view\'s button reads "Analyze again" before and after (plan 92 Addendum 10 row 6, the mockup)');
ok(/id="hdlv2-health-write"/.test(p) && p.indexOf('id="hdlv2-health-write"') > p.indexOf(REST), 'R6.4 (plan 92 Addendum 8) the button sits in the analysis view\'s own row, under the analysis');
p = panel(Object.assign({}, H, { analysis_html: odd['a label missing'] }));
ok(p.includes(odd['a label missing']), 'R6.5 an unrecognised block stays whole inside the analysis');
run('CFG.live_listen = 0');
p = panel(H);
ok(/<h4>Health analysis<\/h4>/.test(p) && p.includes(para(B) + REST) && /id="hdlv2-health-write" class="hdlv2-btn-secondary">Write again<\/button>/.test(p) && run('healthWord({ analysis_html: "" })') === 'Write health analysis', 'R6.6 the listen switch off: plan 13\'s panel, word for word, the red flag inside the text');

console.log(`\nPASS=${PASS} FAIL=${FAIL}`);
process.exit(FAIL ? 1 : 0);
