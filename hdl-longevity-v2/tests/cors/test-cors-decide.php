<?php
/**
 * Plan 76, Part B: HDLV2_Cors::decide( $origin, $route, $home_origin, $strict ) is a pure table that
 * answers 'keep' (the answer's Access-Control-* headers stay as WordPress and the widget wrote them) or
 * 'strip' (they are removed, so another site cannot read the answer from a signed-in browser).
 *   strict off → keep, always (the switch absent is today's behaviour);
 *   no origin → keep; the home origin (scheme, host, port; host without case) → keep;
 *   another origin on one of the six routes the widget calls from practitioners' sites → keep;
 *   any other origin on any other route → strip; origin "null" and look-alikes → strip.
 * And: the six routes come from ONE list that HDLV2_Widget_Config::add_lead_cors_headers() also reads.
 *
 * Run: php tests/cors/test-cors-decide.php   Exit: 0 all pass, 1 any fail
 */
error_reporting( E_ALL );
define( 'ABSPATH', __DIR__ . '/' );
$PASS = 0; $FAIL = 0;
function check( $label, $cond ) {
    global $PASS, $FAIL;
    if ( $cond ) { $PASS++; echo "  PASS  $label\n"; } else { $FAIL++; echo "  FAIL  $label\n"; }
}
function done() { global $PASS, $FAIL; echo "\nPASS=$PASS FAIL=$FAIL\n"; exit( $FAIL ? 1 : 0 ); }

$root = dirname( __DIR__, 2 );
$file = $root . '/includes/security/class-hdlv2-cors.php';
check( 'the class file exists', is_file( $file ) );
if ( ! is_file( $file ) ) { done(); }
require $file;

$home  = 'https://site.test';
$api   = '/hdl-v2/v1/health';
$d     = function ( $origin, $route = '/hdl-v2/v1/health', $strict = true, $h = 'https://site.test' ) {
    return HDLV2_Cors::decide( $origin, $route, $h, $strict );
};
$six = array(
    '/hdl-v2/v1/widget/lead',
    '/hdl-v2/v1/widget/verify-invite',
    '/hdl-v2/v1/widget/resend',
    '/hdl-v2/v1/widget/public-config',
    '/hdl-v2/v1/timeline/consent',
    '/hdl-v2/v1/timeline/withdraw',
);

// Switch off: today, whatever the caller.
foreach ( array( 'https://example.org', 'null', '', null, $home ) as $o ) {
    check( 'S.1 strict off, origin ' . var_export( $o, true ) . ' → keep', 'keep' === $d( $o, $api, false ) );
}
check( 'S.2 strict off, another origin on /wp-json/ (root) → keep', 'keep' === $d( 'https://example.org', '/', false ) );

// Switch on.
check( 'D.1 no origin (null) → keep', 'keep' === $d( null ) );
check( 'D.2 no origin (empty) → keep', 'keep' === $d( '' ) );
check( 'D.3 the home origin → keep', 'keep' === $d( 'https://site.test' ) );
check( 'D.4 the home origin, host in capitals → keep', 'keep' === $d( 'https://SITE.Test' ) );
check( 'D.5 the home origin with its default port written → keep', 'keep' === $d( 'https://site.test:443' ) );
check( 'D.6 home written with a path or trailing slash still gives its origin', 'keep' === $d( 'https://site.test', $api, true, 'https://site.test/' ) && 'keep' === $d( 'https://site.test', $api, true, 'https://site.test/wp' ) );
foreach ( $six as $r ) {
    check( "D.7 another origin on $r → keep", 'keep' === $d( 'https://example.org', $r ) );
}
check( 'D.8 another origin on the health route → strip', 'strip' === $d( 'https://example.org' ) );
check( 'D.9 another origin on the root /wp-json/ → strip', 'strip' === $d( 'https://example.org', '/' ) );
check( 'D.10 another origin on a v1 route → strip', 'strip' === $d( 'https://example.org', '/hdl/v1/consumer-provision' ) );
check( 'D.11 another origin on a timeline route that is not kept → strip', 'strip' === $d( 'https://example.org', '/hdl-v2/v1/timeline/links' ) );
check( 'D.12 a kept route with something after it is not kept → strip', 'strip' === $d( 'https://example.org', '/hdl-v2/v1/widget/lead/x' ) );
check( 'D.13 origin "null" → strip', 'strip' === $d( 'null' ) );
check( 'D.14 look-alike: home host as a subdomain of another → strip', 'strip' === $d( 'https://site.test.example.org' ) );
check( 'D.15 look-alike: another host ending in the home host → strip', 'strip' === $d( 'https://evilsite.test' ) );
check( 'D.16 look-alike: the home host over http → strip', 'strip' === $d( 'http://site.test' ) );
check( 'D.17 look-alike: the home host on another port → strip', 'strip' === $d( 'https://site.test:8443' ) );
check( 'D.18 look-alike: the home host with a trailing dot → strip', 'strip' === $d( 'https://site.test.' ) );
check( 'D.19 an origin with a user part → strip', 'strip' === $d( 'https://site.test@example.org' ) );
check( 'D.20 an origin with a path → strip', 'strip' === $d( 'https://site.test/x' ) );
check( 'D.21 not a URL → strip', 'strip' === $d( 'site.test' ) );
check( 'D.22 a home on http with port 80 written: http://site.test → keep', 'keep' === $d( 'http://site.test', $api, true, 'http://site.test:80' ) );
check( 'D.23 a broken home origin keeps nobody but the widget routes', 'strip' === $d( 'https://site.test', $api, true, '' ) && 'keep' === $d( 'https://example.org', $six[0], true, '' ) );

// One list.
check( 'L.1 the kept list is exactly the six routes', HDLV2_Cors::WIDGET_ROUTES === $six );
$widget = file_get_contents( $root . '/includes/sprint-1/class-hdlv2-widget-config.php' );
preg_match( '/function add_lead_cors_headers\(.*?\n    }\n/s', $widget, $m );
$body = $m[0] ?? '';
check( 'L.2 add_lead_cors_headers() is found', '' !== $body );
check( 'L.3 add_lead_cors_headers() reads HDLV2_Cors::WIDGET_ROUTES', false !== strpos( $body, 'HDLV2_Cors::WIDGET_ROUTES' ) );
check( 'L.4 add_lead_cors_headers() writes no route of its own', ! preg_match( '#/hdl-v2/v1/#', $body ) );
check( 'L.5 no other file in includes/ writes a second copy of the list', (function () use ( $root ) {
    $hits = array();
    foreach ( new RecursiveIteratorIterator( new RecursiveDirectoryIterator( $root . '/includes' ) ) as $f ) {
        if ( '.php' !== substr( $f, -4 ) || false !== strpos( $f, 'class-hdlv2-cors.php' ) ) { continue; }
        if ( preg_match( "#'/hdl-v2/v1/widget/public-config'#", file_get_contents( $f ) ) ) { $hits[] = basename( $f ); }
    }
    return array() === $hits;
})() );
done();
