// Plan 100: the practitioner's client page in the new layout (hdlv2_ff_dashboard_layout).
// Runs the real functions taken out of the files with a small fake page, as tests/record-journey does; names a
// file does not hold resolve to stubs that return ''. Switch-off output is compared with the same functions at
// fb1dd24 (BUILD 87's head, the base of this build). The PHP side runs in `php -r` with WordPress stubbed.
//   node tests/dashboard-layout/test-dashboard-layout.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOTDIR = path.join(here, '../../../');
const ENH = 'hdl-longevity-v2/assets/js/hdlv2-client-list-enhance.js';
const DASH = 'hdl-longevity-v2/assets/js/hdlv2-dashboard.js';
const PD = 'hdl-longevity-v2/includes/sprint-4/class-hdlv2-practitioner-dashboard.php';
const BASE = 'fb1dd24';
const now = fs.readFileSync(path.join(ROOTDIR, ENH), 'utf8');
const old = execFileSync('git', ['-C', here, 'show', BASE + ':' + ENH], { encoding: 'utf8' });
const dashNow = fs.readFileSync(path.join(ROOTDIR, DASH), 'utf8');
const pdNow = fs.readFileSync(path.join(ROOTDIR, PD), 'utf8');
let pass = 0, fail = 0;
const check = (label, ok) => { ok ? pass++ : fail++; console.log((ok ? '  PASS  ' : '  FAIL  ') + label); };
const count = (s, needle) => s.split(needle).length - 1;

function take(src, name) {
  const at = src.indexOf('function ' + name + '(');
  if (at < 0) return '';
  let i = src.indexOf('{', at), depth = 0;
  for (; i < src.length; i++) { if (src[i] === '{') depth++; else if (src[i] === '}' && --depth === 0) break; }
  return src.slice(at, i + 1);
}
function load(src, names, scope) {
  const have = names.filter((n) => take(src, n));
  const body = have.map((n) => take(src, n)).join('\n');
  const f = new Function('scope', 'with (scope) {\n' + body + '\nreturn { ' + have.join(', ') + ' };\n}');
  return f(new Proxy(scope, {
    has: (t, k) => typeof k === 'string' && (k in t || !(k in globalThis)),
    get: (t, k) => (k in t ? t[k] : (k === Symbol.unscopables ? undefined : (k in globalThis ? globalThis[k] : () => ''))),
    set: (t, k, v) => { t[k] = v; return true; },
  }));
}

// A fake element: innerHTML as a string, and a stand-in for each part the string names.
function el(tag) {
  const e = {
    tagName: tag, children: [], parentNode: null, _html: '', _virt: {}, attrs: {}, dataset: {}, style: {}, ls: {},
    textContent: '', className: '', hidden: false,
    classList: { set: new Set(), add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); }, contains(c) { return this.set.has(c); }, toggle(c, on) { (on === undefined ? !this.set.has(c) : on) ? this.set.add(c) : this.set.delete(c); } },
    set innerHTML(v) { this.children = []; this._virt = {}; this._html = String(v); },
    // esc() puts text in a div and reads it back: text set by textContent comes back escaped, as in a browser.
    get innerHTML() {
      if (!this._html && !this.children.length) return String(this.textContent).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      return this._html + this.children.map((ch) => '<' + ch.tagName + '>' + ch.innerHTML + '</' + ch.tagName + '>').join('');
    },
    appendChild(ch) { ch.parentNode = this; this.children.push(ch); return ch; },
    insertBefore(ch) { return this.appendChild(ch); },
    insertAdjacentHTML(_w, h) { this._before = (this._before || '') + h; },
    get previousElementSibling() { return el('prev'); },
    setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
    removeAttribute(k) { delete this.attrs[k]; }, hasAttribute(k) { return k in this.attrs; },
    addEventListener(t, f) { this.ls[t] = f; },
    closest() { return null; },
    querySelectorAll(sel) { const x = this.querySelector(sel); return x ? [x] : []; },
    querySelector(sel) {
      const key = sel.replace(/^[a-z]*\./, '').replace(/^\[([a-z-]+)="([^"]+)"\]$/, '$1="$2"').replace(/^\[([a-z-]+)\]$/, '$1');
      if (this._html.indexOf(key) !== -1) {
        if (!this._virt[sel]) { const v = el('part'); v.parentNode = this; this._virt[sel] = v; }
        return this._virt[sel];
      }
      for (const ch of this.children) { const x = ch.querySelector(sel); if (x) return x; }
      return null;
    },
  };
  return e;
}
const NAMES = { paid: 'Longevity Report', consultation: 'Comprehensive Report' };
function scopeWith(cfg, extra = {}) {
  const CFG = Object.assign({ nonce: 'n', api_base: '/api', report_names: NAMES, record_journey: true }, cfg);
  const window = { hdlv2_client_enhance: CFG };
  const document = { createElement: (t) => el(t), head: el('head'), body: el('body'), getElementById: () => null };
  return Object.assign({ CFG, window, document, HDLV2Loading: { skeleton: (k) => '<i class="skel-' + k + '"></i>' },
    _selectedLeads: {}, _openPendingDetails: {}, _showAllLeads: false }, extra);
}
const ON = { dashboard_layout: true };
const ON_HIDE = { dashboard_layout: true, redflags_hidden: true };

// The functions under test, with the helpers they call.
const H = ['rn', 'esc', 'attrEsc', 'uiIcon', 'siteTime', 'layoutOn', 'flagsHidden', 'deriveJourneyState', 'stepLabel',
  'buildPendingLeadDetailHTML', 'bulkControlsVisible', 'bulkBarHtml', 'renderActionQueueButton', 'buildActionMeta', 'openingTab',
  'recordTabs', 'tabStripHtml', 'tabHtml', 'renderPendingLeadAQRow', 'renderLeadRowLayout', 'leadMeta', 'leadsSentence',
  'queueKeys', 'attentionReasons', 'leadsGroupLayout', 'renderActionQueue', 'resendState', 'renderResendButton', 'actionWord', 'renderV2Assessment',
  'statusPillStyle', 'injectLayoutStyles'];
// A name the file does not hold (yet) answers '' so a red run reports every line instead of stopping.
const fn = (src, cfg, extra) => new Proxy(load(src, H, scopeWith(cfg, extra)), { get: (t, k) => (k in t ? t[k] : () => '') });
const offNow = fn(now, {}), offOld = fn(old, {});

const LEADS = Array.from({ length: 7 }, (_, i) => ({ id: 100 + i, visitor_name: 'E2E 1213 D' + i, visitor_email: 'd' + i + '@example.test',
  visitor_age: 50, rate_of_ageing: 1.04, created_at: '', own: true, stage1_display: [{ label: 'Sleep (Q6)', value: 'About 6–7 hours' }] }));
const CLIENTS = [
  { user_id: 1, progress_id: 11, name: 'E2E 1213 A', status: 'needs_attention', reasons: ['Red flag detected in assessment'], label: 'Client needs attention' },
  { user_id: 2, progress_id: 12, name: 'E2E 1213 B', status: 'needs_attention', reasons: ['CRITICAL flag in latest check-in'], label: 'Client needs attention', has_final_report: true },
  { user_id: 3, progress_id: 13, name: 'E2E 1213 C', status: 'awaiting_consult', label: 'Awaiting consult' },
];
function queueHtml(src, cfg, leads = LEADS, clients = CLIENTS, extra = {}) {
  const aq = el('div');
  aq.innerHTML = '<span data-role="header-count"></span><div data-role="body"></div>';
  const F = fn(src, cfg, Object.assign({ state: { actionQueueEl: aq, pendingLeads: leads, bulkMin: 5, clients } }, extra));
  F.renderActionQueue(clients);
  return aq.querySelector('[data-role="body"]').innerHTML;
}

