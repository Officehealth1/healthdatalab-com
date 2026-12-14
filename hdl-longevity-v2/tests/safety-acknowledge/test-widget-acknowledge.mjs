#!/usr/bin/env node
/**
 * Plan 83 (hdlv2_ff_safety_acknowledge) in widget/hdl-lead-magnet.js, run in vm against the REAL server
 * payload (dump-payload.php → HDLV2_Safety_Content::acknowledge_payload()).
 *   S1  step 01: the tick inside the card above "Section 01": one sentence, its key phrase in red, star, "More";
 *       Continue looks off (aria-disabled) and waits for it (addendum 2: U1-U4)
 *   S3  no safety answers: the lead payload carries the tick and no safety key; the step before the result
 *       has no box and no field
 *   S4  the information box: today's labels in today's two urgency groups, today's support lines, letter for letter
 *   R   the router: an unticked visitor (a kept copy never carries the tick) is taken to step 01 and back;
 *       the result waits for the information step; switch off = straight on, as today
 *   H   the holding address keeps the tick, so answers held while the server is busy are not refused later
 *   W   plan 111 (hdlv2_ff_safety_one_list): with the server's block, one heading, one list of 18 with bullets, one box
 *       of numbers (UK, US, check your own); without it, today's step letter for letter; every mix of old and new
 *       script and words shows no "undefined" and no box without a number
 * Run: node tests/safety-acknowledge/test-widget-acknowledge.mjs   Exit: 0 all pass, 1 any fail
 */
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

let PASS = 0, FAIL = 0;
const ok = (c, l) => { c ? PASS++ : FAIL++; console.log((c ? '  PASS  ' : '  FAIL  ') + l); };
const HERE = fileURLToPath(new URL('.', import.meta.url));
const js = fs.readFileSync(new URL('../../widget/hdl-lead-magnet.js', import.meta.url), 'utf8');
const BASE = 'd92ddb8';
const old = execFileSync('git', ['show', BASE + ':hdl-longevity-v2/widget/hdl-lead-magnet.js'], { cwd: HERE, encoding: 'utf8', maxBuffer: 8 << 20 });
const cutIn = (text, head, end) => { const at = text.indexOf(head); return at < 0 ? '' : text.slice(at, text.indexOf(end, at) + end.length); };
const cut = (head, end) => cutIn(js, head, end);
const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const vis = (h) => h.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&');
const done = () => { console.log(`\nPASS=${PASS} FAIL=${FAIL}`); process.exit(FAIL ? 1 : 0); };

let A = null;
try { A = JSON.parse(execFileSync('php', [HERE + 'dump-payload.php'], { encoding: 'utf8' })); } catch (e) { A = null; }
ok(A && A.version && A.words && A.groups, 'the server payload loads (HDLV2_Safety_Content::acknowledge_payload)');
const helpers = ['ackBoxHtml', 'ackInfoHtml', 'injectAckStyles'].map((n) => cut('  function ' + n + '(', '\n  }\n'));
const linesVar = cut('  var ACK_TODAY_LINES = ', '};\n');
ok(helpers.every(Boolean) && linesVar !== '', 'ackBoxHtml, ackInfoHtml, injectAckStyles and ACK_TODAY_LINES are top-level in the widget');
if (!A || !helpers.every(Boolean) || !linesVar) done();
const W = A.words;
const css = helpers[2];

// Today's lists, from the base commit (the labels must be these, letter for letter).
const listSrc = (t) => { const a = t.indexOf('    var SFX_SYMPTOMS = ['); return a < 0 ? '' : t.slice(a, t.indexOf('    var sfxSel = ', a)); };
const lists = vm.runInNewContext(listSrc(old) + '; ({ SFX_SYMPTOMS, SFX_MH })');
ok(listSrc(js) === listSrc(old), 'the widget\'s symptom and mood lists are unchanged since ' + BASE);

