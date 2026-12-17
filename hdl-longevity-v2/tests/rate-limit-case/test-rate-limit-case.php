<?php
/**
 * Plan 104 — the V2 rate limiter counts a request whatever the letter case of its address.
 *
 * WordPress matches REST routes without regard to case (class-wp-rest-server.php, the `@i`
 * route match), so /HDL-V2/v1/... reaches the same handler as /hdl-v2/v1/... . The limiter
 * compared the route in lowercase only, so a request in another letter case was not counted.
 *
 * Proves, with the REAL limiter, policy and middleware classes loaded below:
 *  (a) Story 1 — calls in capitals and mixed case are counted in the same bucket as the
 *      lowercase call and refused at the same point, on the ai-burn, read and public tiers;
 *  (b) every reader of the route inside the limiter (tier match, the prac-read roster
 *      match, the paid-ticket match on the answers post, the response headers, the block
 *      log line) gives the same answer for one route in lowercase, capitals and mixed case;
 *      routes outside the V2 namespace stay untouched in every case;
 *  (c) Story 2 — a lowercase call writes the same two buckets and the same four headers as
 *      before, and the request itself is never changed (the handler sees what was sent);
 *  (h) fix row H1 — WordPress runs the GET handler for a HEAD request (class-wp-rest-server.php,
 *      "Fallback to GET method if no HEAD method is registered"), so a HEAD is counted as that GET:
 *      same tier, same bucket, same refusal point, in any letter case.
 *
 * Run:  php tests/rate-limit-case/test-rate-limit-case.php   (exit 0/1)
 */

error_reporting( E_ALL & ~E_DEPRECATED & ~E_WARNING & ~E_NOTICE );

define( 'ABSPATH', __DIR__ . '/' );
define( 'DAY_IN_SECONDS', 86400 );

$GLOBALS['errlog_file'] = tempnam( sys_get_temp_dir(), 'hdlrlcase' );
ini_set( 'error_log', $GLOBALS['errlog_file'] );

// ── WP stubs ──
$GLOBALS['transients']      = array();
$GLOBALS['options']         = array( 'hdlv2_rate_limit_disabled_tiers' => '' );
$GLOBALS['current_user_id'] = 0;
$GLOBALS['user_roles']      = array();

function get_transient( $k ) { return $GLOBALS['transients'][ $k ] ?? false; }
function set_transient( $k, $v, $ttl = 0 ) { $GLOBALS['transients'][ $k ] = $v; return true; }
function delete_transient( $k ) { unset( $GLOBALS['transients'][ $k ] ); return true; }
function get_option( $k, $default = false ) { return $GLOBALS['options'][ $k ] ?? $default; }
function apply_filters( $tag, $value ) { return $value; }
function add_filter() {}
function absint( $n ) { return abs( (int) $n ); }
function is_user_logged_in() { return $GLOBALS['current_user_id'] > 0; }
function get_current_user_id() { return $GLOBALS['current_user_id']; }
function get_userdata( $id ) {
    if ( $id !== $GLOBALS['current_user_id'] || $id <= 0 ) return false;
    return (object) array( 'ID' => $id, 'roles' => $GLOBALS['user_roles'] );
}
function user_can( $id, $cap ) { return false; }

class WP_REST_Response {
    public $data; public $status; public $headers = array();
    public function __construct( $data = null, $status = 200 ) { $this->data = $data; $this->status = $status; }
    public function header( $k, $v ) { $this->headers[ $k ] = $v; }
    public function get_status() { return $this->status; }
    public function get_data() { return $this->data; }
}

// The paid-ticket lookup the public tier calls on the answers post: ticket 77 belongs to practitioner 5.
function paid_ticket() { return str_repeat( 'ab', 32 ); }
class HDLV2_Widget_Config {
    public static function ticket_for_limiter( $token, $practitioner_id ) {
        return ( paid_ticket() === $token && 5 === $practitioner_id ) ? (object) array( 'id' => 77 ) : null;
    }
}

