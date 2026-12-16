<?php
/**
 * v0.49.37 (plan 118) — the shop's free check sends its result by e-mail only, behind
 * hdlv2_ff_stage1_email_only (absent = off). Drives the REAL HDLV2_Offer, rest_capture_lead,
 * rest_get_public_config and the drain's Make payload.
 *
 * Off: the server's answer keeps `rate`, the public config has no email_only, the payload is
 * today's 37 keys. On (with hdlv2_ff_result_offer, the offer's practitioner, both buy links set):
 * no `rate` in the answer, result_offer carries email_only and again_url, the payload gains
 * email_only "1", the two Stripe links with the e-mail locked, and the Timeline's two prices.
 * A visitor's name holding markup reaches the payload as typed (Make escapes nothing, so the
 * letter prints it through its own escaping); a bad e-mail never reaches a link.
 *
 * Run:  php scenario-email-only.php   (self-asserting, exit 0/1)
 */
error_reporting( E_ALL & ~E_DEPRECATED & ~E_WARNING & ~E_NOTICE );
require __DIR__ . '/../full-report/stubs.php';
load_sources();
$ROOT = __DIR__ . '/../../';
if ( ! function_exists( 'home_url' ) ) {
    function home_url( $p = '' ) { return 'https://stby.test' . $p; }
}
require_once $ROOT . 'includes/sprint-2c/class-hdlv2-healthspan-timeline.php';

const BUY    = 'https://buy.stripe.example.test/full';
const BUY_TL = 'https://buy.stripe.example.test/full-and-timeline';

$OFFER = array( 'practitioner_id' => 206, 'buy_url' => BUY, 'buy_timeline_url' => BUY_TL, 'timeline_upgrade_price' => '17' );
$BASE  = array( 'hdlv2_db_version' => '3.29', 'hdlv2_ff_result_offer' => '1', 'hdlv2_stage1_offer' => $OFFER );
$ON    = $BASE + array( 'hdlv2_ff_stage1_email_only' => '1' );

function make_payload() {
    $make = null;
    foreach ( $GLOBALS['captured_posts'] as $c ) {
        if ( false !== strpos( $c['url'], 'hook.example.test/stage1' ) ) $make = json_decode( $c['args']['body'], true );
    }
    return $make;
}
function public_cfg() {
    $r = widget_instance()->rest_get_public_config( new FakeRequest( array(), array(), 'GET', '', array( 'practitioner_id' => 206 ) ) );
    $d = $r instanceof WP_REST_Response ? $r->get_data() : $r;
    return $d['config'] ?? null;
}
function answer_of( $r ) { return $r instanceof WP_REST_Response ? $r->get_data() : $r; }

echo "── G. when the road is on ──\n";
$has = method_exists( 'HDLV2_Offer', 'email_only' );
check( 'G.0 HDLV2_Offer::email_only exists', $has );
$GLOBALS['options'] = $BASE;
check( 'G.1 switch absent: off', $has && false === HDLV2_Offer::email_only( 206 ) );
$GLOBALS['options'] = $ON;
check( 'G.2 switch on, result offer on, the offer\'s practitioner, both links: on', $has && true === HDLV2_Offer::email_only( 206 ) );
check( 'G.3 another practitioner: off', $has && false === HDLV2_Offer::email_only( 207 ) );
$GLOBALS['options'] = array( 'hdlv2_ff_result_offer' => false ) + $ON;
check( 'G.4 the result offer off: off', $has && false === HDLV2_Offer::email_only( 206 ) );
$GLOBALS['options'] = $ON;
$GLOBALS['options']['hdlv2_stage1_offer'] = array( 'buy_url' => '' ) + $OFFER;
check( 'G.5 no Full Report link set: off (a letter button may never be empty)', $has && false === HDLV2_Offer::email_only( 206 ) );
$GLOBALS['options']['hdlv2_stage1_offer'] = array( 'buy_timeline_url' => '' ) + $OFFER;
check( 'G.6 no Report + Timeline link set: off', $has && false === HDLV2_Offer::email_only( 206 ) );
$GLOBALS['options']['hdlv2_stage1_offer'] = array( 'buy_url' => 'http://buy.stripe.example.test/full' ) + $OFFER;
check( 'G.7 a plain http link: off', $has && false === HDLV2_Offer::email_only( 206 ) );

