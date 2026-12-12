<?php
/**
 * The rate-limit group of "Listen" (plan 15), after plan 17 took the automatic questions away: questions are
 * asked on a click only, so POST /consultation/live-questions/auto and its group "listen-ask" no longer exist.
 *   A.1 the automatic route is not registered, with both switches on; the button's route still answers.
 *   A.2 tiers: the piece on listen, the button's route on AI-burn; no listen-ask group is left in the policy.
 *   A.4 the piece route: 600 an hour per practitioner (one every 6 s, the shortest piece), the 601st refused;
 *       another practitioner has their own 600.
 *   A.5 the number is a named constant in the policy.
 * Run: php tests/live-listen/scenario-auto-route.php   Exit: 0 all pass, 1 any fail
 */
require __DIR__ . '/ll-world.php';
const R_PIECE = '/hdl-v2/v1/audio/listen-piece';
const R_AUTO  = '/hdl-v2/v1/consultation/live-questions/auto';
const R_LQ    = '/hdl-v2/v1/consultation/live-questions';
$have = class_exists( 'HDLV2_Live_Listen' ) && defined( 'HDLV2_Rate_Limit_Policy::TIER_LISTEN' );
check( 'the class and the listen tiers exist', $have );
if ( ! $have ) done();
$_SERVER['REMOTE_ADDR'] = '203.0.113.7';
ha_world(); lq_switch( '1' ); ll_switch( '1' ); ll_boot();

echo "── A.1 no automatic route ──\n";
check( 'A.1a the automatic route is not registered', ! isset( $GLOBALS['routes'][ R_AUTO ] ) && 404 === ll_call( R_AUTO, 3, array( 'progress_id' => 10, 'heard' => 'She wakes at 3 am.' ) )[0] );
$GLOBALS['ai_replies'] = array( "Q: How do you sleep? | Why: wakes at 3 am" );
list( $s, $d ) = ll_call( R_LQ, 3, array( 'progress_id' => 10, 'heard' => 'She wakes at 3 am.' ) );
check( 'A.1b the button\'s route answers with the questions', 200 === $s && 1 === count( $d['questions'] ?? array() ) );

echo "── A.2 tiers ──\n";
check( 'A.2a piece: listen; the button: ai-burn', HDLV2_Rate_Limit_Policy::TIER_LISTEN === HDLV2_Rate_Limit_Policy::tier_for_request( 'POST', R_PIECE )
    && HDLV2_Rate_Limit_Policy::TIER_AI_BURN === HDLV2_Rate_Limit_Policy::tier_for_request( 'POST', R_LQ ) );
check( 'A.2b no listen-ask group is left: no constant, no settings, no line in the policy or the middleware', ! defined( 'HDLV2_Rate_Limit_Policy::TIER_LISTEN_ASK' ) && ! defined( 'HDLV2_Rate_Limit_Policy::LISTEN_ASK_PER_HOUR' )
    && null === HDLV2_Rate_Limit_Policy::tier_config( 'listen-ask' )
    && false === strpos( file_get_contents( __DIR__ . '/../../includes/security/class-hdlv2-rate-limit-policy.php' ) . file_get_contents( __DIR__ . '/../../includes/security/class-hdlv2-rate-limit-middleware.php' ), 'LISTEN_ASK' ) );

function mw( $route, $uid ) { $GLOBALS['current_user'] = $uid; return HDLV2_Rate_Limit_Middleware::check_request( null, null, new LL_Request( array(), array(), array(), $route ) ); }
echo "── A.4 six hundred an hour ──\n";
$GLOBALS['transients'] = array();
$ok = true;
for ( $i = 1; $i <= 600; $i++ ) $ok = $ok && null === mw( R_PIECE, 3 );
$r = mw( R_PIECE, 3 );
check( 'A.4a 600 pass, the 601st is refused with Retry-After', $ok && $r instanceof WP_REST_Response && 429 === $r->get_status() && (int) ( $r->headers['Retry-After'] ?? 0 ) > 0 && 'listen' === ( $r->headers['X-RateLimit-Tier'] ?? '' ) );
check( 'A.4b another practitioner has their own 600; the button\'s route is not touched by them', null === mw( R_PIECE, 4 ) && null === mw( R_LQ, 3 ) );

echo "── A.5 a named number ──\n";
check( 'A.5 LISTEN_PER_HOUR = 600', 600 === HDLV2_Rate_Limit_Policy::LISTEN_PER_HOUR );
done();