class FakeRequest {
    private $method; private $route; private $token; private $json;
    public function __construct( $method, $route, $token = null, $json = null ) {
        $this->method = $method; $this->route = $route; $this->token = $token; $this->json = $json;
    }
    public function get_route() { return $this->route; }
    public function get_method() { return $this->method; }
    public $hdr = null; // a header sent on its own, whatever the route
    private function timeline() { return false !== stripos( $this->route, '/timeline/links' ); }
    public function get_header( $name ) { return 'x_hdlv2_token' !== $name ? null : ( null !== $this->hdr ? $this->hdr : ( $this->timeline() ? $this->token : null ) ); }
    public function get_param( $name ) { return ( 'token' === $name && ! $this->timeline() ) ? $this->token : null; }
    public function get_json_params() { return $this->json; }
}

const IP = '203.0.113.44';
$_SERVER['REMOTE_ADDR'] = IP;
$_GET = array();

$base = dirname( __DIR__, 2 ) . '/includes/security/';
require $base . 'class-hdlv2-rate-limiter.php';
require $base . 'class-hdlv2-rate-limit-policy.php';
require $base . 'class-hdlv2-rate-limit-middleware.php';

// ── Assertion plumbing ──
$pass = 0; $fail = 0;
function ok( $name, $cond, $detail = '' ) {
    global $pass, $fail;
    echo ( $cond ? 'PASS' : 'FAIL' ) . ' | ' . $name . ( $cond ? '' : ' | ' . $detail ) . "\n";
    $cond ? $pass++ : $fail++;
}
function reset_world( $uid = 0, $roles = array() ) {
    $GLOBALS['transients']      = array();
    $GLOBALS['current_user_id'] = $uid;
    $GLOBALS['user_roles']      = $roles;
}
/** The same route in lowercase, capitals and mixed case. */
function cases( $route ) {
    return array( 'lower' => $route, 'UPPER' => strtoupper( $route ), 'Mixed' => ucwords( $route, '/-' ) );
}
/** One request through the middleware, then the header filter, as WordPress runs them. */
function call( $method, $route, $token = null, $json = null ) {
    $req  = new FakeRequest( $method, $route, $token, $json );
    $r    = HDLV2_Rate_Limit_Middleware::check_request( null, null, $req );
    $resp = ( null === $r ) ? new WP_REST_Response( array( 'ok' => true ) ) : $r;
    $resp = HDLV2_Rate_Limit_Middleware::add_headers( $resp, null, $req );
    return array( null === $r, $resp, $req );
}
/** Drive a list of routes in turn (cycling), return [allowed, blocked, last response]. */
function drive( $method, array $routes, $n, $token = null, $json = null ) {
    $allowed = 0; $blocked = 0; $last = null;
    for ( $i = 0; $i < $n; $i++ ) {
        list( $passed, $resp ) = call( $method, $routes[ $i % count( $routes ) ], $token, $json );
        $passed ? $allowed++ : $blocked++;
        $last = $resp;
    }
    return array( $allowed, $blocked, $last );
}
function bucket_count( array $parts ) {
    $st = $GLOBALS['transients'][ HDLV2_Rate_Limiter::bucket_key( $parts ) ] ?? false;
    return is_array( $st ) ? (int) $st['count'] : 0;
}
function tier_of( $resp ) { return $resp->headers['X-RateLimit-Tier'] ?? '(none)'; }

// A magic-link shaped credential: 64 hex characters.
$link = str_repeat( '0f1e2d3c', 8 );

// ═══ (a) Story 1 — any letter case is counted, on three tiers ═══

