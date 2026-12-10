/**
 * HDL V2 — Healthspan Timeline in Matthew's design, version 8 (plan 36, Part A), behind the option
 * hdlv2_ff_ht_design_v2. Look and layout only: every figure comes from the model in
 * hdlv2-healthspan-timeline.js (window.HDLV2HealthspanTimeline), which is loaded first.
 * Plan 37: on model 3 (hdlv2_ht_model = '3') the side panel asks "What if you wait?", and the page adds the green
 * share, the 112-hour line and one disclaimer sentence; on models 1 and 2 the page is Part A's.
 * That file stays idle on this page (it boots on #hdlv2-ht-root; this root is #hdlv2-ht-root-v2).
 * Same data (window.HDLV2_HT), same saved state (hs-state-<id>, today's shape), same links and family
 * pack. tests/healthspan-timeline-v2 pins the figures to today's view.
 * Plan 40 (Matthew's call, 2026-12-05): his headings and his "Potential" paragraph, the panel "Change your numbers";
 * the words wait his written OK for LIVE, so they show only where this design is switched on. "Your trajectory" is
 * back: the report's chart engine (hdl-trajectory-chart-hero.js, shared, never edited) and the new path's line from
 * hdlv2-healthspan-timeline-traj.js, both loaded before this file.
 * Plan 40 (A5): a short film per section where hdlv2_ht_films names one, played as the Stage 1 guide plays its own.
 * Plan 40 (A8): the free view veils Potential's figures, the other lanes and the panel's controls, with one pop-up
 * built here from HDLV2_HT.offer.kind; the lock words stay today's, as the old look prints them.
 * Plan 43: with HDLV2_HT.traj_two_lines (hdlv2_ff_ht_traj_two_lines) the chart keeps both dashed lines and they follow
 * the sliders, each one arc from the traj file to the year the model gives; off, the chart is plan 42's.
 * Plan 45 (Matthew's call, 2026-12-06): a film plays in the page's one <dialog>; a "My current pace" line on the slider; Potential's
 * "Details"; no group switch; the lanes grow on a scale that holds, a name and a bar each; a small dot box per loved one.
 * Plan 46 (the call's recording): the panel's first line is the reader's own facts; the slider settles on the "My current
 * pace" line when let go next to it by a pointer; a refresh opens on the reader's own pace.
 * Plan 47: with the two lines on, the engine's faint lines stop at "Now" and the label sits above both dashed lines; with
 * HDLV2_HT.caps (hdlv2_ff_ht_caps, model 3, a proposal) the panel's note says where the ceiling cut the chosen path.
 * Plan 54 (Matthew's call, 12-06 22:22): with HDLV2_HT.paths_v2 the chosen line has the engine's small rise at a better pace
 * (the traj file's bump), the years-needing-help bar shrinks against today's, and the method sentence says so; with
 * HDLV2_HT.science_v2 future science reads as his Claude page. Without a switch: a red play mark and "Watch me" on every
 * film, four loved ones' boxes to a row, and a sample person from the address shown as text, never boxes.
 */
