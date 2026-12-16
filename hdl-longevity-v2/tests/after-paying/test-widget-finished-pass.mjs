#!/usr/bin/env node
/**
 * v0.49.41 (plan 127) — hdlw:finished carries the lead reply's buy_pass (only when well shaped) on the widget's own
 * element, and data-lock-email makes the prefilled address read-only. The REAL widget source is cut and run in vm.
 * Run: node tests/after-paying/test-widget-finished-pass.mjs   Exit: 0 all pass, 1 any fail
 */
import fs from 'node:fs';
import vm from 'node:vm';

let PASS = 0, FAIL = 0;
const ok = (c, l) => { c ? PASS++ : FAIL++; console.log((c ? '  PASS  ' : '  FAIL  ') + l); };
const js = fs.readFileSync(new URL('../../widget/hdl-lead-magnet.js', import.meta.url), 'utf8');
const cut = (head, end) => { const at = js.indexOf(head); return at < 0 ? '' : js.slice(at, js.indexOf(end, at) + end.length); };
const tellSrc = cut('    function tell(type, pass) {', '\n    }\n');
const finSrc = cut('    function finished(data) {', '\n    }\n');
ok(Boolean(tellSrc && finSrc), 'W0 tell(type, pass) and finished(data) are in the widget');
const PASS_OK = 'b1763430000.' + 'a'.repeat(64);
function run(arg) {
  const events = [];
  class CE { constructor(type, init) { this.type = type; this.detail = init.detail; this.bubbles = init.bubbles; } }
  const ctx = { out: null, events, CustomEvent: CE, cfg: { apiUrl: 'https://x.test/wp-json/a' }, answers: { _email: 'a@b.test' }, el: { dispatchEvent(e) { events.push(e); } }, kept: { drop() {} } };
  vm.runInNewContext(tellSrc + '\n' + finSrc + '\nfinished(' + JSON.stringify(arg) + ');', ctx);
  return events;
}
let e = run({ buy_pass: PASS_OK });
ok(e.length === 1 && e[0].type === 'hdlw:finished' && e[0].bubbles === false, 'W1 one event, named hdlw:finished, does not bubble');
ok(e[0].detail.email === 'a@b.test' && e[0].detail.buy_pass === PASS_OK, 'W2 the detail holds the e-mail and the pass');
for (const [label, bad] of [['an inbox pass', '1763430000.' + 'a'.repeat(64)], ['markup', 'b1.<x>'], ['upper hex', 'b1763430000.' + 'A'.repeat(64)], ['a number', 5], ['none', undefined]]) {
  e = run({ buy_pass: bad });
  ok(!('buy_pass' in e[0].detail) && e[0].detail.email === 'a@b.test', 'W3 ' + label + ': no buy_pass in the detail');
}
e = run(null);
ok(e.length === 1 && !('buy_pass' in e[0].detail), 'W4 a held save (no reply): the event, no pass');
ok(/saved\(data\) \{\s*finished\(data\);/.test(js), 'W5 saved(data) hands the reply to finished');
ok(/lockEmail: el\.getAttribute\('data-lock-email'\) === '1'/.test(js) && /if \(cfg\.lockEmail\) \{ emailBox\.readOnly = true;/.test(js), 'W6 data-lock-email="1" makes the prefilled address read-only');
ok(js.split('\n').filter((l) => /buy_?pass/i.test(l) && /localStorage|sessionStorage|cookie/.test(l)).length === 0, 'W7 the pass is never stored by the widget');
console.log(`\nPASS=${PASS} FAIL=${FAIL}`);
process.exit(FAIL === 0 ? 0 : 1);
