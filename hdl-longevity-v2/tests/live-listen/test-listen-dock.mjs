#!/usr/bin/env node
/**
 * The Listen card on the consultation screen (assets/js/hdlv2-consultation.js, the REAL functions, in vm against
 * fake elements, a fake clock and a fake fetch; the listening engine is a fake with the real API).
 * Plan 17 (v0.49.14): the card sits in the page, above the transcript box; nothing is pinned to the window and
 * nothing is asked of the AI without a click. The checks keep plan 15's numbers where the meaning holds.
 *   D.0 the card is in the page (nothing is put on the page body): "Listen", "Suggest questions", a status line.
 *   D.1 (T1.2) however much is heard, no request leaves by itself; the automatic path is gone from the script.
 *   D.2 a piece lands while the practitioner types: text, cursor, selection and the box's scroll untouched; the
 *       words go at the end; the notes save themselves (an input event).
 *   D.3 questions land on a click: focus does not move.
 *   D.4 (T1.3) five questions answered, four shown, each a tick box labelled by its question; a tick puts the
 *       question in asked[] and survives the next "Suggest questions"; unticking takes it out again.
 *   D.5 no fold, no one-line head: the card is always open in the page.
 *   D.6 each state's line, word for word.
 *   D.7 "Listen" on: the mic and upload icons are disabled (no "Listening is on." line: Addendum 10); off: back. "Listen" is
 *       disabled while the recorder is busy.
 *   D.8 the screen: with live_listen the page is one column with the card's place under the transcript (plan 92
 *       Addendum 8); no native
 *       pop-up and no microphone code in the listen code; the pieces' hourly limit says so.
 *   D.30 a meter of five bars, aria-hidden.  D.31 onLevel sets its level; 0 flattens it.
 *   D.32 the meter is hidden when not listening and still when paused; the card is marked while listening.
 *   D.33 the strip "Heard just now", hidden until the first words.  D.34 the words are set as text, never as HTML,
 *        and the notes box holds them too.  D.35 the newest words last; a long run keeps only its end; with "Listen"
 *        off the strip goes (Addendum 10), and a redraw keeps it away.
 *   D.36 the red line that comes with a set goes to the page's red section, its label its own element, escaped;
 *        a later set without one clears it.  D.37 a landed set shows "Updated HH:MM".
 *   D.39 switch off: a set is drawn as before.
 *   D.40 "reduce motion" in the stylesheet: the bars are held flat and the caret does not blink.
 *   D.41 the report-preparing screen replaces the notes box: listening stops, and words, a level or a state that
 *        arrive afterwards break nothing.
 *   T1.7 the box Listen fills is labelled "Consultation transcript".
 * Run: node tests/live-listen/test-listen-dock.mjs   Exit: 0 all pass, 1 any fail
 */
import fs from 'node:fs';
import vm from 'node:vm';

let PASS = 0, FAIL = 0;
const ok = (c, l) => { c ? PASS++ : FAIL++; console.log((c ? '  PASS  ' : '  FAIL  ') + l); };
const js = fs.readFileSync(new URL('../../assets/js/hdlv2-consultation.js', import.meta.url), 'utf8');
const cut = (head, end) => { const at = js.indexOf(head); return at < 0 ? '' : js.slice(at, js.indexOf(end, at) + end.length); };
const fn = (name) => cut('  function ' + name + '(', '\n  }\n');
const line = (head) => cut(head, '\n');
const NAMES = ['drawsFlags', 'liveCard', 'mountLiveQuestions', 'liveBusy', 'liveList', 'askLiveQuestions', 'tickQuestion', 'flagLine', 'showFlags',
  'listenCard', 'mountListen', 'toggleListen', 'listenState', 'appendToNotes', 'listenHeard', 'listenLevel', 'listenStrip', 'showReportPreparing'];
const VARS = ['  var LIVEQ_TITLE = ', '  var liveAsked = ', '  var liveBusyTimer = ', '  var liveShown = ', '  var LISTEN_LINES = ', '  var listen = ', '  var listenKey = ', '  var listenTail = '];
const GONE = ['listenDock', 'listenMaybeAsk', 'foldListen', 'listenPeek', 'listenMore', 'markAsked'].filter((n) => fn(n) !== '')
  .concat(['  var listenWords = ', '  var listenAskedAt = ', '  var listenAsking = ', '  var listenAutoOff = '].filter((v) => line(v) !== ''));
