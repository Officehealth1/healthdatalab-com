<?php
/**
 * v0.49.41 (plan 127) — after paying, the next page opens by itself. Drives the REAL HDL_Stage1_Ticket::handle_open(),
 * HDLV2_Offer::email_only_keys(), and the real confirm path (confirm_lead_for_purchase → complete_signup) against a fake
 * wpdb that answers each query by the clauses the code writes.
 *
 * L  the letter's buy links (switch hdlv2_ff_letter_via_shop) and the inbox pass's 30 days
 * S  "start": a buyer with no Stage 1 asks with no pass, once, only for an address nobody holds anything under
 * F  the browser pass over a lead saved AFTER the ticket: confirmed by this purchase only when the address is still
 *    nobody's; a 60 minute first-time lock; a browser key, never the invite link or the form's own token
 *
 * Run:  php scenario-first-road.php   (self-asserting, exit 0/1)
 */
error_reporting( E_ALL & ~E_DEPRECATED & ~E_WARNING & ~E_NOTICE );
require __DIR__ . '/../full-report/stubs.php';
function wp_salt( $scheme = 'auth' ) { return 'salt-one-for-tests'; }
function hdlv2_is_staff_account( $user_id ) { return in_array( (int) $user_id, $GLOBALS['staff_ids'] ?? array(), true ); }
load_sources();
$LOG = tempnam( sys_get_temp_dir(), 'hdlv2-firstroad-log' );
ini_set( 'log_errors', '1' );
ini_set( 'error_log', $LOG );
define( 'HDL_STAGE1_TICKET_KEY', 'k-test-key' );

const REF   = 'cs_test_firstroad000000000001';
const EMAIL = 'newbuyer+127@example.test';
const PRAC  = 206;
const LEAD  = 2601;

