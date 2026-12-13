#!/usr/bin/env node
/**
 * Plan 101 addition 5, row L2: the red card on the one-box page as the mockup's cx-flag block draws it.
 * The REAL redFlags(), flagRows(), showFlags() and drawsFlags() are cut from assets/js/hdlv2-consultation.js and run in vm.
 *   L2.1 order: the short sentence (#hdlv2-flags-line) before the rows in the one-box markup.
 *   L2.2 labels: What, Why, When, Who, How in bold, without the list dash; the When chip reads "When: …".
 *   L2.3 no word lost: every word of the five lines once; only a leading dash before a label is dropped; lines written
 *        without the dash, or with the model's own bold label, give the same result.
 *   L2.4 two red flags: two rows.
 *   L2.5 "RED FLAG" said once: with a short sentence the card marks itself (has-line) and the stylesheet hides the rows'
 *        own heading; without one the heading shows.
 *   L2.6 the top link (plan 101 L3b): sentence and rows, "Red flags" with no number; rows only, their number; the sentence
 *        only, "1 red flag"; shown in each of those, hidden with none. L3a: the sentence and the link readable (4.5:1 or more),
 *        at rest and under the pointer.
 *   L2.7 the hide switch on: no card, no link (drawsFlags guards both).
 *   L2.8 the sentence keeps its red box inside the card (the stylesheet no longer turns it dark), the lines sit close,
 *        no bar beside anything; flagRows is called only on the one-box path.
 * Run: node tests/consultation-one-column/test-red-card-l2.mjs   Exit: 0 all pass, 1 any fail
 */
import fs from 'node:fs';
import vm from 'node:vm';

let PASS = 0, FAIL = 0;
const ok = (c, l) => { c ? PASS++ : FAIL++; console.log((c ? '  PASS  ' : '  FAIL  ') + l); };
const js = fs.readFileSync(new URL('../../assets/js/hdlv2-consultation.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../../assets/css/hdlv2-consultation.css', import.meta.url), 'utf8');
const cut = (head, end) => { const at = js.indexOf(head); return at < 0 ? '' : js.slice(at, js.indexOf(end, at) + end.length); };
const fn = (name) => cut('  function ' + name + '(', '\n  }\n');
const els = {};
const el = (id) => (els[id] = els[id] || { id, innerHTML: '', textContent: '', hidden: false, cls: new Set(), classList: { toggle(c, on) { on ? this.o.cls.add(c) : this.o.cls.delete(c); } } }, els[id].classList.o = els[id], els[id]);
const ctx = { CFG: { live_listen: 1 }, JSON, document: { getElementById: (id) => el(id) } };
vm.createContext(ctx);
vm.runInContext(['drawsFlags', 'redFlags', 'flagRows', 'showFlags'].map(fn).join('\n'), ctx);
const run = (code) => vm.runInContext(code, ctx);
const rows = (html) => run('(function () { var f = redFlags(' + JSON.stringify(html) + '); return f ? flagRows(f.flags) : ""; })()');
const text = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const count = (s, n) => String(s).split(n).length - 1;
const para = (lines) => '<p>' + lines.join('<br>') + '</p>';
const B = ['RED FLAG', '- What: A tight chest twice last week when walking uphill, easing with rest.',
  '- Why: Chest tightness on effort can be a sign of reduced blood flow &amp; should not be put down to fitness.',
  '- When: Same day', '- Who: GP, or urgent care if it returns at rest.', '- How: Say plainly that this needs a doctor today.'];
const B2 = ['RED FLAG', '- What: Four kilos lost in two months.', '- Why: Unplanned weight loss needs a cause.', '- When: Within two weeks', '- Who: GP.', '- How: Ask her to book a visit.'];
const LABELS = ['What', 'Why', 'When', 'Who', 'How'];

console.log('── L2.1 order ──');
const one = cut('  function oneColumn(', '\n  }\n');
ok(one.indexOf('id="hdlv2-flags-line"') > -1 && one.indexOf('id="hdlv2-flags-line"') < one.indexOf('id="hdlv2-flags-rows"'), 'L2.1 the short sentence comes before the rows in the one-box card');

