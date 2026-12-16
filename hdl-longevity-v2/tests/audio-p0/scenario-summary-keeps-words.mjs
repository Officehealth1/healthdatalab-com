/**
 * Plan 108 F1 — a failed summary leaves the person's words in the box.
 * REAL prototype functions (submitText, extractThemes, showError) evaluated from source, with a small fake box:
 * the processing screen replaces the box, a re-render draws an empty one (as the real component does).
 *
 * (K1) typed words, summary refused (403/413/502 message): words back in the box, message shown, second try sends the same words
 * (K2) typed words, no connection: words back, message shown
 * (K3) recorded transcript (extractThemes), summary fails: words back in the box
 * (K4) a carried first recording plus typing: both come back, in one piece, and the second try sends both
 * (K5) a good summary: nothing restored later, the box is not refilled by an old failure (success unchanged)
 *
 * Run:  node tests/audio-p0/scenario-summary-keeps-words.mjs   (exit 0/1)
 */
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, '../../assets/js/hdlv2-audio-component.js'), 'utf8');
let pass = 0, fail = 0;
function ok(name, cond, detail) { console.log((cond ? 'PASS' : 'FAIL') + ' | ' + name + (cond ? '' : ' | ' + (detail || ''))); cond ? pass++ : fail++; }

function extractProto(name) {
  const idx = src.indexOf('AudioComponent.prototype.' + name + ' = function');
  if (idx === -1) throw new Error('missing ' + name);
  const open = src.indexOf('{', idx);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(src.indexOf('function', idx), i + 1); }
  }
  throw new Error('unbalanced ' + name);
}
const drain = async (n = 30) => { for (let i = 0; i < n; i++) await Promise.resolve(); };

function makeComponent(responder) {
  const fetches = [];
  const env = { fetch: (u, o) => { fetches.push(JSON.parse(o.body)); const r = responder(fetches.length); return r instanceof Error ? Promise.reject(r) : Promise.resolve({ json: async () => r }); }, Object, HDLV2_AC_DEBUG: false };
  const fn = (n) => new Function('fetch', 'Object', 'return (' + extractProto(n) + ');')(env.fetch, Object);
  const box = { mode: 'input', ta: { value: '' }, err: { textContent: '', style: {} }, transcript: { value: '' } };
  const c = {
    contextType: 'weekly_checkin', apiBase: '/x/audio', token: 'tk', nonce: '', iconsOnlyMode: false, _carryText: '',
    el: { querySelector(sel) {
      if (sel === '.hdlv2-ac-text') return box.mode === 'input' ? box.ta : null;
      if (sel === '[data-role="error"]') return box.mode === 'input' ? box.err : null;
      if (sel === '.hdlv2-ac-transcript-textarea') return box.mode === 'review' ? box.transcript : null;
      return null; } },
    render() { box.mode = 'input'; box.ta = { value: '' }; box.err = { textContent: '', style: {} }; },
    showProcessing() { box.mode = 'processing'; },
    refreshActionRow() {}, renderSummary() { box.mode = 'summary'; c.rendered = true; },
    submitText: fn('submitText'), extractThemes: fn('extractThemes'), showError: fn('showError'),
  };
  return { c, box, fetches };
}

const WORDS = 'I walked every morning and slept better.';

// K1 refused, then second try
{
  let n = 0;
  const { c, box, fetches } = makeComponent(i => i === 1 ? { code: 'too_long', message: 'That is too long for one check-in. Please shorten it and try again.' } : { success: true, summary: '{}' });
  box.ta.value = WORDS; c.submitText(); await drain();
  ok('K1 refused: words are back in the box', box.ta.value === WORDS, JSON.stringify(box.ta.value));
  ok('K1 refused: the message is under the box', /too long/.test(box.err.textContent));
  c.submitText(); await drain();
  ok('K1 second try sends the same words', fetches.length === 2 && fetches[1].text === WORDS);
  ok('K5 good summary: shown, nothing else restored', c.rendered === true && c._savedTextDuringAsync == null);
}
// K2 no connection
{
  const { c, box } = makeComponent(() => new Error('offline'));
  box.ta.value = WORDS; c.submitText(); await drain();
  ok('K2 no connection: words back, message shown', box.ta.value === WORDS && /Connection error/.test(box.err.textContent));
}
// K3 recorded transcript, AI down
{
  const { c, box } = makeComponent(() => ({ code: 'summary_failed', message: 'We could not make your summary just now.' }));
  box.mode = 'review'; box.transcript.value = WORDS; c.extractThemes(); await drain();
  ok('K3 transcript: words back in the box', box.ta.value === WORDS, JSON.stringify(box.ta.value));
  ok('K3 message shown', /could not make/.test(box.err.textContent));
}
// K4 carried first recording + typing
{
  const { c, box, fetches } = makeComponent(i => i === 1 ? { message: 'No.' } : { success: true, summary: '{}' });
  c._carryText = 'First part.'; box.ta.value = 'Second part.'; c.submitText(); await drain();
  const joined = 'First part.\n\nSecond part.';
  ok('K4 carried recording and typing come back together', box.ta.value === joined, JSON.stringify(box.ta.value));
  c.submitText(); await drain();
  ok('K4 second try sends both once', fetches[1].text === joined);
}
console.log(`\nPASS=${pass} FAIL=${fail}`); process.exit(fail ? 1 : 0);