// A1 ai-burn (8 an hour per token): lowercase, capitals and mixed calls share one bucket.
reset_world();
$c = cases( '/hdl-v2/v1/audio/extract' );
list( $a, $b, $last ) = drive( 'POST', array_values( $c ), 9, $link );
ok( '(A1a) ai-burn: 8 calls in three cases allowed, the 9th refused', 8 === $a && 1 === $b, "allowed=$a blocked=$b" );
ok( '(A1b) ai-burn: the refusal is a 429 on tier ai-burn', 429 === $last->get_status() && 'ai-burn' === ( $last->get_data()['tier'] ?? '' ), json_encode( $last->get_data() ) );
ok( '(A1c) ai-burn: one bucket carries all nine', 9 === bucket_count( array( 'ai-burn', 'token', $link ) ), 'count=' . bucket_count( array( 'ai-burn', 'token', $link ) ) );

// A2 read (200 an hour per anonymous address) on the status route — the test site's proof route.
reset_world();
$c = cases( '/hdl-v2/v1/rate-limit/status' );
list( $a, $b, $last ) = drive( 'GET', array( $c['UPPER'], $c['Mixed'] ), 201 );
ok( '(A2a) read: 200 calls in capitals and mixed case allowed, the 201st refused', 200 === $a && 1 === $b, "allowed=$a blocked=$b" );
ok( '(A2b) read: the refusal is on tier read', 'read' === ( $last->get_data()['tier'] ?? '' ), json_encode( $last->get_data() ) );
ok( '(A2c) read: the address bucket and the backstop both carry 201', 201 === bucket_count( array( 'read', 'ip-anon', IP ) ) && 201 === bucket_count( array( 'ip-backstop', IP ) ), 'read=' . bucket_count( array( 'read', 'ip-anon', IP ) ) . ' backstop=' . bucket_count( array( 'ip-backstop', IP ) ) );

// A3 public (60 an hour per address) on the answers post, no ticket.
reset_world();
$c = cases( '/hdl-v2/v1/widget/lead' );
list( $a, $b, $last ) = drive( 'POST', array( $c['UPPER'], $c['lower'], $c['Mixed'] ), 61, null, array( 'email' => 'x@example.test' ) );
ok( '(A3a) public: 60 calls in three cases allowed, the 61st refused', 60 === $a && 1 === $b, "allowed=$a blocked=$b" );
ok( '(A3b) public: one address bucket carries all 61', 61 === bucket_count( array( 'public', 'ip', IP ) ), 'count=' . bucket_count( array( 'public', 'ip', IP ) ) );

// A4 the 429 in capitals carries the same limit headers as the 429 in lowercase.
reset_world();
list( , , $low429 ) = drive( 'POST', array( '/hdl-v2/v1/audio/extract' ), 9, $link );
reset_world();
list( , , $up429 ) = drive( 'POST', array( '/HDL-V2/V1/AUDIO/EXTRACT' ), 9, $link );
$h = function ( $r ) { $x = $r->headers; unset( $x['X-RateLimit-Reset'], $x['Retry-After'] ); return $x; };
ok( '(A4) a 429 in capitals carries the lowercase 429\'s headers', $h( $low429 ) === $h( $up429 ) && isset( $up429->headers['Retry-After'], $up429->headers['X-RateLimit-Reset'] ), json_encode( $up429->headers ) );

// ═══ (b) every reader of the route answers the same in three cases ═══

// B1 tier match + header filter: one route per tier, a fresh world per call.
$per_tier = array(
    'ai-burn' => array( 'POST', '/hdl-v2/v1/consultation/finalise', $link, 0 ),
    'write'   => array( 'POST', '/hdl-v2/v1/form/save', $link, 0 ),
    'read'    => array( 'GET', '/hdl-v2/v1/form/load', $link, 0 ),
    'public'  => array( 'POST', '/hdl-v2/v1/widget/resend', null, 0 ),
    'bypass (anonymous: the backstop only)' => array( 'POST', '/hdl-v2/v1/form/stage1-callback', null, 0 ),
    'prac-read' => array( 'GET', '/hdl-v2/v1/dashboard/clients', null, 122 ),
);
foreach ( $per_tier as $label => $spec ) {
    list( $m, $route, $tok, $uid ) = $spec;
    $seen = array();
    foreach ( cases( $route ) as $case => $r ) {
        reset_world( $uid, $uid ? array( 'um_practitioner' ) : array() );
        list( , $resp ) = call( $m, $r, $tok );
        $seen[ $case ] = tier_of( $resp ) . '/' . ( $resp->headers['X-RateLimit-Limit'] ?? '-' ) . '/' . ( $resp->headers['X-RateLimit-Remaining'] ?? '-' );
    }
    ok( "(B1) $label: same tier, limit and remaining in three cases", 1 === count( array_unique( $seen ) ) && '(none)/-/-' !== $seen['lower'], json_encode( $seen ) );
}