ok(GONE.length === 0, 'D.1x nothing of the pinned card or the automatic questions is left in the script' + (GONE.length ? ' (still there: ' + GONE.map((g) => g.trim()).join(', ') + ')' : ''));
ok(!/live-questions\/auto|X-HDLV2-Bg/.test(cut('  // ── QUESTIONS TO ASK NOW', '  // ── END LISTEN ──')), 'D.1y the automatic path and its background header are gone');
const missing = NAMES.filter((n) => fn(n) === '').concat(VARS.filter((v) => line(v) === ''));
ok(missing.length === 0, 'the listen functions and state are top-level in the consultation script' + (missing.length ? ' (missing: ' + missing.join(', ') + ')' : ''));
if (missing.length) { console.log(`\nPASS=${PASS} FAIL=${FAIL}`); process.exit(1); }
const SRC = [line('  function esc('), cut('  var LISTEN_LINES = ', '};\n'), ...VARS.filter((v) => v !== '  var LISTEN_LINES = ').map(line), ...NAMES.map(fn)].join('\n');

function dom() {
  const reg = {}; let active = null;
  function mk(id, tag, attrs = '') {
    const L = {}, at = {};
    (attrs.match(/\s[\w-]+(="[^"]*")?/g) || []).forEach((a) => { const m = a.trim().match(/^([\w-]+)(?:="([^"]*)")?$/); at[m[1]] = m[2] === undefined ? '' : m[2]; });
    const cls = new Set((at.class || '').split(/\s+/).filter(Boolean));
    const e = { id, tag, _html: '', kids: [], textContent: '', value: '', disabled: 'disabled' in at, hidden: 'hidden' in at, checked: 'checked' in at,
      selectionStart: 0, selectionEnd: 0, scrollTop: 0, scrollHeight: 500, clientHeight: 500, events: [],
      style: { p: {}, setProperty(k, v) { this.p[k] = String(v); }, getPropertyValue(k) { return k in this.p ? this.p[k] : ''; } },
      classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c), toggle: (c, f) => { (f === undefined ? !cls.has(c) : f) ? cls.add(c) : cls.delete(c); } },
      getAttribute: (k) => (k in at ? at[k] : null), setAttribute: (k, v) => { at[k] = String(v); },
      get innerHTML() { return e._html; }, set innerHTML(h) { e.kids.forEach((k) => delete reg[k]); e._html = h; e.kids = scan(h); },
      addEventListener: (t, f) => { (L[t] = L[t] || []).push(f); },
      dispatchEvent: (ev) => { e.events.push(ev.type); (L[ev.type] || []).forEach((f) => f.call(e, ev)); },
      fire: (t, ev = {}) => { (L[t] || []).forEach((f) => f.call(e, Object.assign({ type: t, target: e, preventDefault() {} }, ev))); },
      click: () => { if (!e.disabled) e.fire('click'); },
      focus: () => { active = e; }, setSelectionRange: (a, b) => { e.selectionStart = a; e.selectionEnd = b; },
      querySelectorAll: () => e.buttons || [] };
    return e;
  }
  function scan(h) { const ids = [], re = /<(\w+)\b([^>]*)>/g; let m; while ((m = re.exec(h))) { const idm = m[2].match(/\sid="([^"]+)"/); if (idm) { reg[idm[1]] = mk(idm[1], m[1], m[2]); ids.push(idm[1]); } } return ids; }
  // createElement serves esc() (textContent in, escaped innerHTML out) and the card made on the page body.
  const createElement = () => { const e = mk('', 'div'); Object.defineProperty(e, 'textContent', { set(v) { e._html = String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }, get() { return e._html; } }); return e; };
  const body = { kids: [], appendChild: (e) => { body.kids.push(e); reg[e.id] = e; e.parentNode = body; },
    removeChild: (e) => { body.kids = body.kids.filter((k) => k !== e); e.kids.forEach((k) => delete reg[k]); delete reg[e.id]; } };
  const document = { getElementById: (id) => reg[id] || null, get activeElement() { return active; }, createElement, body };
  return { reg, document, mk, scan };
}