class FirstRoadWpdb extends FakeWpdb {
    public $users = 'wp_users';
    public $registered_ago = array();
    public $leads = array();      // id → row
    public $other_tickets = 0;    // other tickets under the same address
    public $forms = array();
    public $claim_minutes = array();
    public $swap_on_read = 0;     // S4: on this read of the lead, a stranger's answers replace the row's
    private $lead_reads = 0;
    public function get_row( $sql ) {
        if ( false !== strpos( $sql, 'hdlv2_widget_leads' ) ) {
            $this->queries[] = $sql;
            if ( ! preg_match( '/practitioner_user_id = (\d+)/', $sql, $p ) || ! preg_match( "/visitor_email = '([^']*)'/", $sql, $e ) || false === strpos( $sql, 'ORDER BY id DESC' ) ) return null;
            $best = null;
            foreach ( $this->leads as $l ) {
                if ( (int) $l->practitioner_user_id === (int) $p[1] && 0 === strcasecmp( $l->visitor_email, $e[1] ) && ( ! $best || $l->id > $best->id ) ) $best = $l;
            }
            if ( $best && $this->swap_on_read && ++$this->lead_reads === $this->swap_on_read ) { $best->stage1_data = json_encode( array( 'q1_age' => 61, 'q1_sex' => 'female', 'q9' => 'z' ) ); $best->visitor_name = 'A Stranger'; }
            return $best ? clone $best : null;
        }
        if ( false !== strpos( $sql, 'hdlv2_form_progress' ) ) {
            $this->queries[] = $sql;
            foreach ( array_reverse( $this->forms ) as $f ) {
                if ( preg_match( '/client_user_id = (\d+)/', $sql, $c ) && (int) $c[1] === $f['client_user_id'] ) return (object) array( 'id' => 371, 'token' => $f['token'], 'stage1_data' => $f['stage1_data'] ?? answers(), 'client_name' => $f['client_name'] ?? 'New Buyer' );
            }
            return null;
        }
        return parent::get_row( $sql );
    }
    private function ticket_by_id( $id ) { foreach ( $this->tickets as $t ) { if ( (int) $t->id === (int) $id ) return $t; } return null; }
    public function get_var( $sql ) {
        $this->queries[] = $sql;
        if ( false !== strpos( $sql, 'FOR UPDATE' ) ) { foreach ( $this->leads as $l ) { if ( false !== strpos( $sql, 'id = ' . $l->id ) ) return $l->status; } return null; }
        if ( false !== strpos( $sql, 'FROM wp_users u' ) && preg_match( '/u\.ID = (\d+)/', $sql, $m ) && preg_match( '/t\.id = (\d+)/', $sql, $t ) ) {
            $ago = $this->registered_ago[ (int) $m[1] ] ?? null;
            $row = $this->ticket_by_id( $t[1] );
            if ( null === $ago || ! $row ) return null;
            return ( false !== strpos( $sql, 'TIMESTAMPDIFF(SECOND, u.user_registered, UTC_TIMESTAMP()) <= TIMESTAMPDIFF(SECOND, t.created_at, NOW()) + 5' ) && $ago <= $row->made_ago + 5 && $ago <= 20 * 60 ) ? '1' : null;
        }
        if ( 0 === strpos( $sql, 'SELECT 1 FROM wp_hdlv2_widget_invites WHERE id = ' ) && preg_match( '/id = (\d+)/', $sql, $m ) ) {
            $row = $this->ticket_by_id( $m[1] );
            return $row && false !== strpos( $sql, "status = 'pending'" ) && 'pending' === $row->status && false !== strpos( $sql, 'created_at >= NOW() - INTERVAL 15 MINUTE' ) && $row->made_ago <= 15 * 60 ? '1' : null;
        }
        if ( 0 === strpos( $sql, 'SELECT TIMESTAMPDIFF(SECOND, created_at, NOW()) FROM wp_hdlv2_widget_invites' ) && preg_match( '/id = (\d+)/', $sql, $m ) ) {
            $row = $this->ticket_by_id( $m[1] );
            return $row ? (string) $row->made_ago : null;
        }
        if ( 0 === strpos( $sql, 'SELECT COUNT(*) FROM wp_hdlv2_widget_invites WHERE LOWER(client_email)' ) ) return (string) $this->other_tickets;
        if ( 0 === strpos( $sql, 'SELECT COUNT(*) FROM wp_hdlv2_widget_leads WHERE LOWER(visitor_email)' ) && preg_match( "/= '([^']*)' AND id <> (\d+)/", $sql, $m ) ) {
            $n = 0;
            foreach ( $this->leads as $l ) { if ( 0 === strcasecmp( $l->visitor_email, $m[1] ) && (int) $l->id !== (int) $m[2] ) $n++; }
            return (string) $n;
        }
        return null;
    }
    public function insert( $table, $data, $format = null ) {
        $r = parent::insert( $table, $data, $format );
        if ( substr( $table, -19 ) === 'hdlv2_form_progress' ) { // complete_signup made the account and the record
            $GLOBALS['email_users'][ strtolower( EMAIL ) ] = 901;
            $this->registered_ago[901] = 3;
            $this->forms[] = array( 'client_user_id' => 901, 'token' => str_repeat( 'd', 64 ), 'stage1_data' => (string) ( $data['stage1_data'] ?? '' ), 'client_name' => (string) ( $data['client_name'] ?? '' ) );
        }
        return $r;
    }
    public function update( $table, $data, $where, $format = null, $where_format = null ) {
        if ( substr( $table, -18 ) === 'hdlv2_widget_leads' && isset( $this->leads[ (int) ( $where['id'] ?? 0 ) ] ) ) {
            foreach ( $data as $k => $v ) $this->leads[ (int) $where['id'] ]->$k = $v;
        }
        return parent::update( $table, $data, $where, $format, $where_format );
    }
    public function query( $sql ) {
        $this->queries[] = $sql;
        if ( 0 !== strpos( ltrim( $sql ), 'UPDATE wp_hdlv2_widget_invites' ) ) return parent::query( $sql );
        $row = preg_match( '/WHERE id = (\d+)/', $sql, $m ) ? $this->ticket_by_id( $m[1] ) : null;
        if ( ! $row || ! preg_match( '/created_at >= NOW\(\) - INTERVAL (\d+) MINUTE/', $sql, $iv ) ) return 0;
        $this->claim_minutes[] = (int) $iv[1];
        if ( false === strpos( $sql, "status = 'pending'" ) || 'pending' !== $row->status || $row->made_ago > (int) $iv[1] * 60 ) return 0;
        $row->status = 'opened';
        return 1;
    }
}
function answers() { return json_encode( array( 'q1_age' => 44, 'q1_sex' => 'male', 'q2a' => 3, 'q2b' => 'even', 'q3' => 'b', 'q4' => 'b', 'q5' => 'b', 'q6' => 'b', 'q7' => 'a', 'q8' => 'b', 'q9' => 'b' ) ); }
function lead_row( $over = array() ) {
    return (object) array_merge( array( 'id' => LEAD, 'practitioner_user_id' => PRAC, 'visitor_email' => EMAIL, 'visitor_name' => 'New Buyer', 'visitor_phone' => '', 'visitor_age' => 44, 'rate_of_ageing' => 1.02,
        'stage1_data' => answers(), 'status' => 'pending', 'invite_id' => null, 'created_at' => gmdate( 'Y-m-d H:i:s' ), 'visitor_country' => '', 'visitor_region' => '' ), $over );
}
/** Ticket 4401 made $ago seconds back, no account, no lead; $lead (or null) saved just now. */
function setup( $ago = 120, $lead = false, $t = array() ) {
    global $wpdb;
    $GLOBALS['transients'] = array();
    $GLOBALS['options'] = array( 'hdlv2_db_version' => '3.34', 'hdlv2_ff_straight_to_form' => '1', 'hdlv2_ff_straight_in_result_page' => '1' );
    $GLOBALS['email_users'] = array();
    $GLOBALS['staff_ids'] = array();
    $GLOBALS['meta_writes'] = array();
    $GLOBALS['captured_posts'] = array();
    $GLOBALS['mails'] = array();
    $_SERVER['REMOTE_ADDR'] = '203.0.113.9';
    $wpdb = new FirstRoadWpdb();
    $cfg = new stdClass(); $cfg->practitioner_user_id = PRAC; $cfg->practitioner_name = 'Prac'; $cfg->webhook_url = ''; $cfg->notification_email = ''; $cfg->logo_url = ''; $cfg->logo_shape = 'round';
    $cfg->cta_link = ''; $cfg->cta_text = 'Book'; $cfg->theme_color = '#3d8da0'; $cfg->show_book_button_after_widget = 0; $cfg->access_mode = 'open'; $cfg->buy_url = '';
    $wpdb->config = $cfg;
    $wpdb->tickets[ REF ] = (object) array_merge( array( 'id' => 4401, 'practitioner_id' => PRAC, 'client_email' => EMAIL, 'client_name' => 'New Buyer', 'token' => str_repeat( 'c', 64 ),
        'source' => 'full_report', 'status' => 'pending', 'external_ref' => REF, 'made_ago' => $ago, 'expires_at' => gmdate( 'Y-m-d H:i:s', time() + 90 * DAY_IN_SECONDS ) ), $t );
    if ( $lead ) $wpdb->leads[ LEAD ] = $lead;
    return $wpdb;
}
function bpass( $over = array(), $time = null ) {
    $o = array_merge( array( 'email' => EMAIL, 'prac' => PRAC, 'lead' => LEAD, 'answers' => answers() ), $over );
    return HDLV2_Offer::browser_pass( $o['email'], $o['prac'], $o['lead'], HDLV2_Widget_Config::lead_digest( lead_row( array( 'id' => $o['lead'], 'stage1_data' => $o['answers'] ) ) ), $time );
}
function ask( $own = '', $first = false ) {
    $body = array( 'external_ref' => REF, 'own' => $own );
    if ( $first ) $body['first'] = true;
    return HDL_Stage1_Ticket::handle_open( new FakeRequest( $body, array( 'X-HDL-Stage1-Ticket-Key' => 'k-test-key' ) ) );
}
function st( $w ) { return $w->tickets[ REF ]->status; }
function keys() { return array_filter( $GLOBALS['transients'] ?? array(), function ( $k ) { return 0 === strpos( $k, 'hdlv2_bt_' ); }, ARRAY_FILTER_USE_KEY ); }
function log_has( $code ) { global $LOG; $lines = array_values( array_filter( explode( "\n", (string) file_get_contents( $LOG ) ) ) ); return (bool) preg_match( '/\[HDL full-report-open\] no ' . $code . '$/', (string) end( $lines ) ); }
$NO = array( 'open' => false );

