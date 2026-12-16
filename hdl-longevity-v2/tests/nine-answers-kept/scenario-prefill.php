<?php
/**
 * Plan 135 (K2) — the letter's link of a paid Full Report brings back the nine answers the buyer already gave.
 * Drives the REAL rest_verify_invite() against a fake wpdb that answers the two reads the change makes: the ticket's
 * age in seconds (database clock) and the newest lead of that practitioner and address saved since (site clock).
 *
 * P  prefill given: a waiting lead saved after the ticket; the eleven keys only, cleaned
 * N  not given: no lead, an older lead, another address, another practitioner, a confirmed lead
 * U  unchanged: a practitioner's own invite, an invite that already holds prefill_stage1, a completed ticket
 * C  the clock: a database and a site clock hours apart still compare by ages
 *
 * Run:  php scenario-prefill.php   (self-asserting, exit 0/1)
 */
error_reporting( E_ALL & ~E_DEPRECATED & ~E_WARNING & ~E_NOTICE );
require __DIR__ . '/../full-report/stubs.php';
load_sources();

class PrefillWpdb extends FakeWpdb {
    public $leads = array();       // rows: practitioner_user_id, visitor_email, status, stage1_data, age (seconds since saved)
    public $ticket_age = 600;      // seconds since the ticket was made (database clock)
    public function get_var( $sql ) {
        $this->queries[] = $sql;
        if ( false !== strpos( $sql, 'TIMESTAMPDIFF' ) && false !== strpos( $sql, 'hdlv2_widget_invites' ) ) return $this->ticket_age;
        return parent::get_var( $sql );
    }
    public function get_row( $sql ) {
        if ( false === strpos( $sql, 'hdlv2_widget_leads' ) ) return parent::get_row( $sql );
        $this->queries[] = $sql;
        if ( ! preg_match( '/practitioner_user_id = (\d+)/', $sql, $p ) || ! preg_match( "/visitor_email = '([^']*)'/", $sql, $e ) || ! preg_match( "/created_at >= '([^']*)'/", $sql, $c ) || false === strpos( $sql, 'ORDER BY id DESC' ) ) return null;
        $best = null;
        foreach ( $this->leads as $i => $l ) {
            $saved = gmdate( 'Y-m-d H:i:s', time() - $l['age'] ); // the stub's site clock is UTC
            if ( (int) $l['practitioner_user_id'] === (int) $p[1] && 0 === strcasecmp( $l['visitor_email'], $e[1] ) && $saved >= $c[1] && ( null === $best || $i > $best['i'] ) ) $best = array( 'i' => $i, 'row' => $l );
        }
        return $best ? (object) array( 'id' => $best['i'] + 1, 'status' => $best['row']['status'], 'stage1_data' => $best['row']['stage1_data'] ) : null;
    }
}

const ANSWERS = '{"q1_age":47,"q1_sex":"Female","q2a":3,"q2b":"pear","q3":"b","q4":"c","q5":"a","q6":"d","q7":"b","q8":"a","q9":"e","junk":"<b>x</b>","visitor_email":"leak@example.test"}';
function lead( $over = array() ) {
    return array_merge( array( 'practitioner_user_id' => 206, 'visitor_email' => 'buyer@example.test', 'status' => 'pending', 'stage1_data' => ANSWERS, 'age' => 120 ), $over );
}
function verify( $invite_over, $leads, $ticket_age = 600 ) {
    global $wpdb;
    $wpdb = new PrefillWpdb();
    $wpdb->config = ( new FakeWpdb() )->config;
    fresh_wpdb();
    $w = new PrefillWpdb();
    $w->config = $GLOBALS['wpdb']->config;
    $w->invite = invite_row( array_merge( array( 'source' => 'full_report', 'created_at' => '2026-12-17 10:00:00' ), $invite_over ) );
    $w->leads = $leads;
    $w->ticket_age = $ticket_age;
    $GLOBALS['wpdb'] = $w;
    $r = widget_instance()->rest_verify_invite( new FakeRequest( array( 'token' => TOKEN ) ) );
    return $r instanceof WP_REST_Response ? $r->get_data() : $r;
}
function pf( $d ) { return is_array( $d ) && array_key_exists( 'prefill_stage1', $d ) ? $d['prefill_stage1'] : 'ABSENT'; }
$ELEVEN = array( 'q1_age', 'q1_sex', 'q2a', 'q2b', 'q3', 'q4', 'q5', 'q6', 'q7', 'q8', 'q9' );

