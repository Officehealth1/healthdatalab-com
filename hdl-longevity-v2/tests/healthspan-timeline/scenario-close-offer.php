<?php
/**
 * Plan 39 (A1) — the Timeline's closing section and its method notes, from the REAL
 * HDLV2_Healthspan_Timeline::page_data() on the timeline-upgrade fake database.
 *
 *   C1  a buyer who owns the Timeline, report final: `close` with the address and the two prices
 *   C2  a buyer without the Timeline (preview, the upgrade's lock line): `close` too, the lock offer unchanged
 *   C3  the open page with no token (a Stage-1-only lead's Timeline link): `close`
 *   C4  the practitioner's own client (no Full Report ticket): no `close`
 *   C4b a client of another practitioner than the offer's: no `close`
 *   C6  switch absent or '0': page_data exactly as without this plan
 *   C7  switch on, but the address is not https or the price is not in the shape "$297": no `close`;
 *       a malformed "was" price is dropped, the card stays
 *   C8  the new design off: no `close`, no notes
 *   C9  an expired link: today's empty answer
 *   N   `notes` (the method notes) with their own switch on and the new design on, whatever the prices say
 *   M4  the notes switch hdlv2_ff_ht_method_notes absent or '0': no `notes`, the card unchanged; both switches
 *       absent: page_data exactly as without this plan (A6: the notes have their own switch, plan 39 A5)
 *
 * Run:  php scenario-close-offer.php   (self-asserting, exit 0/1)
 */
require __DIR__ . '/../timeline-upgrade/stubs-tl.php';
tl_load();
require_once __DIR__ . '/../../includes/security/class-hdlv2-access.php';
if ( ! function_exists( 'wp_create_nonce' ) ) {
    function wp_create_nonce( $a = -1 ) { return 'nonce-' . $a; }
}

const URL = 'https://preview.example.test/comprehensive-report';

/** The switch, the design and the three settings on; $o overrides any of them (null = absent). */
function setup( $o = array() ) {
    $w = tl_fresh();
    $set = array_merge( array(
        'hdlv2_ff_ht_design_v2'      => '1',
        'hdlv2_ff_ht_close_offer'    => '1',
        'hdlv2_ff_ht_method_notes'   => '1',
        'hdlv2_ht_close_offer_url'   => URL,
        'hdlv2_ht_close_offer_price' => '$297',
        'hdlv2_ht_close_offer_was'   => '$397',
    ), $o );
    foreach ( $set as $k => $v ) {
        if ( null === $v ) {
            unset( $GLOBALS['options'][ $k ] );
        } else {
            $GLOBALS['options'][ $k ] = $v;
        }
    }
    return $w;
}
function buyer( $w, $id, $stamp = 'cs_test_paid', $prac = 122 ) {
    $p = tl_progress( $id, 'b' . $id . '@example.test', '2026-11-20 08:00:00', $prac );
    $w->progress_rows[] = $p;
    $w->report_rows[ $p->id ][] = (object) array( 'id' => 7, 'report_type' => 'final', 'report_content' => json_encode( array( 'calc_snapshot' => array( 'rate' => 1.05, 'bio_age' => 55.0 ) ) ) );
    if ( false !== $stamp ) {
        $w->seed_ticket( array( 'client_email' => $p->client_email, 'timeline_paid_ref' => $stamp, 'practitioner_id' => $prac ) );
    }
    return $p;
}
function page( $p ) { return HDLV2_Healthspan_Timeline::page_data( $p ? $p->token : '' ); }
$CLOSE = array( 'url' => URL, 'price' => '$297', 'was' => '$397' );

echo "── C1. buyer, Timeline owned, report final ──\n";
$w = setup();
$d = page( buyer( $w, 41 ) );
check( 'C1.1 full mode', 'full' === $d['mode'] );
check( 'C1.2 close = the address and both prices, from the settings', $CLOSE === ( $d['close'] ?? null ) );
check( 'C1.3 the method notes are on', true === ( $d['notes'] ?? null ) );

echo "── C2. buyer without the Timeline (preview) ──\n";
$w = setup();
$p = buyer( $w, 42, null );
$d = page( $p );
check( 'C2.1 preview with the upgrade\'s lock line and its button', 'preview' === $d['mode'] && ! empty( $d['offer']['button'] ) && ! empty( $d['offer']['url'] ) );
check( 'C2.2 close shows too', $CLOSE === ( $d['close'] ?? null ) );
$off = setup( array( 'hdlv2_ff_ht_close_offer' => null ) );
$off->progress_rows[] = $p;
$off->seed_ticket( array( 'client_email' => $p->client_email, 'timeline_paid_ref' => null ) );
$off->report_rows[ $p->id ] = $w->report_rows[ $p->id ];
check( 'C2.3 the lock offer is the same with the switch off', $d['offer'] === page( $p )['offer'] );

echo "── C3. the open page, no token ──\n";
setup();
$d = page( null );
check( 'C3.1 preview, close shows', 'preview' === $d['mode'] && $CLOSE === ( $d['close'] ?? null ) );

