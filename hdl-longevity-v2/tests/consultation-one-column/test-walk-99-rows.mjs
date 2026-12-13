#!/usr/bin/env node
/**
 * Plan 92 Addendum 9: the fix rows WALK 99 found on the one-box consultation page. The REAL functions are cut from
 * assets/js/hdlv2-consultation.js and run in vm against a few fake elements and a fake fetch ($0, no browser; the
 * browser walk of the same rows is in the build's evidence).
 *   R1  the ✕ on a recommendation: one listener on the page reaches part 4's summary list even with the brief's list
 *       (no ✕) drawn first; it asks in the page ("Remove this recommendation?"), never with a browser pop-up; yes sends
 *       the request, no sends nothing; a redraw never adds a second question.
 *   R1b "Refresh summary" with unsaved edits in the brief asks in the page on the one-box page (the two columns keep
 *       their question, rule 3); the other native questions of the script stay unreachable (their controls are drawn
 *       nowhere, or they are fallbacks for a missing in-page question).
 *   R2  a failed "Analyze again" (a server error, a dropped connection, the read-back failing too) leaves the note
 *       field holding exactly the typed words, and the failure line shows; a note the server did replace is shown.
 *   R3  a failed "Approve for the report" or "Take out of the report" says "Connection error. Please try again.",
 *       never the browser's words; the typed note stays; a refusal by the server still shows the server's line.
 *   R4  after the report the switch still offers "Transcript": the stored words, read only, no Listen, Suggest
 *       questions or Analyze; nothing there is the box the page saves or Listen writes in, so the box opens where it did.
 *   R5  stopping "Listen" saves the transcript at once (one request, "Saved"); the last piece, landing after the stop,
 *       is saved at once too; a piece while listening waits for the timed save as before; a failed save goes back to it.
 * Run: node tests/consultation-one-column/test-walk-99-rows.mjs   Exit: 0 all pass, 1 any fail
 */
import fs from 'node:fs';
import vm from 'node:vm';

let PASS = 0, FAIL = 0;
const ok = (c, l) => { c ? PASS++ : FAIL++; console.log((c ? '  PASS  ' : '  FAIL  ') + l); };
const js = fs.readFileSync(new URL('../../assets/js/hdlv2-consultation.js', import.meta.url), 'utf8');
const cut = (head, end) => { const at = js.indexOf(head); return at < 0 ? '' : js.slice(at, js.indexOf(end, at) + end.length); };
const fn = (name) => cut('  function ' + name + '(', '\n  }\n');
const line = (head) => cut(head, '\n');
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); await new Promise((r) => setImmediate(r)); };
const unesc = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// A fetch that waits for the test's answer. A dropped connection and a page that is not JSON are thrown in the page's
// own realm (vm), as a browser throws them in the page's.
function fetcher(ctx) {
  const calls = [];
  const fetch = (url, opts = {}) => new Promise((resolve, reject) => {
    calls.push({ url, method: opts.method || 'GET', body: typeof opts.body === 'string' ? JSON.parse(opts.body) : {},
      answer: (data, status = 200) => resolve({ ok: status < 400, status, json: () => Promise.resolve(data) }),
      drop: () => reject(vm.runInContext('new TypeError("Failed to fetch")', ctx)),
      html: () => resolve({ ok: false, status: 524, json: () => Promise.reject(vm.runInContext('new SyntaxError("Unexpected token <")', ctx)) }) });
  });
  return { calls, fetch };
}

