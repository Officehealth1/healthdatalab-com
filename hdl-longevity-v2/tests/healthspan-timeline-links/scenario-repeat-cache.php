<?php
/**
 * Plan 58 (W-b) — the lead post's 60-second repeat cache answers only a repeat of the same post.
 * Before, its key was practitioner, address and slot: a second post with the same address and
 * other answers inside the minute was handed the first post's result (its pace). Now the key also
 * takes this post's answers and age, so only the same answers twice get the first reply (the
 * double-click guard it was made for). Against the REAL HDLV2_Widget_Config::rest_capture_lead().
 *
 * Run:  php scenario-repeat-cache.php   (self-asserting, exit 0/1)
 */
error_reporting( E_ALL & ~E_DEPRECATED & ~E_WARNING & ~E_NOTICE );
require dirname( __DIR__ ) . '/full-report/stubs.php';
load_sources();
function wp_salt( $s = '' ) { return 'test-salt-' . $s; }
$_SERVER['REMOTE_ADDR'] = '203.0.113.9';

$fit   = lead_params( 'sam@example.test' );
$other = array_merge( $fit, array( 'q3' => 'e', 'q4' => 'e', 'q5' => 'e', 'q9' => 'e' ) ); // the same person, other answers
$older = array_merge( $fit, array( 'q1_age' => 61 ) );                                      // the same answers, another age

/** The pace a fresh world gives these answers: what the second post should get back. */
function own_rate( $params ) {
    fresh_wpdb( 'open' );
    $r = post_lead( $params );
    return is_array( $r ) ? ( $r['rate'] ?? null ) : null;
}
$rate_fit = own_rate( $fit );
$rate_other = own_rate( $other );
$rate_older = own_rate( $older );
check( 'R0 the two sets of answers give two paces (the test means something)', null !== $rate_fit && null !== $rate_other && $rate_fit !== $rate_other && $rate_fit !== $rate_older );

echo "── R1. the same address, other answers, inside the minute ──\n";
$w  = fresh_wpdb( 'open' );
$r1 = post_lead( $fit );
$r2 = post_lead( $other );
check( 'R1.1 the second post gets its own result, not the first one\'s', is_array( $r2 ) && $rate_other === ( $r2['rate'] ?? null ) && $r1 !== $r2 );
$w  = fresh_wpdb( 'open' );
post_lead( $fit );
$r3 = post_lead( $older );
check( 'R1.2 another age, same answers: its own result', is_array( $r3 ) && $rate_older === ( $r3['rate'] ?? null ) );

echo "── R2. the same post twice (the double-click it was made for) ──\n";
$w  = fresh_wpdb( 'open' );
$a  = post_lead( $fit );
$hooks = count( $GLOBALS['captured_posts'] ) . '/' . count( $GLOBALS['mails'] );
$b  = post_lead( $fit );
check( 'R2.1 the second post returns the first reply', is_array( $a ) && $a === $b );
check( 'R2.2 one lead row', 1 === count( $w->inserts_into( 'hdlv2_widget_leads' ) ) );
check( 'R2.3 nothing more is sent for the repeat', count( $GLOBALS['captured_posts'] ) . '/' . count( $GLOBALS['mails'] ) === $hooks );

echo "── R3. the key holds no answer in the clear ──\n";
$keys = implode( ' ', array_keys( $GLOBALS['transients'] ) );
check( 'R3.1 the cache key names no address and no answer', false === strpos( $keys, 'sam@' ) && false === strpos( $keys, '"q3"' ) );

done();
