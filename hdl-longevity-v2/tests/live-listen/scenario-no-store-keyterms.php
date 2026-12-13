<?php
/**
 * Plan 101 addition 4, rows F1 and F2: POST /audio/listen-piece on the REAL classes, Deepgram stubbed (no network).
 *  F1   a Listen answer is not stored: with a key sent as the old page sent it, an answered piece and a failed piece
 *       leave no stored answer (no hdlv2_idem_ transient, no transient holding the words); the same key twice asks
 *       Deepgram twice; the three refusals keep their code and status (429 listen_resting, 503 listen_no_credit,
 *       502 listen_failed); the page no longer sends an Idempotency-Key on this call.
 *  F2   hint words stay under Deepgram's limit (500 tokens a request): at most 25 terms and 600 characters in all,
 *       the order kept; when Deepgram refuses a piece for the keyterm limit, one more call for the same piece without
 *       hint words, the piece answers 200 with its words, the day's count rises once, the log says keyterms_refused
 *       and carries no client word (any 4xx naming the keyterm limit); any other refusal is not asked again.
 * Run: php tests/live-listen/scenario-no-store-keyterms.php   Exit: 0 all pass, 1 any fail
 */
require __DIR__ . '/ll-world.php';
$log = tempnam( sys_get_temp_dir(), 'll-log' );
ini_set( 'error_log', $log );
const R_PIECE = '/hdl-v2/v1/audio/listen-piece';
$w = ha_world();
$s3 = json_decode( $w->t['form_progress'][0]['stage3_data'], true );
$s3['medications'] = 'Metformin 500mg, ramipril';
$w->t['form_progress'][0]['stage3_data'] = json_encode( $s3 );
lq_switch( '1' ); ll_switch( '1' ); ll_boot();
$good  = array( 'progress_id' => 10, 'seq' => 3 );
$idem  = function () { return array_filter( array_keys( $GLOBALS['transients'] ), function ( $k ) { return 0 === strpos( $k, 'hdlv2_idem_' ); } ); };
$holds = function ( $words ) { foreach ( $GLOBALS['transients'] as $v ) { if ( false !== strpos( json_encode( $v ), $words ) ) return true; } return false; };
$refuse_kt = array( 'raw' => array( 400, json_encode( array( 'err_code' => 'Bad Request', 'err_msg' => 'Keyterm limit exceeded. The maximum number of tokens across all keyterms is 500.', 'request_id' => 'k' ) ) ) );

echo "── F1 a Listen answer is not stored ──\n";
$GLOBALS['transients'] = array();
$GLOBALS['ai_replies'] = array( ll_dg( 'She walks the dog at seven.', 6.0 ) );
list( $s, $d ) = ll_call( R_PIECE, 3, $good, array( 'Idempotency-Key' => 'listen-10-s1-3-0' ), array( 'audio' => ll_file() ) );
check( 'F1.a an answered piece: 200 with its words', 200 === $s && 'She walks the dog at seven.' === ( $d['text'] ?? '' ) );
check( 'F1.b ... and no stored answer: no hdlv2_idem_ transient, no transient holds the words', array() === $idem() && ! $holds( 'walks the dog' ) );
$GLOBALS['ai_replies'] = array( array( 'raw' => array( 500, '{}' ) ) );
list( $s, $d ) = ll_call( R_PIECE, 3, $good, array( 'Idempotency-Key' => 'listen-10-s1-4-0' ), array( 'audio' => ll_file() ) );
check( 'F1.c a failed piece: 502 listen_failed, and nothing stored', 502 === $s && 'listen_failed' === ( $d['code'] ?? '' ) && array() === $idem() );
$GLOBALS['ai_replies'] = array( ll_dg( 'first', 6.0 ), ll_dg( 'second', 6.0 ) );
$n = count( $GLOBALS['http_urls'] );
list( , $d1 ) = ll_call( R_PIECE, 3, $good, array( 'Idempotency-Key' => 'listen-10-same-key' ), array( 'audio' => ll_file() ) );
list( , $d2 ) = ll_call( R_PIECE, 3, $good, array( 'Idempotency-Key' => 'listen-10-same-key' ), array( 'audio' => ll_file() ) );
check( 'F1.d the same key twice: Deepgram twice, each answer its own (nothing replayed)', $n + 2 === count( $GLOBALS['http_urls'] ) && 'first' === ( $d1['text'] ?? '' ) && 'second' === ( $d2['text'] ?? '' ) );
$no_credit = array( 'raw' => array( 402, json_encode( array( 'err_code' => 'ASR_PAYMENT_REQUIRED', 'err_msg' => 'no credit' ) ) ) );
$GLOBALS['ai_replies'] = array( $no_credit );
list( $s, $d ) = ll_call( R_PIECE, 3, $good, array(), array( 'audio' => ll_file() ) );
check( 'F1.e no credit: 503 listen_no_credit', 503 === $s && 'listen_no_credit' === ( $d['code'] ?? '' ) );
set_transient( ll_day_key(), HDLV2_Live_Listen::DAY_MINUTES * 60 );
list( $s, $d ) = ll_call( R_PIECE, 3, $good, array(), array( 'audio' => ll_file() ) );
check( 'F1.f the day is used up: 429 listen_resting', 429 === $s && 'listen_resting' === ( $d['code'] ?? '' ) );
$js  = (string) file_get_contents( ha_root() . '/assets/js/hdlv2-live-listen.js' );
$php = (string) file_get_contents( ha_root() . '/includes/sprint-2c/class-hdlv2-live-listen.php' );
check( 'F1.g the page sends no Idempotency-Key on a piece; the route no longer calls wrap_ai', '' !== $js && false === stripos( $js, 'Idempotency-Key' ) && false === strpos( $php, 'wrap_ai' ) );