echo "── K. the payload's keys ──\n";
$GLOBALS['options'] = $ON;
$k = method_exists( 'HDLV2_Offer', 'email_only_keys' ) ? HDLV2_Offer::email_only_keys( 'ivy+x@example.test' ) : array();
check( 'K.1 the five keys, in order', array( 'email_only', 'offer_buy_url', 'offer_buy_timeline_url', 'offer_timeline_today', 'offer_timeline_list' ) === array_keys( $k ) );
check( 'K.2 email_only is the string "1"', '1' === ( $k['email_only'] ?? null ) );
check( 'K.3 the Full Report link locks the e-mail, encoded', BUY . '?locked_prefilled_email=' . rawurlencode( 'ivy+x@example.test' ) === ( $k['offer_buy_url'] ?? '' ) );
check( 'K.4 the Report + Timeline link locks it too', BUY_TL . '?locked_prefilled_email=' . rawurlencode( 'ivy+x@example.test' ) === ( $k['offer_buy_timeline_url'] ?? '' ) );
check( 'K.5 the Timeline prices from the settings: $17 today, $27 on its own', '$17' === ( $k['offer_timeline_today'] ?? '' ) && '$27' === ( $k['offer_timeline_list'] ?? '' ) );
$bad = method_exists( 'HDLV2_Offer', 'email_only_keys' ) ? HDLV2_Offer::email_only_keys( 'not an email' ) : array();
check( 'K.6 a bad e-mail: the plain links, nothing appended', BUY === ( $bad['offer_buy_url'] ?? '' ) && BUY_TL === ( $bad['offer_buy_timeline_url'] ?? '' ) );
$GLOBALS['options']['hdlv2_stage1_offer'] = array( 'buy_url' => BUY . '?utm_source=email' ) + $OFFER;
$q = method_exists( 'HDLV2_Offer', 'email_only_keys' ) ? HDLV2_Offer::email_only_keys( 'ivy@example.test' ) : array();
check( 'K.7 a link that already has a query gets &, not a second ?', BUY . '?utm_source=email&locked_prefilled_email=ivy%40example.test' === ( $q['offer_buy_url'] ?? '' ) );

echo "── C. the public config ──\n";
fresh_wpdb();
$GLOBALS['options'] = $BASE;
$c = public_cfg();
check( 'C.1 off: result_offer has no email_only and no again_url (today\'s keys)', is_array( $c ) && isset( $c['result_offer'] ) && array( 'today', 'band_urls', 'video_url' ) === array_keys( $c['result_offer'] ) );
$GLOBALS['options'] = $ON;
$c = public_cfg();
check( 'C.2 on: email_only true', is_array( $c ) && true === ( $c['result_offer']['email_only'] ?? null ) );
check( 'C.3 on: again_url is the shop\'s free check', 'https://altituding.com/report' === ( $c['result_offer']['again_url'] ?? '' ) );
check( 'C.4 on: no buy link and no price of the Timeline in the page\'s config', is_array( $c ) && false === strpos( wp_json_encode( $c ), 'buy.stripe' ) );

