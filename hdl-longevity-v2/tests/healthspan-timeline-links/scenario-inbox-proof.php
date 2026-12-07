<?php
/**
 * Plan 59 (W-a) — a "Yes, share" counts only after the inbox has proved itself.
 *
 * The fault: whoever holds a link can answer the questions with any address and press "Yes, share". Before plan 59
 * that yes shared at once and mailed the typed address "You are on <name>'s healthspan timeline" (and, with a family
 * pack, a Full Report sign-in link). With hdlv2_ff_timeline_inbox_proof on, the yes on the screen shares nothing: one
 * neutral e-mail asks the inbox to confirm, and only the press in it shares, tells the buyer and gives the seat.
 *
 * Run:  php scenario-inbox-proof.php   (self-asserting, exit 0/1)
 */
require __DIR__ . '/stubs.php';

function gone( $r ) { return 404 === status_of( $r ) && array( 'code' => 'link_gone', 'message' => HDLV2_Timeline_Links::GONE ) === body_of( $r ); }
function proof_on() { $GLOBALS['options']['hdlv2_ff_timeline_inbox_proof'] = '1'; }
function confirm( $t, $decision = null ) {
    return HDLV2_Timeline_Links::rest_confirm( new FakeRequest( array( 'confirm_token' => $t, 'decision' => $decision ) ) );
}
function confirm_token( $mail ) { preg_match( '#' . preg_quote( PAGE, '#' ) . '\?confirm=([a-f0-9]{64})#', $mail['body'] ?? '', $m ); return $m[1] ?? ''; }
const STRANGER = 'team+stranger@irislab.com';
const WAIT     = 'Check your email. We sent a message to ' . STRANGER . ': press the button in it to finish. Until then nothing is shared.';

check( 'I0 HDLV2_Timeline_Links::rest_confirm() exists', method_exists( 'HDLV2_Timeline_Links', 'rest_confirm' ) );
if ( ! method_exists( 'HDLV2_Timeline_Links', 'rest_confirm' ) ) { done(); }

echo "── I1. the holder answers with an address that is not theirs and presses yes (S1) ──\n";
$w = world(); proof_on();
$id = body_of( create_link() )['id'];
list( $tok, $key ) = post_stage1( $id, STRANGER, 40, 'female', 0.96 );
$r = consent( $tok, $key, 'yes' );
$l = $w->links[ $id ];
check( 'I1.1 200 confirm_email, with screen sentence 1 naming the typed address', 200 === status_of( $r ) && array( 'status' => 'confirm_email', 'message' => WAIT ) === body_of( $r ) );
check( 'I1.2 the link is still invited, no consent time', 'invited' === $l->status && empty( $l->consent_at ) );
check( 'I1.3 the snapshot is held in the link\'s own columns, a token hash beside it', 0.96 == $l->shared_rate && 40 === (int) $l->shared_age && 'F' === $l->shared_sex
    && 1 === preg_match( '/^[a-f0-9]{64}$/', (string) $l->withdraw_token_hash ) );
$row = body_of( HDLV2_Timeline_Links::rest_list( owner_req() ) )['links'][0];
check( 'I1.4 the buyer\'s page: still invited, no numbers, no link to copy', 'invited' === $row['status'] && null === $row['shared'] && ! isset( $row['url'] ) );
check( 'I1.5 the buyer is told nothing: one mail in all, to the typed address', 1 === count( $GLOBALS['mails'] ) && STRANGER === $GLOBALS['mails'][0]['to'] );
$m = $GLOBALS['mails'][0];
check( 'I1.6 the subject', 'Confirm it is you: share your pace of ageing with Quim?' === $m['subject'] );
check( 'I1.7 the body: someone used the address, the three numbers named, one button "Yes, it was me"',
    false !== strpos( $m['body'], 'Someone answered Quim&#039;s invitation with this email address and chose to share three numbers with them: pace of ageing, age and sex. If it was you, press the button to confirm.' )
    && 1 === substr_count( $m['body'], 'Yes, it was me' ) );
