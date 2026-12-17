<?php
/**
 * Plan 138 — the same free check sent again, ten minutes or more after its letter went out, sends the letter again.
 * Drives the REAL record_widget_lead() update branch against a fake wpdb holding one lead row.
 *
 * L1  same answers, letter sent 11 minutes ago: the sent stamp is cleared (the drain sends once)
 * L2  same answers, sent under 10 minutes ago, or still waiting: nothing changes
 * L3  different answers: cleared at once, as before
 * L4  status is never touched by this write (rejected stays rejected, confirmed and pending stay)
 *
 * Run:  php scenario-repeat-letter.php   (self-asserting, exit 0/1)
 */
error_reporting( E_ALL & ~E_DEPRECATED & ~E_WARNING & ~E_NOTICE );
require __DIR__ . '/../full-report/stubs.php';
load_sources();

class LeadRowWpdb extends FakeWpdb {
    public $row;   // the one stored lead: stage1_data (json), stage1_fired_at, status
    public function get_var( $sql ) {
        $this->queries[] = $sql;
        if ( false !== strpos( $sql, 'hdlv2_widget_leads' ) && 0 === strpos( ltrim( $sql ), 'SELECT id FROM' ) ) return $this->row ? 321 : null;
        if ( false !== strpos( $sql, 'SELECT stage1_data FROM' ) ) return $this->row['stage1_data'];
        return parent::get_var( $sql );
    }
    public function get_row( $sql, $output = "OBJECT" ) {
        if ( false !== strpos( $sql, 'hdlv2_widget_leads' ) && false !== strpos( $sql, 'stage1_fired_at' ) && 0 === strpos( ltrim( $sql ), 'SELECT stage1_data' ) ) {
            $this->queries[] = $sql;
            return (object) array( 'stage1_data' => $this->row['stage1_data'], 'stage1_fired_at' => $this->row['stage1_fired_at'] );
        }
        return parent::get_row( $sql );
    }
}
const ANS = array( 'q1_age' => 47, 'q1_sex' => 'female', 'q2a' => 3, 'q2b' => 'pear', 'q3' => 'b', 'q4' => 'c', 'q5' => 'a', 'q6' => 'd', 'q7' => 'b', 'q8' => 'a', 'q9' => 'e' );
function again( $fired_ago_seconds, $answers = ANS, $status = 'pending', $email = 'again@example.test' ) {
    global $wpdb;
    $wpdb = new LeadRowWpdb();
    $stamp = null === $fired_ago_seconds ? null : gmdate( 'Y-m-d H:i:s', time() - $fired_ago_seconds );
    $wpdb->row = array( 'stage1_data' => json_encode( ANS ), 'stage1_fired_at' => $stamp, 'status' => $status );
    $m = new ReflectionMethod( 'HDLV2_Widget_Config', 'record_widget_lead' );
    $m->setAccessible( true );
    $m->invoke( null, array( 'practitioner_id' => 206, 'visitor_name' => 'T', 'visitor_email' => $email, 'visitor_age' => 47, 'rate' => 1.02, 'stage1_data' => $answers ) );
    $upd = null;
    foreach ( $wpdb->updates as $u ) { if ( false !== strpos( $u['table'], 'hdlv2_widget_leads' ) ) $upd = $u['data']; }
    return array( $upd, $wpdb );
}
$cleared = function ( $upd ) { return is_array( $upd ) && array_key_exists( 'stage1_fired_at', $upd ) && null === $upd['stage1_fired_at']; };
$untouched = function ( $upd ) { return is_array( $upd ) && ! array_key_exists( 'stage1_fired_at', $upd ); };

echo "── L1 same answers, sent long enough ago ──\n";
list( $u ) = again( 11 * 60 );
check( 'L1.1 11 minutes ago: stamp cleared', $cleared( $u ) );
list( $u ) = again( 10 * 60 + 1 );
check( 'L1.2 just over 10 minutes: cleared', $cleared( $u ) );
list( $u ) = again( 3 * 86400 );
check( 'L1.3 three days ago: cleared', $cleared( $u ) );

echo "── L2 too soon, or still waiting ──\n";
list( $u ) = again( 2 * 60 );
check( 'L2.1 2 minutes ago: stamp not written', $untouched( $u ) );
list( $u ) = again( 10 * 60 - 5 );
check( 'L2.2 just under 10 minutes: not written', $untouched( $u ) );
list( $u ) = again( null );
check( 'L2.3 still waiting (null): not written, stays null', $untouched( $u ) );

echo "── L3 different answers ──\n";
list( $u ) = again( 30, array_merge( ANS, array( 'q3' => 'e' ) ) );
check( 'L3.1 sent 30 seconds ago, other answers: cleared at once', $cleared( $u ) );
list( $u ) = again( null, array_merge( ANS, array( 'q1_age' => 48 ) ) );
check( 'L3.2 waiting, other answers: cleared (null stays null)', $cleared( $u ) );

echo "── L4 status ──\n";
foreach ( array( 'rejected', 'confirmed', 'pending' ) as $st ) {
    list( $u, $w ) = again( 11 * 60, ANS, $st );
    check( "L4 $st: the write carries no status", is_array( $u ) && ! array_key_exists( 'status', $u ) && ! array_key_exists( 'rejected_at', $u ) );
    $touch = array_filter( $w->queries, function ( $q ) { return false !== strpos( $q, "SET status" ); } );
    check( "L4 $st: no status query (no invite, no requeue)", 0 === count( $touch ) );
}

echo "── S2 a cap on repeat letters: five a day to one address ──\n";
$GLOBALS['transients'] = array();
$sent = 0; for ( $i = 1; $i <= 7; $i++ ) { list( $u ) = again( 11 * 60, ANS, 'pending', 'capped@example.test' ); if ( $cleared( $u ) ) $sent++; }
check( 'S2.1 seven repeats to one address: five send, the sixth and seventh do not', 5 === $sent, "sent=$sent" );
list( $u ) = again( 11 * 60, ANS, 'pending', 'capped@example.test' );
check( 'S2.2 past the cap the write still goes through without the stamp', $untouched( $u ) && is_array( $u ) );
list( $u ) = again( 11 * 60, ANS, 'pending', 'CAPPED@example.test' );
check( 'S2.3 capitals are the same address', $untouched( $u ) );
list( $u ) = again( 11 * 60, ANS, 'pending', 'other@example.test' );
check( 'S2.4 another address is untouched by it', $cleared( $u ) );

echo "── one read ──\n";
list( , $w ) = again( 11 * 60 );
$reads = array_filter( $w->queries, function ( $q ) { return 0 === strpos( ltrim( $q ), 'SELECT stage1_data' ); } );
check( 'R1 the old answers and the old stamp come in one read', 1 === count( $reads ) && false !== strpos( reset( $reads ), 'stage1_fired_at' ) );
done();
