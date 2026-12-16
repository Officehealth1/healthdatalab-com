// Plan 82: the practitioner's record works and reads right (hdlv2-client-list-enhance.js, hdlv2-flight-plan.js).
// Runs the real functions taken out of the files, with a small fake page; names the files do not hold
// resolve to stubs. Switch-off output is compared with the same functions at d92ddb8 (LIVE's file).
//   node tests/record-journey/test-record-journey.mjs
process.env.TZ = 'Asia/Manila'; // the viewer's clock: eight hours ahead of a site on UTC (Story 6)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ENH = 'hdl-longevity-v2/assets/js/hdlv2-client-list-enhance.js';
const FP = 'hdl-longevity-v2/assets/js/hdlv2-flight-plan.js';
const BASE = 'd92ddb8';
const now = fs.readFileSync(path.join(here, '../../../', ENH), 'utf8');
const old = execFileSync('git', ['-C', here, 'show', BASE + ':' + ENH], { encoding: 'utf8' });
const fpNow = fs.readFileSync(path.join(here, '../../../', FP), 'utf8');
const fpOld = execFileSync('git', ['-C', here, 'show', BASE + ':' + FP], { encoding: 'utf8' });
let pass = 0, fail = 0;
const check = (label, ok) => { ok ? pass++ : fail++; console.log((ok ? '  PASS  ' : '  FAIL  ') + label); };

function take(src, name) {
  const at = src.indexOf('function ' + name + '(');
  if (at < 0) return '';
  let i = src.indexOf('{', at), depth = 0;
  for (; i < src.length; i++) { if (src[i] === '{') depth++; else if (src[i] === '}' && --depth === 0) break; }
  return src.slice(at, i + 1);
}
// The named functions in one scope; any other free name is looked up in `scope`, then the real globals,
// then a stub that returns ''.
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
const flush = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
function later() { let res; const p = new Promise((r) => { res = r; }); p.resolve = res; return p; }

// ── A small fake page: innerHTML strings, appended children, and a cached stand-in for each queried part ──
const ROOT = el('html');
function el(tag) {
  const e = {
    tagName: tag, children: [], parentNode: null, _html: '', _virt: {}, attrs: {}, dataset: {}, style: {}, ls: {},
    textContent: '', disabled: false, className: '',
    classList: { set: new Set(), add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); }, contains(c) { return this.set.has(c); }, toggle(c, on) { (on === undefined ? !this.set.has(c) : on) ? this.set.add(c) : this.set.delete(c); } },
    set innerHTML(v) { this.children.forEach((ch) => { ch.parentNode = null; }); this.children = []; Object.values(this._virt).forEach((x) => { x.parentNode = null; }); this._virt = {}; this._html = String(v); },
    get innerHTML() { return this._html + this.children.map((ch) => '<' + ch.tagName + '>' + ch.innerHTML + '</' + ch.tagName + '>').join(''); },
    appendChild(ch) { if (ch.parentNode) ch.parentNode.removeChild(ch); ch.parentNode = this; this.children.push(ch); return ch; },
    insertBefore(ch) { return this.appendChild(ch); },
    removeChild(ch) { this.children = this.children.filter((x) => x !== ch); ch.parentNode = null; },
    remove() { if (this.parentNode) this.parentNode.removeChild(this); },
    get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === ROOT; },
    setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
    removeAttribute(k) { delete this.attrs[k]; }, hasAttribute(k) { return k in this.attrs; },
    addEventListener(t, f) { this.ls[t] = f; },
    closest() { return null; },
    querySelectorAll(sel) { const x = this.querySelector(sel); return x ? [x] : []; },
    querySelector(sel) {
      const cls = sel.replace(/^[a-z]*\./, '').replace(/^\[([a-z-]+)="([^"]+)"\]$/, '$1="$2"');
      if (this._html.indexOf(cls) !== -1) {
        if (!this._virt[sel]) { const v = el('part'); v.parentNode = this; this._virt[sel] = v; }
        return this._virt[sel];
      }
      for (const ch of this.children) { const x = ch.querySelector(sel); if (x) return x; }
      return null;
    },
    click() { if (this.ls.click) this.ls.click(); },
  };
  return e;
}
function page(extra = {}) {
  const toasts = [], downloads = [];
  const document = { createElement: (t) => el(t), body: el('body'), head: el('head'), getElementById: () => null };
  ROOT.appendChild(document.body);
  const CFG = Object.assign({ nonce: 'n', api_base: '/api', report_names: { paid: 'Longevity Report', consultation: 'Comprehensive Report' } }, extra.cfg || {});
  const window = { hdlv2_client_enhance: CFG, HDLV2UI: { toast: (m, t) => toasts.push([m, t]) }, Chart: function () {}, dispatchEvent() {}, crypto: { randomUUID: () => 'k' } };
  return { toasts, downloads, scope: Object.assign({ CFG, window, document, _fnJobs: {}, HDLV2Loading: { skeleton: (k) => '<i class="skel-' + k + '"></i>' }, CustomEvent: function () {}, setTimeout: (f) => { Promise.resolve().then(f); return 0; } }, extra.scope || {}) };
}
const LOADERS = ['loadTab', 'loadProgress', 'loadStage1', 'loadStage2', 'loadStage3', 'loadFinal', 'loadFlightNotes', 'loadPaid',
  'downloadFlightNotes', 'fnPollJob', 'fnFetchAndDownload', 'fnJobStatusUrl', 'fnError', 'fnReset', 'fnTriggerDownload', 'fnResume',
  'reportRecordKey', 'reportTabSig', 'deriveJourneyState', 'esc', 'attrEsc', 'rn'];
const CLIENT = () => ({ user_id: 5, progress_id: 9, status: 'awaiting_consult', name: 'E2E 1211 R1' });

// ── (a) Story 1: a late answer never replaces the tab on screen ──
console.log('(a) Story 1: late answers');
for (const [tab, word] of [['progress', 'No progress data yet'], ['stage1', 'Stage 1 data not available'], ['stage2', 'WHY yet'], ['stage3', 'form yet'], ['final', 'generated yet']]) {
  const record = later(), effort = later();
  const P = page({ scope: { fetchClientRecord: () => record, fetchEffortOutcomes: () => effort, renderProgressJourneyState: () => '' } });
  const F = load(now, LOADERS, P.scope);
  const content = el('div'); ROOT.appendChild(content);
  const c = CLIENT();
  F.loadTab(tab, c, content);
  F.loadTab('flight-notes', c, content);
  record.resolve({}); effort.resolve({ adherence: [], outcomes: [] });
  await flush();
  check('A ' + tab + ' answers after Flight Notes is shown: Flight Notes stays', content.innerHTML.includes('Flight Consultation Notes') && !content.innerHTML.includes(word));
}

