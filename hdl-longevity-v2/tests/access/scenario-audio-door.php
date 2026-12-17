<?php
/**
 * Plan 14 fix rows A1 and C13: check-in sound by link asks the check-in door, with the REAL
 * HDLV2_Audio_Service. Access switch on: a client the door locks gets 403 `locked` on
 * /audio/transcribe-async for `weekly_checkin`, before anything is stored, queued or paid. Other
 * contexts and the practitioner's own calls are not asked. Six-week switch on: sound for a week whose
 * check-in is confirmed answers 409 `checkin_sent` (after the door). Both absent: today.
 * Plan 108: /audio/extract by a client's link (the check-in's summary step) is handed the link and asks the
 * same door first: only `weekly_checkin`, only a live link, the check-in door, a length limit, then the AI
 * step. Nothing is stored or paid before all four pass. (Before plan 108 every client by link got 403 there.)
 *
 * Run: php tests/access/scenario-audio-door.php   Exit: 0 all pass, 1 any fail
 */
require __DIR__ . '/stubs.php';
function sanitize_textarea_field( $x ) { return trim( (string) $x ); }
class AudioRequest extends FakeRequest {
    public function get_file_params() { return array(); } // no file: a request the door lets through stops at "no audio"
}
// The browser-key class is not loaded here: a stand-in that maps one made-up key to Finn's own link.
class HDL_Stage1_Ticket {
    public static function form_token( $k ) { return str_repeat( 'a', 64 ) === $k ? str_repeat( 'c', 64 ) : $k; }
}
// A canned AI reply and a key under a split name, so no real call and no key-shaped line.
function wp_remote_retrieve_response_code( $r ) { return $r['code'] ?? ''; }
function wp_remote_retrieve_body( $r ) { return $r['body'] ?? ''; }
$GLOBALS['remote_reply'] = array( 'code' => 200, 'body' => json_encode( array( 'content' => array( array( 'text' => '{"wins":[]}' ) ) ) ) );
$kn = 'HDLV2_ANTHROPIC_' . 'API_KEY'; define( $kn, 'unit' );
// The fake table, plus what it does not know: expired links, and the table of stored extractions.
class AD_Wpdb extends AC_Wpdb {
    public function get_row( $q, $o = null ) { $r = parent::get_row( $q, $o ); return ( $r && ! empty( $r->expired ) && false !== strpos( $q, 'token_expires_at' ) ) ? null : $r; }
    public function get_var( $q ) { return false !== strpos( $q, 'information_schema' ) ? 1 : parent::get_var( $q ); }
}
function ad_world() {
    $w = ac_world(); $n = new AD_Wpdb(); $n->t = $w->t;
    $n->t['form_progress'][] = array( 'id' => 16, 'client_user_id' => 15, 'practitioner_user_id' => 3, 'token' => str_repeat( 'e', 64 ), 'deleted_at' => '2026-11-01 00:00:00', 'stage3_completed_at' => '2026-11-20 10:00:00' );
    $n->t['form_progress'][] = array( 'id' => 18, 'client_user_id' => 17, 'practitioner_user_id' => 3, 'token' => str_repeat( 'f', 64 ), 'deleted_at' => null, 'expired' => true, 'stage3_completed_at' => '2026-11-20 10:00:00' );
    $GLOBALS['wpdb'] = $n;
    return $n;
}
ac_load( array( 'security/class-hdlv2-access.php', 'sprint-3/class-hdlv2-audio-service.php', 'sprint-5/class-hdlv2-flight-cycle.php' ) );
$au   = HDLV2_Audio_Service::get_instance();
$tok  = array( 'ivy' => str_repeat( 'b', 64 ), 'finn' => str_repeat( 'c', 64 ), 'rosa' => str_repeat( 'd', 64 ) );
$week = date( 'Y-m-d', strtotime( 'monday this week' ) ); // the check-in's own week rule

