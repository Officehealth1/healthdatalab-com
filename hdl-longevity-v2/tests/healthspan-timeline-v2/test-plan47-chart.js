#!/usr/bin/env node
/**
 * Plan 47 (BUILD 47): the trajectory's future half and the guard's words, new design only (hdlv2_ff_ht_design_v2). Runs
 * the REAL shared chart engine (never edited), the REAL traj file (never edited), the REAL model and the REAL v2 view in
 * one vm, on the small DOM of test-plan43-two-lines.js (copied, so that file stays as it is). People as the test page has
 * them: a biological age, model 3, bars_v2 on.
 *
 *   Y1  switch on (traj_two_lines): the chart's box carries is-two-lines and the stylesheet hides the engine's
 *       [data-hdl="band-future"] inside it, and nothing else (one rule names the class); band-past, the zones, "Now",
 *       the region words, the blue line, the dot and the pace box are drawn as before; switch off: no class, so the rule
 *       does not apply; the free view too; the engine's md5 unchanged
 *   Y2  on the planner's 6,390 settings (6,369 with a label: 21 at today's pace where science adds under 0.05 years
 *       draw one line): no point of either dashed line inside the label's box; the label clear of the pace box, today's
 *       dot, the plot's edges and the top 22; with room right of "Now" its bottom edge 10 above the higher dashed line at
 *       its left edge (slid right, 2 at a time, where that would reach the top 22); with no room, where build 46 puts it;
 *       the tie starts on the label's bottom edge and ends on the new line's middle point; the words the chosen pace's;
 *       switch off: the label where plan 42 put it
 *   Y6  (the page's part) guard on (caps): the panel's note ends " This page stops at age N." exactly when the chosen
 *       path is cut (100; 103 at science 30; 110 at wild), never with the guard off; the method notes carry the ceiling
 *       sentence only with the guard on, with the notes switch on or off; both through the page's escaping
 *   Y7  nothing else moved: the traj file, the engine, the old look's stylesheet and the invest file byte for byte
 *       build 46's
 *
 * Run:  node tests/healthspan-timeline-v2/test-plan47-chart.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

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
const ENGINE = 'assets/js/hdl-trajectory-chart-hero.js', ENGINE_MD5 = '68c935e2b50f4277353d8e4d2a03a584'; // the 4c8a73e file
const engineSrc = read(ENGINE), trajSrc = read('assets/js/hdlv2-healthspan-timeline-traj.js');
const modelSrc = read('assets/js/hdlv2-healthspan-timeline.js'), viewSrc = read('assets/js/hdlv2-healthspan-timeline-v2-view.js');
const css = read('assets/css/hdlv2-healthspan-timeline-v2.css');
ok(!!(engineSrc && trajSrc && modelSrc && viewSrc && css), 'the engine, the traj file, the model, the v2 view and its stylesheet exist');
if (!(engineSrc && trajSrc && modelSrc && viewSrc && css)) finish();
ok(md5(ENGINE) === ENGINE_MD5, 'Y1 ' + ENGINE + ' md5 is ' + ENGINE_MD5 + ' at the start');

const sum = a => a.reduce((x, y) => x + y, 0);
const show = a => a.length ? ': ' + a.slice(0, 3).join('; ') + (a.length > 3 ? ' (+' + (a.length - 3) + ')' : '') : '';
const { load } = require(path.join(plugin, 'tests/healthspan-timeline-model3/grid.js'));
const M = load(modelSrc).HDLV2HealthspanTimeline;

/* ---------- the page: the small DOM of test-plan43-two-lines.js, copied ---------- */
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
class Nd {
  constructor(doc, tag, data) {
    this.doc = doc; this.tagName = tag; this.nodeType = tag ? 1 : 3; this.data = data;
    this.attrs = []; this.childNodes = []; this.parentNode = null; this.val = null;
    const st = { cssText: '', setProperty(k, v) { st[k] = v; } };
    this.style = st;
  }
  get children() { return this.childNodes.filter(c => c.nodeType === 1); }
  setAttribute(k, v) { const a = this.attrs.find(x => x[0] === k); if (a) a[1] = String(v); else this.attrs.push([k, String(v)]); this.doc.writes.push(this); this.doc.keys.push([this, k]); }
  getAttribute(k) { const a = this.attrs.find(x => x[0] === k); return a ? a[1] : null; }
  removeAttribute(k) { this.attrs = this.attrs.filter(x => x[0] !== k); this.doc.writes.push(this); this.doc.keys.push([this, k]); }
  hasAttribute(k) { return this.getAttribute(k) !== null; }
  cloneNode(deep) { const c = new Nd(this.doc, this.tagName, this.data); c.attrs = this.attrs.map(a => a.slice()); c.style.cssText = this.style.cssText; if (deep) this.childNodes.forEach(x => c.appendChild(x.cloneNode(true))); return c; }
  replaceChild(n, o) { const i = this.childNodes.indexOf(o); if (i < 0) throw new Error('fake DOM: not a child'); if (n.parentNode) n.parentNode.removeChild(n); this.childNodes[this.childNodes.indexOf(o)] = n; n.parentNode = this; o.parentNode = null; return o; }
  appendChild(c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; this.childNodes.push(c); return c; }
  // added for plan 43: as the DOM's own, a null reference appends
  insertBefore(c, ref) { if (ref == null) return this.appendChild(c); const i = this.childNodes.indexOf(ref); if (i < 0) throw new Error('fake DOM: not a child'); if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; this.childNodes.splice(this.childNodes.indexOf(ref), 0, c); return c; }
  removeChild(c) { this.childNodes = this.childNodes.filter(x => x !== c); c.parentNode = null; return c; }
  clear() { this.childNodes.forEach(c => { c.parentNode = null; }); this.childNodes = []; }
  get textContent() { return this.nodeType === 3 ? this.data : this.childNodes.map(c => c.textContent).join(''); }
  set textContent(s) { this.clear(); if (String(s) !== '') this.appendChild(new Nd(this.doc, null, String(s))); }
  set innerHTML(h) { this.clear(); parse(this, String(h)); }
  get value() { return this.val !== null ? this.val : this.getAttribute('value') || ''; }
  set value(v) { this.val = String(v); }
  get min() { return this.getAttribute('min'); }
  get max() { return this.getAttribute('max'); }
  get open() { return this.getAttribute('open') !== null; }
  set open(v) { if (v) this.setAttribute('open', ''); else this.removeAttribute('open'); }
  get hidden() { return this.getAttribute('hidden') !== null; }
  set hidden(v) { if (v) this.setAttribute('hidden', ''); else this.removeAttribute('hidden'); }
  get dataset() { const o = {}; this.attrs.forEach(([k, v]) => { if (k.indexOf('data-') === 0) o[k.slice(5).replace(/-(\w)/g, (m, c) => c.toUpperCase())] = v; }); return o; }
  get classList() {
    const list = () => (this.getAttribute('class') || '').split(/\s+/).filter(Boolean);
    const add = c => { if (!list().includes(c)) this.setAttribute('class', list().concat(c).join(' ')); }, remove = c => this.setAttribute('class', list().filter(x => x !== c).join(' '));
    return { contains: c => list().includes(c), add, remove, toggle: (c, on) => { on = on === undefined ? !list().includes(c) : !!on; if (on) add(c); else remove(c); return on; } };
  }
  querySelectorAll(sel) { const m = matcher(sel), out = []; (function walk(e) { e.childNodes.forEach(c => { if (c.nodeType === 1) { if (m(c)) out.push(c); walk(c); } }); })(this); return out; }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  closest(sel) { const m = matcher(sel); for (let e = this; e && e.nodeType === 1; e = e.parentNode) if (m(e)) return e; return null; }
  focus() {}
  addEventListener() {}
}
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
  const doc = { writes: [], keys: [], readyState: 'complete', addEventListener() {} };
  doc.body = new Nd(doc, 'body');
  doc.createElement = t => new Nd(doc, String(t).toLowerCase());
  doc.createElementNS = (ns, t) => new Nd(doc, t);
  doc.getElementById = id => doc.body.querySelector('#' + id);
  doc.querySelector = s => doc.body.querySelector(s);
  return doc;
}
const escA = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ser = (e, skip) => (e.nodeType === 3 ? escA(e.data) : '<' + e.tagName + e.attrs.map(([k, v]) => ' ' + k + '="' + escA(v) + '"').join('')
  + (e.style.cssText ? ' style="' + escA(e.style.cssText) + '"' : '') + '>' + e.childNodes.filter(c => !skip.includes(c)).map(c => ser(c, skip)).join('') + '</' + e.tagName + '>');