echo "── F2 hint words under Deepgram's limit ──\n";
$long = array();
for ( $i = 0; $i < 50; $i++ ) $long[] = str_pad( 'Medicine' . chr( 97 + $i % 26 ) . chr( 97 + intdiv( $i, 26 ) ), 40, 'x' );
$kt  = HDLV2_Live_Listen::keyterms( (object) array( 'stage3_data' => json_encode( array( 'medications' => implode( ', ', $long ) ) ) ) );
$len = array_sum( array_map( 'mb_strlen', $kt ) );
check( 'F2.a 50 terms of 40 characters: at most 25 terms and 600 characters in all', count( $kt ) <= 25 && $len <= 600 && count( $kt ) > 0 );
check( 'F2.b the order is kept: the first terms survive the cut', $kt[0] === $long[0] && $kt[ count( $kt ) - 1 ] === $long[ count( $kt ) - 1 ] );
check( 'F2.c the limits are named numbers: 25 terms, 600 characters', 25 === HDLV2_Live_Listen::KEYTERMS && 600 === HDLV2_Live_Listen::KEYTERM_CHARS );
$GLOBALS['transients'] = array();
$GLOBALS['ai_replies'] = array( $refuse_kt, ll_dg( 'She takes ramipril at night.', 6.4 ) );
$n = count( $GLOBALS['http_urls'] );
file_put_contents( $log, '' );
list( $s, $d ) = ll_call( R_PIECE, 3, $good, array(), array( 'audio' => ll_file() ) );
$urls = array_slice( $GLOBALS['http_urls'], $n );
check( 'F2.d a keyterm refusal: one more call for the same piece, the piece answers 200 with its words', 200 === $s && 'She takes ramipril at night.' === ( $d['text'] ?? '' ) && 2 === count( $urls ) );
check( 'F2.e the first call carried hint words, the second none', false !== strpos( (string) $urls[0], 'keyterm=' ) && false === strpos( (string) ( $urls[1] ?? 'keyterm=' ), 'keyterm=' ) );
check( 'F2.f the day count rises once (to the 6.4 s Deepgram reported)', abs( 6.4 - (float) get_transient( ll_day_key() ) ) < 0.01 );
$logged = (string) file_get_contents( $log );
check( 'F2.g the log says keyterms_refused and carries no client word', false !== strpos( $logged, 'result=keyterms_refused' ) && false === stripos( $logged, 'ramipril' ) && false === stripos( $logged, 'metformin' ) );
$GLOBALS['ai_replies'] = array( array( 'raw' => array( 400, json_encode( array( 'err_msg' => 'Bad Request: failed to process audio' ) ) ) ), ll_dg() );
$n = count( $GLOBALS['http_urls'] );
list( $s, $d ) = ll_call( R_PIECE, 3, $good, array(), array( 'audio' => ll_file() ) );
check( 'F2.h any other refusal: 502 listen_failed, not asked again', 502 === $s && 'listen_failed' === ( $d['code'] ?? '' ) && $n + 1 === count( $GLOBALS['http_urls'] ) );
$GLOBALS['ai_replies'] = array( $refuse_kt, array( 'raw' => array( 500, '{}' ) ) );
$n = count( $GLOBALS['http_urls'] );
list( $s, $d ) = ll_call( R_PIECE, 3, $good, array(), array( 'audio' => ll_file() ) );
check( 'F2.i a keyterm refusal then a failure: 502 listen_failed after exactly two calls', 502 === $s && 'listen_failed' === ( $d['code'] ?? '' ) && $n + 2 === count( $GLOBALS['http_urls'] ) );
$refuse_422 = array( 'raw' => array( 422, json_encode( array( 'err_msg' => 'Keyterm limit exceeded. The maximum number of tokens across all keyterms is 500.' ) ) ) );
$GLOBALS['ai_replies'] = array( $refuse_422, ll_dg( 'She takes ramipril at night.', 6.4 ) );
$n = count( $GLOBALS['http_urls'] );
list( $s, $d ) = ll_call( R_PIECE, 3, $good, array(), array( 'audio' => ll_file() ) );
check( 'F2.j the keyterm refusal under another 4xx code (422) is asked again too', 200 === $s && $n + 2 === count( $GLOBALS['http_urls'] ) );
$GLOBALS['ai_replies'] = array( array( 'raw' => array( 500, json_encode( array( 'err_msg' => 'keyterm service busy' ) ) ) ), ll_dg() );
$n = count( $GLOBALS['http_urls'] );
list( $s, ) = ll_call( R_PIECE, 3, $good, array(), array( 'audio' => ll_file() ) );
check( 'F2.k a 5xx naming keyterms is a failure, not asked again', 502 === $s && $n + 1 === count( $GLOBALS['http_urls'] ) );
@unlink( $log );
done();