echo "── A. the server's answer to the browser ──\n";
$GLOBALS['options'] = $BASE;
$wpdb = fresh_wpdb( 'open' );
$a = answer_of( post_lead( lead_params( 'off@example.test' ) ) );
check( 'A.1 off: success and the rate, as today', is_array( $a ) && true === $a['success'] && array_key_exists( 'rate', $a ) );
$GLOBALS['options'] = $ON;
$wpdb = fresh_wpdb( 'open' );
$a = answer_of( post_lead( lead_params( 'on@example.test' ) ) );
check( 'A.2 on: success', is_array( $a ) && true === ( $a['success'] ?? null ) );
check( 'A.3 on: no rate in the answer', is_array( $a ) && ! array_key_exists( 'rate', $a ) );
$again = answer_of( post_lead( lead_params( 'on@example.test' ) ) );
check( 'A.4 on: the same post again (the minute\'s cache) has no rate either', is_array( $again ) && ! array_key_exists( 'rate', $again ) );
$wpdb = fresh_wpdb( 'open' );
$forged = answer_of( post_lead( lead_params( 'forged@example.test', str_repeat( 'f', 64 ) ) ) ); // a made-up personal link (review, 2026-12-15)
check( 'A.5 on: a made-up invite token gets the public answer without the rate', is_array( $forged ) && true === ( $forged['success'] ?? null ) && ! array_key_exists( 'rate', $forged ) );

echo "── P. the Make payload ──\n";
$GLOBALS['options'] = $BASE;
$wpdb = fresh_wpdb( 'open' );
post_lead( lead_params( 'off@example.test' ) );
drain_last_lead( $wpdb );
$m = make_payload();
check( 'P.1 off: 37 keys, no email_only key (today\'s payload)', is_array( $m ) && 37 === count( $m ) && ! array_key_exists( 'email_only', $m ) );
$GLOBALS['options'] = $ON;
$wpdb = fresh_wpdb( 'open' );
$p = lead_params( 'on@example.test' );
$p['name'] = 'Ivy <b>Bold</b>';
post_lead( $p );
drain_last_lead( $wpdb );
$m = make_payload();
check( 'P.2 on: 42 keys (37 + 5)', is_array( $m ) && 42 === count( $m ) );
check( 'P.3 on: email_only "1" and both links locked to the lead\'s e-mail', is_array( $m ) && '1' === $m['email_only']
    && BUY . '?locked_prefilled_email=on%40example.test' === $m['offer_buy_url'] && BUY_TL . '?locked_prefilled_email=on%40example.test' === $m['offer_buy_timeline_url'] );
check( 'P.4 on: the result is still in the payload (the letter carries it)', is_array( $m ) && '' !== (string) $m['rate_of_ageing'] && '' !== (string) $m['biological_age'] );
check( 'P.5 on: a name typed with markup reaches the payload without a tag (E5; the letter escapes it again)', is_array( $m ) && false === strpos( (string) $m['client_name'], '<' ) );
// A ticket's lead (a paid Stage 1 or a Timeline link) keeps today's letter: the road is the public free check only.
$wpdb = fresh_wpdb( 'open' );
post_lead( lead_params( 'ticket@example.test' ) );
$ins = $wpdb->inserts_into( 'hdlv2_widget_leads' );
$row = (object) ( end( $ins )['data'] + array( 'id' => $wpdb->insert_id, 'visitor_phone' => '', 'stage1_cache_token' => null, 'invite_id' => 55 ) );
HDLV2_Widget_Config::fire_stage1_for_lead( $row );
$m = make_payload();
check( 'P.6 on, a ticket\'s lead: no email_only (today\'s letter)', is_array( $m ) && ! array_key_exists( 'email_only', $m ) );

echo "── D. off changes nothing else ──\n";
$GLOBALS['options'] = array( 'hdlv2_db_version' => '3.29' );
$d = HDLV2_Offer::get();
check( 'D.1 the new settings default: no buy links, the free check\'s address', '' === $d['buy_url'] && '' === $d['buy_timeline_url'] && 'https://altituding.com/report' === $d['start_url'] );
check( 'D.2 the Timeline prices\' defaults are untouched (10 and 27; LIVE\'s setting carries 17)', '10' === $d['timeline_upgrade_price'] && '27' === $d['timeline_alone_price'] );
$GLOBALS['options'] = $ON;
$GLOBALS['options']['hdlv2_stage1_offer'] = array( 'buy_url' => 'javascript:alert(1)' ) + $OFFER;
check( 'D.3 a buy link that is not https: the road stays off and no key is made from it', false === HDLV2_Offer::email_only( 206 ) && '' === HDLV2_Offer::email_only_keys( 'a@b.test' )['offer_buy_url'] );
done();