console.log('(a) Story 1: the Flight Notes wait');
function fnPage(jobStatus) {
  const effort = later(), first = later(), calls = [];
  const P = page({ scope: { fetchClientRecord: () => later(), fetchEffortOutcomes: () => effort, renderProgressJourneyState: () => '',
    fetch: (url) => {
      calls.push(url);
      const body = url.includes('/jobs/') ? { status: jobStatus }
        : (calls.filter((u) => u.includes('/flight-notes/pdf')).length === 1 ? null : { pdf_url: 'https://pdf.test/f.pdf', filename: 'f.pdf' });
      if (body === null) return first.then((b) => ({ ok: true, json: () => Promise.resolve(b) }));
      return Promise.resolve({ ok: true, json: () => Promise.resolve(body) });
    } } });
  P.scope.document.createElement = (t) => { const e = el(t); if (t === 'a') e.click = () => P.downloads.push(e.href); return e; };
  return { P, effort, first, calls, F: load(now, LOADERS, P.scope) };
}
{
  const { P, effort, first, F } = fnPage('completed');
  const content = el('div'); ROOT.appendChild(content);
  const c = CLIENT();
  F.loadTab('progress', c, content);
  F.loadTab('flight-notes', c, content);
  content.querySelector('.hdlv2-fn-btn').click();
  effort.resolve({ adherence: [], outcomes: [] }); // Progress answers late, while the PDF is being made
  await flush();
  first.resolve({ queued: true, job_id: 7 });
  await flush();
  check('A6 Progress answering during the wait: the file still arrives', P.downloads.length === 1 && P.downloads[0] === 'https://pdf.test/f.pdf');
}
{
  const { P, first, F } = fnPage('completed');
  const content = el('div'); ROOT.appendChild(content);
  const c = CLIENT(); c.user_id = 6;
  F.loadTab('flight-notes', c, content);
  content.querySelector('.hdlv2-fn-btn').click();
  F.loadTab('stage1', c, content); // the practitioner leaves the tab
  first.resolve({ queued: true, job_id: 7 });
  await flush();
  F.loadTab('flight-notes', c, content); // and comes back
  const btn = content.querySelector('.hdlv2-fn-btn');
  check('A7 coming back to Flight Notes during the wait: the button shows "Preparing PDF…"', btn && btn.classList.contains('is-loading') && btn.disabled === true);
  await flush();
  check('A8 …and the file arrives', P.downloads.length === 1);
}
{
  // Found in the walk (t7-walk.txt step 6): back on the tab BEFORE the first answer, the wait was lost.
  const { P, first, F } = fnPage('completed');
  const content = el('div'); ROOT.appendChild(content);
  const c = CLIENT(); c.user_id = 8;
  F.loadTab('flight-notes', c, content);
  content.querySelector('.hdlv2-fn-btn').click();
  F.loadTab('stage1', c, content);
  F.loadTab('flight-notes', c, content); // back while the first answer is still on its way
  const btn = content.querySelector('.hdlv2-fn-btn');
  check('A10 back before the first answer: the button shows "Preparing PDF…"', btn && btn.classList.contains('is-loading') && btn.disabled === true);
  first.resolve({ queued: true, job_id: 7 });
  await flush();
  check('A11 …and the file arrives on the new button', P.downloads.length === 1 && !btn.classList.contains('is-loading'));
}
{
  const { P, first, F } = fnPage('failed');
  const content = el('div'); ROOT.appendChild(content);
  const c = CLIENT(); c.user_id = 7;
  F.loadTab('flight-notes', c, content);
  content.querySelector('.hdlv2-fn-btn').click();
  first.resolve({ queued: true, job_id: 7 });
  await flush();
  const line = content.querySelector('.hdlv2-fn-status');
  check('A9 a failed job: a plain line on the card says so', !!line && /could not be generated/.test(line.textContent));
}

// ── (b) Story 2: the lead button says what it does ──
console.log('(b) Story 2: lead words');
const LEAD = { id: 41, visitor_name: 'Ann Lee', visitor_email: 'ann@test', rate_of_ageing: 1.06, created_at: '' };
const ROWS = ['renderPendingLeadAQRow', 'buildPendingLeadDetailHTML', 'bulkBarHtml', 'esc', 'attrEsc', 'rn', 'siteTime'];
const rowScope = (on) => Object.assign(page({ cfg: { record_journey: on, site_utc_offset_min: 0 } }).scope, { _openPendingDetails: {}, _selectedLeads: { 41: true } });
// esc() needs a browser's text serialisation.
const textDoc = { createElement: () => { let t = ''; return { set textContent(v) { t = String(v); }, get innerHTML() { return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); } }; } };
const onS = Object.assign(rowScope(true), { document: textDoc }), offS = Object.assign(rowScope(false), { document: textDoc });
const ON = load(now, ROWS, onS), OFF = load(now, ROWS, offS), OLD = load(old, ROWS, Object.assign(rowScope(false), { document: textDoc }));
const rowOn = ON.renderPendingLeadAQRow(LEAD, true);
check('B1 switch on: the button reads "Upgrade to Longevity Report"', />Upgrade to Longevity Report<\/button>/.test(rowOn) && !/>Confirm<\/button>/.test(rowOn));
check('B2 switch on: the detail sentence', ON.buildPendingLeadDetailHTML(LEAD).includes('Not a client yet. Upgrade to create their account and send their Longevity Report link.'));
check('B3 switch on: "Upgrade selected (1)"', /Upgrade selected \(1\)/.test(ON.bulkBarHtml(1)));
check('B4 the busy word and the bulk question follow the switch (source)', now.includes("'Upgrading…'") && now.includes("' leads to the ' + rn('paid', 'Full Report') + '? Each one gets their link by email.'") && now.includes("'Upgrading '"));
// Plan 87 restyles the row's buttons (inline styles); the words, controls and their order stay pinned to the base.
const noStyle = (h) => h.replace(/ style="[^"]*"/g, '');
check('B5 switch off: the row is exactly as at ' + BASE + ' (inline styles aside: plan 87)', noStyle(OFF.renderPendingLeadAQRow(LEAD, true)) === noStyle(OLD.renderPendingLeadAQRow(LEAD, true)));
check('B6 switch off: the detail and the bulk bar are exactly as at ' + BASE, OFF.buildPendingLeadDetailHTML(LEAD) === OLD.buildPendingLeadDetailHTML(LEAD) && OFF.bulkBarHtml(1) === OLD.bulkBarHtml(1));

