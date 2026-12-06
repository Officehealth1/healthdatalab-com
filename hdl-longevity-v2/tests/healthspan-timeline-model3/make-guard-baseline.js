#!/usr/bin/env node
/**
 * Plan 47, Y3 — run once: build 46's answers from the bb9c792 model file (the last one before the guard), over the
 * planner's grid (guard-grid.js), models 1, 2 and 3 with bars_v2 on, stored as one sha-256 per function and age in
 * fixtures/guard-off-868d284e.json. Reads the file from git, refuses unless its md5 is 868d284edb22065ab8ccc96d0711d859.
 *
 * Run from the plugin folder:  node tests/healthspan-timeline-model3/make-guard-baseline.js
 */
'use strict';

const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { load } = require('./grid');
const { GRID47, digests47 } = require('./guard-grid');

const MD5 = '868d284edb22065ab8ccc96d0711d859';
const src = execFileSync('git', ['show', 'bb9c792:hdl-longevity-v2/assets/js/hdlv2-healthspan-timeline.js'], { cwd: __dirname, encoding: 'utf8', maxBuffer: 8 << 20 });
const got = crypto.createHash('md5').update(src).digest('hex');
if (got !== MD5) { console.error('refused: the bb9c792 model file has md5 ' + got + ', not ' + MD5); process.exit(1); }

const M = load(src).HDLV2HealthspanTimeline;
if (M.NOW_Y !== 2026) { console.error('refused: the fixed clock did not reach the model (NOW_Y ' + M.NOW_Y + ')'); process.exit(1); }

const models = {};
[1, 2, 3].forEach((model) => { models[model] = digests47(M, { model, bars_v2: true }); });
const out = { source: 'bb9c792:hdl-longevity-v2/assets/js/hdlv2-healthspan-timeline.js', md5: MD5, now: '2026-12-04 12:00 local', grid: GRID47, models };
const file = path.join(__dirname, 'fixtures', 'guard-off-' + MD5.slice(0, 8) + '.json');
fs.writeFileSync(file, JSON.stringify(out, null, 2) + '\n');
console.log('wrote ' + path.relative(process.cwd(), file) + ' — ' + [1, 2, 3].map((m) => 'model ' + m + ': ' + Object.keys(models[m].counts).map((k) => k + ' ' + models[m].counts[k]).join(', ')).join('; '));