check( 'I1.8 the body: ignore it otherwise; the same button withdraws later',
    false !== strpos( $m['body'], 'If it was not you, ignore this email. Nothing is shared and we will not write again.' )
    && false !== strpos( $m['body'], 'Changed your mind later? The same button lets you withdraw your numbers.' ) );
$ct = confirm_token( $m );
check( 'I1.9 the button opens the practitioner\'s page with ?confirm=<token>, and only the token\'s hash is stored', '' !== $ct && hash( 'sha256', $ct ) === $l->withdraw_token_hash && false === strpos( json_encode( (array) $l ), $ct ) );
check( 'I1.10 it claims nothing and shares nothing: no "You\'re on", no Full Report, no withdraw link, no numbers, no buyer address',
    false === stripos( $m['body'], 'You&#039;re on' ) && false === stripos( $m['body'], "You're on" ) && false === strpos( $m['body'], 'Full Report' )
    && false === strpos( $m['body'], '?withdraw=' ) && false === strpos( $m['body'], '0.96' ) && false === strpos( $m['body'], 'team+owner@irislab.com' ) );
check( 'I1.11 the legal footer', false !== strpos( $m['body'], 'NOT MEDICAL ADVICE' ) );
check( 'I1.12 nobody has joined through the buyer', 0 === HDLV2_Timeline_Links::joined_count( 701 ) );

echo "── I2. a second yes on the screen while it waits (S4) ──\n";
$hash = $l->withdraw_token_hash;
$r = consent( $tok, $key, 'yes' );
check( 'I2.1 the same answer, no second e-mail, the same token', array( 'status' => 'confirm_email', 'message' => WAIT ) === body_of( $r ) && 1 === count( $GLOBALS['mails'] ) && $hash === $l->withdraw_token_hash );

echo "── I3. the real person opens the e-mail, then presses yes (S2) ──\n";
$r = confirm( $ct );
check( 'I3.1 opening the page (no decision): 200 waiting, the buyer\'s first name', 200 === status_of( $r ) && array( 'status' => 'waiting', 'link_from' => 'Quim' ) === body_of( $r ) );
check( 'I3.2 opening it changes nothing (a mail scanner shares nothing)', 'invited' === $l->status && empty( $l->consent_at ) && 1 === count( $GLOBALS['mails'] ) );
$r = confirm( $ct, 'yes' );
check( 'I3.3 the press: 200 accepted, with the buyer\'s first name and the label', 200 === status_of( $r ) && array( 'status' => 'accepted', 'link_from' => 'Quim', 'label' => 'Spouse' ) === body_of( $r ) );
check( 'I3.4 the link: accepted, consent time set, the snapshot kept, the same token (it now withdraws)', 'accepted' === $l->status && ! empty( $l->consent_at )
    && 0.96 == $l->shared_rate && 40 === (int) $l->shared_age && 'F' === $l->shared_sex && $hash === $l->withdraw_token_hash );
check( 'I3.5 the buyer gets today\'s e-mail; no second e-mail to the person (plain case)', 2 === count( $GLOBALS['mails'] )
    && 'team+owner@irislab.com' === $GLOBALS['mails'][1]['to'] && false !== strpos( $GLOBALS['mails'][1]['body'], 'Spouse shared their pace of ageing with you' )
    && 'Spouse shared their pace of ageing with you' === $GLOBALS['mails'][1]['subject'] );
$row = body_of( HDLV2_Timeline_Links::rest_list( owner_req() ) )['links'][0];
check( 'I3.6 the buyer\'s page shows the three numbers', 'accepted' === $row['status'] && array( 'rate' => 0.96, 'age' => 40, 'sex' => 'F' ) === $row['shared'] );
check( 'I3.7 one person joined through the buyer', 1 === HDLV2_Timeline_Links::joined_count( 701 ) );