(function (root) {
  'use strict';
  var M = root.HDLV2HealthspanTimeline;
  if (!M) return;
  var K = M.KNOBS, NOW_Y = M.NOW_Y, NOW_F = M.NOW_F;

  // today's stage names, words and colours (model JS:67-73, not exported; the test pins them equal)
  var STAGES = [
    { name: 'Green', label: 'Free and capable', hex: '#3fae4a' },
    { name: 'Yellow', label: 'Early limits', hex: '#e0b128' },
    { name: 'Orange', label: 'Health takes priority', hex: '#e5761f' },
    { name: 'Red', label: 'Dependent', hex: '#c93437' },
    { name: 'Grey', label: 'Bedridden', hex: '#b4bcb9' }
  ];
  var REL = ['spouse', 'child', 'grandchild', 'parent', 'sibling', 'friend', 'other'];

  var S = null, CFG = {}, MODEL2 = false, MODEL3 = false, SCIENCE = false, fixedYou = false, highlightPace = false, TWO = false, CAPS = false, PATHS = false, SCI2 = false;
  var LINKS = null, FAMILY = false, OWNER = '', STORE = 'hs-state-preview', rootEl = null;
  var $ = function (s) { return rootEl.querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var sum = function (a) { return a.reduce(function (x, y) { return x + y; }, 0); };
  function rn(key, today) { var n = CFG.report_names; return (n && n[key]) || today; }

  // the model's own rules, not exported (JS:106-110, 266, 565); the test pins each to today's
  var rateOf = function (p) { return p === S.you ? +S.you.rate : (p.rate === 'same' ? +S.you.rate : +p.rate); };
  var rate0Of = function (p) { return p === S.you ? +S.you.rate0 : (p.rate === 'same' ? +S.you.rate0 : +p.rate); };
  var fsFrac = function () { return S.fs / 100; };
  var delay = function () { return MODEL3 ? +S.delay || 0 : 0; }; // the buyer's wait in years (model 3); never saved
  var dividend = M.dividend, fsLabel = M.fsLabel; // plan 54: one home each, the model's (they read its science switch)
  function derivedBio() { return Math.round(S.you.rate0 * (NOW_Y - S.you.born) * 10) / 10; }
  var others = function () { return S.people.concat((S.links || []).map(function (l) { return M.linkedPerson(l, S.you); })); };
  var alive = function (st) { return st >= 1 && st <= 5; }; // 0 = not born yet, 6 = past the end

  /* ---------- figures ---------- */
  function figures() {
    var Y = S.you, r = rateOf(Y), r0 = rate0Of(Y);
    var cur = M.yearsByStage(Y, r, r0, fsFrac(), delay()), ref = M.yearsByStage(Y, r0, r0, 0);
    // the moment panel at now (JS:400-402), on the current path; the age is today's facts line
    var b = M.bioAtRate(Y, NOW_F, r0, r0, 0), st = M.stageOfBio(Y, b, r0);
    return { r: r, r0: r0, cur: cur, ref: ref, tot: sum(cur), rtot: sum(ref), age: NOW_Y - Y.born, bio: b, stage: st, cap: st === 6 ? null : M.capability(Y, b, r0) };
  }
  // Today's path keeps its width (half the track: room for a path twice as long); only a chosen path that would not fit rescales both.
  function barScale(tot, rtot) { var span = Math.max(2 * rtot, tot) || 1; return { cur: 100 * tot / span, ref: 100 * rtot / span }; }
  // one stage per calendar year at mid-year, as today's lanes draw a year cell (JS:343-345); only the buyer's new path waits.
  // noSci: the new path without future science, what the years science adds are counted against
  function laneStages(p, from, to, ref, noSci) {
    var out = [], r = ref ? rate0Of(p) : rateOf(p), r0 = rate0Of(p), fs = ref || noSci ? 0 : fsFrac(), D = !ref && p === S.you ? delay() : 0;
    for (var y = from; y < to; y++) out.push(M.stageAtRate(p, y + 0.5, r, r0, fs, D));
    return out;
  }

  /* ---------- pieces ---------- */
  var ICON = {
    pin: '<path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    rise: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
    chart: '<path d="M4 4v16h16"/><path d="M7 15l4-4 3 3 6-6"/>',
    sliders: '<path d="M6 4v6M6 14v6M12 4v2M12 10v10M18 4v10M18 18v2"/><circle cx="6" cy="12" r="2"/><circle cx="12" cy="8" r="2"/><circle cx="18" cy="16" r="2"/>'
  };
  function icon(k) { return '<svg class="htv2-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + ICON[k] + '</svg>'; }

  /* ---------- plan 40 (A5): a section's film, the Stage 1 guide's picture and play mark (altituding report-start) ---------- */
  // each film is named for its section by the section's heading; the intro, for the page, in the design's words (v8 L442)
  var FILMS = { intro: 'how to use your timeline', probable: 'Probable path', potential: 'Potential', loved: 'Time with loved ones', invest: 'Invest a little now, or a lot later', panel: 'Change your numbers' };
  var PLAY = '<svg aria-hidden="true" focusable="false" viewBox="0 0 40 40"><circle cx="20" cy="20" r="20"/><path d="M16 12l13 8-13 8z"/></svg>';
  // The server has checked the id and the picture; checked again here, so a bad one prints nothing.
  function filmOf(key) { var f = CFG.films && CFG.films[key]; return f && typeof f.id === 'string' && /^[A-Za-z0-9_-]{11}$/.test(f.id) ? f : null; }
  // Plan 45: a film is a button that opens the page's one <dialog> (filmOpen), so it never pushes the page down. Before a
  // press the page asks the video host for nothing: no address is printed, and the picture is the server's or none.
  function filmHtml(key) {
    var f = filmOf(key); if (!f) return '';
    var img = typeof f.image === 'string' && /^https:\/\//i.test(f.image) ? f.image : '';
    return '<button type="button" class="htv2-film' + (key === 'intro' ? ' htv2-film-intro' : '') + '" data-film="' + key + '" aria-haspopup="dialog"><span class="htv2-film-pic' + (img ? '' : ' htv2-film-plain') + '">'
      + (img ? '<img src="' + esc(img) + '" alt="" width="160" height="90" loading="lazy">' : '') + PLAY + '<span class="htv2-film-watch" aria-hidden="true">Watch me</span></span>'
      + '<span class="htv2-sr">Watch me: the video for ' + esc(FILMS[key]) + '</span></button>'; // plan 54: the words seen are in the name
  }
  // the dialog, once, outside every section and veil; Close first, so it takes the focus when the dialog opens
  var FILM_DLG = '<dialog class="htv2-dlg" id="htv2-film-dlg" aria-label="Video"><button type="button" class="ht-btn htv2-dlg-x">Close the video</button>'
    + '<div class="htv2-dlg-frame"><iframe title="Video" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div></dialog>';
  // The address goes on at open. The frame takes the film's own shape (w / h from the server, else 16 / 9), so the player
  // shows no black bars at its sides.
  var filmFrom = null;
  function filmOpen() {
    var key = this.dataset.film, f = filmOf(key), dlg = $('#htv2-film-dlg');
    if (!f || !dlg || dlg.open) return;
    var ar = +f.w / +f.h, name = 'Video: ' + FILMS[key], frame = dlg.querySelector('iframe');
    if (!(ar >= 0.5 && ar <= 2.4)) ar = 16 / 9; // the server's range, checked again as the id is
    dlg.querySelector('.htv2-dlg-frame').style.setProperty('--ar', ar.toFixed(4));
    frame.setAttribute('title', name); dlg.setAttribute('aria-label', name);
    frame.setAttribute('src', 'https://www.youtube-nocookie.com/embed/' + f.id + '?autoplay=1&playsinline=1&rel=0&cc_load_policy=1');
    filmFrom = this;
    dlg.showModal();
  }
  // However it closes (Close, Escape, the backdrop): the guide's way, an empty copy of the player, so the film stops and
  // Back stays one step; the focus goes back to the button that opened it.
  function filmClose() {
    var frame = this.querySelector('iframe'), empty = frame.cloneNode(false);
    empty.removeAttribute('src'); frame.parentNode.replaceChild(empty, frame);
    if (filmFrom) filmFrom.focus();
    filmFrom = null;
  }
  function seg(v, i, share, label) {
    return '<i class="htv2-seg' + (i === 3 ? ' htv2-seg-r' : '') + '" style="--c:' + STAGES[i].hex + ';width:' + share.toFixed(2) + '%">' + (label ? '<span class="htv2-seg-l">' + v.toFixed(0) + 'y</span>' : '') + '</i>';
  }
  // plan 40: inside every bar a fine line at the end of each year and a darker one at each decade of age (design v8 L342-343)
  var decLine = function (x) { return '<i class="htv2-dl" style="left:' + x.toFixed(2) + '%"></i>'; };
  // A path as one bar: each stage its share, then the years future science adds to it (add, science on) in purple stripes
  // (design v8 L725-726). The label is today's ("Ny", 2 years or more) where the stage's solid part is wide enough to hold it.
  function stackBar(vals, cls, width, add) {
    var t = sum(vals), u = t || 1, age = NOW_F - S.you.born, out = '';
    vals.forEach(function (v, i) {
      var a = add ? add[i] : 0;
      out += seg(v, i, 100 * (v - a) / u, v >= 2 && (v - a) / u * width >= 7);
      if (a) out += '<i class="htv2-seg htv2-plus" style="--c:' + STAGES[i].hex + ';width:' + (100 * a / u).toFixed(2) + '%"></i>';
    });
    if (t) out += '<i class="htv2-yl" style="--n:' + t.toFixed(3) + '"></i>';
    for (var d = Math.ceil((age + 0.5) / 10) * 10; d - age < t; d += 10) out += decLine(100 * (d - age) / u); // none within half a year of today
    return '<div class="htv2-bar ' + cls + '" style="width:' + width.toFixed(2) + '%">' + out + '</div>';
  }
  // the purple's word (addendum 8: colour alone is not enough), only while the science slider is above 0
  var SCI_KEY = '<span><i style="--c:var(--v2-purple)"></i>Purple: years future science may add</span>';
  function legendHtml() { return '<p class="htv2-legend">' + STAGES.map(function (s) { return '<span><i style="--c:' + s.hex + '"></i>' + s.name + ' · ' + s.label + '</span>'; }).join('') + '</p>'; }
  var sciKeyHtml = function () { return S.fs ? '<p class="htv2-legend">' + SCI_KEY + '</p>' : ''; };
  function lifeHtml(Y) {
    return Y.life != null ? '<span>lifestyle <b>' + Y.life + '/5</b></span>' : S.mode === 'preview' ? '<span>lifestyle · with the ' + rn('paid', 'Full Report') + '</span>' : '';
  }

  /* ---------- "Probable path" ---------- */
  // the four facts the tiles print and the panel's first line repeats (plan 46, Matthew at 12:07: "the same thing as this here")
  function factsOf(F) { var Y = S.you; return { age: F.age, bio: Y.bio !== '' ? (+Y.bio).toFixed(1) : F.age, pace: F.r0.toFixed(2) + '×', cap: F.cap == null ? '–' : Math.round(F.cap) }; }
  function factsLine(F) { var v = factsOf(F); return 'Age ' + v.age + ' · Biological age ' + v.bio + ' · Pace of ageing ' + v.pace + ' · Capability ' + v.cap + (F.cap == null ? '' : '/100'); }
  function currentBody(F) {
    var Y = S.you, v = factsOf(F), st = F.stage, pill = st >= 1 && st <= 5 ? '<span class="htv2-pill" style="--c:' + STAGES[st - 1].hex + '">' + STAGES[st - 1].name + ' · ' + STAGES[st - 1].label + '</span>' : '';
    var span = F.rtot || 1, ages = '<span style="left:0">today</span>';
    for (var a = Math.ceil((NOW_F - Y.born) / 10) * 10; a < NOW_F - Y.born + span; a += 10) { var x = 100 * (Y.born + a - NOW_F) / span; if (x >= 7) ages += '<span style="left:' + x.toFixed(2) + '%">' + a + '</span>'; }
    return '<div class="htv2-tiles">'
      + '<div class="htv2-tile"><span class="htv2-tile-l">Age</span><b class="htv2-tv">' + v.age + '</b></div>'
      + '<div class="htv2-tile"><span class="htv2-tile-l">Biological age</span><b class="htv2-tv">' + v.bio + '</b></div>'
      + '<div class="htv2-tile"><span class="htv2-tile-l">Pace of ageing</span><b class="htv2-tv">' + v.pace + '</b></div>'
      + '<div class="htv2-tile"><span class="htv2-tile-l">Capability</span><b class="htv2-tv">' + v.cap + (F.cap == null ? '' : '<small>/100</small>') + '</b>' + pill + '</div></div>'
      + '<p class="htv2-facts"><span>' + esc(M.paceLabel(Y.rate0, S.mode === 'full' ? 'report' : 'check')) + '</span>' + lifeHtml(Y) + '</p>'
      + '<div class="htv2-stack"><div class="htv2-lbl"><b>Today\'s path · ' + F.r0.toFixed(2) + '×</b><span>' + F.rtot.toFixed(0) + ' years, ' + F.ref[0].toFixed(0) + ' green</span></div>'
      + stackBar(F.ref, 'htv2-bar-now', 100) + '<div class="htv2-ages" aria-hidden="true">' + ages + '</div></div>'
      + legendHtml();
  }
  // plan 54 (E1; Matthew, 50:07: "we keep this all grayed out"): a person from the address, or the server, is shown and
  // never typed over, the way the full view names the buyer
  function youTextHtml() {
    var Y = S.you;
    return '<p class="htv2-who"><b>' + esc(Y.name) + '</b> · ' + (Y.sex === 'M' ? 'Male' : 'Female') + ' · Born ' + esc(Y.born) + ' · Pace of ageing ' + (+Y.rate0).toFixed(2) + '×</p>' + M.waitHtml(S.wait);
  }
  function youFieldsHtml() {
    return '<div class="htv2-you-in"><label>Name<input id="htv2-y-name" maxlength="40"></label><label>Born<input id="htv2-y-born" type="number" min="1920" max="' + (NOW_Y - 18) + '"></label>'
      + '<label>Sex<select id="htv2-y-sex"><option value="F">Female</option><option value="M">Male</option></select></label>'
      + '<label class="htv2-pace-in' + (highlightPace ? ' htv2-hl' : '') + '">' + esc(M.paceLabel(S.you.rate0, 'check')) + '<input id="htv2-y-rate0" type="number" step="0.01" min="0.6" max="1.6"></label></div>'
      + M.waitHtml(S.wait);
  }

  /* ---------- "Your trajectory" (plan 40): the report's chart, the first block of the main column ---------- */
  var NEW_PATH = '#3d8da0'; // the new path's line and its key, the old look's teal
  // plan 42: the label's box, the brand's dark teal; white 11 px words on NEW_PATH itself are under 4.5:1
  var NEW_PATH_LABEL = '#004f59';
  // plan 43: the chosen path is today's own (no "With Changes" line): today's pace, and the same years
  function sameAsToday(F) { return Math.abs(F.r - F.r0) < 0.005 && Math.abs(F.tot - F.rtot) < 0.05; }
  // what the drawing stands for, for screen readers: today's path, and the new path once one is drawn
  function trajSum(F) {
    var s = 'Today\'s path at ' + F.r0.toFixed(2) + '×: ' + F.rtot.toFixed(0) + ' years, ' + F.ref[0].toFixed(0) + ' green.';
    var D = delay(), start = D > 0 && F.r < F.r0 ? ', starting in ' + yrs(D) : ''; // the model's rule 1: a wait counts only on a slower path
    return S.mode !== 'full' || (TWO ? sameAsToday(F) : Math.abs(F.r - F.r0) < 0.005) ? s
      : s + ' New path at ' + F.r.toFixed(2) + '×' + (S.fs ? ' with future science' : '') + start + ': ' + F.tot.toFixed(0) + ' years left, ' + F.cur[0].toFixed(0) + ' of them green.';
  }
  function trajHtml(F) {
    return '<section id="htv2-traj" class="htv2-sec" aria-labelledby="htv2-traj-h"><div class="htv2-head-row"><h2 id="htv2-traj-h">' + icon('chart') + 'Your trajectory</h2>' + filmHtml('intro') + '</div>'
      + '<p class="htv2-sr" id="htv2-traj-sum">' + esc(trajSum(F)) + '</p><div class="htv2-traj-box" id="htv2-traj-box" aria-hidden="true"></div></section>';
  }
  // The engine is drawn once per age and today's pace, as the old look draws it (renderTraj, hdlv2-healthspan-timeline.js),
  // and is never touched after. Only the new-path line moves, on a pace or a path press: the traj file takes no input for
  // future science or the wait. The free view draws today's curve only.
  // Plan 42: off today's pace the box takes is-new-pace, and the stylesheet fades the engine's two projections, which
  // describe today's pace only; the new line carries one label in the engine's callout look (:500-516).
  // Plan 43 (switch on): the engine without its projections; the view owns both lines in the engine's own two styles
  // (:435-441, :459-465) and key items (:628-650). Today's line is redrawn only when today's years change; the chosen
  // line (trajLine, plan 42's label on it) follows the pace, future science and the wait.
  var trajKey = '', trajLine = null, trajLabel = null, trajLast = null, trajRate = null;
  var trajRef = null, trajRefLast = null, trajTot = null, trajRtot = null;
  var TWO_LINES = [
    { ht: 'with-changes', words: 'With Changes', chosen: true, stroke: '#27ae60', width: '2.4', dash: '5,2,5,2', opacity: '0.8', glow: 'hdl-hero-greenGlow' },
    { ht: 'without-changes', words: 'Without Changes', chosen: false, stroke: '#d94f4f', width: '2.2', dash: '8,4', opacity: '0.75', glow: 'hdl-hero-redGlow' }
  ];
  var SVG_NS = 'http://www.w3.org/2000/svg';
  function svgKid(parent, tag, attrs) {
    var e = document.createElementNS(SVG_NS, tag);
    attrs.forEach(function (a) { e.setAttribute(a[0], a[1]); });
    parent.appendChild(e);
    return e;
  }
  function newLabel(svg) {
    var g = svgKid(svg, 'g', [['data-ht', 'new-path-label'], ['display', 'none']]);
    svgKid(g, 'line', [['stroke', NEW_PATH], ['stroke-width', '0.8'], ['stroke-dasharray', '3,2'], ['opacity', '0.4']]);
    svgKid(g, 'rect', [['width', '200'], ['height', '24'], ['rx', '4'], ['fill', NEW_PATH_LABEL], ['opacity', '0.9']]);
    svgKid(g, 'text', [['text-anchor', 'middle'], ['font-size', '11'], ['fill', 'white'], ['font-weight', '500']]);
    return g;
  }
  // A drawn line's height on screen at x, straight between its points as pathD joins them; Infinity past its ends.
  function lineY(pts, x) {
    var T = root.HDLV2HealthspanTimelineTraj;
    for (var i = 1; pts && i < pts.length; i++) {
      var a = T.xy(pts[i - 1]), b = T.xy(pts[i]);
      if (x >= a.x && x <= b.x) return b.x > a.x ? a.y + (b.y - a.y) * (x - a.x) / (b.x - a.x) : Math.min(a.y, b.y);
    }
    return Infinity;
  }
  // As the engine places its callouts: on the line's middle point, 25 above a slower path, 22 below a faster one; the
  // box kept inside the plot, its tie still on the point. The words are the engine's own for the chosen pace.
  // Plan 44 (switch on): the engine's pace box sits left of and under today's dot, so the label never starts left of
  // the "Now" line + 12; with no room for it there, it sits above the dot at the plot's right edge. The tie leaves the
  // label's edge that faces the point.
  // Plan 47 (switch on, room right of "Now"): the label's bottom edge 10 above the higher of the two dashed lines (ref,
  // today's) under it. Plan 54: across its whole width, every point and both edges (the lines are straight between
  // points), since the chosen line can rise after today (paths_v2); where both only fall, that is its left edge, as
  // plan 47 read it. Where that would bring it within 22 of the plot's top (the engine's "Future Projections" words), it
  // slides right, 2 at a time, until it fits; the tie leaves its bottom edge.
  function placeLabel(g, pts, rate, r0, ref) {
    var T = root.HDLV2HealthspanTimelineTraj, B = T.TRAJ, p = T.xy(pts[Math.floor(pts.length / 2)]), up = rate < r0;
    var cx = Math.max(B.left + 100, Math.min(B.left + B.w - 100, p.x)), cy = Math.max(B.top + 12, Math.min(B.top + B.h - 12, p.y + (up ? -25 : 22)));
    var tx = p.x, ty = cy + (up ? 12 : -12);
    if (TWO) {
      var dot = T.xy(pts[0]), right = B.left + B.w, above = false;
      if (dot.x + 12 + 200 <= right) {
        var x = Math.min(right - 200, Math.max(p.x - 100, dot.x + 12)), high = function (at) {
          var h = Math.min(lineY(pts, at), lineY(ref, at), lineY(pts, at + 200), lineY(ref, at + 200), B.top + B.h);
          [pts, ref].forEach(function (L) { (L || []).forEach(function (q) { var v = T.xy(q); if (v.x > at && v.x < at + 200) h = Math.min(h, v.y); }); });
          return h;
        };
        cx = x + 100;
        while (x <= right - 200 && high(x) - 34 < B.top + 22) x += 2;
        if (x <= right - 200) { cx = x + 100; cy = high(x) - 22; above = true; } // never fits above (none measured): plan 44's place
      } else { cx = right - 100; cy = Math.max(B.top, dot.y - 44) + 12; }
      tx = Math.max(cx - 90, Math.min(cx + 90, p.x)); ty = above || p.y >= cy ? cy + 12 : cy - 12;
    }
    var tie = g.querySelector('line'), rect = g.querySelector('rect'), words = g.querySelector('text');
    [['x1', tx], ['y1', ty], ['x2', p.x], ['y2', p.y]].forEach(function (a) { tie.setAttribute(a[0], a[1].toFixed(1)); });
    rect.setAttribute('x', (cx - 100).toFixed(1)); rect.setAttribute('y', (cy - 12).toFixed(1));
    words.setAttribute('x', cx.toFixed(1)); words.setAttribute('y', (cy + 4).toFixed(1));
    words.textContent = root.HDLTrajectoryChart.rateLabel(rate);
    g.removeAttribute('display');
  }
  // Plan 43: both lines under today's blue line and dot, as the engine stacks its own; the free view, today's only.
  // Today's line is drawn at once (no grow on load); the chosen one starts empty and twoLines() moves it.
  function drawTwo(svg, key, F, age, r0) {
    var T = root.HDLV2HealthspanTimelineTraj, under = svg.querySelector('[data-hdl="user-line"]');
    TWO_LINES.forEach(function (l) {
      if (l.chosen && S.mode !== 'full') return;
      var p = document.createElementNS(SVG_NS, 'path');
      [['data-ht', l.ht], ['fill', 'none'], ['stroke', l.stroke], ['stroke-width', l.width], ['stroke-dasharray', l.dash], ['opacity', l.opacity], ['filter', 'url(#' + l.glow + ')']]
        .forEach(function (a) { p.setAttribute(a[0], a[1]); });
      svg.insertBefore(p, under);
      if (l.chosen) trajLine = p;
      else { trajRef = p; trajRtot = F.rtot; trajRefLast = T.arc(age, r0, F.rtot, r0); p.setAttribute('d', T.pathD(trajRefLast)); }
      if (!key) return;
      var it = document.createElement('div'), mark = document.createElement('span'), words = document.createElement('span');
      it.setAttribute('data-ht', l.ht + '-key'); it.style.cssText = 'display:flex;align-items:center;gap:6px;';
      mark.style.cssText = 'display:inline-block;width:18px;height:0;border-top:2px dashed ' + l.stroke + ';';
      words.textContent = l.words;
      it.appendChild(mark); it.appendChild(words); key.appendChild(it);
    });
    if (trajLine) trajLabel = newLabel(svg);
  }
  function twoLines(F, age, r0) {
    var T = root.HDLV2HealthspanTimelineTraj;
    if (trajRef && F.rtot !== trajRtot) {
      var ref = T.arc(age, r0, F.rtot, r0);
      T.tween(trajRef, trajRefLast, ref);
      trajRefLast = ref; trajRtot = F.rtot;
    }
    if (trajLine && (F.tot !== trajTot || F.r !== trajRate)) {
      var next = sameAsToday(F) ? null : (PATHS ? T.bump : T.arc)(age, r0, F.tot, F.r); // plan 54: the rise at a better pace
      T.tween(trajLine, trajLast, next);
      trajLast = next; trajTot = F.tot; trajRate = F.r;
      if (next) placeLabel(trajLabel, next, F.r, r0, trajRefLast); else trajLabel.setAttribute('display', 'none');
    }
  }
  function renderTraj(F) {
    var E = root.HDLTrajectoryChart, T = root.HDLV2HealthspanTimelineTraj, box = E && $('#htv2-traj-box');
    if (!box) return;
    $('#htv2-traj-sum').textContent = trajSum(F);
    var age = NOW_Y - S.you.born, r0 = +S.you.rate0;
    if (age + '|' + r0 !== trajKey) {
      E.render(box, { chronoAge: age, agingRate: r0, showBands: true, showProjections: !(TWO && T) });
      trajKey = age + '|' + r0; trajLine = trajLabel = trajLast = trajRate = null;
      trajRef = trajRefLast = trajTot = trajRtot = null;
      box.classList.remove('is-new-pace');
      box.classList.toggle('is-two-lines', !!(TWO && T)); // plan 47: the stylesheet ends the engine's faint lines at "Now"
      // the engine leaves its two callouts at opacity 0 for the landing page's fade; nothing fades them in here
      box.querySelectorAll('[data-hdl="green-callout"],[data-hdl="red-callout"]').forEach(function (g) { g.setAttribute('opacity', '1'); });
      var svg = box.querySelector('svg'), key = box.querySelector('[data-hdl="legend"]');
      if (T && svg && TWO) drawTwo(svg, key, F, age, r0);
      else if (T && svg && S.mode === 'full') {
        trajLine = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        [['data-ht', 'new-path'], ['fill', 'none'], ['stroke', NEW_PATH], ['stroke-width', '3']].forEach(function (a) { trajLine.setAttribute(a[0], a[1]); });
        svg.appendChild(trajLine);
        trajLabel = newLabel(svg);
        if (key) {
          var it = document.createElement('div');
          it.setAttribute('data-ht', 'new-path-key'); it.style.cssText = 'display:flex;align-items:center;gap:6px;';
          it.innerHTML = '<span style="display:inline-block;width:18px;height:0;border-top:3px solid ' + NEW_PATH + ';"></span><span>New path</span>';
          key.appendChild(it);
        }
      }
    }
    if (TWO) twoLines(F, age, r0);
    else if (trajLine && +S.you.rate !== trajRate) {
      var next = T.points(age, r0, +S.you.rate);
      T.tween(trajLine, trajLast, next);
      trajLast = next; trajRate = +S.you.rate;
      // the label moves at once, the line glides into it
      box.classList.toggle('is-new-pace', !!next);
      if (next) placeLabel(trajLabel, next, trajRate, r0); else trajLabel.setAttribute('display', 'none');
    }
  }

  /* ---------- "Potential" ---------- */
  var greenShare = function (y) { var t = sum(y); return t ? Math.round(100 * y[0] / t) : 0; };
  function shiftBody(F) {
    var w = barScale(F.tot, F.rtot), dg = F.cur[0] - F.ref[0], cur = F.cur, ref = F.ref;
    var dep = cur[2] + cur[3] + cur[4], rdep = ref[2] + ref[3] + ref[4];
    var rows = STAGES.map(function (s, i) { return '<tr><th scope="row"><i class="htv2-sq" style="--c:' + s.hex + '" aria-hidden="true"></i>' + s.label + '</th><td>' + ref[i].toFixed(1) + ' y</td><td>' + cur[i].toFixed(1) + ' y</td></tr>'; }).join('');
    // science on: what it adds to each stage of the new path, against the same pace and wait without it (half a month or more)
    var none = S.fs ? M.yearsByStage(S.you, F.r, F.r0, 0, delay()) : null, add = none ? none.map(function (v, i) { var a = cur[i] - v; return a > 0.04 ? a : 0; }) : null;
    return '<p class="htv2-cmp">' + (Math.abs(dg) < 0.5 ? 'Same as today\'s path. Pick a new path to see what shifts.' : '<b>' + (dg > 0 ? '+' : '') + dg.toFixed(1) + ' green years</b> and <b>' + ((F.tot - F.rtot) >= 0 ? '+' : '') + (F.tot - F.rtot).toFixed(1) + ' years</b> in total compared with today\'s path.') + '</p>'
      + (MODEL3 ? '<div class="htv2-tiles"><div class="htv2-tile"><span class="htv2-tile-l">Share of your years that are green</span><b class="htv2-tv">' + greenShare(ref) + '% → ' + greenShare(cur) + '%</b></div></div>' : '')
      + '<div class="htv2-stack"><div class="htv2-lbl"><b>New path · ' + F.r.toFixed(2) + '×' + (S.fs ? ' + science' : '') + '</b><span>' + F.tot.toFixed(0) + ' years left, ' + cur[0].toFixed(0) + ' of them green'
      + (SCI2 && none ? ' · ' + sum(none).toFixed(0) + ' without future science' : '') + '</span></div>' // plan 54: the Claude page's "N without future science"
      + stackBar(cur, 'htv2-bar-new', w.cur, add)
      + '<div class="htv2-lbl"><b>Today\'s path · ' + F.r0.toFixed(2) + '×</b><span>' + F.rtot.toFixed(0) + ' years, ' + ref[0].toFixed(0) + ' green</span></div>'
      + stackBar(ref, 'htv2-bar-ref', w.ref) + '</div>'
      + sciKeyHtml() // plan 45: the stage colours are the squares in "Details"; the purple key stays while science is on
      + '<details class="htv2-more"><summary>Details</summary><table class="htv2-table"><thead><tr><th scope="col">Stage</th><th scope="col">Today\'s path</th><th scope="col">New path</th></tr></thead><tbody>' + rows + '</tbody></table></details>'
      + '<div class="htv2-dep"><h3>Years you depend on others</h3><p class="htv2-lead">Orange, red and grey are the years someone has to feed you, wash you and run your day. Yellow is not counted; limits are present, but you still run your own life.</p>'
      + '<p class="htv2-big">' + dep.toFixed(1) + '<small> years needing help</small></p>' + (M.depBarHtml({ orange: cur[2], red: cur[3], grey: cur[4] }, rdep) || '<p class="htv2-note">none on this path</p>')
      + '<dl class="htv2-kv"><dt>Orange · others cover for you</dt><dd>' + cur[2].toFixed(1) + ' y</dd><dt>Red · others run parts of your life</dt><dd>' + cur[3].toFixed(1) + ' y</dd><dt>Grey · round-the-clock care</dt><dd>' + cur[4].toFixed(1) + ' y</dd><dt>On today\'s path</dt><dd>' + rdep.toFixed(1) + ' y</dd></dl>'
      + '<p class="htv2-cmp">' + (dep < rdep - 0.3 ? '<b>' + (rdep - dep).toFixed(1) + ' fewer years</b> your family carries you.' : dep > rdep + 0.3 ? '<b>' + (dep - rdep).toFixed(1) + ' more years</b> your family carries you.' : 'Same as today\'s path.') + '</p></div>';
  }

  /* ---------- plan 40 (A8): the free view, one veil and one pop-up ---------- */
  // a part seen through the mist, out of reach of the keyboard and of screen readers
  function veil(html, cls) { return '<div class="' + (cls ? cls + ' ' : '') + 'htv2-veil" aria-hidden="true" inert>' + html + '</div>'; }
  // Over Potential's veil, from the server's offer.kind: Matthew's words and button (plan 40, row 30) without the report
  // ('full'), today's line and button for a buyer without the Timeline ('upgrade'), the waiting line alone ('wait'), his
  // words alone with no link ('none'). No kind is an older server's data: its own line and button. A button only with an
  // https link.
  function popHtml() {
    var o = CFG.offer || {}, k = o.kind, paid = rn('paid', 'Full Report'), url = /^https:\/\//i.test(o.url || '') ? o.url : '';
    var words = k === 'full' || k === 'none' || !o.line ? 'Get the ' + paid + ' plus the Timeline to get a much clearer idea of your different future possible paths.' : o.line;
    var btn = k === 'full' ? 'Take me to the ' + paid + ' plus Timeline' : k === 'wait' || k === 'none' ? '' : o.button || '';
    return '<div class="htv2-pop"><div class="htv2-pop-card"><p>' + esc(words) + '</p>'
      + (btn && url ? '<a class="ht-btn" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(btn) + '</a>' : '') + '</div></div>';
  }

  /* ---------- lanes ---------- */
  // runs of one stage; plus marks the years future science adds (their own run, a purple top)
  function segsHtml(stages, n, plus) {
    var out = '', i = 0;
    while (i < stages.length) {
      var s = stages[i], f = !!(plus && plus[i]), j = i; while (j < stages.length && stages[j] === s && !!(plus && plus[j]) === f) j++;
      if (alive(s)) out += '<i class="htv2-seg' + (f ? ' htv2-plus' : '') + '" style="--c:' + STAGES[s - 1].hex + ';left:' + (100 * i / n).toFixed(2) + '%;width:' + (100 * (j - i) / n).toFixed(2) + '%"></i>';
      i = j;
    }
    return out;
  }
  // The years future science adds to a lane (design v8 L771, by year): stage by stage, the years it has in a stage beyond the
  // years it has in that stage at the same pace and wait without science; the later ones, as each stage runs on longer.
  function plusYears(cur, base) {
    var have = [0, 0, 0, 0, 0, 0, 0], seen = [0, 0, 0, 0, 0, 0, 0];
    base.forEach(function (s) { have[s]++; });
    return cur.map(function (s) { return alive(s) && seen[s]++ >= have[s]; });
  }
  function laneHtml(p, from, to) {
    var you = p === S.you, n = to - from, cur = laneStages(p, from, to, false), ref = laneStages(p, from, to, true);
    var plus = S.fs ? plusYears(cur, laneStages(p, from, to, false, true)) : null, nAdd = plus ? plus.filter(Boolean).length : 0;
    var said = STAGES.map(function (s, i) { var c = cur.filter(function (v) { return v === i + 1; }).length; return c ? s.label + ' ' + c + ' years' : ''; }).filter(Boolean).join(', ');
    // science on: the label says how many of the years are science's, none included, as the purple tops show them
    var per = !nAdd ? '' : ': ' + STAGES.map(function (s, i) { var c = cur.filter(function (v, k) { return plus[k] && v === i + 1; }).length; return c ? s.label + ' ' + c : ''; }).filter(Boolean).join(', ');
    var added = plus ? '. Future science may add ' + nAdd + ' of these years' + per : '';
    var decs = '', on = cur.map(alive), a = on.indexOf(true), b = on.lastIndexOf(true);
    var lines = a < 0 ? '' : '<i class="htv2-yl" style="left:' + (100 * a / n).toFixed(2) + '%;width:' + (100 * (b - a + 1) / n).toFixed(2) + '%;--n:' + (b - a + 1) + '"></i>';
    // the person's age at each decade, while they are alive on either path; a darker line in the bar where it draws them
    for (var y = from; y < to; y++) if (y - p.born > 0 && (y - p.born) % 10 === 0 && (on[y - from] || alive(ref[y - from]))) {
      decs += '<span class="htv2-dec" style="left:' + (100 * (y - from) / n).toFixed(2) + '%">' + (y - p.born) + '</span>';
      if (on[y - from]) lines += decLine(100 * (y - from) / n);
    }
    // plan 45: a name and a bar; a loved one's weeks moved to its box (plan 46: the panel's first line is the buyer's facts)
    return '<div class="htv2-lane' + (you ? ' htv2-lane-you' : '') + '" data-lane="' + (you ? 'you' : esc(p.id)) + '">'
      + '<div class="htv2-ln-name"><b title="' + esc(p.name) + '">' + esc(p.name) + '</b></div>'
      + '<div class="htv2-track"><div class="htv2-lbar" role="img" aria-label="' + esc(p.name) + ', from today: ' + (said || 'no years ahead on this path') + added + '">' + segsHtml(cur, n, plus) + lines + '</div>'
      + '<div class="htv2-ref" aria-hidden="true">' + segsHtml(ref, n) + '</div>'
      + '<div class="htv2-decs" aria-hidden="true">' + decs + '</div></div></div>';
  }
  // a lane at the slider's slowest pace with no science and no wait: the buyer and everyone "Same as you" at 0.6, others at their own
  function slowStages(p) {
    var r0 = rate0Of(p), r = p === S.you || p.rate === 'same' ? 0.6 : r0, out = [];
    for (var y = NOW_Y; y < NOW_Y + 120; y++) out.push(M.stageAtRate(p, y + 0.5, r, r0, 0, 0));
    return out;
  }
  // From today to the last year anyone on the page is alive on the chosen path, today's path, or at the slider's slowest
  // pace (at most 120 years). No pace alone reaches past the slowest (plan 45, J9), so the ruler holds while the pace moves
  // and the bars grow and shrink; only future science can reach past it, and then the scale is made again.
  function laneEnd(list) {
    var end = NOW_Y + 1;
    list.forEach(function (p) {
      var far = SCI2 ? 300 : 120; // plan 54: a path with science runs as far as Matthew's loop (300 years)
      [laneStages(p, NOW_Y, NOW_Y + far, false), laneStages(p, NOW_Y, NOW_Y + far, true), slowStages(p)].forEach(function (st) {
        for (var k = st.length - 1; k >= 0; k--) if (alive(st[k])) { end = Math.max(end, NOW_Y + k + 1); break; }
      });
    });
    return end;
  }
  /* ---------- plan 45: a small box per loved one under the lanes, one dot per full week together ---------- */
  var DOT_ROW = 28; // plan 54 (D1): four narrower boxes to a row at 1440, the dot keeps its size (the stylesheet's 28 and 3.5714cqw)
  // whole weeks per stage that add up to the rounded total: largest remainder, ties to the earlier stage
  function shareWeeks(parts) {
    var out = parts.map(Math.floor), left = Math.round(sum(parts)) - sum(out);
    parts.map(function (v, i) { return [v - Math.floor(v), i]; }).sort(function (a, b) { return b[0] - a[0] || a[1] - b[1]; })
      .forEach(function (x) { if (left > 0) { out[x[1]]++; left--; } });
    return out;
  }
  // One stage's dots, from dot a up to b, as at most three blocks of the DOT_ROW-wide grid (the rest of its first row, its full
  // rows, the start of its last row), each filled with repeating dots: five stages, 15 shapes at most, however many weeks.
  function dotRun(a, b, hex) {
    if (a >= b) return '';
    var C = DOT_ROW, r0 = Math.floor(a / C), c0 = a % C, r1 = Math.floor((b - 1) / C), c1 = (b - 1) % C + 1, out = [];
    if (r0 === r1) out.push([r0, c0, 1, c1 - c0]);
    else {
      var top = c0 ? r0 + 1 : r0, bottom = c1 < C ? r1 - 1 : r1;
      if (c0) out.push([r0, c0, 1, C - c0]);
      if (bottom >= top) out.push([top, 0, bottom - top + 1, C]);
      if (c1 < C) out.push([r1, 0, 1, c1]);
    }
    return out.map(function (q) { return '<i style="--c:' + hex + ';grid-area:' + (q[0] + 1) + '/' + (q[1] + 1) + '/span ' + q[2] + '/span ' + q[3] + '"></i>'; }).join('');
  }
  // The weeks are the lane's old figure (weeksTogether, the new path), by the buyer's stage; the relationship is left out
  // when the name is that same word ("Grandchild", grandchild). A person who shared through a link is marked as the old lane was.
  function boxHtml(p) {
    var w = shareWeeks(M.weeksTogether(p, 'new')), W = sum(w), age = NOW_Y - p.born, unit = W === 1 ? ' week' : ' weeks', at = 0, dots = '';
    var head = (String(p.name).toLowerCase() === p.rel ? [] : [p.rel]).concat(age >= 0 ? 'age ' + age : 'born ' + p.born, p.fromReport ? 'from their report' : []).join(' · ');
    w.forEach(function (c, i) { dots += dotRun(at, at + c, STAGES[i].hex); at += c; });
    var by = STAGES.map(function (s, i) { return w[i] ? s.label + ' ' + w[i] : ''; }).filter(Boolean).join(', ');
    return '<div class="htv2-box" data-box="' + esc(p.id) + '" role="img" aria-label="' + esc(p.name + ', ' + head + ' · ' + W + unit + ' together' + (W ? '. By your stage: ' + by : '')) + '">'
      + '<b class="htv2-box-name" title="' + esc(p.name) + '">' + esc(p.name) + '</b>' + (W ? '<div class="htv2-dots" aria-hidden="true">' + dots + '</div>' : '')
      + '<p class="htv2-box-line">' + esc(head) + ' · <b class="htv2-wk">' + W + '</b>' + unit + ' together</p></div>';
  }
  function lanesHtml() {
    var preview = S.mode === 'preview', rest = others(), to = laneEnd([S.you].concat(rest)), n = to - NOW_Y;
    var axis = '<span style="left:0">today</span>', boxes = rest.map(boxHtml).join('');
    // the first decade only from 12 % in: room for "today" on the narrower lane ruler
    for (var y = Math.ceil(NOW_Y / 10) * 10; y < to; y += 10) { var x = 100 * (y - NOW_Y) / n; if (x >= 12) axis += '<span style="left:' + x.toFixed(2) + '%">' + y + '</span>'; }
    var lane = function (p) { return laneHtml(p, NOW_Y, to); }, restHtml = rest.map(lane).join('');
    return '<div class="htv2-tl"><div class="htv2-axis" aria-hidden="true"><i></i><div class="htv2-ruler">' + axis + '</div></div>' + lane(S.you)
      + (preview ? veil(restHtml, 'htv2-others') : '<div class="htv2-others">' + restHtml + '</div>') + '</div>'
      + sciKeyHtml()
      + (!rest.length ? '' : preview ? veil(boxes, 'htv2-boxes') : '<div class="htv2-boxes">' + boxes + '</div>')
      + '<p class="htv2-note">' + esc(preview ? M.sampleNote(S.people, 'preview')
        : S.people.length && S.people.every(function (p) { return p.sample === true; }) ? 'Sample people. Press Edit people to change them or add your own.' : '') + '</p>';
  }

  // plan 62 (Matthew's call, 12-07): the practitioner's logo at the end of the site's header band, this page only (the
  // stylesheet lays the band on the page's content edges). Divi's Theme Builder row has no hook; no such row (another
  // theme or layout) = the logo stays in the line, as before; so does a browser without :has(), where the band's rules
  // would not apply. A logo that does not load takes itself away. Named only when no line names the practitioner.
  function showBrand(el, prac) {
    var row = /^https:\/\//i.test(prac.logo || '') && root.CSS && CSS.supports('selector(:has(a))') && document.querySelector('.et-l--header .et_pb_row');
    if (row) {
      var img = document.createElement('img');
      img.className = 'htv2-band-logo'; img.alt = prac.name ? '' : 'Practitioner logo'; img.decoding = 'async';
      img.onerror = function () { img.remove(); };
      img.src = prac.logo; row.appendChild(img);
    }
    el.innerHTML = M.brandRowHtml(row ? { name: prac.name } : prac);
  }

  /* ---------- the editor (full mode) ---------- */
  var relOpts = function (sel) { return REL.map(function (r) { return '<option value="' + r + '"' + (r === sel ? ' selected' : '') + '>' + r[0].toUpperCase() + r.slice(1) + '</option>'; }).join(''); };
  // plan 53 (row 23): where the page may invite, the add row's list ends in the invite (handled at "Add", in boot)
  var paceOpts = function (invite) { return '<option value="same" selected>Same as you</option>' + K.PROFILES.map(function (p) { return '<option value="' + p.r + '">' + p.n + ' ' + p.r.toFixed(2) + '×</option>'; }).join('')
    + (invite ? '<option value="invite">Invite them to the free longevity report</option>' : ''); };
  var sexOpts = function () { return (MODEL2 ? '<option value="" selected>Not set</option>' : '') + '<option value="F">F</option><option value="M">M</option>'; };
  function editorHtml() {
    var canShare = typeof navigator !== 'undefined' && !!navigator.share;
    // plan 53 (row 22): each person a block, white then grey in turn, the guessed then the linked counted as one list
    var alt = function (i) { return i % 2 ? ' htv2-alt' : ''; };
    var rows = S.people.map(function (p, i) {
      return '<div class="ht-row' + alt(i) + '" data-i="' + i + '">' + M.lovedRowHtml(p)
        + (M.canInvite(LINKS) && S.links ? '<div class="htv2-invite">' + M.inviteLineHtml(p.name, S.pack, S.inviteErr && S.inviteErr.p === p ? S.inviteErr.msg : '') + '</div>' : '') + '</div>';
    }).join('');
    var linked = (S.links || []).map(function (l, j) {
      return '<div class="htv2-person' + alt(S.people.length + j) + '">' + M.linkedRowHtml(l) + M.inviteBoxFor(S.inviteBox, l, canShare, S.you.name) + '</div>';
    }).join('');
    return (FAMILY ? '<p class="htv2-pack" id="htv2-pack">' + esc(M.packLine(S.pack)) + '</p>' : '')
      + '<div class="htv2-head" aria-hidden="true"><span>Name</span><span>Relationship</span><span>Born</span><span>Sex</span><span>Pace of ageing</span><span></span></div>'
      + '<div class="htv2-rows" id="htv2-people">' + rows + '</div>'
      + '<div id="htv2-linked">' + (!LINKS ? '' : !S.links ? '<div class="ht-skel" aria-hidden="true"></div>' : linked) + '</div>'
      + '<p class="htv2-note" id="htv2-links-msg" role="status" aria-live="polite">' + esc(S.linkMsg || '') + '</p>'
      + '<form class="ht-row htv2-add" id="htv2-add"><input id="htv2-a-name" placeholder="Name" aria-label="Name" maxlength="40" required><select id="htv2-a-rel" aria-label="Relationship">' + relOpts('friend') + '</select>'
      + '<input id="htv2-a-born" type="number" placeholder="Birth year" aria-label="Birth year" required><select id="htv2-a-sex" aria-label="Sex">' + sexOpts() + '</select><select id="htv2-a-rate" aria-label="Pace of ageing">' + paceOpts(M.canInvite(LINKS) && !!S.links) + '</select><button class="ht-btn" type="submit">Add</button></form>'
      + '<p class="htv2-note">"Same as you" assumes your habits shape the household. Time together uses population averages for each relationship.</p>';
  }
  // One field of a loved one's row (its place in lovedRowHtml: name, relationship, born, sex, pace); today's rules (JS:591-593), checked by cleanPerson.
  function applyEdit(p, field, value) {
    var c;
    if (field === 0) { c = String(value).trim().slice(0, 40); if (!c) return false; p.name = c; }
    else if (field === 1) { c = M.cleanPerson(Object.assign({}, p, { rel: value })); if (!c || c.rel !== value) return false; p.rel = value; }
    else if (field === 2) { c = parseInt(value, 10); if (!(c > 1850 && c < 2200)) return false; p.born = c; }
    else if (field === 3) { c = M.cleanPerson(Object.assign({}, p, { sex: value })); if (!c) return false; p.sex = c.sex; }
    else if (field === 4) { if (value !== 'same' && !(+value >= 0.6 && +value <= 1.6)) return false; p.rate = value; }
    else return false;
    delete p.sample; // an edit makes the person the client's own (v0.48.60)
    return true;
  }

  /* ---------- the page ---------- */
  function heroHtml() {
    // the picture comes from the stylesheet (a wide copy, a 3:2 cut for phones), so no address is passed in
    return '<figure class="htv2-hero"><div class="htv2-hero-img" role="img" aria-label="A child with a backpack stands where a path splits in two. One path winds up a green mountain full of flowers, the other runs out across a grey land of dead trees."></div>'
      + '<figcaption>You are standing at a fork. There will be more of them. This page shows where each path leads, so the next choice is an easier one.</figcaption></figure>';
  }
  function presetsHtml() {
    return K.PROFILES.slice().sort(function (a, b) { return a.r - b.r; }).map(function (p) {
      return '<button type="button" class="htv2-preset" data-r="' + p.r + '" aria-pressed="' + (Math.abs(p.r - S.you.rate) < 0.005) + '"><b>' + p.n + '</b> <span>' + p.r.toFixed(2) + '×</span> <small>' + p.d + '</small></button>';
    }).join('');
  }
  var atToday = function (F) { return Math.abs(F.cur[0] - F.ref[0]) < 0.5; }; // the result block reads "Your current path"
  function resultHtml(F) {
    var dg = F.cur[0] - F.ref[0];
    return atToday(F) ? '<b>Your current path</b><span>' + F.rtot.toFixed(0) + ' years, ' + F.ref[0].toFixed(0) + ' green</span>'
      : '<b>' + (dg > 0 ? '+' : '') + dg.toFixed(1) + ' green years</b><span>' + ((F.tot - F.rtot) >= 0 ? '+' : '') + (F.tot - F.rtot).toFixed(1) + ' years in total' + (S.fs ? ', includes future science' : '') + '</span>';
  }
  // today's pace along the slider (0.6 to 1.6), for the "My current pace" line; no button (Quim, 2026-12-06): the thumb settles on it (boot)
  function nowAt() { return Math.max(0, Math.min(1, (+S.you.rate0 - 0.6) / (1.6 - 0.6))).toFixed(4); }
  // plan 47 (the guard on, HDLV2_HT.caps): one sentence where the ceiling cut the chosen path; drafted, Matthew to approve the words
  function capNote() { var a = CAPS ? M.ceilingAge(S.you, rateOf(S.you), rate0Of(S.you), fsFrac(), delay()) : 0; return a ? ' This page stops at age ' + Math.round(a) + '.' : ''; }
  function rateNote() {
    var Y = S.you, dr = Y.rate - Y.rate0;
    return (Math.abs(dr) < 0.02 ? 'Same as today\'s path. Pick a path or drag to see what a shift does.' : dr < 0 ? 'A shift of ' + (-dr).toFixed(2) + ': you\'d recover about ' + ((-dr) * 10 * K.recovK).toFixed(1) + ' biological years over ~' + K.recovT + ' years, then age slower.' : 'Faster than today by ' + dr.toFixed(2) + ': you\'d lose about ' + (dr * 10 * K.recovK).toFixed(1) + ' biological years, then age faster.') + capNote();
  }
  function fsNote() {
    var dv = dividend(rateOf(S.you), fsFrac()), k = M.fsKnobs();
    if (SCI2) return S.fs === 0 ? 'Off. Slide to add a speculative scenario. Every figure on the page follows.' : fsLabel(S.fs) + ': ageing eases from ' + k.fsStart + ', up to ' + (dv * 100).toFixed(0) + '% slower by ' + (k.fsStart + k.fsSpan) + ' on your foundation.';
    return S.fs === 0 ? 'Off. Slide to imagine what research might add.' : fsLabel(S.fs) + ': pace eases from ' + k.fsStart + ', ' + (dv * 100).toFixed(0) + '% slower by ' + (k.fsStart + 30) + ' on your foundation.';
  }
  // plan 54 (science_v2): the Claude page's note (inventory L227), shown while the slider is above "Off"
  var SCI_NOTE = '<b>Speculative.</b> The purple areas show the possible impact of longevity science on your future, and the figures above now include it. Interesting discoveries are around the corner, with more to come in the decades ahead. The healthier your foundation, the more of their benefit you are likely to be able to use.';
  function fsDetail() { var r = rateOf(S.you); return 'Your foundation decides your share: at ' + r.toFixed(2) + '× you earn ' + Math.round(100 * (0.4 + 0.6 * Math.max(0, Math.min(1, (1.6 - r) / 0.9)))) + '% of whatever the slider offers.'; }
  /* ---------- "What if you wait?" (model 3, plan 37 rule 1, in the design's words) ---------- */
  var WAITS = [0, 1, 5, 10];
  var yrs = function (n) { return n === 1 ? '1 year' : n + ' years'; };
  // The figures under the buttons, the summary and the line, from the model's waitCost; no figure until a path is picked.
  // With no green years starting now the loss is counted in green and yellow years: "years before health takes priority".
  function waitView() {
    var Y = S.you, r = rateOf(Y), r0 = rate0Of(Y), D = delay(), picked = Math.abs(r - r0) > 0.004;
    var w = WAITS.map(function (d) { return M.waitCost(Y, r, r0, fsFrac(), d); }), unit = w[0].green ? 'green years' : 'years before health takes priority';
    var sel = w[WAITS.indexOf(D)] || w[0];
    var line = !picked ? 'Pick a path above first.' : D === 0 ? 'Starting now gives you everything this path offers.'
      : sel.loss <= 0.05 ? 'No loss from waiting on this path.' // as the button's "no loss": never "Costs 0.0"
      : 'Costs ' + sel.loss.toFixed(1) + ' ' + unit + ' (' + (w[0].base ? Math.round(100 * sel.loss / w[0].base) : 0) + '%). You keep ageing at ' + r0.toFixed(2) + '× while you wait'
        + (r < r0 && sel.r - r > 0.004 ? ', and by then the pace within reach is ' + sel.r.toFixed(2) + '×, not ' + r.toFixed(2) + '×.' : '.') + (w[0].green ? ' Green years' : ' Years') + ' that pass do not come back.';
    return { sum: D === 0 ? 'Now' : 'In ' + yrs(D), line: line, subs: w.map(function (x, i) { return !picked ? '' : i === 0 ? x.base.toFixed(1) + ' ' + unit : x.loss > 0.05 ? '−' + x.loss.toFixed(1) + ' ' + unit : 'no loss'; }) };
  }
  function waitHtml() {
    var v = waitView(), D = delay();
    return '<details class="htv2-acc htv2-wait" id="htv2-wait"><summary>What if you wait? <small id="htv2-wait-sum">' + v.sum + '</small></summary>'
      + '<div class="htv2-wgrid" id="htv2-wgrid" role="group" aria-label="When you start">' + WAITS.map(function (d, i) {
        return '<button type="button" class="htv2-wbtn" data-d="' + d + '" aria-pressed="' + (d === D) + '"><b>' + (d === 0 ? 'Start now' : 'Wait ' + yrs(d)) + '</b><small>' + v.subs[i] + '</small></button>';
      }).join('') + '</div><p class="htv2-note" id="htv2-wait-line" role="status">' + esc(v.line) + '</p></details>';
  }
  // a press rewrites the buttons in place, never the grid's HTML, so keyboard focus stays on the pressed button
  function renderWait() {
    var v = waitView(), D = delay();
    rootEl.querySelectorAll('.htv2-wbtn').forEach(function (b) { var d = +b.dataset.d; b.setAttribute('aria-pressed', String(d === D)); b.querySelector('small').textContent = v.subs[WAITS.indexOf(d)]; });
    $('#htv2-wait-sum').textContent = v.sum; $('#htv2-wait-line').textContent = v.line;
  }
  function panelHtml(F) {
    var ctl = '<p class="htv2-hint" id="htv2-facts-line">' + esc(factsLine(F)) + '</p><p class="htv2-hint">Slide left for a slower pace of ageing, or tap a path. Everything follows.</p>'
      + '<div class="htv2-sl"><label for="htv2-rate">New pace</label><output id="htv2-rate-out" for="htv2-rate">' + (+S.you.rate).toFixed(2) + '×</output>'
      + '<div class="htv2-pace" style="--f:' + nowAt() + '"><i class="htv2-now-line" aria-hidden="true"></i><input id="htv2-rate" type="range" min="0.6" max="1.6" step="0.01" value="' + (+S.you.rate) + '">'
      + '<div class="htv2-ends" aria-hidden="true"><span>Slower</span><span>Faster</span></div><div class="htv2-now-row" aria-hidden="true"><span class="htv2-now-tag">My current pace</span></div></div></div>'
      + '<div class="htv2-presets" role="group" aria-label="Paths">' + presetsHtml() + '</div>'
      + '<div class="htv2-result" id="htv2-result">' + resultHtml(F) + '</div><p class="htv2-note" id="htv2-rate-note">' + esc(rateNote()) + '</p>'
      + (MODEL3 ? waitHtml() : '')
      + (SCIENCE ? '<details class="htv2-acc htv2-sci"' + (S.fs ? ' open' : '') + '><summary>' + (SCI2 ? 'Future longevity science' : 'Future science') + ' <span id="htv2-fs-word">' + fsLabel(S.fs) + '</span></summary>'
        + '<div class="htv2-sl"><label for="htv2-fs">How much could it help?</label><output id="htv2-fs-out" for="htv2-fs">' + fsLabel(S.fs) + '</output><input id="htv2-fs" type="range" min="0" max="100" step="1" value="' + S.fs + '"></div>'
        + '<p class="htv2-note" id="htv2-fs-note">' + esc(fsNote()) + '</p>'
        + (SCI2 ? '<p class="htv2-note" id="htv2-fs-spec"' + (S.fs ? '' : ' hidden') + '>' + SCI_NOTE + '</p>' : '<p class="htv2-spec">Speculative, not hocus-pocus</p>'
          + '<p>Regenerative medicine, cellular reprogramming, better diagnostics. We reliably underestimate exponential change, so the "Future science" slider lets you stretch the picture from cautious to wild.</p>'
          + '<p>Whatever arrives will work best on a body that is already well kept. A solid foundation improves life now, improves it later, and raises the odds that the next tools work on you.</p>')
        + '<p>The aim is not more years. It is more good years and fewer in the suffering phase. Length tends to follow as a side effect.</p><p class="htv2-note" id="htv2-fs-detail">' + esc(fsDetail()) + '</p></details>' : '');
    return '<aside class="htv2-side" aria-labelledby="htv2-side-h"><div class="htv2-card"><h2 id="htv2-side-h">' + icon('sliders') + 'Change your numbers</h2>' + filmHtml('panel')
      + (S.mode === 'full' ? ctl : veil(ctl)) + '</div></aside>';
  }
  // Today's note, word for word (renderStatic, JS:522), with the model's sources sentence (discSources).
  var DISC_SOURCES_1 = 'Stage boundaries use UK life and healthy-life expectancy (Office for National Statistics, 2021–23); the';
  var DISC = 'Estimates, not predictions. Stage boundaries use UK life and healthy-life expectancy (Office for National Statistics, 2021–23); the health-conditions curve uses published UK multimorbidity data (Barnett et al., 2012); time-together figures use US time-use survey averages because no UK equivalent exists; the shift response, decline compression and future-science slider are assumptions, not measurements. Your own biological age and pace come from your HealthDataLab report. Your report measures pace against people your own age; this page reads it as years of ageing per calendar year, so the two are close but not the same measure. Everyone else\'s are assumptions you can edit, unless they shared their own. Not medical advice. Its job is to make the years ahead visible so you act on them now.';
  // plan 37, model 3: drafted, Matthew to approve the words (plan 38 J2); as a paragraph or a method note. Plan 54: each of its
  // two sentences has a draft for its switch (paths_v2, science_v2), Matthew to approve
  var LATER3 = ['In this version, the years after the green stage keep the same length at any pace; a slower pace moves them out of dependent and bedridden into early limits.', 'Future science is counted like a slower pace.'];
  var LATER3_V2 = ['A slower pace shortens the years after the green stage: yellow and orange shrink in step with your pace, red and grey shrink faster. A faster pace stretches them.', 'Future science slows ageing in every stage, so each stage lasts longer.'];
  var later3 = function () { return (PATHS ? LATER3_V2 : LATER3)[0] + ' ' + (SCI2 ? LATER3_V2 : LATER3)[1]; };
  // plan 47, the guard on: drafted, Matthew to approve the words; a method note, or a paragraph after LATER3's
  var CAP_NOTE = 'No path on this page runs past age 100, or 110 with future science at its boldest.';
  // Plan 39: the method notes, drafts for Matthew. Every figure is read from the model's knobs, so a changed knob changes the note.
  function notesHtml() {
    var pc = function (v) { return Math.round(v * 100) + '%'; }, c = K.STAGE_TIME.close, d = K.STAGE_TIME.distant;
    var li = [
      'Your stages start from your biological age today. How many years you have left comes from the UK national life tables, and how many of them are healthy from England\'s healthy life expectancy, for your age and sex; the years needing help at the end follow a care study from England.',
      'Today\'s path and the new path start from the same biological age, today.' + (SCIENCE ? '' : ' Future science is not counted.'),
      'A new pace also wins back biological age: about ' + K.recovK + ' years for each 0.1 slower, about two thirds of it in the first ' + K.recovT + ' years.',
      'Loved ones set to "Same as you" follow your pace, including a new path you pick; anyone who shared their own pace keeps theirs. Hours together a week, by relationship: ' + REL.map(function (r) { return r + ' ' + K.DEFAULT_HRS[r]; }).join(', ') + ' (US time-use averages; no UK equivalent exists).',
      'Time together thins as either of you declines. With someone close you keep ' + pc(c[1]) + ' of it in yellow, ' + pc(c[2]) + ' in orange, ' + pc(c[3]) + ' in red and ' + pc(c[4]) + ' in grey; with someone more distant, ' + pc(d[1]) + ', ' + pc(d[2]) + ', ' + pc(d[3]) + ' and ' + pc(d[4]) + '.',
      MODEL3 ? later3() : 'The years after green follow your pace: a slower pace starts them later and makes them a little shorter, a faster pace starts them sooner and stretches them. This is an assumption, not a measurement.'
    ];
    if (MODEL3) li.push('Waiting: you keep ageing at your current pace until you start. The older you are when you start, and the faster your pace today, the less of the new pace is still within reach. Green years that end while you wait do not come back with a later start.');
    if (CAPS) li.push(CAP_NOTE);
    var k = M.fsKnobs(), most = SCI2 ? Math.round(k.fsCap * 100) + '% slower ageing by ' + (k.fsStart + k.fsSpan) : Math.round(k.fsMax * 100) + '% slower ageing';
    if (SCIENCE) li.push('Future science counts only when you move its slider. It starts in ' + k.fsStart + ' and builds up to ' + most + ' at the "wild" end; a healthier pace earns a larger share of it, and it applies to loved ones\' lanes too. It is added to the new path only; today\'s path never counts it.');
    return '<h3 class="htv2-notes-h">Method notes</h3><ul class="htv2-notes">' + li.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>';
  }
  function discHtml() {
    var notes = CFG.notes && MODEL2; // model 1's boundaries are not the national tables: no notes there
    return '<details class="htv2-disc"><summary>How this is calculated, and what it cannot tell you</summary>'
      + '<p><b>These are estimates, not predictions.</b> Nobody can know your future, and every person is different. This dashboard is educational: it shows possible futures so you can think about your own.</p>'
      + '<p>It was built from published statistics and research on longevity and the factors that shape healthspan and lifespan.</p>'
      + '<p><b>It is not medical advice.</b> If you have a health concern, speak to a qualified health professional. If you are already under the care of one, talk to them before changing your health habits or lifestyle, and never change or stop a medication without their advice.</p>'
      + (notes ? notesHtml() : MODEL3 ? '<p>' + esc(later3()) + '</p>' + (CAPS ? '<p>' + esc(CAP_NOTE) + '</p>' : '') : '')
      + '<p class="htv2-src">' + esc(DISC.replace(DISC_SOURCES_1, M.discSources())) + '</p></details>';
  }
  /* ---------- plan 39: "You can do this", the design's closing section; Matthew's words, the prices and address from the server ---------- */
  function closeHtml() {
    var c = CFG.close;
    if (!c || !/^https:\/\//i.test(c.url || '') || !c.price) return ''; // the server checks too; the view never links elsewhere
    return '<section id="htv2-close" class="htv2-sec htv2-band-close" aria-labelledby="htv2-close-h"><h2 id="htv2-close-h">You can do this. And you don\'t have to do it alone.</h2>'
      + '<p>Shifting your path is hard work, and it is work you can do. If you have tried before and it didn\'t last, that often says more about the plan than about you.</p>'
      + '<p>The people who are best at hard things rarely do them alone. Top athletes and business leaders work with coaches and experts, because it raises their odds.</p>'
      + '<p>That is what we are here for: helping people who are keen to change, and looking at you as a whole person. Your body, your routines and your reasons.</p>'
      + '<div class="htv2-offer"><p class="htv2-offer-eye">Want the best odds of making it stick?</p><h3>The Comprehensive Longevity Report</h3>'
      + '<ul><li>Two consultations with a longevity expert, Matthew D\'haemer</li><li>A more in-depth report on what is ageing you fastest</li><li>A 6-week flight plan that adapts to you</li></ul>'
      + '<p class="htv2-offer-price"><b>' + esc(c.price) + '</b> ' + esc(c.note || 'your investment') + (c.was ? ' <span>(normally <s>' + esc(c.was) + '</s>)</span>' : '') + '</p>'
      + '<a class="ht-btn htv2-offer-btn" href="' + esc(c.url) + '" target="_blank" rel="noopener noreferrer">Book my Comprehensive Report<span class="htv2-sr"> (opens in a new tab)</span></a></div></section>';
  }
  function titleHtml(t) { var w = String(t || 'Healthspan Timeline').split(' '), last = w.pop(); return (w.length ? esc(w.join(' ')) + ' ' : '') + '<em>' + esc(last) + '</em>'; }
  function pageHtml(cfg) {
    cfg = cfg || CFG;
    var F = figures(), full = S.mode === 'full', I = root.HDLV2HealthspanTimelineInvest;
    return '<header class="ht-top"><div id="htv2-brand"></div><h1 id="ht-title">' + titleHtml(cfg.title) + '</h1>'
      // the subtitle is HDLV2_Healthspan_Timeline::SUBTITLE, as today's shellHtml prints it
      + '<p class="ht-sub">In relation to the people you love. Take stock of where you are, see where today\'s path leads, then change the path and watch what moves.</p></header>'
      + heroHtml()
      + '<section id="htv2-current" class="htv2-sec" aria-labelledby="htv2-current-h"><div class="htv2-head-row"><h2 id="htv2-current-h">' + icon('pin') + 'Probable path</h2>' + filmHtml('probable') + '</div><p class="htv2-lead">The path your current data seems to be pointing to</p>'
      + (full ? '<p class="htv2-who"><b>' + esc(S.you.name) + '</b> · ' + (S.you.sex === 'M' ? 'Male' : 'Female') + '</p>' : fixedYou ? youTextHtml() : youFieldsHtml())
      + '<div id="htv2-current-body">' + currentBody(F) + '</div></section>'
      + '<div class="htv2-grid">' + panelHtml(F) + '<div class="htv2-main">'
      + (root.HDLTrajectoryChart ? trajHtml(F) : '') // only with the chart engine on the page: no empty section
      + '<section id="htv2-shift" class="htv2-sec htv2-band-shift" aria-labelledby="htv2-shift-h"><div class="htv2-head-row"><h2 id="htv2-shift-h">' + icon('rise') + 'Potential</h2>' + filmHtml('potential') + '</div>'
      + '<p class="htv2-lead">No guarantees, but it might be possible to make a real impact on your future quality of life and change these probabilities. The body adapts to the demands we put on it (hormesis). If you ask more than you currently ask of your body, you start building excess capacity, redundancy and reserve capabilities. This is what makes the difference between decrepit at 70 or vigorous well into your 90s and beyond.</p>'
      + '<p class="htv2-lead">What is left, stage by stage, on the new path. Today\'s path keeps its width, so the difference is visible.</p>'
      + (full ? '<div id="htv2-shift-body">' + shiftBody(F) + '</div>' : '<div class="htv2-lockwrap">' + veil('<div id="htv2-shift-body">' + shiftBody(F) + '</div>') + popHtml() + '</div>') + '</section>'
      + '<section id="htv2-loved" class="htv2-sec htv2-band-loved" aria-labelledby="htv2-loved-h"><div class="htv2-head-row"><h2 id="htv2-loved-h">' + icon('heart') + 'Time with loved ones</h2>' + filmHtml('loved')
      + (full ? '<button type="button" class="ht-btn htv2-edit" id="htv2-edit" aria-expanded="false" aria-controls="htv2-editor">Edit people</button>' : '') + '</div>'
      + (full ? '<div class="htv2-editor" id="htv2-editor" hidden>' + editorHtml() + '</div>' : '')
      + '<p class="htv2-lead">Full weeks of real time together, from today. Green, yellow and orange all count; in orange the hours are fewer and more of them are care. Closer relationships hold up; more distant ones thin out as you decline. Every relationship is different. The thin bar under each lane is today\'s path. Each dot is one full week.</p>'
      + (MODEL3 ? '<p class="htv2-note">A week here means 112 hours together: seven days of 16 waking hours.</p>' : '')
      + '<div id="htv2-lanes">' + lanesHtml() + '</div></section>'
      + (I ? I.html().replace(I.FILM_SLOT, function () { return filmHtml('invest'); }) : '') // plan 37: loaded only with hdlv2_ff_ht_invest on
      + closeHtml()
      + '<section id="htv2-disc" class="htv2-sec htv2-band-off">' + discHtml() + '</section>'
      + '</div></div>'
      + (Object.keys(FILMS).some(filmOf) ? FILM_DLG : '')
      + '<p class="htv2-foot">' + (cfg.partner_line ? esc(cfg.partner_line) + ' · ' : '') + '<a href="https://healthdatalab.com/terms">Terms</a> · <a href="https://healthdatalab.com/privacy">Privacy</a></p>';
  }

  /* ---------- storage (today's shape and rules, JS:732-752) ---------- */
  function restoreInto(s) {
    if (!s || typeof s !== 'object') return;
    if (s.zoom >= 0 && s.zoom <= 100) S.zoom = +s.zoom;
    if (s.tab === 'you' || s.tab === 'people') S.tab = s.tab;
    if (S.mode === 'full') {
      if (Array.isArray(s.people)) S.people = s.people.map(M.cleanPerson).filter(Boolean).slice(0, 30);
      // plan 46: the kept pace is not put back, the page opens on the reader's own (keepOf still writes it: the old look reads it)
      if (SCIENCE && s.fs >= 0 && s.fs <= 100) S.fs = +s.fs;
      if (s.group === true) S.group = true;
    } else if (!fixedYou && s.you && typeof s.you === 'object') {
      var y = M.cleanPerson({ born: s.you.born, rate: s.you.rate0, name: s.you.name, sex: s.you.sex });
      if (y) { S.you.name = y.name; S.you.born = y.born; S.you.sex = y.sex; S.you.rate0 = S.you.rate = y.rate; S.you.bio = derivedBio(); S.people = M.defaultPeople(S.you); highlightPace = false; }
    }
  }
  function keepOf() {
    var keep = { zoom: S.zoom, tab: S.tab };
    if (S.mode === 'full') { keep.people = S.people; keep.rate = S.you.rate; keep.fs = S.fs; keep.group = !!S.group; }
    else if (!fixedYou) keep.you = { name: S.you.name, born: S.you.born, sex: S.you.sex, rate0: S.you.rate0 };
    return keep;
  }
  function save() { try { root.localStorage.setItem(STORE, JSON.stringify(keepOf())); } catch (e) { /* private mode: the page still works, nothing kept */ } }

  /* ---------- the model's state, the server's data ---------- */
  function use(state, cfg, o) {
    o = o || {}; S = state; CFG = cfg || {};
    MODEL2 = CFG.model >= 2; MODEL3 = CFG.model === 3; SCIENCE = !!CFG.show_science; TWO = CFG.traj_two_lines === true; CAPS = MODEL3 && CFG.caps === true;
    PATHS = MODEL3 && CFG.bars_v2 === true && CFG.paths_v2 === true; SCI2 = MODEL3 && CFG.science_v2 === true; // plan 54, as the model reads them
    fixedYou = o.fixedYou != null ? !!o.fixedYou : !!(CFG.you && CFG.you.rate0);
    LINKS = o.links || null; FAMILY = !!o.family;
  }

  /* ---------- redraw: the figures only; the controls and the editor keep their focus ---------- */
  function renderLive() {
    var F = figures(), more = $('#htv2-shift-body .htv2-more'), open = !!(more && more.open);
    $('#htv2-current-body').innerHTML = currentBody(F);
    $('#htv2-shift-body').innerHTML = shiftBody(F);
    if (open) $('#htv2-shift-body .htv2-more').open = true; // the stage table stays open while the pace moves
    $('#htv2-lanes').innerHTML = lanesHtml();
    $('#htv2-result').innerHTML = resultHtml(F);
    $('#htv2-facts-line').textContent = factsLine(F);
    $('#htv2-rate-note').textContent = rateNote();
    rootEl.querySelectorAll('.htv2-preset').forEach(function (b) { b.setAttribute('aria-pressed', String(Math.abs(+b.dataset.r - S.you.rate) < 0.005)); });
    if ($('#htv2-fs')) { $('#htv2-fs-note').textContent = fsNote(); $('#htv2-fs-detail').textContent = fsDetail(); if ($('#htv2-fs-spec')) $('#htv2-fs-spec').hidden = !S.fs; }
    if (MODEL3) renderWait();
    renderTraj(F);
  }
  function setRate(v) { S.you.rate = v; var el = $('#htv2-rate'); el.value = v; M.paintRange(el); $('#htv2-rate-out').value = v.toFixed(2) + '×'; save(); renderLive(); }
  function renderEditor() {
    var box = $('#htv2-editor'); if (!box) return;
    box.innerHTML = editorHtml();
    box.querySelectorAll('#htv2-people .ht-row').forEach(function (row) {
      var p = S.people[+row.dataset.i], c = row.children;
      c[0].value = p.name; c[2].value = p.born;
    });
  }
  function rowOf(el) { var row = el.closest('#htv2-people .ht-row'); return row ? { row: row, p: S.people[+row.dataset.i], field: Array.prototype.indexOf.call(row.children, el.closest('.ht-row > *')) } : null; }
  function onEditorChange(e) {
    var at = rowOf(e.target); if (!at || !at.p) return;
    if (!applyEdit(at.p, at.field, e.target.value)) { if (at.field === 0) e.target.value = at.p.name; if (at.field === 2) e.target.value = at.p.born; return; }
    if (at.field === 3) { // model 2: a line says what a lane with no sex uses (lovedRowHtml)
      var note = at.row.querySelector('.ht-sex-note'); if (note) note.remove();
      if (at.p.sex === '') at.row.children[4].insertAdjacentHTML('afterend', '<p class="ht-note ht-sex-note">sex not set: an average of men and women is used</p>');
    }
    if (at.field === 0) { // a new name reaches the row's own buttons; the fields are left alone so focus stays put
      at.row.querySelector('.ht-x').setAttribute('aria-label', 'Remove ' + at.p.name);
      var inv = at.row.querySelector('.htv2-invite'); if (inv) inv.innerHTML = M.inviteLineHtml(at.p.name, S.pack, '');
    }
    save(); renderLive();
  }
  function onEditorClick(e) {
    var x = e.target.closest('#htv2-people .ht-x');
    if (x) {
      var i = +x.closest('.ht-row').dataset.i;
      S.people.splice(i, 1); save(); renderEditor(); renderLive();
      var next = $('#htv2-people .ht-row[data-i="' + Math.min(i, S.people.length - 1) + '"] input') || $('#htv2-a-name'); next.focus();
      return;
    }
    var inv = e.target.closest('.htv2-invite button');
    if (inv) { invite(S.people[+inv.closest('.ht-row').dataset.i], inv); return; }
    onLinkAction(e);
  }

  /* ---------- linked people: today's flow (JS:668-718) against the same /timeline/links ---------- */
  function linksApi(method, sub, body) {
    var o = { method: method, credentials: 'same-origin', headers: { 'Accept': 'application/json', 'X-HDLV2-Token': OWNER, 'X-WP-Nonce': LINKS.nonce } };
    if (body) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(body); }
    return fetch(LINKS.url + sub, o).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, body: j || {} }; }); });
  }
  var offline = function () { S.linkMsg = 'We could not reach the server. Please try again.'; renderEditor(); };
  function loadLinks() {
    linksApi('GET', '').then(function (res) {
      if (res.status === 200 && Array.isArray(res.body.links)) { S.links = M.listedLinks(res.body.links); S.pack = res.body.pack || null; S.linkMsg = ''; } else { S.linkMsg = res.body.message || 'Your links could not be loaded.'; }
      renderEditor(); renderLive();
    }, offline);
  }
  function invite(p, btn) {
    btn.disabled = true; btn.textContent = 'Making the link…'; S.inviteErr = null;
    var fail = function (msg) { S.inviteErr = { p: p, msg: msg }; renderEditor(); };
    linksApi('POST', '', { label: p.name, relationship: p.rel, born_guess: p.born, sex_guess: p.sex }).then(function (res) {
      if (res.status === 201 && res.body.link) {
        S.people = S.people.filter(function (q) { return q !== p; }); save();
        res.body.link.url = res.body.url; // so its row can show it again
        S.links.push(res.body.link); S.inviteBox = { id: res.body.id, url: res.body.url }; S.linkMsg = '';
        renderEditor(); renderLive(); M.revealBox($('#htv2-linked .ht-invite'));
      } else fail(res.body.message || 'The link could not be made. Please try again.');
    }, function () { fail('We could not reach the server. Please try again.'); });
  }
  function onLinkAction(e) {
    var b = e.target.closest('#htv2-linked [data-act]'); if (!b) return;
    var act = b.dataset.act, l = (S.links || []).filter(function (x) { return String(x.id) === b.dataset.id; })[0];
    if (act === 'copy') M.copyLink($('#ht-invite-msg'), b, $('#htv2-linked .ht-copy-msg'));
    else if (l && act === 'show') { S.inviteBox = { id: l.id, url: l.url }; renderEditor(); M.revealBox($('#htv2-linked .ht-invite')); }
    else if (act === 'share') navigator.share({ title: 'See our healthspans side by side', text: $('#ht-invite-msg').value }).catch(function () { /* closed the share sheet */ });
    else if (l && (act === 'remove' || act === 'remove-no')) { l.confirming = act === 'remove'; renderEditor(); var k = $('#htv2-linked [data-act="' + (act === 'remove' ? 'remove-no' : 'remove') + '"][data-id="' + l.id + '"]'); if (k) k.focus(); }
    else if (l && act === 'remove-yes') {
      b.disabled = true;
      linksApi('DELETE', '/' + l.id).then(function (res) {
        var i = S.links.indexOf(l), gone = res.status === 200;
        if (gone) { S.links = S.links.filter(function (x) { return x !== l; }); if (S.inviteBox && S.inviteBox.id === l.id) S.inviteBox = null; S.linkMsg = ''; }
        else { S.linkMsg = res.body.message || 'The link could not be ended. Please try again.'; }
        l.confirming = false; renderEditor(); renderLive();
        var xs = rootEl.querySelectorAll('#htv2-linked .ht-x'); // focus as a guessed row's ×: the row now in its place, else the add row
        (gone ? xs[Math.min(i, xs.length - 1)] || $('#htv2-a-name') : $('#htv2-linked .ht-x[data-id="' + l.id + '"]')).focus();
      }, offline);
    }
  }

  /* ---------- boot ---------- */
  function boot() {
    rootEl = document.getElementById('hdlv2-ht-root-v2');
    if (!rootEl) return;
    var cfg = root.HDLV2_HT || {}, hasYou = !!(cfg.you && cfg.you.rate0);
    if (!hasYou && cfg.mode !== 'full') { var fr = M.readFragment(root.location.hash); if (fr) { cfg = Object.assign({}, cfg, { you: fr }); hasYou = true; } }
    var state = M.reset(cfg), links = null, family = false;
    if (state.mode === 'full' && cfg.links && /^https:\/\//.test(cfg.links.url || '')) {
      try { OWNER = new URLSearchParams(root.location.search).get('t') || ''; } catch (e) { OWNER = ''; }
      if (/^[a-f0-9]{64}$/.test(OWNER)) { links = cfg.links; family = !!cfg.links.family; }
    }
    use(state, cfg, { fixedYou: hasYou, links: links, family: family });
    if (!hasYou) S.you.bio = derivedBio();
    highlightPace = !hasYou;
    STORE = S.mode === 'full' && cfg.store ? String(cfg.store) : 'hs-state-preview';
    var saved; try { saved = JSON.parse(root.localStorage.getItem(STORE)); } catch (e) { saved = null; }
    restoreInto(saved);
    rootEl.innerHTML = pageHtml(cfg); // built whole first: if anything throws, the first paint (title + skeleton) stays
    if (root.HDLV2HealthspanTimelineInvest) root.HDLV2HealthspanTimelineInvest.bind($('#htv2-invest'));
    var dlg = $('#htv2-film-dlg');
    if (dlg) {
      rootEl.querySelectorAll('.htv2-film').forEach(function (b) { b.onclick = filmOpen; });
      dlg.onclose = filmClose;
      dlg.querySelector('.htv2-dlg-x').onclick = function () { dlg.close(); };
      dlg.onclick = function (e) { if (e.target === dlg) dlg.close(); }; // the dialog has no padding: a press that lands on it is on the backdrop
    }

    var brand = $('#htv2-brand'), pracId = cfg.mode !== 'full' && cfg.rest ? M.fragmentPrac(root.location.hash) : '';
    if ((cfg.prac && cfg.prac.name) || pracId) brand.className = 'ht-brand-wait'; // the row's height held before it lands: no layout shift
    if (cfg.prac) showBrand(brand, cfg.prac); else if (pracId) M.loadBrand(String(cfg.rest), pracId, brand, function (p) { showBrand(brand, p); });

    var rate = $('#htv2-rate');
    M.paintRange(rate); // today's track fill (--p), the theme strips the native look
    rate.oninput = function () { M.paintRange(rate); S.you.rate = +rate.value; $('#htv2-rate-out').value = S.you.rate.toFixed(2) + '×'; renderLive(); };
    // plan 46: let go by mouse, finger or pen within two steps of the reader's own pace, the thumb settles on the line
    // ("it will just automatically jump"). Not by the keyboard or a screen reader: their one-step moves could never leave it.
    var byPointer = false;
    rate.onpointerdown = function () { byPointer = true; };
    rate.onkeydown = rate.onpointercancel = function () { byPointer = false; }; // pointercancel: a touch that became a page scroll
    rate.onchange = function () {
      var r0 = +S.you.rate0, near = byPointer && S.you.rate !== r0 && Math.abs(S.you.rate - r0) < 0.025; // two 0.01 steps, with room for float noise
      byPointer = false;
      if (near) setRate(r0); else save();
    };
    $('.htv2-presets').onclick = function (e) { var b = e.target.closest('.htv2-preset'); if (b) setRate(+b.dataset.r); };
    if (MODEL3) $('#htv2-wgrid').onclick = function (e) { var b = e.target.closest('.htv2-wbtn'); if (b) { S.delay = +b.dataset.d; renderLive(); } };
    var fsEl = $('#htv2-fs');
    if (fsEl) {
      M.paintRange(fsEl);
      fsEl.oninput = function () { M.paintRange(fsEl); S.fs = +fsEl.value; $('#htv2-fs-out').value = $('#htv2-fs-word').textContent = fsLabel(S.fs); renderLive(); };
      fsEl.onchange = save;
    }
    if (S.mode === 'full') {
      var edit = $('#htv2-edit'), box = $('#htv2-editor');
      edit.onclick = function () { var open = box.hidden; box.hidden = !open; edit.setAttribute('aria-expanded', String(open)); edit.textContent = open ? 'Done' : 'Edit people'; };
      renderEditor();
      box.addEventListener('change', onEditorChange);
      box.addEventListener('click', onEditorClick);
      box.addEventListener('submit', function (e) {
        e.preventDefault(); var name = $('#htv2-a-name').value.trim().slice(0, 40), born = parseInt($('#htv2-a-born').value, 10); if (!name || !(born > 1850 && born < 2200)) return;
        var rate = $('#htv2-a-rate').value, asks = rate === 'invite' && M.canInvite(LINKS) && !!S.links; // plan 53 (row 23): added, then invited
        var p = M.cleanPerson({ id: 'p' + Date.now(), name: name, rel: $('#htv2-a-rel').value, born: born, sex: $('#htv2-a-sex').value, rate: rate === 'invite' ? 'same' : rate });
        if (p) { S.people.push(p); save(); renderEditor(); renderLive(); if (asks) invite(p, $('#htv2-add .ht-btn')); else $('#htv2-a-name').focus(); }
      });
      box.addEventListener('input', function (e) { if (e.target.id === 'ht-invite-msg' && S.inviteBox) S.inviteBox.msg = e.target.value; }); // the client's own words survive a redraw
      if (LINKS) loadLinks();
    } else if (!fixedYou) {
      var Y = S.you;
      $('#htv2-y-name').value = Y.name; $('#htv2-y-born').value = Y.born; $('#htv2-y-sex').value = Y.sex; $('#htv2-y-rate0').value = (+Y.rate0).toFixed(2);
      $('#htv2-y-name').onchange = function (e) { S.you.name = e.target.value.trim().slice(0, 40) || 'You'; save(); renderLive(); };
      $('#htv2-y-born').onchange = function (e) { var v = parseInt(e.target.value, 10); if (v >= 1920 && v <= NOW_Y - 18) { S.you.born = v; S.you.bio = derivedBio(); save(); renderLive(); } };
      $('#htv2-y-sex').onchange = function (e) { S.you.sex = e.target.value === 'M' ? 'M' : 'F'; save(); renderLive(); };
      $('#htv2-y-rate0').onchange = function (e) {
        var v = +e.target.value; if (!(v >= 0.6 && v <= 1.6)) return;
        S.you.rate0 = v; S.you.rate = v; S.you.bio = derivedBio(); highlightPace = false; e.target.parentNode.classList.remove('htv2-hl');
        rate.value = v; M.paintRange(rate); $('#htv2-rate-out').value = v.toFixed(2) + '×'; $('.htv2-pace').style.setProperty('--f', nowAt()); save(); renderLive();
      };
      if (highlightPace) $('#htv2-y-rate0').focus({ preventScroll: true });
    }
    renderTraj(figures()); // last, so the controls work even if the chart cannot draw
  }

  root.HDLV2HealthspanTimelineV2 = {
    STAGES: STAGES, use: use, pageHtml: pageHtml, figures: figures, barScale: barScale, laneStages: laneStages, laneHtml: laneHtml,
    editorHtml: editorHtml, applyEdit: applyEdit, restoreInto: restoreInto, keepOf: keepOf, derivedBio: function () { return derivedBio(); },
    dividend: dividend, fsLabel: fsLabel, rateNote: rateNote, placeLabel: placeLabel, showBrand: showBrand
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})(window);
