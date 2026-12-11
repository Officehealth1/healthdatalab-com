<?php
/**
 * Plan 47 (Y5) — the guard's switch reaches the page data. A copy of test-traj-two-lines-flag.php with the key and the
 * option swapped (no WordPress, no DB). HDLV2_HT.caps is true only with hdlv2_ff_ht_caps at exactly '1', the v2 design
 * on and model 3 (hdlv2_ht_model '3'); absent otherwise, so today's look (LIVE) and models 1 and 2 never read it.
 *
 *   php tests/healthspan-timeline-v2/test-guard-flag.php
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
/** Made-up clients only: a full-mode row with a report, and an expired one. */
function scenario( $name ) {
    global $wpdb;
    $wpdb = new FakeWpdb();
    $GLOBALS['assets'] = array();
    $GLOBALS['inline'] = array();
    $_GET = array();
    $row = (object) array(
        'id' => 7, 'client_user_id' => 507, 'practitioner_user_id' => 122, 'client_name' => 'Kim Lane',
        'client_email' => 'kim7@example.test', 'token' => tok( 'a' ), 'created_at' => '2026-10-12 08:00:00',
        'token_expires_at' => gmdate( 'Y-m-d H:i:s', time() + 30 * 86400 ), 'deleted_at' => null,
        'stage1_data' => json_encode( array( 'q1_age' => 52, 'q1_sex' => 'female', 'server_result' => array( 'rate' => 1.1 ) ) ),
        'stage2_data' => null,
        'stage3_data' => json_encode( array( 'server_result' => array( 'rate' => 0.94, 'bio_age' => 48.9 ) ) ),
        'stage3_completed_at' => '2026-10-20 09:00:00',
    );
    if ( 'full' === $name ) {
        $wpdb->progress[ tok( 'a' ) ] = $row;
        $wpdb->reports[7] = (object) array( 'id' => 11, 'report_type' => 'draft', 'report_content' => '{}' );
        $_GET['t'] = tok( 'a' );
    } elseif ( 'expired' === $name ) {
        $row->token_expires_at = gmdate( 'Y-m-d H:i:s', time() - 86400 );
        $wpdb->progress[ tok( 'a' ) ] = $row;
        $_GET['t'] = tok( 'a' );
    }
}

/** The page data for a scenario ('full' = a client with a report; 'open' = no token) with the given options. */
function data_for( $name, $opts ) {
    scenario( $name );
    $GLOBALS['options'] = array_merge( array( 'hdlv2_ff_healthspan_timeline' => '1', 'hdlv2_ht_model' => '3' ), $opts );
    return HDLV2_Healthspan_Timeline::page_data( $_GET['t'] ?? '' );
}

foreach ( array( 'full', 'open' ) as $who ) {
    $on = data_for( $who, array( 'hdlv2_ff_ht_design_v2' => '1', 'hdlv2_ff_ht_caps' => '1' ) );
    check( "$who: design v2 on + model 3 + caps '1' → caps is true", isset( $on['caps'] ) && true === $on['caps'] );
    $off = data_for( $who, array( 'hdlv2_ff_ht_design_v2' => '1' ) );
    check( "$who: design v2 on, caps absent → no caps key", is_array( $off ) && $off && ! array_key_exists( 'caps', $off ) );
    $old = data_for( $who, array( 'hdlv2_ff_ht_caps' => '1' ) );
    check( "$who: today's look (design v2 absent), caps '1' → no caps key", is_array( $old ) && $old && ! array_key_exists( 'caps', $old ) );
    foreach ( array( '0', '', 'yes', 'true', 'on', '2', '01', ' 1', '1 ' ) as $v ) {
        $other = data_for( $who, array( 'hdlv2_ff_ht_design_v2' => '1', 'hdlv2_ff_ht_caps' => $v ) );
        check( "$who: caps " . json_encode( $v ) . ' → no caps key', is_array( $other ) && $other && ! array_key_exists( 'caps', $other ) );
    }
    foreach ( array( '2' => 'model 2', '' => 'model 1 (option absent)', '1' => "model 1 ('1')" ) as $m => $words ) {
        $mod = data_for( $who, array( 'hdlv2_ff_ht_design_v2' => '1', 'hdlv2_ff_ht_caps' => '1', 'hdlv2_ht_model' => (string) $m ) );
        check( "$who: $words, caps '1' → no caps key", is_array( $mod ) && $mod && ! array_key_exists( 'caps', $mod ) );
    }
    unset( $on['caps'] );
    check( "$who: with the key taken out, the data equals the caps-absent data", $on == $off );
}

echo "\nSCENARIO: " . ( $FAIL ? 'FAIL' : 'PASS' ) . " ($PASS/" . ( $PASS + $FAIL ) . ")\n";
exit( $FAIL ? 1 : 0 );
