<?php
/**
 * Plan 105 (2026-12-13) — the token shortcut keeps WordPress's forged-request
 * check. Standalone, no WP, no DB, no network.
 *
 * hdlv2_token_shortcut() runs on rest_authentication_errors at priority 5,
 * before WordPress's own rest_cookie_check_errors() at 100 (copied below from
 * WP 6.9.4, wp-includes/rest-api.php). Each case runs the two in that order,
 * as WordPress does, and reads the answer and who is signed in afterwards.
 * "Without the plugin" runs WordPress's check alone on the same request.
 *
 *  (a) Story 1: on a route that is not a V2 token route the shortcut does
 *      nothing, whatever the raw address carries: the answer is WordPress's.
 *  (b) Story 2: on a V2 token route, a signed-in browser with no valid nonce
 *      goes on signed out, exactly like a signed-out visitor with that token.
 *  (c) Story 3: honest flows answer as before (signed-out token visitor, the
 *      stale-nonce rescue, a signed-in page with its nonce, every token route).
 *  (d) Row 4: the route is read as WordPress reads it (letter case, the
 *      ?rest_route= spelling, a trailing slash, ?rest_route= over the path).
 *
 *   Run:  php tests/token-shortcut/test-token-shortcut.php   (exit 0/1)
 */

error_reporting( E_ALL & ~E_DEPRECATED & ~E_WARNING & ~E_NOTICE );
define( 'ABSPATH', __DIR__ . '/' );

$pass = 0; $fail = 0;
function ok( $name, $cond ) {
    global $pass, $fail;
    echo ( $cond ? 'PASS' : 'FAIL' ) . " | $name\n";
    $cond ? $pass++ : $fail++;
}

// ── WP stubs: file scope of hdl-longevity-v2.php ──
function plugin_dir_path( $f ) { return rtrim( dirname( $f ), '/' ) . '/'; }
function plugin_dir_url( $f ) { return 'https://stby.test/wp-content/plugins/hdl-longevity-v2/'; }
function register_activation_hook( $f, $cb ) {}
function register_deactivation_hook( $f, $cb ) {}
function add_filter( $h, $cb = null, $p = 10, $a = 1 ) {}
function add_action( $h, $cb = null, $p = 10, $a = 1 ) {}
function __( $s ) { return $s; }

// ── WP stubs: what the two filters call ──
class WP_Error {
    public $code;
    public function __construct( $code = '', $msg = '', $data = '' ) { $this->code = $code; }
}
function is_wp_error( $x ) { return $x instanceof WP_Error; }
function untrailingslashit( $s ) { return rtrim( $s, '/\\' ); }
function is_user_logged_in() { return $GLOBALS['current_user_id'] > 0; }
function wp_set_current_user( $id ) { $GLOBALS['current_user_id'] = (int) $id; }
// A nonce is valid only for the user it was made for: 'nonce-for-<id>'.
function wp_verify_nonce( $nonce, $action = -1 ) {
    return ( 'wp_rest' === $action && 'nonce-for-' . $GLOBALS['current_user_id'] === (string) $nonce ) ? 1 : false;
}
function wp_create_nonce( $action = -1 ) { return 'nonce-for-' . $GLOBALS['current_user_id']; }
function rest_get_server() { return new class { public function send_header( $k, $v ) {} }; }

/** WP 6.9.4 rest_cookie_check_errors(), wp-includes/rest-api.php:1109, unchanged. */
function wp_rest_cookie_check_errors( $result ) {
    if ( ! empty( $result ) ) {
        return $result;
    }
    global $wp_rest_auth_cookie;
    if ( true !== $wp_rest_auth_cookie && is_user_logged_in() ) {
        return $result;
    }
    $nonce = null;
    if ( isset( $_REQUEST['_wpnonce'] ) ) {
        $nonce = $_REQUEST['_wpnonce'];
    } elseif ( isset( $_SERVER['HTTP_X_WP_NONCE'] ) ) {
        $nonce = $_SERVER['HTTP_X_WP_NONCE'];
    }
    if ( null === $nonce ) {
        wp_set_current_user( 0 );
        return true;
    }
    $result = wp_verify_nonce( $nonce, 'wp_rest' );
    if ( ! $result ) {
        add_filter( 'rest_send_nocache_headers', '__return_true', 20 );
        return new WP_Error( 'rest_cookie_invalid_nonce', __( 'Cookie check failed' ), array( 'status' => 403 ) );
    }
    rest_get_server()->send_header( 'X-WP-Nonce', wp_create_nonce( 'wp_rest' ) );
    return true;
}

