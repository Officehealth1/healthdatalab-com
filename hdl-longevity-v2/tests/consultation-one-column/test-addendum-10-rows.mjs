#!/usr/bin/env node
/**
 * Plan 92 Addendum 10: the one-box consultation page looks like the mockup Quim called "perfect"
 * (mockups/consultation-one-box-2026-12-12.html). The REAL functions are cut from the consultation script and the
 * recorder and run in vm ($0, no browser; the browser walk and the pairs beside the mockup are in the build's evidence).
 *   a  state 8: "Finalize consultation" with a note that is not approved shows the mockup's notice and "Finalize
 *      without it", sends nothing, opens the note with "Approve for the report" filled; "Finalize without it" goes on;
 *      an approved or empty note goes on as before; approving hides the notice and "Finalize consultation" leads.
 *   b  the note's view and the review land below the site's sticky top line.
 *   c  the note, when it cannot be typed in, draws its bold and its lists; a person's words are escaped; the field
 *      keeps the typed text unchanged; typed words show in the read view at once.
 *   d  the "Heard just now" strip shows only while listening.
 *   e  the analysis view's button reads "Analyze again" in every state, its failure line says Press "Analyze again".,
 *      one line on screen while it is written, the empty line hides beside a failure.
 *   f  state 7: the chip "Approved for the report" (or "Not approved yet"); the note a bordered card with no grip; an
 *      off button keeps its look under the pointer; no second line saying it is approved.
 *   g  the review's instruction is not in error red on the one-box page.
 *   h  a failed upload keeps the words typed before it (the check-in's standard mode, and simple mode).
 *   i  "Consultation transcript" stays the field's name for screen readers and is not drawn on screen.
 *   r4 before any set the questions' place holds "Questions to ask" and its empty line; a set keeps that title.
 *   r10 the save line beside the chip; no "Listening is on."; "Updated" under the list; Listen pressed in the usual fill.
 * Run: node tests/consultation-one-column/test-addendum-10-rows.mjs   Exit: 0 all pass, 1 any fail
 */
import fs from 'node:fs';
import vm from 'node:vm';

