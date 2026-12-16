<?php
/**
 * Plan 71 (BUILD 71) — POST /hdl/v1/full-report-holder against the REAL HDL_Stage1_Ticket::handle_holder(). The
 * selling site asks whether a visitor to its Full Report page already holds a live Full Report ticket, with proof:
 * the inbox pass of their own results e-mail for that address (24 hours), or the checkout id their own paid browser
 * kept. Door as the other routes: key, switch hdlv2_ff_full_report_holder, its own rate bucket. Every refusal and
 * every "no" is { holds: false }. With send: true the held link is handed over once in 15 minutes per ticket.
 * The address check uses WordPress 6.9.4's own sanitize_email (fixtures/wp-sanitize-email.php).
 *
 * Run:  php scenario-full-report-holder.php   (self-asserting, exit 0/1)
 */
require __DIR__ . '/fixtures/wp-sanitize-email.php';
require __DIR__ . '/../timeline-upgrade/stubs-tl.php';
function wp_salt( $scheme = 'auth' ) { return 'salt-one-for-tests'; }
function hdlv2_is_staff_account( $user_id ) { return in_array( (int) $user_id, $GLOBALS['staff_ids'] ?? array(), true ); }
tl_load();

/** The ticket table, answering the held read as plan 67's suite does. */
class HoWpdb extends TlWpdb {
    public function get_row( $sql ) {
        if ( false !== strpos( $sql, 'hdlv2_widget_invites' ) && false !== strpos( $sql, "status IN ('pending','opened','completed')" ) ) {
            $this->queries[] = $sql;
            return $this->held( $sql );
        }
        return parent::get_row( $sql );
    }
}
function ho_fresh( $switch = '1' ) {
    global $wpdb;
    $old = tl_fresh();
    $w = new HoWpdb();
    $w->config = $old->config;
    $wpdb = $w;
    if ( null !== $switch ) {
        $GLOBALS['options']['hdlv2_ff_full_report_holder'] = $switch;
    }
    $GLOBALS['staff_ids']   = array();
    $GLOBALS['email_users'] = array();
    return $w;
}
const PRAC  = 122;
const EMAIL = 'holder@example.test';
function pass_for( $email, $ago = 0 ) { return HDLV2_Offer::inbox_pass( $email, PRAC, time() - $ago ); }
function holder( $body, $key = 'k-test-key' ) {
    $headers = null === $key ? array() : array( 'X-HDL-Stage1-Ticket-Key' => $key );
    return HDL_Stage1_Ticket::handle_holder( new FakeRequest( array_merge( array( 'practitioner_id' => PRAC ), $body ), $headers ) );
}
function by_pass( $over = array() ) { return holder( array_merge( array( 'email' => EMAIL, 'own' => pass_for( EMAIL ) ), $over ) ); }
function by_ref( $ref, $over = array() ) { return holder( array_merge( array( 'external_ref' => $ref ), $over ) ); }
function seed( $w, $over = array() ) {
    return $w->seed_ticket( array_merge( array( 'client_email' => EMAIL, 'client_name' => 'Hal Holder', 'status' => 'pending', 'external_ref' => 'cs_test_holder0001' ), $over ) );
}
function data_of( $r ) { return $r instanceof WP_REST_Response ? $r->get_data() : $r; }
const NO   = array( 'holds' => false );
const YES  = array( 'holds' => true );
const SENT_KEYS = array( 'holds', 'token', 'expires_at', 'email', 'name', 'open_url' );
$LOG = tempnam( sys_get_temp_dir(), 'ho' );
ini_set( 'error_log', $LOG );
$log = function () use ( $LOG ) { return (string) file_get_contents( $LOG ); };

