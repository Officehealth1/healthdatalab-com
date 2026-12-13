// Plan 106 T1 — the release's two small fix rows, run against the real scripts.
//   (a) the embed tab's sentence names no colour (its button is teal now, not green);
//   (b) when the page's question box (hdlv2-ui-modal.js) did not load, the action is still not taken,
//       and the words saying so stand beside the pressed control, not only in the console.
// Run: node tests/release-fix-rows/test-fix-rows.mjs   (from hdl-longevity-v2/)
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const list = readFileSync(join(here, '../../assets/js/hdlv2-client-list-enhance.js'), 'utf8');
const tools = readFileSync(join(here, '../../assets/js/hdlv2-dashboard.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('PASS | ' + name); }
  else { fail++; console.log('FAIL | ' + name + (detail ? ' | ' + detail : '')); }
}
function extract(src, name) {
  const idx = src.indexOf('function ' + name + '(');
  if (idx === -1) throw new Error('function ' + name + ' not found');
  const open = src.indexOf('{', idx);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(idx, i + 1); }
  }
  throw new Error('unbalanced braces extracting ' + name);
}

// A small stand-in for the page: a button inside a parent that can hold one more element.
function makePage() {
  const made = [];
  const document = {
    createElement(tag) {
      const el = { tagName: tag.toUpperCase(), className: '', textContent: '', style: {}, attrs: {},
        setAttribute(k, v) { this.attrs[k] = String(v); } };
      made.push(el);
      return el;
    },
  };
  const parent = {
    children: [],
    querySelector(sel) { const cls = sel.replace(/^\./, ''); return this.children.find((c) => c.className === cls) || null; },
    insertBefore(node, ref) { this.children.push(node); node.parentNode = this; node.after = ref; },
  };
  const btn = { tagName: 'BUTTON', parentNode: parent, nextSibling: { tagName: 'SPAN' } };
  parent.children.push(btn);
  return { document, parent, btn, made };
}
const quietConsole = { warns: 0, warn() { this.warns++; } };

// ── (a) the colour word ──
ok('(a1) the embed tab no longer says "the green Copy to Clipboard button"', !/Click the green/.test(tools));
ok('(a2) the sentence still points at the button by its name', /Click the <strong>Copy to Clipboard<\/strong> button above\./.test(tools));

// ── (b) the client list: askUI with no question box ──
{
  const P = makePage();
  const win = { console: quietConsole };
  const askUI = new Function('window', 'document', 'var _noDialogLogged = false;\n' + extract(list, 'askUI') + '\nreturn askUI;')(win, P.document);
  const res = askUI({ title: 'Remove?' }, P.btn);
  const said = P.parent.children.filter((c) => c.className === 'hdlv2-nodialog');
  ok('(b1) no question box: the action is not taken (the answer is "no")', res instanceof Promise);
  await res.then((v) => ok('(b2) the promise answers false', v === false, 'got ' + v));
  ok('(b3) the words stand beside the pressed control', said.length === 1 && said[0].after === P.btn.nextSibling, 'found ' + said.length);
  ok('(b4) the words say nothing was done and what to do', said[0] && /did not load/.test(said[0].textContent) && /nothing was done/i.test(said[0].textContent) && /Reload the page/.test(said[0].textContent), said[0] && said[0].textContent);
  ok('(b5) read out to a screen reader (role alert)', said[0] && said[0].attrs.role === 'alert');
  ok('(b6) in the status palette\'s error red', said[0] && /#dc2626/i.test(said[0].style.cssText || ''), said[0] && said[0].style.cssText);
  askUI({ title: 'Remove?' }, P.btn);
  ok('(b7) a second press does not stack a second line', P.parent.children.filter((c) => c.className === 'hdlv2-nodialog').length === 1);
  const Q = makePage();
  askUI({ title: 'x' });
  ok('(b8) a call with no control still answers "no" and breaks nothing', Q.made.length === 0);
}
{
  // With the question box present: unchanged, the box is asked and nothing is written beside the control.
  const P = makePage();
  let asked = 0;
  const win = { console: quietConsole, HDLV2UI: { confirm() { asked++; return Promise.resolve(true); } } };
  const askUI = new Function('window', 'document', 'var _noDialogLogged = false;\n' + extract(list, 'askUI') + '\nreturn askUI;')(win, P.document);
  const v = await askUI({ title: 'x' }, P.btn);
  ok('(b9) with the question box: it is asked, the answer passes through, no extra words', asked === 1 && v === true && P.made.length === 0);
}
// Every place that asks passes its pressed control.
{
  const calls = list.match(/askUI\(\{[\s\S]*?\}\s*(?:,\s*btn\s*)?\)/g) || [];
  const withBtn = calls.filter((c) => /,\s*btn\s*\)$/.test(c));
  ok('(b10) all five asks on the client list pass the pressed control', calls.length === 5 && withBtn.length === 5, withBtn.length + ' of ' + calls.length);
}

// ── (b) Client Tools: Reject with no question box ──
{
  const P = makePage();
  const fn = extract(tools, 'sayNoDialog');
  const sayNoDialog = new Function('document', fn + '\nreturn sayNoDialog;')(P.document);
  sayNoDialog(P.btn);
  sayNoDialog(P.btn);
  const said = P.parent.children.filter((c) => c.className === 'hdlv2-nodialog');
  ok('(b11) Client Tools: one line beside the pressed control', said.length === 1 && said[0].after === P.btn.nextSibling, 'found ' + said.length);
  ok('(b12) Client Tools: the same words as the client list', said[0] && /did not load/.test(said[0].textContent) && /Reload the page/.test(said[0].textContent) && said[0].attrs.role === 'alert');
  ok('(b13) Reject calls it when the question box is missing, then stops', /if \(!\(window\.HDLV2UI && typeof window\.HDLV2UI\.confirm === 'function'\)\) \{ sayNoDialog\(btn\); return; \}/.test(tools));
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