// ── A fake page: an element exists once the markup (or an inserted line) names its id ──
function page(cfg, answers = {}) {
  const els = {}, inserted = [];
  const html = () => ctx.contentEl.innerHTML + inserted.join('');
  const el = (id) => {
    const attrs = {}, handlers = {};
    const tag = (html().match(new RegExp('<(\\w+)[^>]*id="' + id + '"')) || [])[1];
    const a = html().match(new RegExp('id="' + id + '"[^>]*')) || [''];
    a[0].replace(/([\w-]+)="([^"]*)"/g, (m, k, v) => { attrs[k] = v; });
    const node = { id, tag, attrs, handlers, style: {}, checked: / checked/.test(a[0]), hidden: / hidden/.test(a[0]), focused: false,
      setAttribute(k, v) { attrs[k] = String(v); }, removeAttribute(k) { delete attrs[k]; }, getAttribute(k) { return k in attrs ? attrs[k] : null; },
      addEventListener(t, f) { handlers[t] = f; }, click() { if (tag === 'input') { node.checked = !node.checked; handlers.change && handlers.change.call(node); } else if (handlers.click) handlers.click.call(node); },
      focus() { node.focused = true; }, insertAdjacentHTML(pos, h) { inserted.push(h); },
      remove() { delete els[id]; const i = inserted.findIndex((h) => h.indexOf('id="' + id + '"') !== -1); if (i !== -1) inserted.splice(i, 1); } };
    return node;
  };
  const ctx = { contentEl: { innerHTML: '' }, id: 'hdlw-122', linkInvite: false, linkFrom: '', answers, cfg, went: [], styled: 0,
    B: { body: "'Inter',sans-serif", text: '#374151', border: '#e4e6ea', muted: '#6b7280' },
    escHtml: esc, goTo(n) { ctx.went.push(n); }, injectAckStyles() { ctx.styled++; },
    document: { getElementById: (i) => (html().indexOf('id="' + i + '"') !== -1 ? (els[i] = els[i] || el(i)) : null) } };
  return { ctx, html, inserted, els };
}
const q1Src = cut('    function ageLine(', '\n    }\n') + cut('    function ackLine(', '\n    }\n') + cut('    function bindAck(', '\n    }\n') + cut('    function renderQ1(', '\n    }\n');
const boxSrc = helpers[0];
function step01(cfg, answers) {
  const p = page(cfg, answers);
  vm.runInNewContext(boxSrc + '\n' + q1Src + '\nrenderQ1();', p.ctx);
  return p;
}
const press = (p, age = '44', sex = 'female') => {
  const box = p.ctx.document.getElementById('hdlw-122-q1age');
  box.value = age;
  if (sex) p.ctx.answers.q1_sex = sex;
  p.ctx.document.getElementById('hdlw-122-q1next').click();
};
const ON = { safetyAck: A };

console.log('── S1: the tick on step 01 ──');
ok(cut('    function ackLine(', '\n    }\n') !== '' && cut('    function bindAck(', '\n    }\n') !== '', 'ackLine and bindAck are found');
let p = step01(ON, {});
let h = p.ctx.contentEl.innerHTML;
const at = { box: h.indexOf('<div class="hdlw-ack"'), opener: h.indexOf('class="hdlw-q-opener"'), section: h.indexOf('Section 01 · Calibration') };
ok(at.box === 0 && at.box < at.opener && at.opener < at.section, 'S1.1 the tick block opens the card, above "Section 01 · Calibration"');
ok(/<input type="checkbox" id="hdlw-122-ack"[^>]*>/.test(h) && /<label for="hdlw-122-ack"/.test(h), 'S1.2 a real checkbox with its own label');
// Addendum 2: the box says it once. One sentence beside the tick (its key phrase in red), the star, "More" on the same row.
const sentence = esc(W.label_start) + ' <strong class="hdlw-ack-key">' + esc(W.label_key) + '</strong> ' + esc(W.label_end);
const ackLabel = '<label for="hdlw-122-ack">' + sentence + '<span class="hdlw-ack-star" aria-hidden="true">*</span><span class="hdlw-ack-sr"> ' + esc(W.required) + '</span></label>';
const moreBtn = '<button type="button" class="hdlw-ack-more" id="hdlw-122-ack-more" aria-expanded="false" aria-controls="hdlw-122-ack-more-text">' + esc(W.more_button) + '<span class="hdlw-ack-chev" aria-hidden="true"></span></button>';
ok(h.indexOf('hdlw-ack-line') === -1 && !('line' in W) && !('label' in W), 'U1.1 no separate red line: the box says it once');
ok(!/id="hdlw-122-ack"[^>]*aria-describedby/.test(h), 'U1.2 the checkbox names no missing line (its label is the sentence)');
ok(W.label_key === 'not a replacement for a health assessment' && h.indexOf(ackLabel) !== -1,
  'U1.3 one sentence beside the tick, its key phrase in red (strong), a red star hidden from screen readers, "(required)" for them');
ok(h.indexOf('<div class="hdlw-ack" lang="en"><div class="hdlw-ack-row" id="hdlw-122-ack-row"><input type="checkbox" id="hdlw-122-ack"><div class="hdlw-ack-text">'
  + ackLabel + moreBtn + '<p class="hdlw-ack-more-text" id="hdlw-122-ack-more-text" hidden>' + esc(W.more) + '</p></div></div></div>') === 0,
  'U1.4 the whole box, letter for letter: "More" right after the sentence on its row, the opened text under the sentence');
