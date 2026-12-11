'use strict';
/**
 * Plan 54 (BUILD 54): shared by the test-call-1206b-*.js files. The REAL model, the REAL shared chart engine (never
 * edited) and the REAL traj file in one vm on the folder's fixed clock (tests/healthspan-timeline-model3/grid.js: 4 Dec
 * 2026, 12:00), and the plan's three made-up people. Configured as the test site and LIVE are: model 3, bars_v2 on,
 * caps off; the two new switches only where a test sets them.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const plugin = path.join(__dirname, '..', '..');
const read = rel => fs.readFileSync(path.join(plugin, rel), 'utf8');
const { load } = require(path.join(plugin, 'tests/healthspan-timeline-model3/grid.js'));

// A: woman born 1976, pace 1.05; B: man born 1948, pace 1.32; C: woman born 1996, pace 0.84. Biological age as the
// open page derives it (readFragment): pace x age, one decimal.
const PEOPLE = { A: { born: 1976, sex: 'F', rate0: 1.05 }, B: { born: 1948, sex: 'M', rate0: 1.32 }, C: { born: 1996, sex: 'F', rate0: 0.84 } };
const PACES = [0.60, 0.74, 0.90, 1.20, 1.32, 1.60];

function world() {
  const ctx = load(read('assets/js/hdlv2-healthspan-timeline.js'));
  vm.runInNewContext(read('assets/js/hdl-trajectory-chart-hero.js'), ctx);
  vm.runInNewContext(read('assets/js/hdlv2-healthspan-timeline-traj.js'), ctx);
  return { ctx, M: ctx.HDLV2HealthspanTimeline, T: ctx.HDLV2HealthspanTimelineTraj };
}

/** One person on the model; flags: { paths_v2, science_v2, caps } as the server would send them. */
function person(M, key, flags) {
  const p = PEOPLE[key], age = M.NOW_Y - p.born;
  const S = M.reset(Object.assign({ mode: 'full', model: 3, bars_v2: true, you: { name: key, born: p.born, sex: p.sex, rate0: p.rate0, bio: Math.round(p.rate0 * age * 10) / 10 } }, flags || {}));
  return { Y: S.you, S, age, r0: p.rate0 };
}

/** The paces of the T0 grid for one person: the six of the plan and today's, in order, no repeat. */
const pacesFor = r0 => PACES.concat(r0).filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b);
const sum = a => a.reduce((x, y) => x + y, 0);

module.exports = { world, person, pacesFor, sum, PEOPLE, read, plugin };
