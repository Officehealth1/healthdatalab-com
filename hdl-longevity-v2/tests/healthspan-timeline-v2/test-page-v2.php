<?php
/**
 * Plan 36 (Part A) — the Healthspan Timeline in Matthew's design, the server side. Standalone: no
 * WordPress, no DB. The REAL HDLV2_Healthspan_Timeline renders the shortcode; enqueue calls are
 * recorded.
 *
 *   (a) switch hdlv2_ff_ht_design_v2 absent (or "0"): shortcode output, enqueued assets and the
 *       printed data equal the snapshot taken at the base commit (fixtures/switch-off.json), plan 40's lock
 *       key `kind` aside (test-lock-kind.php pins it);
 *   (b) switch on: the model script, the new view and the new stylesheet are enqueued in place of
 *       today's stylesheet and Poppins link; the root carries its own id, so today's script (which
 *       boots on #hdlv2-ht-root only) draws nothing; same data, same first paint. Plan 40 (A4): the
 *       report's chart engine (its own handle, file and version) and the new path's file load before
 *       the view.
 *   (c) plan 40: the card's words after the price (hdlv2_ht_close_offer_note).
 *   (d) plan 40: the section films (hdlv2_ht_films): six sections, an 11-character id, a picture only as a plugin
 *       file that exists or an https address off the video host; printed with the new design only.
 *
 *   php tests/healthspan-timeline-v2/test-page-v2.php            run
 *   php tests/healthspan-timeline-v2/test-page-v2.php --record   write the snapshot (base commit only)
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
function render( $name, $switch ) {
    $GLOBALS['options'] = array( 'hdlv2_ff_healthspan_timeline' => '1', 'hdlv2_ht_model' => '2', 'hdlv2_ht_show_science' => '1' );
    if ( null !== $switch ) {
        $GLOBALS['options']['hdlv2_ff_ht_design_v2'] = $switch;
    }
    scenario( $name );
    $html = HDLV2_Healthspan_Timeline::render_shortcode();
    return array( 'html' => $html, 'assets' => $GLOBALS['assets'], 'inline' => $GLOBALS['inline'] );
}

$names    = array( 'open', 'full', 'expired' );
$snapshot = __DIR__ . '/fixtures/switch-off.json';

if ( in_array( '--record', $argv, true ) ) {
    $out = array();
    foreach ( $names as $n ) {
        $out[ $n ] = render( $n, null );
    }
    file_put_contents( $snapshot, json_encode( $out, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES ) . "\n" );
    echo "recorded $snapshot\n";
    exit( 0 );
}

// ── (a) switch absent, or "0": today's page, byte for byte ─────────────────
$want = json_decode( (string) @file_get_contents( $snapshot ), true );
// plan 40 (A8): each lock array gains one key, `kind`, read only by the new design's pop-up. test-lock-kind.php pins it,
// every other key and the old look's lock HTML against 4c8a73e, so the printed data is compared with that key set aside.
$no_kind = function ( $inline ) {
    return array_map( function ( $i ) { $i[1] = preg_replace( '/,"kind":"(?:none|full|upgrade|wait)"(?=\})/', '', $i[1] ); return $i; }, $inline );
};
check( '(a) the base snapshot exists and holds the three scenarios', is_array( $want ) && array( 'open', 'full', 'expired' ) === array_keys( $want ) );
foreach ( $names as $n ) {
    foreach ( array( null, '0', '' ) as $off ) {
        $got = json_decode( json_encode( render( $n, $off ) ), true );
        $tag = null === $off ? 'absent' : var_export( $off, true );
        check( "(a) $n, switch $tag: shortcode output equals the base", ( $want[ $n ]['html'] ?? null ) === $got['html'] );
        // plan 37 (B5): the model script carries its own version (the start of its md5); that one value is the only difference from the base
        $mver   = substr( md5_file( dirname( __DIR__, 2 ) . '/assets/js/hdlv2-healthspan-timeline.js' ), 0, 12 );
        $assets = array_map( function ( $a ) use ( $mver ) { if ( 'script' === $a[0] && 'hdlv2-healthspan-timeline' === $a[1] && $mver === $a[4] ) { $a[4] = HDLV2_VERSION; } return $a; }, $got['assets'] );
        check( "(a) $n, switch $tag: enqueued assets equal the base, the model script's own version aside (plan 37)", ( $want[ $n ]['assets'] ?? null ) === $assets );
        check( "(a) $n, switch $tag: printed data equals the base, `kind` aside (plan 40)", ( $want[ $n ]['inline'] ?? null ) === $no_kind( $got['inline'] ) );
    }
}

// ── (b) switch on ───────────────────────────────────────────────────────────
$css_rel  = 'assets/css/hdlv2-healthspan-timeline-v2.css';
$js_rel   = 'assets/js/hdlv2-healthspan-timeline-v2-view.js';
$traj_rel = 'assets/js/hdlv2-healthspan-timeline-traj.js';
check( '(b) the new view and the new stylesheet exist', file_exists( "$root/$js_rel" ) && file_exists( "$root/$css_rel" ) );
check( '(b) the class no longer says the design has no chart engine (plan 40)', false === strpos( (string) file_get_contents( "$root/includes/sprint-2c/class-hdlv2-healthspan-timeline.php" ), 'No chart engine' ) );
$ver_of = function ( $rel ) use ( $root ) { return file_exists( "$root/$rel" ) ? substr( md5_file( "$root/$rel" ), 0, 12 ) : 'missing'; };

foreach ( array( 'open', 'full' ) as $n ) {
    $off = render( $n, null );
    $on  = render( $n, '1' );
    $by  = array();
    foreach ( $on['assets'] as $a ) { $by[ $a[0] . ':' . $a[1] ] = $a; }

    check( "(b) $n: today's stylesheet is not enqueued", ! isset( $by['style:hdlv2-healthspan-timeline'] ) );
    check( "(b) $n: no Poppins link", ! isset( $by['style:hdlv2-draft-fonts'] ) );
    $m = $by['script:hdlv2-healthspan-timeline'] ?? null;
    check( "(b) $n: the model script is enqueued with its own version (the start of its md5, plan 37), no chart dependency", $m && HDLV2_PLUGIN_URL . 'assets/js/hdlv2-healthspan-timeline.js' === $m[2] && array() === $m[3] && substr( md5_file( dirname( __DIR__, 2 ) . '/assets/js/hdlv2-healthspan-timeline.js' ), 0, 12 ) === $m[4] && true === $m[5] );
    // plan 40 (A4): the shared engine exactly as the report page and today's look enqueue it, so a page carrying both loads it once
    $e = $by['script:hdl-trajectory-chart'] ?? null;
    check( "(b) $n: the report's chart engine is enqueued under its own handle, file and version, no dependency, in the footer", $e && HDLV2_PLUGIN_URL . 'assets/js/hdl-trajectory-chart-hero.js' === $e[2] && array() === $e[3] && HDLV2_VERSION === $e[4] && true === $e[5] );
    $t = $by['script:hdlv2-ht-traj'] ?? null;
    check( "(b) $n: the new path's file is enqueued after the engine, in the footer, ?ver= its own md5", $t && HDLV2_PLUGIN_URL . $traj_rel === $t[2] && array( 'hdl-trajectory-chart' ) === $t[3] && $ver_of( $traj_rel ) === $t[4] && true === $t[5] );
    $v = $by['script:hdlv2-healthspan-timeline-v2'] ?? null;
    check( "(b) $n: the new view is enqueued after the model, the engine and the new path's file, in the footer, ?ver= its own md5", $v && HDLV2_PLUGIN_URL . $js_rel === $v[2] && array( 'hdlv2-healthspan-timeline', 'hdl-trajectory-chart', 'hdlv2-ht-traj' ) === $v[3] && $ver_of( $js_rel ) === $v[4] && true === $v[5] );
    $c = $by['style:hdlv2-healthspan-timeline-v2'] ?? null;
    check( "(b) $n: the new stylesheet is enqueued, ?ver= its own md5", $c && HDLV2_PLUGIN_URL . $css_rel === $c[2] && $ver_of( $css_rel ) === $c[4] );
    $f = $by['style:hdlv2-ht-fonts-v2'] ?? null;
    check( "(b) $n: fonts are Cormorant Garamond and Inter, no Poppins", $f && false !== strpos( $f[2], 'family=Cormorant+Garamond' ) && false !== strpos( $f[2], 'family=Inter' ) && false === strpos( $f[2], 'Poppins' ) );
    check( "(b) $n: HDLV2_VERSION is not the new files' version (no clash with other open pull requests)", $v && HDLV2_VERSION !== $v[4] );

    check( "(b) $n: the same data, printed before the model script", $off['inline'] && $on['inline'] && $off['inline'][0][1] === $on['inline'][0][1] && 'hdlv2-healthspan-timeline' === $on['inline'][0][0] && 'before' === $on['inline'][0][2] );
    // review W5: the top picture is fetched while the page is read, before the view runs (one file per screen size)
    $pre = '<link rel="preload" as="image" href="https://example.test/wp-content/plugins/hdl-longevity-v2/assets/images/healthspan-fork-2026-12-phone.jpg" media="(max-width: 940px)">'
         . '<link rel="preload" as="image" href="https://example.test/wp-content/plugins/hdl-longevity-v2/assets/images/healthspan-fork-2026-12.jpg" media="(min-width: 941px)">';
    check( "(b) $n: the two picture preloads come first", 0 === strpos( $on['html'], $pre ) );
    $css = file_get_contents( __DIR__ . '/../../assets/css/hdlv2-healthspan-timeline-v2.css' );
    check( "(b) $n: each preload is the file the stylesheet draws", false !== strpos( $css, 'url(../images/healthspan-fork-2026-12-phone.jpg)' ) && false !== strpos( $css, 'url(../images/healthspan-fork-2026-12.jpg)' ) );
    $on['html'] = substr( $on['html'], 0 === strpos( $on['html'], $pre ) ? strlen( $pre ) : 0 );
    check( "(b) $n: the root is #hdlv2-ht-root-v2 with the class hdlv2-ht--v2", 0 === strpos( $on['html'], '<div id="hdlv2-ht-root-v2" class="hdlv2-ht hdlv2-ht--v2">' ) );
    check( "(b) $n: no #hdlv2-ht-root in the page, so today's script draws nothing", false === strpos( $on['html'], 'id="hdlv2-ht-root"' ) );
    check( "(b) $n: the first paint keeps the title, the subtitle and the skeleton", false !== strpos( $on['html'], '<h1 id="ht-title">Healthspan Timeline</h1>' )
        && false !== strpos( $on['html'], '<p class="ht-sub">' . esc_html( HDLV2_Healthspan_Timeline::SUBTITLE ) . '</p>' )
        && false !== strpos( $on['html'], 'class="ht-skeleton" role="status" aria-busy="true"' ) );
    check( "(b) $n: the first paint after the root equals today's", substr( $on['html'], strlen( '<div id="hdlv2-ht-root-v2" class="hdlv2-ht hdlv2-ht--v2">' ) ) === substr( $off['html'], strlen( '<div id="hdlv2-ht-root" class="hdlv2-ht">' ) ) );
}

$on  = render( 'expired', '1' );
$off = render( 'expired', null );
check( '(b) expired link, switch on: today\'s message and stylesheet, nothing else', $on['html'] === $off['html'] && $on['assets'] === $off['assets'] );

/*
 * (c) Plan 40 (R1, addendum 10): the card's words after the price come from hdlv2_ht_close_offer_note, plain text,
 * so the founding price ends without a code change. Absent, empty, too long or not text: no `note` key, and the
 * card reads today's "your investment". The open page (no token) only needs the address and the price.
 */
