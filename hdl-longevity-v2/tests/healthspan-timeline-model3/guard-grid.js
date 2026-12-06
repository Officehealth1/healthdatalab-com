'use strict';
/**
 * Plan 47 — shared by make-guard-baseline.js and test-guard.js: the planner's grid of 11,340 made-up cases (vault
 * evidence/2026-12-06_plan_47/planner-check/planner-caps-47.js: 15 ages x 2 sexes x 6 own paces x 21 chosen paces x
 * science 0 / 30 / 100), the people as the test page has them (a biological age, a spouse five years younger on "Same
 * as you"), and one sha-256 per function and age.
 */
const crypto = require('crypto');

const GRID47 = {
  ages: [25, 30, 35, 40, 45, 50, 52, 55, 60, 65, 70, 75, 80, 85, 90],
  sexes: ['F', 'M'],
  own: [0.70, 0.85, 1.00, 1.05, 1.30, 1.60],
  science: [0, 30, 100],
  paces: Array.from({ length: 21 }, (_, i) => (60 + 5 * i) / 100)
};

/** One person on the model with the page's flags in cfg (model, bars_v2, caps); returns the model's state. */
function person(M, cfg, age, sex, r0) {
  const S = M.reset(Object.assign({ mode: 'full', you: { name: 'Kim', born: M.NOW_Y - age, sex, bio: Math.round(age * r0 * 10) / 10, rate0: r0 } }, cfg));
  S.people = [{ id: 'a', name: 'Alex', rel: 'spouse', born: M.NOW_Y - (age - 5), sex: '', rate: 'same' }];
  return S;
}

function each47(fn) {
  for (const age of GRID47.ages) for (const sex of GRID47.sexes) for (const r0 of GRID47.own)
    for (const fsv of GRID47.science) for (const r of GRID47.paces) fn(age, sex, r0, fsv, r);
}

const sha = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');

/**
 * The answers the page reads, over the grid: yearsByStage (and with a 5-year wait on model 3), stageAtRate every
 * second year from last year for a century, weeksTogether for the spouse on the new path and today's.
 */
function digests47(M, cfg) {
  const fns = ['yearsByStage', 'yearsWait5', 'stageAtRate', 'weeksTogether'], out = {}, counts = {};
  fns.forEach((f) => { out[f] = {}; counts[f] = 0; GRID47.ages.forEach((a) => { out[f][a] = []; }); });
  const push = (f, age, v) => { out[f][age].push(v); counts[f]++; };
  each47((age, sex, r0, fsv, r) => {
    const S = person(M, cfg, age, sex, r0), Y = S.you, fs = fsv / 100;
    Y.rate = r; S.fs = fsv;
    push('yearsByStage', age, M.yearsByStage(Y, r, r0, fs, 0));
    if (cfg.model === 3) push('yearsWait5', age, M.yearsByStage(Y, r, r0, fs, 5));
    const st = [];
    for (let k = 0; k <= 100; k += 2) st.push(M.stageAtRate(Y, M.NOW_Y - 1.5 + k, r, r0, fs));
    push('stageAtRate', age, st);
    push('weeksTogether', age, [M.weeksTogether(S.people[0], 'new'), M.weeksTogether(S.people[0], 'ref')]);
  });
  const digests = {};
  fns.forEach((f) => { digests[f] = {}; GRID47.ages.forEach((a) => { digests[f][a] = sha(out[f][a]); }); });
  return { digests, counts };
}

module.exports = { GRID47, person, each47, digests47 };