let PASS = 0, FAIL = 0;
const ok = (c, l) => { c ? PASS++ : FAIL++; console.log((c ? '  PASS  ' : '  FAIL  ') + l); };
const js = fs.readFileSync(new URL('../../assets/js/hdlv2-consultation.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../../assets/css/hdlv2-consultation.css', import.meta.url), 'utf8');
const ac = fs.readFileSync(new URL('../../assets/js/hdlv2-audio-component.js', import.meta.url), 'utf8');
const cut = (head, end) => { const at = js.indexOf(head); return at < 0 ? '' : js.slice(at, js.indexOf(end, at) + end.length); };
const fn = (name) => cut('  function ' + name + '(', '\n  }\n');
const line = (head) => cut(head, '\n');
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); await new Promise((r) => setImmediate(r)); };
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unesc = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
// A rule of the stylesheet: the declarations of the first rule whose selector holds every given piece.
const rule = (...parts) => { const m = css.split('}').find((r) => { const sel = r.split('{')[0]; return r.includes('{') && parts.every((p) => sel.includes(p)); }); return m ? m.split('{')[1] : ''; };
// The declarations of the rule whose selector is exactly this one (comments left out).
const exact = (sel) => { const m = css.split('}').find((r) => r.includes('{') && r.split('{')[0].replace(/\/\*[\s\S]*?\*\//g, '').trim() === sel); return m ? m.split('{')[1] : ''; };
const NOTICE = 'The note for the client is not approved,</strong> so it will not print in the report.';

// A plain element for the fake pages below.
const elem = (id, extra = {}) => {
  const L = {};
  const e = Object.assign({ id, className: '', hidden: false, value: '', textContent: '', disabled: false, attrs: {}, L, scrolled: 0,
    setAttribute: (k, v) => { e.attrs[k] = String(v); }, removeAttribute: (k) => { delete e.attrs[k]; }, getAttribute: (k) => (k in e.attrs ? e.attrs[k] : null),
    addEventListener: (t, f) => { (L[t] = L[t] || []).push(f); }, click: () => (L.click || []).forEach((f) => f({ type: 'click', target: e })),
    focus: () => {}, scrollIntoView: () => { e.scrolled++; }, classList: { toggle: () => {} } }, extra);
  return e;
};

// ─────────────────────────────── a, b ───────────────────────────────
console.log('── a the note is said before "Finalize consultation" goes on (state 8) ──');
{
  const NAMES = ['renderActionStage', 'actionWord', 'bindActionButton', 'finalizeNow', 'askNote', 'noteUnapproved', 'boxState', 'boxOpens', 'boxLead', 'boxOff', 'paintBox', 'showView'];
  const missing = NAMES.filter((n) => fn(n) === '');
  ok(missing.length === 0 && line('  var NOTE_NOTICE = ') !== '', 'a0 the notice and the state functions are top-level in the consultation script' + (missing.length ? ' (missing: ' + missing.join(', ') + ')' : ''));

  const build = (note, approved, health) => {
    const ids = ['hdlv2-action-wrap', 'hdlv2-action-btn', 'hdlv2-oc-notice', 'hdlv2-oc-finalize-without', 'hdlv2-health-approve', 'hdlv2-oc-note-edit', 'hdlv2-oc-why',
      'hdlv2-oc-view-transcript', 'hdlv2-oc-view-analysis', 'hdlv2-oc-view-note', 'hdlv2-oc-tab-transcript', 'hdlv2-oc-tab-analysis', 'hdlv2-oc-tab-note', 'hdlv2-health-status'];
    const reg = {};
    ids.forEach((id) => { reg[id] = elem(id, { focus: () => { out.focused = id; } }); });
    reg['hdlv2-oc-notice'].hidden = true;
    reg['hdlv2-consult-notes'] = elem('hdlv2-consult-notes', { value: 'What the client said.' });
    reg['hdlv2-health-note'] = elem('hdlv2-health-note', { value: note });
    const saved = [], out = { focused: null };
    const ctx = { JSON, CFG: { live_listen: 1, health_analysis: 1 }, state: { actionStage: 'edit', consultAudio: null, data: {} }, document: { getElementById: (id) => reg[id] || null, querySelectorAll: () => [] },
      health: health || { analysis_html: '<p>x</p>', note, approved }, listen: null, rn: (k, t) => t,
      saveNotes: (raw) => { saved.push(raw); return Promise.resolve(false); }, setOrganiseStatus: () => {}, renderReviewPanel: () => '' };
    vm.createContext(ctx);
    const src = [line('  var NOTE_NOTICE = ') ? cut('  var NOTE_NOTICE = ', "';\n") : '', cut('  var BOX_VIEWS = ', '};\n'), line('  var boxView = '), line('  var healthWriting = '),
      line('  var healthFailed = '), line('  var noticeAsked = '), ...NAMES.map(fn)].join('\n');
    try { vm.runInContext(src + '\nboxView = "transcript";', ctx); } catch (e) { console.log('    (setup: ' + e.message + ')'); }
    return { reg, saved, ctx, get focused() { return out.focused; }, run: (c) => { try { return vm.runInContext(c, ctx); } catch (e) { console.log('    (' + e.message + ')'); return undefined; } } };
  };

  let p = build('A note for the client.', '');
  const markup = p.run('renderActionStage({})') || '';
  ok(markup.indexOf(NOTICE) > -1 && /id="hdlv2-oc-notice"[^>]*hidden/.test(markup) && />Finalize without it</.test(markup) && markup.indexOf('hdlv2-oc-notice') < markup.indexOf('hdlv2-action-btn'),
    'a1 the finish holds the mockup\'s notice (hidden), its "Finalize without it", above "Finalize consultation"');
  p.ctx.CFG.live_listen = 0;
  ok(!/hdlv2-oc-notice/.test(p.run('renderActionStage({})') || 'hdlv2-oc-notice'), 'a1b the two columns draw no notice (as LIVE)');
  p.ctx.CFG.live_listen = 1;

  p.run('bindActionButton()');
  p.reg['hdlv2-action-btn'].click(); await flush();
  ok(p.saved.length === 0 && p.reg['hdlv2-oc-notice'].hidden === false, 'a2 a note not approved: "Finalize consultation" sends nothing and shows the notice');
  ok(p.run('boxView') === 'note' && p.reg['hdlv2-oc-view-note'].hidden === false, 'a3 ...and the box opens on the note');
  ok(p.reg['hdlv2-health-approve'].className === 'hdlv2-consult-organise-btn' && p.reg['hdlv2-action-btn'].className === 'hdlv2-btn-secondary',
    'a4 ..."Approve for the report" is the filled button, "Finalize consultation" an outline');
  p.reg['hdlv2-action-btn'].click(); await flush();
  ok(p.saved.length === 0 && p.reg['hdlv2-oc-notice'].hidden === false, 'a5 a second press of "Finalize consultation" still sends nothing');
  p.reg['hdlv2-oc-finalize-without'].click(); await flush();
  ok(p.saved.length === 1 && p.saved[0] === 'What the client said.' && p.reg['hdlv2-oc-notice'].hidden === true, 'a6 "Finalize without it" goes on (the notes are saved first, as before) and the notice goes');

  p = build('A note for the client.', '');
  p.run('bindActionButton()');
  p.reg['hdlv2-action-btn'].click(); await flush();
  p.run('health.approved = "13 Dec 2026"; paintBox()');
  ok(p.reg['hdlv2-oc-notice'].hidden === true && p.reg['hdlv2-action-btn'].className === 'hdlv2-btn hdlv2-consult-generate-btn', 'a7 approved while the notice shows: it goes, "Finalize consultation" is the filled button');
  p.reg['hdlv2-action-btn'].click(); await flush();
  ok(p.saved.length === 1, 'a8 ...and "Finalize consultation" then goes on');

  p = build('A note for the client.', '13 Dec 2026');
  p.run('bindActionButton()');
  p.reg['hdlv2-action-btn'].click(); await flush();
  ok(p.saved.length === 1 && p.reg['hdlv2-oc-notice'].hidden === true, 'a9 an approved note: "Finalize consultation" goes on at once, no notice');

  p = build('', '');
  p.run('bindActionButton()');
  p.reg['hdlv2-action-btn'].click(); await flush();
  ok(p.saved.length === 1 && p.reg['hdlv2-oc-notice'].hidden === true, 'a10 an empty note: goes on at once, no notice (plan 97: today\'s behaviour)');

  console.log('── b the note and the review land below the site\'s sticky top line ──');
  p = build('A note for the client.', '');
  p.run('bindActionButton()');
  p.reg['hdlv2-action-btn'].click(); await flush();
  ok(p.reg['hdlv2-oc-view-note'].scrolled === 1, 'b1 the notice brings the note\'s view into the window');
  ok(p.focused === 'hdlv2-oc-notice', 'b1b the keyboard goes to the notice, so a screen reader reads it (review W2)');
  ok(/id="hdlv2-oc-notice"[^>]*tabindex="-1"/.test(p.run('renderActionStage({})') || ''), 'b1c the notice can take the focus');
  const margin = rule('.hdlv2-oc-view', '#hdlv2-action-wrap');
  ok(/scroll-margin-top:\s*72px/.test(margin), 'b2 the note\'s view and the review stop 72 px down: below the site\'s sticky top line (49 px)');
  ok(/if \(CFG\.live_listen\) wrapEl\.scrollIntoView\(\{ behavior: 'smooth', block: 'start' \}\);\s*else window\.scrollTo\(\{ top: wrapEl\.offsetTop - 24/.test(fn('finalizeNow')),
    'b3 after "Finalize", the review scrolls in by its own margin on the one-box page (the two columns as before)');
}

// ─────────────────────────────── c, f ───────────────────────────────
// A page of fake elements: setting innerHTML (re)creates the elements whose ids the markup names.
function page() {
  const reg = {};
  const mk = (id, tag, inner, attrs) => {
    const L = {};
    const e = { id, tag, attrs, _html: inner, kids: [], textContent: '', className: (attrs.match(/class="([^"]*)"/) || [])[1] || '', hidden: /\shidden/.test(attrs),
      disabled: /\sdisabled/.test(attrs), readOnly: /\sreadonly/.test(attrs), value: '', A: {},
      get innerHTML() { return e._html; }, set innerHTML(h) { e.kids.forEach((k) => delete reg[k]); e._html = h; e.kids = scan(h); },
      addEventListener: (t, f) => { (L[t] = L[t] || []).push(f); }, dispatchEvent: (ev) => { (L[ev.type] || []).forEach((f) => f.call(e, ev)); },
      fire: (t) => { (L[t] || []).forEach((f) => f.call(e, { type: t, target: e })); }, click: () => { if (!e.disabled) e.fire('click'); },
      focus: () => {}, setAttribute: (k, v) => { e.A[k] = v; }, removeAttribute: (k) => { delete e.A[k]; } };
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
  return { reg, document: { getElementById: (id) => reg[id] || null } };
}
const HEALTH = ['healthStatus', 'healthWord', 'healthButton', 'healthPanel', 'notePanel', 'noteHtml', 'formatRichText', 'mountHealth', 'focusHealth', 'analyzeNow', 'noteChanged',
  'writeHealth', 'readBackHealth', 'askWriteAgain', 'saveHealthNote', 'keepNote'];
function health(block, live = 1) {
  const p = page();
  const calls = [];
  const ctx = { document: p.document, CFG: { api_base: '/api/consultation', nonce: 'n0nce', health_analysis: 1, live_listen: live }, state: { progressId: 10 }, JSON,
    Event: function (t) { this.type = t; }, HDLV2Loading: { skeleton: () => '<div class="hdl-skel"></div>' }, window: { hdlv2RateLimit: { idempotencyKey: () => 'k1' } },
    esc, showView: () => {}, paintBox: () => {}, redFlags: () => null, flagRows: () => '', showFlags: () => {}, notesNow: () => Promise.resolve(true),
    fetch: (url, opts = {}) => new Promise((resolve, reject) => { calls.push({ url, answer: (d, s = 200) => resolve({ ok: s < 400, status: s, json: () => Promise.resolve(d) }), drop: () => reject(vm.runInContext('new TypeError("Failed to fetch")', ctx)) }); }) };
  vm.createContext(ctx);
  try { vm.runInContext([line('  var health = '), line('  var healthWriting = '), line('  var healthFailed = '), ...HEALTH.map(fn)].join('\n') + '\nmountHealth(' + JSON.stringify(block) + ');', ctx); }
  catch (e) { console.log('    (setup: ' + e.message + ')'); }
  return { p, ctx, calls, $: (id) => p.reg[id] || null, run: (c) => { try { return vm.runInContext(c, ctx); } catch (e) { console.log('    (' + e.message + ')'); return undefined; } } };
}
const NOTE = 'Ada, thank you.\n\n**Important: please get this checked**\n- **What:** a tight chest <script>x</script>\n- Walk after lunch';
const STORED = { analysis_html: '<p>1. Bottom line<br>Fine.</p>', written: '12 Dec 2026, 10:19', note: NOTE, approved: '' };

console.log('── c the note reads as written ──');
{
  const h = health(STORED);
  const html = h.run('noteHtml(' + JSON.stringify(NOTE) + ')') || '';
  ok(/<strong>Important: please get this checked<\/strong>/.test(html) && /<li><strong>What:<\/strong> a tight chest/.test(html) && /<ul class="hdlv2-rich-list">/.test(html),
    'c1 bold is drawn as bold and "- " lines as a list');
  const rule3 = h.run('noteHtml("Before.\\n\\n---\\n\\nAfter.")') || '';
  ok(rule3 === '<p>Before.</p><hr><p>After.</p>', 'c1b a line of three dashes is drawn as a divider, not as dashes (seen on the test site, client 420): ' + rule3);
  ok(/border-top:\s*1px solid #e4e6ea/.test(rule('div.hdlv2-oc-paper hr')), 'c1c ...a hairline in the card');
  ok(!/\*\*/.test(html) && !/<script>/.test(html) && /&lt;script&gt;x&lt;\/script&gt;/.test(html), 'c2 no stars left; a person\'s words are escaped before they are drawn');
  const read = h.$('hdlv2-oc-note-read'), ta = h.$('hdlv2-health-note');
  ok(read && read.innerHTML === html && !read.hidden, 'c3 the note\'s view shows the drawn note while it cannot be typed in');
  ok(read && /role="region"/.test(read.attrs) && /aria-label="Note for the client&#39;s report"|aria-label="Note for the client\\'s report"|aria-label="Note for the client's report"/.test(read.attrs) && !/textbox|tabindex/.test(read.attrs),
    'c3b the drawn note is a named region, never announced as a text field (review W1)');
  ok(ta && ta.value === NOTE && ta.readOnly && ta.hidden, 'c4 the field keeps the typed text unchanged (marks and all), read only and out of sight');
  h.$('hdlv2-oc-note-edit').click();
  ok(!!read && !ta.readOnly && !ta.hidden && read.hidden, 'c5 "Edit the note": the field itself is shown, typeable; the drawn view steps aside');
  ta.value = 'New **words**'; ta.fire('input');
  h.$('hdlv2-oc-note-edit').click();
  ok(!!read && ta.readOnly && ta.hidden && !read.hidden && read.innerHTML === '<p>New <strong>words</strong></p>', 'c6 pressed again: read only, the drawn view shows the words just typed');
}

console.log('── f state 7 as drawn ──');
{
  let h = health(Object.assign({}, STORED, { approved: '13 Dec 2026' }));
  const st = h.$('hdlv2-health-status') || {};
  ok(st.textContent === 'Approved for the report' && /\bhdlv2-oc-state\b/.test(st.className), 'f1 approved: the chip "Approved for the report"');
  h.$('hdlv2-oc-note-edit').click();
  const ta = h.$('hdlv2-health-note'); ta.value = 'Changed.'; ta.fire('input');
  ok(st.textContent === 'Not approved yet', 'f2 changed after approval: "Not approved yet"');
  h = health(STORED);
  ok(h.$('hdlv2-health-status').textContent === 'Not approved yet', 'f3 never approved: "Not approved yet"');
  h.$('hdlv2-health-approve').click(); h.calls[0].drop(); await flush();
  ok(h.$('hdlv2-health-status').textContent === 'Connection error. Please try again.' && /\bis-error\b/.test(h.$('hdlv2-health-status').className), 'f4 a failed approve says so in the chip, in the error colours');
  const two = health(Object.assign({}, STORED, { approved: '13 Dec 2026' }), 0);
  ok(two.$('hdlv2-health-status').textContent === 'Approved 13 Dec 2026. It prints in the next report you generate.', 'f5 the two columns keep today\'s words');
  ok(/border:\s*1px solid #e4e6ea/.test(rule('div.hdlv2-oc-paper')) && /border-radius:\s*10px/.test(rule('div.hdlv2-oc-paper')) && /padding:/.test(rule('div.hdlv2-oc-paper')),
    'f6 the note is a bordered card (a div sized to its words: no grip)');
  ok(!/(^|[\s,}])\.hdlv2-oc-paper:not\(\[readonly\]\)/.test(css) && /#3d8da0/.test(rule('textarea.hdlv2-oc-paper:not([readonly])')),
    'f6b the teal "typeable" edge belongs to the field only, never to the card (seen on screen: the card had it)');
  ok(/text-transform:\s*uppercase/.test(rule('.hdlv2-oc-state')) && /border:\s*1px solid #e4e6ea/.test(rule('.hdlv2-oc-state')), 'f7 the chip is drawn as the mockup\'s pill');
  ok(/#dc2626/.test(rule('.hdlv2-oc-state.is-error')) && /#fef2f2/.test(rule('.hdlv2-oc-state.is-error')), 'f8 the error chip uses the error colours');
  const hov = rule('.hdlv2-btn-secondary[aria-disabled="true"]:hover');
  ok(/border-color:\s*#e4e6ea/.test(hov) && /color:\s*#555/.test(hov), 'f9 an off button keeps its look under the pointer');
  // the state table: approved, the button is off and the chip says why (no second line)
  const ctx = { CFG: { live_listen: 1 } };
  vm.createContext(ctx);
  vm.runInContext(fn('boxOff'), ctx);
  const off = vm.runInContext('boxOff({ transcript: true, text: true, note: true, noteText: true, approved: true, analysis: "done" })', ctx);
  ok(off && 'hdlv2-health-approve' in off && off['hdlv2-health-approve'] === '', 'f10 approved: "Approve for the report" is off with no line under the box (the chip says it)');
  ok(/'hdlv2-health-status'/.test(fn('paintBox')), 'f11 ...and the off button is described by the chip');
  // 390 px, state 1 (seen on the test site): the questions stack under the transcript's buttons, so the reason line must follow the buttons
  {
    const moved = [];
    const card = { id: 'hdlv2-listen-card', nextElementSibling: null, insertAdjacentElement: (w, el) => moved.push(['card', w, el.id]) };
    const last = { id: 'hdlv2-oc-view-note', nextElementSibling: null, insertAdjacentElement: (w, el) => moved.push(['view', w, el.id]) };
    const why = { id: 'hdlv2-oc-why', textContent: '', hidden: true };
    const reg2 = { 'hdlv2-listen-card': card, 'hdlv2-oc-why': why };
    const c2 = { CFG: { live_listen: 1, health_analysis: 1 }, state: {}, health: null, listen: null,
      document: { getElementById: (id) => reg2[id] || null, querySelectorAll: () => [last] } };
    vm.createContext(c2);
    vm.runInContext([cut('  var BOX_VIEWS = ', '};\n'), line('  var boxView = '), line('  var healthWriting = '), line('  var healthFailed = '), line('  var noticeAsked = '),
      fn('boxState'), fn('noteUnapproved'), fn('boxLead'), fn('boxOff'), fn('paintBox')].join('\n') + '\nboxView = "transcript"; paintBox(); boxView = "analysis"; paintBox();', c2);
    ok(JSON.stringify(moved) === JSON.stringify([['card', 'afterend', 'hdlv2-oc-why'], ['view', 'afterend', 'hdlv2-oc-why']]),
      'f12 the reason line follows the transcript\'s buttons (not the questions under them on a phone); in the other views it follows the box (' + JSON.stringify(moved) + ')');
  }
}

// ─────────────────────────────── d ───────────────────────────────
console.log('── d "Heard just now" only while listening ──');
{
  const reg = { 'hdlv2-listen-heard': elem('hdlv2-listen-heard', { hidden: true }), 'hdlv2-listen-heard-text': elem('hdlv2-listen-heard-text') };
  const ctx = { document: { getElementById: (id) => reg[id] || null }, listen: { on: true, isOn() { return this.on; }, stop() { this.on = false; } }, LISTEN_LINES: {}, paintBox: () => {} };
  vm.createContext(ctx);
  vm.runInContext([line('  var listenKey = '), line('  var listenTail = '), fn('listenStrip'), fn('listenState'), fn('listenLevel')].join('\n') + '\nlistenTail = "chest twice";', ctx);
  vm.runInContext('listenState("listening")', ctx);
  ok(reg['hdlv2-listen-heard'].hidden === false && reg['hdlv2-listen-heard-text'].textContent === 'chest twice', 'd1 listening: the strip shows the newest words');
  vm.runInContext('listen.stop(); listenState("off")', ctx);
  ok(reg['hdlv2-listen-heard'].hidden === true, 'd2 stopped: the strip goes');
  vm.runInContext('listenStrip()', ctx);
  ok(reg['hdlv2-listen-heard'].hidden === true, 'd3 a piece that lands after the stop does not bring it back');
  // review W3: the next Listen does not show the last session's words as "just now"
  const ctx2 = { document: { getElementById: (id) => reg[id] || null }, window: { HDLV2LiveListen: {} }, CFG: {}, state: {}, listenSave: () => {}, listenState: () => {},
    listen: { on: false, isOn() { return this.on; }, start() { this.on = true; }, stop() { this.on = false; } } };
  vm.createContext(ctx2);
  vm.runInContext([line('  var listenTail = '), fn('listenStrip'), fn('toggleListen')].join('\n') + '\nlistenTail = "old words";', ctx2);
  vm.runInContext('toggleListen(); listenStrip()', ctx2);
  ok(vm.runInContext('listenTail', ctx2) === '' && reg['hdlv2-listen-heard'].hidden === true, 'd4 a new Listen starts with an empty strip, not the last session\'s words (review W3)');
}

// ─────────────────────────────── e ───────────────────────────────
console.log('── e "Analyze again", one line while it is written ──');
{
  let h = health({ analysis_html: '', written: '', note: '', approved: '' });
  ok(/id="hdlv2-health-write"[^>]*>Analyze again</.test(h.$('hdlv2-health').innerHTML), 'e1 no analysis yet: the analysis view\'s button reads "Analyze again" (the mockup)');
  h.$('hdlv2-health-write').click(); await flush();
  ok(/id="hdlv2-health-wait"[^>]*class="[^"]*hdlv2-sr-only/.test(h.$('hdlv2-health-body').innerHTML) || /class="[^"]*hdlv2-sr-only[^"]*"[^>]*id="hdlv2-health-wait"/.test(h.$('hdlv2-health-body').innerHTML) || /hdlv2-sr-only[^>]*>Writing\. This can take a minute\./.test(h.$('hdlv2-health-body').innerHTML),
    'e2 while it is written: "Writing…" is for screen readers only; the reason line under the box is the one on screen');
  h.calls[0].answer({ code: 'analysis_failed', message: 'x', data: { status: 502 } }, 502); await flush();
  ok(h.$('hdlv2-health-error').textContent === 'The analysis could not be written. Press "Analyze again".', 'e3 a failure: "The analysis could not be written. Press "Analyze again"."');
  ok(/Analyze again/.test(h.$('hdlv2-health').innerHTML), 'e4 ...and the button still reads "Analyze again"');
  ok(/display:\s*none/.test(rule('#hdlv2-health-body:has(+ .hdlv2-health-error:not(:empty)) .hdlv2-oc-empty')), 'e5 beside a failure the "No analysis yet" line steps aside');
  h = health({ analysis_html: '', written: '', note: '', approved: '' }, 0);
  ok(/>Write health analysis</.test(h.$('hdlv2-health').innerHTML), 'e6 the two columns keep "Write health analysis"');
  h.$('hdlv2-health-write').click(); await flush();
  ok(!/hdlv2-sr-only/.test(h.$('hdlv2-health-body').innerHTML), 'e7 ...and their "Writing" line on screen');
  h.calls[0].answer({ code: 'x' }, 502); await flush();
  ok(h.$('hdlv2-health-error').textContent === 'The analysis could not be written. Nothing was changed. Please try again.', 'e8 ...and their failure words');
}

// ─────────────────────────────── g ───────────────────────────────
console.log('── g the review\'s instruction is no error ──');
{
  const g = rule('.hdlv2-onecol .hdlv2-consult-hint-emphasis');
  ok(/color:\s*#004f59/i.test(g), 'g1 on the one-box page the review\'s instruction is dark teal, not error red');
  ok(/color:\s*#b91c1c/.test(rule('.hdlv2-consult-hint-emphasis')), 'g2 the two columns keep theirs');
}

// ─────────────────────────────── h ───────────────────────────────
console.log('── h typed words survive a failed upload ──');
{
  const proto = (name) => {
    const at = ac.indexOf('AudioComponent.prototype.' + name + ' = function');
    if (at < 0) return null;
    const open = ac.indexOf('{', at);
    let d = 0;
    for (let i = open; i < ac.length; i++) { if (ac[i] === '{') d++; else if (ac[i] === '}' && --d === 0) return new Function('return (' + ac.slice(ac.indexOf('function', at), i + 1) + ');')(); }
    return null;
  };
  const showError = proto('showError');
  const comp = (mode) => {
    const c = { simpleMode: mode === 'simple', iconsOnlyMode: mode === 'icons', _savedTextDuringAsync: 'Typed before recording.', rows: 0, ta: null, err: null, status: { textContent: '', className: '' },
      render() { c.ta = { value: '' }; c.err = { textContent: '', style: {} }; },
      refreshActionRow() { c.rows++; }, onError: null,
      el: { querySelector: (sel) => (sel === '[data-role="error"]' ? c.err : sel === '.hdlv2-ac-text' ? c.ta : sel === '.hdlv2-ac-icons-status' ? c.status : null) } };
    return c;
  };
  let c = comp('standard');
  showError.call(c, 'Upload failed.');
  ok(c.ta && c.ta.value === 'Typed before recording.' && c.err.textContent === 'Upload failed.' && c._savedTextDuringAsync === null, 'h1 the check-in (standard mode): the typed words are back in the field beside the failure line');
  ok(c.rows === 1, 'h2 ...and its submit row follows the words (refreshActionRow)');
  c = comp('simple');
  showError.call(c, 'Upload failed.');
  ok(c.ta && c.ta.value === 'Typed before recording.', 'h3 simple mode (Stage 2 "Your Why"): as before');
  c = comp('icons');
  showError.call(c, 'Upload failed.');
  ok(c.ta === null && c.status.textContent === 'Upload failed.' && c._savedTextDuringAsync === 'Typed before recording.', 'h4 icon mode (the consultation): the page\'s own box is not touched');
  c = comp('standard');
  c.err = { textContent: '', style: {} }; c.ta = { value: 'Typed now.' };
  showError.call(c, 'Too short.');
  ok(c.ta.value === 'Typed now.', 'h5 an error in the input view itself never overwrites what is typed there');
}

// ─────────────────────────────── i, r4, r10 ───────────────────────────────
console.log('── i, r4, r10 the transcript\'s view as drawn ──');
{
  const ctx = { esc, drawsFlags: () => true, CFG: { live_listen: 1, live_questions: 1, health_analysis: 1 } };
  vm.createContext(ctx);
  try { vm.runInContext([line('  var LIVEQ_TITLE = '), line('  var LIVEQ_EMPTY = '), line('  var liveAsked = '), line('  var liveShown = '), fn('notesBox'), fn('transcriptView'), fn('transcriptRead'), fn('liveList')].join('\n'), ctx); }
  catch (e) { console.log('    (setup: ' + e.message + ')'); }
  const run = (c) => { try { return vm.runInContext(c, ctx) || ''; } catch (e) { console.log('    (' + e.message + ')'); return ''; } };
  const tv = run('transcriptView({ raw_notes: "Words." })');
  ok(/<label for="hdlv2-consult-notes" class="hdlv2-sr-only">Consultation transcript<\/label>/.test(tv), 'i1 "Consultation transcript" is the field\'s name for screen readers, not drawn');
  ok(/<label for="hdlv2-oc-transcript" class="hdlv2-sr-only">Consultation transcript<\/label>/.test(run('transcriptRead({ raw_notes: "Words." })')), 'i2 ...the same after the report');
  const sr = rule('.hdlv2-sr-only');
  ok(/position:\s*absolute/.test(sr) && /clip:\s*rect\(0,\s*0,\s*0,\s*0\)/.test(sr) && /width:\s*1px/.test(sr), 'i3 the screen-reader class keeps it in the page, out of sight');
  ok(/<span class="hdlv2-oc-who">For you<\/span><span id="hdlv2-notes-status" class="hdlv2-save-status"><\/span><\/p>/.test(tv), 'r10a the save line sits beside the "For you" chip');
  ok((tv.match(/id="hdlv2-notes-status"/g) || []).length === 1 && !/Listening is on\./.test(tv), 'r10b one save line; no "Listening is on." line');
  ctx.CFG.live_listen = 0;
  const two = run('notesBox({})');
  ok(/<div id="hdlv2-notes-status" class="hdlv2-save-status"><\/div>/.test(two), 'r10c the two columns keep their save line under the box');
  ctx.CFG.live_listen = 1;
  ok(/<div id="hdlv2-liveq-body"[^>]*><h3 class="hdlv2-liveq-title">Questions to ask<\/h3><p class="hdlv2-oc-empty">No questions yet\. Press "Suggest questions" once the client has started talking\.<\/p><\/div>/.test(tv),
    'r4a before any set: "Questions to ask" and its empty line');
  const set = run('liveList({ questions: [{ question: "When do you wake?" }] })');
  ok(/^<h3 class="hdlv2-liveq-title">Questions to ask<\/h3><ol class="hdlv2-liveq-list">[\s\S]*<\/ol><p class="hdlv2-liveq-updated">Updated \d\d:\d\d<\/p>$/.test(set), 'r4b a set keeps the title; "Updated" sits under the list');
  ok(!/#hdlv2-listen\[aria-pressed="true"\]\s*\{\s*background:\s*#004F59/i.test(css), 'r10d "Listen" while on keeps the usual fill (no darker pressed fill)');
  ok(/background:\s*#10b981/.test(rule('.hdlv2-listen-meter span')), 'r10e the listening mark is green, as drawn');
  // row 10's spacing, measured on the test site against the mockup (state 1, 1440): title, switch, buttons, reason line, box
  ok(/padding:\s*0/.test(exact('.hdlv2-oc-part')) && /margin:\s*0 0 14px/.test(exact('.hdlv2-oc-switch')), 'r10f the part title carries no theme padding; the switch stands 14 px above the chips');
  ok(/margin-top:\s*14px/.test(exact('.hdlv2-listen-card .hdlv2-health-actions')) && /margin:\s*6px 0 0/.test(exact('.hdlv2-oc-why')), 'r10g the buttons stand 14 px under the reminder; the reason line 6 px under the buttons');
  ok(/display:\s*none/.test(rule('.hdlv2-listen-statusrow:has(')), 'r10h an empty status row takes no room');
  ok(/rows="8"/.test(tv) && /rows="10"/.test(two), 'r10i the transcript box is 8 lines tall as drawn; the two columns keep 10');
}

console.log(`\nPASS=${PASS} FAIL=${FAIL}`);
process.exit(FAIL ? 1 : 0);
