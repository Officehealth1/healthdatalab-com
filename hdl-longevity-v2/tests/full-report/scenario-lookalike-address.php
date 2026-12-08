<?php
/**
 * Plan 67 addendum 1 (BUILD 67) — a look-alike address is refused at the route's door. WordPress's cleaner deletes
 * the characters it does not allow ("bob@gmailé.com" becomes "bob@gmail.com"), so a ticket, a held ticket or a
 * Timeline found by the cleaned address would be someone else's while the shop mails its link to the address as
 * typed. This file uses WordPress 6.9.4's own sanitize_email (fixtures/wp-sanitize-email.php), not the suite's trim.
 *
 * Run:  php scenario-lookalike-address.php   (self-asserting, exit 0/1)
 */
require __DIR__ . '/fixtures/wp-sanitize-email.php';
require __DIR__ . '/../timeline-upgrade/stubs-tl.php';
tl_load();

/** The ticket table, plus one Stage 1 lead (bob@gmail.com, saved just now) for the "finished" read. */
class LaWpdb extends TlWpdb {
    public function get_row( $sql ) {
        if ( false !== strpos( $sql, 'hdlv2_widget_leads' ) && false !== strpos( $sql, 'rate_of_ageing' ) ) {
            $this->queries[] = $sql;
            return false !== strpos( $sql, "visitor_email = 'bob@gmail.com'" ) ? (object) array( 'id' => 77, 'rate_of_ageing' => 0.9 ) : null;
        }
        return parent::get_row( $sql );
    }
}
function la_fresh() {
    global $wpdb;
    $old = tl_fresh();
    $w = new LaWpdb();
    $w->config = $old->config;
    $wpdb = $w;
    $GLOBALS['options']['hdlv2_ff_one_report_per_person'] = '1';
    return $w;
}
function ask( $email, $product = 'full_report', $ref = 'cs_test_lookalike01' ) {
    $body = array( 'practitioner_id' => 122, 'email' => $email, 'name' => 'Bob', 'external_ref' => $ref, 'product' => $product );
    return HDL_Stage1_Ticket::handle( new FakeRequest( $body, array( 'X-HDL-Stage1-Ticket-Key' => 'k-test-key' ) ) );
}
function finished( $email ) {
    return HDL_Stage1_Ticket::handle_finished( new FakeRequest( array( 'practitioner_id' => 122, 'email' => $email ), array( 'X-HDL-Stage1-Ticket-Key' => 'k-test-key' ) ) );
}
function refused_for_email( $r ) {
    return $r instanceof WP_Error && 400 === status_of( $r ) && 'invalid_body' === code_of( $r ) && array( 'email' ) === ( $r->data['invalid_fields'] ?? null );
}
/** Any read or write of our own tables since the queries were last cleared. */
function db_touched( $w ) {
    foreach ( $w->queries as $q ) {
        if ( false !== strpos( $q, 'hdlv2_' ) ) return true;
    }
    return (bool) $w->inserts || (bool) $w->updates;
}
const LOOKALIKES = array( 'bob@gmailé.com', 'bobé@gmail.com', 'bob@g_mail.com' );

echo "── L0. the fixture is WordPress's cleaner ──\n";
check( 'L0.1 each look-alike cleans to bob@gmail.com and passes is_email', array( 'bob@gmail.com', 'bob@gmail.com', 'bob@gmail.com' ) === array_map( 'sanitize_email', LOOKALIKES ) && is_email( 'bob@gmail.com' ) );

echo "── L1. a look-alike is refused at the door, whatever the product ──\n";
$w = la_fresh();
$w->seed_ticket( array( 'client_email' => 'bob@gmail.com', 'status' => 'pending', 'external_ref' => 'cs_test_bobheld0001' ) );
foreach ( LOOKALIKES as $i => $e ) {
    $w->queries = array();
    check( 'L1.' . ( $i + 1 ) . " $e: 400 on the field email; nothing minted, matched or stamped", refused_for_email( ask( $e ) ) && ! db_touched( $w ) );
}
$all = true;
foreach ( array( 'stage1', 'challenge', 'timeline' ) as $p ) {
    $w->queries = array();
    $all = $all && refused_for_email( ask( 'bob@gmailé.com', $p ) ) && ! db_touched( $w );
}
check( 'L1.4 the same refusal for the Stage 1, challenge and Timeline products', $all );
check( 'L1.5 the held ticket is untouched', 'pending' === $w->tickets['cs_test_bobheld0001']->status && null === $w->tickets['cs_test_bobheld0001']->timeline_paid_ref );

echo "── L2. honest addresses go through ──\n";
$w = la_fresh();
$a = ask( '  Bob@Gmail.COM ', 'full_report', 'cs_test_plaincaps01' );
check( 'L2.1 a plain address in capitals, spaces around it: a ticket, as today', is_array( $a ) && isset( $a['token'] ) && empty( $a['already_owned'] ) );
check( 'L2.2 the answer names the ticket\'s own address', 'Bob@Gmail.COM' === ( $a['email'] ?? null ) );
$p = ask( 'bob@xn--gmail-fsa.com', 'full_report', 'cs_test_punycode001' );
check( 'L2.3 the punycode form is its own address: a new ticket under it, not bob@gmail.com\'s held one', is_array( $p ) && empty( $p['already_owned'] ) && 'bob@xn--gmail-fsa.com' === ( $p['email'] ?? null ) && $p['token'] !== $a['token'] );

echo "── L3. the selling site's \"finished\" question (the other cleaned address in the class) ──\n";
la_fresh();
check( 'L3.1 bob@gmail.com saved Stage 1 just now: yes', true === ( finished( 'bob@gmail.com' )['finished'] ?? null ) );
$no = true;
foreach ( LOOKALIKES as $e ) {
    $no = $no && array( 'finished' => false ) === finished( $e );
}
check( 'L3.2 a look-alike is told no, the same no as every other reason', $no );
done();
