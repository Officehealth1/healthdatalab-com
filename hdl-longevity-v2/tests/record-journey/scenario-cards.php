<?php
/**
 * Plan 82, Story 5 (the five cards in the practitioner's words, hdlv2_ff_record_journey) and Story 7 (a
 * report PDF is named for the client). The cards are drawn by today's class and by d92ddb8's (LIVE's), each
 * in its own process (cards-dump.php), and compared.
 *   php tests/record-journey/scenario-cards.php
 */
$R    = dirname( __DIR__, 2 );
$prod = $R . '/includes/sprint-4/class-hdlv2-products.php';
$base = tempnam( sys_get_temp_dir(), 'p82base' );
file_put_contents( $base, shell_exec( 'git -C ' . escapeshellarg( __DIR__ ) . ' show d92ddb8:hdl-longevity-v2/includes/sprint-4/class-hdlv2-products.php' ) );
$dump = function ( $file, $on ) { return json_decode( (string) shell_exec( 'php ' . escapeshellarg( __DIR__ . '/cards-dump.php' ) . ' ' . escapeshellarg( $file ) . ' ' . ( $on ? '1' : '0' ) ), true ); };
$old_off = $dump( $base, false );
$now_off = $dump( $prod, false );
$now_on  = $dump( $prod, true );
unlink( $base );

$PASS = 0; $FAIL = 0;
function check( $label, $cond ) { global $PASS, $FAIL; if ( $cond ) { $PASS++; echo "  PASS  $label\n"; } else { $FAIL++; echo "  FAIL  $label\n"; } }

echo "(e) Story 5: the cards\n";
check( 'K0 both classes drew all twelve clients', is_array( $old_off ) && is_array( $now_on ) && 12 === count( $old_off ) && 12 === count( $now_on ) );
foreach ( (array) $old_off as $k => $o ) {
    check( "K1 $k: the client's copy is byte for byte d92ddb8's, switch on and off", $o['client'] === ( $now_off[ $k ]['client'] ?? null ) && $o['client'] === ( $now_on[ $k ]['client'] ?? null ) );
    check( "K2 $k: switch off, the practitioner's copy is byte for byte d92ddb8's", $o['practitioner'] === ( $now_off[ $k ]['practitioner'] ?? null ) );
    $p = (string) ( $now_on[ $k ]['practitioner'] ?? '' );
    $text = html_entity_decode( strip_tags( str_replace( '<', ' <', $p ) ), ENT_QUOTES );
    check( "K3 $k: switch on, the practitioner's copy says no \"your\", \"Yours\" or \"Ask \"", '' !== $p && ! preg_match( '/\byours?\b/i', $text ) && false === strpos( $text, 'Ask ' ) );
    check( "K4 $k: switch on, the practitioner's own name is not on their screen", false === strpos( $text, "Matthew D'haemer" ) && false === strpos( $text, 'Pat Other' ) );
    check( "K5 $k: switch on, no empty line is drawn", false === strpos( $p, '<span class="cdp-tile-note"></span>' ) );
}
check( 'K6 a card the client has reads "Has it"', false !== strpos( (string) $now_on['stage1']['practitioner'], '<span class="cdp-tile-state">Has it</span>' ) );
check( 'K7 the facts about the client: "After the consultation", "Comes with their …"', false !== strpos( (string) $now_on['stage1']['practitioner'], 'After the consultation' ) && false !== strpos( (string) $now_on['stage1']['practitioner'], 'Comes with their Full Report' ) );
check( 'K8 with the report names on: "Comes with their Longevity Report" is not drawn by a literal', false !== strpos( (string) $now_on['names-on']['practitioner'], 'Longevity Report' ) );

echo "(g) Story 7: file names\n";
$src = file_get_contents( $R . '/includes/sprint-2c/class-hdlv2-report-pdf.php' );
check( 'G0 the four downloads name their file through one helper', 4 === preg_match_all( '/self::stream\( \$row->[a-z0-9_]*pdf_stored_path, self::download_name\(/', $src ) );
check( 'G0b no download keeps an "HDL-" name', false === strpos( $src, "'HDL-" ) );

// The helper itself, with the WordPress calls it makes.
define( 'ABSPATH', __DIR__ . '/' );
$GLOBALS['options'] = array();
$GLOBALS['users']   = array( 784 => 'E2E 1211 R1', 785 => 'Zoë &amp; <b>Ann</b>', 786 => '' );
function get_option( $k, $d = false ) { return $GLOBALS['options'][ $k ] ?? $d; }
function add_action( ...$a ) {}
function get_userdata( $u ) { return isset( $GLOBALS['users'][ $u ] ) ? (object) array( 'display_name' => $GLOBALS['users'][ $u ] ) : false; }
function wp_specialchars_decode( $s, $q = 0 ) { return htmlspecialchars_decode( (string) $s, ENT_QUOTES ); }
function wp_strip_all_tags( $s ) { return trim( strip_tags( (string) $s ) ); }
// WordPress's own rule, cut down: unsafe characters go, runs of spaces and dashes become one dash.
function sanitize_file_name( $s ) { return trim( preg_replace( '/[\s-]+/', '-', preg_replace( '/[^\p{L}\p{N} ._-]/u', '', (string) $s ) ), '.-_' ); }
require_once $R . '/includes/class-hdlv2-report-names.php';
require_once $R . '/includes/sprint-2c/class-hdlv2-report-pdf.php';
$n = function ( ...$a ) { return method_exists( 'HDLV2_Report_PDF', 'download_name' ) ? HDLV2_Report_PDF::download_name( ...$a ) : ''; };
check( 'G1 the consultation report, names off', 'Trajectory-Plan-E2E-1211-R1.pdf' === $n( 'final', 784 ) );
check( 'G2 the paid report (the Form tab), names off', 'Full-Report-E2E-1211-R1.pdf' === $n( 'draft', 784 ) );
check( 'G3 a weekly plan', 'Flight-Plan-Week-3-E2E-1211-R1.pdf' === $n( 'flight-plan', 784, 3 ) );
check( 'G4 Stage 1', 'Stage-1-Quick-Insight-E2E-1211-R1.pdf' === $n( 'stage1', 784 ) );
check( 'G5 the WHY profile', 'WHY-Profile-E2E-1211-R1.pdf' === $n( 'why', 784 ) );
$GLOBALS['options']['hdlv2_ff_report_names'] = 1;
check( 'G6 names on: the Comprehensive and Longevity names', 'Comprehensive-Report-E2E-1211-R1.pdf' === $n( 'final', 784 ) && 'Longevity-Report-E2E-1211-R1.pdf' === $n( 'draft', 784 ) );
check( 'G7 a stored name is decoded and stripped of tags', 'WHY-Profile-Zoë-Ann.pdf' === $n( 'why', 785 ) );
check( 'G8 no name, or no account: "client", as the Flight Notes file does', 'WHY-Profile-client.pdf' === $n( 'why', 786 ) && 'WHY-Profile-client.pdf' === $n( 'why', 999 ) );

echo "\nPASS=$PASS FAIL=$FAIL\n";
exit( 0 === $FAIL ? 0 : 1 );