function boot() {
  const d = dom();
  const notes = d.reg['hdlv2-consult-notes'] = d.mk('hdlv2-consult-notes', 'textarea');
  notes.value = 'Saved notes.';
  const bar = d.reg['hdlv2-consult-audio'] = d.mk('hdlv2-consult-audio', 'div');
  bar.buttons = [{ disabled: false }, { disabled: false }];
  // The page's own places (renderConsultation draws them): the card above the transcript, the questions under it,
  // the red section with its two parts.
  for (const id of ['hdlv2-listen-card', 'hdlv2-liveq-body', 'hdlv2-flags-rows', 'hdlv2-flags-line']) d.reg[id] = d.mk(id, 'div');
  d.reg['hdlv2-flags'] = d.mk('hdlv2-flags', 'section', ' hidden');
  let now = 5_000_000, n = 0;
  const calls = [];
  const fetch = (url, o = {}) => new Promise((resolve, reject) => { calls.push({ url, headers: o.headers || {}, body: JSON.parse(o.body || '{}'), ok: (data, status = 200) => resolve({ status, json: () => Promise.resolve(data) }), drop: () => reject(new TypeError('x')) }); });
  const engine = { on: false, opts: null, starts: 0, stops: 0, start() { this.on = true; this.starts++; this.opts.onState('listening'); }, stop() { this.on = false; this.stops++; this.opts.onState('off'); }, isOn() { return this.on; } };
  const recorder = { busy: false, isBusy() { return this.busy; } };
  const Clock = class extends Date { constructor() { super(now); } static now() { return now; } }; // new Date() is the fake clock too
  const ctx = { document: d.document, fetch, Date: Clock, Promise, JSON, Array, Event: function (t) { this.type = t; },
    state: { progressId: 10, consultAudio: recorder }, CFG: { api_base: '/api/consultation', nonce: 'n0nce', live_questions: 1, live_listen: 1, listen_url: '/api/audio/listen-piece' },
    HDLV2Loading: { skeleton: () => '<div class="hdl-skel" aria-hidden="true"></div>' },
    // the report-preparing screen (D.41): the real function, with the screen's root as a stub that takes the page's places away
    root: { set innerHTML(h) { for (const id of ['hdlv2-consult-notes', 'hdlv2-listen-card', 'hdlv2-liveq-body', 'hdlv2-flags', 'hdlv2-flags-rows', 'hdlv2-flags-line', 'hdlv2-listen', 'hdlv2-listen-status', 'hdlv2-listen-meter', 'hdlv2-listen-heard', 'hdlv2-listen-heard-text']) delete d.reg[id]; } },
    rn: (a, b) => b, REPORT_PREP_MESSAGES: ['x'], startReportPrepTicker: () => {},
    window: { hdlv2RateLimit: { idempotencyKey: () => 'key-' + (++n) }, HDLV2LiveListen: { create: (o) => { engine.opts = o; return engine; } } },
    paintBox: () => {}, analyzeNow: () => {}, // the box's state (plan 92 Addendum 8) is test-one-box's
    listenSave: () => {}, // the save when Listen stops (plan 92 Addendum 9) is test-walk-99-rows'
    setTimeout: () => 0, clearTimeout: () => {} };
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  vm.runInContext('mountLiveQuestions()', ctx);
  return { d, ctx, calls, engine, recorder, notes, bar, now: () => now, tickTo: (ms) => { now += ms; }, run: (c) => vm.runInContext(c, ctx) };
}
const flush = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); await new Promise((r) => setImmediate(r)); };
const words = (k) => Array.from({ length: k }, (_, i) => 'w' + i).join(' ');
const ANS = { questions: [{ question: 'How do you sleep?', why: 'wakes at 3 am' }, { question: 'What do you eat late?', why: 'snacks' }], red_flag: '', nothing: false };
const FIVE = (tag) => ({ questions: ['One', 'Two', 'Three', 'Four', 'Five'].map((q) => ({ question: q + tag + '?', why: 'because' })), red_flag: '', nothing: false });
const safe = (f) => { try { return !!f(); } catch (e) { return false; } };

