#!/usr/bin/env node
/**
 * Plan 51 A (BUILD 51): on the new page, a loved one who shared their numbers through a link is marked "from their
 * report" in their box, as the old page marked the lane. Runs the REAL model and the REAL v2 view in one vm with a stub
 * document (no root, so neither boots), as test-view-v2.js does.
 *
 *   A1  an accepted link (shared 1.08, age 40, F): its box line and its spoken label say "from their report", and its
 *       age is the shared one; a person added by guess, an invited link and a withdrawn link: neither says it
 *   A2  the words are the model's own (no new sentence): "from their report" is already in the shared file
 *
 * Run:  node tests/healthspan-timeline-v2/test-plan51-shared-box.js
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
const read = rel => fs.readFileSync(path.join(plugin, rel), 'utf8');
const modelSrc = read('assets/js/hdlv2-healthspan-timeline.js');
const viewSrc = read('assets/js/hdlv2-healthspan-timeline-v2-view.js');

const ctx = { document: { getElementById: () => null, querySelector: () => null, readyState: 'complete', addEventListener() {} }, console, location: { hash: '', search: '' } };
ctx.window = ctx;
vm.runInNewContext(modelSrc, ctx);
vm.runInNewContext(viewSrc, ctx);
const M = ctx.HDLV2HealthspanTimeline, V = ctx.HDLV2HealthspanTimelineV2;
const NOW_Y = M.NOW_Y;
const MARK = 'from their report';

const cfg = { mode: 'full', model: 2, show_science: true, title: 'Healthspan Timeline', store: 'hs-state-7',
  you: { name: 'Kim', born: NOW_Y - 58, sex: 'F', bio: 63.8, rate0: 1.1, life_scores: [] } };
const S = M.reset(cfg);
V.use(S, cfg, { links: true, family: false });
S.people = [{ id: 'g1', name: 'Robin', rel: 'friend', born: NOW_Y - 45, sex: 'M', rate: 'same' }];
S.links = [
  { id: 4, label: 'Alex', relationship: 'spouse', born_guess: 1970, sex_guess: 'M', status: 'accepted', shared: { rate: 1.08, age: 40, sex: 'F' } },
  { id: 5, label: 'Sam', relationship: 'sibling', born_guess: 1966, sex_guess: 'F', status: 'invited', shared: null },
  { id: 6, label: 'Jo', relationship: 'child', born_guess: 1995, sex_guess: 'F', status: 'withdrawn', shared: null }
];
const page = V.pageHtml(cfg);

/** One box: its spoken label and its visible line, decoded. */
function box(id) {
  const html = (page.split('data-box="' + id + '"')[1] || '').split('data-box=')[0];
  const dec = s => s.replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"');
  const label = dec((html.match(/aria-label="([^"]*)"/) || [, ''])[1]);
  const line = dec(((html.match(/<p class="htv2-box-line">([\s\S]*?)<\/p>/) || [, ''])[1]).replace(/<[^>]+>/g, ''));
  return { found: html !== '', label, line };
}

const shared = box('L4');
ok(shared.found, 'A1 the accepted link has its box');
ok(shared.line.includes(MARK), 'A1 the shared person\'s box line says "' + MARK + '" (' + shared.line + ')');
ok(shared.label.includes(MARK), 'A1 the shared person\'s spoken label says "' + MARK + '"');
ok(shared.line.includes('age 40'), 'A1 the box uses the shared age (40), not the guess');
for (const [id, who] of [['g1', 'a person added by guess'], ['L5', 'an invited link'], ['L6', 'a withdrawn link']]) {
  const b = box(id);
  ok(b.found && !b.line.includes(MARK) && !b.label.includes(MARK), 'A1 ' + who + ': no "' + MARK + '" in the box line or label');
}
ok(modelSrc.includes("'from their report'") || modelSrc.includes("' · from their report'"), 'A2 the words are already the model\'s (no new sentence)');

finish();
