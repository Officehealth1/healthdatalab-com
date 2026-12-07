#!/usr/bin/env node
/**
 * Plan 54, T0 (BUILD 54): the guard. With hdlv2_ff_ht_paths_v2 and hdlv2_ff_ht_science_v2 both off, every number and
 * line this plan can touch is the base's (a48a445): for people A, B and C (lib-1206b.js), paces 0.60, 0.74, 0.90,
 * today's, 1.20, 1.32 and 1.60, future science 0, 25 and 100, a wait of 0 and 5 years: the years by stage
 * (yearsByStage, model 3, bars_v2 on) and the points of both trajectory lines as the view draws them (arc: today's at
 * today's pace and years, the chosen one at the chosen pace and years). The fixture was written from the base code.
 *
 * Run:    node tests/healthspan-timeline-v2/test-call-1206b-guard.js
 * Write:  node tests/healthspan-timeline-v2/test-call-1206b-guard.js --write-fixture   (refused unless the model and
 *         the traj file are byte for byte the a48a445 files, by md5)
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { world, person, pacesFor, sum, PEOPLE, plugin } = require('./lib-1206b.js');

let PASS = 0, FAIL = 0;
const fails = [];
function ok(cond, label) { if (cond) PASS++; else { FAIL++; fails.push(label); } console.log((cond ? 'PASS  ' : 'FAIL  ') + label); }

const FIXTURE = path.join(__dirname, 'fixtures', 'guard-1206b-a48a445.json');
const BASE_MD5 = { 'assets/js/hdlv2-healthspan-timeline.js': '', 'assets/js/hdlv2-healthspan-timeline-traj.js': '' };
const md5 = rel => crypto.createHash('md5').update(fs.readFileSync(path.join(plugin, rel))).digest('hex');

const digest = x => crypto.createHash('sha256').update(JSON.stringify(x, (k, v) => (typeof v === 'number' ? v.toFixed(9) : v))).digest('hex');
function grid() {
  const { M, T } = world(), out = {};
  Object.keys(PEOPLE).forEach(k => {
    pacesFor(PEOPLE[k].rate0).forEach(r => [0, 25, 100].forEach(sci => [0, 5].forEach(D => {
      const { Y, age, r0 } = person(M, k);
      const cur = M.yearsByStage(Y, r, r0, sci / 100, D), ref = M.yearsByStage(Y, r0, r0, 0);
      out[[k, r, sci, D].join('|')] = { ybs: digest(cur), ref: digest(T.arc(age, r0, sum(ref), r0)), chosen: digest(T.arc(age, r0, sum(cur), r)) };
    })));
  });
  return out;
}

if (process.argv.includes('--write-fixture')) {
  const want = JSON.parse(process.env.BASE_MD5 || '{}');
  const bad = Object.keys(BASE_MD5).filter(f => !want[f] || md5(f) !== want[f]);
  if (bad.length) { console.log('refused: pass BASE_MD5 with the a48a445 md5 of ' + bad.join(', ')); process.exit(1); }
  fs.writeFileSync(FIXTURE, JSON.stringify({ base: 'a48a445', md5: want, cells: grid() }));
  console.log('written ' + FIXTURE);
  process.exit(0);
}

const fx = JSON.parse(fs.readFileSync(FIXTURE, 'utf8')), now = grid(), keys = Object.keys(fx.cells);
let ybs = 0, lines = 0;
keys.forEach(k => {
  const f = fx.cells[k], n = now[k];
  if (n && f.ybs === n.ybs) ybs++; else console.log('  years differ at ' + k);
  if (n && f.ref === n.ref && f.chosen === n.chosen) lines++; else console.log('  lines differ at ' + k);
});
// A and C: six paces and today's; B's pace today is 1.32, one of the six
ok(keys.length === 120 && Object.keys(now).length === 120, 'T0 the grid holds 120 cells (20 person-paces x 3 science x 2 waits), as the fixture');
ok(ybs === keys.length, 'T0 both switches off: the years by stage equal the a48a445 fixture in every cell (' + ybs + '/' + keys.length + ')');
ok(lines === keys.length, 'T0 both switches off: both lines\' points equal the a48a445 fixture in every cell (' + lines + '/' + keys.length + ')');

if (fails.length) console.log('\nFailed:\n  ' + fails.join('\n  '));
console.log('\nSCENARIO: ' + (FAIL ? 'FAIL' : 'PASS') + ' (' + PASS + '/' + (PASS + FAIL) + ')');
process.exit(FAIL ? 1 : 0);
