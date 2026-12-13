#!/usr/bin/env node
/**
 * Plan 92 Addendum 8: the consultation page as one column of four parts, the consultation itself ONE box with a
 * switch (Transcript, Analysis, Note for the client), the buttons by job, exactly one filled: the next thing to do.
 * The REAL functions are cut from assets/js/hdlv2-consultation.js and run in vm (no browser; the browser walk of the
 * same page at three widths is in the build's evidence).
 *   O1 the page: a top line (the client's name, a red-flag link, "Go to the consultation"), four links, then the four
 *      parts in order (the client's report, Health Data, Before you start, The consultation); the top line does not
 *      repeat the report's numbers, the age or the sex; the parts are h2, the titles inside them h3.
 *   O2 the box: a tablist of three in order; each tab names its panel; the panels say which tab names them; after the
 *      report the transcript is read only (Addendum 9 R4); one box only with the analysis off (no switch).
 *   O3 the state table of the addendum, state by state: the view the box opens on, the one filled button, the buttons
 *      that are off with the reason shown; none filled while the analysis is written.
 *   O4 Health Data in the one-column page: every field of today, no "Health Background" group (it is in the brief);
 *      the two columns keep theirs, word for word.
 *   O5 the brief: the client's three typed answers once, under "The client wrote"; the brief's own places kept.
 *   O6 the note's view: the same field (id, limit) read-only until "Edit the note"; "Approve for the report"; the state
 *      line in today's words; "Take out of the report" kept once approved.
 *   O7 the red-flag link at the top: rows only, their number; a line only, "1 red flag"; both, "Red flags" (plan 101 L3b); hidden with nothing.
 *   O8 the stylesheet's Addendum 8 block: DESIGN.md's colours only, no bar down one side, nothing pinned, no spinner.
 *   O9 Planner's addition 2, Story 9: with redflags_hidden the page draws no red-flag data (no link, no card, no red
 *      line from a set); the analysis text is shown whole (nothing cut); one helper decides; absent, Story 4 as before.
 * Run: node tests/consultation-one-column/test-one-box.mjs   Exit: 0 all pass, 1 any fail
 */
import fs from 'node:fs';
import vm from 'node:vm';

let PASS = 0, FAIL = 0;
const ok = (c, l) => { c ? PASS++ : FAIL++; console.log((c ? '  PASS  ' : '  FAIL  ') + l); };
const js = fs.readFileSync(new URL('../../assets/js/hdlv2-consultation.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../../assets/css/hdlv2-consultation.css', import.meta.url), 'utf8');
const cut = (head, end) => { const at = js.indexOf(head); return at < 0 ? '' : js.slice(at, js.indexOf(end, at) + end.length); };
const fn = (name) => cut('  function ' + name + '(', '\n  }\n');
const NAMES = ['drawsFlags', 'liveList', 'oneColumn', 'partTitle', 'consultBox', 'transcriptView', 'transcriptRead', 'boxOpens', 'boxLead', 'boxOff', 'renderHealthFields', 'backgroundRows',
  'briefPart', 'renderBriefMeta', 'healthStatus', 'healthWord', 'healthButton', 'healthPanel', 'notePanel', 'noteHtml', 'formatRichText', 'redFlags', 'flagRows', 'showFlags'];
const missing = NAMES.filter((n) => fn(n) === '');
ok(missing.length === 0, 'the page\'s parts and the box\'s state are top-level functions in the consultation script' + (missing.length ? ' (missing: ' + missing.join(', ') + ')' : ''));
if (missing.length) { console.log(`\nPASS=${PASS} FAIL=${FAIL}`); process.exit(1); }

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const reg = {};
const el = (id, html = '') => (reg[id] = { id, innerHTML: html, hidden: true, textContent: '', cls: new Set(), classList: { toggle(c, on) { on ? reg[id].cls.add(c) : reg[id].cls.delete(c); } } });
const ctx = {
  esc, JSON, CFG: { live_listen: 1, live_questions: 1, health_analysis: 1 }, rn: (k, t) => t,
  HDLV2Loading: { skeleton: () => '<div class="hdl-skel"></div>' },
  notesBox: () => '<textarea id="hdlv2-consult-notes"></textarea>', renderActionStage: () => '<button id="hdlv2-action-btn"></button>',
  renderAddendaSection: () => '', renderBriefBody: () => '<div class="hdlv2-organised-sec">brief</div>', BRIEF_EMPTY: '<p>empty</p>',
  formatRelativeTime: () => '1 min ago', document: { getElementById: (id) => reg[id] || null },
};
vm.createContext(ctx);
const VARS = ['  var SUB = ', '  var liveAsked = ', '  var liveShown = ', '  var LIVEQ_TITLE = ', '  var LIVEQ_EMPTY = '].map((h) => cut(h, '\n'));
vm.runInContext(VARS.join('\n') + '\n' + NAMES.map(fn).join('\n'), ctx);
const run = (code) => vm.runInContext(code, ctx);
const at = (s, n) => s.indexOf(n);