console.log('── L2.2 labels ──');
const r = rows(para(B));
ok(LABELS.every((l) => count(r, '<b>' + l + ':</b>') === 1), 'L2.2a five labels in bold, once each');
ok(!/>\s*- (What|Why|When|Who|How):/.test(r) && !/(^|>)- (What|Why|When|Who|How):/.test(r), 'L2.2b no list dash before a label');
ok(/class="hdlv2-flag-when"><b>When:<\/b> Same day</.test(r), 'L2.2c the chip reads "When: Same day"');
const cells = r.split('<div class="hdlv2-flag-cell">').slice(1).map(text);
ok(cells.length === 2 && cells[0].startsWith('What:') && cells[0].includes(' Why:') && /^Recommended actions When:/.test(cells[1]) && cells[1].indexOf('Who:') < cells[1].indexOf('How:'), 'L2.2d left What and Why; right "Recommended actions", When, Who, How');

console.log('── L2.3 no word lost ──');
const words = (lines) => text(lines.slice(1).map((l) => l.replace(/^- /, '')).join(' '));
ok(text(r).replace(/^RED FLAG /, '').replace('Recommended actions ', '') === words(B), 'L2.3a every word of the five lines once, in order; only the leading dashes gone');
ok(/&amp; should not/.test(r) && !/&amp;amp;/.test(r), 'L2.3b the server\'s escaping kept, not undone, not doubled');
const nodash = ['RED FLAG'].concat(B.slice(1).map((l) => l.replace(/^- /, '')));
ok(rows(para(nodash)) === r, 'L2.3c lines written without the dash: the same card');
const bold = ['RED FLAG'].concat(B.slice(1).map((l) => l.replace(/^- (\w+):/, '- <strong>$1:</strong>')));
ok(rows(para(bold)) === r, 'L2.3d the model\'s own bold label: the same card, the label bold once');
run('var __f = redFlags(' + JSON.stringify(para(B)) + '); __f.flags[0].lines[4] = "- How (urgent): say it today.";');
const odd = run('flagRows(__f.flags)');
ok(odd.includes('- How (urgent): say it today.'), 'L2.3e a line of another shape is printed whole');

console.log('── L2.4 two red flags ──');
const two = rows(para(B) + para(B2));
ok(count(two, 'class="hdlv2-flag-row"') === 2 && count(two, '<b>What:</b>') === 2, 'L2.4 two blocks: two rows, each with its labels');

console.log('── L2.5 "RED FLAG" said once ──');
const show = (rowsHtml, line) => { el('hdlv2-flags-rows').innerHTML = rowsHtml; el('hdlv2-flags-line').innerHTML = line; run('showFlags()'); return el('hdlv2-flags'); };
ok(show(r, '<p class="hdlv2-liveq-flag">x</p>').cls.has('has-line') && /\.hdlv2-oc-flags\.has-line \.hdlv2-flag-head\s*\{\s*display:\s*none;?\s*\}/.test(css), 'L2.5a with the short sentence the card marks has-line and the rows\' own heading is hidden');
ok(!show(r, '').cls.has('has-line'), 'L2.5b without it the card keeps its own heading');

console.log('── L2.6 the top link ──');
show(r, '<p class="hdlv2-liveq-flag">x</p>');
ok(el('hdlv2-oc-flagchip').textContent === 'Red flags' && !el('hdlv2-oc-flagchip').hidden, 'L2.6a (L3b) one row and a sentence: "Red flags", no number');
show(two, '<p class="hdlv2-liveq-flag">x</p>');
ok(el('hdlv2-oc-flagchip').textContent === 'Red flags', 'L2.6b (L3b) two rows and a sentence: "Red flags"');
show(r, '');
ok(el('hdlv2-oc-flagchip').textContent === '1 red flag' && !el('hdlv2-oc-flagchip').hidden, 'L2.6b2 (L3b) one row only: "1 red flag", shown');
show(two, '');
ok(el('hdlv2-oc-flagchip').textContent === '2 red flags' && !el('hdlv2-oc-flagchip').hidden, 'L2.6b3 (L3b) two rows only: "2 red flags", shown');
show('', '<p class="hdlv2-liveq-flag">x</p>');
ok(el('hdlv2-oc-flagchip').textContent === '1 red flag' && !el('hdlv2-oc-flagchip').hidden, 'L2.6c a sentence alone: "1 red flag", shown');
const box = show('', '');
ok(el('hdlv2-oc-flagchip').hidden && box.hidden, 'L2.6d nothing: no link, no card');
ok(one.includes('href="#hdlv2-flags"') && one.includes('id="hdlv2-flags"') && one.includes('tabindex="-1"'), 'L2.6e the link points at the card, which can take the focus');

console.log('── L2.7 the hide switch ──');
ctx.CFG.redflags_hidden = 1;
ok(run('drawsFlags()') === false && (one.match(/drawsFlags\(\) \?/g) || []).length === 2 && /drawsFlags\(\) \? '<a class="hdlv2-oc-flagchip"/.test(one) && /drawsFlags\(\) \? '<div class="hdlv2-oc-flags"/.test(one), 'L2.7 hide switch on: drawsFlags() false, and it guards both the link and the card');
delete ctx.CFG.redflags_hidden;