$send = function ( $who, $ctx = 'weekly_checkin' ) use ( $au, $tok ) {
    return $au->rest_transcribe_async( new AudioRequest( array( 'token' => $who ? $tok[ $who ] : null, 'context_type' => $ctx ) ) );
};
$extract = function ( $who, $ctx = 'weekly_checkin' ) use ( $au, $tok ) {
    return $au->rest_extract( new AudioRequest( array( 'token' => $who ? $tok[ $who ] : null, 'context_type' => $ctx, 'text' => 'A good week.' ) ) );
};
function ad_code( $r ) { return $r instanceof WP_Error ? $r->get_error_code() : 'ok'; }
function ad_passed( $r ) { return ! in_array( ad_code( $r ), array( 'locked', 'checkin_sent', 'forbidden' ), true ); }
function ad_paid() { return in_array( 'remote_post', $GLOBALS['calls'], true ); }

// ── Access switch on ──
$w = ac_world(); ac_switch( '1' );
$r = $send( 'ivy' );
check( 'D.1 Ivy (locked) by link: check-in sound → 403 locked', ac_locked( $r ) );
check( 'D.2 Ivy: nothing stored, queued or paid', ! $w->writes && ! $GLOBALS['calls'] );
check( 'D.4 Finn (final report): check-in sound goes through the door (stops at "no audio" here)', 'no_audio' === ad_code( $send( 'finn' ) ) );
check( 'D.6 Rosa (a plan running): check-in sound goes through', 'no_audio' === ad_code( $send( 'rosa' ) ) );
$w->queries = array();
check( 'D.7 Ivy, why_collection: not asked (stops at "no audio" as today)', 'no_audio' === ad_code( $send( 'ivy', 'why_collection' ) ) );
check( 'D.9 other contexts read no report or plan', ! preg_grep( '/hdlv2_(reports|flight_plans)/', $w->queries ) );
$GLOBALS['current_user'] = 3;
check( 'D.10 the practitioner signed in, check-in sound without a link: not asked', 'no_audio' === ad_code( $send( null ) ) );
$GLOBALS['current_user'] = 0;
check( 'D.11 a bad link still fails as today (no door answer)', 'locked' !== ad_code( $au->rest_transcribe_async( new AudioRequest( array( 'token' => 'nope', 'context_type' => 'weekly_checkin' ) ) ) ) );

// ── C13: a confirmed week takes no more sound (six-week switch on) ──
$GLOBALS['options']['hdlv2_ff_flight_cycle'] = 1;
$w = ac_world(); ac_switch( '1' );
$w->t['checkins'][] = array( 'id' => 40, 'client_id' => 11, 'week_start' => $week, 'status' => 'confirmed', 'deleted_at' => null );
$r = $send( 'finn' );
check( 'C13.1 Finn, week confirmed: check-in sound → 409 checkin_sent', 'checkin_sent' === ad_code( $r ) && 409 === ( $r->get_error_data()['status'] ?? 0 ) );
check( 'C13.2 Finn, week confirmed: refused before anything is stored or queued', ! $w->writes && ! $GLOBALS['calls'] );
check( 'C13.3 the door answers first: Ivy (locked) gets 403, not 409', ac_locked( $send( 'ivy' ) ) );
$w->t['checkins'][0]['status'] = 'draft';
check( 'C13.4 a draft week still takes sound', 'no_audio' === ad_code( $send( 'finn' ) ) );
$w->t['checkins'][0]['status'] = 'confirmed'; ac_switch( null );
check( 'C13.5 access switch absent, six-week on: the confirmed week is still refused', 'checkin_sent' === ad_code( $send( 'finn' ) ) );
check( 'C13.6 why_collection is never refused for a confirmed check-in', 'no_audio' === ad_code( $send( 'finn', 'why_collection' ) ) );
unset( $GLOBALS['options']['hdlv2_ff_flight_cycle'] );
check( 'C13.7 six-week switch absent: sound for the confirmed week goes on as today', 'no_audio' === ad_code( $send( 'finn' ) ) );

// ── Both switches absent: today ──
$w = ac_world(); ac_switch( null );
check( 'D.12 switch absent, Ivy: check-in sound goes on as today', 'no_audio' === ad_code( $send( 'ivy' ) ) );
check( 'D.14 switch absent: nothing extra read (no report, plan or check-in query)', ! preg_grep( '/hdlv2_(reports|flight_plans|checkins)/', $w->queries ) );