echo "── I4. the same e-mail later (S3, S4) ──\n";
check( 'I4.1 opened again: accepted, so the page offers the withdraw', array( 'status' => 'accepted', 'link_from' => 'Quim' ) === body_of( confirm( $ct ) ) );
$r = confirm( $ct, 'yes' );
check( 'I4.2 pressed twice: the same accepted answer, no e-mail', 'accepted' === ( body_of( $r )['status'] ?? '' ) && 2 === count( $GLOBALS['mails'] ) );
check( 'I4.3 a yes on the screen after the share: accepted, as today, no e-mail', 'accepted' === ( body_of( consent( $tok, $key, 'yes' ) )['status'] ?? '' ) && 2 === count( $GLOBALS['mails'] ) );
$r = HDLV2_Timeline_Links::rest_withdraw( new FakeRequest( array( 'withdraw_token' => $ct ) ) );
check( 'I4.4 the e-mail\'s token withdraws, as today', 'withdrawn' === ( body_of( $r )['status'] ?? '' ) && 'withdrawn' === $l->status && null === $l->shared_rate && null === $l->withdraw_token_hash );
check( 'I4.5 after the withdraw the e-mail\'s link is gone, opened or pressed', gone( confirm( $ct ) ) && gone( confirm( $ct, 'yes' ) ) && 'withdrawn' === $l->status );

echo "── I5. the numbers shared are the ones on file at the yes on the screen (S2) ──\n";
$w = world(); proof_on();
$id = body_of( create_link() )['id'];
list( $tok, $key ) = post_stage1( $id, STRANGER, 40, 'female', 0.96 );
consent( $tok, $key, 'yes' );
post_open( STRANGER, 47, 'male', 1.21 ); // the row for that address is overwritten before the press
confirm( confirm_token( $GLOBALS['mails'][0] ), 'yes' );
$l = $w->links[ $id ];
check( 'I5.1 accepted with the earlier three numbers, not the later ones', 'accepted' === $l->status && 0.96 == $l->shared_rate && 40 === (int) $l->shared_age && 'F' === $l->shared_sex );

echo "── I6. two yeses on the screen at the same moment (S4) ──\n";
$w = world(); proof_on();
$id = body_of( create_link() )['id'];
list( $tok, $key ) = post_stage1( $id, STRANGER );
$twin = str_repeat( '7', 64 );
$w->race = function ( $db, $table, $data, $where ) use ( $id, $twin ) {
    if ( false === strpos( $table, 'timeline_links' ) || 'invited' !== ( $where['status'] ?? '' ) ) return false;
    $db->links[ $id ]->withdraw_token_hash = hash( 'sha256', $twin ); // the twin committed first and sent its e-mail
    return true;
};
$r = consent( $tok, $key, 'yes' );
check( 'I6.1 the loser answers confirm_email and sends no e-mail; the twin\'s token stands', array( 'status' => 'confirm_email', 'message' => WAIT ) === body_of( $r )
    && ! $GLOBALS['mails'] && hash( 'sha256', $twin ) === $w->links[ $id ]->withdraw_token_hash );

echo "── I7. the e-mail\'s button pressed twice at the same moment (S4) ──\n";
$w = world(); proof_on();
$id = body_of( create_link() )['id'];
list( $tok, $key ) = post_stage1( $id, STRANGER );
consent( $tok, $key, 'yes' );
$ct = confirm_token( $GLOBALS['mails'][0] );
$w->race = function ( $db, $table, $data, $where ) use ( $id ) {
    if ( false === strpos( $table, 'timeline_links' ) || 'invited' !== ( $where['status'] ?? '' ) ) return false;
    $db->links[ $id ]->status = 'accepted'; // the twin's update landed first and it sent the buyer's e-mail
    return true;
};
$r = confirm( $ct, 'yes' );
check( 'I7.1 the loser answers accepted and sends nothing', array( 'status' => 'accepted', 'link_from' => 'Quim', 'label' => 'Spouse' ) === body_of( $r ) && 1 === count( $GLOBALS['mails'] ) );