console.log('── L2.8 the look and the reach ──');
const rule = (sel) => { const m = css.match(new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}')); return m ? m[1] : ''; };
const inCard = rule('.hdlv2-oc-flags .hdlv2-liveq-flag');
ok(!/transparent|#2c3e50/.test(inCard), 'L2.8a inside the card the sentence keeps the base red box (no transparent fill, no dark text)');
ok(/margin:\s*0 0 8px/.test(rule('.hdlv2-onecol .hdlv2-oc-flags .hdlv2-flag-row p:not(.hdlv2-flag-when)')) && /padding:\s*0/.test(rule('.hdlv2-onecol .hdlv2-oc-flags .hdlv2-flag-row p:not(.hdlv2-flag-when)')), 'L2.8b the lines of a cell sit close (8 px, and none of the theme\'s 1em p padding), at a weight the theme cannot beat');
ok(/padding:\s*8px 12px/.test(rule('.hdlv2-onecol .hdlv2-oc-flags .hdlv2-liveq-flag')), 'L2.8e the summary box keeps its 8 px 12 px inside, at a weight above the theme\'s p:last-of-type (0,2,1)');
ok(!/hdlv2-flag-row p\s*\{[^}]*padding:\s*0/.test(css.split('.hdlv2-onecol .hdlv2-oc-flags .hdlv2-flag-row p:not(')[0].split('Plan 101 L2')[1] || ''), 'L2.8f the When chip keeps its own padding (the close-lines rule leaves it out)');
ok(/color:\s*#2c3e50/.test(rule('.hdlv2-onecol .hdlv2-oc-flags .hdlv2-flag-when')) && /color:\s*#dc2626/.test(rule('.hdlv2-onecol .hdlv2-oc-flags .hdlv2-flag-when b')), 'L2.8g the When chip as drawn: "When:" in the error red, "Same day" in the body navy');
const lum = (hex) => { const h = hex.replace('#', ''); const c = (h.length === 3 ? h.split('').map((x) => x + x).join('') : h).match(/../g).map((h) => { const v = parseInt(h, 16) / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const pick = (body, prop) => { const m = body.match(new RegExp('(?:^|;|\\s)' + prop + ':\\s*(#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3}))\\b')); return m ? m[1] : null; };
const sentBg = pick(rule('.hdlv2-onecol .hdlv2-oc-flags .hdlv2-liveq-flag'), 'background') || pick(rule('.hdlv2-liveq-flag'), 'background');
const sentFg = pick(rule('.hdlv2-liveq-flag'), 'color');
const chipBody = rule('\n.hdlv2-oc-flagchip'); // its own rule (line start), not the shared layout rule with .hdlv2-oc-go
ok(sentFg && sentBg && ratio(sentFg, sentBg) >= 4.5, 'L3a the short sentence: ' + sentFg + ' on ' + sentBg + ' is ' + (sentFg && sentBg ? ratio(sentFg, sentBg).toFixed(2) : '?') + ':1, at least 4.5:1');
ok(pick(chipBody, 'color') && pick(chipBody, 'background') && ratio(pick(chipBody, 'color'), pick(chipBody, 'background')) >= 4.5, 'L3a the top red-flag link: ' + pick(chipBody, 'color') + ' on ' + pick(chipBody, 'background') + ', at least 4.5:1');
ok(/#fecaca/.test(chipBody) && /#fecaca/.test(rule('.hdlv2-liveq-flag')), 'L3a borders as now (#fecaca)');
const hoverBg = pick(rule('\n.hdlv2-oc-flagchip:hover'), 'background') || pick(chipBody, 'background');
ok(ratio(pick(chipBody, 'color'), hoverBg) >= 4.5, 'L3a the link under the pointer stays readable: ' + pick(chipBody, 'color') + ' on ' + hoverBg);
ok(!/border-left/.test(fn('flagRows')) && !/hdlv2-oc-flags[^{]*\{[^}]*border-left/.test(css), 'L2.8c no bar beside anything');
ok(count(js, 'flagRows(') === 2 && /if \(CFG\.live_listen\) \{[\s\S]{0,400}flagRows\(f\.flags\)/.test(js), 'L2.8d flagRows is called once, on the one-box path only');

console.log(`PASS=${PASS} FAIL=${FAIL}`);
process.exit(FAIL ? 1 : 0);