echo "── C4. the practitioner's own client (no ticket) ──\n";
$w = setup();
$d = page( buyer( $w, 43, false ) );
check( 'C4.1 full (owned: no ticket), no close', 'full' === $d['mode'] && ! isset( $d['close'] ) );
check( 'C4.2 the notes still show (they are not an offer)', true === ( $d['notes'] ?? null ) );
$w = setup();
$d = page( buyer( $w, 44, 'cs_test_other', 300 ) );
check( 'C4b another practitioner\'s client, even with a ticket: no close', ! isset( $d['close'] ) );

echo "── C6. switch absent or 0 ──\n";
foreach ( array( null, '0' ) as $v ) {
    $w = setup( array( 'hdlv2_ff_ht_close_offer' => $v ) );
    $p = buyer( $w, 45 );
    $with = page( $p );
    $GLOBALS['options'] = array_diff_key( $GLOBALS['options'], array_flip( array( 'hdlv2_ff_ht_close_offer', 'hdlv2_ht_close_offer_url', 'hdlv2_ht_close_offer_price', 'hdlv2_ht_close_offer_was' ) ) );
    check( 'C6 switch ' . var_export( $v, true ) . ': no close, the notes stay, page_data equal to no card settings at all', ! isset( $with['close'] ) && true === ( $with['notes'] ?? null ) && $with === page( $p ) );
}

echo "── M4. the notes switch absent or 0 ──\n";
foreach ( array( null, '0' ) as $v ) {
    $d = page( buyer( setup( array( 'hdlv2_ff_ht_method_notes' => $v ) ), 55 ) );
    check( 'M4 notes switch ' . var_export( $v, true ) . ': no notes, the card unchanged', ! isset( $d['notes'] ) && $CLOSE === ( $d['close'] ?? null ) );
}
$w = setup( array( 'hdlv2_ff_ht_method_notes' => null, 'hdlv2_ff_ht_close_offer' => null ) );
$p = buyer( $w, 57 );
$with = page( $p );
$GLOBALS['options'] = array_diff_key( $GLOBALS['options'], array_flip( array( 'hdlv2_ht_close_offer_url', 'hdlv2_ht_close_offer_price', 'hdlv2_ht_close_offer_was' ) ) );
check( 'M4 both switches absent: page_data equal to no plan 39 settings at all', ! isset( $with['notes'] ) && ! isset( $with['close'] ) && $with === page( $p ) );

echo "── C7. bad settings ──\n";
$bad = array(
    'address http'     => array( 'hdlv2_ht_close_offer_url' => 'http://preview.example.test/comprehensive-report' ),
    'address empty'    => array( 'hdlv2_ht_close_offer_url' => '' ),
    'address script'   => array( 'hdlv2_ht_close_offer_url' => 'javascript:alert(1)' ),
    'price no $'       => array( 'hdlv2_ht_close_offer_price' => '297' ),
    'price absent'     => array( 'hdlv2_ht_close_offer_price' => null ),
    'price markup'     => array( 'hdlv2_ht_close_offer_price' => '<b>$297</b>' ),
    'price words'      => array( 'hdlv2_ht_close_offer_price' => '$297 only' ),
);
foreach ( $bad as $why => $o ) {
    $w = setup( $o );
    $d = page( buyer( $w, 46 ) );
    check( 'C7 ' . $why . ': no close, the notes stay', ! isset( $d['close'] ) && true === ( $d['notes'] ?? null ) );
}
$w = setup( array( 'hdlv2_ht_close_offer_price' => '$297.00' ) );
check( 'C7 "$297.00" is an amount\'s shape: close shows', '$297.00' === ( page( buyer( $w, 47 ) )['close']['price'] ?? null ) );
foreach ( array( 'normally $397', '<s>$397</s>', '' ) as $was ) {
    $w = setup( array( 'hdlv2_ht_close_offer_was' => $was ) );
    $d = page( buyer( $w, 48 ) );
    check( 'C7 was ' . json_encode( $was ) . ': close shows with no struck price', URL === ( $d['close']['url'] ?? null ) && '' === ( $d['close']['was'] ?? null ) );
}
$w = setup( array( 'hdlv2_ht_close_offer_was' => null ) );
check( 'C7 was absent: close shows with no struck price', '' === ( page( buyer( $w, 49 ) )['close']['was'] ?? null ) );

echo "── C8. the new design off ──\n";
$w = setup( array( 'hdlv2_ff_ht_design_v2' => null ) );
$d = page( buyer( $w, 50 ) );
check( 'C8 today\'s look: no close, no notes', ! isset( $d['close'] ) && ! isset( $d['notes'] ) );

echo "── C9. an expired link ──\n";
$w = setup();
$p = buyer( $w, 51 );
$p->token_expires_at = gmdate( 'Y-m-d H:i:s', time() - 86400 );
check( 'C9 expired: the empty answer (today\'s message)', array() === page( $p ) );

done();
