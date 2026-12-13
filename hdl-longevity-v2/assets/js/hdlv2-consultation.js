/**
 * HDL V2 Practitioner Consultation Interface
 *
 * Split-screen: draft report (left) + consultation tools (right).
 * Inline field editing, recommendation management, notes auto-save,
 * and Final Report generation trigger.
 *
 * Requires: hdlv2-speedometer.js
 *
 * @package HDL_Longevity_V2
 * @since 0.6.0
 */
(function () {
  'use strict';

  var CFG = window.hdlv2_consult || {};
  // v0.48.96 — a report's name: the class's (report_names, hdlv2_ff_report_names on) or today's words.
  function rn(key, today) { var c = window.hdlv2_consult, n = c && c.report_names; return (n && n[key]) || today; }
  if (!CFG.api_base) return;

  var root = document.getElementById('hdlv2-consultation');
  if (!root) return;

  var state = {
    progressId: null,
    consultId: null,
    data: null,
    notesSaveTimer: null,
    // v0.34.3 — captured at load + after every successful regen so the
    // post-/save-and-update-plan re-verify step can detect "the new Final
    // Report row was actually written" by id change. Stops the prior
    // fake-success flow where the success card rendered even when the
    // server-side INSERT silently failed (Phase N pre-existing damage).
    previousFinalId: null
  };

  var CATEGORIES = ['Diet', 'Exercise', 'Sleep', 'Stress', 'Supplements', 'Medical Follow-up', 'Lifestyle', 'Other'];
  var PRIORITIES = ['High', 'Medium', 'Low'];
  var FREQUENCIES = ['Daily', 'Weekly', 'Monthly', 'As needed'];
  // Plan 92 Addendum 8 — in the one-column page the parts are h2, so the titles inside them are h3 (no level skipped);
  // the two columns keep their h5.
  var SUB = CFG.live_listen ? 'h3' : 'h5';

  // ── INIT ──
  // v0.25.2 — branches on ?progress_id:
  //   - present  → existing editor flow (loadConsultation → renderConsultation)
  //   - missing  → new list view (loadList → renderList) at /consultation/
  // The list view is a thin "index of consultations" the practitioner sees
  // when landing on /consultation/ without a client selected. Page-level
  // 404 for non-practitioner / non-admin users is handled server-side via
  // template_redirect (HDLV2_Consultation::maybe_404_unauthorised).
  function init() {
    var params = new URLSearchParams(window.location.search);
    state.progressId = parseInt(params.get('progress_id') || params.get('client'), 10);
    if (state.progressId) {
      showLoading();
      loadConsultation();
    } else {
      root.innerHTML = HDLV2Loading.skeleton('list');
      loadList();
    }
  }

  function showLoading() {
    // Shaped skeleton during the 2-5s mount: the consultation layout (one
    // content card with a heading, paragraph lines and a body block), so the
    // practitioner sees the shape of what is loading rather than a void.
    root.innerHTML = HDLV2Loading.skeleton('consultation');
  }

  function loadConsultation() {
    fetch(CFG.api_base + '/' + state.progressId, {
      headers: { 'X-WP-Nonce': CFG.nonce }
    })
    .then(function (r) { return r.json(); })
    .then(function (data) {
      if (data.code) { root.innerHTML = '<p style="color:#dc2626;padding:40px;text-align:center;">' + esc(data.message || 'Error loading consultation') + '</p>'; return; }
      state.data = data;
      state.consultId = data.consultation.id;
      // v0.34.3 — capture the current Final id so the post-regen re-verify
      // can confirm a fresh row was written (id mismatch in UPDATE-mode is
      // unchanged-but-content-refreshed; we also check generated_at).
      state.previousFinalId = data.final_report && data.final_report.id ? data.final_report.id : null;

      // v0.28.2 — render branches by final-report state. Pre-Final shows the
      // Consultation Notes textarea + "Generate Final Report" / "Looks good
      // — Generate Report" buttons (the original first-pass flow). Post-
      // Final hides those (their job is done) and surfaces only: the
      // editable AI summary (auto-saves silently) + the Consultation
      // Addenda timeline + entry form + single "Save & Update Plan" CTA.
      // The orange "Save and Re-generate" banner was removed in this
      // version — its role is fully covered by Save & Update Plan.
      renderConsultation(data);
    })
    .catch(function () { root.innerHTML = '<p style="color:#dc2626;padding:40px;text-align:center;">Connection error. Please try again.</p>'; });
  }

  // ── MAIN RENDER ──
  function renderConsultation(data) {
    var consult = data.consultation;

    // v0.22.7 — Practitioner left panel now mounts the SAME premium
    // draft-report renderer the client sees on /longevity-draft-report/.
    // No more divergence: identical hero, 3-stat strip, trajectory chart,
    // 21-metric radar, and awaken/lift/thrive narrative. Renderer is
    // bootstrapped after this innerHTML assignment via window.HDLV2DraftRenderer.
    // v0.49.14 (plan 17) — with "Listen" on the whole page is one column (oneColumn); without it, the two columns below.
    root.innerHTML = CFG.live_listen ? oneColumn(data, consult) : '<div class="hdlv2-consult-layout">'
      + '<div class="hdlv2-consult-left">'
      + '<div id="hdlv2-draft-report-root" class="hdlv2-dr">'
      +   HDLV2Loading.skeleton('report')
      + '</div>'
      + '</div>'

      // Right panel: tools
      + '<div class="hdlv2-consult-right">'
      + '<h3>Consultation Tools</h3>'

      // Health data fields
      + '<div class="hdlv2-consult-section">'
      + '<h4>Health Data <small>(click to edit)</small></h4>'
      + '<div id="hdlv2-health-fields">' + renderHealthFields(data) + '</div>'
      + '</div>'

      // Client Brief — pre-consultation snapshot from client data + scores.
      // Collapsible. Loads from cache or generates on first open via the
      // REST endpoint (practitioner sees a skeleton in this card only).
      + '<div class="hdlv2-consult-section hdlv2-client-brief">'
      +   renderClientBrief(data)
      + '</div>'

      // v0.48.98 (plan 13) — Health analysis: the practitioner's case analysis and the client's note,
      // only with hdlv2_ff_health_analysis on (the settings then carry health_analysis).
      + (CFG.health_analysis ? '<div class="hdlv2-consult-section hdlv2-health" id="hdlv2-health"></div>' : '')

      // Consultation Notes — pre-Final only. Post-Final the AI summary in
      // the action wrap below is the canonical view; the raw textarea
      // disappears so the practitioner has a single, unambiguous source of
      // truth for the consultation content. (v0.28.2)
      + (data.final_report ? '' : (
          '<div class="hdlv2-consult-section">'
          + '<h4>Consultation Notes</h4>'
          + notesBox(consult)
          + '</div>'
          // v0.49.03 (plan 14 part B) — questions to ask now, beside the notes it reads; only with
          // hdlv2_ff_live_questions on (the settings then carry live_questions).
          + (CFG.live_questions ? '<div class="hdlv2-consult-section hdlv2-liveq" id="hdlv2-liveq"></div>' : '')
        ))

      // Action wrap — pre-Final shows the textarea-stage button or the
      // review-panel "Looks good — Generate Report" button. Post-Final
      // shows the editable AI summary alone (no button). (v0.28.2)
      + '<div class="hdlv2-consult-section" id="hdlv2-action-wrap">'
      +   renderActionStage(consult)
      + '</div>'

      // v0.28.0 — Consultation Addenda. Rendered only after a Final Report
      // exists (addenda are post-Final practitioner observations). The
      // section contains the past-addenda timeline + an entry form with
      // mic + audio-upload icons. Clicking "Save & Update Plan" writes a
      // new addendum + re-fires generate() so the AI re-issues awaken/
      // lift/thrive + recommendations + milestones + Flight Plan with the
      // full addenda chain as latest intelligence.
      + '<div class="hdlv2-consult-section hdlv2-addenda-wrap" id="hdlv2-addenda-wrap">'
      +   renderAddendaSection(data)
      + '</div>'

      + '</div></div>';

    // Bind events
    bindHealthFieldEdits();
    bindNotesAutoSave();
    bindActionButton();
    bindRefreshBrief();
    bindBriefAutoSaveListeners();   // v0.33.1 — Brief is now inline-editable
    if (CFG.health_analysis) mountHealth(data.health_analysis || {});
    if (CFG.live_questions) mountLiveQuestions();
    bindAddendumForm();
    if (CFG.live_listen) bindBox();

    // v0.22.7 — Mount the SAME premium draft-report renderer the client
    // sees on /longevity-draft-report/?t=<token>. Self-contained: it polls
    // /reports/draft via REST, draws charts, paints the narrative. No data
    // mapping required — the renderer fetches its own canonical payload.
    var draftRoot = document.getElementById('hdlv2-draft-report-root');
    if (draftRoot && window.HDLV2DraftRenderer && data.token) {
      // v0.46.63 — pre-Final: mount the milestone timeline as EDITABLE in place
      // (practitioner edits the milestones they see; finalise ships them →
      // webhook → PDF). Post-Final / flag off → read-only, as the client sees it.
      var editOpts = (data.ff_milestone_preview && !data.final_report)
        ? {
            editableMilestones: true,
            consultId: state.consultId,
            progressId: state.progressId,
            apiBase: CFG.api_base,
            nonce: CFG.nonce,
            stagedMilestones: (data.consultation && data.consultation.staged_milestones) || null
          }
        : null;
      window.HDLV2DraftRenderer.start(draftRoot, data.token, editOpts);
      if (CFG.live_listen) reportRows(draftRoot);
    }

    // Initialize audio component for consultation recording
    var audioEl = document.getElementById('hdlv2-consult-audio');
    if (audioEl && window.HDLAudioComponent) {
      // liveInsertPoint — captured at record-start so live text always appends
      // AFTER whatever the practitioner had typed before recording. Protects
      // their typed edits from being overwritten by the live stream.
      var liveInsertPoint = null;

      // P0-2 (v0.47.73) — keep the instance so Generate can gate on isBusy().
      state.consultAudio = HDLAudioComponent.create(audioEl, {
        contextType: 'consultation_notes',
        apiBase: CFG.api_base.replace(/\/consultation$/, '/audio'),
        nonce: CFG.nonce,
        showConsent: false,
        // v0.30.0 — preloadOnIdle removed. Consultation uses asyncUpload:true
        // (server-side Deepgram); the in-browser Whisper model is never
        // invoked here, so eagerly downloading ~75 MB on every page load
        // burned bandwidth, threw "Failed to create WebGPU Context Provider"
        // into the console, and competed with the actual recording upload.
        iconsOnlyMode: true,
        useAsIsOnly: true,
        // v0.17.0 — uploaded files go server-side via Deepgram instead of
        // browser Whisper. Required because a 1-hour consultation recording
        // would hit the 120s browser-Whisper timeout. v0.49.03: live recording
        // (via mic) also goes to our own server after each stop; the browser's
        // speech service has been off since 2026-07-15 (Matthew's sign-off).
        asyncUpload: true,
        // v0.47.2 — clinical dictation pauses are long; auto-stop only after
        // 30s of real acoustic silence (audio-driven, never cuts off speech).
        idleStopMs: 30000,
        referenceId: state.consultId,
        onLiveTranscript: function(combined) {
          // Real-time streaming from Web Speech API (Chrome/Safari/sometimes Brave).
          var notesEl = document.getElementById('hdlv2-consult-notes');
          if (!notesEl) return;
          if (liveInsertPoint === null) {
            var base = notesEl.value;
            liveInsertPoint = base.length + (base && !base.endsWith('\n') ? 2 : 0);
            if (base && !base.endsWith('\n')) notesEl.value = base + '\n\n';
          }
          notesEl.value = notesEl.value.substring(0, liveInsertPoint) + (combined || '');
          notesEl.scrollTop = notesEl.scrollHeight;
          notesEl.dispatchEvent(new Event('input'));
        },
        onConfirm: function(transcript) {
          // Final transcript lands here (Whisper path, or Web Speech stop).
          var notesEl = document.getElementById('hdlv2-consult-notes');
          if (!notesEl) return;
          if (liveInsertPoint !== null) {
            // Replace live buffer with final (already-streamed) transcript.
            notesEl.value = notesEl.value.substring(0, liveInsertPoint) + (transcript || '');
            liveInsertPoint = null;
          } else {
            var sep = notesEl.value.trim() ? '\n\n' : '';
            notesEl.value += sep + transcript;
          }
          notesEl.scrollTop = notesEl.scrollHeight;
          notesEl.dispatchEvent(new Event('input'));
        }
      });
    }
  }

  // The notes box with its mic and upload icons, the reminder and the save line: the same box in both layouts.
  function notesBox(consult) {
    return '<div class="hdlv2-consult-notes-bar">'
      // eight lines on the one-column page, as the mockup draws it (Addendum 10); the two columns keep ten
      +   '<textarea id="hdlv2-consult-notes" class="hdlv2-consult-notes-input" rows="' + (CFG.live_listen ? 8 : 10) + '" placeholder="Write your consultation notes here — observations, health history, recommendations, follow-ups. You can also tap the mic to record, or attach an audio file.">' + esc(consult.raw_notes || consult.typed_notes || '') + '</textarea>'
      +   '<div class="hdlv2-consult-notes-iconbar" id="hdlv2-consult-audio"></div>'
      + '</div>'
      + '<div class="hdlv2-addendum-reminder" role="note">'
      +   '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>'
      +   '<span><strong>Before you stop the recording</strong> — read out any notes you wrote on the FLIGHT sheet so they\'re captured in the transcript.</span>'
      + '</div>'
      // Plan 92 Addendum 10 (row 10): the one-column page shows the save line beside its "For you" chip (transcriptView).
      + (CFG.live_listen ? '' : '<div id="hdlv2-notes-status" class="hdlv2-save-status"></div>');
  }

  // ── ONE COLUMN (v0.49.14, plan 17; with hdlv2_ff_live_listen) ──
  //   v0.49.30 (plan 92 Addendum 8) — one page, four parts, nothing pinned to the window: a top line (the client's
  //   name, a red link while a red flag is on show, "Go to the consultation"), four links, then 1 the client's report,
  //   2 Health Data, 3 Before you start (the brief), 4 the consultation: ONE box whose switch picks what it shows
  //   (Transcript, Analysis, Note for the client), the red card under it, "Finalize consultation" last.
  function oneColumn(data, consult) {
    var parts = [['hdlv2-oc-report', 'The client\'s report'], ['hdlv2-oc-data', 'Health Data'], ['hdlv2-oc-brief', 'Before you start'], ['hdlv2-oc-work', 'The consultation']];
    return '<div class="hdlv2-consult-layout hdlv2-onecol">'
      + '<header class="hdlv2-oc-band hdlv2-oc-top" aria-label="Client">'
      +   '<p class="hdlv2-oc-name">' + esc(data.client_name || '') + '</p>'
      +   (drawsFlags() ? '<a class="hdlv2-oc-flagchip" id="hdlv2-oc-flagchip" href="#hdlv2-flags" hidden></a>' : '')
      +   '<a class="hdlv2-oc-go" href="#hdlv2-oc-work">Go to the consultation</a>'
      + '</header>'
      + '<nav class="hdlv2-oc-band hdlv2-oc-toc" aria-label="On this page"><ol>' + parts.map(function (p, i) {
          return '<li><a href="#' + p[0] + '"><span class="hdlv2-oc-num">' + (i + 1) + '</span>' + p[1] + '</a></li>';
        }).join('') + '</ol></nav>'
      + '<section class="hdlv2-oc-band hdlv2-oc-report" id="hdlv2-oc-report" tabindex="-1">' + partTitle(1, parts[0][1], '')
      +   '<div id="hdlv2-draft-report-root" class="hdlv2-dr">' + HDLV2Loading.skeleton('report') + '</div>'
      + '</section>'
      + '<section class="hdlv2-oc-band hdlv2-consult-section hdlv2-oc-data" id="hdlv2-oc-data" tabindex="-1">' + partTitle(2, parts[1][1], '(click to edit)')
      +   '<div id="hdlv2-health-fields">' + renderHealthFields(data) + '</div>'
      + '</section>'
      + '<section class="hdlv2-oc-band hdlv2-consult-section hdlv2-client-brief" id="hdlv2-oc-brief" tabindex="-1">' + briefPart(data) + '</section>'
      + '<section class="hdlv2-oc-band hdlv2-oc-consult" id="hdlv2-oc-work" tabindex="-1">' + partTitle(4, parts[3][1], '')
      +   consultBox(data, consult)
      // The red card: the analysis's red-flag rows and a set's red line, every word, whatever the box shows.
      +   (drawsFlags() ? '<div class="hdlv2-oc-flags" id="hdlv2-flags" role="region" aria-label="Red flags" tabindex="-1" hidden>'
      +     '<div id="hdlv2-flags-line" aria-live="polite"></div>'
      +     '<div id="hdlv2-flags-rows"></div>'
      +   '</div>' : '')
      +   '<div class="hdlv2-oc-finish">'
      +     '<div class="hdlv2-consult-section" id="hdlv2-action-wrap">' + renderActionStage(consult) + '</div>'
      +     '<p id="hdlv2-action-status" class="hdlv2-save-status" role="status"></p>'
      +   '</div>'
      + '</section>'
      + '<section class="hdlv2-oc-band hdlv2-consult-section hdlv2-addenda-wrap" id="hdlv2-addenda-wrap">' + renderAddendaSection(data) + '</section>'
      + '</div>';
  }

  // Planner's addition 2 (Story 9): whether this page draws red-flag data (redflags_hidden, from
  // hdlv2_ff_practitioner_redflags_hidden through HDLV2_Live_Listen::config). The one place the page asks.
  function drawsFlags() {
    return !CFG.redflags_hidden;
  }

  function partTitle(n, title, small) {
    return '<h2 class="hdlv2-oc-part"><span class="hdlv2-oc-num">' + n + '</span>' + title + (small ? ' <small>' + small + '</small>' : '') + '</h2>';
  }

  // Part 3: the brief as part 2 of the two-column page draws it (its own places, so its saving and refresh are
  // today's), then the client's three typed answers, once, outside the brief's body: a refresh never touches them.
  function briefPart(data) {
    var brief = (data && data.pre_consult_summary) || null;
    return partTitle(3, 'Before you start', 'Click any section to edit. Your changes save automatically.')
      + '<p class="hdlv2-oc-meta"><span class="hdlv2-client-brief-meta">' + renderBriefMeta(data) + '</span>'
      +   '<span id="hdlv2-brief-savestatus" class="hdlv2-save-pill" aria-live="polite"></span></p>'
      + '<div id="hdlv2-client-brief-body">' + (brief ? renderBriefBody(brief) : BRIEF_EMPTY) + '</div>'
      + '<div class="hdlv2-oc-wrote"><h3>The client wrote</h3>' + backgroundRows((data && data.stage3_data) || {}) + '</div>'
      + '<button type="button" id="hdlv2-refresh-brief" class="hdlv2-btn-secondary">Refresh summary</button>';
  }

  // Part 4's one box. A switch picks the view; each view carries only its own buttons. The transcript is the first
  // view; once the report is made it is read only (plan 92 Addendum 9, WALK 99 F4). With the health analysis off it is
  // the only one (no switch).
  function consultBox(data, consult) {
    var views = [['transcript', 'Transcript', data.final_report ? transcriptRead(consult) : transcriptView(consult)]];
    if (CFG.health_analysis) views.push(['analysis', 'Analysis', '<div class="hdlv2-health" id="hdlv2-health"></div>'], ['note', 'Note for the client', '<div id="hdlv2-oc-note"></div>']);
    var tabs = views.length > 1;
    return (tabs ? '<div class="hdlv2-oc-switch" role="tablist" aria-label="What the box shows">' + views.map(function (v) {
        return '<button type="button" role="tab" id="hdlv2-oc-tab-' + v[0] + '" aria-controls="hdlv2-oc-view-' + v[0] + '" aria-selected="false" tabindex="-1">' + v[1] + '</button>';
      }).join('') + '</div>' : '')
      + views.map(function (v) {
        return '<div class="hdlv2-oc-view"' + (tabs ? ' role="tabpanel"' : '') + ' id="hdlv2-oc-view-' + v[0] + '"' + (tabs ? ' aria-labelledby="hdlv2-oc-tab-' + v[0] + '"' : '') + ' hidden>' + v[2] + '</div>';
      }).join('')
      + '<p id="hdlv2-oc-why" class="hdlv2-oc-why" hidden></p>';
  }

  // The transcript (Matthew's name for the box Listen fills, plan 17 J54), its buttons under it, the questions after
  // it: beside it on a wide screen. Plan 92 Addendum 10: as the mockup draws it, the box's name is for screen readers
  // only (row 11), the save line sits beside the chip (row 10), and the questions' place is there before any set (row 4).
  var LIVEQ_TITLE = '<h3 class="hdlv2-liveq-title">Questions to ask</h3>';
  var LIVEQ_EMPTY = LIVEQ_TITLE + '<p class="hdlv2-oc-empty">No questions yet. Press "Suggest questions" once the client has started talking.</p>';
  function transcriptView(consult) {
    return '<div class="hdlv2-oc-two"><div class="hdlv2-oc-main">'
      +   '<p class="hdlv2-oc-chips"><label for="hdlv2-consult-notes" class="hdlv2-sr-only">Consultation transcript</label><span class="hdlv2-oc-who">For you</span><span id="hdlv2-notes-status" class="hdlv2-save-status"></span></p>'
      +   notesBox(consult)
      +   '<div class="hdlv2-liveq hdlv2-listen-card" id="hdlv2-listen-card"></div>'
      + '</div>'
      + '<div id="hdlv2-liveq-body" class="hdlv2-liveq-body" aria-live="polite">' + LIVEQ_EMPTY + '</div></div>';
  }

  // After the report: the consultation's words as stored, read only, with none of the transcript's buttons. Not the box
  // the page saves or Listen writes in (#hdlv2-consult-notes), so nothing there runs and the box opens where it did.
  function transcriptRead(consult) {
    var words = consult.raw_notes || consult.typed_notes || '';
    if (!words) return '<p class="hdlv2-oc-empty">No transcript was saved for this consultation.</p>';
    return '<p class="hdlv2-oc-chips"><label for="hdlv2-oc-transcript" class="hdlv2-sr-only">Consultation transcript</label><span class="hdlv2-oc-who">For you</span></p>'
      + '<textarea id="hdlv2-oc-transcript" class="hdlv2-consult-notes-input hdlv2-oc-paper" rows="10" readonly>' + esc(words) + '</textarea>';
  }

  // Plan 92 Addendum 5 row 1 (bound by Addendum 8): on this page the client's report reads in rows. A chart, the
  // opening, the narrative and the legal lines take a row of their own; the other sections pair up in their own order,
  // two across from 1200 px (the stylesheet). The client's renderer draws as on the client's own page; once it has
  // drawn (and after each redraw) its sections are moved into row boxes, never changed inside.
  function reportRows(el) {
    var full = function (k) {
      return k.style.display === 'none' || k.matches('.hdlv2-dr-hero, .hdlv2-dr-narrative, .hdlv2-dr-legal')
        || !!k.querySelector('canvas, svg, img, #hdlv2-dr-trajectory-container, .hdlv2-dr-radar-wrap, .hdlv2-dr-abilities-wrap');
    };
    var arrange = function () {
      var kids = Array.prototype.slice.call(el.children);
      if (!kids.some(function (k) { return k.matches('.hdlv2-dr-hero'); }) || kids.some(function (k) { return k.classList.contains('hdlv2-oc-row'); })) return;
      var rows = [];
      kids.forEach(function (k) {
        var last = rows[rows.length - 1];
        if (!full(k) && last && last.pair && last.length === 1) { last.push(k); return; }
        var r = [k];
        r.pair = !full(k);
        rows.push(r);
      });
      rows.forEach(function (r) {
        var row = document.createElement('div');
        row.className = 'hdlv2-oc-row' + (r.length === 2 ? ' is-pair' : '');
        r.forEach(function (k) { row.appendChild(k); });
        el.appendChild(row);
      });
    };
    var watch = new MutationObserver(function () { watch.disconnect(); arrange(); watch.observe(el, { childList: true }); });
    watch.observe(el, { childList: true });
    arrange();
  }

  // ── THE BOX'S STATE (plan 92 Addendum 8) ──
  //   boxState() reads the page; boxOpens, boxLead and boxOff are the addendum's state table as plain functions of it:
  //   the view a state opens on, the one filled button (the next thing to do; none while the analysis is written),
  //   and the buttons that are off, each with the reason shown under the box.
  var BOX_VIEWS = { transcript: ['hdlv2-listen', 'hdlv2-liveq-ask', 'hdlv2-oc-analyze'], analysis: ['hdlv2-oc-to-note', 'hdlv2-health-write'],
    note: ['hdlv2-health-approve', 'hdlv2-oc-note-edit', 'hdlv2-health-withdraw'] };
  var boxView = null;
  var healthWriting = false;
  var healthFailed = false;
  var noticeAsked = false; // "Finalize consultation" was pressed while the note was not approved (Addendum 10 row 1)

  function boxState() {
    var ta = document.getElementById('hdlv2-consult-notes');
    var nt = document.getElementById('hdlv2-health-note');
    var h = health || {};
    return {
      transcript: !!ta,
      text: !!(ta && ta.value.trim()),
      listening: !!(listen && listen.isOn()),
      analysis: !CFG.health_analysis ? 'off' : healthWriting ? 'wait' : healthFailed ? 'failed' : h.analysis_html ? 'done' : 'none',
      note: !!(h.analysis_html || h.note),
      noteText: !!(nt && nt.value.trim()),
      approved: !!(h.approved && nt && nt.value === h.note),
      review: state.actionStage === 'review'
    };
  }

  // A note with words that will not print: said before the consultation is finalized (plan 97's notice). An empty or an
  // approved note goes on as today.
  function noteUnapproved(s) {
    return s.noteText && !s.approved && !s.review;
  }

  function boxOpens(s) {
    if (s.analysis === 'wait' || s.analysis === 'failed') return 'analysis';
    if (s.approved) return 'note';
    if (s.analysis === 'done' || !s.transcript) return 'analysis';
    return 'transcript';
  }

  function boxLead(view, s) {
    if (s.analysis === 'wait' || s.review) return null;
    if (s.analysis === 'failed' && view === 'analysis') return 'hdlv2-health-write';
    if (s.approved) return 'hdlv2-action-btn';
    // After an analysis (states 5 to 7) no Transcript button leads: a paid re-run is never the next step (planner's gate).
    if (view === 'transcript') return s.listening || !s.text ? 'hdlv2-listen' : s.analysis === 'off' ? 'hdlv2-action-btn' : s.analysis === 'done' ? null : 'hdlv2-oc-analyze';
    if (view === 'analysis') return s.analysis === 'done' ? 'hdlv2-oc-to-note' : 'hdlv2-health-write';
    return s.note ? 'hdlv2-health-approve' : null;
  }

  function boxOff(s) {
    var off = {};
    var why = function (ids, text) { ids.forEach(function (id) { off[id] = text; }); };
    if (s.transcript && !s.text) why(['hdlv2-liveq-ask', 'hdlv2-oc-analyze', 'hdlv2-health-write', 'hdlv2-action-btn'], 'Nothing to analyse yet. Press "Listen", or type in the box.');
    if (!s.note) why(['hdlv2-health-approve', 'hdlv2-oc-note-edit'], 'No note yet. It is written with the analysis.');
    if (s.approved) why(['hdlv2-health-approve'], ''); // Addendum 10 row 7: the chip "Approved for the report" says why
    if (s.analysis === 'wait') why(['hdlv2-oc-analyze', 'hdlv2-health-write', 'hdlv2-action-btn', 'hdlv2-oc-to-note', 'hdlv2-health-approve', 'hdlv2-oc-note-edit'], 'The analysis is being written. This can take a minute.');
    return off;
  }

  // Draw the state: one filled button (the page's own two filled styles; every other one the outline style), the
  // buttons that are off (aria-disabled: the busy lock of each button stays its own `disabled`), and the reasons.
  function paintBox() {
    if (!CFG.live_listen || !boxView) return;
    var s = boxState(), off = boxOff(s), lead = boxLead(boxView, s);
    if (lead && lead in off) lead = null;
    var shown = BOX_VIEWS[boxView].concat(['hdlv2-action-btn']), reasons = [];
    Object.keys(BOX_VIEWS).reduce(function (all, v) { return all.concat(BOX_VIEWS[v]); }, ['hdlv2-action-btn']).forEach(function (id) {
      var b = document.getElementById(id);
      if (!b) return;
      b.className = id !== lead ? 'hdlv2-btn-secondary' : id === 'hdlv2-action-btn' ? 'hdlv2-btn hdlv2-consult-generate-btn' : 'hdlv2-consult-organise-btn';
      // an off button with no line of its own is described by the note's chip
      if (id in off) { b.setAttribute('aria-disabled', 'true'); b.setAttribute('aria-describedby', off[id] ? 'hdlv2-oc-why' : 'hdlv2-health-status'); }
      else { b.removeAttribute('aria-disabled'); b.removeAttribute('aria-describedby'); }
      if (off[id] && shown.indexOf(id) > -1 && reasons.indexOf(off[id]) === -1) reasons.push(off[id]);
    });
    var line = document.getElementById('hdlv2-oc-why');
    if (line) {
      line.textContent = reasons.join(' ');
      line.hidden = !reasons.length;
      // Addendum 10: the reason follows the buttons it explains; on a phone the questions stack under the transcript's
      // buttons, so there it sits after them, not after the questions. In the other views it follows the box.
      var views = document.querySelectorAll('.hdlv2-oc-view');
      var after = (boxView === 'transcript' && document.getElementById('hdlv2-listen-card')) || views[views.length - 1];
      if (after && after.nextElementSibling !== line) after.insertAdjacentElement('afterend', line);
    }
    if (s.approved) noticeAsked = false;
    var notice = document.getElementById('hdlv2-oc-notice');
    if (notice) notice.hidden = !(noticeAsked && noteUnapproved(s));
  }

  function showView(view, focus) {
    if (!document.getElementById('hdlv2-oc-view-' + view)) return;
    boxView = view;
    Object.keys(BOX_VIEWS).forEach(function (v) {
      var panel = document.getElementById('hdlv2-oc-view-' + v), tab = document.getElementById('hdlv2-oc-tab-' + v);
      if (panel) panel.hidden = v !== view;
      if (!tab) return;
      tab.setAttribute('aria-selected', v === view ? 'true' : 'false');
      tab.tabIndex = v === view ? 0 : -1;
      if (focus && v === view) tab.focus();
    });
    paintBox();
  }

  // The switch by click and by the arrow keys; an "off" button does nothing (its reason is on show); the box opens
  // on the view its state calls for.
  var boxBound = false;
  function bindBox() {
    var tabs = Array.prototype.slice.call(root.querySelectorAll('.hdlv2-oc-switch [role="tab"]'));
    tabs.forEach(function (t, i) {
      var view = t.id.replace('hdlv2-oc-tab-', '');
      t.addEventListener('click', function () { showView(view); });
      t.addEventListener('keydown', function (e) {
        var step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        showView(tabs[(i + step + tabs.length) % tabs.length].id.replace('hdlv2-oc-tab-', ''), true);
      });
    });
    var ta = document.getElementById('hdlv2-consult-notes');
    if (ta) ta.addEventListener('input', paintBox);
    if (!boxBound) {
      boxBound = true;
      root.addEventListener('click', function (e) {
        var b = e.target && e.target.closest ? e.target.closest('[aria-disabled="true"]') : null;
        if (b) { e.preventDefault(); e.stopImmediatePropagation(); }
      }, true);
    }
    boxView = null;
    var s = boxState(), first = document.querySelector('.hdlv2-oc-view');
    showView(document.getElementById('hdlv2-oc-view-' + boxOpens(s)) ? boxOpens(s) : first ? first.id.replace('hdlv2-oc-view-', '') : '');
  }

  // ── ACTION STAGE (v0.15.1, v0.24.8) — single button → auto-organise →
  //   review → final report. The practitioner sees ONE primary action at a
  //   time. Stages tracked in state.actionStage:
  //     'edit'   — write notes, click Generate Final Report
  //     'review' — editable summary shown, auto-saves on every change
  //   v0.24.8 — auto-resume on page load: if the practitioner has an AI
  //   summary from a prior session, land on the review panel so they can
  //   pick up where they left off without re-burning AI tokens.
  function renderActionStage(consult) {
    var org = (consult && consult.ai_organised_notes) || null;
    // v0.24.11 — B1 fix: don't auto-resume to review if the saved object is
    // present but has no populated sections (legacy empty-payload edge case).
    // Falls through to the textarea-edit stage so the practitioner sees a
    // useful entry point instead of a blank review panel.
    var orgIsMeaningful = org && (
      (typeof org.health_summary === 'string'   && org.health_summary.trim()) ||
      (typeof org.health_history === 'string'   && org.health_history.trim()) ||
      (typeof org.additional_notes === 'string' && org.additional_notes.trim()) ||
      (Array.isArray(org.recommendations)   && org.recommendations.length) ||
      (Array.isArray(org.follow_up_actions) && org.follow_up_actions.length)
    );
    if (!state.actionStage) {
      state.actionStage = orgIsMeaningful ? 'review' : 'edit';
    }
    if (state.actionStage === 'review' && orgIsMeaningful) {
      return renderReviewPanel(org);
    }

    // v0.28.2 — defensive: if a Final Report exists but ai_organised_notes
    // somehow lacks meaningful content (rare edge case after a manual
    // reset), fall back to a minimal placeholder rather than the original
    // "Generate Final Report" button — that button hits the duplicate
    // guard in HDLV2_Final_Report::generate() and is a flat no-op.
    if (state.data && state.data.final_report) {
      return '<p class="hdlv2-consult-hint">' + rn('consultation', 'Trajectory Plan') + ' already generated. Use the <strong>Consultation Addenda</strong> section below to add follow-up notes and refresh the plan.</p>';
    }

    return (CFG.live_listen && CFG.health_analysis ? NOTE_NOTICE : '')
      + '<button id="hdlv2-action-btn" class="hdlv2-btn hdlv2-consult-generate-btn" type="button">' + actionWord() + '</button>'
      + '<p class="hdlv2-consult-hint">Your notes will be organised into a structured summary for the report.</p>';
  }

  // Plan 92 Addendum 10 (row 1; plan 97's notice in the mockup's words): shown by "Finalize consultation" while the note
  // for the client is not approved; "Approve for the report", in the note's view, is then the filled button.
  var NOTE_NOTICE = '<div class="hdlv2-oc-notice" id="hdlv2-oc-notice" role="status" tabindex="-1" hidden><p><strong>The note for the client is not approved,</strong> so it will not print in the report.</p><div class="hdlv2-health-actions"><button type="button" id="hdlv2-oc-finalize-without" class="hdlv2-btn-secondary">Finalize without it</button></div></div>';

  // Plan 17 A2.4: the main button reads "Finalize consultation" on the one-column page; the road after it is the same.
  function actionWord() {
    return CFG.live_listen ? 'Finalize consultation' : 'Generate ' + rn('consultation', 'Trajectory Plan');
  }

  function renderReviewPanel(org) {
    var recsArr = Array.isArray(org.recommendations) ? org.recommendations : [];
    var recs = recsArr.map(function (r, i) {
      var cat = r.category || '';
      if (r.secondary_category) cat += ' (also ' + r.secondary_category + ')';
      return '<li class="hdlv2-organised-rec" data-idx="' + i + '">'
        +   '<div class="hdlv2-organised-rec-text" contenteditable="true">' + esc(r.text || '') + '</div>'
        +   '<div class="hdlv2-organised-rec-meta">'
        +     '<span class="tag">' + esc(cat || 'Other') + '</span>'
        +     '<span class="tag priority-' + esc((r.priority || 'Medium').toLowerCase()) + '">' + esc(r.priority || 'Medium') + '</span>'
        +     '<span class="tag">' + esc(r.frequency || 'Not specified') + '</span>'
        +     '<button type="button" class="hdlv2-organised-rec-remove" data-idx="' + i + '" title="Remove recommendation" aria-label="Remove recommendation">✕</button>'
        +   '</div>'
        + '</li>';
    }).join('');
    var followUps = (Array.isArray(org.follow_up_actions) ? org.follow_up_actions : []).map(function (a) {
      return '<li contenteditable="true">' + esc(a) + '</li>';
    }).join('');

    // v0.24.8 — head row carries an inline auto-save status pill
    // (empty → editing… → saving… → saved 14:32 → save failed).
    // v0.32.5 — head row also carries a "Re-organise" link as an escape
    // hatch when the AI organisation came out poor (e.g. praise-only notes
    // yielding empty recommendations[]). Suppressed post-Final because at
    // that point the regen flow is owned by the Addenda section's
    // "Save & Update Plan" CTA.
    // v0.33.5 — Re-organise visible both pre- and post-Final. Post-Final
    // practitioners need this as a recovery path when /organise produced
    // empty recs and they don't want to add an addendum just to fix it.
    // v0.33.6 — ↻ Re-organise removed from default UI. Auto-re-organise
    // inside regenerate() handles every Save & Update Plan automatically;
    // the manual button is no longer needed in the happy path. The handler
    // (bindReorganiseButton) still exists and is rendered on demand by the
    // recovery panel that appears if the L1 empty_recs error fires (rare
    // with auto-re-organise + L3 retry safeguards).
    var html = '<div class="hdlv2-organised-head">'
      +   '<h4>Review Your Consultation Summary</h4>'
      +   '<span id="hdlv2-organised-savestatus" class="hdlv2-save-pill" aria-live="polite"></span>'
      + '</div>'
      + '<p class="hdlv2-consult-hint hdlv2-consult-hint-emphasis">Draft consultation summary — edit anything you need to change in here. Your edits save automatically.</p>';

    if (org.health_summary) {
      html += '<div class="hdlv2-organised-sec"><h5>Consultation Summary</h5>'
        +   '<div class="hdlv2-organised-body hdlv2-rich-text" data-field="health_summary" contenteditable="true">' + formatRichText(org.health_summary) + '</div>'
        + '</div>';
    }
    if (org.health_history) {
      html += '<div class="hdlv2-organised-sec"><h5>Health History</h5>'
        +   '<div class="hdlv2-organised-body hdlv2-rich-text" data-field="health_history" contenteditable="true">' + formatRichText(org.health_history) + '</div>'
        + '</div>';
    }
    // v0.32.5 — ALWAYS render the Recommendations section, even when empty,
    // so practitioners can manually add cards when Claude extracted none.
    // The hidden-when-empty pattern in v0.15.x silently trapped Kim
    // 2026-05-05 (praise-only notes → empty recs[] → no section visible →
    // practitioner had no signal that anything was missing).
    //
    // v0.32.9 — gate the "+ Add a recommendation" button + the empty-state
    // hint to PRE-Final only. Post-Final, the canonical add-something path
    // is the addendum (timestamped, audit-trailed, matches Matthew's
    // never-delete-history / always-additive-with-timestamps rule —
    // 2026-04-30 transcript). Showing both buttons made them read as
    // duplicates and was the user-flagged UX gap on 2026-05-05.
    // v0.33.5 — Manual + Add a recommendation visible both pre- and post-Final.
    // Post-Final use case: practitioner sees empty Page 13 and wants to add
    // a rec inline without going through the addendum form. Both paths now
    // valid; the addenda form remains the canonical timestamped audit trail.
    // v0.33.6 — Recommendations section simplified. The default flow trusts
    // Claude (auto-re-organise on Save & Update Plan, L3 prompt mandates ≥1
    // rec). The "+ Add a recommendation" button is removed from the head;
    // the empty-state pointer copy is gone. Practitioners see existing rec
    // cards (editable inline + ✕ remove). If the L1 guard fires, the
    // recovery panel below the addendum form reveals the Add + Re-organise
    // buttons inline as fallback. Pre-Final this section may briefly show
    // empty if /organise hadn't run yet — the practitioner clicks Generate
    // Final Report which fires /organise + L3 retry to populate it.
    html += '<div class="hdlv2-organised-sec hdlv2-organised-sec--recs">'
      +   '<div class="hdlv2-organised-sec-head">'
      +     '<h5>Recommendations</h5>'
      +   '</div>'
      +   (recs
            ? '<ul class="hdlv2-organised-recs">' + recs + '</ul>'
            : '<p class="hdlv2-organised-empty">No recommendations yet. They\'ll appear after you generate the report.</p>'
         )
      +   '<div id="hdlv2-add-rec-form-wrap" class="hdlv2-organised-add-rec-wrap" hidden></div>'
      + '</div>';
    if (followUps) {
      html += '<div class="hdlv2-organised-sec"><h5>Follow-Up Actions</h5>'
        +   '<ul class="hdlv2-organised-followups">' + followUps + '</ul>'
        + '</div>';
    }
    if (org.additional_notes) {
      html += '<div class="hdlv2-organised-sec"><h5>Additional Notes</h5>'
        +   '<div class="hdlv2-organised-body hdlv2-rich-text" data-field="additional_notes" contenteditable="true">' + formatRichText(org.additional_notes) + '</div>'
        + '</div>';
    }

    // v0.28.2 — "Looks good — Generate Report" is the pre-Final primary CTA.
    // Post-Final it would call /finalise → hits the duplicate guard in
    // HDLV2_Final_Report::generate() and returns the existing report (no
    // regen, no UI feedback differentiator). Suppressed post-Final so the
    // single "Save & Update Plan" CTA at the bottom of the Addenda section
    // is the unambiguous regen action. AI summary above stays editable +
    // auto-saves silently — those edits get picked up by the next regen.
    // v0.46.63 — milestone editing now lives IN the draft-report milestone
    // timeline (left panel), editable in place — see HDLV2DraftRenderer mount
    // with editableMilestones. No separate section here.

    if (!state.data || !state.data.final_report) {
      html += '<div class="hdlv2-review-actions">'
        +   '<button id="hdlv2-finalise-btn" class="hdlv2-btn hdlv2-consult-generate-btn" type="button">Looks good — Generate Report</button>'
        + '</div>';
    }

    return html;
  }

  // v0.32.5 — Inline rec-entry form (revives the dead renderRecForm
  // function from pre-v0.15.0 with a clean priority/frequency UI). Opens
  // in-place inside the Recommendations section. Posts to
  // /consultation/add-recommendation which writes into
  // ai_organised_notes['recommendations'] (single source of truth).
  var REC_CATEGORIES = ['Nutrition', 'Movement', 'Supplements', 'Lifestyle', 'Mental/Emotional', 'Sleep', 'Testing', 'Referral', 'Other'];
  var REC_PRIORITIES = ['High', 'Medium', 'Low'];
  var REC_FREQUENCIES = ['Daily', 'Weekly', 'Twice a week', '3x per week', 'One-off', 'Ongoing', 'As needed', 'Not specified'];

  function renderInlineRecForm() {
    return '<div class="hdlv2-organised-add-rec-form">'
      + '<div class="hdlv2-organised-add-rec-row">'
      +   '<select id="hdlv2-add-rec-cat" class="hdlv2-organised-add-rec-input">'
      +     '<option value="">Category…</option>'
      +     REC_CATEGORIES.map(function (c) { return '<option value="' + esc(c) + '">' + esc(c) + '</option>'; }).join('')
      +   '</select>'
      +   '<select id="hdlv2-add-rec-pri" class="hdlv2-organised-add-rec-input">'
      +     REC_PRIORITIES.map(function (p, i) { return '<option value="' + esc(p) + '"' + (i === 1 ? ' selected' : '') + '>' + esc(p) + ' priority</option>'; }).join('')
      +   '</select>'
      +   '<select id="hdlv2-add-rec-freq" class="hdlv2-organised-add-rec-input">'
      +     REC_FREQUENCIES.map(function (f, i) { return '<option value="' + esc(f) + '"' + (i === 5 ? ' selected' : '') + '>' + esc(f) + '</option>'; }).join('')
      +   '</select>'
      + '</div>'
      + '<textarea id="hdlv2-add-rec-text" class="hdlv2-organised-add-rec-text" rows="2" placeholder="Concrete next-day action — e.g. &quot;After dinner, brush teeth — kitchen closes for the night.&quot; Behaviour + frequency. Avoid slogans (&quot;focus on&quot;, &quot;manage&quot;)."></textarea>'
      + '<div class="hdlv2-organised-add-rec-actions">'
      +   '<button type="button" id="hdlv2-add-rec-cancel" class="hdlv2-btn-secondary">Cancel</button>'
      +   '<button type="button" id="hdlv2-add-rec-submit" class="hdlv2-btn hdlv2-consult-generate-btn">Add recommendation</button>'
      + '</div>'
      + '<div id="hdlv2-add-rec-status" class="hdlv2-save-status" aria-live="polite"></div>'
      + '</div>';
  }

  function bindAddRecButton() {
    // v0.32.9 — Add button is suppressed post-Final (canonical add path is
    // the addendum form). The ✕ on each card is one listener on the page
    // (removeRec, plan 92 Addendum 9), so post-Final pruning still works.
    var openBtn = document.getElementById('hdlv2-add-rec-btn');
    var wrap    = document.getElementById('hdlv2-add-rec-form-wrap');

    if (openBtn && wrap) {
      openBtn.addEventListener('click', function () {
        // Toggle: open if closed, close if open
        if (!wrap.hidden) {
          wrap.hidden = true;
          wrap.innerHTML = '';
          return;
        }
        wrap.innerHTML = renderInlineRecForm();
        wrap.hidden = false;
        var textEl = document.getElementById('hdlv2-add-rec-text');
        if (textEl) textEl.focus();
        bindInlineRecForm();
      });
    }
  }

  // Plan 92 Addendum 9 (WALK 99 F1): one listener on the page for the ✕ on every recommendation, wherever its list is
  // drawn. It was bound to the first list with that class, and the one-box page draws the brief's list (no ✕) first.
  // The question is asked in the page, never in a browser pop-up.
  function removeRec(e) {
    var btn = e.target && e.target.closest ? e.target.closest('.hdlv2-organised-rec-remove') : null;
    if (!btn) return;
    var idx = parseInt(btn.getAttribute('data-idx'), 10);
    if (isNaN(idx) || idx < 0) return;
    window.HDLV2UI.confirm({ title: 'Remove this recommendation?', confirmLabel: 'Remove', cancelLabel: 'Cancel' }).then(function (yes) {
      if (!yes) return;
      btn.disabled = true;
      fetch(CFG.api_base + '/remove-recommendation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': CFG.nonce },
        body: JSON.stringify({ consultation_id: state.consultId, index: idx })
      })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (res && res.success && res.ai_organised_notes) {
          state.data.consultation.ai_organised_notes = res.ai_organised_notes;
          document.getElementById('hdlv2-action-wrap').innerHTML = renderActionStage(state.data.consultation);
          bindActionButton();
          bindAddRecButton();
        } else {
          btn.disabled = false;
          window.HDLV2UI.toast('Could not remove that recommendation. Please try again.', "error");
        }
      })
      .catch(function () {
        btn.disabled = false;
        window.HDLV2UI.toast('Connection error — recommendation not removed.', "error");
      });
    });
  }

  function bindInlineRecForm() {
    var submit = document.getElementById('hdlv2-add-rec-submit');
    var cancel = document.getElementById('hdlv2-add-rec-cancel');
    var wrap   = document.getElementById('hdlv2-add-rec-form-wrap');
    if (!submit || !cancel || !wrap) return;

    cancel.addEventListener('click', function () {
      wrap.hidden = true;
      wrap.innerHTML = '';
    });

    submit.addEventListener('click', function () {
      var textEl = document.getElementById('hdlv2-add-rec-text');
      var catEl  = document.getElementById('hdlv2-add-rec-cat');
      var priEl  = document.getElementById('hdlv2-add-rec-pri');
      var freqEl = document.getElementById('hdlv2-add-rec-freq');
      var statusEl = document.getElementById('hdlv2-add-rec-status');
      var text = (textEl && textEl.value || '').trim();

      if (!text) {
        if (statusEl) statusEl.textContent = 'Add the recommendation text first.';
        if (textEl) textEl.focus();
        return;
      }

      submit.disabled = true;
      submit.textContent = 'Saving…';
      if (statusEl) statusEl.textContent = '';

      fetch(CFG.api_base + '/add-recommendation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': CFG.nonce },
        body: JSON.stringify({
          consultation_id: state.consultId,
          category:  catEl  ? catEl.value  : '',
          priority:  priEl  ? priEl.value  : 'Medium',
          frequency: freqEl ? freqEl.value : 'Ongoing',
          text:      text
        })
      })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (res && res.success && res.ai_organised_notes) {
          state.data.consultation.ai_organised_notes = res.ai_organised_notes;
          document.getElementById('hdlv2-action-wrap').innerHTML = renderActionStage(state.data.consultation);
          bindActionButton();
          bindAddRecButton();
        } else {
          submit.disabled = false;
          submit.textContent = 'Add recommendation';
          if (statusEl) statusEl.textContent = (res && res.message) || 'Could not save. Please try again.';
        }
      })
      .catch(function () {
        submit.disabled = false;
        submit.textContent = 'Add recommendation';
        if (statusEl) statusEl.textContent = 'Connection error — please try again.';
      });
    });
  }

  // v0.32.5 — Re-organise control (UX-2). Nukes ai_organised_notes via
  // /consultation/reset-organised so the consultation drops back into the
  // edit stage; the practitioner sees the raw textarea (still pre-filled)
  // and can paste new content before re-running /organise.
  function bindReorganiseButton() {
    var btn = document.getElementById('hdlv2-reorganise-btn');
    if (!btn) return;
    btn.addEventListener('click', function () {
      if (!confirm(
        'Discard the current organised summary and go back to the raw notes?\n\n' +
        'Your inline edits to summary/history/recommendations will be lost. The raw notes themselves are preserved.'
      )) return;
      // v0.32.5 — Cancel any pending auto-save so it can't fire after the
      // server has reset ai_organised_notes to NULL and re-populate it with
      // stale DOM-derived data. Race window is small but fatal when it hits.
      if (autoSaveTimer) { clearTimeout(autoSaveTimer); autoSaveTimer = null; }
      setSaveStatus('');
      btn.disabled = true;
      btn.textContent = 'Resetting…';
      fetch(CFG.api_base + '/reset-organised', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': CFG.nonce },
        body: JSON.stringify({ consultation_id: state.consultId })
      })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (res && res.success) {
          state.data.consultation.ai_organised_notes = null;
          state.data.consultation.practitioner_approved = 0;
          state.actionStage = 'edit';
          document.getElementById('hdlv2-action-wrap').innerHTML = renderActionStage(state.data.consultation);
          bindActionButton();
          // Scroll to the textarea so practitioner sees their next step
          var ta = document.getElementById('hdlv2-consult-notes');
          if (ta) {
            ta.focus();
            ta.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        } else {
          btn.disabled = false;
          btn.textContent = '↻ Re-organise these notes';
          window.HDLV2UI.toast((res && res.message) || 'Could not reset. Please try again.', "error");
        }
      })
      .catch(function () {
        btn.disabled = false;
        btn.textContent = '↻ Re-organise these notes';
        window.HDLV2UI.toast('Connection error — reset not applied.', "error");
      });
    });
  }

  // "Finalize consultation" (the two columns: "Generate …"): the notes are saved, then organised into the summary the
  // practitioner reviews.
  function finalizeNow(actionBtn) {
    // P0-2 (v0.47.73) — don't organise while a recording is still
    // uploading/transcribing: Claude would read notes missing the
    // in-flight take. The transcript lands in the notes within seconds.
    if (state.consultAudio && typeof state.consultAudio.isBusy === 'function' && state.consultAudio.isBusy()) {
      setOrganiseStatus('error', 'Hang on — your recording is still transcribing. It will drop into the notes in a few seconds; then generate the plan.');
      return;
    }
    var ta = document.getElementById('hdlv2-consult-notes');
    var raw = ta ? ta.value.trim() : '';
    if (!raw) { setOrganiseStatus('error', 'Add some notes before generating the report.'); return; }
    actionBtn.disabled = true;
    actionBtn.textContent = 'Saving your notes';
    setOrganiseStatus('loading', 'Saving your notes…');

    // v0.27.0 — fix #11 (/ultrareview): wait for /save-notes to finish
    // before firing /organise. Previously these raced — server-side
    // /organise read stale (or empty) raw_notes from DB before the
    // save POST landed → Claude got nothing useful.
    saveNotes(raw).then(function (savedOK) {
      if (!savedOK) {
        actionBtn.disabled = false;
        actionBtn.textContent = actionWord();
        setOrganiseStatus('error', 'Could not save your notes. Please try again.');
        return;
      }
      actionBtn.textContent = 'Preparing your report';
      setOrganiseStatus('loading', 'Organising your notes…');
      return fetch(CFG.api_base + '/organise', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': CFG.nonce },
        body: JSON.stringify({ consultation_id: state.consultId })
      })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (res && res.success && res.ai_organised_notes) {
          state.data.consultation.ai_organised_notes = res.ai_organised_notes;
          state.actionStage = 'review';
          var wrapEl = document.getElementById('hdlv2-action-wrap');
          wrapEl.innerHTML = renderActionStage(state.data.consultation);
          bindActionButton();
          setOrganiseStatus('ok', 'Review the summary, then click Looks good.');
          // Addendum 10 row 2: the one-column page stops below the site's sticky top line (its scroll margin)
          if (CFG.live_listen) wrapEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
          else window.scrollTo({ top: wrapEl.offsetTop - 24, behavior: 'smooth' });
        } else {
          actionBtn.disabled = false;
          actionBtn.textContent = actionWord();
          setOrganiseStatus('error', (res && res.message) || 'Something went wrong. Please try again.');
        }
      })
      .catch(function () {
        actionBtn.disabled = false;
        actionBtn.textContent = actionWord();
        setOrganiseStatus('error', 'Connection error. Please try again.');
      });
    });
  }

  // Plan 92 Addendum 10 (row 1, state 8): the notice shows, the box opens on the note, which comes into the window below
  // the site's sticky top line; the keyboard goes to the notice, so a screen reader reads it (review).
  function askNote() {
    noticeAsked = true;
    showView('note');
    var view = document.getElementById('hdlv2-oc-view-note');
    if (view) view.scrollIntoView({ block: 'start' });
    var notice = document.getElementById('hdlv2-oc-notice');
    if (notice) notice.focus({ preventScroll: true });
  }

  function bindActionButton() {
    var stage = state.actionStage || 'edit';
    var wrap = document.getElementById('hdlv2-action-wrap');
    if (wrap && CFG.live_listen) wrap.classList.toggle('is-review', stage === 'review'); // one column: the review panel takes the row's whole width; the two columns stay as LIVE draws them
    paintBox(); // plan 92 Addendum 8: the redrawn button takes its place in the box's state
    if (stage === 'edit') {
      var actionBtn = document.getElementById('hdlv2-action-btn');
      if (!actionBtn) return;
      actionBtn.addEventListener('click', function () {
        // Plan 92 Addendum 10 (row 1): a note for the client that will not print is said first, in the page.
        if (CFG.live_listen && noteUnapproved(boxState())) { askNote(); return; }
        finalizeNow(actionBtn);
      });
      var without = document.getElementById('hdlv2-oc-finalize-without');
      if (without) without.addEventListener('click', function () { noticeAsked = false; paintBox(); finalizeNow(actionBtn); });
      return;
    }

    if (stage === 'review') {
      // v0.32.5 — bind the new manual rec form + remove buttons + the
      // re-organise escape hatch every time the review panel mounts.
      bindAddRecButton();
      bindReorganiseButton();

      var finBtn = document.getElementById('hdlv2-finalise-btn');
      if (finBtn) {
        finBtn.addEventListener('click', function () {
          // P3 (2026-07-19) — cancel any pending autosave BEFORE finalise tears
          // down the whole root in showReportPreparing() (root.innerHTML=). A
          // debounced flushAutoSave/flushBriefAutoSave firing after teardown
          // reads an empty DOM and POSTs blank organised notes / brief, wiping
          // what /approve just committed. Clearing the pending FLAGS (not just
          // the timers) also stops an in-flight save from rescheduling a
          // post-teardown flush. Both machineries share this closure (see the
          // beforeunload guard) and both surfaces are editable in this view.
          if (autoSaveTimer) { clearTimeout(autoSaveTimer); autoSaveTimer = null; }
          autoSavePending = false;
          if (briefAutoSaveTimer) { clearTimeout(briefAutoSaveTimer); briefAutoSaveTimer = null; }
          briefAutoSavePending = false;

          var edited = collectOrganisedFromDom();

          // v0.46.0 — the report now generates ASYNC on the job queue, so the
          // old fake setTimeout "progress ladder" is gone. The /approve write
          // is quick (no Claude) so a brief disabled label is fine; once
          // /finalise hands back a job_id we switch to the real preparing UI
          // (showReportPreparing) and poll for completion (pollReportJob).
          //
          // /approve MUST commit before the report job reads the organised
          // notes (v0.27.0 race fix #11) — so it stays a synchronous first
          // step. Stable Idempotency-Key on /approve dedupes a double-click.
          var idemKey = 'fin-' + state.consultId + '-' + state.progressId;

          finBtn.disabled = true;
          finBtn.textContent = 'Saving your edits…';
          setOrganiseStatus('loading', 'Saving your edits…');

          fetch(CFG.api_base + '/approve', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': CFG.nonce, 'Idempotency-Key': idemKey + '-approve' },
            body: JSON.stringify({ consultation_id: state.consultId, ai_organised_notes: edited })
          })
          .then(function (r) { return r.json(); })
          .then(function (res) {
            if (!res || !res.success) {
              finBtn.disabled = false;
              finBtn.textContent = 'Looks good — Generate Report';
              setOrganiseStatus('error', (res && res.message) || 'Save failed.');
              return;
            }
            state.data.consultation.ai_organised_notes    = edited;
            state.data.consultation.practitioner_approved = 1;
            // Kick off the report — returns a job_id immediately (no Claude
            // in this request), so the worker is freed at once.
            return fetch(CFG.api_base + '/finalise', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': CFG.nonce },
              body: JSON.stringify({ progress_id: state.progressId, consultation_id: state.consultId })
            })
            .then(function (r) { return r.json(); })
            .then(function (fres) {
              if (fres && fres.success && fres.job_id) {
                showReportPreparing('final');
                pollReportJob(fres.job_id, 'final');
              } else {
                finBtn.disabled = false;
                finBtn.textContent = 'Looks good — Generate Report';
                setOrganiseStatus('error', (fres && fres.message) || 'Could not start the report. Please try again.');
              }
            });
          })
          .catch(function () {
            finBtn.disabled = false;
            finBtn.textContent = 'Looks good — Generate Report';
            setOrganiseStatus('error', 'Connection error. Please try again.');
          });
        });
      }
      // v0.24.8 — wire auto-save to every contenteditable in the review panel.
      bindAutoSaveListeners();
      // Initial state is "saved" (whatever's on screen matches DB).
      setSaveStatus('');
    }
  }

  function setOrganiseStatus(kind, msg) {
    // v0.49.14 — in the one-column page the notes box is far above the button, so the line also shows beside it.
    ['hdlv2-notes-status', 'hdlv2-action-status'].forEach(function (id) {
      var status = document.getElementById(id);
      if (!status) return;
      status.className = 'hdlv2-save-status ' + (kind === 'error' ? 'error' : kind === 'loading' ? 'saving' : kind === 'ok' ? 'saved' : '');
      status.textContent = msg || '';
    });
  }

  // ── Auto-save (v0.24.8) ──
  // Inline edits in the review panel persist via /consultation/save-organised
  // every 1500ms after the practitioner stops typing, plus an immediate flush
  // on field blur. Status pill in the panel head tracks the lifecycle.
  // beforeunload guard prompts if a save is mid-flight when the tab closes.
  var autoSaveTimer = null;
  var autoSaveInflight = false;
  var autoSavePending = false;

  function setSaveStatus(kind, msg) {
    var el = document.getElementById('hdlv2-organised-savestatus');
    if (!el) return;
    el.classList.remove('hdlv2-save-pending', 'hdlv2-save-saving', 'hdlv2-save-saved', 'hdlv2-save-error');
    if (kind === 'pending') {
      el.classList.add('hdlv2-save-pending');
      el.textContent = 'Editing…';
    } else if (kind === 'saving') {
      el.classList.add('hdlv2-save-saving');
      el.textContent = 'Saving…';
    } else if (kind === 'saved') {
      el.classList.add('hdlv2-save-saved');
      var t = new Date();
      el.textContent = 'Saved ' + ('0' + t.getHours()).slice(-2) + ':' + ('0' + t.getMinutes()).slice(-2);
    } else if (kind === 'error') {
      el.classList.add('hdlv2-save-error');
      el.textContent = msg || 'Save failed — retry';
    } else {
      el.textContent = '';
    }
  }

  function scheduleAutoSave() {
    if (autoSaveTimer) clearTimeout(autoSaveTimer);
    setSaveStatus('pending');
    autoSaveTimer = setTimeout(flushAutoSave, 1500);
  }

  function flushAutoSave() {
    if (autoSaveTimer) { clearTimeout(autoSaveTimer); autoSaveTimer = null; }
    if (autoSaveInflight) { autoSavePending = true; return; }
    if (!state.consultId) return;
    var edited = collectOrganisedFromDom();
    autoSaveInflight = true;
    setSaveStatus('saving');
    // v0.24.10 fix — CFG.api_base already ends in /consultation
    // (rest_url('hdl-v2/v1/consultation')). Don't re-prefix /consultation/.
    fetch(CFG.api_base + '/save-organised', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': CFG.nonce },
      body: JSON.stringify({ consultation_id: state.consultId, ai_organised_notes: edited })
    })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        autoSaveInflight = false;
        if (res && res.success) {
          state.data.consultation.ai_organised_notes = edited;
          setSaveStatus('saved');
        } else {
          setSaveStatus('error', (res && res.message) || 'Save failed — retry');
        }
        if (autoSavePending) { autoSavePending = false; scheduleAutoSave(); }
      })
      .catch(function () {
        autoSaveInflight = false;
        setSaveStatus('error', 'Connection error');
        // Back off 5s before retrying so we don't hammer a flaky network
        if (autoSavePending) { autoSavePending = false; setTimeout(scheduleAutoSave, 5000); }
      });
  }

  function bindAutoSaveListeners() {
    var wrap = document.getElementById('hdlv2-action-wrap');
    if (!wrap) return;
    wrap.querySelectorAll('[contenteditable="true"]').forEach(function (el) {
      el.addEventListener('input', scheduleAutoSave);
      el.addEventListener('blur', flushAutoSave);
    });
  }

  // beforeunload guard — install once at module load.
  // v0.33.1 — also guards against losing in-flight Brief edits.
  // v0.49.23 (plan 86) — and consultation notes the server does not hold yet, and an unsent addendum.
  window.addEventListener('beforeunload', function (e) {
    if (autoSaveInflight || autoSavePending || autoSaveTimer
        || briefAutoSaveInflight || briefAutoSavePending || briefAutoSaveTimer
        || notesUnsaved() || addendumUnsent()) {
      e.preventDefault();
      e.returnValue = '';
      return '';
    }
  });

  function collectOrganisedFromDom() {
    var wrap = document.getElementById('hdlv2-action-wrap');
    var out = { health_summary:'', health_history:'', recommendations:[], follow_up_actions:[], additional_notes:'' };
    if (!wrap) return out;
    wrap.querySelectorAll('[data-field]').forEach(function (el) {
      var key = el.getAttribute('data-field');
      // v0.24.7 — captureRichText round-trips bullets + paragraph breaks.
      // Falls back to plain textContent for old rows that the formatter
      // rendered as a single <p> (no list / no <br>).
      if (key in out) out[key] = captureRichText(el);
    });
    var stored = (state.data.consultation.ai_organised_notes && state.data.consultation.ai_organised_notes.recommendations) || [];
    wrap.querySelectorAll('.hdlv2-organised-rec').forEach(function (li) {
      var idx = parseInt(li.getAttribute('data-idx'), 10);
      var textEl = li.querySelector('.hdlv2-organised-rec-text');
      var base = stored[idx] || {};
      out.recommendations.push({
        text:               (textEl ? textEl.textContent.trim() : '') || base.text || '',
        category:           base.category || 'Other',
        secondary_category: base.secondary_category || '',
        priority:           base.priority || 'Medium',
        frequency:          base.frequency || 'Not specified'
      });
    });
    wrap.querySelectorAll('.hdlv2-organised-followups li').forEach(function (li) {
      var v = (li.textContent || '').trim();
      if (v) out.follow_up_actions.push(v);
    });
    return out;
  }

  // ── CLIENT BRIEF (v0.15.3) — pre-consultation summary card.
  //   Collapsed by default. Expanding loads cached content or generates.
  // v0.33.0 — meta line is now dynamic. Pre-Final = "Pre-consultation
  //   snapshot". Post-Final or post-addendum = "Updated <relative time> ·
  //   includes N addend<a/um>" so the practitioner can see at a glance
  //   whether the Brief reflects the latest clinical state. Background
  //   refresh is wired into Final_Report::regenerate() server-side, so by
  //   the time the page renders post-Save-and-Update-Plan the timestamp
  //   should be fresh.
  // Nothing loads behind an empty brief, so it gets a line, not a skeleton.
  var BRIEF_EMPTY = '<p class="hdlv2-consult-hint">The summary could not be written just now. Press Refresh summary to try again.</p>';

  function renderClientBrief(data) {
    var brief = (data && data.pre_consult_summary) || null;
    var body = brief ? renderBriefBody(brief) : BRIEF_EMPTY;

    var meta = renderBriefMeta(data);

    return '<details class="hdlv2-client-brief-details" open>'
      +   '<summary>'
      +     '<h4>Client Brief</h4>'
      +     '<span class="hdlv2-client-brief-meta">' + meta + '</span>'
      +     '<span id="hdlv2-brief-savestatus" class="hdlv2-save-pill" aria-live="polite" style="pointer-events:none;"></span>'
      +   '</summary>'
      +   '<p class="hdlv2-consult-hint" style="margin:6px 0 10px;font-size:12px;color:#6b7280;">Click any section to edit. Your changes save automatically.</p>'
      +   '<div id="hdlv2-client-brief-body">' + body + '</div>'
      +   '<button type="button" id="hdlv2-refresh-brief" class="hdlv2-btn-secondary" style="margin-top:10px;">Refresh summary</button>'
      + '</details>';
  }

  function renderBriefMeta(data) {
    if (!data) return 'Pre-consultation snapshot';
    var addendaCount = Array.isArray(data.addenda) ? data.addenda.length : 0;
    var hasFinal     = !!data.final_report;
    var ts           = data.pre_consult_summary_at || null;

    // Pre-Final, no addenda: classic snapshot label.
    if (!hasFinal && addendaCount === 0) {
      return 'Pre-consultation snapshot';
    }

    var parts = [];
    if (ts) {
      parts.push('Updated ' + formatRelativeTime(ts));
    } else {
      parts.push('Updated');
    }
    if (addendaCount > 0) {
      parts.push('includes ' + addendaCount + ' addend' + (addendaCount === 1 ? 'um' : 'a'));
    }
    return parts.join(' · ');
  }

  // Render a "5 mins ago" / "2 hrs ago" / "yesterday" / "3 days ago" string
  // from a MySQL timestamp. Server time is local (Europe/London on STBY +
  // LIVE per V2 boot) — we don't append 'Z' so the browser treats it as
  // local time consistently with the server clock. Same hardening as the
  // /ultrareview fix #15 from v0.27.1.
  function formatRelativeTime(mysqlTs) {
    if (!mysqlTs) return '';
    var d = new Date(mysqlTs.replace(' ', 'T'));
    if (isNaN(d.getTime())) return '';
    var diffMs = Date.now() - d.getTime();
    var diffMins = Math.round(diffMs / 60000);
    if (diffMins < 1) return 'just now';
    if (diffMins === 1) return '1 min ago';
    if (diffMins < 60) return diffMins + ' mins ago';
    var diffHrs = Math.round(diffMins / 60);
    if (diffHrs === 1) return '1 hr ago';
    if (diffHrs < 24) return diffHrs + ' hrs ago';
    var diffDays = Math.round(diffHrs / 24);
    if (diffDays === 1) return 'yesterday';
    if (diffDays < 7) return diffDays + ' days ago';
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  }

  function renderBriefBody(brief) {
    if (!brief || typeof brief !== 'object') return '';
    // v0.33.1 — Brief is fully editable (matches the pattern v0.24.8 wired
    // for the AI-organised review panel). Practitioner can click directly
    // into any field and type — no pencil icon. Auto-saves via /save-brief
    // with the same debounce/flush pattern as the review panel. Refresh
    // button warns about pending edits before discarding.
    //
    // Each rec carries data-idx so collectBriefFromDom can re-pair text
    // edits back to their stored category/priority/frequency. Removing a
    // rec is NOT supported here — the Brief is a Claude-generated
    // starting-points document; if the practitioner wants to remove a
    // prescription, they do it on the Final Report consultation panel.
    var recs = (brief.recommendations || []).map(function (r, i) {
      var cat = r.category || '';
      if (r.secondary_category) cat += ' (also ' + r.secondary_category + ')';
      return '<li class="hdlv2-organised-rec" data-idx="' + i + '">'
        +   '<div class="hdlv2-organised-rec-text" contenteditable="true">' + esc(r.text || '') + '</div>'
        +   '<div class="hdlv2-organised-rec-meta">'
        +     '<span class="tag">' + esc(cat || 'Other') + '</span>'
        +     '<span class="tag priority-' + esc((r.priority || 'Medium').toLowerCase()) + '">' + esc(r.priority || 'Medium') + '</span>'
        +     '<span class="tag">' + esc(r.frequency || 'Not specified') + '</span>'
        +   '</div></li>';
    }).join('');
    var followUps = (brief.follow_up_actions || []).map(function (a) {
      return '<li contenteditable="true">' + esc(a) + '</li>';
    }).join('');
    var h = '';
    if (brief.health_summary)   h += '<div class="hdlv2-organised-sec"><' + SUB + '>Consultation Summary</' + SUB + '><div class="hdlv2-organised-body hdlv2-rich-text" data-field="health_summary" contenteditable="true">' + formatRichText(brief.health_summary) + '</div></div>';
    if (brief.health_history)   h += '<div class="hdlv2-organised-sec"><' + SUB + '>Health History</' + SUB + '><div class="hdlv2-organised-body hdlv2-rich-text" data-field="health_history" contenteditable="true">' + formatRichText(brief.health_history) + '</div></div>';
    if (recs)                   h += '<div class="hdlv2-organised-sec"><' + SUB + '>Recommendations</' + SUB + '><ul class="hdlv2-organised-recs">' + recs + '</ul></div>';
    if (followUps)              h += '<div class="hdlv2-organised-sec"><' + SUB + '>Follow-Up Actions</' + SUB + '><ul class="hdlv2-organised-followups">' + followUps + '</ul></div>';
    if (brief.additional_notes) h += '<div class="hdlv2-organised-sec"><' + SUB + '>Additional Notes</' + SUB + '><div class="hdlv2-organised-body hdlv2-rich-text" data-field="additional_notes" contenteditable="true">' + formatRichText(brief.additional_notes) + '</div></div>';
    return h || '<p style="color:#888;font-size:13px;">No brief available.</p>';
  }

  // ── Brief auto-save (v0.33.1) ──
  // Mirrors the review-panel auto-save (lines ~712–814) but targets the
  // Client Brief contenteditables and writes to /consultation/save-brief.
  // Independent timers + status pill so the two panels can edit concurrently
  // without stepping on each other.
  var briefAutoSaveTimer    = null;
  var briefAutoSaveInflight = false;
  var briefAutoSavePending  = false;
  var briefDirty            = false;

  function setBriefSaveStatus(kind, msg) {
    var el = document.getElementById('hdlv2-brief-savestatus');
    if (!el) return;
    el.classList.remove('hdlv2-save-pending', 'hdlv2-save-saving', 'hdlv2-save-saved', 'hdlv2-save-error');
    if (kind === 'pending')      { el.classList.add('hdlv2-save-pending'); el.textContent = 'Editing…'; }
    else if (kind === 'saving')  { el.classList.add('hdlv2-save-saving');  el.textContent = 'Saving…'; }
    else if (kind === 'saved')   {
      el.classList.add('hdlv2-save-saved');
      var t = new Date();
      el.textContent = 'Saved ' + ('0' + t.getHours()).slice(-2) + ':' + ('0' + t.getMinutes()).slice(-2);
    }
    else if (kind === 'error')   { el.classList.add('hdlv2-save-error');   el.textContent = msg || 'Save failed — retry'; }
    else                         { el.textContent = ''; }
  }

  function scheduleBriefAutoSave() {
    if (briefAutoSaveTimer) clearTimeout(briefAutoSaveTimer);
    briefDirty = true;
    setBriefSaveStatus('pending');
    briefAutoSaveTimer = setTimeout(flushBriefAutoSave, 1500);
  }

  function flushBriefAutoSave() {
    if (briefAutoSaveTimer) { clearTimeout(briefAutoSaveTimer); briefAutoSaveTimer = null; }
    if (briefAutoSaveInflight) { briefAutoSavePending = true; return; }
    if (!state.progressId) return;
    var edited = collectBriefFromDom();
    if (!edited) return;
    briefAutoSaveInflight = true;
    setBriefSaveStatus('saving');
    fetch(CFG.api_base + '/save-brief', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': CFG.nonce },
      body: JSON.stringify({ progress_id: state.progressId, brief: edited })
    })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        briefAutoSaveInflight = false;
        if (res && res.success) {
          state.data.pre_consult_summary = edited;
          if (res.pre_consult_summary_at) {
            state.data.pre_consult_summary_at = res.pre_consult_summary_at;
            // Refresh the meta line in the brief panel head (e.g. "Updated just now")
            var metaEl = document.querySelector('.hdlv2-client-brief-meta');
            if (metaEl) metaEl.textContent = renderBriefMeta(state.data);
          }
          briefDirty = false;
          setBriefSaveStatus('saved');
        } else {
          setBriefSaveStatus('error', (res && res.message) || 'Save failed — retry');
        }
        if (briefAutoSavePending) { briefAutoSavePending = false; scheduleBriefAutoSave(); }
      })
      .catch(function () {
        briefAutoSaveInflight = false;
        setBriefSaveStatus('error', 'Connection error');
        if (briefAutoSavePending) { briefAutoSavePending = false; setTimeout(scheduleBriefAutoSave, 5000); }
      });
  }

  function collectBriefFromDom() {
    var bodyEl = document.getElementById('hdlv2-client-brief-body');
    if (!bodyEl) return null;
    var out = { health_summary: '', health_history: '', recommendations: [], follow_up_actions: [], additional_notes: '' };
    bodyEl.querySelectorAll('[data-field]').forEach(function (el) {
      var key = el.getAttribute('data-field');
      if (key in out) out[key] = captureRichText(el);
    });
    var stored = (state.data && state.data.pre_consult_summary && state.data.pre_consult_summary.recommendations) || [];
    bodyEl.querySelectorAll('.hdlv2-organised-rec').forEach(function (li) {
      var idx = parseInt(li.getAttribute('data-idx'), 10);
      var textEl = li.querySelector('.hdlv2-organised-rec-text');
      var base = stored[idx] || {};
      out.recommendations.push({
        text:               (textEl ? textEl.textContent.trim() : '') || base.text || '',
        category:           base.category || 'Other',
        secondary_category: base.secondary_category || '',
        priority:           base.priority || 'Medium',
        frequency:          base.frequency || 'Not specified'
      });
    });
    bodyEl.querySelectorAll('.hdlv2-organised-followups li').forEach(function (li) {
      var v = (li.textContent || '').trim();
      if (v) out.follow_up_actions.push(v);
    });
    return out;
  }

  function bindBriefAutoSaveListeners() {
    var bodyEl = document.getElementById('hdlv2-client-brief-body');
    if (!bodyEl) return;
    bodyEl.querySelectorAll('[contenteditable="true"]').forEach(function (el) {
      el.addEventListener('input', scheduleBriefAutoSave);
      el.addEventListener('blur',  flushBriefAutoSave);
    });
  }

  function bindRefreshBrief() {
    var btn = document.getElementById('hdlv2-refresh-brief');
    if (!btn) return;
    btn.addEventListener('click', function refresh(e, asked) {
      // v0.33.1 — flush any pending Brief edits before refresh, AND confirm
      // if the practitioner has dirty inline changes (Refresh re-runs Claude
      // and overwrites them).
      if (briefDirty || briefAutoSaveInflight) {
        var lose = 'Refresh re-generates the Brief from scratch using Claude. Your unsaved inline edits will be discarded.';
        // Plan 92 Addendum 9 (R1b): the one-box page asks in the page, then comes back here; the two columns keep
        // their question (the addendum's rule 3).
        if (CFG.live_listen && !asked) {
          window.HDLV2UI.confirm({ title: 'Refresh the summary?', body: lose, confirmLabel: 'Refresh summary', cancelLabel: 'Cancel' })
            .then(function (yes) { if (yes) refresh(e, true); });
          return;
        }
        if (!CFG.live_listen && !confirm(lose + '\n\nContinue?')) return;
        briefDirty = false;
        if (briefAutoSaveTimer) { clearTimeout(briefAutoSaveTimer); briefAutoSaveTimer = null; }
        briefAutoSavePending = false;
      }

      btn.disabled = true;
      var original = btn.textContent;
      btn.textContent = 'Refreshing…';
      setBriefSaveStatus('saving');
      // With no brief yet, the box shows the skeleton while the first one is
      // written and the line again if that fails.
      var hadBrief = !!(state.data && state.data.pre_consult_summary);
      var briefBody = document.getElementById('hdlv2-client-brief-body');
      if (!hadBrief && briefBody) briefBody.innerHTML = HDLV2Loading.skeleton('brief');
      function restoreEmpty() { if (!hadBrief && briefBody) briefBody.innerHTML = BRIEF_EMPTY; }
      fetch(CFG.api_base + '/refresh-brief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': CFG.nonce },
        body: JSON.stringify({ progress_id: state.progressId })
      })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        btn.disabled = false;
        btn.textContent = original;
        if (res && res.success && res.pre_consult_summary) {
          state.data.pre_consult_summary = res.pre_consult_summary;
          if (res.pre_consult_summary_at) {
            state.data.pre_consult_summary_at = res.pre_consult_summary_at;
          }
          var bodyEl = document.getElementById('hdlv2-client-brief-body');
          if (bodyEl) bodyEl.innerHTML = renderBriefBody(res.pre_consult_summary);
          var metaEl = document.querySelector('.hdlv2-client-brief-meta');
          if (metaEl) metaEl.textContent = renderBriefMeta(state.data);
          // Re-bind editable listeners on the freshly re-rendered body
          bindBriefAutoSaveListeners();
          setBriefSaveStatus('saved');
        } else {
          restoreEmpty();
          setBriefSaveStatus('error', (res && res.message) || 'Refresh failed');
        }
      })
      .catch(function () {
        btn.disabled = false;
        btn.textContent = original;
        restoreEmpty();
        setBriefSaveStatus('error', 'Connection error');
      });
    });
  }

  // ── QUESTIONS TO ASK NOW (v0.49.03, plan 14 part B; hdlv2_ff_live_questions) ──
  //   One press sends the notes box as it is (what was typed and every recording already stopped) and
  //   gets up to five questions back, each with why, a red flag first. No speech or microphone code
  //   here: the recorder above is the only listener. Nothing is stored; the questions shown in this
  //   visit go back as `asked` so none repeats.
  var liveAsked = [];
  var liveBusyTimer = null;
  var liveShown = [];

  function liveCard() {
    return '<h4>Questions to ask now</h4>'
      + '<div class="hdlv2-health-actions"><button type="button" id="hdlv2-liveq-ask" class="hdlv2-btn-secondary">Suggest questions</button></div>'
      + '<p class="hdlv2-consult-hint">Uses your notes and every recording you have stopped.</p>'
      + '<p id="hdlv2-liveq-busy" class="hdlv2-consult-hint" role="status" hidden>Stop the recording to include what was just said.</p>'
      + '<p id="hdlv2-liveq-error" class="hdlv2-health-error" role="alert"></p>'
      + '<div id="hdlv2-liveq-body" class="hdlv2-liveq-body" aria-live="polite"></div>';
  }

  function mountLiveQuestions() {
    if (CFG.live_listen) { mountListen(); return; }
    var box = document.getElementById('hdlv2-liveq');
    if (!box || !document.getElementById('hdlv2-consult-notes')) return;
    box.innerHTML = liveCard();
    document.getElementById('hdlv2-liveq-ask').addEventListener('click', askLiveQuestions);
    if (liveBusyTimer) clearTimeout(liveBusyTimer); // one check at a time, even after a redraw
    liveBusy();
  }

  // The second line shows only while the recorder records or a stopped take is still being turned into text.
  // Checked each second; the check stops itself once the card is gone (no interval left running).
  function liveBusy() {
    var hint = document.getElementById('hdlv2-liveq-busy');
    if (!hint) { liveBusyTimer = null; return; }
    var busy = !!(state.consultAudio && typeof state.consultAudio.isBusy === 'function' && state.consultAudio.isBusy());
    hint.hidden = !busy;
    var lb = document.getElementById('hdlv2-listen'); // v0.49.04: one listener at a time
    if (lb) lb.disabled = busy && !(listen && listen.isOn());
    liveBusyTimer = setTimeout(liveBusy, 1000);
  }

  // The answer as text: the red flag first, then each question with its why.
  function liveList(res) {
    // v0.49.06 — with the listen switch on a set says when it landed.
    // v0.49.14 (plan 17) — and its red line is drawn in the page's red section instead (flagLine), in the same words.
    // Plan 92 Addendum 10 (rows 4, 10): the mockup's title, the same before and after a set; "Updated" under the list.
    var html = CFG.live_listen ? LIVEQ_TITLE : '';
    var flag = drawsFlags() && res.red_flag; // Story 9: with the switch on the set's red line is not drawn
    if (flag && !CFG.live_listen) {
      html += '<p class="hdlv2-liveq-flag"><strong>Red flag:</strong> ' + esc(res.red_flag) + '</p>';
    }
    // v0.49.30 (plan 17 T3) — one line a question, each a tick box labelled by it: the ticked ones stay, above the
    // first four of the new set (the prompt still writes up to five).
    if (CFG.live_listen) {
      var fresh = res.questions.map(function (q) { return q.question; }).filter(function (q) { return liveAsked.indexOf(q) === -1; });
      liveShown = liveAsked.concat(fresh.slice(0, 4));
      return html + (liveShown.length ? '<ol class="hdlv2-liveq-list">' + liveShown.map(function (q, i) {
        var on = liveAsked.indexOf(q) > -1;
        return '<li id="hdlv2-liveq-row-' + i + '"' + (on ? ' class="hdlv2-liveq-done"' : '') + '><label><input type="checkbox" id="hdlv2-liveq-tick-' + i + '"' + (on ? ' checked' : '') + '> <span class="hdlv2-liveq-q">' + esc(q) + '</span></label></li>';
      }).join('') + '</ol>' : (flag ? '' : '<p class="hdlv2-consult-hint">Nothing to add yet.</p>'))
        + '<p class="hdlv2-liveq-updated">Updated ' + new Date().toTimeString().slice(0, 5) + '</p>';
    }
    if (res.questions.length) {
      html += '<ol class="hdlv2-liveq-list">' + res.questions.map(function (q, i) {
        return '<li><span class="hdlv2-liveq-q">' + esc(q.question) + '</span>'
          + (q.why ? '<span class="hdlv2-liveq-why">Why: ' + esc(q.why) + '</span>' : '')
          + '</li>';
      }).join('') + '</ol>';
    } else if (!flag) {
      html += '<p class="hdlv2-consult-hint">Nothing to add yet.</p>';
    }
    return html;
  }

  // The red line of a set, for the page's red section: its label on its own line, the words as the model wrote them.
  function flagLine(text) {
    return text ? '<p class="hdlv2-liveq-flag"><strong class="hdlv2-liveq-flag-label">Red flag</strong>' + esc(text) + '</p>' : '';
  }

  // The red section shows only while it holds something: a set's red line, or the analysis's rows.
  function showFlags() {
    var box = document.getElementById('hdlv2-flags');
    var rows = document.getElementById('hdlv2-flags-rows');
    var line = document.getElementById('hdlv2-flags-line');
    var said = !!(line && line.innerHTML);
    if (box) {
      box.hidden = !((rows && rows.innerHTML) || said);
      // Plan 101 L2: "RED FLAG" said once: on the short sentence's box when there is one, else on the rows.
      box.classList.toggle('has-line', said);
    }
    // v0.49.30 (plan 92 Addendum 8) — the red link in the top line: how many the card holds; hidden with none.
    // Plan 101 L3b: the short sentence and the rows come from two model calls, so with both the page cannot know whether
    // they are one concern or two: no number then. Rows only: their number; the sentence only: one.
    var chip = document.getElementById('hdlv2-oc-flagchip');
    if (!chip) return;
    var n = rows ? rows.innerHTML.split('class="hdlv2-flag-row"').length - 1 : 0;
    chip.textContent = n && said ? 'Red flags' : (n || 1) + ' red flag' + (n > 1 ? 's' : '');
    chip.hidden = !(n || said);
  }

  // v0.49.30 (plan 17 T3) — asked on a click only: nothing is asked by itself while listening.
  function askLiveQuestions() {
    var btn = document.getElementById('hdlv2-liveq-ask');
    var body = document.getElementById('hdlv2-liveq-body');
    var err = document.getElementById('hdlv2-liveq-error');
    var notes = document.getElementById('hdlv2-consult-notes');
    var before = body.innerHTML;
    btn.disabled = true;
    err.textContent = '';
    body.innerHTML = HDLV2Loading.skeleton('brief');
    var key = (window.hdlv2RateLimit && window.hdlv2RateLimit.idempotencyKey)
      ? window.hdlv2RateLimit.idempotencyKey()
      : 'lq-' + state.progressId + '-' + Date.now();
    fetch(CFG.api_base + '/live-questions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': CFG.nonce, 'Idempotency-Key': key },
      body: JSON.stringify({ progress_id: state.progressId, heard: notes ? notes.value : '', asked: liveAsked })
    })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (!res || !Array.isArray(res.questions)) throw res;
        body.innerHTML = liveList(res);
        var flag = document.getElementById('hdlv2-flags-line');
        if (flag) { flag.innerHTML = flagLine(res.red_flag); showFlags(); }
        // Without "Listen" every question shown goes back as asked, so none repeats; with it, only those ticked.
        if (!CFG.live_listen) { liveShown = res.questions.map(function (q) { return q.question; }); res.questions.forEach(function (q) { liveAsked.push(q.question); }); }
        btn.disabled = false;
      })
      .catch(function () {
        body.innerHTML = before;
        btn.disabled = false;
        err.textContent = 'Could not get questions. Try again.';
      });
  }
  // ── END QUESTIONS TO ASK NOW ──

  // ── LISTEN (v0.49.04, plan 15; hdlv2_ff_live_listen with hdlv2_ff_live_questions) ──
  //   "Listen" hands the microphone to HDLV2LiveListen (its own script: pieces of speech to our server, then
  //   Deepgram). Each piece's words go at the end of the notes box, which saves itself as typing does. v0.49.30
  //   (plan 17 T3): questions only on a click of "Suggest questions"; none are asked by themselves.
  //   v0.49.14 (plan 17) — the card sits in the page, above the transcript box (oneColumn draws its place and the
  //   questions' place under the box); nothing is pinned to the window.
  //   v0.49.06 — two signs that it hears: five bars beside "Listening" that follow the microphone's real loudness
  //   (flat in silence), and the strip "Heard just now" with the newest words. The notes box still keeps every word.
  var LISTEN_LINES = {
    starting: 'Starting…',
    listening: 'Listening',
    paused: 'Paused: bring this tab to the front.',
    missed: 'A few seconds were not heard.',
    limit: 'The hourly limit is reached. Press Suggest questions when you need them.',
    resting: 'Listening is resting for today. You can still record and press Suggest questions.',
    unavailable: 'Listening is not available right now. You can still type your notes.',
    denied: 'The microphone is not allowed for this page. You can still type your notes.',
    off: ''
  };
  var listen = null;
  var listenKey = 'off';
  var listenTail = '';

  function listenCard() {
    return '<div class="hdlv2-health-actions">'
      +   '<button type="button" id="hdlv2-listen" class="hdlv2-consult-organise-btn" aria-pressed="false">Listen</button>'
      +   '<button type="button" id="hdlv2-liveq-ask" class="hdlv2-btn-secondary">Suggest questions</button>'
      // v0.49.30 (plan 92 Addendum 8) — "Analyze" sits with the transcript's buttons and opens the analysis's view.
      +   (CFG.health_analysis ? '<button type="button" id="hdlv2-oc-analyze" class="hdlv2-btn-secondary">Analyze</button>' : '')
      + '</div>'
      + '<div class="hdlv2-listen-statusrow">'
      +   '<span id="hdlv2-listen-meter" class="hdlv2-listen-meter" aria-hidden="true" hidden><span></span><span></span><span></span><span></span><span></span></span>'
      +   '<p id="hdlv2-listen-status" class="hdlv2-consult-hint" role="status"></p>'
      + '</div>'
      + '<p id="hdlv2-liveq-busy" class="hdlv2-consult-hint" hidden>Stop the recording to include what was just said.</p>'
      + '<p id="hdlv2-liveq-error" class="hdlv2-health-error" role="alert"></p>'
      + '<div id="hdlv2-listen-heard" class="hdlv2-listen-heard" hidden>'
      +   '<span class="hdlv2-listen-heard-label">Heard just now</span>'
      // A client's own words: kept off the site's page translator, which would send them to its service.
      +   '<div class="hdlv2-listen-heard-clip"><p id="hdlv2-listen-heard-text" class="notranslate" translate="no"></p></div>'
      + '</div>';
  }

  function mountListen() {
    var card = document.getElementById('hdlv2-listen-card');
    // After the final report, or once the report-preparing screen has replaced the page: no notes box, no card,
    // and the microphone must not stay open.
    if (!card || !document.getElementById('hdlv2-consult-notes')) {
      if (listen && listen.isOn()) listen.stop();
      return;
    }
    card.innerHTML = listenCard();
    document.getElementById('hdlv2-liveq-ask').addEventListener('click', askLiveQuestions);
    document.getElementById('hdlv2-listen').addEventListener('click', toggleListen);
    var an = document.getElementById('hdlv2-oc-analyze');
    if (an) an.addEventListener('click', analyzeNow);
    document.getElementById('hdlv2-liveq-body').addEventListener('change', function (e) {
      var t = e.target;
      if (t && /^hdlv2-liveq-tick-\d+$/.test(t.id)) tickQuestion(parseInt(t.id.slice(17), 10), t.checked);
    });
    listenStrip(); // a redraw keeps the heard words
    listenState(listen && listen.isOn() ? 'listening' : 'off'); // a redraw while listening keeps it on
    if (liveBusyTimer) clearTimeout(liveBusyTimer);
    liveBusy();
  }

  function toggleListen() {
    if (listen && listen.isOn()) { listen.stop(); listenSave(); return; }
    if (!window.HDLV2LiveListen) { listenState('unavailable'); return; }
    listenTail = ''; // a new session: "Heard just now" never shows the last session's words (review)
    listenStrip();
    if (!listen) {
      listen = window.HDLV2LiveListen.create({ url: CFG.listen_url, nonce: CFG.nonce, progressId: state.progressId, onText: listenHeard, onState: listenState, onLevel: listenLevel });
    }
    listen.start();
  }

  // The status line, the "Listen" button, the bars, the mic icons and the heard strip follow the engine's state.
  function listenState(key) {
    var on = !!(listen && listen.isOn());
    listenKey = key;
    var line = document.getElementById('hdlv2-listen-status');
    if (line) line.textContent = LISTEN_LINES[key] || '';
    var btn = document.getElementById('hdlv2-listen');
    if (btn) btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    var bar = document.getElementById('hdlv2-consult-audio');
    if (bar) Array.prototype.forEach.call(bar.querySelectorAll('button, input'), function (el) { el.disabled = on; });
    listenStrip();
    var card = document.getElementById('hdlv2-listen-card');
    if (card) card.classList.toggle('is-listening', on); // the strip's caret blinks only while listening
    var meter = document.getElementById('hdlv2-listen-meter');
    if (meter) meter.hidden = !on || key === 'starting';
    listenLevel(0);
    paintBox();
  }

  // The bars: one number from 0 to 1 for the stylesheet. The engine hands 0 unless it counts the tick as sound, so
  // they lie flat in silence. Square root: speech sits low on a straight scale (about 0.05 to 0.2).
  function listenLevel(level) {
    var meter = document.getElementById('hdlv2-listen-meter');
    if (!meter) return;
    var v = listenKey === 'paused' || !(level > 0) ? 0 : Math.min(1, Math.sqrt(level) * 2);
    var s = String(Math.round(v * 100) / 100);
    if (meter.style.getPropertyValue('--hdlv2-listen-level') !== s) meter.style.setProperty('--hdlv2-listen-level', s);
  }

  // Words at the end of the notes box. What the practitioner is typing, the cursor, the selection and the box's
  // scroll stay as they are; an input event saves the notes as typing does.
  function appendToNotes(text) {
    var notesEl = document.getElementById('hdlv2-consult-notes');
    if (!notesEl || !text) return;
    var typing = document.activeElement === notesEl;
    var a = notesEl.selectionStart, b = notesEl.selectionEnd, top = notesEl.scrollTop;
    notesEl.value += (notesEl.value.trim() ? '\n\n' : '') + text;
    if (typing) { notesEl.setSelectionRange(a, b); notesEl.scrollTop = top; } else { notesEl.scrollTop = notesEl.scrollHeight; }
    notesEl.dispatchEvent(new Event('input'));
  }

  function listenHeard(seq, text) {
    appendToNotes(text);
    if (!(listen && listen.isOn())) listenSave(); // the last piece lands after the stop
    // The strip keeps only the newest words (the notes box has them all): about three lines' worth, cut at a word.
    listenTail = (listenTail + ' ' + text).trim();
    if (listenTail.length > 320) listenTail = '… ' + listenTail.slice(-320).replace(/^\S*\s+/, '');
    listenStrip();
  }

  // Plan 92 Addendum 9 (WALK 99 O1): stopping "Listen" saves the transcript at once, and so does the last piece, which
  // lands after the stop; a timed save could be two minutes away. A failed save goes back to the timed saves, which are
  // otherwise unchanged (plan 86).
  var listenSaving = Promise.resolve(); // one after the other: the stop's save and the last piece's never cross
  function listenSave() {
    listenSaving = listenSaving.then(notesNow).then(function (saved) { if (!saved) scheduleNotesSave(); });
  }

  // "Heard just now": the words as text (never as HTML), hidden until there are some, and while not listening (Addendum
  // 10 row 5, the mockup): the transcript keeps every word.
  function listenStrip() {
    var strip = document.getElementById('hdlv2-listen-heard');
    var words = document.getElementById('hdlv2-listen-heard-text');
    if (!strip || !words) return;
    words.textContent = listenTail;
    strip.hidden = !listenTail || !(listen && listen.isOn());
  }

  // A tick: the question goes back as asked (it does not come again) and stays on show above the next set; unticked,
  // it may come again.
  function tickQuestion(i, on) {
    var q = liveShown[i];
    if (!q) return;
    var at = liveAsked.indexOf(q);
    if (on && at === -1) liveAsked.push(q);
    if (!on && at > -1) liveAsked.splice(at, 1);
    var row = document.getElementById('hdlv2-liveq-row-' + i);
    if (row) row.classList.toggle('hdlv2-liveq-done', !!on);
  }
  // ── END LISTEN ──

  // ── HEALTH ANALYSIS (v0.48.98, plan 13; hdlv2_ff_health_analysis) ──
  //   One press writes both texts with Matthew's two prompts: a case analysis for the practitioner
  //   (never shown to the client) and a short note for the client's report. The note prints only once
  //   approved here; typing after approval changes the status line at once, and the approved text is
  //   what prints until the new one is approved. Nothing saves while typing.
  var health = null;  // the server's block: { analysis_html, written, note, approved }

  function healthStatus(h, typed) {
    // Plan 92 Addendum 10 (row 7): the one-column page shows the state as a chip, in the mockup's words.
    if (CFG.live_listen) return h.approved && typed === h.note ? 'Approved for the report' : 'Not approved yet';
    if (!h.approved) return 'Not approved. It will not print in the report.';
    if (typed !== h.note) return 'Changed. Approve it again to print the new text.';
    return 'Approved ' + h.approved + '. It prints in the next report you generate.';
  }

  function healthPanel(h) {
    // v0.49.30 (plan 92 Addendum 8) — the one-column page: the analysis is one view of the consultation box, its
    // buttons under it; a red flag in the prompt's own shape goes to the red card (redFlags), every word, once.
    if (CFG.live_listen) {
      // A block in the prompt's own shape is not drawn in the text: switch off, it is in the card; switch on (Story 9,
      // the planner's gate), nowhere. Any other shape shows whole.
      var f = redFlags(h.analysis_html || '');
      return '<p class="hdlv2-oc-chips"><span class="hdlv2-oc-who">Only you see this</span>' + (h.written ? '<span>Written ' + esc(h.written) + '</span>' : '') + '</p>'
        + '<div id="hdlv2-health-body" class="hdlv2-health-body" role="region" aria-label="Consultation analysis">'
        +   (h.analysis_html ? '<div class="hdlv2-organised-body hdlv2-rich-text">' + (f ? f.rest : h.analysis_html) + '</div>' : '<p class="hdlv2-oc-empty">No analysis yet. It is written when you press "Analyze".</p>')
        + '</div>'
        + '<p id="hdlv2-health-error" class="hdlv2-health-error" role="alert"></p>'
        + '<div id="hdlv2-health-ask" class="hdlv2-health-actions">'
        +   (h.analysis_html ? '<button type="button" id="hdlv2-oc-to-note" class="hdlv2-btn-secondary">Note for the client</button>' : '')
        +   healthButton(h)
        + '</div>';
    }
    var text = h.analysis_html
      ? '<div class="hdlv2-organised-body hdlv2-rich-text">' + h.analysis_html + '</div>'
        + '<p class="hdlv2-consult-hint">Written ' + esc(h.written) + '</p>'
      : '';
    var note = (h.analysis_html || h.note)
      ? '<label for="hdlv2-health-note" class="hdlv2-health-label">Note for the client\'s report</label>'
        + '<div class="hdlv2-consult-notes-bar"><textarea id="hdlv2-health-note" class="hdlv2-consult-notes-input hdlv2-health-note" rows="8" maxlength="4000">' + esc(h.note) + '</textarea></div>'
        + '<p id="hdlv2-health-status" class="hdlv2-health-status" role="status">' + esc(healthStatus(h, h.note)) + '</p>'
        + '<div class="hdlv2-health-actions">'
        +   '<button type="button" id="hdlv2-health-approve" class="hdlv2-consult-organise-btn">Approve for the report</button>'
        +   (h.approved ? '<button type="button" id="hdlv2-health-withdraw" class="hdlv2-btn-secondary">Take out of the report</button>' : '')
        + '</div>'
      : '';
    return '<h4>Health analysis</h4>'
      + '<p class="hdlv2-consult-hint">For you only. The client never sees this part.</p>'
      + '<div id="hdlv2-health-body" class="hdlv2-health-body">' + text + '</div>'
      + '<p id="hdlv2-health-error" class="hdlv2-health-error" role="alert"></p>'
      + '<div id="hdlv2-health-ask" class="hdlv2-health-actions">' + healthButton(h) + '</div>'
      + note;
  }

  // The note's view (one-column page): the same field, its id and limit, read-only until "Edit the note"; it is saved
  // only by "Approve for the report" or "Take out of the report", as in the two columns. Plan 92 Addendum 10 (rows 3, 7):
  // while it cannot be typed in, the note is drawn as the client reads it, in a card sized to its words; "Edit the note"
  // swaps in the field itself.
  function notePanel(h) {
    if (!(h.analysis_html || h.note)) return '<p class="hdlv2-oc-empty">No note yet. It is written with the analysis.</p>';
    return '<p class="hdlv2-oc-chips"><span class="hdlv2-oc-who">The client reads this</span><span id="hdlv2-health-status" class="hdlv2-oc-state" role="status">' + esc(healthStatus(h, h.note)) + '</span></p>'
      + '<div id="hdlv2-oc-note-read" class="hdlv2-oc-paper hdlv2-rich-text" role="region" aria-label="Note for the client\'s report">' + noteHtml(h.note) + '</div>'
      + '<textarea id="hdlv2-health-note" class="hdlv2-consult-notes-input hdlv2-health-note hdlv2-oc-paper" rows="8" maxlength="4000" readonly hidden aria-label="Note for the client\'s report">' + esc(h.note) + '</textarea>'
      + '<div class="hdlv2-health-actions">'
      +   '<button type="button" id="hdlv2-health-approve" class="hdlv2-btn-secondary">Approve for the report</button>'
      +   '<button type="button" id="hdlv2-oc-note-edit" class="hdlv2-btn-secondary" aria-pressed="false">Edit the note</button>'
      +   (h.approved ? '<button type="button" id="hdlv2-health-withdraw" class="hdlv2-btn-secondary">Take out of the report</button>' : '')
      + '</div>';
  }

  // The note as the client reads it: paragraphs, "- " lists, **bold** and a "---" line as a divider, every word escaped
  // first (formatRichText). The typed text itself is never changed.
  function noteHtml(text) {
    return formatRichText(text).replace(/\*\*([^*<]+?)\*\*/g, '<strong>$1</strong>').replace(/<p>-{3,}<\/p>/g, '<hr>');
  }

  // Plan 17 A2.4: the analysis's own button reads "Analyze again" in the one-column page (the mockup, Addendum 10 row 6;
  // the transcript's "Analyze" is a button of its own); plan 13's words in the two columns.
  function healthWord(h) {
    if (CFG.live_listen) return 'Analyze again';
    return h.analysis_html ? 'Write again' : 'Write health analysis';
  }

  function healthButton(h) {
    return '<button type="button" id="hdlv2-health-write" class="hdlv2-btn-secondary">' + healthWord(h) + '</button>';
  }

  // Plan 17 A2.3: a red flag is recognised only in the prompt's own shape, at the top of the analysis: the heading
  // "RED FLAG" (or "RED FLAG:", "RED FLAGS"), then What, Why, When, Who, How in that order, one block or more. The
  // lines are kept exactly as written. Any other shape: null, and the analysis shows whole (nothing is cut).
  function redFlags(html) {
    var LABELS = ['What', 'Why', 'When', 'Who', 'How'];
    var plain = function (line) { return line.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim(); };
    var isHead = function (line) { return /^RED FLAGS?:?$/.test(plain(line)); };
    var label = function (line) { var m = plain(line).match(/^-?\s*(What|Why|When|Who|How):/); return m ? m[1] : null; };
    var rest = String(html || ''), lines = [], m;
    while ((m = rest.match(/^\s*<p>([\s\S]*?)<\/p>/))) {
      var ls = m[1].split(/<br\s*\/?>/);
      if (!ls.every(function (l) { return isHead(l) || label(l); })) break;
      lines = lines.concat(ls);
      rest = rest.slice(m[0].length);
    }
    if (!lines.length || !isHead(lines[0])) return null;
    var flags = [], head = '', i = 0;
    while (i < lines.length) {
      if (isHead(lines[i])) { head = lines[i]; i++; continue; }
      var five = lines.slice(i, i + 5);
      if (five.length < 5 || !five.every(function (l, k) { return label(l) === LABELS[k]; })) return null;
      flags.push({ head: head, lines: five });
      head = '';
      i += 5;
    }
    return flags.length && !head ? { flags: flags, rest: rest } : null;
  }

  // One row a red flag: what and why on the left; "Recommended actions" on the right, the When line first and set apart.
  // Plan 101 L2: a label in bold without the list dash, as the mockup draws it; the line is the server's escaped HTML,
  // so only the leading dash and the label's own tag change, every word stays; a line of another shape prints whole.
  function flagRows(flags) {
    var bold = function (line) {
      var m = line.match(/^\s*-?\s*(<(strong|b)>)?(What|Why|When|Who|How):(<\/(strong|b)>)?\s*/);
      return m && !m[1] === !m[4] ? '<b>' + m[3] + ':</b> ' + line.slice(m[0].length) : line;
    };
    return flags.map(function (f) {
      var L = f.lines.map(bold);
      return '<div class="hdlv2-flag-row">'
        + (f.head ? '<p class="hdlv2-flag-head">' + f.head + '</p>' : '')
        + '<div class="hdlv2-flag-cell"><p>' + L[0] + '</p><p>' + L[1] + '</p></div>'
        + '<div class="hdlv2-flag-cell"><h3 class="hdlv2-flag-title">Recommended actions</h3><p class="hdlv2-flag-when">' + L[2] + '</p><p>' + L[3] + '</p><p>' + L[4] + '</p></div>'
        + '</div>';
    }).join('');
  }

  function mountHealth(h) {
    health = h;
    var box = document.getElementById('hdlv2-health');
    if (!box) return;
    box.innerHTML = healthPanel(h);
    if (CFG.live_listen) {
      var np = document.getElementById('hdlv2-oc-note');
      if (np) np.innerHTML = notePanel(h);
      var f = redFlags(h.analysis_html || ''), rows = document.getElementById('hdlv2-flags-rows');
      if (rows) { rows.innerHTML = f ? flagRows(f.flags) : ''; showFlags(); }
      var toNote = document.getElementById('hdlv2-oc-to-note');
      if (toNote) toNote.addEventListener('click', function () { showView('note', true); });
    }
    document.getElementById('hdlv2-health-write').addEventListener('click', analyzeNow);
    var ta = document.getElementById('hdlv2-health-note');
    if (!ta) { paintBox(); return; }
    var read = document.getElementById('hdlv2-oc-note-read');
    ta.addEventListener('input', function () {
      var status = document.getElementById('hdlv2-health-status');
      status.textContent = healthStatus(health, ta.value);
      if (read) { status.className = 'hdlv2-oc-state'; read.innerHTML = noteHtml(ta.value); }
      paintBox();
    });
    var edit = document.getElementById('hdlv2-oc-note-edit');
    if (edit) edit.addEventListener('click', function () {
      ta.readOnly = !ta.readOnly;
      ta.hidden = ta.readOnly;
      if (read) read.hidden = !ta.readOnly;
      edit.setAttribute('aria-pressed', ta.readOnly ? 'false' : 'true');
      if (!ta.readOnly) ta.focus();
    });
    document.getElementById('hdlv2-health-approve').addEventListener('click', function () { saveHealthNote(true); });
    var out = document.getElementById('hdlv2-health-withdraw');
    if (out) out.addEventListener('click', function () { saveHealthNote(false); });
    paintBox();
  }

  // "Analyze" (the transcript's) and "Analyze again" (the analysis's): an approved note is replaced only after the
  // in-page question; the one-column page shows the analysis's view while it is written.
  function analyzeNow() {
    if (CFG.live_listen) showView('analysis');
    if (health && (health.approved || noteChanged())) askWriteAgain(); else writeHealth();
  }

  // One-column page: the note sits in a view of its own, so a change typed there and not yet approved is easy to
  // forget; analysing again would replace it, so the page asks first (the two columns as before).
  function noteChanged() {
    var ta = document.getElementById('hdlv2-health-note');
    return !!(CFG.live_listen && ta && health && ta.value !== (health.note || ''));
  }

  // Plan 17 T4: the analysis reads the transcript the server holds, so the newest words are sent first and the
  // analysis waits for them (the same save as typing's; a save already under way is followed by this one).
  function notesNow() {
    if (state.notesSaveTimer) { clearTimeout(state.notesSaveTimer); state.notesSaveTimer = null; }
    return (notesInflightSave || Promise.resolve()).then(function () {
      var ta = document.getElementById('hdlv2-consult-notes');
      return ta && notesUnsaved() ? saveNotes(ta.value) : true;
    });
  }

  // Redrawing the panel drops the keyboard's place; put it back on the control that was used.
  function focusHealth(id) {
    var el = document.getElementById(id);
    if (el) el.focus();
  }

  // Writing again would replace an approved note: ask first, in the page, in two steps.
  function askWriteAgain() {
    var ask = document.getElementById('hdlv2-health-ask');
    var again = CFG.live_listen ? 'Analyze again' : 'Write again';
    ask.innerHTML = '<span class="hdlv2-health-question">' + (health.approved ? 'This replaces the approved note.' : 'This replaces the note you changed.') + ' ' + again + '?</span>'
      + '<button type="button" id="hdlv2-health-yes" class="hdlv2-btn-secondary">' + again + '</button>'
      + '<button type="button" id="hdlv2-health-no" class="hdlv2-btn-secondary">Cancel</button>';
    // Either answer redraws the panel; what was typed in the note stays in it (keepNote).
    var note = document.getElementById('hdlv2-health-note');
    var redraw = function () { var typed = note ? note.value : null; mountHealth(health); keepNote(typed); };
    document.getElementById('hdlv2-health-yes').addEventListener('click', function () { redraw(); writeHealth(); });
    document.getElementById('hdlv2-health-no').addEventListener('click', function () {
      redraw();
      document.getElementById('hdlv2-health-write').focus();
    });
    document.getElementById('hdlv2-health-yes').focus();
  }

  // One-column page: words typed in the note and not approved go back in the field after a redraw that did not
  // replace the note: "Cancel", and an "Analyze again" that failed (plan 92 Addendum 9, WALK 99 F2). The two
  // columns as before.
  function keepNote(typed) {
    var ta = document.getElementById('hdlv2-health-note');
    if (CFG.live_listen && ta && typeof typed === 'string' && typed !== ta.value) { ta.value = typed; ta.dispatchEvent(new Event('input')); }
  }

  function writeHealth() {
    var body = document.getElementById('hdlv2-health-body');
    var btn = document.getElementById('hdlv2-health-write');
    var err = document.getElementById('hdlv2-health-error');
    var before = body.innerHTML;
    var note = document.getElementById('hdlv2-health-note'), typed = note ? note.value : null;
    // The note cannot be approved while it is being rewritten.
    var locked = ['hdlv2-health-write', 'hdlv2-health-note', 'hdlv2-health-approve', 'hdlv2-health-withdraw', 'hdlv2-oc-analyze', 'hdlv2-oc-to-note', 'hdlv2-oc-note-edit']
      .map(function (id) { return document.getElementById(id); }).filter(Boolean);
    locked.forEach(function (el) { el.disabled = true; });
    err.textContent = '';
    // One-column page: the line under the box says it on screen, so this one is for screen readers (Addendum 10 row 6).
    body.innerHTML = HDLV2Loading.skeleton('brief') + '<p id="hdlv2-health-wait" class="hdlv2-consult-hint' + (CFG.live_listen ? ' hdlv2-sr-only' : '') + '" role="status" tabindex="-1">Writing. This can take a minute.</p>';
    focusHealth('hdlv2-health-wait');
    healthWriting = true;
    healthFailed = false;
    paintBox();
    var key = (window.hdlv2RateLimit && window.hdlv2RateLimit.idempotencyKey)
      ? window.hdlv2RateLimit.idempotencyKey()
      : 'ha-' + state.progressId + '-' + Date.now();
    var send = function () {
      return fetch(CFG.api_base + '/health-analysis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': CFG.nonce, 'Idempotency-Key': key },
        body: JSON.stringify({ progress_id: state.progressId })
      })
        // No answer, or an answer that is not WordPress's JSON (a proxy's timeout page): the server may still
        // have finished, so read back what it saved. WordPress's own JSON errors keep the line below.
        .then(function (r) { return r.json().catch(function () { return { dropped: true }; }); }, function () { return { dropped: true }; });
    };
    // The one-column page sends the newest words of the transcript first (notesNow); the two columns as before.
    (CFG.live_listen ? notesNow().then(function (saved) { return saved ? send() : { notes: false }; }) : send())
      .then(function (res) {
        healthWriting = false;
        if (res && res.notes === false) throw res;
        locked.forEach(function (el) { el.disabled = false; }); // what is not redrawn below (the transcript's "Analyze") works again
        if (res && res.dropped) return readBackHealth(typed);
        if (!res || !res.analysis_html) throw res;
        mountHealth(res);
        focusHealth('hdlv2-health-write');
        if (res.note_written === false) {
          keepNote(typed); // the server kept the old note and sent it back: what was typed stays
          document.getElementById('hdlv2-health-error').textContent = 'The analysis is ready. The client\'s note could not be written. Please try again.';
        }
      })
      .catch(function (res) {
        healthWriting = false;
        healthFailed = true;
        body.innerHTML = before;
        locked.forEach(function (el) { el.disabled = false; });
        focusHealth('hdlv2-health-write');
        err.textContent = res && res.notes === false
          ? 'The transcript could not be saved, so the analysis was not written. Nothing was changed. Please try again.'
          : CFG.live_listen ? 'The analysis could not be written. Press "Analyze again".' : 'The analysis could not be written. Nothing was changed. Please try again.';
        paintBox();
      });
  }

  // The connection dropped (a proxy timeout, a lost network): the server may have finished, so show what it
  // saved rather than claim nothing changed.
  // `typed`: the note as it stood when the writing began; it stays in the field unless the server replaced the note.
  function readBackHealth(typed) {
    var had = health.note || '';
    return fetch(CFG.api_base + '/' + state.progressId, { headers: { 'X-WP-Nonce': CFG.nonce } })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        mountHealth((data && data.health_analysis) || health);
        if ((health.note || '') === had) keepNote(typed);
        focusHealth('hdlv2-health-write');
        document.getElementById('hdlv2-health-error').textContent = 'The connection dropped while it was writing. What you see is what was saved.';
      }, function () {
        mountHealth(health);
        keepNote(typed);
        focusHealth('hdlv2-health-write');
        document.getElementById('hdlv2-health-error').textContent = 'The connection dropped while it was writing. Reload the page to see what was saved.';
      });
  }

  function saveHealthNote(approve) {
    var ta = document.getElementById('hdlv2-health-note');
    var status = document.getElementById('hdlv2-health-status');
    fetch(CFG.api_base + '/health-note', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': CFG.nonce },
      body: JSON.stringify({ progress_id: state.progressId, note: ta.value, approve: approve })
    })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (!res || typeof res.note !== 'string') throw res;
        mountHealth({ analysis_html: health.analysis_html, written: health.written, note: res.note, approved: res.approved });
        focusHealth('hdlv2-health-approve');
      })
      .catch(function (res) {
        // One-column page: a dropped connection, or an answer that is not the server's, says the page's own line and
        // never the browser's words (plan 92 Addendum 9, WALK 99 F3). The two columns as before.
        status.textContent = CFG.live_listen && res instanceof Error ? 'Connection error. Please try again.'
          : (res && res.message) || 'The note could not be saved. Please try again.';
        if (CFG.live_listen) status.className = 'hdlv2-oc-state is-error'; // the chip says it in the error colours (Addendum 10)
      });
  }

  function renderReportSection(cls, title, content) {
    return '<div class="hdlv2-report-section ' + cls + '">'
      + '<h3>' + title + '</h3>'
      + '<div>' + (content || '<p style="color:#aaa;">Content pending.</p>') + '</div>'
      + '</div>';
  }

  // ── HEALTH FIELDS ──
  function renderHealthFields(data) {
    var s1 = data.stage1_data || {};
    var s3 = data.stage3_data || {};
    var changes = data.consultation.health_data_changes || [];
    var changedFields = {};
    changes.forEach(function (c) { changedFields[c.field] = c; });

    var groups = [
      { title: 'Demographics', fields: [
        { key: 'q1_age', label: 'Age', stage: 1 },
        { key: 'q1_sex', label: 'Sex', stage: 1 }
      ]},
      { title: 'Body Composition', fields: [
        { key: 'height', label: 'Height (cm)', stage: 3 },
        { key: 'weight', label: 'Weight (kg)', stage: 3 },
        { key: 'waist', label: 'Waist (cm)', stage: 3 },
        { key: 'hip', label: 'Hip (cm)', stage: 3 }
      ]},
      { title: 'Cardiovascular', fields: [
        { key: 'bpSystolic', label: 'Systolic BP', stage: 3 },
        { key: 'bpDiastolic', label: 'Diastolic BP', stage: 3 },
        { key: 'restingHeartRate', label: 'Resting HR', stage: 3 }
      ]},
      { title: 'Fitness & Movement', fields: [
        { key: 'physicalActivity', label: 'Physical Activity', stage: 3 },
        { key: 'sitToStand', label: 'Sit-to-Stand', stage: 3 },
        { key: 'breathHold', label: 'Breath Hold', stage: 3 },
        { key: 'balance', label: 'Balance', stage: 3 }
      ]},
      { title: 'Sleep & Recovery', fields: [
        { key: 'sleepDuration', label: 'Sleep Duration', stage: 3 },
        { key: 'sleepQuality', label: 'Sleep Quality', stage: 3 },
        { key: 'stressLevels', label: 'Stress', stage: 3 }
      ]},
      { title: 'Lifestyle', fields: [
        { key: 'dietQuality', label: 'Diet', stage: 3 },
        { key: 'alcoholConsumption', label: 'Alcohol', stage: 3 },
        { key: 'smokingStatus', label: 'Smoking', stage: 3 },
        { key: 'supplementIntake', label: 'Supplements', stage: 3 },
        { key: 'sunlightExposure', label: 'Sunlight', stage: 3 },
        { key: 'dailyHydration', label: 'Hydration', stage: 3 }
      ]},
      { title: 'Cognitive & Social', fields: [
        { key: 'cognitiveActivity', label: 'Cognitive', stage: 3 },
        { key: 'socialConnections', label: 'Social', stage: 3 },
        { key: 'skinElasticity', label: 'Skin Elasticity', stage: 3 }
        // v0.23.1 — overallHealthPercent removed (Matthew 2026-04-28).
      ]}
    ];

    // B6 \u2014 scored fields display the client's actual answer in words via
    // data.score_labels (server-built from HDLV2_Flight_Notes::s3_label).
    // The SAVED value stays the numeric code: every row carries data-raw
    // and the edit flow reads that, never the displayed word.
    var scoreLabels = data.score_labels || {};
    function labelFor(key, v) {
      var lmap = scoreLabels[key];
      if (!lmap || v === '' || v == null) return null;
      return lmap[String(parseInt(v, 10))] || null;
    }

    var h = '';
    groups.forEach(function (g) {
      h += '<div class="hdlv2-field-group">';
      h +=   '<' + SUB + ' class="hdlv2-field-group-title">' + esc(g.title) + '</' + SUB + '>';
      g.fields.forEach(function (f) {
        var raw     = (f.stage === 1 ? s1[f.key] : s3[f.key]);
        var changed = changedFields[f.key];
        var val     = changed ? changed.new_value : raw;
        var isEmpty = (val === '' || val == null || val === 'skip' || (typeof val === 'string' && val.trim() === ''));
        var word    = isEmpty ? null : labelFor(f.key, val);
        var display = isEmpty ? '\u2014' : (word || val);
        var valTitle = word ? ' title="Saved as ' + esc(val) + '/5"' : '';
        var cls     = changed ? ' hdlv2-consult-field-changed' : (isEmpty ? ' hdlv2-consult-field-empty' : '');
        var noteFrom = changed ? (labelFor(f.key, changed.original)  || changed.original)  : '';
        var noteTo   = changed ? (labelFor(f.key, changed.new_value) || changed.new_value) : '';
        h += '<div class="hdlv2-consult-field-row' + cls + '" data-field-key="' + f.key + '" data-raw="' + esc(isEmpty ? '' : val) + '">'
          + '<span class="hdlv2-consult-field-label">' + esc(f.label) + '</span>'
          + '<span class="hdlv2-consult-field-value"' + valTitle + '>' + esc(display) + '</span>'
          + '<button type="button" class="hdlv2-consult-edit-btn" data-field="' + f.key + '" title="Edit">\u270F\uFE0F</button>'
          + (changed ? '<small class="hdlv2-consult-change-note">' + esc(noteFrom) + ' \u2192 ' + esc(noteTo) + '</small>' : '')
          + '</div>';
      });
      h += '</div>';
    });

    // v0.38.0 \u2014 Stage 3 Section 6 "Health Background" \u2014 three optional
    // long-form text fields. Rendered as read-only paragraph blocks
    // (long-form prose doesn't fit the inline-editable scored-field row).
    // Practitioner can take their own notes during consultation or amend
    // via the addenda flow if needed; the client-typed text stays as the
    // canonical record of what the client said before the consult.
    // v0.49.30 (plan 92 Addendum 8) — the one-column page shows them once, in the brief (briefPart).
    if (!CFG.live_listen) {
      h += '<div class="hdlv2-field-group hdlv2-background-group">';
      h +=   '<h5 class="hdlv2-field-group-title">Health Background</h5>';
      h +=   '<p class="hdlv2-background-helper">Captured in the ' + rn('paid', 'Full Report') + ' form \u2014 short notes the client typed; expand during your consultation.</p>';
      h +=   backgroundRows(s3);
      h += '</div>';
    }
    return h;
  }

  function backgroundRows(s3) {
    return [
      { key: 'family_history',      label: 'Family history' },
      { key: 'medications',         label: 'Current medications' },
      { key: 'existing_conditions', label: 'Existing conditions / diagnoses' }
    ].map(function (f) {
      var v = s3[f.key];
      var hasVal = typeof v === 'string' && v.trim() !== '';
      return '<div class="hdlv2-background-row">'
        +    '<div class="hdlv2-background-label">' + esc(f.label) + '</div>'
        +    '<div class="hdlv2-background-value' + (hasVal ? '' : ' hdlv2-background-empty') + '">'
        +      (hasVal ? esc(v).replace(/\n/g, '<br>') : '\u2014 not provided')
        +    '</div>'
        +  '</div>';
    }).join('');
  }

  function bindHealthFieldEdits() {
    root.querySelectorAll('.hdlv2-consult-edit-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var field = btn.getAttribute('data-field');
        // B6.2 \u2014 one editor at a time: if another row is open (unsaved by
        // definition), re-render the panel to close it, then re-open this
        // field's editor on the fresh DOM via its rebound button.
        var wrap = document.getElementById('hdlv2-health-fields');
        if (wrap && wrap.querySelector('.hdlv2-consult-field-row.is-editing') && !btn.closest('.is-editing')) {
          wrap.innerHTML = renderHealthFields(state.data);
          bindHealthFieldEdits();
          var freshBtn = wrap.querySelector('.hdlv2-consult-edit-btn[data-field="' + field + '"]');
          if (freshBtn) freshBtn.click();
          return;
        }
        var row = btn.closest('.hdlv2-consult-field-row');
        row.classList.add('is-editing');
        // B6 \u2014 seed the editor from the raw stored code (data-raw), never the
        // displayed text: scored fields now display words, but edits and saves
        // stay in the numeric 0-5 code the server validates and stores.
        var currentVal = (row.getAttribute('data-raw') || '').trim();

        // B6.1 \u2014 scored fields edit via a dropdown of the client's actual
        // answer vocabulary, each option labelled "N \u2014 Word" (code + word).
        // The select carries the SAME .hdlv2-consult-field-input class, so
        // the save handler below reads .value (the bare code) unchanged.
        // Fields without a score_labels entry keep the free-text input.
        var lmap = (state.data && state.data.score_labels) ? state.data.score_labels[field] : null;
        var editorHtml;
        if (lmap) {
          var curCode = currentVal === '' ? '' : String(parseInt(currentVal, 10));
          var opts = '<option value=""' + (curCode === '' ? ' selected' : '') + '>\u2014 select \u2014</option>';
          for (var code = 0; code <= 5; code++) {
            var w = lmap[String(code)];
            if (!w) continue;
            opts += '<option value="' + code + '"' + (curCode === String(code) ? ' selected' : '') + '>'
              + code + ' \u2014 ' + esc(w) + '</option>';
          }
          editorHtml = '<select class="hdlv2-consult-field-input hdlv2-consult-field-editor">' + opts + '</select>';
        } else {
          editorHtml = '<input type="text" class="hdlv2-consult-field-input hdlv2-consult-field-editor" value="' + esc(currentVal) + '">';
        }

        // B6.2 — controls are styled by hdlv2-consultation.css (themed pills,
        // teal-bordered editor, responsive wrap) — no inline styles.
        row.innerHTML = '<span class="hdlv2-consult-field-label">' + esc(row.querySelector('.hdlv2-consult-field-label').textContent) + '</span>'
          + editorHtml
          + '<input type="text" class="hdlv2-consult-reason-input" placeholder="Reason (optional)">'
          + '<button type="button" class="hdlv2-consult-save-edit">Save</button>'
          + '<button type="button" class="hdlv2-consult-cancel-edit">Cancel</button>';

        row.querySelector('.hdlv2-consult-save-edit').addEventListener('click', function () {
          var newVal = row.querySelector('.hdlv2-consult-field-input').value.trim();
          var reason = row.querySelector('.hdlv2-consult-reason-input').value.trim();
          saveFieldEdit(field, newVal, reason);
        });

        row.querySelector('.hdlv2-consult-cancel-edit').addEventListener('click', function () {
          document.getElementById('hdlv2-health-fields').innerHTML = renderHealthFields(state.data);
          bindHealthFieldEdits();
        });

        row.querySelector('.hdlv2-consult-field-input').focus();
      });
    });
  }

  function saveFieldEdit(field, newValue, reason) {
    // v0.26.0 — C-008: surface non-success + network failure so silent edit
    // drops stop happening. Previously a dropped network call left the DOM
    // unchanged with no clue why.
    fetch(CFG.api_base + '/edit-field', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': CFG.nonce },
      body: JSON.stringify({ consultation_id: state.consultId, progress_id: state.progressId, field: field, new_value: newValue, reason: reason })
    })
    .then(function (r) { return r.json(); })
    .then(function (res) {
      if (res && res.success) {
        state.data.consultation.health_data_changes = res.changes;
        document.getElementById('hdlv2-health-fields').innerHTML = renderHealthFields(state.data);
        bindHealthFieldEdits();
      } else {
        setOrganiseStatus('error', (res && res.message) || 'Could not save your edit. Please try again.');
      }
    })
    .catch(function () {
      setOrganiseStatus('error', 'Connection error. Your edit was not saved.');
    });
  }

  // ── NOTES AUTO-SAVE ──
  // v0.49.23 (plan 86) — dictated words were lost: the save waited for 30 s without a change,
  // every piece a microphone writes is a change, and nothing blurs the box while it writes.
  // Now a save goes a few seconds after the last change, at most two minutes behind while
  // changes keep coming, one at a time with the newest words following, and one last save when
  // the page is hidden or left. /save-notes shares the write tier's 60 an hour with the page's
  // other writes, so timed saves stay two minutes apart: 30 or fewer an hour.
  var NOTES_QUIET_MS = 5000;
  var NOTES_GAP_MS = 120000;
  var notesSaved = null;        // the words the server holds; null until the box is bound
  var notesFirstChange = null;  // the first change the server does not hold yet
  var notesLastChange = 0;
  var notesLastSave = -Infinity;
  var notesInflight = false;
  var notesInflightSave = null; // the timed save under way, so "Analyze" can wait for it (notesNow)
  var notesPending = false;

  function notesUnsaved() {
    var ta = document.getElementById('hdlv2-consult-notes');
    return !!ta && notesSaved !== null && ta.value.trim() !== notesSaved.trim();
  }

  // The addendum box has no draft save (its button sends it and re-issues the plan): leaving warns while it holds
  // words the server does not. A send that starts the update replaces the panel (showReportPreparing); one that
  // writes the addendum but cannot start the update leaves the box holding words the server has (addendumSent).
  var addendumSent = null;
  function addendumUnsent() {
    var ta = document.getElementById('hdlv2-addendum-text');
    return !!ta && ta.value.trim() !== '' && ta.value.trim() !== addendumSent;
  }

  function setNotesStatus(kind) {
    var el = document.getElementById('hdlv2-notes-status');
    if (!el) return;
    el.className = 'hdlv2-save-status' + (kind === 'saving' ? ' saving' : kind === 'saved' ? ' saved' : kind === 'failed' ? ' error' : '');
    el.textContent = kind === 'saving' ? 'Saving...' : kind === 'saved' ? 'Saved' : 'Not saved yet';
  }

  function bindNotesAutoSave() {
    var ta = document.getElementById('hdlv2-consult-notes');
    if (!ta) return;
    notesSaved = ta.value;
    ta.addEventListener('input', function () {
      if (!notesUnsaved()) { if (!notesInflight) setNotesStatus('saved'); return; }
      var now = Date.now();
      if (notesFirstChange === null) notesFirstChange = now;
      notesLastChange = now;
      setNotesStatus('unsaved');
      scheduleNotesSave();
    });
    ta.addEventListener('blur', flushNotes);
  }

  function scheduleNotesSave() {
    if (state.notesSaveTimer) clearTimeout(state.notesSaveTimer);
    var due = Math.max(
      Math.min(notesLastChange + NOTES_QUIET_MS, notesFirstChange + NOTES_GAP_MS),
      notesLastSave + NOTES_GAP_MS
    );
    state.notesSaveTimer = setTimeout(flushNotes, Math.max(0, due - Date.now()));
  }

  function flushNotes() {
    if (state.notesSaveTimer) { clearTimeout(state.notesSaveTimer); state.notesSaveTimer = null; }
    if (!notesUnsaved()) return;
    if (notesInflight) { notesPending = true; return; }
    notesInflight = true;
    notesFirstChange = null;
    notesLastSave = Date.now();
    notesInflightSave = saveNotes(document.getElementById('hdlv2-consult-notes').value);
    notesInflightSave.then(function () {
      notesInflight = false;
      notesInflightSave = null;
      if (notesPending) { notesPending = false; flushNotes(); return; }
      if (!notesUnsaved()) return;
      // Refused or failed with no change since: try again after the gap, inside the budget.
      if (notesFirstChange === null) notesFirstChange = notesLastSave;
      scheduleNotesSave();
    });
  }

  // The last words when the page is hidden or left (saveNotes keeps the request alive). The page is hidden at every
  // switch of tab or window, so hiding saves at once only when the last save is the gap old; sooner, the timer
  // already set does it, and the budget holds however often the practitioner switches.
  window.addEventListener('pagehide', flushNotes);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden' && Date.now() - notesLastSave >= NOTES_GAP_MS) flushNotes();
  });

  function saveNotes(text) {
    // v0.27.0 — fix #11 (/ultrareview): now returns a Promise resolved to a
    // boolean (true on success, false on failure). The Generate-Final-Report
    // click handler awaits this so /organise can't fire before /save-notes
    // has written raw_notes (previously read stale/empty notes from DB).
    // Resolves false rather than rejecting so the click handler can branch
    // cleanly without a separate .catch. Existing input-debounce + blur
    // callers ignore the return value so they're unaffected.
    // v0.49.23 (plan 86): a success records the words the server holds (notesSaved); "Saved"
    // shows only when the server said so, and a refused save says "Not saved yet".
    setNotesStatus('saving');
    var body = JSON.stringify({ consultation_id: state.consultId, typed_notes: text });
    return fetch(CFG.api_base + '/save-notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': CFG.nonce },
      body: body,
      // The browser finishes the save even if the page closes meanwhile; it refuses
      // keep-alive bodies over 64 KB, so a longer one goes as a plain save.
      keepalive: new Blob([body]).size < 60000
    })
    .then(function (r) { return r.json(); })
    .then(function (res) {
      var saved = !!(res && res.success);
      if (saved) notesSaved = text;
      setNotesStatus(!saved ? 'failed' : notesUnsaved() ? 'unsaved' : 'saved');
      return saved;
    })
    .catch(function () {
      setNotesStatus('failed');
      return false;
    });
  }

  // ── RECOMMENDATIONS ──
  function renderRecommendations(recs) {
    if (!recs || !recs.length) return '<p style="color:#aaa;font-size:13px;">No recommendations yet.</p>';
    var h = '';
    recs.forEach(function (rec, i) {
      h += '<div class="hdlv2-consult-rec-card">'
        + '<span class="hdlv2-consult-rec-badge">' + esc(rec.category) + '</span>'
        + '<span class="hdlv2-consult-rec-priority ' + (rec.priority || '').toLowerCase() + '">' + esc(rec.priority) + '</span>'
        + '<p>' + esc(rec.text) + '</p>'
        + '<small>' + esc(rec.frequency || '') + '</small>'
        + '<button type="button" class="hdlv2-consult-rec-remove" data-index="' + i + '" title="Remove">\u2715</button>'
        + '</div>';
    });
    return h;
  }

  function renderRecForm() {
    return '<div class="hdlv2-consult-rec-form">'
      + '<select id="hdlv2-rec-cat"><option value="">Category...</option>' + CATEGORIES.map(function (c) { return '<option value="' + c + '">' + c + '</option>'; }).join('') + '</select>'
      + '<textarea id="hdlv2-rec-text" rows="2" placeholder="Concrete next-day action — e.g. &quot;After dinner, brush teeth — kitchen closes for the night.&quot; Include behaviour + frequency. Imperative voice. Avoid slogans (&quot;focus on&quot;, &quot;manage&quot;)."></textarea>'
      + '<div style="display:flex;gap:8px;margin:6px 0;">'
      + '<select id="hdlv2-rec-pri" style="flex:1;">' + PRIORITIES.map(function (p, i) { return '<option value="' + p + '"' + (i === 1 ? ' selected' : '') + '>' + p + ' priority</option>'; }).join('') + '</select>'
      + '<select id="hdlv2-rec-freq" style="flex:1;">' + FREQUENCIES.map(function (f) { return '<option value="' + f + '">' + f + '</option>'; }).join('') + '</select>'
      + '</div>'
      + '<button type="button" id="hdlv2-add-rec" class="hdlv2-btn-secondary" style="font-size:13px;padding:8px 20px;">Add Recommendation</button>'
      + '</div>';
  }

  // One-shot visual flash to highlight a field that needs attention.
  function flashField( el ) {
    if ( ! el ) return;
    var prev = el.style.boxShadow;
    el.style.boxShadow = '0 0 0 2px #d97706';
    el.focus();
    setTimeout( function () { el.style.boxShadow = prev; }, 1200 );
  }

  function bindRecForm() {
    var addBtn = document.getElementById('hdlv2-add-rec');
    if (!addBtn) return;
    addBtn.addEventListener('click', function () {
      var catEl  = document.getElementById('hdlv2-rec-cat');
      var textEl = document.getElementById('hdlv2-rec-text');
      var priEl  = document.getElementById('hdlv2-rec-pri');
      var freqEl = document.getElementById('hdlv2-rec-freq');
      var cat    = catEl.value;
      var text   = textEl.value.trim();
      var pri    = priEl ? priEl.value : 'Medium';
      var freq   = freqEl.value;

      // Required-field validation with focus + flash
      if (!cat)  { flashField(catEl);  return; }
      if (!text) { flashField(textEl); return; }

      fetch(CFG.api_base + '/add-recommendation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': CFG.nonce },
        body: JSON.stringify({ consultation_id: state.consultId, category: cat, text: text, priority: pri, frequency: freq })
      })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (res && res.success) {
          state.data.consultation.recommendations = res.recommendations;
          document.getElementById('hdlv2-rec-list').innerHTML = renderRecommendations(res.recommendations);
          bindRecRemoveButtons();
          // Reset form for next entry — leave Frequency on its last value
          // since practitioners typically add several Daily recs in a row.
          textEl.value = '';
          catEl.value  = '';
          if (priEl) priEl.value = 'Medium';
          catEl.focus();
        } else {
          // v0.26.0 — C-008: was a silent no-op on non-success.
          setOrganiseStatus('error', (res && res.message) || 'Could not add the recommendation. Please try again.');
        }
      })
      .catch(function () {
        setOrganiseStatus('error', 'Connection error. The recommendation was not saved.');
      });
    });

    bindRecRemoveButtons();
  }

  function bindRecRemoveButtons() {
    root.querySelectorAll('.hdlv2-consult-rec-remove').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var index = parseInt(btn.getAttribute('data-index'), 10);
        fetch(CFG.api_base + '/remove-recommendation', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': CFG.nonce },
          body: JSON.stringify({ consultation_id: state.consultId, index: index })
        })
        .then(function (r) { return r.json(); })
        .then(function (res) {
          if (res && res.success) {
            state.data.consultation.recommendations = res.recommendations;
            document.getElementById('hdlv2-rec-list').innerHTML = renderRecommendations(res.recommendations);
            bindRecRemoveButtons();
          } else {
            // v0.26.0 — C-008: was a silent no-op on non-success.
            setOrganiseStatus('error', (res && res.message) || 'Could not remove the recommendation. Please try again.');
          }
        })
        .catch(function () {
          setOrganiseStatus('error', 'Connection error. The recommendation was not removed.');
        });
      });
    });
  }

  // ── GENERATE FINAL REPORT (DEAD — disabled v0.46.0) ──
  // bindGenerateButton() is an orphaned SYNCHRONOUS /finalise caller: zero
  // call sites, and its element #hdlv2-generate-final is never rendered (the
  // live pre-Final CTA is #hdlv2-finalise-btn, handled in bindActionButton()).
  // It pre-dated the async conversion and would flash a false "success" against
  // the new job-queue contract (which returns a job_id, not a finished report)
  // if ever re-wired. Hard-disabled with an immediate return so it can never
  // execute that path; the unreachable body below is kept only to minimise the
  // diff and is slated for deletion in a follow-up cleanup.
  function bindGenerateButton() {
    return; // permanently disabled — see note above
    var btn = document.getElementById('hdlv2-generate-final');
    if (!btn) return;

    // Disabled-button label. Honest progression: one message change at 8s.
    function showBusyLabel( labelText ) {
      btn.textContent = labelText;
    }
    function restoreButton() {
      btn.disabled = false;
      btn.textContent = 'Generate ' + rn('consultation', 'Trajectory Plan');
    }

    btn.addEventListener('click', function () {
      // v0.20.10 — themed modal instead of browser-native confirm().
      var clientName = state.data.client_name || 'this client';
      var ask = (window.HDLV2UI && window.HDLV2UI.confirm)
        ? window.HDLV2UI.confirm({
            title: 'Generate the ' + rn('consultation', 'Trajectory Plan') + ' for ' + clientName + '?',
            body: 'This will replace the ' + rn('paid', 'Full Report') + '.',
            confirmLabel: 'Generate ' + rn('consultation', 'Trajectory Plan'),
            cancelLabel: 'Cancel'
          })
        : Promise.resolve(window.confirm('Generate the ' + rn('consultation', 'Trajectory Plan') + ' for ' + clientName + '? This will replace the ' + rn('paid', 'Full Report') + '.'));
      ask.then(function (confirmed) {
        if (!confirmed) return;
        btn.disabled = true;
        showBusyLabel('Generating ' + rn('consultation', 'Trajectory Plan') + '…');

        // After 8s, swap to a softer "still working" message so the practitioner
        // knows the request hasn't hung. Cleared on response.
        var almostTimer = setTimeout(function () {
          if (btn.disabled) showBusyLabel('Almost there…');
        }, 8000);

        // Save notes first
        var notes = document.getElementById('hdlv2-consult-notes');
        if (notes) saveNotes(notes.value);

        // Idempotency key: stable for this page-load's "intent to finalise".
        // A double-click within 30s replays the cached response (no duplicate
        // Claude burn). The server-side duplicate guard in
        // HDLV2_Final_Report::generate() catches the cross-page-load case.
        var idemKey = (window.hdlv2RateLimit && window.hdlv2RateLimit.idempotencyKey)
          ? window.hdlv2RateLimit.idempotencyKey()
          : 'fin-' + state.progressId + '-' + Date.now();

        fetch(CFG.api_base + '/finalise', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-WP-Nonce': CFG.nonce,
            'Idempotency-Key': idemKey
          },
          body: JSON.stringify({ progress_id: state.progressId, consultation_id: state.consultId })
        })
        .then(function (r) { return r.json(); })
        .then(function (res) {
          clearTimeout(almostTimer);
          if (res.success) {
            renderFinalReport(res);
          } else {
            restoreButton();
            window.HDLV2UI.toast(res.message || 'Generation failed. Please try again.', "error");
          }
        })
        .catch(function () {
          clearTimeout(almostTimer);
          restoreButton();
          window.HDLV2UI.toast('Connection error. Please try again.', "error");
        });
      });
    });
  }

  // v0.21.2 \u2014 Post-finalise success state. Replaces the old iframe embed
  // (which duplicated the site chrome inside a 1100px column). Now renders a
  // clean success card with a direct link to the canonical report page.
  function renderFinalReport(/* res */) {
    var token = state.data && state.data.token ? state.data.token : '';
    var reportUrl = token ? (window.location.origin + '/longevity-draft-report/?t=' + encodeURIComponent(token)) : '';
    root.innerHTML = '<div style="max-width:620px;margin:48px auto;padding:0 20px;text-align:center;font-family:Inter,-apple-system,sans-serif;">'
      + '<div style="background:#ecfdf5;border:1px solid #a7f3d0;border-radius:14px;padding:28px 24px;">'
      +   '<div style="font-family:Poppins,Inter,sans-serif;font-size:18px;font-weight:600;color:#065f46;margin:0 0 6px;">' + rn('consultation', 'Final report') + ' generated</div>'
      +   '<div style="color:#047857;font-size:13px;margin:0 0 18px;">The client and PDF have been delivered via email.</div>'
      +   (reportUrl ? '<a href="' + esc(reportUrl) + '" style="display:inline-block;background:#10b981;color:#fff;padding:10px 22px;border-radius:48px;font-size:14px;font-weight:600;text-decoration:none;font-family:Poppins,Inter,sans-serif;">View the ' + rn('consultation', 'final report') + ' \u2192</a>' : 'Refresh this page to view the final layout.')
      + '</div>'
      + '</div>';
  }

  // ──────────────────────────────────────────────────────────────────
  //  v0.46.0 — Async Final Report: "preparing" UI + job polling.
  //
  //  The heavy Claude work now runs on the server's job queue, so the
  //  /finalise + /save-and-update-plan requests return a job_id in well under
  //  a second (the PHP worker is freed at once — many practitioners can
  //  generate reports without freezing the site). Here we replace the old
  //  fake setTimeout "progress ladder" with an honest preparing state
  //  (skeleton + a message telling the practitioner WHERE the
  //  report will appear) and poll /jobs/{id}/status until it's ready.
  //
  //  Poll loop mirrors hdlv2-audio-component.js pollTranscriptionJob():
  //  recursive setTimeout (self-terminating — never double-fires, no leaked
  //  setInterval), adaptive backoff, cache-bust + cache:'no-store' (so a
  //  cached "pending" can't hang the UI), and a root.isConnected guard so a
  //  late tick can't write into a torn-down DOM.
  //
  //  v0.47.79 — the status line is animated by startReportPrepTicker (its
  //  own self-terminating setTimeout chain, stopped by node detachment on
  //  any exit path); the poll no longer writes reassurance copy.
  // ──────────────────────────────────────────────────────────────────

  function jobsStatusUrl(jobId) {
    // CFG.api_base ends in '/consultation'; the job status lives at
    // '<root>/jobs/{id}/status'. Resilient to site_url / wp-json structures.
    var rootBase = CFG.api_base.replace(/\/consultation\/?$/, '').replace(/\/$/, '');
    return rootBase + '/jobs/' + jobId + '/status';
  }

  function reportPollInterval(attempts) {
    // Report jobs run for MINUTES, so poll gently. Polling too fast would
    // drain the per-user read rate-limit (TIER_READ ~200/hr, shared with
    // dashboard + draft-report reads) and could surface a perfectly healthy
    // report as a false "timeout". A few-second cadence is plenty.
    if (attempts < 3) return 3000;
    if (attempts < 8) return 5000;
    return 8000;
  }

  // Replace the whole consultation panel with an honest "preparing" card.
  function showReportPreparing(kind) {
    var title = (kind === 'regen') ? 'Updating the ' + rn('consultation', 'Trajectory Plan') + '…' : 'Preparing the ' + rn('consultation', 'final report') + '…';
    root.innerHTML =
      '<div class="hdlv2-report-preparing" style="max-width:680px;margin:40px auto;padding:0 20px;font-family:Inter,-apple-system,BlinkMacSystemFont,sans-serif;">'
      + '<div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:14px;padding:26px 24px;text-align:center;">'
      +   '<h3 style="font-family:Poppins,Inter,sans-serif;font-size:18px;font-weight:600;color:#1e3a5f;margin:0 0 10px;">' + esc(title) + '</h3>'
      +   '<p style="color:#2c3e50;font-size:14px;line-height:1.55;margin:0 0 8px;">This usually takes a minute or two. You can stay on this page &mdash; <strong>the report will appear here automatically</strong> when it&rsquo;s ready. You don&rsquo;t need to refresh.</p>'
      +   '<p style="color:#5b6b7b;font-size:13px;line-height:1.5;margin:0;">It is also saved to the client&rsquo;s ' + rn('consultation', 'Trajectory Plan') + ', so it is safe to leave this page and come back later.</p>'
      +   '<p class="hdlv2-rp-status" id="hdlv2-rp-status" role="status" aria-live="polite" style="color:#3b82f6;font-size:13px;font-weight:600;margin:16px 0 0;">' + esc(REPORT_PREP_MESSAGES[0]) + '</p>'
      + '</div>'
      + '<div aria-hidden="true" style="margin-top:18px;opacity:0.65;">' + HDLV2Loading.skeleton('consultation') + '</div>'
      + '</div>';
    // v0.49.06 — the notes box is gone with the screen: stop listening, or the microphone stays open and pieces
    // are sent that land nowhere.
    if (CFG.live_listen) mountListen();
    startReportPrepTicker(document.getElementById('hdlv2-rp-status'));
  }

  // v0.47.79 — rotating reassurance ladder for the preparing card. Five
  // roughly-ordered lines (mirroring generate()'s real step order: notes →
  // summary → recommendations → milestones → assembly), then a steady line
  // that never loops — a long wait must not reveal the rotation as scripted.
  // Time-sequenced reassurance only: the poll knows job STATUS, never the
  // sub-stage, so no line claims a step has completed, and there is no fake
  // progress bar / percentage.
  var REPORT_PREP_MESSAGES = [
    'Reviewing the consultation notes…',
    'Preparing the health summary…',
    'Writing the recommendations…',
    'Shaping the long-term milestones…',
    'Putting the report together…',
    'Still working — this can take a minute or two.'
  ];
  var REPORT_PREP_STEP_MS = 7000;

  // Message ticker for #hdlv2-rp-status. Same idiom as pollReportJob below:
  // recursive setTimeout, self-terminating, nothing to clear. It holds the
  // NODE reference (never re-looks-up by id) — every exit path from the
  // preparing screen replaces root.innerHTML, detaching the node, so the
  // next tick stops for good; and a re-opened preparing screen's fresh
  // same-id element can never be written to by a stale ticker. Ends on its
  // own after the last (steady) line regardless. Single writer: the poll
  // does not touch the status line.
  function startReportPrepTicker(el) {
    if (!el) return;
    var idx = 0; // line 0 is in the rendered markup
    var tick = function () {
      if (!el.isConnected) return; // torn down — stop, don't reschedule
      idx++;
      el.textContent = REPORT_PREP_MESSAGES[idx];
      if (idx < REPORT_PREP_MESSAGES.length - 1) setTimeout(tick, REPORT_PREP_STEP_MS);
    };
    setTimeout(tick, REPORT_PREP_STEP_MS);
  }

  // Poll the report job until completed / failed / timeout.
  function pollReportJob(jobId, kind) {
    var MAX_POLL_MS = 8 * 60 * 1000; // 8 min — covers worst-case Claude + slack at the gentler poll cadence
    var startedAt = Date.now();
    var attempts = 0;
    var base = jobsStatusUrl(jobId);

    var tick = function () {
      // DOM torn down (navigated away / re-rendered) — stop cleanly.
      if (!root || !root.isConnected) return;
      if (Date.now() - startedAt > MAX_POLL_MS) {
        showReportTimeout(kind);
        return;
      }
      attempts++;
      // Cache-bust + no-store: LiteSpeed/Cloudflare/Brave would otherwise
      // serve a stale "pending" and the UI would hang forever.
      var url = base + (base.indexOf('?') === -1 ? '?' : '&') + '_=' + Date.now();
      fetch(url, {
        headers: CFG.nonce ? { 'X-WP-Nonce': CFG.nonce } : {},
        cache: 'no-store'
      })
        .then(function (r) { return r.json(); })
        .then(function (job) {
          if (!root || !root.isConnected) return;
          if (!job || !job.status) { setTimeout(tick, reportPollInterval(attempts)); return; }
          if (job.status === 'pending' || job.status === 'running') {
            // Reassurance copy is owned by the showReportPreparing ticker
            // (single writer) — this branch only keeps polling.
            setTimeout(tick, reportPollInterval(attempts));
            return;
          }
          if (job.status === 'completed') {
            if (kind === 'regen') {
              // Re-load the consultation so the refreshed report + the new
              // addendum in the timeline render from fresh server state.
              showLoading();
              loadConsultation();
            } else {
              renderFinalReport();
            }
            return;
          }
          // failed / cancelled
          showReportError(kind, job.error);
        })
        .catch(function () {
          // Transient network blip — keep polling until the cap.
          setTimeout(tick, reportPollInterval(attempts));
        });
    };
    tick();
  }

  function showReportError(kind, jobError) {
    var isEmptyRecs = jobError && String(jobError).indexOf('empty_recommendations') !== -1;
    var label = (kind === 'regen') ? 'update' : 'report';
    var headline = isEmptyRecs ? 'No recommendations to build from' : ('The ' + label + ' didn’t finish');
    var detail = isEmptyRecs
      ? 'There are no recommendations to build the plan from. Go back, add at least one recommendation, then update the plan again. Nothing was sent to your client.'
      : 'Nothing was sent to your client. You can try again.';
    var btnLabel = isEmptyRecs ? 'Back to consultation' : 'Try again';
    root.innerHTML =
      '<div style="max-width:620px;margin:48px auto;padding:0 20px;text-align:center;font-family:Inter,-apple-system,sans-serif;">'
      + '<div style="background:#fef2f2;border:1px solid #fecaca;border-radius:14px;padding:26px 24px;">'
      +   '<div style="font-family:Poppins,Inter,sans-serif;font-size:17px;font-weight:600;color:#991b1b;margin:0 0 6px;">' + esc(headline) + '</div>'
      +   '<div style="color:#b91c1c;font-size:13px;line-height:1.5;margin:0 0 18px;">' + esc(detail) + '</div>'
      +   '<button id="hdlv2-report-retry" type="button" style="background:#3d8da0;color:#fff;border:none;padding:10px 22px;border-radius:48px;font-size:14px;font-weight:600;cursor:pointer;font-family:Poppins,Inter,sans-serif;">' + esc(btnLabel) + '</button>'
      + '</div>'
      + '</div>';
    var btn = document.getElementById('hdlv2-report-retry');
    if (btn) btn.addEventListener('click', function () { showLoading(); loadConsultation(); });
  }

  function showReportTimeout(kind) {
    var token = state.data && state.data.token ? state.data.token : '';
    var reportUrl = token ? (window.location.origin + '/longevity-draft-report/?t=' + encodeURIComponent(token)) : '';
    root.innerHTML =
      '<div style="max-width:620px;margin:48px auto;padding:0 20px;text-align:center;font-family:Inter,-apple-system,sans-serif;">'
      + '<div style="background:#fffbeb;border:1px solid #fde68a;border-radius:14px;padding:26px 24px;">'
      +   '<div style="font-family:Poppins,Inter,sans-serif;font-size:17px;font-weight:600;color:#92400e;margin:0 0 6px;">Still preparing&hellip;</div>'
      +   '<div style="color:#b45309;font-size:13px;line-height:1.5;margin:0 0 18px;">This is taking a little longer than usual. It will appear on the client&rsquo;s ' + rn('consultation', 'Trajectory Plan') + ' when it&rsquo;s ready &mdash; please check back shortly.</div>'
      +   (reportUrl ? '<a href="' + esc(reportUrl) + '" style="display:inline-block;background:#d97706;color:#fff;padding:10px 22px;border-radius:48px;font-size:14px;font-weight:600;text-decoration:none;font-family:Poppins,Inter,sans-serif;margin:0 8px 8px 0;">View the ' + rn('consultation', 'Trajectory Plan') + ' →</a>' : '')
      +   '<button id="hdlv2-report-refresh" type="button" style="background:#fff;color:#92400e;border:1px solid #fde68a;padding:10px 22px;border-radius:48px;font-size:14px;font-weight:600;cursor:pointer;font-family:Poppins,Inter,sans-serif;">Refresh</button>'
      + '</div>'
      + '</div>';
    var btn = document.getElementById('hdlv2-report-refresh');
    if (btn) btn.addEventListener('click', function () { showLoading(); loadConsultation(); });
  }

  // ── UTILS ──
  function esc(s) { var d = document.createElement('div'); d.textContent = s == null ? '' : String(s); return d.innerHTML.replace(/"/g, '&quot;'); }

  // v0.24.7 — render AI-generated narrative text (health_summary,
  // health_history, additional_notes) as paragraphs + bullet lists. The
  // organise/pre-consult prompts emit `\n\n` between paragraphs and `- `
  // line prefixes for bullets. Old rows without those markers fall through
  // to a single <p> — backward-compatible with pre-v0.24.7 stored summaries.
  // Handles "header line + bullets" inside a single paragraph by splitting
  // header into <p> and bullets into <ul>.
  function formatRichText(raw) {
    var text = (raw == null ? '' : String(raw)).replace(/\r\n/g, '\n').trim();
    if (!text) return '';
    function renderPrefix(lines) {
      if (!lines.length) return '';
      return '<p>' + lines.map(esc).join('<br>') + '</p>';
    }
    function renderBullets(lines) {
      if (!lines.length) return '';
      return '<ul class="hdlv2-rich-list">' + lines.map(function (l) {
        return '<li>' + esc(l.replace(/^\s*[-•]\s+/, '')) + '</li>';
      }).join('') + '</ul>';
    }
    var paragraphs = text.split(/\n\s*\n+/);
    return paragraphs.map(function (para) {
      var lines = para.split('\n').filter(function (l) { return l.trim() !== ''; });
      if (!lines.length) return '';
      var html = '';
      var prefixLines = [];
      var bulletLines = [];
      lines.forEach(function (l) {
        if (/^\s*[-•]\s+/.test(l)) {
          bulletLines.push(l);
        } else if (bulletLines.length) {
          html += renderPrefix(prefixLines) + renderBullets(bulletLines);
          prefixLines = [l];
          bulletLines = [];
        } else {
          prefixLines.push(l);
        }
      });
      html += renderPrefix(prefixLines) + renderBullets(bulletLines);
      return html;
    }).join('');
  }

  // v0.24.7 — round-trip companion to formatRichText. Walks the
  // contenteditable DOM and re-emits markdown-flavoured text the AI's
  // formatter understands, so practitioner edits preserve bullet + paragraph
  // structure across save → reload. Without this, contenteditable's native
  // textContent extraction would flatten <ul><li> into a single line.
  function captureRichText(el) {
    if (!el) return '';
    var out = [];
    function walk(node) {
      if (node.nodeType === 3) { out.push(node.nodeValue || ''); return; }
      if (node.nodeType !== 1) return;
      var tag = node.tagName.toLowerCase();
      if (tag === 'br') { out.push('\n'); return; }
      if (tag === 'li') {
        out.push('- ');
        Array.prototype.forEach.call(node.childNodes, walk);
        out.push('\n');
        return;
      }
      if (tag === 'p' || tag === 'div') {
        Array.prototype.forEach.call(node.childNodes, walk);
        out.push('\n\n');
        return;
      }
      if (tag === 'ul' || tag === 'ol') {
        Array.prototype.forEach.call(node.childNodes, walk);
        out.push('\n');
        return;
      }
      Array.prototype.forEach.call(node.childNodes, walk);
    }
    Array.prototype.forEach.call(el.childNodes, walk);
    return out.join('').replace(/\n{3,}/g, '\n\n').trim();
  }

  // ── FONTS ──
  if (!document.getElementById('hdlv2-form-fonts')) {
    var link = document.createElement('link');
    link.id = 'hdlv2-form-fonts'; link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Poppins:wght@600;700&display=swap';
    document.head.appendChild(link);
  }

  // v0.28.2 — Orange "Save and Re-generate" banner removed. Its role
  // (post-Final regen of the Final Report + Flight Plan) is now fully
  // covered by the "Save & Update Plan" CTA at the bottom of the
  // Consultation Addenda section. The /consultation/save-and-regenerate
  // REST endpoint itself is left in place defensively — no UI consumer in
  // V2 anymore, but cheap to keep and removing it could break any
  // hypothetical external integration. The function bodies that lived
  // here previously (regenAttachTimer / attachRegenBar / confirmAndRegen,
  // ~80 lines) were deleted. See CONSULTATION-ADDENDA-DESIGN.md for the
  // single-CTA rationale.

  // ──────────────────────────────────────────────────────────────
  //  LIST VIEW (v0.25.2) — /consultation/ with no ?progress_id
  // ──────────────────────────────────────────────────────────────

  function loadList() {
    fetch(CFG.list_url, {
      headers: { 'X-WP-Nonce': CFG.nonce },
      credentials: 'same-origin'
    })
    .then(function (r) { return r.json(); })
    .then(function (data) {
      if (data && data.code) {
        renderListMessage(data.message || 'Could not load consultations. Please refresh the page.');
        return;
      }
      renderList(data || {});
    })
    .catch(function () {
      renderListMessage('Connection error. Please refresh the page.');
    });
  }

  // v0.47.96 — one table in the Clients-page theme: ready first, then in
  // progress, then delivered, each newest first. Pure helpers below are
  // pinned by tests/consultations-list/test-list.js.
  function renderList(data) {
    var items  = sortConsultations(data.ready, data.existing);
    var lead   = items.length ? listSentence(data.counts) : '';
    var inner  = '<h1 class="cl-h1">Consultations</h1>';

    if (!items.length) {
      inner += '<p class="cl-lead">No consultations yet. They appear here when a client finishes their assessment.</p>'
        + '<p class="cl-lead"><a class="cl-link" href="' + esc(CFG.clients_url || '/clients/') + '">Go to Clients</a></p>';
    } else {
      if (lead) inner += '<p class="cl-lead">' + esc(lead) + '</p>';
      inner += renderListTable(items, !!data.is_admin);
    }
    root.innerHTML = '<div class="cl-shell">' + inner + '</div>';
  }

  function renderListMessage(text) {
    root.innerHTML = '<div class="cl-shell"><h1 class="cl-h1">Consultations</h1><p class="cl-lead">' + esc(text) + '</p></div>';
  }

  // Ready rows newest-finished first; in-progress by last edit; delivered by
  // send date. Dates are MySQL "YYYY-MM-DD HH:MM:SS" strings, so string order
  // is time order. Array.prototype.sort is stable, so ties keep server order.
  function sortConsultations(ready, existing) {
    var items = [];
    (Array.isArray(ready) ? ready : []).forEach(function (row) {
      items.push({ row: row, kind: 'ready' });
    });
    (Array.isArray(existing) ? existing : []).forEach(function (row) {
      items.push({ row: row, kind: row.status === 'report_generated' ? 'delivered' : 'progress' });
    });
    var rank = { ready: 0, progress: 1, delivered: 2 };
    return items.sort(function (a, b) {
      if (rank[a.kind] !== rank[b.kind]) return rank[a.kind] - rank[b.kind];
      var ta = listActivityAt(a), tb = listActivityAt(b);
      return ta < tb ? 1 : (ta > tb ? -1 : 0);
    });
  }

  // The date behind "Finished / Edited / Sent" — same fields as before.
  function listActivityAt(item) {
    var row = item.row || {};
    if (item.kind === 'ready') return row.stage3_completed_at || '';
    if (item.kind === 'delivered') return row.consult_approved_at || row.consult_created_at || '';
    return row.consult_created_at || row.consult_started_at || '';
  }

  function listSentence(counts) {
    var ready  = (counts && counts.ready) || 0;
    var inProg = (counts && counts.in_progress) || 0;
    var deliv  = (counts && counts.delivered) || 0;
    if (ready > 0) {
      return ready === 1
        ? '1 client is ready for their first consultation.'
        : ready + ' clients are ready for their first consultation.';
    }
    if (inProg > 0) return 'No one is waiting. ' + inProg + ' in progress.';
    if (deliv > 0) return 'No one is waiting.';
    return '';
  }

  function listRowModel(item, isAdmin) {
    var kinds = {
      ready:     { pillClass: 'is-ready',     pillLabel: 'Ready',       verb: 'Finished', buttonLabel: 'Start consultation', buttonClass: 'cl-btn-primary' },
      progress:  { pillClass: 'is-progress',  pillLabel: 'In progress', verb: 'Edited',   buttonLabel: 'Resume',             buttonClass: 'cl-btn-secondary' },
      delivered: { pillClass: 'is-delivered', pillLabel: 'Delivered',   verb: 'Sent',     buttonLabel: 'Open report',        buttonClass: 'cl-btn-secondary' }
    };
    var k    = kinds[item.kind] || kinds.progress;
    var row  = item.row || {};
    var rel  = formatRelativeTime(listActivityAt(item));
    var hasRate = row.rate != null && row.rate !== '' && !isNaN(Number(row.rate));
    return {
      name:         row.client_name || 'Unknown client',
      practitioner: isAdmin ? (row.practitioner_name || '') : '',
      pillClass:    k.pillClass,
      pillLabel:    k.pillLabel,
      activity:     rel === '—' ? '–' : k.verb + ' ' + rel,
      rate:         hasRate ? Number(row.rate).toFixed(2) + '×' : '–',
      buttonLabel:  k.buttonLabel,
      buttonClass:  k.buttonClass,
      url:          '?progress_id=' + encodeURIComponent(row.progress_id)
    };
  }

  function renderListTable(items, isAdmin) {
    var rows = '';
    for (var i = 0; i < items.length; i++) {
      var m = listRowModel(items[i], isAdmin);
      rows += '<tr>'
        +   '<td class="cl-col-client"><span class="cl-name">' + esc(m.name) + '</span>'
        +     (m.practitioner ? '<span class="cl-prac">' + esc(m.practitioner) + '</span>' : '')
        +   '</td>'
        +   '<td class="cl-col-status"><span class="cl-status ' + m.pillClass + '">' + esc(m.pillLabel) + '</span></td>'
        +   '<td class="cl-col-activity">' + esc(m.activity) + '</td>'
        +   '<td class="cl-col-rate">' + esc(m.rate) + '</td>'
        +   '<td class="cl-col-action"><a class="cl-btn ' + m.buttonClass + '" href="' + esc(m.url) + '"'
        +     ' aria-label="' + esc(m.buttonLabel + ' for ' + m.name) + '">' + esc(m.buttonLabel) + '</a></td>'
        + '</tr>';
    }
    return '<div class="cl-table-wrap"><table class="cl-table">'
      +   '<thead><tr>'
      +     '<th scope="col">Client</th>'
      +     '<th scope="col">Status</th>'
      +     '<th scope="col">Last activity</th>'
      +     '<th scope="col">Rate of ageing</th>'
      +     '<th scope="col"><span class="cl-sr">Action</span></th>'
      +   '</tr></thead>'
      +   '<tbody>' + rows + '</tbody>'
      + '</table></div>';
  }

  // Format a MySQL DATETIME (server time, treated as UTC) into a relative
  // English label. Falls back to '—' on parse failure. British spelling on
  // the longer units ("a month ago" / "X months ago" — singular/plural only;
  // no "last week" sugar to keep the grammar branch shallow).
  function formatRelativeTime(mysqlDate) {
    if (!mysqlDate) return '—';
    // v0.27.1 — fix #15 (/ultrareview): MySQL CURRENT_TIMESTAMP follows the
    // server's time_zone setting (SYSTEM by default → OS timezone). On a
    // London/BST server, hard-appending 'Z' caused JS to interpret the
    // local timestamp as UTC → relative time off by the TZ offset (in
    // summer "5 minutes ago" rendered as "1h 5m from now"). Remove the
    // forced UTC; let JS parse as local time so client + server agree
    // when they share a TZ (the typical case).
    var iso = String(mysqlDate).replace(' ', 'T');
    var d   = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    var diffMs  = Date.now() - d.getTime();
    if (diffMs < 0) diffMs = 0; // future timestamps clamp to "just now"
    var diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1)   return 'just now';
    if (diffMin < 60)  return diffMin + ' minute' + (diffMin === 1 ? '' : 's') + ' ago';
    var diffHr  = Math.floor(diffMin / 60);
    if (diffHr < 24)   return diffHr + ' hour' + (diffHr === 1 ? '' : 's') + ' ago';
    var diffDay = Math.floor(diffHr / 24);
    if (diffDay < 7)   return diffDay + ' day' + (diffDay === 1 ? '' : 's') + ' ago';
    if (diffDay < 30) {
      var w = Math.floor(diffDay / 7);
      return w + ' week' + (w === 1 ? '' : 's') + ' ago';
    }
    if (diffDay < 365) {
      var mo = Math.floor(diffDay / 30);
      return mo + ' month' + (mo === 1 ? '' : 's') + ' ago';
    }
    var y = Math.floor(diffDay / 365);
    return y + ' year' + (y === 1 ? '' : 's') + ' ago';
  }

  // ──────────────────────────────────────────────────────────────
  //  v0.28.0 — CONSULTATION ADDENDA
  //
  //  Practitioner-appended, timestamped observations between the original
  //  consultation and the next quarterly Part. Source: Matthew transcript
  //  2026-04-30 ("never change past information, you can only add to it").
  //
  //  The section renders only post-Final (addenda are by definition
  //  observations made AFTER the original consultation has been finalised).
  //  Pre-Final, renderAddendaSection returns an empty string and the
  //  hdlv2-addenda-wrap div is invisible.
  //
  //  Flow:
  //    1. Practitioner types in textarea OR taps mic / upload (audio-only
  //       file picker) → live transcript fills the textarea.
  //    2. Practitioner sets editable timestamp + priority.
  //    3. Click "Save & Update Plan" → modal confirms (P-002 honest copy
  //       — client will receive a SECOND email + PDF) → POST /addendum
  //       (writes the row) → POST /save-and-update-plan (re-fires Claude
  //       with original consultation + every addendum) → success card with
  //       the new Final Report's "Generated DD MMM YYYY · HH:MM" timestamp.
  //
  //  Past addenda render as a stacked timeline above the entry form.
  //  Read-only after submit. Each card carries date · priority badge ·
  //  voice-source badge (when applicable) · author · note text.
  //
  //  See hdl-longevity-v2/CONSULTATION-ADDENDA-DESIGN.md.
  // ──────────────────────────────────────────────────────────────

  function renderAddendaSection(data) {
    // Pre-Final: hide the section entirely. Addenda are post-Final.
    if (!data || !data.final_report) return '';

    var addenda = Array.isArray(data.addenda) ? data.addenda.slice() : [];

    // Show newest first. Server returns chronological (oldest first), so
    // reverse for display. The AI prompt still consumes them oldest-first
    // server-side (latest is highest-priority intelligence).
    addenda.reverse();

    // v0.34.3 — Phase N recovery banner. Set by the Phase N migration when
    // a corrupted Final Report row is healed. The transient is deleted by
    // ::regenerate() on success, so the banner self-clears after the
    // practitioner refreshes the report content.
    var bannerHtml = '';
    if (data.phase_n_recovered_at) {
      var recoveredDate = formatAddendumDateTime(data.phase_n_recovered_at);
      bannerHtml = ''
        + '<div class="hdlv2-phase-n-banner" role="note">'
        +   '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
        +     '<circle cx="12" cy="12" r="10"></circle>'
        +     '<line x1="12" y1="8" x2="12" y2="13"></line>'
        +     '<line x1="12" y1="16" x2="12.01" y2="16"></line>'
        +   '</svg>'
        +   '<div class="hdlv2-phase-n-banner__body">'
        +     '<strong>' + rn('consultation', 'Trajectory Plan') + ' was recovered.</strong> '
        +     'A corrupted state was repaired on ' + esc(recoveredDate) + '. '
        +     'The displayed report content reflects an earlier version. '
        +     'Click <strong>Save &amp; Update Plan</strong> once to publish the latest content to your client.'
        +   '</div>'
        + '</div>';
    }

    // v0.33.2 — render each addendum as a collapsible <details> entry so
    // multiple addenda don't force the practitioner to scroll a wall of
    // text. Summary line shows date · priority. Default: only the newest
    // entry stays open; older entries collapse so the timeline is scannable.
    var timelineHtml = addenda.length
      ? addenda.map(function (a, i) { return renderAddendumCard(a, i === 0); }).join('')
      : '<p class="hdlv2-addenda-empty">No addenda yet. Add the first one below — anything that has changed since the ' + rn('consultation', 'Trajectory Plan') + ' was generated.</p>';

    var defaultDate = formatDateTimeLocalNow();

    return bannerHtml
      + '<div class="hdlv2-organised-head">'
      +   '<h4>Consultation Addenda</h4>'
      +   '<span class="hdlv2-addenda-count">' + addenda.length + ' ' + (addenda.length === 1 ? 'entry' : 'entries') + '</span>'
      + '</div>'
      + '<p class="hdlv2-consult-hint">Add timestamped observations after the ' + rn('consultation', 'Trajectory Plan') + ' has been generated. Past addenda are read-only — Matthew\'s rule: never change past information, only add to it.</p>'

      + '<div class="hdlv2-addenda-timeline">' + timelineHtml + '</div>'

      + '<div class="hdlv2-addendum-form" id="hdlv2-addendum-form">'
      +   '<div class="hdlv2-addendum-form-h">＋ Add an addendum</div>'

      +   '<div class="hdlv2-addendum-row">'
      +     '<div class="hdlv2-addendum-field">'
      +       '<label class="hdlv2-addendum-label">Date &amp; time</label>'
      +       '<input type="datetime-local" id="hdlv2-addendum-occurred" class="hdlv2-addendum-input" value="' + esc(defaultDate) + '">'
      +     '</div>'
      +     '<div class="hdlv2-addendum-field">'
      +       '<label class="hdlv2-addendum-label">Priority</label>'
      +       '<select id="hdlv2-addendum-priority" class="hdlv2-addendum-input">'
      +         '<option value="high">High</option>'
      +         '<option value="medium" selected>Medium</option>'
      +         '<option value="low">Low</option>'
      +       '</select>'
      +     '</div>'
      +   '</div>'

      +   '<label class="hdlv2-addendum-label" style="margin-top:4px;">Note</label>'
      +   '<div class="hdlv2-consult-notes-bar">'
      +     '<textarea id="hdlv2-addendum-text" class="hdlv2-consult-notes-input" rows="6" placeholder="What has changed since the ' + rn('consultation', 'Trajectory Plan') + '? Observations, allergies, lifestyle changes, lab results."></textarea>'
      +     '<div class="hdlv2-consult-notes-iconbar" id="hdlv2-addendum-audio"></div>'
      +   '</div>'

      +   '<div class="hdlv2-addendum-reminder" role="note">'
      +     '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>'
      +     '<span><strong>Audio files only</strong> — MP3, WAV, M4A, WebM. Photos, PDFs and other formats are not accepted; the file picker will only show audio files.</span>'
      +   '</div>'

      +   '<div class="hdlv2-addendum-actions">'
      +     '<button id="hdlv2-addendum-submit" class="hdlv2-btn hdlv2-consult-generate-btn" type="button">Save &amp; Update Plan</button>'
      +     '<p class="hdlv2-cost-hint">Updates the report with your latest notes and emails the client a fresh PDF.</p>'
      +   '</div>'

      +   '<div id="hdlv2-addendum-status" class="hdlv2-save-status" aria-live="polite"></div>'
      + '</div>';
  }

  // v0.33.2 — addendum entries are now <details> collapsibles. The
  // <summary> carries date · priority pill · voice tag (if voice-captured)
  // and a chevron that flips on open. Body holds the note text. Default:
  // newest entry open, older entries collapsed (caller passes openByDefault
  // for the first item only).
  function renderAddendumCard(a, openByDefault) {
    var when = a && a.occurred_at ? formatAddendumDateTime(a.occurred_at) : '';
    var priority = (a && a.priority) ? String(a.priority).toLowerCase() : 'medium';
    var priorityLabel = priority.charAt(0).toUpperCase() + priority.slice(1);
    var source = (a && a.source === 'voice') ? 'voice' : 'typed';
    var note = (a && a.note_text) ? String(a.note_text) : '';
    var openAttr = openByDefault ? ' open' : '';

    var html = ''
      + '<details class="hdlv2-addendum priority-' + esc(priority) + '"' + openAttr + '>'
      +   '<summary class="hdlv2-addendum-meta">'
      +     '<span class="hdlv2-addendum-chevron" aria-hidden="true">'
      +       '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>'
      +     '</span>'
      +     '<span class="hdlv2-addendum-date">' + esc(when) + '</span>'
      +     '<span class="hdlv2-addendum-tag priority-' + esc(priority) + '">' + esc(priorityLabel) + '</span>';

    if (source === 'voice') {
      html += '<span class="hdlv2-addendum-source" title="Captured via voice">'
        +     '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/></svg>'
        +     'Voice'
        +   '</span>';
    }

    html += '<span class="hdlv2-addendum-spacer"></span>';
    // Truncated preview of the note in the collapsed state — gives a hint
    // without forcing the practitioner to expand to remember which addendum
    // is which. Visible only when the <details> is closed.
    var preview = note.replace(/\s+/g, ' ').trim().substring(0, 80);
    if (note.length > 80) preview += '…';
    html += '<span class="hdlv2-addendum-preview">' + esc(preview) + '</span>';
    html += '</summary>';
    html += '<div class="hdlv2-addendum-text">' + esc(note).replace(/\n/g, '<br>') + '</div>';
    html += '</details>';
    return html;
  }

  function bindAddendumForm() {
    var wrap = document.getElementById('hdlv2-addendum-form');
    if (!wrap) return;

    // Mount the audio component into the addendum entry form. Same pattern
    // as Consultation Notes (iconsOnlyMode + useAsIsOnly + asyncUpload). Live
    // transcript streams into the textarea; uploaded files transcribe via
    // server fallback (Deepgram). On submit the textarea is the source of
    // truth — the audio is just an input method.
    var audioEl = document.getElementById('hdlv2-addendum-audio');
    if (audioEl && window.HDLAudioComponent) {
      var liveInsertPoint = null;
      // P0-2 (v0.47.73) — keep the instance so submit can gate on isBusy().
      state.addendumAudio = HDLAudioComponent.create(audioEl, {
        contextType: 'consultation_addendum',
        apiBase: CFG.api_base.replace(/\/consultation$/, '/audio'),
        nonce: CFG.nonce,
        showConsent: false,
        // v0.30.0 — preloadOnIdle removed (same reasoning as the main
        // consultation recorder above). Addenda also routes through
        // asyncUpload→Deepgram, so the local Whisper preload was 75 MB
        // of dead bandwidth per page load.
        iconsOnlyMode: true,
        useAsIsOnly: true,
        asyncUpload: true,
        idleStopMs: 30000, // v0.47.2 — long clinical pauses; silence-stop after 30s real silence
        referenceId: state.consultId,
        onLiveTranscript: function (combined) {
          var ta = document.getElementById('hdlv2-addendum-text');
          if (!ta) return;
          if (liveInsertPoint === null) {
            var base = ta.value;
            liveInsertPoint = base.length + (base && !base.endsWith('\n') ? 2 : 0);
            if (base && !base.endsWith('\n')) ta.value = base + '\n\n';
          }
          ta.value = ta.value.substring(0, liveInsertPoint) + (combined || '');
          ta.scrollTop = ta.scrollHeight;
          ta.dispatchEvent(new Event('input'));
        },
        onConfirm: function (transcript) {
          var ta = document.getElementById('hdlv2-addendum-text');
          if (!ta) return;
          if (liveInsertPoint !== null) {
            ta.value = ta.value.substring(0, liveInsertPoint) + (transcript || '');
            liveInsertPoint = null;
          } else {
            var sep = ta.value.trim() ? '\n\n' : '';
            ta.value += sep + transcript;
          }
          ta.scrollTop = ta.scrollHeight;
          ta.dispatchEvent(new Event('input'));
          // Mark this addendum as voice-sourced when submitted.
          ta.setAttribute('data-source', 'voice');
        }
      });
    }

    var submitBtn = document.getElementById('hdlv2-addendum-submit');
    if (!submitBtn) return;
    submitBtn.addEventListener('click', onAddendumSubmit);

    // v0.34.3 — Pre-flight rec check. The server-side regenerate() now
    // hard-blocks regens that would produce a Final Report with zero
    // recommendations (post-v0.33.5 hard guard, lifted to pre-flight in
    // v0.34.3). This client-side check catches the avoidable empty-state
    // cases instantly so the practitioner sees a disabled button with a
    // hint tooltip rather than a 5-10s round-trip + a wasted Claude
    // re-organise call. Counts mirror the server's over-count (no dedup):
    // organised + legacy + addenda + currently-typed addendum text.
    var preflightTa = document.getElementById('hdlv2-addendum-text');
    function evaluatePreflightAndUpdateButton() {
      var hasRecs = computeAvailableRecCount() > 0;
      var hasText = preflightTa && preflightTa.value && preflightTa.value.trim().length > 0;
      if (!hasRecs && !hasText) {
        submitBtn.disabled = true;
        submitBtn.setAttribute('title', 'Add a recommendation in the Recommendations section above, or type an addendum action below, before re-issuing the plan.');
      } else if (!submitBtn.classList.contains('hdlv2-submitting')) {
        // Don't re-enable while a regen is in flight (the click handler
        // applies disabled + the hdlv2-submitting class).
        submitBtn.disabled = false;
        submitBtn.removeAttribute('title');
      }
    }
    evaluatePreflightAndUpdateButton();
    if (preflightTa) {
      preflightTa.addEventListener('input', evaluatePreflightAndUpdateButton);
    }
  }

  // v0.34.3 — Count addressable rec sources for the pre-flight check.
  // Mirrors the server-side over-count in regenerate()'s pre-flight gate
  // (organised recs + legacy recs + addenda). Over-count is intentional —
  // if the over-count is 0, the deduped count is also 0; if over-count
  // ≥1, the regen is guaranteed to find at least one rec to ship.
  function computeAvailableRecCount() {
    if (!state.data) return 0;
    var c = state.data.consultation || {};
    var count = 0;
    if (c.ai_organised_notes && Array.isArray(c.ai_organised_notes.recommendations)) {
      c.ai_organised_notes.recommendations.forEach(function (r) {
        if (r && typeof r.text === 'string' && r.text.trim() !== '') count++;
      });
    }
    if (Array.isArray(c.recommendations)) {
      c.recommendations.forEach(function (r) {
        if (r && typeof r.text === 'string' && r.text.trim() !== '') count++;
      });
    }
    if (Array.isArray(state.data.addenda)) {
      state.data.addenda.forEach(function (a) {
        if (a && typeof a.note_text === 'string' && a.note_text.trim() !== '') count++;
      });
    }
    return count;
  }

  function onAddendumSubmit() {
    var ta = document.getElementById('hdlv2-addendum-text');
    var occurredEl = document.getElementById('hdlv2-addendum-occurred');
    var prioEl = document.getElementById('hdlv2-addendum-priority');
    var submitBtn = document.getElementById('hdlv2-addendum-submit');
    if (!ta || !submitBtn) return;

    // P0-2 (v0.47.73) — don't save/re-issue while a recording is still
    // uploading/transcribing: the plan would regenerate without the
    // in-flight take. The transcript lands in the box within seconds.
    if (state.addendumAudio && typeof state.addendumAudio.isBusy === 'function' && state.addendumAudio.isBusy()) {
      setAddendumStatus('error', 'Hang on — your recording is still transcribing. It will appear in the box in a few seconds; then save.');
      return;
    }

    // v0.28.2 — empty addendum is now valid: it means "regenerate the Final
    // Report using my auto-saved AI summary edits, no new addendum to add".
    // Skip the addendum-write step in submitAddendumAndUpdatePlan for that
    // path. The confirm-modal copy adapts.
    var noteText = (ta.value || '').trim();
    var hasAddendum = noteText !== '';

    var occurredAt = occurredEl && occurredEl.value
      ? new Date(occurredEl.value).toISOString().replace('T', ' ').replace(/\..+$/, '')
      : '';
    var priority = prioEl ? prioEl.value : 'medium';
    var source = ta.getAttribute('data-source') === 'voice' ? 'voice' : 'typed';

    var doConfirm = (window.HDLV2UI && typeof window.HDLV2UI.confirm === 'function')
      ? window.HDLV2UI.confirm
      : function (opts) { return Promise.resolve(window.confirm(opts.body || opts.title)); };

    var modalOpts = hasAddendum
      ? {
          title: 'Save addendum and re-issue the plan?',
          body: 'This will:\n• Save your addendum (timestamped, never deleted)\n• Re-run the AI with the original consultation + every addendum\n• Generate a new ' + rn('consultation', 'Trajectory Plan') + ' and Flight Plan\n• Send a fresh email + PDF to your client (they will receive a second email)',
          confirmLabel: 'Yes, save and update',
          cancelLabel: 'Cancel'
        }
      : {
          title: 'Re-issue the plan now?',
          body: 'No new addendum to save — your AI summary edits above are already auto-saved. Continuing will:\n• Re-run the AI with the existing consultation + addenda\n• Generate a new ' + rn('consultation', 'Trajectory Plan') + ' and Flight Plan\n• Send a fresh email + PDF to your client (they will receive a second email)',
          confirmLabel: 'Yes, re-issue plan',
          cancelLabel: 'Cancel'
        };

    doConfirm(modalOpts).then(function (ok) {
      if (ok) submitAddendumAndUpdatePlan(noteText, occurredAt, priority, source, hasAddendum);
    });
  }

  function submitAddendumAndUpdatePlan(noteText, occurredAt, priority, source, hasAddendum) {
    var submitBtn = document.getElementById('hdlv2-addendum-submit');
    if (!submitBtn) return;

    function restoreButton() {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Save & Update Plan';
    }

    // v0.46.0 — regeneration now runs ASYNC on the job queue (see
    // showReportPreparing / pollReportJob). The old fake setTimeout ladder +
    // the v0.34.3 client-side re-verify step are gone: the poll's 'completed'
    // branch reloads the consultation from fresh server state, which both
    // confirms the new Final row and refreshes the addenda timeline. The
    // server-side guards (DB-return checks → WP_Error) still hold, surfacing
    // as a failed job that the poll turns into a "Try again" card.
    var firstMsg = hasAddendum ? 'Saving your addendum…' : 'Reading your edits…';
    // Set true once we've shown a SPECIFIC error, so the trailing .catch
    // doesn't clobber it with the generic 'Connection error' message.
    var handled = false;
    submitBtn.disabled = true;
    submitBtn.textContent = firstMsg;
    setAddendumStatus('loading', firstMsg);

    // Step 1 — POST /consultation/addendum (only when there is new text).
    // When the practitioner only edited the AI summary above (no new addendum),
    // skip the write and go straight to regen; the auto-saved summary edits in
    // ai_organised_notes are picked up by generate() automatically.
    var step1 = hasAddendum
      ? fetch(CFG.api_base + '/addendum', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': CFG.nonce },
          body: JSON.stringify({
            consultation_id: state.consultId,
            note_text: noteText,
            occurred_at: occurredAt,
            priority: priority,
            source: source
          })
        }).then(function (r) { return r.json(); })
      : Promise.resolve({ success: true, addendum: null });

    step1
      .then(function (res) {
        if (!res || !res.success) {
          restoreButton();
          setAddendumStatus('error', (res && res.message) || 'Failed to save the addendum.');
          handled = true;
          throw new Error('addendum failed');
        }
        if (hasAddendum) addendumSent = noteText; // the server holds these words now: the leave guard stays quiet
        // Step 2 — kick off the regeneration (returns a job_id immediately).
        return fetch(CFG.api_base + '/save-and-update-plan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': CFG.nonce },
          body: JSON.stringify({ progress_id: state.progressId, consultation_id: state.consultId })
        });
      })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (!res || !res.success || !res.job_id) {
          restoreButton();
          setAddendumStatus('error', (res && res.message) || 'Could not start the update. Please try again.');
          handled = true;
          return;
        }
        // Hand-off OK — show the preparing UI and poll. On completion the
        // poll reloads the consultation (refreshed report + the new addendum
        // in the timeline). An empty-recommendations failure surfaces in the
        // poll's error card with guidance to add a recommendation first.
        showReportPreparing('regen');
        pollReportJob(res.job_id, 'regen');
      })
      .catch(function () {
        // A specific error (addendum save / could-not-start) was already shown
        // — don't overwrite it with the generic connection message.
        if (handled) return;
        restoreButton();
        setAddendumStatus('error', 'Connection error. Please try again.');
      });
  }

  // v0.33.6 — Recovery panel revealed only when L1 guard fires.
  // Shows the manual + Add and Re-organise buttons + a friendly explainer.
  // Hidden by default; the auto-re-organise path covers the happy case.
  function renderEmptyRecsRecovery() {
    var existing = document.getElementById('hdlv2-empty-recs-recovery');
    if (existing) return; // Don't double-render

    var statusEl = document.getElementById('hdlv2-addendum-status');
    if (!statusEl) return;

    var card = document.createElement('div');
    card.id = 'hdlv2-empty-recs-recovery';
    card.className = 'hdlv2-empty-recs-recovery';
    card.innerHTML = ''
      + '<div class="hdlv2-empty-recs-recovery__head">'
      +   '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>'
      +   '<strong>Couldn\'t extract any recommendations from your notes.</strong>'
      + '</div>'
      + '<p class="hdlv2-empty-recs-recovery__body">Add at least one action manually, or rephrase your notes and let Claude try again.</p>'
      + '<div class="hdlv2-empty-recs-recovery__actions">'
      +   '<button type="button" id="hdlv2-recovery-add-btn" class="hdlv2-btn hdlv2-consult-generate-btn">+ Add a recommendation</button>'
      +   '<button type="button" id="hdlv2-recovery-reorganise-btn" class="hdlv2-btn-secondary">↻ Re-organise the consultation</button>'
      + '</div>';
    statusEl.parentNode.insertBefore(card, statusEl.nextSibling);

    // Wire the recovery buttons. Reuses the existing handlers — the manual
    // form pops over the review panel, the reset endpoint nukes
    // ai_organised_notes and drops to edit stage.
    var addBtn = document.getElementById('hdlv2-recovery-add-btn');
    if (addBtn) {
      addBtn.addEventListener('click', function () {
        // Scroll the review panel into view + open the inline rec form there
        var reviewWrap = document.getElementById('hdlv2-action-wrap');
        if (reviewWrap) {
          reviewWrap.scrollIntoView({ behavior: 'smooth', block: 'center' });
          // Synthesise a +Add button click. If the panel is in review stage
          // but we removed the +Add button, render it on demand here so
          // bindAddRecButton can wire up.
          var formWrap = document.getElementById('hdlv2-add-rec-form-wrap');
          if (formWrap) {
            formWrap.innerHTML = renderInlineRecForm();
            formWrap.hidden = false;
            var textEl = document.getElementById('hdlv2-add-rec-text');
            if (textEl) textEl.focus();
            bindInlineRecForm();
          }
        }
      });
    }
    var reorgBtn = document.getElementById('hdlv2-recovery-reorganise-btn');
    if (reorgBtn) {
      reorgBtn.addEventListener('click', function () {
        if (!confirm(
          'This will discard the current organised summary and let you re-paste the consultation notes. Your inline edits will be lost. Continue?'
        )) return;
        if (autoSaveTimer) { clearTimeout(autoSaveTimer); autoSaveTimer = null; }
        setSaveStatus('');
        reorgBtn.disabled = true;
        reorgBtn.textContent = 'Resetting…';
        fetch(CFG.api_base + '/reset-organised', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': CFG.nonce },
          body: JSON.stringify({ consultation_id: state.consultId })
        })
        .then(function (r) { return r.json(); })
        .then(function (res) {
          reorgBtn.disabled = false;
          reorgBtn.textContent = '↻ Re-organise the consultation';
          if (res && res.success) {
            state.data.consultation.ai_organised_notes = null;
            state.data.consultation.practitioner_approved = 0;
            state.actionStage = 'edit';
            document.getElementById('hdlv2-action-wrap').innerHTML = renderActionStage(state.data.consultation);
            bindActionButton();
            var ta = document.getElementById('hdlv2-consult-notes');
            if (ta) { ta.focus(); ta.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
            // Clear the recovery card now that the practitioner is back in edit stage
            var card = document.getElementById('hdlv2-empty-recs-recovery');
            if (card && card.parentNode) card.parentNode.removeChild(card);
          } else {
            window.HDLV2UI.toast((res && res.message) || 'Could not reset. Please try again.', "error");
          }
        })
        .catch(function () {
          reorgBtn.disabled = false;
          reorgBtn.textContent = '↻ Re-organise the consultation';
          window.HDLV2UI.toast('Connection error — reset not applied.', "error");
        });
      });
    }
  }

  function renderUpdatePlanSuccess(res) {
    var wrap = document.getElementById('hdlv2-addenda-wrap');
    if (!wrap) return;
    var token = state.data && state.data.token ? state.data.token : '';
    // v0.34.3 — append ?from=consultation&progress_id=N so the report page
    // can render a "← Back to consultation" affordance when the practitioner
    // arrives via this link, and so server-side analytics can attribute the
    // viewer-came-from-consultation flow without any UI change for clients.
    var reportUrl = '';
    if (token) {
      var base = window.location.origin + '/longevity-draft-report/?t=' + encodeURIComponent(token);
      if (state.progressId) {
        base += '&from=consultation&progress_id=' + encodeURIComponent(state.progressId);
      }
      reportUrl = base;
    }
    var generatedAt = res && res.generated_at ? formatAddendumDateTime(res.generated_at) : formatAddendumDateTime(new Date().toISOString());
    wrap.innerHTML = ''
      + '<div class="hdlv2-update-success">'
      +   '<div class="hdlv2-update-success-icon">✓</div>'
      +   '<h4>' + rn('consultation', 'Trajectory Plan') + ' regenerated</h4>'
      +   '<p class="hdlv2-update-success-meta">Generated <strong>' + esc(generatedAt) + '</strong> · client + practitioner emails on the way.</p>'
      // v0.34.3 — explicit hint that the report opens in a new tab so the
      // consultation page stays open with all in-progress state preserved
      // (audio component, brief autosave, etc.).
      +   '<p class="hdlv2-update-success-hint">Opens in a new tab — this consultation stays open so you can keep adding addenda below.</p>'
      +   (reportUrl ? '<a class="hdlv2-update-success-link" href="' + esc(reportUrl) + '" target="_blank" rel="noopener">View the new ' + rn('consultation', 'Trajectory Plan') + ' →</a>' : '')
      // v0.34.3 — renamed from "Refresh to add another addendum" (sounded
      // like a cache-bust). Implementation stays as window.location.reload
      // — soft re-render would touch DOM, audio component lifecycle, and
      // autosave timers (each a regression vector). Reload re-runs the
      // deterministic init() path; ~1s after a 30s regen wait is invisible.
      +   '<button type="button" class="hdlv2-btn-secondary" id="hdlv2-update-success-reload">Add another addendum</button>'
      + '</div>';

    var reloadBtn = document.getElementById('hdlv2-update-success-reload');
    if (reloadBtn) {
      reloadBtn.addEventListener('click', function () { window.location.reload(); });
    }
  }

  function setAddendumStatus(kind, msg) {
    var el = document.getElementById('hdlv2-addendum-status');
    if (!el) return;
    el.className = 'hdlv2-save-status ' + (kind === 'error' ? 'error' : kind === 'loading' ? 'saving' : kind === 'ok' ? 'saved' : '');
    el.textContent = msg || '';
  }

  // Format a server timestamp (MySQL DATETIME) for the addendum card.
  // Mirrors the v0.27.1 fix #15 approach in formatRelativeTime — strip 'Z',
  // let JS parse as local time so the client/server agree when in same TZ.
  function formatAddendumDateTime(mysqlOrIso) {
    if (!mysqlOrIso) return '';
    var iso = String(mysqlOrIso).replace(' ', 'T');
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
    return d.getDate() + ' ' + months[d.getMonth()] + ' ' + d.getFullYear()
      + ' · ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  // Build a value string for <input type="datetime-local"> from "now",
  // formatted as YYYY-MM-DDTHH:MM (the format the input expects).
  function formatDateTimeLocalNow() {
    var d = new Date();
    var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
      + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  // ── START ──
  root.addEventListener('click', removeRec);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