// ── (c) Story 3: the practitioner is told it worked ──
console.log('(c) Story 3: after the click');
for (const [body, want, kind] of [
  [{ success: true, form_token: 't', email_sent: true }, 'Ann is now a client. Their link was sent.', 'success'],
  [{ success: true, form_token: 't', email_sent: false }, 'Ann is now a client. Their email could not be sent: use Resend link on their row.', 'error'],
]) {
  const P = page({ cfg: { record_journey: true } });
  Object.assign(P.scope, { state: { pendingLeads: [LEAD] }, _queuePendingActioning: {}, pollNow() {},
    fetch: () => Promise.resolve({ ok: true, json: () => Promise.resolve(body) }) });
  const F = load(now, ['doQueuePendingAction', 'upgradedMessage', 'rn'], P.scope);
  const row = el('li'); row.querySelectorAll = () => [];
  F.doQueuePendingAction({ closest: () => row }, 'confirm', 41);
  await flush();
  check('C email_sent ' + body.email_sent + ': "' + want + '"', P.toasts.some(([m, t]) => m === want && t === kind));
}

// ── (d) Story 4: the tabs follow the client's journey ──
console.log('(d) Story 4: the tab strip');
const TABS = ['tabStripHtml', 'recordTabs', 'openingTab', 'tabHtml', 'deriveJourneyState', 'esc', 'rn'];
const tOn = load(now, TABS, Object.assign(page({ cfg: { record_journey: true } }).scope, { document: textDoc }));
const tOff = load(now, TABS, Object.assign(page({ cfg: { record_journey: false } }).scope, { document: textDoc }));
const keys = (html) => [...html.matchAll(/data-tab="([^"]+)"/g)].map((m) => m[1]);
// A tab with a short label (Addendum 1, A4) shows its full name here.
const labels = (html) => [...html.replace(/<span class="hdlv2-tab-short"[^>]*>[^<]*<\/span>/g, '').replace(/<span class="hdlv2-tab-full">([^<]*)<\/span>/g, '$1')
  .matchAll(/<button[^>]*>(?:<span[^>]*>.*?<\/span>)?([^<]*)<\/button>/g)].map((m) => m[1]);
const consultC = { status: 'awaiting_consult' };
const stripOn = tOn.tabStripHtml ? tOn.tabStripHtml(consultC, 'consultation') : '';
check('D1 switch on: keys in the client\'s order', keys(stripOn).join() === 'stage1,paid,flight-notes,consultation,final,flight-plan,progress');
check('D2 switch on: labels, the report names through rn()', labels(stripOn).join(' · ') === 'Stage 1 · Longevity Report · Flight Notes · Consultation · Comprehensive Report · Weekly Flight Plan · Progress');
check('D3 every tab is role="tab"; only the opened one is aria-selected="true"', (stripOn.match(/role="tab"/g) || []).length === 7
  && (stripOn.match(/aria-selected="true"/g) || []).length === 1 && /data-tab="consultation"[^>]*aria-selected="true"/.test(stripOn));
const dotOf = (html, key) => (new RegExp('data-tab="' + key + '"[^>]*aria-label="[^",]*, ([a-z ]+)"').exec(html) || [])[1];
check('D4 the paid report\'s dot: done only when the WHY and the form are done', tOn.tabStripHtml && dotOf(tOn.tabStripHtml({ status: 'awaiting_consult' }), 'paid') === 'done'
  && dotOf(tOn.tabStripHtml({ status: 'stage3_in_progress' }), 'paid') === 'current step' && dotOf(tOn.tabStripHtml({ status: 'not_started' }), 'paid') === 'pending');
check('D5 the record opens on the current step', tOn.openingTab && tOn.openingTab({ status: 'awaiting_consult' }) === 'consultation' && tOn.openingTab({ status: 'low_data' }) === 'paid' && tOn.openingTab({ status: 'progress_normal', has_final_report: 1 }) === 'progress');
check('D6 switch off: the record opens on Progress, as today', tOff.openingTab && tOff.openingTab({ status: 'awaiting_consult' }) === 'progress');
// The base strip, rebuilt from d92ddb8's own lines and its own tabHtml.
const navAt = old.indexOf("'<nav class=\"hdlv2-detail-tabs\" role=\"tablist\">',");
const navEnd = old.indexOf("'</nav>',", navAt) + "'</nav>',".length;
const OT = load(old, ['tabHtml', 'deriveJourneyState', 'esc'], { document: textDoc });
const baseStrip = (c) => new Function('tabHtml', 'dots', 'return [' + old.slice(navAt, navEnd) + "].join('');")(OT.tabHtml, OT.deriveJourneyState(c));
for (const st of ['not_started', 'low_data', 'stage3_in_progress', 'awaiting_consult', 'progress_normal']) {
  const c = { status: st, has_final_report: st === 'progress_normal' ? 1 : 0 };
  check('D7 switch off (' + st + '): the strip is exactly as at ' + BASE, tOff.tabStripHtml && tOff.tabStripHtml(c, 'progress') === baseStrip(c));
}
check('D8 the paid report\'s tab draws the WHY block above the form block (source)', /function loadPaid\(c, target\)[\s\S]{0,900}loadStage2\(c, why\)[\s\S]{0,200}loadStage3\(c, form\)/.test(now));
// Plan 87: loadStage2 now writes attrEsc in its attributes and palette colours in its tag; D9 holds its purpose, the
// caption, word for word against the base.
const caption = (src) => (take(src, 'loadStage2').match(/hdlv2-consult-caption[^\n]*/g) || []).join('\n');
check('D9 the WHY tab\'s caption is untouched (pinned by tests/single-form)', caption(now) !== '' && caption(now) === caption(old));
check('D10 the poll refresher knows the paid report\'s tab', /tab === 'paid'/.test(take(now, 'reportRecordKey')) && /stage2[\s\S]*stage3/.test(take(now, 'reportTabSig')));

