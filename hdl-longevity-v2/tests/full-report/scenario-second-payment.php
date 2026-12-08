<?php
/**
 * Plan 67 (BUILD 67), F1 — a second Full Report payment by a person who already holds a Full Report ticket.
 * Switch hdlv2_ff_one_report_per_person on: no second ticket; the answer is the ticket they hold, with
 * already_owned true and timeline_added; one transaction that locks the practitioner's row first.
 * Switch absent or 0: today's mint, query for query. The REAL route, mint(), mint_full_report() on the
 * Timeline harness's ticket table.
 *
 * Run:  php scenario-second-payment.php   (self-asserting, exit 0/1)
 */
require __DIR__ . '/../timeline-upgrade/stubs-tl.php';
tl_load();

/** The Timeline table, plus: the "held ticket" read, a lead for (practitioner, e-mail), a failing insert. */
class SpWpdb extends TlWpdb {
    public $lead = null;
    public $fail_ticket_insert = false;
    public function get_row( $sql ) {
        if ( false !== strpos( $sql, 'hdlv2_widget_leads' ) && false !== strpos( $sql, 'visitor_email' ) && false === strpos( $sql, 'JOIN' ) ) {
            $this->queries[] = $sql;
            return $this->lead;
        }
        if ( false !== strpos( $sql, 'hdlv2_widget_invites' ) && false !== strpos( $sql, "status IN ('pending','opened','completed')" ) ) {
            $this->queries[] = $sql;
            return $this->held( $sql );
        }
        return parent::get_row( $sql );
    }
    public function get_var( $sql ) {
        if ( false !== strpos( $sql, 'FOR UPDATE' ) && false !== strpos( $sql, 'hdlv2_widget_leads' ) ) {
            $this->queries[] = $sql;
            return $this->lead ? $this->lead->status : null;
        }
        return parent::get_var( $sql );
    }
    public function insert( $table, $data, $format = null ) {
        if ( $this->fail_ticket_insert && substr( $table, -20 ) === 'hdlv2_widget_invites' ) {
            return false;
        }
        return parent::insert( $table, $data, $format );
    }
    /** Every clause the read must carry; a missing one finds nothing, so the cases below fail. */
    private function held( $sql ) {
        $need = array( '/practitioner_id = (\d+)/', "/LOWER\(client_email\) = '([^']*)'/", "/source = 'full_report'/", "/expires_at > '([^']*)'/", "/external_ref <> '([^']*)'/", '/ORDER BY id DESC/' );
        $m = array();
        foreach ( $need as $i => $re ) {
            if ( ! preg_match( $re, $sql, $hit ) ) return null;
            $m[ $i ] = $hit[1] ?? true;
        }
        $best = null;
        foreach ( $this->tickets as $t ) {
            if ( (int) $t->practitioner_id === (int) $m[0] && strtolower( $t->client_email ) === $m[1] && 'full_report' === $t->source
                && in_array( $t->status, array( 'pending', 'opened', 'completed' ), true ) && $t->expires_at > $m[3]
                && $t->external_ref !== $m[4] && ( ! $best || (int) $t->id > (int) $best->id ) ) {
                $best = $t;
            }
        }
        return $best;
    }
}

