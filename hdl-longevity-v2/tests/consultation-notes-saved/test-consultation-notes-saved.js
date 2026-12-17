#!/usr/bin/env node
/**
 * Consultation notes are never lost (plan 86, 2026-12-11; WALK 72 fault F1 / L4).
 *
 * The fault: the notes box saved 30 s after the last `input`, and every piece a
 * microphone wrote fired `input`, so the timer kept restarting and nothing was
 * saved while dictation went on; nothing fires `blur` during dictation, and the
 * leave guard did not look at the notes. Leaving lost every heard word.
 *
 * Like the report-prep-ticker harness, this EXTRACTS AND EXECUTES the real
 * source from assets/js/hdlv2-consultation.js (the NOTES AUTO-SAVE section and
 * the beforeunload guard) under a fake clock, a fake DOM and a fake save, so
 * the stories are proven against the shipped code, not a copy:
 *
 *   (a) Story 1: input every 5 s for 10 minutes → at least 4 saves, each with
 *       the box's words at that moment; a pause → saved a few seconds later.
 *   (b) Story 2: unsaved notes → the leave guard asks to stay; pagehide (or the
 *       page becoming hidden) sends exactly one save, kept alive by the browser.
 *   (c) Story 3: a slow save plus three due saves → two requests, the second
 *       with the newest words; an hour of non-stop input → 30 or fewer saves.
 *   (d) Story 4: the status says "Not saved yet", "Saved", and "Not saved yet"
 *       after a refused or failed save, with the leave guard still on.
 *   (e) The Generate button's save-first step is unchanged (structural), and
 *       saveNotes() still resolves true / false.
 *   (f) Addendum 1, row F1: a save caused by the page being hidden goes out only
 *       when the last save is two minutes old or more; hiding every 10 s for an
 *       hour of input stays at 30 or fewer saves; pagehide and blur unchanged.
 *   (g) Addendum 1, row F2: after an addendum is sent with success (the real
 *       submitAddendumAndUpdatePlan + showReportPreparing) the leave guard is
 *       quiet; it still asks while the box holds words the server does not.
 *
 * Trust boundary: the evaluated text is first-party source from this repo, run
 * only by a developer invoking this harness; no outside input reaches the sandbox.
 *
 * Run:  node tests/consultation-notes-saved/test-consultation-notes-saved.js
 * Exit: 0 all pass · 1 any fail
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

let PASS = 0, FAIL = 0;
function ok(cond, label) { (cond ? PASS++ : FAIL++); console.log((cond ? 'PASS  ' : 'FAIL  ') + label); }

const JS_PATH = path.join(__dirname, '..', '..', 'assets', 'js', 'hdlv2-consultation.js');
const PHP_PATH = path.join(__dirname, '..', '..', 'hdl-longevity-v2.php');
const src = fs.readFileSync(JS_PATH, 'utf8');
const phpSrc = fs.readFileSync(PHP_PATH, 'utf8');

const notesM = src.match(/  \/\/ ── NOTES AUTO-SAVE ──[\s\S]*?(?=  \/\/ ── RECOMMENDATIONS ──)/);
const guardM = src.match(/  \/\/ beforeunload guard — install once at module load\.[\s\S]*?\n  \}\);/);
const submitM = src.match(/  function submitAddendumAndUpdatePlan\([\s\S]*?\n  \}\n/);
const prepM = src.match(/  function showReportPreparing\([\s\S]*?\n  \}\n/);

// A real macrotask: lets every pending promise reaction run.
const settle = () => new Promise((r) => setImmediate(r));

function element(id) {
  const listeners = {};
  return {
    id, value: '', className: '', textContent: '',
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    fire(type) { (listeners[type] || []).forEach((fn) => fn({ type })); },
  };
}

// One page: fake clock, fake DOM, fake /save-notes, the real code loaded into it.
function page(opts) {
  opts = opts || {};
  const timers = new Map(); let seq = 1, now = 0;
  const clock = {
    setTimeout(fn, ms) { const id = seq++; timers.set(id, { fn, at: now + (ms || 0) }); return id; },
    clearTimeout(id) { timers.delete(id); },
  };
  function advanceSync(ms) {
    const end = now + ms;
    for (;;) {
      let next = null;
      for (const [id, t] of timers) if (t.at <= end && (!next || t.at < next.at)) next = { id, ...t };
      if (!next) break;
      now = next.at; timers.delete(next.id); next.fn();
    }
    now = end;
  }

  const els = {
    'hdlv2-consult-notes': element('hdlv2-consult-notes'),
    'hdlv2-notes-status': element('hdlv2-notes-status'),
  };
  if (opts.addendum) els['hdlv2-addendum-text'] = element('hdlv2-addendum-text');
  const box = els['hdlv2-consult-notes'];
  box.value = opts.initial || '';

  const winL = {}, docL = {};
  const document = {
    visibilityState: 'visible',
    getElementById: (id) => els[id] || null,
    addEventListener(type, fn) { (docL[type] = docL[type] || []).push(fn); },
  };
  const window = { addEventListener(type, fn) { (winL[type] = winL[type] || []).push(fn); } };

  // /save-notes: mode 'ok' | 'refuse' | 'net' | 'slow' (held until release()).
  const saves = []; let mode = opts.mode || 'ok'; const held = [];
  function fetch(url, init) {
    const body = JSON.parse(init.body);
    saves.push({ url, at: now, typed_notes: body.typed_notes, boxAtSend: box.value, keepalive: !!init.keepalive, consultation_id: body.consultation_id });
    const reply = (m) => (m === 'net')
      ? Promise.reject(new TypeError('Failed to fetch'))
      : Promise.resolve({ json: () => Promise.resolve({ success: m === 'ok' }) });
    if (mode === 'slow') return new Promise((res, rej) => held.push(() => reply('ok').then(res, rej)));
    return reply(mode);
  }

  const ctx = {
    state: { consultId: 41, progressId: 9, notesSaveTimer: null, data: { consultation: {} } },
    CFG: { api_base: '/wp-json/hdl-v2/v1/consultation', nonce: 'n' },
    document, window, fetch, Blob,
    setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout,
    Date: { now: () => now },
    autoSaveTimer: null, autoSaveInflight: false, autoSavePending: false,
    briefAutoSaveTimer: null, briefAutoSaveInflight: false, briefAutoSavePending: false,
  };
  vm.createContext(ctx);
  vm.runInContext(notesM[0] + '\n' + guardM[0], ctx);
  vm.runInContext('bindNotesAutoSave();', ctx);

  return {
    ctx, box, els, saves,
    get now() { return now; },
    setMode(m) { mode = m; },
    async release() { const f = held.shift(); if (f) f(); await settle(); await settle(); },
    async advance(ms, step) {
      step = step || ms;
      for (let t = 0; t < ms; t += step) { advanceSync(Math.min(step, ms - t)); await settle(); await settle(); }
    },
    async type(text) { box.value = text; box.fire('input'); await settle(); },
    async blur() { box.fire('blur'); await settle(); await settle(); },
    asksToStay() {
      const e = { prevented: false, returnValue: undefined, preventDefault() { this.prevented = true; } };
      (winL.beforeunload || []).forEach((fn) => fn(e));
      return e.prevented || e.returnValue === '';
    },
    async pagehide() { (winL.pagehide || []).forEach((fn) => fn({ type: 'pagehide', persisted: false })); await settle(); },
    async hide() { document.visibilityState = 'hidden'; (docL.visibilitychange || []).forEach((fn) => fn({ type: 'visibilitychange' })); await settle(); },
    status() { return els['hdlv2-notes-status'].textContent; },
  };
}

// The page after the Final Report (no notes box): the addendum box, its button, the real send and the real
// "preparing" screen, which replaces the whole panel (root.innerHTML) as the browser would: every box leaves the page.
// replies: { addendum: 'ok' | 'refuse' | 'net', update: 'ok' | 'refuse' }.
function addendumPage(text, replies) {
  const els = {
    'hdlv2-addendum-text': element('hdlv2-addendum-text'),
    'hdlv2-addendum-submit': Object.assign(element('hdlv2-addendum-submit'), { disabled: false }),
  };
  els['hdlv2-addendum-text'].value = text;
  const winL = {};
  const document = { visibilityState: 'visible', getElementById: (id) => els[id] || null, addEventListener() {} };
  const window = { addEventListener(type, fn) { (winL[type] = winL[type] || []).push(fn); } };
  const root = { isConnected: true, set innerHTML(v) { Object.keys(els).forEach((k) => delete els[k]); } };
  const calls = [];
  function fetch(url) {
    const kind = /\/addendum$/.test(url) ? 'addendum' : /\/save-and-update-plan$/.test(url) ? 'update' : 'other';
    calls.push(kind);
    const m = replies[kind];
    if (m === 'net') return Promise.reject(new TypeError('Failed to fetch'));
    const body = m === 'ok' ? (kind === 'update' ? { success: true, job_id: 7 } : { success: true }) : { success: false, message: 'no' };
    return Promise.resolve({ json: () => Promise.resolve(body) });
  }
  const polled = [];
  const ctx = {
    state: { consultId: 41, progressId: 9, notesSaveTimer: null, data: { consultation: {} } },
    CFG: { api_base: '/wp-json/hdl-v2/v1/consultation', nonce: 'n' },
    document, window, fetch, Blob, root,
    setTimeout: () => 0, clearTimeout: () => {}, Date: { now: () => 0 },
    autoSaveTimer: null, autoSaveInflight: false, autoSavePending: false,
    briefAutoSaveTimer: null, briefAutoSaveInflight: false, briefAutoSavePending: false,
    setAddendumStatus() {}, startReportPrepTicker() {}, pollReportJob(id, kind) { polled.push([id, kind]); },
    HDLV2Loading: { skeleton: () => '' }, esc: (s) => String(s), rn: (a, b) => b, REPORT_PREP_MESSAGES: ['…'],
  };
  vm.createContext(ctx);
  vm.runInContext(notesM[0] + '\n' + guardM[0] + '\n' + submitM[0] + '\n' + prepM[0], ctx);
  return {
    els, calls, polled,
    async send() {
      const t = els['hdlv2-addendum-text'].value.trim();
      ctx.submitAddendumAndUpdatePlan(t, '', 'medium', 'typed', t !== '');
      for (let i = 0; i < 6; i++) await settle();
    },
    asksToStay() {
      const e = { prevented: false, returnValue: undefined, preventDefault() { this.prevented = true; } };
      (winL.beforeunload || []).forEach((fn) => fn(e));
      return e.prevented || e.returnValue === '';
    },
  };
}

(async function main() {
  ok(!!notesM, 'NOTES AUTO-SAVE section found in the real file');
  ok(!!guardM, 'beforeunload guard found in the real file');
  if (!notesM || !guardM) return finish();

  console.log('\n── (a) Story 1: notes are saved while the practitioner keeps talking ──');
  {
    const p = page({ initial: 'Typed line.' });
    let words = 'Typed line.';
    // A microphone writes a piece every 5 s for 10 minutes; no blur, no pause.
    for (let i = 1; i <= 120; i++) {
      words += ' piece' + i;
      await p.type(words);
      await p.advance(5000);
    }
    ok(p.saves.length >= 4, '(a) 10 minutes of pieces every 5 s → at least 4 saves (got ' + p.saves.length + ')');
    ok(p.saves.length > 0 && p.saves.every((s) => s.typed_notes === s.boxAtSend), '(a) each save carries the box\'s words at that moment');
    ok(p.saves.every((s) => s.consultation_id === 41 && /\/save-notes$/.test(s.url)), '(a) each save posts this consultation to /save-notes');
    const gaps = p.saves.slice(1).map((s, i) => s.at - p.saves[i].at);
    ok(p.saves.length > 0 && p.saves[0].at <= 120000 && gaps.every((g) => g <= 130000), '(a) never more than about two minutes between saves while words keep coming');
  }
  {
    const p = page({ initial: '' });
    await p.type('A single typed line.');
    await p.advance(10000, 1000);
    ok(p.saves.length === 1 && p.saves[0].at <= 6000, '(a) a pause: saved a few seconds after the last change (at ' + (p.saves[0] ? p.saves[0].at : '-') + ' ms)');
    // A second line 10 s after that save, then a pause: waits for the budget gap, then saves.
    await p.type('A single typed line. And a second.');
    await p.advance(60000, 1000);
    ok(p.saves.length === 1, '(a) a second line soon after a save waits (budget): still 1 save after 60 s');
    await p.advance(70000, 1000);
    ok(p.saves.length === 2 && p.saves[1].typed_notes === 'A single typed line. And a second.', '(a) …and is saved within the two-minute gap');
  }

  console.log('\n── (b) Story 2: leaving with unsaved notes warns, and the last words are sent ──');
  {
    const p = page({ initial: 'Saved before.' });
    ok(!p.asksToStay(), '(b) nothing changed → the leave guard does not ask');
    await p.type('Saved before. Words heard just now.');
    ok(p.saves.length === 0, '(b) no save yet right after the change');
    ok(p.asksToStay(), '(b) unsaved notes → the leave guard asks to stay');
    await p.pagehide();
    ok(p.saves.length === 1, '(b) pagehide sends exactly one save (got ' + p.saves.length + ')');
    ok(p.saves[0] && p.saves[0].typed_notes === 'Saved before. Words heard just now.', '(b) …with the box\'s words');
    ok(p.saves[0] && p.saves[0].keepalive === true, '(b) …kept alive by the browser (keepalive)');
    await p.advance(200000, 5000);
    ok(p.saves.length === 1, '(b) no further save after the last one landed');
    ok(!p.asksToStay(), '(b) after the last save landed the guard no longer asks');
  }
  {
    const p = page({ initial: '', mode: 'slow' });
    await p.type('Words, then the tab is closed.');
    await p.hide();      // the page becomes hidden first …
    await p.pagehide();  // … then is left: still one save
    ok(p.saves.length === 1, '(b) hidden then pagehide → exactly one save (got ' + p.saves.length + ')');
    await p.release();
    ok(p.saves.length === 1, '(b) …and none after it lands (the words were already in it)');
  }
  {
    const p = page({ initial: '' });
    await p.hide();
    ok(p.saves.length === 0, '(b) hidden with nothing changed → no save (budget)');
  }

  console.log('\n── (c) Story 3: one save at a time, and never more than the hour\'s budget ──');
  {
    const p = page({ initial: '', mode: 'slow' });
    await p.type('A'); await p.blur();     // save 1 on its way
    await p.type('AB'); await p.blur();    // due while save 1 is on its way
    await p.type('ABC'); await p.blur();   // due again
    await p.advance(130000, 5000);         // the timer comes due too
    ok(p.saves.length === 1, '(c) while a save is on its way, no second request starts (got ' + p.saves.length + ')');
    p.setMode('ok');
    await p.release();
    await p.advance(1000);
    ok(p.saves.length === 2, '(c) slow save + three due saves → two requests (got ' + p.saves.length + ')');
    ok(p.saves[1] && p.saves[1].typed_notes === 'ABC', '(c) …the second carries the newest words');
  }
  {
    const p = page({ initial: '' });
    let words = '';
    for (let i = 1; i <= 720; i++) {   // an hour, a piece every 5 s
      words += ' w' + i;
      await p.type(words);
      await p.advance(5000);
    }
    const inHour = p.saves.filter((s) => s.at <= 3600000).length;
    ok(inHour <= 30, '(c) an hour of non-stop input → 30 or fewer timed saves (got ' + inHour + ')');
    ok(inHour >= 25, '(c) …and it keeps saving all hour (got ' + inHour + ')');
  }
  {
    const p = page({ initial: 'Already saved.' });
    await p.blur();
    ok(p.saves.length === 0, '(c) leaving the box with nothing changed sends no save (budget)');
    await p.type('Already saved. More.');
    await p.blur();
    ok(p.saves.length === 1 && p.saves[0].typed_notes === 'Already saved. More.', '(c) leaving the box with a change still saves at once');
  }

  console.log('\n── (d) Story 4: the status line tells the truth ──');
  {
    const p = page({ initial: '' });
    await p.type('New words.');
    ok(p.status() === 'Not saved yet', '(d) unsaved → "Not saved yet" (got "' + p.status() + '")');
    await p.advance(6000, 1000);
    ok(p.status() === 'Saved', '(d) after a save → "Saved" (got "' + p.status() + '")');
    await p.advance(10000, 1000);
    ok(p.status() === 'Saved', '(d) "Saved" stays until the next change');
  }
  {
    const p = page({ initial: '', mode: 'refuse' });
    await p.type('Refused words.');
    await p.advance(6000, 1000);
    ok(p.saves.length === 1, '(d) the refused save was sent');
    ok(p.status() === 'Not saved yet', '(d) refused save → "Not saved yet" (got "' + p.status() + '")');
    ok(p.asksToStay(), '(d) refused save → the leave guard stays on');
    p.setMode('ok');
    await p.advance(125000, 5000);
    ok(p.saves.length === 2 && p.status() === 'Saved' && !p.asksToStay(), '(d) it tries again within the budget gap and then says "Saved"');
  }
  {
    const p = page({ initial: '', mode: 'net' });
    await p.type('Words with no network.');
    await p.advance(6000, 1000);
    ok(p.status() === 'Not saved yet', '(d) failed save (no network) → "Not saved yet" (got "' + p.status() + '")');
    ok(p.asksToStay(), '(d) failed save → the leave guard stays on');
  }

  console.log('\n── (e) saveNotes() and the Generate button\'s save-first step ──');
  {
    const p = page({ initial: '' });
    await p.type('  Words to generate from.  ');
    const r1 = await p.ctx.saveNotes('Words to generate from.');
    ok(r1 === true, '(e) saveNotes() resolves true on success');
    ok(!p.asksToStay(), '(e) after the Generate button\'s (trimmed) save the guard does not ask');
    p.setMode('refuse');
    const r2 = await p.ctx.saveNotes('x');
    ok(r2 === false, '(e) saveNotes() resolves false when refused');
    p.setMode('net');
    const r3 = await p.ctx.saveNotes('x');
    ok(r3 === false, '(e) saveNotes() resolves false on a network error');
  }
  {
    const p = page({ initial: '' });
    const big = 'x'.repeat(70000);
    await p.ctx.saveNotes(big);
    ok(p.saves[0] && p.saves[0].keepalive === false, '(e) a body over the browser\'s keep-alive cap is sent as a plain save (not refused)');
  }
  ok(/saveNotes\(raw\)\.then\(function \(savedOK\) \{/.test(src), '(e) Generate still awaits saveNotes(raw) before organising (unchanged)');

  console.log('\n── Addendum box (second microphone, Facts 2): leaving warns while it holds words ──');
  {
    const p = page({ initial: '', addendum: true });
    ok(!p.asksToStay(), 'empty addendum box → the guard does not ask');
    p.els['hdlv2-addendum-text'].value = 'Dictated addendum, not sent yet.';
    ok(p.asksToStay(), 'addendum box with words → the guard asks to stay');
  }

  console.log('\n── (f) Addendum 1, row F1: hiding the page stays inside the hour\'s budget ──');
  {
    const p = page({ initial: '' });
    let words = '';
    for (let i = 1; i <= 720; i++) {   // an hour, a piece every 5 s, the page hidden every 10 s
      words += ' w' + i;
      await p.type(words);
      if (i % 2 === 0) await p.hide();
      await p.advance(5000);
    }
    ok(p.saves.length <= 30, '(f) an hour of input every 5 s with a hide every 10 s → 30 or fewer saves in all (got ' + p.saves.length + ')');
    ok(p.saves.length >= 25, '(f) …and it keeps saving all hour (got ' + p.saves.length + ')');
  }
  {
    const p = page({ initial: '' });
    await p.type('First words.');
    await p.advance(6000, 1000);                  // saved at 5 s
    const first = p.saves.length === 1 ? p.saves[0].at : null;
    await p.advance(14000, 1000);                 // 20 s after that save
    await p.type('First words. New words.');
    await p.advance(10000, 1000);
    await p.hide();                               // 25 s after the last save: inside the gap
    ok(p.saves.length === 1, '(f) a hide 25 s after the last save, with new words → no save now (got ' + p.saves.length + ')');
    await p.advance(100000, 1000);                // past the two-minute gap
    ok(p.saves.length === 2 && p.saves[1].typed_notes === 'First words. New words.', '(f) …the save already scheduled sends the words');
    ok(first !== null && p.saves[1] && p.saves[1].at - first >= 120000, '(f) …and not sooner than two minutes after the last save');
  }
  {
    const p = page({ initial: '' });
    await p.type('Words.');
    await p.advance(6000, 1000);                  // saved at 5 s
    const last = p.saves[0] ? p.saves[0].at : 0;
    await p.advance(last + 118000 - p.now, 1000); // 118 s after the last save
    await p.type('Words. Then more.');
    await p.advance(3000, 1000);                  // 121 s after the last save; the timer is due at 123 s
    const before = p.saves.length;
    await p.hide();
    ok(p.saves.length === before + 1, '(f) a hide 121 s after the last save, with new words → one save at once');
    ok(p.saves[before] && p.saves[before].typed_notes === 'Words. Then more.', '(f) …with the box\'s words');
    await p.advance(130000, 1000);
    ok(p.saves.length === before + 1, '(f) …exactly one: the timer does not send them again');
  }
  {
    const p = page({ initial: '' });
    await p.type('Saved line.');
    await p.advance(6000, 1000);                  // saved at 5 s
    await p.type('Saved line. Said before closing.');
    await p.advance(10000, 1000);
    await p.pagehide();                           // inside the gap: leaving for good still saves at once
    ok(p.saves.length === 2 && p.saves[1].keepalive === true, '(f) pagehide inside the gap still sends the last words at once, kept alive');
    await p.type('Saved line. Said before closing. And typed.');
    await p.blur();
    ok(p.saves.length === 3, '(f) blur with a change inside the gap still saves at once (as before)');
  }

  console.log('\n── (g) Addendum 1, row F2: the addendum\'s leave warning goes off after a successful send ──');
  ok(!!submitM && !!prepM, '(g) submitAddendumAndUpdatePlan and showReportPreparing found in the real file');
  if (submitM && prepM) {
    {
      const p = addendumPage('Dictated addendum.', { addendum: 'ok', update: 'ok' });
      ok(p.asksToStay(), '(g) words in the box before sending → the guard asks');
      await p.send();
      ok(p.calls.join(',') === 'addendum,update' && p.polled.length === 1, '(g) the send wrote the addendum and started the update');
      ok(p.els['hdlv2-addendum-text'] === undefined, '(g) the "preparing" screen replaced the panel: the box left the page');
      ok(!p.asksToStay(), '(g) after a successful send → the guard is quiet');
    }
    {
      const p = addendumPage('Dictated addendum.', { addendum: 'ok', update: 'refuse' });
      await p.send();
      ok(p.els['hdlv2-addendum-text'] && p.els['hdlv2-addendum-text'].value === 'Dictated addendum.', '(g) addendum written, update not started → the box keeps its words');
      ok(!p.asksToStay(), '(g) …the server holds them, so the guard is quiet');
      p.els['hdlv2-addendum-text'].value = 'Dictated addendum. Plus a new line.';
      ok(p.asksToStay(), '(g) …new words after that → the guard asks again');
    }
    {
      const p = addendumPage('Refused addendum.', { addendum: 'refuse', update: 'ok' });
      await p.send();
      ok(p.asksToStay(), '(g) addendum refused → the guard still asks');
    }
    {
      const p = addendumPage('Addendum with no network.', { addendum: 'net', update: 'ok' });
      await p.send();
      ok(p.asksToStay(), '(g) no network → the guard still asks');
    }
  }

  console.log('\n── Version (the script\'s address carries it) ──');
  {
    const c = phpSrc.match(/define\(\s*'HDLV2_VERSION',\s*'([0-9.]+)'\s*\)/);
    const h = phpSrc.match(/\* Version: ([0-9.]+)/);
    // plan 92 Addendum 8: this branch carries the notes fix (0.49.23) on main's 0.49.29, as 0.49.30; Addendum 9: 0.49.31
    // plan 106: the release that carries this fix with the practitioner client page is 0.49.33; plan 109: 0.49.34; plan 111: 0.49.35; plan 118: 0.49.37; plan 123: 0.49.38; plan 127: 0.49.41; plan 139 pack: 0.49.45; plan 140: 0.49.46
    ok(c && c[1] === '0.49.46', 'HDLV2_VERSION is 0.49.46 (got ' + (c && c[1]) + ')');
    ok(c && h && c[1] === h[1], 'plugin header Version in sync with the constant');
  }

  finish();
})().catch((e) => { console.log('FAIL  harness error: ' + (e && e.stack || e)); FAIL++; finish(); });

function finish() {
  console.log('\n' + (PASS + FAIL) + ' assertions · ' + PASS + ' passed · ' + FAIL + ' failed');
  console.log(FAIL ? 'CONSULTATION NOTES SAVED: FAIL' : 'CONSULTATION NOTES SAVED: PASS');
  process.exit(FAIL ? 1 : 0);
}