// D.0, D.1
let w = boot();
const $ = (id) => w.d.reg[id];
ok(w.d.document.body.kids.length === 0 && /id="hdlv2-listen"/.test($('hdlv2-listen-card').innerHTML), 'D.0a the card is drawn in its place in the page; nothing is put on the page body');
w.run('mountListen()');
ok(w.d.document.body.kids.length === 0, 'D.0c a redraw puts nothing on the page body either');
ok($('hdlv2-listen') && $('hdlv2-liveq-ask') && $('hdlv2-listen-status') && $('hdlv2-listen').getAttribute('aria-pressed') === 'false', 'D.0 the card: "Listen" (aria-pressed), "Suggest questions", a status line');
$('hdlv2-listen').click();
ok(w.engine.starts === 1 && $('hdlv2-listen').getAttribute('aria-pressed') === 'true' && $('hdlv2-listen-status').textContent === 'Listening', 'D.0b "Listen" starts the engine; pressed; "Listening"');
for (let i = 1; i <= 5; i++) { w.engine.opts.onText(i, words(45)); w.tickTo(60000); await flush(); }
ok(w.calls.length === 0 && w.notes.value.split(/\s+/).length > 225, 'D.1 (T1.2) 225 heard words over five minutes: the words are in the box and no request has left');

// D.2
w = boot();
const N = w.notes;
N.value = 'abcdefg'; N.focus(); N.setSelectionRange(3, 5); N.scrollTop = 40;
w.run('appendToNotes("hello there")');
ok(N.value === 'abcdefg\n\nhello there' && N.selectionStart === 3 && N.selectionEnd === 5 && N.scrollTop === 40 && w.d.document.activeElement === N, 'D.2a typing: the words go at the end; cursor, selection, scroll and focus untouched');
ok(N.events.includes('input'), 'D.2b the notes save themselves (an input event)');
w = boot(); w.notes.value = ''; w.run('appendToNotes("first words")');
ok(w.notes.value === 'first words', 'D.2c an empty box gets the words with no blank lines');

// D.3
w = boot();
w.d.reg['hdlv2-listen'].click();
w.notes.focus();
w.d.reg['hdlv2-liveq-ask'].click(); await flush();
ok(w.calls.length === 1 && w.calls[0].url === '/api/consultation/live-questions' && w.calls[0].body.heard === w.notes.value && !('X-HDLV2-Bg' in w.calls[0].headers), 'D.3a a click asks once, on the button\'s own path, with the whole box');
w.calls[0].ok(ANS); await flush();
ok(w.d.document.activeElement === w.notes && /How do you sleep\?/.test(w.d.reg['hdlv2-liveq-body'].innerHTML), 'D.3 questions land; focus stays in the notes box');

// D.4 (T1.3)
w = boot();
w.d.reg['hdlv2-liveq-ask'].click(); await flush(); w.calls[0].ok(FIVE('')); await flush();
let list = w.d.reg['hdlv2-liveq-body'].innerHTML;
const boxes = (h) => h.match(/<input type="checkbox"[^>]*>/g) || [];
ok(boxes(list).length === 4 && !/Five\?/.test(list), 'D.4a five questions answered, the first four shown, each with a tick box');
ok(/<label[^>]*><input type="checkbox"[^>]*id="hdlv2-liveq-tick-0"[^>]*>\s*<span class="hdlv2-liveq-q">One\?<\/span><\/label>/.test(list) && !/Why:|because|>Asked</.test(list), 'D.4b the tick box is labelled by its question: one line, no second line, no "Asked" button');
w.run('tickQuestion(0, true)');
ok(w.run('liveAsked.indexOf("One?") > -1 && liveAsked.length === 1') && w.d.reg['hdlv2-liveq-row-0'].classList.contains('hdlv2-liveq-done'), 'D.4c a tick puts that question, and only it, in asked[] and marks its row');
w.d.reg['hdlv2-liveq-ask'].click(); await flush();
ok(JSON.stringify(w.calls[1].body.asked) === JSON.stringify(['One?']), 'D.4d the next click sends it as asked; the others may come back');
w.calls[1].ok(FIVE(' again')); await flush();
list = w.d.reg['hdlv2-liveq-body'].innerHTML;
ok(/id="hdlv2-liveq-tick-0"[^>]* checked[^>]*>\s*<span class="hdlv2-liveq-q">One\?/.test(list) && boxes(list).length === 5 && boxes(list).filter((b) => / checked/.test(b)).length === 1 && /Four again\?/.test(list) && !/Five again\?|Two\?</.test(list), 'D.4e the ticked question is still there, still ticked, above four new ones; the unticked old ones are replaced');
w.run('tickQuestion(0, false)');
ok(w.run('liveAsked.length === 0') && !w.d.reg['hdlv2-liveq-row-0'].classList.contains('hdlv2-liveq-done'), 'D.4f unticking takes it out of asked[] again');
w = boot();
w.d.reg['hdlv2-liveq-ask'].click(); await flush(); w.calls[0].ok({ questions: [{ question: 'A <b>bold</b> "one"?', why: '' }], red_flag: '', nothing: false }); await flush();
ok(/A &lt;b&gt;bold&lt;\/b&gt; &quot;one&quot;\?/.test(w.d.reg['hdlv2-liveq-body'].innerHTML), 'D.4g a question is escaped where it is drawn');