function sp_fresh( $switch = '1' ) {
    global $wpdb;
    $old = tl_fresh();
    $w = new SpWpdb();
    $w->config = $old->config;
    $wpdb = $w;
    if ( null !== $switch ) {
        $GLOBALS['options']['hdlv2_ff_one_report_per_person'] = $switch;
    }
    return $w;
}
function pay( $over = array() ) {
    $body = array_merge( array( 'practitioner_id' => 122, 'email' => 'fr1@example.test', 'name' => 'Fr One', 'external_ref' => 'cs_test_first0001', 'product' => 'full_report' ), $over );
    return HDL_Stage1_Ticket::handle( new FakeRequest( $body, array( 'X-HDL-Stage1-Ticket-Key' => 'k-test-key' ) ) );
}
function second( $over = array() ) { return pay( array_merge( array( 'external_ref' => 'cs_test_second002' ), $over ) ); }
function made( $w ) { return count( $w->inserts_into( 'hdlv2_widget_invites' ) ); }
function lead_row( $status, $invite_id = null ) {
    return (object) array(
        'id' => 640, 'practitioner_user_id' => 122, 'visitor_name' => 'Fr One', 'visitor_email' => 'fr1@example.test',
        'visitor_age' => 52, 'rate_of_ageing' => 1.04, 'stage1_data' => '{"q1_age":52,"q9":"b"}', 'status' => $status,
        'invite_id' => $invite_id, 'visitor_country' => '', 'visitor_region' => '',
    );
}
/** The position of the first query containing every needle, or -1. */
function at( $w, ...$needles ) {
    foreach ( $w->queries as $i => $q ) {
        $all = true;
        foreach ( $needles as $n ) { if ( false === strpos( $q, $n ) ) { $all = false; break; } }
        if ( $all ) return $i;
    }
    return -1;
}
// Addendum 1: every Full Report answer also names the ticket's address, so the shop mails its link only there.
const TODAY_KEYS = array( 'token', 'expires_at', 'idempotent', 'open_url', 'stage1_found', 'auto_confirmed', 'timeline_granted', 'email' );
const OWNED_KEYS = array( 'token', 'expires_at', 'idempotent', 'open_url', 'stage1_found', 'auto_confirmed', 'timeline_granted', 'email', 'already_owned', 'timeline_added' );
$LOG = tempnam( sys_get_temp_dir(), 'sp' );
ini_set( 'error_log', $LOG );
$log = function () use ( $LOG ) { return (string) file_get_contents( $LOG ); };

echo "── P1. switch absent: today's mint, query for query ──\n";
$w = sp_fresh( null );
$a = pay();
$b = second();
check( 'P1.1 a second payment makes a second ticket, as today', 2 === made( $w ) && $a['token'] !== $b['token'] );
check( 'P1.2 both answers carry exactly today\'s keys (and, addendum 1, the address)', array_keys( $a ) === TODAY_KEYS && array_keys( $b ) === TODAY_KEYS );
check( 'P1.3 no transaction, no lock, no read by e-mail', -1 === at( $w, 'START TRANSACTION' ) && -1 === at( $w, 'FOR UPDATE' ) && -1 === at( $w, 'LOWER(client_email)' ) );
$off_queries = $w->queries;
$w = sp_fresh( '0' );
pay();
second();
check( 'P1.4 switch "0" runs the very same queries as absent', $w->queries === $off_queries );

echo "── P2. switch on, a first purchase ──\n";
$w = sp_fresh();
$w->lead = lead_row( 'pending' );
$a = pay();
check( 'P2.1 one ticket, answer with exactly today\'s keys, not idempotent', 1 === made( $w ) && array_keys( $a ) === TODAY_KEYS && false === $a['idempotent'] );
check( 'P2.2 the lead is confirmed by it, as today', true === $a['stage1_found'] && true === $a['auto_confirmed'] );
$s = at( $w, 'START TRANSACTION' );
$l = at( $w, 'hdlv2_widget_config', 'FOR UPDATE' );
$h = at( $w, "status IN ('pending','opened','completed')" );
$c = at( $w, 'COMMIT' );
check( 'P2.3 S4: one transaction; the practitioner\'s row is locked first, then the held read, then COMMIT', $s >= 0 && $s < $l && $l < $h && $h < $c );
check( 'P2.4 the lock is on the practitioner of the sale', false !== strpos( $w->queries[ $l ], 'practitioner_user_id = 122' ) );
$s2 = array_keys( array_filter( $w->queries, function ( $q ) { return 'START TRANSACTION' === $q; } ) );
check( 'P2.5 the mint commits before the lead\'s own transaction opens (no nesting)', 2 === count( $s2 ) && $c < $s2[1] );

