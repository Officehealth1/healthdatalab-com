// Plan 81: the record's red-flag panel (redflagBannerHtml in hdlv2-client-list-enhance.js).
// Runs the real functions taken out of the file; the switch-off output is compared with the
// same function as it was at d92ddb8 (LIVE's file). The click flow is walked in a browser.
//   node tests/red-flags-managed/test-panel.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const FILE = path.join(here, '../../assets/js/hdlv2-client-list-enhance.js');
const BASE = 'd92ddb8';
let pass = 0, fail = 0;
const check = (label, ok) => { ok ? pass++ : fail++; console.log((ok ? '  PASS  ' : '  FAIL  ') + label); };

// A browser's text-node serialisation, as esc() relies on.
globalThis.document = { createElement: () => { let t = ''; return { set textContent(v) { t = v; }, get innerHTML() { return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/ /g, '&nbsp;'); } }; } };

function take(src, name) {
  const at = src.indexOf('function ' + name + '(');
  if (at < 0) return '';
  let i = src.indexOf('{', at), depth = 0;
  for (; i < src.length; i++) { if (src[i] === '{') depth++; else if (src[i] === '}' && --depth === 0) break; }
  return src.slice(at, i + 1);
}
function load(src, names) {
  const body = names.map((n) => take(src, n)).join('\n');
  return new Function(body + '\nreturn { ' + names.filter((n) => take(src, n)).join(', ') + ' };')();
}
const now = fs.readFileSync(FILE, 'utf8');
const old = execFileSync('git', ['-C', here, 'show', BASE + ':hdl-longevity-v2/assets/js/hdlv2-client-list-enhance.js'], { encoding: 'utf8' });
const NAMES = ['esc', 'attrEsc', 'handledDate', 'redflagBannerHtml'];
const N = load(now, NAMES), O = load(old, NAMES);

const flag = (sig, over = {}) => Object.assign({ signature: sig, category: 'HARD', urgency: 'TODAY', practitioner_note: 'Note ' + sig, concern: 'c' }, over);
const done = (sig, note = 'Phoned her', at = '2026-12-11 09:30:00') => flag(sig, { handled_at: at, handled_by: 122, handled_by_name: 'Prac Owner', handled_note: note });
const rec = (flags, on) => ({ flags, flags_scan_status: 'ok', flags_handled_on: on });

const open = [flag('aaaaaaaaaaaaaaaa'), flag('bbbbbbbbbbbbbbbb', { category: 'AMBER', urgency: 'WITHIN_WEEKS' })];
check('P0 redflagBannerHtml is in the file', typeof N.redflagBannerHtml === 'function');

check('P1 switch off, open flags: the panel is exactly as at ' + BASE, N.redflagBannerHtml(rec(open, false)) === O.redflagBannerHtml(rec(open, false)));
const marked = [done('aaaaaaaaaaaaaaaa'), done('bbbbbbbbbbbbbbbb')];
check('P2 switch off, flags marked earlier: still exactly as at ' + BASE, N.redflagBannerHtml(rec(marked, false)) === O.redflagBannerHtml(rec(marked, false)));
const failed = { flags: [], flags_scan_status: 'failed', flags_handled_on: true };
check('P3 the failed-scan notice is unchanged', N.redflagBannerHtml(failed) === O.redflagBannerHtml(failed));
check('P4 no flags: nothing', N.redflagBannerHtml(rec([], true)) === '');

const on = N.redflagBannerHtml(rec(open, true));
check('P5 switch on, open: one "Mark as handled" button, a real <button type="button">', (on.match(/<button type="button"[^>]*data-flag-mark[^>]*>Mark as handled<\/button>/g) || []).length === 1);
check('P6 the button carries the signatures on screen', /data-sigs="aaaaaaaaaaaaaaaa,bbbbbbbbbbbbbbbb"/.test(on));
check('P7 open: not greyed', !/data-kind="handled"/.test(on));
check('P8 a status line for the result, announced politely', /role="status"/.test(on) && /aria-live="polite"/.test(on));

const all = N.redflagBannerHtml(rec(marked, true));
check('P9 all handled: greyed, no button', /data-kind="handled"/.test(all) && !/data-flag-mark/.test(all));
check('P10 the line reads "Handled by <name> on <date>: <note>"', /Handled by Prac Owner on [^:<]*2026: Phoned her/.test(all));

const mixed = N.redflagBannerHtml(rec([done('aaaaaaaaaaaaaaaa'), flag('cccccccccccccccc')], true));
check('P11 one handled, one new: the button lists only the open one', /data-sigs="cccccccccccccccc"/.test(mixed) && !/data-kind="handled"/.test(mixed));
check('P12 the handled item is greyed on its own', /hdlv2-redflag-item is-handled/.test(mixed));

const evil = N.redflagBannerHtml(rec([done('aaaaaaaaaaaaaaaa', '<img src=x onerror=alert(1)>')].map((f) => Object.assign(f, { handled_by_name: '<b>X</b>' })), true));
check('P13 the note and the name are escaped', evil.includes('&lt;img src=x') && !evil.includes('<img') && evil.includes('&lt;b&gt;X') && !evil.includes('<b>X'));
const latest = N.redflagBannerHtml(rec([done('aaaaaaaaaaaaaaaa', 'first', '2026-12-10 08:00:00'), done('bbbbbbbbbbbbbbbb', 'second', '2026-12-11 08:00:00')], true));
check('P14 the line shows the latest mark', latest.includes(': second') && !latest.includes(': first'));
check('P15 no coloured rail in the handled style', !/data-kind="handled"\][^']*border-left:\s*[2-9]px/.test(now));

console.log(`\nPASS=${pass} FAIL=${fail}`);
process.exit(fail ? 1 : 0);
