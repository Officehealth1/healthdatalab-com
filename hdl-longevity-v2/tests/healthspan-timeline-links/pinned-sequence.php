<?php
/**
 * Plan 59 — one fixed run through every answer and mail of the links path, printed as JSON with the random tokens and
 * the times masked. scenario-switch-off.php runs it against the class at 6aa1237 and against this one (HDLV2_LINKS_SRC)
 * and compares the two outputs. Argument: the value of hdlv2_ff_timeline_inbox_proof, or "absent".
 */
require __DIR__ . '/stubs.php';

$out  = array();
$note = function ( $what, $r ) use ( &$out ) { $out[] = array( $what, status_of( $r ), body_of( $r ) ); };
$w = world();
if ( 'absent' !== ( $argv[1] ?? 'absent' ) ) {
    $GLOBALS['options']['hdlv2_ff_timeline_inbox_proof'] = $argv[1];
}
$a = body_of( create_link() )['id'];
$b = body_of( create_link( array( 'label' => 'Mum', 'relationship' => 'parent' ) ) )['id'];
$c = body_of( create_link( array( 'label' => 'Kid', 'relationship' => 'child' ) ) )['id'];
$d = body_of( create_link( array( 'label' => 'Friend', 'relationship' => 'friend' ) ) )['id'];
list( $ta, $ka ) = post_stage1( $a, 'team+sam@irislab.com', 40, 'female', 0.96 );
list( $tb, $kb ) = post_stage1( $b, 'team+mum@irislab.com', 70, 'female', 1.10 );
list( $tc, $kc ) = post_stage1( $c, 'team+kid@irislab.com', 16, 'male', 0.90 );
list( $td, $kd ) = post_stage1( $d, 'team+friend@irislab.com', 50, 'male', 1.00 );
$note( 'yes a', consent( $ta, $ka, 'yes' ) );
$note( 'yes a again', consent( $ta, $ka, 'yes' ) );
$note( 'no a after yes', consent( $ta, $ka, 'no' ) );
$note( 'no b', consent( $tb, $kb, 'no' ) );
$note( 'yes b after no', consent( $tb, $kb, 'yes' ) );
$note( 'yes c under 18', consent( $tc, $kc, 'yes' ) );
$note( 'yes d wrong key', consent( $td, str_repeat( '0', 64 ), 'yes' ) );
$note( 'list', HDLV2_Timeline_Links::rest_list( owner_req() ) );
preg_match( '/\?withdraw=([a-f0-9]{64})/', $GLOBALS['mails'][1]['body'] ?? '', $m );
$note( 'withdraw a', HDLV2_Timeline_Links::rest_withdraw( new FakeRequest( array( 'withdraw_token' => $m[1] ?? '' ) ) ) );
$note( 'withdraw a again', HDLV2_Timeline_Links::rest_withdraw( new FakeRequest( array( 'withdraw_token' => $m[1] ?? '' ) ) ) );
$w->invites[ (int) $w->links[ $d ]->invite_id ]->expires_at = gmdate( 'Y-m-d H:i:s', time() - 60 );
$note( 'revoke b', HDLV2_Timeline_Links::rest_revoke( owner_req( array( 'id' => $b ) ) ) );
$note( 'list at the end', HDLV2_Timeline_Links::rest_list( owner_req() ) );
$GLOBALS['routes'] = array();
HDLV2_Timeline_Links::register_routes();
$rows = array_map( function ( $l ) { return (array) $l; }, $w->links );

$mask = function ( $s ) { return preg_replace( array( '/[a-f0-9]{64}/', '/\d{4}-\d\d-\d\d \d\d:\d\d:\d\d/' ), array( 'TOKEN', 'TIME' ), $s ); };
echo $mask( json_encode( array( 'answers' => $out, 'mails' => $GLOBALS['mails'], 'rows' => $rows, 'routes' => array_keys( $GLOBALS['routes'] ) ), JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES ) ) . "\n";