echo "── L. the letter's buttons ──\n";
$O = array( 'practitioner_id' => PRAC, 'url' => 'https://altituding.com/full-report', 'buy_url' => 'https://buy.stripe.example.test/full', 'buy_timeline_url' => 'https://buy.stripe.example.test/both' );
$GLOBALS['options'] = array( 'hdlv2_stage1_offer' => $O, 'hdlv2_ff_straight_to_form' => '1' );
$k = HDLV2_Offer::email_only_keys( 'ivy+x@example.test', PRAC );
check( 'L.1 switch absent: both buttons are the Stripe links with the address locked (today)', 0 === strpos( $k['offer_buy_url'], 'https://buy.stripe.example.test/full' ) && 0 === strpos( $k['offer_buy_timeline_url'], 'https://buy.stripe.example.test/both' ) );
$GLOBALS['options']['hdlv2_ff_letter_via_shop'] = '1';
$k = HDLV2_Offer::email_only_keys( 'ivy+x@example.test', PRAC );
check( 'L.2 switch on: the $27 button passes the shop with address, inbox pass and buy=report', 1 === preg_match( '~^https://altituding\.com/full-report#email=ivy%2Bx%40example\.test&own=\d{10}\.[a-f0-9]{64}&buy=report$~', $k['offer_buy_url'] ) );
check( 'L.3 the $44 button: buy=both, the same address and pass', 1 === preg_match( '~^https://altituding\.com/full-report#email=ivy%2Bx%40example\.test&own=\d{10}\.[a-f0-9]{64}&buy=both$~', $k['offer_buy_timeline_url'] ) );
check( 'L.4 the key set is the same five keys (Make is not touched)', array( 'email_only', 'offer_buy_url', 'offer_buy_timeline_url', 'offer_timeline_today', 'offer_timeline_list' ) === array_keys( $k ) );
check( 'L.5 the pass is the film link\'s own pass (same function)', strpos( $k['offer_buy_url'], HDLV2_Offer::inbox_pass( 'ivy+x@example.test', PRAC, (int) substr( explode( 'own=', $k['offer_buy_url'] )[1], 0, 10 ) ) ) !== false );
$k = HDLV2_Offer::email_only_keys( 'not an email', PRAC );
check( 'L.6 a bad address: the bare Stripe link, never a page link', 0 === strpos( $k['offer_buy_url'], 'https://buy.stripe.example.test/full' ) );
$k = HDLV2_Offer::email_only_keys( 'ivy@example.test', 0 );
check( 'L.7 no practitioner (no pass can be made): today\'s Stripe links stay', 0 === strpos( $k['offer_buy_url'], 'https://buy.stripe.example.test/full' ) );
$GLOBALS['options']['hdlv2_ff_straight_to_form'] = '0';
$k = HDLV2_Offer::email_only_keys( 'ivy@example.test', PRAC );
check( 'L.8 the inbox-pass switch off (no pass in the link): today\'s Stripe links stay', 0 === strpos( $k['offer_buy_url'], 'https://buy.stripe.example.test/full' ) );
$GLOBALS['options']['hdlv2_ff_straight_to_form'] = '1';
$now = time();
check( 'L.9 the inbox pass lives 30 days: 25 hours and 29 days yes, 31 days no',
    HDLV2_Offer::inbox_pass_ok( HDLV2_Offer::inbox_pass( 'a@b.test', PRAC, $now - 25 * 3600 ), 'a@b.test', PRAC, $now )
    && HDLV2_Offer::inbox_pass_ok( HDLV2_Offer::inbox_pass( 'a@b.test', PRAC, $now - 29 * 86400 ), 'a@b.test', PRAC, $now )
    && ! HDLV2_Offer::inbox_pass_ok( HDLV2_Offer::inbox_pass( 'a@b.test', PRAC, $now - 31 * 86400 ), 'a@b.test', PRAC, $now ) );

