#!/usr/bin/env node
/**
 * Plan 58 (R2) — the widget's page for a dead link. A Healthspan Timeline link
 * (verify-invite answers link: true) tells the relative to ask the person who
 * sent it, in paid mode and open mode alike: no buy button, no "buy", no
 * "practitioner", no "assessment", and no wait for the public settings. Every
 * other dead link (a paid ticket, a practitioner's invite, an unknown value)
 * reads word for word as before. Runs the REAL showInviteError() and
 * inviteFailed() against a fake element.
 *
 * Run:  node tests/healthspan-timeline-links/test-dead-link-page.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
let PASS = 0, FAIL = 0;
function ok(c, l) { (c ? PASS++ : FAIL++); console.log((c ? 'PASS  ' : 'FAIL  ') + l); }
const src = fs.readFileSync(path.join(__dirname, '..', '..', 'widget', 'hdl-lead-magnet.js'), 'utf8');
function fn(name) {
  const one = src.match(new RegExp('\\n(  function ' + name + '\\([^)]*\\) \\{[^\\n]*\\})\\n'));
  if (one) return one[1];
  const m = src.match(new RegExp('  function ' + name + '\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}'));
  return m ? m[0] : '';
}
function el(attrs) {
  return { innerHTML: '', style: { setProperty() {} }, getAttribute: (k) => (k in attrs ? attrs[k] : null) };
}
const ctx = { B: { teal: '#3d8da0' }, pulls: 0, publicCfg: null };
const DOC = 'var document = { createElement: function () { var t = ""; return {'
  + ' set textContent(s) { t = s; },'
  + ' get innerHTML() { return t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); } }; } };\n';
const code = DOC + 'function loadFonts() {} function injectEditorialStyles() {}\n'
  + 'function pullPublicConfig(el, cb) { pulls++; cb(publicCfg); }\n'
  + fn('escHtml') + '\n' + fn('safeBuyUrl') + '\n' + fn('buyLink') + '\n' + fn('showInviteError') + '\n' + fn('inviteFailed')
  + '\nthis.showInviteError = showInviteError; this.inviteFailed = inviteFailed;';
try { vm.runInNewContext(code, ctx); } catch (e) { console.log('eval failed: ' + e.message); }

const BUY = 'https://altituding.example.test/buy';
const LINK = {
  expired:   ['This link has run out', 'A link like this works for a few days, and this one is past its date. Ask the person who sent it to you for a new one.'],
  invalid:   ['This link is no longer in use', 'Ask the person who sent it to you for a new one.'],
  completed: ['This link has already been used', 'A link like this opens the check once. If you want to do it again, ask the person who sent it to you for a new one.'],
};
const OPEN = {
  expired:   ['This link has expired', 'Please contact your practitioner for a new assessment link.'],
  completed: ['Assessment already completed', 'This assessment link has already been used.'],
  invalid:   ['Invalid link', 'This assessment link is not valid.'],
};
const PAID = {
  expired:   ['This link has run out', 'A personal link works for a limited time and this one is past its date. To take the report, buy a new one.'],
  completed: ['This link has already been used', 'A personal link opens the report once, and this one has been used. To take it again, buy a new one.'],
  invalid:   ['This link is not valid', 'Check that you opened the whole link from your email. If it still does not work, you can buy the report here.'],
};
function reads(html, eyebrow, words) {
  return html.indexOf('<p class="hdlw-error-eyebrow">' + eyebrow + '</p>') !== -1
    && html.indexOf('<h3 class="hdlw-error-title">' + words[0] + '</h3>') !== -1
    && html.indexOf('<p class="hdlw-error-msg">' + words[1] + '</p>') !== -1;
}
const MODES = {
  'paid page (data-access)': () => { ctx.publicCfg = null; return el({ 'data-access': 'paid', 'data-buy-url': BUY }); },
  'paid by the public settings': () => { ctx.publicCfg = { access_mode: 'paid', buy_url: BUY }; return el({ 'data-buy-url': BUY }); },
  'open mode': () => { ctx.publicCfg = { access_mode: 'open' }; return el({}); },
};

if (typeof ctx.inviteFailed === 'function' && typeof ctx.showInviteError === 'function') {
  console.log('── D1. a Timeline link ──');
  for (const mode of Object.keys(MODES)) {
    for (const reason of Object.keys(LINK)) {
      const e = MODES[mode]();
      ctx.pulls = 0;
      ctx.inviteFailed(e, reason, true);
      const h = e.innerHTML;
      ok(reads(h, 'Personal link', LINK[reason]), `D1.1 ${mode}, ${reason}: "${LINK[reason][0]}" and its sentence, eyebrow "Personal link"`);
      ok(h.indexOf('hdlw-buy') === -1 && h.indexOf('<a ') === -1 && h.indexOf('<button') === -1, `D1.2 ${mode}, ${reason}: no buy button, no link, no button`);
      ok(!/buy|practitioner|assessment/i.test(h), `D1.3 ${mode}, ${reason}: none of "buy", "practitioner", "assessment"`);
      ok(ctx.pulls === 0, `D1.4 ${mode}, ${reason}: shown at once, the public settings are not asked`);
    }
  }
  let e = el({ 'data-access': 'paid', 'data-buy-url': BUY });
  ctx.showInviteError(e, 'expired', true, { access_mode: 'paid', buy_url: BUY }, true);
  ok(reads(e.innerHTML, 'Personal link', LINK.expired) && e.innerHTML.indexOf('hdlw-buy') === -1, 'D1.5 showInviteError itself adds no buy button for a link, even when told the page is paid');
  e = el({});
  ctx.inviteFailed(e, '<img src=x onerror=alert(1)>', true);
  ok(reads(e.innerHTML, 'Personal link', LINK.invalid) && e.innerHTML.indexOf('<img') === -1, 'D1.6 an unknown reason reads as "no longer in use"; nothing from the answer is written into the page');

  console.log('── D2. every other dead link reads as today ──');
  for (const reason of Object.keys(OPEN)) {
    e = MODES['open mode']();
    ctx.pulls = 0;
    ctx.inviteFailed(e, reason);
    ok(reads(e.innerHTML, 'Assessment link', OPEN[reason]) && e.innerHTML.indexOf('hdlw-buy') === -1, `D2.1 open mode, ${reason}: today's words, no buy button`);
    ok(ctx.pulls === 1, `D2.2 open mode, ${reason}: an old embed still asks the public settings`);
    e = MODES['open mode']();
    ctx.inviteFailed(e, reason, false);
    ok(reads(e.innerHTML, 'Assessment link', OPEN[reason]), `D2.3 open mode, ${reason}, link false: today's words`);
  }
  for (const mode of ['paid page (data-access)', 'paid by the public settings']) {
    for (const reason of Object.keys(PAID)) {
      e = MODES[mode]();
      ctx.inviteFailed(e, reason);
      ok(reads(e.innerHTML, 'Assessment link', PAID[reason]), `D2.4 ${mode}, ${reason}: today's words`);
      ok(e.innerHTML.indexOf('<a class="hdlw-buy" href="' + BUY + '">Buy the report</a>') !== -1, `D2.5 ${mode}, ${reason}: today's buy button`);
    }
  }
} else {
  ok(false, 'showInviteError() and inviteFailed() found');
}

console.log('── D3. the caller ──');
ok(/inviteFailed\(el, data\.reason \|\| 'invalid', data\.link === true\)/.test(src), 'D3.1 the verify answer\'s caller passes data.link === true (a string "true" is not a link)');
ok(/if \(!verifyUrl\) \{ inviteFailed\(el, 'invalid'\); return; \}/.test(src), 'D3.2 no verify address: today\'s page (no answer, no link)');
console.log('\nPASS=' + PASS + ' FAIL=' + FAIL);
process.exit(FAIL ? 1 : 0);
