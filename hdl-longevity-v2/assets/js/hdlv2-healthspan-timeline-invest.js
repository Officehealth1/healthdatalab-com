/**
 * HDL V2 — Healthspan Timeline, the invest section "Invest a little now, or a lot later" (plan 37, PR 2).
 *
 * Loaded only with the option hdlv2_ff_ht_invest on and the new design (class-hdlv2-healthspan-timeline.php),
 * before the new view, which draws html() after "Time with loved ones" and hands the section to bind().
 * Off, none of this is in the page. The section is the same for every visitor: nothing here reads the model.
 *
 * DATA is the one list every number on the section comes from. Each entry that carries a number names its
 * source, the year, the page it was checked on and the date it was read (vault evidence/2026-12-04_plan_37/
 * invest-sources.md: 27 figures kept, 5 dropped). UK prices are shown in dollars at one dated rate; the rate
 * sentence is the only place a pound sign appears. Plan 54 (D2, Matthew's call): a note is a small pop-up above its
 * button, opened by hover, keyboard focus or a press, out of the page's flow, so nothing under it moves.
 */
(function (root) {
  'use strict';

  var CHECKED = '2026-12-04';
  var RATE = 'UK prices, converted at £1 = $1.3026 on 2 December 2026.';

  var DATA = {
    key: ['Looked after their health in midlife', 'Did not'],
    // Men's figures on the bars, women's in the note (plan 40, A6). Gibson has one figure for men and women together, so no label.
    bars: [
      { title: 'Healthcare costs a year, after 65', unit: '$', vals: [7569, 12811],
        icon: '<path d="M5 7h14a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z"/><circle cx="12" cy="12" r="2.5"/>',
        info: 'US study of 19,571 people. Fitness was measured at about age 49, and Medicare costs about 22 years later. Men shown. Women: $6,065 against $10,029. Bachmann and colleagues, 2015.',
        source: 'Bachmann and colleagues, J Am Coll Cardiol, corrected figures (erratum 2015;66(20):2269)', year: 2015,
        page: 'https://pubmed.ncbi.nlm.nih.gov/26493659/', checked: CHECKED },
      { title: 'Years free of major disease, from 50', unit: 'y', vals: [31.1, 23.5],
        icon: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
        info: '111,562 US health professionals followed for up to 34 years. Years free of diabetes, cardiovascular disease and cancer. People with 4 or 5 healthy habits against none. Men shown. Women: 34.4 against 23.7 years. Li and colleagues, BMJ, 2020.',
        source: 'Li and colleagues, BMJ', year: 2020,
        page: ['https://pubmed.ncbi.nlm.nih.gov/31915124/', 'https://europepmc.org/article/PMC/PMC7190036'], checked: CHECKED },
      { title: 'Risk of moving into a nursing home', unit: 'x', vals: [1, 1.43], warn: true,
        icon: '<path d="M4 11l8-7 8 7M6 10v10h12V10M10 20v-5h4v5"/>',
        info: '127,108 Australians aged 60 and over, followed for about 11 years. The unhealthiest lifestyle group against the healthiest. For those aged 60 to 64 the risk roughly doubled. Gibson and colleagues, 2023.',
        source: 'Gibson and colleagues', year: 2023,
        page: ['https://pubmed.ncbi.nlm.nih.gov/37620005/', 'https://europepmc.org/article/PMC/PMC10579476'], checked: CHECKED }
    ],
    // Help at home and Live-in carer are left out: their prices could not be checked (invest-sources.md rows 23-26).
    later: [
      { label: 'Stairlift', uk: true, text: '$2,610 to $10,420 or more in the UK, depending on the staircase. Which?, 2026.',
        source: 'Which?, Buying and installing a stairlift (page dated 24 Aug 2026)', year: 2026,
        page: 'https://www.which.co.uk/reviews/stairlifts/article/buying-and-installing-a-stairlift-a5jIA3Z0MbA9', checked: CHECKED },
      { label: 'Care home', uk: true, text: 'One in seven 65-year-olds in England will face more than $130,300 in lifetime care costs. Institute for Fiscal Studies, 2024.',
        source: 'Institute for Fiscal Studies, Green Budget 2024, chapter 5', year: 2024,
        page: 'https://ifs.org.uk/sites/default/files/2024-10/Adult-Social-Care-in-England-IFS-Green-Budget-2024-R338.pdf', checked: CHECKED }
    ],
    early: [
      { label: 'Time', text: 'About 2.5 hours of activity a week, plus strength work on 2 days. NHS guideline for adults.',
        source: 'NHS, physical activity guidelines for adults aged 19 to 64 (reviewed 22 May 2024)', year: 2024,
        page: 'https://www.nhs.uk/live-well/exercise/physical-activity-guidelines-for-adults-aged-19-to-64/', checked: CHECKED },
      { label: 'Effort', text: 'Hard at first. Easier once the habits settle.' }
    ],
    rate: { text: RATE, source: 'Bank of England database, series XUDLUSS (spot rate), 2 Dec 2026', year: 2026,
      page: 'https://www.bankofengland.co.uk/boeapps/database/_iadb-fromshowcolumns.asp?csv.x=yes&Datefrom=01/Nov/2026&Dateto=now&SeriesCodes=XUDLUSS&CSVF=TN&UsingCodes=Y&VPD=Y&VFD=N', checked: CHECKED },
    close: { text: 'Everyone starts from a different place, with different needs and means. Whatever yours are, what goes into your health early tends to come back many times over: prevention programmes returned a median of $14 for every $1 across 34 studies (Masters and colleagues, 2017). Findings about groups of people, not a forecast for you. Press a button for the detail.',
      source: 'Masters and colleagues, return on investment of public health interventions (median 14.3 to 1, from 34 studies)', year: 2017,
      page: ['https://pubmed.ncbi.nlm.nih.gov/28356325/', 'https://europepmc.org/article/PMC/PMC5537512'], checked: CHECKED }
  };

  var thousands = function (n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); };
  function shown(b, v) { return b.unit === '$' ? '$' + thousands(v) : b.unit === 'x' ? v.toFixed(2) + '×' : v.toFixed(1); }
  function delta(b) {
    var a = b.vals[0], c = b.vals[1];
    return b.unit === '$' ? Math.round(100 * (c - a) / c) + '% less' : b.unit === 'x' ? Math.round(100 * (c / a - 1)) + '% higher' : '+' + (a - c).toFixed(1) + ' years';
  }
  function svg(cls, d) { return '<svg class="' + cls + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + d + '</svg>'; }
  function note(id, text) { return '<p class="htv2-inv-note" id="' + id + '" hidden>' + text + '</p>'; }
  function noteText(e) { return e.uk ? e.text + ' ' + RATE : e.text; }

  function column(b, i) {
    var mx = Math.max.apply(null, b.vals), id = 'htv2-inv-n' + i;
    var rows = b.vals.map(function (v, k) {
      return '<div class="htv2-inv-bar"><span class="htv2-inv-sr">' + DATA.key[k] + ':</span>'
        + '<span class="htv2-inv-trk"><i' + (k ? ' class="htv2-inv-not"' : '') + ' style="width:' + +(100 * v / mx).toFixed(1) + '%"></i></span>'
        + '<span class="htv2-inv-num">' + shown(b, v) + '</span></div>';
    }).join('');
    return '<div class="htv2-inv-col"><div class="htv2-inv-t">' + svg('htv2-inv-ico', b.icon) + '<span>' + b.title + '</span>'
      + '<button type="button" class="htv2-inv-i" aria-expanded="false" aria-controls="' + id + '" aria-label="About this figure: ' + b.title + '"><span aria-hidden="true">i</span></button></div>'
      + note(id, b.info)
      + '<div class="htv2-inv-bars">' + rows + '</div>'
      + '<div class="htv2-inv-delta' + (b.warn ? ' htv2-inv-warn' : '') + '">' + delta(b) + '</div></div>';
  }

  function chips(label, list, from, cls) {
    var btns = '', notes = '';
    list.forEach(function (e, k) {
      var id = 'htv2-inv-n' + (from + k);
      btns += '<button type="button" class="' + cls + '" aria-expanded="false" aria-controls="' + id + '">' + e.label + '</button>';
      notes += note(id, noteText(e));
    });
    return '<div class="htv2-inv-chg"><span class="htv2-inv-chl">' + label + '</span>' + btns + '</div>' + notes;
  }

  // plan 40 (A5): the new view puts the section's film here, beside the heading, or nothing
  var FILM_SLOT = '<!--htv2-film-->';

  // Every string here is a constant of this file, so nothing is escaped; anything read from the page data would need esc().
  function html() {
    var n = DATA.bars.length;
    return '<section id="htv2-invest" class="htv2-sec htv2-band-invest" aria-labelledby="htv2-invest-h">'
      + '<div class="htv2-head-row"><h2 id="htv2-invest-h">' + svg('htv2-ico', '<path d="M12 4v16M7 20h10M5 8h14M5 8l-3 6a3 3 0 0 0 6 0zM19 8l-3 6a3 3 0 0 0 6 0z"/>') + 'Invest a little now, or a lot later</h2>' + FILM_SLOT + '</div>'
      + '<div class="htv2-inv-key"><span><i></i>' + DATA.key[0] + '</span><span><i class="htv2-inv-not"></i>' + DATA.key[1] + '</span></div>'
      + '<div class="htv2-inv-cols">' + DATA.bars.map(column).join('') + '</div>'
      + '<div class="htv2-inv-chips">'
      + chips('Paying later can mean', DATA.later, n, 'htv2-inv-chip')
      + chips('Investing early asks for', DATA.early, n + DATA.later.length, 'htv2-inv-chip htv2-inv-chip-g')
      + '</div>'
      + '<p class="htv2-inv-close">' + DATA.close.text + '</p></section>';
  }

  // Plan 54: above its button, centred on it and kept inside the section's edges, never over the section's top.
  function place(sec, b, n) {
    var s = sec.getBoundingClientRect(), r = b.getBoundingClientRect(), w = n.offsetWidth;
    n.style.left = Math.round(Math.max(8, Math.min(s.width - w - 8, r.left - s.left + r.width / 2 - w / 2))) + 'px';
    n.style.top = Math.round(Math.max(8, r.top - s.top - n.offsetHeight - 6)) + 'px';
  }
  // after a press or keyboard focus (never a hover: the button would slide from under the pointer), a note whose top is
  // off the screen is scrolled into view (a phone with its button near the top)
  function reveal(n) { if (n && n.getBoundingClientRect().top < 0 && n.scrollIntoView) n.scrollIntoView({ block: 'nearest' }); }

  // One note open at a time. Hover (a mouse) and keyboard focus open it; a press opens and pins it. It closes on Escape
  // (focus back to its button if the focus was in the section), a second press, a press elsewhere, and once the pointer
  // or the keyboard focus has left both its button and the note (WCAG 1.4.13); the pointer can cross onto the note.
  function bind(sec) {
    if (!sec) return;
    var doc = sec.ownerDocument || root.document, open = null, pinned = false, timer = 0;
    var noteOf = function (b) { return sec.querySelector('#' + b.getAttribute('aria-controls')); };
    var btnOf = function (el) { return el && el.closest ? el.closest('button[aria-controls]') : null; };
    var inside = function (el) { return !!(open && el && (open.contains(el) || noteOf(open).contains(el))); };
    function close() {
      root.clearTimeout(timer);
      if (!open) return;
      open.setAttribute('aria-expanded', 'false');
      noteOf(open).hidden = true;
      open = null; pinned = false;
    }
    function show(b, pin) {
      root.clearTimeout(timer);
      if (open !== b) {
        close();
        var n = noteOf(b); if (!n) return;
        open = b; b.setAttribute('aria-expanded', 'true'); n.hidden = false; place(sec, b, n);
      }
      pinned = pinned || pin;
    }
    sec.addEventListener('click', function (e) { var b = btnOf(e.target); if (!b) return; if (b === open && pinned) close(); else { show(b, true); reveal(noteOf(b)); } });
    sec.addEventListener('pointerover', function (e) { var b = btnOf(e.target); if (b && e.pointerType === 'mouse') show(b, false); else if (inside(e.target)) root.clearTimeout(timer); });
    // a keyboard-opened note stays while its button has the focus
    sec.addEventListener('pointerout', function (e) { if (e.pointerType === 'mouse' && !pinned && inside(e.target) && !inside(e.relatedTarget) && !open.matches(':focus-visible')) { root.clearTimeout(timer); timer = root.setTimeout(close, 200); } });
    sec.addEventListener('focusin', function (e) { var b = btnOf(e.target); if (b && b.matches(':focus-visible')) { show(b, false); reveal(noteOf(b)); } });
    sec.addEventListener('focusout', function (e) { if (open && !pinned && !inside(e.relatedTarget)) close(); });
    doc.addEventListener('pointerdown', function (e) { if (open && !inside(e.target)) close(); });
    doc.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || !open) return;
      var b = open, back = sec.contains(doc.activeElement);
      close();
      if (back) b.focus();
    });
  }

  root.HDLV2HealthspanTimelineInvest = { DATA: DATA, FILM_SLOT: FILM_SLOT, html: html, bind: bind };
})(window);