echo "── S. start: no pass, first: true ──\n";
$w = setup();
$r = ask( '', true );
check( 'S.1 a new address, this payment\'s pending ticket under 15 minutes: { open: false, start: true }', array( 'open' => false, 'start' => true ) === $r );
check( 'S.2 nothing claimed, no key, no mark, no account made', 'pending' === st( $w ) && ! keys() && ! $GLOBALS['meta_writes'] && ! $w->inserts_into( 'hdlv2_form_progress' ) );
$r = ask( '', true );
check( 'S.3 a second ask for the same payment: no', $NO === $r && log_has( 'again' ) );
$w = setup(); $GLOBALS['options']['hdlv2_ff_straight_in_result_page'] = '';
check( 'S.4 the browser-road switch off: no', $NO === ask( '', true ) && log_has( 'flag_off' ) );
$w = setup(); $GLOBALS['email_users'][ strtolower( EMAIL ) ] = 55;
check( 'S.5 an account holds the address: no', $NO === ask( '', true ) && log_has( 'account' ) );
$w = setup( 120, lead_row( array( 'practitioner_user_id' => 999, 'status' => 'confirmed' ) ) );
check( 'S.6 a lead of ANY practitioner holds the address: no', $NO === ask( '', true ) && log_has( 'known' ) );
$w = setup(); $w->other_tickets = 1;
check( 'S.7 another ticket holds the address: no', $NO === ask( '', true ) && log_has( 'known' ) );
$w = setup( 120, false, array( 'status' => 'opened' ) );
check( 'S.8 the ticket was already opened: no', $NO === ask( '', true ) && log_has( 'claim' ) );
$w = setup( 16 * 60 );
check( 'S.9 the ticket is 16 minutes old: no', $NO === ask( '', true ) && log_has( 'claim' ) );
$w = setup(); $GLOBALS['email_users'][ strtolower( EMAIL ) ] = 56; $GLOBALS['staff_ids'] = array( 56 );
check( 'S.10 a staff account holds the address: no', $NO === ask( '', true ) && log_has( 'staff' ) );
$w = setup();
check( 'S.11 an empty pass without first: true: no (shape)', $NO === ask( '', false ) && log_has( 'shape' ) );

