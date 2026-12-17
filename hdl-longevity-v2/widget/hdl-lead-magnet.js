/**
 * HDL Lead Magnet Widget — Self-contained embeddable widget.
 *
 * V2: 9 evidence-based questions with visual silhouette selectors.
 * Flow: Q1 (age+sex) → Q2a (silhouettes) → Q2b (fat dist) → Q3-Q9 (MCQ) → Lead capture → Results
 *
 * Gauge: QuickChart.io gauge chart — range 0.8-1.4.
 * Zero external JS dependencies. Works on any site.
 *
 * @package HDL_Longevity_V2
 * @since 0.7.0
 */
(function () {
  'use strict';

  // ---------- VISITOR GEO (v0.47.83) ----------
  // Coarse location (country + state) resolved by the healthdatalab.com edge
  // function (Netlify context.geo — no keys, no tracking, nothing stored on
  // that domain). Fetched once at init so it's ready by submit time (~2 min
  // later); strictly fail-silent — a blocked/slow lookup NEVER delays or
  // blocks the submission, the lead just goes out without a location.
  // window.HDLW_GEO_URL exists for test harnesses only.
  var GEO_URL = window.HDLW_GEO_URL || 'https://healthdatalab.com/api/geo';
  var visitorGeo = null; // { country: 'US', region: 'Texas' } once resolved

  // ---------- HOLDING LIST (v0.48.16) ----------
  // When healthdatalab.net is busy (503 server_busy), limited, faulty or does
  // not answer within LEAD_TIMEOUT_MS, the same answers go to a holding
  // address on healthdatalab.com that keeps them on a Brevo list; WordPress
  // replays them when it is free. Invite and ticket holders never hold: their
  // personal link keeps their place. window.HDLW_HOLD_URL is for test pages.
  var LEAD_TIMEOUT_MS = 8000;
  var HOLD_URL_DEFAULT = 'https://healthdatalab.com/.netlify/functions/stage1-hold';

  function prefetchGeo() {
    if (visitorGeo || !window.fetch) return;
    var done = false;
    var safety = setTimeout(function () { done = true; }, 2500);
    fetch(GEO_URL, { method: 'GET', credentials: 'omit' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        if (done) return;
        clearTimeout(safety);
        done = true;
        if (data && typeof data.country === 'string' && /^[A-Za-z]{2}$/.test(data.country)) {
          visitorGeo = {
            country: data.country.toUpperCase(),
            region: (typeof data.region === 'string') ? data.region.slice(0, 64) : ''
          };
        }
      })
      .catch(function () {
        clearTimeout(safety);
        done = true;
      });
  }

  // ---------- CALCULATION ENGINE (9-question algorithm) ----------

  var QUICK_WEIGHTS = { q2_body:1.5, q3_zone2:2.0, q4_vo2:2.0, q5_sts:2.0, q6_sleep:1.5, q7_smoking:2.5, q8_social:1.5, q9_diet:1.5 };
  var WEIGHT_SUM = 14.5;
  var Q2A_SCORES = { 1:2, 2:5, 3:3, 4:2, 5:1 };
  var Q2B_MODS = { apple:0.5, pear:-0.3, even:0.0 };
  var LETTER_MAP = { a:1, b:2, c:3, d:4, e:5 };

  // Age norms for physical questions — keys are upper age bounds
  var AGE_NORMS = {
    q3_zone2: [[29,3.8],[39,3.5],[49,3.0],[59,2.5],[69,2.0],[79,1.8],[999,1.5]],
    q4_vo2:   [[29,4.0],[39,3.5],[49,3.0],[59,2.5],[69,2.0],[79,1.5],[999,1.2]],
    q5_sts:   [[29,4.0],[39,3.5],[49,3.0],[59,2.5],[69,2.0],[79,1.5],[999,1.2]]
  };

  function applyAgeNorm(raw, age, norms) {
    var expected = 3.0;
    for (var i = 0; i < norms.length; i++) {
      if (age <= norms[i][0]) { expected = norms[i][1]; break; }
    }
    return Math.max(1, Math.min(5, 3.0 + (raw - expected)));
  }

  // ponytail: the rate is worked out here, in the browser, so paid mode
  // (v0.47.85) protects the report, the lead and the practitioner's review,
  // not this arithmetic. Move compute() behind the ticket check only if that
  // is ever shown to matter.
  function compute(answers) {
    var age = Math.max(1, parseInt(answers.q1_age, 10) || 0);

    // Q2 combined
    var q2a = Q2A_SCORES[parseInt(answers.q2a, 10)] || 3;
    var q2b = Q2B_MODS[answers.q2b] || 0;
    var q2 = Math.max(1, Math.min(5, q2a - q2b));

    // Q3-Q9
    var raw = {
      q3_zone2: LETTER_MAP[answers.q3] || 3,
      q4_vo2:   LETTER_MAP[answers.q4] || 3,
      q5_sts:   LETTER_MAP[answers.q5] || 3,
      q6_sleep: answers.q6 === 'e' ? 2 : (LETTER_MAP[answers.q6] || 3),
      q7_smoking: LETTER_MAP[answers.q7] || 3,
      q8_social:  LETTER_MAP[answers.q8] || 3,
      q9_diet:    LETTER_MAP[answers.q9] || 3
    };

    // Apply age norms to physical Qs
    var scores = { q2_body: q2 };
    for (var k in raw) {
      scores[k] = AGE_NORMS[k] ? applyAgeNorm(raw[k], age, AGE_NORMS[k]) : raw[k];
    }

    // Weighted total → normalise → pace
    var total = 0;
    for (var w in QUICK_WEIGHTS) {
      total += (scores[w] || 3) * QUICK_WEIGHTS[w];
    }
    var norm = Math.max(0, Math.min(1, (total - WEIGHT_SUM) / (5 * WEIGHT_SUM - WEIGHT_SUM)));
    var rate = Math.max(0.8, Math.min(1.4, Math.round((1.4 - norm * 0.6) * 100) / 100));

    return { rate: rate, age: age, sex: answers.q1_sex || 'male', scores: scores };
  }

  // ---------- QUICKCHART GAUGE (0.8-1.4 range) ----------

  // v0.49.09 (plan 18; hdlv2_ff_gauge_scale) — `scale`: the server's settings for the scale on the curve
  // (0.8 · 0.9 · 1.1 · 1.4), the ones the PDF's gauge is drawn with. Absent, the picture is today's.
  // Only those four settings are taken, and only when every part ends at one of this gauge's own
  // edges: an answer cannot move the needle, the range or where a colour ends.
  function gaugeUrl(rate, scale) {
    var clamped = Math.max(0.8, Math.min(1.4, parseFloat(rate.toFixed(2))));
    var interp, interpColor;
    if (clamped <= 0.9) { interp = 'Slower'; interpColor = 'rgba(67, 191, 85, 1)'; }
    else if (clamped <= 1.1) { interp = 'Average'; interpColor = 'rgba(65, 165, 238, 1)'; }
    else { interp = 'Faster'; interpColor = 'rgba(255, 111, 75, 1)'; }

    var cfg = {
      type: 'gauge',
      data: {
        labels: ['Slower', 'Average', 'Faster'],
        datasets: [{
          data: [0.9, 1.1, 1.4], value: clamped, minValue: 0.8, maxValue: 1.4,
          backgroundColor: ['rgba(67,191,85,0.95)','rgba(65,165,238,0.95)','rgba(255,111,75,0.95)'],
          borderWidth: 1, borderColor: 'rgba(255,255,255,0.8)', borderRadius: 5
        }]
      },
      options: {
        layout: { padding: { top: 30, bottom: 15, left: 15, right: 15 } },
        plugins: {
          annotation: { annotations: {
            s08: { type:'label', content:'0.8', position:'center', font:{size:10,weight:'600',family:"'Inter',sans-serif"}, color:'rgba(0,79,89,0.6)', xValue:-0.9, yValue:0.75 },
            s09: { type:'label', content:'0.9', position:'center', font:{size:10,weight:'600',family:"'Inter',sans-serif"}, color:'rgba(0,79,89,0.6)', xValue:-0.6, yValue:0.75 },
            s10: { type:'label', content:'1.0', position:'center', font:{size:10,weight:'600',family:"'Inter',sans-serif"}, color:'rgba(0,79,89,0.6)', xValue:-0.1, yValue:0.8 },
            s11: { type:'label', content:'1.1', position:'center', font:{size:10,weight:'600',family:"'Inter',sans-serif"}, color:'rgba(0,79,89,0.6)', xValue:0.4, yValue:0.75 },
            s12: { type:'label', content:'1.2', position:'center', font:{size:10,weight:'600',family:"'Inter',sans-serif"}, color:'rgba(0,79,89,0.6)', xValue:0.7, yValue:0.75 },
            s13: { type:'label', content:'1.3', position:'center', font:{size:10,weight:'600',family:"'Inter',sans-serif"}, color:'rgba(0,79,89,0.6)', xValue:0.9, yValue:0.75 }
          }},
          datalabels: { display: false }
        },
        needle: { radiusPercentage:2.5, widthPercentage:4.0, lengthPercentage:68, color:'#004F59', shadowColor:'rgba(0,79,89,0.4)', shadowBlur:8, shadowOffsetY:4, borderWidth:2, borderColor:'rgba(255,255,255,1.0)' },
        valueLabel: { display:true, fontSize:36, fontFamily:"'Inter',sans-serif", fontWeight:'bold', color:'#004F59', backgroundColor:'transparent', bottomMarginPercentage:-10, padding:8 },
        centerArea: { displayText:false, backgroundColor:'transparent' },
        arc: { borderWidth:0, padding:2, margin:3, roundedCorners:true },
        subtitle: { display:true, text:interp, color:interpColor, font:{size:20,weight:'bold',family:"'Inter',sans-serif"}, padding:{top:8} }
      }
    };
    var ds = cfg.data.datasets[0];
    var edges = [ds.minValue].concat(ds.data);
    if (scale && Array.isArray(scale.data) && scale.data.length && scale.data.every(function (v) { return edges.indexOf(v) >= 0; })) {
      ds.data = scale.data;
      ds.backgroundColor = scale.backgroundColor;
      ds.borderWidth = scale.borderWidth;
      ds.datalabels = scale.datalabels;
      cfg.options.plugins.datalabels.display = true;
    }
    return 'https://quickchart.io/chart?c=' + encodeURIComponent(JSON.stringify(cfg)) + '&w=380&h=340&bkg=white';
  }

  // v0.48.50 (W9) — Matthew's short video for this band (hdlv2_stage1_band_videos), under the
  // gauge. A YouTube link or id only; anything else, or no URL for the band, renders nothing.
  function bandVideoHtml(band, videos) {
    var url = videos && typeof videos[band] === 'string' ? videos[band] : '';
    var m = /^https?:\/\/(?:www\.)?youtu\.be\/([A-Za-z0-9_-]{11})(?:[?#]|$)/.exec(url)
      || /^https?:\/\/(?:www\.|m\.)?youtube\.com\/watch\?(?:[^#]*&)?v=([A-Za-z0-9_-]{11})(?:[&#]|$)/.exec(url)
      || /^([A-Za-z0-9_-]{11})$/.exec(url);
    if (!m) return '';
    return '<div class="hdlw-band-video" style="margin:18px auto 0;max-width:640px;aspect-ratio:16/9;border-radius:12px;overflow:hidden;background:#f8f9fb;">'
      + '<iframe src="https://www.youtube-nocookie.com/embed/' + m[1] + '" title="Matthew on your result" loading="lazy" '
      + 'allow="accelerometer; encrypted-media; gyroscope; picture-in-picture" allowfullscreen '
      + 'style="display:block;width:100%;height:100%;border:0;"></iframe></div>';
  }

  // v0.49.08 (plan 16; hdlv2_ff_stage1_film_cover) — Matthew's picture as the film's cover, in the same
  // 16:9 box. Nothing of YouTube's loads until the visitor presses it. The button's name is its own
  // words under the picture, so they still show, and still play, if the picture does not load.
  // No cover address (the switch absent), or one that is not a plain https address: the frame as given.
  function filmCoverHtml(frame, cover) {
    var film = /\/embed\/([A-Za-z0-9_-]{11})"/.exec(frame);
    if (!film || typeof cover !== 'string' || !/^https:\/\/[^\s"'<>]+$/.test(cover)) return frame;
    return frame.replace(/<iframe[\s\S]*<\/iframe>/, function () {
      // The focus ring is the button's ::after, over the picture: an outline on the button itself is painted
      // under it. The widget's accent line with a white line round it shows on every part of a photograph.
      return '<style>.hdlw-film-cover:focus-visible{outline:0;}'
        + '.hdlw-film-cover:focus-visible::after{content:"";position:absolute;top:4px;right:4px;bottom:4px;left:4px;border:2px solid var(--hdl-accent,#3d8da0);border-radius:8px;box-shadow:0 0 0 2px #fff;pointer-events:none;}</style>'
        + '<button type="button" class="hdlw-film-cover" data-film="' + film[1] + '" '
        + 'style="position:relative;display:block;width:100%;height:100%;margin:0;padding:0 16px;border:0;background:#f8f9fb;color:#004F59;font:inherit;font-weight:600;cursor:pointer;">'
        + 'Play: Matthew explains your result'
        + '<img src="' + cover + '" alt="" loading="lazy" style="position:absolute;top:0;left:0;width:100%;height:100%;object-fit:cover;">'
        + '</button>';
    });
  }

  // The press on the cover: today's frame takes the button's place and starts playing.
  function playFilm(btn) {
    var box = btn.parentNode;
    var frame = bandVideoHtml('film', { film: btn.getAttribute('data-film') });
    if (!box || !frame) return;
    box.innerHTML = frame.slice(frame.indexOf('<iframe'), frame.lastIndexOf('</div>'))
      .replace('" title=', '?autoplay=1" title=').replace('allow="', 'allow="autoplay; ');
    if (box.firstChild) box.firstChild.focus();
  }

  // ---------- SAFETY NOTICE BY COUNTRY (v0.48.66) ----------
  // cfg.safetyNotice = HDLV2_Safety_Content::public_payload(), present only when
  // hdlv2_ff_safety_notice_v2 is on. The words, the rows and the numbers all come
  // from the server; the phone number follows the country, never the language.

  // The notices' language: the browser's, when the server has it; English otherwise.
  function sfxLang(sn) {
    var l = String((typeof navigator !== 'undefined' && navigator.language) || 'en').slice(0, 2).toLowerCase();
    return sn.notices[l] ? l : 'en';
  }

  function sfxRowFor(sn, cc) {
    for (var i = 0; i < sn.countries.length; i++) {
      if (sn.countries[i].code === cc) return sn.countries[i];
    }
    return sn.generic;
  }

  // Text escaped, then the tokens: numbers as visible digits behind a tel: link.
  function sfxFill(text, row) {
    function tel(n) { return '<a href="tel:' + String(n).replace(/\D/g, '') + '"><b>' + escHtml(n) + '</b></a>'; }
    var crisis = escHtml(row.crisis);
    if (row.crisis_number) crisis = crisis.replace(escHtml(row.crisis_number), function () { return tel(row.crisis_number); });
    return escHtml(text)
      .replace(/\{EMERGENCY\}/g, function () { return row.emergency ? tel(row.emergency) : '<b>' + escHtml(row.emergency_text) + '</b>'; })
      .replace(/\{DOCTOR\}/g, function () { return escHtml(row.doctor); })
      .replace(/\{CRISIS\}/g, function () { return '<b>' + crisis + '</b>'; });
  }

  // Which notices the ticks call for, read from each row's tier (set server-side
  // from the row's own urgency / is_crisis): c = support, a = act now, b = this week.
  function sfxTiers(sn, picked) {
    var seen = { a: false, b: false, c: false };
    var groups = ['symptoms', 'mh'];
    for (var g = 0; g < groups.length; g++) {
      var keys = (picked && picked[groups[g]]) || [], rows = sn.rows[groups[g]] || [];
      for (var r = 0; r < rows.length; r++) {
        if (keys.indexOf(rows[r].k) > -1 && seen.hasOwnProperty(rows[r].tier)) seen[rows[r].tier] = true;
      }
    }
    return seen;
  }

  // One notice screen: title, the sheet's lines, one country menu, one button.
  // btn overrides the button words (notice C keeps today's "Continue" / "See my results →").
  function sfxNoticeHtml(sn, lang, kind, cc, also, id, btn) {
    var T = sn.notices[lang] || sn.notices.en, N = T[kind], row = sfxRowFor(sn, cc), body = '', opts = '';
    for (var i = 0; i < N.body.length; i++) body += '<p class="hdlw-callout-body">' + sfxFill(N.body[i], row) + '</p>';
    if (kind === 'a' && also) body += '<p class="hdlw-callout-body">' + escHtml(T.also) + '</p>';
    // v0.48.67 sheet 10.7: under the new lines the UK keeps only NHS 111 and Shout (999 and Samaritans are in them).
    // ponytail: these two lines repeat renderCrisisScreen's; drop that copy when the old screen goes.
    if (kind === 'c' && row.code === 'GB') {
      body += '<p class="hdlw-callout-body">'
        + '<b>NHS 111</b> — then choose the mental-health option.<br>'
        + '<b>Shout</b> — text <b>85258</b>.'
        + '</p>';
    }
    for (var j = 0; j < sn.countries.length; j++) {
      var c = sn.countries[j];
      opts += '<option value="' + escHtml(c.code) + '"' + (c.code === row.code ? ' selected' : '') + '>' + escHtml(c.name) + '</option>';
    }
    opts += '<option value=""' + (row.code ? '' : ' selected') + '>' + escHtml(sn.generic.name) + '</option>';
    return '<div lang="' + escHtml(lang) + '" translate="no">'
      + '<div class="hdlw-q-opener"><h2 class="hdlw-q-title">' + escHtml(N.title) + '</h2><div class="hdlw-q-rule"></div></div>'
      + '<div class="hdlw-sfx-country"><label for="' + id + '-sfx-country">' + escHtml(T.country) + '</label>'
      +   '<select id="' + id + '-sfx-country">' + opts + '</select></div>'
      + '<div class="hdlw-callout hdlw-sfx-notice">' + body + '</div>'
      + '<div class="hdlw-fields" style="padding-top:0;"><button id="' + id + '-sfx-go" type="button" class="hdlw-cta">' + escHtml(btn || N.button) + '</button></div>'
      + '</div>';
  }

  // The callout with a plain border all round (no rail), and the country menu.
  function injectNoticeStyles() {
    if (document.getElementById('hdlw-notice-styles')) return;
    var s = document.createElement('style');
    s.id = 'hdlw-notice-styles';
    s.textContent = '.hdlw-sfx-notice{border-left:1px solid ' + B.border + ';border-radius:3px;}'
      + '.hdlw-sfx-notice .hdlw-callout-body{margin:0 0 10px;}'
      + '.hdlw-sfx-notice .hdlw-callout-body:last-child{margin-bottom:0;}'
      + '.hdlw-sfx-notice a{color:inherit;text-decoration:underline;}'
      + '.hdlw-r .hdlw-sfx-notice{margin:0 0 16px;}'
      + '.hdlw-sfx-country{margin:0 28px 10px;display:flex;align-items:center;gap:8px;font-family:' + B.body + ';font-size:12.5px;color:' + B.text + ';}'
      + '.hdlw-sfx-country select{font:inherit;padding:6px 8px;border:1px solid ' + B.border + ';border-radius:3px;background:#fff;color:' + B.text + ';}'
      + '.hdlw-sfx-country select:focus-visible{outline:2px solid var(--hdl-accent,#3d8da0);outline-offset:2px;}';
    document.head.appendChild(s);
  }

  // The notice's action again, above the result (A and B only): A's own repeat line (both actions, v0.48.67), else the first line.
  function sfxReminderHtml(sn, lang, kind, cc) {
    if (kind !== 'a' && kind !== 'b') return '';
    var T = sn.notices[lang] || sn.notices.en;
    return '<div class="hdlw-callout hdlw-sfx-notice" lang="' + escHtml(lang) + '" translate="no"><p class="hdlw-callout-body">'
      + '<b>' + escHtml(T.reminder) + '</b> ' + sfxFill(T[kind].repeat || T[kind].body[0], sfxRowFor(sn, cc)) + '</p></div>';
  }

  // ---------- SAFETY ACKNOWLEDGEMENT (plan 83) ----------
  // cfg.safetyAck = HDLV2_Safety_Content::acknowledge_payload(), present only when
  // hdlv2_ff_safety_acknowledge is on: the free check collects no red-flag ticks. The words
  // (DRAFT, not signed) and their version come from the server.

  // Today's words on the information step, letter for letter: renderHardScreen's and renderCrisisScreen's lines
  // and the mood block's heading (tests/safety-acknowledge compares them). Today's layout only: with the one-list
  // box (plan 111) every number comes from the server's country table instead.
  // ponytail: a copy; those screens stay as they are for the switch off. Drop one copy when the tick screens go.
  var ACK_TODAY_LINES = {
    doctor: 'Please contact <b>NHS 111</b> or your <b>GP</b> soon. If anything is severe or came on suddenly, call <b>999</b>.',
    feeling: 'How you’ve been feeling',
    support: 'If you feel unsafe right now: call <b>999</b> or go to A&amp;E.<br>'
      + '<b>Samaritans</b> — call <b>116 123</b>, any time.<br>'
      + '<b>NHS 111</b> — then choose the mental-health option.<br>'
      + '<b>Shout</b> — text <b>85258</b>.'
  };

  // The tick at the top of step 01, above the section label: one sentence beside the box, its key phrase in red,
  // the star, and "More" on the same row, which opens the longer text under the sentence (never required).
  function ackBoxHtml(A, id, checked) {
    var W = A.words;
    return '<div class="hdlw-ack" lang="en">'
      + '<div class="hdlw-ack-row" id="' + id + '-ack-row">'
      +   '<input type="checkbox" id="' + id + '-ack"' + (checked ? ' checked' : '') + '>'
      +   '<div class="hdlw-ack-text">'
      +     '<label for="' + id + '-ack">' + escHtml(W.label_start) + ' <strong class="hdlw-ack-key">' + escHtml(W.label_key) + '</strong> ' + escHtml(W.label_end)
      +       '<span class="hdlw-ack-star" aria-hidden="true">*</span><span class="hdlw-ack-sr"> ' + escHtml(W.required) + '</span></label>'
      +     '<button type="button" class="hdlw-ack-more" id="' + id + '-ack-more" aria-expanded="false" aria-controls="' + id + '-ack-more-text">' + escHtml(W.more_button) + '<span class="hdlw-ack-chev" aria-hidden="true"></span></button>'
      +     '<p class="hdlw-ack-more-text" id="' + id + '-ack-more-text" hidden>' + escHtml(W.more) + '</p>'
      +   '</div>'
      + '</div>'
      + '</div>';
  }

  // Where the tick lists were: the warning signs as information, in today's two urgency groups (A.groups, from
  // the server's own rules), with today's support lines. No box and no field: nothing is collected here.
  // Plan 111: when the server sends A.contacts (hdlv2_ff_safety_one_list on), one heading and one list of all
  // eighteen (today's signs, this week's, the feeling lines), then one box of numbers by country. A block with no
  // number in it draws today's step, so the visitor never meets a box without a number.
  function ackInfoHtml(A, sym, mh, id) {
    var W = A.words;
    function items(rows, keys) {
      var out = '';
      for (var i = 0; i < rows.length; i++) if (!keys || keys.indexOf(rows[i].k) > -1) out += '<li>' + escHtml(rows[i].t) + '</li>';
      return out;
    }
    function list(lis) { return '<ul class="hdlw-ack-list">' + lis + '</ul>'; }
    // The server's words and the table's values, each escaped; a missing or empty part is left out. A number's digit
    // groups are joined by a no-break space so "116 123" never splits over two lines on a phone (plan 111, R1).
    function contactsBox(C) {
      function str(v) { return typeof v === 'string' && v !== ''; }
      if (!C || !Array.isArray(C.countries)) return '';
      var out = '';
      for (var i = 0; i < C.countries.length; i++) {
        var c = C.countries[i] || {}, lines = Array.isArray(c.lines) ? c.lines : [], rows = [];
        for (var j = 0; j < lines.length; j++) {
          if (lines[j] && str(lines[j].label) && str(lines[j].value)) rows.push(escHtml(lines[j].label) + ': <b>' + escHtml(lines[j].value).replace(/(\d) (?=\d)/g, '$1&nbsp;') + '</b>');
        }
        if (rows.length) out += '<p class="hdlw-callout-body">' + (str(c.title) ? '<b>' + escHtml(c.title) + '</b><br>' : '') + rows.join('<br>') + '</p>';
      }
      return out ? '<div class="hdlw-callout">' + (str(C.intro) ? '<p class="hdlw-callout-body">' + escHtml(C.intro) + '</p>' : '') + out
        + (str(C.other) ? '<p class="hdlw-callout-body">' + escHtml(C.other) + '</p>' : '') + '</div>' : '';
    }
    var box = contactsBox(A.contacts);
    var middle = box
      ? '<div class="hdlw-ack-group">'
        +   '<h3 class="hdlw-q-section">' + escHtml(W.info_today) + '</h3>' + list(items(sym, A.groups.today) + items(sym, A.groups.week) + items(mh, null))
        + '</div>' + box
      : '<div class="hdlw-ack-group">'
        +   '<h3 class="hdlw-q-section">' + escHtml(W.info_today) + '</h3>' + list(items(sym, A.groups.today))
        +   '<h3 class="hdlw-q-section">' + escHtml(W.info_week) + '</h3>' + list(items(sym, A.groups.week))
        + '</div>'
        + '<div class="hdlw-callout"><p class="hdlw-callout-body">' + ACK_TODAY_LINES.doctor + '</p></div>'
        + '<div class="hdlw-ack-group">'
        +   '<h3 class="hdlw-q-section">' + ACK_TODAY_LINES.feeling + '</h3>' + list(items(mh, null))
        + '</div>'
        + '<div class="hdlw-callout"><p class="hdlw-callout-body">' + ACK_TODAY_LINES.support + '</p></div>';
    return '<div class="hdlw-ack-info" lang="en">'
      + '<div class="hdlw-q-opener"><h2 class="hdlw-q-title">' + escHtml(W.info_title) + '</h2><div class="hdlw-q-rule"></div>'
      +   '<p class="hdlw-q-prompt">' + escHtml(W.info_line) + '</p></div>'
      + middle
      + '<div class="hdlw-fields" style="padding-top:0;">'
      +   '<button id="' + id + '-ack-go" type="button" class="hdlw-cta">' + escHtml(W.info_button) + '</button>'
      +   '<p class="hdlw-privacy">' + escHtml(W.info_small) + '</p>'
      + '</div></div>';
  }

  // Red is the status palette's error red and never the only signal (the bold weight, the star, "(required)").
  // An unticked Continue wears the form's own off look (.hdlw-cta:disabled) and does not light up on hover.
  // The information step's boxes drop the callout's teal rail for the neutral border. Its list keeps its bullets on a
  // host page that turns them off (altituding's style file: ol,ul,menu{list-style:none}); plan 111.
  function injectAckStyles() {
    if (document.getElementById('hdlw-ack-styles')) return;
    var s = document.createElement('style');
    s.id = 'hdlw-ack-styles';
    s.textContent = '.hdlw-ack{padding:18px 28px 0;font-family:' + B.body + ';}'
      + '.hdlw-ack-row{display:flex;align-items:flex-start;gap:10px;}'
      + '.hdlw-ack-row input{flex:none;width:20px;height:20px;margin:0;accent-color:var(--hdl-accent-deep,#004F59);cursor:pointer;}'
      + '.hdlw-ack-text{flex:1;min-width:0;}'
      + '.hdlw-ack-row label{font-size:13px;line-height:1.55;color:' + B.text + ';cursor:pointer;}'
      + '.hdlw-ack-key{color:#dc2626;font-weight:600;}'
      + '.hdlw-ack-star{color:#dc2626;font-weight:700;margin-left:3px;}'
      + '.hdlw-ack-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0;}'
      + '.hdlw-ack-more{margin:0 0 0 8px;padding:2px 0;background:none;border:0;font:inherit;font-size:13px;line-height:1.55;font-weight:600;color:var(--hdl-accent-deep,#004F59);cursor:pointer;text-decoration:underline;white-space:nowrap;}'
      + '.hdlw-ack-chev{display:inline-block;width:6px;height:6px;margin-left:7px;border-right:1.5px solid currentColor;border-bottom:1.5px solid currentColor;transform:translateY(-2px) rotate(45deg);transition:transform .15s;}'
      + '.hdlw-ack-more[aria-expanded="true"] .hdlw-ack-chev{transform:translateY(1px) rotate(-135deg);}'
      + '.hdlw-ack-more-text{margin:4px 0 0;font-size:13px;line-height:1.55;color:' + B.text + ';}'
      + '.hdlw-ack-err{margin:6px 0 0 30px;font-size:13px;line-height:1.55;color:#dc2626;}'
      + '.hdlw-cta[aria-disabled="true"]{opacity:0.6;cursor:default;}'
      + '.hdlw-cta[aria-disabled="true"]:hover{background:var(--hdl-accent-deep,#004F59);border-color:var(--hdl-accent-deep,#004F59);}'
      + '.hdlw-ack input:focus-visible,.hdlw-ack-more:focus-visible{outline:2px solid var(--hdl-accent,#3d8da0);outline-offset:2px;}'
      + '.hdlw-ack-info .hdlw-callout{border-left:1px solid ' + B.border + ';border-radius:3px;}'
      + '.hdlw-ack-group{padding:2px 28px 6px;}'
      + '.hdlw-ack-group .hdlw-q-section{margin:10px 0 6px;}'
      + '.hdlw-ack-list{margin:0;padding-left:18px;list-style:disc outside;font-family:' + B.body + ';font-size:13px;line-height:1.55;color:' + B.text + ';}'
      + '.hdlw-ack-list li{margin:0 0 3px;list-style:disc outside;}'
      + '.hdlw-ack-info .hdlw-callout-body+.hdlw-callout-body{margin-top:10px;}'
      + '@media (prefers-reduced-motion:reduce){.hdlw-ack-chev{transition:none;}}';
    document.head.appendChild(s);
  }

  // ---------- QUESTION DEFINITIONS ----------

  var QUESTIONS = {
    q3: {
      category: 'Fitness',
      title: 'Zone 2 Activity',
      text: 'How much steady, moderate-effort activity do you do in a typical week?',
      hint: 'Think: brisk walking, easy cycling, swimming at a comfortable pace, gardening \u2014 anything where you could hold a conversation but you\u2019re definitely moving.',
      opts: [
        { v:'a', t:'Almost none \u2014 I\u2019m mostly sedentary' },
        { v:'b', t:'About 30\u201360 minutes per week' },
        { v:'c', t:'About 1\u20132 hours per week' },
        { v:'d', t:'About 2\u20134 hours per week' },
        { v:'e', t:'More than 4 hours per week' }
      ]
    },
    q4: {
      category: 'Fitness',
      title: 'Cardiovascular Capacity',
      text: 'Imagine you\u2019re in a building with no lift. How would you handle climbing stairs?',
      cite: 'Stair climbing validated as a predictor of cardiovascular fitness (Peteiro et al., 2020 \u2014 94% sensitivity).',
      opts: [
        { v:'a', t:'One flight is difficult \u2014 I\u2019d need to stop and rest' },
        { v:'b', t:'I can walk up 2\u20133 flights but I\u2019d be noticeably out of breath' },
        { v:'c', t:'I can walk up 4\u20135 flights at a steady pace without stopping' },
        { v:'d', t:'I can walk up 5+ flights comfortably, or jog up 3\u20134 flights' },
        { v:'e', t:'I could run up 4\u20135 flights without significant difficulty' }
      ]
    },
    q5: {
      category: 'Fitness',
      title: 'Functional Strength',
      text: 'Imagine sitting cross-legged on the floor. How easily could you get back up to standing?',
      cite: 'Based on the Sitting-Rising Test (Dr Claudio Gil Ara\u00fajo). Each point scored reduced mortality risk by 21% over 6 years.',
      opts: [
        { v:'a', t:'I couldn\u2019t get down, or I\u2019d need someone to help me back up' },
        { v:'b', t:'I\u2019d need to use furniture or put both hands and a knee on the ground' },
        { v:'c', t:'I\u2019d use one hand or one knee for a bit of support' },
        { v:'d', t:'I could do it without support, but it takes effort' },
        { v:'e', t:'I can sit down and stand back up smoothly, no hands, no problem' }
      ]
    },
    q6: {
      category: 'Sleep',
      title: 'Sleep',
      text: 'On a typical night, how would you describe your sleep?',
      opts: [
        { v:'a', t:'Fewer than 5 hours, or I struggle most nights' },
        { v:'b', t:'About 5\u20136 hours, or I wake frequently and don\u2019t feel rested' },
        { v:'c', t:'About 6\u20137 hours, reasonable quality' },
        { v:'d', t:'About 7\u20138 hours, good quality \u2014 I usually wake feeling rested' },
        { v:'e', t:'I sleep 9+ hours but still feel tired' }
      ]
    },
    q7: {
      category: 'Lifestyle',
      title: 'Smoking',
      text: 'What\u2019s your smoking status?',
      opts: [
        { v:'a', t:'I smoke daily' },
        { v:'b', t:'I smoke occasionally or socially' },
        { v:'c', t:'I quit within the last 5 years' },
        { v:'d', t:'I quit more than 5 years ago' },
        { v:'e', t:'I\u2019ve never smoked (in last 10 years)' }
      ]
    },
    q8: {
      category: 'Mental Wellbeing',
      title: 'Social Connection',
      text: 'How often do you spend meaningful time with people you care about?',
      hint: 'In person, by phone, or video \u2014 not just social media or texting.',
      opts: [
        { v:'a', t:'Rarely \u2014 I feel isolated most of the time' },
        { v:'b', t:'Once or twice a month' },
        { v:'c', t:'About once a week' },
        { v:'d', t:'Several times a week' },
        { v:'e', t:'Daily \u2014 strong, regular connections' }
      ]
    },
    q9: {
      category: 'Nutrition',
      title: 'Diet Pattern',
      text: 'Which best describes your typical eating pattern?',
      opts: [
        { v:'a', t:'Mostly processed or fast food, very few vegetables' },
        { v:'b', t:'Mixed \u2014 some healthy meals, a lot of convenience food' },
        { v:'c', t:'Reasonably healthy \u2014 I cook most meals' },
        { v:'d', t:'Mostly whole foods, plenty of vegetables' },
        { v:'e', t:'Very clean \u2014 whole foods, diverse vegetables, minimal processed' }
      ]
    }
  };

  // v0.48.42 — the question pictures (DESIGN.md "## Motion"), shown when
  // hdlv2_ff_question_motion is on. Only drawn scenes are listed, so a question
  // without one shows nothing; tests/question-motion checks this against the files.
  var QUESTION_MOTION = {
    q3: { file: 'q3-zone2.svg', caption: 'Brisk walking' },
    q4: { file: 'q4-stairs.svg', caption: 'Climbing stairs' },
    q6: { file: 'q6-sleep.svg', caption: 'A night’s sleep' },
    q7: { file: 'q7-smoking.svg', caption: 'Smoking' },
    q8: { file: 'q8-social.svg', caption: 'Time together' },
    q9: { file: 'q9-diet.svg', caption: 'How you eat' }
  };

  // v0.48.43 — Q5's answers each carry a still pose (Matthew: "the animation in the choice
  // itself"), left of the answer text, flag on only; Q5 has no picture at the top.
  // v0.48.56 — Q4's five stair answers too (stopped on the rail … running up); Q4 keeps its top picture.
  // v0.48.57 — Q9's five plates (boxes … a ring of vegetables) are things, not actions: still: true draws
  // one plain picture with no hover pair; Q9 keeps its top picture.
  var OPTION_POSES = {
    q4: { a: 'q4-stairs-a.svg', b: 'q4-stairs-b.svg', c: 'q4-stairs-c.svg', d: 'q4-stairs-d.svg', e: 'q4-stairs-e.svg' },
    q5: { a: 'q5-floor-a.svg', b: 'q5-floor-b.svg', c: 'q5-floor-c.svg', d: 'q5-floor-d.svg', e: 'q5-floor-e.svg' },
    q9: { still: true, a: 'q9-plate-a.svg', b: 'q9-plate-b.svg', c: 'q9-plate-c.svg', d: 'q9-plate-d.svg', e: 'q9-plate-e.svg' }
  };

  // v0.48.45 — a Q5 pose gets up when its answer is hovered (mouse only, motion allowed). The file
  // plays once from load, even hidden, and a browser keeps one copy per address, so a plain swap
  // shows it already standing: each hover loads the moving file on a fresh address (&n=, never
  // repeated in the page) and shows it once loaded; the still stays until then. One small fetch per hover.
  var posePlays = 0;
  function playPose() {
    var row = this, cell = row.querySelector('.hdlw-opt-pose'), mv = cell && cell.querySelector('.hdlw-opt-pose-move');
    if (!mv) return;
    mv.onload = function () { if (row.matches(':hover')) row.classList.add('hdlw-opt-playing'); };
    mv.src = cell.getAttribute('data-move') + '&n=' + (++posePlays);
  }

  // Steps: q1, q2, q3, q4, q5, q6, q7, q8, q9, contact, result
  var STEP_COUNT = 11;
  // v0.48.80 (2f) — the eleven fields the nine questions fill, and how long this browser keeps them.
  var ANSWER_KEYS = ['q1_age','q1_sex','q2a','q2b','q3','q4','q5','q6','q7','q8','q9'];
  var RESUME_MS = 7 * 24 * 60 * 60 * 1000;

  // ---------- FONTS & BRAND ----------

  // v0.36.0 (Phase P) — editorial typography. Source Serif Pro for display
  // headings (matches STBY result-hero .hdlv2-s1-hero-title), Inter for body
  // and word eyebrows (matches .hdlv2-s1-stat-label), JetBrains Mono kept
  // only for tight numerical labels (step counter, MCQ option counters).
  function loadFonts() {
    if (document.getElementById('hdl-widget-fonts')) return;
    var link = document.createElement('link');
    link.id = 'hdl-widget-fonts';
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Source+Serif+Pro:wght@400;600;700&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap';
    document.head.appendChild(link);
  }

  // Brand tokens. v0.36.0 — added serif/mono families and the cream paper
  // surface lifted from the Stage 1 PDF mockup (mockups/v2-stage1-premium).
  var B = {
    serif:  "'Source Serif Pro',Georgia,serif",
    body:   "'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif",
    mono:   "'JetBrains Mono',ui-monospace,'SF Mono',Menlo,monospace",
    // Legacy alias kept for the result-page block which still references
    // B.heading. Source Serif Pro reads identically there.
    heading: "'Source Serif Pro',Georgia,serif",
    dark: '#1f2937', text: '#374151', muted: '#6b7280', hint: '#9ca3af',
    border: '#e4e6ea', bg: '#f8f9fb', surface: '#ffffff',
    cream: '#faf8f5', creamDeep: '#f4f0e8',
    teal: '#3d8da0', deepTeal: '#004F59', radius: '4px',
    green: '#10b981', coral: '#f59e0b'
  };

  // ---------- DERIVE ASSET BASE URL ----------

  function getAssetBase() {
    var scripts = document.getElementsByTagName('script');
    for (var i = scripts.length - 1; i >= 0; i--) {
      var src = scripts[i].src || '';
      if (src.indexOf('hdl-lead-magnet.js') !== -1) {
        return src.replace(/widget\/hdl-lead-magnet\.js.*$/, 'assets/images/silhouettes/');
      }
    }
    return '';
  }

  var IMG_BASE = getAssetBase();

  // v0.36.0 (Phase P) — Stage 1 PNG icons retired. The form is now a clean
  // editorial card; the q3/q4/q5 illustration spots that used to load
  // /assets/images/stage1-icons/*.png are replaced by italic citation
  // microcopy (`q.cite`) sitting under each question prompt. The PNG files
  // remain on disk for compatibility but nothing references them.

  // v0.48.80 (2f), v0.48.91 (plan 7, F12) — the carry-on choice screen (hdlv2_ff_stage1_resume) is
  // drawn with the question screen's own classes; only its text button needs a rule. Its own style tag, added
  // only when the choice shows, so the editorial block stays as it was.
  function injectResumeStyles() {
    if (document.getElementById('hdl-resume-style')) return;
    var s = document.createElement('style');
    s.id = 'hdl-resume-style';
    s.textContent = '.hdlw-resume-again{display:block;margin:10px auto 0;background:none;border:0;padding:6px 0;font-family:' + B.body + ';font-size:13px;font-weight:600;color:' + B.dark + ';text-decoration:underline;cursor:pointer;}'
      + '.hdlw-resume-again:focus-visible{outline:2px solid var(--hdl-accent,#3d8da0);outline-offset:2px;}';
    document.head.appendChild(s);
  }

  // v0.48.42 — the question pictures' rules, injected only when the flag is on,
  // so the editorial block above stays byte-identical with it off.

  function injectMotionStyles() {
    if (document.getElementById('hdl-motion-style')) return;
    var s = document.createElement('style');
    s.id = 'hdl-motion-style';
    s.textContent = '.hdlw-q-motion{margin:0 0 20px;padding-top:4px;display:flex;flex-direction:column;align-items:flex-start;gap:8px}'
      + '.hdlw-q-motion img{width:96px;height:96px;border-radius:50%;background:#f8f9fb;display:block}'
      + '.hdlw-q-motion figcaption{font-family:' + B.body + ';font-size:13px;line-height:1.3;color:' + B.muted + ';margin:0}'
      + '.hdlw-opt.hdlw-opt-posed{grid-template-columns:26px 40px 1fr;align-items:center}'
      + '.hdlw-opt-pose{width:40px;height:40px;border-radius:50%;background:#f8f9fb;display:block}'
      + '.hdlw-opt-pose img{width:100%;height:100%;display:block}.hdlw-opt-pose .hdlw-opt-pose-move{display:none}'
      + '@media (max-width:480px){.hdlw-q-motion{margin:0 0 16px}.hdlw-q-motion img{width:80px;height:80px}'
      + '.hdlw-opt.hdlw-opt-posed{grid-template-columns:26px 36px 1fr}.hdlw-opt-pose{width:36px;height:36px}}'
      + '@media (hover: hover) and (prefers-reduced-motion: no-preference){.hdlw-opt-playing .hdlw-opt-pose-still{display:none}.hdlw-opt-playing .hdlw-opt-pose-move{display:block}}';
    document.head.appendChild(s);
  }

  // ---------- INVITE MODE ----------

  function getInviteToken() {
    try { return new URLSearchParams(window.location.search).get('invite') || ''; }
    catch (e) { return ''; }
  }

  // v0.36.0 (Phase P) — single editorial style block injected once per page.
  // The widget runs sandboxed on third-party sites, so we keep every selector
  // namespaced under .hdlw-* (form) and .hdlw-r-* (result, defined inline by
  // renderResult). No global CSS leaks. The style block is intentionally
  // verbose so render functions stay tiny class-based templates.
  function injectEditorialStyles() {
    if (document.getElementById('hdl-spin-style')) return;
    var s = document.createElement('style');
    s.id = 'hdl-spin-style';
    s.textContent = ''
      + '@keyframes hdlspin{to{transform:rotate(360deg)}}'
      // ----- Outer shell + cream paper card -----
      + '.hdlw-shell{position:relative;font-family:' + B.body + ';max-width:480px;margin:0 auto;}'
      + '.hdlw-card{background:' + B.cream + ';background-image:radial-gradient(circle at 0% 100%,rgba(61,141,160,0.05) 0%,transparent 50%),radial-gradient(circle at 100% 0%,rgba(0,79,89,0.035) 0%,transparent 45%);background-repeat:no-repeat;border:1px solid ' + B.border + ';border-radius:' + B.radius + ';box-shadow:0 6px 32px rgba(0,0,0,0.08);overflow:hidden;color:' + B.dark + ';display:flex;flex-direction:column;}'
      // ----- Hairline progress + header strip -----
      + '.hdlw-progress{height:2px;background:' + B.border + ';position:relative;}'
      + '.hdlw-progress-bar{position:absolute;left:0;top:0;bottom:0;background:var(--hdl-accent,#3d8da0);transition:width 0.4s ease;}'
      + '.hdlw-header{display:flex;justify-content:space-between;align-items:center;padding:16px 28px 14px;border-bottom:1px solid ' + B.border + ';}'
      + '.hdlw-eyebrow{font-family:' + B.body + ';font-size:10px;color:var(--hdl-accent-deep,#004F59);letter-spacing:0.14em;text-transform:uppercase;font-weight:600;display:flex;align-items:center;gap:8px;}'
      + '.hdlw-eyebrow::before{content:"";width:16px;height:1px;background:var(--hdl-accent-deep,#004F59);display:inline-block;}'
      + '.hdlw-step{font-family:' + B.mono + ';font-size:9px;color:' + B.muted + ';letter-spacing:0.16em;text-transform:uppercase;}'
      + '.hdlw-step b{color:var(--hdl-accent-deep,#004F59);font-weight:600;font-style:normal;}'
      // ----- Section opener (eyebrow + Source Serif Pro title + rule + prompt) -----
      + '.hdlw-q-opener{padding:24px 28px 14px;}'
      + '.hdlw-q-section{font-family:' + B.body + ';font-size:10.5px;color:' + B.muted + ';letter-spacing:0.12em;text-transform:uppercase;margin:0 0 8px;font-weight:600;}'
      + '.hdlw-q-title{font-family:' + B.serif + ';font-weight:600;font-size:24px;line-height:1.1;color:var(--hdl-accent-deep,#004F59);letter-spacing:-0.02em;margin:0;}'
      + '.hdlw-q-rule{width:36px;height:2px;background:var(--hdl-accent,#3d8da0);margin:12px 0 14px;}'
      + '.hdlw-q-prompt{font-family:' + B.body + ';font-size:14px;line-height:1.55;color:' + B.text + ';margin:0 0 8px;}'
      + '.hdlw-q-hint{font-family:' + B.body + ';font-size:12.5px;line-height:1.55;color:' + B.muted + ';margin:4px 0 0;font-style:italic;}'
      + '.hdlw-q-cite{font-family:' + B.body + ';font-size:11px;color:' + B.muted + ';letter-spacing:0.01em;margin:12px 0 0;line-height:1.55;font-style:italic;}'
      // ----- MCQ options (mono numerals 01-05, border-left accent) -----
      + '.hdlw-opts{padding:8px 28px 22px;display:flex;flex-direction:column;gap:6px;}'
      + '.hdlw-opt{display:grid;grid-template-columns:26px 1fr;gap:12px;align-items:baseline;padding:12px 14px 12px 12px;background:' + B.surface + ';border:1px solid ' + B.border + ';border-left:2px solid transparent;border-radius:2px;cursor:pointer;transition:border-color 0.15s,background 0.15s;}'
      + '.hdlw-opt:hover{border-color:#d1d5db;border-left-color:var(--hdl-accent,#3d8da0);}'
      + '.hdlw-opt.hdlw-selected{border-left-color:var(--hdl-accent,#3d8da0);background:rgba(61,141,160,0.05);}'
      + '.hdlw-opt-num{font-family:' + B.mono + ';font-size:9.5px;color:var(--hdl-accent,#3d8da0);letter-spacing:0.1em;font-weight:500;line-height:1.6;padding-top:2px;}'
      + '.hdlw-opt.hdlw-selected .hdlw-opt-num{color:var(--hdl-accent-deep,#004F59);font-weight:600;}'
      + '.hdlw-opt-text{font-family:' + B.body + ';font-size:13.5px;color:' + B.text + ';line-height:1.5;}'
      + '.hdlw-opt.hdlw-selected .hdlw-opt-text{color:' + B.dark + ';font-weight:500;}'
      // ----- Q1 fields + sex selector -----
      + '.hdlw-fields{padding:4px 28px 22px;}'
      + '.hdlw-field{margin-bottom:16px;}'
      + '.hdlw-field-label{font-family:' + B.body + ';font-size:10.5px;color:' + B.muted + ';letter-spacing:0.1em;text-transform:uppercase;margin:0 0 8px;display:block;font-weight:600;}'
      + '.hdlw-field-input{width:100%;padding:12px 14px;background:' + B.surface + ';border:1px solid ' + B.border + ';border-radius:2px;font-family:' + B.body + ';font-size:16px;color:' + B.dark + ';box-sizing:border-box;transition:border-color 0.15s;}' /* v0.46.21 (QA F14) 14px->16px: <16px makes iOS Safari auto-zoom on focus */
      + '.hdlw-field-input:focus{outline:none;border-color:var(--hdl-accent,#3d8da0);}'
      + '.hdlw-field-foot{font-family:' + B.body + ';font-size:11px;color:' + B.muted + ';margin:4px 0 0;}'
      + '.hdlw-field-locked{display:block;padding:12px 14px;background:' + B.creamDeep + ';border:1px solid ' + B.border + ';border-radius:2px;font-family:' + B.body + ';font-size:13.5px;color:' + B.muted + ';}'
      + '.hdlw-sex-row{display:grid;grid-template-columns:1fr 1fr;gap:8px;}'
      + '.hdlw-sex-opt{background:' + B.surface + ';border:1px solid ' + B.border + ';border-left:2px solid transparent;padding:13px;text-align:center;cursor:pointer;font-family:' + B.body + ';font-size:13.5px;font-weight:500;color:' + B.text + ';border-radius:2px;transition:border-color 0.15s,background 0.15s;}'
      + '.hdlw-sex-opt:hover{border-color:#d1d5db;}'
      + '.hdlw-sex-opt.hdlw-selected{border-left-color:var(--hdl-accent,#3d8da0);background:rgba(61,141,160,0.05);color:' + B.dark + ';}'
      // ----- Primary CTA (Inter weight 600, no rounded pill) -----
      + '.hdlw-cta{display:block;width:100%;padding:14px 24px;background:var(--hdl-accent-deep,#004F59);color:#fff;border:1px solid var(--hdl-accent-deep,#004F59);border-radius:2px;font-family:' + B.body + ';font-size:13.5px;font-weight:600;letter-spacing:0.04em;cursor:pointer;text-align:center;transition:background 0.15s;margin-top:12px;}'
      + '.hdlw-cta:hover{background:var(--hdl-accent,#3d8da0);border-color:var(--hdl-accent,#3d8da0);}'
      + '.hdlw-cta:disabled{opacity:0.6;cursor:default;}'
      // ----- Q2 silhouettes (no halos, thin teal underline on selection) -----
      + '.hdlw-sil-strip{padding:6px 24px 14px;display:flex;gap:4px;justify-content:space-between;}'
      + '.hdlw-sil{flex:1;text-align:center;cursor:pointer;padding:10px 4px 6px;border-bottom:2px solid transparent;transition:background 0.15s,border-color 0.15s;border-radius:2px 2px 0 0;}'
      + '.hdlw-sil:hover{background:rgba(61,141,160,0.04);}'
      + '.hdlw-sil.hdlw-selected{border-bottom-color:var(--hdl-accent,#3d8da0);background:rgba(61,141,160,0.04);}'
      + '.hdlw-sil img{width:38px;height:auto;display:block;margin:0 auto 6px;filter:grayscale(0.3);}'
      + '.hdlw-sil.hdlw-selected img{filter:none;}'
      + '.hdlw-sil-label{font-family:' + B.body + ';font-size:9px;color:' + B.muted + ';letter-spacing:0.08em;text-transform:uppercase;font-weight:600;line-height:1.3;}'
      + '.hdlw-sil.hdlw-selected .hdlw-sil-label{color:var(--hdl-accent-deep,#004F59);}'
      // ----- Q2b fat distribution -----
      + '.hdlw-q2b{margin:0 28px 18px;padding-top:16px;border-top:1px dashed ' + B.border + ';}'
      + '.hdlw-q2b-title{font-family:' + B.body + ';font-size:12.5px;color:' + B.text + ';margin:0 0 4px;font-weight:500;}'
      + '.hdlw-q2b-hint{font-family:' + B.body + ';font-size:11.5px;color:' + B.muted + ';margin:0 0 12px;font-style:italic;}'
      + '.hdlw-fat-row{display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;}'
      + '.hdlw-fat{background:' + B.surface + ';border:1px solid ' + B.border + ';border-left:2px solid transparent;padding:12px 6px;text-align:center;cursor:pointer;border-radius:2px;transition:border-color 0.15s,background 0.15s;}'
      + '.hdlw-fat:hover{border-color:#d1d5db;}'
      + '.hdlw-fat.hdlw-selected{border-left-color:var(--hdl-accent,#3d8da0);background:rgba(61,141,160,0.05);}'
      + '.hdlw-fat img{width:34px;height:auto;display:block;margin:0 auto 6px;filter:grayscale(0.3);}'
      + '.hdlw-fat.hdlw-selected img{filter:none;}'
      + '.hdlw-fat-label{font-family:' + B.body + ';font-size:11.5px;color:' + B.text + ';font-weight:500;margin:0;line-height:1.3;}'
      + '.hdlw-fat.hdlw-selected .hdlw-fat-label{color:' + B.dark + ';}'
      // ----- Contact callout (replaces shield SVG) -----
      + '.hdlw-callout{margin:6px 28px 16px;background:' + B.surface + ';border-left:3px solid var(--hdl-accent,#3d8da0);padding:14px 18px;border-radius:0 3px 3px 0;border-top:1px solid ' + B.border + ';border-right:1px solid ' + B.border + ';border-bottom:1px solid ' + B.border + ';}'
      + '.hdlw-callout-label{font-family:' + B.body + ';font-weight:600;font-size:10.5px;color:var(--hdl-accent-deep,#004F59);letter-spacing:0.12em;text-transform:uppercase;margin:0 0 6px;}'
      + '.hdlw-callout-body{font-family:' + B.body + ';font-size:12.5px;line-height:1.55;color:' + B.text + ';margin:0;}'
      + '.hdlw-callout-body b{color:var(--hdl-accent-deep,#004F59);font-weight:600;font-style:normal;}'
      + '.hdlw-privacy{font-family:' + B.body + ';font-size:11px;color:' + B.hint + ';text-align:center;letter-spacing:0.02em;margin:14px 0 0;line-height:1.5;}'
      + '.hdlw-privacy b{color:var(--hdl-accent-deep,#004F59);font-weight:500;font-style:normal;}'
      // ----- Practitioner footer (every form card, shape-aware logo) -----
      // v0.36.12 — stacked left layout: logo on top, practitioner name in the
      // middle, "Powered by HealthDataLab" at the bottom. All anchored to the
      // left edge. Previous layout was a 3-column grid (logo+name | spacer |
      // powered-by right-aligned).
      + '.hdlw-footer{border-top:1px solid ' + B.border + ';padding:14px 24px;background:rgba(244,240,232,0.4);display:flex;flex-direction:column;align-items:flex-start;gap:8px;}'
      + '.hdlw-prac-text{margin:0;}'
      + '.hdlw-prac-overline{font-family:' + B.body + ';font-size:9px;color:' + B.hint + ';letter-spacing:0.12em;text-transform:uppercase;font-weight:600;margin:0;line-height:1.2;}'
      + '.hdlw-prac-name{font-family:' + B.body + ';font-weight:600;font-size:12.5px;color:var(--hdl-accent-deep,#004F59);margin:1px 0 0;line-height:1.2;}'
      + '.hdlw-powered{font-family:' + B.body + ';font-size:9.5px;color:' + B.hint + ';letter-spacing:0.1em;text-transform:uppercase;font-weight:500;text-align:left;}'
      + '.hdlw-powered b{color:var(--hdl-accent-deep,#004F59);font-weight:500;font-style:normal;}'
      // ----- Shape-aware logo container -----
      + '.hdlw-logo{background:#fff;border:1px solid ' + B.border + ';flex-shrink:0;display:flex;align-items:center;justify-content:center;overflow:hidden;box-sizing:border-box;}'
      + '.hdlw-logo[data-shape="square"]{width:36px;height:36px;border-radius:50%;padding:5px;}'
      + '.hdlw-logo[data-shape="wordmark"]{height:32px;padding:4px 10px;border-radius:6px;}'
      + '.hdlw-logo[data-shape="tall"]{height:36px;padding:3px 6px;border-radius:4px;}'
      + '.hdlw-logo img{max-width:100%;max-height:100%;width:auto;height:auto;display:block;object-fit:contain;}'
      // ----- Top-corner nav arrows (kept from prior version, restyled) -----
      + '.hdlw-nav{position:absolute;top:8px;width:26px;height:26px;display:none;align-items:center;justify-content:center;background:transparent;border:none;border-radius:50%;cursor:pointer;font-size:18px;line-height:1;font-family:inherit;padding:0;transition:background 0.15s,color 0.15s;z-index:2;}'
      + '.hdlw-nav-prev{left:6px;}'
      + '.hdlw-nav-next{right:6px;}'
      + '.hdlw-nav:hover{background:rgba(61,141,160,0.08);}'
      + '.hdlw-nav:disabled{cursor:default;color:#cbd5e1 !important;}'
      // ----- Spinner card + invite-error card -----
      + '.hdlw-spin-card{font-family:' + B.body + ';max-width:480px;margin:0 auto;border:1px solid ' + B.border + ';border-radius:' + B.radius + ';overflow:hidden;background:' + B.cream + ';box-shadow:0 6px 32px rgba(0,0,0,0.08);padding:60px 28px;text-align:center;}'
      + '.hdlw-spin-dot{width:36px;height:36px;border:3px solid ' + B.border + ';border-top-color:var(--hdl-accent,#3d8da0);border-radius:50%;margin:0 auto 16px;animation:hdlspin 0.8s linear infinite;}'
      + '.hdlw-spin-text{font-family:' + B.body + ';font-size:13px;color:' + B.muted + ';margin:0;letter-spacing:0.04em;}'
      + '.hdlw-error-card{font-family:' + B.body + ';max-width:480px;margin:0 auto;border:1px solid ' + B.border + ';border-radius:' + B.radius + ';background:' + B.cream + ';box-shadow:0 6px 32px rgba(0,0,0,0.08);padding:48px 32px;text-align:center;}'
      + '.hdlw-error-eyebrow{font-family:' + B.body + ';font-size:10px;color:#dc2626;letter-spacing:0.18em;text-transform:uppercase;font-weight:600;margin:0 0 10px;}'
      + '.hdlw-error-title{font-family:' + B.serif + ';margin:0 0 8px;font-size:22px;font-weight:600;color:var(--hdl-accent-deep,#004F59);letter-spacing:-0.01em;line-height:1.15;}'
      + '.hdlw-error-msg{font-family:' + B.body + ';font-size:13.5px;color:' + B.text + ';margin:0;line-height:1.55;}'
      + '.hdlw-locked-price{font-family:' + B.body + ';font-size:15px;font-weight:600;color:' + B.text + ';margin:0 0 8px;}'
      // ----- v0.47.85 paid-mode locked panel (reuses the error card) -----
      + '.hdlw-locked .hdlw-logo{margin:0 auto 18px;}'
      // v0.47.91 — the frame hugs the logo instead of spanning the card, and a
      // wordmark is drawn naked like the result footer (no box inside a box).
      + '.hdlw-locked .hdlw-logo:not([data-shape="square"]){width:fit-content;}'
      + '.hdlw-locked .hdlw-logo[data-shape="wordmark"]{background:transparent;border:0;padding:0;}'
      + '.hdlw-locked .hdlw-error-eyebrow{color:var(--hdl-accent,#3d8da0);}'
      + '.hdlw-buy{display:inline-block;margin-top:22px;padding:12px 28px;background:#004F59;color:#fff;border:1px solid #004F59;border-radius:999px;font-family:' + B.body + ';font-size:14px;font-weight:600;text-decoration:none;transition:background .15s ease;}'
      + '.hdlw-buy:hover{background:#003a42;border-color:#003a42;}'
      + '.hdlw-buy:focus-visible{outline:2px solid var(--hdl-accent,#3d8da0);outline-offset:3px;}'
      // ----- Result-page logo override -----
      // The renderResult inline block emits .hdlw-r-prac-foot-logo as a 42px
      // circle (object-fit:cover) which crops wordmarks. v0.36.0 retires
      // that class in favour of the shape-aware .hdlw-logo placed inside
      // .hdlw-r-prac-foot-left, so the new render path uses the same rules
      // as every other surface. Legacy class kept as a no-op for any page
      // that still has cached HTML — width:auto + max-* lets the browser
      // hand off to the inner .hdlw-logo sizing.
      // v0.36.14 — scope result-footer logo overrides to .hdlw-r-prac-foot
      // (the .hdlw-r-prac-foot-left flex wrapper is retired). Strip the white
      // container (bg/border/padding) so the wordmark renders naked on the
      // page background. Square avatars bump up to 48px since they're now
      // anchoring the practitioner identity block without a chip behind them.
      + '.hdlw-r-prac-foot .hdlw-logo{background:transparent;border:0;padding:0;}'
      + '.hdlw-r-prac-foot .hdlw-logo[data-shape="square"]{width:48px;height:48px;border-radius:50%;}'
      + '.hdlw-r-prac-foot .hdlw-logo[data-shape="tall"]{height:46px;}'
      + '.hdlw-r-prac-foot .hdlw-logo[data-shape="wordmark"]{height:38px;}'
      // ----- v0.43.0 front-door safety screen (checkbox rows) -----
      + '.hdlw-sfx-opt{grid-template-columns:24px 1fr;align-items:center;}'
      + '.hdlw-sfx-box{width:16px;height:16px;border:1.5px solid #cbd5e1;border-radius:3px;background:#fff;position:relative;flex-shrink:0;transition:background 0.15s,border-color 0.15s;}'
      + '.hdlw-sfx-opt:hover .hdlw-sfx-box{border-color:var(--hdl-accent,#3d8da0);}'
      + '.hdlw-sfx-opt.hdlw-selected .hdlw-sfx-box{background:var(--hdl-accent,#3d8da0);border-color:var(--hdl-accent,#3d8da0);}'
      + '.hdlw-sfx-opt.hdlw-selected .hdlw-sfx-box::after{content:"";position:absolute;left:5px;top:2px;width:4px;height:8px;border:solid #fff;border-width:0 2px 2px 0;transform:rotate(45deg);}'
      + '.hdlw-sfx-none{margin-top:6px;}'
      // v0.45.2 — stacked sections, each list 2-up. "A quick safety check"
      // then "How you’ve been feeling", each opener full-width above its own
      // 2-up checklist. Removes the long-vs-short dead space and the old 168px
      // header-align magic number. renderSafetyScreen still widens the shell to
      // 880px for the grid and restores it on exit (sfxContinue); collapses to
      // one column under 720px (phones / narrow embeds).
      + '.hdlw-sfx-grid{padding:8px 28px 22px;display:grid;grid-template-columns:1fr 1fr;gap:6px;}'
      + '.hdlw-sfx-grid .hdlw-sfx-none{grid-column:1 / -1;}'
      + '.hdlw-sfx-sec + .hdlw-sfx-sec .hdlw-q-opener{padding-top:6px;}'
      + '@media (max-width:720px){.hdlw-sfx-grid{grid-template-columns:1fr;}}';
    document.head.appendChild(s);
  }

  function showSpinner(el) {
    loadFonts();
    injectEditorialStyles();
    el.innerHTML = '<div class="hdlw-shell"><div class="hdlw-spin-card">'
      + '<div class="hdlw-spin-dot"></div>'
      + '<p class="hdlw-spin-text">Loading your assessment…</p>'
      + '</div></div>';
  }

  // paid (v0.47.85): the page sells the report, so say plainly what happened
  // to the link and offer the way to get a new one.
  // isLink (plan 58): a Healthspan Timeline link came from a person, not a sale:
  // ask them for a new one, whatever the page sells.
  function showInviteError(el, reason, paid, publicCfg, isLink) {
    loadFonts();
    injectEditorialStyles();
    var title = reason === 'expired' ? 'This link has expired' : reason === 'completed' ? 'Assessment already completed' : 'Invalid link';
    var msg   = reason === 'expired' ? 'Please contact your practitioner for a new assessment link.' : reason === 'completed' ? 'This assessment link has already been used.' : 'This assessment link is not valid.';
    if (isLink) {
      title = reason === 'expired' ? 'This link has run out' : reason === 'completed' ? 'This link has already been used' : 'This link is no longer in use';
      msg   = reason === 'expired' ? 'A link like this works for a few days, and this one is past its date. Ask the person who sent it to you for a new one.'
            : reason === 'completed' ? 'A link like this opens the check once. If you want to do it again, ask the person who sent it to you for a new one.'
            : 'Ask the person who sent it to you for a new one.';
    } else if (paid) {
      title = reason === 'expired' ? 'This link has run out' : reason === 'completed' ? 'This link has already been used' : 'This link is not valid';
      msg   = reason === 'expired' ? 'A personal link works for a limited time and this one is past its date. To take the report, buy a new one.'
            : reason === 'completed' ? 'A personal link opens the report once, and this one has been used. To take it again, buy a new one.'
            : 'Check that you opened the whole link from your email. If it still does not work, you can buy the report here.';
    }
    el.innerHTML = '<div class="hdlw-shell"><div class="hdlw-error-card">'
      + '<p class="hdlw-error-eyebrow">' + (isLink ? 'Personal link' : 'Assessment link') + '</p>'
      + '<h3 class="hdlw-error-title">' + title + '</h3>'
      + '<p class="hdlw-error-msg">' + msg + '</p>'
      + (paid && !isLink ? buyLink(el, publicCfg) : '')
      + '</div></div>';
  }

  // ---------- PAID MODE (v0.47.85) ----------

  // Which screen a widget shows. Pure, so the test suite can run it as is.
  // 'retry' = the link check itself did not answer (a limit, the network):
  // that says nothing about the link, so it must never read as a bad one.
  function accessScreen(hasToken, verify, paidAttr, publicCfg) {
    if (hasToken) {
      if (!verify || verify.code) return 'retry';
      return verify.valid ? 'questions' : 'error';
    }
    if (paidAttr || (publicCfg && publicCfg.access_mode === 'paid')) return 'locked';
    return 'questions';
  }

  // What to tell someone whose answers did not reach the server. Pure.
  // status is the reply's HTTP status, 0 when the request itself failed.
  // Send again is offered only where the same answers can get through on a
  // second try (a limit, a server fault, the network), never for a refusal
  // of the answers themselves.
  function notSaved(body, hasLink, status) {
    body = body || {};
    if (body.code === 'ticket_required') {
      return { head: 'Your personal link did not work', msg: body.message || 'Your answers were not saved.', again: false };
    }
    if (status && status !== 429 && status < 500) {
      return {
        head: 'Your answers were not saved',
        msg: (body.message || 'These answers could not be accepted.')
          + (hasLink ? ' Please open your personal link again and enter your details again.' : ' Please reload this page and enter your details again.'),
        again: false
      };
    }
    var mins = body.retry_after ? Math.ceil(body.retry_after / 60) : 0;
    var msg = mins
      ? 'Too many answers have come from your network in the last hour. Please send again in ' + mins + (mins === 1 ? ' minute.' : ' minutes.')
      : (body.message || 'We could not reach the server. Check your connection, then send again.');
    if (hasLink && !/link still works/i.test(msg)) msg += ' Your personal link still works.';
    return { head: 'Your answers are not saved yet', msg: msg + ' Keep this page open.', again: true };
  }

  // The holding address for this embed: the built-in one only for the live
  // API (a test embed never posts to the production list), or the test
  // page's override. Pure apart from reading the override.
  function holdUrlFor(apiUrl) {
    if (typeof window !== 'undefined' && window.HDLW_HOLD_URL) return String(window.HDLW_HOLD_URL);
    return /^https:\/\/healthdatalab\.net\//.test(apiUrl || '') ? HOLD_URL_DEFAULT : '';
  }

  // Keep the answers on the holding list? Only for a server that is busy,
  // limited, faulty or silent (status 0), never for a refusal of the answers
  // themselves, never with a personal link, never without a holding address.
  function shouldHold(status, body, hasInvite, holdUrl) {
    if (hasInvite || !holdUrl) return false;
    if (body && body.code === 'server_busy') return true;
    return status === 0 || status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
  }

  function heldCopy() {
    return {
      head: 'We\u2019ve got your answers',
      msg: 'Our server is busy right now, so we have kept them safe. Your report will follow by email, usually within a few hours. You can close this page.'
    };
  }

  // The link check was stopped by a limit or the network. No Buy here: the
  // link may be perfectly good.
  function showLinkRetry(el) {
    loadFonts();
    injectEditorialStyles();
    el.innerHTML = '<div class="hdlw-shell"><div class="hdlw-error-card hdlw-locked">'
      + '<p class="hdlw-error-eyebrow">Assessment link</p>'
      + '<h3 class="hdlw-error-title">We could not check your link just now</h3>'
      + '<p class="hdlw-error-msg">Nothing is wrong with your link. Please try again shortly.</p>'
      + '<a class="hdlw-buy" href="' + escHtml(window.location.href) + '">Try again</a>'
      + '</div></div>';
  }

  // The Buy button is only ever drawn for an https: address.
  function safeBuyUrl(url) {
    return (typeof url === 'string' && /^https:\/\//i.test(url)) ? url : '';
  }

  // v0.48.77 (2c) — the result page's Full Report button (hdlv2_ff_result_offer). The band's page
  // comes from the server (HDLV2_Offer::result_offer_fields); the visitor's e-mail rides in the
  // fragment, as on the e-mail's link, when it passes the Altituding page's own check. No https
  // address, no offer: the card keeps its thank-you words.
  // v0.48.85 (plan 2k): `pass` is the browser pass from this browser's own lead reply; it rides beside the
  // e-mail (the buying page needs both) and is kept in a variable only, never in storage.
  function resultOfferHref(offer, band, email, pass) {
    var url = safeBuyUrl(offer && offer.band_urls ? offer.band_urls[band] : '');
    if (!url) return '';
    var good = typeof email === 'string' && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    if (!good) return url;
    var own = typeof pass === 'string' && /^b\d{10}\.[a-f0-9]{64}$/.test(pass) ? '&own=' + pass : '';
    return url + '#email=' + encodeURIComponent(email) + own;
  }

  // v0.48.85 (plan 2k) — the lead reply arrives after the result is drawn: the button that holds the
  // offer address gets the pass. Nothing happens when no button was drawn or the pass is not well shaped.
  // v0.49.37 (plan 118; hdlv2_ff_stage1_email_only) — the shop's free check ends on this card: the result goes by
  // e-mail only, so it holds no number, gauge, film or price. The status line and the hidden thank-you are the ids
  // renderResult's save already reports into (Sending, Send again, held, then the thank-you).
  function emailOnlyCardHtml(name, email, againUrl, esc, id) {
    var first = String(name || '').split(/\s+/)[0];
    var again = safeBuyUrl(againUrl);
    return '<style>.hdlw-r-email-only .hdlw-r-thanks-body{margin:0 0 10px;}.hdlw-r-email-only strong{word-break:break-all;color:#111;}'
      + '.hdlw-r-email-only a.hdlw-r-again-link{color:inherit;font-weight:600;text-decoration:underline;}</style>'
      + '<div class="hdlw-r"><div class="hdlw-r-card hdlw-r-email-only">'
      + '<div id="' + id + '-status" class="hdlw-r-status" role="status" aria-live="polite">Sending your answers\u2026</div>'
      + '<div id="' + id + '-thanks" hidden>'
      +   '<h2 class="hdlw-r-thanks-headline">Thank you' + (first && first.indexOf('@') < 0 ? ', ' + esc(first) : '') + '.</h2>'
      +   '<p class="hdlw-r-thanks-body">Your results are on their way to your inbox. We sent them to <strong>' + esc(email) + '</strong>; they usually arrive within a few minutes.</p>'
      +   '<p class="hdlw-r-thanks-body">Not there? Look in your spam or promotions folder.</p>'
      +   (again ? '<p class="hdlw-r-thanks-body"><a class="hdlw-r-again-link" href="' + esc(again) + '">Use another e-mail address</a></p>' : '')
      + '</div></div></div>';
  }

  function withBuyPass(root, href, pass) {
    if (!href || typeof pass !== 'string' || !/^b\d{10}\.[a-f0-9]{64}$/.test(pass) || href.indexOf('#email=') < 0) return;
    var links = root.querySelectorAll('a');
    for (var i = 0; i < links.length; i++) {
      if (links[i].getAttribute('href') === href) links[i].setAttribute('href', href + '&own=' + pass);
    }
  }

  // The thank-you card's words when the offer shows: the Stage 1 e-mail's (v44), in its order.
  // v0.49.16 (plan 22; hdlv2_ff_stage1_result_words) — words: Matthew's heading, two lines and button from his
  // drawing of 26 Nov in place of the first three lines; the rest of the card is unchanged.
  function resultOfferHtml(offer, href, esc, email, canRestart, words) {
    // The address line only when the Buy link carries it (then Stripe locks it). "Start again" names this page (an
    // empty href would follow Altituding's <base href="/"> home) and never shows on a ticket: it would reload a used link.
    var again = canRestart && typeof location !== 'undefined' ? String(location.href).split('#')[0] : '';
    var locked = email && String(href).indexOf('#email=') >= 0;
    return ( words
        ? '<h2 class="hdlw-r-thanks-headline">\u2026 but why?</h2>'
        + '<p><strong>Your number shows where you\u2019re heading. Not why.</strong></p>'
        + '<p>Without the why, any change is a guess. Your Full Longevity Report shows what\u2019s driving your number and where to focus first.</p>'
        : '<h2 class="hdlw-r-thanks-headline">Do you know what is creating your number?</h2>'
        + '<p>On its own, a number changes nothing.</p>'
        + '<p>The Full Report shows what pulls yours up and what pulls it down.</p>'
        + '<p>Advice online is written for everyone. This is written about you.</p>' )
      // Gate row F25: Stripe locks this address, so show it before Buy; "Start again" reloads the questions.
      + ( locked ? '<p class="hdlw-r-offer-email">Your Full Report will be sent to <strong>' + esc(email) + '</strong>.'
          + ( canRestart ? ' Not your address? <a href="' + esc(again) + '">Start again</a>' : '' ) + '</p>' : '' )
      + '<div class="hdlw-r-buttons" style="margin:22px 0;">'
      +   '<a class="hdlw-r-btn-primary" href="' + esc(href) + '">' + ( words ? 'Show me what\u2019s driving my number' : 'Yes, give me access to my Full Report' ) + '</a>'
      +   '<p class="hdlw-r-price">For a small investment of ' + esc(offer.today) + '.</p>'
      + '</div>'
      + '<p class="hdlw-r-offer-note"><strong>Important:</strong> this number is an estimate. No test can measure anyone\'s exact rate of ageing. Use it like a compass, not a GPS: a direction and a place to start.</p>'
      + '<p class="hdlw-r-offer-quote"><strong>From you, a few decades on:</strong> Thank you for doing this when you did. I\'m so glad I\'m not the one sitting out of things. I\'m so glad I\'m not the one everyone has to help. You started early, and I\'m the one who got to enjoy it.</p>'
      + '<p>None of this replaces your doctor. Keep them in the loop.</p>'
      + '<p>Your free report is on its way to your inbox.</p>';
  }

  function buyLink(el, publicCfg) {
    var url = safeBuyUrl((publicCfg && publicCfg.buy_url) || el.getAttribute('data-buy-url') || '');
    return url ? '<a class="hdlw-buy" href="' + escHtml(url) + '">Buy the report</a>' : '';
  }

  // A visitor without a personal link sees this instead of the questions.
  // Drawn from the embed's own attributes (or the public-config answer the
  // caller already holds), so it asks the server nothing.
  function showLocked(el, publicCfg) {
    loadFonts();
    injectEditorialStyles();
    var cfg = publicCfg || {};
    var logo = cfg.logo_url || el.getAttribute('data-logo') || '';
    var shape = cfg.logo_shape || el.getAttribute('data-logo-shape') || 'square';
    if (shape !== 'square' && shape !== 'wordmark' && shape !== 'tall') shape = 'square';
    var name = cfg.practitioner_name || el.getAttribute('data-practitioner-name') || 'your practitioner';
    // v0.48.15 (H5) — the Stage 1 price, from the embed code (no request) or
    // an old snippet's public-config. "Free with your code" waits for the
    // seller to take codes (HDLV2_Offer stage1_free_with_code).
    var price = String(cfg.stage1_list_price || el.getAttribute('data-stage1-price') || '');
    if (!/^\d{1,6}(\.\d{1,2})?$/.test(price)) price = '';
    var currency = cfg.currency || el.getAttribute('data-currency') || '$';
    var free = price && (cfg.stage1_free_with_code === true || el.getAttribute('data-free-with-code') === '1');
    try { el.style.setProperty('--hdl-accent', cfg.theme_color || el.getAttribute('data-color') || B.teal); } catch (e) { /* no-op */ }
    el.innerHTML = '<div class="hdlw-shell"><div class="hdlw-error-card hdlw-locked">'
      + (logo ? '<div class="hdlw-logo" data-shape="' + shape + '"><img src="' + escHtml(logo) + '" alt=""></div>' : '')
      + '<p class="hdlw-error-eyebrow">' + (price ? 'Stage 1 &middot; Rate of ageing report' : 'Rate of ageing report') + '</p>'
      + '<h3 class="hdlw-error-title">This report opens with a personal link</h3>'
      + (price ? '<p class="hdlw-locked-price">Normally ' + escHtml(currency + price) + '.' + (free ? ' Free with your code.' : '') + '</p>' : '')
      + '<p class="hdlw-error-msg">' + (free
        ? 'Use your code on the Buy page and your personal link arrives by email. Open it and the nine questions start on this page.'
        : 'When you buy the report from ' + escHtml(name) + ', your link arrives by email. Open it and the questions start on this page.') + '</p>'
      + buyLink(el, publicCfg)
      + '</div></div>';
  }

  // An invite link that did not verify. Old embeds carry no data-access, so
  // ask public-config whether this page sells the report. A Timeline link's
  // page does not depend on it (plan 58).
  function inviteFailed(el, reason, isLink) {
    if (isLink) { showInviteError(el, reason, false, null, true); return; }
    if (el.getAttribute('data-access') === 'paid') { showInviteError(el, reason, true, null); return; }
    pullPublicConfig(el, function (publicCfg) {
      showInviteError(el, reason, !!publicCfg && publicCfg.access_mode === 'paid', publicCfg);
    });
  }

  // ---------- WIDGET BUILDER ----------

  function buildWidget(el, invite, publicCfg, late) {
    loadFonts();
    injectEditorialStyles();

    var cfg = {
      pracId: el.getAttribute('data-practitioner-id') || '',
      pracName: el.getAttribute('data-practitioner-name') || '',
      logo: el.getAttribute('data-logo') || '',
      // v0.36.0 (Phase P) — server-detected aspect-ratio shape for the
      // practitioner logo. Renders correctly on every surface without
      // client-side detection. Defaults to 'square' so the round-avatar
      // path is the safe default for legacy embeds without the attr.
      logoShape: el.getAttribute('data-logo-shape') || 'square',
      ctaText: el.getAttribute('data-cta-text') || ('Book a session with ' + (el.getAttribute('data-practitioner-name') || 'a practitioner')),
      ctaLink: el.getAttribute('data-cta-link') || '#',
      apiUrl: el.getAttribute('data-api') || '',
      color: el.getAttribute('data-color') || B.teal,
      // v0.35.0 (Phase O) — server-controlled toggle for showing the
      // Book-a-Session secondary button on the public-path result page.
      // Default false (Matthew's "no button" rule); flipped to true via
      // the public-config fetch if widget_config.show_book_button_after_widget
      // is set for this practitioner. Invite path always shows Book when
      // cta_link is configured (separate code path; this flag only gates
      // the public-path render).
      showBookOnPublic: false,
      // v0.48.16 — name + email handed over by the host page (a sign-up page
      // that already asked for them). Prefill only; both stay editable.
      prefillName: (el.getAttribute('data-prefill-name') || '').trim().slice(0, 200),
      prefillEmail: (el.getAttribute('data-prefill-email') || '').trim().slice(0, 254),
      // v0.49.41 (plan 127) — a buyer who paid first answers under the address they paid with: the host page says so
      // with data-lock-email="1" and the address cannot be edited. A page nicety only; the server ties the form's key
      // to the ticket's own address whatever is typed.
      lockEmail: el.getAttribute('data-lock-email') === '1'
    };

    // v0.35.0 (Phase O) — public-config overlay. The init layer fetches
    // /widget/public-config before calling buildWidget, so the embed is
    // set-and-forget: practitioners update Widget Settings (booking link,
    // theme colour, CTA text, the Book-button toggle) and every embedded
    // widget picks up the new values on the next page load. Without this
    // overlay the widget would only ever see the data-* attributes baked
    // into the embed snippet at copy-paste time.
    //
    // Applied BEFORE the invite override below so a signed invite can
    // still take precedence — the invite payload is server-validated and
    // is the authoritative source for that specific session.
    if (publicCfg && !invite) {
      if (publicCfg.practitioner_name) cfg.pracName  = publicCfg.practitioner_name;
      if (publicCfg.logo_url)          cfg.logo      = publicCfg.logo_url;
      if (publicCfg.logo_shape)        cfg.logoShape = publicCfg.logo_shape;
      if (publicCfg.cta_link)          cfg.ctaLink   = publicCfg.cta_link;
      if (publicCfg.cta_text)          cfg.ctaText   = publicCfg.cta_text;
      if (publicCfg.theme_color)       cfg.color     = publicCfg.theme_color;
      cfg.showBookOnPublic = !!publicCfg.show_book_button_after_widget;
    }

    var inviteToken = '', inviteName = '', inviteEmail = '';
    if (invite) {
      cfg.pracId = invite.practitioner_id;
      cfg.pracName = invite.practitioner_name || cfg.pracName;
      cfg.logo = invite.logo_url || cfg.logo;
      cfg.logoShape = invite.logo_shape || cfg.logoShape;
      cfg.ctaText = invite.cta_text || cfg.ctaText;
      cfg.ctaLink = invite.cta_link || '#'; // an invite never borrows the host page's booking link
      cfg.color = invite.theme_color || cfg.color;
      cfg.apiUrl = invite.api_url || cfg.apiUrl;
      cfg.showBookOnPublic = invite.show_book_button_after_widget !== undefined
        ? !!invite.show_book_button_after_widget
        : cfg.showBookOnPublic;
      inviteToken = invite._token;
      inviteName = invite.client_name || '';
      inviteEmail = invite.client_email || '';
    }
    // v0.47.85 — a paid Stage 1 ticket is an invite that buys the PUBLIC
    // path: the token rides with the answers, but the result page is the
    // public one (no "Continue to Stage 2"). v0.48.23 — so does a 30-day
    // challenge link: it buys the videos, not the Full Report.
    var fastInvite = !!inviteToken && invite.source !== 'paid_stage1' && invite.source !== 'challenge' && invite.source !== 'timeline_link';
    // v0.48.34 — a Healthspan Timeline link a client passed on: the public path with the
    // visitor's own name and email, then a yes or no to sharing three numbers with linkFrom.
    var linkInvite = !!inviteToken && invite.source === 'timeline_link';
    var linkFrom = linkInvite ? String(invite.link_from || 'Someone').slice(0, 40) : '';
    // Defensive — legacy practitioners without a logo_shape on file land
    // on 'square' (centred circle). Any unknown value also falls through
    // to 'square' so the CSS always finds a matching rule.
    if (cfg.logoShape !== 'square' && cfg.logoShape !== 'wordmark' && cfg.logoShape !== 'tall') {
      cfg.logoShape = 'square';
    }

    // v0.43.0 - front-door safety screen flag. Exposed on BOTH the public-
    // config payload (public path) and the invite verify payload (invite
    // path), so it reaches both Stage-1 entry routes.
    cfg.safetyScreen = !!((publicCfg && publicCfg.safety_screen_enabled) || (invite && invite.safety_screen_enabled));
    // v0.48.42 — the question pictures (hdlv2_ff_question_motion), on the same two payloads.
    cfg.questionMotion = !!((publicCfg && publicCfg.question_motion_enabled) || (invite && invite.question_motion_enabled));
    cfg.assetVer = String((publicCfg && publicCfg.asset_ver) || (invite && invite.asset_ver) || '');
    cfg.bandVideos = (publicCfg && publicCfg.band_videos) || (invite && invite.band_videos) || null; // v0.48.50 (W9)
    cfg.safetyNotice = (publicCfg && publicCfg.safety_notice) || (invite && invite.safety_notice) || null; // v0.48.66
    // Plan 83 — the "I understand" tick and the information step; null with hdlv2_ff_safety_acknowledge absent.
    cfg.safetyAck = (publicCfg && publicCfg.safety_acknowledge) || (invite && invite.safety_acknowledge) || null;
    cfg.resultOffer = (publicCfg && publicCfg.result_offer) || (invite && invite.result_offer) || null; // v0.48.77 (2c)
    // v0.49.08 (plan 16) — the film's cover; '' with hdlv2_ff_stage1_film_cover absent.
    cfg.filmCover = String((publicCfg && publicCfg.film_cover_url) || (invite && invite.film_cover_url) || '');
    // v0.49.09 (plan 18) — the scale on the result's gauge; null with hdlv2_ff_gauge_scale absent.
    cfg.gaugeScale = (publicCfg && publicCfg.gauge_scale) || (invite && invite.gauge_scale) || null;
    // v0.49.15 (plan 21) — the result page in one column at every width; false with hdlv2_ff_stage1_result_stack absent.
    cfg.resultStack = !!((publicCfg && publicCfg.result_stack) || (invite && invite.result_stack));
    // v0.49.16 (plan 22) — Matthew's words on the result page; false with hdlv2_ff_stage1_result_words absent.
    cfg.resultWords = !!((publicCfg && publicCfg.result_words) || (invite && invite.result_words));
    // v0.48.89 (A10) — the settings answer came after pullPublicConfig's cut-off: it still fills these
    // two, which the result page first reads minutes later, and nothing else. A result already drawn stays.
    if (late) late.fill = function (lateCfg) {
      cfg.bandVideos = lateCfg.band_videos || null;
      cfg.resultOffer = lateCfg.result_offer || null;
      cfg.filmCover = String(lateCfg.film_cover_url || '');
      cfg.gaugeScale = lateCfg.gauge_scale || null;
      cfg.resultStack = !!lateCfg.result_stack;
      cfg.resultWords = !!lateCfg.result_words;
      // Plan 83 — and the tick: goTo takes an unticked visitor to step 01 at their next move, even from the
      // contact step, so a late answer does not end in a lead the server refuses.
      cfg.safetyAck = lateCfg.safety_acknowledge || null;
    };
    // v0.48.80 (2f) — hdlv2_ff_stage1_resume: continue where you stopped. Public settings only, never with an invite.
    cfg.resume = !!(publicCfg && publicCfg.resume_enabled) && !invite;
    // v0.48.97 (plan 11, I5; hdlv2_ff_input_checks) — the age box starts empty and Continue waits for an age.
    cfg.ageTyped = !!(publicCfg && publicCfg.age_typed);
    if (cfg.questionMotion) injectMotionStyles();

    var id = 'hdlw-' + cfg.pracId;
    var c = cfg.color;
    // v0.40.11 — stamp practitioner colour onto the widget root so the
    // class-based CSS (which now reads var(--hdl-accent,…) and
    // var(--hdl-accent-deep,…)) cascades the picked colour to every
    // styled element. Single colour drives both vars; this also makes
    // the Client Tools Widget Settings live preview actually react when
    // the colour picker changes, because dashboard.js re-renders <div>
    // with a fresh data-color and re-calls hdlRateWidgetInit().
    try {
      el.style.setProperty('--hdl-accent', c);
      el.style.setProperty('--hdl-accent-deep', c);
    } catch (e) { /* no-op: CSSStyleDeclaration always exists on HTMLElement */ }
    // v0.49.08 (plan 16) — a press on the film's cover plays it; no cover on the page, nothing to press.
    el.addEventListener('click', function (e) {
      var cover = e.target && e.target.closest && e.target.closest('.hdlw-film-cover');
      if (cover) playFilm(cover);
    });
    var answers = {};
    var currentStep = 0;
    var totalSteps = STEP_COUNT;

    // v0.29.0 — Invite-path prefill. When the practitioner issued this invite
    // for an email that previously submitted the public widget, the server
    // hands us the prior 9 answers so the visitor lands on a populated form
    // and can review/edit before continuing to Stage 2. The MCQ + silhouette
    // renderers each read answers[qKey] when binding `.selected`, so writing
    // here is enough — no per-step rebind needed. Whitelist matches the
    // server-side sanitiser in rest_verify_invite().
    if (invite && invite.prefill_stage1 && typeof invite.prefill_stage1 === 'object') {
      answers = takeAnswers(invite.prefill_stage1, false);
    }
    // v0.48.80 (2f) — the answers this browser kept, read only when the switch is on. v0.48.91 (F12): they are
    // not used or shown until the visitor picks Continue on the first screen (showResumeChoice).
    var kept = answerStore(cfg.pracId), resumed = cfg.resume ? kept.get() : null;
    if (publicCfg && publicCfg.resume_enabled === false) kept.drop(); // switched off: nothing from an earlier visit stays

    // --- Build HTML shell ---
    // position:relative on the outer card so the top-corner Prev/Next arrows
    // can be absolutely positioned inside it. Both arrows render with display:none
    // initially; updateNavArrows() (called from every goTo()) toggles visibility +
    // disabled-state per step.
    // v0.36.0 (Phase P) — Editorial shell. Cream paper card with a top
    // hairline progress bar, header strip carrying the "QUICK ASSESSMENT"
    // word eyebrow + the mono step counter ("01/09"), and a fixed
    // practitioner footer that uses the shape-aware .hdlw-logo so a
    // wordmark logo no longer crops into a 42px circle. The previous
    // top-of-card centred logo + "Curious about your rate of ageing?"
    // marquee is dropped — Q1 now opens with its own SECTION 01 ·
    // CALIBRATION editorial header (set by renderQ1).
    // v0.36.12 — emit logo + name block as direct siblings of .hdlw-footer.
    // The footer is now a left-aligned vertical flex column (logo on top, name
    // in the middle, "Powered by HDL" at the bottom). The old .hdlw-prac
    // flex-row wrapper is gone.
    var pracBlock = ''
      + ( cfg.logo
          ? '<div class="hdlw-logo" data-shape="' + escHtml(cfg.logoShape) + '"><img src="' + escHtml(cfg.logo) + '" alt=""></div>'
          : '' )
      + '<div class="hdlw-prac-text">'
      +   '<p class="hdlw-prac-overline">Your practitioner</p>'
      +   '<p class="hdlw-prac-name">' + escHtml(cfg.pracName || 'Your longevity practitioner') + '</p>'
      + '</div>';

    el.innerHTML = ''
      + '<div class="hdlw-shell">'
      +   '<button id="' + id + '-nav-prev" type="button" aria-label="Previous question" class="hdlw-nav hdlw-nav-prev" style="color:' + c + ';">‹</button>'
      +   '<button id="' + id + '-nav-next" type="button" aria-label="Next question"   class="hdlw-nav hdlw-nav-next" style="color:' + c + ';">›</button>'
      +   '<div class="hdlw-card">'
      +     '<div class="hdlw-progress"><div class="hdlw-progress-bar" id="' + id + '-progbar"></div></div>'
      +     '<div class="hdlw-header">'
      +       '<span class="hdlw-eyebrow">Quick Assessment</span>'
      +       '<span class="hdlw-step" id="' + id + '-step"><b>01</b>&thinsp;/&thinsp;09</span>'
      +     '</div>'
      +     '<div id="' + id + '-content"></div>'
      +     '<div class="hdlw-footer">'
      +       pracBlock
      +       '<span class="hdlw-powered">Powered by <b>HealthDataLab</b> · a partnership focused on longevity</span>'
      +     '</div>'
      +   '</div>'
      + '</div>';

    var contentEl = document.getElementById(id + '-content');
    var progBar   = document.getElementById(id + '-progbar');
    var stepEl    = document.getElementById(id + '-step');

    // Step counter labels track the editorial 01–09 numerals + named
    // states. Welcome / Q1 = "01", Q2 = "02", ..., Q9 = "09",
    // Contact = "Contact", Result = "Done".
    function updateStep(step) {
      if (!stepEl) return;
      var labels = ['01','02','03','04','05','06','07','08','09','Contact','Done'];
      var label  = labels[step] || '01';
      // Mono numerals only — words ("Contact", "Done") render as plain
      // Inter via the .hdlw-step b[font-style:normal] override.
      stepEl.innerHTML = '<b>' + label + '</b>' + (step <= 8 ? '&thinsp;/&thinsp;09' : '');
    }

    function updateProgress() {
      var pct = Math.round((currentStep / (totalSteps - 1)) * 100);
      progBar.style.width = pct + '%';
    }

    // Plan 83 (cfg.safetyAck) — ackBack: the step an unticked visitor asked for. A kept copy never carries the
    // tick, so a resumed visitor ticks on step 01 first and then goes back there. infoSeen: the information step
    // before the result has been passed.
    var ackBack = 0, infoSeen = false;

    // Plan 135 (K1) — the answers are boxes: give each one a button's role, a tab stop and its chosen state, Enter or Space
    // chooses it (Tab only moves). One click/keydown listener on contentEl serves every step, so no render binds its own.
    var CHOICE = '.hdlw-sex-opt,.hdlw-sil,.hdlw-fat,.hdlw-opt';
    function armChoices(refocus) {
      if (!document.getElementById('hdlw-choice-styles')) { // own tag: the card's pinned style block stays as it was
        var st = document.createElement('style');
        st.id = 'hdlw-choice-styles';
        st.textContent = '.hdlw-sex-opt:focus-visible,.hdlw-sil:focus-visible,.hdlw-fat:focus-visible,.hdlw-opt:focus-visible{outline:2px solid var(--hdl-accent,#3d8da0);outline-offset:2px;}.hdlw-q-title:focus{outline:none;}';
        document.head.appendChild(st);
      }
      var nums = contentEl.querySelectorAll('.hdlw-opt-num');
      for (var n = 0; n < nums.length; n++) nums[n].setAttribute('aria-hidden', 'true'); // "01" is not part of the answer's name
      var boxes = contentEl.querySelectorAll(CHOICE);
      for (var i = 0; i < boxes.length; i++) {
        boxes[i].setAttribute('role', 'button');
        boxes[i].setAttribute('tabindex', '0');
        boxes[i].setAttribute('aria-pressed', boxes[i].classList.contains('hdlw-selected') ? 'true' : 'false');
      }
      var head = refocus && contentEl.querySelector('.hdlw-q-title, h2, h3');
      if (head) { head.setAttribute('tabindex', '-1'); head.focus({ preventScroll: true }); }
    }
    if (typeof MutationObserver === 'function') {
      // A step is drawn by replacing contentEl's children: arm the new boxes then, and when the focused one was just
      // removed, put focus on the step's heading (a keyboard or click user is not dropped onto the page body).
      var lastFocused = null;
      contentEl.addEventListener('focusin', function (e) { lastFocused = e.target; });
      new MutationObserver(function () {
        var refocus = !!lastFocused && !lastFocused.isConnected;
        lastFocused = null;
        armChoices(refocus);
      }).observe(contentEl, { childList: true });
      contentEl.addEventListener('click', function () { // runs after the box's own listener has set .hdlw-selected
        var boxes = contentEl.querySelectorAll(CHOICE);
        for (var i = 0; i < boxes.length; i++) boxes[i].setAttribute('aria-pressed', boxes[i].classList.contains('hdlw-selected') ? 'true' : 'false');
      });
      contentEl.addEventListener('keydown', function (e) {
        if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches(CHOICE)) { e.preventDefault(); e.target.click(); }
      });
    }

    function goTo(step) {
      if (cfg.safetyAck) {
        if (step > 0 && !answers._safetyAck) { ackBack = step; step = 0; }
        else if (step === 1 && ackBack) { step = ackBack; ackBack = 0; }
        if (step === 10 && !infoSeen) { renderSafetyInfo(); return; }
      }
      currentStep = step;
      if (cfg.resume && step <= 9) kept.set(answers, step);
      updateProgress();
      updateStep(step);
      var renderers = [renderQ1, renderQ2, renderQ3, renderQ4, renderQ5, renderQ6, renderQ7, renderQ8, renderQ9, renderContact, renderResult];
      renderers[step]();
      updateNavArrows();
    }

    // v0.48.19 — the step is fixed at click time. A second click inside the
    // delay (or a goTo in between) used to move on twice and skip the
    // contact step; now a stale timer does nothing.
    function advance() {
      var from = currentStep;
      setTimeout(function () { if (currentStep === from) goTo(from + 1); }, 250);
    }

    function goBack() {
      // Step 0 (Q1) and step 10 (result) have no "back". Steps 1-9 do.
      if (currentStep > 0 && currentStep < 10) goTo(currentStep - 1);
    }

    // Per the visibility table:
    //   step 0  (Q1):       both hidden — bottom Next button is the only forward CTA
    //   step 1-8 (Q2-Q9):   prev visible, next visible (next disabled until answered)
    //   step 9  (contact):  prev visible, next hidden (contact has its own Submit)
    //   step 10 (result):   both hidden
    function updateNavArrows() {
      var prev = document.getElementById(id + '-nav-prev');
      var next = document.getElementById(id + '-nav-next');
      if (!prev || !next) return;

      if (currentStep === 0 || currentStep === 10) {
        prev.style.display = 'none';
        next.style.display = 'none';
        return;
      }
      prev.style.display = 'flex';
      next.style.display = (currentStep === 9) ? 'none' : 'flex';

      var ready = isStepAnswered(currentStep);
      next.style.color  = ready ? c : '#cbd5e1';
      next.style.cursor = ready ? 'pointer' : 'default';
      next.disabled     = !ready;
    }

    function isStepAnswered(step) {
      switch (step) {
        case 1: return answers.q2a != null && answers.q2b != null; // Body Shape needs both halves
        case 2: return !!answers.q3;
        case 3: return !!answers.q4;
        case 4: return !!answers.q5;
        case 5: return !!answers.q6;
        case 6: return !!answers.q7;
        case 7: return !!answers.q8;
        case 8: return !!answers.q9;
        default: return false;
      }
    }

    // Wire up the Prev/Next click + hover behaviour. Bindings live here (just
    // after navigation primitives) so they're set up once on init.
    var navPrevBtn = document.getElementById(id + '-nav-prev');
    var navNextBtn = document.getElementById(id + '-nav-next');
    if (navPrevBtn) {
      navPrevBtn.addEventListener('click', goBack);
      navPrevBtn.addEventListener('mouseenter', function () { this.style.background = 'rgba(61,141,160,0.08)'; });
      navPrevBtn.addEventListener('mouseleave', function () { this.style.background = 'transparent'; });
    }
    if (navNextBtn) {
      navNextBtn.addEventListener('click', function () {
        if (!isStepAnswered(currentStep)) return; // disabled state — silent no-op
        goTo(currentStep + 1);
      });
      navNextBtn.addEventListener('mouseenter', function () {
        if (!this.disabled) this.style.background = 'rgba(61,141,160,0.08)';
      });
      navNextBtn.addEventListener('mouseleave', function () { this.style.background = 'transparent'; });
    }

    // v0.48.97 (plan 11, I5) — one line under the age box, tied to it; true while the age is missing or
    // outside 1 to 120. DRAFT COPY for the owner.
    function ageLine(input, bad) {
      var line = document.getElementById(input.id + '-line');
      if (bad && !line) input.insertAdjacentHTML('afterend', '<p id="' + input.id + '-line" role="alert" style="font-family:' + B.body + ';font-size:13px;line-height:1.5;color:#dc2626;margin:6px 0 0;">Please type your age.</p>');
      if (!bad && line) line.remove();
      if (bad) { input.setAttribute('aria-describedby', input.id + '-line'); input.setAttribute('aria-invalid', 'true'); input.style.borderColor = '#dc2626'; }
      else { input.removeAttribute('aria-describedby'); input.removeAttribute('aria-invalid'); }
      return bad;
    }

    // Plan 83 — the tick's line under the box, tied to it, as ageLine does for the age. True while unticked.
    // No box on the page (the settings came late, after step 01 was drawn): false, and goTo brings step 01 back.
    function ackLine(bad) {
      var box = document.getElementById(id + '-ack'), line = document.getElementById(id + '-ack-err');
      if (!box) return false;
      if (bad && !line) document.getElementById(id + '-ack-row').insertAdjacentHTML('afterend', '<p id="' + id + '-ack-err" role="alert" class="hdlw-ack-err">' + escHtml(cfg.safetyAck.words.needed) + '</p>');
      if (!bad && line) line.remove();
      if (bad) { box.setAttribute('aria-describedby', id + '-ack-err'); box.setAttribute('aria-invalid', 'true'); box.focus(); }
      else { box.removeAttribute('aria-describedby'); box.removeAttribute('aria-invalid'); }
      return bad;
    }

    // Plan 83 — the tick is kept in answers as the lead's safety_ack; "More" opens and closes the longer text.
    // Continue says it is off (aria-disabled) until the tick is on. Never `disabled`: a button that cannot be
    // focused tells a keyboard or screen-reader user nothing; pressed while off, ackLine says why.
    function bindAck() {
      var box = document.getElementById(id + '-ack'), more = document.getElementById(id + '-ack-more'), next = document.getElementById(id + '-q1next');
      function gate() { if (answers._safetyAck) next.removeAttribute('aria-disabled'); else next.setAttribute('aria-disabled', 'true'); }
      box.addEventListener('change', function () {
        if (box.checked) { answers._safetyAck = { notice: 'not_assessment', version: cfg.safetyAck.version }; ackLine(false); }
        else delete answers._safetyAck;
        gate();
      });
      more.addEventListener('click', function () {
        var open = more.getAttribute('aria-expanded') !== 'true';
        more.setAttribute('aria-expanded', open ? 'true' : 'false');
        document.getElementById(id + '-ack-more-text').hidden = !open;
      });
      gate();
    }

    // --- Q1: Age + Sex (editorial entry) ---
    function renderQ1() {
      contentEl.innerHTML = ''
        + (cfg.safetyAck ? ackBoxHtml(cfg.safetyAck, id, !!answers._safetyAck) : '') // plan 83: the tick, above the section
        + '<div class="hdlw-q-opener">'
        +   '<p class="hdlw-q-section">Section 01 · Calibration</p>'
        +   '<h2 class="hdlw-q-title">Age &amp; Sex</h2>'
        +   '<div class="hdlw-q-rule"></div>'
        +   '<p class="hdlw-q-prompt">These are used to calibrate your results to population norms.</p>'
        + '</div>'
        + (linkInvite
            ? '<div class="hdlw-callout"><p class="hdlw-callout-body">' + escHtml(linkFrom) + ' invited you to see your healthspans side by side. Do your free check first.</p></div>'
            : '')
        + '<div class="hdlw-fields">'
        +   '<div class="hdlw-field">'
        +     '<label class="hdlw-field-label" for="' + id + '-q1age">Age in years</label>'
        +     '<input id="' + id + '-q1age" class="hdlw-field-input" type="number" min="1" max="120" inputmode="numeric" value="' + (answers.q1_age || (cfg.ageTyped ? '' : 50)) + '" placeholder="Your age in years">'
        +   '</div>'
        +   '<div class="hdlw-field">'
        +     '<label class="hdlw-field-label">Sex</label>'
        +     '<div class="hdlw-sex-row">'
        +       '<div id="' + id + '-sex-male" class="hdlw-sex-opt' + (answers.q1_sex === 'male' ? ' hdlw-selected' : '') + '">Male</div>'
        +       '<div id="' + id + '-sex-female" class="hdlw-sex-opt' + (answers.q1_sex === 'female' ? ' hdlw-selected' : '') + '">Female</div>'
        +     '</div>'
        +   '</div>'
        +   '<button id="' + id + '-q1next" type="button" class="hdlw-cta">Continue →</button>'
        + '</div>';
      if (cfg.safetyAck) { injectAckStyles(); bindAck(); }

      document.getElementById(id + '-sex-male').addEventListener('click', function () {
        answers.q1_sex = 'male';
        this.classList.add('hdlw-selected');
        document.getElementById(id + '-sex-female').classList.remove('hdlw-selected');
      });
      document.getElementById(id + '-sex-female').addEventListener('click', function () {
        answers.q1_sex = 'female';
        this.classList.add('hdlw-selected');
        document.getElementById(id + '-sex-male').classList.remove('hdlw-selected');
      });
      document.getElementById(id + '-q1next').addEventListener('click', function () {
        if (cfg.safetyAck && ackLine(!answers._safetyAck)) return; // plan 83: Continue waits for the tick
        var ageInput = document.getElementById(id + '-q1age');
        var age = parseInt(ageInput.value, 10);
        if (cfg.ageTyped && ageLine(ageInput, !(age >= 1 && age <= 120))) return;
        if (!age || age < 1 || !answers.q1_sex) {
          if (!age) ageInput.style.borderColor = '#dc2626';
          return;
        }
        answers.q1_age = age;
        goTo(1);
      });
    }

    // --- Q2: Body shape (silhouettes + fat distribution) ---
    // Reads answers.q1_sex set on Q1 and switches imagery: male-1.svg ...
    // male-5.svg / female-1.svg ... female-5.svg from /assets/images/
    // silhouettes/ \u2014 fully wired and unchanged from prior versions.
    function renderQ2() {
      var sex = answers.q1_sex || 'male';
      contentEl.innerHTML = ''
        + '<div class="hdlw-q-opener">'
        +   '<p class="hdlw-q-section">Section 02 \u00b7 Body Composition</p>'
        +   '<h2 class="hdlw-q-title">Body Shape</h2>'
        +   '<div class="hdlw-q-rule"></div>'
        +   '<p class="hdlw-q-prompt">Which image most closely matches your current body shape?</p>'
        +   '<p class="hdlw-q-cite">Stunkard Figure Rating Scale \u2014 r=0.91 correlation with measured BMI.</p>'
        + '</div>'
        + '<div id="' + id + '-sil" class="hdlw-sil-strip">'
        +   silOpt(id, sex, 1, 'Very lean')
        +   silOpt(id, sex, 2, 'Healthy')
        +   silOpt(id, sex, 3, 'Overweight')
        +   silOpt(id, sex, 4, 'Obese I')
        +   silOpt(id, sex, 5, 'Obese II+')
        + '</div>'
        + '<div id="' + id + '-q2b-section" class="hdlw-q2b" style="display:' + (answers.q2a ? 'block' : 'none') + ';">'
        +   '<p class="hdlw-q2b-title">Where do you tend to carry extra weight?</p>'
        +   '<p class="hdlw-q2b-hint">If you\u2019re not sure, select \u201cEvenly spread.\u201d</p>'
        +   '<div id="' + id + '-fat" class="hdlw-fat-row">'
        +     fatOpt(id, 'apple', 'Mostly middle', sex)
        +     fatOpt(id, 'pear', 'Hips & thighs', sex)
        +     fatOpt(id, 'even', 'Evenly spread', sex)
        +   '</div>'
        + '</div>';

      // Bind silhouette clicks
      for (var i = 1; i <= 5; i++) {
        (function (n) {
          document.getElementById(id + '-sil-' + n).addEventListener('click', function () {
            answers.q2a = n;
            var opts = document.querySelectorAll('#' + id + '-sil .hdlw-sil');
            for (var j = 0; j < opts.length; j++) opts[j].classList.remove('hdlw-selected');
            this.classList.add('hdlw-selected');
            document.getElementById(id + '-q2b-section').style.display = 'block';
          });
        })(i);
      }

      // Bind fat distribution clicks
      ['apple', 'pear', 'even'].forEach(function (v) {
        document.getElementById(id + '-fat-' + v).addEventListener('click', function () {
          answers.q2b = v;
          var opts = document.querySelectorAll('#' + id + '-fat .hdlw-fat');
          for (var j = 0; j < opts.length; j++) opts[j].classList.remove('hdlw-selected');
          this.classList.add('hdlw-selected');
          advance();
        });
      });

      // Restore selections if going back
      if (answers.q2a) {
        var sel = document.getElementById(id + '-sil-' + answers.q2a);
        if (sel) sel.classList.add('hdlw-selected');
      }
      if (answers.q2b) {
        var fsel = document.getElementById(id + '-fat-' + answers.q2b);
        if (fsel) fsel.classList.add('hdlw-selected');
      }
    }

    // --- Q3-Q9: MCQ renderer (editorial) ---
    // v0.36.0 (Phase P) — illustration icons (q3-zone2.png, q4-stairs.png,
    // q5-sit-stand.png) retired in favour of italic citation microcopy.
    // Letter prefixes A-E replaced with mono numerals 01-05 matching the
    // PDF's "Your Answers" grid.
    function renderMCQ(qKey, stepIdx) {
      var q = QUESTIONS[qKey];
      // Step ordinal for the SECTION 0X · TOPIC eyebrow. stepIdx is the
      // 0-indexed step (Q3 = step 2, Q9 = step 8); the eyebrow shows the
      // 1-indexed question number to match the editorial 01-09 rhythm.
      var stepNum = String(stepIdx + 1);
      if (stepNum.length < 2) stepNum = '0' + stepNum;
      var section = 'Section ' + stepNum + ' · ' + (q.category || q.title);
      // v0.48.42 — the question's picture. The reduced-motion source is file.svg#still on its
      // own address (&still=1): an SVG inside <img> does not see the page's motion setting, and
      // a browser that already holds the moving picture would reuse it for a bare #still.
      var motionSrc = function (file) { return escHtml(IMG_BASE.replace('silhouettes/', 'motion/') + file + '?ver=' + encodeURIComponent(cfg.assetVer || '')); };
      var m = cfg.questionMotion && IMG_BASE && QUESTION_MOTION[qKey];
      var src = m ? motionSrc(m.file) : '';
      var poses = cfg.questionMotion && IMG_BASE && OPTION_POSES[qKey];

      var html = ''
        + '<div class="hdlw-q-opener">'
        +   '<p class="hdlw-q-section">' + escHtml(section) + '</p>'
        +   '<h2 class="hdlw-q-title">' + escHtml(q.title) + '</h2>'
        +   '<div class="hdlw-q-rule"></div>'
        +   ( m ? '<figure class="hdlw-q-motion"><picture><source srcset="' + src + '&amp;still=1#still" media="(prefers-reduced-motion: reduce)">'
            + '<img src="' + src + '" alt="" width="96" height="96" loading="eager" decoding="async"></picture>'
            + '<figcaption>' + escHtml(m.caption) + '</figcaption></figure>' : '' )
        +   '<p class="hdlw-q-prompt">' + escHtml(q.text) + '</p>'
        +   ( q.hint ? '<p class="hdlw-q-hint">' + escHtml(q.hint) + '</p>' : '' )
        +   ( q.cite ? '<p class="hdlw-q-cite">' + escHtml(q.cite) + '</p>' : '' )
        + '</div>'
        + '<div id="' + id + '-opts" class="hdlw-opts">';
      for (var i = 0; i < q.opts.length; i++) {
        var o = q.opts[i];
        var sel = answers[qKey] === o.v ? ' hdlw-selected' : '';
        var num = (i + 1) < 10 ? '0' + (i + 1) : String(i + 1);
        var pose = poses && poses[o.v] && motionSrc(poses[o.v]);
        html += '<div class="hdlw-opt' + sel + (pose ? ' hdlw-opt-posed' : '') + '" data-val="' + escHtml(o.v) + '">'
          +   '<span class="hdlw-opt-num">' + num + '</span>'
          +   ( pose && poses.still ? '<span class="hdlw-opt-pose"><img src="' + pose + '" alt="" width="40" height="40" loading="eager" decoding="async"></span>'
            : pose ? '<span class="hdlw-opt-pose" data-move="' + pose + '"><img class="hdlw-opt-pose-still" src="' + pose + '&amp;still=1#still" alt="" width="40" height="40" loading="eager" decoding="async">'
              + '<img class="hdlw-opt-pose-move" alt="" width="40" height="40" decoding="async"></span>' : '' )
          +   '<span class="hdlw-opt-text">' + escHtml(o.t) + '</span>'
          + '</div>';
      }
      html += '</div>';

      contentEl.innerHTML = html;

      var opts = contentEl.querySelectorAll('.hdlw-opt');
      for (var j = 0; j < opts.length; j++) {
        opts[j].addEventListener('click', function () {
          answers[qKey] = this.getAttribute('data-val');
          for (var k = 0; k < opts.length; k++) opts[k].classList.remove('hdlw-selected');
          this.classList.add('hdlw-selected');
          advance();
        });
      }
      if (poses && !poses.still && typeof matchMedia === 'function' && matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches) {
        for (var h = 0; h < opts.length; h++) {
          opts[h].addEventListener('mouseenter', playPose);
          opts[h].addEventListener('mouseleave', function () { this.classList.remove('hdlw-opt-playing'); });
        }
      }
    }

    function renderQ3() { renderMCQ('q3', 2); }
    function renderQ4() { renderMCQ('q4', 3); }
    function renderQ5() { renderMCQ('q5', 4); }
    function renderQ6() { renderMCQ('q6', 5); }
    function renderQ7() { renderMCQ('q7', 6); }
    function renderQ8() { renderMCQ('q8', 7); }
    function renderQ9() { renderMCQ('q9', 8); }

    // --- Contact (lead capture) ---
    function renderContact() {
      var isInv = !!inviteToken && !linkInvite; // a timeline link knows no name or email
      var pracForCopy = escHtml(cfg.pracName || 'your practitioner');
      var fieldsHtml = '';

      if (isInv) {
        fieldsHtml += lockedField('Name · from your invite', inviteName)
          + lockedField('Email · from your invite', inviteEmail);
      } else {
        fieldsHtml += inputField(id, 'name', 'Name or nickname', 'text', true, 'This is how your practitioner will address you. Use a nickname if you prefer more privacy.')
          + inputField(id, 'email', 'Email address', 'email', true, 'We\u2019ll send your results here.')
          + inputField(id, 'phone', 'Phone number', 'tel', false, 'Optional \u2014 shared with your practitioner only, in case they\u2019d like to contact you directly.');
      }

      contentEl.innerHTML = ''
        + '<div class="hdlw-q-opener">'
        +   '<p class="hdlw-q-section">Section 10 · Delivery</p>'
        +   '<h2 class="hdlw-q-title">Where shall<br>we send it?</h2>'
        +   '<div class="hdlw-q-rule"></div>'
        + '</div>'
        + '<div class="hdlw-callout">'
        +   '<p class="hdlw-callout-label">Heads up</p>'
        +   '<p class="hdlw-callout-body">Your details are shared <b>only</b> with ' + pracForCopy + '. We use them to send your gauge and for your practitioner to follow up. No marketing list, no third parties.</p>'
        + '</div>'
        + '<div class="hdlw-fields">'
        +   fieldsHtml
        // Honeypot — visually hidden + ARIA hidden so screen readers skip
        // it too. Real humans never interact with it; bots fill every
        // input on the page. Server silently accepts+discards when non-
        // empty. Kept identical to prior version.
        +   '<div aria-hidden="true" style="position:absolute;left:-9999px;top:auto;width:1px;height:1px;overflow:hidden;">'
        +     '<label for="' + id + '-website">Website (leave empty)</label>'
        +     '<input type="text" id="' + id + '-website" name="website" tabindex="-1" autocomplete="off" />'
        +   '</div>'
        +   '<button id="' + id + '-submit" type="button" class="hdlw-cta">See my results →</button>'
        +   '<p class="hdlw-privacy">Your details are shared only with <b>' + pracForCopy + '</b>.</p>'
        + '</div>';

      if (!isInv) {
        if (cfg.prefillName) document.getElementById(id + '-name').value = cfg.prefillName;
        if (cfg.prefillEmail) {
          var emailBox = document.getElementById(id + '-email');
          emailBox.value = cfg.prefillEmail;
          if (cfg.lockEmail) { emailBox.readOnly = true; emailBox.setAttribute('aria-readonly', 'true'); }
        }
      }

      document.getElementById(id + '-submit').addEventListener('click', function () {
        var name = isInv ? inviteName : valOf(id + '-name');
        var email = isInv ? inviteEmail : valOf(id + '-email');
        var phone = isInv ? '' : valOf(id + '-phone');
        if (!name || !email) {
          if (!isInv) {
            if (!name) markErr(id + '-name');
            if (!email) markErr(id + '-email');
          }
          return;
        }
        // v0.29.1 — disable submit immediately to prevent double-fire (the
        // server has its own 60s dedupe transient as the safety-net). Re-
        // enabling on the result page is unnecessary; user is past contact.
        var btnEl = document.getElementById(id + '-submit');
        if (btnEl) {
          btnEl.disabled = true;
          btnEl.textContent = 'Sending…';
        }
        answers._name = name;
        answers._email = email;
        answers._phone = phone;
        // v0.43.0 - front-door safety screen before the result (flag-gated).
        // Off = identical to before. On = collect the 2 safety answers + fire
        // any crisis/hard interrupt, then goTo(10).
        if (cfg.safetyScreen && !answers._safetyDone) {
          tell('hdlw:safety-check');
          (cfg.safetyNotice ? renderSafetyScreenV2 : renderSafetyScreen)();
        } else {
          goTo(10);
        }
      });
    }

    // --- v0.43.0 Front-door safety screen ---
    //
    // Shown after Contact, before the result, ONLY when cfg.safetyScreen is
    // true (the global dark flag). A short FIXED symptom + mental-health
    // check. Ticks are mapped to medical flags server-side
    // (HDLV2_Safety_Screen). A crisis tick (self-harm) or a hard symptom
    // fires an on-screen interrupt before the result is shown.
    var SFX_SYMPTOMS = [
      { k: 'chest_pain',        t: 'Chest pain or pressure, especially on effort' },
      { k: 'breathless',        t: 'Unusual breathlessness — at rest, lying flat, or with light effort' },
      { k: 'fainting',          t: 'Fainting, blackouts, or near-blackouts' },
      { k: 'stroke_weakness',   t: 'Sudden weakness or numbness, especially on one side' },
      { k: 'stroke_speech',     t: 'Sudden trouble speaking or finding words' },
      { k: 'stroke_vision',     t: 'Sudden loss of vision, or double vision' },
      { k: 'worst_headache',    t: 'A sudden, severe headache unlike any before' },
      { k: 'weight_loss',       t: 'Losing weight without trying' },
      { k: 'new_lump',          t: 'A new lump anywhere' },
      { k: 'bleeding',          t: 'Blood in your stool, urine, or when you cough' },
      { k: 'swallowing',        t: 'Difficulty or pain swallowing' },
      { k: 'persistent_cough',  t: 'A cough lasting more than three weeks' },
      { k: 'changing_mole',     t: 'A mole or skin patch that is changing' },
      { k: 'abnormal_bleeding', t: 'Bleeding after the menopause, or unusually heavy or irregular bleeding' }
    ];
    var SFX_MH = [
      { k: 'low_mood',        t: 'Persistent low mood for weeks at a time' },
      { k: 'anxiety',         t: 'Severe anxiety affecting sleep, work, or relationships' },
      { k: 'self_harm',       t: 'Thoughts of harming myself' },
      { k: 'life_not_worth',  t: 'Thoughts that life might not be worth living' }
    ];
    var sfxSel = { symptoms: {}, mh: {} };

    function sfxRow(group, item) {
      var sel = sfxSel[group][item.k] ? ' hdlw-selected' : '';
      return '<div class="hdlw-opt hdlw-sfx-opt' + sel + '" data-sfx-group="' + group + '" data-sfx-key="' + item.k + '">'
        +   '<span class="hdlw-sfx-box" aria-hidden="true"></span>'
        +   '<span class="hdlw-opt-text">' + item.t + '</span>'
        + '</div>';
    }

    function sfxNoneRow(group, label) {
      var sel = sfxSel[group].__none ? ' hdlw-selected' : '';
      return '<div class="hdlw-opt hdlw-sfx-opt hdlw-sfx-none' + sel + '" data-sfx-group="' + group + '" data-sfx-key="__none">'
        +   '<span class="hdlw-sfx-box" aria-hidden="true"></span>'
        +   '<span class="hdlw-opt-text">' + label + '</span>'
        + '</div>';
    }

    function sfxBindToggles() {
      var opts = contentEl.querySelectorAll('.hdlw-sfx-opt');
      for (var i = 0; i < opts.length; i++) {
        opts[i].addEventListener('click', function () {
          var g = this.getAttribute('data-sfx-group');
          var k = this.getAttribute('data-sfx-key');
          if (k === '__none') {
            var was = !!sfxSel[g].__none;
            sfxSel[g] = {};
            if (!was) sfxSel[g].__none = true;
          } else {
            if (sfxSel[g].__none) delete sfxSel[g].__none;
            if (sfxSel[g][k]) delete sfxSel[g][k]; else sfxSel[g][k] = true;
          }
          var rows = contentEl.querySelectorAll('.hdlw-sfx-opt[data-sfx-group="' + g + '"]');
          for (var j = 0; j < rows.length; j++) {
            var rk = rows[j].getAttribute('data-sfx-key');
            if (sfxSel[g][rk]) rows[j].classList.add('hdlw-selected');
            else rows[j].classList.remove('hdlw-selected');
          }
        });
      }
    }

    function renderSafetyScreen() {
      var np = document.getElementById(id + '-nav-prev'); if (np) np.style.display = 'none';
      var nx = document.getElementById(id + '-nav-next'); if (nx) nx.style.display = 'none';
      if (stepEl) stepEl.innerHTML = '<b>Safety</b>';
      // v0.43.3 — widen for this two-section step. The host mount (e.g. altituding’s
      // #hdl-widget-NN) caps the widget at 480px; break out of that cap like the
      // result page does (el.maxWidth:none), then cap the shell at 880px so it
      // centres instead of spanning the full container.
      var sfxShell = contentEl.closest('.hdlw-shell');
      if (sfxShell) {
        if (sfxShell.parentElement) sfxShell.parentElement.style.maxWidth = 'none';
        sfxShell.style.maxWidth = '880px';
      }

      var symHtml = '';
      for (var a = 0; a < SFX_SYMPTOMS.length; a++) symHtml += sfxRow('symptoms', SFX_SYMPTOMS[a]);
      var mhHtml = '';
      for (var b = 0; b < SFX_MH.length; b++) mhHtml += sfxRow('mh', SFX_MH[b]);

      contentEl.innerHTML = ''
        + '<div class="hdlw-sfx-sec">'
        +   '<div class="hdlw-q-opener">'
        +     '<p class="hdlw-q-section">One last check · before your result</p>'
        +     '<h2 class="hdlw-q-title">A quick safety check</h2>'
        +     '<div class="hdlw-q-rule"></div>'
        +     '<p class="hdlw-q-prompt">This isn’t a medical assessment — but part of our job is to notice anything that deserves a doctor’s eye before we build your plan. Tick anything you’ve noticed in the last 6–12 months, even once or twice.</p>'
        +   '</div>'
        +   '<div class="hdlw-sfx-grid">' + symHtml + sfxNoneRow('symptoms', 'None of these') + '</div>'
        + '</div>'
        + '<div class="hdlw-sfx-sec">'
        +   '<div class="hdlw-q-opener">'
        +     '<p class="hdlw-q-section">Optional &amp; confidential</p>'
        +     '<h2 class="hdlw-q-title">How you’ve been feeling</h2>'
        +     '<div class="hdlw-q-rule"></div>'
        +     '<p class="hdlw-q-prompt">And how have you been feeling in yourself lately? Skip anything you’d rather not answer.</p>'
        +   '</div>'
        +   '<div class="hdlw-sfx-grid">' + mhHtml + sfxNoneRow('mh', 'None of these · I’d rather not say') + '</div>'
        + '</div>'
        + '<div class="hdlw-fields" style="padding-top:0;">'
        +   '<button id="' + id + '-sfx-continue" type="button" class="hdlw-cta">See my results →</button>'
        +   '<p class="hdlw-privacy">If something feels like an emergency, call <b>999</b>.</p>'
        + '</div>';

      sfxBindToggles();
      var cont = document.getElementById(id + '-sfx-continue');
      if (cont) cont.addEventListener('click', sfxContinue);
    }

    function sfxCollect() {
      var picked = {};
      var sym = [];
      for (var k in sfxSel.symptoms) { if (k !== '__none' && sfxSel.symptoms[k]) sym.push(k); }
      var mh = [];
      for (var m in sfxSel.mh) { if (m !== '__none' && sfxSel.mh[m]) mh.push(m); }
      if (sym.length) picked.symptoms = sym;
      if (mh.length) picked.mh = mh;
      return picked;
    }

    function sfxContinue() {
      // v0.43.3 — restore widths before leaving (crisis/hard render narrow; the
      // result re-widens itself). Reverts the shell + the host-mount breakout.
      var sfxShell = contentEl.closest('.hdlw-shell');
      if (sfxShell) {
        sfxShell.style.maxWidth = '';
        if (sfxShell.parentElement) sfxShell.parentElement.style.maxWidth = '';
      }
      var picked = sfxCollect();
      answers._safety = (picked.symptoms || picked.mh) ? picked : null;
      answers._safetyDone = true;
      var mh = picked.mh || [];
      var crisis = mh.indexOf('self_harm') > -1 || mh.indexOf('life_not_worth') > -1;
      var hasHard = !!(picked.symptoms && picked.symptoms.length);
      if (crisis) { renderCrisisScreen(hasHard); return; }
      if (hasHard) { renderHardScreen(); return; }
      goTo(10);
    }

    function renderCrisisScreen(hasHard) {
      contentEl.innerHTML = ''
        + '<div class="hdlw-q-opener">'
        +   '<p class="hdlw-q-section">You don’t have to face this alone</p>'
        +   '<h2 class="hdlw-q-title">Please reach out — now</h2>'
        +   '<div class="hdlw-q-rule"></div>'
        +   '<p class="hdlw-q-prompt">Thank you for being honest. What you shared matters. These lines are free, confidential, and open right now.</p>'
        + '</div>'
        + '<div class="hdlw-callout"><p class="hdlw-callout-body">'
        +   'If you feel unsafe right now: call <b>999</b> or go to A&amp;E.<br>'
        +   '<b>Samaritans</b> — call <b>116 123</b>, any time.<br>'
        +   '<b>NHS 111</b> — then choose the mental-health option.<br>'
        +   '<b>Shout</b> — text <b>85258</b>.'
        + '</p></div>'
        + '<div class="hdlw-fields" style="padding-top:0;">'
        +   '<button id="' + id + '-sfx-go" type="button" class="hdlw-cta">' + (hasHard ? 'Continue' : 'See my results →') + '</button>'
        + '</div>';
      var go = document.getElementById(id + '-sfx-go');
      if (go) go.addEventListener('click', function () { if (hasHard) renderHardScreen(); else goTo(10); });
    }

    function renderHardScreen() {
      contentEl.innerHTML = ''
        + '<div class="hdlw-q-opener">'
        +   '<p class="hdlw-q-section">Worth a doctor’s eye</p>'
        +   '<h2 class="hdlw-q-title">One thing before your result</h2>'
        +   '<div class="hdlw-q-rule"></div>'
        +   '<p class="hdlw-q-prompt">You mentioned something it’s worth having a doctor look at before we build your plan. This isn’t a diagnosis — but please don’t sit on it.</p>'
        + '</div>'
        + '<div class="hdlw-callout"><p class="hdlw-callout-body">'
        +   'Please contact <b>NHS 111</b> or your <b>GP</b> soon. If anything is severe or came on suddenly, call <b>999</b>.'
        + '</p></div>'
        + '<div class="hdlw-fields" style="padding-top:0;">'
        +   '<button id="' + id + '-sfx-go2" type="button" class="hdlw-cta">I’ve seen this — show my result →</button>'
        + '</div>';
      var go2 = document.getElementById(id + '-sfx-go2');
      if (go2) go2.addEventListener('click', function () { goTo(10); });
    }

    // --- v0.48.66 Safety notice by country (cfg.safetyNotice, hdlv2_ff_safety_notice_v2) ---
    //
    // The same check with the server's rows and the "automatic" line above it,
    // then one of three fixed notices chosen by each row's tier, in the numbers
    // of the visitor's country (a menu changes it). The press rides in the lead
    // POST as safety_ack. Switch off = the functions above, untouched.
    var sfxCountry = '';

    function renderSafetyScreenV2() {
      var sn = cfg.safetyNotice, lang = sfxLang(sn), T = sn.notices[lang];
      injectNoticeStyles();
      sfxCountry = (visitorGeo && visitorGeo.country) || '';
      var np = document.getElementById(id + '-nav-prev'); if (np) np.style.display = 'none';
      var nx = document.getElementById(id + '-nav-next'); if (nx) nx.style.display = 'none';
      if (stepEl) stepEl.innerHTML = '<b>Safety</b>';
      var sfxShell = contentEl.closest('.hdlw-shell');
      if (sfxShell) {
        if (sfxShell.parentElement) sfxShell.parentElement.style.maxWidth = 'none';
        sfxShell.style.maxWidth = '880px';
      }
      var esc = function (r) { return { k: escHtml(r.k), t: escHtml(r.t) }; };
      var symHtml = '', mhHtml = '';
      for (var a = 0; a < sn.rows.symptoms.length; a++) symHtml += sfxRow('symptoms', esc(sn.rows.symptoms[a]));
      for (var b = 0; b < sn.rows.mh.length; b++) mhHtml += sfxRow('mh', esc(sn.rows.mh[b]));

      contentEl.innerHTML = ''
        + '<div class="hdlw-sfx-sec">'
        +   '<div class="hdlw-q-opener">'
        +     '<p class="hdlw-q-section">One last check · before your result</p>'
        +     '<h2 class="hdlw-q-title">A quick safety check</h2>'
        +     '<div class="hdlw-q-rule"></div>'
        +     '<p class="hdlw-q-prompt">This isn’t a medical assessment — but part of our job is to notice anything that deserves a doctor’s eye before we build your plan. Tick anything you’ve noticed in the last 6–12 months, even once or twice.</p>'
        +   '</div>'
        +   '<div class="hdlw-callout hdlw-sfx-notice" lang="' + escHtml(lang) + '" translate="no"><p class="hdlw-callout-body">' + sfxFill(T.check, sfxRowFor(sn, sfxCountry)) + '</p></div>'
        +   '<div class="hdlw-sfx-grid">' + symHtml + sfxNoneRow('symptoms', 'None of these') + '</div>'
        + '</div>'
        + '<div class="hdlw-sfx-sec">'
        +   '<div class="hdlw-q-opener">'
        +     '<p class="hdlw-q-section">Optional &amp; confidential</p>'
        +     '<h2 class="hdlw-q-title">How you’ve been feeling</h2>'
        +     '<div class="hdlw-q-rule"></div>'
        +     '<p class="hdlw-q-prompt">And how have you been feeling in yourself lately? Skip anything you’d rather not answer.</p>'
        +   '</div>'
        +   '<div class="hdlw-sfx-grid">' + mhHtml + sfxNoneRow('mh', 'None of these · I’d rather not say') + '</div>'
        + '</div>'
        + '<div class="hdlw-fields" style="padding-top:0;">'
        +   '<button id="' + id + '-sfx-continue" type="button" class="hdlw-cta">See my results →</button>'
        + '</div>';

      sfxBindToggles();
      var cont = document.getElementById(id + '-sfx-continue');
      if (cont) cont.addEventListener('click', sfxContinueV2);
    }

    function sfxContinueV2() {
      var sfxShell = contentEl.closest('.hdlw-shell');
      if (sfxShell) {
        sfxShell.style.maxWidth = '';
        if (sfxShell.parentElement) sfxShell.parentElement.style.maxWidth = '';
      }
      var picked = sfxCollect();
      answers._safety = (picked.symptoms || picked.mh) ? picked : null;
      answers._safetyDone = true;
      var t = sfxTiers(cfg.safetyNotice, picked);
      var next = t.a ? 'a' : (t.b ? 'b' : '');
      if (t.c) { renderNoticeV2('c', next, t.a && t.b); return; }
      if (next) { renderNoticeV2(next, '', t.a && t.b); return; }
      goTo(10);
    }

    // kind = the notice on screen; next = the notice after C (or ''); also = A's extra line.
    function renderNoticeV2(kind, next, also) {
      var sn = cfg.safetyNotice, lang = sfxLang(sn);
      var btn = kind === 'c' ? (next ? 'Continue' : 'See my results →') : '';
      contentEl.innerHTML = sfxNoticeHtml(sn, lang, kind, sfxCountry, also, id, btn);
      if (contentEl.scrollIntoView) contentEl.scrollIntoView({ block: 'start' });
      var sel = document.getElementById(id + '-sfx-country');
      if (sel) sel.addEventListener('change', function () {
        sfxCountry = sel.value;
        renderNoticeV2(kind, next, also);
        var again = document.getElementById(id + '-sfx-country');
        if (again) again.focus();
      });
      var go = document.getElementById(id + '-sfx-go');
      if (go) go.addEventListener('click', function () {
        if (kind === 'c' && next) { renderNoticeV2(next, '', also); return; }
        answers._safetyAck = { notice: kind, version: sn.version, country: sfxCountry };
        goTo(10);
        var res = contentEl.querySelector('.hdlw-r');
        if (res) res.insertAdjacentHTML('afterbegin', sfxReminderHtml(sn, lang, kind, sfxCountry));
      });
    }

    // Plan 83 (cfg.safetyAck) — where the tick lists were, information only: no box, no field, nothing kept
    // about what was read. goTo shows it once, before the result.
    function renderSafetyInfo() {
      injectAckStyles();
      var np = document.getElementById(id + '-nav-prev'); if (np) np.style.display = 'none';
      var nx = document.getElementById(id + '-nav-next'); if (nx) nx.style.display = 'none';
      if (stepEl) stepEl.innerHTML = '<b>Safety</b>';
      contentEl.innerHTML = ackInfoHtml(cfg.safetyAck, SFX_SYMPTOMS, SFX_MH, id);
      tell('hdlw:safety-check'); // plan 98: as the old step did, so the host page stops its "finish your questions" reminder
      if (contentEl.scrollIntoView) contentEl.scrollIntoView({ block: 'start' });
      document.getElementById(id + '-ack-go').addEventListener('click', function () { infoSeen = true; goTo(10); });
    }

    // v0.48.90 (plan 7, Push A) — the page that hosts the widget is told when the answers are saved (or safely
    // held) and when the visitor reaches the safety check, which everybody with the check sees, so it says
    // nothing about what was ticked. The detail is the e-mail typed at the contact step, nothing else.
    // It stays on the widget's own element (no bubbling): Altituding listens there to stop its one reminder
    // e-mail; other scripts on a partner's page are not told, and a host that does not listen sees no change.
    // v0.49.41 (plan 127): the finished signal also carries the lead reply's buy_pass (when well shaped), for a buyer who paid
    // first and whose page asks the shop to open the form. On this element only, like the e-mail.
    function tell(type, pass) {
      if (!cfg.apiUrl || typeof CustomEvent !== 'function') return;
      var detail = { email: answers._email };
      if (typeof pass === 'string' && /^b\d{10}\.[a-f0-9]{64}$/.test(pass)) detail.buy_pass = pass;
      el.dispatchEvent(new CustomEvent(type, { bubbles: false, detail: detail }));
    }

    // v0.48.80 (2f) — the answers are saved, or safely held: nothing waits in this browser any more, and the page
    // that hosts the widget is told, so it can mark its own sign-up as finished. Neither asks the switch: with it
    // off a person who finished must still be marked.
    function finished(data) {
      kept.drop();
      tell('hdlw:finished', data && data.buy_pass);
    }

    // v0.48.91 (plan 7, F12) — answers kept in this browser may be another person's (a shared computer), so
    // nothing of them is shown or scored until the visitor picks Continue. Start again wipes them. The screen
    // uses the question screen's own classes; no question, answer or step number of the kept copy is drawn.
    function showResumeChoice() {
      injectResumeStyles();
      contentEl.innerHTML = ''
        + '<div class="hdlw-q-opener">'
        +   '<h2 class="hdlw-q-title">Continue or start again?</h2>'
        +   '<div class="hdlw-q-rule"></div>'
        +   '<p class="hdlw-q-prompt">This browser kept answers from an earlier visit.</p>'
        + '</div>'
        + '<div class="hdlw-fields">'
        +   '<button type="button" class="hdlw-cta hdlw-resume-continue">Continue</button>'
        +   '<button type="button" class="hdlw-resume-again">Start again</button>'
        + '</div>';
      var go = contentEl.querySelector('.hdlw-resume-continue'), again = contentEl.querySelector('.hdlw-resume-again');
      // As advance(): the screen moves after 250 ms with both buttons disabled, so the second press of a
      // double-click lands on a disabled button, never on an answer of the question that opens next.
      function pick(then) {
        return function () {
          go.disabled = again.disabled = true;
          setTimeout(then, 250);
        };
      }
      go.addEventListener('click', pick(function () {
        answers = resumed.answers;
        goTo(resumeStep(answers, resumed.step));
      }));
      again.addEventListener('click', pick(function () {
        kept.drop();
        goTo(0);
      }));
    }

    // --- Results ---
    //
    // Phase 17 (v0.22.26) \u2014 full mockup parity. Replaces the previous narrow
    // gauge-only view with the same hero / 3-stat / gauge / Awaken / What
    // Happens Next / practitioner-footer layout shown on /assessment/.
    // Renders into the widget's contentEl plus widens the outer shell (the
    // funnel header + progress bar) by hiding them, since the result is
    // semantically a different page from the funnel.
    //
    // Two CTAs below the What Happens Next list:
    //   1. Continue to Stage 2 \u2014 populated async after the lead-capture
    //      POST returns a form_token (invite-fast-path) or replaced with
    //      the pending-verification card.
    //   2. Book a session \u2014 uses cfg.ctaLink. Always visible if a link is
    //      configured for this practitioner; hidden otherwise so we never
    //      ship a dead button.
    //
    // Awaken commentary is a deterministic 3-paragraph builder \u2014 no AI
    // call. Practitioner sites embed the widget in a sandbox so we keep
    // every style inline.
    function renderResult() {
      // v0.48.19 — never post without the contact step: any path that lands
      // here with no name or email goes back to "Where shall we send it?".
      if (!answers._name || !answers._email) {
        goTo(9);
        if (!inviteToken) {
          if (!valOf(id + '-name')) markErr(id + '-name');
          if (!valOf(id + '-email')) markErr(id + '-email');
        }
        return;
      }
      // Local HTML-escape helper. Defence in depth — the only user-supplied
      // strings here are answers._name and cfg.pracName, but both flow into
      // an HTML string concatenation, so we sanitise before insertion.
      function escapeHtml(s) {
        var d = document.createElement('div');
        d.textContent = s == null ? '' : String(s);
        return d.innerHTML.replace(/"/g, '&quot;');
      }

      var r = compute(answers);
      var rate = r.rate;
      var rateDisplay = (Math.round(rate * 100) / 100).toFixed(2);
      var age = parseInt(answers.q1_age, 10) || 0;
      var bio = age > 0 ? Math.round(rate * age * 10) / 10 : null;
      var diff = (bio !== null && age > 0) ? Math.round((bio - age) * 10) / 10 : null;

      var firstName = (answers._name || '').split(/\s+/)[0] || 'there';
      var greeting = firstName === 'there' ? 'Hi there \u2014' : 'Hi ' + firstName + ' \u2014';

      // Rate band drives the headline copy + the Awaken third paragraph.
      var bandColor, bandLabel, bandClass, awakenP1, awakenP3;
      var pct = Math.abs(Math.round((rate - 1) * 100));
      if (rate <= 0.95) {
        bandColor = '#166534'; // good (green)
        bandClass = 'good';
        bandLabel = 'Slower \u2014 in your favour';
        awakenP1  = firstName + ', your rate of ageing of ' + rateDisplay + '\u00d7 tells us you\u2019re currently ageing about ' + pct + '% slower than the calendar suggests. That puts your biological age at ' + (bio !== null ? bio + ' years' : 'in line with your chronological age') + (age ? ', against your chronological age of ' + age + '.' : '.');
        awakenP3  = 'A ' + rateDisplay + '\u00d7 rate means your current habits are working in your favour. The Full Report shows what matters most to you and what your real measurements say, so your practitioner can plan with you.';
      } else if (rate <= 1.05) {
        bandColor = '#3d8da0'; // average (teal)
        bandClass = 'avg';
        bandLabel = 'On average';
        awakenP1  = firstName + ', your rate of ageing of ' + rateDisplay + '\u00d7 puts you roughly at the population average. Your biological age is ' + (bio !== null ? bio + ' years' : 'close to your chronological age') + (age ? ', against your chronological ' + age + '.' : '.');
        awakenP3  = 'A ' + rateDisplay + '\u00d7 rate is right around average \u2014 small, focused changes could shift this meaningfully. The Full Report shows what matters most to you and what your real measurements say, so your practitioner can plan with you.';
      } else {
        bandColor = '#c2410c'; // warn (amber-red)
        bandClass = 'warn';
        bandLabel = 'Faster \u2014 let\u2019s work on this';
        awakenP1  = firstName + ', your rate of ageing of ' + rateDisplay + '\u00d7 tells us you\u2019re currently ageing about ' + pct + '% faster than the calendar suggests. That puts your biological age at ' + (bio !== null ? bio + ' years' : 'ahead of your chronological age') + (age && bio !== null ? ' even though your real age is ' + age + '.' : '.');
        awakenP3  = 'The good news: a ' + rateDisplay + '\u00d7 rate is well inside the range that responds quickly to focused changes in strength training, sleep consistency and daily movement. Your practitioner will use this gauge as the baseline for everything that follows.';
      }
      var awakenP2 = 'This isn\u2019t a verdict \u2014 it\u2019s a starting picture. The 9 questions captured your activity, sleep, social, smoking and diet patterns. The result reflects today, not tomorrow. Most of these levers are within your control.';
      // v0.49.16 (plan 22; hdlv2_ff_stage1_result_words) — Matthew's line for each result (his drawing of 26 Nov)
      // in place of paragraphs 2 and 3; the facts paragraph stays.
      if (cfg.resultWords) {
        awakenP2 = {
          good: 'You\u2019re ageing slower than the population average. Something you\u2019re doing is working. The question is what, and what\u2019s quietly working against you.',
          avg: 'You\u2019re ageing at about the population average. That sounds fine, until you remember the average road is the one where the stairs, the floor and lifting the suitcase slowly get harder.',
          warn: 'You\u2019re currently ageing faster than the population average. That isn\u2019t a verdict. It\u2019s the clearest signal you\u2019ll get that something is pushing your number up.'
        }[bandClass];
        awakenP3 = '';
      }

      // v0.48.77 (2c) — hdlv2_ff_result_offer: on the paths that show the thank-you card (never the
      // practitioner-invited one) the card sells the Full Report like the Stage 1 e-mail.
      var bandKey = { good: 'green', avg: 'blue', warn: 'red' }[bandClass];
      var offerHref = fastInvite ? '' : resultOfferHref(cfg.resultOffer, bandKey, answers._email);
      // v0.49.37 (plan 118; hdlv2_ff_stage1_email_only) — the public free check: the result goes by e-mail only.
      var emailOnly = !!(offerHref && !inviteToken && cfg.resultOffer.email_only);

      var diffLabel = '';
      if (diff !== null) {
        if (diff > 0)      diffLabel = '+' + diff + ' yrs vs chronological';
        else if (diff < 0) diffLabel = diff + ' yrs vs chronological';
        else               diffLabel = 'in line with chronological';
      }

      // Practitioner footer initials \u2014 fall back to "HDL" if we don't have
      // a practitioner name (which would be unusual since the widget is
      // always tied to a practitioner_id).
      var pracInitials = cfg.pracName
        ? cfg.pracName.split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join('')
        : 'HDL';

      // Widen the outer shell for the result page only and hide the funnel
      // chrome (header strip, progress bar, footer practitioner block) — the
      // result page renders its own .hdlw-r-prac-foot at the bottom.
      //
      // v0.22.28 / v0.36.0 — the funnel shell carries its own .hdlw-shell
      // (480px max-width) + .hdlw-card (border, cream paper). The result
      // band needs more room (1080px) and a transparent canvas so each
      // result card renders its own border/shadow without double frames.
      el.style.maxWidth = 'none';
      var innerShell = el.firstElementChild; // .hdlw-shell
      if (innerShell) {
        innerShell.style.maxWidth = '1080px';
      }
      var funnelCard = el.querySelector('.hdlw-card');
      if (funnelCard) {
        funnelCard.style.border = '0';
        funnelCard.style.boxShadow = 'none';
        funnelCard.style.background = 'transparent';
        funnelCard.style.borderRadius = '0';
        funnelCard.style.overflow = 'visible';
        funnelCard.style.backgroundImage = 'none';
      }
      var funnelHeader = el.querySelector('.hdlw-header');
      if (funnelHeader) funnelHeader.style.display = 'none';
      var funnelProgress = el.querySelector('.hdlw-progress');
      if (funnelProgress) funnelProgress.style.display = 'none';
      var funnelFooter = el.querySelector('.hdlw-footer');
      if (funnelFooter) funnelFooter.style.display = 'none';

      var hasCtaLink = !!(cfg.ctaLink && cfg.ctaLink !== '#');

      // v0.35.0 (Phase O) — Book-a-Session visibility rules:
      //   - Invite path: show whenever cta_link is configured (unchanged from
      //     v0.34.x; the practitioner already approved this client).
      //   - Public path: show ONLY when the practitioner has opted in via
      //     widget_config.show_book_button_after_widget. Default OFF per
      //     Matthew's "no button on public-path result page" rule from the
      //     2026-05-? smoke-test transcript ("a button means that they
      //     probably think something should happen … having like a dead end
      //     will feel difficult"). Practitioners who want a single Calendly
      //     CTA on their embed can flip the toggle in Widget Settings.
      var showBookOnPublic = !!cfg.showBookOnPublic;
      var showBook = hasCtaLink && (fastInvite || showBookOnPublic);
      var bookSessionBtn = showBook
        ? '<a class="hdlw-r-btn-secondary" href="' + cfg.ctaLink + '" target="_blank" rel="noopener">' + escapeHtml(cfg.ctaText) + '</a>'
        : '';

      // v0.22.29 \u2014 match mockup proportions exactly (mockups/stage1-result.html).
      // Inject one <style> block scoped under .hdlw-r so the result page can
      // use real classes + a media query (inline styles can't carry @media).
      // Mobile collapse at 640px \u2192 stat-strip becomes single column. Above
      // that, full mockup layout: 3-col stat strip, larger Source-Serif
      // headings, generous card padding.
      var SERIF = "'Source Serif Pro', Georgia, serif";
      // Make sure the practitioner site has Source Serif Pro available \u2014 the
      // widget can't assume the host page loads it. Fetched once per render.
      if (!document.getElementById('hdlw-fonts')) {
        var fontsLink = document.createElement('link');
        fontsLink.id = 'hdlw-fonts';
        fontsLink.rel = 'stylesheet';
        fontsLink.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Source+Serif+Pro:wght@400;600&display=swap';
        document.head.appendChild(fontsLink);
      }

      contentEl.innerHTML = ''
        + '<style>'
        + '.hdlw-r{font-family:' + B.body + ';color:#111;line-height:1.6;}'
        + '.hdlw-r-hero{position:relative;background:linear-gradient(135deg,#3d8da0 0%,#5bb0c4 100%);color:#fff;border-radius:14px;padding:32px 36px;margin:0 0 20px;overflow:hidden;}'
        + '.hdlw-r-hero::before{content:"";position:absolute;inset:0;background:radial-gradient(circle at 80% 20%,rgba(255,255,255,0.12),transparent 60%);pointer-events:none;}'
        + '.hdlw-r-hero-row{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;position:relative;}'
        + '.hdlw-r-hero-greeting{font-size:14px;opacity:0.85;margin:0 0 4px;font-weight:500;}'
        + '.hdlw-r-hero-title{font-family:' + SERIF + ';font-size:32px;font-weight:600;margin:0;letter-spacing:-0.02em;line-height:1.15;color:#fff;}'
        + '.hdlw-r-hero-pill{background:#fff;color:#3d8da0;font-size:12px;font-weight:600;padding:6px 14px;border-radius:999px;letter-spacing:0.02em;flex-shrink:0;white-space:nowrap;}'
        + '.hdlw-r-hero-body{font-size:15px;opacity:0.92;margin:14px 0 0;max-width:560px;line-height:1.6;position:relative;}'
        + '.hdlw-r-stat-strip{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin:0 0 20px;}'
        + '.hdlw-r-stat{background:#fff;border:1px solid #e4e6ea;border-radius:12px;padding:18px 20px;text-align:center;}'
        + '.hdlw-r-stat-label{font-size:12px;color:#555;text-transform:uppercase;letter-spacing:0.06em;font-weight:600;margin:0 0 8px;}'
        + '.hdlw-r-stat-value{font-family:' + SERIF + ';font-size:30px;font-weight:600;color:#111;margin:0;line-height:1.1;}'
        + '.hdlw-r-stat-note{font-size:12px;margin:6px 0 0;font-weight:500;}'
        + '.hdlw-r-stat-note.warn{color:#c2410c;}.hdlw-r-stat-note.good{color:#166534;}.hdlw-r-stat-note.avg{color:#3d8da0;}.hdlw-r-stat-note.muted{color:#888;}'
        + '.hdlw-r-card{background:#fff;border:1px solid #e4e6ea;border-radius:14px;padding:28px 32px;margin:0 0 16px;}'
        + '.hdlw-r-card h2{font-family:' + SERIF + ';font-size:24px;font-weight:600;color:#111;margin:0 0 8px;letter-spacing:-0.01em;line-height:1.2;}'
        + '.hdlw-r-card .hdlw-r-lede{font-size:13px;color:#888;margin:0 0 18px;}'
        + '.hdlw-r-card p{margin:0 0 14px;font-size:15px;color:#555;line-height:1.75;}'
        + '.hdlw-r-card p:last-child{margin-bottom:0;}'
        + '.hdlw-r-card p strong{color:#111;font-weight:600;}'
        + '.hdlw-r-eyebrow{display:inline-block;font-size:11px;color:#3d8da0;font-weight:600;text-transform:uppercase;letter-spacing:0.08em;margin:0 0 10px;}'
        + '.hdlw-r-gauge-card{text-align:center;}'
        + '.hdlw-r-gauge-img{display:block;margin:8px auto 0;max-width:640px;width:100%;height:auto;}'
        + '.hdlw-r-next-list{counter-reset:step;list-style:none;padding:0;margin:0 0 22px;}'
        + '.hdlw-r-next-list li{counter-increment:step;position:relative;padding:14px 14px 14px 56px;font-size:14px;color:#555;line-height:1.5;background:#fafbfc;border:1px solid #e4e6ea;border-radius:10px;margin:0 0 8px;}'
        + '.hdlw-r-next-list li::before{content:counter(step);position:absolute;left:14px;top:50%;transform:translateY(-50%);width:28px;height:28px;border-radius:50%;background:#3d8da0;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:13px;}'
        + '.hdlw-r-next-list li strong{color:#111;font-weight:600;}'
        + '.hdlw-r-status{font-size:13px;color:#888;font-style:italic;}'
        + '.hdlw-r-notsaved, .hdlw-r-held{background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:14px 16px;text-align:left;color:#92400e;font-size:13.5px;line-height:1.5;font-style:normal;}'
        + '.hdlw-r-notsaved strong, .hdlw-r-held strong{display:block;margin-bottom:4px;}'
        + '.hdlw-r-again{margin-top:12px;padding:10px 22px;background:#004F59;color:#fff;border:1px solid #004F59;border-radius:999px;font-family:inherit;font-size:13.5px;font-weight:600;cursor:pointer;}'
        + '.hdlw-r-again:hover{background:#003a42;}'
        + '.hdlw-r-again:focus-visible{outline:2px solid #3d8da0;outline-offset:3px;}'
        + '.hdlw-r-again:disabled{opacity:.6;cursor:default;}'
        + '.hdlw-r-buttons{display:flex;flex-direction:column;align-items:center;gap:8px;}'
        + '.hdlw-r-buttons-continue{width:100%;display:flex;flex-direction:column;align-items:center;gap:8px;}'
        // v0.35.0 (Phase O) — public-path thank-you wall styling. Single
        // paragraph, generous breathing room, no CTA. Matches the "Awaken"
        // card font-stack so the page reads as one coherent visual.
        + '.hdlw-r-thanks-headline{font-family:' + SERIF + ';font-size:24px;font-weight:600;color:#111;margin:0 0 12px;letter-spacing:-0.01em;line-height:1.2;}'
        + '.hdlw-r-thanks-body{font-size:15px;color:#555;line-height:1.75;margin:0;}'
        // v0.48.77 (2c) — the offer card's small price line and its two soft boxes, as in the Stage 1 e-mail.
        + '.hdlw-r-card p.hdlw-r-price{font-size:13px;color:#888;margin:0;}'
        + '.hdlw-r-card p.hdlw-r-offer-email a{color:#3d8da0;text-decoration:underline;}'
        + '.hdlw-r-card p.hdlw-r-offer-note{border:1px solid #e4e6ea;border-radius:10px;padding:12px 16px;font-size:13px;line-height:1.6;color:#2c3e50;}'
        + '.hdlw-r-card p.hdlw-r-offer-quote{background:#f8f9fb;border-radius:10px;padding:18px 22px;font-style:italic;color:#2c3e50;}'
        + '.hdlw-r-btn-primary{display:inline-block;width:100%;max-width:320px;box-sizing:border-box;padding:12px 28px;background:#004F59;color:#fff;border:1px solid #004F59;border-radius:999px;text-decoration:none;font-size:14px;font-weight:600;text-align:center;transition:background .15s ease;}'
        + '.hdlw-r-btn-primary:hover{background:#003a42;border-color:#003a42;}'
        + '.hdlw-r-btn-secondary{display:inline-block;width:100%;max-width:320px;box-sizing:border-box;padding:12px 28px;background:#fff;color:#3d8da0;border:1px solid #3d8da0;border-radius:999px;text-decoration:none;font-size:14px;font-weight:600;text-align:center;transition:background .15s ease,color .15s ease;}'
        + '.hdlw-r-btn-secondary:hover{background:#3d8da0;color:#fff;}'
        + '.hdlw-r-email-note{font-size:12px;color:#888;margin:4px 0 0;text-align:center;}'
        // v0.36.14 — result-page footer drops the white card wrapper entirely.
        // Confirmation lines + practitioner identity now sit directly on the
        // page background (the warm-cream report bg). Editorial, not boxed.
        // Logo loses its white-square container too; wordmark renders naked.
        + '.hdlw-r-prac-foot{background:transparent;border:0;border-radius:0;padding:0;margin:24px 0 0;}'
        + '.hdlw-r-prac-foot-row{display:flex;flex-direction:column;align-items:flex-start;gap:6px;}'
        // Confirmation lines (✓ practitioner forwarded, ✉ email copy sent).
        // 17px Inter navy body, teal icon, bold dark-teal practitioner name.
        + '.hdlw-r-foot-line{display:flex;align-items:flex-start;gap:12px;margin:0 0 12px;font-family:' + B.body + ';font-size:17px;line-height:1.5;color:#2c3e50;}'
        + '.hdlw-r-foot-line:last-of-type{margin-bottom:0;}'
        + '.hdlw-r-foot-line b{color:#004F59;font-weight:600;font-style:normal;}'
        + '.hdlw-r-foot-icon{flex-shrink:0;width:22px;font-size:16px;line-height:1.5;color:#3d8da0;font-weight:700;text-align:center;}'
        + '.hdlw-r-foot-divider{border:0;border-top:1px solid #d6cdb7;margin:20px 0 18px;}'
        // Practitioner identity block — wordmark naked on top, overline,
        // name beneath. No wrapper, no chip, no border. Mirrors the form
        // footer pattern shipped in 0.36.12 so the widget reads as one
        // consistent practitioner identity treatment end-to-end.
        + '.hdlw-r-prac-foot-overline{font-family:' + B.body + ';font-size:10px;color:#888;letter-spacing:0.16em;text-transform:uppercase;font-weight:600;margin:6px 0 0;line-height:1.2;}'
        + '.hdlw-r-prac-foot-avatar{flex-shrink:0;width:42px;height:42px;border-radius:50%;background:#3d8da0;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:14px;}'
        + '.hdlw-r-prac-foot-name{margin:2px 0 0;font-size:18px;font-weight:600;color:#004F59;line-height:1.25;letter-spacing:-0.005em;}'
        + '.hdlw-r-prac-foot-role{font-size:12px;color:#888;margin:0;}'
        + '.hdlw-r-prac-foot-powered{font-size:12px;color:#888;}'
        + '.hdlw-r-prac-foot-powered strong{color:#111;font-weight:600;}'
        // v0.22.46 — 2-column page grid (LEFT: gauge + 3 stat cards stacked,
        // RIGHT: AWAKEN + What-Happens-Next + CTAs). Collapses to single
        // column at <=900px, keeping the data column first in source order.
        + '.hdlw-r-twocol{display:grid;grid-template-columns:1fr 1fr;gap:22px;align-items:start;margin:0 0 16px;}'
        + '.hdlw-r-twocol-left,.hdlw-r-twocol-right{display:flex;flex-direction:column;gap:16px;min-width:0;}'
        + '.hdlw-r-twocol-left .hdlw-r-stat{margin:0;padding:20px 24px;}'
        + '.hdlw-r-twocol-left .hdlw-r-card{margin:0;}'
        + '.hdlw-r-twocol-right .hdlw-r-card{margin:0;}'
        + '@media (max-width:900px){'
        +   '.hdlw-r-twocol{grid-template-columns:1fr;gap:16px;}'
        +   '.hdlw-r-gauge-img{max-width:360px;}'
        + '}'
        + '@media (max-width:640px){'
        +   '.hdlw-r-stat-strip{grid-template-columns:1fr;}'
        +   '.hdlw-r-hero{padding:24px 22px;}'
        +   '.hdlw-r-hero-title{font-size:24px;}'
        +   '.hdlw-r-hero-row{flex-direction:column;align-items:flex-start;}'
        +   '.hdlw-r-card{padding:22px 22px;}'
        +   '.hdlw-r-prac-foot-row{flex-direction:column;align-items:flex-start;}'
        + '}'
        // v0.49.15 (plan 21; hdlv2_ff_stage1_result_stack) — the same page in one column on a wide screen
        // too: the arrangement it already has at 900 px and under, in a centred reading column. 704 px: the
        // film (640 at most) then fills its card edge to edge, in line with the text of the cards under it.
        // The three .hdlw-r-stat cards in .hdlw-r-twocol-left share one row of three. Nothing here applies under 901 px.
        + ( cfg.resultStack
          ? '@media (min-width:901px){'
          +   '.hdlw-r-stack{max-width:704px;margin-left:auto;margin-right:auto;}'
          +   '.hdlw-r-stack .hdlw-r-twocol{grid-template-columns:1fr;gap:16px;}'
          +   '.hdlw-r-stack .hdlw-r-twocol-left{display:grid;grid-template-columns:repeat(3,1fr);}'
          +   '.hdlw-r-stack .hdlw-r-twocol-left>*{grid-column:1/-1;}'
          +   '.hdlw-r-stack .hdlw-r-twocol-left>.hdlw-r-stat{grid-column:auto;}'
          +   '.hdlw-r-stack .hdlw-r-gauge-img{max-width:360px;}'
          + '}'
          : '' )
        + '</style>'
        + ( emailOnly ? emailOnlyCardHtml(answers._name, answers._email, cfg.resultOffer.again_url, escapeHtml, id) : ''
        + '<div class="hdlw-r' + ( cfg.resultStack ? ' hdlw-r-stack' : '' ) + '">'
        // Hero
        + '<section class="hdlw-r-hero">'
        +   '<div class="hdlw-r-hero-row">'
        +     '<div>'
        +       '<p class="hdlw-r-hero-greeting">' + greeting + '</p>'
        +       '<h1 class="hdlw-r-hero-title">Your Quick Insight</h1>'
        +     '</div>'
        +     '<span class="hdlw-r-hero-pill">Stage 1</span>'
        +   '</div>'
        +   '<p class="hdlw-r-hero-body">' + (cfg.resultWords ? 'Your results are in. So many people never look until it\u2019s late in the game. You just did, and that matters.' : 'Here\u2019s your starting picture, built from your 9 quick answers.') + (offerHref ? '' : ' Next, your <em>WHY</em> \u2014 what really matters to you \u2014 turns this snapshot into a plan that\u2019s truly yours.') + '</p>'
        + '</section>'

        // v0.22.46 \u2014 2-column page grid below hero.
        // LEFT col: gauge card (top) + 3 stat cards stacked.
        // RIGHT col: AWAKEN commentary + What-Happens-Next + CTAs.
        // Collapses to single column at <=900px, with the LEFT (data) column
        // first in source order so it shows first when stacked.
        + '<div class="hdlw-r-twocol">'

        // LEFT: gauge (top) + 3 stat cards stacked
        +   '<div class="hdlw-r-twocol-left">'
        +     '<div class="hdlw-r-card hdlw-r-gauge-card">'
        +       '<span class="hdlw-r-eyebrow">Pace of Ageing</span>'
        +       '<h2>Your Health Gauge</h2>'
        +       '<p class="hdlw-r-lede">A snapshot of how fast you\u2019re ageing today, based on your quick answers.</p>'
        +       '<img class="hdlw-r-gauge-img" src="' + gaugeUrl(rate, cfg.gaugeScale) + '" alt="Rate of ageing gauge \u2014 ' + rateDisplay + '">'
        +       filmCoverHtml( ( cfg.resultOffer && !offerHref ? '' : bandVideoHtml(bandKey, cfg.bandVideos) || (offerHref ? bandVideoHtml('film', { film: cfg.resultOffer.video_url }) : '') ), cfg.filmCover ) // v0.48.83 (2j): the films sell the $27 report, so with the switch on no button means no film; v0.49.08 (plan 16): his picture over it with hdlv2_ff_stage1_film_cover on
        +     '</div>'
        +     '<div class="hdlw-r-stat">'
        +       '<p class="hdlw-r-stat-label">Rate of Ageing</p>'
        +       '<p class="hdlw-r-stat-value">' + rateDisplay + '\u00d7</p>'
        +       '<p class="hdlw-r-stat-note ' + bandClass + '">' + bandLabel + '</p>'
        +     '</div>'
        +     '<div class="hdlw-r-stat">'
        +       '<p class="hdlw-r-stat-label">Biological Age</p>'
        +       '<p class="hdlw-r-stat-value">' + (bio !== null ? bio.toFixed(1) + ' yrs' : '\u2014') + '</p>'
        +       '<p class="hdlw-r-stat-note ' + bandClass + '">' + escapeHtml(diffLabel) + '</p>'
        +     '</div>'
        +     '<div class="hdlw-r-stat">'
        +       '<p class="hdlw-r-stat-label">Chronological Age</p>'
        +       '<p class="hdlw-r-stat-value">' + (age > 0 ? age + ' yrs' : '\u2014') + '</p>'
        +       '<p class="hdlw-r-stat-note muted">Your real age</p>'
        +     '</div>'
        +   '</div>'

        // RIGHT: AWAKEN + What-Happens-Next + CTAs
        +   '<div class="hdlw-r-twocol-right">'
        +     '<div class="hdlw-r-card">'
        +       '<span class="hdlw-r-eyebrow">Awaken</span>'
        +       '<h2>What This Means For You</h2>'
        +       '<p class="hdlw-r-lede">A plain-English read of your gauge.</p>'
        +       '<p><strong>' + escapeHtml(awakenP1) + '</strong></p>'
        +       '<p>' + escapeHtml(awakenP2) + '</p>'
        +       ( awakenP3 ? '<p>' + escapeHtml(awakenP3) + '</p>' : '' )
        +     '</div>'
        // v0.35.0 (Phase O) \u2014 branch the "What Happens Next" card on the
        // submission path:
        //
        //   INVITE path (?invite=TOKEN): keep the existing 3-stage list +
        //   Continue button placeholder + Book button. Invite is by-
        //   definition a practitioner-approved client, so the multi-stage
        //   roadmap copy is honest \u2014 they CAN proceed once submit returns
        //   the form_token.
        //
        //   PUBLIC path: replace with Matthew's thank-you wall. Verbatim
        //   from the 2026-05-? smoke-test transcript: "your practitioner
        //   has been sent your data. Once they have looked at your data,
        //   you will receive another email." Zero buttons unless the
        //   practitioner explicitly opts in to a Book-a-Session via
        //   widget_config.show_book_button_after_widget. The dead-end is
        //   intentional: it forces the practitioner-confirm gate that
        //   keeps the dashboard spam-free.
        +     '<div class="hdlw-r-card">'
        +       ( fastInvite
            ? ''
            +   '<h2>What Happens Next</h2>'
            +   '<p class="hdlw-r-lede">Your gauge is a snapshot. The Full Report turns it into a plan.</p>'
            +   '<ol class="hdlw-r-next-list">'
            +     '<li><strong>The Full Report.</strong> What matters most to you, then your real measurements: the full picture, reviewed by your practitioner.</li>'
            +     '<li><strong>Your Trajectory Plan arrives.</strong> Reviewed by your practitioner, with your weekly Flight Plan to follow.</li>'
            +   '</ol>'
            +   '<div class="hdlw-r-buttons">'
            +     '<div id="' + id + '-continue" class="hdlw-r-buttons-continue">'
            +       '<div style="font-size:12px;color:#888;font-style:italic;">Sending your results\u2026</div>'
            +     '</div>'
            +     bookSessionBtn
            +   '</div>'
            : ''
            // v0.47.86 — nothing here may say "sent" until the server has
            // said saved: the thank-you stays hidden and -status reports.
            +   '<div id="' + id + '-status" class="hdlw-r-status" role="status" aria-live="polite">Sending your answers\u2026</div>'
            +   '<div id="' + id + '-thanks" hidden>'
            +     ( offerHref
                  ? resultOfferHtml(cfg.resultOffer, offerHref, escapeHtml, answers._email, !inviteToken, cfg.resultWords)
                  : '<h2 class="hdlw-r-thanks-headline">Thank you.</h2>'
                  + '<p class="hdlw-r-thanks-body">Your practitioner has been sent your data. Once they have looked at your data, you will receive another email.</p>' )
            +     ( showBook
                  ? '<div class="hdlw-r-buttons" style="margin-top:22px;">' + bookSessionBtn + '</div>'
                  : '' )
            +   '</div>'
        )
        +     '</div>'
        +     ( linkInvite ? '<div id="' + id + '-link" class="hdlw-r-card" role="region" aria-label="Share with ' + escapeHtml(linkFrom) + '" hidden></div>' : '' )
        +   '</div>'

        + '</div>' // end .hdlw-r-twocol

        // v0.36.13 \u2014 single footer card. Confirm lines on top (17px, big and
        // theme-matched), hairline divider, logo+name row beneath. All inside
        // one .hdlw-r-prac-foot wrapper so the page stops feeling like a
        // stack of separate boxes at the bottom of the report.
        + '<div class="hdlw-r-prac-foot">'
        + '<div id="' + id + '-sent" hidden>'
        +   ( cfg.pracName
            ? '<div class="hdlw-r-foot-line">'
              +   '<span class="hdlw-r-foot-icon">\u2713</span>'
              +   '<span>Your assessment is now with <b>' + escapeHtml(cfg.pracName) + '</b> — they’ll be in touch.</span>'
              + '</div>'
            : '' )
        +   '<div class="hdlw-r-foot-line">'
        // v0.36.15 \u2014 inline SVG envelope (was \u2709, which is in Unicode
        // Dingbats and missing from many webfont stacks; rendered as tofu).
        +     '<span class="hdlw-r-foot-icon"><svg viewBox="0 0 22 16" width="18" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><rect x="1" y="1" width="20" height="14" rx="1.5"/><path d="M1.6 2.6l9.4 6.8 9.4-6.8"/></svg></span>'
        +     '<span>A copy of your Quick Insight is on its way to your inbox.</span>'
        +   '</div>'
        + '</div>'
        +   '<hr class="hdlw-r-foot-divider" />'
        // v0.36.14 — practitioner identity stacked vertically (logo on top,
        // "Your practitioner" overline, name beneath). The .hdlw-r-prac-foot-left
        // flex-row wrapper is retired; logo + text are now direct children of
        // .hdlw-r-prac-foot-row. Logo loses its white container via the
        // .hdlw-r-prac-foot .hdlw-logo override in injectEditorialStyles.
        +   '<div class="hdlw-r-prac-foot-row">'
        +     ( cfg.logo
              ? '<div class="hdlw-logo" data-shape="' + escapeHtml(cfg.logoShape) + '"><img src="' + escapeHtml(cfg.logo) + '" alt=""></div>'
              : '<div class="hdlw-r-prac-foot-avatar">' + escapeHtml(pracInitials) + '</div>' )
        +     '<div>'
        +       '<p class="hdlw-r-prac-foot-overline">Your practitioner</p>'
        +       '<p class="hdlw-r-prac-foot-name">' + escapeHtml(cfg.pracName || 'Your longevity practitioner') + '</p>'
        +     '</div>'
        +   '</div>'
        + '</div>'
        + '</div>' ); // close .hdlw-r wrapper (plan 118: and the e-mail-only choice)

      // Send lead data. Server may respond in three shapes:
      //   - { form_token, rate }  → invite-fast-path (immediate continue)
      //   - { pending: true, masked_email, rate } → verification flow
      //   - WP_Error with status 429 → cooldown / rate limit
      var payload = {
        practitioner_id: parseInt(cfg.pracId, 10),
        name: answers._name, email: answers._email, phone: answers._phone || '',
        // Honeypot — invisible to real users, bots fill everything; server
        // silently accepts and discards if non-empty.
        website: (function () { var h = document.getElementById(id + '-website'); return h ? h.value : ''; })(),
        q1_age: answers.q1_age, q1_sex: answers.q1_sex,
        q2a: answers.q2a, q2b: answers.q2b,
        q3: answers.q3, q4: answers.q4, q5: answers.q5,
        q6: answers.q6, q7: answers.q7, q8: answers.q8, q9: answers.q9,
        rate_of_ageing_result: rate
      };
      // v0.43.0 - front-door safety answers (present only when the flag is on
      // and something was ticked). Server sanitises against a key allowlist.
      if (answers._safety) payload.safety = answers._safety;
      if (answers._safetyAck) payload.safety_ack = answers._safetyAck; // v0.48.66
      if (inviteToken) payload.invite_token = inviteToken;
      // v0.47.83 — coarse location (country + state) if the init-time geo
      // lookup resolved. Optional by design: absent when blocked/slow, and
      // the server validates + discards junk without ever rejecting the lead.
      if (visitorGeo && visitorGeo.country) {
        payload.visitor_country = visitorGeo.country;
        if (visitorGeo.region) payload.visitor_region = visitorGeo.region;
      }

      // v0.47.86 — the result above is drawn before the answers are posted,
      // so every "sent" line waits for the server's reply. A refusal, a limit
      // or a dropped connection says so and offers Send again; the answers
      // stay on the page (payload) for the resend.
      var statusEl = document.getElementById(id + '-status') || document.getElementById(id + '-continue');
      function saved(data) {
        finished(data);
        var sent = document.getElementById(id + '-sent');
        if (sent) sent.hidden = false;
        // Invite-fast-path: pre-trusted, immediate magic link.
        if (data.form_token) {
          var baseUrl = cfg.apiUrl.replace(/\/wp-json\/.*$/, '');
          var continueUrl = baseUrl + '/assessment/?token=' + data.form_token;
          statusEl.innerHTML = ''
            + '<a class="hdlw-r-btn-primary" href="' + continueUrl + '" target="_blank" rel="noopener">Continue to your Full Report \u2192</a>'
            + '<p class="hdlw-r-email-note">We\u2019ve also sent this link to your email.</p>';
          return;
        }
        // Public path (and paid tickets): the thank-you wall.
        statusEl.innerHTML = '';
        withBuyPass(el, offerHref, data.buy_pass); // v0.48.85 (plan 2k)
        // v0.48.23 — a challenge buyer is signed in here: straight on to the 30 days.
        if (invite && invite.source === 'challenge') {
          statusEl.innerHTML = '<a class="hdlw-r-btn-primary" href="'
            + cfg.apiUrl.replace(/\/wp-json\/.*$/, '') + '/my-dashboard/#challenge">Start your 30 days \u2192</a>';
        }
        var thanks = document.getElementById(id + '-thanks');
        if (thanks) thanks.hidden = false;
        if (linkInvite) showLinkCard(data.link_key || '');
      }
      // v0.48.34 — the yes or no. The key came back with this browser's own answers, so
      // only the person who did the check can say yes. Nothing is shared under 18.
      // v0.48.62 — the key is kept in this browser, so closing the page before answering is not a dead end.
      function showLinkCard(key) {
        var box = document.getElementById(id + '-link');
        if (!box) return;
        box.hidden = false;
        if (age < 18) { box.innerHTML = '<p>This link is for adults. Your report is yours; nothing is shared.</p>'; return; }
        if (!key) { box.innerHTML = '<p>Nothing was shared. To share with ' + escapeHtml(linkFrom) + ', ask them for a new link.</p>'; return; }
        linkKeyStore(inviteToken).set(key);
        var note = linkNotice(el.querySelector('.hdlw-r-gauge-card'), box, linkFrom);
        consentCard(box, { api: cfg.apiUrl, token: inviteToken, key: key, from: linkFrom, email: answers._email, note: note, onSent: function () {
          // v0.48.35 — a family pack seat: the sign-in link is only ever in their inbox, never here.
          var wb = document.querySelector('#' + id + '-thanks .hdlw-r-thanks-body'); if (wb) wb.textContent = 'Your practitioner has been sent your data.';
        } });
      }
      function failed(body, status) {
        var n = notSaved(body, !!inviteToken, status);
        statusEl.innerHTML = '<div class="hdlw-r-notsaved"><strong>' + n.head + '</strong>' + escapeHtml(n.msg)
          + (n.again ? '<div><button type="button" class="hdlw-r-again">Send again</button></div>' : '')
          + '</div>';
        var again = statusEl.querySelector('.hdlw-r-again');
        if (again) again.addEventListener('click', function () {
          again.disabled = true;
          again.textContent = 'Sending\u2026';
          send();
        });
      }
      // v0.48.16 — the server was busy or silent: the answers are on the
      // holding list. No Send again; the report follows by email.
      function held() {
        finished();
        var sent = document.getElementById(id + '-sent');
        if (sent) sent.hidden = true;
        var c = heldCopy();
        statusEl.innerHTML = '<div class="hdlw-r-held"><strong>' + c.head + '</strong>' + escapeHtml(c.msg) + '</div>';
      }
      var holdUrl = holdUrlFor(cfg.apiUrl);
      function hold() {
        var holdPayload = JSON.parse(JSON.stringify(payload));
        delete holdPayload.invite_token;
        var opts = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(holdPayload) };
        if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') opts.signal = AbortSignal.timeout(LEAD_TIMEOUT_MS);
        fetch(holdUrl, opts)
          .then(function (r) { if (r.status === 202) held(); else failed(null, 0); })
          .catch(function () { failed(null, 0); });
      }
      function send() {
        var opts = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) };
        if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') opts.signal = AbortSignal.timeout(LEAD_TIMEOUT_MS);
        fetch(cfg.apiUrl, opts)
          .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, status: r.status, body: j }; }); })
          .then(function (res) {
            if (!statusEl) return;
            if (!res.ok || !res.body || res.body.code) {
              if (shouldHold(res.status, res.body, !!inviteToken, holdUrl)) { hold(); return; }
              failed(res.body, res.status);
              return;
            }
            saved(res.body);
          })
          .catch(function () {
            if (!statusEl) return;
            if (shouldHold(0, null, !!inviteToken, holdUrl)) hold(); else failed(null, 0);
          });
      }
      if (cfg.apiUrl) {
        send();
      } else if (statusEl) {
        // No API (the practitioner's dashboard preview): nothing to save.
        saved({});
      }
    }

    // v0.29.1 — Expose a step-jumper on the host element so the practitioner
    // dashboard can preview Q1 / Q5 / Result without walking the funnel. Only
    // ever called from the practitioner-side preview wiring; never from
    // production embeds. Synthesises plausible answers when jumping straight
    // to the result page so the gauge + stats render with stable test data
    // instead of NaN.
    el.__hdlGoTo = function (s) {
      if (s === 10) {
        if (!answers.q1_age) answers.q1_age = 50;
        if (!answers.q1_sex) answers.q1_sex = 'female';
        if (answers.q2a == null) { answers.q2a = 2; answers.q2b = 'even'; }
        ['q3','q4','q5','q6','q7','q8','q9'].forEach(function (k) { if (!answers[k]) answers[k] = 'd'; });
        if (!answers._name) answers._name = 'Preview';
        if (!answers._email) answers._email = 'preview@example.com';
      }
      goTo(s);
    };

    // --- Start ---
    // v0.48.91 (F12) — kept answers: ask first (showResumeChoice); otherwise question one, as before.
    if (resumed) showResumeChoice(); else goTo(0);
  }

  // ---------- UI HELPERS ----------

  // v0.36.0 (Phase P) — helpers all return class-based markup. Inline
  // styles dropped in favour of the editorial style block injected once
  // by injectEditorialStyles(). Silhouette + fat-distribution images
  // continue to switch on sex (male-N.svg / female-N.svg / fat-VAL-SEX.svg)
  // — that wiring is unchanged from prior versions.
  function silOpt(id, sex, n, label) {
    return '<div id="' + id + '-sil-' + n + '" class="hdlw-sil">'
      + '<img src="' + IMG_BASE + sex + '-' + n + '.svg" alt="">'
      + '<span class="hdlw-sil-label">' + escHtml(label) + '</span></div>';
  }

  function fatOpt(id, val, label, sex) {
    return '<div id="' + id + '-fat-' + val + '" class="hdlw-fat">'
      + '<img src="' + IMG_BASE + 'fat-' + val + '-' + (sex || 'male') + '.svg" alt="">'
      + '<span class="hdlw-fat-label">' + escHtml(label) + '</span></div>';
  }

  function inputField(id, name, label, type, required, hint) {
    return '<div class="hdlw-field">'
      + '<label class="hdlw-field-label" for="' + id + '-' + name + '">' + escHtml(label) + '</label>'
      + '<input id="' + id + '-' + name + '" class="hdlw-field-input" type="' + type + '"' + (required ? ' required' : '') + ' placeholder=" ">'
      + (hint ? '<p class="hdlw-field-foot">' + escHtml(hint) + '</p>' : '')
      + '</div>';
  }

  function lockedField(label, value) {
    return '<div class="hdlw-field">'
      + '<label class="hdlw-field-label">' + escHtml(label) + '</label>'
      + '<div class="hdlw-field-locked">' + escHtml(value) + '</div>'
      + '</div>';
  }

  // btn() retained for any callers that haven't been migrated to .hdlw-cta
  // markup directly. Renders the same editorial CTA so the visual is
  // identical regardless of call site.
  function btn(id, text, color) {
    return '<button id="' + id + '" type="button" class="hdlw-cta">' + escHtml(text) + '</button>';
  }

  function valOf(elId) {
    var el = document.getElementById(elId);
    return el ? el.value.trim() : '';
  }

  function markErr(elId) {
    var el = document.getElementById(elId);
    if (el) el.style.borderColor = '#e74c3c';
  }

  function escHtml(s) {
    var d = document.createElement('div');
    d.textContent = s || '';
    return d.innerHTML.replace(/"/g, '&quot;');
  }

  // ---------- INIT ----------

  // v0.35.0 (Phase O) — Pull fresh display config from /widget/public-config
  // before building a public-path widget. Lets practitioners update their
  // booking link / theme / CTA text in Widget Settings without re-pasting
  // the embed snippet on every host site.
  //
  // Invite path skips this fetch — the verify-invite response already
  // carries the same fields with a server-side signature, so it's
  // authoritative.
  //
  // Network failure or timeout: invokes the callback with null. buildWidget
  // then falls back to the embed's data-* attributes, so old embed snippets
  // never break.
  //
  // v0.48.89 (A10) — on the timeout the callback also gets `late`. An answer
  // that lands after it (a cold or far connection) goes to late.fill, which
  // buildWidget sets: the result page still gets its offer and band film.
  // (A10b) — the wait is 5 s, was 1.5 s: a widget built without its answer has
  // no safety screen and no question pictures, and a slow line must not skip
  // them. A request that fails outright still builds at once.
  function pullPublicConfig(el, callback) {
    var pracId = el.getAttribute('data-practitioner-id') || '';
    var apiUrl = el.getAttribute('data-api') || '';
    if (!pracId || !apiUrl) { callback(null); return; }

    var configUrl = apiUrl.replace(/\/widget\/lead\/?$/, '/widget/public-config');
    if (configUrl === apiUrl) { callback(null); return; } // unable to derive

    var done = false;
    var late = {};
    var safety = setTimeout(function () {
      if (done) return;
      done = true;
      callback(null, late);
    }, 5000);

    fetch(configUrl + '?practitioner_id=' + encodeURIComponent(pracId), {
      method: 'GET',
      credentials: 'omit',
      headers: { 'Accept': 'application/json' }
    })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        if (done) { if (late.fill && data && data.config) late.fill(data.config); return; }
        done = true;
        clearTimeout(safety);
        callback(data && data.config ? data.config : null);
      })
      .catch(function () {
        if (done) return;
        done = true;
        clearTimeout(safety);
        callback(null);
      });
  }

  // v0.48.34 — ?withdraw=<token> from a Healthspan Timeline confirmation email; no questions on this visit.
  // v0.48.62 — it asks first and posts only on the tap: a mail scanner that opens the link withdraws nothing.
  function showWithdraw(el, token) {
    loadFonts();
    injectEditorialStyles();
    injectLinkStyles();
    var card = function (title, msg, button) {
      el.innerHTML = '<div class="hdlw-shell"><div class="hdlw-error-card hdlw-locked"><p class="hdlw-error-eyebrow">Healthspan timeline</p>'
        + '<h3 class="hdlw-error-title">' + escHtml(title) + '</h3><p class="hdlw-error-msg" role="status">' + escHtml(msg) + '</p>'
        + (button ? '<button type="button" class="hdlw-buy">' + escHtml(button) + '</button>' : '') + '</div></div>';
    };
    var api = el.getAttribute('data-api') || '';
    var url = api.replace(/\/widget\/lead\/?$/, '/timeline/withdraw');
    var none = function () { card('Nothing to withdraw', 'This link has been used already, or the link has ended. Your numbers are not shared through it.'); };
    if (!/^[a-f0-9]{64}$/.test(token) || url === api) { none(); return; }
    card('Withdraw your numbers?', 'This takes your pace, age and sex off their timeline.', 'Withdraw my numbers');
    var btn = el.querySelector('button');
    btn.addEventListener('click', function () {
      btn.disabled = true;
      btn.textContent = 'Withdrawing\u2026';
      fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ withdraw_token: token }) })
        .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, body: j || {} }; }); })
        .then(function (res) {
          if (res.ok && res.body.status === 'withdrawn') card('Withdrawn', 'Done. ' + (res.body.link_from || 'They') + ' no longer sees your numbers.');
          else none();
        })
        .catch(function () { card('We could not reach the server', 'Nothing has changed yet. Please open the link from your email again.'); });
    });
  }

  // v0.48.62 — the timeline cards' buttons (the withdraw ask; the yes or no on a return visit), beside the
  // editorial block rather than in it: an outline second button, so the two answers do not look the same.
  function injectLinkStyles() {
    if (document.getElementById('hdlw-link-styles')) return;
    var s = document.createElement('style');
    s.id = 'hdlw-link-styles';
    s.textContent = '.hdlw-buy{cursor:pointer;}.hdlw-buy:disabled{opacity:0.6;cursor:default;}'
      + '.hdlw-link-buttons{display:flex;flex-wrap:wrap;justify-content:center;gap:0 12px;}'
      + '.hdlw-buy.hdlw-buy-line,.hdlw-buy.hdlw-buy-line:hover{background:transparent;color:#004F59;}';
    document.head.appendChild(s);
  }

  // v0.48.62 — the timeline consent key, kept in this browser under a name made from the link, so a person who
  // closes the page before answering can still say yes or no from the same browser. Private mode keeps nothing.
  function linkKeyStore(token) {
    var name = 'hdlw-tl-' + token;
    return {
      get: function () { try { var k = window.localStorage.getItem(name) || ''; return /^[a-f0-9]{64}$/.test(k) ? k : ''; } catch (e) { return ''; } },
      set: function (k) { try { window.localStorage.setItem(name, k); } catch (e) { /* private mode: today's behaviour */ } },
      drop: function () { try { window.localStorage.removeItem(name); } catch (e) { /* private mode */ } }
    };
  }

  // v0.48.80 (2f) — the answers the widget may be handed: an invite's prefill (numbers for age and shape, text for
  // the rest, as before), or this browser's own kept copy, which is also checked against what each question offers.
  function takeAnswers(src, checked) {
    var out = {};
    if (!src || typeof src !== 'object') return out;
    for (var i = 0; i < ANSWER_KEYS.length; i++) {
      var k = ANSWER_KEYS[i], v = src[k];
      if (v === undefined || v === null) continue;
      if (k === 'q1_age' || k === 'q2a') {
        if (!checked) v = parseInt(v, 10);
        else if (typeof v !== 'number' || v % 1 !== 0 || (k === 'q2a' ? !Q2A_SCORES.hasOwnProperty(v) : v > 120)) continue;
        if (v > 0) out[k] = v;
      } else {
        v = String(v);
        if (!checked || answerOffered(k, v)) out[k] = v;
      }
    }
    return out;
  }
  function answerOffered(k, v) {
    if (k === 'q1_sex') return v === 'male' || v === 'female';
    if (k === 'q2b') return Q2B_MODS.hasOwnProperty(v);
    var opts = QUESTIONS[k] ? QUESTIONS[k].opts : [];
    for (var i = 0; i < opts.length; i++) if (opts[i].v === v) return true;
    return false;
  }

  // v0.48.80 (2f) — the nine answers wait in this browser, under the practitioner's number, so a person who is
  // interrupted continues where they stopped on the same phone or computer. Only the answers, the step and the
  // time of the first kept answer: never the name, e-mail, phone or safety ticks. Seven days after that first
  // answer the copy is ignored and deleted, and it is deleted as soon as the settings say the switch is off.
  // ponytail: answers in a browser that never returns stay there until that browser's storage is cleared; they
  // never leave the device. A timed sweep would need a copy on the server, which is what this avoids.
  function answerStore(pracId) {
    var name = 'hdlw-s1-' + pracId;
    function drop() { try { window.localStorage.removeItem(name); } catch (e) { /* private mode */ } }
    // Our own record and not older than seven days, or null.
    function load() {
      try {
        var rec = JSON.parse(window.localStorage.getItem(name) || 'null');
        return rec && typeof rec.at === 'number' && Math.abs(Date.now() - rec.at) < RESUME_MS ? rec : null;
      } catch (e) { return null; /* private mode, or text that is not ours */ }
    }
    return {
      get: function () {
        var rec = load(), a = rec ? takeAnswers(rec.answers, true) : {};
        if (Object.keys(a).length) return { answers: a, step: rec.step };
        drop();
        return null;
      },
      // The time is the first kept answer's: a later step, or a return, never makes the seven days longer.
      set: function (answers, step) {
        var a = takeAnswers(answers, true), rec = load();
        if (!Object.keys(a).length) { drop(); return; }
        try { window.localStorage.setItem(name, JSON.stringify({ answers: a, step: step, at: rec ? rec.at : Date.now() })); } catch (e) { /* private mode: today's behaviour */ }
      },
      drop: drop
    };
  }
  // The step to open: the first question with no answer, never past where they were, never past the contact step.
  function resumeStep(a, savedStep) {
    var fields = [['q1_age','q1_sex'], ['q2a','q2b'], ['q3'], ['q4'], ['q5'], ['q6'], ['q7'], ['q8'], ['q9']];
    var s = 0, was = parseInt(savedStep, 10);
    while (s < 9 && fields[s].every(function (k) { return a[k] != null; })) s++;
    return Math.max(0, Math.min(s, was >= 0 ? was : 0));
  }

  // v0.48.62 — the yes or no sits under the result, about 2,000 px down a phone: a line above the gauge says it
  // is waiting, and its button takes the person there. The page never moves by itself; focus goes to the card's
  // heading, not to "Yes", so the button does not lean toward a yes.
  function linkNotice(gauge, card, from) {
    if (!gauge || !gauge.parentNode) return null;
    var note = document.createElement('div');
    note.className = 'hdlw-r-card';
    note.setAttribute('role', 'status');
    note.innerHTML = '<p>' + escHtml(from) + ' invited you. Your yes or no is under your result.</p>'
      + '<button type="button" class="hdlw-r-btn-secondary">Go to the question</button>';
    gauge.parentNode.insertBefore(note, gauge);
    note.querySelector('button').addEventListener('click', function () {
      var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      card.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' });
      var h = card.querySelector('h2');
      if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
    });
    return note;
  }

  // v0.48.34 — the yes or no to sharing three numbers. v0.48.62 — one card for the result page and for a
  // return visit (o.shell: drawn on its own, in the link-card frame). The kept key goes after a yes, a no, a 404 or a 403;
  // the line at the top of the result (o.note) goes with any final answer.
  function consentCard(box, o) {
    var from = escHtml(o.from);
    var text = 'Share your pace of ageing, age and sex with ' + from + '? They will see only these three numbers on their timeline. You can withdraw at any time.';
    var say = function (html) {
      if (o.note && o.note.parentNode) o.note.parentNode.removeChild(o.note);
      box.innerHTML = o.shell
        ? '<div class="hdlw-shell"><div class="hdlw-error-card hdlw-locked"><p class="hdlw-error-eyebrow">Healthspan timeline</p><p class="hdlw-error-msg" role="status">' + html + '</p></div></div>'
        : '<p>' + html + '</p>';
    };
    box.innerHTML = o.shell
      ? '<div class="hdlw-shell"><div class="hdlw-error-card hdlw-locked" role="region" aria-label="Share with ' + from + '"><p class="hdlw-error-eyebrow">Healthspan timeline</p>'
        + '<h3 class="hdlw-error-title">' + from + ' invited you</h3><p class="hdlw-error-msg">' + text + '</p>'
        + '<div class="hdlw-link-buttons"><button type="button" class="hdlw-buy" data-d="yes">Yes, share</button>'
        + '<button type="button" class="hdlw-buy hdlw-buy-line" data-d="no">No, just my report</button></div>'
        + '<p class="hdlw-error-msg hdlw-r-status" role="status" aria-live="polite"></p></div></div>'
      : '<h2>' + from + ' invited you</h2><p>' + text + '</p>'
        + '<div class="hdlw-r-buttons"><button type="button" class="hdlw-r-btn-primary" data-d="yes">Yes, share</button>'
        + '<button type="button" class="hdlw-r-btn-secondary" data-d="no">No, just my report</button></div>'
        + '<p class="hdlw-r-status" role="status" aria-live="polite"></p>';
    var btns = box.querySelectorAll('button'), note = box.querySelector('.hdlw-r-status'), store = linkKeyStore(o.token);
    for (var bi = 0; bi < btns.length; bi++) btns[bi].addEventListener('click', function () {
      var d = this.getAttribute('data-d');
      for (var bj = 0; bj < btns.length; bj++) btns[bj].disabled = true;
      note.textContent = 'Saving your answer\u2026';
      fetch(o.api.replace(/\/widget\/lead\/?$/, '/timeline/consent'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ invite_token: o.token, link_key: o.key, decision: d })
      })
        .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, status: r.status, body: j || {} }; }); })
        .then(function (res) {
          if (res.ok || res.status === 404 || res.status === 403) store.drop(); // every final answer; a network failure keeps it for a retry
          if (res.ok && res.body.status === 'accepted') {
            var fr = res.body.full_report ? res.body.full_report.state : '';
            if (fr === 'sent' && o.onSent) o.onSent();
            say('You\u2019re now on ' + escHtml(res.body.link_from || o.from) + '\u2019s timeline as ' + escHtml(res.body.label || '') + '. '
              + (fr === 'sent' ? 'Your Full Report is unlocked. We emailed your link to ' + escHtml(o.email || 'you') + '. '
                : fr === 'unsent' ? 'Your Full Report is unlocked, but the email did not go. Your practitioner can resend it. '
                : fr === 'failed' ? 'Your Full Report could not be unlocked just now; your numbers are shared. ' : '')
              + 'Withdraw any time from the email we just sent.');
          } else if (res.ok && res.body.status === 'declined') {
            say('Not shared. Your report is yours.');
          } else {
            say(escHtml(res.body.message || 'This link is no longer valid.') + ' Nothing was shared.');
          }
        })
        .catch(function () {
          note.textContent = 'We could not save your answer. Nothing was shared. Please try again.';
          for (var bk = 0; bk < btns.length; bk++) btns[bk].disabled = false;
        });
    });
  }

  // v0.48.62 — a used timeline link opened again: the browser that kept the key gets its yes or no;
  // any other browser is told to ask for a new link, not sent back to a link that no longer opens.
  function linkResume(el, token, from) {
    loadFonts();
    injectEditorialStyles();
    injectLinkStyles();
    from = String(from || 'Someone').slice(0, 40);
    var key = linkKeyStore(token).get();
    if (key) { consentCard(el, { api: el.getAttribute('data-api') || '', token: token, key: key, from: from, shell: true }); return; }
    el.innerHTML = '<div class="hdlw-shell"><div class="hdlw-error-card hdlw-locked"><p class="hdlw-error-eyebrow">Healthspan timeline</p>'
      + '<h3 class="hdlw-error-title">This link has already been used</h3><p class="hdlw-error-msg">To share with ' + escHtml(from) + ', ask them for a new link.</p></div></div>';
  }

  function init() {
    var inviteToken = getInviteToken();
    var withdrawToken = '';
    try { withdrawToken = new URLSearchParams(window.location.search).get('withdraw') || ''; } catch (e) { withdrawToken = ''; }
    var widgets = document.querySelectorAll('.hdl-rate-widget');

    // v0.47.85 — a widget locked by its own data-access attribute makes no
    // request at all, so the geo lookup waits until a widget needs it.
    var needsGeo = false;

    for (var i = 0; i < widgets.length; i++) {
      if (widgets[i].getAttribute('data-hdl-init')) continue;
      widgets[i].setAttribute('data-hdl-init', '1');

      var paidAttr = widgets[i].getAttribute('data-access') === 'paid';

      if (withdrawToken && i === 0) {
        showWithdraw(widgets[i], withdrawToken);
      } else if (inviteToken && i === 0) {
        needsGeo = true;
        (function (el, token) {
          showSpinner(el);
          var verifyUrl = el.getAttribute('data-verify-api') || '';
          if (!verifyUrl) {
            var apiUrl = el.getAttribute('data-api') || '';
            verifyUrl = apiUrl ? apiUrl.replace('/widget/lead', '/widget/verify-invite') : '';
          }
          if (!verifyUrl) { inviteFailed(el, 'invalid'); return; }

          fetch(verifyUrl + '?token=' + encodeURIComponent(token))
            .then(function (r) { return r.json(); })
            .then(function (data) {
              var screen = accessScreen(true, data, false, null);
              if (screen === 'questions') { data._token = token; buildWidget(el, data); }
              else if (screen === 'retry') { showLinkRetry(el); }
              else if (data.reason === 'completed' && typeof data.link_from === 'string') { linkResume(el, token, data.link_from); }
              // v0.48.62 — any final "not valid" (out of date, used past its date, ended by its maker): a kept key can never be used again.
              else { linkKeyStore(token).drop(); inviteFailed(el, data.reason || 'invalid', data.link === true); }
            })
            .catch(function () { showLinkRetry(el); });
        })(widgets[i], inviteToken);
      } else if (accessScreen(false, null, paidAttr, null) === 'locked') {
        showLocked(widgets[i], null);
      } else {
        needsGeo = true;
        // Public path — fetch fresh config before render, fall back to
        // embed's data-* attributes on timeout/error.
        (function (el) {
          pullPublicConfig(el, function (publicCfg, late) {
            // Embeds pasted before data-access existed learn it here.
            if (accessScreen(false, null, false, publicCfg) === 'locked') { showLocked(el, publicCfg); return; }
            buildWidget(el, null, publicCfg, late);
          });
        })(widgets[i]);
      }
    }

    // v0.47.83 — kick the geo lookup early so the result is ready long
    // before the visitor reaches submit.
    if (needsGeo) prefetchGeo();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  window.hdlRateWidgetInit = init;
})();