echo "── P3. switch on, the same payment again ──\n";
$n = made( $w );
$r = pay();
check( 'P3.1 same token, idempotent true, nothing made, today\'s keys', $r['token'] === $a['token'] && true === $r['idempotent'] && made( $w ) === $n && array_keys( $r ) === TODAY_KEYS );

echo "── P4. switch on, a second payment by the same person (S1) ──\n";
$w = sp_fresh();
$a = pay();
file_put_contents( $LOG, '' );
$b = second();
check( 'P4.1 no second ticket', 1 === made( $w ) );
check( 'P4.2 the answer is the ticket they hold: same token, same link', $b['token'] === $a['token'] && $b['open_url'] === $a['open_url'] && 'https://stby.example.test/rate-of-ageing-widget/?invite=' . $a['token'] === $b['open_url'] );
check( 'P4.3 already_owned true, timeline_added false, idempotent false, the two new keys last', true === $b['already_owned'] && false === $b['timeline_added'] && false === $b['idempotent'] && array_keys( $b ) === OWNED_KEYS );
check( 'P4.4 same end date as the ticket they hold', $b['expires_at'] === $a['expires_at'] );
$held = $w->tickets['cs_test_first0001'];
check( 'P4.5 one log line: the ticket\'s number and the last eight of the reference, never the e-mail', 1 === preg_match_all( '/second payment/', $log() ) && false !== strpos( $log(), 'ticket ' . $held->id ) && false !== strpos( $log(), 'cond002' ) && false === strpos( $log(), 'fr1@' ) && false === strpos( $log(), 'cs_test_second002' ) );
check( 'P4.6 the held read and the lock ran inside the transaction, then COMMIT, no ROLLBACK', at( $w, 'COMMIT' ) > at( $w, "status IN ('pending','opened','completed')" ) && -1 === at( $w, 'ROLLBACK' ) );

echo "── P5. the second payment asked three times (S2: Stripe, the thank-you page, a resend) ──\n";
$c = second();
$d = second();
check( 'P5.1 the same answer each time, still one ticket, nothing stamped', $b === $c && $c === $d && 1 === made( $w ) && ! $w->stamps );

echo "── P6. the second payment ticked the Timeline, they did not have it (S3) ──\n";
$w = sp_fresh();
$a = pay();
$w->tickets['cs_test_first0001']->timeline_paid_ref = null; // the Timeline is an upgrade: the first sale left it empty
$b = second( array( 'timeline' => true ) );
$held = $w->tickets['cs_test_first0001'];
check( 'P6.1 stamped once on the ticket they hold, with the second payment\'s reference', 'cs_test_second002' === $held->timeline_paid_ref && array( $held->id . '=cs_test_second002' ) === $w->stamps );
check( 'P6.2 timeline_added true, timeline_granted true, no ticket made', true === $b['timeline_added'] && true === $b['timeline_granted'] && true === $b['already_owned'] && 1 === made( $w ) );
$c = second( array( 'timeline' => true ) );
check( 'P6.3 asked again: the same answer, nothing more written (S2)', $b === $c && 1 === count( $w->stamps ) );
$w->seed_ticket( array( 'client_email' => 'fr1@example.test', 'status' => 'pending', 'expires_at' => '2030-01-01 00:00:00', 'external_ref' => 'fam:9:9', 'timeline_paid_ref' => 'included' ) );
$e = second( array( 'timeline' => true ) );
check( 'P6.4 a newer ticket of theirs since: the repeat still finds its own stamp, timeline_added true (review W1)', true === $e['timeline_added'] && 1 === count( $w->stamps ) );