ok(/<button type="button" class="hdlw-ack-more" id="hdlw-122-ack-more" aria-expanded="false" aria-controls="hdlw-122-ack-more-text">More/.test(h)
  && /<p class="hdlw-ack-more-text" id="hdlw-122-ack-more-text" hidden>/.test(h) && h.indexOf(esc(W.more)) !== -1, 'S1.6 "More" is a button that says it is closed; the longer text is hidden');
ok(p.ctx.styled === 1, 'S1.7 the styles are put on the page with the block');
ok(!lists.SFX_SYMPTOMS.concat(lists.SFX_MH).some((r) => h.indexOf(r.t) !== -1), 'S1.8 no warning sign on step 01 (not the first thing they see)');

let next = p.ctx.document.getElementById('hdlw-122-q1next');
ok(next.getAttribute('aria-disabled') === 'true' && !/id="hdlw-122-q1next"[^>]* disabled/.test(h), 'U2.1 unticked: Continue says it is off (aria-disabled) and stays focusable (no disabled attribute)');
press(p);
ok(p.ctx.went.length === 0, 'S1.9 Continue without the tick: nothing moves');
ok(next.getAttribute('aria-disabled') === 'true', 'U2.2 pressed while off: still off');
const err = p.inserted.join('');
ok(/<p id="hdlw-122-ack-err" role="alert" class="hdlw-ack-err">Please tick the box to continue\.<\/p>/.test(err), 'S1.10 beside the box: "Please tick the box to continue." (role alert)');
let box = p.ctx.document.getElementById('hdlw-122-ack');
ok(box.getAttribute('aria-invalid') === 'true' && box.getAttribute('aria-describedby') === 'hdlw-122-ack-err' && box.focused, 'S1.11 the box is marked invalid, tied to the message, and focused');
const more = p.ctx.document.getElementById('hdlw-122-ack-more'), moreText = p.ctx.document.getElementById('hdlw-122-ack-more-text');
more.click();
ok(more.getAttribute('aria-expanded') === 'true' && moreText.hidden === false, 'S1.12 "More" opens the longer text and says so');
more.click();
ok(more.getAttribute('aria-expanded') === 'false' && moreText.hidden === true, 'S1.13 pressed again, it closes');
box.click();
ok(JSON.stringify(p.ctx.answers._safetyAck) === JSON.stringify({ notice: 'not_assessment', version: A.version }) && !p.ctx.document.getElementById('hdlw-122-ack-err'),
  'S1.14 ticked: the tick is kept as {notice: not_assessment, version}; the message goes');
ok(box.getAttribute('aria-describedby') === null && box.getAttribute('aria-invalid') === null, 'S1.15 ticked: no longer invalid, no longer tied to a message');
ok(next.getAttribute('aria-disabled') === null, 'U2.3 ticked: Continue looks and works as today');
press(p);
ok(JSON.stringify(p.ctx.went) === '[1]', 'S1.16 ticked (and "More" never needed): Continue moves on');
box.click();
ok(!('_safetyAck' in p.ctx.answers), 'S1.17 unticked again: the tick is gone');
ok(next.getAttribute('aria-disabled') === 'true', 'U2.4 unticked again: Continue is off again');
p = step01(ON, { _safetyAck: { notice: 'not_assessment', version: A.version } });
ok(/<input type="checkbox" id="hdlw-122-ack"[^>]* checked>/.test(p.ctx.contentEl.innerHTML), 'S1.18 back on step 01 after ticking: the box shows ticked');
ok(p.ctx.document.getElementById('hdlw-122-q1next').getAttribute('aria-disabled') === null, 'U2.5 back on step 01 after ticking: Continue is on');
p = step01({}, {});
ok(p.ctx.contentEl.innerHTML.indexOf('hdlw-ack') === -1 && p.ctx.styled === 0, 'S1.19 switch off: no tick block, no styles (step 01 as today; tests/input-checks pins it to the character)');
ok(p.ctx.document.getElementById('hdlw-122-q1next').getAttribute('aria-disabled') === null, 'U4.1 switch off: Continue is always on, as today');
press(p);
ok(JSON.stringify(p.ctx.went) === '[1]', 'S1.20 switch off: Continue as today');