const DATA = { client_name: 'Ada <Example>', stage1_data: { q1_age: 52, q1_sex: 'female' },
  stage3_data: { height: 170, family_history: 'Father: Parkinson\'s.', medications: 'Metformin 500 mg', existing_conditions: '' },
  consultation: { health_data_changes: [] }, pre_consult_summary: { health_history: 'Type 2 diabetes.' }, addenda: [], final_report: null };
const page = (d) => run('oneColumn(' + JSON.stringify(d) + ', ' + JSON.stringify(d.consultation) + ')');

console.log('── O1 the page ──');
let p = page(DATA);
const order = ['class="hdlv2-oc-band hdlv2-oc-top"', 'class="hdlv2-oc-band hdlv2-oc-toc"', 'id="hdlv2-oc-report"', 'id="hdlv2-oc-data"', 'id="hdlv2-oc-brief"', 'id="hdlv2-oc-work"'];
ok(order.every((n) => at(p, n) > -1) && order.every((n, i) => i === 0 || at(p, order[i - 1]) < at(p, n)), 'O1.1 top line, the four links, then the report, Health Data, the brief and the consultation, in that order');
ok(/<p class="hdlv2-oc-name">Ada &lt;Example&gt;<\/p>/.test(p), 'O1.2 the top line names the client (escaped)');
ok(/<a class="hdlv2-oc-flagchip" id="hdlv2-oc-flagchip" href="#hdlv2-flags" hidden>/.test(p) && /<a class="hdlv2-oc-go" href="#hdlv2-oc-work">Go to the consultation<\/a>/.test(p), 'O1.3 a red-flag link to the red card (hidden until it holds one) and "Go to the consultation" to part 4');
const links = (p.match(/<nav[\s\S]*?<\/nav>/) || [''])[0];
ok(['hdlv2-oc-report', 'hdlv2-oc-data', 'hdlv2-oc-brief', 'hdlv2-oc-work'].every((id) => links.includes('href="#' + id + '"')) && (links.match(/<a /g) || []).length === 4 && /aria-label="On this page"/.test(links), 'O1.4 four links, one to each part, in a labelled nav');
ok(['hdlv2-oc-report', 'hdlv2-oc-data', 'hdlv2-oc-brief', 'hdlv2-oc-work'].every((id) => new RegExp('id="' + id + '" tabindex="-1"').test(p)), 'O1.5 each part takes the focus when its link is followed');
const top = p.slice(0, at(p, '<nav'));
ok(!/52|female|1\.0\d|bio|rate/i.test(top), 'O1.6 the top line repeats none of the report\'s numbers, nor the age or the sex');
ok((p.match(/<h2 class="hdlv2-oc-part">/g) || []).length === 4 && !/<h4>Health Data/.test(p) && /<h3 class="hdlv2-field-group-title">Demographics<\/h3>/.test(p), 'O1.7 the four parts are h2 and the titles inside them h3');
ok(at(p, 'id="hdlv2-flags"') > at(p, 'id="hdlv2-oc-view-note"') && at(p, 'id="hdlv2-flags"') < at(p, 'id="hdlv2-action-wrap"'), 'O1.8 the red card sits under the box, above "Finalize consultation", in part 4');

