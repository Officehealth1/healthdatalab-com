<?php
/**
 * Plan 59 (W-a, the family pack) — with hdlv2_ff_timeline_inbox_proof on, the yes on the screen uses no seat and sends
 * no Full Report link; the press in the e-mail gives one seat and sends that link to the inbox that pressed.
 *
 * Run:  php scenario-inbox-proof-seat.php   (self-asserting, exit 0/1)
 */
require __DIR__ . '/stubs.php';

check( 'Q0 HDLV2_Timeline_Links::rest_confirm() exists', method_exists( 'HDLV2_Timeline_Links', 'rest_confirm' ) );
if ( ! method_exists( 'HDLV2_Timeline_Links', 'rest_confirm' ) ) { done(); }
function confirm( $t, $d = null ) { return HDLV2_Timeline_Links::rest_confirm( new FakeRequest( array( 'confirm_token' => $t, 'decision' => $d ) ) ); }
function full_reports() { global $wpdb; return array_values( array_filter( $wpdb->invites, function ( $i ) { return 'full_report' === $i->source; } ) ); }
/** A link made by the owner, the check done through it with this address, then the yes on the screen. */
function screen_yes( $email = 'team+stranger@irislab.com' ) {
    $id = body_of( create_link() )['id'];
    list( $tok, $key ) = post_stage1( $id, $email, 40, 'female', 0.96 );
    $r = consent( $tok, $key, 'yes' );
    preg_match( '/\?confirm=([a-f0-9]{64})/', end( $GLOBALS['mails'] )['body'] ?? '', $m );
    return array( $id, $r, $m[1] ?? '' );
}

echo "── Q1. the yes on the screen, with a seat free ──\n";
$w = pack_world();
$GLOBALS['options']['hdlv2_ff_timeline_inbox_proof'] = '1';
$pack = body_of( grant() )['pack'];
list( $id, $r, $ct ) = screen_yes();
check( 'Q1.1 the answer: confirm_email only, no seat state', 'confirm_email' === ( body_of( $r )['status'] ?? '' ) && ! isset( body_of( $r )['full_report'] ) );
check( 'Q1.2 no seat used, no Full Report ticket, no lead confirmed', 0 === seats() && ! full_reports() && ! $GLOBALS['confirms'] && null === $w->links[ $id ]->pack_id );
check( 'Q1.3 one mail, to the typed address, with no Full Report and no sign-in link', 1 === count( $GLOBALS['mails'] ) && 'team+stranger@irislab.com' === $GLOBALS['mails'][0]['to']
    && false === strpos( $GLOBALS['mails'][0]['body'], 'Full Report' ) && false === strpos( $GLOBALS['mails'][0]['body'], '?invite=' ) );
check( 'Q1.4 the buyer\'s list: no seat chip yet', false === body_of( HDLV2_Timeline_Links::rest_list( owner_req() ) )['links'][0]['full_report'] );

echo "── Q2. the press in the e-mail ──\n";
$r  = confirm( $ct, 'yes' );
$fr = full_reports();
check( 'Q2.1 accepted, the seat sent', 'accepted' === ( body_of( $r )['status'] ?? '' ) && 'sent' === ( body_of( $r )['full_report']['state'] ?? '' ) );
check( 'Q2.2 one seat, one Full Report ticket fam:<pack>:<link> on the address that pressed', 1 === seats() && 1 === count( $fr ) && 'fam:' . $pack['id'] . ':' . $id === $fr[0]->external_ref
    && 'team+stranger@irislab.com' === $fr[0]->client_email && (int) $w->links[ $id ]->seat_invite_id === (int) $fr[0]->id );
check( 'Q2.3 the answer carries no link and no token', ! has_token( body_of( $r ) ) );
check( 'Q2.4 three mails: the confirm, the buyer, the person\'s present', 3 === count( $GLOBALS['mails'] ) && 'team+owner@irislab.com' === $GLOBALS['mails'][1]['to'] && 'team+stranger@irislab.com' === $GLOBALS['mails'][2]['to'] );
$inv = $GLOBALS['mails'][2];
preg_match( '/\?withdraw=([a-f0-9]{64})/', $inv['body'], $m );
check( 'Q2.5 the present: today\'s mail, the Full Report link, a withdraw link with the same token', false !== strpos( $inv['body'], 'Your Full Report is unlocked' )
    && false !== strpos( $inv['body'], 'rate-of-ageing-widget/?invite=' . $fr[0]->token ) && ( $m[1] ?? '' ) === $ct );
check( 'Q2.6 the buyer\'s mail: the seat line, no ticket', false !== strpos( $GLOBALS['mails'][1]['body'], 'Spouse now has their Full Report through your family pack' ) && false === strpos( $GLOBALS['mails'][1]['body'], $fr[0]->token ) );
check( 'Q2.7 the mint ran outside the seat\'s transaction', 0 === $w->implicit_commits );

echo "── Q3. pressed again ──\n";
$r = confirm( $ct, 'yes' );
check( 'Q3.1 accepted, seat state sent, still one seat, no mail', 'accepted' === ( body_of( $r )['status'] ?? '' ) && 'sent' === ( body_of( $r )['full_report']['state'] ?? '' ) && 1 === seats() && 3 === count( $GLOBALS['mails'] ) && 1 === count( full_reports() ) );

echo "── Q4. no seat left ──\n";
$w = pack_world();
$GLOBALS['options']['hdlv2_ff_timeline_inbox_proof'] = '1';
grant();
end( $w->packs )->seats_used = 5;
list( $id, , $ct ) = screen_yes();
$r = confirm( $ct, 'yes' );
check( 'Q4.1 accepted, state none, the buyer\'s mail only (no second mail to the person)', 'none' === ( body_of( $r )['full_report']['state'] ?? '' ) && 2 === count( $GLOBALS['mails'] ) && 'team+owner@irislab.com' === $GLOBALS['mails'][1]['to'] && 5 === seats() );

echo "── Q5. the present mail cannot go ──\n";
$w = pack_world();
$GLOBALS['options']['hdlv2_ff_timeline_inbox_proof'] = '1';
grant();
list( $id, , $ct ) = screen_yes();
$GLOBALS['mail_fail'] = true;
$r = confirm( $ct, 'yes' );
$GLOBALS['mail_fail'] = false;
check( 'Q5.1 accepted, state unsent (the practitioner can resend), the seat used', 'unsent' === ( body_of( $r )['full_report']['state'] ?? '' ) && 'accepted' === $w->links[ $id ]->status && 1 === seats() );

done();