/** php://input for the JSON-body cases (the CLI has none). */
class Hdlv2TestInput {
    public static $body = '';
    public $context;
    private $pos = 0;
    public function stream_open( $path, $mode, $options, &$opened ) { return 'php://input' === strtolower( $path ); }
    public function stream_read( $n ) { $r = (string) substr( self::$body, $this->pos, $n ); $this->pos += strlen( $r ); return $r; }
    public function stream_eof() { return $this->pos >= strlen( self::$body ); }
    public function stream_stat() { return array(); }
}

require dirname( __DIR__, 2 ) . '/hdl-longevity-v2.php';

if ( ! function_exists( 'hdlv2_token_shortcut' ) ) {
    ok( 'hdlv2_token_shortcut() is defined by the loader', false );
    echo "\nTOTAL: $pass passed, $fail failed\n";
    exit( 1 );
}

$TOK   = str_repeat( 'ab', 32 ); // 64-hex shape
$CLIENT = 42; $PRAC = 3;

/**
 * One request through priority 5 then priority 100.
 *   route   what WordPress serves (query var rest_route)
 *   uri     the raw address (defaults to /wp-json<route>)
 *   user    cookie user id (0 = signed out)
 *   nonce   null (none) | 'valid' | 'stale' | any string, sent as X-WP-Nonce
 *   token   where the token sits: 'get' | 'post' | 'json' | null
 * Returns "<answer> as <user id>", answer = ok | <error code> | none.
 */
function run( array $o, $plugin = true ) {
    $route = $o['route'];
    $_GET = $_POST = $_REQUEST = array();
    unset( $_SERVER['HTTP_X_WP_NONCE'], $_SERVER['CONTENT_TYPE'] );
    Hdlv2TestInput::$body = '';
    $_SERVER['REQUEST_URI'] = $o['uri'] ?? '/wp-json' . $route;
    $GLOBALS['wp'] = (object) array( 'query_vars' => array( 'rest_route' => $route ) );

    $user = $o['user'] ?? 0;
    $GLOBALS['current_user_id']     = $user;
    $GLOBALS['wp_rest_auth_cookie'] = $user > 0 ? true : null;

    $nonce = $o['nonce'] ?? null;
    if ( 'valid' === $nonce ) $nonce = 'nonce-for-' . $user;
    if ( 'stale' === $nonce ) $nonce = 'nonce-for-999';
    if ( null !== $nonce ) $_SERVER['HTTP_X_WP_NONCE'] = $nonce;

    $tok = $o['tok'] ?? $GLOBALS['TOK'];
    switch ( $o['token'] ?? null ) {
        case 'get':  $_GET['token'] = $_REQUEST['token'] = $tok; break;
        case 'post': $_POST['token'] = $_REQUEST['token'] = $tok; break;
        case 'json':
            $_SERVER['CONTENT_TYPE'] = 'application/json';
            Hdlv2TestInput::$body    = json_encode( array( 'token' => $tok ) );
            break;
    }
    foreach ( $o['get'] ?? array() as $k => $v ) { $_GET[ $k ] = $_REQUEST[ $k ] = $v; }

    stream_wrapper_unregister( 'php' );
    stream_wrapper_register( 'php', 'Hdlv2TestInput' );
    $r = null;
    if ( $plugin ) $r = hdlv2_token_shortcut( $r );
    $r = wp_rest_cookie_check_errors( $r );
    stream_wrapper_restore( 'php' );

    $answer = true === $r ? 'ok' : ( is_wp_error( $r ) ? $r->code : 'none' );
    return $answer . ' as ' . $GLOBALS['current_user_id'];
}
function bare( array $o ) { return run( $o, false ); }