function frames(ctx, reduced) {
  let id = 0, ts = 0;
  const q = new Map();
  ctx.requestAnimationFrame = cb => { q.set(++id, cb); return id; };
  ctx.cancelAnimationFrame = i => { q.delete(i); };
  ctx.matchMedia = m => ({ matches: !!reduced && m === '(prefers-reduced-motion: reduce)' });
  return {
    pending: () => q.size,
    step() { const cbs = [...q.values()]; q.clear(); ts += 120; cbs.forEach(cb => cb(ts)); },
    settle() { for (let k = 0; k < 20 && q.size; k++) this.step(); }
  };
}
function bootPage(cfg, reduced) {
  const doc = makeDoc(), ctx = { document: doc, console, location: { hash: '', search: '' }, HDLV2_HT: cfg };
  ctx.window = ctx;
  const F = frames(ctx, reduced), rootEl = doc.createElement('div');
  rootEl.setAttribute('id', 'hdlv2-ht-root-v2');
  doc.body.appendChild(rootEl);
  vm.runInNewContext(modelSrc, ctx);
  vm.runInNewContext(engineSrc, ctx);
  const calls = [], render = ctx.HDLTrajectoryChart.render;
  ctx.HDLTrajectoryChart.render = (el, o) => { calls.push(Object.assign({}, o)); return render(el, o); };
  vm.runInNewContext(trajSrc, ctx);
  vm.runInNewContext(viewSrc, ctx);
  const $ = s => rootEl.querySelector(s);
  return { ctx, doc, F, calls, $, cfg, root: rootEl, box: $('#htv2-traj-box'), T: ctx.HDLV2HealthspanTimelineTraj, V: ctx.HDLV2HealthspanTimelineV2, E: ctx.HDLTrajectoryChart };
}
const tryBoot = (cfg, reduced) => { try { return { P: bootPage(cfg, reduced) }; } catch (e) { return { err: e }; } };
const OFFER = { line: 'Your loved ones unlock with the full report.', button: 'Get the full report', url: 'https://example.test/full-report' };
/** A made-up person's page data; the switch on unless o.two === false. */
const cfgOf = (age, sex, r0, o) => {
  o = o || {};
  return JSON.parse(JSON.stringify(Object.assign({ mode: o.mode || 'full', model: o.model || 3, show_science: true, title: 'Healthspan Timeline', offer: OFFER, store: 'hs-state-7',
    you: { name: 'Kim', born: M.NOW_Y - age, sex: sex, bio: Math.round(r0 * age * 10) / 10, rate0: r0, life_scores: [] } }, o.two === false ? {} : { traj_two_lines: true })));
};
const VIEW_OWN = '[data-ht="with-changes"],[data-ht="without-changes"],[data-ht="with-changes-key"],[data-ht="without-changes-key"],[data-ht="new-path-label"],[data-ht="new-path"],[data-ht="new-path-key"]';
const drawn = P => P.box.childNodes.map(c => ser(c, P.box.querySelectorAll(VIEW_OWN))).join(''); // the engine's own markup
const W = P => P.box.querySelector('[data-ht="with-changes"]'), WO = P => P.box.querySelector('[data-ht="without-changes"]');
const lab = P => P.box.querySelector('[data-ht="new-path-label"]');
const seen = P => !!lab(P) && lab(P).getAttribute('display') !== 'none';
const preset = (P, v) => P.root.querySelectorAll('.htv2-preset').find(b => +b.dataset.r === v);
const press = (P, v) => { P.$('.htv2-presets').onclick({ target: preset(P, v).querySelector('b') }); P.F.settle(); };
const slide = (P, v) => { const r = P.$('#htv2-rate'); r.value = String(v); r.oninput(); };
const science = (P, v) => { const f = P.$('#htv2-fs'); f.value = String(v); f.oninput(); };

