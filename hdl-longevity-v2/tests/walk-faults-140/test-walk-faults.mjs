#!/usr/bin/env node
/**
 * Plan 140 (B1-B3): client-page faults. The real sources are cut and run in vm.
 * Run: node tests/walk-faults-140/test-walk-faults.mjs   Exit: 0 all pass, 1 any fail
 */
import fs from 'node:fs';
import vm from 'node:vm';
let PASS = 0, FAIL = 0;
const ok = (c, l) => { c ? PASS++ : FAIL++; console.log((c ? '  PASS  ' : '  FAIL  ') + l); };
const rd = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

// B1: the invite block of the widget
const w = rd('widget/hdl-lead-magnet.js');
const a = w.indexOf('    if (invite) {\n      cfg.pracId');
const blk = w.slice(a, w.indexOf("inviteEmail = invite.client_email || '';", a) + 45) + '\n}';
const run = (invite) => { const cfg = { ctaLink: 'https://host.example/book', ctaText: 'Book', showBookOnPublic: false }; vm.runInNewContext('var inviteToken,inviteName,inviteEmail;' + blk, { cfg, invite }); return cfg; };
ok(blk.length > 100, 'B1.0 invite block found');
ok(run({ practitioner_id: 1, _token: 't' }).ctaLink === '#', 'B1.1 invite with no link: the host page link is not used (button hidden)');
ok(run({ practitioner_id: 1, _token: 't', cta_link: 'https://own.example/b' }).ctaLink === 'https://own.example/b', 'B1.2 invite with a link: that link');
ok(/if \(publicCfg\.cta_link\)\s+cfg\.ctaLink\s+= publicCfg\.cta_link;/.test(w), 'B1.3 public road unchanged');

// B2: renderError + the incomplete branch
const d = rd('assets/js/hdlv2-draft-report.js');
const re = d.slice(d.indexOf('  function renderError('), d.indexOf('  function renderReport('));
const ROOT = { innerHTML: '' };
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ctx = { ROOT, progressCtl: null, escape: esc };
vm.runInNewContext(re + ';this.renderError=renderError', ctx);
ctx.renderError('Report not found', 'x');
ok(!/<a /.test(ROOT.innerHTML), 'B2.1 other errors: no button');
const tk = 'a'.repeat(64);
ctx.renderError('One more step to go', 'y', { href: '/assessment/?token=' + tk, label: 'Continue my form' });
ok(ROOT.innerHTML.split('<a ').length === 2 && ROOT.innerHTML.includes('href="/assessment/?token=' + tk + '"') && ROOT.innerHTML.includes('>Continue my form</a>'), 'B2.2 one button to the page\'s own form');
ok(/status === 'incomplete'[\s\S]{0,300}Continue my form/.test(d) && /encodeURIComponent\(token\)/.test(d), 'B2.3 incomplete answer passes the page token');
ctx.renderError('T', 'b', { href: '"><x', label: '<b>' });
ok(!ROOT.innerHTML.includes('<x') && !ROOT.innerHTML.includes('<b>'), 'B2.4 escaped');

// B3: check-in init
const c = rd('assets/js/hdlv2-checkin.js');
const ini = c.slice(c.indexOf('  function init() {'), c.indexOf('  function renderInput('));
async function load(resp) {
  const root = { innerHTML: '' }; const calls = [];
  const sb = { root, token: 't', CFG: { api_base: '/x', nonce: 'n' }, HDLV2Loading: { skeleton: () => 'SKEL' }, encodeURIComponent,
    fetch: () => Promise.resolve(resp), renderDone: () => calls.push('done'), renderReview: () => calls.push('review'), renderInput: () => calls.push('input'), weekData: null };
  vm.runInNewContext(ini + ';init()', sb); await new Promise((r) => setTimeout(r, 10)); return { root, calls };
}
const bad = (s) => ({ ok: false, status: s, json: async () => ({ code: 'x' }) });
for (const s of [401, 404, 410]) {
  const r = await load(bad(s));
  ok(r.calls.length === 0 && r.root.innerHTML.includes('We could not find this check-in. Please use the link in your most recent e-mail.'), 'B3 ' + s + ': sentence, no form');
}
for (const s of [429, 500, 503]) {
  const r = await load(bad(s));
  ok(r.calls.length === 0 && r.root.innerHTML.includes('Connection error. Please try again.') && !r.root.innerHTML.includes('could not find'), 'B3 ' + s + ': connection-error sentence, no form');
}
const g = await load({ ok: true, status: 200, json: async () => ({ week_number: 2 }) });
ok(g.calls.join() === 'input', 'B3 good answer draws the form as before');
const net = await load({ ok: true, json: () => Promise.reject(new Error('x')) });
ok(net.root.innerHTML.includes('Connection error'), 'B3 network fault: as before');

console.log(`\n${PASS} passed, ${FAIL} failed`);
process.exit(FAIL ? 1 : 0);
