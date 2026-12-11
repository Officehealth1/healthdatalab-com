<?php
/**
 * The ticket branch (Task 2) on the full-report harness: HDL_Stage1_Ticket::mint_timeline_link(),
 * /widget/verify-invite for a timeline_link ticket, and the lead POST with one (the paid_stage1
 * public path: the full nine questions, the claim, the lead tied to the ticket, plus the consent
 * key for the browser that sent the answers). Against the REAL widget-config and ticket classes.
 *
 * Run:  php scenario-verify.php   (self-asserting, exit 0/1)
 */
error_reporting( E_ALL & ~E_DEPRECATED & ~E_WARNING & ~E_NOTICE );
require dirname( __DIR__ ) . '/full-report/stubs.php';
load_sources();
function wp_salt( $s = '' ) { return 'test-salt-' . $s; }
$src = dirname( __DIR__, 2 ) . '/includes/sprint-2c/class-hdlv2-timeline-links.php';
if ( ! file_exists( $src ) ) { check( 'class-hdlv2-timeline-links.php exists', false ); done(); }
require_once $src;

/** The full-report fake, plus the one read link_from() makes and the lead row as stored (plan 53: the key is made over it). */
class VerifyWpdb extends FakeWpdb {
    public $owner_name = 'Quim Test';
    public function get_var( $sql ) {
        if ( false !== strpos( $sql, 'SELECT fp.client_name' ) ) return $this->owner_name;
        return parent::get_var( $sql );
    }
    public $on_commit = null; // plan 53: another post for the same address, landing as this request commits
    public function query( $sql ) {
        if ( 'COMMIT' === $sql && $this->on_commit ) { $f = $this->on_commit; $this->on_commit = null; $f( $this ); }
        return parent::query( $sql );
    }
    public function get_row( $sql ) {
        if ( preg_match( '/FROM wp_hdlv2_widget_leads WHERE id = (\d+)/', $sql, $m ) ) {
            $this->queries[] = $sql;
            $ins = $this->inserts_into( 'hdlv2_widget_leads' );
            $row = $ins ? (object) ( end( $ins )['data'] + array( 'id' => (int) $m[1], 'visitor_phone' => null ) ) : null;
            foreach ( $this->updates as $u ) {
                if ( $row && 'wp_hdlv2_widget_leads' === $u['table'] && (int) ( $u['where']['id'] ?? 0 ) === (int) $m[1] ) { foreach ( $u['data'] as $k => $v ) { $row->$k = $v; } }
            }
            return $row;
        }
        return parent::get_row( $sql );
    }
}
/** The lead row as the reply's one read sees it: what was written, with its id. */
function stored_lead( $w ) {
    $ins = $w->inserts_into( 'hdlv2_widget_leads' );
    return (object) ( end( $ins )['data'] + array( 'id' => $w->insert_id, 'visitor_phone' => null ) );
}
function setup() {
    global $wpdb;
    fresh_wpdb( 'open' );
    $old  = $wpdb;
    $wpdb = new VerifyWpdb();
    foreach ( get_object_vars( $old ) as $k => $v ) { $wpdb->$k = $v; }
    $_SERVER['REMOTE_ADDR'] = '203.0.113.9';
    return $wpdb;
}

echo "── T1. mint_timeline_link ──\n";
$w = setup();
$t = HDL_Stage1_Ticket::mint_timeline_link( 206, 'Spouse', 'tl:7', 90 );
$row = $w->inserts_into( 'hdlv2_widget_invites' )[0]['data'] ?? array();
check( 'T1.1 a ticket: source timeline_link, client_email \'\', client_name = label, the ref, 90 days, pending', is_array( $t ) && 'timeline_link' === $row['source']
    && '' === $row['client_email'] && 'Spouse' === $row['client_name'] && 'tl:7' === $row['external_ref'] && 'pending' === $row['status']
    && abs( strtotime( $row['expires_at'] . ' UTC' ) - ( time() + 90 * DAY_IN_SECONDS ) ) < 60 );
$w = setup();
$w->config->access_mode = 'open';
check( 'T1.2 an open-mode practitioner can mint one (not paid-only)', is_array( HDL_Stage1_Ticket::mint_timeline_link( 206, 'Mum', 'tl:8', 90 ) ) );
$r = HDL_Stage1_Ticket::handle( new FakeRequest( array( 'practitioner_id' => 206, 'email' => 'a@b.test', 'name' => 'X', 'external_ref' => 'tl:9', 'product' => 'timeline_link' ), array( 'X-HDL-Stage1-Ticket-Key' => 'k' ) ) );
check( 'T1.3 the keyed seller route cannot mint one', is_wp_error( $r ) );