// The V2 routes that take a client token (plan 105 T0 table, section A), as our scripts call them.
$TOKEN_ROUTES = array(
    '/hdl-v2/v1/form/load', '/hdl-v2/v1/form/save', '/hdl-v2/v1/form/complete-stage', '/hdl-v2/v1/form/generate-report',
    '/hdl-v2/v1/form/stage1-commentary', '/hdl-v2/v1/form/stage2-insight', '/hdl-v2/v1/form/stage3-commentary',
    '/hdl-v2/v1/reports/draft',
    '/hdl-v2/v1/checkin/load', '/hdl-v2/v1/checkin/submit', '/hdl-v2/v1/checkin/confirm', '/hdl-v2/v1/checkin/history',
    '/hdl-v2/v1/widget/verify-invite', '/hdl-v2/v1/jobs/17/status',
    '/hdl-v2/v1/audio/transcribe-async', '/hdl-v2/v1/audio/extract',
    '/hdl-v2/v1/timeline/42/client', '/hdl-v2/v1/timeline/42/export',
    '/hdl-v2/v1/flight-plan/42/current', '/hdl-v2/v1/flight-plan/42/history',
    '/hdl-v2/v1/flight-plan/tick', '/hdl-v2/v1/flight-plan/tick-all',
);

echo "── (a) Story 1: not a V2 token route → WordPress decides, whatever the address carries ──\n";
$s1 = array(
    'core route, V2 prefix in the query' => array( 'route' => '/wp/v2/users/me', 'uri' => "/wp-json/wp/v2/users/me?x=/wp-json/hdl-v2/v1/&token=$TOK", 'token' => 'get' ),
    'core route, second spelling in the query' => array( 'route' => '/wp/v2/posts', 'uri' => "/?rest_route=/wp/v2/posts&x=/?rest_route=/hdl-v2/v1/&token=$TOK", 'token' => 'get' ),
    '?rest_route= over a V2 token path' => array( 'route' => '/wp/v2/users/me', 'uri' => "/wp-json/hdl-v2/v1/form/load?rest_route=/wp/v2/users/me&token=$TOK", 'token' => 'get' ),
    'V2 practitioner write, token in JSON' => array( 'route' => '/hdl-v2/v1/consultation/save-notes', 'token' => 'json' ),
    'V2 practice-lead switch, token in a form field' => array( 'route' => '/hdl-v2/v1/timeline-access/give', 'token' => 'post' ),
    'V2 signed-in client write (erase request)' => array( 'route' => '/hdl-v2/v1/privacy/erase-request', 'token' => 'get' ),
);
foreach ( $s1 as $name => $o ) {
    foreach ( array( $PRAC, $CLIENT ) as $u ) {
        foreach ( array( null, 'stale' ) as $n ) {
            $c = $o + array( 'user' => $u, 'nonce' => $n );
            $got = run( $c ); $want = bare( $c );
            ok( "$name, signed in $u, nonce " . ( $n ?: 'none' ) . " → $want (got $got)", $got === $want );
        }
    }
}