// ── Story 1 (Must): switch off = today ──
console.log('Story 1: with the switch off, nothing has changed except Client Tools\' colours (Planner\'s addition 1)');
check('1a off: the box (groups, rows, words) equals fb1dd24', queueHtml(now, {}) === queueHtml(old, {}));
check('1b off: a lead row equals fb1dd24', offNow.renderPendingLeadAQRow(LEADS[0], true) === offOld.renderPendingLeadAQRow(LEADS[0], true));
check('1c off: the record\'s tabs equal fb1dd24', JSON.stringify(offNow.recordTabs(CLIENTS[1])) === JSON.stringify(offOld.recordTabs(CLIENTS[1]))
  && offNow.tabStripHtml(CLIENTS[1], 'stage1') === offOld.tabStripHtml(CLIENTS[1], 'stage1'));
{
  const c = { user_id: 4, name: 'E2E', email: 'e@example.test', resend: { enabled: true, label: 'Resend flight plan' } };
  check('1d off: the send button equals fb1dd24', offNow.renderResendButton(c) === offOld.renderResendButton(c));
}
check('1e off: the meta line of an attention row equals fb1dd24', offNow.buildActionMeta('view_timeline', CLIENTS[0]) === offOld.buildActionMeta('view_timeline', CLIENTS[0]));
check('1f off: the old functions keep their names (record-journey binds them)', ['renderActionQueue', 'renderPendingLeadAQRow', 'buildDetailPanel',
  'recordTabs', 'tabStripHtml', 'loadTab', 'injectV2Badge', 'buildV2OnlyRow', 'injectExpandButton', 'injectStyles', 'mountSnapshot'].every((n) => take(now, n)));
const php = (code) => execFileSync('php', ['-r', code], { encoding: 'utf8' });
const PHP_STUBS = `define('ABSPATH','/');$GLOBALS['opt']=[];function get_option($k,$d=false){return array_key_exists($k,$GLOBALS['opt'])?$GLOBALS['opt'][$k]:$d;}
require '${path.join(ROOTDIR, PD)}';`;
{
  const out = php(PHP_STUBS + `foreach([[],['hdlv2_ff_dashboard_layout'=>''],['hdlv2_ff_dashboard_layout'=>'0'],['hdlv2_ff_dashboard_layout'=>'1'],
    ['hdlv2_ff_dashboard_layout'=>'1','hdlv2_ff_record_journey'=>'1'],['hdlv2_ff_practitioner_redflags_hidden'=>'1']] as $o){$GLOBALS['opt']=$o;
    echo (HDLV2_Practitioner_Dashboard::dashboard_layout_on()?1:0),(HDLV2_Practitioner_Dashboard::redflags_hidden()?1:0),' ';}`);
  check('1g server: layout off when absent, empty, 0, or without record_journey; on with 1 and record_journey; hide switch read as "1" (got ' + out.trim() + ')',
    out.trim() === '00 00 00 00 10 01');
}
check('1h config: both switches reach the script by the page config', /'dashboard_layout'\s*=> self::dashboard_layout_on\(\)/.test(pdNow) && /'redflags_hidden'\s*=> self::redflags_hidden\(\)/.test(pdNow));
check('1i script: one reader of each switch', count(now, 'CFG.dashboard_layout') === 1 && count(now, 'CFG.redflags_hidden') === 1);
check('1j script: the new layout\'s styles go on the page only with the switch on (once, at load)', count(now, 'if (layoutOn()) injectLayoutStyles();') === 1 && !take(now, 'init').includes('injectLayoutStyles'));

// ── Story 3 (Must): red flags follow one switch ──
console.log('Story 3: red flags follow one switch');
{
  const hid = queueHtml(now, ON_HIDE), shown = queueHtml(now, ON);
  check('3a hide on: a row whose only reason is the assessment flag is not drawn', !hid.includes('E2E 1213 A') && !hid.includes('Red flag detected'));
  check('3b hide on: the check-in reason reads "Latest check-in needs your attention"', hid.includes('Latest check-in needs your attention') && !hid.includes('CRITICAL flag'));
  check('3c hide off (layout on): today\'s words', shown.includes('Red flag detected in assessment') && shown.includes('CRITICAL flag in latest check-in'));
  const m = take(now, 'mountSnapshot');
  check('3d hide on: the red-flag box is not drawn on the record', /if \(bannerHtml && !flagsHidden\(\)\)/.test(m));
  check('3e hide on: no warning icon in the row\'s step strip', /c\.status === 'needs_attention' && !flagsHidden\(\)/.test(take(now, 'injectMiniStages')));
}