// ─────────────────────────────── R1 ───────────────────────────────
console.log('── R1 the ✕ on a recommendation ──');
{
  // A page as the one-box page draws it after "Finalize consultation": part 3's brief list (no ✕) first, then part 4's
  // summary list in the action wrap, its ✕ on each card.
  const node = (cls, parent, attrs = {}) => {
    const L = {}, e = { cls, parent, attrs, kids: [], disabled: false, L,
      getAttribute: (k) => (k in attrs ? attrs[k] : null),
      addEventListener: (t, f) => { (L[t] = L[t] || []).push(f); },
      closest: (sel) => { let n = e; while (n) { if ('.' + n.cls === sel) return n; n = n.parent; } return null; } };
    if (parent) parent.kids.push(e);
    return e;
  };
  const root = node('hdlv2-consult-layout', null);
  const brief = node('hdlv2-organised-recs', node('hdlv2-client-brief', root));
  node('hdlv2-organised-rec', brief);
  const wrap = node('hdlv2-consult-section', root); wrap.id = 'hdlv2-action-wrap'; wrap.innerHTML = 'REVIEW';
  const list = node('hdlv2-organised-recs', wrap);
  const x = node('hdlv2-organised-rec-remove', node('hdlv2-organised-rec', list), { 'data-idx': '1' });
  const all = (n, out = []) => { out.push(n); n.kids.forEach((k) => all(k, out)); return out; };
  const document = { getElementById: (id) => (id === 'hdlv2-action-wrap' ? wrap : null), querySelector: (sel) => all(root).find((n) => '.' + n.cls === sel) || null };
  const click = (target) => { let n = target; while (n) { (n.L.click || []).forEach((f) => f({ target, type: 'click' })); n = n.parent; } };

  const asked = [], toasts = []; let native = 0, answer = false;
  const ctx = { document, root, CFG: { api_base: '/api/consultation', nonce: 'n0nce', live_listen: 1 }, state: { consultId: 3, data: { consultation: {} } }, JSON,
    confirm: () => { native++; return true; },
    window: { HDLV2UI: { confirm: (o) => { asked.push(o); return Promise.resolve(answer); }, toast: (m) => toasts.push(m) } },
    renderActionStage: () => 'REDRAWN', bindActionButton: () => {}, bindInlineRecForm: () => {}, renderInlineRecForm: () => '' };
  vm.createContext(ctx);
  const f = fetcher(ctx); ctx.fetch = f.fetch;
  // the page's own binding at its start (if any), then bindAddRecButton as the page runs it each time the review panel mounts
  vm.runInContext([fn('bindAddRecButton'), fn('removeRec'), line('  root.addEventListener(\'click\', removeRec)')].join('\n') + '\nbindAddRecButton(); bindAddRecButton();', ctx);

  click(x);
  await flush();
  ok(asked.length === 1 && native === 0, 'R1.1 the ✕ in part 4\'s summary (the brief\'s list drawn first) asks once, in the page; no browser pop-up' + ' (asked ' + asked.length + ', native ' + native + ')');
  ok(asked[0] && asked[0].title === 'Remove this recommendation?' && /Cancel/.test(asked[0].cancelLabel || ''), 'R1.2 the in-page question reads "Remove this recommendation?" with a Cancel');
  ok(f.calls.length === 0, 'R1.3 "Cancel": nothing is sent');
  answer = true;
  click(x);
  await flush();
  const sent = f.calls.find((c) => c.url === '/api/consultation/remove-recommendation');
  ok(sent && sent.method === 'POST' && sent.body.consultation_id === 3 && sent.body.index === 1 && x.disabled === true, 'R1.4 yes: one POST to /remove-recommendation with the card\'s index; the ✕ is off while it goes');
  if (sent) { sent.answer({ success: true, ai_organised_notes: { recommendations: [] } }); await flush(); }
  ok(wrap.innerHTML === 'REDRAWN' && toasts.length === 0, 'R1.5 the answer redraws the summary (the line goes)');
  ok(f.calls.filter((c) => c.url.endsWith('/remove-recommendation')).length === 1, 'R1.6 one press, one request (the listener is bound once, not once per redraw)');
  ok(!/querySelector\('\.hdlv2-organised-recs'\)/.test(js), 'R1.7 nothing binds the ✕ to "the first list with that class" any more');
}