// ── /audio/extract by link (plan 108): the check-in's summary step ──
$ext = function ( $tokv, $ctx = 'weekly_checkin', $text = 'A good week.', $more = array() ) use ( $au ) {
    return $au->rest_extract( new AudioRequest( array_merge( array( 'token' => $tokv, 'context_type' => $ctx, 'text' => $text ), $more ) ) );
};
function ad_reached( $r ) { return ! ( $r instanceof WP_Error ); }
function ad_stored( $w ) { foreach ( $w->writes as $x ) if ( is_array( $x ) && 'insert' === $x[0] ) return $x[2]; return null; }

// E.1 both switches absent: each client by link goes on to the AI step
$w = ad_world(); ac_switch( null ); $GLOBALS['calls'] = array();
$ok = true; foreach ( array( 'ivy', 'finn', 'rosa' ) as $who ) $ok = $ok && ad_reached( $ext( $tok[ $who ] ) );
check( 'E.1 switches absent: every client by link, weekly_checkin, gets the summary', $ok );

// E.2 access switch on: the locked client is refused before anything is paid or stored
$w = ad_world(); ac_switch( '1' ); $GLOBALS['calls'] = array();
$r = $ext( $tok['ivy'] );
check( 'E.2 access switch on: Ivy (locked) → 403 locked', ac_locked( $r ) );
check( 'E.2 Ivy: no AI call, nothing written', ! ad_paid() && ! $w->writes );
check( 'E.2 the open clients (final report, plan running) go on', ad_reached( $ext( $tok['finn'] ) ) && ad_reached( $ext( $tok['rosa'] ) ) );

// E.3 six-week switch on: a confirmed week is refused; a draft week goes on
$GLOBALS['options']['hdlv2_ff_flight_cycle'] = 1; $w = ad_world(); ac_switch( null ); $GLOBALS['calls'] = array();
$w->t['checkins'][] = array( 'id' => 40, 'client_id' => 11, 'week_start' => $week, 'status' => 'confirmed', 'deleted_at' => null );
$r = $ext( $tok['finn'] );
check( 'E.3 week confirmed → 409 checkin_sent', 'checkin_sent' === ad_code( $r ) && 409 === ( $r->get_error_data()['status'] ?? 0 ) );
check( 'E.3 no AI call, nothing written', ! ad_paid() && ! $w->writes );
$w->t['checkins'][0]['status'] = 'draft';
check( 'E.3 a draft week goes on', ad_reached( $ext( $tok['finn'] ) ) );
unset( $GLOBALS['options']['hdlv2_ff_flight_cycle'] );

// E.4 by link only the check-in
$w = ad_world(); ac_switch( null ); $GLOBALS['calls'] = array(); $ok = true;
foreach ( array( 'why_collection', 'consultation_notes' ) as $c ) $ok = $ok && 'forbidden' === ad_code( $ext( $tok['finn'], $c ) );
check( 'E.4 by link, why_collection and consultation_notes → 403 forbidden', $ok );
check( 'E.4 no AI call, nothing written', ! ad_paid() && ! $w->writes );

// E.5 a bad link
$w = ad_world(); $GLOBALS['calls'] = array(); $ok = true;
foreach ( array( 'nope', str_repeat( '0', 64 ), str_repeat( 'e', 64 ), str_repeat( 'f', 64 ), '' ) as $bad ) $ok = $ok && 'forbidden' === ad_code( $ext( $bad ) );
check( 'E.5 malformed, unknown, deleted-form and expired links → 403 forbidden', $ok );
check( 'E.5 no AI call, nothing written', ! ad_paid() && ! $w->writes );