// The other stage words on the list follow the same names (facts § 1).
const W = ['stepLabel', 'renderV2Assessment', 'rn', 'esc', 'uiIcon'];
const wOn = load(now, W, Object.assign(page({ cfg: { record_journey: true } }).scope, { document: textDoc }));
const wOff = load(now, W, page({ cfg: { record_journey: false } }).scope);
const wOld = load(old, W, page().scope);
const STATUSES = ['not_started', 'low_data', 'awaiting_why_release', 'stage3_in_progress', 'awaiting_consult', 'active', 'progress_normal', 'needs_attention', 'inactive', 'x'];
// Plan 87 T5: the typed tick and warning sign became inline icons (the warning moved beside the label); the
// words are pinned to the base with the icons read back as the glyphs they replaced.
const glyphs = (h) => String(h).replace(/ <svg class="hdlv2-ico"[\s\S]*?<\/svg>/g, ' &#10003;');
check('D11 switch off: the row\'s step label and assessment badge are exactly as at ' + BASE + ' (icons for glyphs: plan 87)', STATUSES.every((st) => (wOff.stepLabel({ status: st }) + (st === 'needs_attention' ? ' ⚠' : '')) === wOld.stepLabel({ status: st }) && glyphs(wOff.renderV2Assessment({ status: st })) === wOld.renderV2Assessment({ status: st })));
check('D12 switch on: no "WHY" or "Form" step; the paid report is named', STATUSES.every((st) => !/\bWHY\b|\bForm\b/.test(wOn.stepLabel({ status: st }) + wOn.renderV2Assessment({ status: st })))
  && wOn.stepLabel({ status: 'low_data' }) === 'Longevity Report' && /Longevity Report <svg class="hdlv2-ico"/.test(wOn.renderV2Assessment({ status: 'awaiting_consult' })));
// Plan 87 F3: the tooltip now takes recordTabs' names (F3b proves the words); D13 reads that it does.
check('D13 switch on: the two queue heads drop "WHY" and "form", and the dots\' tooltip takes the record\'s tab names (source)',
  /if \(CFG\.record_journey\) \{\s*groups\.release_why\.label = rn\('paid', 'Full Report'\) \+ ': ready to open the form';\s*groups\.awaiting_consult\.label = rn\('paid', 'Full Report'\) \+ ': ready to record consultation';/.test(now)
  && /CFG\.record_journey\s*\? recordTabs\(c\)/.test(take(now, 'injectMiniStages')));

// ── (e) Story 5, script part: the flight plan's empty state ──
console.log('(e) Story 5: the Weekly Flight Plan before any plan');
const empty = (src, forP) => { const root = { innerHTML: '' }; new Function('root', 'forPractitioner', take(src, 'renderEmpty') + '\nrenderEmpty();')(root, forP); return root.innerHTML; };
const pEmpty = empty(fpNow, true);
check('E1 the practitioner\'s copy: "No weekly plan yet." and the first one comes after the final report', /No weekly plan yet\./.test(pEmpty) && /The first one is made after the final report\./.test(pEmpty));
check('E2 the practitioner\'s copy: no "your", no emoji', !/\byour\b/i.test(pEmpty) && !/\ud83d|\\ud83d/.test(pEmpty));
check('E3 the client\'s copy: exactly as at ' + BASE, empty(fpNow, false) === empty(fpOld, false));
check('E4 the record mounts it with the viewer named, behind the switch', /for_practitioner: !!CFG\.record_journey/.test(take(now, 'loadFlightPlan')) && /opts\.for_practitioner/.test(fpNow));

// ── (f) Story 6: "3m ago" means three minutes ──
console.log('(f) Story 6: ages');
const pad = (n) => String(n).padStart(2, '0');
const siteStr = (ms) => { const d = new Date(ms); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) + ' ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ':' + pad(d.getUTCSeconds()); };
const three = siteStr(Date.now() - 3 * 60000);
check('F1 a lead three minutes old on a UTC site, viewer on Manila time: "3m ago"', ON.renderPendingLeadAQRow(Object.assign({}, LEAD, { created_at: three }), false).includes('3m ago'));
const D = load(now, ['siteTime', 'formatDate', 'stampStalledAttrs'], page({ cfg: { site_utc_offset_min: 60 } }).scope);
check('F2 the site\'s offset is applied: 10:00 on a UTC+1 site is 09:00 UTC', D.siteTime && D.siteTime('2026-12-11 10:00:00').toISOString() === '2026-12-11T09:00:00.000Z');
const row = { dataset: {} };
if (D.stampStalledAttrs) D.stampStalledAttrs(row, { latest_event_at: '2026-12-11 10:00:00' });
check('F3 the stalled filter reads the same clock', row.dataset.stalledLast === String(Date.UTC(2026, 11, 11, 9)));
check('F4 a date with no time is the site\'s midnight; a time with its own zone is read as it says', D.siteTime && D.siteTime('2026-12-07').getTime() === Date.UTC(2026, 11, 6, 23) && D.siteTime('2026-12-07T10:00:00Z').toISOString() === '2026-12-07T10:00:00.000Z');

// ── (h) Story 8: a finished client's row shows real dates ──
console.log('(h) Story 8: row cells');
const R = load(now, ['fillV2EntryCells', 'v2EntryText', 'formatDate', 'siteTime'], page({ cfg: { site_utc_offset_min: 0 } }).scope);
const cell = () => ({ textContent: '' });
const cells = { first: cell(), last: cell(), total: cell() };
const mrow = { dataset: { total: '0' }, querySelectorAll: (s) => (s === 'td.date-cell' ? [cells.first, cells.last] : []), querySelector: (s) => (s === 'td.total-cell' ? cells.total : null) };
const done = { v2_first_event_at: '2026-11-02 04:00:00', latest_event_at: '2026-11-03 05:00:00', v2_total_stages: 3 };
if (R.fillV2EntryCells) R.fillV2EntryCells(mrow, done);
check('H1 V1 total 0, V2 values: the three cells are filled', /2026|ago|Today|Yesterday/.test(cells.first.textContent) && /2026|ago|Today|Yesterday/.test(cells.last.textContent) && cells.total.textContent === '3');
const v1 = { dataset: { total: '4' }, querySelectorAll: mrow.querySelectorAll, querySelector: mrow.querySelector };
cells.first.textContent = 'Nov 1, 2026';
if (R.fillV2EntryCells) R.fillV2EntryCells(v1, done);
check('H1b the column sort follows the cells shown', mrow.dataset.firstEntry === '2026-11-02 04:00:00' && mrow.dataset.lastEntry === '2026-11-03 05:00:00' && mrow.dataset.total === '3');
check('H2 a client with V1 entries keeps V1\'s cells', cells.first.textContent === 'Nov 1, 2026');
check('H3 enhanceMatchedRows calls it for each matched row', /fillV2EntryCells\(row, c\)/.test(take(now, 'enhanceMatchedRows')));

// ── (i) Story 9: the box does not claim what it has not loaded ──
console.log('(i) Story 9: the "What needs you today" box');
{
  const P = page();
  const parent = el('div'); const table = el('table'); parent.appendChild(table);
  table.closest = () => null;
  Object.assign(P.scope, { state: { table, actionQueueEl: null, freshnessEl: null }, ensureBannerStyles() {}, toggleActionQueue() {} });
  const S = load(now, ['mountActionQueueShell', 'esc'], Object.assign(P.scope, { document: Object.assign(P.scope.document, { createElement: (t) => el(t) }) }));
  S.mountActionQueueShell();
  const wrap = P.scope.state.actionQueueEl;
  check('I1 before the first answer: a skeleton in the box', !!wrap && /skel-list/.test(wrap.innerHTML));
  check('I2 before the first answer: no "Updated just now"', !!wrap && !/Updated just now/.test(wrap.innerHTML));
}

// ── (j) switch off = today ──
console.log('(j) switch off = today (also B5, B6, D6, D7, E3; the cards in scenario-cards.php)');
check('J1 the record\'s switch reaches the script through the config', /'record_journey'\s*=>/.test(fs.readFileSync(path.join(here, '../../includes/sprint-4/class-hdlv2-practitioner-dashboard.php'), 'utf8')));

// ── (k) Addendum 1: no dead control (A1), a tile never stays "—" for good (A2), step names and short tabs (A4) ──
console.log('(k) Addendum 1');
const QB = ['renderActionQueueButton', 'openingTab', 'recordTabs', 'deriveJourneyState', 'esc', 'attrEsc', 'rn'];
const qOn = load(now, QB, Object.assign(page({ cfg: { record_journey: true } }).scope, { document: textDoc }));
const qOff = load(now, QB, Object.assign(page({ cfg: { record_journey: false } }).scope, { document: textDoc }));
const tabKeys = (F) => F.recordTabs({ status: 'needs_attention', has_final_report: 1 }).filter(Boolean).map((t) => t[0]);
const keysOn = tabKeys(qOn), keysOff = tabKeys(qOff);
const asked = [...now.matchAll(/data-tab="([a-z0-9-]+)"\]/g)].map((m) => m[1]);
check('K1 every tab a selector asks for is a key of the tab table, switch on and off (' + [...new Set(asked)].join(',') + ')',
  asked.length > 0 && asked.every((k) => keysOn.includes(k) && keysOff.includes(k)));
