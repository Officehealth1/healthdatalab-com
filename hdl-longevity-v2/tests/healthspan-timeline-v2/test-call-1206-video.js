#!/usr/bin/env node
/**
 * Plan 46 (BUILD 46): three corrections to the Timeline page from the recording of Matthew's 12-06 call, new design only
 * (hdlv2_ff_ht_design_v2). The harness is test-call-1206.js's (copied, so that file stays as it is): the REAL model, the
 * REAL shared chart engine, the REAL traj file, the REAL invest file and the REAL v2 view in one vm, on a small DOM with
 * events. People as the test page has them: a biological age, model 3, bars_v2 on, the test buyer's household (52, F,
 * 1.05x; a spouse of 47 and a child of 27, both "Same as you").
 *
 *   X1  the panel's first line under its title is one small line, in the hint's class, before the hint and the slider:
 *       "Age A · Biological age B · Pace of ageing P× · Capability C/100", the same four values the "Probable path"
 *       tiles print (Matthew, 12:07: "the same thing as this here … in a small, like this size text"), for the test
 *       buyer and three other readers, one with no capability ("–"); in the free view inside the panel's veil, following
 *       a new year of birth and a new pace in the reader's fields; no "years left ·" line and no #htv2-left, at any pace
 *   X2  let go by mouse, finger or pen within two steps of the reader's own pace, the slider settles on it (17:33: "this
 *       thing here will just automatically jump"): the pace is the reader's exactly, the slider and its printed pace say
 *       so, every figure is as at first paint, the kept record holds it; three steps off it stays; readers at 0.62, 1.05
 *       and 1.59, never outside 0.60-1.60; from the keyboard (and a screen reader's step) nothing catches, so one step
 *       leaves the line and a second goes on; a path button near the line sets its own pace; in the free view a new pace
 *       in the reader's fields moves the catch with the line
 *   X3  a kept pace is not put back (03:13: "when I refresh it, it remembered last time … by default, it goes back to
 *       that one"): the page opens on the reader's own pace, "Your current path" with science 0 kept; people and future
 *       science come back as before; a drag still writes the new pace; a kept group: true passes through
 *   X4  nothing else moved: the model, the traj file, the engine, the PHP, the old look's stylesheet and the invest file
 *       byte for byte build 45's; the number suites pass
 *
 * Run:  node tests/healthspan-timeline-v2/test-call-1206-video.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

let PASS = 0, FAIL = 0;
const fails = [];
function ok(cond, label) { if (cond) PASS++; else { FAIL++; fails.push(label); } console.log((cond ? 'PASS  ' : 'FAIL  ') + label); }
function finish() {
  if (fails.length) console.log('\nFailed:\n  ' + fails.join('\n  '));
  console.log('\nSCENARIO: ' + (FAIL ? 'FAIL' : 'PASS') + ' (' + PASS + '/' + (PASS + FAIL) + ')');
  process.exit(FAIL ? 1 : 0);
}

const plugin = path.join(__dirname, '..', '..');
const read = rel => { const f = path.join(plugin, rel); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''; };
const md5 = rel => crypto.createHash('md5').update(fs.readFileSync(path.join(plugin, rel))).digest('hex');
const engineSrc = read('assets/js/hdl-trajectory-chart-hero.js'), trajSrc = read('assets/js/hdlv2-healthspan-timeline-traj.js');
const modelSrc = read('assets/js/hdlv2-healthspan-timeline.js'), viewSrc = read('assets/js/hdlv2-healthspan-timeline-v2-view.js');
const investSrc = read('assets/js/hdlv2-healthspan-timeline-invest.js'), css = read('assets/css/hdlv2-healthspan-timeline-v2.css');
ok(!!(engineSrc && trajSrc && modelSrc && viewSrc && investSrc && css), 'the engine, the traj file, the model, the invest file, the v2 view and its stylesheet exist');
if (!(engineSrc && trajSrc && modelSrc && viewSrc && investSrc && css)) finish();

const sum = a => a.reduce((x, y) => x + y, 0);
const { load } = require(path.join(plugin, 'tests/healthspan-timeline-model3/grid.js'));
const M0 = load(modelSrc).HDLV2HealthspanTimeline, NOW = M0.NOW_Y;

/* ---------- the page: a small DOM, copied from test-plan43-two-lines.js, with events, focus and <dialog> added ---------- */
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const dec = s => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => (e[0] !== '#' ? (e in ENT ? ENT[e] : m) : String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1))));
function compound(s) {
  const t = { cls: [], at: [] };
  const rest = s.replace(/^[a-z][\w-]*|#[\w-]+|\.[\w-]+|\[[\w-]+(?:="[^"]*")?\]/gi, x => {
    if (x[0] === '#') t.id = x.slice(1);
    else if (x[0] === '.') t.cls.push(x.slice(1));
    else if (x[0] === '[') { const m = /^\[([\w-]+)(?:="([^"]*)")?\]$/.exec(x); t.at.push([m[1], m[2]]); }
    else t.tag = x.toLowerCase();
    return '';
  });
  if (rest) throw new Error('fake DOM: selector not supported: ' + s);
  return e => e.nodeType === 1 && (!t.tag || e.tagName.toLowerCase() === t.tag) && (!t.id || e.getAttribute('id') === t.id)
    && t.cls.every(c => (' ' + (e.getAttribute('class') || '') + ' ').includes(' ' + c + ' '))
    && t.at.every(([k, v]) => (v === undefined ? e.getAttribute(k) !== null : e.getAttribute(k) === v));
}
function matcher(sel) {
  const groups = sel.split(',').map(g => g.trim().split(/\s+/).map(compound));
  return e => groups.some(parts => {
    if (!parts[parts.length - 1](e)) return false;
    let i = parts.length - 2;
    for (let a = e.parentNode; a && i >= 0; a = a.parentNode) if (parts[i](a)) i--;
    return i < 0;
  });
}
const VOID = /^(area|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/;
const FOCUSABLE = 'button, a, input, select, textarea, iframe';
class Nd {
  constructor(doc, tag, data) {
    this.doc = doc; this.tagName = tag; this.nodeType = tag ? 1 : 3; this.data = data;
    this.attrs = []; this.childNodes = []; this.parentNode = null; this.val = null; this.ls = {};
    const st = { cssText: '', setProperty(k, v) { st[k] = v; } };
    this.style = st;
  }
  get children() { return this.childNodes.filter(c => c.nodeType === 1); }
  setAttribute(k, v) { const a = this.attrs.find(x => x[0] === k); if (a) a[1] = String(v); else this.attrs.push([k, String(v)]); }
  getAttribute(k) { const a = this.attrs.find(x => x[0] === k); return a ? a[1] : null; }
  removeAttribute(k) { this.attrs = this.attrs.filter(x => x[0] !== k); }
  hasAttribute(k) { return this.getAttribute(k) !== null; }
  cloneNode(deep) { const c = new Nd(this.doc, this.tagName, this.data); c.attrs = this.attrs.map(a => a.slice()); c.style.cssText = this.style.cssText; if (deep) this.childNodes.forEach(x => c.appendChild(x.cloneNode(true))); return c; }
  replaceChild(n, o) { const i = this.childNodes.indexOf(o); if (i < 0) throw new Error('fake DOM: not a child'); if (n.parentNode) n.parentNode.removeChild(n); this.childNodes[this.childNodes.indexOf(o)] = n; n.parentNode = this; o.parentNode = null; return o; }
  appendChild(c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; this.childNodes.push(c); return c; }
  insertBefore(c, ref) { if (ref == null) return this.appendChild(c); const i = this.childNodes.indexOf(ref); if (i < 0) throw new Error('fake DOM: not a child'); if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; this.childNodes.splice(this.childNodes.indexOf(ref), 0, c); return c; }
  removeChild(c) { this.childNodes = this.childNodes.filter(x => x !== c); c.parentNode = null; return c; }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  clear() { this.childNodes.forEach(c => { c.parentNode = null; }); this.childNodes = []; }
  get textContent() { return this.nodeType === 3 ? this.data : this.childNodes.map(c => c.textContent).join(''); }
  set textContent(s) { this.clear(); if (String(s) !== '') this.appendChild(new Nd(this.doc, null, String(s))); }
  set innerHTML(h) { this.clear(); parse(this, String(h)); }
  insertAdjacentHTML(where, h) { const tmp = new Nd(this.doc, 'div'); parse(tmp, h); const p = this.parentNode, after = p.childNodes[p.childNodes.indexOf(this) + 1]; tmp.childNodes.slice().forEach(c => p.insertBefore(c, after)); }
  get value() { return this.val !== null ? this.val : this.getAttribute('value') || ''; }
  set value(v) { this.val = String(v); }
  get min() { return this.getAttribute('min'); }
  get max() { return this.getAttribute('max'); }
  get open() { return this.getAttribute('open') !== null; }
  set open(v) { if (v) this.setAttribute('open', ''); else this.removeAttribute('open'); }
  get hidden() { return this.getAttribute('hidden') !== null; }
  set hidden(v) { if (v) this.setAttribute('hidden', ''); else this.removeAttribute('hidden'); }
  get disabled() { return this.getAttribute('disabled') !== null; }
  set disabled(v) { if (v) this.setAttribute('disabled', ''); else this.removeAttribute('disabled'); }
  get dataset() { const o = {}; this.attrs.forEach(([k, v]) => { if (k.indexOf('data-') === 0) o[k.slice(5).replace(/-(\w)/g, (m, c) => c.toUpperCase())] = v; }); return o; }
  get classList() {
    const list = () => (this.getAttribute('class') || '').split(/\s+/).filter(Boolean);
    const add = c => { if (!list().includes(c)) this.setAttribute('class', list().concat(c).join(' ')); }, remove = c => this.setAttribute('class', list().filter(x => x !== c).join(' '));
    return { contains: c => list().includes(c), add, remove, toggle: (c, on) => { on = on === undefined ? !list().includes(c) : !!on; if (on) add(c); else remove(c); return on; } };
  }
  querySelectorAll(sel) { const m = matcher(sel), out = []; (function walk(e) { e.childNodes.forEach(c => { if (c.nodeType === 1) { if (m(c)) out.push(c); walk(c); } }); })(this); return out; }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  closest(sel) { const m = matcher(sel); for (let e = this; e && e.nodeType === 1; e = e.parentNode) if (m(e)) return e; return null; }
  contains(n) { for (; n; n = n.parentNode) if (n === this) return true; return false; }
  // added for plan 45: focus, listeners, and <dialog> as the browser runs a modal one (showModal focuses the first
  // focusable element inside; close() fires "close"; Escape is "cancel", then close unless prevented)
  focus() { this.doc.activeElement = this; }
  addEventListener(t, fn) { (this.ls[t] = this.ls[t] || []).push(fn); }
  removeEventListener(t, fn) { this.ls[t] = (this.ls[t] || []).filter(f => f !== fn); }
  showModal() {
    if (this.tagName !== 'dialog') throw new Error('fake DOM: showModal on <' + this.tagName + '>');
    if (this.open) throw new Error('InvalidStateError: the dialog is already open');
    this.setAttribute('open', ''); this.doc.modal = this;
    const first = this.querySelector(FOCUSABLE); if (first) first.focus();
  }
  close() { if (!this.open) return; this.removeAttribute('open'); this.doc.modal = null; fire(this, 'close', false); }
}
/** An event at el: on<type> then the listeners, on el then each parent while it bubbles. */
function fire(el, type, bubbles, extra) {
  const ev = Object.assign({ type, target: el, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; } }, extra || {});
  for (let n = el; n && n.nodeType === 1; n = bubbles === false ? null : n.parentNode) {
    ev.currentTarget = n;
    if (typeof n['on' + type] === 'function') n['on' + type].call(n, ev);
    (n.ls[type] || []).slice().forEach(fn => fn.call(n, ev));
    if (ev.stopped) break;
  }
  return ev;
}
const click = el => fire(el, 'click');
const escape = dlg => { const ev = fire(dlg, 'cancel', false); if (!ev.defaultPrevented) dlg.close(); }; // the browser's Escape on a modal dialog
function parse(into, html) {
  const stack = [into], re = /<!--[\s\S]*?-->|<\/([\w-]+)\s*>|<([\w-]+)((?:\s+[^\s"'>\/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*(\/?)>|([^<]+)/g;
  for (let m; (m = re.exec(html));) {
    const top = stack[stack.length - 1];
    if (m[1]) { const i = stack.map(e => e.tagName).lastIndexOf(m[1].toLowerCase()); if (i > 0) stack.length = i; }
    else if (m[2]) {
      const e = new Nd(into.doc, m[2].toLowerCase());
      for (const a of m[3].matchAll(/([^\s"'>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) e.setAttribute(a[1], dec(a[2] != null ? a[2] : a[3] != null ? a[3] : a[4] != null ? a[4] : ''));
      top.appendChild(e);
      if (!m[4] && !VOID.test(e.tagName)) stack.push(e);
    } else if (m[5]) top.appendChild(new Nd(into.doc, null, dec(m[5])));
  }
  if (stack.length > 1) throw new Error('fake DOM: <' + stack[stack.length - 1].tagName + '> left open');
}
function makeDoc() {
  const doc = { readyState: 'complete', addEventListener() {}, modal: null };
  doc.body = new Nd(doc, 'body');
  doc.activeElement = doc.body;
  doc.createElement = t => new Nd(doc, String(t).toLowerCase());
  doc.createElementNS = (ns, t) => new Nd(doc, t);
  doc.getElementById = id => doc.body.querySelector('#' + id);
  doc.querySelector = s => doc.body.querySelector(s);
  return doc;
}
const escA = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ser = e => (!e ? '(none)' : e.nodeType === 3 ? escA(e.data) : '<' + e.tagName + e.attrs.map(([k, v]) => ' ' + k + '="' + escA(v) + '"').join('') + '>' + e.childNodes.map(ser).join('') + '</' + e.tagName + '>');
function frames(ctx) {
  const q = new Map(); let id = 0, ts = 0;
  ctx.requestAnimationFrame = cb => { q.set(++id, cb); return id; };
  ctx.cancelAnimationFrame = i => { q.delete(i); };
  ctx.matchMedia = () => ({ matches: false });
  return { settle() { for (let k = 0; k < 20 && q.size; k++) { const cbs = [...q.values()]; q.clear(); ts += 120; cbs.forEach(cb => cb(ts)); } } };
}
function storage(seed) {
  const m = new Map(Object.entries(seed || {}).map(([k, v]) => [k, JSON.stringify(v)]));
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, read: k => JSON.parse(m.get(k) || 'null') };
}
/** Boot the REAL view: the model, the engine, the traj file, the invest file, then the view; o.store seeds the browser's keeping. */
function bootPage(cfg, o) {
  o = o || {};
  const doc = makeDoc(), store = storage(o.store), ctx = { document: doc, console, location: { hash: '', search: o.search || '' }, HDLV2_HT: cfg, localStorage: store, fetch: () => new Promise(() => {}), URLSearchParams };
  ctx.window = ctx;
  const F = frames(ctx), rootEl = doc.createElement('div');
  rootEl.setAttribute('id', 'hdlv2-ht-root-v2'); rootEl.setAttribute('class', 'hdlv2-ht hdlv2-ht--v2');
  doc.body.appendChild(rootEl);
  vm.runInNewContext(modelSrc, ctx);
  vm.runInNewContext(engineSrc, ctx);
  vm.runInNewContext(trajSrc, ctx);
  vm.runInNewContext(investSrc, ctx);
  vm.runInNewContext(viewSrc, ctx);
  const $ = s => rootEl.querySelector(s);
  return { ctx, doc, F, $, cfg, store, root: rootEl, V: ctx.HDLV2HealthspanTimelineV2, M: ctx.HDLV2HealthspanTimeline, S: () => ctx.HDLV2HealthspanTimeline.state() };
}
const tryBoot = (cfg, o) => { try { return { P: bootPage(cfg, o) }; } catch (e) { return { err: e }; } };
const OFFER = { line: 'Your loved ones unlock with the full report.', button: 'Get the full report', url: 'https://example.test/full-report' };
/** The test page's data for the test buyer (52, F, biological age 55.0, 1.05x, model 3, bars_v2); o.cfg overrides. */
const buyerCfg = o => JSON.parse(JSON.stringify(Object.assign({ mode: 'full', model: 3, bars_v2: true, show_science: true, traj_two_lines: true, title: 'Healthspan Timeline', offer: OFFER, store: 'hs-state-7',
  you: { name: 'Kim', born: NOW - 52, sex: 'F', bio: 55.0, rate0: 1.05, life_scores: [] } }, (o && o.cfg) || {})));
const FREE = () => ({ mode: 'preview', model: 3, bars_v2: true, show_science: true, traj_two_lines: true, title: 'Healthspan Timeline', offer: OFFER });
const HOUSE = [{ id: 'a', name: 'Alex', rel: 'spouse', born: NOW - 47, sex: 'M', rate: 'same' }, { id: 'j', name: 'Jo', rel: 'child', born: NOW - 27, sex: 'F', rate: 'same' }];
const keepWith = people => ({ 'hs-state-7': { people } });
const preset = (P, v) => { P.$('.htv2-presets').onclick({ target: P.root.querySelectorAll('.htv2-preset').find(b => +b.dataset.r === v).querySelector('b') }); P.F.settle(); };
const slide = (P, v) => { const r = P.$('#htv2-rate'); r.value = String(v); r.oninput(); };
const science = (P, v) => { const f = P.$('#htv2-fs'); f.value = String(v); f.oninput(); };
const wait = (P, d) => P.$('#htv2-wgrid').onclick({ target: P.root.querySelectorAll('.htv2-wbtn').find(x => x.dataset.d === String(d)) });
const home = P => { wait(P, 0); slide(P, P.S().you.rate0); }; // back on today's path: "Start now", the slider on the line
const veiled = e => !!e && !!e.closest('.htv2-veil') && e.closest('.htv2-veil').hasAttribute('inert') && e.closest('.htv2-veil').getAttribute('aria-hidden') === 'true';
const txt = e => (e ? e.textContent.replace(/\s+/g, ' ').trim() : '(none)');
// the stylesheet: a rule's body by its exact selector, on a laptop (before the 940px block) or on a phone (inside it)
const PHONE_AT = css.indexOf('@media (max-width:940px)');
const rule = (sel, phone) => { const src = phone ? css.slice(PHONE_AT) : css.slice(0, PHONE_AT), i = src.indexOf(sel + '{'); return i < 0 ? '' : src.slice(i + sel.length + 1, src.indexOf('}', i)); };
const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

const A0 = tryBoot(buyerCfg(), { store: keepWith(HOUSE) }), A = A0.P;
ok(!!A, 'the view boots on the test buyer\'s page' + (A0.err ? ': ' + A0.err.message : ''));
if (!A) finish();

/* ---------- plan 46: helpers ---------- */
const tilesLine = P => P.root.querySelectorAll('#htv2-current-body .htv2-tile').map(t => txt(t.querySelector('.htv2-tile-l')) + ' ' + txt(t.querySelector('.htv2-tv'))).join(' · ');
// the panel's first line after its title: past a film button if the panel has one, into the veil in the free view
const firstLine = P => {
  const h = P.$('#htv2-side-h'); if (!h) return null;
  const kids = h.parentNode.children; let e = kids[kids.indexOf(h) + 1];
  if (e && e.classList.contains('htv2-film')) e = kids[kids.indexOf(e) + 1];
  if (e && e.classList.contains('htv2-veil')) e = e.children[0];
  return e || null;
};
const reader = (age, sex, bio, r0) => buyerCfg({ cfg: { you: { name: 'Kim', born: NOW - age, sex, bio, rate0: r0, life_scores: [] } } });
const IDS = ['#htv2-current-body', '#htv2-shift-body', '#htv2-lanes', '#htv2-result', '#htv2-rate-note', '#htv2-wait-sum', '#htv2-wait-line', '#htv2-traj-sum'];
const snap = P => { P.F.settle(); return IDS.map(s => ser(P.$(s))).join('\n') + '\n' + P.root.querySelectorAll('.htv2-preset').map(b => b.getAttribute('aria-pressed')).join(); };
const r2 = v => Math.round(v * 100) / 100;
// a change as the browser sends it: by a pointer (mouse, finger, pen: pointerdown first), by the keyboard (keydown
// first), or with neither (a screen reader's step); input while it moves, change when it is let go
function move(P, v, via) {
  const r = P.$('#htv2-rate');
  if (via === 'pointer') fire(r, 'pointerdown');
  if (via === 'key') fire(r, 'keydown', true, { key: v > +r.value ? 'ArrowRight' : 'ArrowLeft' });
  r.value = String(v); r.oninput();
  fire(r, 'change'); P.F.settle();
}
// a mouse drag: down, out to 0.80, then to v, and let go
function drag(P, v) { const r = P.$('#htv2-rate'); fire(r, 'pointerdown'); r.value = '0.8'; r.oninput(); r.value = String(v); r.oninput(); fire(r, 'change'); P.F.settle(); }
const kept = P => P.store.read('hs-state-7') || {};
const printed = e => (!e ? '' : e.val !== null ? e.value : txt(e)); // an <output>: its text until the view sets .value

/* ---------- X1: the facts line ---------- */
console.log('--- X1 the facts line');
{
  const h = A.$('#htv2-side-h'), kids = h ? h.parentNode.children : [], line = firstLine(A), hint = A.root.querySelectorAll('.htv2-side .htv2-hint').find(p => /^Slide left/.test(txt(p)));
  ok(!!line && kids[kids.indexOf(h) + 1] === line, 'X1 the panel\'s first element after its title is the line (' + (line ? line.tagName + '.' + line.getAttribute('class') : '-') + ')');
  ok(!!line && line.tagName === 'p' && line.getAttribute('class') === 'htv2-hint' && line.children.length === 0, 'X1 one small line in the hint\'s own class, plain text');
  ok(!!line && !!hint && kids.indexOf(line) < kids.indexOf(hint) && kids.indexOf(line) < kids.indexOf(A.$('#htv2-rate').closest('.htv2-sl')), 'X1 it comes before the hint and the slider');
  ok(!!line && txt(line) === 'Age 52 · Biological age 55.0 · Pace of ageing 1.05× · Capability 82/100', 'X1 the test buyer: "' + txt(line) + '"');
  ok(!!line && txt(line) === tilesLine(A), 'X1 the test buyer: the same four values as the tiles under "Probable path" (' + tilesLine(A) + ')');
  // three other readers: older and faster, younger with no biological age given, and one with no capability left (the
  // model's stage 6, forced here: none of the readers tried reaches it today; the view prints "–" for it)
  [['70, M, 1.30', reader(70, 'M', 91.0, 1.3)], ['35, F, no biological age, 0.80', reader(35, 'F', '', 0.8)], ['88, M, 1.15, no capability', reader(88, 'M', 101.2, 1.15), true]].forEach(([who, cfg, past]) => {
    const R = tryBoot(cfg).P;
    if (R && past) { R.M.stageOfBio = () => 6; slide(R, R.S().you.rate0); R.F.settle(); }
    const l = R && firstLine(R);
    ok(!!l && l.getAttribute('class') === 'htv2-hint' && txt(l) === tilesLine(R) && /^Age \d+ · Biological age [\d.]+ · Pace of ageing \d\.\d\d× · Capability (\d+\/100|–)$/.test(txt(l)), 'X1 a reader at ' + who + ': "' + (l ? txt(l) : '-') + '" = the tiles');
    if (past) ok(!!l && / · Capability –$/.test(txt(l)) && / · Capability –$/.test(tilesLine(R)), 'X1 no capability left: the line prints "–", as the tile does');
  });
  // the free view: inside the veil, following the reader's own fields
  const FV = tryBoot(FREE()).P, fl = FV && firstLine(FV);
  ok(!!fl && veiled(fl) && fl.getAttribute('class') === 'htv2-hint' && txt(fl) === tilesLine(FV), 'X1 free view: the line is inside the panel\'s veil and says what the tiles say ("' + (fl ? txt(fl) : '-') + '")');
  if (fl) {
    const born = FV.$('#htv2-y-born'); born.value = String(NOW - 61); fire(born, 'change');
    const a1 = txt(firstLine(FV));
    ok(/^Age 61 · /.test(a1) && a1 === tilesLine(FV), 'X1 free view: a new year of birth (61 years old) is in the line: "' + a1 + '"');
    const rr = FV.$('#htv2-y-rate0'); rr.value = '1.30'; fire(rr, 'change');
    const a2 = txt(firstLine(FV));
    ok(/ · Pace of ageing 1\.30× · /.test(a2) && a2 === tilesLine(FV), 'X1 free view: a new pace of ageing (1.30) is in the line: "' + a2 + '"');
  }
  // no "years left" line, at any pace
  const bad = [];
  [0.6, 0.7, 0.85, 1, 1.05, 1.25, 1.4, 1.6].forEach(v => { slide(A, v); A.F.settle(); const side = A.$('.htv2-side'); if (A.$('#htv2-left') || /years left ·/.test(side.textContent) || txt(firstLine(A)) !== tilesLine(A)) bad.push(v); });
  ['Optimal', 'Poor'].forEach((n, i) => { preset(A, i ? 1.25 : 0.7); if (A.$('#htv2-left') || /years left ·/.test(A.$('.htv2-side').textContent)) bad.push(n); });
  ok(!bad.length, 'X1 no #htv2-left and no "years left ·" in the panel at 0.60-1.60 and at Optimal and Poor; the line stays the tiles\' (' + (bad.join(', ') || '10 settings') + ')');
  ok(!/years left ·/.test(viewSrc) && !/htv2-left/.test(viewSrc), 'X1 the view has no "years left ·" and no #htv2-left');
  home(A);
}

/* ---------- X2: the catch ---------- */
console.log('--- X2 the catch');
[[0.62, 32.2], [1.05, 55.0], [1.59, 82.7]].forEach(([r0, bio]) => {
  const P = r0 === 1.05 ? tryBoot(buyerCfg(), { store: keepWith(HOUSE) }).P : tryBoot(reader(52, 'F', bio, r0), { store: keepWith(HOUSE) }).P;
  if (!P) return ok(false, 'X2 a reader at ' + r0 + ' boots');
  const first = snap(P), rate = P.$('#htv2-rate'), out = P.$('#htv2-rate-out'), inRange = [];
  [-0.03, -0.02, -0.01, 0.01, 0.02, 0.03].map(d => [d, r2(r0 + d)]).filter(([, v]) => v >= 0.6 && v <= 1.6).forEach(([d, v]) => {
    drag(P, v);
    const S = P.S(), got = S.you.rate;
    inRange.push(got >= 0.6 && got <= 1.6 && +rate.value >= 0.6 && +rate.value <= 1.6);
    if (Math.abs(d) <= 0.02) {
      ok(got === r0 && rate.value === String(r0) && out.value === r0.toFixed(2) + '×', 'X2 a reader at ' + r0.toFixed(2) + '×, let go at ' + v.toFixed(2) + ': the slider settles on ' + r0.toFixed(2) + ' (pace ' + got + ', slider ' + rate.value + ', printed ' + out.value + ')');
      ok(snap(P) === first, 'X2 a reader at ' + r0.toFixed(2) + '×, let go at ' + v.toFixed(2) + ': every figure is as at first paint');
      ok(kept(P).rate === r0, 'X2 a reader at ' + r0.toFixed(2) + '×, let go at ' + v.toFixed(2) + ': the kept record holds ' + r0.toFixed(2) + ' (' + kept(P).rate + ')');
    } else {
      ok(got === v && rate.value === String(v) && kept(P).rate === v, 'X2 a reader at ' + r0.toFixed(2) + '×, let go three steps off at ' + v.toFixed(2) + ': it stays there (' + got + ', kept ' + kept(P).rate + ')');
    }
  });
  ok(inRange.length >= 4 && inRange.every(Boolean), 'X2 a reader at ' + r0.toFixed(2) + '×: the pace never leaves 0.60-1.60 (' + inRange.length + ' drops)');
});
{
  const P = tryBoot(buyerCfg(), { store: keepWith(HOUSE) }).P, r0 = 1.05, at = () => P.S().you.rate;
  // the keyboard: each arrow press is one step and one change; nothing catches, so the line can be left
  const steps = [[1.06, 'one step up from the line'], [1.07, 'a second step up'], [1.06, 'a step back down'], [1.05, 'back on the line'], [1.04, 'one step down from the line'], [1.03, 'a second step down']];
  const kb = steps.map(([v, words]) => { move(P, v, 'key'); return [words, at(), v]; });
  ok(kb.every(([, got, v]) => got === v), 'X2 the keyboard: ' + kb.map(([w, got]) => w + ' ' + got.toFixed(2)).join(', ') + ': every step stays where it lands');
  ok(kept(P).rate === 1.03, 'X2 the keyboard: each step is kept as before (' + kept(P).rate + ')');
  drag(P, 1.07);
  ok(at() === r0, 'X2 the keyboard first, then a mouse drag let go at 1.07: it catches (' + at() + ')');
  move(P, 1.06, null);
  ok(at() === 1.06, 'X2 a screen reader\'s step (no pointer, no key) from the line to 1.06: it stays (' + at() + ')');
  drag(P, 1.05); fire(P.$('#htv2-rate'), 'pointerdown'); fire(P.$('#htv2-rate'), 'pointercancel'); move(P, 1.06, null);
  ok(at() === 1.06, 'X2 a touch on the slider that turns into a page scroll (pointercancel, no change), then a screen reader\'s step to 1.06: it stays (' + at() + ')');
  move(P, 1.04, 'pointer'); ok(at() === r0, 'X2 a press on the track at 1.04 by mouse or finger: it catches (' + at() + ')');
  move(P, 1.08, 'pointer'); ok(at() === 1.08, 'X2 a press on the track at 1.08, three steps above: it stays (' + at() + ')');
  drag(P, 1.02); ok(at() === 1.02, 'X2 a drag let go at 1.02, three steps below: it stays (' + at() + ')');
  // the path buttons are not caught
  [[1.02, 1, 'Average 1.00'], [0.87, 0.85, 'Healthy 0.85']].forEach(([own, p, name]) => {
    const R = tryBoot(reader(52, 'F', Math.round(52 * own * 10) / 10, own)).P;
    preset(R, p);
    ok(R.S().you.rate === p && kept(R).rate === p, 'X2 a reader at ' + own.toFixed(2) + '×: the path button ' + name + ', two steps from the line, sets its own pace (' + R.S().you.rate + ')');
  });
  // the free view: the catch moves with the line
  const FV = tryBoot(FREE()).P;
  if (FV) {
    const before = +FV.S().you.rate0, rr = FV.$('#htv2-y-rate0'); rr.value = '1.30'; fire(rr, 'change');
    drag(FV, 1.32);
    ok(FV.S().you.rate === 1.3, 'X2 free view: a new pace of ageing 1.30, let go at 1.32: it settles on 1.30 (' + FV.S().you.rate + ')');
    const old = r2(before + 0.01);
    drag(FV, old);
    ok(Math.abs(before - 1.3) > 0.05 && FV.S().you.rate === old, 'X2 free view: let go next to the old pace (' + before.toFixed(2) + ') at ' + old.toFixed(2) + ': it stays there (' + FV.S().you.rate + ')');
  }
  ok(/onkeydown/.test(viewSrc) && /onpointerdown/.test(viewSrc), 'X2 the view tells a pointer from the keyboard by the event that starts the change');
}

/* ---------- X3: a refresh ---------- */
console.log('--- X3 a refresh');
{
  const fresh = tryBoot(buyerCfg(), { store: keepWith(HOUSE) }).P, firstPaint = snap(fresh);
  const R1 = tryBoot(buyerCfg(), { store: { 'hs-state-7': { people: HOUSE, rate: 1.34, fs: 0 } } }).P;
  ok(!!R1 && R1.S().you.rate === 1.05 && R1.$('#htv2-rate').value === '1.05' && printed(R1.$('#htv2-rate-out')) === '1.05×', 'X3 a kept pace of 1.34: the page opens with the slider at the reader\'s own 1.05× (' + (R1 && R1.S().you.rate) + ')');
  ok(!!R1 && txt(R1.$('#htv2-result b')) === 'Your current path' && snap(R1) === firstPaint, 'X3 with science 0 kept: "Your current path", every figure as a page with no kept pace');
  ok(!!R1 && R1.S().people.map(p => p.id).join() === 'a,j', 'X3 the kept people come back (' + (R1 && R1.S().people.map(p => p.name).join(', ')) + ')');
  const R2 = tryBoot(buyerCfg(), { store: { 'hs-state-7': { people: HOUSE, rate: 1.34, fs: 30 } } }).P;
  ok(!!R2 && R2.S().you.rate === 1.05 && R2.S().fs === 30 && R2.$('#htv2-fs').value === '30' && R2.$('details.htv2-sci').open, 'X3 a kept science of 30 comes back as before, the slider on the reader\'s own pace');
  const by = tryBoot(buyerCfg(), { store: keepWith(HOUSE) }).P; science(by, 30);
  ok(!!R2 && snap(R2) === snap(by), 'X3 with science 30 kept, every figure is as on a page opened fresh with science moved to 30 by hand (the block: "' + (R2 ? txt(R2.$('#htv2-result')) : '-') + '")');
  drag(R2, 0.9);
  ok(kept(R2).rate === 0.9 && kept(R2).fs === 30 && (kept(R2).people || []).length === 2, 'X3 after a drag the record is still written with the new pace (rate ' + kept(R2).rate + ', fs ' + kept(R2).fs + ')');
  move(R2, 0.91, 'key');
  ok(kept(R2).rate === 0.91, 'X3 a keyboard step is still written (rate ' + kept(R2).rate + ')');
  const R3 = tryBoot(buyerCfg(), { store: { 'hs-state-7': { people: HOUSE, rate: 1.34, group: true } } }).P;
  ok(!!R3 && R3.V.keepOf().group === true && R3.S().you.rate === 1.05, 'X3 a kept group: true still passes through (' + (R3 && R3.V.keepOf().group) + ')');
  if (R3) { drag(R3, 0.95); ok(kept(R3).group === true && kept(R3).rate === 0.95, 'X3 and is written back with the next save'); }
  const S0 = R1.S().you.rate; R1.V.restoreInto({ rate: 0.85 });
  ok(R1.S().you.rate === S0, 'X3 restoreInto leaves the pace alone (' + R1.S().you.rate + ')');
}

/* ---------- plan 54, D3: a red play mark and "Watch me" on every video picture ---------- */
console.log('--- D3 "Watch me"');
{
  const NAMES = { intro: 'how to use your timeline', probable: 'Probable path', potential: 'Potential', loved: 'Time with loved ones', invest: 'Invest a little now, or a lot later', panel: 'Change your numbers' };
  const films = {}; Object.keys(NAMES).forEach((k, i) => { films[k] = { id: 'abcdefghij' + i, image: i % 2 ? 'https://example.test/p' + i + '.jpg' : '' }; });
  const W = tryBoot(buyerCfg({ cfg: { films } }), { store: keepWith(HOUSE) }).P, btns = W ? W.root.querySelectorAll('.htv2-film') : [];
  ok(btns.length === 6, 'D3 six video pictures on the page (' + btns.length + ')');
  btns.forEach(b => {
    const k = b.dataset.film, band = b.querySelectorAll('.htv2-film-watch'), sr = b.querySelector('.htv2-sr'), pic = b.querySelector('.htv2-film-pic');
    ok(band.length === 1 && txt(band[0]) === 'Watch me' && band[0].parentNode === pic && band[0].getAttribute('aria-hidden') === 'true', 'D3 ' + k + ': "Watch me" once, on the picture, in .htv2-film-watch (hidden from screen readers: the name says it)');
    ok(!!sr && txt(sr) === 'Watch me: the video for ' + NAMES[k], 'D3 ' + k + ': the button\'s name is "Watch me: the video for ' + NAMES[k] + '"');
  });
  const band = rule('.hdlv2-ht--v2 .htv2-film-watch'), NAVY = (css.match(/--v2-navy:(#[0-9a-f]{6})/i) || [])[1];
  ok(/position:absolute/.test(band) && /bottom:0/.test(band) && /background:var\(--v2-navy\)/.test(band) && /color:var\(--v2-white\)/.test(band) && ratio('#ffffff', NAVY) >= 4.5,
    'D3 the band sits along the picture\'s bottom edge, white on the page\'s navy (' + ratio('#ffffff', NAVY).toFixed(1) + ':1)');
  ok(/fill:var\(--ht-red\)/.test(rule('.hdlv2-ht--v2 .htv2-film-pic circle')) && !/fill-opacity/.test(rule('.hdlv2-ht--v2 .htv2-film-pic circle')) && /width:120px/.test(rule('.hdlv2-ht--v2 .htv2-film-pic')) && /width:160px/.test(rule('.hdlv2-ht--v2 .htv2-film-intro .htv2-film-pic')),
    'D3 the disc is the page\'s red, solid; the pictures keep their size (120 and 160 px)');
}

/* ---------- X4: nothing else moved ---------- */
console.log('--- X4 nothing else moved');
{
  const PIN = [['assets/js/hdlv2-healthspan-timeline.js', '3e75dcf508ad7e00fa8e636d8b497491', 'the number model', 'build 54\'s with plan 53 merged in (plan 54 changed it on purpose: hdlv2_ff_ht_paths_v2 and hdlv2_ff_ht_science_v2, off unless set; test-call-1206b-guard.js pins the numbers off; plan 53: the links rows and box, no number; plan 58: one word in the refused-copy note, no number; plan 62: the practitioner line, no number)'], ['assets/js/hdlv2-healthspan-timeline-traj.js', 'a4ec38e13bc6b21bd3f84ee48b635327', 'the traj file', 'build 54\'s (plan 54 added bump() and lift(); arc() unchanged, test-call-1206b-guard.js)'],
    ['assets/js/hdl-trajectory-chart-hero.js', '68c935e2b50f4277353d8e4d2a03a584', 'the chart engine'], ['includes/sprint-2c/class-hdlv2-healthspan-timeline.php', '70e34904884112a8befb875d3a1bc4cc', 'the PHP', 'build 54\'s (plan 54 changed it on purpose: the two switches; test-paths-science-flags.php)'],
    ['assets/css/hdlv2-healthspan-timeline.css', 'd67760ed3332ee9e43c26ea2b5d6a46f', 'the old look\'s stylesheet'], ['assets/js/hdlv2-healthspan-timeline-invest.js', 'd43357cf894aded6c1b2a60dd58922e3', 'the invest file', 'build 54\'s (plan 54 changed it on purpose: the notes as pop-ups; test-call-1205-invest.js d)']];
  PIN.forEach(([f, h, words, at]) => ok(md5(f) === h, 'X4 ' + words + ' is byte for byte ' + (at || 'build 45\'s') + ' (' + f + ' ' + md5(f) + ')'));
  ['tests/healthspan-timeline/test-model.js', 'tests/healthspan-timeline/scenario-bars-v2.js'].forEach(t => {
    const r = spawnSync(process.execPath, [path.join(plugin, t)], { encoding: 'utf8' }), tail = (r.stdout || '').trim().split('\n').pop();
    ok(r.status === 0, 'X4 ' + t + ' passes unchanged (' + tail + ')');
  });
}

finish();
