#!/usr/bin/env node
/**
 * Plan 135 (K1) — every answer of the nine questions is a button to a keyboard and a screen reader: role, tab stop,
 * chosen state, Enter or Space chooses (Tab only moves), the step's heading takes focus after a step changes,
 * the picture adds no second name. The REAL widget source is cut and run in vm.
 * Run: node tests/nine-questions-keyboard/test-keyboard.mjs   Exit: 0 all pass, 1 any fail
 */
import fs from 'node:fs';
import vm from 'node:vm';

let PASS = 0, FAIL = 0;
const ok = (c, l) => { c ? PASS++ : FAIL++; console.log((c ? '  PASS  ' : '  FAIL  ') + l); };
const js = fs.readFileSync(new URL('../../widget/hdl-lead-magnet.js', import.meta.url), 'utf8');
const cut = (head, end) => { const at = js.indexOf(head); return at < 0 ? '' : js.slice(at, js.indexOf(end, at) + end.length); };

const arm = cut("    var CHOICE = ", "\n    function goTo(").replace(/\n    function goTo\($/, "");
ok(Boolean(arm), 'K0 the choice wiring is in the widget');

class Box {
  constructor(cls) { this.cls = new Set(cls); this.attrs = {}; this.clicks = 0; this.classList = { contains: (c) => this.cls.has(c), add: (c) => this.cls.add(c) }; }
  setAttribute(k, v) { this.attrs[k] = v; }
  matches(sel) { return sel.split(',').some((s) => this.cls.has(s.replace(/^\./, ''))); }
  click() { this.clicks++; }
  focus(o) { this.focused = o || true; }
}
// the listeners are registered by the cut source; run it once to collect them
function load() {
  const handlers = {}; const heading = new Box(['hdlw-q-title']);
  const boxes = [new Box(['hdlw-opt']), new Box(['hdlw-opt', 'hdlw-selected']), new Box(['hdlw-sex-opt']), new Box(['hdlw-sil']), new Box(['hdlw-fat'])];
  const contentEl = { querySelectorAll: (q) => (q === '.hdlw-opt-num' ? [] : boxes), querySelector: () => heading, addEventListener: (t, f) => { handlers[t] = f; } };
  const ctx = { contentEl, document: { getElementById: () => ({}) }, MutationObserver: class { constructor(cb) { ctx.redrawn = cb; } observe() {} } };
  vm.runInNewContext(arm + '\nthis.armChoices = armChoices;', ctx);
  return { boxes, heading, handlers, arm: ctx.armChoices, redrawn: ctx.redrawn };
}
const w = load();
w.arm(false);
ok(w.boxes.every((b) => b.attrs.role === 'button' && b.attrs.tabindex === '0'), 'K1 every box has role button and a tab stop');
ok(w.boxes[0].attrs['aria-pressed'] === 'false' && w.boxes[1].attrs['aria-pressed'] === 'true', 'K2 the chosen state follows .hdlw-selected');
ok(!w.heading.focused, 'K3 no focus move when focus was not inside the widget');
w.arm(true);
ok(w.heading.attrs.tabindex === '-1' && w.heading.focused && w.heading.focused.preventScroll === true, 'K4 after a step change the heading takes focus without scrolling');
const press = (key, el) => { let stopped = false; w.handlers.keydown({ key, target: el, preventDefault: () => { stopped = true; } }); return stopped; };
ok(press('Enter', w.boxes[0]) && w.boxes[0].clicks === 1, 'K5 Enter on a box chooses it (a click)');
ok(press(' ', w.boxes[2]) && w.boxes[2].clicks === 1, 'K6 Space on a box chooses it, the page does not scroll');
ok(!press('Tab', w.boxes[3]) && !press('ArrowRight', w.boxes[3]) && w.boxes[3].clicks === 0, 'K7 Tab and the arrows only move, they choose nothing');
ok(!press('Enter', w.heading) && w.heading.clicks === 0, 'K8 Enter on anything that is not a box is left alone');
w.boxes[0].cls.add('hdlw-selected');
w.handlers.click();
ok(w.boxes[0].attrs['aria-pressed'] === 'true', 'K9 a click updates the chosen state');

ok(/alt=""/.test(cut('  function silOpt(', '\n  }\n')) && /alt=""/.test(cut('  function fatOpt(', '\n  }\n')), 'K10 silhouette and fat pictures carry no second name (the label says it)');
ok(/nums\[n\]\.setAttribute\('aria-hidden', 'true'\)/.test(js), 'K11 the 01..05 numeral is not read out (set on the page, the pinned card markup is untouched)');
ok(/\.hdlw-sex-opt:focus-visible,\.hdlw-sil:focus-visible,\.hdlw-fat:focus-visible,\.hdlw-opt:focus-visible\{outline:2px solid var\(--hdl-accent/.test(js) && /id = 'hdlw-choice-styles'/.test(js), 'K12 the focus ring uses the accent colour, in its own style tag');
{
  const v = load();
  const was = new Box(['hdlw-opt']); was.isConnected = false;
  v.handlers.focusin({ target: was });
  v.redrawn();
  ok(v.heading.focused && v.heading.focused.preventScroll === true, 'K13 a step redrawn while a box had focus: the heading takes it, no scroll');
  const v2 = load(); const kept = new Box(['hdlw-opt']); kept.isConnected = true;
  v2.handlers.focusin({ target: kept }); v2.redrawn();
  ok(!v2.heading.focused, 'K14 a redraw that left the focused box in place does not move focus');
  const v3 = load(); v3.redrawn();
  ok(!v3.heading.focused && v3.boxes.every((b) => b.attrs.role === 'button'), 'K15 first draw: boxes armed, focus untouched (no theft on page load)');
}
ok(/typeof MutationObserver === 'function'/.test(js) && !/armChoices\(hadFocus\)/.test(js), 'K16 goTo itself is untouched (the pinned step functions run as before)');
console.log(`\nPASS=${PASS} FAIL=${FAIL}`);
process.exit(FAIL === 0 ? 0 : 1);