$close = new ReflectionMethod( $T, 'close_offer' );
$close->setAccessible( true );
$note = function ( $v ) use ( $close ) {
    $GLOBALS['options'] = array( 'hdlv2_ht_close_offer_url' => 'https://example.test/comprehensive', 'hdlv2_ht_close_offer_price' => '$123', 'hdlv2_ht_close_offer_was' => '$456' );
    if ( null !== $v ) {
        $GLOBALS['options']['hdlv2_ht_close_offer_note'] = $v;
    }
    return $close->invoke( null, null, null );
};
$today = array( 'url' => 'https://example.test/comprehensive', 'price' => '$123', 'was' => '$456' );
check( '(c) note absent: the card\'s data exactly as before plan 40', $today === $note( null ) );
check( '(c) note set: returned as `note`', 'founding price' === ( $note( 'founding price' )['note'] ?? null ) && $today === array_diff_key( $note( 'founding price' ), array( 'note' => 1 ) ) );
check( '(c) note empty or spaces: no `note` key', $today === $note( '' ) && $today === $note( "  \n " ) );
check( '(c) note with markup: plain text only', 'founding price' === ( $note( '<b>founding</b> price' )['note'] ?? null ) );
check( '(c) note with line breaks: one line', 'founding price' === ( $note( "founding\n price" )['note'] ?? null ) );
check( '(c) note of 40 characters kept, 41 dropped', str_repeat( 'a', 40 ) === ( $note( str_repeat( 'a', 40 ) )['note'] ?? null ) && $today === $note( str_repeat( 'a', 41 ) ) );
check( '(c) a note alone shows no card: the address and the price still decide', null === ( function () use ( $close ) { $GLOBALS['options'] = array( 'hdlv2_ht_close_offer_note' => 'founding price' ); return $close->invoke( null, null, null ); } )() );