echo "── (b) Story 2: a token never lends a signed-in person's rights ──\n";
foreach ( $TOKEN_ROUTES as $r ) {
    $visitor = run( array( 'route' => $r, 'user' => 0, 'token' => 'get' ) );
    foreach ( array( null, 'stale', '' ) as $n ) {
        $label = null === $n ? 'none' : ( '' === $n ? 'empty' : $n );
        $got = run( array( 'route' => $r, 'user' => $CLIENT, 'token' => 'get', 'nonce' => $n ) );
        ok( "$r, signed-in client, nonce $label → signed out like a visitor with the token ($got)", 'ok as 0' === $got && $got === $visitor );
    }
}
$got = run( array( 'route' => '/hdl-v2/v1/jobs/17/status', 'user' => $PRAC, 'token' => 'get' ) );
ok( "jobs status, signed-in practitioner, made-up token, no nonce → no practitioner rights ($got)", 'ok as 0' === $got );
$got = run( array( 'route' => '/hdl-v2/v1/flight-plan/tick', 'user' => $PRAC, 'token' => 'json', 'nonce' => 'stale' ) );
ok( "flight-plan tick, signed-in practitioner, token in JSON, stale nonce → signed out ($got)", 'ok as 0' === $got );
$c = array( 'route' => '/hdl-v2/v1/checkin/submit', 'user' => $CLIENT, 'token' => 'get', 'tok' => str_repeat( 'zz', 32 ), 'nonce' => 'stale' );
ok( 'checkin submit, not a token shape, stale nonce → WordPress refuses (' . run( $c ) . ')', run( $c ) === bare( $c ) && 'rest_cookie_invalid_nonce as 42' === run( $c ) );

echo "── (c) Story 3: honest flows answer as before ──\n";
foreach ( array( 'get', 'post', 'json' ) as $where ) {
    $r = '/hdl-v2/v1/checkin/submit';
    ok( "visitor, token in $where, no nonce → ok as 0", 'ok as 0' === run( array( 'route' => $r, 'token' => $where ) ) );
    ok( "visitor, token in $where, stale nonce (cached page) → ok as 0", 'ok as 0' === run( array( 'route' => $r, 'token' => $where, 'nonce' => 'stale' ) ) );
    ok( "visitor, token in $where, its own nonce → ok as 0", 'ok as 0' === run( array( 'route' => $r, 'token' => $where, 'nonce' => 'valid' ) ) );
    ok( "signed-in client, token in $where, its page's nonce → ok as 42", 'ok as 42' === run( array( 'route' => $r, 'user' => $CLIENT, 'token' => $where, 'nonce' => 'valid' ) ) );
}
foreach ( $TOKEN_ROUTES as $r ) {
    ok( "$r, signed-in client with its nonce → ok as 42", 'ok as 42' === run( array( 'route' => $r, 'user' => $CLIENT, 'token' => 'get', 'nonce' => 'valid' ) ) );
    ok( "$r, visitor with the token → ok as 0", 'ok as 0' === run( array( 'route' => $r, 'token' => 'get' ) ) );
}
ok( 'consultation page: practitioner, client token, own nonce on reports/draft → ok as 3',
    'ok as 3' === run( array( 'route' => '/hdl-v2/v1/reports/draft', 'user' => $PRAC, 'token' => 'get', 'nonce' => 'valid' ) ) );
ok( 'practitioner page: no token, own nonce → ok as 3',
    'ok as 3' === run( array( 'route' => '/hdl-v2/v1/consultation/save-notes', 'user' => $PRAC, 'nonce' => 'valid' ) ) );
$c = array( 'route' => '/hdl-v2/v1/checkin/load', 'user' => $CLIENT, 'token' => 'get', 'get' => array( '_wpnonce' => 'nonce-for-42' ) );
ok( 'signed-in client, nonce as ?_wpnonce= → ok as 42', 'ok as 42' === run( $c ) );

