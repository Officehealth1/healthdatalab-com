/**
 * Plan 126 — the microphone and paper-clip buttons never cover typed words.
 *
 * REAL source (assets/js/hdlv2-audio-component.js) loaded in a real browser.
 *  (T1) with ten lines typed, no button rectangle overlaps the text box's, at 390 and 1440,
 *       also after the box is scrolled and after it is dragged larger.
 *  (T2) one frame holds the box and the button row; the frame carries the border and turns
 *       teal while the box has focus.
 *  (T3) names stay: .hdlv2-ac-text, data-action="record|upload|submit", data-role="file-input".
 *  (T4) each button is at least 44 x 44, has an aria-label, and Tab goes words, mic, clip.
 *
 * Run:  node tests/audio-p0/scenario-text-box-buttons.mjs   (exit 0/1)
 * Needs playwright; PLAYWRIGHT_DIR may point at a node_modules folder that holds it.
 */
import { readFileSync } from 'fs';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, '../../assets/js/hdlv2-audio-component.js'), 'utf8');
const base = process.env.PLAYWRIGHT_DIR || '/Volumes/Media/innercreate-clarity/node_modules';
const { chromium } = createRequire(join(base, 'x.js'))('playwright');

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  console.log((cond ? 'PASS' : 'FAIL') + ' | ' + name + (cond ? '' : ' | ' + (detail || '')));
  cond ? pass++ : fail++;
}
const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const browser = await chromium.launch();
for (const w of [390, 1440]) {
  const page = await browser.newPage({ viewport: { width: w, height: 800 } });
  await page.setContent('<!doctype html><body style="margin:16px"><div id="host"></div></body>');
  await page.addScriptTag({ content: src });
  await page.evaluate(() => {
    HDLAudioComponent.create(document.getElementById('host'), { contextType: 'weekly_checkin', apiBase: '/x', nonce: 'n' });
  });
  const ten = Array.from({ length: 10 }, (_, i) => 'line ' + (i + 1) + ' of my week').join('\n');
  await page.fill('.hdlv2-ac-text', ten);
  const rects = () => page.evaluate(() => {
    const r = (el) => { const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height }; };
    return {
      ta: r(document.querySelector('.hdlv2-ac-text')),
      rec: r(document.querySelector('[data-action="record"]')),
      up: r(document.querySelector('[data-action="upload"]'))
    };
  });
  let r = await rects();
  ok(w + ' T1 mic clear of words (ten lines)', !overlap(r.ta, r.rec), JSON.stringify(r));
  ok(w + ' T1 clip clear of words (ten lines)', !overlap(r.ta, r.up), JSON.stringify(r));
  await page.evaluate(() => { const t = document.querySelector('.hdlv2-ac-text'); t.scrollTop = t.scrollHeight; });
  r = await rects();
  ok(w + ' T1 clear after scrolling inside the box', !overlap(r.ta, r.rec) && !overlap(r.ta, r.up));
  await page.evaluate(() => { document.querySelector('.hdlv2-ac-text').style.height = '420px'; });
  r = await rects();
  ok(w + ' T1 clear after dragging the box larger', !overlap(r.ta, r.rec) && !overlap(r.ta, r.up), JSON.stringify(r));
  ok(w + ' T4 44 x 44', r.rec.width >= 44 && r.rec.height >= 44 && r.up.width >= 44 && r.up.height >= 44, JSON.stringify(r));

  const m = await page.evaluate(() => {
    const ta = document.querySelector('.hdlv2-ac-text');
    const frame = ta.closest('.hdlv2-ac-frame');
    const rec = document.querySelector('[data-action="record"]');
    const up = document.querySelector('[data-action="upload"]');
    return {
      frame: !!frame, both: !!frame && frame.contains(rec) && frame.contains(up),
      taBorder: getComputedStyle(ta).borderTopWidth, frameBorder: frame ? getComputedStyle(frame).borderTopWidth : null,
      absolute: [rec, up, rec.parentElement].some((e) => getComputedStyle(e).position === 'absolute'),
      labels: [rec.getAttribute('aria-label'), up.getAttribute('aria-label')],
      file: !!document.querySelector('[data-role="file-input"]'), submit: !!document.querySelector('[data-role="action-row"]')
    };
  });
  ok(w + ' T2 one frame holds box and both buttons', m.frame && m.both);
  ok(w + ' T2 the border is the frame\'s, not the box\'s', m.taBorder === '0px' && m.frameBorder === '1px', JSON.stringify(m));
  ok(w + ' T1 nothing absolute', !m.absolute);
  ok(w + ' T4 names for a screen reader', m.labels[0] === 'Record audio' && m.labels[1] === 'Upload an audio file', JSON.stringify(m.labels));
  ok(w + ' T3 hooks kept (file input, action row)', m.file && m.submit);

  // T2 focus turns the frame teal
  await page.focus('.hdlv2-ac-text');
  const col = await page.evaluate(() => getComputedStyle(document.querySelector('.hdlv2-ac-frame')).borderTopColor);
  ok(w + ' T2 frame teal while in use', col === 'rgb(61, 141, 160)', col);

  // T4 Tab order and visible focus
  await page.keyboard.press('Tab');
  const a1 = await page.evaluate(() => document.activeElement.getAttribute('data-action'));
  const ring = await page.evaluate(() => { const s = getComputedStyle(document.activeElement); return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2; });
  await page.keyboard.press('Tab');
  const a2 = await page.evaluate(() => document.activeElement.getAttribute('data-action'));
  ok(w + ' T4 Tab: mic then clip', a1 === 'record' && a2 === 'upload', a1 + ',' + a2);
  ok(w + ' T4 focus is visible', ring);
  await page.close();
}
// the WHY box (simpleMode, no action row) and the icons-only row (consultation page, untouched)
{
  const page = await browser.newPage({ viewport: { width: 390, height: 800 } });
  await page.setContent('<!doctype html><body><div id="a"></div><div id="b"></div></body>');
  await page.addScriptTag({ content: src });
  await page.evaluate(() => {
    HDLAudioComponent.create(document.getElementById('a'), { contextType: 'why_collection', apiBase: '/x', nonce: 'n', simpleMode: true });
    HDLAudioComponent.create(document.getElementById('b'), { contextType: 'consultation_notes', apiBase: '/x', nonce: 'n', iconsOnlyMode: true });
  });
  await page.fill('#a .hdlv2-ac-text', Array.from({ length: 12 }, (_, i) => 'why ' + i).join('\n'));
  const q = await page.evaluate(() => {
    const r = (el) => el.getBoundingClientRect();
    const ta = r(document.querySelector('#a .hdlv2-ac-text'));
    return { gap: [...document.querySelectorAll('#a [data-action]')].map((b) => r(b).top - ta.bottom),
             noRow: !document.querySelector('#a [data-role="action-row"]'),
             iconsFrame: !!document.querySelector('#b .hdlv2-ac-frame'), iconsBtns: document.querySelectorAll('#b .hdlv2-ac-icon-btn').length };
  });
  ok('WHY box (simpleMode): buttons start below the words', q.gap.length === 2 && q.gap.every((g) => g >= 0), JSON.stringify(q));
  ok('icons-only row untouched (no frame, two buttons)', !q.iconsFrame && q.iconsBtns === 2);
  await page.close();
}
await browser.close();
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