const attn = { user_id: 5, status: 'needs_attention', has_final_report: 1 };
const btnTab = (html) => (/data-tab="([^"]+)"/.exec(html) || [])[1];
for (const [F, ks, side] of [[qOn, keysOn, 'on'], [qOff, keysOff, 'off']]) {
  check('K2 switch ' + side + ': "View timeline"/"Open record" and the six-week "Open" ask for a tab that exists',
    ks.includes(btnTab(F.renderActionQueueButton('view_timeline', attn))) && btnTab(F.renderActionQueueButton('fc_review', attn)) === 'progress');
}
check('K3 switch on: the attention button reads "Open record" and opens the step that waits', />Open record<\/button>/.test(qOn.renderActionQueueButton('view_timeline', attn))
  && btnTab(qOn.renderActionQueueButton('view_timeline', attn)) === qOn.openingTab(attn) && qOn.openingTab(attn) === 'flight-plan');
check('K4 switch off: "View timeline" lands on Progress, as today', />View timeline<\/button>/.test(qOff.renderActionQueueButton('view_timeline', attn)) && btnTab(qOff.renderActionQueueButton('view_timeline', attn)) === 'progress');
check('K5 the expand handler opens the tab the button names, and does not reload a tab already shown (source)',
  /getAttribute\('data-tab'\)/.test(take(now, 'bindActionQueueButtons')) && /classList\.contains\('current'\)/.test(take(now, 'bindActionQueueButtons')) && !/data-tab="timeline"/.test(now));

// A2: the four tiles are skeletons while loading; a failed request says so.
function snapPanel() {
  const tiles = {};
  for (const k of ['rate', 'adh', 'weeks', 'next']) tiles[k] = { v: { innerHTML: '', textContent: '' }, s: { innerHTML: '', textContent: '' } };
  const tileOf = (k) => ({ querySelector: (q) => (q === '.hdlv2-snap-tile-value' ? tiles[k].v : tiles[k].s) });
  const mount = { querySelector: (q) => { const m = /data-snap="([a-z]+)"/.exec(q); return m ? tileOf(m[1]) : null; }, insertAdjacentHTML() {}, previousElementSibling: null };
  return { tiles, panel: { querySelector: (q) => (q === '[data-snapshot-mount]' ? mount : null) } };
}
{
  const S = load(now, ['renderSnapshotShell', 'snapshotTile', 'esc'], Object.assign(page().scope, { document: textDoc }));
  const shell = S.renderSnapshotShell();
  check('K6 the four tiles open as skeletons, not "—"', (shell.match(/skel-inline/g) || []).length === 4 && !/>—</.test(shell));
  const { tiles, panel } = snapPanel();
  const M = load(now, ['mountSnapshot', 'redflagBannerHtml', 'esc', 'rn'], Object.assign(page().scope, { fetchClientRecord: () => Promise.resolve(null), fetchEffortOutcomes: () => Promise.resolve(null), bindFlagMark() {} }));
  M.mountSnapshot({ user_id: 5, progress_id: 9, status: 'awaiting_consult' }, panel);
  await flush();
  const said = (k) => tiles[k].s.textContent;
  check('K7 both requests fail: every tile says it could not load, none is left blank', ['rate', 'adh', 'weeks', 'next'].every((k) => /could not load/i.test(said(k)) && (tiles[k].v.textContent || tiles[k].v.innerHTML)));
}
check('K8 switch on: no "WHY", "Form" or "Final" stands alone as a step word on the record (source: tile, release banner, final card)',
  /CFG\.record_journey \? rn\('paid', 'Full Report'\) \+ ' done' : 'Form complete'/.test(take(now, 'mountSnapshot'))
  && /CFG\.record_journey \? rn\('paid', 'Full Report'\) \+ ' form opened' : 'WHY released'/.test(take(now, '_doReleaseWhy'))
  && /CFG\.record_journey \? 'Client copy' : 'Final client report'/.test(take(now, 'loadFinal')));