echo "── T2. /widget/verify-invite ──\n";
$w = setup();
$w->invite = invite_row( array( 'source' => 'timeline_link', 'client_email' => '', 'client_name' => 'Spouse' ) );
$r = widget_instance()->rest_verify_invite( new FakeRequest( array( 'token' => TOKEN ) ) );
check( 'T2.1 valid, source timeline_link, link_from = the inviter\'s first name', is_array( $r ) && true === $r['valid'] && 'timeline_link' === $r['source'] && 'Quim' === ( $r['link_from'] ?? null ) );
check( 'T2.2 the inviter\'s label is not handed over as the visitor\'s name; no email', '' === $r['client_name'] && '' === $r['client_email'] );
check( 'T2.3 nothing else about the inviter: no email, no surname, no ids', false === strpos( json_encode( $r ), 'Test' ) && ! isset( $r['owner'] ) );
$w = setup();
$w->invite = invite_row( array( 'source' => 'paid_stage1' ) );
$r = widget_instance()->rest_verify_invite( new FakeRequest( array( 'token' => TOKEN ) ) );
check( 'T2.4 a paid_stage1 ticket answers as before (no link_from, its name kept)', ! array_key_exists( 'link_from', $r ) && 'Buyer' === $r['client_name'] );
$w = setup();
$w->invite = invite_row( array( 'source' => 'challenge' ) );
$r = widget_instance()->rest_verify_invite( new FakeRequest( array( 'token' => TOKEN ) ) );
check( 'T2.5 a challenge ticket answers as before', ! array_key_exists( 'link_from', $r ) && 'challenge' === $r['source'] );

// v0.48.62 — a used timeline link names who sent it, so the same browser can answer later.
$w = setup();
$w->invite = invite_row( array( 'source' => 'timeline_link', 'client_email' => '', 'client_name' => 'Spouse', 'status' => 'completed' ) );
$r = widget_instance()->rest_verify_invite( new FakeRequest( array( 'token' => TOKEN ) ) );
check( 'T2.6 a used timeline link, in date → not valid, completed, with link_from, link (plan 58) and nothing else added', is_array( $r )
    && array( 'valid' => false, 'reason' => 'completed', 'link_from' => 'Quim', 'link' => true ) === $r );
$w = setup();
$w->invite = invite_row( array( 'source' => 'timeline_link', 'client_email' => '', 'client_name' => 'Spouse', 'status' => 'completed', 'expires_at' => gmdate( 'Y-m-d H:i:s', time() - 60 ) ) );
$r = widget_instance()->rest_verify_invite( new FakeRequest( array( 'token' => TOKEN ) ) );
check( 'T2.7 a used timeline link past its date → completed, no link_from, link (plan 58)', array( 'valid' => false, 'reason' => 'completed', 'link' => true ) === $r );
foreach ( array( 'paid_stage1', 'challenge', 'practitioner', 'full_report' ) as $src ) {
    $w = setup();
    $w->invite = invite_row( array( 'source' => $src, 'status' => 'completed' ) );
    $r = widget_instance()->rest_verify_invite( new FakeRequest( array( 'token' => TOKEN ) ) );
    check( "T2.8 a used $src ticket → completed, no link_from", array( 'valid' => false, 'reason' => 'completed' ) === $r );
}

