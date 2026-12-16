// Plan 87: the practitioner's client list and record wear DESIGN.md's theme (hdlv2-client-list-enhance.js,
// "Client Tools" in hdlv2-dashboard.js, the server's status colours, the Clients page's fonts).
// Reads the files as text, like tests/dashboard-products/scenario-fixes.php; the iris add-on block is skipped by name.
//   node tests/practitioner-theme/test-theme.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const ENH = read('assets/js/hdlv2-client-list-enhance.js');
const DASH = read('assets/js/hdlv2-dashboard.js');
const STATUS = read('includes/sprint-4/class-hdlv2-client-status.php');
const PDASH = read('includes/sprint-4/class-hdlv2-practitioner-dashboard.php');
const WCFG = read('includes/sprint-1/class-hdlv2-widget-config.php');
let pass = 0, fail = 0;
const check = (label, ok, extra) => { ok ? pass++ : fail++; console.log((ok ? '  PASS  ' : '  FAIL  ') + label + (ok || !extra ? '' : '\n        ' + extra)); };

function take(src, name) {
  const at = src.indexOf('function ' + name + '(');
  if (at < 0) return '';
  let i = src.indexOf('{', at), depth = 0;
  for (; i < src.length; i++) { if (src[i] === '{') depth++; else if (src[i] === '}' && --depth === 0) break; }
  return src.slice(at, i + 1);
}
// Comment lines carry history ("was #ef4444"), not styles.
const code = (src) => src.split('\n').filter((l) => !/^\s*(\/\/|\/\*|\*)/.test(l)).join('\n');
const IRIS = take(ENH, 'ensureIrisStyles');
const ENH_NO_IRIS = code(ENH.replace(IRIS, ''));
const STYLES = code(take(ENH, 'injectStyles') + '\n' + take(ENH, 'ensureBannerStyles'));

// DESIGN.md "Colors": brand, status triples, white, black. One list.
const PALETTE = ['#3d8da0', '#004f59', '#2c3e50', '#888', '#888888', '#e4e6ea', '#f8f9fb', '#fafbfc',
  '#10b981', '#ecfdf5', '#a7f3d0', '#d97706', '#fffbeb', '#fde68a', '#dc2626', '#fef2f2', '#fecaca',
  '#3b82f6', '#eff6ff', '#bfdbfe', '#fff', '#ffffff', '#000', '#000000'];