// B2 bypass for an identified caller: no tier, no headers, in three cases.
$seen = array();
foreach ( cases( '/hdl-v2/v1/form/stage1-callback' ) as $case => $r ) {
    reset_world( 9 );
    list( $passed, $resp ) = call( 'POST', $r );
    $seen[ $case ] = ( $passed ? 'pass' : 'block' ) . '/' . count( $resp->headers ) . '/' . count( $GLOBALS['transients'] );
}
ok( '(B2) bypass route, signed-in caller: passes, no headers, no bucket, in three cases', array( 'pass/0/0' ) === array_values( array_unique( $seen ) ), json_encode( $seen ) );

// B3 the prac-read roster match: three cases land in the practitioner's own read budget.
reset_world( 122, array( 'um_practitioner' ) );
foreach ( cases( '/hdl-v2/v1/dashboard/clients' ) as $r ) { call( 'GET', $r ); }
ok( '(B3) roster read in three cases: prac-read bucket 3, consumer read bucket 0', 3 === bucket_count( array( 'prac-read', 'user', 122 ) ) && 0 === bucket_count( array( 'read', 'user', 122 ) ), 'prac=' . bucket_count( array( 'prac-read', 'user', 122 ) ) . ' read=' . bucket_count( array( 'read', 'user', 122 ) ) );

// B4 the paid-ticket match on the answers post: three cases land in the ticket's bucket.
reset_world();
foreach ( cases( '/hdl-v2/v1/widget/lead' ) as $r ) {
    call( 'POST', $r, null, array( 'invite_token' => paid_ticket(), 'practitioner_id' => 5 ) );
}
ok( '(B4) answers post with a paid ticket in three cases: ticket bucket 3, address bucket 0', 3 === bucket_count( array( 'public', 'ticket', 77 ) ) && 0 === bucket_count( array( 'public', 'ip', IP ) ), 'ticket=' . bucket_count( array( 'public', 'ticket', 77 ) ) . ' ip=' . bucket_count( array( 'public', 'ip', IP ) ) );

// B5 the block log line names the route the same way in three cases.
file_put_contents( $GLOBALS['errlog_file'], '' );
foreach ( cases( '/hdl-v2/v1/audio/extract' ) as $r ) {
    reset_world();
    drive( 'POST', array( $r ), 9, $link );
}
$log = file_get_contents( $GLOBALS['errlog_file'] );
ok( '(B5) three blocks, each logged with the same route', 3 === substr_count( $log, 'route=/hdl-v2/v1/audio/extract]' ), $log );

// B6 routes outside the V2 namespace: untouched in every case (no bucket, no header).
$seen = array();
foreach ( array( '/hdl/v1/consumer-provision', '/wp/v2/users' ) as $route ) {
    foreach ( cases( $route ) as $case => $r ) {
        reset_world();
        list( $passed, $resp ) = call( 'POST', $r );
        $seen[ "$route $case" ] = ( $passed ? 'pass' : 'block' ) . '/' . count( $resp->headers ) . '/' . count( $GLOBALS['transients'] );
    }
}
ok( '(B6) non-V2 routes in three cases: pass, no headers, no bucket', array( 'pass/0/0' ) === array_values( array_unique( $seen ) ), json_encode( $seen ) );