// D.5
w = boot();
ok(!/hdlv2-listen-fold|hdlv2-listen-peek|aria-expanded/.test($('hdlv2-listen-card').innerHTML) && !/Escape/.test(fn('mountListen')), 'D.5 no fold and no one-line head: the card is open in the page');

// D.6
const LINES = { listening: 'Listening', paused: 'Paused: bring this tab to the front.', missed: 'A few seconds were not heard.',
  limit: 'The hourly limit is reached. Press Suggest questions when you need them.',
  resting: 'Listening is resting for today. You can still record and press Suggest questions.',
  unavailable: 'Listening is not available right now. You can still type your notes.' };
let all = true;
for (const [k, v] of Object.entries(LINES)) { w.run(`listenState(${JSON.stringify(k)})`); all = all && w.d.reg['hdlv2-listen-status'].textContent === v; }
ok(all, 'D.6 each state\'s line, word for word');

// D.7
w = boot();
w.d.reg['hdlv2-listen'].click();
ok(w.bar.buttons.every((b) => b.disabled) && !/Listening is on\./.test(js), 'D.7a "Listen" on: mic and upload icons disabled (no "Listening is on." line: plan 92 Addendum 10, the mockup)');
w.d.reg['hdlv2-listen'].click();
ok(w.engine.stops === 1 && w.bar.buttons.every((b) => !b.disabled) && w.d.reg['hdlv2-listen'].getAttribute('aria-pressed') === 'false', 'D.7b off: the icons work again');
w.recorder.busy = true; w.run('liveBusy()');
ok(w.d.reg['hdlv2-listen'].disabled === true, 'D.7c "Listen" is disabled while the recorder is busy');
w.recorder.busy = false; w.run('liveBusy()');
ok(w.d.reg['hdlv2-listen'].disabled === false, 'D.7d and back when it is not');