echo "── H1. the door ──\n";
$w = ho_fresh();
seed( $w );
check( 'H1.1 no key → 401', 401 === status_of( holder( array( 'email' => EMAIL, 'own' => pass_for( EMAIL ) ), null ) ) );
check( 'H1.2 a wrong key → 401', 401 === status_of( holder( array( 'email' => EMAIL, 'own' => pass_for( EMAIL ) ), 'nope' ) ) );
$w = ho_fresh( null );
seed( $w );
$q = count( $w->queries );
$r = by_pass();
// Review finding 2: off is "not here", not "no", so the shop answers unsure and a paying browser keeps its mark.
check( 'H1.3 switch absent → 503 (the keyed caller hears "not enabled"), nothing read', 503 === status_of( $r ) && 'not_enabled' === code_of( $r ) && count( $w->queries ) === $q );
$w = ho_fresh( '0' );
seed( $w );
check( 'H1.4 switch "0" → 503', 503 === status_of( by_pass() ) );

echo "── H2. proof by the inbox pass ──\n";
$w = ho_fresh();
$t = seed( $w );
check( 'H2.1 a fresh pass for the address of a live ticket → holds true, nothing else', YES === data_of( by_pass() ) );
check( 'H2.2 no proof at all → holds false', NO === data_of( holder( array() ) ) );
check( 'H2.3 an address without a pass → holds false', NO === data_of( holder( array( 'email' => EMAIL ) ) ) );
check( 'H2.4 a pass without an address → holds false', NO === data_of( holder( array( 'own' => pass_for( EMAIL ) ) ) ) );
check( 'H2.5 a wrong pass (right shape) → holds false', NO === data_of( by_pass( array( 'own' => time() . '.' . str_repeat( 'a', 64 ) ) ) ) );
check( 'H2.6 a pass made for another address → holds false', NO === data_of( by_pass( array( 'own' => pass_for( 'someone@example.test' ) ) ) ) );
check( 'H2.7 a pass 31 days old (plan 127: they live 30) → holds false', NO === data_of( by_pass( array( 'own' => pass_for( EMAIL, 31 * DAY_IN_SECONDS ) ) ) ) );
check( 'H2.8 a pass 23 hours old → holds true', YES === data_of( by_pass( array( 'own' => pass_for( EMAIL, 23 * HOUR_IN_SECONDS ) ) ) ) );
check( 'H2.9 the browser pass (b…) is not proof here → holds false', NO === data_of( by_pass( array( 'own' => 'b' . pass_for( EMAIL ) ) ) ) );
check( 'H2.10 a pass for another practitioner → holds false', NO === data_of( by_pass( array( 'own' => HDLV2_Offer::inbox_pass( EMAIL, 206 ) ) ) ) );
check( 'H2.11 capitals in the address, pass for it → holds true', YES === data_of( by_pass( array( 'email' => 'Holder@Example.TEST', 'own' => pass_for( 'Holder@Example.TEST' ) ) ) ) );
file_put_contents( $LOG, '' );
$look = 'holder@examplé.test'; // WordPress's cleaner makes it holder@example.test
check( 'H2.12 a look-alike address, even with a pass made for it → holds false', NO === data_of( by_pass( array( 'email' => $look, 'own' => pass_for( $look ) ) ) ) );
check( 'H2.13 … and the log says why by code only', false !== strpos( $log(), '[HDL full-report-holder] no email' ) && false === strpos( $log(), 'holder@' ) );
check( 'H2.14 a body field of the wrong type → holds false', NO === data_of( by_pass( array( 'email' => array( EMAIL ) ) ) ) && NO === data_of( by_pass( array( 'own' => array( 1 ) ) ) ) );

