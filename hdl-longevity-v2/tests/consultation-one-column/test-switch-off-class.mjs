#!/usr/bin/env node
/**
 * Plan 101 T1: with hdlv2_ff_live_listen off, the two-column page is the one LIVE draws today, to the class. The action
 * wrap gets `is-review` only on the one-box page (plan 17's line); the two columns never get it. The REAL
 * bindActionButton is cut from assets/js/hdlv2-consultation.js and run in vm against one fake element ($0, no browser;
 * the full markup, style and picture comparison is the build's `off-92.mjs`).
 * Run: node tests/consultation-one-column/test-switch-off-class.mjs   Exit: 0 all pass, 1 any fail
 */
import fs from 'node:fs';
import vm from 'node:vm';

let PASS = 0, FAIL = 0;
const ok = (c, l) => { c ? PASS++ : FAIL++; console.log((c ? '  PASS  ' : '  FAIL  ') + l); };
const js = fs.readFileSync(new URL('../../assets/js/hdlv2-consultation.js', import.meta.url), 'utf8');
const at = js.indexOf('  function bindActionButton(');
const src = at < 0 ? '' : js.slice(at, js.indexOf('\n  }\n', at) + 4);
ok(src.length > 0, 'S0 bindActionButton is found in the script');

function run(liveListen, stage) {
  const classes = new Set();
  const wrap = { classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) } };
  const ctx = vm.createContext({
    CFG: { live_listen: liveListen }, state: { actionStage: stage },
    document: { getElementById: (id) => (id === 'hdlv2-action-wrap' ? wrap : null) },
    paintBox() {}, bindAddRecButton() {}, bindReorganiseButton() {}, bindAutoSaveListeners() {}, setSaveStatus() {},
  });
  vm.runInContext(src + '\nbindActionButton();', ctx);
  return classes.has('is-review');
}

ok(run(false, 'review') === false, 'S1 switch off, review: the two columns\' action wrap has no `is-review` (LIVE has none)');
ok(run(false, 'edit') === false, 'S2 switch off, edit: no `is-review`');
ok(run(true, 'review') === true, 'S3 switch on, review: the one-box page still gets `is-review`');
ok(run(true, 'edit') === false, 'S4 switch on, edit: no `is-review`');

console.log(`\nPASS=${PASS} FAIL=${FAIL}`);
process.exit(FAIL ? 1 : 0);
