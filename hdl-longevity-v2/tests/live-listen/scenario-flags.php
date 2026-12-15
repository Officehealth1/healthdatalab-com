<?php
/**
 * Plan 15 T1: the two switches. "Listen" exists only with hdlv2_ff_live_listen AND hdlv2_ff_live_questions on.
 *   F.1 listen absent, questions on: no live_listen setting, the piece route answers 404, no new script.
 *   F.2 listen on, questions off: the same.
 *   F.3 both on: the setting (with the piece address), the piece route, the script after the audio component.
 *       Plan 17: the automatic questions route is gone in every state (questions are asked on a click only).
 *   F.4 the consultation class takes the setting and the script handle from the listen class (one place).
 *   F.5 plan 92 Addendum 8, Story 9: hdlv2_ff_practitioner_redflags_hidden is read in one place and reaches the
 *       one-box page as redflags_hidden; absent or 0, the setting is as before; without Listen it never reaches a page.
 * Run: php tests/live-listen/scenario-flags.php   Exit: 0 all pass, 1 any fail
 */
require __DIR__ . '/ll-world.php';
$have = class_exists( 'HDLV2_Live_Listen' );
check( 'the class HDLV2_Live_Listen exists', $have );
if ( ! $have ) done();
const R_PIECE = '/hdl-v2/v1/audio/listen-piece';
const R_AUTO  = '/hdl-v2/v1/consultation/live-questions/auto';
ha_world();

function off_state( $label ) {
    ll_boot();
    $GLOBALS['enqueued'] = array();
    HDLV2_Live_Listen::enqueue();
    check( "$label: no setting", array() === HDLV2_Live_Listen::config( array() ) );
    check( "$label: the piece route answers 404 (and no automatic route)", 404 === ll_call( R_PIECE, 3 )[0] && 404 === ll_call( R_AUTO, 3 )[0] );
    check( "$label: the script is not enqueued", ! isset( $GLOBALS['enqueued']['hdlv2-live-listen'] ) );
}
echo "── F.1 listen absent, questions on ──\n";
lq_switch( '1' ); ll_switch( null ); off_state( 'F.1' );
echo "── F.2 listen on, questions off ──\n";
lq_switch( null ); ll_switch( '1' ); off_state( 'F.2' );
check( 'F.2 the manual questions route is absent too', 404 === ll_call( '/hdl-v2/v1/consultation/live-questions', 3 )[0] );

echo "── F.3 both on ──\n";
lq_switch( '1' ); ll_switch( '1' ); ll_boot();
$GLOBALS['enqueued'] = array();
$cfg  = HDLV2_Live_Listen::config( array( 'a' => 1 ) );
HDLV2_Live_Listen::enqueue();
check( 'F.3a the setting says live_listen and carries the piece address', 1 === ( $cfg['live_listen'] ?? 0 ) && 1 === $cfg['a'] && false !== strpos( (string) ( $cfg['listen_url'] ?? '' ), 'hdl-v2/v1/audio/listen-piece' ) );
check( 'F.3b the piece route exists, practitioner-only; no automatic questions route', isset( $GLOBALS['routes'][ R_PIECE ] ) && ! isset( $GLOBALS['routes'][ R_AUTO ] ) && 401 === ll_call( R_PIECE, 0 )[0] && 403 === ll_call( R_PIECE, 9 )[0] && 404 === ll_call( R_AUTO, 3 )[0] );
check( 'F.3c the script is enqueued after the audio component', in_array( 'hdlv2-audio-component', $GLOBALS['enqueued']['hdlv2-live-listen'] ?? array(), true ) );

echo "── F.5 the red-flag switch (plan 92 Addendum 8, Story 9) ──\n";
$GLOBALS['options']['hdlv2_ff_practitioner_redflags_hidden'] = '1'; ll_boot();
$cfg = HDLV2_Live_Listen::config( array() );
check( 'F.5a switch 1, Listen on: the one-box page is told redflags_hidden = 1', 1 === ( $cfg['redflags_hidden'] ?? 0 ) && 1 === ( $cfg['live_listen'] ?? 0 ) );
$GLOBALS['options']['hdlv2_ff_practitioner_redflags_hidden'] = '0'; ll_boot();
check( 'F.5b switch 0: the setting is as before (no redflags_hidden)', ! array_key_exists( 'redflags_hidden', HDLV2_Live_Listen::config( array() ) ) );
unset( $GLOBALS['options']['hdlv2_ff_practitioner_redflags_hidden'] ); ll_boot();
check( 'F.5c switch absent: the setting is as before', ! array_key_exists( 'redflags_hidden', HDLV2_Live_Listen::config( array() ) ) );
foreach ( array( 'off', 'no', 'false', 'yes' ) as $word ) { $GLOBALS['options']['hdlv2_ff_practitioner_redflags_hidden'] = $word; ll_boot(); $hid[] = array_key_exists( 'redflags_hidden', HDLV2_Live_Listen::config( array() ) ); }
check( 'F.5f only exactly 1 hides: "off", "no", "false", "yes" leave the red flags drawn', ! in_array( true, $hid, true ) );
unset( $GLOBALS['options']['hdlv2_ff_practitioner_redflags_hidden'] ); ll_boot();
$GLOBALS['options']['hdlv2_ff_practitioner_redflags_hidden'] = '1'; ll_switch( null ); ll_boot();
check( 'F.5d switch 1, Listen off: nothing reaches the two-column page', array() === HDLV2_Live_Listen::config( array() ) );
unset( $GLOBALS['options']['hdlv2_ff_practitioner_redflags_hidden'] ); ll_switch( '1' );
$all = '';
foreach ( glob( ha_root() . '/includes/{,*/}*.php', GLOB_BRACE ) as $f ) $all .= file_get_contents( $f );
// Plan 106: the practitioner dashboard (plan 100) reads the same option for its new layout; both readers stay the strict form.
$strict = "'1' === (string) get_option( 'hdlv2_ff_practitioner_redflags_hidden', '' )";
check( 'F.5e two readers of the switch on the server (Listen, the practitioner dashboard), both only exactly 1', 2 === substr_count( $all, "'hdlv2_ff_practitioner_redflags_hidden'" ) && 2 === substr_count( $all, $strict ) );

echo "── F.4 one place ──\n";
$src = (string) file_get_contents( ha_root() . '/includes/sprint-2c/class-hdlv2-consultation.php' );
check( 'F.4 the screen takes HDLV2_Live_Listen::config() and HDLV2_Live_Listen::enqueue(); its own dependencies are as before', false !== strpos( $src, 'HDLV2_Live_Listen::config( array() )' ) && false !== strpos( $src, 'HDLV2_Live_Listen::enqueue();' )
    && false !== strpos( $src, "'assets/js/hdlv2-consultation.js',\n            array( 'hdlv2-speedometer', 'hdlv2-audio-component', 'hdlv2-ui-modal', 'hdlv2-draft-report', 'hdlv2-loading' )," ) );
done();