// ═══ (h) fix row H1 — a HEAD request is counted as the GET it runs ═══

// H1 read tier, token caller: GET and HEAD (and HEAD in capitals) share one bucket of 200.
reset_world();
list( $a, $b, $last ) = drive( 'HEAD', array( '/hdl-v2/v1/form/load', '/HDL-V2/V1/FORM/LOAD' ), 150, $link );
list( $a2, $b2, $last ) = drive( 'GET', array( '/hdl-v2/v1/form/load' ), 51, $link );
ok( '(H1a) read: 150 HEAD + 50 GET allowed, the next GET refused', 150 === $a && 0 === $b && 50 === $a2 && 1 === $b2, "head=$a/$b get=$a2/$b2" );
ok( '(H1b) read: one token bucket carries all 201', 201 === bucket_count( array( 'read', 'token', $link ) ), 'count=' . bucket_count( array( 'read', 'token', $link ) ) );

// H2 ai-burn GET route (the paid PDF notes): HEAD gets the same 8 an hour.
reset_world();
list( $a, $b, $last ) = drive( 'HEAD', array( '/hdl-v2/v1/flight-notes/pdf' ), 9, $link );
ok( '(H2) ai-burn GET route: 8 HEAD allowed, the 9th refused on tier ai-burn', 8 === $a && 1 === $b && 'ai-burn' === ( $last->get_data()['tier'] ?? '' ), "allowed=$a blocked=$b" );

// H3 the practitioner roster: a HEAD lands in the prac-read budget, as its GET does.
reset_world( 122, array( 'um_practitioner' ) );
call( 'HEAD', '/hdl-v2/v1/dashboard/clients' );
call( 'head', '/HDL-V2/V1/DASHBOARD/CLIENTS' );
ok( '(H3) roster HEAD (any case): prac-read bucket 2, consumer read bucket 0', 2 === bucket_count( array( 'prac-read', 'user', 122 ) ) && 0 === bucket_count( array( 'read', 'user', 122 ) ), 'prac=' . bucket_count( array( 'prac-read', 'user', 122 ) ) . ' read=' . bucket_count( array( 'read', 'user', 122 ) ) );

// H4 HEAD and GET give the same tier and headers on every GET route of the policy sample, and on a POST-only route.
$seen = array();
foreach ( array( '/hdl-v2/v1/form/load', '/hdl-v2/v1/rate-limit/status', '/hdl-v2/v1/dashboard/version', '/hdl-v2/v1/widget/public-config', '/hdl-v2/v1/audio/extract' ) as $route ) {
    foreach ( array( 'GET', 'HEAD' ) as $m ) {
        reset_world();
        list( , $resp ) = call( $m, $route, $route === '/hdl-v2/v1/form/load' ? $link : null );
        $seen[ $route ][ $m ] = tier_of( $resp ) . '/' . ( $resp->headers['X-RateLimit-Limit'] ?? '-' );
    }
}
$same = array_filter( $seen, function ( $p ) { return $p['GET'] === $p['HEAD']; } );
ok( '(H4) HEAD answers as GET on five routes (read, read, bypass, bypass, POST-only)', count( $same ) === count( $seen ), json_encode( $seen ) );