/*
 * (d) Plan 40 (A5, V1-V3; addendum 7): the section films, hdlv2_ht_films (JSON: section => {id, image}). Only the six
 * sections and an 11-character YouTube id; a picture only as a plugin file that exists or an https address off the
 * video host, so nothing is asked of the video host before a press. The new design only: switched off, the page is (a)'s.
 */
$films = method_exists( $T, 'films' ) ? new ReflectionMethod( $T, 'films' ) : null;
if ( $films ) {
    $films->setAccessible( true );
}
$film = function ( $v ) use ( $films ) {
    $GLOBALS['options'] = null === $v ? array() : array( 'hdlv2_ht_films' => $v );
    return $films ? $films->invoke( null ) : 'missing';
};
$id   = 'AbCdEfGh_-1'; // made up, in a YouTube id's shape
$pic  = 'assets/images/healthspan-fork-2026-12.jpg'; // a file in the plugin, standing in for a film's picture
$good = array();
foreach ( array( 'intro', 'probable', 'potential', 'loved', 'invest', 'panel' ) as $k ) {
    $good[ $k ] = array( 'id' => $id );
}
check( '(d) the films are read by their own helper', null !== $films );
check( '(d) option absent, empty or {}: no film', array() === $film( null ) && array() === $film( '' ) && array() === $film( '{}' ) );
check( '(d) the six sections with a good id, saved as JSON text', $good === $film( json_encode( $good ) ) );
check( '(d) saved as an array: the same', $good === $film( $good ) );
check( '(d) another section is dropped', array() === $film( json_encode( array( 'hero' => array( 'id' => $id ) ) ) ) );
$bad = array( 'AbCdEfGh_-', $id . 'x', 'AbCd fGh_-1', '<i>AbCdEf</i>', 'https://youtu.be/' . $id, $id . "\n", 12345678901, array( $id ), null, '' );
check( '(d) a bad id is dropped: 10 or 12 characters, a space, markup, an address, a trailing line break, a number, a list, none',
    array() === array_filter( array_map( function ( $b ) use ( $film ) { return $film( json_encode( array( 'potential' => array( 'id' => $b ) ) ) ); }, $bad ) ) );
