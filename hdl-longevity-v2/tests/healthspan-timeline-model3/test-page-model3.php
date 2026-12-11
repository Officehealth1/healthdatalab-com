<?php
/**
 * Plan 37 (Part B of plan 36), the server half of T2 a and B5. Standalone: no WordPress, no DB. The REAL
 * HDLV2_Healthspan_Timeline builds the open page's data and enqueues; the stubs are test-page-v2.php's.
 *
 *   a   hdlv2_ht_model '3' → model 3, '2' → model 2, anything else → model 1
 *   B5  the model script carries its own ?ver= (the start of its md5) in both designs, never HDLV2_VERSION,
 *       so a browser never keeps the old model beside a new view
 *
 *   php tests/healthspan-timeline-model3/test-page-model3.php
 */
error_reporting( E_ALL & ~E_DEPRECATED );
$LOG = tempnam( sys_get_temp_dir(), 'htv2log' );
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
    public $reports  = array();
    private $args = array();
    public function prepare( $sql, ...$args ) { $this->args = $args; return $sql; }
    public function get_row( $sql ) {
        if ( false !== strpos( $sql, 'FROM wp_hdlv2_form_progress' ) && false !== strpos( $sql, 'token =' ) ) {
            return $this->progress[ $this->args[0] ] ?? null;
        }
        if ( false !== strpos( $sql, 'FROM wp_hdlv2_reports' ) ) {
            return $this->reports[ (int) $this->args[0] ] ?? null;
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

function tok( $c ) { return str_repeat( $c, 64 ); }

// ── a: the option ────────────────────────────────────────────────────────────
$model = function ( $v ) use ( $T ) {
    $GLOBALS['options'] = array( 'hdlv2_ff_healthspan_timeline' => '1' );
    if ( null !== $v ) { $GLOBALS['options']['hdlv2_ht_model'] = $v; }
    $_GET = array();
    $GLOBALS['wpdb'] = new FakeWpdb();
    return $T::page_data( '' )['model'] ?? null;
};
check( 'a option "3" (or the integer 3) → model 3', 3 === $model( '3' ) && 3 === $model( 3 ) );
check( 'a option "2" (or the integer 2) → model 2, as today', 2 === $model( '2' ) && 2 === $model( 2 ) );
check( 'a anything else (unset, "1", "three", "3 ", "4", "") → model 1', 1 === $model( null ) && 1 === $model( '1' ) && 1 === $model( 'three' ) && 1 === $model( '3 ' ) && 1 === $model( '4' ) && 1 === $model( '' ) );
$cls = (string) file_get_contents( $root . '/includes/sprint-2c/class-hdlv2-healthspan-timeline.php' );
check( 'a the class\'s doc comment names model 3', 1 === preg_match( "/hdlv2_ht_model[^\\n]*'2' =[\\s\\S]{0,300}?'3' = /", $cls ) );

// ── B5: the model script's own version, both designs ─────────────────────────
$model_rel = 'assets/js/hdlv2-healthspan-timeline.js';
$ver       = substr( md5_file( "$root/$model_rel" ), 0, 12 );
foreach ( array( 'today\'s design' => null, 'the new design' => '1' ) as $name => $switch ) {
    $GLOBALS['options'] = array( 'hdlv2_ff_healthspan_timeline' => '1', 'hdlv2_ht_model' => '3' );
    if ( null !== $switch ) { $GLOBALS['options']['hdlv2_ff_ht_design_v2'] = $switch; }
    $GLOBALS['wpdb']   = new FakeWpdb();
    $GLOBALS['assets'] = array();
    $GLOBALS['inline'] = array();
    $_GET = array();
    $T::render_shortcode();
    $m = null;
    foreach ( $GLOBALS['assets'] as $a ) { if ( 'script' === $a[0] && 'hdlv2-healthspan-timeline' === $a[1] ) { $m = $a; } }
    check( "B5 $name: the model script is enqueued with ?ver= its own md5 ($ver), not HDLV2_VERSION", $m && HDLV2_PLUGIN_URL . $model_rel === $m[2] && $ver === $m[4] && HDLV2_VERSION !== $m[4] );
    check( "B5 $name: the page data says model 3", false !== strpos( (string) ( $GLOBALS['inline'][0][1] ?? '' ), '"model":3' ) );
}

@unlink( $LOG );
echo "\nPASS=$PASS FAIL=$FAIL\n" . ( $FAIL ? "SUITE: FAIL\n" : "SUITE: PASS\n" );
exit( $FAIL ? 1 : 0 );