// ── Story 6 (Should): what needs the practitioner comes first ──
console.log('Story 6: the box');
{
  const h = queueHtml(now, ON);
  const at = (s) => h.indexOf(s);
  check('6a order: Needs attention, ready to record consultation, new widget submissions',
    at('Needs attention') > -1 && at('Needs attention') < at('Longevity Report: ready to record consultation') && at('Longevity Report: ready to record consultation') < at('Stage 1: new widget submissions'));
  const F = fn(now, ON);
  check('6b release_why and fc_review sit after "ready to record consultation"', JSON.stringify(F.queueKeys({})) === JSON.stringify(['needs_attention', 'awaiting_consult', 'release_why', 'fc_review', 'pending_leads']));
  check('6c five lead rows shown, "Show all 7" for the rest', count(h, 'data-aq="lead-confirm"') === 7 && count(h, 'hdlv2-lay-lead" data-lead-id') + count(h, 'hdlv2-lay-lead hdlv2-aq-item-open') === 7
    && count(h, ' hidden data-lay-rest') === 2 && h.includes('Show all 7'));
  const all = queueHtml(now, ON, LEADS, CLIENTS, { _showAllLeads: true });
  check('6d "Show all" pressed: every row shown, "Show the first 5 only"', count(all, ' hidden data-lay-rest') === 0 && all.includes('Show the first 5 only'));
  // Found on the test site (T8): the row's display:flex beat the hidden attribute, so all 23 rows showed.
  check('6e a hidden lead row stays hidden (the row\'s own display rule does not beat [hidden])', /\.hdlv2-lay-lead\[hidden\]\{display:none/.test(take(now, 'injectLayoutStyles')));
}

// ── Story 7 (Should): fewer buttons on every row ──
console.log('Story 7: fewer buttons');
{
  const F = fn(now, ON);
  const r = F.renderLeadRowLayout(LEADS[0], true, false);
  const head = r.split('hdlv2-aq-lead-detail')[0];
  check('7a lead row: a tick box, the name, "Upgrade" and an arrow (2 buttons)', count(head, '<button') === 2 && head.includes('type="checkbox"')
    && />Upgrade<\/button>/.test(head) && head.includes('aria-label="Details for E2E 1213 D0"'));
  check('7b lead details hold "Reject this lead" (same data-aq as today\'s Reject)', /data-aq="lead-reject"[^>]*>Reject this lead</.test(r));
  check('7c the sentence above the rows', F.leadsSentence() === 'Not clients yet. Upgrade creates their account and sends their Longevity Report link.'
    && queueHtml(now, ON).includes(F.leadsSentence()));
  check('7d "Upgrade selected (n)" and "Reject selected (n)" stay above', queueHtml(now, ON).includes('Upgrade selected (0)') && queueHtml(now, ON).includes('Reject selected (0)'));
  const lay = take(now, 'layoutRow');
  check('7e client row: one action word, the arrow, "⋯" holding the rest', /hdlv2-lay-menu/.test(lay) && /<summary/.test(lay) && /More actions for /.test(lay));
  check('7f "⋯" items: Message, View progress, View Profile, Grant family pack, Remove from your list',
    ['Message', 'View progress', 'View Profile', 'Remove from your list'].every((w) => take(now, 'menuWord').includes("'" + w + "'")) && lay.includes('>Grant family pack<'));
}

// ── Words ──
console.log('Words');
{
  const F = fn(now, ON);
  const w = (label, enabled = true) => F.actionWord({ enabled, label });
  check('W1 the action as a word', w('Send assessment link') === 'Send assessment' && w('Send Longevity Report link') === 'Send report link'
    && w('Send Longevity Report form link') === 'Send form link' && w('Resend report') === 'Resend report'
    && w('Resend flight plan') === 'Resend plan' && w('', false) === 'Nothing to send');
  check('W2 the word shows on the row, the button (and its hover sentence) is today\'s', take(now, 'renderResendButton') === take(old, 'renderResendButton')
    && /hdlv2-act-word/.test(take(now, 'layoutRow')) && /actionWord\(resendState\(c\)\)/.test(take(now, 'layoutRow')));
  check('W3 status words lose "V2 · " with the switch on', /layoutOn\(\) \? '' : 'V2 · '/.test(take(now, 'injectV2Badge')) && /layoutOn\(\) \? '' : 'V2 · '/.test(take(now, 'buildV2OnlyRow'))
    && /layoutOn\(\) \? '' : 'V2 · '/.test(take(now, 'reconcileRows')));
  check('W4 the arrow says "Open record"', /layoutOn\(\) \? 'Open record' : 'Show V2 detail'/.test(take(now, 'injectExpandButton')));
  check('W5 "V2 only" tag off the names', /hdlv2-v2-only-row td\.client-name::after\{content:none/.test(take(now, 'injectLayoutStyles')));
  check('W6 no "WHY", "Form" or "Stage 2" as an assessment word', ['awaiting_why_release', 'stage3_in_progress', 'awaiting_consult'].every((s) =>
    !/WHY|Form|Stage [23]/.test(F.renderV2Assessment({ status: s }))) && take(now, 'layoutRow').includes('stage [23]'));
}

// ── Story 4 / 5 (Must): every screen, keyboard and screen reader ──
console.log('Stories 4 and 5: every screen, keyboard');
{
  const css = take(now, 'injectLayoutStyles');
  check('4a under 1,241 px the table becomes blocks; the head row is hidden from sight only', /@media \(max-width:1240px\)/.test(css) && /clip-path:inset\(50%\)/.test(css));
  check('4b each value under its column\'s word (data-l label, not a rail)', /td\[data-l\]::before\{content:attr\(data-l\)/.test(css) && !/border-left/.test(css));
  check('4c every control at least 40 px tall', /min-height:40px/.test(css));
  // Found on the test site at 390 px (T8): V1's own `.clients-table{min-width:640px}` under 768 px, and the box's bulk bar
  // on one line, made the page 532 px wide.
  check('4d the blocks drop V1\'s 640 px table minimum', /\.clients-table\.is-layout,\.clients-table\.is-layout tbody,[^{]*\{display:block;width:100%;min-width:0;/.test(css));
  check('4e the box\'s group head and its bulk bar wrap', /\.hdlv2-aq-banner \.hdlv2-aq-group-head,\.hdlv2-aq-banner \.hdlv2-aq-bulk\{flex-wrap:wrap;/.test(css));
  // Found by the widths run (T8): four controls under 40 px and status words cut off in the narrow blocks.
  check('4f the page\'s own small controls reach 40 px (Client Tools, the box\'s fold, Download PDF, Start next six weeks)',
    /\.dashboard-header button\.action-button,\.hdlv2-aq-banner \.hdlv2-aq-toggle,\.hdlv2-detail-panel\.is-layout \.hdlv2-fn-btn,\.hdlv2-detail-panel\.is-layout \.hdlv2-tl-grant-btn,\.hdlv2-detail-panel\.is-layout \.hdlv2-dl-btn\{min-height:40px;min-width:40px;/.test(css));
  // The widths run at 1,280 (table) found the status cell 304 px wide on one line: the list scrolled inside its box.
  check('4g a status word wraps instead of widening the list or being cut off, table and blocks', /^      '\.clients-table\.is-layout td\.status-badge-cell \*\{white-space:normal;overflow-wrap:break-word;\}',$/m.test(css));
  check('4h a long name or address in a lead row wraps (320-414 px)', /\.hdlv2-lay-lead \.hdlv2-aq-item-name,\.hdlv2-lay-lead \.hdlv2-aq-item-meta\{min-width:0;overflow-wrap:anywhere;\}/.test(css));
  // Addendum 2, row 10 (F3) moved it: beside the status pill under 641 px, as drawn (it was on a row of its own).
  check('4i "See it as …" sits beside the status pill under 641 px', /\.hdlv2-detail-panel\.is-layout \.hdlv2-detail-head-meta\{grid-column:1;grid-row:2;/.test(css)
    && /\.hdlv2-detail-panel\.is-layout>\.hdlv2-view-as\{grid-column:2;grid-row:2;white-space:normal;\}/.test(css));
  check('4j at 320 px the step buttons and the lead details\' boxes shrink to the screen', /\.hdlv2-detail-tabs\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\);\}/.test(css)
    && /\.hdlv2-pending-detail-note\+\.hdlv2-pending-detail-grid\{grid-template-columns:repeat\(auto-fit,minmax\(min\(200px,100%\),1fr\)\);\}/.test(css)
    && /@media \(max-width:379px\)\{[^']*\.hdlv2-detail-tabs\{grid-template-columns:minmax\(0,1fr\);\}/.test(css));
  // The first session's rule named the contact grid :first-of-type, but the note div comes first: it matched nothing (T8).
  check('4k the lead details do not repeat the row\'s facts (the contact grid after the note)', /\.hdlv2-lay-lead \.hdlv2-pending-detail-note\+\.hdlv2-pending-detail-grid \.hdlv2-pending-kv:not\(:nth-child\(5\)\)\{display:none;\}/.test(css));
  const lay = take(now, 'layoutRow'), tbl = take(now, 'layoutTable');
  check('5a the list keeps its table meaning (roles table, rowgroup, row, columnheader, cell)', ["'table'", "'rowgroup'", "'columnheader'"].every((r) => tbl.includes(r))
    && ["'row'", "'cell'"].every((r) => lay.includes(r)));
  check('5b a visible focus ring', /:focus-visible\{outline:2px solid #3d8da0/.test(css));
  check('5c the steps move with the arrow keys', /ArrowRight/.test(take(now, 'layoutRecord')) && /ArrowLeft/.test(take(now, 'layoutRecord')));
  check('5d "⋯" closes on Escape', /Escape/.test(take(now, 'bindLayoutMenus')));
  check('5e "Show status guide" as a link when the head row is not drawn', /Show status guide/.test(tbl));
}

// ── Fix row R1 (Must, ledger row 4): a client row that is still an invitation ──
// V1 draws it with its own five controls: the paper plane resends the invite (spoken "Resend invite to …"), the bin
// cancels it (spoken "Cancel invite for …"), three are disabled. Dressed, it read "Send Form" and its "⋯" drew V1's
// squares on top of each other (test site, 2026-12-13). So the new layout leaves it as V1 draws it: the table's roles
// and column words only, every control in place and unworded, no "⋯", and the word-button style does not reach it.
console.log('Fix row R1: an invitation row');
{
  const btn = (cls, title) => ({ cls, title, added: '', classList: { contains: (c) => cls.split(' ').includes(c) },
    getAttribute: (k) => (k === 'title' ? title : null), querySelector: () => null, insertAdjacentHTML(_w, h) { this.added += h; } });
  const ctl = [btn('action-icon-btn send-form-btn', 'Send Form'), btn('action-icon-btn message-btn btn-disabled', 'Message'),
    btn('action-icon-btn view-tracker-btn btn-disabled', 'View Tracker'), btn('action-icon-btn details-btn btn-disabled', 'View Profile'),
    btn('action-icon-btn cancel-invite-btn', 'Remove')];
  const cell = { moved: 0, firstChild: ctl[0], appendChild(x) { this.moved++; return x; }, insertBefore(x) { this.moved++; return x; },
    querySelector: (sel) => (/send-form-btn/.test(sel) ? ctl[0] : null), querySelectorAll: (sel) => (/action-icon-btn/.test(sel) ? ctl : []) };
  const tds = Array.from({ length: 7 }, () => ({ attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } }));
  const row = { attrs: {}, dataset: { clientName: 'E2E 1213 D15' }, children: tds, setAttribute(k, v) { this.attrs[k] = v; },
    classList: { contains: (c) => c === 'client-row' || c === 'invite-row' },
    querySelector: (sel) => (sel === '.action-cell' ? cell : null), querySelectorAll: () => [] };
  const F = load(now, ['layoutRow', 'menuWord', 'actionWord', 'resendState', 'rn', 'esc', 'attrEsc'], scopeWith(ON, { state: { byHash: {} } }));
  let threw = '';
  try { F.layoutRow(row, ['Client', 'First Entry', 'Last Entry', 'Total', 'Status', 'Assessment', 'Action']); } catch (e) { threw = e.message; }
  const css = take(now, 'injectLayoutStyles');
  check('R1 an invitation row is left as V1 draws it: roles and column words, its five controls in place and unworded, no "⋯"; the word-button style skips it, its icons reach 40 px',
    !threw && row.attrs.role === 'row' && tds.every((td) => td.attrs.role === 'cell') && tds[1].attrs['data-l'] === 'First Entry'
    && ctl.every((b) => !b.added) && cell.moved === 0
    && /,\.clients-table\.is-layout tr:not\(\.invite-row\) \.send-form-btn\{display:inline-flex;/.test(css)
    && /,\.clients-table\.is-layout tr:not\(\.invite-row\) \.send-form-btn\{width:auto;flex:1;\}/.test(css)
    && /\.clients-table\.is-layout tr:not\(\.invite-row\) \.send-form-btn svg\{display:none;\}/.test(css)
    && /\.clients-table\.is-layout tr\.invite-row \.action-icon-btn\{width:40px;height:40px;\}/.test(css));
}

// ── Fix row R3 (Should, Words table): a V1-only client's paper plane ──
// V1 prints it with the hover "Send Form" and the spoken name "Send assessment to …"; the row's word read the hover, so
// six rows on the test site said "Send Form", a word the Words table does not have (2026-12-13). The word is the action
// V1 speaks; the hover stays today's.
console.log('Fix row R3: a V1-only client\'s send word');
{
  const send = { added: '', parentNode: null, classList: { contains: () => false },
    attrs: { title: 'Send Form', 'aria-label': 'Send assessment to E2E 1213 D16' }, getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
    querySelector: () => null, insertAdjacentHTML(_w, h) { this.added += h; } };
  const cell = { appendChild: (x) => x, insertBefore: (x) => x, querySelectorAll: () => [],
    querySelector: (sel) => (/send-form-btn/.test(sel) ? send : null) };
  send.parentNode = cell; cell.firstChild = send;
  const row = { dataset: { clientName: 'E2E 1213 D16' }, children: [], setAttribute() {}, classList: { contains: (c) => c === 'client-row' },
    querySelector: (sel) => (sel === '.action-cell' ? cell : null), querySelectorAll: () => [] };
  const F = load(now, ['layoutRow', 'menuWord', 'actionWord', 'resendState', 'rn', 'esc', 'attrEsc'], scopeWith(ON, { state: { byHash: {} } }));
  let threw = '';
  try { F.layoutRow(row, []); } catch (e) { threw = e.message; }
  check('R3 a V1-only client\'s paper plane reads "Send assessment" (the action V1 speaks), its hover stays "Send Form"',
    !threw && send.added === '<span class="hdlv2-act-word">Send assessment</span>' && send.attrs.title === 'Send Form');
}

// ── Story 8 (Should): the open record reads top to bottom ──
console.log('Story 8: the open record');
{
  const F = fn(now, ON);
  const done = { status: 'progress_normal', has_final_report: true };
  check('8a six steps in order', JSON.stringify(F.recordTabs(done).filter(Boolean).map((t) => t[0])) === JSON.stringify(['stage1', 'paid', 'consultation', 'final', 'flight-plan', 'progress']));
  const lt = take(now, 'loadTab');
  check('8b Flight Notes inside Consultation', /layoutOn\(\) && tab === 'consultation'\)\s+return loadConsultLayout\(c, box\)/.test(lt) && /loadFlightNotes/.test(take(now, 'loadConsultLayout')) && /loadConsultation/.test(take(now, 'loadConsultLayout')));
  check('8c "Start next six weeks" inside Weekly Flight Plan', /placeSixWeeks\(panel\)/.test(take(now, 'loadPlanLayout')) && /hdlv2-fc-panel/.test(take(now, 'placeSixWeeks'))
    && /layoutOn\(\) && tab === 'flight-plan'\)\s+return loadPlanLayout\(c, box\)/.test(lt));
  check('8d the open row and its record on grey #e4e6ea, the name dark teal', /hdlv2-row-active td\{background:#e4e6ea/.test(take(now, 'injectLayoutStyles'))
    && /\.is-layout\{background:#e4e6ea/.test(take(now, 'injectLayoutStyles')) && /hdlv2-row-active \.client-name[^{]*\{[^}]*color:#004F59/.test(take(now, 'injectLayoutStyles')));
  check('8e name, address, status pill and "See it as …" on one line', /\.is-layout>\.hdlv2-detail-head\{grid-column:1;grid-row:1/.test(take(now, 'injectLayoutStyles'))
    && /\.is-layout>\.hdlv2-view-as\{grid-column:2;grid-row:1/.test(take(now, 'injectLayoutStyles')));
  check('8f the strip sits under the four numbers, above the steps', /layoutOn\(\) \? panel\.querySelector\('\.hdlv2-detail-tabs'\)/.test(take(now, 'mountProducts')));
}

// ── Story 9 (Should): the report step is short ──
console.log('Story 9: the report step');
{
  const lp = take(now, 'loadPaidLayout');
  check('9a one switch "What they chose · Health data"', lp.includes('What they chose') && lp.includes('Health data') && /role="tablist"/.test(lp));
  check('9b the plan sits under "Show the plan as the client sees it"', take(now, 'loadPlanLayout').includes('Show the plan as the client sees it'));
}
// 9c-9g run the step's real loaders on one record and count on the drawn text (T6 replaced the first session's
// placeholder 9c, which only looked for a class name).
{
  const REC = {
    stage2: { completed_at: '2026-12-12', released: true, distilled_why: 'Stay in my own home', ai_reformulation: 'Their summary words',
      choices: { stage3_done: true, picks: [{ label: 'Walk anywhere', needs: ['Strength', 'Balance'] }],
        abilities: [{ label: 'Strength', need: 3.75, count: 5, need_now: 5, need_now_capped: true, score: 2.5, at_90: 1.6, focus: true,
          measures: [{ label: 'Chair stand', score: 2 }] }, { label: 'Connection', need: 2.5, count: 2, score: null, measures: [] }] } },
    stage3: { completed_at: '2026-12-12', rate: 1.08, bio_age: 56.4, bmi: 25.3, height: 165, weight: 68, waist: 80, hip: 100, whr: 0.81, whtr: 0.48,
      bp_systolic: 124, bp_diastolic: 80, resting_hr: 66, family_history: 'Mother: blood pressure',
      scores: { bmiScore: 4, whrScore: 2, whtrScore: 5, bloodPressureScore: 3, heartRateScore: 4, physicalActivity: 2, sleepDuration: 3 },
      score_words: { physicalActivity: 'Low', sleepDuration: '6–7 hours' } },
  };
  const STEP = ['loadPaid', 'loadPaidLayout', 'loadStage2', 'loadStage3', 'rn', 'esc', 'attrEsc'];
  const draw = async (src, cfg, loader) => {
    const F = load(src, STEP, scopeWith(cfg, { fetchClientRecord: () => Promise.resolve(REC) }));
    const box = el('div');
    F[loader]({ user_id: 9, progress_id: 9 }, box);
    await new Promise((r) => setTimeout(r, 0));
    return box.innerHTML;
  };
  const text = (h) => h.replace(/<[^>]+>/g, ' ');
  const VALUES = [['BMI', '25.3'], ['waist-to-hip', '0.81'], ['waist-to-height', '0.48'], ['blood pressure', '124/80'], ['heart rate', '66 bpm']];
  const nowStep = await draw(now, ON, 'loadPaidLayout'), oldStep = await draw(old, {}, 'loadPaid');
  const got = VALUES.map(([n, v]) => n + ' ' + count(text(oldStep), v) + '→' + count(text(nowStep), v)).join(', ');
  check('9c each health value once in the step (old→new: ' + got + ')', VALUES.every(([, v]) => count(text(nowStep), v) === 1 && count(text(oldStep), v) === 2));
  check('9d rate of ageing is not repeated in the step; the four numbers carry the form\'s rate (old ' + count(text(oldStep), '1.08') + ', new ' + count(text(nowStep), '1.08') + ')',
    count(text(nowStep), '1.08') === 0 && count(text(oldStep), '1.08') === 1 && /data\.stage3 && typeof data\.stage3\.rate === 'number'/.test(take(now, 'mountSnapshot')));
  const folds = (nowStep.match(/<details class="hdlv2-lay-(fold|ab)"><summary>/g) || []).length;
  check('9e the summary, each choice, each ability and the method note open on a press (' + folds + ' folds, 5 expected)', folds === 5
    && /<summary>Read their summary<\/summary>/.test(nowStep) && /<summary>How these numbers are worked out<\/summary>/.test(nowStep));
  check('9f nothing in the step is lost: every old word is in the new step', ['Their summary words', 'Strength · Balance', 'need 3.75 of 5 · 5 of their choices',
    'keeping it to 90 needs 5 or more now', 'Chair stand 2/5 · about 1.6 at 90', 'no answer yet', 'Need is out of 5', 'Biological age', '56.4', '165 cm', 'Low',
    '6–7 hours', 'Mother: blood pressure'].every((w) => text(nowStep).includes(w) && text(oldStep).includes(w)));
  check('9g a value drawn once keeps its score\'s colour (waist-to-hip low, blood pressure mid)', /sev-low">0\.81</.test(nowStep) && /sev-mid">124\/80 mmHg</.test(nowStep));
  const offSteps = await Promise.all(['loadStage2', 'loadStage3'].flatMap((l) => [draw(now, {}, l), draw(old, {}, l)]));
  check('1k off: the report step\'s two parts equal fb1dd24 for the same record', offSteps[0] === offSteps[1] && offSteps[2] === offSteps[3] && offSteps[0].length > 500);
}

// ── Story 11 (Should): Client Tools says the same word ──
console.log('Story 11: Client Tools');
check('11a Pending Leads says the lead row\'s word with the switch on', /CFG.dashboard_layout \? 'Upgrade' : 'Confirm'/.test(dashNow) && /'dashboard_layout' => class_exists/.test(fs.readFileSync(path.join(ROOTDIR, 'hdl-longevity-v2/includes/sprint-1/class-hdlv2-widget-config.php'), 'utf8')));

// Found on the test site (T8): the part's intro sentence still named "Confirm" above "Upgrade" buttons.
check('11b Pending Leads\' intro sentence names the same word as its button', /<strong style="color:#2c3e50;">' \+ \(CFG\.dashboard_layout \? 'Upgrade' : 'Confirm'\) \+ '<\/strong> to email the client/.test(dashNow));

// ── Story 12 (Should): the page foot is one line ──
console.log('Story 12: the page foot');
{
  const foot = (o) => php(PHP_STUBS + `class HDLV2_Report_Names{static function say($k,$d){return $k==='paid'?'Longevity Report':'Comprehensive Report';}}
    function esc_html($s){return $s;}function esc_url($s){return $s;}function esc_attr($s){return $s;}function apply_filters($h,$v){return $v;}
    function get_userdata($id){return (object)['first_name'=>'Sam','display_name'=>'Sam'];}
    $GLOBALS['wpdb']=new class{public $prefix='wp_';function prepare($q){return $q;}function get_row($q){return null;}};
    $GLOBALS['opt']=${o};echo HDLV2_Practitioner_Dashboard::build_tutorial_html(1,true);`);
  const off = foot("[]"), on = foot("['hdlv2_ff_dashboard_layout'=>'1','hdlv2_ff_record_journey'=>'1']");
  check('12a off: today\'s foot', off.includes('You release this stage when ready') && !off.includes('<details class="hdlv2-pdt-unfold"'));
  check('12b on: one line that opens on a press', /<details class="hdlv2-pdt-unfold"><summary>How the assessment unfolds/.test(on) && on.includes('and the 5-minute getting-started guide'));
  check('12c on: today\'s three steps, no "You release this stage when ready"', !on.includes('You release this stage') && on.includes('Longevity Report &middot; one form')
    && on.includes('Consultation &middot; Comprehensive Report'));
}

// ── Addendum 2 (2026-12-13): the real record looks like the drawing ──
// The look itself is proven by pictures beside the drawing (rule 4); these lines pin the parts code can show.
console.log('Addendum 2: the record against the drawing');
const layCss = take(now, 'injectLayoutStyles');
{
  // (a) row 1: four head tiles; Adherence stays with "–" and its sentence beside two or more values.
  const mkTile = (k, label) => {
    const t = { k, removed: false, attrs: {}, v: { textContent: '', innerHTML: '' }, s: { textContent: '', innerHTML: '' }, l: { textContent: label },
      hasAttribute(a) { return a in this.attrs; }, getAttribute(a) { return this.attrs[a]; }, setAttribute(a, v) { this.attrs[a] = String(v); },
      remove() { this.removed = true; },
      querySelector(q) { return q === '.hdlv2-snap-tile-value' ? this.v : q === '.hdlv2-snap-tile-sub' ? this.s : q === '.hdlv2-snap-tile-label' ? this.l : null; } };
    return t;
  };
  const snap = async (cfg, client, record, eo) => {
    const tiles = [mkTile('rate', 'Rate of Ageing'), mkTile('adh', 'Adherence'), mkTile('weeks', 'Weeks active'), mkTile('next', 'Next milestone')];
    const mount = { removed: false, remove() { this.removed = true; }, insertAdjacentHTML() {}, previousElementSibling: null,
      querySelector(q) { const m = /data-snap="([a-z]+)"/.exec(q); return m ? tiles.find((t) => t.k === m[1]) : null; },
      querySelectorAll(q) { return q === '.hdlv2-snap-tile' ? tiles.filter((t) => !t.removed) : []; } };
    const panel = { querySelector: (q) => (q === '[data-snapshot-mount]' ? mount : null) };
    const F = load(now, ['mountSnapshot', 'compactSnapshot', 'redflagBannerHtml', 'layoutOn', 'flagsHidden', 'esc', 'attrEsc', 'rn'],
      scopeWith(cfg, { fetchClientRecord: () => Promise.resolve(record), fetchEffortOutcomes: () => Promise.resolve(eo), bindFlagMark() {} }));
    F.mountSnapshot(client, panel);
    await new Promise((r) => setTimeout(r, 0));
    return { tiles, mount };
  };
  const planned = { user_id: 6, progress_id: 10, status: 'progress_normal', has_final_report: 1 };
  const on = await snap(ON, planned, { stage3: { rate: 1.08 } }, { adherence: [], outcomes: [] });
  const adh = on.tiles[1];
  check('A2a on: four head tiles for a client with a plan and no ticks; Adherence reads "–" and its own sentence',
    on.tiles.every((t) => !t.removed) && !on.mount.removed && adh.v.textContent === '–' && adh.s.textContent === 'No ticks yet');
  const off = await snap({}, planned, { stage3: { rate: 1.08 } }, { adherence: [], outcomes: [] });
  check('A2b off: as today (the empty Adherence tile goes, three stay)', off.tiles[1].removed && off.tiles.filter((t) => !t.removed).length === 3);
  const one = await snap(ON, { user_id: 7, progress_id: 11, status: 'low_data' }, { stage1: { rate: 1.06 } }, { adherence: [], outcomes: [] });
  check('A2c on: a client with one value keeps today\'s chip (no empty Adherence tile beside it)', one.mount.removed);
  check('A2d the four tiles share the record\'s full width', /\.is-layout \.hdlv2-detail-snapshot\{display:grid;grid-template-columns:repeat\(auto-fit,minmax\(min\(190px,100%\),1fr\)\)/.test(layCss));
  check('A2e head numbers at one size on one line (unit as large as the number; "Quarterly reassessment" one line)',
    /\.is-layout \.hdlv2-snap-tile-unit\{font-size:inherit;/.test(layCss) && /\.is-layout \.hdlv2-snap-tile-next-line\{display:inline;/.test(layCss));
  // row 2: the product strip as one slim box of five cells, the pill beside the label
  check('A2f the strip is one bordered box of cells with dividers, no white band round it',
    /\.is-layout \.hdlv2-lay-strip \.cdp-products\{display:grid;grid-template-columns:repeat\(auto-fit,minmax\(min\(170px,100%\),1fr\)\);gap:1px;background:#e4e6ea;border:1px solid #e4e6ea;border-radius:10px;overflow:hidden;/.test(layCss)
    && /\.is-layout \.hdlv2-lay-strip \.cdp-products \.cdp-tile\{display:block;min-height:0;padding:8px 12px;border:0;border-radius:0;/.test(layCss)
    && !/\.hdlv2-lay-strip,\.hdlv2-detail-panel\.is-layout \.hdlv2-detail-content\{background:#fff/.test(layCss));
  // (b) row 3: every pill's words navy; the row's two pills alike; the row's dates navy
  const pills = ['.hdlv2-inline-badge', '.hdlv2-detail-status-pill', '.status-badge', '.cdp-tile-state'];
  check('A2g pill words navy in the new layout: status pills, the assessment pill and the strip\'s pills (' + pills.filter((p) => layCss.includes(p)).length + ' of 4)',
    pills.every((p) => layCss.includes(p)) && /color:#2c3e50!important/.test(layCss));
  check('A2h the row\'s status pill and assessment pill share one shape', /\.clients-table\.is-layout \.hdlv2-inline-badge,\.clients-table\.is-layout \.status-badge\{[^}]*font:600 11px/.test(layCss));
  check('A2i the row\'s dates navy', /\.clients-table\.is-layout td\.date-cell\{white-space:nowrap;color:#2c3e50;/.test(layCss));
  check('A2j the steps\' tick plain, not circled', /\.is-layout \.hdlv2-detail-tab \.hdlv2-tab-dot\.done\{background:none;/.test(layCss));
}
{
  // (e) row 11: "Open in consultation" from the address the record already holds (the Consultation step's own)
  const REC2 = { stage2: { completed_at: '2026-12-12', released: true, distilled_why: 'Stay home', choices: { stage3_done: true, picks: [], abilities: [] } } };
  const why = async (cfg) => {
    const F = load(now, ['loadStage2', 'rn', 'esc', 'attrEsc', 'layoutOn'], scopeWith(cfg, { fetchClientRecord: () => Promise.resolve(REC2) }));
    const box = el('div');
    F.loadStage2({ user_id: 9, progress_id: 9 }, box, !!cfg.dashboard_layout);
    await new Promise((r) => setTimeout(r, 0));
    return box.innerHTML;
  };
  const withUrl = await why(Object.assign({ consultation_url: '/consultation/' }, ON));
  check('A2k on: "Open in consultation" links to the consultation page of this client, in a new tab',
    /<a class="hdlv2-lay-btn" href="\/consultation\/\?progress_id=9" target="_blank" rel="noopener"[^>]*>Open in consultation/.test(withUrl));
  check('A2l on, no consultation address: no link', !/Open in consultation/.test(await why(ON)));
  check('A2m off: no "Open in consultation"', !/Open in consultation/.test(await why({ consultation_url: '/consultation/' })));
}
{
  // (c) row 7: the plan card first, the six-week line second; the card's two dates as dates
  const lp = take(now, 'loadPlanLayout');
  check('A2n the plan card comes before the six-week line', /target\.appendChild\(plan\)/.test(lp) && /plan\.insertBefore\(six, fold\)/.test(lp)
    && !/target\.appendChild\(six\);\s*target\.appendChild\(plan\)/.test(lp));
  const D = load(now, ['dayDate', 'formatDate', 'siteTime', 'layoutOn', 'esc'], scopeWith(ON));
  const want = new Date(Date.UTC(2026, 11, 7)).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  check('A2o a plan day reads as a date from its own digits ("' + (D.dayDate ? D.dayDate('2026-12-07') : '') + '")', D.dayDate && D.dayDate('2026-12-07') === want);
  check('A2p the plan card uses it in the new layout only', /layoutOn\(\) \? dayDate\(plan\.week_start\)/.test(take(now, 'renderFlightPlanToolbar')));
}
{
  // (d) row 9: one report, one age. The effort answer carries the report's day only; Progress takes the record's own
  // stamp for that report, so it and the Comprehensive Report step read formatDate of the same stamp.
  const NOW = Date.UTC(2026, 11, 13, 1, 5);
  class FakeDate extends Date { constructor(...a) { a.length ? super(...a) : super(NOW); } static now() { return NOW; } }
  const REC3 = { final: { has_report: true, generated_at: '2026-12-10 17:08:57' } };
  const EO = { adherence: [], outcomes: [{ date: '2026-12-10', rate: 1.08, report_type: 'final' }], baseline_rate: 1.08 };
  const scope = (cfg) => scopeWith(Object.assign({ site_utc_offset_min: 480 }, cfg), { Date: FakeDate, fetchClientRecord: () => Promise.resolve(REC3),
    fetchEffortOutcomes: () => Promise.resolve(EO), renderProgressJourneyState: () => '', window: { hdlv2_client_enhance: {}, Chart: function () {} } });
  const F = load(now, ['loadProgress', 'renderProgressEarly', 'renderProgressEarlyLayout', 'reportStamp', 'snapshotTile', 'loadFinal', 'formatDate', 'siteTime', 'layoutOn',
    'metricTile', 'esc', 'attrEsc', 'rn'], scope(ON));
  const prog = el('div'), fin = el('div');
  F.loadProgress({ user_id: 9, progress_id: 9, status: 'progress_normal' }, prog);
  F.loadFinal({ user_id: 9, progress_id: 9, name: 'E2E' }, fin);
  await new Promise((r) => setTimeout(r, 0)); await new Promise((r) => setTimeout(r, 0));
  const age = (h) => (/(Today|Yesterday|\d+ days ago|\d+ weeks ago)/.exec(h) || [''])[0];
  check('A2q on: Progress and Comprehensive Report say one age for one report ("' + age(prog.innerHTML) + '" / "' + age(fin.innerHTML) + '")',
    age(prog.innerHTML) === '2 days ago' && age(fin.innerHTML) === '2 days ago');
  check('A2r the stamp is the record\'s only when it is the same report\'s day', F.reportStamp && F.reportStamp(EO.outcomes[0], REC3) === '2026-12-10 17:08:57'
    && F.reportStamp({ date: '2026-12-09', report_type: 'final' }, REC3) === '2026-12-09' && F.reportStamp({ date: '2026-12-10', report_type: 'stage1' }, REC3) === '2026-12-10');
  // row 8: Progress as three equal tiles, today's words in them
  const p = prog.innerHTML;
  check('A2s on: Progress draws three tiles (Adherence, Baseline rate of ageing, Next outcome update) with today\'s words',
    (p.match(/class="hdlv2-snap-tile"/g) || []).length === 3 && ['Effort vs Outcomes', 'Client hasn’t ticked any boxes yet.', 'Baseline rate of ageing', '1.08',
      '× chronological', 'From final report', 'Next outcome update', 'Quarterly reassessment', 'Week 12'].every((w) => p.replace(/&times;/g, '×').replace(/&middot;/g, '·').includes(w)));
  const offF = load(now, ['loadProgress', 'renderProgressEarly', 'renderProgressEarlyLayout', 'reportStamp', 'formatDate', 'siteTime', 'layoutOn', 'metricTile', 'esc', 'attrEsc', 'rn'], scope({}));
  const oldF = load(old, ['loadProgress', 'renderProgressEarly', 'formatDate', 'siteTime', 'metricTile', 'esc', 'attrEsc', 'rn'], scope({}));
  const po = el('div'), pb = el('div');
  offF.loadProgress({ user_id: 9, progress_id: 9, status: 'progress_normal' }, po);
  oldF.loadProgress({ user_id: 9, progress_id: 9, status: 'progress_normal' }, pb);
  await new Promise((r) => setTimeout(r, 0)); await new Promise((r) => setTimeout(r, 0));
  check('A2t off: Progress equals fb1dd24', po.innerHTML === pb.innerHTML && po.innerHTML.length > 200);
}
{
  // rows 4, 5, 6: the steps' insides follow the drawing (pictures prove the look; these pin the structure)
  check('A2u Stage 1: three tiles across the width and the answers as a grid of cards',
    /\.is-layout \.hdlv2-st-row,\.hdlv2-detail-panel\.is-layout \.hdlv2-s3-stats\{display:grid;grid-template-columns:repeat\(auto-fit,minmax\(min\(190px,100%\),1fr\)\)/.test(layCss)
    && /\.is-layout \.hdlv2-st-list\{display:grid;grid-template-columns:repeat\(auto-fit,minmax\(min\(260px,100%\),1fr\)\)/.test(layCss));
  check('A2v What they chose: quote on the soft fill, "Focus" a bordered pill, scores at the drawn size',
    /\.is-layout \.hdlv2-why-hero\{[^}]*background:#f8f9fb/.test(layCss) && /\.is-layout \.hdlv2-lay-ab \.hdlv2-tab-new\{[^}]*border:1px solid #bfdbfe/.test(layCss)
    && /\.is-layout \.hdlv2-lay-ab \.hdlv2-score-val\{[^}]*font:600 15px(\/[\d.]+)? Poppins/.test(layCss));
  // Fix row G2 (planner's gate, 2026-12-13): the three levels stay as today's screen shows them, pills on their own
  // tinted fills with navy words; a mid answer never looks like a bad one (the drawing drew two levels alike).
  const base = take(now, 'injectStyles');
  const fill = (lvl) => (new RegExp('\\.hdlv2-score-answer\\.sev-' + lvl + ' \\{[^}]*background:(#[0-9a-f]{6})').exec(base) || [])[1];
  check('G2a Health data: a mid answer and a bad answer have different fills (' + fill('mid') + ' / ' + fill('low') + '), navy words',
    fill('mid') && fill('low') && fill('mid') !== fill('low') && fill('high') !== fill('mid')
    && !/\.hdlv2-score-answer\{background:none/.test(layCss) && !/\.hdlv2-score-answer\.sev-(mid|low)[^{]*\{color:#dc2626/.test(layCss));
  check('G2b the BMI number carries its level on the same tinted fills, never a red word',
    !/hdlv2-lay-num\.sev-(mid|low)[^{]*\{color:#dc2626/.test(layCss) && /\.hdlv2-lay-num\.sev-mid\{[^}]*background:#fffbeb/.test(layCss));
  // Fix row G1: a label never shrinks under its own words, so it cannot run over its value
  check('G1a Health data rows: the label keeps a floor width and wraps; no zero-basis label',
    !/score-row>span:first-child\{flex:1 1 0;min-width:0;\}/.test(layCss) && /score-row>span:first-child\{flex:1 1 auto;min-width:min\(7em,45%\);overflow-wrap:break-word;\}/.test(layCss));
  check('A2x Health data: groups in the drawn order, one grid, Health background a box in it',
    /lay \? colDefs\.reduce/.test(take(now, 'loadStage3')) && /lay && \(fh \|\| meds \|\| cond\)/.test(take(now, 'loadStage3')));
}

// Addendum 3: which of two CSS rules wins (weight, then order), read from the scripts' own style text
const spec = (sel) => {
  const s = sel.replace(/:not\(([^)]*)\)/g, ' $1 ').replace(/::[\w-]+/g, ' t ');
  return [(s.match(/#[\w-]+/g) || []).length, (s.match(/\.[\w-]+|\[[^\]]+\]|:(?!:)[\w-]+/g) || []).length,
    (s.replace(/\[[^\]]+\]|[.#:][\w-]+/g, ' ').match(/(^|[\s>+~])[a-z][\w-]*/gi) || []).length];
};
const more = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
const rules = (src) => [...src.matchAll(/'([^'{}]+)\{([^'}]*)\}/g)].flatMap((m) => m[1].split(/,(?![^(]*\))/)
  .map((sel) => ({ sel: sel.trim(), decl: Object.fromEntries(m[2].split(';').map((d) => d.split(':').map((x) => x.trim())).filter((d) => d[1]).map(([k, ...v]) => [k, v.join(':')])) })));
const subject = (sel) => sel.split(/\s*[\s>]\s*/).pop();
{
  // Addendum 3, row 1 (Quim's picture, 2026-12-13): the "⋯" list drew its items as V1's 36 px teal squares with the
  // words running over each other. Cause: on the real page the layout's styles sit in <head>, V2's own button styles
  // after them, and V1 prints its styles in <body>, later still; so an item rule must OUTWEIGH every rule that sizes
  // or paints the same button, a tie loses. The competitors are V1's rules as the page serves them (a3/b1-cascade.txt)
  // and V2's own, read from injectStyles. Checked for the buttons each kind of row moves into the list.
  // A rule reaches an item when its last part names only classes the item has (ancestors are taken to match).
  const reaches = (sel, cls, hover) => {
    const last = subject(sel);
    if (/:(focus|focus-visible|disabled|active)\b/.test(last) || (/:hover/.test(last) && !hover)) return false;
    const need = last.replace(/:hover/g, '').match(/\.[\w-]+/g) || [];
    return (need.length > 0 || last.replace(/:hover/g, '') === '*') && need.every((c) => cls.includes(c.slice(1)));
  };
  const V1 = [ // V1's printed rules that size or paint these buttons (body, after V2's sheets)
    ['.action-icon-btn', { display: 'inline-flex', 'justify-content': 'center', width: '36px', height: '36px', background: '#2D9596', color: '#ffffff', padding: '0' }],
    ['.action-icon-btn:hover', { background: '#247A7B', color: '#ffffff', transform: 'translateY(-1px)' }],
    ['.action-cell .action-icon-btn', { width: '32px', height: '32px' }],
    ['.action-icon-btn.delete-client-btn', { background: 'transparent', color: '#dc3545' }],
    ['.action-icon-btn.delete-client-btn:hover', { background: '#dc3545', color: '#ffffff' }],
  ].map(([sel, decl]) => ({ sel, decl, v1: true }));
  const V2 = rules(take(now, 'injectStyles')).filter((r) => /(\.action-icon-btn|\.hdlv2-delete-client-btn)(:hover)?$/.test(subject(r.sel)) || /\.action-icon-btn\.[\w-]+(:hover)?$/.test(subject(r.sel)));
  const MENU = rules(layCss).filter((r) => /hdlv2-lay-menu-list/.test(r.sel) && !/svg|badge|summary/.test(subject(r.sel)));
  const KINDS = {
    'V1 only': ['action-icon-btn message-btn', 'action-icon-btn view-tracker-btn', 'action-icon-btn details-btn', 'action-icon-btn delete-client-btn'],
    'V2 only and V1 with V2 data': ['action-icon-btn message-btn hdlv2-message-btn', 'action-icon-btn hdlv2-message-off hdlv2-btn-off', 'action-icon-btn hdlv2-progress-btn',
      'action-icon-btn details-btn', 'hdlv2-delete-client-btn', 'hdlv2-lay-pack'],
  };
  const red = (c) => /delete-client-btn/.test(c);
  for (const [kind, items] of Object.entries(KINDS)) {
    const lost = [];
    for (const item of items) {
      const cls = item.split(' ');
      for (const hover of [false, true]) {
        for (const prop of hover ? ['background', 'color', 'transform'] : ['display', 'justify-content', 'width', 'background', 'color', 'padding']) {
          // the winner: the heaviest rule; on a tie the later one (V1 after V2's base after the layout's)
          const all = [...MENU.map((r) => ({ ...r, at: 0 })), ...V2.map((r) => ({ ...r, at: 1 })), ...V1.map((r) => ({ ...r, at: 2 }))]
            .filter((r) => prop in r.decl && reaches(r.sel, cls, hover));
          if (!all.length) continue;
          const win = all.reduce((a, b) => (more(spec(b.sel), spec(a.sel)) > 0 || (!more(spec(b.sel), spec(a.sel)) && b.at >= a.at) ? b : a));
          const want = prop === 'color' ? (red(item) ? '#dc2626' : '#2c3e50') : null;
          if (win.at !== 0 || (want && win.decl[prop] !== want)) lost.push(`${cls.slice(-1)[0]}${hover ? ':hover' : ''} ${prop} → ${win.sel} {${win.decl[prop]}}`);
        }
      }
    }
    check(`A3a "⋯" (${kind}): every item's size, look and hover come from the menu's own rules, not V1's or the row's (${lost.length ? lost.slice(0, 3).join(' ; ') : 'none lost'})`, lost.length === 0);
  }
  check('A3b "⋯": an item is a full-width line of at least 40 px with its word, the icon beside it, the menu inside the window',
    MENU.some((r) => r.decl.display === 'flex' && r.decl.width === '100%' && r.decl['min-height'] === '40px')
    && /window\.innerWidth - l\.offsetWidth - 8/.test(take(now, 'placeLayoutMenu')) && /r\.bottom \+ 4 \+ l\.offsetHeight > window\.innerHeight/.test(take(now, 'placeLayoutMenu')));
}
{
  // Addendum 3, rows 2 and 4: what the sweep found under 40 px on the real page (a3/b2-sweep-before.txt). Each control
  // keeps its look; only the area that takes the press grows. Client Tools' rules live in the layout's styles, so with
  // the switch off Client Tools is today's.
  const F = fn(now, ON);
  const lead = F.renderLeadRowLayout(LEADS[0], true, false);
  const min40 = (sel) => new RegExp(sel.replace(/[.#()]/g, '\\$&') + '\\{[^}]*min-height:40px').test(layCss);
  check('A3c a new person\'s tick box is pressed through a 40 × 40 label around it (box 18 × 18 before)',
    /<label class="hdlv2-lay-hit"><input type="checkbox" class="hdlv2-aq-check"[^>]*><\/label>/.test(lead)
    && /\.hdlv2-lay-hit\{[^}]*min-width:40px;min-height:40px/.test(layCss));
  check('A3d "Select all" is at least 40 px tall (18 before)', min40('.hdlv2-aq-banner .hdlv2-aq-selectall'));
  check('A3e "View all consultations" is at least 40 px tall (20 before)', min40('.hdlv2-aq-banner .hdlv2-aq-alllink'));
  check('A3f Client Tools: its close button 40 × 40 (32 before) and its five tabs 40 px tall (38 before)',
    /#invite-client-popup \.invite-client-popup-close\{[^}]*min-width:40px;min-height:40px/.test(layCss) && min40('#hdlv2-popup-tabs button'));
  check('A3g the page foot\'s "Read guide" is at least 40 px tall (21 before)', min40('.hdlv2-pdt-help a'));
  check('A3h Client Tools: every field, list, button and fold at least 40 px (fields 36, colour 27, list 38, "Generate Link" 38, "Copy to Clipboard" 34, "Save Settings" 39, a lead\'s Upgrade / Reject 30, an invite\'s Resend 23 and × 19 × 20, "Advanced" 24 before)',
    /#invite-client-popup input:not\(\[type=checkbox\]\):not\(\[type=radio\]\):not\(\[type=hidden\]\),#invite-client-popup select,#invite-client-popup button\{min-height:40px;/.test(layCss)
    && /#invite-client-popup button\{min-width:40px;/.test(layCss) && /#invite-client-popup summary\{padding-block:8px;/.test(layCss));
  check('A3i Client Tools\' preview: "Q1", "Q5", "Result" 40 × 40 (15 × 15 before) and "Open real demo" 40 px tall (24 before)',
    /#hdlv2-preview-toggle a\{[^}]*min-width:40px;min-height:40px/.test(layCss) && min40('#invite-client-popup .hdlv2-ws-preview__demo'));
  check('A3j Client Tools\' Pending Leads: a lead\'s name and address wrap at narrow widths, never cut by an ellipsis (320 to 600 before)',
    /\.hdlv2-pl-row\{flex-wrap:wrap;/.test(layCss) && /\.hdlv2-pl-row>div:first-child>div\{white-space:normal!important;overflow-wrap:anywhere;/.test(layCss));
  // row 3: a "⋯" partly under the window's edge did not open: the browser scrolls a pressed button into view, and the
  // menu closed on any scroll. Now the open menu follows its button while the page scrolls, and closes when the
  // button leaves the window. Run as the page runs it, with a fake window and one open menu.
  {
    const ls = {}, fakeWin = { innerWidth: 1440, innerHeight: 900, addEventListener: (t, f) => { ls['w' + t] = f; } };
    const list = { offsetWidth: 220, offsetHeight: 174, style: {} };
    let top = 860;
    const sum = { getBoundingClientRect: () => ({ top, bottom: top + 40, right: 1340, left: 1300 }), focus() {} };
    const menu = { open: true, matches: (s) => /details\.hdlv2-lay-menu/.test(s), querySelector: (s) => (s === 'summary' ? sum : list) };
    const doc = { querySelectorAll: () => (menu.open ? [menu] : []), addEventListener: (t, f) => { ls['d' + t] = f; } };
    const M = load(now, ['bindLayoutMenus', 'placeLayoutMenu'], { window: fakeWin, document: doc, _layMenusBound: false });
    M.bindLayoutMenus();
    ls.dtoggle({ target: menu }); const first = list.style.top;
    top = 430; ls.wscroll();
    const followed = menu.open && list.style.top === '474px';
    top = 950; ls.wscroll();
    check(`A3l "⋯" at the window's edge: it opens above its button (${first}), follows it when the page scrolls (${followed}), closes when the button leaves the window (${!menu.open})`,
      first === '682px' && followed && !menu.open);
  }
  // Seen in the sweep's pictures: "V2 ONLY" still beside V2-only names. The layout's rule had the same weight as V2's
  // own and goes into the page first, so V2's own won (W5 read the rule's text only).
  {
    const tag = (src, want) => rules(src).filter((r) => /hdlv2-v2-only-row td\.client-name::after$/.test(r.sel) && (want === undefined || r.decl.content === want));
    const off = tag(layCss, 'none'), on = tag(take(now, 'injectStyles'));
    check('A3m "V2 ONLY" is off the names in the new layout: its rule outweighs V2\'s own (a tie loses: V2\'s sheet comes later)',
      off.length > 0 && on.length > 0 && off.every((r) => on.every((o) => more(spec(r.sel), spec(o.sel)) > 0)));
  }
  // row 4 (test c), from the real page's keyboard pass (a3/b3-keys-1440.txt): V1's "View Tracker" link inside "⋯" showed
  // outline 0 and Client Tools' controls none at all (heavier site rules win over a light ring rule)
  check('A3n the teal ring on every "⋯" item outweighs the site\'s and V1\'s focus rules, and Client Tools\' controls show it too',
    /details\.hdlv2-lay-menu>\.hdlv2-lay-menu-list>\*:focus-visible\{outline:2px solid #3d8da0;outline-offset:2px;\}/.test(layCss)
    && /#invite-client-popup :is\(button,a,input,select,textarea,summary\):focus-visible\{outline:2px solid #3d8da0;outline-offset:2px;\}/.test(layCss));
  // row 4 (test c): the keyboard as today; the real page's pass is a3/b3-keys-<width>.txt
  const menus = take(now, 'bindLayoutMenus');
  check('A3k keyboard: Escape closes "⋯" and puts the focus back on it; its items and the tick box keep the teal ring',
    /e\.key !== 'Escape'/.test(menus) && /querySelector\('summary'\)\.focus\(\)/.test(menus)
    && /\.hdlv2-lay-menu-list>\*:focus-visible[^{]*\{outline:2px solid #3d8da0/.test(layCss) && /\.hdlv2-aq-check:focus-visible \{ outline:2px solid #3d8da0/.test(take(now, 'injectStyles')));
}

{
  // Addendum 3, the planner's fix rows of 2026-12-13 (planner-gate.md, last section)
  const lay = take(now, 'layoutRow');
  check('M1 "⋯" items in plan 100\'s order: "Grant family pack" goes in before "Remove from your list", its word lined up with the others (no picture, so the picture\'s room is kept)',
    /var del = list\.querySelector\('\.delete-client-btn, \.hdlv2-delete-client-btn'\)/.test(lay) && /insertAdjacentHTML\('beforebegin'/.test(lay)
    && /details\.hdlv2-lay-menu>\.hdlv2-lay-menu-list>\.hdlv2-lay-pack\{padding-left:36px;\}/.test(layCss)
    && layCss.indexOf('.hdlv2-lay-pack{padding-left') > layCss.indexOf("details.hdlv2-lay-menu>.hdlv2-lay-menu-list>*{"));
  const cfg = take(dashNow, 'configTabContent');
  const ids = (/<input type="file" id="hdlv2-logo-file" aria-labelledby="([^"]+)"/.exec(cfg) || [])[1] || '';
  check('CT1 Client Tools\' logo field has a spoken name: it points at the visible "Your Logo" line and its "Click to upload" line (' + (ids || 'none') + ')',
    ids.split(' ').length === 2 && ids.split(' ').every((id) => new RegExp('id="' + id + '"').test(cfg)) && /id="hdlv2-logo-heading"[^>]*>Your Logo /.test(cfg));
  check('CT2 after a save, good or failed, the button reads "Save Settings" again (today\'s own word; "Save Configuration" nowhere)',
    !/Save Configuration/.test(dashNow) && (take(dashNow, 'saveConfig').match(/btn\.textContent = 'Save Settings'/g) || []).length >= 2);
}

console.log(`\nPASS=${pass} FAIL=${fail}`);
process.exit(fail ? 1 : 0);
