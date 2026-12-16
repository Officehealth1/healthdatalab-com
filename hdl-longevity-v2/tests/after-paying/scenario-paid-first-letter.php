<?php
/**
 * v0.49.41 (plan 127, D1) — a person who paid for the Full Report first gets no result letter that sells it again.
 * Drives the REAL HDLV2_Widget_Config::fire_stage1_for_lead() and the Make payload.
 *
 * Y  a lead confirmed by a Full Report ticket: offer_show "0", none of the e-mail-only keys
 * N  every other lead (free check, paid Stage 1 ticket, Timeline link): the payload is today's, byte for byte
 *
 * Run:  php scenario-paid-first-letter.php   (self-asserting, exit 0/1)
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
$ON    = array( 'hdlv2_db_version' => '3.29', 'hdlv2_ff_result_offer' => '1', 'hdlv2_stage1_offer' => $OFFER, 'hdlv2_ff_stage1_email_only' => '1' );
$EMAIL_ONLY_KEYS = array( 'email_only', 'offer_buy_url', 'offer_buy_timeline_url', 'offer_timeline_today', 'offer_timeline_list' );

class SourceWpdb extends FakeWpdb {
    public $sources = array(); // ticket id → source
    public function get_var( $sql ) {
        if ( preg_match( '/^SELECT source FROM wp_hdlv2_widget_invites WHERE id = (\d+)/', $sql, $m ) ) { $this->queries[] = $sql; return $this->sources[ (int) $m[1] ] ?? null; }
        return parent::get_var( $sql );
    }
}
function make_payload() {
    $make = null;
    foreach ( $GLOBALS['captured_posts'] as $c ) {
        if ( false !== strpos( $c['url'], 'hook.example.test/stage1' ) ) $make = json_decode( $c['args']['body'], true );
    }
    return $make;
}
/** One public lead, fired with the given invite_id on its row; returns the Make payload. */
function fired( $invite_id, $source, $email ) {
    global $wpdb;
    $old = fresh_wpdb( 'open' );
    $w = new SourceWpdb(); $w->config = $old->config; $wpdb = $w;
    if ( $invite_id ) $w->sources[ $invite_id ] = $source;
    post_lead( lead_params( $email ) );
    $ins = $w->inserts_into( 'hdlv2_widget_leads' );
    $GLOBALS['captured_posts'] = array();
    $row = (object) ( end( $ins )['data'] + array( 'id' => $w->insert_id, 'visitor_phone' => '', 'stage1_cache_token' => null, 'invite_id' => $invite_id ) );
    HDLV2_Widget_Config::fire_stage1_for_lead( $row );
    return make_payload();
}

echo "── Y. a lead confirmed by a Full Report ticket ──\n";
$GLOBALS['options'] = $ON;
$m = fired( 55, 'full_report', 'paidfirst@example.test' );
check( 'Y.1 offer_show is "0"', is_array( $m ) && '0' === ( $m['offer_show'] ?? null ) );
check( 'Y.2 none of the e-mail-only keys', is_array( $m ) && ! array_intersect( $EMAIL_ONLY_KEYS, array_keys( $m ) ) );
$GLOBALS['options'] = array_diff_key( $ON, array( 'hdlv2_ff_stage1_email_only' => 1 ) );
$m = fired( 55, 'full_report', 'paidfirst2@example.test' );
check( 'Y.3 the same with the e-mail-only switch off: offer_show "0"', is_array( $m ) && '0' === ( $m['offer_show'] ?? null ) );

echo "── N. every other lead keeps today's payload ──\n";
$GLOBALS['options'] = $ON;
$free = fired( null, '', 'free@example.test' );
check( 'N.1 a free check: offer_show "1" and the e-mail-only keys', is_array( $free ) && '1' === $free['offer_show'] && ! array_diff( $EMAIL_ONLY_KEYS, array_keys( $free ) ) );
$paid = fired( 56, 'paid_stage1', 'paid@example.test' );
check( 'N.2 a paid Stage 1 ticket\'s lead: offer_show "1", no e-mail-only keys', is_array( $paid ) && '1' === $paid['offer_show'] && ! array_intersect( $EMAIL_ONLY_KEYS, array_keys( $paid ) ) );
$tl = fired( 57, 'timeline_link', 'tl@example.test' );
check( 'N.3 a Timeline link\'s lead: the same', is_array( $tl ) && '1' === $tl['offer_show'] && ! array_intersect( $EMAIL_ONLY_KEYS, array_keys( $tl ) ) );
$GLOBALS['options'] = array_diff_key( $ON, array( 'hdlv2_ff_stage1_email_only' => 1 ) );
$off = fired( null, '', 'off@example.test' );
check( 'N.4 switch off, a free check: 37 keys as before', is_array( $off ) && 37 === count( $off ) );
done();