echo "── H3. which tickets count ──\n";
foreach ( array( 'pending', 'opened', 'completed' ) as $status ) {
    $w = ho_fresh();
    seed( $w, array( 'status' => $status ) );
    check( "H3 a $status ticket in date → holds true", YES === data_of( by_pass() ) );
}
foreach ( array( 'H3.4 an expired ticket' => array( 'status' => 'expired' ), 'H3.5 a ticket past its date' => array( 'expires_at' => '2026-01-01 00:00:00' ),
                 'H3.6 a revoked ticket (client deleted)' => array( 'status' => 'revoked' ), 'H3.7 another practitioner\'s ticket' => array( 'practitioner_id' => 206 ),
                 'H3.8 a Stage 1 ticket' => array( 'source' => 'paid_stage1' ) ) as $label => $over ) {
    $w = ho_fresh();
    seed( $w, $over );
    check( "$label → holds false", NO === data_of( by_pass() ) );
}
$w = ho_fresh();
check( 'H3.9 no ticket at all → holds false (the same answer as a refusal)', NO === data_of( by_pass() ) );
$w = ho_fresh();
seed( $w );
$GLOBALS['email_users'][ EMAIL ] = 77;
$GLOBALS['staff_ids'] = array( 77 );
check( 'H3.10 the address is a staff account → holds false', NO === data_of( by_pass() ) );

echo "── H4. proof by the checkout id the paying browser kept ──\n";
$w = ho_fresh();
seed( $w );
check( 'H4.1 a known checkout id of a live ticket → holds true', YES === data_of( by_ref( 'cs_test_holder0001' ) ) );
check( 'H4.2 an unknown checkout id → holds false', NO === data_of( by_ref( 'cs_test_unknown0001' ) ) );
check( 'H4.3 another practitioner asks with it → holds false', NO === data_of( holder( array( 'external_ref' => 'cs_test_holder0001', 'practitioner_id' => 206 ) ) ) );
check( 'H4.4 a reference that is not a checkout (a family seat) → holds false', NO === data_of( by_ref( 'fam:4:1' ) ) );
check( 'H4.5 a bad shape → holds false', NO === data_of( by_ref( "cs_test_x' OR 1=1" ) ) && NO === data_of( by_ref( 'cs_' . str_repeat( 'a', 200 ) ) ) && NO === data_of( by_ref( array( 'cs_test_holder0001' ) ) ) );
foreach ( array( 'H4.6 its ticket expired' => array( 'status' => 'expired' ), 'H4.7 its ticket revoked' => array( 'status' => 'revoked' ), 'H4.8 its ticket past its date' => array( 'expires_at' => '2026-01-01 00:00:00' ) ) as $label => $over ) {
    $w = ho_fresh();
    seed( $w, $over );
    check( "$label, nothing else held → holds false", NO === data_of( by_ref( 'cs_test_holder0001' ) ) );
}
$w = ho_fresh();
seed( $w, array( 'status' => 'expired' ) );
$newer = seed( $w, array( 'external_ref' => 'cs_test_holder0002' ) );
check( 'H4.9 its ticket ended, the same person holds a newer live one → holds true (the person, not the row)', YES === data_of( by_ref( 'cs_test_holder0001' ) ) );
$s = data_of( by_ref( 'cs_test_holder0001', array( 'send' => true ) ) );
check( 'H4.10 … and send hands over the live ticket\'s link, never the ended one\'s', ( $s['token'] ?? '' ) === $newer->token );

$w = ho_fresh();
seed( $w );
check( 'H4.11 a checkout id with its own address (any capitals) → holds true', YES === data_of( by_ref( 'cs_test_holder0001', array( 'email' => 'Holder@Example.test' ) ) ) );
check( 'H4.12 a checkout id with another address (a shared browser) → holds false', NO === data_of( by_ref( 'cs_test_holder0001', array( 'email' => 'someone@example.test' ) ) ) );
check( 'H4.13 a checkout id with a look-alike address → holds false', NO === data_of( by_ref( 'cs_test_holder0001', array( 'email' => 'holder@examplé.test' ) ) ) );
check( 'H4.14 a checkout id with an address of the wrong type → holds false', NO === data_of( by_ref( 'cs_test_holder0001', array( 'email' => array( EMAIL ) ) ) ) );

