#!/usr/bin/env node
/**
 * Plan 53 part 2 (BUILD 53): "Edit people" and the invite as Matthew asked on the 12-06 22:22 call, rows 17 to 23, on the
 * new page. The harness is test-call-1206-video.js's (copied, so that file stays as it is): the REAL model, the REAL
 * chart engine, the REAL traj file, the REAL invest file and the REAL v2 view in one vm, on a small DOM with events, with
 * fetch, the clipboard and the share sheet stubbed. The test buyer (Kim, 52, F, 1.05x) with two people added by guess
 * (Alex, Jo) and links on: an invited link (Mum), an accepted one (Sam), one that ran out (Gone), one ended (Old).
 *
 *   P1  row 17: no "End link"; every linked row ends in the guessed rows' × ("Remove <name>"), in every state; a press
 *       asks in the row, Confirm sends the DELETE, the person leaves the list, the lanes and the box; Keep puts it back;
 *       focus goes to the next row, else the add row; links the server returns as revoked are not listed
 *   P2  row 18: the box and the message say the link works for the next three days
 *   P3  row 19: the box holds a ready message to change: "Hi <name>," … the link once … the buyer's first name; Copy
 *       message copies the area's present text, Share passes it as the text; a change survives a redraw
 *   P4  row 21: the add row asks for "Birth year"
 *   P5  row 22: each person's block on its own background, white then the sheet's light grey, the two lists as one;
 *       the box beige; no rail; text on the grey at 4.5:1 or more
 *   P6  row 23: the add row's pace list ends in "Invite them to the free longevity report" where the page may invite;
 *       chosen, the person is added as "Same as you", then the invite runs and the same box opens; a refusal is said
 *       under the person's row
 *
 * Run:  node tests/healthspan-timeline-v2/test-call-1206b-invite.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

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
const engineSrc = read('assets/js/hdl-trajectory-chart-hero.js'), trajSrc = read('assets/js/hdlv2-healthspan-timeline-traj.js');
const modelSrc = read('assets/js/hdlv2-healthspan-timeline.js'), viewSrc = read('assets/js/hdlv2-healthspan-timeline-v2-view.js');
const investSrc = read('assets/js/hdlv2-healthspan-timeline-invest.js'), css = read('assets/css/hdlv2-healthspan-timeline-v2.css');
ok(!!(engineSrc && trajSrc && modelSrc && viewSrc && investSrc && css), 'the engine, the traj file, the model, the invest file, the v2 view and its stylesheet exist');
if (!(engineSrc && trajSrc && modelSrc && viewSrc && investSrc && css)) finish();

const { load } = require(path.join(plugin, 'tests/healthspan-timeline-model3/grid.js'));
const M0 = load(modelSrc).HDLV2HealthspanTimeline, NOW = M0.NOW_Y;

/* ---------- the page: test-call-1206-video.js's small DOM; plan 53 adds id, a textarea's value, select() and scrollIntoView() ---------- */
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
  // plan 53: a <textarea>'s value is its text until typed into, as in the browser
  get value() { return this.val !== null ? this.val : this.tagName === 'textarea' ? this.textContent : this.getAttribute('value') || ''; }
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
  get id() { return this.getAttribute('id') || ''; }
  select() { this.doc.selected = this; }
  scrollIntoView() {}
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
  const doc = makeDoc(), store = storage(o.store), ctx = { document: doc, console, location: { hash: '', search: o.search || '' }, HDLV2_HT: cfg, localStorage: store, fetch: o.fetch || (() => new Promise(() => {})), navigator: o.navigator, URLSearchParams };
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

const OFFER = { line: 'Your loved ones unlock with the full report.', button: 'Get the full report', url: 'https://example.test/full-report' };
/** The test page's data for the test buyer (52, F, biological age 55.0, 1.05x, model 3, bars_v2); o.cfg overrides. */
const buyerCfg = o => JSON.parse(JSON.stringify(Object.assign({ mode: 'full', model: 3, bars_v2: true, show_science: true, traj_two_lines: true, title: 'Healthspan Timeline', offer: OFFER, store: 'hs-state-7',
  you: { name: 'Kim', born: NOW - 52, sex: 'F', bio: 55.0, rate0: 1.05, life_scores: [] } }, (o && o.cfg) || {})));