// ─────────────────────────────── R1b ───────────────────────────────
console.log('── R1b the other native questions ──');
{
  const boot = (one) => {
    const ls = {}, asked = []; let native = 0, answer = false;
    const btn = { disabled: false, textContent: 'Refresh summary', addEventListener: (t, g) => { ls[t] = g; } };
    const body = { innerHTML: 'BRIEF' };
    const ctx = { CFG: { api_base: '/api/consultation', nonce: 'n0nce', live_listen: one }, state: { data: { pre_consult_summary: { a: 1 } }, progressId: 5 }, JSON,
      document: { getElementById: (id) => ({ 'hdlv2-refresh-brief': btn, 'hdlv2-client-brief-body': body }[id] || null), querySelector: () => null },
      briefDirty: true, briefAutoSaveInflight: false, briefAutoSaveTimer: null, briefAutoSavePending: true,
      confirm: (t) => { native++; ctx.nativeText = t; return answer; }, clearTimeout: () => {},
      window: { HDLV2UI: { confirm: (o) => { asked.push(o); return Promise.resolve(answer); } } },
      setBriefSaveStatus: () => {}, renderBriefBody: () => '', renderBriefMeta: () => '', bindBriefAutoSaveListeners: () => {}, HDLV2Loading: { skeleton: () => '' }, BRIEF_EMPTY: '' };
    vm.createContext(ctx);
    const f = fetcher(ctx); ctx.fetch = f.fetch;
    vm.runInContext(fn('bindRefreshBrief') + '\nbindRefreshBrief();', ctx);
    return { ctx, f, asked, native: () => native, click: () => ls.click({ type: 'click' }), say: (a) => { answer = a; } };
  };
  let b = boot(1);
  b.click(); await flush();
  ok(b.asked.length === 1 && b.native() === 0 && b.f.calls.length === 0, 'R1b.1 one-box page, unsaved edits in the brief: "Refresh summary" asks in the page first, no browser pop-up, nothing sent');
  ok(b.asked[0] && /unsaved inline edits will be discarded/.test(b.asked[0].body || '') && b.asked[0].cancelLabel === 'Cancel', 'R1b.2 the question says what is lost, with a Cancel');
  b = boot(1); b.say(true); b.click(); await flush();
  ok(b.f.calls.length === 1 && b.f.calls[0].url.endsWith('/refresh-brief') && b.ctx.briefDirty === false && b.ctx.briefAutoSavePending === false, 'R1b.3 yes: the edits are let go and the summary is refreshed');
  b = boot(0); b.say(false); b.click(); await flush();
  ok(b.native() === 1 && b.asked.length === 0 && b.f.calls.length === 0 && b.ctx.nativeText === 'Refresh re-generates the Brief from scratch using Claude. Your unsaved inline edits will be discarded.\n\nContinue?',
    'R1b.4 the two columns: their question as today, word for word (rule 3)');
  // Every other native question left in the script cannot be reached: its control is drawn nowhere, or it stands in for
  // a missing in-page question that the page always loads (hdlv2-ui-modal is a dependency of this script).
  const natives = js.split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => /(^|[^.\w])confirm\(/.test(l) && !/\/\//.test(l.split('confirm(')[0]));
  const owner = (n) => { const before = js.split('\n').slice(0, n).reverse().find((l) => /^ {2}function \w+\(/.test(l)); return before ? before.match(/function (\w+)/)[1] : '?'; };
  const where = natives.map(([n]) => owner(n));
  ok(where.every((w) => ['bindReorganiseButton', 'renderEmptyRecsRecovery', 'bindRefreshBrief'].includes(w)), 'R1b.5 the native questions left are in: ' + where.join(', '));
  ok(!/id="hdlv2-reorganise-btn"|id=\\"hdlv2-reorganise-btn/.test(js) && (js.match(/renderEmptyRecsRecovery\(/g) || []).length === 1, 'R1b.6 ...whose controls no page draws: the re-organise button is drawn nowhere and the recovery card is never called');
  const php = fs.readFileSync(new URL('../../includes/sprint-2c/class-hdlv2-consultation.php', import.meta.url), 'utf8');
  ok(/'hdlv2-consultation',\s*HDLV2_PLUGIN_URL \. 'assets\/js\/hdlv2-consultation\.js',\s*array\([^)]*'hdlv2-ui-modal'/.test(php) && (js.match(/window\.confirm\(/g) || []).length === 2,
    'R1b.7 the in-page question is a dependency of the page\'s script, so its two window.confirm fallbacks never run');
}

// ─────────────────────────────── R2, R3 ───────────────────────────────
// A page of fake elements: setting innerHTML (re)creates the elements whose ids the markup names.
function page() {
  const reg = {}, doc = { active: null };
  const mk = (id, tag, inner, attrs) => {
    const L = {};
    const e = { id, tag, attrs, _html: inner, kids: [], textContent: '', disabled: /\sdisabled/.test(attrs), readOnly: /\sreadonly/.test(attrs), value: '',
      get innerHTML() { return e._html; }, set innerHTML(h) { e.kids.forEach((k) => delete reg[k]); e._html = h; e.kids = scan(h); },
      addEventListener: (t, f) => { (L[t] = L[t] || []).push(f); }, dispatchEvent: (ev) => { (L[ev.type] || []).forEach((f) => f.call(e, ev)); },
      fire: (t) => { (L[t] || []).forEach((f) => f.call(e, { type: t, target: e })); }, click: () => { if (!e.disabled) e.fire('click'); },
      focus: () => { doc.active = e; }, setAttribute: () => {} };
    if (tag === 'textarea') e.value = unesc(inner);
    if (tag === 'p' || tag === 'span') e.textContent = unesc(inner.replace(/<[^>]+>/g, ''));
    return e;
  };
  function scan(h) {
    const ids = [], re = /<(\w+)\b([^>]*)>/g;
    let m;
    while ((m = re.exec(h))) {
      const idm = m[2].match(/\sid="([^"]+)"/);
      if (!idm) continue;
      const from = m.index + m[0].length, tags = new RegExp('<' + m[1] + '\\b[^>]*>|</' + m[1] + '>', 'g');
      let depth = 1, to = h.length, t;
      tags.lastIndex = from;
      while ((t = tags.exec(h))) { if (t[0][1] === '/') { if (--depth === 0) { to = t.index; break; } } else depth++; }
      reg[idm[1]] = mk(idm[1], m[1], h.slice(from, to), m[2]);
      ids.push(idm[1]);
    }
    return ids;
  }
  reg['hdlv2-health'] = mk('hdlv2-health', 'div', '', '');
  reg['hdlv2-oc-note'] = mk('hdlv2-oc-note', 'div', '', '');
  return { reg, doc, document: { getElementById: (id) => reg[id] || null } };
}
const HEALTH = ['healthStatus', 'healthWord', 'healthButton', 'healthPanel', 'notePanel', 'noteHtml', 'formatRichText', 'mountHealth', 'focusHealth', 'analyzeNow', 'noteChanged',
  'writeHealth', 'readBackHealth', 'askWriteAgain', 'saveHealthNote', 'keepNote'];
function health(block) {
  const p = page();
  const ctx = { document: p.document, CFG: { api_base: '/api/consultation', nonce: 'n0nce', health_analysis: 1, live_listen: 1 }, state: { progressId: 10 }, JSON,
    Event: function (t) { this.type = t; }, HDLV2Loading: { skeleton: () => '<div class="hdl-skel"></div>' }, window: { hdlv2RateLimit: { idempotencyKey: () => 'k1' } },
    esc, showView: () => {}, paintBox: () => {}, redFlags: () => null, flagRows: () => '', showFlags: () => {}, notesNow: () => Promise.resolve(true) };
  vm.createContext(ctx);
  const f = fetcher(ctx); ctx.fetch = f.fetch;
  vm.runInContext([line('  var health = '), line('  var healthWriting = '), line('  var healthFailed = '), ...HEALTH.map(fn)].join('\n') + '\nmountHealth(' + JSON.stringify(block) + ');', ctx);
  return { p, ctx, f, $: (id) => p.reg[id] || null };
}
const STORED = { analysis_html: '<p>1. Bottom line<br>Fine.</p>', written: '12 Dec 2026, 10:19', note: 'Stored note.', approved: '' };
const typeNote = (h, words) => { const ta = h.$('hdlv2-health-note'); ta.value = words; ta.fire('input'); };
const againYes = async (h) => { h.$('hdlv2-health-write').click(); h.$('hdlv2-health-yes') && h.$('hdlv2-health-yes').click(); await flush(); };
const ERR1 = 'The analysis could not be written. Press "Analyze again".'; // plan 92 Addendum 10 row 6: the mockup's words

console.log('── R2 a failed "Analyze again" keeps the note as typed ──');
{
  let h = health(STORED);
  typeNote(h, 'Typed words, not approved.');
  h.$('hdlv2-health-write').click();
  ok(/This replaces the note you changed\. Analyze again\?/.test(h.$('hdlv2-health-ask').innerHTML), 'R2.0 "Analyze again" over a changed note asks first, in the page');
  h.$('hdlv2-health-yes').click(); await flush();
  ok(h.$('hdlv2-health-note').value === 'Typed words, not approved.', 'R2.1 while it writes, the field still holds the typed words');
  h.f.calls[0].answer({ code: 'analysis_failed', message: 'x', data: { status: 502 } }, 502); await flush();
  ok(h.$('hdlv2-health-note').value === 'Typed words, not approved.' && h.$('hdlv2-health-error').textContent === ERR1, 'R2.2 a server error: the field holds exactly the typed words, the failure line shows');

  h = health(STORED);
  typeNote(h, 'Typed words, not approved.');
  await againYes(h);
  h.f.calls[0].drop(); await flush();
  const back = h.f.calls[1];
  ok(back && back.url === '/api/consultation/10' && back.method === 'GET', 'R2.3 a dropped connection: it reads back what was saved (as before)');
  back.answer({ health_analysis: STORED }); await flush();
  ok(h.$('hdlv2-health-note').value === 'Typed words, not approved.' && /The connection dropped while it was writing/.test(h.$('hdlv2-health-error').textContent), 'R2.4 the server kept the old note: the field holds the typed words, the line says the connection dropped');
  ok(/Not approved|Changed/.test(h.$('hdlv2-health-status').textContent), 'R2.5 ...and its status says the words are not approved (' + h.$('hdlv2-health-status').textContent + ')');

  h = health(STORED);
  typeNote(h, 'Typed words, not approved.');
  await againYes(h);
  h.f.calls[0].drop(); await flush();
  h.f.calls[1].drop(); await flush();
  ok(h.$('hdlv2-health-note').value === 'Typed words, not approved.' && /Reload the page/.test(h.$('hdlv2-health-error').textContent), 'R2.6 the read-back fails too: the field holds the typed words, the line shows');

  h = health(STORED);
  typeNote(h, 'Typed words, not approved.');
  await againYes(h);
  h.f.calls[0].html(); await flush();
  h.f.calls[1].answer({ health_analysis: Object.assign({}, STORED, { written: '12 Dec 2026, 10:40', note: 'A new note, written anyway.' }) }); await flush();
  ok(h.$('hdlv2-health-note').value === 'A new note, written anyway.', 'R2.7 the server did finish and wrote a new note (the replacement that was asked for): the new note is shown');

  h = health(STORED);
  typeNote(h, 'Typed words, not approved.');
  await againYes(h);
  h.f.calls[0].answer(Object.assign({ success: true, note_written: false }, STORED, { analysis_html: '<p>1. Bottom line<br>New.</p>', written: '12 Dec 2026, 10:41' })); await flush();
  ok(/New\./.test(h.$('hdlv2-health-body').innerHTML) && h.$('hdlv2-health-note').value === 'Typed words, not approved.' && /note could not be written/.test(h.$('hdlv2-health-error').textContent),
    'R2.9 the analysis is written but the note is not (the server sends the old note back): the new analysis shows, the field keeps the typed words, the line says so');

  h = health(Object.assign({}, STORED, { approved: '12 Dec 2026' }));
  await againYes(h);
  h.f.calls[0].answer({ code: 'analysis_failed', message: 'x' }, 502); await flush();
  ok(h.$('hdlv2-health-note').value === 'Stored note.', 'R2.8 nothing typed: the stored note stays as it was');
}

console.log('── R3 a failed Approve or Take out says a plain line ──');
{
  for (const [name, id, block] of [['Approve for the report', 'hdlv2-health-approve', STORED], ['Take out of the report', 'hdlv2-health-withdraw', Object.assign({}, STORED, { approved: '12 Dec 2026' })]]) {
    let h = health(block);
    typeNote(h, 'Typed, then ' + name + '.');
    h.$(id).click(); await flush();
    h.f.calls[0].drop(); await flush();
    ok(h.$('hdlv2-health-status').textContent === 'Connection error. Please try again.' && h.$('hdlv2-health-note').value === 'Typed, then ' + name + '.', 'R3 "' + name + '", connection dropped: "Connection error. Please try again." (got "' + h.$('hdlv2-health-status').textContent + '"); the typed note stays');
    h = health(block);
    h.$(id).click(); await flush();
    h.f.calls[0].html(); await flush();
    ok(h.$('hdlv2-health-status').textContent === 'Connection error. Please try again.', 'R3 "' + name + '", a page that is not the server\'s answer: the same plain line, never its raw words');
  }
  const h = health(STORED);
  h.$('hdlv2-health-approve').click(); await flush();
  h.f.calls[0].answer({ code: 'empty_note', message: 'The note is empty.', data: { status: 400 } }, 400); await flush();
  ok(h.$('hdlv2-health-status').textContent === 'The note is empty.', 'R3.k a refusal by the server still shows the server\'s own line');
}

// ─────────────────────────────── R4 ───────────────────────────────
console.log('── R4 the transcript after the report ──');
{
  const NAMES = ['consultBox', 'transcriptView', 'transcriptRead', 'boxOpens'];
  const ctx = { esc, JSON, CFG: { live_listen: 1, live_questions: 1, health_analysis: 1 }, notesBox: () => '<textarea id="hdlv2-consult-notes"></textarea>' };
  vm.createContext(ctx);
  vm.runInContext([line('  var LIVEQ_TITLE = '), line('  var LIVEQ_EMPTY = '), ...NAMES.map(fn)].join('\n'), ctx);
  const run = (c) => vm.runInContext(c, ctx);
  const SAID = 'I sleep about six hours.\n\nShe wakes at <three> & lies awake.';
  const DONE = { final_report: { id: 7 } };
  let b = run('consultBox(' + JSON.stringify(DONE) + ', ' + JSON.stringify({ raw_notes: SAID, typed_notes: SAID }) + ')');
  const tabs = (b.match(/<button type="button" role="tab"[^>]*>[^<]*<\/button>/g) || []).map((t) => t.replace(/<[^>]+>/g, ''));
  ok(tabs.join('|') === 'Transcript|Analysis|Note for the client', 'R4.1 the report made: the switch still offers Transcript, Analysis, Note for the client (got ' + tabs.join('|') + ')');
  const view = (b.match(/<div class="hdlv2-oc-view" role="tabpanel" id="hdlv2-oc-view-transcript"[\s\S]*?(?=<div class="hdlv2-oc-view")/) || [''])[0];
  const box = (view.match(/<textarea[^>]*>([\s\S]*?)<\/textarea>/) || []);
  ok(box[1] === esc(SAID), 'R4.2 the box shows the stored words, every one, escaped');
  ok(/\sreadonly/.test(box[0] || '') && /<label for="([^"]+)"[^>]*>Consultation transcript<\/label>/.test(view) && (box[0] || '').includes('id="' + (view.match(/<label for="([^"]+)"/) || [])[1] + '"'), 'R4.3 it cannot be typed in, and it is named "Consultation transcript"');
  ok(!/hdlv2-listen|hdlv2-liveq-ask|hdlv2-oc-analyze|hdlv2-health-write|<button/.test(view), 'R4.4 no Listen, Suggest questions or Analyze in that view (no button at all)');
  ok(!/id="hdlv2-consult-notes"/.test(b), 'R4.5 it is not the box the page saves or Listen writes in, so the box opens where it did (boxState reads that box)');
  ok(run('boxOpens({ transcript: false, text: false, listening: false, analysis: "done", note: true, approved: false })') === 'analysis'
    && run('boxOpens({ transcript: false, text: false, listening: false, analysis: "done", note: true, approved: true })') === 'note', 'R4.6 the report made, the box still opens on the analysis (the note once approved)');
  b = run('consultBox(' + JSON.stringify(DONE) + ', ' + JSON.stringify({ raw_notes: '', typed_notes: 'Typed only.' }) + ')');
  ok(/>Typed only\.<\/textarea>/.test(b), 'R4.7 an older consultation with only typed notes shows those');
  b = run('consultBox(' + JSON.stringify(DONE) + ', ' + JSON.stringify({ raw_notes: '', typed_notes: '' }) + ')');
  ok(!/<textarea/.test(b) && /No transcript was saved for this consultation\./.test(b), 'R4.8 nothing stored: a line says so, no empty box');
  run('CFG.health_analysis = 0');
  b = run('consultBox(' + JSON.stringify(DONE) + ', ' + JSON.stringify({ raw_notes: SAID }) + ')');
  ok(!/role="tab/.test(b) && /id="hdlv2-oc-view-transcript"/.test(b) && /readonly/.test(b), 'R4.9 the analysis off: the transcript alone, read only, no switch');
  run('CFG.health_analysis = 1');
  const css = fs.readFileSync(new URL('../../assets/css/hdlv2-consultation.css', import.meta.url), 'utf8');
  ok(/\.hdlv2-oc-paper:focus-visible\s*\{[^}]*outline:\s*2px solid #3d8da0/.test(css), 'R4.11 the read-only box shows a focus ring when the keyboard reaches it (the base box removes the outline)');
  b = run('consultBox({ final_report: null }, ' + JSON.stringify({ raw_notes: SAID }) + ')');
  ok(/id="hdlv2-consult-notes"/.test(b) && /id="hdlv2-listen-card"/.test(b), 'R4.10 before the report: the transcript box and its buttons as before');
}

// ─────────────────────────────── R5 ───────────────────────────────
console.log('── R5 stopping Listen saves the transcript at once ──');
{
  const NAMES = ['toggleListen', 'listenHeard', 'listenSave', 'appendToNotes', 'notesNow', 'notesUnsaved', 'setNotesStatus', 'saveNotes'];
  const VARS = ['  var listen = ', '  var listenTail = ', '  var listenSaving = ', '  var notesSaved = ', '  var notesInflightSave = '];
  const ta = { id: 'hdlv2-consult-notes', value: 'Typed before.', selectionStart: 0, selectionEnd: 0, scrollTop: 0, scrollHeight: 100, setSelectionRange() {}, dispatchEvent() {} };
  const status = { className: '', textContent: '' };
  let timed = 0;
  const engine = { on: true, stops: 0, isOn() { return this.on; }, stop() { this.on = false; this.stops++; } };
  const ctx = { JSON, Blob, Event: function (t) { this.type = t; }, CFG: { api_base: '/api/consultation', nonce: 'n0nce', live_listen: 1 }, state: { consultId: 3, notesSaveTimer: null },
    document: { getElementById: (id) => ({ 'hdlv2-consult-notes': ta, 'hdlv2-notes-status': status }[id] || null), activeElement: null },
    clearTimeout: () => {}, listenStrip: () => {}, listenState: () => {}, scheduleNotesSave: () => { timed++; }, window: {} };
  vm.createContext(ctx);
  const f = fetcher(ctx); ctx.fetch = f.fetch;
  vm.runInContext([...VARS.map(line), ...NAMES.map(fn)].join('\n') + '\nnotesSaved = "Typed before."; listen = engine_;', Object.assign(ctx, { engine_: engine }));
  const saves = () => f.calls.filter((c) => c.url.endsWith('/save-notes'));
  vm.runInContext('listenHeard(1, "First piece heard.")', ctx); await flush();
  ok(saves().length === 0, 'R5.1 a piece while listening: no save at once (the timed save as before)');
  vm.runInContext('toggleListen()', ctx); await flush();
  ok(engine.stops === 1 && saves().length === 1 && /First piece heard\./.test(saves()[0].body.typed_notes || ''), 'R5.2 stopping Listen: one save leaves at once, with the words heard');
  saves()[0] && saves()[0].answer({ success: true }); await flush();
  ok(status.textContent === 'Saved', 'R5.3 the status reads "Saved" (got "' + status.textContent + '")');
  vm.runInContext('listenHeard(2, "The last piece, landing after the stop.")', ctx); await flush();
  ok(saves().length === 2 && /landing after the stop/.test(saves()[1].body.typed_notes || ''), 'R5.4 the last piece lands after the stop: it is saved at once too');
  saves()[1] && saves()[1].drop(); await flush();
  ok(timed === 1 && status.textContent === 'Not saved yet', 'R5.5 a failed save says "Not saved yet" and goes back to the timed saves');
  ok(!/NOTES_GAP_MS|NOTES_QUIET_MS/.test(fn('listenSave') + fn('toggleListen') + fn('listenHeard')), 'R5.6 the timed saves\' own numbers are not touched here');
  engine.on = true;
  vm.runInContext('listenHeard(3, "Third piece.")', ctx);
  vm.runInContext('toggleListen()', ctx); await flush();
  const n0 = saves().length;
  vm.runInContext('listenHeard(4, "Fourth piece, after the stop.")', ctx); await flush();
  ok(saves().length === n0, 'R5.7 the last piece\'s save waits while the stop\'s save is under way (two saves never cross)');
  saves()[n0 - 1].answer({ success: true }); await flush();
  ok(saves().length === n0 + 1 && /Fourth piece/.test(saves()[n0].body.typed_notes || ''), 'R5.8 ...then it leaves, with every word: an older save can never land last');
  saves()[n0].answer({ success: true }); await flush();
  ok(status.textContent === 'Saved', 'R5.9 and the status reads "Saved"');
}

console.log(`\nPASS=${PASS} FAIL=${FAIL}`);
process.exit(FAIL ? 1 : 0);
