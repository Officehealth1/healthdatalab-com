<?php
/**
 * The practitioner record's Stage 1 gauge is the client's own picture (plan 109, 0.49.34).
 * Standalone, no WP, no network:
 *   php tests/record-gauge/test-record-gauge.php
 *
 * G1: hdlv2_ff_gauge_scale absent: the record's gauge_url equals
 *     HDLV2_Widget_Config::stage1_report_gauge_url( rate ), character for character.
 * G2: the flag on: still equal, and the picture now carries the scale on its curve.
 * G3: the picture has no number under the needle; the rate still rides as text (stage1.rate).
 * G4: no Stage 1 rate: gauge_url is '' as before.
 */

error_reporting( E_ALL & ~E_DEPRECATED & ~E_WARNING & ~E_NOTICE );

define( 'ABSPATH', __DIR__ . '/' );
define( 'ARRAY_A', 'ARRAY_A' );

$GLOBALS['options'] = array();
function get_option( $k, $d = false ) { return array_key_exists( $k, $GLOBALS['options'] ) ? $GLOBALS['options'][ $k ] : $d; }
function add_action( ...$a ) {}
function add_filter( ...$a ) {}
function add_shortcode( ...$a ) {}
function apply_filters( $tag, $value ) { return $value; }
function wp_json_encode( $x, $f = 0 ) { return json_encode( $x, $f ); }
function absint( $x ) { return abs( (int) $x ); }
function sanitize_text_field( $x ) { return trim( strip_tags( (string) $x ) ); }
function esc_html( $x ) { return htmlspecialchars( (string) $x, ENT_QUOTES, 'UTF-8' ); }
function esc_attr( $x ) { return htmlspecialchars( (string) $x, ENT_QUOTES, 'UTF-8' ); }
function esc_url( $x ) { return (string) $x; }
function home_url( $p = '' ) { return 'https://stby.example.test' . $p; }
function rest_ensure_response( $x ) { return $x; }
function get_current_user_id() { return 0; }
function get_userdata( $id ) { return false; }
function get_user_meta( ...$a ) { return ''; }
class WP_Error {
    public $code;
    public function __construct( $code = '', $message = '', $data = null ) { $this->code = $code; }
}
function is_wp_error( $x ) { return $x instanceof WP_Error; }

/** The progress row for the record's first query; nothing for the WHY, draft and final reads. */
class FakeWpdb {
    public $prefix = 'wp_';
    public $row;
    public function prepare( $sql, ...$args ) { return $sql; }
    public function get_row( $sql, $output = null ) { return false !== strpos( $sql, 'hdlv2_form_progress' ) ? $this->row : null; }
    public function get_var( $sql ) { return null; }
    public function get_results( $sql ) { return array(); }
}
$GLOBALS['wpdb'] = new FakeWpdb();

$R = dirname( __DIR__, 2 ) . '/includes/';
require_once $R . 'sprint-1/class-hdlv2-widget-config.php';
require_once $R . 'sprint-2/class-hdlv2-stage1-commentary.php';
require_once $R . 'sprint-2/class-hdlv2-staged-form.php';
require_once $R . 'sprint-4/class-hdlv2-client-status.php';

$pass = 0;
$fail = 0;
function ok( $name, $cond ) {
    global $pass, $fail;
    echo ( $cond ? 'PASS' : 'FAIL' ) . " | $name\n";
    $cond ? $pass++ : $fail++;
}
function cfg_of( $url ) {
    parse_str( (string) parse_url( $url, PHP_URL_QUERY ), $q );
    return json_decode( $q['c'] ?? 'null', true );
}
/** The record's Stage 1 answer for a practice row with this Stage 1 data, under this flag value. */
function record_s1( $s1, $flag ) {
    $GLOBALS['options'] = $flag ? array( 'hdlv2_ff_gauge_scale' => $flag ) : array();
    $GLOBALS['wpdb']->row = (object) array(
        'id' => 7, 'token' => 't', 'client_user_id' => 0, 'practitioner_user_id' => 3,
        'client_email' => '', 'client_name' => 'TEST Gauge', 'stage1_data' => json_encode( $s1 ),
        'stage2_data' => null, 'stage3_data' => null, 'stage1_completed_at' => '2026-12-01 10:00:00',
        'stage3_completed_at' => null, 'created_at' => '2026-12-01 09:50:00', 'stage1_pdf_url' => '',
        'has_flags' => 0, 'flags' => null, 'flags_scan_status' => null, 'visitor_country' => '', 'visitor_region' => '',
    );
    $rec = HDLV2_Client_Status::get_instance()->rest_get_client_record( array( 'progress_id' => 7 ) );
    return is_array( $rec ) ? ( $rec['stage1'] ?? array() ) : array();
}
function client_gauge( $rate, $flag ) {
    $GLOBALS['options'] = $flag ? array( 'hdlv2_ff_gauge_scale' => $flag ) : array();
    return HDLV2_Widget_Config::stage1_report_gauge_url( $rate );
}

$S1 = array( 'q1_age' => '52', 'q1_sex' => 'female', 'server_result' => array( 'rate' => 1.06 ) );

// G1 — flag absent.
$off = record_s1( $S1, null );
ok( 'G1 flag absent: the record\'s gauge is the client\'s picture, character for character', client_gauge( 1.06, null ) === ( $off['gauge_url'] ?? null ) );

// G2 — flag on.
$on = record_s1( $S1, '1' );
ok( 'G2 flag on: the record\'s gauge is the client\'s picture, character for character', client_gauge( 1.06, '1' ) === ( $on['gauge_url'] ?? null ) );
$ds = cfg_of( $on['gauge_url'] ?? '' )['data']['datasets'][0] ?? array();
ok( 'G2 flag on: 0.8, 0.9, 1.1 and 1.4 on the curve', array( 0.8, 0.9, 0.9, 1.1, 1.1, 1.4, 1.4 ) === ( $ds['data'] ?? null ) );

// G3 — no number under the needle; the rate as text.
$opts = cfg_of( $off['gauge_url'] ?? '' )['options'] ?? array();
ok( 'G3 no number and no word drawn under the needle', false === ( $opts['valueLabel']['display'] ?? null ) && false === ( $opts['subtitle']['display'] ?? null ) );
ok( 'G3 the rate still rides as text for the tile, caption and alt text', 1.06 === ( $off['rate'] ?? null ) && 1.06 === ( $on['rate'] ?? null ) );
foreach ( array( array( 2.0, 2.0 ), array( 0.5, 0.5 ) ) as $p ) {
    $s = record_s1( array( 'q1_age' => '52', 'server_result' => array( 'rate' => $p[0] ) ), '1' );
    ok( "G3 rate {$p[0]}: the picture is the client's (needle held at its end), the text keeps {$p[1]}", client_gauge( $p[0], '1' ) === ( $s['gauge_url'] ?? null ) && $p[1] == ( $s['rate'] ?? null ) );
}

// G4 — no rate, no picture.
$none = record_s1( array( 'q1_sex' => 'male' ), '1' );
ok( 'G4 no Stage 1 rate: gauge_url is \'\' and rate null', '' === ( $none['gauge_url'] ?? null ) && array_key_exists( 'rate', $none ) && null === $none['rate'] );

echo "\nPASS=$pass FAIL=$fail\n";
exit( $fail ? 1 : 0 );