echo "── P7. the second payment ticked the Timeline, they had it already ──\n";
foreach ( array( 'included' => 'included with the Full Report', 'cs_test_first0001' => 'bought with the first payment' ) as $stamp => $why ) {
    $w = sp_fresh();
    pay();
    $w->tickets['cs_test_first0001']->timeline_paid_ref = $stamp;
    $b = second( array( 'timeline' => true ) );
    check( "P7 ($why): nothing written, timeline_added false, timeline_granted true", ! $w->stamps && false === $b['timeline_added'] && true === $b['timeline_granted'] && $stamp === $w->tickets['cs_test_first0001']->timeline_paid_ref );
}
$w = sp_fresh();
$old = $w->seed_ticket( array( 'client_email' => 'fr1@example.test', 'status' => 'expired', 'expires_at' => '2026-01-01 00:00:00', 'external_ref' => 'cs_test_old00001', 'timeline_paid_ref' => 'cs_test_old00001' ) );
pay();
$w->tickets['cs_test_first0001']->timeline_paid_ref = null;
$b = second( array( 'timeline' => true ) );
check( 'P7.3 the Timeline on an older, ended ticket of theirs: nothing written, timeline_added false, granted true', ! $w->stamps && false === $b['timeline_added'] && true === $b['timeline_granted'] );

echo "── P8. honest second purchases still make a ticket (S6) ──\n";
$cases = array(
    'P8.1 first ticket ended (expired)'           => array( 'status' => 'expired' ),
    'P8.2 first ticket past its date'             => array( 'expires_at' => '2026-01-01 00:00:00' ),
    'P8.3 first ticket revoked (client deleted)'  => array( 'status' => 'revoked' ),
    'P8.4 first ticket of another practitioner'   => array( 'practitioner_id' => 206 ),
);
foreach ( $cases as $label => $over ) {
    $w = sp_fresh();
    $w->seed_ticket( array_merge( array( 'client_email' => 'fr1@example.test', 'status' => 'pending', 'expires_at' => '2030-01-01 00:00:00', 'external_ref' => 'cs_test_first0001' ), $over ) );
    $r = second();
    check( "$label → a new ticket, today's answer", 1 === made( $w ) && array_keys( $r ) === TODAY_KEYS && false === $r['idempotent'] );
}
$w = sp_fresh();
pay();
$r = second( array( 'email' => 'other@example.test', 'name' => 'Other' ) );
check( 'P8.5 another e-mail → a new ticket, today\'s answer', 2 === made( $w ) && array_keys( $r ) === TODAY_KEYS );

echo "── P9. what counts as a ticket they hold ──\n";
$w = sp_fresh();
pay();
$r = second( array( 'email' => 'FR1@Example.TEST' ) );
check( 'P9.1 capitals in the e-mail → already owned', 1 === made( $w ) && true === ( $r['already_owned'] ?? null ) );
check( 'P9.1b the answer names the held ticket\'s address as stored, not the one sent (addendum 1)', 'fr1@example.test' === ( $r['email'] ?? null ) );
$w = sp_fresh();
$t = $w->seed_ticket( array( 'client_email' => 'fr1@example.test', 'status' => 'completed', 'expires_at' => '2030-01-01 00:00:00', 'external_ref' => 'cs_test_first0001' ) );
$r = second();
check( 'P9.2 a used (completed) ticket still in date still signs them in → already owned', 0 === made( $w ) && $t->token === $r['token'] && true === $r['already_owned'] );
$w = sp_fresh();
$t = $w->seed_ticket( array( 'client_email' => 'fr1@example.test', 'status' => 'pending', 'expires_at' => '2030-01-01 00:00:00', 'external_ref' => 'fam:4:1' ) );
$r = second();
check( 'P9.3 a family seat (a reference that is not a payment) → already owned', 0 === made( $w ) && $t->token === $r['token'] && true === $r['already_owned'] );
$w = sp_fresh();
$t45 = $w->seed_ticket( array( 'client_email' => 'fr1@example.test', 'status' => 'pending', 'expires_at' => '2030-01-01 00:00:00', 'external_ref' => 'cs_test_t45' ) );
$t47 = $w->seed_ticket( array( 'client_email' => 'fr1@example.test', 'status' => 'pending', 'expires_at' => '2030-01-01 00:00:00', 'external_ref' => 'cs_test_t47' ) );
$r = pay( array( 'external_ref' => 'cs_test_t47' ) );
check( 'P9.4 two tickets from before the switch: a repeat of the second one\'s payment answers its own ticket, idempotent, today\'s keys', $t47->token === $r['token'] && true === $r['idempotent'] && array_keys( $r ) === TODAY_KEYS && 0 === made( $w ) );
$r = second();
check( 'P9.5 a third payment then answers the newest ticket they hold', $t47->token === $r['token'] && true === $r['already_owned'] );

