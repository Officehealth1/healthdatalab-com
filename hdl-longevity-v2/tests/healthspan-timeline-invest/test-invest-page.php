<?php
/**
 * Plan 37, PR 2 (T6 a, the server half): the invest section's switch hdlv2_ff_ht_invest. Standalone: no
 * WordPress, no DB. The REAL HDLV2_Healthspan_Timeline renders the open page; the stubs are test-page-v2.php's.
 *
 *   a1  switch absent (or "0"), either design: neither the section's script (its data and markup) nor its
 *       stylesheet is enqueued, the new view keeps its one dependency, the printed data names no invest
 *   a2  switch on, the new design: the section's script (footer, ?ver= its own md5) and stylesheet (?ver= its
 *       own md5, after the page's stylesheet) are enqueued, and the new view loads after the script
 *   a3  switch on, today's design or an expired link: nothing of the section
 *
 *   php tests/healthspan-timeline-invest/test-invest-page.php
 */
error_reporting( E_ALL & ~E_DEPRECATED );
$LOG = tempnam( sys_get_temp_dir(), 'htinvlog' );
ini_set( 'error_log', $LOG );
define( 'ABSPATH', __DIR__ . '/' );
define( 'HDLV2_PLUGIN_URL', 'https://example.test/wp-content/plugins/hdl-longevity-v2/' );
define( 'HDLV2_VERSION', 'test' );

$GLOBALS['options'] = array();
$GLOBALS['assets']  = array(); // every enqueue call, in order
$GLOBALS['inline']  = array();

function get_option( $k, $d = false ) { return $GLOBALS['options'][ $k ] ?? $d; }
function add_action( $hook, $cb, $p = 10, $a = 1 ) {}
function add_shortcode( $tag, $cb ) {}
function add_filter( $hook, $cb, $p = 10, $a = 1 ) {}
function is_admin() { return false; }
function get_current_user_id() { return 0; }
function wp_json_encode( $x, $flags = 0 ) { return json_encode( $x, $flags ); }
function absint( $x ) { return abs( (int) $x ); }
function sanitize_text_field( $x ) { return trim( preg_replace( '/[\r\n\t ]+/', ' ', strip_tags( (string) $x ) ) ); }
function esc_html( $x ) { return htmlspecialchars( (string) $x, ENT_QUOTES, 'UTF-8' ); }
function esc_attr( $x ) { return htmlspecialchars( (string) $x, ENT_QUOTES, 'UTF-8' ); }
function esc_url( $x ) { return htmlspecialchars( (string) $x, ENT_QUOTES, 'UTF-8' ); }
function esc_url_raw( $x ) { return (string) $x; }
function add_query_arg( $key, $value, $url ) { return $url . ( false === strpos( $url, '?' ) ? '?' : '&' ) . $key . '=' . $value; }
function home_url( $p = '' ) { return 'https://example.test' . $p; }
function rest_url( $p = '' ) { return 'https://example.test/wp-json/' . $p; }
function wp_unslash( $x ) { return $x; }
function is_page( $slug = '' ) { return false; }
function get_post() { return null; }
function has_shortcode( $content, $tag ) { return false; }
function is_email( $x ) { return (bool) filter_var( $x, FILTER_VALIDATE_EMAIL ); }
function wp_enqueue_script( $h, $src = '', $deps = array(), $ver = false, $foot = false ) { $GLOBALS['assets'][] = array( 'script', $h, $src, $deps, $ver, $foot ); }
function wp_enqueue_style( $h, $src = '', $deps = array(), $ver = false ) { $GLOBALS['assets'][] = array( 'style', $h, $src, $deps, $ver ); }
function wp_add_inline_script( $handle, $js, $pos = 'after' ) { $GLOBALS['inline'][] = array( $handle, $js, $pos ); return true; }

class FakeWpdb {
    public $prefix = 'wp_';
    public $progress = array();
    private $args = array();
    public function prepare( $sql, ...$args ) { $this->args = $args; return $sql; }
    public function get_row( $sql ) {
        if ( false !== strpos( $sql, 'FROM wp_hdlv2_form_progress' ) && false !== strpos( $sql, 'token =' ) ) {
            return $this->progress[ $this->args[0] ] ?? null;
        }
        return null;
    }
    public function get_var( $sql ) { return null; }
}

$root = dirname( __DIR__, 2 );
require_once $root . '/includes/class-hdlv2-report-names.php';
require_once $root . '/includes/sprint-1/class-hdlv2-offer.php';
require_once $root . '/includes/sprint-2/class-hdlv2-stage1-commentary.php';
require_once $root . '/includes/sprint-2c/class-hdlv2-healthspan-timeline.php';
$T = 'HDLV2_Healthspan_Timeline';

$PASS = 0; $FAIL = 0;
function check( $label, $cond ) {
    global $PASS, $FAIL;
    if ( $cond ) { $PASS++; echo "  PASS  $label\n"; } else { $FAIL++; echo "  FAIL  $label\n"; }
}