echo "── I8. a no, a removal, the four-day end and a deletion clear the waiting snapshot ──\n";
$waiting = function () {
    global $w;
    $w = world(); proof_on();
    $id = body_of( create_link() )['id'];
    list( $tok, $key ) = post_stage1( $id, STRANGER );
    consent( $tok, $key, 'yes' );
    return array( $id, $tok, $key, confirm_token( $GLOBALS['mails'][0] ) );
};
$cleared = function ( $l ) { return null === $l->shared_rate && null === $l->shared_age && null === $l->shared_sex && null === $l->withdraw_token_hash; };
list( $id, $tok, $key, $ct ) = $waiting();
$r = consent( $tok, $key, 'no' );
check( 'I8.1 a no while it waits: declined, the snapshot and the token gone, the e-mail\'s link gone', 'declined' === ( body_of( $r )['status'] ?? '' ) && $cleared( $w->links[ $id ] )
    && gone( confirm( $ct ) ) && gone( confirm( $ct, 'yes' ) ) && 1 === count( $GLOBALS['mails'] ) );
list( $id, $tok, $key, $ct ) = $waiting();
HDLV2_Timeline_Links::rest_revoke( owner_req( array( 'id' => $id ) ) );
check( 'I8.2 the buyer removes the person while it waits: revoked, cleared, the e-mail\'s link gone', 'revoked' === $w->links[ $id ]->status && $cleared( $w->links[ $id ] ) && gone( confirm( $ct, 'yes' ) ) );
list( $id, $tok, $key, $ct ) = $waiting();
$w->invites[ (int) $w->links[ $id ]->invite_id ]->expires_at = gmdate( 'Y-m-d H:i:s', time() - 60 );
check( 'I8.3 after the four days the e-mail\'s link is gone, opened or pressed, nothing shared', gone( confirm( $ct ) ) && gone( confirm( $ct, 'yes' ) ) && 'invited' === $w->links[ $id ]->status && 1 === count( $GLOBALS['mails'] ) );
$row = body_of( HDLV2_Timeline_Links::rest_list( owner_req() ) )['links'][0];
check( 'I8.4 the buyer\'s page then ends it, and the snapshot and the token go with it', 'expired' === $row['status'] && 'expired' === $w->links[ $id ]->status && $cleared( $w->links[ $id ] ) );
list( $id, $tok, $key, $ct ) = $waiting();
HDLV2_Timeline_Links::forget_client( 122, 701, 'team+owner@irislab.com' );
check( 'I8.5 the buyer\'s record deleted: the row goes, the e-mail\'s link gone', ! isset( $w->links[ $id ] ) && gone( confirm( $ct, 'yes' ) ) );
list( $id, $tok, $key, $ct ) = $waiting();
$w->progress[21]->deleted_at = gmdate( 'Y-m-d H:i:s' );
check( 'I8.6 the buyer\'s record gone before the press: gone, nothing shared, no e-mail', gone( confirm( $ct, 'yes' ) ) && 'invited' === $w->links[ $id ]->status && 1 === count( $GLOBALS['mails'] ) );

echo "── I9. the e-mail cannot go ──\n";
$w = world(); proof_on();
$id = body_of( create_link() )['id'];
list( $tok, $key ) = post_stage1( $id, STRANGER );
$GLOBALS['mail_fail'] = true;
$r = consent( $tok, $key, 'yes' );
$GLOBALS['mail_fail'] = false;
check( 'I9.1 503 with a plain sentence; nothing is held, so a later yes can try again', 503 === status_of( $r ) && 'mail_not_sent' === body_of( $r )['code']
    && 'We could not send the email just now. Please try again.' === body_of( $r )['message'] && 'invited' === $w->links[ $id ]->status && null === $w->links[ $id ]->withdraw_token_hash && null === $w->links[ $id ]->shared_rate );
$r = consent( $tok, $key, 'yes' );
check( 'I9.2 the next yes sends it', 'confirm_email' === ( body_of( $r )['status'] ?? '' ) && 2 === count( $GLOBALS['mails'] ) && '' !== confirm_token( $GLOBALS['mails'][1] ) );