// A4: short labels where the strip is narrow; full names in title and aria-label; one line.
const stripK = tOn.tabStripHtml({ status: 'awaiting_consult' }, 'consultation');
const tabOf = (html, key) => (new RegExp('<button[^>]*data-tab="' + key + '"[\\s\\S]*?</button>').exec(html) || [''])[0];
check('K9 switch on: "Longevity", "Comprehensive", "Weekly plan" as short labels beside the full names',
  /hdlv2-tab-full">Longevity Report<\/span><span class="hdlv2-tab-short" aria-hidden="true">Longevity</.test(tabOf(stripK, 'paid'))
  && /hdlv2-tab-full">Comprehensive Report<\/span><span class="hdlv2-tab-short" aria-hidden="true">Comprehensive</.test(tabOf(stripK, 'final'))
  && /hdlv2-tab-full">Weekly Flight Plan<\/span><span class="hdlv2-tab-short" aria-hidden="true">Weekly plan</.test(tabOf(stripK, 'flight-plan'))
  && !/hdlv2-tab-short/.test(tabOf(stripK, 'stage1') + tabOf(stripK, 'flight-notes') + tabOf(stripK, 'consultation') + tabOf(stripK, 'progress')));
check('K10 each tab\'s title and aria-label carry the full name', /title="Longevity Report, done" aria-label="Longevity Report, done"/.test(tabOf(stripK, 'paid'))
  && /aria-label="Weekly Flight Plan, pending"/.test(tabOf(stripK, 'flight-plan')));
check('K11 switch on: the strip is one line that scrolls, short labels under a container query; off: no short labels',
  /<nav class="hdlv2-detail-tabs is-journey" role="tablist">/.test(stripK)
  && /'\.hdlv2-detail-tabs\.is-journey \{[^']*flex-wrap:nowrap;[^']*overflow-x:auto;[^']*container-type:inline-size;/.test(now)
  && /@container \(max-width: \d+px\) \{ \.hdlv2-detail-tabs\.is-journey \.hdlv2-tab-full \{ display:none; \}/.test(now)
  && !/hdlv2-tab-short|is-journey/.test(tOff.tabStripHtml({ status: 'awaiting_consult' }, 'progress')));

// A2 faults found in the walk (t7-a2-tabs.txt): the Consultation tab offered "Record consultation" before the form was
// done; the client's check-ins showed nowhere (loadCheckins had no tab since v0.24.0).
for (const [on, st, wantLine] of [[true, 'low_data', true], [true, 'stage3_in_progress', true], [true, 'awaiting_consult', false], [false, 'low_data', false]]) {
  const P = page({ cfg: { record_journey: on, consultation_url: '/consult/' } });
  const F = load(now, ['loadConsultation', 'deriveJourneyState', 'esc', 'rn'], Object.assign(P.scope, { document: textDoc }));
  const box = { innerHTML: '' };
  F.loadConsultation({ user_id: 5, progress_id: 9, status: st }, box);
  const says = /No consultation yet\. It comes after the client’s Longevity Report form\./.test(box.innerHTML) && !/Record consultation/.test(box.innerHTML);
  check('K15 switch ' + (on ? 'on' : 'off') + ', ' + st + ': ' + (wantLine ? 'one line, no button' : '"Record consultation" as today'), wantLine ? says : (!says && /Record consultation/.test(box.innerHTML)));
}
{
  const P = page({ cfg: { record_journey: true } });
  const entries = [{ type: 'checkin_summary', date: '2026-12-08 09:00:00', detail: JSON.stringify({ check_in_summary: 'Walked four days.' }) }];
  const F = load(now, ['loadTab', 'loadProgressAll', 'loadProgress', 'loadCheckins', 'reportRecordKey', 'formatDate', 'siteTime', 'parseJSON'],
    Object.assign(P.scope, { esc: (v) => String(v), fetchTimeline: () => Promise.resolve(entries), fetchClientRecord: () => Promise.resolve({}), fetchEffortOutcomes: () => Promise.resolve({ adherence: [], outcomes: [] }), renderProgressJourneyState: () => '' }));
  const content = el('div'); ROOT.appendChild(content);
  F.loadTab('progress', { user_id: 5, progress_id: 9, status: 'progress_normal', has_final_report: 1 }, content);
  await flush();
  check('K16 switch on: Progress shows the check-ins under a "Check-ins" heading', /Check-ins/.test(content.innerHTML) && /Walked four days\./.test(content.innerHTML));
  check('K17 switch off: Progress is loadProgress alone, as today (source)', /tab === 'progress'\)\s*return CFG\.record_journey \? loadProgressAll\(c, box\) : loadProgress\(c, box\);/.test(take(now, 'loadTab')));
}

// Fix row (BUILD 82 deviation 4): the bulk tally says "upgraded" with the switch on.
{
  const B = load(now, ['bulkSummary'], {}), BO = load(old, ['bulkSummary'], {});
  const t = { confirmed: [1, 2], already: [3], failed: [4] };
  check('K12 switch on: "2 upgraded · 1 already upgraded · 1 failed"', B.bulkSummary(t, 'confirmed', 'upgraded') === '2 upgraded · 1 already upgraded · 1 failed');
  check('K13 switch off: the tally is exactly as at ' + BASE, B.bulkSummary(t, 'confirmed') === BO.bulkSummary(t, 'confirmed') && B.bulkSummary(t, 'rejected') === BO.bulkSummary(t, 'rejected'));
  check('K14 runBulk passes "upgraded" only with the switch on (source)', /CFG\.record_journey \? 'upgraded' : verb/.test(take(now, 'runBulk')) && /bulkSummary\(tally, verb, word\)/.test(take(now, 'runBulk')));
}