const HOUSE = [{ id: 'a', name: 'Alex', rel: 'spouse', born: NOW - 47, sex: 'M', rate: 'same' }, { id: 'j', name: 'Jo', rel: 'child', born: NOW - 27, sex: 'F', rate: 'same' }];
const keepWith = people => ({ 'hs-state-7': { people } });

/* ---------- plan 53: the page with links on, its server and its device ---------- */
const URL0 = 'https://example.test/wp-json/hdl-v2/v1/timeline/links', OWNER = 'ab'.repeat(32);
const linkUrl = n => 'https://example.test/report/?invite=' + String(n).repeat(64).slice(0, 64);
const LINKS0 = () => [
  { id: 5, label: 'Mum', relationship: 'parent', born_guess: 1950, sex_guess: 'F', status: 'invited', shared: null, url: linkUrl(5) },
  { id: 4, label: 'Sam', relationship: 'sibling', born_guess: 1975, sex_guess: 'M', status: 'accepted', shared: { rate: 1.08, age: 49, sex: 'M' } },
  { id: 7, label: 'Gone', relationship: 'friend', born_guess: 1980, sex_guess: 'F', status: 'expired', shared: null },
  { id: 6, label: 'Old', relationship: 'friend', born_guess: 1981, sex_guess: 'M', status: 'revoked', shared: null }
];
/** A fake server: GET lists (or o.get answers), POST makes link 9 (or o.post answers), DELETE answers o.del or 200. Every call kept. */
function server(o) {
  o = o || {};
  const calls = [];
  const fetch = (url, opt) => {
    const body = opt && opt.body ? JSON.parse(opt.body) : null, c = { url, method: opt.method, headers: opt.headers, body };
    calls.push(c);
    let r;
    if (opt.method === 'GET') r = o.get ? o.get() : { status: 200, body: { links: o.links || LINKS0(), pack: null } };
    else if (opt.method === 'POST') r = o.post ? o.post(body) : { status: 201, body: { id: 9, url: linkUrl(9), link: { id: 9, label: body.label, relationship: body.relationship, born_guess: body.born_guess, sex_guess: body.sex_guess, status: 'invited', shared: null } } };
    else r = o.del ? o.del(url) : { status: 200, body: { status: 'revoked' } };
    return Promise.resolve({ status: r.status, json: () => Promise.resolve(r.body) });
  };
  return { calls, fetch };
}
function device() {
  const d = { copied: [], shared: [] };
  d.navigator = { clipboard: { writeText: t => { d.copied.push(t); return Promise.resolve(); } }, share: x => { d.shared.push(x); return Promise.resolve(); } };
  return d;
}
const flush = async () => { for (let i = 0; i < 6; i++) await new Promise(r => setImmediate(r)); };
const linksCfg = o => buyerCfg({ cfg: { links: Object.assign({ url: URL0, nonce: 'n1', invite: true }, o || {}) } });
async function open(o) {
  o = o || {};
  const srv = server(o.server), dev = device();
  const P = bootPage(o.cfg || linksCfg(), { store: keepWith(HOUSE), search: '?t=' + OWNER, fetch: srv.fetch, navigator: dev.navigator });
  if (!o.noFlush) await flush();
  return Object.assign(P, { srv, dev });
}
const txt = e => (e ? e.textContent.replace(/\s+/g, ' ').trim() : '(none)');
const linkedRow = (P, label) => P.root.querySelectorAll('#htv2-linked .ht-linked').find(r => txt(r.children[0]) === label) || null;
const btn = (el, word) => (el ? el.querySelectorAll('button').find(b => txt(b) === word) || null : null);
const PHONE_AT = css.indexOf('@media (max-width:940px)');
const rule = (sel, phone) => { const src = phone ? css.slice(PHONE_AT) : css.slice(0, PHONE_AT), i = src.indexOf(sel + '{'); return i < 0 ? '' : src.slice(i + sel.length + 1, src.indexOf('}', i)); };
const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const cssVar = n => (new RegExp('--' + n + ':(#[0-9a-f]{6})', 'i').exec(css) || [])[1];

