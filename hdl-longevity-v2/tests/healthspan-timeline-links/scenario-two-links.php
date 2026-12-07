<?php
/**
 * Plan 51 B — one person invited by two clients of the same practitioner, with the same address. A lead is one row
 * per address and practitioner, so their second Stage 1 moves the lead on to the second link's ticket. The link
 * learns its lead when its ticket is used (HDLV2_Timeline_Links::ticket_used, called by the lead POST:
 * scenario-verify T3.7), not only at the yes.
 *
 * Plan 53 changed B1.5: the first link no longer takes their yes. Its key was made over the answers it received, and
 * the second answers replaced them; the link's own lead is followed only once the link is accepted. Otherwise the
 * inviter, who can answer their own link with someone else's address, could say yes for that person
 * (scenario-forged-yes). The first link runs out by itself; the yes on the second stands (B1.8).
 *
 * Run:  php scenario-two-links.php   (self-asserting, exit 0/1)
 */
require __DIR__ . '/stubs.php';

function gone( $r ) { return 404 === status_of( $r ) && array( 'code' => 'link_gone', 'message' => HDLV2_Timeline_Links::GONE ) === body_of( $r ); }
const SAM = 'sam@example.test';

check( 'B0 HDLV2_Timeline_Links::ticket_used() exists (the lead POST calls it)', method_exists( 'HDLV2_Timeline_Links', 'ticket_used' ) );

echo "── B1. answered through link A, then through link B, then yes on A ──\n";
$w = world();
$a = body_of( create_link() )['id'];                                                                          // client 701's link
$b = body_of( HDLV2_Timeline_Links::rest_create( owner_req( array( 'label' => 'Mum', 'relationship' => 'parent' ), OTHER_T ) ) )['id']; // client 702's
list( $tok_a, $key_a ) = post_stage1( $a, SAM, 61, 'female', 1.04 );
check( 'B1.1 (setup) after A\'s Stage 1 the link holds the lead, still invited, nothing shared', 'invited' === $w->links[ $a ]->status && null !== $w->links[ $a ]->lead_id && null === $w->links[ $a ]->shared_rate );
list( $tok_b, $key_b ) = post_stage1( $b, SAM, 61, 'female', 0.98 ); // the same person: new answers, the same age and sex
$lead = $w->leads[ (int) $w->links[ $a ]->lead_id ];
check( 'B1.2 (setup) one lead for the address, now on B\'s ticket', 1 === count( $w->leads ) && (int) $lead->invite_id === (int) $w->links[ $b ]->invite_id );
check( 'B1.3 a wrong key on A → the same 404 body, nothing shared', gone( consent( $tok_a, str_repeat( '0', 64 ), 'yes' ) ) && 'invited' === $w->links[ $a ]->status );
check( 'B1.4 B\'s key on A → the same 404 body', gone( consent( $tok_a, $key_b, 'yes' ) ) );
$r = consent( $tok_a, $key_a, 'yes' );
$l = $w->links[ $a ];
check( 'B1.5 yes on A with A\'s key → the 404 body (plan 53: the answers it was keyed over were replaced through B)', gone( $r ) && 'invited' === $l->status );
check( 'B1.6 nothing crossed onto A', null === $l->shared_rate && null === $l->shared_age && null === $l->shared_sex );
check( 'B1.7 no mail', ! $GLOBALS['mails'] );
$r = consent( $tok_b, $key_b, 'yes' );
check( 'B1.8 yes on B with B\'s key → accepted, with the lead as it stands', 200 === status_of( $r ) && 'accepted' === $w->links[ $b ]->status && (int) $w->links[ $b ]->lead_id === (int) $lead->id
    && (float) $lead->rate_of_ageing == $w->links[ $b ]->shared_rate && 'F' === $w->links[ $b ]->shared_sex );