// D.8, T1.7
const page = fn('oneColumn') + fn('transcriptView');
// plan 92 Addendum 8: the box first, its buttons (the card) under it, the questions after (beside it on a wide screen)
ok(/hdlv2-onecol/.test(page) && /notesBox\(/.test(page) && page.indexOf('notesBox(') < page.indexOf('id="hdlv2-listen-card"') && page.indexOf('id="hdlv2-listen-card"') < page.indexOf('id="hdlv2-liveq-body"'),
  'D.8a with live_listen the page is one column: the transcript box, the card under it, then the questions');
ok(!/document\.body\.appendChild/.test(cut('  // ── LISTEN', '  // ── END LISTEN ──')), 'D.8a2 the listen code puts nothing on the page body');
ok(/<label for="hdlv2-consult-notes"[^>]*>Consultation transcript<\/label>/.test(page), 'T1.7 the box Listen fills is labelled "Consultation transcript"');
const listenSrc = cut('  // ── LISTEN', '  // ── END LISTEN ──');
ok(listenSrc !== '' && !/\balert\(|\bconfirm\(|\bprompt\(/.test(listenSrc) && !/getUserMedia|SpeechRecognition/.test(listenSrc), 'D.8b no native pop-up, no microphone code in the screen (the engine owns it)');
w = boot(); w.d.reg['hdlv2-listen'].click();
w.engine.on = false; w.engine.opts.onState('limit');
ok(w.d.reg['hdlv2-listen-status'].textContent === LINES.limit && w.d.reg['hdlv2-listen'].getAttribute('aria-pressed') === 'false', 'D.8c the pieces\' hourly limit: listening is off and the line says so');

// D.30 to D.37: a sign that it listens, the heard words, a tidy set
w = boot();
const LEVEL = '--hdlv2-listen-level';
const card = () => w.d.reg['hdlv2-listen-card'];
const meter = () => w.d.reg['hdlv2-listen-meter'];
const lvl = () => meter().style.getPropertyValue(LEVEL);
const meterTag = card().innerHTML.match(/<span\b([^>]*\bid="hdlv2-listen-meter"[^>]*)>((?:<span><\/span>)*)<\/span>/) || [];
ok(/aria-hidden="true"/.test(meterTag[1] || '') && meterTag[2] === '<span></span>'.repeat(5) && safe(() => meter().hidden === true), 'D.30 the card holds a meter of five bars, aria-hidden, not shown before "Listen"');
w.d.reg['hdlv2-listen'].click();
ok(safe(() => { w.engine.opts.onLevel(0.5); return Number(lvl()) > 0 && Number(lvl()) <= 1; }), 'D.31a onLevel(0.5) sets the meter\'s level (above 0, at most 1)');
ok(safe(() => { w.engine.opts.onLevel(0); return lvl() === '0'; }), 'D.31b onLevel(0) flattens it');
ok(safe(() => meter().hidden === false) && card().classList.contains('is-listening'), 'D.32a listening: the meter shows, the card is marked as listening');
ok(safe(() => { w.run('listenState("paused")'); w.engine.opts.onLevel(0.5); return meter().hidden === false && lvl() === '0'; }), 'D.32b paused: shown, and still');
let hid = true;
for (const k of ['off', 'denied', 'unavailable', 'limit', 'resting']) {
  w.engine.on = true; w.run('listenState("listening")'); safe(() => w.engine.opts.onLevel(0.5));
  w.engine.on = false; w.run(`listenState(${JSON.stringify(k)})`);
  hid = hid && safe(() => meter().hidden === true && lvl() === '0') && !card().classList.contains('is-listening');
}
ok(hid, 'D.32c off, denied, unavailable, limit, resting: the meter is hidden and flat, the card no longer marked');
w.engine.on = true; w.run('listenState("starting")');
ok(safe(() => meter().hidden === true), 'D.32e "Starting…" (the microphone not yet given): no bars yet');

w = boot();
const strip = () => w.d.reg['hdlv2-listen-heard'], heard = () => w.d.reg['hdlv2-listen-heard-text'];
ok(safe(() => strip().hidden === true && />Heard just now</.test(card().innerHTML)), 'D.33 the strip "Heard just now" is in the card, hidden until the first words');
ok(safe(() => heard().getAttribute('translate') === 'no' && heard().classList.contains('notranslate')), 'D.33b the heard words are marked not to be translated (a client\'s own words stay off the page translator)');
w.d.reg['hdlv2-listen'].click();
w.engine.opts.onText(1, '<b>x</b> & y'); await flush();
ok(safe(() => strip().hidden === false && heard().textContent === '<b>x</b> & y' && heard().innerHTML === '') && w.notes.value.endsWith('<b>x</b> & y'), 'D.34 the words are set as text, never as HTML; the notes box holds them too');
w.engine.opts.onText(2, 'second piece'); w.engine.opts.onText(3, 'third piece'); await flush();
ok(safe(() => heard().textContent === '<b>x</b> & y second piece third piece'), 'D.35a after three pieces the newest is last');
w.engine.opts.onText(4, words(120)); await flush();
ok(safe(() => heard().textContent.length <= 330 && heard().textContent.startsWith('… ') && heard().textContent.endsWith(' w119') && !/second piece/.test(heard().textContent)), 'D.35b a long run keeps only its end');
// The cut must land on a word: one of two runs that differ by a character has its 320th-last character inside a word.
let midword = 0, whole = true;
for (const end of ['z', 'zz']) {
  const x = boot(); x.d.reg['hdlv2-listen'].click(); x.engine.opts.onText(1, words(120) + end);
  if (!/^w\d+ /.test((words(120) + end).slice(-320))) midword++;
  const m = String(x.d.reg['hdlv2-listen-heard-text'].textContent).match(/^… w(\d+) w(\d+) /);
  whole = whole && !!m && Number(m[2]) === Number(m[1]) + 1;
}
ok(midword >= 1 && whole, 'D.35b2 the cut lands on a word: the strip never starts with half a word');
w.d.reg['hdlv2-listen'].click();
ok(w.engine.stops === 1 && safe(() => strip().hidden === true && heard().textContent.endsWith(' w119')), 'D.35c "Listen" off: the strip goes (plan 92 Addendum 10 row 5, the mockup); the transcript keeps every word');
w.run('mountListen()');
ok(safe(() => strip().hidden === true && heard().textContent.endsWith(' w119')), 'D.35d a redraw while off keeps the strip away');

w = boot();
w.d.reg['hdlv2-liveq-ask'].click(); await flush();
w.calls[0].ok({ questions: ANS.questions, red_flag: 'Tight chest <i>twice</i>.', nothing: false }); await flush();
const set = w.d.reg['hdlv2-liveq-body'].innerHTML;
ok(/<strong class="hdlv2-liveq-flag-label">Red flag<\/strong>Tight chest &lt;i&gt;twice&lt;\/i&gt;\./.test(w.d.reg['hdlv2-flags-line'].innerHTML) && w.d.reg['hdlv2-flags'].hidden === false && !/Tight chest/.test(set),
  'D.36 the red line goes to the page\'s red section, in the same words, its label "Red flag" its own element (still escaped)');
const hhmm = new Date(w.now()).toTimeString().slice(0, 5);
ok((set.match(/<p class="hdlv2-liveq-updated">Updated (\d\d:\d\d)<\/p>/) || [])[1] === hhmm, 'D.37 a landed set shows "Updated HH:MM" (the practitioner\'s clock)');
w.d.reg['hdlv2-liveq-ask'].click(); await flush(); w.calls[1].ok(ANS); await flush();
ok(w.d.reg['hdlv2-flags-line'].innerHTML === '' && w.d.reg['hdlv2-flags'].hidden === true, 'D.36b a later set with no red line clears it, as today; the red section goes when it is empty');
w.d.reg['hdlv2-flags-rows'].innerHTML = '<div class="hdlv2-flag-row">x</div>'; w.run('showFlags()');
ok(w.d.reg['hdlv2-flags'].hidden === false, 'D.36c the red section stays while the analysis has a row in it');
w.run('CFG.live_listen = 0');
const plain = w.run('liveList(' + JSON.stringify({ questions: ANS.questions, red_flag: 'Tight <i>chest</i>.', nothing: false }) + ')');
ok(/^<p class="hdlv2-liveq-flag"><strong>Red flag:<\/strong> Tight &lt;i&gt;chest&lt;\/i&gt;\.<\/p><ol class="hdlv2-liveq-list">/.test(plain) && !/Updated|flag-label|checkbox/.test(plain) && /Why: wakes at 3 am/.test(plain), 'D.39 the listen switch off: a set is drawn as before (plan 14\'s card), the flag still escaped');

// D.40: "*" does not reach a pseudo-element, so the caret kept blinking with "reduce motion" set.
const sheet = fs.readFileSync(new URL('../../assets/css/hdlv2-consultation.css', import.meta.url), 'utf8');
const calm = sheet.split('@media (prefers-reduced-motion: reduce) {').slice(1).map((b) => b.slice(0, b.indexOf('\n}'))).find((b) => b.includes('.hdlv2-listen-card')) || '';
ok(/\.hdlv2-listen-card \*::after[^{]*\{[^}]*animation: none !important/.test(calm) && /\.hdlv2-listen-meter span \{ height: 3px !important/.test(calm),
  'D.40 reduce motion: the bars are held flat and the rule reaches the caret (a pseudo-element)');
ok(!/hdlv2-listen-dock|position:\s*fixed/.test(sheet.slice(sheet.indexOf('"Listen"'))), 'D.40b the stylesheet holds no pinned card any more');

// D.41: a screen that replaces the notes box must stop the microphone itself
w = boot(); w.d.reg['hdlv2-listen'].click();
const listening = w.engine.on === true;
safe(() => w.run('showReportPreparing("final")'));
ok(listening && w.engine.stops === 1 && !w.engine.on && w.d.document.body.kids.length === 0, 'D.41a the report-preparing screen: listening stops (the microphone is freed)');
ok(safe(() => { w.engine.opts.onText(9, words(45)); w.engine.opts.onLevel(0.4); w.engine.opts.onState('off'); return true; }) && w.calls.length === 0, 'D.41b the last piece\'s words, a level and a state arriving after the screen is gone: nothing breaks, nothing is sent');

console.log(`\nPASS=${PASS} FAIL=${FAIL}`);
process.exit(FAIL ? 1 : 0);