echo "── (d) Row 4: the route as WordPress reads it ──\n";
$d = array(
    'capitals' => array( 'route' => '/HDL-V2/V1/CHECKIN/LOAD', 'uri' => "/wp-json/HDL-V2/V1/CHECKIN/LOAD?token=$TOK" ),
    'mixed case, param route' => array( 'route' => '/Hdl-V2/v1/Flight-Plan/42/Current' ),
    'second spelling' => array( 'route' => '/hdl-v2/v1/checkin/load', 'uri' => "/?rest_route=/hdl-v2/v1/checkin/load&token=$TOK" ),
    'second spelling, capitals' => array( 'route' => '/HDL-V2/V1/FORM/SAVE', 'uri' => "/?rest_route=/HDL-V2/V1/FORM/SAVE&token=$TOK" ),
    'trailing slash' => array( 'route' => '/hdl-v2/v1/checkin/load/' ),
);
foreach ( $d as $name => $o ) {
    $o['token'] = 'get';
    ok( "$name: visitor, stale nonce → rescued like lowercase (" . run( $o + array( 'nonce' => 'stale' ) ) . ')', 'ok as 0' === run( $o + array( 'nonce' => 'stale' ) ) );
    ok( "$name: signed-in client, no nonce → signed out", 'ok as 0' === run( $o + array( 'user' => $CLIENT ) ) );
    ok( "$name: signed-in client, stale nonce → signed out", 'ok as 0' === run( $o + array( 'user' => $CLIENT, 'nonce' => 'stale' ) ) );
}
foreach ( array( '/HDL-V2/V1/CONSULTATION/SAVE-NOTES', '/hdl-v2/v1/Timeline-Access/Give', '/hdl-v2/v1/jobs/abc/status', '/hdl-v2/v1/form/load/extra', '/hdl-v2/v1/xform/load' ) as $r ) {
    $c = array( 'route' => $r, 'user' => $PRAC, 'token' => 'get', 'nonce' => 'stale' );
    ok( "$r: not a token route → WordPress decides (" . run( $c ) . ')', run( $c ) === bare( $c ) );
}
$c = array( 'route' => '', 'uri' => "/wp-json/hdl-v2/v1/form/load?token=$TOK", 'user' => $CLIENT, 'token' => 'get', 'nonce' => 'stale' );
ok( 'no route WordPress will serve → WordPress decides', run( $c ) === bare( $c ) );

echo "── Sweep: every registered V2 route against the list ──\n";
$src_routes = array();
$it = new RecursiveIteratorIterator( new RecursiveDirectoryIterator( dirname( __DIR__, 2 ) . '/includes', FilesystemIterator::SKIP_DOTS ) );
foreach ( $it as $f ) {
    if ( 'php' !== $f->getExtension() ) continue;
    $src = file_get_contents( $f->getPathname() );
    if ( ! preg_match_all( "/register_rest_route\\(\\s*([^,]+),\\s*'([^']+)'/", $src, $m, PREG_SET_ORDER ) ) continue;
    foreach ( $m as $mm ) {
        $ns = trim( $mm[1] );
        if ( ( "'" === $ns[0] || '"' === $ns[0] ) && 'hdl-v2/v1' !== trim( $ns, "'\"" ) ) continue;
        $src_routes[ '/hdl-v2/v1' . preg_replace( '/\(\?P<\w+>[^)]*\)/', ( false !== strpos( $mm[2], 'jobs/' ) ? '17' : '42' ), $mm[2] ) ] = true;
    }
}
ok( 'found the registered routes (' . count( $src_routes ) . ')', count( $src_routes ) >= 90 );
ok( 'every listed token route is registered', ! array_diff( $TOKEN_ROUTES, array_keys( $src_routes ) ) );
$lent = array(); $wrong = array();
foreach ( array_keys( $src_routes ) as $r ) {
    foreach ( array( null, 'stale' ) as $n ) {
        $got = run( array( 'route' => $r, 'user' => $CLIENT, 'token' => 'get', 'nonce' => $n ) );
        if ( 'ok as 42' === $got ) $lent[] = "$r (" . ( $n ?: 'none' ) . ')';
    }
    $c    = array( 'route' => $r, 'user' => $CLIENT, 'token' => 'get', 'nonce' => 'stale' );
    $want = in_array( $r, $TOKEN_ROUTES, true ) ? 'ok as 0' : bare( $c );
    if ( run( $c ) !== $want ) $wrong[] = $r;
}
ok( 'no registered route keeps a signed-in person with a token and no valid nonce' . ( $lent ? ': ' . implode( ', ', $lent ) : '' ), ! $lent );
ok( 'the shortcut acts on exactly the listed routes' . ( $wrong ? ': ' . implode( ', ', $wrong ) : '' ), ! $wrong );

echo "\nTOTAL: $pass passed, $fail failed\n";
exit( $fail ? 1 : 0 );
