<?php
/**
 * Plan 53 — the inviter cannot say yes for the person they invited (security review of build 51, finding 1).
 *
 * The attack: one client makes links L1 and L2. They answer the free check through L1 themselves with a relative's
 * address, age and sex, and keep the key the reply hands their browser. The relative answers honestly through L2
 * (or through the practitioner's open check). A lead is one row per address, so the relative's answers replace the
 * planted ones. The client then posts a yes on L1 with the planted key. Before plan 53 that yes copied the relative's
 * real pace of ageing, age and sex onto the client's Timeline: the key covered the age and sex only, and the link's
 * own lead_id was a fallback even before any yes.
 *
 * Run:  php scenario-forged-yes.php   (self-asserting, exit 0/1)
 */
require __DIR__ . '/stubs.php';

function gone( $r ) { return 404 === status_of( $r ) && array( 'code' => 'link_gone', 'message' => HDLV2_Timeline_Links::GONE ) === body_of( $r ); }
const REL = 'rel@example.test';
const X   = array( 'q2a' => '3', 'q2b' => '2', 'q3' => '4', 'q4' => '2', 'q5' => '3' ); // planted by the client
const Y   = array( 'q2a' => '1', 'q2b' => '4', 'q3' => '2', 'q4' => '5', 'q5' => '1' ); // the relative's own

echo "── F1. the plant on L1, the relative answers L2 and says no there, the client says yes on L1 ──\n";
$w  = world();
$l1 = body_of( create_link( array( 'label' => 'Mum', 'relationship' => 'parent' ) ) )['id'];
$l2 = body_of( create_link( array( 'label' => 'Mother', 'relationship' => 'parent' ) ) )['id'];
list( $tok1, $k1 ) = post_stage1( $l1, REL, 61, 'female', 1.04, X ); // the client, in their own browser
list( $tok2, $k2 ) = post_stage1( $l2, REL, 61, 'female', 0.98, Y ); // the relative: the same age and sex, their own answers
check( 'F1.1 (setup) one lead for the address, holding the relative\'s answers', 1 === count( $w->leads ) && 0.98 == end( $w->leads )->rate_of_ageing );
check( 'F1.2 the relative\'s no on L2 with L2\'s key → declined', 'declined' === ( body_of( consent( $tok2, $k2, 'no' ) )['status'] ?? '' ) );
$r = consent( $tok1, $k1, 'yes' );
check( 'F1.3 the client\'s yes on L1 with the planted key → the 404 body', gone( $r ) );
check( 'F1.4 L1 still invited, nothing shared on it', 'invited' === $w->links[ $l1 ]->status && null === $w->links[ $l1 ]->shared_rate && null === $w->links[ $l1 ]->shared_age && null === $w->links[ $l1 ]->shared_sex );
check( 'F1.5 no mail queued', ! $GLOBALS['mails'] );
$list = json_encode( body_of( HDLV2_Timeline_Links::rest_list( owner_req() ) ) );
check( 'F1.6 the client\'s list carries none of the relative\'s numbers', false === strpos( $list, '0.98' ) && false === strpos( $list, '"shared":{' ) );

echo "── F1b. the same, without the no: the relative has not decided on L2 yet ──\n";
$w  = world();
$l1 = body_of( create_link( array( 'label' => 'Mum', 'relationship' => 'parent' ) ) )['id'];
$l2 = body_of( create_link( array( 'label' => 'Mother', 'relationship' => 'parent' ) ) )['id'];
list( $tok1, $k1 ) = post_stage1( $l1, REL, 61, 'female', 1.04, X );
list( $tok2, $k2 ) = post_stage1( $l2, REL, 61, 'female', 0.98, Y );
check( 'F1b.1 the yes on L1 with the planted key → the 404 body, nothing shared, no mail', gone( consent( $tok1, $k1, 'yes' ) ) && null === $w->links[ $l1 ]->shared_rate && ! $GLOBALS['mails'] );
check( 'F1b.2 the relative\'s own yes on L2 still works, with their numbers', 'accepted' === ( body_of( consent( $tok2, $k2, 'yes' ) )['status'] ?? '' ) && 0.98 == $w->links[ $l2 ]->shared_rate );