echo "── P10. failure ──\n";
$w = sp_fresh();
$w->fail_ticket_insert = true;
$r = pay();
check( 'P10.1 the ticket cannot be saved → 500 mint_failed, ROLLBACK, no COMMIT (Stripe sends again)', 500 === status_of( $r ) && 'mint_failed' === code_of( $r ) && at( $w, 'ROLLBACK' ) > at( $w, 'FOR UPDATE' ) && -1 === at( $w, 'COMMIT' ) );
$w = sp_fresh();
$w->config = null;
$r = pay();
check( 'P10.2 no widget row for the practitioner → 409 not_paid_mode as today, ROLLBACK', 409 === status_of( $r ) && 'not_paid_mode' === code_of( $r ) && at( $w, 'ROLLBACK' ) >= 0 && -1 === at( $w, 'COMMIT' ) );

echo "── P11. other kinds of ticket never take the new path ──\n";
$w = sp_fresh();
$w->config->access_mode = 'paid';
HDL_Stage1_Ticket::mint( 122, 'fr1@example.test', 'S1', 'cs_test_s1aaaaaa', 90, 'paid_stage1' );
HDL_Stage1_Ticket::mint( 122, 'fr1@example.test', 'S1', 'cs_test_s1bbbbbb', 90, 'paid_stage1' );
HDL_Stage1_Ticket::mint( 122, 'fr1@example.test', 'Ch', 'cs_test_chaaaaaa', 90, 'challenge' );
check( 'P11.1 Stage 1 and challenge tickets: no transaction, no read by e-mail, one ticket each', 3 === made( $w ) && -1 === at( $w, 'START TRANSACTION' ) && -1 === at( $w, 'LOWER(client_email)' ) );
$w = sp_fresh();
pay();
$n = count( $w->queries );
HDL_Stage1_Ticket::mint( 122, 'fr1@example.test', 'Fr One', 'fam:4:1', 90, 'full_report' );
check( 'P11.2 a family pack seat is not a payment: today\'s mint (take_seat keeps its own "already theirs" read)', 2 === made( $w ) && -1 === at( (object) array( 'queries' => array_slice( $w->queries, $n ) ), 'START TRANSACTION' ) );

echo "── P12. the switch has one reader ──\n";
$src = file_get_contents( __DIR__ . '/../../includes/security/class-hdl-stage1-ticket.php' );
check( 'P12.1 hdlv2_ff_one_report_per_person is named once in the class', 1 === substr_count( $src, 'hdlv2_ff_one_report_per_person' ) );
$named = array();
$files = new RecursiveIteratorIterator( new RecursiveDirectoryIterator( __DIR__ . '/../../includes', FilesystemIterator::SKIP_DOTS ) );
foreach ( array_merge( iterator_to_array( $files, false ), array( new SplFileInfo( __DIR__ . '/../../hdl-longevity-v2.php' ) ) ) as $f ) {
    if ( 'php' === $f->getExtension() && false !== strpos( (string) file_get_contents( $f->getPathname() ), 'hdlv2_ff_one_report_per_person' ) ) {
        $named[] = $f->getFilename();
    }
}
check( 'P12.2 and nowhere else in the plugin', array( 'class-hdl-stage1-ticket.php' ) === $named );
@unlink( $LOG );
done();