check( '(d) not an object of objects (a list, a string, a number, broken JSON, an id alone): no film',
    array() === $film( '["' . $id . '"]' ) && array() === $film( '"x"' ) && array() === $film( '7' ) && array() === $film( '{"potential":' ) && array() === $film( json_encode( array( 'potential' => $id ) ) ) );
check( '(d) a picture alone is no film', array() === $film( json_encode( array( 'intro' => array( 'image' => $pic ) ) ) ) );
$img = function ( $v ) use ( $film, $id ) { $f = $film( json_encode( array( 'intro' => array( 'id' => $id, 'image' => $v ) ) ) ); return is_array( $f ) ? ( $f['intro'] ?? null ) : $f; };
check( '(d) a picture stored in the plugin: its address under the plugin', array( 'id' => $id, 'image' => HDLV2_PLUGIN_URL . $pic ) === $img( $pic ) );
check( '(d) a plugin file that is not there, a path that climbs out, a script, a system path: the film stays, without a picture',
    array( 'id' => $id ) === $img( 'assets/images/no-such-film.jpg' ) && array( 'id' => $id ) === $img( 'assets/../../wp-config.php' )
    && array( 'id' => $id ) === $img( 'assets/js/hdlv2-healthspan-timeline-v2-view.js' ) && array( 'id' => $id ) === $img( '/etc/passwd' ) );
