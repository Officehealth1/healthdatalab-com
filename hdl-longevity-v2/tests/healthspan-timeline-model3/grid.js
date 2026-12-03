'use strict';
/**
 * Plan 37 — shared by make-model2-baseline.js and test-model3.js: the made-up grid of T2, a vm loader
 * with a fixed clock, and the model 2 digests that pin model 2 to the dd9f689 file.
 */
const vm = require('vm');
const crypto = require('crypto');

// T2's grid. Biological age: '' = as given (age), else age − 6 / age + 6, never below 0.
const GRID = {
  ages: [0, 35, 50, 58, 70, 85, 95, 100],
  sexes: ['F', 'M', ''],
  bioShift: [null, -6, 6],
  own: [0.60, 0.85, 1.00, 1.10, 1.30, 1.60],
  chosen: [0.60, 0.70, 0.85, 1.00, 1.25, 1.60],
  science: [0, 50, 100],
  waits: [0, 1, 5, 10]
};
// weeksTogether over the whole grid takes about 100 s: this slice keeps every age and sex.
const WEEKS_SLICE = { bioShift: [null], own: [1.00, 1.10, 1.30], chosen: [0.70, 0.85, 1.25], science: [0, 100] };

/** Run a model source (and optional view source) in one vm whose clock reads 4 Dec 2026, 12:00 local. */
function load(src, viewSrc, extra) {
  const Real = Date;
  class FixedDate extends Real {
    constructor(...a) { if (a.length) super(...a); else super(2026, 11, 4, 12); }
    static now() { return new Real(2026, 11, 4, 12).getTime(); }
  }
  const ctx = Object.assign({
    document: { getElementById: () => null, querySelector: () => null, readyState: 'complete', addEventListener() {} },
    console, location: { hash: '', search: '' }, Date: FixedDate
  }, extra || {});
  ctx.window = ctx;
  vm.runInNewContext(src, ctx);
  if (viewSrc) vm.runInNewContext(viewSrc, ctx);
  return ctx;
}

/** Set up one grid person on the model; returns the model's state. */
function setPerson(M, model, age, sex, shift, own, chosen, sci) {
  const bio = shift == null ? '' : Math.max(0, age + shift);
  const S = M.reset({ mode: 'full', model, you: { name: 'Kim', born: M.NOW_Y - age, sex: sex || 'F', bio, rate0: own } });
  if (sex === '') S.you.sex = '';
  S.you.rate = chosen;
  S.fs = sci;
  return S;
}

function each(spec, fn) {
  for (const age of GRID.ages) for (const sex of GRID.sexes) for (const shift of spec.bioShift) for (const own of spec.own)
    for (const chosen of spec.chosen) for (const sci of spec.science) fn(age, sex, shift, own, chosen, sci);
}

const sha = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');

/**
 * Model 2's answers over the grid, one sha-256 per function and age. stageAt(p, t, r, r0, fs) is the
 * caller's: the dd9f689 file does not export stageAtRate, so the generator passes today's formula.
 */
function model2Digests(M, stageAt) {
  const NOW_F = M.NOW_F, NOW_Y = M.NOW_Y;
  const T_BIO = [-5, 0, 1, 5, 10, 30, 60], B_CAP = [20, 45, 60, 70, 78, 85, 95, 100];
  const fns = ['yearsByStage', 'bioAtRate', 'boundsFor', 'stageAtRate', 'capability', 'weeksTogether'];
  const out = {}, counts = {};
  fns.forEach((f) => { out[f] = {}; counts[f] = 0; GRID.ages.forEach((a) => { out[f][a] = []; }); });
  each({ bioShift: GRID.bioShift, own: GRID.own, chosen: GRID.chosen, science: GRID.science }, (age, sex, shift, own, chosen, sci) => {
    const S = setPerson(M, 2, age, sex, shift, own, chosen, sci), Y = S.you, fs = sci / 100;
    const push = (f, v) => { out[f][age].push(v); counts[f]++; };
    push('yearsByStage', M.yearsByStage(Y, chosen, own, fs));
    push('bioAtRate', T_BIO.map((d) => M.bioAtRate(Y, NOW_F + d, chosen, own, fs)));
    push('boundsFor', M.boundsFor(Y, chosen));
    const st = [];
    for (let k = 0; k <= 100; k++) st.push(stageAt(Y, NOW_Y - 1.5 + k, chosen, own, fs));
    push('stageAtRate', st);
    push('capability', B_CAP.map((b) => M.capability(Y, b, chosen)));
  });
  each(Object.assign({}, WEEKS_SLICE), (age, sex, shift, own, chosen, sci) => {
    const S = setPerson(M, 2, age, sex, shift, own, chosen, sci);
    out.weeksTogether[age].push([M.weeksTogether(S.people[0], 'new'), M.weeksTogether(S.people[0], 'ref')]);
    counts.weeksTogether++;
  });
  const digests = {};
  fns.forEach((f) => { digests[f] = {}; GRID.ages.forEach((a) => { digests[f][a] = sha(out[f][a]); }); });
  return { digests, counts };
}

module.exports = { GRID, WEEKS_SLICE, load, setPerson, each, model2Digests };