(async () => {
  /* ---------- P1: the row's own ×, no "End link" ---------- */
  console.log('--- P1 row 17: the row\'s × removes');
  let P = await open();
  const ed = () => P.$('#htv2-editor');
  ok(P.srv.calls.length === 1 && P.srv.calls[0].method === 'GET' && P.srv.calls[0].headers['X-HDLV2-Token'] === OWNER, 'P1.0 the page loads its links once, with the owner\'s token');
  ok(!/End link/.test(txt(ed())), 'P1.1 no "End link" anywhere in "Edit people"');
  ok(!linkedRow(P, 'Old') && !P.S().links.some(l => l.status === 'revoked') && !P.root.querySelector('[data-lane="L6"]'), 'P1.2 a link the server returns as revoked is not listed, not in the lanes');
  ok(['Mum', 'Sam', 'Gone'].every(n => { const x = linkedRow(P, n) && linkedRow(P, n).querySelector('.ht-x'); return x && x.getAttribute('aria-label') === 'Remove ' + n && x.getAttribute('type') === 'button' && txt(x) === '×'; }),
    'P1.3 invited, shared and ran-out rows each end in the guessed rows\' × ("Remove <name>")');
  ok(btn(linkedRow(P, 'Mum'), 'Copy link') !== null && !btn(linkedRow(P, 'Sam'), 'Copy link'), 'P1.4 "Copy link" stays on an open invited row, not on a shared one');
  click(linkedRow(P, 'Mum').querySelector('.ht-x'));
  let row = linkedRow(P, 'Mum');
  ok(/Remove Mum\? Their link stops working\./.test(txt(row)) && !/numbers leave/.test(txt(row)) && btn(row, 'Confirm') && btn(row, 'Keep'), 'P1.5 a press asks in the row: "Remove Mum? Their link stops working." with Confirm and Keep');
  ok(P.doc.activeElement === btn(row, 'Keep'), 'P1.6 focus on Keep (the safe choice)');
  ok(P.srv.calls.length === 1, 'P1.7 nothing is sent before Confirm');
  click(btn(row, 'Keep'));
  row = linkedRow(P, 'Mum');
  ok(!btn(row, 'Confirm') && P.doc.activeElement === row.querySelector('.ht-x'), 'P1.8 Keep: the question goes, focus back on the ×');
  click(linkedRow(P, 'Sam').querySelector('.ht-x'));
  ok(/Remove Sam\? Their link stops working and their numbers leave your timeline\./.test(txt(linkedRow(P, 'Sam'))), 'P1.9 a shared person: "… and their numbers leave your timeline."');
  click(btn(linkedRow(P, 'Sam'), 'Keep'));
  ok(P.root.querySelector('[data-lane="L5"]') !== null, 'P1.10 Mum has a lane before');
  click(linkedRow(P, 'Mum').querySelector('.ht-x')); click(btn(linkedRow(P, 'Mum'), 'Confirm'));
  const del = P.srv.calls[1];
  ok(del && del.method === 'DELETE' && del.url === URL0 + '/5' && del.headers['X-WP-Nonce'] === 'n1', 'P1.11 Confirm sends today\'s DELETE for that link');
  await flush();
  ok(!linkedRow(P, 'Mum') && !P.S().links.some(l => l.id === 5) && !P.root.querySelector('[data-lane="L5"]'), 'P1.12 on 200 the person leaves the list, the links and the lanes');
  ok(P.doc.activeElement === linkedRow(P, 'Sam').querySelector('.ht-x'), 'P1.13 focus on the row now in its place (Sam\'s ×)');
  click(linkedRow(P, 'Gone').querySelector('.ht-x'));
  ok(txt(linkedRow(P, 'Gone').querySelector('.ht-link-act .ht-note')) === 'Remove Gone?', 'P1.13b a link that already ran out asks only "Remove Gone?" (nothing left to stop)');
  click(btn(linkedRow(P, 'Gone'), 'Confirm')); await flush();
  ok(!linkedRow(P, 'Gone') && P.srv.calls[2].url === URL0 + '/7', 'P1.14 a link that ran out is cleared the same way');
  ok(P.doc.activeElement === linkedRow(P, 'Sam').querySelector('.ht-x'), 'P1.15 the last row removed: focus on the row before');
  click(linkedRow(P, 'Sam').querySelector('.ht-x')); click(btn(linkedRow(P, 'Sam'), 'Confirm')); await flush();
  ok(!P.root.querySelector('#htv2-linked .ht-linked') && P.doc.activeElement === P.$('#htv2-a-name'), 'P1.16 no linked row left: focus on the add row\'s name');
  P = await open({ server: { del: () => ({ status: 500, body: { message: 'Something went wrong.' } }) } });
  click(linkedRow(P, 'Mum').querySelector('.ht-x')); click(btn(linkedRow(P, 'Mum'), 'Confirm')); await flush();
  ok(linkedRow(P, 'Mum') && P.S().links.some(l => l.id === 5) && txt(P.$('#htv2-links-msg')) === 'Something went wrong.', 'P1.17 a refused remove: the person stays, the server\'s words under the list');

  /* ---------- P3, P2: the ready message ---------- */
  console.log('--- P3 row 19: the ready message; P2 row 18: three days');
  ok(typeof M0.inviteMessage === 'function', 'P3.0 the model has inviteMessage(name, url, from)');
  const U9 = linkUrl(9);
  if (typeof M0.inviteMessage === 'function') {
    const m = M0.inviteMessage('Alex', U9, 'Jane');
    ok(m.indexOf('Hi Alex,\n') === 0 && m.split(U9).length === 2 && /\nJane$/.test(m), 'P3.1 "Hi Alex," first, the link once, "Jane" last');
    ok(m.includes('I\'ve just done a longevity report to look after my health.') && m.includes('You are one of them.') && m.includes('It takes about two minutes')
      && m.includes('nothing is shared with me unless you\nsay yes at the end.') === false && m.includes('nothing is shared with me unless you say yes at the end.') && m.includes('Thank you,'),
      'P3.2 the plan\'s words, one paragraph to a line');
    ok(m.includes('Your link, good for the next three days:\n' + U9 + '\n'), 'P2.1 the message: "Your link, good for the next three days:" then the link');
    const mY = M0.inviteMessage('Alex', U9, 'You');
    ok(/Thank you,$/.test(mY) && !/\nYou$/.test(mY), 'P3.3 with no first name ("You") the last line is left out');
    ok(/Thank you,$/.test(M0.inviteMessage('Alex', U9, '  ')), 'P3.4 an empty name: the same');
    const h = M0.inviteBoxHtml(M0.inviteMessage('A<b>"', U9, 'J"o'), true);
    ok(h.includes('Hi A&lt;b&gt;&quot;,') && h.includes('J&quot;o') && !h.includes('<b>'), 'P3.5 a name with < or " is escaped in the box');
  }
  P = await open();
  click(P.root.querySelectorAll('#htv2-people .htv2-invite button')[0]); await flush();
  const post = P.srv.calls[1];
  ok(post && post.method === 'POST' && post.body.label === 'Alex', 'P3.6 "Invite Alex by link" posts as today');
  const area = P.$('#ht-invite-msg'), box = P.$('#htv2-linked .ht-invite');
  ok(area && area.tagName === 'textarea' && !area.hasAttribute('readonly'), 'P3.7 the box holds a text area the buyer can change');
  ok(area && area.value.indexOf('Hi Alex,') === 0 && /\nKim$/.test(area.value) && area.value.split(U9).length === 2, 'P3.8 it starts "Hi Alex,", holds the link once, ends with the buyer\'s first name');
  const lab = box && box.querySelector('label');
  ok(lab && lab.getAttribute('for') === 'ht-invite-msg' && txt(lab) === 'Copy this message and send it yourself. You can change the words.', 'P3.9 its label, tied to the area');
  ok(btn(box, 'Copy message') && btn(box, 'Share') && P.doc.activeElement === btn(box, 'Copy message'), 'P3.10 "Copy message" (focused, as Copy was) and "Share"');
  ok(box && txt(box).includes('Nothing is sent by us. They do the free check through it, then choose whether to share three numbers with you.'), 'P3.11 "Nothing is sent by us …" stays');
  ok(box && box.querySelectorAll('p').some(p => txt(p) === 'The link works for the next three days.'), 'P2.2 the box: "The link works for the next three days."');
  ok(!P.$('#ht-invite-url'), 'P3.12 no bare link field left');
  if (area) {
    area.value = area.value.replace('Would you do', 'Could you do'); fire(area, 'input');
    click(btn(box, 'Copy message')); await flush();
    ok(P.dev.copied.length === 1 && P.dev.copied[0].includes('Could you do') && P.dev.copied[0].includes(U9) && txt(btn(P.$('#htv2-linked .ht-invite'), 'Copied')) === 'Copied', 'P3.13 "Copy message" copies the changed text with the link, then reads "Copied"');
    click(btn(P.$('#htv2-linked .ht-invite'), 'Share'));
    ok(P.dev.shared.length === 1 && P.dev.shared[0].text.includes('Could you do') && !('url' in P.dev.shared[0]), 'P3.14 Share passes the message as the text');
    click(P.$('#htv2-people .ht-x')); // Jo leaves: the editor is drawn again
    ok(P.$('#ht-invite-msg') && P.$('#ht-invite-msg').value.includes('Could you do'), 'P3.15 the change survives a redraw');
  }

  /* ---------- P4: Birth year ---------- */
  console.log('--- P4 row 21: Birth year');
  const born = P.$('#htv2-a-born');
  ok(born && born.getAttribute('placeholder') === 'Birth year' && born.getAttribute('aria-label') === 'Birth year', 'P4.1 the add row asks for "Birth year"');

  /* ---------- P5: blocks ---------- */
  console.log('--- P5 row 22: each person on their own background');
  P = await open();
  const blocks = P2 => P2.root.querySelectorAll('#htv2-people .ht-row').concat(P2.root.querySelectorAll('#htv2-linked .htv2-person'));
  let bl = blocks(P);
  ok(bl.length === 5 && bl.map(b => b.classList.contains('htv2-alt') ? 'g' : 'w').join('') === 'wgwgw', 'P5.1 five people, white and grey in turn, the guessed then the linked, counted as one list');
  ok(P.root.querySelectorAll('#htv2-linked .htv2-person').every(b => b.querySelectorAll('.ht-linked').length === 1), 'P5.2 each linked person is one block');
  click(P.root.querySelectorAll('#htv2-people .htv2-invite button')[0]); await flush();
  bl = blocks(P);
  ok(bl.map(b => b.classList.contains('htv2-alt') ? 'g' : 'w').join('') === 'wgwgw' && bl[4].querySelector('.ht-invite') && txt(bl[4].querySelector('.ht-linked').children[0]) === 'Alex', 'P5.3 the box sits inside its person\'s block');
  const line = cssVar('v2-line'), off = cssVar('v2-off');
  ok(/background:var\(--v2-line\)/.test(rule('.hdlv2-ht--v2 .htv2-alt')) && /background:var\(--v2-off\)/.test(rule('.hdlv2-ht--v2 .ht-invite')), 'P5.4 grey is the sheet\'s --v2-line, the box its beige --v2-off');
  ok(line && off && ratio(cssVar('v2-ink'), line) >= 4.5 && ratio(cssVar('v2-muted'), line) >= 4.5 && ratio(cssVar('v2-ctl'), line) >= 3, 'P5.5 on the grey: text and small print 4.5:1 or more, control edges 3:1 or more');
  ok(!/border-left|::before/.test(rule('.hdlv2-ht--v2 .htv2-alt') + rule('.hdlv2-ht--v2 .htv2-person') + rule('.hdlv2-ht--v2 #htv2-people .ht-row')), 'P5.6 no line or rail beside a block');
  ok(!/border-top/.test(rule('.hdlv2-ht--v2 #htv2-people .ht-row + .ht-row', true)), 'P5.7 the phone\'s line between rows gives way to the backgrounds');

  /* ---------- P6: invite while adding ---------- */
  console.log('--- P6 row 23: invite while adding');
  const OPT = 'Invite them to the free longevity report';
  const lastOpt = P2 => { const o = P2.root.querySelectorAll('#htv2-a-rate option'); return o[o.length - 1]; };
  P = await open({ noFlush: true });
  ok(!P.root.querySelectorAll('#htv2-a-rate option').some(o => o.getAttribute('value') === 'invite'), 'P6.1 not before the links are loaded');
  await flush();
  ok(lastOpt(P) && lastOpt(P).getAttribute('value') === 'invite' && txt(lastOpt(P)) === OPT, 'P6.2 then the last option: "' + OPT + '"');
  let Pn = await open({ cfg: linksCfg({ invite: false }) });
  ok(!Pn.root.querySelectorAll('#htv2-a-rate option').some(o => o.getAttribute('value') === 'invite') && !Pn.$('.htv2-invite'), 'P6.3 no report page (invite false): no option, no invite button');
  Pn = bootPage(buyerCfg(), { store: keepWith(HOUSE) });
  ok(!Pn.root.querySelectorAll('#htv2-a-rate option').some(o => o.getAttribute('value') === 'invite'), 'P6.4 links off: no option');
  const add = (P2, name, rate) => {
    P2.$('#htv2-a-name').value = name; P2.$('#htv2-a-rel').value = 'sibling'; P2.$('#htv2-a-born').value = '1990'; P2.$('#htv2-a-sex').value = 'F'; P2.$('#htv2-a-rate').value = rate;
    fire(P2.$('#htv2-add'), 'submit');
  };
  add(P, 'Ria', 'invite');
  ok(P.srv.calls.length === 2 && P.srv.calls[1].method === 'POST' && JSON.stringify(P.srv.calls[1].body) === JSON.stringify({ label: 'Ria', relationship: 'sibling', born_guess: 1990, sex_guess: 'F' }),
    'P6.5 "Add": the person is added here (no call), then the same POST as "Invite Ria by link"');
  await flush();
  ok(!P.S().people.some(p => p.name === 'Ria') && P.S().links.some(l => l.label === 'Ria') && P.$('#ht-invite-msg') && P.$('#ht-invite-msg').value.indexOf('Hi Ria,') === 0, 'P6.6 Ria moves to the links and the same box opens: "Hi Ria,"');
  P = await open({ server: { post: () => ({ status: 409, body: { message: 'You have made 25 links. Remove one to make another.' } }) } });
  add(P, 'Ria', 'invite'); await flush();
  const ria = P.S().people.find(p => p.name === 'Ria'), riaRow = P.root.querySelectorAll('#htv2-people .ht-row').find(r => r.children[0].value === 'Ria');
  ok(ria && ria.rate === 'same' && riaRow && txt(riaRow.querySelector('.htv2-invite [role="status"]')) === 'You have made 25 links. Remove one to make another.', 'P6.7 a refusal: Ria stays as "Same as you", the reason under her row');
  P = await open();
  add(P, 'Lee', 'same');
  ok(P.srv.calls.length === 1 && P.S().people.some(p => p.name === 'Lee' && p.rate === 'same'), 'P6.8 any other choice adds as today, no call');

  /* ---------- P7: plan 58 (R4), a guessed row's invite waits for the list ---------- */
  console.log('--- P7 plan 58 (R4): no invite line before the list is there');
  const guessed = P2 => P2.root.querySelectorAll('#htv2-people .ht-row');
  const lines = P2 => P2.root.querySelectorAll('#htv2-people .htv2-invite');
  P = await open({ noFlush: true });
  ok(guessed(P).length === 2 && lines(P).length === 0, 'P7.1 the list still loading: both guessed people, no "Invite … by link" (' + lines(P).length + ')');
  await flush();
  ok(guessed(P).length === 2 && lines(P).length === 2 && txt(lines(P)[0]) === 'Invite Alex by link', 'P7.2 the list arrived: each guessed row has its line ("' + txt(lines(P)[0]) + '")');
  P = await open({ server: { get: () => ({ status: 500, body: { message: 'Your links could not be loaded.' } }) } });
  ok(guessed(P).length === 2 && lines(P).length === 0 && txt(P.$('#htv2-links-msg')) === 'Your links could not be loaded.', 'P7.3 a list that did not load: no invite line, the reason in the status line');

  finish();
})().catch(e => { ok(false, 'threw: ' + (e && e.stack || e)); finish(); });