echo "── H5. send: the held link, once in 15 minutes per ticket ──\n";
$w = ho_fresh();
$t = seed( $w );
$a = data_of( by_pass() );
check( 'H5.1 without send: no token, no address, no name', YES === $a );
file_put_contents( $LOG, '' );
$s = data_of( by_pass( array( 'send' => true ) ) );
check( 'H5.2 the first send: exactly the six keys', array_keys( (array) $s ) === SENT_KEYS );
check( 'H5.3 the token, address and name are the ticket\'s own', true === $s['holds'] && $t->token === $s['token'] && EMAIL === $s['email'] && 'Hal Holder' === $s['name'] );
check( 'H5.4 the link is the ticket\'s own sign-in link (auto-confirm on)', 'https://stby.example.test/rate-of-ageing-widget/?invite=' . $t->token === $s['open_url'] );
check( 'H5.5 expires_at in ISO 8601 UTC', '2030-01-01T00:00:00+00:00' === $s['expires_at'] );
$s2 = data_of( by_pass( array( 'send' => true ) ) );
check( 'H5.6 a second send in the window: sent_recently, no token', array( 'holds' => true, 'sent_recently' => true ) === $s2 );
$s3 = data_of( by_ref( 'cs_test_holder0001', array( 'send' => true ) ) );
check( 'H5.7 the window is per ticket, whichever proof asks', array( 'holds' => true, 'sent_recently' => true ) === $s3 );
check( 'H5.8 the log names the ticket number only, never the token, address or pass', false !== strpos( $log(), 'sent invite=' . $t->id ) && false === strpos( $log(), $t->token ) && false === strpos( $log(), 'holder@' ) && false === strpos( $log(), 'cs_test_holder' ) );
$other = seed( $w, array( 'client_email' => 'other@example.test', 'external_ref' => 'cs_test_other0001' ) );
$o = data_of( holder( array( 'email' => 'other@example.test', 'own' => pass_for( 'other@example.test' ), 'send' => true ) ) );
check( 'H5.9 another ticket has its own window', $other->token === ( $o['token'] ?? '' ) );
foreach ( array_keys( $GLOBALS['transients'] ) as $k ) {
    if ( 0 === strpos( $k, 'hdlv2_holder_sent_' ) ) unset( $GLOBALS['transients'][ $k ] );
}
check( 'H5.10 the window over: the token again', $t->token === ( data_of( by_pass( array( 'send' => true ) ) )['token'] ?? '' ) );
check( 'H5.11 send: false or "true" (a string) is not a send', YES === data_of( by_pass( array( 'send' => false ) ) ) && YES === data_of( by_pass( array( 'send' => 'true' ) ) ) );
$w = ho_fresh();
$t = seed( $w );
$GLOBALS['options']['hdlv2_full_report_auto_confirm'] = 0;
$s = data_of( by_pass( array( 'send' => true ) ) );
check( 'H5.12 auto-confirm off (the practitioner sends the link): open_url null, as the purchase answer', array_key_exists( 'open_url', $s ) && null === $s['open_url'] );
check( 'H5.12b … and no window is spent: nothing was sendable (review finding 1)', ! array_filter( array_keys( $GLOBALS['transients'] ), function ( $k ) { return 0 === strpos( $k, 'hdlv2_holder_sent_' ); } ) );
$w = ho_fresh();
check( 'H5.13 send with no ticket held → holds false, nothing set', NO === data_of( by_pass( array( 'send' => true ) ) ) && ! array_filter( array_keys( $GLOBALS['transients'] ), function ( $k ) { return 0 === strpos( $k, 'hdlv2_holder_sent_' ); } ) );

