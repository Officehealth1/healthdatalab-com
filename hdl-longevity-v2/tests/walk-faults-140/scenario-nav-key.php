<?php
/**
 * Plan 140 B4: a buyer's form key opened where another client is signed in shows none of that client's menu.
 *   php tests/walk-faults-140/scenario-nav-key.php
 */
require dirname( __DIR__ ) . '/dashboard-products/stubs.php';
function wp_unslash( $x ) { return $x; }
class HDL_Stage1_Ticket {
    public static $calls = 0;
    public static function browser_row( $t ) { self::$calls++; return in_array( $t, array( 'live', 'live2' ), true ) ? (object) array( 'client_user_id' => 802 ) : null; }
}
require_once dirname( __DIR__, 2 ) . '/includes/sprint-4/class-hdlv2-client-dashboard.php';
$GLOBALS['users'][801] = array( 'a@stby.test', 'A', array( 'um_client' ) );
$GLOBALS['users'][802] = array( 'b@stby.test', 'B', array( 'um_client' ) );
$wpdb = fresh();
function menu_first( $uid, $token ) {
    $GLOBALS['current_user'] = $uid;
    $_GET = array( 'token' => $token );
    $items = HDLV2_Client_Dashboard::get_instance()->filter_client_nav( array( (object) array( 'url' => 'https://stby.test/clients/', 'title' => 'Dashboard' ), (object) array( 'url' => 'https://stby.test/logout/', 'title' => 'Logout' ) ), null );
    return $items[0]->title;
}
function menu_count( $uid, $token ) {
    $GLOBALS['current_user'] = $uid;
    $_GET = null === $token ? array() : array( 'token' => $token );
    return count( HDLV2_Client_Dashboard::get_instance()->filter_client_nav( array(
        (object) array( 'url' => 'https://stby.test/clients/', 'title' => 'Dashboard' ),
        (object) array( 'url' => 'https://stby.test/account/', 'title' => 'My Profile' ),
    ), null ) );
}
check( 'B4.1 A signed in, B\'s key: one neutral Home item, none of A\'s', 1 === menu_count( 801, 'live' ) && 'Home' === menu_first( 801, 'live' ) );
check( 'B4.2 A signed in, A\'s own form (a row token, not a key): menu as today', 2 === menu_count( 801, str_repeat( 'a', 64 ) ) );
check( 'B4.3 the key\'s own person signed in: menu as today', 2 === menu_count( 802, 'live' ) );
check( 'B4.4 signed in, no token: menu as today', 2 === menu_count( 801, null ) );
check( 'B4.5 nobody signed in: untouched', 2 === menu_count( 0, 'live' ) );
HDL_Stage1_Ticket::$calls = 0;
$GLOBALS['current_user'] = 801; $_GET = array( 'token' => 'live2' );
for ( $i = 0; $i < 3; $i++ ) HDLV2_Client_Dashboard::get_instance()->filter_client_nav( array( (object) array( 'url' => 'https://stby.test/clients/', 'title' => 'Dashboard' ) ), null );
check( 'B4.6 three menus on one page ask the key once', 1 === HDL_Stage1_Ticket::$calls, 'calls=' . HDL_Stage1_Ticket::$calls );
done();
