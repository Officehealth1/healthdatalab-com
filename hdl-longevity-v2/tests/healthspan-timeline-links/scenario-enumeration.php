<?php
/**
 * Rule 5 — nothing says whether a person or an email exists. POST links never looks anyone up;
 * the ticket the widget reads (/widget/verify-invite) carries the inviter's first name and
 * nothing else about them. The verify half runs the REAL route on the full-report harness.
 *
 * Run:  php scenario-enumeration.php   (self-asserting, exit 0/1)
 */
require __DIR__ . '/stubs.php';

echo "── E1. making a link looks nobody up ──\n";
$w = world();
$w->leads[1] = (object) array( 'id' => 1, 'practitioner_user_id' => 122, 'visitor_name' => 'Sam Example', 'visitor_email' => 'team+sam@irislab.com', 'visitor_age' => 40, 'rate_of_ageing' => 1.0, 'invite_id' => 0, 'stage1_data' => '{}' );
$known   = body_of( create_link( array( 'label' => 'Sam Example' ) ) );
$unknown = body_of( create_link( array( 'label' => 'Nobody Here' ) ) );
$shape = function ( $b ) { $b['id'] = 0; $b['url'] = preg_replace( '/[a-f0-9]{64}/', 'T', $b['url'] ); $b['link']['id'] = 0; $b['link']['label'] = ''; return $b; };
check( 'E1.1 the same shape whether or not a lead with that name exists', $shape( $known ) === $shape( $unknown ) );
check( 'E1.2 no query touched the leads table', ! array_filter( $w->queries, function ( $q ) { return false !== strpos( $q, 'hdlv2_widget_leads' ); } ) );
check( 'E1.3 the answer holds no email, no lead, no other client', false === strpos( json_encode( $known ), '@' ) && false === strpos( json_encode( $known ), 'lead' ) );

echo "── E2. link_from ──\n";
$tid = (int) $w->links[ $known['id'] ]->invite_id;
check( 'E2.1 the inviter\'s first name only', 'Quim' === HDLV2_Timeline_Links::link_from( $tid ) );
$w->progress[21]->client_name = 'quim.test@irislab.com';
check( 'E2.2 an email typed as a name never leaks: "Someone"', 'Someone' === HDLV2_Timeline_Links::link_from( $tid ) );
check( 'E2.3 a ticket with no link → \'\'', '' === HDLV2_Timeline_Links::link_from( 99999 ) );

echo "── E3. /widget/verify-invite for a timeline_link ticket (real route) ──\n";
$php = escapeshellarg( PHP_BINARY );
exec( $php . ' ' . escapeshellarg( __DIR__ . '/scenario-verify.php' ) . ' 2>&1', $out, $code );
echo implode( "\n", preg_grep( '/PASS|FAIL|Fatal/', $out ) ) . "\n";
check( 'E3 scenario-verify.php green', 0 === $code );

echo "── E4. plan 59: POST /timeline/confirm (S7) ──\n";
require_once $ROOT . '/includes/security/class-hdlv2-rate-limit-policy.php';
$route = function ( $r ) { return HDLV2_Rate_Limit_Policy::tier_for_request( 'POST', $r ); };
check( 'E4.1 the three open routes of this path are on the write tier (60 an hour for each address)', HDLV2_Rate_Limit_Policy::TIER_WRITE === $route( '/hdl-v2/v1/timeline/confirm' )
    && HDLV2_Rate_Limit_Policy::TIER_WRITE === $route( '/hdl-v2/v1/timeline/consent' ) && HDLV2_Rate_Limit_Policy::TIER_WRITE === $route( '/hdl-v2/v1/timeline/withdraw' ) );
if ( ! method_exists( 'HDLV2_Timeline_Links', 'rest_confirm' ) ) {
    check( 'E4.2 HDLV2_Timeline_Links::rest_confirm() exists', false );
    done();
}
$confirm = function ( $t, $d = null ) { return HDLV2_Timeline_Links::rest_confirm( new FakeRequest( array( 'confirm_token' => $t, 'decision' => $d ) ) ); };
$gone    = array( 'code' => 'link_gone', 'message' => HDLV2_Timeline_Links::GONE );
$w = world();
$GLOBALS['options']['hdlv2_ff_timeline_inbox_proof'] = '1';
$mk = function () use ( $w ) {
    $id = body_of( create_link() )['id'];
    list( $tok, $key ) = post_stage1( $id, 'team+sam@irislab.com' );
    consent( $tok, $key, 'yes' );
    preg_match( '/\?confirm=([a-f0-9]{64})/', end( $GLOBALS['mails'] )['body'], $m );
    return array( $id, $m[1] );
};
list( $used, $t_used ) = $mk();
$confirm( $t_used, 'yes' );
HDLV2_Timeline_Links::rest_withdraw( new FakeRequest( array( 'withdraw_token' => $t_used ) ) );
list( $old, $t_old ) = $mk();
$w->invites[ (int) $w->links[ $old ]->invite_id ]->expires_at = gmdate( 'Y-m-d H:i:s', time() - 60 );
list( $rev, $t_rev ) = $mk();
HDLV2_Timeline_Links::rest_revoke( owner_req( array( 'id' => $rev ) ) );
$w->queries = array();
$bad = array( 'malformed' => 'abc', 'upper case' => strtoupper( str_repeat( 'ab', 32 ) ), '63 long' => str_repeat( 'a', 63 ), '65 long' => str_repeat( 'a', 65 ),
    'not a string' => array( str_repeat( 'a', 64 ) ), 'missing' => null, 'unknown' => str_repeat( 'd', 64 ) );
$all = true;
foreach ( $bad as $why => $t ) {
    foreach ( array( null, 'yes' ) as $d ) {
        $r = $confirm( $t, $d );
        if ( 404 !== status_of( $r ) || $gone !== body_of( $r ) ) { $all = false; echo "    ($why, " . var_export( $d, true ) . ")\n"; }
    }
}
check( 'E4.2 malformed, upper case, wrong length, not a string, missing, unknown: one 404 body, opened or pressed', $all );
check( 'E4.3 none of them looked up a lead, a client or a ticket', ! array_filter( $w->queries, function ( $q ) { return false !== strpos( $q, 'widget_leads' ) || false !== strpos( $q, 'form_progress' ) || false !== strpos( $q, 'widget_invites' ); } ) );
$same = true;
foreach ( array( 'used' => $t_used, 'out of date' => $t_old, 'removed' => $t_rev ) as $why => $t ) {
    foreach ( array( null, 'yes' ) as $d ) {
        $r = $confirm( $t, $d );
        if ( 404 !== status_of( $r ) || $gone !== body_of( $r ) ) { $same = false; echo "    ($why, " . var_export( $d, true ) . ")\n"; }
    }
}
check( 'E4.4 a used, an out-of-date and a removed token: the same 404 body', $same );
check( 'E4.5 the answers carry no address, no lead, no number', false === strpos( json_encode( body_of( $confirm( $t_rev ) ) ), '@' ) );

done();