// E.6 the length limit, by link only
$w = ad_world(); $GLOBALS['calls'] = array();
$r = $ext( $tok['finn'], 'weekly_checkin', str_repeat( 'a', 40001 ) );
check( 'E.6 one character over → 413 too_long', 'too_long' === ad_code( $r ) && 413 === ( $r->get_error_data()['status'] ?? 0 ) );
check( 'E.6 over the limit: no AI call, nothing written', ! ad_paid() && ! $w->writes );
check( 'E.6 at the limit → goes on', ad_reached( $ext( $tok['finn'], 'weekly_checkin', str_repeat( 'a', 40000 ) ) ) );
$r = $ext( $tok['finn'], 'weekly_checkin', str_repeat( 'a', 39990 ), array( 'previous_summary' => str_repeat( 'b', 100 ) ) );
check( 'E.6 "Add more": the earlier summary counts → 413', 'too_long' === ad_code( $r ) );
$r = $ext( $tok['finn'], 'weekly_checkin', 'short words', array( 'previous_summary' => array( 'x', 'y' ) ) );
check( 'E.6 an array as the earlier summary is treated as none: goes on', ad_reached( $r ) );
$r = $ext( $tok['finn'], 'weekly_checkin', str_repeat( 'a', 20000 ), array( 'previous_summary' => str_repeat( 'b', 20001 ) ) );
check( 'E.6 text and earlier summary together over the limit → 413', 'too_long' === ad_code( $r ) );
$r = $ext( $tok['finn'], 'weekly_checkin', str_repeat( 'a', 20000 ), array( 'previous_summary' => str_repeat( 'b', 20000 ) ) );
check( 'E.6 together exactly the limit → goes on', ad_reached( $r ) );
$GLOBALS['current_user'] = 3;
check( 'E.6 the practitioner signed in, same long text → goes on as today', ad_reached( $ext( null, 'weekly_checkin', str_repeat( 'a', 40001 ) ) ) );
$GLOBALS['current_user'] = 0;

// E.7 a browser key answers for its one form
$w = ad_world(); ac_switch( '1' ); $GLOBALS['calls'] = array();
check( 'E.7 a browser key maps to Finn\'s form and goes on', ad_reached( $ext( str_repeat( 'a', 64 ) ) ) );

// E.8 the stored row carries the caller's own form; a foreign reference_id is dropped
$w = ad_world(); ac_switch( null ); $GLOBALS['calls'] = array();
$ext( $tok['finn'], 'weekly_checkin', 'A good week.', array( 'reference_id' => 14 ) );
$row = ad_stored( $w );
check( 'E.8 stored row: form_progress_id is the caller\'s own (12), client 11', $row && 12 === $row['form_progress_id'] && 11 === $row['client_user_id'] );
check( 'E.8 a foreign reference_id (14) is dropped', $row && null === $row['reference_id'] );
$w = ad_world(); $ext( $tok['finn'], 'weekly_checkin', 'A good week.', array( 'reference_id' => 12 ) );
check( 'E.8 the caller\'s own reference_id is kept', 12 === ( ad_stored( $w )['reference_id'] ?? null ) );

// E.9 a signed-in practitioner without a link: as today, every context
$w = ad_world(); ac_switch( '1' ); $GLOBALS['current_user'] = 3; $GLOBALS['calls'] = array(); $ok = true;
foreach ( array( 'weekly_checkin', 'why_collection', 'consultation_notes' ) as $c ) $ok = $ok && ad_reached( $ext( null, $c ) );
check( 'E.9 the practitioner: every context goes on to the AI step', $ok );
$row = ad_stored( $w );
check( 'E.9 the practitioner\'s stored row carries no form (as today)', $row && null === $row['form_progress_id'] );
$GLOBALS['current_user'] = 0;

// E.10 (F2) the AI company's own words never reach a client; a practitioner's answer is as today
$GLOBALS['remote_reply'] = array( 'code' => 500, 'body' => json_encode( array( 'error' => array( 'message' => 'Overloaded: vendor says no' ) ) ) );
$w = ad_world(); ac_switch( null );
$r = $ext( $tok['finn'] );
check( 'E.10 client by link, AI fails → 502 summary_failed', 'summary_failed' === ad_code( $r ) && 502 === ( $r->get_error_data()['status'] ?? 0 ) );
check( 'E.10 our own sentence, none of the vendor\'s words', $r instanceof WP_Error && false !== strpos( $r->get_error_message(), 'Your words are still here' ) && false === stripos( $r->get_error_message(), 'vendor' ) );
$GLOBALS['current_user'] = 3;
check( 'E.10 the practitioner keeps today\'s answer (claude_error, the vendor\'s text)', 'claude_error' === ad_code( $ext( null ) ) );
$GLOBALS['current_user'] = 0;
done();