echo "── F. the browser pass over a lead saved after the ticket ──\n";
$w = setup( 120, lead_row( array( 'created_at' => gmdate( 'Y-m-d H:i:s', time() - 30 ) ) ) );
$r = ask( bpass() );
$url = is_array( $r ) ? (string) ( $r['url'] ?? '' ) : '';
$key = preg_match( '#^https://stby\.example\.test/assessment/\?token=([a-f0-9]{64})$#', $url, $mm ) ? $mm[1] : '';
check( 'F.1 yes: open with the form page and a browser key', true === ( $r['open'] ?? null ) && '' !== $key && HDL_Stage1_Ticket::is_browser_token( $key ) );
check( 'F.2 the lead is confirmed by THIS ticket, the ticket is claimed', 'confirmed' === $w->leads[ LEAD ]->status && 4401 === (int) $w->leads[ LEAD ]->invite_id && 'opened' === st( $w ) );
check( 'F.3 never the invite link, never the form\'s own token', false === strpos( $url, 'invite=' ) && false === strpos( $url, str_repeat( 'd', 64 ) ) && array( 'open', 'url' ) === array_keys( $r ) );
check( 'F.4 the lock of this road allowed 60 minutes', array( 60 ) === $w->claim_minutes );
check( 'F.5 one key, one mark', 1 === count( keys() ) );
$r = ask( bpass() );
check( 'F.6 a second ask for the same payment: no, nothing new', $NO === $r && 1 === count( keys() ) );