console.log('── S4 / S3: the information box ──');
const ictx = { escHtml: esc };
vm.createContext(ictx);
vm.runInContext(linesVar + helpers[1], ictx);
ictx.A = A; ictx.L = lists;
const info = vm.runInContext('ackInfoHtml(A, L.SFX_SYMPTOMS, L.SFX_MH, "hdlw-122")', ictx);
ok(info.indexOf('<h2 class="hdlw-q-title">' + esc(W.info_title) + '</h2>') !== -1 && info.indexOf(esc(W.info_line)) !== -1, 'S4.1 his heading and his line');
const groups = [...info.matchAll(/<h3 class="hdlw-q-section">([^<]*)<\/h3>\s*<ul class="hdlw-ack-list">(.*?)<\/ul>/g)].map((m) => ({ head: vis(m[1]), items: [...m[2].matchAll(/<li>(.*?)<\/li>/g)].map((x) => vis(x[1])) }));
const label = (keys) => lists.SFX_SYMPTOMS.filter((r) => keys.indexOf(r.k) !== -1).map((r) => r.t);
ok(groups.length === 3, 'S4.2 three lists: two urgency groups and the mood block');
ok(groups[0] && groups[0].head === W.info_today && JSON.stringify(groups[0].items) === JSON.stringify(label(A.groups.today)) && groups[0].items.length === 4, 'S4.3 "' + W.info_today + '": the four today labels, letter for letter');
ok(groups[1] && groups[1].head === W.info_week && JSON.stringify(groups[1].items) === JSON.stringify(label(A.groups.week)) && groups[1].items.length === 10, 'S4.4 "' + W.info_week + '": the ten this-week labels, letter for letter');
ok(groups[2] && groups[2].head === 'How you’ve been feeling' && JSON.stringify(groups[2].items) === JSON.stringify(lists.SFX_MH.map((r) => r.t)), 'S4.5 the mood block: today\'s heading and its four labels, letter for letter');
ok(groups.flatMap((g) => g.items).length === 18, 'S4.6 every one of the eighteen signs is there once');
// Today's support lines: the callouts of renderHardScreen and renderCrisisScreen, run as they are.
const callout = (fn, call) => {
  const c = { contentEl: { innerHTML: '' }, id: 'x', document: { getElementById: () => null }, goTo() {}, renderHardScreen() {} };
  vm.runInNewContext(cut('    function ' + fn + '(', '\n    }\n') + '\n' + call, c);
  return (c.contentEl.innerHTML.match(/<p class="hdlw-callout-body">(.*?)<\/p>/) || [])[1];
};
const hard = callout('renderHardScreen', 'renderHardScreen();'), crisis = callout('renderCrisisScreen', 'renderCrisisScreen(false);');
const bodies = [...info.matchAll(/<p class="hdlw-callout-body">(.*?)<\/p>/g)].map((m) => m[1]);
ok(hard && bodies[0] === hard, 'S4.7 under the symptoms: today\'s "doctor" line, letter for letter (NHS 111 / GP / 999)');
ok(crisis && bodies[1] === crisis, 'S4.8 under the mood block: today\'s support lines, letter for letter (999, Samaritans, NHS 111, Shout)');
ok(!/<input|<select|<textarea|<label|checkbox|data-sfx/.test(info), 'S3.1 no box, no field, no tick row on the information step');
ok(info.indexOf(esc(W.info_small)) !== -1 && new RegExp('<button id="hdlw-122-ack-go" type="button" class="hdlw-cta">' + W.info_button + '</button>').test(info), 'S4.9 the small print and one button, "' + W.info_button + '"');
ok(info.indexOf('One last check') === -1 && info.indexOf('Tick anything') === -1, 'S4.10 nothing on it asks a question');

console.log('── W: plan 111, the one list and the country block ──');
// LIVE's form today (0.49.29's file = 045ea7b's, md5 15f77764): its information step, run as it is.
const LIVE_BASE = '045ea7b';
const live = execFileSync('git', ['show', LIVE_BASE + ':hdl-longevity-v2/widget/hdl-lead-magnet.js'], { cwd: HERE, encoding: 'utf8', maxBuffer: 8 << 20 });
const liveInfo = (payload) => {
  const c = { escHtml: esc, A: payload, L: lists };
  vm.runInNewContext(cutIn(live, '  var ACK_TODAY_LINES = ', '};\n') + cutIn(live, '  function ackInfoHtml(', '\n  }\n') + '; out = ackInfoHtml(A, L.SFX_SYMPTOMS, L.SFX_MH, "hdlw-122")', c);
  return c.out;
};
const newInfo = (payload) => { ictx.A = payload; return vm.runInContext('ackInfoHtml(A, L.SFX_SYMPTOMS, L.SFX_MH, "hdlw-122")', ictx); };
let A1 = null;
try { A1 = JSON.parse(execFileSync('php', [HERE + 'dump-payload.php', 'one_list'], { encoding: 'utf8' })); } catch (e) { A1 = null; }
ok(A1 && A1.contacts && Array.isArray(A1.contacts.countries) && !('contacts' in A), 'W0 the server payload with the switch on carries the block; with it absent, none');
// Without the server's block (red run before the server change), the form is still tested on the plan's own words.
if (!(A1 && A1.contacts)) A1 = Object.assign({}, A, { contacts: { intro: 'Emergency and health numbers are different in every country. Please look up the ones for your country.',
  countries: [{ title: 'In the UK', lines: [{ label: 'Emergency', value: '999' }, { label: 'Urgent advice', value: 'NHS 111 or your GP' }, { label: 'To talk to someone', value: 'Samaritans, call 116 123, free, any time' }, { label: 'By text', value: 'Shout, text 85258' }] },
    { title: 'In the US', lines: [{ label: 'Emergency', value: '911' }, { label: 'To talk to someone', value: 'call or text 988, free, any time' }] }],
  other: 'Anywhere else, please check the numbers for your own country.' } });