const rgbOf = (h) => { h = h.slice(1); if (h.length === 3) h = h.split('').map((c) => c + c).join(''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).join(','); };
const PALETTE_RGB = new Set(PALETTE.map(rgbOf));
function offPalette(src) {
  const out = [];
  for (const m of src.matchAll(/(?<!&)#[0-9a-fA-F]{3,8}\b/g)) if (!PALETTE.includes(m[0].toLowerCase())) out.push(m[0]);
  for (const m of src.matchAll(/rgba?\(\s*([^)]*)\)/g)) {
    const p = m[1].split(',').map((x) => x.trim());
    if (p.length >= 3 && p.slice(0, 3).every((x) => /^\d+$/.test(x))) { if (!PALETTE_RGB.has(p.slice(0, 3).join(','))) out.push(m[0]); }
    else out.push(m[0]); // worked out in code: the status colour is chosen by state, not by arithmetic
  }
  return out;
}

console.log('(a) every colour is the design file\'s');
const offE = offPalette(ENH_NO_IRIS);
check('a1 the client list script (iris block aside): no colour off the palette', offE.length === 0, offE.length + ' off: ' + [...new Set(offE)].slice(0, 20).join(' '));
const colors = (STATUS.match(/const COLORS = array\(([\s\S]*?)\);/) || [])[1] || '';
const offS = offPalette(colors);
check('a2 the server\'s status colours are on the palette', colors !== '' && offS.length === 0, offS.join(' '));
check('a3 the status pill takes the status triple by state (no share of the colour worked out)', !/rgba\(' \+ r/.test(ENH) && /STATUS_TRIPLE/.test(ENH));

console.log('(b) no coloured side bars');
const bars = [...STYLES.matchAll(/[^{}']*\{[^}]*(border-left\s*:\s*[2-9]px|border-left-color|inset\s+\d+px\s+0\s+0)[^}]*\}/g)].map((m) => m[0].trim().slice(0, 90));
check('b1 no border-left bar, no left colour, no inset shadow bar in this screen\'s styles', bars.length === 0, bars.join('\n        '));
const inlineBars = (ENH_NO_IRIS.match(/style="[^"]*border-left\s*:\s*[2-9]px/g) || []);
check('b2 no inline bar either', inlineBars.length === 0, inlineBars.join(' '));

console.log('(c) the brand fonts');
const enqueue = take(PDASH, 'maybe_enqueue_list_enhancer');
check('c1 the Clients page enqueues Inter and Poppins the way the consultation page does',
  /fonts\.googleapis\.com\/css2\?family=Inter:wght@400;500;600;700&family=Poppins:wght@600;700&display=swap/.test(enqueue));
const poppins = [...STYLES.matchAll(/([^{}']*)\{([^}]*Poppins[^}]*)\}/g)]
  .filter((m) => { const fs = (m[2].match(/font-size\s*:\s*([\d.]+)px/) || [])[1]; return !fs || Number(fs) < 16; })
  .map((m) => m[1].trim().slice(0, 70));
check('c2 Poppins only on headings and large numbers (16 px and up, the cards\' label size)', poppins.length === 0, poppins.join(' | '));

console.log('(d) buttons and pills as DESIGN.md');
const rule = (sel) => { const m = STYLES.match(new RegExp('(?:^|[\'\\s,}])' + sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}', 'm')); return m ? m[1] : ''; };
for (const sel of ['.hdlv2-aq-btn', '.hdlv2-aq-banner .hdlv2-aq-btn', '.hdlv2-aq-btn-pending-details', '.hdlv2-aq-btn-bulk', '.hdlv2-tl-grant-btn', '.hdlv2-dl-btn', '.hdlv2-fn-btn']) {
  const r = rule(sel);
  check('d1 ' + sel + ': radius 8px, 14px / 500', /border-radius\s*:\s*8px/.test(r) && /font-size\s*:\s*14px/.test(r) && /font-weight\s*:\s*500/.test(r), r.slice(0, 160));
}
const focus = ['.hdlv2-aq-btn', '.hdlv2-tl-grant-btn', '.hdlv2-dl-btn', '.hdlv2-fn-btn'].filter((s) => !new RegExp(s.replace(/[.-]/g, '\\$&') + '[^{]*:focus-visible[^{]*\\{[^}]*outline\\s*:\\s*2px solid #3d8da0').test(STYLES));
check('d2 a visible 2px teal focus outline on every restyled button', focus.length === 0, focus.join(' '));
// Added after the T7 keyboard pass: these had no ring on the test site (the theme removes the browser's own).
const ringless = ['.hdlv2-detail-tab', '.hdlv2-aq-alllink', '.hdlv2-aq-toggle', '.hdlv2-expand-btn', '.hdlv2-delete-client-btn', '.client-row .action-icon-btn']
  .filter((s) => !new RegExp(s.replace(/[.-]/g, '\\$&') + ':focus-visible[^{]*\\{[^}]*outline\\s*:\\s*2px solid #3d8da0').test(STYLES));
check('d2b the record\'s tabs, the row\'s icon buttons and the box\'s link and toggle show the ring too', ringless.length === 0, ringless.join(' '));
for (const sel of ['.hdlv2-detail-status-pill', '.hdlv2-redflag-chip', '.hdlv2-inline-badge', '.hdlv2-progress-next-chip']) {
  const r = rule(sel);
  check('d3 ' + sel + ': radius 12px, 11px / 600, upper case', /border-radius\s*:\s*12px/.test(r) && /font-size\s*:\s*11px/.test(r) && /font-weight\s*:\s*600/.test(r) && /text-transform\s*:\s*uppercase/.test(r), r.slice(0, 160));
}
const v2badge = take(ENH, 'injectV2Badge');
// d4 corrected during T3: the pill's size lives in .hdlv2-inline-badge (d3); the function sets only its triple.
check('d4 the list\'s V2 status pill is .hdlv2-inline-badge with the status triple', /hdlv2-inline-badge/.test(v2badge) && /statusPillStyle\(c\)/.test(v2badge));
check('d5 the queue heads carry no dot', !/hdlv2-aq-dot|border-radius:\s*50%[^']*'\s*\+\s*'[^']*background:\s*'\s*\+\s*g\.dot|g\.dot/.test(take(ENH, 'renderActionQueue')));

console.log('(e) no browser popups');
const calls = (src) => (code(src).match(/(?<![\w.]|HDLV2UI\.)(window\.)?(alert|confirm|prompt)\s*\(/g) || []);
check('e1 the client list script calls no alert, confirm or prompt', calls(ENH).length === 0, calls(ENH).join(' '));
check('e2 "Client Tools" calls no alert, confirm or prompt', calls(DASH).length === 0, calls(DASH).join(' '));
const box = take(DASH, 'showInviteLinkBox');
check('e3 the new invite link is shown in the page: set as text, never as HTML, with a copy button',
  box !== '' && /\.textContent\s*=\s*link/.test(box) && !/innerHTML[^;]*link/.test(box) && /Copy link/.test(box));
check('e4 "Client Tools" loads the screen\'s own dialog script', /'hdlv2-dashboard'[\s\S]{0,200}array\(\s*'hdlv2-loading',\s*'hdlv2-ui-modal'\s*\)/.test(WCFG));

// Found in the walk (T7): Client Tools' popup (V1) sits at z-index 999999, so the page's own dialog and messages
// must sit above it or they open unseen behind it.
const UI = read('assets/js/hdlv2-ui-modal.js');
const z = (re, src) => Number((src.match(re) || [])[1] || 0);
check('e5 the page\'s dialog, its messages and the invite-link box open above Client Tools (z-index over 999999)',
  z(/\.hdlv2-ui-overlay\{[^}]*z-index:(\d+)/, UI) > 999999 && z(/\.hdlv2-ui-toast-stack\{[^}]*z-index:(\d+)/, UI) > 999999
  && z(/z-index:(\d+)/, take(DASH, 'showInviteLinkBox')) > 999999);

// Found by /security-review (T7): esc() leaves a double quote as it is, so a value inside an attribute needs attrEsc.
const delBtn = take(ENH, 'renderV2DeleteButton');
check('e6 the remove button\'s name attributes use attrEsc (a client name with a quote cannot leave the attribute)',
  /attrEsc\(c\.name/.test(delBtn) && !/[^r]esc\(c\.name/i.test(delBtn.replace(/attrEsc/g, '')));
const inAttr = ENH_NO_IRIS.match(/="[^"']*' \+ esc\((c|lead|stub|s\d)\./g) || [];
check('e7 no client value goes into an attribute through esc() (attrEsc there)', inAttr.length === 0, inAttr.join(' '));

console.log('(f) icons, not emoji');
const markup = ENH_NO_IRIS.replace(take(ENH_NO_IRIS, 'redflagBannerHtml'), ''); // #90's test pins that function's markup
const glyphs = [['map pin', /\u{1F4CD}|&#128205;|\\ud83d\\udccd/u], ['warning sign in markup', /'[^']*(⚠|&#9888;)[^']*'/], ['tick', /✓|&#10003;|&check;/],
  ['triangles', /&#9662;|&#9656;|▾|▸/], ['new-tab arrow', /&#8599;|↗/]];
for (const [name, re] of glyphs) { const m = markup.match(re); check('f1 no ' + name + ' used as an icon', !m, m && m[0].slice(0, 80)); }

console.log('(g) the tiles wait in skeletons');
const shell = take(ENH, 'renderSnapshotShell') + take(ENH, 'snapshotTile');
check('g1 the four tiles start as skeletons, not "—"', /skeleton|hdlv2-skel/.test(shell) && !/'—'|&mdash;/.test(take(ENH, 'renderSnapshotShell')));
check('g2 a tile whose data failed says so', /Could not load|Not available/.test(take(ENH, 'mountSnapshot')));

// Plan 100, Story 11 (Planner's addition 1): Client Tools' own colours join the palette, with no switch, as plan 87
// did for the list. Its 108 off-palette uses at fb1dd24 are mapped in evidence/2026-12-13_plan_100/t7-mapping.md.
console.log('(h) Client Tools wears the theme (plan 100)');
const offD = offPalette(code(DASH));
check('h1 Client Tools: no colour off the palette', offD.length === 0, offD.length + ' off: ' + [...new Set(offD)].slice(0, 20).join(' '));
const pills = (DASH.match(/var colors = \{ pending:[^\n]*/) || [''])[0];
check('h2 Client Tools\' invite pills: navy words on the status tints', pills !== '' && (pills.match(/color:'#2c3e50'/g) || []).length === 5
  && !/color:'#(?!2c3e50)/.test(pills.replace(/bg:'#[0-9a-f]+'|dot:'#[0-9a-f]+'/gi, '')));
const barsD = (code(DASH).match(/border-left\s*:\s*[2-9]px[^;'"]*/g) || []);
check('h3 Client Tools: no coloured side bar', barsD.length === 0, barsD.join(' '));

console.log('\nPASS=' + pass + ' FAIL=' + fail);
process.exit(fail ? 1 : 0);