/** The open page (no token), or an expired link; returns what the page printed and enqueued. */
function render( $design, $invest, $expired = false ) {
    $GLOBALS['options'] = array( 'hdlv2_ff_healthspan_timeline' => '1', 'hdlv2_ht_model' => '3' );
    if ( $design ) { $GLOBALS['options']['hdlv2_ff_ht_design_v2'] = '1'; }
    if ( null !== $invest ) { $GLOBALS['options']['hdlv2_ff_ht_invest'] = $invest; }
    $GLOBALS['wpdb']   = new FakeWpdb();
    $GLOBALS['assets'] = array();
    $GLOBALS['inline'] = array();
    $_GET = array();
    if ( $expired ) {
        $t = str_repeat( 'a', 64 );
        $GLOBALS['wpdb']->progress[ $t ] = (object) array(
            'id' => 7, 'client_user_id' => 507, 'practitioner_user_id' => 122, 'client_name' => 'Kim Lane', 'client_email' => 'kim7@example.test',
            'stage1_data' => '{}', 'stage2_data' => null, 'stage3_data' => null, 'stage3_completed_at' => null, 'created_at' => '2026-10-12 08:00:00',
            'token_expires_at' => gmdate( 'Y-m-d H:i:s', time() - 86400 ),
        );
        $_GET['t'] = $t;
    }
    $html = HDLV2_Healthspan_Timeline::render_shortcode();
    $by   = array();
    foreach ( $GLOBALS['assets'] as $i => $a ) { $by[ $a[0] . ':' . $a[1] ] = $a + array( 9 => $i ); }
    return array( 'html' => $html, 'assets' => $GLOBALS['assets'], 'by' => $by, 'data' => (string) ( $GLOBALS['inline'][0][1] ?? '' ) );
}
$js_rel  = 'assets/js/hdlv2-healthspan-timeline-invest.js';
$css_rel = 'assets/css/hdlv2-healthspan-timeline-invest.css';
$ver_of  = function ( $rel ) use ( $root ) { return is_readable( "$root/$rel" ) ? substr( md5_file( "$root/$rel" ), 0, 12 ) : 'missing'; };
$none    = function ( $r ) { return ! preg_grep( '/invest/i', array_map( function ( $a ) { return $a[1] . ' ' . $a[2]; }, $r['assets'] ) ) && false === stripos( $r['html'], 'invest' ); };

check( 'the section\'s two files exist', is_readable( "$root/$js_rel" ) && is_readable( "$root/$css_rel" ) );

// ── a1: switch absent or "0" ────────────────────────────────────────────────
foreach ( array( 'absent' => null, '"0"' => '0' ) as $tag => $sw ) {
    $on = render( true, $sw );
    check( "a1 switch $tag, the new design: no section script, no section stylesheet, nothing named invest in the HTML", $none( $on ) );
    check( "a1 switch $tag, the new design: the new view depends on the model and the trajectory's two files (plan 40)", array( 'hdlv2-healthspan-timeline', 'hdl-trajectory-chart', 'hdlv2-ht-traj' ) === ( $on['by']['script:hdlv2-healthspan-timeline-v2'][3] ?? null ) );
    check( "a1 switch $tag, the new design: the printed data names no invest", false === stripos( $on['data'], 'invest' ) );
    check( "a1 switch $tag, today's design: nothing of the section", $none( render( false, $sw ) ) );
}
$off = render( true, null );

// ── a2: switch on, the new design ───────────────────────────────────────────
$on = render( true, '1' );
$s  = $on['by']['script:hdlv2-ht-invest'] ?? null;
$c  = $on['by']['style:hdlv2-ht-invest'] ?? null;
$v  = $on['by']['script:hdlv2-healthspan-timeline-v2'] ?? null;
check( 'a2 switch on: the section\'s script is enqueued in the footer, ?ver= its own md5, no dependency', $s && HDLV2_PLUGIN_URL . $js_rel === $s[2] && array() === $s[3] && $ver_of( $js_rel ) === $s[4] && true === $s[5] );
check( 'a2 switch on: the section\'s stylesheet is enqueued after the page\'s, ?ver= its own md5', $c && HDLV2_PLUGIN_URL . $css_rel === $c[2] && array( 'hdlv2-healthspan-timeline-v2' ) === $c[3] && $ver_of( $css_rel ) === $c[4] );
check( 'a2 switch on: the new view loads after the section\'s script (so the section is drawn in the page)', $v && array( 'hdlv2-healthspan-timeline', 'hdl-trajectory-chart', 'hdlv2-ht-traj', 'hdlv2-ht-invest' ) === $v[3] && $s[9] < $v[9] );
$strip = function ( $r ) { return array_values( array_filter( $r['assets'], function ( $a ) { return 'hdlv2-ht-invest' !== $a[1]; } ) ); };
$plain = array_map( function ( $a ) { if ( 'hdlv2-healthspan-timeline-v2' === $a[1] && 'script' === $a[0] ) { $a[3] = array( 'hdlv2-healthspan-timeline', 'hdl-trajectory-chart', 'hdlv2-ht-traj' ); } return $a; }, $strip( $on ) );
check( 'a2 switch on: every other enqueue, the HTML and the printed data are the switch-off page\'s', $plain === $off['assets'] && $on['html'] === $off['html'] && $on['data'] === $off['data'] );

// ── a3: switch on, today's design or an expired link ────────────────────────
check( 'a3 switch on, today\'s design: nothing of the section', $none( render( false, '1' ) ) );
check( 'a3 switch on, an expired link in the new design: today\'s message, nothing of the section', $none( render( true, '1', true ) ) && false !== strpos( render( true, '1', true )['html'], 'This link has expired' ) );

// ── the class names the switch ──────────────────────────────────────────────
$cls = (string) file_get_contents( $root . '/includes/sprint-2c/class-hdlv2-healthspan-timeline.php' );
check( 'the class\'s doc comment names hdlv2_ff_ht_invest (absent = off)', 1 === preg_match( '/hdlv2_ff_ht_invest[^\n]*absent/i', $cls ) || 1 === preg_match( '/hdlv2_ff_ht_invest[\s\S]{0,200}?absent/i', $cls ) );

@unlink( $LOG );
echo "\nPASS=$PASS FAIL=$FAIL\n" . ( $FAIL ? "SUITE: FAIL\n" : "SUITE: PASS\n" );
exit( $FAIL ? 1 : 0 );