echo "── I10. what plan 53 closed stays closed with the switch on ──\n";
$w = world(); proof_on();
$l1 = body_of( create_link( array( 'label' => 'Mum', 'relationship' => 'parent' ) ) )['id'];
$l2 = body_of( create_link( array( 'label' => 'Mother', 'relationship' => 'parent' ) ) )['id'];
list( $tok1, $k1 ) = post_stage1( $l1, 'rel@example.test', 61, 'female', 1.04 );
post_stage1( $l2, 'rel@example.test', 61, 'female', 0.98 );
check( 'I10.1 a yes with a planted key: the 404 body, no e-mail', gone( consent( $tok1, $k1, 'yes' ) ) && ! $GLOBALS['mails'] && null === $w->links[ $l1 ]->withdraw_token_hash );
$w = world(); proof_on();
$id = body_of( create_link() )['id'];
list( $tok, $key ) = post_stage1( $id, 'teen@example.test', 16 );
check( 'I10.2 under 18: 403, no e-mail', 403 === status_of( consent( $tok, $key, 'yes' ) ) && ! $GLOBALS['mails'] );

echo "── I11. the switch ──\n";
$w = world();
$GLOBALS['routes'] = array();
HDLV2_Timeline_Links::register_routes();
check( 'I11.1 off: /timeline/confirm is not registered', ! isset( $GLOBALS['routes']['hdl-v2/v1/timeline/confirm'] ) );
proof_on();
$GLOBALS['routes'] = array();
HDLV2_Timeline_Links::register_routes();
$rt = $GLOBALS['routes']['hdl-v2/v1/timeline/confirm'] ?? array();
check( 'I11.2 on: POST /timeline/confirm, open (the token is the access), handled by rest_confirm', 'POST' === ( $rt['methods'] ?? '' ) && '__return_true' === ( $rt['permission_callback'] ?? '' )
    && array( 'HDLV2_Timeline_Links', 'rest_confirm' ) === ( $rt['callback'] ?? null ) );
$w = world();
$GLOBALS['options']['hdlv2_ff_timeline_inbox_proof'] = '0';
$id = body_of( create_link() )['id'];
list( $tok, $key ) = post_stage1( $id, STRANGER );
$r = consent( $tok, $key, 'yes' );
check( 'I11.3 "0" reads as off: today\'s yes (accepted at once, two e-mails)', 'accepted' === ( body_of( $r )['status'] ?? '' ) && 2 === count( $GLOBALS['mails'] ) );
list( $id, $tok, $key, $ct ) = $waiting();
$GLOBALS['options']['hdlv2_ff_timeline_inbox_proof'] = '0';
check( 'I11.4 a real waiting token after the switch goes off: gone, nothing shared', gone( confirm( $ct ) ) && gone( confirm( $ct, 'yes' ) ) && 'invited' === $w->links[ $id ]->status && 1 === count( $GLOBALS['mails'] ) );

echo "── I12. the decision ──\n";
list( $id, $tok, $key, $ct ) = $waiting();
check( 'I12.1 a decision that is neither absent nor yes → 400, nothing changed', 400 === status_of( confirm( $ct, 'no' ) ) && 400 === status_of( confirm( $ct, 'maybe' ) ) && 'invited' === $w->links[ $id ]->status );

echo "── I13. the press is the moment of consent: under 18 then, nothing is shared (review W4) ──\n";
list( $id, $tok, $key, $ct ) = $waiting();
post_open( STRANGER, 16, 'female', 0.90 ); // the row for that address now says 16
$r = confirm( $ct, 'yes' );
check( 'I13.1 the press → 403 adults_only, nothing shared, no mail', 403 === status_of( $r ) && 'adults_only' === body_of( $r )['code'] && 'invited' === $w->links[ $id ]->status && 1 === count( $GLOBALS['mails'] ) );
check( 'I13.2 the waiting snapshot and the token go', null === $w->links[ $id ]->shared_rate && null === $w->links[ $id ]->withdraw_token_hash && gone( confirm( $ct, 'yes' ) ) );

done();