echo "── T3. the lead POST with a timeline_link ticket ──\n";
$w = setup();
$w->invite = invite_row( array( 'id' => 88, 'source' => 'timeline_link', 'client_email' => '', 'client_name' => 'Spouse' ) );
$r = post_lead( lead_params( 'sam@example.test', TOKEN ) );
$leads = $w->inserts_into( 'hdlv2_widget_leads' );
check( 'T3.1 the public path: a pending lead, no form_token, no client record', is_array( $r ) && empty( $r['form_token'] ) && 1 === count( $leads ) && 0 === count( $w->inserts_into( 'hdlv2_form_progress' ) ) );
check( 'T3.2 the ticket is claimed and the lead carries its id', 'completed' === $w->invite->status && 88 === (int) ( $leads[0]['data']['invite_id'] ?? 0 ) );
check( 'T3.3 the reply carries the consent key for this lead, made over the row as stored', isset( $r['link_key'] ) && HDLV2_Timeline_Links::consent_key( 88, stored_lead( $w ) ) === $r['link_key'] );
$reads = count( preg_grep( '/FROM wp_hdlv2_widget_leads WHERE id = /', $w->queries ) );
check( 'T3.3b the row is read once, after the write (plan 53)', 1 === $reads );
$other = stored_lead( $w );
$other->stage1_data = json_encode( array_merge( json_decode( $other->stage1_data, true ), array( 'q3' => '1' ) ) );
check( 'T3.3c one answer different in the row → another key', HDLV2_Timeline_Links::consent_key( 88, $other ) !== $r['link_key'] );
// Plan 53 (security review of part 1, below the bar): the key is made over this request's own write. Another post for
// the same address that lands after the commit (the open check keeps the row's ticket) must not be what the key covers.
$w = setup();
$w->invite = invite_row( array( 'id' => 92, 'source' => 'timeline_link', 'client_email' => '', 'client_name' => 'Spouse' ) );
$w->on_commit = function ( $db ) {
    $own = $db->inserts_into( 'hdlv2_widget_leads' );
    $other = json_decode( end( $own )['data']['stage1_data'], true );
    $other['q3'] = '1' === (string) ( $other['q3'] ?? '' ) ? '5' : '1';
    $db->updates[] = array( 'table' => 'wp_hdlv2_widget_leads', 'data' => array( 'stage1_data' => json_encode( $other ), 'rate_of_ageing' => 1.31 ), 'where' => array( 'id' => $db->insert_id ) );
};
$r5 = post_lead( lead_params( 'sam@example.test', TOKEN ) );
$mine = stored_lead( $w );
check( 'T3.3d another post landing as this one commits: the key covers this request\'s own answers, not the other\'s', isset( $r5['link_key'] ) && HDLV2_Timeline_Links::consent_key( 92, $mine ) === $r5['link_key'] );
$w = setup();
$w->invite = invite_row( array( 'id' => 88, 'source' => 'timeline_link', 'client_email' => '', 'client_name' => 'Spouse' ) );
$r = post_lead( lead_params( 'sam@example.test', TOKEN ) );
// Plan 51 B/D — the post tells the link its ticket was used: one write, keyed on the ticket, only an invited link with no lead.
$tied = function ( $w ) { return array_values( array_filter( $w->updates, function ( $u ) { return 'wp_hdlv2_timeline_links' === $u['table']; } ) ); };
$t    = $tied( $w );
check( 'T3.7 the link is written once: its lead, where the link owns this ticket, is invited and holds no lead', 1 === count( $t )
    && (int) $w->insert_id === ( $t[0]['data']['lead_id'] ?? 0 ) && ! isset( $t[0]['data']['status'] )
    && array( 'invite_id' => 88, 'status' => 'invited', 'lead_id' => null ) === $t[0]['where'] );
$cached = $GLOBALS['transients'] ? array_values( $GLOBALS['transients'] ) : array();
$in_cache = false;
foreach ( $cached as $c ) { if ( is_array( $c ) && isset( $c['link_key'] ) ) $in_cache = true; }
check( 'T3.4 the key is not in the 60-second repeat cache (a second post with the same email gets no key)', ! $in_cache );
$w->invites = array(
    TOKEN => $w->invite,
    str_repeat( 'cd', 32 ) => invite_row( array( 'id' => 90, 'token' => str_repeat( 'cd', 32 ), 'source' => 'timeline_link', 'client_email' => '', 'client_name' => 'Mum' ) ),
);
$r2 = post_lead( lead_params( 'sam@example.test', str_repeat( 'cd', 32 ) ) );
check( 'T3.4b the same email through a second link within the minute claims that link and gets its own key', is_array( $r2 ) && 'completed' === $w->invites[ str_repeat( 'cd', 32 ) ]->status
    && isset( $r2['link_key'] ) && $r2['link_key'] !== $r['link_key'] );
