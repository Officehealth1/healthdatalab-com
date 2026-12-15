#!/usr/bin/env node
/**
 * v0.49.37 (plan 118; hdlv2_ff_stage1_email_only) — on the shop's free check the page thanks the visitor
 * and shows no result: the card holds no number, gauge, film or price, names the address the letter goes
 * to, a spam-folder line and a way to start again. The REAL widget source is cut and run in vm (the
 * tests/result-offer/test-result-card.mjs pattern).
 * Run: node tests/stage1-email-only/test-email-only-card.mjs   Exit: 0 all pass, 1 any fail
 */
import fs from 'node:fs';
import vm from 'node:vm';

let PASS = 0, FAIL = 0;
const ok = (c, l) => { c ? PASS++ : FAIL++; console.log((c ? '  PASS  ' : '  FAIL  ') + l); };

const js = fs.readFileSync(new URL('../../widget/hdl-lead-magnet.js', import.meta.url), 'utf8');
const cut = (head, end) => { const at = js.indexOf(head); return at < 0 ? '' : js.slice(at, js.indexOf(end, at) + end.length); };
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const fns = ['safeBuyUrl', 'emailOnlyCardHtml'].map((n) => cut('  function ' + n + '(', '\n  }\n'));
const roadLine = cut('      var emailOnly = ', ';\n');
ok(fns.every(Boolean) && roadLine, 'the card function and the road line are found in the widget');

const run = (expr, ctx = {}) => { const c = Object.assign({ out: undefined }, ctx); vm.runInNewContext(fns.join('\n') + '\nout = (' + expr + ');', c); return c.out; };
const card = (name, email, again) => run('emailOnlyCardHtml(name, email, again, esc, "w1")', { name, email, again, esc });

console.log('── R. which visitors get the card ──');
const road = (offerHref, inviteToken, offer) => run(roadLine.replace('var emailOnly = ', '').replace(/;\n$/, ''), { offerHref, inviteToken, cfg: { resultOffer: offer } });
const ON = { today: '$27', email_only: true, again_url: 'https://alt.test/report' };
ok(road('https://alt.test/full-report-slower#email=a%40b.c', '', ON) === true, 'R1 the public free check with the switch on: the card');
ok(road('https://alt.test/full-report-slower', '', { today: '$27' }) === false, 'R2 switch off (no email_only in the config): today\'s result');
ok(road('', '', ON) === false, 'R3 no offer address (another practitioner, or the result offer off): today\'s result');
ok(road('https://alt.test/x', 'a'.repeat(64), ON) === false, 'R4 a personal link (ticket, Timeline link, challenge): today\'s result');
ok(road('', '', null) === false, 'R5 no result_offer at all (no offer address either): today\'s result');

console.log('── K. the card ──');
const c = card('Ivy Rose', 'ivy@example.test', 'https://alt.test/report');
ok(c.indexOf('id="w1-status"') > 0 && /role="status"/.test(c) && /aria-live="polite"/.test(c), 'K1 the status line the save reports into (role status)');
ok(/<div id="w1-thanks" hidden>/.test(c), 'K2 the thank-you waits hidden until the server says saved');
ok(c.indexOf('<h2 class="hdlw-r-thanks-headline">Thank you, Ivy.</h2>') > 0, 'K3 the heading thanks the first name');
ok(c.indexOf('<strong>ivy@example.test</strong>') > 0, 'K4 the address typed is shown');
ok(/spam/i.test(c), 'K5 a line about the spam folder');
ok(c.indexOf('<a class="hdlw-r-again-link" href="https://alt.test/report">Use another e-mail address</a>') > 0, 'K6 "Use another e-mail address" opens the free check');
ok(!/rate|gauge|biolog|chronolog|\$\d|youtu|video|film|×|&times;/i.test(c.replace(/hdlw-r-/g, '')), 'K7 no number, gauge, film or price in the card');
ok(!/target=/.test(c), 'K8 the link opens in the same tab');

console.log('── E. what the visitor typed is text ──');
const x = card('<img src=x onerror=alert(1)> Bob', 'a"<b>@x.test', 'https://alt.test/report');
ok(x.indexOf('<img') < 0 && x.indexOf('&lt;img') > 0, 'E1 a name with markup is shown as text');
ok(x.indexOf('<strong>a&quot;&lt;b&gt;@x.test</strong>') > 0, 'E2 the address is escaped');
ok(card('ivy@example.test', 'ivy@example.test', '').indexOf('Thank you.</h2>') > 0, 'E3 a name that is an e-mail: no name in the heading');
ok(card('', 'ivy@example.test', '').indexOf('Thank you.</h2>') > 0, 'E4 no name: "Thank you."');
ok(card('Ivy', 'ivy@example.test', 'javascript:alert(1)').indexOf('Use another') < 0, 'E5 a start-again address that is not https: no link, never a script');
ok(card('Ivy', 'ivy@example.test', '').indexOf('Use another') < 0, 'E6 no start-again address: no link (never an empty href)');

console.log('── W. renderResult draws the card in place of the result ──');
const rr = cut('    function renderResult() {', '\n    }\n');
const afterStyle = rr.indexOf("+ '</style>'\n        + ( emailOnly ? emailOnlyCardHtml(answers._name, answers._email, cfg.resultOffer.again_url, escapeHtml, id) : ''");
ok(afterStyle > 0, 'W1 right after the result\'s styles: the card when emailOnly, else the result (one expression)');
ok(/\+ '<\/div>' \); \/\/ close \.hdlw-r wrapper/.test(rr), 'W2 the expression closes after the result\'s last line');
ok(rr.indexOf('finished();') > 0 && rr.indexOf("var thanks = document.getElementById(id + '-thanks');") > 0, 'W3 saved() still fires "finished" and shows the thank-you');

console.log('\nSCENARIO: ' + (FAIL ? 'FAIL' : 'PASS') + ' (' + PASS + '/' + (PASS + FAIL) + ')');
process.exit(FAIL ? 1 : 0);