$w = setup( 50 * 60, lead_row( array( 'created_at' => gmdate( 'Y-m-d H:i:s', time() - 30 ) ) ) );
check( 'F.7 paid 50 minutes ago, lead saved a moment ago: yes', true === ( ask( bpass() )['open'] ?? null ) );
$w = setup( 61 * 60, lead_row( array( 'created_at' => gmdate( 'Y-m-d H:i:s', time() - 30 ) ) ) );
check( 'F.8 paid 61 minutes ago: no, no key', $NO === ask( bpass() ) && ! keys() && log_has( 'claim' ) );

$w = setup( 120, lead_row( array( 'created_at' => gmdate( 'Y-m-d H:i:s', time() - 600 ) ) ) );
check( 'F.9 the lead was saved BEFORE the ticket: no, not confirmed', $NO === ask( bpass() ) && 'pending' === $w->leads[ LEAD ]->status && ! keys() && log_has( 'lead' ) );
$w = setup( 120, lead_row() ); $GLOBALS['email_users'][ strtolower( EMAIL ) ] = 55; $w->registered_ago[55] = 99999;
check( 'F.10 an account appeared before the finish: no, the lead stays pending', $NO === ask( bpass() ) && 'pending' === $w->leads[ LEAD ]->status && ! keys() && log_has( 'known' ) );
$w = setup( 120, lead_row() ); $w->leads[ 2602 ] = lead_row( array( 'id' => 2602, 'practitioner_user_id' => 999, 'status' => 'confirmed' ) );
check( 'F.11 another practitioner\'s lead appeared for the address: no, not confirmed', $NO === ask( bpass() ) && 'pending' === $w->leads[ LEAD ]->status && ! keys() && log_has( 'known' ) );
$w = setup( 120, lead_row() ); $w->other_tickets = 1;
check( 'F.12 another ticket appeared for the address: no, not confirmed', $NO === ask( bpass() ) && 'pending' === $w->leads[ LEAD ]->status && ! keys() && log_has( 'known' ) );
$w = setup( 120, lead_row() ); $GLOBALS['email_users'][ strtolower( EMAIL ) ] = 56; $GLOBALS['staff_ids'] = array( 56 );
check( 'F.13 a staff account holds the address: no', $NO === ask( bpass() ) && 'pending' === $w->leads[ LEAD ]->status && ! keys() );
$w = setup( 120, lead_row() );
check( 'F.14 a pass made for another address: no', $NO === ask( bpass( array( 'email' => 'someone@else.test' ) ) ) && 'pending' === $w->leads[ LEAD ]->status && log_has( 'pass' ) );
$w = setup( 120, lead_row() );
check( 'F.15 answers changed after the pass: no (digest)', $NO === ask( bpass( array( 'answers' => json_encode( array( 'q9' => 'z' ) ) ) ) ) && 'pending' === $w->leads[ LEAD ]->status && log_has( 'pass' ) );
$w = setup( 120, lead_row() );
check( 'F.16 a pass older than 60 minutes: no', $NO === ask( bpass( array(), time() - 61 * 60 ) ) && 'pending' === $w->leads[ LEAD ]->status && log_has( 'pass' ) );
$w = setup( 120, lead_row() ); $GLOBALS['options']['hdlv2_full_report_auto_confirm'] = 0;
check( 'F.17 automatic opening off (the practitioner sends the link): no, not confirmed', $NO === ask( bpass() ) && 'pending' === $w->leads[ LEAD ]->status && log_has( 'manual' ) );
$w = setup( 120, lead_row() ); $GLOBALS['options']['hdlv2_ff_straight_in_result_page'] = '';
check( 'F.18 the browser-road switch off: no', $NO === ask( bpass() ) && 'pending' === $w->leads[ LEAD ]->status );