foreach ( array( OWNER_T => 'A\'s', OTHER_T => 'B\'s' ) as $t => $who ) {
    $json = json_encode( body_of( HDLV2_Timeline_Links::rest_list( owner_req( array(), $t ) ) ) );
    check( "B1.9 $who inviter's list shows no lead and no address", false === strpos( $json, 'lead' ) && false === strpos( $json, 'sam@' ) && false === strpos( $json, 'example.test' ) && false === strpos( $json, (string) $lead->id ) );
}

echo "── B4. a shared inbox: another person's answers replace the row before A's yes ──\n";
$w = world();
$a = body_of( create_link() )['id'];
$b = body_of( HDLV2_Timeline_Links::rest_create( owner_req( array( 'label' => 'Dad', 'relationship' => 'parent' ), OTHER_T ) ) )['id'];
list( $tok_a, $key_a ) = post_stage1( $a, SAM, 61, 'female', 1.04 );  // she answers A
list( $tok_b, $key_b ) = post_stage1( $b, SAM, 66, 'male', 1.21 );    // he answers B from the same inbox
check( 'B4.1 yes on A with her own key → the same 404 body; his numbers do not cross; no mail', gone( consent( $tok_a, $key_a, 'yes' ) )
    && 'invited' === $w->links[ $a ]->status && null === $w->links[ $a ]->shared_rate && ! $GLOBALS['mails'] );
check( 'B4.2 his own yes on B still works, with his numbers', 'accepted' === ( body_of( consent( $tok_b, $key_b, 'yes' ) )['status'] ?? '' )
    && 66 === (int) $w->links[ $b ]->shared_age && 'M' === $w->links[ $b ]->shared_sex );
$w = world();
$a = body_of( create_link() )['id'];
list( $tok_a, $key_a ) = post_stage1( $a, SAM, 61, 'female', 1.04 );
$l = $w->leads[ (int) $w->links[ $a ]->lead_id ];
$l->visitor_age = 66; $l->stage1_data = json_encode( array( 'q1_age' => 66, 'q1_sex' => 'male' ) ); // the open widget, no ticket: invite_id kept
check( 'B4.3 another person through the open widget (the row keeps A\'s ticket) → the same 404 body', gone( consent( $tok_a, $key_a, 'yes' ) ) && null === $w->links[ $a ]->shared_rate );

echo "── B2. the tie is written once, on an invited link only ──\n";
$w = world();
$a = body_of( create_link() )['id'];
$w->links[ $a ]->status = 'revoked';
post_stage1( $a, SAM );
check( 'B2.1 a link ended before the answers → no lead written', null === $w->links[ $a ]->lead_id && 'revoked' === $w->links[ $a ]->status );
$w = world();
$a = body_of( create_link() )['id'];
$w->links[ $a ]->lead_id = 7;
HDLV2_Timeline_Links::ticket_used( (int) $w->links[ $a ]->invite_id, 950, 40 );
check( 'B2.2 a link that already holds a lead keeps it', 7 === (int) $w->links[ $a ]->lead_id );
HDLV2_Timeline_Links::ticket_used( 12345, 950, 40 );
check( 'B2.3 a ticket that is no link\'s → nothing written', 7 === (int) $w->links[ $a ]->lead_id && 1 === count( $w->links ) );
check( 'B2.4 nothing above sent mail', ! $GLOBALS['mails'] );

echo "── B3. a no, then deletion: the tie does not outlive them ──\n";
$w = world();
$a = body_of( create_link() )['id'];
list( $tok, $key ) = post_stage1( $a, SAM );
consent( $tok, $key, 'no' );
check( 'B3.1 no → declined, and the link no longer holds their lead', 'declined' === $w->links[ $a ]->status && null === $w->links[ $a ]->lead_id && ! $GLOBALS['mails'] );
$w = world();
$a = body_of( create_link() )['id'];
post_stage1( $a, SAM );
check( 'B3.2 the person deleted as a client before any yes → the link tied to their lead goes (DB6)', 1 === HDLV2_Timeline_Links::forget_client( 122, 555, SAM ) && ! isset( $w->links[ $a ] ) );

done();