/* ---------- Y1: the engine's faint lines stop at "Now" ---------- */
console.log('--- Y1 the future half: the engine\'s faint lines end at "Now"');
const TWO_CLASS = 'is-two-lines';
const hasClass = P => (P.box.getAttribute('class') || '').split(/\s+/).includes(TWO_CLASS);
{
  // every rule of the stylesheet that names the class: exactly one, and it hides the engine's after-"Now" group only
  const rules = (css.replace(/\/\*[\s\S]*?\*\//g, '').match(/[^{}]+\{[^{}]*\}/g) || []).map(r => r.trim()).filter(r => r.includes(TWO_CLASS));
  ok(rules.length === 1 && rules[0] === '.hdlv2-ht--v2 .htv2-traj-box.' + TWO_CLASS + ' [data-hdl="band-future"]{display:none}',
    'Y1 one rule names ' + TWO_CLASS + ': it hides [data-hdl="band-future"] inside the chart box, nothing else (' + rules.join(' | ') + ')');
  const a = tryBoot(cfgOf(52, 'F', 1.05)), A = a.P;
  ok(!!A && !!A.box && hasClass(A), 'Y1 switch on: the chart\'s box carries ' + TWO_CLASS + (a.err ? ': ' + a.err.message : ''));
  if (A && A.box) {
    const kept = ['band-past', 'band-future', 'zone-label', 'user-line', 'anchor-dot', 'badge', 'legend'].filter(k => !A.box.querySelector('[data-hdl="' + k + '"]'));
    ok(!kept.length, 'Y1 the engine still draws band-past, band-future (the stylesheet hides it), the zone words, the blue line, the dot, the pace box and the key' + show(kept));
    const before = drawn(A);
    press(A, 0.7); press(A, 1.25); slide(A, 1.05); A.F.settle();
    ok(hasClass(A) && drawn(A) === before, 'Y1 after Optimal, Poor and back: the class stays and every element the engine drew is byte-identical');
  }
  const o = tryBoot(cfgOf(52, 'F', 1.05, { two: false })), O = o.P;
  ok(!!O && !!O.box && !hasClass(O), 'Y1 switch off: no class, so the rule does not apply' + (o.err ? ': ' + o.err.message : ''));
  const f = tryBoot(Object.assign(cfgOf(51, 'F', 1.00, { mode: 'preview' }), { you: undefined })), Fv = f.P; // the open page, no person (plan 54, E1)
  ok(!!Fv && !!Fv.box && hasClass(Fv), 'Y1 the free view, switch on: the class too' + (f.err ? ': ' + f.err.message : ''));
  if (Fv && Fv.box) {
    const born = Fv.$('#htv2-y-born'); born.value = String(M.NOW_Y - 60); born.onchange({ target: born });
    ok(Fv.calls.length === 2 && hasClass(Fv), 'Y1 the free view, a new year of birth draws the chart again: the class stays');
  }
}

/* ---------- Y2: the label lies on no dashed line ---------- */
console.log('--- Y2 the label: ages 30-95 x paces 0.70-1.60 x chosen 0.60-1.60 by 0.02 x science off, wild');
const rectOf = el => ({ x: +el.getAttribute('x'), y: +el.getAttribute('y'), w: +el.getAttribute('width'), h: +el.getAttribute('height') });
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/** The drawn line, read back from its d ("Mx,y Lx,y …"), as the browser joins it. */
const polyOf = d => (d.match(/-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?/g) || []).map(s => { const v = s.split(',').map(Number); return { x: v[0], y: v[1] }; });
/** Whether any point of the drawn line lies inside the box (each straight piece looked at in 40 steps). */
const through = (poly, r) => {
  for (let i = 1; i < poly.length; i++) for (let k = 0; k <= 40; k++) {
    const x = poly[i - 1].x + (poly[i].x - poly[i - 1].x) * k / 40, y = poly[i - 1].y + (poly[i].y - poly[i - 1].y) * k / 40;
    if (x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h) return true;
  }
  return false;
};
/** A line's height on screen at x from its points (T.xy), straight between them; null past its ends. */
const heightAt = (T, pts, x) => {
  for (let i = 1; pts && i < pts.length; i++) {
    const a = T.xy(pts[i - 1]), b = T.xy(pts[i]);
    if (x >= a.x && x <= b.x) return b.x > a.x ? a.y + (b.y - a.y) * (x - a.x) / (b.x - a.x) : Math.min(a.y, b.y);
  }
  return null;
};
{
  const res = { pages: 0, cases: 0, above: 0, slid: 0, room: 0, noRoom: 0, boot: [], cross: [], badge: [], dot: [], out: [], top: [], rule: [], b46: [], tie: [], words: [] };
  for (const age of [30, 40, 52, 60, 70, 80, 85, 90, 95]) for (const own of [0.70, 0.85, 1.05, 1.10, 1.25, 1.40, 1.60]) {
    const g = tryBoot(Object.assign(cfgOf(age, 'F', own), { bars_v2: true }), true), P = g.P, tag = age + '/' + own.toFixed(2);
    if (!P || !P.box) { res.boot.push(tag + (g.err ? ' ' + g.err.message : '')); continue; }
    res.pages++;
    const T = P.T, B = T.TRAJ, right = B.left + B.w, plot = { x: B.left, y: B.top, w: B.w, h: B.h }, badge = rectOf(P.box.querySelector('[data-hdl="badge"] rect'));
    const d = P.box.querySelectorAll('[data-hdl="anchor-dot"]')[0], dot = { x: +d.getAttribute('cx') - 8, y: +d.getAttribute('cy') - 8, w: 16, h: 16 };
    for (const sci of [0, 100]) {
      science(P, sci);
      for (let k = 60; k <= 160; k += 2) {
        slide(P, k / 100);
        if (!seen(P)) continue;
        res.cases++;
        const F = P.V.figures(), at = tag + ' sci ' + sci + ' -> ' + (k / 100).toFixed(2);
        const L = lab(P), r = rectOf(L.querySelector('rect')), tie = L.querySelector('line'), cy = r.y + 12;
        const pts = T.arc(F.age, F.r0, F.tot, F.r), ref = T.arc(F.age, F.r0, F.rtot, F.r0), mid = T.xy(pts[Math.floor(pts.length / 2)]), now = T.xy(pts[0]);
        const t = ['x1', 'y1', 'x2', 'y2'].map(a => +tie.getAttribute(a));
        if (through(polyOf(W(P).getAttribute('d')), r) || through(polyOf(WO(P).getAttribute('d')), r)) res.cross.push(at);
        if (hit(r, badge)) res.badge.push(at);
        if (hit(r, dot)) res.dot.push(at);
        if (r.x < plot.x || r.y < plot.y || r.x + r.w > plot.x + plot.w || r.y + r.h > plot.y + plot.h) res.out.push(at);
        if (r.y < B.top + 22) res.top.push(at);
        if (L.querySelector('text').textContent !== P.E.rateLabel(F.r)) res.words.push(at);
        if (Math.abs(t[2] - mid.x) > 0.06 || Math.abs(t[3] - mid.y) > 0.06) res.tie.push(at + ' ends off the middle point');
        if (now.x + 12 + 200 <= right) {
          res.room++;
          // the rule, worked out here from the plan: the left edge as build 46, then 10 above the higher line there, slid right off the top 22
          const hi = x => Math.min(...[heightAt(T, pts, x), heightAt(T, ref, x)].filter(v => v !== null), B.top + B.h);
          let x = Math.min(right - 200, Math.max(mid.x - 100, now.x + 12));
          const x0 = x;
          while (x <= right - 200 && hi(x) - 34 < B.top + 22) x += 2;
          if (x <= right - 200) { res.above++; if (x !== x0) res.slid++; }
          if (x > right - 200 || Math.abs(r.x - x) > 0.06 || Math.abs(r.y + r.h - (hi(x) - 10)) > 0.06) res.rule.push(at + ' label at ' + r.x + ',' + r.y + ' want ' + x.toFixed(1) + ',' + (hi(x) - 34).toFixed(1));
          if (Math.abs(t[1] - (r.y + r.h)) > 0.06 || t[0] < r.x - 0.06 || t[0] > r.x + r.w + 0.06) res.tie.push(at + ' starts off the bottom edge');
        } else {
          res.noRoom++;
          // build 46's place, worked out here: above the dot at the plot's right edge; the tie from the edge facing the point
          const cx = right - 100, c = Math.max(B.top, now.y - 44) + 12, tx = Math.max(cx - 90, Math.min(cx + 90, mid.x)), ty = mid.y < c ? c - 12 : c + 12;
          if (Math.abs(r.x - (cx - 100)) > 0.06 || Math.abs(cy - c) > 0.06 || Math.abs(t[0] - tx) > 0.06 || Math.abs(t[1] - ty) > 0.06) res.b46.push(at);
        }
      }
    }
  }
  ok(!res.boot.length && res.pages === 63, 'Y2 all 63 pages boot (' + res.pages + ')' + show(res.boot));
  ok(res.cases === 6369, 'Y2 ' + res.cases + ' settings with a label (the planner\'s 6,390 less 21 at today\'s pace where science adds under 0.05 years): ' + res.room + ' with room right of "Now" (' + res.above + ' above the lines, ' + res.slid + ' of them slid right), ' + res.noRoom + ' with none');
  ok(!res.cross.length, 'Y2 no point of either dashed line lies inside the label\'s box' + show(res.cross));
  ok(!res.rule.length, 'Y2 with room: the label\'s bottom edge 10 above the higher dashed line at its left edge, slid right only off the top 22' + show(res.rule));
  ok(!res.b46.length, 'Y2 with no room right of "Now": the label where build 46 puts it' + show(res.b46));
  ok(!res.badge.length && !res.dot.length, 'Y2 the label never meets the engine\'s pace box or the 16 x 16 square on today\'s dot' + show(res.badge.concat(res.dot)));
  ok(!res.out.length && !res.top.length, 'Y2 the label inside the plot and never within 22 of its top (the engine\'s "Future Projections" words)' + show(res.out.concat(res.top)));
  ok(!res.tie.length, 'Y2 the tie runs from the label\'s bottom edge to the new line\'s middle point' + show(res.tie));
  ok(!res.words.length, 'Y2 the label\'s words are the engine\'s own for the chosen pace' + show(res.words));
}
{
  // switch off: plan 42's place, worked out here (as test-plan43-two-lines.js Q6)
  const O = tryBoot(cfgOf(52, 'F', 1.05, { two: false })).P;
  [0.85, 1.25].forEach(v => {
    slide(O, v); O.F.settle();
    const B = O.T.TRAJ, pts = O.T.points(52, 1.05, v), p = O.T.xy(pts[Math.floor(pts.length / 2)]), up = v < 1.05;
    const cx = Math.max(B.left + 100, Math.min(B.left + B.w - 100, p.x)), cy = Math.max(B.top + 12, Math.min(B.top + B.h - 12, p.y + (up ? -25 : 22)));
    const g = lab(O), rect = g.querySelector('rect'), tie = g.querySelector('line');
    ok(seen(O) && rect.getAttribute('x') === (cx - 100).toFixed(1) && rect.getAttribute('y') === (cy - 12).toFixed(1) && tie.getAttribute('x1') === p.x.toFixed(1) && tie.getAttribute('y1') === (cy + (up ? 12 : -12)).toFixed(1),
      'Y2 switch off at ' + v.toFixed(2) + '×: the label where plan 42 put it (box at ' + rect.getAttribute('x') + ',' + rect.getAttribute('y') + ')');
  });
}

/* ---------- Y6 (the page's part): the guard's words ---------- */
console.log('--- Y6 the guard\'s words, the test buyer (52, F, biological age 55, 1.05x)');
const CAP_NOTE = 'No path on this page runs past age 100, or 110 with future science at its boldest.';
const buyer = o => { const c = Object.assign(cfgOf(52, 'F', 1.05), { bars_v2: true, notes: true }, o || {}); c.you.bio = 55; return c; };
const note = P => P.$('#htv2-rate-note').textContent, disc = P => P.$('#htv2-disc').textContent;
const stops = n => / This page stops at age (\d+)\.$/.exec(n);
{
  const g = tryBoot(buyer({ caps: true })), P = g.P;
  ok(!!P && !!P.box, 'Y6 the page boots with the guard on' + (g.err ? ': ' + g.err.message : ''));
  if (P && P.box) {
    ok(!stops(note(P)) && note(P) === P.V.rateNote(), 'Y6 own pace: no extra sentence (' + note(P) + ')');
    press(P, 0.7);
    ok(/This page stops at age 100\.$/.test(note(P)) && P.$('#htv2-result b').textContent === '+18.0 green years', 'Y6 Optimal: "' + P.$('#htv2-result b').textContent + '" and the note ends "' + note(P).slice(-28) + '"');
    slide(P, 0.6);
    ok(/ This page stops at age 100\.$/.test(note(P)), 'Y6 the slowest pace: "… age 100."');
    const tot = P.V.figures().tot;
    press(P, 0.7);
    ok(Math.abs(P.V.figures().tot - tot) < 0.05, 'Y6 the slowest pace gives the same years as Optimal (' + tot.toFixed(1) + ' and ' + P.V.figures().tot.toFixed(1) + ')');
    slide(P, 0.6);
    science(P, 30);
    ok(/ This page stops at age 103\.$/.test(note(P)), 'Y6 science at 30: "… age 103."');
    science(P, 100);
    const F = P.V.figures();
    ok(/ This page stops at age 110\.$/.test(note(P)) && Math.abs(F.cur[2] + F.cur[3] + F.cur[4] - 7.5) < 0.05, 'Y6 science at wild: "… age 110." and the years needing help ' + (F.cur[2] + F.cur[3] + F.cur[4]).toFixed(1) + ', as without science (7.5)');
    science(P, 0); press(P, 0.85);
    ok(!stops(note(P)), 'Y6 Healthy (0.85×), not cut: no extra sentence (' + note(P) + ')');
    slide(P, 1.05);
    ok(!stops(note(P)) && P.$('#htv2-result b').textContent === 'Your current path', 'Y6 back to own pace: "Your current path", no extra sentence');
    ok(disc(P).split(CAP_NOTE).length === 2, 'Y6 the method notes carry the ceiling sentence once');
  }
  const h = tryBoot(buyer()), Q = h.P;
  if (Q && Q.box) {
    const seenStop = [];
    [[0.7, 0], [0.6, 0], [0.6, 30], [0.6, 100]].forEach(([r, s]) => { science(Q, s); slide(Q, r); if (stops(note(Q))) seenStop.push(r + '/' + s); });
    science(Q, 0); press(Q, 0.7);
    ok(!seenStop.length && Q.$('#htv2-result b').textContent === '+20.7 green years', 'Y6 the guard off: Optimal "' + Q.$('#htv2-result b').textContent + '", never the extra sentence' + show(seenStop));
    ok(!disc(Q).includes(CAP_NOTE), 'Y6 the guard off: no ceiling sentence in the method notes');
  } else ok(false, 'Y6 the page boots with the guard off' + (h.err ? ': ' + h.err.message : ''));
  const n = tryBoot(buyer({ caps: true, notes: false })).P, n0 = tryBoot(buyer({ notes: false })).P;
  ok(!!n && disc(n).split(CAP_NOTE).length === 2 && !disc(n0).includes(CAP_NOTE), 'Y6 the notes switch off (model 3\'s one paragraph): the sentence with the guard, not without');
  const m2 = tryBoot(buyer({ caps: true, model: 2 })).P;
  if (m2) { press(m2, 0.7); slide(m2, 0.6); }
  ok(!!m2 && !stops(note(m2)) && !disc(m2).includes(CAP_NOTE), 'Y6 model 2 with caps: no sentence anywhere (the guard is model 3 only)');
  ok(/esc\(rateNote\(\)\)/.test(viewSrc) && /li\.map\(function \(t\) \{ return '<li>' \+ esc\(t\)/.test(viewSrc), 'Y6 both sentences reach the page through esc() (the note printed with esc(rateNote()), each method note with esc(t); renderLive writes textContent)');
}

/* ---------- Y7: nothing else moved ---------- */
console.log('--- Y7 nothing else moved');
[['assets/js/hdlv2-healthspan-timeline-traj.js', 'a4ec38e13bc6b21bd3f84ee48b635327', 'the traj file', 'build 54\'s (plan 54 added bump() and lift(); arc() unchanged, test-call-1206b-guard.js)'], [ENGINE, ENGINE_MD5, 'the chart engine'],
  ['assets/css/hdlv2-healthspan-timeline.css', 'd67760ed3332ee9e43c26ea2b5d6a46f', 'the old look\'s stylesheet'], ['assets/js/hdlv2-healthspan-timeline-invest.js', 'd43357cf894aded6c1b2a60dd58922e3', 'the invest file', 'build 54\'s (plan 54 changed it on purpose: the notes as pop-ups; test-call-1205-invest.js d)']]
  .forEach(([f, h, words]) => ok(md5(f) === h, 'Y7 ' + words + ' is byte for byte build 46\'s (' + f + ' ' + md5(f) + ')'));

finish();