echo "── P. given ──\n";
$d = verify( array(), array( lead() ) );
check( 'P1 a waiting lead saved after the ticket: prefill is given', is_array( $d['prefill_stage1'] ?? null ) );
$p = $d['prefill_stage1'] ?? array();
check( 'P2 exactly the eleven keys, in the cleaned form', array_keys( $p ) === $ELEVEN && 47 === $p['q1_age'] && 'female' === $p['q1_sex'] && 3 === $p['q2a'] && 'pear' === $p['q2b'] && 'e' === $p['q9'] );
check( 'P3 junk keys and the lead\'s address are dropped', ! isset( $p['junk'] ) && ! isset( $p['visitor_email'] ) );
$d = verify( array(), array( lead( array( 'stage1_data' => '{"q1_age":30,"q3":"a"}', 'age' => 400 ) ), lead( array( 'stage1_data' => '{"q1_age":55,"q3":"d"}', 'age' => 100 ) ) ) );
check( 'P4 the newest of two later leads wins', 55 === ( $d['prefill_stage1']['q1_age'] ?? null ) );
$d = verify( array(), array( lead( array( 'visitor_email' => 'BUYER@Example.test' ) ) ) );
check( 'P5 the address matches whatever the letter case', is_array( $d['prefill_stage1'] ?? null ) );
$d = verify( array(), array( lead( array( 'stage1_data' => '{"q1_sex":"x","q1_age":"<i>9</i>"}' ) ) ) );
check( 'P6 a bad sex is dropped, an age is a whole number', ! isset( $d['prefill_stage1']['q1_sex'] ) && 0 === ( $d['prefill_stage1']['q1_age'] ?? null ) );

echo "── N. not given ──\n";
foreach ( array(
    'N1 no lead at all'            => array(),
    'N2 a lead older than the ticket' => array( lead( array( 'age' => 5000 ) ) ),
    'N3 another address'           => array( lead( array( 'visitor_email' => 'other@example.test' ) ) ),
    'N4 another practitioner'      => array( lead( array( 'practitioner_user_id' => 207 ) ) ),
    'N5 a confirmed lead'          => array( lead( array( 'status' => 'confirmed' ) ) ),
    'N6 a rejected lead'           => array( lead( array( 'status' => 'rejected' ) ) ),
    'N7 a lead with no answers'    => array( lead( array( 'stage1_data' => '' ) ) ),
    'N8 answers that are not JSON' => array( lead( array( 'stage1_data' => 'nope' ) ) ),
) as $label => $leads ) {
    $d = verify( array(), $leads );
    check( "$label: valid, prefill null", true === ( $d['valid'] ?? null ) && null === pf( $d ) );
}
$d = verify( array(), array( lead( array( 'age' => 300 ) ), lead( array( 'status' => 'confirmed', 'age' => 50 ) ) ) );
check( 'N9 the newest lead is confirmed and an older one waits: not given', null === pf( $d ) );

echo "── U. unchanged ──\n";
foreach ( array( 'practitioner', 'automation', 'paid_stage1', 'challenge', 'timeline_link' ) as $src ) {
    $w = verify( array( 'source' => $src ), array( lead() ) );
    check( "U1 source $src with no prefill of its own: not given", null === pf( $w ) );
}
$d = verify( array( 'source' => 'practitioner', 'prefill_stage1' => '{"q1_age":61,"q3":"c"}' ), array( lead() ) );
check( 'U2 a practitioner\'s own invite keeps its own snapshot', 61 === ( $d['prefill_stage1']['q1_age'] ?? null ) && 'c' === ( $d['prefill_stage1']['q3'] ?? null ) );
$d = verify( array( 'prefill_stage1' => '{"q1_age":62}' ), array( lead() ) );
check( 'U3 a full_report invite that holds its own prefill keeps it', array( 'q1_age' => 62 ) === ( $d['prefill_stage1'] ?? null ) );
$d = verify( array( 'status' => 'completed' ), array( lead() ) );
check( 'U4 a completed ticket is still refused, no answers', false === ( $d['valid'] ?? null ) && ! isset( $d['prefill_stage1'] ) );
$d = verify( array( 'status' => 'revoked' ), array( lead() ) );
check( 'U5 a revoked ticket is still refused', false === ( $d['valid'] ?? null ) && ! isset( $d['prefill_stage1'] ) );
$w = $GLOBALS['wpdb'];
check( 'U6 nothing was written for the lead', 0 === count( array_filter( $w->updates, function ( $u ) { return false !== strpos( $u['table'] ?? '', 'leads' ); } ) ) && 0 === count( $w->inserts ) );
$d = verify( array( 'source' => 'full_report', 'practitioner_id' => 0 ), array( lead( array( 'practitioner_user_id' => 0 ) ) ) );
check( 'U7 a ticket with practitioner 0 is not matched to practitioner 0 leads', null === pf( $d ) );

echo "── C. the clock ──\n";
$d = verify( array(), array( lead( array( 'age' => 599 ) ) ), 600 );
check( 'C1 saved 599 s ago, ticket 600 s old: given', is_array( $d['prefill_stage1'] ?? null ) );
$d = verify( array(), array( lead( array( 'age' => 700 ) ) ), 600 );
check( 'C2 saved 700 s ago, ticket 600 s old: not given', null === pf( $d ) );
$d = verify( array(), array( lead() ), 20 * 86400 );
check( 'C3 a ticket weeks old with a lead from the last two minutes: given', is_array( $d['prefill_stage1'] ?? null ) );
$d = verify( array(), array( lead() ), null );
check( 'C4 ticket age unreadable: not given', null === pf( $d ) );
$sql = implode( "\n", $GLOBALS['wpdb']->queries );
check( 'C5 the ticket age is read against the database\'s NOW(), never compared as a date with the lead\'s', false !== strpos( $sql, 'TIMESTAMPDIFF(SECOND, created_at, NOW())' ) );
done();