$w = setup();
$w->invite = invite_row( array( 'id' => 89, 'source' => 'timeline_link', 'practitioner_id' => 122, 'client_email' => '' ) );
$r = post_lead( lead_params( 'sam@example.test', TOKEN ) );
check( 'T3.5 another practitioner\'s link ticket is not honoured here (plain public lead, no key)', is_array( $r ) && ! isset( $r['link_key'] ) && 'pending' === $w->invite->status );
$w = setup();
$w->invite = invite_row( array( 'source' => 'paid_stage1' ) );
$r = post_lead( lead_params( 'buyer@example.test', TOKEN ) );
check( 'T3.6 a paid_stage1 ticket\'s reply is unchanged (no key)', is_array( $r ) && ! isset( $r['link_key'] ) );
check( 'T3.8 a paid_stage1 ticket writes no link', ! $tied( $w ) );
$w = setup();
$w->invite = invite_row( array( 'id' => 91, 'source' => 'timeline_link', 'client_email' => '', 'client_name' => 'Spouse' ) );
$r = post_lead( array_merge( lead_params( 'teen@example.test', TOKEN ), array( 'q1_age' => 16 ) ) );
$t = $tied( $w );
check( 'T3.9 age 16 through a link: the answers are kept as before, and the link ends (expired), with no lead written', is_array( $r ) && ! empty( $r['success'] )
    && 1 === count( $t ) && array( 'status' => 'expired' ) === array_diff_key( $t[0]['data'], array( 'updated_at' => 1 ) )
    && array( 'invite_id' => 91, 'status' => 'invited', 'lead_id' => null ) === $t[0]['where'] );

// Plan 58 (R2) — the widget's page for a dead link must know it is a Timeline link, so a relative is not sold to.
// The answer says so with link: true, only for a value that is a real timeline_link ticket; nothing else changes.
echo "── T4. a dead link says it is a Timeline link (plan 58) ──\n";
$tk = TOKEN; // the fixture's ticket value
$past = gmdate( 'Y-m-d H:i:s', time() - 60 );
$states = array(
    'revoked'               => array( array( 'status' => 'revoked' ), 'invalid' ),
    'completed, past date'  => array( array( 'status' => 'completed', 'expires_at' => $past ), 'completed' ),
    'completed, in date'    => array( array( 'status' => 'completed' ), 'completed' ),
    'past its date'         => array( array( 'status' => 'pending', 'expires_at' => $past ), 'expired' ),
);
foreach ( $states as $name => $st ) {
    $w = setup();
    $w->invite = invite_row( array_merge( array( 'source' => 'timeline_link', 'client_email' => '', 'client_name' => 'Spouse' ), $st[0] ) );
    $r = widget_instance()->rest_verify_invite( new FakeRequest( array( 'token' => $tk ) ) );
    check( "T4.1 a timeline_link ticket, $name → not valid, reason {$st[1]}, link: true", is_array( $r ) && false === $r['valid'] && $st[1] === $r['reason'] && true === ( $r['link'] ?? null ) );
    check( "T4.2 …and the answer names nothing of the inviter but link_from (no label, no email)", false === strpos( json_encode( $r ), 'Spouse' ) && false === strpos( json_encode( $r ), '@' ) );
}
foreach ( array( 'paid_stage1', 'practitioner' ) as $src ) {
    foreach ( $states as $name => $st ) {
        $w = setup();
        $w->invite = invite_row( array_merge( array( 'source' => $src ), $st[0] ) );
        $r = widget_instance()->rest_verify_invite( new FakeRequest( array( 'token' => $tk ) ) );
        check( "T4.3 a $src ticket, $name → reason {$st[1]}, no link key", is_array( $r ) && $st[1] === $r['reason'] && ! array_key_exists( 'link', $r ) );
    }
}
$w = setup();
$w->invite = null; // no row for this value
$r = widget_instance()->rest_verify_invite( new FakeRequest( array( 'token' => $tk ) ) );
check( 'T4.4 an unknown value → invalid, no link key (no ticket, nothing to tell)', array( 'valid' => false, 'reason' => 'invalid' ) === $r );
$r = widget_instance()->rest_verify_invite( new FakeRequest( array( 'token' => 'not-hex' ) ) );
check( 'T4.5 a malformed value → invalid, no link key', array( 'valid' => false, 'reason' => 'invalid' ) === $r );
$w = setup();
$w->invite = invite_row( array( 'source' => 'timeline_link', 'client_email' => '', 'client_name' => 'Spouse' ) );
$r = widget_instance()->rest_verify_invite( new FakeRequest( array( 'token' => $tk ) ) );
check( 'T4.6 a live timeline_link ticket answers as before (valid, no link key)', true === $r['valid'] && ! array_key_exists( 'link', $r ) );

done();