const C1 = A1.contacts;
const one = newInfo(A1);
const oneVis = vis(one);
ok(oneVis.indexOf(W.info_week) === -1, 'W1 "' + W.info_week + '" is not on the step');
const heads = [...one.matchAll(/<h3 class="hdlw-q-section">([^<]*)<\/h3>/g)].map((m) => vis(m[1]));
const uls = [...one.matchAll(/<ul class="hdlw-ack-list">(.*?)<\/ul>/g)].map((m) => [...m[1].matchAll(/<li>(.*?)<\/li>/g)].map((x) => vis(x[1])));
const order = label(A.groups.today).concat(label(A.groups.week), lists.SFX_MH.map((r) => r.t));
ok(JSON.stringify(heads) === JSON.stringify([W.info_today]), 'W2.1 one heading, "' + W.info_today + '"');
ok(uls.length === 1 && uls[0].length === 18 && JSON.stringify(uls[0]) === JSON.stringify(order), 'W2.2 one list of 18 in order: the 4 today signs, the 10 this-week signs, the 4 feeling lines');
ok(oneVis.indexOf('How you’ve been feeling') === -1 && oneVis.indexOf('How you\'ve been feeling') === -1, 'W2.3 no "How you’ve been feeling" heading');
ok(/\.hdlw-ack-list\{[^}]*list-style:disc/.test(css) && /\.hdlw-ack-list li\{[^}]*list-style:disc/.test(css), 'W3 the form\'s own rule gives the list and each line a disc (a host page that turns bullets off loses)');
const boxes = [...one.matchAll(/<div class="hdlw-callout">(.*?)<\/div>/g)].map((m) => m[1]);
ok(boxes.length === 1, 'W4.1 one box after the list, in place of today\'s two');
// R1 (planner's gate): the form joins a number's digit groups with a no-break space, so "116 123" never splits over two
// lines; the table's value is unchanged and, with the no-break space read as a space, the visible words are the table's.
const nb = (s) => s.replace(/(\d) (?=\d)/g, '$1&nbsp;');
const bx = boxes[0] || '', bxVis = vis(bx).replace(/&nbsp;/g, ' ');
const parts = [C1.intro].concat(...C1.countries.map((c) => [c.title].concat(c.lines.map((l) => l.label + ': ' + l.value))), [C1.other]);
let at4 = -1;
ok(parts.every((t) => { const i = bxVis.indexOf(t, at4 + 1); const fine = i > at4; at4 = i; return fine; }), 'W4.2 in order: the intro, "In the UK" and its lines, "In the US" and its lines, the line asking everyone to check their own');
ok(['999', 'NHS 111', '116 123', '85258', '911', '988'].every((n) => bxVis.indexOf(n) !== -1), 'W4.3 each number is in the box (999, NHS 111, 116 123, 85258, 911, 988)');
ok(C1.countries.every((c) => c.lines.every((l) => bx.indexOf(esc(l.label) + ': <b>' + nb(esc(l.value)) + '</b>') !== -1)) && C1.countries.every((c) => bx.indexOf('<b>' + esc(c.title) + '</b>') !== -1), 'W4.4 each value in bold after its label; each country\'s name in bold');
const todayLines = vm.runInNewContext(linesVar + '; ACK_TODAY_LINES');
ok([todayLines.doctor, todayLines.support].every((t) => one.indexOf(t) === -1) && one.indexOf('A&amp;E') === -1, 'W4.5 none of today\'s two UK sentences');
ok(one.indexOf(esc(W.info_title)) !== -1 && one.indexOf(esc(W.info_line)) !== -1 && one.indexOf(esc(W.info_small)) !== -1 && one.indexOf('id="hdlw-122-ack-go"') !== -1, 'W4.6 the title, the line, the button and the small line stay');
ok(!/<input|<select|<textarea|<label|checkbox|data-sfx|<a /.test(one), 'W4.7 still nothing to fill in, tick or press but the button; no link');
const grouped = C1.countries.flatMap((c) => c.lines.map((l) => l.value)).filter((v) => /\d \d/.test(v));
ok(grouped.length > 0 && grouped.every((v) => bx.indexOf(nb(esc(v))) !== -1) && !/\d \d/.test(bx), 'W4.8 a number never breaks over two lines: its digit groups are joined by a no-break space (' + grouped.join(' | ') + '); no plain space between two digits in the box');
// W5: no block = today's step, letter for letter (LIVE's own function on the same payload)
ok(newInfo(A) === liveInfo(A), 'W5.1 block absent: the step is LIVE\'s today, letter for letter (two headings, two boxes)');
const bad = (h) => /undefined|null|NaN|\[object|<b><\/b>|<p class="hdlw-callout-body"><\/p>|: <b><\/b>|<br><br>|<br><\/p>/.test(h);
ok(!bad(one), 'W5.2 the full block: no "undefined", no empty line');
const mk = (contacts) => Object.assign({}, A1, { contacts });
const gaps = [
  ['a line with no value', { intro: C1.intro, other: C1.other, countries: [{ title: 'In the UK', lines: [{ label: 'Emergency' }, { label: 'By text', value: 'Shout, text 85258' }] }] }],
  ['a country with no lines', { intro: C1.intro, other: C1.other, countries: [{ title: 'In the US', lines: [] }, C1.countries[0]] }],
  ['no intro, no other', { countries: C1.countries }],
  ['a line that is not an object', { intro: C1.intro, countries: [{ title: 'In the UK', lines: [null, 'x', { label: 'Emergency', value: '999' }] }] }],
  ['a country with no title', { countries: [{ lines: [{ label: 'Emergency', value: '999' }] }] }],
];
for (const [name, c] of gaps) {
  const h = newInfo(mk(c)), box1 = [...h.matchAll(/<div class="hdlw-callout">(.*?)<\/div>/g)];
  ok(!bad(h) && box1.length === 1 && /\d{3}/.test(vis(box1[0][1])) && (h.match(/<h3 /g) || []).length === 1, 'W5.3 ' + name + ': no "undefined", no empty line, one box, still a number');
}
for (const [name, c] of [['no countries', { intro: C1.intro, other: C1.other }], ['countries with no usable line', { intro: C1.intro, countries: [{ title: 'In the UK', lines: [{ label: 'Emergency' }] }] }], ['the block is not an object', 'yes'], ['countries is not a list', { countries: 'GB' }]]) {
  ok(newInfo(mk(c)) === liveInfo(A), 'W5.4 ' + name + ': today\'s step (never a box with no number)');
}
const hostile = newInfo(mk({ intro: '<img src=x onerror=1>', other: '"&', countries: [{ title: '<b>UK</b>', lines: [{ label: '<i>E</i>', value: '<script>9</script>' }] }] }));
ok(hostile.indexOf('<img') === -1 && hostile.indexOf('<script>') === -1 && hostile.indexOf('<i>') === -1 && hostile.indexOf('&lt;script&gt;9&lt;/script&gt;') !== -1 && hostile.indexOf('&quot;&amp;') !== -1, 'W5.5 every server string is escaped');
// S7: the mixes. New words + LIVE's form today (the switch on before the shop moves): today's step, nothing missing.
const liveOn = liveInfo(A1);
const composed = C1.countries.flatMap((c) => c.lines.map((l) => l.label + ': ' + l.value)), liveOnVis = vis(liveOn).replace(/&nbsp;/g, ' ');
ok(liveOn === liveInfo(A) && !bad(liveOn) && composed.every((t) => liveOnVis.indexOf(t) === -1), 'W6.1 switch on + LIVE\'s form today (shop not moved yet): today\'s step exactly, no "undefined", none of the block\'s own lines (LIVE\'s form ignores the block)');
ok(newInfo(A) === liveInfo(A), 'W6.2 switch off (or taken back) + the new form: today\'s step exactly');

console.log('── R: the router ──');
const goSrc = cut('    function goTo(step) {', '\n    }\n'), infoSrc = cut('    function renderSafetyInfo() {', '\n    }\n');
ok(goSrc !== '' && infoSrc !== '', 'goTo and renderSafetyInfo are found');
function router(cfg, answers) {
  const r = { cfg, answers, shown: [], kept: [], ackBack: 0, infoSeen: false, id: 'hdlw-122', SFX_SYMPTOMS: lists.SFX_SYMPTOMS, SFX_MH: lists.SFX_MH,
    kept_: null, updateProgress() {}, updateStep() {}, updateNavArrows() {}, stepEl: { innerHTML: '' }, escHtml: esc, injectAckStyles() {},
    contentEl: { innerHTML: '', scrollIntoView() {} }, handlers: {} };
  r.told = []; r.tell = (t) => r.told.push(t); // plan 98: what the host page is told
  r.kept = { set: (a, s) => r.kept_.push(s) }; r.kept_ = [];
  ['renderQ1', 'renderQ2', 'renderQ3', 'renderQ4', 'renderQ5', 'renderQ6', 'renderQ7', 'renderQ8', 'renderQ9', 'renderContact', 'renderResult']
    .forEach((n, i) => { r[n] = () => r.shown.push(i); });
  r.document = { getElementById: (i) => (r.contentEl.innerHTML.indexOf('id="' + i + '"') !== -1 ? { style: {}, addEventListener: (t, f) => { r.handlers[i] = f; } } : (/nav-/.test(i) ? { style: {} } : null)) };
  vm.createContext(r);
  vm.runInContext(linesVar + helpers[1] + '\n' + infoSrc + '\n' + goSrc, r);
  return r;
}
let r = router(ON, { q1_age: 40, q1_sex: 'male', q2a: 2, q2b: 'even', q3: 'a', q4: 'a', q5: 'a' });
vm.runInContext('goTo(5)', r);
ok(JSON.stringify(r.shown) === '[0]' && r.ackBack === 5, 'R1 unticked (a resumed visitor): asked for step 6 → step 01 first, the place remembered');
r.answers._safetyAck = { notice: 'not_assessment', version: A.version };
vm.runInContext('goTo(1)', r);
ok(JSON.stringify(r.shown) === '[0,5]' && r.ackBack === 0, 'R2 after the tick, Continue goes back to where they were');
vm.runInContext('goTo(1)', r);
ok(r.shown[r.shown.length - 1] === 1, 'R3 later, Continue on step 01 goes to step 02 as today');
vm.runInContext('goTo(10)', r);
ok(r.shown[r.shown.length - 1] === 1 && r.contentEl.innerHTML.indexOf('id="hdlw-122-ack-go"') !== -1 && r.stepEl.innerHTML === '<b>Safety</b>', 'R4 the result waits: the information step shows first');
ok(!('_safety' in r.answers) && !('_safetyDone' in r.answers), 'R5 the information step sets no safety answer');
ok(JSON.stringify(r.told) === '["hdlw:safety-check"]', 'R5b the host page is told the safety step was reached (altituding stops its reminder), once');
r.handlers['hdlw-122-ack-go']();
ok(r.shown[r.shown.length - 1] === 10 && r.infoSeen === true, 'R6 "' + W.info_button + '" → the result');
ok(r.told.length === 1, 'R6b the result tells nothing more about the safety step');
r = router({}, {});
vm.runInContext('goTo(5); goTo(10)', r);
ok(JSON.stringify(r.shown) === '[5,10]' && r.contentEl.innerHTML === '', 'R7 switch off: straight on, no information step (as today)');
ok(r.told.length === 0, 'R7b switch off: the router tells nothing (the old step tells, as today)');
r = router(ON, { q1_age: 40, q1_sex: 'male', _name: 'E2E 1211 S2', _email: 'e@example.test' });
vm.runInContext('goTo(10)', r);
ok(JSON.stringify(r.shown) === '[0]' && r.ackBack === 10, 'R8 the settings came late (no tick yet) and the contact step is sent: step 01 first');
r.answers._safetyAck = { notice: 'not_assessment', version: A.version };
vm.runInContext('goTo(1)', r);
ok(JSON.stringify(r.shown) === '[0]' && r.contentEl.innerHTML.indexOf('id="hdlw-122-ack-go"') !== -1, 'R9 after the tick: the information step, then the result (never the result first)');

console.log('── S3: the lead payload ──');
const paySrc = cutIn(js, '      var payload = {', '      if (inviteToken) payload.invite_token = inviteToken;\n');
ok(paySrc !== '', 'the payload lines of renderResult are found');
const pay = (answers) => vm.runInNewContext(paySrc + '; payload', { answers, cfg: { pracId: '122' }, id: 'x', rate: 1, inviteToken: '', document: { getElementById: () => null } });
const P = pay(Object.assign({ _name: 'E2E 1211 S1', _email: 'e@example.test' }, r.answers, { _safetyAck: { notice: 'not_assessment', version: A.version } }));
ok(!('safety' in P) && JSON.stringify(P.safety_ack) === JSON.stringify({ notice: 'not_assessment', version: A.version }), 'S3.2 the lead carries the tick as safety_ack and no safety key');

console.log('── Style ──');
ok(/\.hdlw-ack-key\{[^}]*color:#dc2626[^}]*font-weight:600/.test(css) && /\.hdlw-ack-star\{[^}]*color:#dc2626/.test(css) && /\.hdlw-ack-err\{[^}]*color:#dc2626/.test(css), 'the key phrase (weight 600), the star and the message are the status palette\'s red');
const offRule = (js.match(/\.hdlw-cta:disabled\{([^}]*)\}/) || [])[1];
ok(offRule === 'opacity:0.6;cursor:default;' && css.indexOf('.hdlw-cta[aria-disabled="true"]{' + offRule + '}') !== -1, 'U2.6 an off Continue has the form\'s own off look (.hdlw-cta:disabled)');
ok(/\.hdlw-cta\[aria-disabled="true"\]:hover\{background:var\(--hdl-accent-deep,#004F59\);border-color:var\(--hdl-accent-deep,#004F59\);\}/.test(css), 'U2.7 hovering an off Continue does not light it up');
const boxRules = css.match(/\.hdlw-ack(?:-row|-text|-key|-more|-more-text|-err)?(?:[ \w]*)\{[^}]*\}/g) || [];
const sizes = boxRules.join('').match(/font-size:[\d.]+px/g) || [];
ok(/\.hdlw-ack-row label\{font-size:13px;line-height:1\.55;color:' \+ B\.text/.test(css) && /\.hdlw-ack-more-text\{[^}]*font-size:13px;line-height:1\.55/.test(css)
  && sizes.length >= 3 && sizes.every((s) => parseFloat(s.slice(10)) >= 13), 'U3.1 the box\'s text is the form\'s 13 px with the prompt\'s line height, nothing smaller');
ok(!/border-left:\s*[2-9]px|border-left:[^;]*(#3d8da0|#dc2626|accent)/.test(css), 'no coloured rail (no accent border-left)');
ok(/\.hdlw-ack-info \.hdlw-callout\{border-left:1px solid ' \+ B\.border/.test(css), 'the information step\'s boxes drop the callout\'s teal rail for the neutral border');
ok(/:focus-visible/.test(css), 'keyboard focus is visible on the box and "More"');

console.log('── H: the holding address keeps the tick ──');
const require = createRequire(import.meta.url);
const fn = require('../../../netlify/functions/stage1-hold.js');
const fakeValue = 'not-a-real-value';
process.env.BREVO_API_KEY = fakeValue; process.env.BREVO_WAITING_LIST_ID = '77';
const ups = [];
fn.deps.brevo = async (method, path, body) => { if (method === 'POST' && path === '/v3/contacts') ups.push(JSON.parse(body)); return { status: 201, body: '{}', headers: {} }; };
const lead = (over) => Object.assign({ practitioner_id: 122, name: 'E2E 1211 S1', email: 'hold@example.test', q1_age: 44, q1_sex: 'male', q2a: 3, q2b: 'even',
  q3: 'b', q4: 'b', q5: 'b', q6: 'b', q7: 'a', q8: 'b', q9: 'b', rate_of_ageing_result: 1.02 }, over);
const held = async (body, ip) => { ups.length = 0; const res = await fn.handler({ httpMethod: 'POST', headers: { 'cf-connecting-ip': ip }, body: JSON.stringify(body) }); return { res, stored: ups[0] ? JSON.parse(ups[0].attributes.HDL_STAGE1_PAYLOAD) : null }; };
let hr = await held(lead({ safety_ack: { notice: 'not_assessment', version: A.version, extra: 'x' } }), '198.51.100.83');
ok(hr.res.statusCode === 202 && JSON.stringify(hr.stored.safety_ack) === JSON.stringify({ notice: 'not_assessment', version: A.version }), 'H1 the tick is held as {notice, version}, nothing else');
hr = await held(lead({ safety_ack: { notice: 'a', version: '2026-11-13.2', country: 'GB' } }), '198.51.100.84');
ok(hr.res.statusCode === 202 && !('safety_ack' in hr.stored), 'H2 a notice press is not held as a tick');
hr = await held(lead({ safety_ack: { notice: 'not_assessment', version: 'x'.repeat(400) } }), '198.51.100.85');
ok(hr.res.statusCode === 202 && !('safety_ack' in hr.stored), 'H3 a version that is not one is dropped');
hr = await held(lead({ safety: { symptoms: ['chest_pain'] }, safety_ack: { notice: 'not_assessment', version: A.version } }), '198.51.100.86');
ok(hr.res.statusCode === 422, 'H4 safety answers are still never held (422, as before)');

done();