console.log('── O2 the box ──');
let b = run('consultBox(' + JSON.stringify(DATA) + ', {})');
const tabs = b.match(/<button type="button" role="tab"[^>]*>[^<]*<\/button>/g) || [];
ok(/role="tablist" aria-label="What the box shows"/.test(b) && tabs.length === 3 && tabs.map((t) => t.replace(/<[^>]+>/g, '')).join('|') === 'Transcript|Analysis|Note for the client', 'O2.1 a tablist of three: Transcript, Analysis, Note for the client');
ok(['transcript', 'analysis', 'note'].every((v) => b.includes('id="hdlv2-oc-tab-' + v + '" aria-controls="hdlv2-oc-view-' + v + '"') && new RegExp('role="tabpanel" id="hdlv2-oc-view-' + v + '" aria-labelledby="hdlv2-oc-tab-' + v + '" hidden').test(b)), 'O2.2 each tab names its panel and each panel its tab; all hidden until the page opens one');
ok((b.match(/<textarea/g) || []).length === 1 && /<label for="hdlv2-consult-notes" class="hdlv2-sr-only">Consultation transcript<\/label>/.test(b), 'O2.3 the transcript view holds the one text box of the page, labelled "Consultation transcript" (for screen readers: Addendum 10 row 11)');
ok(at(b, 'id="hdlv2-consult-notes"') < at(b, 'id="hdlv2-listen-card"') && at(b, 'id="hdlv2-listen-card"') < at(b, 'id="hdlv2-liveq-body"'), 'O2.4 the box, then its buttons, then the questions (beside it on a wide screen)');
b = run('consultBox(' + JSON.stringify(Object.assign({}, DATA, { final_report: { id: 7 } })) + ', {})');
// plan 92 Addendum 9 R4 (WALK 99 F4): after the report the transcript stays on show, read only, none of its buttons
ok(!/hdlv2-consult-notes|hdlv2-listen-card/.test(b) && /id="hdlv2-oc-tab-transcript"[^>]*>Transcript</.test(b) && /id="hdlv2-oc-tab-analysis"/.test(b), 'O2.5 after the report is made: the transcript read only (not the box the page saves), the analysis and the note stay');
run('CFG.health_analysis = 0');
b = run('consultBox(' + JSON.stringify(DATA) + ', {})');
ok(!/role="tab/.test(b) && /id="hdlv2-oc-view-transcript"/.test(b) && !/hdlv2-oc-view-analysis/.test(b), 'O2.6 with the analysis off: one view, no switch');
run('CFG.health_analysis = 1');

console.log('── O3 the state table ──');
const S = (o) => Object.assign({ transcript: true, text: true, listening: false, analysis: 'none', note: false, approved: false, review: false }, o);
const T = (s, view) => run('(function (s) { var v = ' + (view ? JSON.stringify(view) : 'boxOpens(s)') + '; return { view: v, lead: boxLead(v, s), off: boxOff(s) }; })(' + JSON.stringify(s) + ')');
const ROWS = [
  ['1 Not started', S({ text: false }), 'transcript', 'hdlv2-listen', ['hdlv2-liveq-ask', 'hdlv2-oc-analyze', 'hdlv2-action-btn']],
  ['2 Listening', S({ listening: true }), 'transcript', 'hdlv2-listen', [], ['hdlv2-listen', 'hdlv2-liveq-ask', 'hdlv2-oc-analyze', 'hdlv2-action-btn']],
  ['3 Ready to analyse', S({}), 'transcript', 'hdlv2-oc-analyze', [], ['hdlv2-listen', 'hdlv2-liveq-ask', 'hdlv2-oc-analyze', 'hdlv2-action-btn']],
  ['4 Analysing', S({ analysis: 'wait' }), 'analysis', null, ['hdlv2-health-write', 'hdlv2-action-btn']],
  ['5 and 6 Analysed (the red card is the page\'s, not the state\'s)', S({ analysis: 'done', note: true }), 'analysis', 'hdlv2-oc-to-note', [], ['hdlv2-oc-to-note', 'hdlv2-health-write', 'hdlv2-health-approve', 'hdlv2-oc-note-edit', 'hdlv2-action-btn']],
  ['7 Note approved', S({ analysis: 'done', note: true, approved: true }), 'note', 'hdlv2-action-btn', ['hdlv2-health-approve']],
  ['9 Analysis failed', S({ analysis: 'failed' }), 'analysis', 'hdlv2-health-write', [], ['hdlv2-health-write', 'hdlv2-action-btn']],
];
for (const [name, s, view, lead, off, on = []] of ROWS) {
  const t = T(s);
  const offIds = Object.keys(t.off);
  // a reason under the box, or none where the note's chip says it (Addendum 10 row 7: approved)
  ok(t.view === view && t.lead === lead && off.every((id) => offIds.includes(id) && (t.off[id].length > 10 || (id === 'hdlv2-health-approve' && s.approved && t.off[id] === ''))) && (lead === null || !offIds.includes(lead)) && on.every((id) => !offIds.includes(id)),
    'O3 ' + name + ': opens on ' + view + ', filled: ' + (lead || 'none') + (off.length ? ', off with a reason: ' + off.join(', ') : '') + (t.view === view && t.lead === lead ? '' : ' (got ' + t.view + ', ' + t.lead + ')'));
}
ok(T(S({ analysis: 'done', note: true }), 'note').lead === 'hdlv2-health-approve', 'O3.n on the note\'s view, a note not approved: "Approve for the report" is the filled one');
// planner's gate line 2: after an analysis (states 5, 6, 7) no Transcript button is filled; a paid re-run never leads
ok(T(S({ analysis: 'done', note: true }), 'transcript').lead === null && T(S({ analysis: 'done', note: true, approved: true }), 'transcript').lead === 'hdlv2-action-btn'
  && !('hdlv2-oc-analyze' in T(S({ analysis: 'done', note: true }), 'transcript').off) && T(S({ listening: true, analysis: 'done', note: true }), 'transcript').lead === 'hdlv2-listen',
  'O3.t back on the transcript after an analysis: no Transcript button filled, "Analyze" an outline and usable (only "Listen" while listening; "Finalize" under the box once approved)');
ok(T(S({ analysis: 'off' })).lead === 'hdlv2-action-btn' && T(S({ analysis: 'off' })).view === 'transcript', 'O3.o with the analysis off: after the words, "Finalize consultation" is the filled one');
ok(T(S({ analysis: 'done', note: true, review: true })).lead === null, 'O3.r while the summary is reviewed (after "Finalize consultation"), the review\'s own buttons lead');
ok(T(S({ analysis: 'failed', note: true, approved: true })).view === 'analysis' && T(S({ analysis: 'failed', note: true, approved: true })).lead === 'hdlv2-health-write', 'O3.f a failed analysis over an approved note: the analysis\'s view, "Analyze again" filled');
ok(T(S({ analysis: 'wait', approved: true })).lead === null, 'O3.w none filled while the analysis is written, whatever else holds');

console.log('── O4 Health Data ──');
const fields = run('renderHealthFields(' + JSON.stringify(DATA) + ')');
ok(!/Health Background|hdlv2-background/.test(fields) && (fields.match(/data-field-key="/g) || []).length === 25, 'O4.1 one column: the 25 fields of today, and no "Health Background" group (the brief holds it)');
run('CFG.live_listen = 0; SUB = "h5"');
const two = run('renderHealthFields(' + JSON.stringify(DATA) + ')');
ok(/<h5 class="hdlv2-field-group-title">Health Background<\/h5><p class="hdlv2-background-helper">/.test(two) && (two.match(/class="hdlv2-background-row"/g) || []).length === 3 && /<h5 class="hdlv2-field-group-title">Demographics<\/h5>/.test(two), 'O4.2 two columns: the group and its h5 titles as today');
run('CFG.live_listen = 1; SUB = "h3"');

console.log('── O5 the brief ──');
const brief = run('briefPart(' + JSON.stringify(DATA) + ')');
ok(/<h2 class="hdlv2-oc-part"><span class="hdlv2-oc-num">3<\/span>Before you start/.test(brief) && /id="hdlv2-client-brief-body"/.test(brief) && /id="hdlv2-brief-savestatus"/.test(brief) && /class="hdlv2-client-brief-meta"/.test(brief) && /id="hdlv2-refresh-brief"/.test(brief), 'O5.1 part 3 "Before you start" keeps the brief\'s own places (body, save line, meta, refresh)');
ok(/The client wrote/.test(brief) && ['Father: Parkinson&#39;s.', 'Father: Parkinson\'s.'].some((w) => brief.split(w).length === 2) && brief.split('Metformin 500 mg').length === 2 && /not provided/.test(brief), 'O5.2 the three typed answers once, under "The client wrote" (an empty one says so)');
ok(at(brief, 'id="hdlv2-client-brief-body"') < at(brief, 'The client wrote'), 'O5.3 they sit after the brief\'s body, outside it: a refresh of the brief never touches them');

console.log('── O6 the note ──');
const H = { analysis_html: '<p>1. Bottom line<br>Fine.</p>', written: '28 Nov', note: 'A note.', approved: '' };
let n = run('notePanel(' + JSON.stringify(H) + ')');
ok(/<textarea id="hdlv2-health-note"[^>]*maxlength="4000"[^>]* readonly[^>]*>A note\.<\/textarea>/.test(n) && /aria-label="Note for the client&#39;s report"|aria-label="Note for the client's report"/.test(n), 'O6.1 the same field (id, limit), read-only until "Edit the note", named for a screen reader');
ok(/id="hdlv2-health-approve"[^>]*>Approve for the report</.test(n) && /id="hdlv2-oc-note-edit"[^>]*aria-pressed="false"[^>]*>Edit the note</.test(n) && !/hdlv2-health-withdraw/.test(n), 'O6.2 "Approve for the report" and "Edit the note"; nothing to take out yet');
ok(/The client reads this/.test(n) && n.includes(run('healthStatus(' + JSON.stringify(H) + ', "A note.")')), 'O6.3 marked "The client reads this", with its state in today\'s words');
n = run('notePanel(' + JSON.stringify(Object.assign({}, H, { approved: '28 Nov' })) + ')');
ok(/id="hdlv2-health-withdraw"[^>]*>Take out of the report</.test(n), 'O6.4 once approved, "Take out of the report" is still there');
ok(!/<textarea/.test(run('notePanel({ analysis_html: "", note: "" })')) && /No note yet/.test(run('notePanel({ analysis_html: "", note: "" })')), 'O6.5 no note yet: a line says so, no empty box');
const a = run('healthPanel(' + JSON.stringify(H) + ')');
ok(/Only you see this/.test(a) && /aria-label="Consultation analysis"/.test(a) && /id="hdlv2-oc-to-note"[^>]*>Note for the client</.test(a) && /id="hdlv2-health-write"[^>]*>Analyze again</.test(a) && !/<textarea/.test(a), 'O6.6 the analysis view: "Only you see this", read only, "Note for the client" and "Analyze again"');

console.log('── O7 the red-flag link ──');
el('hdlv2-flags'); el('hdlv2-flags-rows', '<div class="hdlv2-flag-row">a</div><div class="hdlv2-flag-row">b</div>'); el('hdlv2-flags-line', '<p>line</p>'); el('hdlv2-oc-flagchip');
run('showFlags()');
ok(reg['hdlv2-flags'].hidden === false && reg['hdlv2-oc-flagchip'].hidden === false && reg['hdlv2-oc-flagchip'].textContent === 'Red flags', 'O7.1 two rows and a line: "Red flags", no number (plan 101 L3b: two model calls, one or two concerns), the card on show');
reg['hdlv2-flags-rows'].innerHTML = ''; reg['hdlv2-flags-line'].innerHTML = '<p>line</p>'; run('showFlags()');
ok(reg['hdlv2-oc-flagchip'].textContent === '1 red flag' && reg['hdlv2-oc-flagchip'].hidden === false, 'O7.2 a line only: "1 red flag", shown');
reg['hdlv2-flags-line'].innerHTML = ''; run('showFlags()');
ok(reg['hdlv2-flags'].hidden === true && reg['hdlv2-oc-flagchip'].hidden === true, 'O7.3 nothing: the card and the link hide');

console.log('── O8 the stylesheet ──');
const block = css.slice(css.indexOf('/* Plan 92 Addendum 8'), css.indexOf('/* End of plan 92 Addendum 8 */'));
const PALETTE = '#004f59 #10b981 #1a202c #1b2a4a #1d1d1f #2c3e50 #2ecc71 #3b82f6 #3d8da0 #4a5568 #555 #6b7280 #86868b #888 #8a6ad1 #a7f3d0 #a84d24 #bfdbfe #c0392b #c45d2c #d97706 #dc2626 #e4e6ea #e5e5e7 #e67e22 #e74c3c #e9f4f1 #ecfdf5 #eff6ff #f5f7fa #f8f9fb #f9f7f4 #fafbfc #fbeeee #fde68a #fecaca #fef2f2 #fffbeb #ffffff #fff'.split(' ');
const off = (block.match(/#[0-9a-fA-F]{3,6}\b/g) || []).map((c) => c.toLowerCase()).filter((c) => !PALETTE.includes(c));
ok(block.length > 200, 'O8.0 the block is there');
ok(off.length === 0, 'O8.1 DESIGN.md\'s colours only' + (off.length ? ' (off: ' + [...new Set(off)].join(', ') + ')' : ''));
ok(!/border-(left|right)\s*:|border-inline-start|box-shadow:\s*inset/.test(block), 'O8.2 no bar down one side');
ok(!/position:\s*(fixed|sticky)/.test(block) && !/spin|rotate\(/.test(block), 'O8.3 nothing pinned to the window, no spinner');
ok(/:focus-visible/.test(block) && /\[aria-disabled="true"\]/.test(block), 'O8.4 a focus ring on the switch and the links; an "off" button looks off');

console.log('── O9 the red-flag switch ──');
ok(/\bdrawsFlags\(\)/.test(fn('oneColumn')) && /\bdrawsFlags\(\)/.test(fn('liveList')) && (js.match(/CFG\.redflags_hidden/g) || []).length === 1, 'O9.0 one helper reads the switch; the top line, the card and the questions\' answer ask it');
run('CFG.redflags_hidden = 1');
p = page(DATA);
ok(!/red.?flag/i.test(p) && !/id="hdlv2-flags"|hdlv2-oc-flagchip/.test(p), 'O9.1 switch on, the page as it loads: no red-flag link, no card, no red-flag word (the states after it: the browser walk\'s TR1)');
const FLAGGED = '<p>RED FLAG<br>- What: A.<br>- Why: B.<br>- When: Same day<br>- Who: GP.<br>- How: Say so.</p><p>1. Bottom line<br>Fine.</p>';
const whole = run('healthPanel(' + JSON.stringify({ analysis_html: FLAGGED, written: 'x', note: 'n', approved: '' }) + ')');
// planner's gate line 1: a block in the prompt's own shape is not drawn (switch off it goes to the card); any other shape stays whole
ok(!/red.?flag|What: A\./i.test(whole) && whole.includes('<p>1. Bottom line<br>Fine.</p>'), 'O9.2 switch on: the RED FLAG block in the prompt\'s own shape is not drawn, in the text or a card; the rest is');
const odd = '<p>Red flags: none identified.</p><p>1. Bottom line<br>Fine.</p>';
ok(run('healthPanel(' + JSON.stringify({ analysis_html: odd, written: 'x', note: 'n', approved: '' }) + ')').includes(odd), 'O9.2b switch on: any other shape stays whole (counted in the report, not cut)');
run('liveAsked = []; liveShown = []');
const set = run('liveList(' + JSON.stringify({ questions: [], red_flag: 'Chest pain.' }) + ')');
ok(!/red.?flag|Chest pain/i.test(set) && /Nothing to add yet/.test(set), 'O9.3 switch on: a set that brings only a red flag shows "Nothing to add yet."');
run('CFG.live_listen = 0');
ok(!/Red flag|Chest pain/.test(run('liveList(' + JSON.stringify({ questions: [{ question: 'Q?', why: '' }], red_flag: 'Chest pain.' }) + ')')), 'O9.4 switch on: the questions\' red line is not drawn in the two-column card either');
run('CFG.live_listen = 1; CFG.redflags_hidden = 0');
p = page(DATA);
ok(/id="hdlv2-flags"/.test(p) && /hdlv2-oc-flagchip/.test(p) && !run('healthPanel(' + JSON.stringify({ analysis_html: FLAGGED, written: 'x', note: 'n', approved: '' }) + ')').includes('RED FLAG'), 'O9.5 switch 0: Story 4 as before (the card and the link; the block goes to the card)');

console.log(`\nPASS=${PASS} FAIL=${FAIL}`);
process.exit(FAIL ? 1 : 0);