check( '(d) a picture at an https address: kept, an @ in its path too', array( 'id' => $id, 'image' => 'https://example.test/film-cover.jpg' ) === $img( 'https://example.test/film-cover.jpg' )
    && array( 'id' => $id, 'image' => 'https://cdn.example.test/film@2x.jpg' ) === $img( 'https://cdn.example.test/film@2x.jpg' ) );
check( '(d) a picture at an address only named like the video host: kept', array( 'id' => $id, 'image' => 'https://youtube.com.example.test/a.jpg' ) === $img( 'https://youtube.com.example.test/a.jpg' ) );
check( '(d) a picture on the video host (also behind a user name or a backslash), over http, a script address, with a quote, or a list: dropped',
    array( 'id' => $id ) === $img( 'https://i.ytimg.com/vi/' . $id . '/hqdefault.jpg' ) && array( 'id' => $id ) === $img( 'https://img.youtube.com/vi/' . $id . '/0.jpg' )
    && array( 'id' => $id ) === $img( 'https://example.test@i.ytimg.com/x.jpg' ) && array( 'id' => $id ) === $img( 'https://i.ytimg.com\\@example.test/x.jpg' )
    && array( 'id' => $id ) === $img( 'https://WWW.YouTube-NoCookie.com/x.jpg' ) && array( 'id' => $id ) === $img( 'http://example.test/a.jpg' )
    && array( 'id' => $id ) === $img( 'javascript:alert(1)' ) && array( 'id' => $id ) === $img( 'https://example.test/a.jpg" onerror="x' ) && array( 'id' => $id ) === $img( array( 'https://example.test/a.jpg' ) ) );
check( '(d) a host the browser decodes onto the video host (percent signs, full-width letters): dropped (A10 review)',
    array( 'id' => $id ) === $img( 'https://i.%79timg.com/vi/' . $id . '/0.jpg' ) && array( 'id' => $id ) === $img( 'https://i.ｙtimg.com/vi/' . $id . '/0.jpg' )
    && array( 'id' => $id ) === $img( 'https://%69.ytimg.com/x.jpg' ) );

// frame(): the films are printed with the new design only, for a free visitor and a buyer alike (V3)
$data_of = function ( $design, $opt, $name = 'open' ) {
    $GLOBALS['options'] = array( 'hdlv2_ff_healthspan_timeline' => '1', 'hdlv2_ht_model' => '2', 'hdlv2_ht_show_science' => '1', 'hdlv2_ht_films' => $opt );
    if ( $design ) {
        $GLOBALS['options']['hdlv2_ff_ht_design_v2'] = '1';
    }
    scenario( $name );
    return HDLV2_Healthspan_Timeline::page_data( 'full' === $name ? tok( 'a' ) : '' );
};
$json = json_encode( $good );
check( '(d) design on: the open page and a buyer\'s page both carry the films', $good === ( $data_of( true, $json )['films'] ?? null ) && $good === ( $data_of( true, $json, 'full' )['films'] ?? null ) );
check( '(d) design on, no good id: no films key', ! array_key_exists( 'films', $data_of( true, '{"potential":{"id":"nope"}}' ) ) );
check( '(d) design off: no films key', ! array_key_exists( 'films', $data_of( false, $json ) ) && ! array_key_exists( 'films', $data_of( false, $json, 'full' ) ) );
foreach ( array( 'open', 'full' ) as $n ) {
    $GLOBALS['options'] = array( 'hdlv2_ff_healthspan_timeline' => '1', 'hdlv2_ht_model' => '2', 'hdlv2_ht_show_science' => '1', 'hdlv2_ht_films' => $json );
    scenario( $n );
    $html = HDLV2_Healthspan_Timeline::render_shortcode();
    check( "(d) $n, design off with films set: shortcode output and printed data equal the base (LIVE's look)", ( $want[ $n ]['html'] ?? null ) === $html && ( $want[ $n ]['inline'] ?? null ) === $no_kind( json_decode( json_encode( $GLOBALS['inline'] ), true ) ) );
}

@unlink( $LOG );
echo "\nPASS=$PASS FAIL=$FAIL\n" . ( $FAIL ? "SUITE: FAIL\n" : "SUITE: PASS\n" );
exit( $FAIL ? 1 : 0 );