// ═══ (S1) the limiter counts the link the handler reads, not a header ═══
function call_hdr( $route, $param_token, $hdr ) {
    $req = new FakeRequest( 'POST', $route, $param_token ); $req->hdr = $hdr;
    return null === HDLV2_Rate_Limit_Middleware::check_request( null, null, $req );
}
foreach ( array( '/hdl-v2/v1/audio/extract', '/hdl-v2/v1/audio/transcribe-async', '/HDL-V2/v1/Audio/Extract' ) as $rt ) {
    reset_world(); $n = 0;
    for ( $i = 0; $i < 9; $i++ ) { if ( call_hdr( $rt, $link, bin2hex( random_bytes( 32 ) ) ) ) $n++; }
    ok( "(S1a) $rt: one link, a new header each call: 8 pass, the 9th is refused", 8 === $n, "allowed=$n" );
}
reset_world(); $n = 0;
for ( $i = 0; $i < 9; $i++ ) { if ( call_hdr( '/hdl-v2/v1/audio/extract', null, bin2hex( random_bytes( 32 ) ) ) ) $n++; }
ok( '(S1b) a header alone on an ordinary route counts as no link: the address bucket holds the calls (8 pass)', 8 === $n && 8 <= bucket_count( array( 'ai-burn', 'ip-anon', IP ) ) && 9 === bucket_count( array( 'ip-backstop', IP ) ), "allowed=$n" );
reset_world(); $n = 0;
for ( $i = 0; $i < 201; $i++ ) { $r = new FakeRequest( 'GET', '/hdl-v2/v1/timeline/links', $link ); if ( null === HDLV2_Rate_Limit_Middleware::check_request( null, null, $r ) ) $n++; }
ok( '(S1c) the timeline links page: the header is the identity as before (200 an hour per link)', 200 === $n && 0 === bucket_count( array( 'read', 'ip-anon', IP ) ) && 0 === bucket_count( array( 'ip-backstop', IP ) ), "allowed=$n" );
reset_world( 9, array( 'um_practitioner' ) ); $n = 0;
for ( $i = 0; $i < 9; $i++ ) { if ( call_hdr( '/hdl-v2/v1/audio/extract', null, bin2hex( random_bytes( 32 ) ) ) ) $n++; }
ok( '(S1d) a signed-in user with a stray header: counted by user, 8 pass', 8 === $n, "allowed=$n" );

// ═══ (c) Story 2 — a lowercase call is today's ═══

reset_world();
$t0 = time();
list( $passed, $resp, $req ) = call( 'GET', '/hdl-v2/v1/rate-limit/status' );
$want_keys = array( HDLV2_Rate_Limiter::bucket_key( array( 'ip-backstop', IP ) ), HDLV2_Rate_Limiter::bucket_key( array( 'read', 'ip-anon', IP ) ) );
$got_keys  = array_keys( $GLOBALS['transients'] );
sort( $want_keys ); sort( $got_keys );
ok( '(C1) lowercase status read: allowed; exactly the backstop and read buckets, each 1', $passed && $want_keys === $got_keys && 1 === bucket_count( array( 'read', 'ip-anon', IP ) ) && 1 === bucket_count( array( 'ip-backstop', IP ) ), json_encode( $got_keys ) );
$hd = $resp->headers;
ok( '(C2) lowercase status read: the same four headers (200 / 199 / reset in an hour / read)',
    array( 'X-RateLimit-Limit', 'X-RateLimit-Remaining', 'X-RateLimit-Reset', 'X-RateLimit-Tier' ) === array_keys( $hd )
    && '200' === $hd['X-RateLimit-Limit'] && '199' === $hd['X-RateLimit-Remaining'] && 'read' === $hd['X-RateLimit-Tier']
    && abs( (int) $hd['X-RateLimit-Reset'] - ( $t0 + 3600 ) ) <= 2,
    json_encode( $hd ) );

list( , , $req ) = call( 'GET', '/HDL-V2/v1/Rate-Limit/Status' );
ok( '(C3) the request is never changed: the handler sees the address as sent', '/HDL-V2/v1/Rate-Limit/Status' === $req->get_route(), $req->get_route() );

$log = file_get_contents( $GLOBALS['errlog_file'] );
ok( '(C4) zero FAIL-OPEN lines (the real path ran)', false === strpos( $log, 'FAIL-OPEN' ), 'FAIL-OPEN found' );

unlink( $GLOBALS['errlog_file'] );
echo "\n$pass passed, $fail failed\n";
exit( $fail > 0 ? 1 : 0 );
