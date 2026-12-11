#!/usr/bin/env node
/**
 * Plan 37, T2 b — run once: model 2's answers from the dd9f689 model file, the last one before model 3,
 * over T2's grid (grid.js), stored as one sha-256 per function and age in fixtures/model2-79828cf2.json.
 * Reads the file from git, refuses unless its md5 is 79828cf2d87f35ed4f9b9740414a0139.
 *
 * Run from the plugin folder:  node tests/healthspan-timeline-model3/make-model2-baseline.js
 */
'use strict';

const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { GRID, WEEKS_SLICE, load, model2Digests } = require('./grid');

const MD5 = '79828cf2d87f35ed4f9b9740414a0139';
const src = execFileSync('git', ['show', 'dd9f689:hdl-longevity-v2/assets/js/hdlv2-healthspan-timeline.js'], { cwd: __dirname, encoding: 'utf8', maxBuffer: 8 << 20 });
const got = crypto.createHash('md5').update(src).digest('hex');
if (got !== MD5) { console.error('refused: the dd9f689 model file has md5 ' + got + ', not ' + MD5); process.exit(1); }

const M = load(src).HDLV2HealthspanTimeline;
if (M.NOW_Y !== 2026) { console.error('refused: the fixed clock did not reach the model (NOW_Y ' + M.NOW_Y + ')'); process.exit(1); }
// dd9f689 does not export stageAtRate: its own formula (hdlv2-healthspan-timeline.js:164)
const stageAt = (p, t, r, r0, fs) => (t < p.born ? 0 : M.stageOfBio(p, M.bioAtRate(p, t, r, r0, fs), r));
const { digests, counts } = model2Digests(M, stageAt);

const out = { source: 'dd9f689:hdl-longevity-v2/assets/js/hdlv2-healthspan-timeline.js', md5: MD5, now: '2026-12-04 12:00 local', grid: GRID, weeks_slice: WEEKS_SLICE, counts, digests };
const file = path.join(__dirname, 'fixtures', 'model2-' + MD5.slice(0, 8) + '.json');
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, JSON.stringify(out, null, 2) + '\n');
console.log('wrote ' + path.relative(process.cwd(), file) + ' — ' + Object.keys(counts).map((k) => k + ' ' + counts[k]).join(', '));