echo "── H6. the two rate buckets apart ──\n";
$w = ho_fresh();
seed( $w );
$last = null;
for ( $i = 0; $i < 120; $i++ ) { $last = by_pass(); }
check( 'H6.1 the 120th ask in the hour still answers', YES === data_of( $last ) );
$r = by_pass();
check( 'H6.2 the 121st → 429 with Retry-After, as the other routes give it', 429 === status_of( $r ) && 'rate_limited' === ( $r->data['code'] ?? '' ) && isset( $r->headers['Retry-After'] ) );
$m = HDL_Stage1_Ticket::handle( new FakeRequest( array( 'practitioner_id' => PRAC, 'email' => 'new@example.test', 'name' => 'New', 'external_ref' => 'cs_test_newbuyer01', 'product' => 'full_report' ), array( 'X-HDL-Stage1-Ticket-Key' => 'k-test-key' ) ) );
check( 'H6.3 the ticket route still mints: the holder never touches its bucket', 200 === status_of( $m ) && isset( $m['token'] ) );
$hb = HDLV2_Rate_Limiter::bucket_key( array( 'full-report-holder', '0.0.0.0' ) );
$tb = HDLV2_Rate_Limiter::bucket_key( array( 'stage1-ticket', '0.0.0.0' ) );
check( 'H6.4 two buckets: the holder\'s at 121, the ticket route\'s at 1', 121 === ( $GLOBALS['transients'][ $hb ]['count'] ?? 0 ) && 1 === ( $GLOBALS['transients'][ $tb ]['count'] ?? 0 ) );

echo "── H8. S5: the ticket route answers and queries alike with this switch on or off ──\n";
$mint_twice = function ( $holder, $one_report ) {
    $w = ho_fresh( $holder );
    $GLOBALS['options']['hdlv2_ff_one_report_per_person'] = $one_report;
    $pay = function ( $ref ) {
        return HDL_Stage1_Ticket::handle( new FakeRequest( array( 'practitioner_id' => PRAC, 'email' => EMAIL, 'name' => 'Hal', 'external_ref' => $ref, 'product' => 'full_report' ), array( 'X-HDL-Stage1-Ticket-Key' => 'k-test-key' ) ) );
    };
    $a = $pay( 'cs_test_s5first01' );
    $b = $pay( 'cs_test_s5second1' );
    $shape = function ( $r ) { unset( $r['token'], $r['open_url'], $r['expires_at'] ); return $r; };
    $plain = preg_replace( array( '/[a-f0-9]{64}/', "/'\d{4}-\d\d-\d\d \d\d:\d\d:\d\d'/" ), array( 'TOKEN', 'DATE' ), $w->queries );
    return array( $shape( $a ), $shape( $b ), $a['token'] === $b['token'], count( $w->inserts_into( 'hdlv2_widget_invites' ) ), $plain );
};
foreach ( array( '1' => 'one report per person on', '0' => 'one report per person off' ) as $one => $label ) {
    check( "H8 ($label): holder switch on = off, answer for answer and query for query", $mint_twice( '1', $one ) === $mint_twice( null, $one ) );
}

echo "── H7. the switch and the route have one reader ──\n";
$src = file_get_contents( __DIR__ . '/../../includes/security/class-hdl-stage1-ticket.php' );
check( 'H7.1 hdlv2_ff_full_report_holder is named once in the class', 1 === substr_count( $src, 'hdlv2_ff_full_report_holder' ) );
$named = array();
$files = new RecursiveIteratorIterator( new RecursiveDirectoryIterator( __DIR__ . '/../../includes', FilesystemIterator::SKIP_DOTS ) );
foreach ( array_merge( iterator_to_array( $files, false ), array( new SplFileInfo( __DIR__ . '/../../hdl-longevity-v2.php' ) ) ) as $f ) {
    if ( 'php' === $f->getExtension() && false !== strpos( (string) file_get_contents( $f->getPathname() ), 'hdlv2_ff_full_report_holder' ) ) {
        $named[] = $f->getFilename();
    }
}
check( 'H7.2 and nowhere else in the plugin', array( 'class-hdl-stage1-ticket.php' ) === $named );
check( 'H7.3 the held read is written once (mint and the holder share it)', 1 === substr_count( $src, "status IN ('pending','opened','completed')" ) );
@unlink( $LOG );
done();
