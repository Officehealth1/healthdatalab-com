#!/usr/bin/env node
/**
 * Plan 45 (BUILD 45): the Timeline page after Matthew's 12-06 call, new design only (hdlv2_ff_ht_design_v2). Runs the
 * REAL model, the REAL shared chart engine (never edited), the REAL traj file, the REAL invest file and the REAL v2 view
 * in one vm, with the small DOM of test-plan43-two-lines.js (copied here, so that file stays as it is) plus events,
 * focus and <dialog> as the browser runs them; reads the REAL v2 stylesheet. test-films-shape.php pins the server's
 * side of V2. People as the test page has them: a biological age, model 3, bars_v2 on, the test buyer's household
 * (52, F, 1.05x; a spouse of 47 and a child of 27, both "Same as you").
 *
 *   V1  no film is a <details>; each is a button named "Watch me: the video for <section>" (plan 54); the page holds one <dialog>; before
 *       a press nothing on the page has an address on the video host; a press opens the dialog with a frame on
 *       youtube-nocookie.com/embed/<id> titled "Video: <section>"; Close, Escape (cancel) and a press on the backdrop
 *       each close it, leave the frame with no address, and put the focus back on the pressed button; no native popup;
 *       the page behind does not scroll while it is open
 *   V2  (view) the frame's shape is w / h from the server, or 16 / 9 with none or a bad pair; as large as fits
 *   V3  a line on the slider at the reader's own pace, (rate0 - 0.6) / 1.0 along the thumb's travel, with the words "My
 *       current pace" under it; no button (Quim, 2026-12-06: "remove the button, just show the line"), no #htv2-reset, no
 *       "Back to my current path"; dragging back to the line (and "Start now") gives every figure as at first paint; in
 *       the free view the line is inside the veil and a new "pace of ageing" moves it
 *   V4  Potential's dropdown reads "Details"; each stage row starts with its colour square; no colour key at science 0,
 *       only the purple key above 0; it stays open across a slider move; "Probable path" keeps its key
 *   V5  the stylesheet's space: sections 90 px (phones 66), "Probable path" 72 above, the last band 51 above and 90
 *       below, 18 px under a section's title row, the panel's top margin 64 px
 *   V6  no "Group by relationship" with a family pack; a kept group: true gives one list by year of birth and is
 *       written back unchanged
 *   V7  the lanes' ruler holds at every pace 0.60-1.60, wait 0 and 5, science off; the buyer's lane never longer at a
 *       faster pace; science at wild re-makes it and no bar runs past the track
 *   V8  a lane is the name and the track; no figures, no small text; the bar's spoken label as before; a 40-letter name
 *       on one line, whole in title
 *   V9  one small box per loved one under the lanes: name, dots, one line "<relationship> · age N · W weeks together";
 *       W the lane's old figure; the dots add up to W in stage order, at most 15 shapes; W in #1f6a28; dots hidden from
 *       screen readers, the box's label says it all; veiled in the free view; Edit people adds and removes a box
 *   V10 "Book my Comprehensive Report" opens in a new tab, and says so to screen readers
 *   V11 (plan 46) no small line under the result block: the "T years left · R on today's path" line of plan 45 is gone
 *       (Matthew asked for his facts in small, test-call-1206-video.js X1); the rate note follows the block, at every
 *       pace, science and wait, and in the free view
 *   V12 nothing else moved: the model, the traj file, the engine and the old look's stylesheet byte for byte; the
 *       number suites pass
 *
 * Run:  node tests/healthspan-timeline-v2/test-call-1206.js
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

/* ---------- V1: the video pop-up ---------- */
console.log('--- V1 the video pop-up');
const IDS = { intro: 'AAAAAAAAAAA', probable: 'BBBBBBBBBBB', potential: 'CCCCCCCCCCC', loved: 'DDDDDDDDDDD', invest: 'EEEEEEEEEEE', panel: 'FFFFFFFFFFF' };
const NAMES = { intro: 'how to use your timeline', probable: 'Probable path', potential: 'Potential', loved: 'Time with loved ones', invest: 'Invest a little now, or a lot later', panel: 'Change your numbers' };
const FILMS = { intro: { id: IDS.intro, w: 1280, h: 826 }, probable: { id: IDS.probable }, potential: { id: IDS.potential, image: 'https://example.test/p.jpg' }, loved: { id: IDS.loved, w: 50, h: 826 }, invest: { id: IDS.invest }, panel: { id: IDS.panel, w: 720, h: 1280 } };
const HOST = /youtube|youtu\.be|ytimg|googlevideo/i;
const hostAddr = P => { const out = []; (function walk(e) { e.children.forEach(c => { c.attrs.forEach(([k, v]) => { if (HOST.test(v)) out.push(c.tagName + '[' + k + ']'); }); walk(c); }); })(P.doc.body); return out; };
const fb = tryBoot(buyerCfg({ cfg: { films: FILMS } }), { store: keepWith(HOUSE) }), FB = fb.P;
ok(!!FB, 'V1 the page boots with a film in all six sections' + (fb.err ? ': ' + fb.err.message : ''));
if (FB) {
  const btns = FB.root.querySelectorAll('.htv2-film'), dlgs = FB.root.querySelectorAll('dialog'), dlg = dlgs[0];
  ok(!FB.root.querySelector('details.htv2-film') && !FB.root.querySelector('summary .htv2-film-pic'), 'V1 no film is a <details>');
  ok(btns.length === 6 && btns.every(b => b.tagName === 'button' && b.getAttribute('type') === 'button'), 'V1 six films, each a <button type="button"> (' + btns.map(b => b.tagName).join(', ') + ')');
  ok(btns.length === 6 && btns.every(b => NAMES[b.dataset.film] && txt(b.querySelector('.htv2-sr')) === 'Watch me: the video for ' + NAMES[b.dataset.film] && b.querySelectorAll('[aria-hidden="true"]').some(e => txt(e) === 'Watch me')), 'V1 each is named "Watch me: the video for <section>" (plan 54; the visible "Watch me" is hidden from screen readers, the name says it) (' + btns.map(b => txt(b.querySelector('.htv2-sr'))).join(' | ') + ')');
  ok(new Set(btns.map(b => b.dataset.film)).size === 6, 'V1 one button per section');
  ok(dlgs.length === 1, 'V1 the page holds one <dialog> (' + dlgs.length + ')');
  ok(hostAddr(FB).length === 0, 'V1 before a press nothing on the page has an address on the video host (' + hostAddr(FB).join(', ') + ')');
  ok(!!dlg && !dlg.closest('.htv2-veil') && !dlg.closest('section') && !dlg.closest('aside'), 'V1 the dialog sits outside every section, the panel and any veil');
  const closeBtn = dlg && dlg.children[0], frame = () => dlg.querySelector('iframe');
  ok(!!closeBtn && closeBtn.tagName === 'button' && closeBtn.getAttribute('type') === 'button' && txt(closeBtn) === 'Close the video', 'V1 a Close button comes first in the dialog: "' + txt(closeBtn) + '"');
  ok(!!dlg && !dlg.open, 'V1 the dialog is closed at first paint');
  const by = k => btns.find(b => b.dataset.film === k);
  const ways = [['the Close button', () => click(closeBtn)], ['Escape (cancel)', () => escape(dlg)], ['a press on the backdrop', () => fire(dlg, 'click')]];
  ['potential', 'probable', 'loved', 'intro', 'invest', 'panel'].forEach((k, i) => {
    const b = by(k); if (!b || !dlg) return ok(false, 'V1 ' + k + ': no button or no dialog');
    b.focus(); click(b);
    const f = frame(), src = f ? f.getAttribute('src') || '' : '';
    ok(dlg.open && FB.doc.modal === dlg, 'V1 ' + k + ': a press opens the dialog as a modal');
    ok(src.indexOf('https://www.youtube-nocookie.com/embed/' + IDS[k] + '?') === 0 && /autoplay=1/.test(src) && /cc_load_policy=1/.test(src), 'V1 ' + k + ': the frame plays youtube-nocookie.com/embed/' + IDS[k] + ' with captions on (' + src + ')');
    ok(!!f && f.getAttribute('title') === 'Video: ' + NAMES[k], 'V1 ' + k + ': the frame is titled "Video: ' + NAMES[k] + '"');
    ok(FB.doc.activeElement === closeBtn, 'V1 ' + k + ': the focus lands on the Close button');
    if (k === 'panel') { fire(f.parentNode, 'click'); ok(dlg.open, 'V1 a press on the film\'s own frame does not close it'); }
    const [how, act] = ways[i % 3];
    act();
    ok(!dlg.open, 'V1 ' + k + ': ' + how + ' closes it');
    ok(!!frame() && !frame().hasAttribute('src') && hostAddr(FB).length === 0, 'V1 ' + k + ': closed, the frame has no address and nothing on the page names the video host');
    ok(FB.doc.activeElement === b, 'V1 ' + k + ': the focus is back on the pressed button');
  });
  ok(!/\b(alert|confirm|prompt)\s*\(/.test(viewSrc), 'V1 no native popup in the view (alert, confirm, prompt)');
  ok(/html:has\(\.hdlv2-ht--v2 \.htv2-dlg\[open\]\)\{[^}]*overflow:hidden/.test(css), 'V1 the page behind does not scroll while the video is open');
  const bd = rule('.hdlv2-ht--v2 .htv2-dlg::backdrop');
  ok(/background:rgba\(27,42,74,\.7\)/.test(bd) && /backdrop-filter:blur\(4px\)/.test(bd), 'V1 the backdrop is the page\'s navy at 70 % with a 4 px blur (' + bd + ')');
  // V2, the view's side: the frame takes the film's own shape
  console.log('--- V2 the film\'s shape (view)');
  const arOf = k => { const b = by(k); if (!b || !dlg) return NaN; click(b); const w = dlg.querySelector('.htv2-dlg-frame'), ar = w ? +w.style['--ar'] : NaN; dlg.close(); return ar; };
  ok(Math.abs(arOf('intro') - 1280 / 826) < 1e-3, 'V2 a film with w 1280 and h 826: the frame is 1280 / 826 wide to high (' + arOf('intro').toFixed(4) + ')');
  ok(Math.abs(arOf('probable') - 16 / 9) < 1e-3, 'V2 a film with no size: 16 / 9 (' + arOf('probable').toFixed(4) + ')');
  ok(Math.abs(arOf('loved') - 16 / 9) < 1e-3, 'V2 a pair the server would drop (50 x 826): 16 / 9 (' + arOf('loved').toFixed(4) + ')');
  ok(Math.abs(arOf('panel') - 720 / 1280) < 1e-3, 'V2 an upright film (720 x 1280): 720 / 1280 (' + arOf('panel').toFixed(4) + ')');
  const fr = rule('.hdlv2-ht--v2 .htv2-dlg-frame');
  ok(/aspect-ratio:var\(--ar\)/.test(fr) && /width:min\(960px,calc\(100vw - 32px\),calc\(\(100dvh - 120px\) \* var\(--ar\)\)\)/.test(fr), 'V2 the frame is as large as fits: 960 px, the screen less 32 px, or the height less 120 px times w / h (' + fr + ')');
  // the free view: every film plays, the dialog outside the veil
  const fv = tryBoot(Object.assign(FREE(), { films: FILMS })), FV = fv.P;
  ok(!!FV && FV.root.querySelectorAll('.htv2-film').every(b => !b.closest('.htv2-veil')) && !!FV.root.querySelector('dialog') && !FV.root.querySelector('dialog').closest('.htv2-veil'), 'V1 free view: every film and the dialog are outside the veil');
}

/* ---------- V3: the "My current pace" line ---------- */
console.log('--- V3 the "My current pace" line');
{
  const thumb = +((/::-webkit-slider-thumb\{[^}]*?width:(\d+)px/.exec(css) || [])[1]);
  const mark = A.$('.htv2-now-line'), wrap = mark && mark.parentNode, tag = A.$('.htv2-now-tag');
  const fOf = e => (e.style['--f'] != null ? +e.style['--f'] : +((/--f:([\d.]+)/.exec(e.getAttribute('style') || '') || [])[1]));
  ok(!!mark && mark.getAttribute('aria-hidden') === 'true' && !!wrap && !!wrap.querySelector('#htv2-rate'), 'V3 the slider has a mark beside it, hidden from screen readers');
  ok(!!wrap && Math.abs(fOf(wrap) - (1.05 - 0.6) / 1.0) < 1e-4, 'V3 the mark\'s place is (rate0 - 0.6) / 1.0 = 0.45 (' + (wrap ? fOf(wrap) : '-') + ')');
  const ml = rule('.hdlv2-ht--v2 .htv2-now-line');
  ok(thumb === 22 && ml.includes('left:calc(' + thumb / 2 + 'px + (100% - ' + thumb + 'px) * var(--f))'), 'V3 the mark is placed along the thumb\'s travel (thumb ' + thumb + ' px: ' + ml + ')');
  ok(!!tag && tag.tagName === 'span' && txt(tag) === 'My current pace' && tag.closest('.htv2-now-row').getAttribute('aria-hidden') === 'true' && tag.closest('.htv2-pace') === wrap, 'V3 the words "My current pace" under the line, part of the mark');
  ok(!!wrap && !wrap.querySelector('button') && !A.$('#htv2-now') && !A.root.querySelectorAll('button').some(b => /current pace/i.test(b.textContent)), 'V3 no button: the reader drags back to the line (Quim, 2026-12-06)');
  ok(rule('.hdlv2-ht--v2 .htv2-now-tag').includes('calc(' + thumb / 2 + 'px + (100% - ' + thumb + 'px) * var(--f) - 55px)'), 'V3 the words sit centred under the line, kept inside the row');
  ok(!A.$('#htv2-reset') && !/Back to my current path/.test(viewSrc) && !/Back to my current path/.test(A.root.textContent), 'V3 no #htv2-reset and no words "Back to my current path" anywhere');
  // the line follows each reader's own pace from their report, not a fixed place
  [[1.3, 0.7], [0.75, 0.15], [1.6, 1]].forEach(([r0, f]) => {
    const R = tryBoot(buyerCfg({ cfg: { you: { name: 'Kim', born: NOW - 52, sex: 'F', bio: Math.round(52 * r0 * 10) / 10, rate0: r0, life_scores: [] } } })).P, el = R && R.$('.htv2-pace');
    const got = el ? fOf(el) : NaN;
    ok(Math.abs(got - f) < 1e-4, 'V3 a reader at ' + r0.toFixed(2) + '×: the line sits at ' + got + ' of the track (' + f + ')');
  });
  const IDS3 = ['#htv2-current-body', '#htv2-shift-body', '#htv2-lanes', '#htv2-result', '#htv2-rate-note', '#htv2-facts-line', '#htv2-wait-sum', '#htv2-wait-line', '#htv2-traj-sum'];
  const snap = () => IDS3.map(s => ser(A.$(s))).join('\n');
  const first = snap();
  preset(A, 0.7); wait(A, 5); slide(A, 0.83);
  ok(snap() !== first, 'V3 a new pace and a wait change the figures');
  home(A); A.F.settle();
  ok(A.S().you.rate === 1.05 && A.S().delay === 0 && A.$('#htv2-rate').value === '1.05' && A.$('#htv2-rate-out').value === '1.05×', 'V3 the slider dragged back onto the line and "Start now": 1.05×, no wait');
  ok(snap() === first, 'V3 every figure is as at first paint');
  // the free view
  const fv = tryBoot(FREE()), FV = fv.P;
  const fm = FV && FV.$('.htv2-now-line');
  ok(veiled(fm) && veiled(FV.$('.htv2-now-tag')), 'V3 free view: the line and its words are inside the veil');
  if (fm) {
    const r0 = FV.$('#htv2-y-rate0'); r0.value = '1.30'; fire(r0, 'change');
    ok(Math.abs(fOf(fm.parentNode) - 0.7) < 1e-4, 'V3 free view: a new "pace of ageing" (1.30) moves the mark to 0.70 (' + fOf(fm.parentNode) + ')');
  }
}

/* ---------- V4: "Details" ---------- */
console.log('--- V4 "Details"');
{
  const STAGES = A.V.STAGES, more = () => A.$('#htv2-shift-body .htv2-more');
  ok(!!more() && txt(more().querySelector('summary')) === 'Details', 'V4 Potential\'s dropdown reads "Details" (' + txt(more() && more().querySelector('summary')) + ')');
  const rows = more() ? more().querySelectorAll('tbody tr') : [];
  ok(rows.length === 5 && rows.every((r, i) => { const th = r.children[0], sq = th.children[0]; return !!sq && sq.tagName === 'i' && sq.getAttribute('class') === 'htv2-sq' && sq.getAttribute('aria-hidden') === 'true' && (sq.getAttribute('style') || '').includes('--c:' + STAGES[i].hex) && txt(th) === STAGES[i].label; }),
    'V4 its five rows each start with a square in the stage\'s colour, the stage\'s label after it');
  ok(/\.htv2-sq\{[^}]*background:var\(--c\)/.test(css), 'V4 the square is filled with its stage\'s colour');
  ok(!A.$('#htv2-shift-body .htv2-legend'), 'V4 science at 0: Potential has no colour key');
  science(A, 50);
  const lg = A.root.querySelectorAll('#htv2-shift-body .htv2-legend');
  ok(lg.length === 1 && lg[0].children.length === 1 && txt(lg[0]) === 'Purple: years future science may add', 'V4 science above 0: only the purple key (' + lg.map(txt).join(' | ') + ')');
  science(A, 0);
  more().open = true; slide(A, 0.9);
  ok(more().open, 'V4 it stays open across a slider move');
  const ck = A.$('#htv2-current-body .htv2-legend');
  ok(!!ck && ck.children.length === 5 && ck.children.every((s, i) => txt(s) === STAGES[i].name + ' · ' + STAGES[i].label), '"Probable path" keeps its key under its own bar');
  slide(A, 1.05);
}

/* ---------- V5: space ---------- */
console.log('--- V5 space');
{
  const want = [
    ['.hdlv2-ht--v2 .htv2-sec', false, 'padding:90px 0', 'sections 90 px above and below'],
    ['.hdlv2-ht--v2 .htv2-sec', true, 'padding:66px 0', 'phones: sections 66 px'],
    ['.hdlv2-ht--v2 #htv2-current', false, 'padding-top:72px', '"Probable path" 72 px above'],
    ['.hdlv2-ht--v2 .htv2-band-off', false, 'padding:51px 0 90px', 'the last band 51 px above and 90 below'],
    ['.hdlv2-ht--v2 .htv2-lead', false, 'margin-top:18px', '18 px under a section\'s title row'],
    ['.hdlv2-ht--v2 .htv2-band-close > h2 + p', false, 'margin-top:18px', '18 px under the closing card\'s title'],
    ['.hdlv2-ht--v2 .htv2-traj-box', false, 'margin-top:18px', '18 px under "Your trajectory"'],
    ['.hdlv2-ht--v2 .htv2-side', false, 'margin:64px -16px 0', 'the panel\'s top margin 64 px']
  ];
  want.forEach(([sel, phone, decl, words]) => { const b = rule(sel, phone); ok(b.split(';').includes(decl), 'V5 ' + words + ' (' + sel + (phone ? ', phones' : '') + ': ' + b + ')'); });
}

/* ---------- V6: no "Group by relationship" ---------- */
console.log('--- V6 group');
{
  const tok = 'a'.repeat(64), links = { url: 'https://example.test/wp-json/hdl-v2/v1/timeline/links', nonce: 'n', family: true };
  const people = HOUSE.concat([{ id: 'p', name: 'Pat', rel: 'parent', born: NOW - 78, sex: 'F', rate: 1.1 }, { id: 'g', name: 'Gia', rel: 'grandchild', born: NOW - 3, sex: 'F', rate: 'same' }, { id: 'f', name: 'Fay', rel: 'friend', born: NOW - 60, sex: 'F', rate: 'same' }]);
  const g = tryBoot(buyerCfg({ cfg: { links } }), { search: '?t=' + tok, store: { 'hs-state-7': { people, group: true } } }), G = g.P;
  ok(!!G, 'V6 the page boots with a family pack' + (g.err ? ': ' + g.err.message : ''));
  if (G) {
    ok(!!G.$('#htv2-editor') && !G.$('#ht-group') && !/Group by relationship/.test(G.root.textContent) && !G.root.querySelector('.htv2-group'), 'V6 no #ht-group, no "Group by relationship", no group headings');
    const order = G.root.querySelectorAll('.htv2-others .htv2-lane').map(l => l.dataset.lane), want = people.map(p => p.id); // plan 62 (Matthew, 12-07): the list's own order; was by year of birth
    ok(order.join() === want.join(), 'V6 with group: true kept, the lanes are one list in the people list\'s own order (plan 62) (' + order.join(', ') + ')');
    ok(G.V.keepOf().group === true, 'V6 the kept value is written back unchanged (group: true)');
  }
  ok(!/\.htv2-group\{|ht-group-btn/.test(css), 'V6 the group\'s two style rules are gone');
}

/* ---------- V7: lanes on a scale that holds ---------- */
console.log('--- V7 the lanes\' scale');
const segEnds = (P, sel) => P.root.querySelectorAll(sel).map(s => { const st = s.getAttribute('style') || '', l = +((/left:([\d.]+)%/.exec(st) || [])[1]), w = +((/width:([\d.]+)%/.exec(st) || [])[1]); return l + w; });
{
  const ruler = () => ser(A.$('.htv2-ruler')), base = ruler();
  let moved = 0, longer = 0, steps = 0;
  [0, 5].forEach(d => {
    wait(A, d);
    let last = Infinity;
    for (let k = 60; k <= 160; k++) {
      slide(A, k / 100); steps++;
      if (ruler() !== base) moved++;
      const end = Math.max(0, ...segEnds(A, '.htv2-lane-you .htv2-lbar .htv2-seg'));
      if (end > last + 1e-9) longer++;
      last = end;
    }
  });
  ok(steps === 202 && moved === 0, 'V7 at every pace from 0.60 to 1.60, wait 0 and 5, science off, the ruler\'s years and places are identical (' + moved + ' of ' + steps + ' differ)');
  ok(longer === 0, 'V7 the buyer\'s lane is never longer at a faster pace (' + longer + ')');
  wait(A, 0); slide(A, 0.6); science(A, 100);
  const all = segEnds(A, '.htv2-lane .htv2-seg');
  ok(ruler() !== base, 'V7 science at wild, pace 0.60: the ruler is re-made');
  ok(all.length > 0 && Math.max(...all) <= 100.01, 'V7 science at wild: no bar ends past the track (' + Math.max(...all).toFixed(2) + ' %)');
  science(A, 0); slide(A, 1.05);
}

/* ---------- V8: a lane is a name and a bar ---------- */
console.log('--- V8 lanes');
{
  const lanes = A.root.querySelectorAll('.htv2-lane');
  ok(lanes.length === 3 && lanes.every(l => l.children.length === 2 && l.children[0].getAttribute('class') === 'htv2-ln-name' && l.children[1].getAttribute('class') === 'htv2-track'), 'V8 a lane has two parts, the name and the track (' + lanes.map(l => l.children.length).join(', ') + ')');
  ok(!A.root.querySelector('.htv2-ln-fig') && !A.root.querySelector('.htv2-ln-name small'), 'V8 no figures on the right, no small text under a name');
  ok(!/htv2-ln-fig/.test(css) && rule('.hdlv2-ht--v2 .htv2-axis,.hdlv2-ht--v2 .htv2-lane').split(';').includes('grid-template-columns:120px minmax(0,1fr)') && rule('.hdlv2-ht--v2 .htv2-axis,.hdlv2-ht--v2 .htv2-lane', true).split(';').includes('grid-template-columns:96px minmax(0,1fr)'), 'V8 the stylesheet\'s lane is two columns, phones too');
  // the bar's spoken label as build 44 said it, worked out here from the view's own laneStages
  const S = A.S(), V = A.V, alive = s => s >= 1 && s <= 5;
  const oldLabel = p => {
    const cur = V.laneStages(p, NOW, NOW + 120, false), plusOn = S.fs > 0, base = plusOn ? V.laneStages(p, NOW, NOW + 120, false, true) : null;
    const have = [0, 0, 0, 0, 0, 0, 0], seen = [0, 0, 0, 0, 0, 0, 0]; if (base) base.forEach(s => { have[s]++; });
    const plus = base ? cur.map(s => alive(s) && seen[s]++ >= have[s]) : null, nAdd = plus ? plus.filter(Boolean).length : 0;
    const said = V.STAGES.map((s, i) => { const c = cur.filter(v => v === i + 1).length; return c ? s.label + ' ' + c + ' years' : ''; }).filter(Boolean).join(', ');
    const per = !nAdd ? '' : ': ' + V.STAGES.map((s, i) => { const c = cur.filter((v, k) => plus[k] && v === i + 1).length; return c ? s.label + ' ' + c : ''; }).filter(Boolean).join(', ');
    return p.name + ', from today: ' + (said || 'no years ahead on this path') + (plus ? '. Future science may add ' + nAdd + ' of these years' + per : '');
  };
  [['today', () => {}], ['Optimal', () => preset(A, 0.7)], ['Optimal + science wild', () => science(A, 100)], ['Poor + wait 5', () => { science(A, 0); preset(A, 1.25); wait(A, 5); }]].forEach(([name, act]) => {
    act();
    const who = [S.you].concat(S.people), got = A.root.querySelectorAll('.htv2-lbar').map(b => b.getAttribute('aria-label'));
    ok(got.length === 3 && who.every((p, i) => got[i] === oldLabel(p)), 'V8 ' + name + ': each bar\'s spoken label is as before (' + got[0] + ')');
  });
  home(A);
  const long = 'Bartholomew Montgomery-Fitzwilliam Smyth', lb = tryBoot(buyerCfg(), { store: keepWith([{ id: 'l', name: long, rel: 'friend', born: NOW - 40, sex: 'M', rate: 'same' }]) }), L = lb.P;
  const nm = L && L.$('.htv2-lane[data-lane="l"] .htv2-ln-name b');
  ok(long.length === 40 && !!nm && nm.getAttribute('title') === long && txt(nm) === long, 'V8 a 40-letter name: the whole name in the lane and in its title');
  const nb = rule('.hdlv2-ht--v2 .htv2-ln-name b');
  ok(/white-space:nowrap/.test(nb) && /overflow:hidden/.test(nb) && /text-overflow:ellipsis/.test(nb) && !/overflow-wrap:anywhere/.test(nb), 'V8 a name stays on one line, cut with "…" when too long (' + nb + ')');
}

/* ---------- V9: a small box per loved one ---------- */
console.log('--- V9 the boxes');
const PIECE = /grid-area:(\d+)\/(\d+)\/span (\d+)\/span (\d+)/;
const ROW = 28; // plan 54 (D1): dots to a row, so four narrower boxes keep the dot's size
/** The dots a box draws, as stage counts in order, plus how many shapes drew them and whether they fill 0..W-1 in stage order. */
function dotsOf(box, STAGES) {
  const pieces = box.querySelectorAll('.htv2-dots i'), byStage = STAGES.map(() => []);
  let bad = 0;
  pieces.forEach(p => {
    const st = p.getAttribute('style') || '', m = PIECE.exec(st), i = STAGES.findIndex(s => st.includes('--c:' + s.hex));
    if (!m || i < 0) { bad++; return; }
    const [r, c, h, w] = m.slice(1).map(Number);
    for (let y = r - 1; y < r - 1 + h; y++) for (let x = c - 1; x < c - 1 + w; x++) { if (x >= ROW) bad++; byStage[i].push(y * ROW + x); }
  });
  const flat = [].concat(...byStage), counts = byStage.map(a => a.length);
  const inOrder = flat.every((v, k) => v === k); // stage by stage, row by row, no gap and no overlap
  return { counts, shapes: pieces.length, total: flat.length, inOrder: inOrder && !bad };
}
/** Largest remainder: whole weeks per stage that add up to the rounded total, ties to the earlier stage. */
function share(parts) {
  const W = Math.round(sum(parts)), fl = parts.map(Math.floor);
  let left = W - sum(fl);
  parts.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).forEach(([, i]) => { if (left > 0) { fl[i]++; left--; } });
  return fl;
}
function boxCheck(P, label) {
  const S = P.S(), V = P.V, M = P.M, rest = S.people.concat((S.links || []).map(l => M.linkedPerson(l, S.you)));
  const lanes = P.root.querySelectorAll('.htv2-others .htv2-lane').map(l => l.dataset.lane), boxes = P.root.querySelectorAll('.htv2-box');
  const holder = P.$('#htv2-lanes'), wrap = P.$('#htv2-lanes .htv2-boxes'), kids = holder ? holder.children : [];
  ok(!!wrap && kids.indexOf(wrap) > kids.indexOf(P.$('#htv2-lanes .htv2-tl')), 'V9 ' + label + ': the boxes sit inside #htv2-lanes, after the lanes');
  ok(boxes.length === rest.length && boxes.map(b => b.dataset.box).join() === lanes.join(), 'V9 ' + label + ': one box per loved one, none for the buyer, in the lanes\' order (' + boxes.map(b => b.dataset.box).join(', ') + ')');
  const shapes = [];
  boxes.forEach(b => {
    const p = rest.find(q => String(q.id) === b.dataset.box); if (!p) return ok(false, 'V9 ' + label + ': box for an unknown person');
    const parts = M.weeksTogether(p, 'new'), W = Math.round(sum(parts)), age = NOW - p.born;
    const line = (String(p.name).toLowerCase() === p.rel ? [] : [p.rel]).concat([age >= 0 ? 'age ' + age : 'born ' + p.born, W + (W === 1 ? ' week' : ' weeks') + ' together']).join(' · ');
    const name = b.querySelector('.htv2-box-name'), ln = b.querySelector('.htv2-box-line'), wk = ln && ln.querySelector('b.htv2-wk'), d = dotsOf(b, V.STAGES), want = share(parts);
    shapes.push(d.shapes);
    ok(!!name && txt(name) === p.name && name.getAttribute('title') === p.name, 'V9 ' + label + ', ' + p.name + ': the name, whole in its title');
    ok(txt(ln) === line && !!wk && txt(wk) === String(W), 'V9 ' + label + ', ' + p.name + ': one line "' + line + '" (' + txt(ln) + '), W = the lane\'s old figure, in its own mark');
    ok(d.total === W && d.inOrder && d.counts.join() === want.join(), 'V9 ' + label + ', ' + p.name + ': the dots add up to ' + W + ' in stage order (' + d.counts.join('/') + ', largest remainder ' + want.join('/') + ')');
    ok(d.shapes <= 15, 'V9 ' + label + ', ' + p.name + ': ' + W + ' weeks in ' + d.shapes + ' shapes (at most 15)');
    const dots = b.querySelector('.htv2-dots'), byStage = V.STAGES.map((s, i) => (want[i] ? s.label + ' ' + want[i] : '')).filter(Boolean).join(', ');
    const aria = p.name + ', ' + line + (W ? '. By your stage: ' + byStage : '');
    ok((!dots || dots.getAttribute('aria-hidden') === 'true') && b.getAttribute('role') === 'img' && b.getAttribute('aria-label') === aria, 'V9 ' + label + ', ' + p.name + ': dots hidden from screen readers; the box says "' + b.getAttribute('aria-label') + '"');
  });
  return shapes;
}
{
  boxCheck(A, 'test buyer today');
  preset(A, 0.7); boxCheck(A, 'test buyer at Optimal'); home(A);
  // the most weeks one box was found to need (planner-check part 2): 30, own pace 1.60, chosen 0.60, science wild, a spouse
  // (plan 46: a kept pace is no longer put back, so the slider is moved to 0.60 here; the kept science still comes back)
  const big = tryBoot(buyerCfg({ cfg: { you: { name: 'Kim', born: NOW - 30, sex: 'F', bio: 48.0, rate0: 1.6, life_scores: [] } } }), { store: { 'hs-state-7': { people: [{ id: 's', name: 'Sam', rel: 'spouse', born: NOW - 27, sex: 'F', rate: 'same' }], rate: 0.6, fs: 100 } } }).P;
  if (big) { slide(big, 0.6); big.F.settle(); }
  const bw = big ? Math.round(sum(big.M.weeksTogether(big.S().people[0], 'new'))) : 0;
  ok(bw > 1500, 'V9 the big case has ' + bw + ' weeks in one box');
  if (big) boxCheck(big, 'age 30 at 0.60 with science wild');
  // the line's words: a name that is its relationship, someone not yet born, one week
  const odd = [{ id: 'g', name: 'Grandchild', rel: 'grandchild', born: NOW - 2, sex: 'F', rate: 'same' }, { id: 'u', name: 'Ula', rel: 'grandchild', born: NOW + 2, sex: 'F', rate: 'same' }];
  const O = tryBoot(buyerCfg(), { store: keepWith(odd) }).P;
  if (O) {
    boxCheck(O, 'odd names');
    ok(/^age 2 · /.test(txt(O.$('.htv2-box[data-box="g"] .htv2-box-line'))) && /^grandchild · born \d{4} · /.test(txt(O.$('.htv2-box[data-box="u"] .htv2-box-line'))), 'V9 the relationship left out when the name is that word; "born YYYY" for someone not yet born');
  }
  let one = null;
  for (let y = NOW; y <= NOW + 60 && !one; y++) for (const rel of ['friend', 'other']) {
    const P1 = bootPage(buyerCfg({ cfg: { you: { name: 'Kim', born: NOW - 75, sex: 'M', bio: 90.0, rate0: 1.2, life_scores: [] } } }), { store: keepWith([{ id: 'o', name: 'Oz', rel, born: y, sex: 'M', rate: 'same' }]) });
    if (Math.round(sum(P1.M.weeksTogether(P1.S().people[0], 'new'))) === 1) { one = P1; break; }
  }
  ok(!!one && / · 1 week together$/.test(txt(one.$('.htv2-box-line'))), 'V9 one week reads "1 week together" (' + (one ? txt(one.$('.htv2-box-line')) : 'no case found') + ')');
  // the colour, the grid, one line for a name
  const good = (/--v2-good:(#[0-9a-f]{6})/i.exec(css) || [])[1];
  ok(good === '#1f6a28' && /\.htv2-wk\{[^}]*color:var\(--v2-good\)/.test(css) && ratio(good, '#ffffff') >= 4.5, 'V9 W is in #1f6a28, the page\'s own dark green (' + (good ? ratio(good, '#ffffff').toFixed(2) : '-') + ':1 on the white box)');
  ok(/background:var\(--v2-white\)/.test(rule('.hdlv2-ht--v2 .htv2-box')), 'V9 the box is white');
  ok(/grid-template-columns:repeat\(auto-fill,minmax\(190px,1fr\)\)/.test(rule('.hdlv2-ht--v2 .htv2-boxes')), 'V9 boxes of at least 190 px: four to a row in the main column at 1440 (plan 54, D1)');
  ok(/grid-template-columns:repeat\(28,1fr\)/.test(rule('.hdlv2-ht--v2 .htv2-dots')) && /grid-auto-rows:3\.5714cqw/.test(rule('.hdlv2-ht--v2 .htv2-dots')) && /3\.5714cqw 3\.5714cqw/.test(rule('.hdlv2-ht--v2 .htv2-dots i')), 'V9 28 dots to a row, one cell 3.5714cqw: a dot keeps its size in the narrower box (plan 54, D1)');
  const bn = rule('.hdlv2-ht--v2 .htv2-box-name');
  ok(/white-space:nowrap/.test(bn) && /text-overflow:ellipsis/.test(bn) && /overflow:hidden/.test(bn), 'V9 a long name stays on one line');
  ok(/Each dot is one full week\./.test(txt(A.$('#htv2-loved'))), 'V9 the lead says "Each dot is one full week."');
  // the free view
  const FV = tryBoot(FREE()).P, fbx = FV ? FV.root.querySelectorAll('.htv2-box') : [];
  ok(fbx.length > 0 && fbx.every(veiled), 'V9 free view: the boxes are inside a veil (' + fbx.length + ')');
  // Edit people
  const E = A, nBox = () => E.root.querySelectorAll('.htv2-box').length, n0 = nBox();
  E.$('#htv2-a-name').value = 'Sam'; E.$('#htv2-a-born').value = String(NOW - 10); E.$('#htv2-a-rel').value = 'child'; E.$('#htv2-a-sex').value = 'F'; E.$('#htv2-a-rate').value = 'same';
  fire(E.$('#htv2-add'), 'submit');
  ok(nBox() === n0 + 1, 'V9 adding a person in "Edit people" adds a box (' + n0 + ' to ' + nBox() + ')');
  const xs = E.root.querySelectorAll('#htv2-people .ht-x');
  if (xs.length) click(xs[xs.length - 1]);
  ok(nBox() === n0, 'V9 removing a person removes a box (' + nBox() + ')');
}

/* ---------- V10: the closing card's button opens a new tab ---------- */
console.log('--- V10 new tab');
{
  const C = tryBoot(buyerCfg({ cfg: { close: { url: 'https://example.test/book', price: '$297' } } }), { store: keepWith(HOUSE) }).P;
  const a = C && C.$('a.htv2-offer-btn'), sr = a && a.querySelector('.htv2-sr');
  ok(!!a && a.getAttribute('target') === '_blank' && a.getAttribute('rel') === 'noopener noreferrer', 'V10 "Book my Comprehensive Report" has target="_blank" and rel="noopener noreferrer"');
  ok(!!sr && txt(sr) === '(opens in a new tab)' && txt(a) === 'Book my Comprehensive Report (opens in a new tab)', 'V10 the hidden words "(opens in a new tab)" (' + txt(a) + ')');
}

/* ---------- V11 (plan 46): no small line under the result block ---------- */
console.log('--- V11 no small line under the block');
{
  const res = A.$('#htv2-result'), next = () => res.parentNode.children[res.parentNode.children.indexOf(res) + 1];
  ok(!A.$('#htv2-left') && !!next() && next().getAttribute('id') === 'htv2-rate-note', 'V11 the rate note follows the result block directly; no #htv2-left');
  let n = 0, bad = [];
  [['Optimal', () => preset(A, 0.7)], ['slider 0.90', () => slide(A, 0.9)], ['science 50', () => science(A, 50)], ['wait 5', () => wait(A, 5)], ['science 0, wait 0', () => { science(A, 0); wait(A, 0); }], ['Poor', () => preset(A, 1.25)], ['slider 1.05 + science wild', () => { slide(A, 1.05); science(A, 100); }], ['science 0', () => science(A, 0)]].forEach(([name, act]) => {
    act(); n++;
    if (A.$('#htv2-left') || /years left ·/.test(A.$('.htv2-side').textContent) || next().getAttribute('id') !== 'htv2-rate-note') bad.push(name);
  });
  ok(!bad.length && n === 8, 'V11 no "years left ·" in the panel as the pace, future science and the wait move (' + (bad.join(', ') || n + ' settings') + ')');
  home(A);
  const FV = tryBoot(FREE()).P;
  ok(!!FV && !FV.$('#htv2-left') && !/years left ·/.test(FV.$('.htv2-side').textContent), 'V11 free view: none either');
}

/* ---------- V12: nothing else moved ---------- */
console.log('--- V12 nothing else moved');
{
  const PIN = [['assets/js/hdlv2-healthspan-timeline.js', '3e75dcf508ad7e00fa8e636d8b497491', 'the number model', 'build 54\'s with plan 53 merged in (plan 54 changed it on purpose: hdlv2_ff_ht_paths_v2 and hdlv2_ff_ht_science_v2, off unless set; test-call-1206b-guard.js pins the numbers off; plan 53: the links rows and box, no number; plan 58: one word in the refused-copy note, no number; plan 62: the practitioner line, no number)'], ['assets/js/hdlv2-healthspan-timeline-traj.js', 'a4ec38e13bc6b21bd3f84ee48b635327', 'the traj file', 'build 54\'s (plan 54 added bump() and lift(); arc() unchanged, test-call-1206b-guard.js)'],
    ['assets/js/hdl-trajectory-chart-hero.js', '68c935e2b50f4277353d8e4d2a03a584', 'the chart engine'], ['assets/css/hdlv2-healthspan-timeline.css', 'd67760ed3332ee9e43c26ea2b5d6a46f', 'the old look\'s stylesheet'],
    ['assets/js/hdlv2-healthspan-timeline-invest.js', 'd43357cf894aded6c1b2a60dd58922e3', 'the invest file', 'build 54\'s (plan 54 changed it on purpose: the notes as pop-ups; test-call-1205-invest.js d)']];
  PIN.forEach(([f, h, words, at]) => ok(md5(f) === h, 'V12 ' + words + ' is byte for byte ' + (at || 'build 44\'s') + ' (' + f + ' ' + md5(f) + ')'));
  ['tests/healthspan-timeline/test-model.js', 'tests/healthspan-timeline/scenario-bars-v2.js'].forEach(t => {
    const r = spawnSync(process.execPath, [path.join(plugin, t)], { encoding: 'utf8' }), tail = (r.stdout || '').trim().split('\n').pop();
    ok(r.status === 0, 'V12 ' + t + ' passes unchanged (' + tail + ')');
  });
}

finish();