// ── (l) Addendum 1, A3 with the planner's change (Quim's "A3: yes, with the planner's change"): fewer than two tile
// values, no tile row and the one value as a chip beside the name; two or more, only the tiles with a value; a failed
// request keeps A2's tiles; empty states one or two lines at text size; the cards take their height from their content.
console.log('(l) Addendum 1, A3');
function a3Panel() {
  const text = () => { let t = ''; return { set innerHTML(v) { t = String(v); }, get innerHTML() { return t; }, set textContent(v) { t = String(v); }, get textContent() { return t; } }; };
  const mk = (k, label) => ({ k, attrs: {}, removed: false, label: { textContent: label }, v: text(), s: text(),
    setAttribute(a, v) { this.attrs[a] = String(v); }, getAttribute(a) { return a in this.attrs ? this.attrs[a] : null; }, hasAttribute(a) { return a in this.attrs; },
    remove() { this.removed = true; },
    querySelector(q) { return q === '.hdlv2-snap-tile-value' ? this.v : q === '.hdlv2-snap-tile-sub' ? this.s : q === '.hdlv2-snap-tile-label' ? this.label : null; } });
  const tiles = [mk('rate', 'Rate of Ageing'), mk('adh', 'Adherence'), mk('weeks', 'Weeks active'), mk('next', 'Next milestone')];
  const name = { after: '', insertAdjacentHTML(where, h) { if (where === 'afterend') this.after += h; } };
  const mount = { removed: false, remove() { this.removed = true; }, insertAdjacentHTML() {}, previousElementSibling: null,
    querySelector(q) { const m = /data-snap="([a-z]+)"/.exec(q); return m ? tiles.find((t) => t.k === m[1]) : null; },
    querySelectorAll(q) { return q === '.hdlv2-snap-tile' ? tiles.filter((t) => !t.removed) : []; } };
  return { tiles, name, mount, panel: { querySelector: (q) => (q === '[data-snapshot-mount]' ? mount : q === '.hdlv2-detail-head-id strong' ? name : null) } };
}
async function a3Run(on, client, record, eo) {
  const X = a3Panel();
  const M = load(now, ['mountSnapshot', 'compactSnapshot', 'redflagBannerHtml', 'esc', 'attrEsc', 'rn'],
    Object.assign(page({ cfg: { record_journey: on } }).scope, { document: textDoc, fetchClientRecord: () => Promise.resolve(record), fetchEffortOutcomes: () => Promise.resolve(eo), bindFlagMark() {} }));
  M.mountSnapshot(client, X.panel);
  await flush();
  return X;
}
{
  const b = { user_id: 5, progress_id: 9, status: 'awaiting_consult' }, cl = { user_id: 6, progress_id: 10, status: 'active', has_final_report: 1 };
  const X = await a3Run(true, b, { stage1: { rate: 1.06 } }, { adherence: [], outcomes: [] });
  check('L1 switch on, one value (client b): no tile row; "Rate of ageing 1.06×" beside the name, its small line as the title; no "Not yet" line',
    X.mount.removed && /<span class="hdlv2-progress-next-chip" data-snap-chip title="From Stage 1 quick rate · Faster than baseline">Rate of ageing 1\.06×<\/span>/.test(X.name.after) && !/Not yet/.test(X.name.after));
  const Y = await a3Run(true, cl, { stage3: { rate: 0.98 } }, { adherence: [], outcomes: [] });
  check('L2 switch on, three values (final report, no ticks): the tile row stays with only the three that have a value; no chip',
    !Y.mount.removed && Y.tiles.filter((t) => t.removed).map((t) => t.k).join() === 'adh' && Y.name.after === '');
  const Z = await a3Run(false, b, { stage1: { rate: 1.06 } }, { adherence: [], outcomes: [] });
  check('L3 switch off: the four tiles stay, no chip, as today', !Z.mount.removed && !Z.tiles.some((t) => t.removed) && Z.name.after === '');
  const F = await a3Run(true, b, { stage1: { rate: 1.06 } }, null);
  check('L4 switch on, a request fails: the tiles stay and say "Could not load" (A2)', !F.mount.removed && !F.tiles.some((t) => t.removed) && /Could not load/.test(F.tiles[1].s.textContent) && F.name.after === '');
}
check('L5 the panel carries "is-journey" only with the switch on (source)', /panel\.className = 'hdlv2-detail-panel' \+ \(CFG\.record_journey \? ' is-journey' : ''\);/.test(take(now, 'buildDetailPanel')));
check('L6 switch on: no 120 px floor, empty states at text size on the left, cards with no minimum height; switch off: today\'s rules stay',
  /'\.hdlv2-detail-panel\.is-journey \.hdlv2-detail-content \{ min-height:0; \}'/.test(now)
  && /'\.hdlv2-detail-panel\.is-journey \.hdlv2-detail-empty \{ padding:4px 0; text-align:left; \}'/.test(now)
  && /'\.hdlv2-detail-panel\.is-journey \.cdp-products \.cdp-tile \{ min-height:0; \}'/.test(now)
  && /'\.hdlv2-detail-content \{ min-height: 120px;/.test(now) && /'\.hdlv2-detail-empty \{ padding: 24px; text-align: center;/.test(now));
check('L7 the Weekly Flight Plan\'s practitioner copy is one record empty line, the same words; the client\'s copy is E3',
  empty(fpNow, true) === '<div class="hdlv2-detail-empty"><strong>No weekly plan yet.</strong> The first one is made after the final report.</div>');
for (const on of [true, false]) {
  const P = page({ cfg: { record_journey: on } });
  const F = load(now, ['loadTab', 'loadProgressAll', 'loadProgress', 'loadCheckins', 'reportRecordKey', 'formatDate', 'siteTime', 'parseJSON'],
    Object.assign(P.scope, { esc: (v) => String(v), fetchTimeline: () => Promise.resolve([]), fetchClientRecord: () => Promise.resolve({}), fetchEffortOutcomes: () => Promise.resolve({ adherence: [], outcomes: [] }), renderProgressJourneyState: () => '' }));
  const content = el('div'); ROOT.appendChild(content);
  F.loadTab('progress', { user_id: 5, progress_id: 9, status: 'awaiting_consult' }, content);
  await flush();
  check('L8 switch ' + (on ? 'on: "No progress data yet." on the line of its sentence' : 'off: the block title as today (navy, plan 87)'), on
    ? /<strong>No progress data yet\.<\/strong> Charts populate/.test(content.innerHTML) && !/display:block/.test(content.innerHTML)
    : /<strong style="display:block;color:#2c3e50;margin-bottom:6px;">No progress data yet\.<\/strong>Charts populate/.test(content.innerHTML));
}

// ── (m) Plan 87, Addendum 1: the three fix rows of BUILD 82's gate ──
console.log('(m) plan 87 F1: back on Flight Notes more than three minutes after the press');
for (const [st, code, want] of [['completed', 200, 'file'], ['running', 200, 'wait'], ['failed', 200, 'fail'], [null, 404, 'fail']]) {
  const timers = [], downloads = [];
  const P = page({ scope: { fetchClientRecord: () => later(), fetchEffortOutcomes: () => later(), renderProgressJourneyState: () => '',
    setTimeout: (f) => { timers.push(f); return 0; },
    fetch: (url) => Promise.resolve(url.includes('/jobs/')
      ? { ok: code === 200, status: code, json: () => Promise.resolve(code === 200 ? { status: st } : { code: 'not_found', message: 'Job not found.', data: { status: 404 } }) }
      : { ok: true, status: 200, json: () => Promise.resolve({ pdf_url: 'https://pdf.test/f.pdf', filename: 'f.pdf' }) }) } });
  P.scope.document.createElement = (t) => { const e = el(t); if (t === 'a') e.click = () => downloads.push(e.href); return e; };
  P.scope._fnJobs[5] = { jobId: 7, startedAt: Date.now() - 4 * 60000 };
  const F = load(now, LOADERS, P.scope);
  const content = el('div'); ROOT.appendChild(content);
  F.loadTab('flight-notes', CLIENT(), content);
  await flush();
  const text = (content.querySelector('.hdlv2-fn-status') || {}).textContent || '';
  const btn = content.querySelector('.hdlv2-fn-btn');
  const asked = timers.length + downloads.length > 0 || text !== '';
  const label = 'F1 job ' + (st || 'not found') + ' four minutes after the press: ';
  if (want === 'file') check(label + 'the file is handed over, no failure line', downloads.length === 1 && text === '');
  if (want === 'wait') check(label + '"Preparing PDF…" goes on, no failure line', btn.classList.contains('is-loading') && text === '' && timers.length === 1);
  if (want === 'fail') check(label + 'the plain failure line', text === 'The flight notes could not be generated. Please try again.' && !btn.classList.contains('is-loading'));
  check(label + 'never "taking longer" about a job it has not asked', asked && !/taking longer/.test(text));
}

console.log('(m) plan 87 F2: the box after a failed first answer');
{
  const P = page();
  const parent = el('div'); const table = el('table'); parent.appendChild(table); table.closest = () => null;
  const freshness = el('span');
  Object.assign(P.scope, { state: { table, actionQueueEl: null, freshnessEl: null, byHash: {}, pendingLeads: [] }, lastFetchedAt: 0, ensureBannerStyles() {}, toggleActionQueue() {},
    fetchV2Clients: () => Promise.resolve(null), fetchPendingLeads: () => Promise.resolve([]), pollVersion() {}, startPolling() {}, startFreshnessTicker() {} });
  P.scope.window.addEventListener = () => {}; P.scope.document.addEventListener = () => {}; P.scope.document.querySelectorAll = () => [];
  const S = load(now, ['init', 'mountActionQueueShell', 'markQueueLoadFailed', 'renderActionQueue', 'updateFreshnessIndicator', 'esc', 'rn'], P.scope);
  S.init();
  await flush();
  const wrap = P.scope.state.actionQueueEl;
  const body = wrap && wrap.querySelector('[data-role="body"]');
  P.scope.state.freshnessEl = freshness; S.updateFreshnessIndicator();
  check('F2a first answer failed: one line "Could not load. Trying again." and no skeleton', !!body && /Could not load\. Trying again\./.test(body.innerHTML) && !/skel-/.test(body.innerHTML));
  check('F2b first answer failed: no "Updated …" stamp', freshness.textContent === '');
  S.renderActionQueue([]);
  check('F2c the next good answer replaces the line', !/Could not load/.test(body.innerHTML) && /all caught up/.test(body.innerHTML));
}

console.log('(m) plan 87 F3: the words follow the switch');
for (const on of [true, false]) {
  const P = page({ cfg: { record_journey: on } });
  Object.assign(P.scope, { state: { pendingLeads: [LEAD] }, _queuePendingActioning: {}, pollNow() {},
    fetch: () => Promise.resolve({ ok: false, json: () => Promise.resolve({ message: 'This lead was already handled.' }) }) });
  const F = load(now, ['doQueuePendingAction', 'upgradedMessage', 'rn'], P.scope);
  const row = el('li'); row.querySelectorAll = () => [];
  F.doQueuePendingAction({ closest: () => row }, 'confirm', 41);
  await flush();
  const want = (on ? 'Could not upgrade this lead: ' : 'Could not confirm this lead: ') + 'This lead was already handled.';
  check('F3a switch ' + (on ? 'on' : 'off') + ': "' + want + '"', P.toasts.some(([m, t]) => m === want && t === 'error'));
  const D = load(now, ['injectMiniStages', 'recordTabs', 'deriveJourneyState', 'stepLabel', 'rn', 'esc'], P.scope);
  const cell = el('td'); D.injectMiniStages(cell, { status: 'awaiting_consult' });
  const title = (cell.children[0] || {}).title || '';
  check('F3b switch ' + (on ? 'on: the dots\' tooltip is the record\'s tab names' : 'off: the dots\' tooltip as today'), on
    ? title === 'Stage 1 · Longevity Report · Flight Notes · Consultation · Comprehensive Report · Weekly Flight Plan'
    : title === 'Stage 1 · Longevity Report · WHY · Longevity Report · form · Consultation · Final · Weekly Flight Plan');
}

console.log('\nPASS=' + pass + ' FAIL=' + fail);
process.exit(fail ? 1 : 0);