echo "── S4. the key is given only for the answers it was signed over ──\n";
$w = setup( 120, lead_row() ); $w->swap_on_read = 2; // a stranger's answers arrive between the pass check and the confirm
$r = ask( bpass() );
check( 'S4.1 another person\'s answers arrive between the pass check and the confirm: no, no key', $NO === $r && ! keys() && log_has( 'answers' ) );
check( 'S4.2 the ticket is not claimed', 'pending' === st( $w ) );
$w = setup( 120, lead_row() );
check( 'S4.3 the honest road still opens (same answers, same name)', true === ( ask( bpass() )['open'] ?? null ) && 1 === count( keys() ) );
echo "── S5. a repeat mint leaves a lead saved after the ticket waiting ──\n";
function mint_again() {
    return HDL_Stage1_Ticket::handle( new FakeRequest( array( 'practitioner_id' => PRAC, 'email' => EMAIL, 'name' => 'New Buyer', 'external_ref' => REF, 'product' => 'full_report' ), array( 'X-HDL-Stage1-Ticket-Key' => 'k-test-key' ) ) );
}
$w = setup( 120, lead_row( array( 'created_at' => gmdate( 'Y-m-d H:i:s', time() - 30 ) ) ) );
$r = mint_again();
check( 'S5.1 a repeat mint, lead saved after the ticket: the lead stays pending, nothing confirmed', is_array( $r ) && true === $r['idempotent'] && 'pending' === $w->leads[ LEAD ]->status && ! $w->inserts_into( 'hdlv2_form_progress' ) && true === $r['stage1_found'] && false === $r['auto_confirmed'] );
$GLOBALS['email_users'][ strtolower( EMAIL ) ] = 55; $w->registered_ago[55] = 99999; // someone else makes an account in between
check( 'S5.2 then the open: no, code account/known, no key', $NO === ask( bpass() ) && ! keys() && 'pending' === $w->leads[ LEAD ]->status && log_has( 'known' ) );
$w = setup( 120, lead_row( array( 'created_at' => gmdate( 'Y-m-d H:i:s', time() - 30 ) ) ) );
mint_again();
check( 'S5.3 the honest paid-first road through the repeat mint and then the open: yes', true === ( ask( bpass() )['open'] ?? null ) && 'confirmed' === $w->leads[ LEAD ]->status && 1 === count( keys() ) );
$w = setup( 120, lead_row( array( 'created_at' => gmdate( 'Y-m-d H:i:s', time() - 600 ) ) ) );
$r = mint_again();
check( 'S5.4 a lead that already existed when the ticket was made (first mint failed, Stripe sent again): confirmed by the repeat', 'confirmed' === $w->leads[ LEAD ]->status && 4401 === (int) $w->leads[ LEAD ]->invite_id && true === $r['auto_confirmed'] );
$w = setup( 120, lead_row( array( 'created_at' => gmdate( 'Y-m-d H:i:s', time() - 30 ) ) ) );
$w->tickets[ REF ]->external_ref = REF; unset( $w->tickets[ REF ] ); // a first mint (new ticket row): unchanged, confirms a waiting lead
$r = mint_again();
check( 'S5.5 a first mint with a lead waiting: confirmed as before', is_array( $r ) && false === $r['idempotent'] && 'confirmed' === $w->leads[ LEAD ]->status );
done();