echo "── F2. the plant on L1, the relative answers through the open check (no ticket), the client says yes on L1 ──\n";
$w  = world();
$l1 = body_of( create_link( array( 'label' => 'Mum', 'relationship' => 'parent' ) ) )['id'];
list( $tok1, $k1 ) = post_stage1( $l1, REL, 61, 'female', 1.04, X );
post_open( REL, 61, 'female', 0.98, Y );
check( 'F2.1 (setup) the row keeps L1\'s ticket and holds the relative\'s answers', (int) end( $w->leads )->invite_id === (int) $w->links[ $l1 ]->invite_id && 0.98 == end( $w->leads )->rate_of_ageing );
check( 'F2.2 the yes on L1 with the planted key → the 404 body, nothing shared, no mail', gone( consent( $tok1, $k1, 'yes' ) ) && 'invited' === $w->links[ $l1 ]->status && null === $w->links[ $l1 ]->shared_rate && ! $GLOBALS['mails'] );

echo "── F3. the honest path ──\n";
$w  = world();
$l1 = body_of( create_link( array( 'label' => 'Mum', 'relationship' => 'parent' ) ) )['id'];
list( $tok1, $k1 ) = post_stage1( $l1, REL, 61, 'female', 0.98, Y ); // the relative, through L1
$lead = end( $w->leads );
$r = consent( $tok1, $k1, 'yes' );
$l = $w->links[ $l1 ];
check( 'F3.1 the yes with the key from that reply → accepted', 200 === status_of( $r ) && 'accepted' === ( body_of( $r )['status'] ?? '' ) && 'accepted' === $l->status );
check( 'F3.2 the three values are the row\'s', (float) $lead->rate_of_ageing == $l->shared_rate && 61 === (int) $l->shared_age && 'F' === $l->shared_sex );
check( 'F3.3 two mails: the client and the relative', 2 === count( $GLOBALS['mails'] ) && REL === $GLOBALS['mails'][1]['to'] );
$r = consent( $tok1, $k1, 'yes' );
check( 'F3.4 a second yes with the same key → the same accepted answer, no second mail', 'accepted' === ( body_of( $r )['status'] ?? '' ) && 2 === count( $GLOBALS['mails'] ) );
$lead->invite_id = 4321; // a seat's confirm moves the lead's invite_id on to the Full Report ticket (DB5)
$r = consent( $tok1, $k1, 'yes' );
check( 'F3.5 after the lead moved on, the accepted link still answers a repeat yes from its own lead', 'accepted' === ( body_of( $r )['status'] ?? '' ) && 2 === count( $GLOBALS['mails'] ) );

echo "── F4. as before: under 18, a wrong key ──\n";
$w  = world();
$l1 = body_of( create_link( array( 'label' => 'Kid', 'relationship' => 'child' ) ) )['id'];
list( $tok1, $k1 ) = post_stage1( $l1, 'kid@example.test', 16, 'male', 0.90, Y );
$r = consent( $tok1, $k1, 'yes' );
check( 'F4.1 age 16 → 403 adults_only, nothing shared, no mail', 403 === status_of( $r ) && 'adults_only' === body_of( $r )['code'] && null === $w->links[ $l1 ]->shared_rate && ! $GLOBALS['mails'] );
$w  = world();
$l1 = body_of( create_link() )['id'];
list( $tok1 ) = post_stage1( $l1, REL, 61, 'female', 0.98, Y );
check( 'F4.2 a wrong key → the 404 body, still invited', gone( consent( $tok1, str_repeat( '0', 64 ), 'yes' ) ) && 'invited' === $w->links[ $l1 ]->status );

done();
