<?php
/**
 * Plan 123 (2026-12-16) — validate the logo's file name. Standalone, no WP, no DB, no network.
 *
 * The practitioner's logo is stored under a name we make alone: the time, a random part and the
 * ending of the picture type read from the file's content (jpg, png, gif, webp). The name the
 * visitor's browser sends is never used.
 *
 *  (a) Every picture type gets its own ending, whatever the file was called.
 *  (b) Names that try to carry another ending (logo.php, logo.php.png, logo.phtml, upper case,
 *      spaces, 300 letters) end in the picture's ending and keep nothing of the visitor's name.
 *  (c) A picture header followed by program text is stored as that picture.
 *  (d) Text, program text and SVG are refused.
 *  (e) Two uploads in the same second get different names.
 *  (f) The upload handler names the file with this helper and never reads the visitor's name.
 *
 *   Run:  php tests/logo-upload-name/test-logo-upload-name.php   (exit 0/1)
 */

error_reporting( E_ALL & ~E_DEPRECATED );
define( 'ABSPATH', __DIR__ . '/' );

$pass = 0; $fail = 0;
function ok( $name, $cond ) {
    global $pass, $fail;
    echo ( $cond ? 'PASS' : 'FAIL' ) . " | $name\n";
    $cond ? $pass++ : $fail++;
}

$src = dirname( __DIR__, 2 ) . '/includes/sprint-1/class-hdlv2-widget-config.php';
require_once $src;

// 1×1 pictures made with PHP's GD; finfo reads each as the type named.
$pictures = array(
    'png'  => 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAA7EAAAOxAGVKw4bAAAADElEQVQImWNgYGAAAAAEAAGjChXjAAAAAElFTkSuQmCC',
    'gif'  => 'R0lGODdhAQABAIAAAAQCBAAAACwAAAAAAQABAAACAkQBADs=',
    'webp' => 'UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAUAmJaQAA3AA/v02aAA=',
    'jpg'  => '/9j/4AAQSkZJRgABAQEAYABgAAD//gA+Q1JFQVRPUjogZ2QtanBlZyB2MS4wICh1c2luZyBJSkcgSlBFRyB2ODApLCBkZWZhdWx0IHF1YWxpdHkK/9sAQwAIBgYHBgUIBwcHCQkICgwUDQwLCwwZEhMPFB0aHx4dGhwcICQuJyAiLCMcHCg3KSwwMTQ0NB8nOT04MjwuMzQy/9sAQwEJCQkMCwwYDQ0YMiEcITIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIy/8AAEQgAAQABAwEiAAIRAQMRAf/EAB8AAAEFAQEBAQEBAAAAAAAAAAABAgMEBQYHCAkKC//EALUQAAIBAwMCBAMFBQQEAAABfQECAwAEEQUSITFBBhNRYQcicRQygZGhCCNCscEVUtHwJDNicoIJChYXGBkaJSYnKCkqNDU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6g4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY2drh4uPk5ebn6Onq8fLz9PX29/j5+v/EAB8BAAMBAQEBAQEBAQEAAAAAAAABAgMEBQYHCAkKC//EALURAAIBAgQEAwQHBQQEAAECdwABAgMRBAUhMQYSQVEHYXETIjKBCBRCkaGxwQkjM1LwFWJy0QoWJDThJfEXGBkaJicoKSo1Njc4OTpDREVGR0hJSlNUVVZXWFlaY2RlZmdoaWpzdHV2d3h5eoKDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uLj5OXm5+jp6vLz9PX29/j5+v/aAAwDAQACEQMRAD8A+f6KKKAP/9k=',
);

$dir = sys_get_temp_dir() . '/hdlv2-logo-test-' . getmypid();
@mkdir( $dir, 0700, true );
function put( $dir, $visitor_name, $bytes ) {
    // The file on disk carries the visitor's name, so a helper that read it would show it.
    $path = $dir . '/' . md5( $visitor_name ) . '-' . substr( preg_replace( '/[^A-Za-z0-9._ -]/', '', $visitor_name ), 0, 120 );
    file_put_contents( $path, $bytes );
    return $path;
}
$ours = '/^\d{10}-[a-f0-9]{16}\.(jpg|png|gif|webp)$/';

$has = method_exists( 'HDLV2_Widget_Config', 'logo_file_name' );
ok( 'the helper HDLV2_Widget_Config::logo_file_name exists', $has );
if ( ! $has ) {
    echo "\nPASS=$pass FAIL=$fail\n";
    exit( 1 );
}

// (a) each picture type → its own ending.
foreach ( $pictures as $ending => $b64 ) {
    $name = HDLV2_Widget_Config::logo_file_name( put( $dir, 'logo.' . $ending, base64_decode( $b64 ) ) );
    ok( "(a) a $ending picture is stored as .$ending: $name", is_string( $name ) && preg_match( $ours, $name ) && substr( $name, -strlen( ".$ending" ) ) === ".$ending" );
}

// (b) names that try to carry a program ending.
$tries = array( 'logo.php', 'logo.php.png', 'logo.phtml', 'logo.PHP', 'logo.php5', 'logo.phar', 'my logo with spaces.png', str_repeat( 'a', 300 ) . '.php' );
foreach ( $tries as $visitor ) {
    $name  = HDLV2_Widget_Config::logo_file_name( put( $dir, $visitor, base64_decode( $pictures['png'] ) ) );
    $label = strlen( $visitor ) > 40 ? '300 letters + .php' : $visitor;
    ok( "(b) '$label' with picture content is stored as .png and keeps nothing of its name", is_string( $name ) && preg_match( $ours, $name ) && '.png' === substr( $name, -4 ) && false === stripos( $name, 'php' ) && false === stripos( $name, 'logo' ) && false === strpos( $name, ' ' ) && strlen( $name ) < 40 );
}

// (c) a picture header followed by program text.
$polyglot = 'GIF89a' . "<?php echo 'word'; ?>";
$name = HDLV2_Widget_Config::logo_file_name( put( $dir, 'logo.php', $polyglot ) );
ok( "(c) GIF header + program text named logo.php is stored as .gif: $name", is_string( $name ) && preg_match( '/^\d{10}-[a-f0-9]{16}\.gif$/', $name ) );

// (d) refused.
$refused = array(
    'plain text named logo.png'   => "just words\n",
    'program text named logo.png' => "<?php echo 'word'; ?>\n",
    'an SVG named logo.png'       => '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    'an empty file named logo.png' => '',
);
foreach ( $refused as $label => $bytes ) {
    ok( "(d) $label is refused", false === HDLV2_Widget_Config::logo_file_name( put( $dir, 'logo.png', $bytes ) ) );
}

// (e) same second, different names.
$p  = put( $dir, 'logo.png', base64_decode( $pictures['png'] ) );
$n1 = HDLV2_Widget_Config::logo_file_name( $p );
$n2 = HDLV2_Widget_Config::logo_file_name( $p );
ok( '(e) two uploads in the same second get different names', is_string( $n1 ) && is_string( $n2 ) && $n1 !== $n2 );

// (f) the handler uses the helper and never reads the visitor's name.
$code = file_get_contents( $src );
preg_match( '/public function ajax_upload_logo\(\)\s*\{(.*?)\n    public function /s', $code, $m );
$body = isset( $m[1] ) ? $m[1] : '';
ok( '(f) ajax_upload_logo was found', '' !== $body );
ok( '(f) ajax_upload_logo takes $filename from self::logo_file_name() and refuses on false', (bool) preg_match( '/\$filename\s*=\s*self::logo_file_name\(\s*\$file\[\s*\'tmp_name\'\s*\]\s*\);\s*if\s*\(\s*false\s*===\s*\$filename\s*\)\s*\{\s*wp_send_json_error\(/', $body ) );
ok( '(f) the stored path is the logo folder plus that $filename, and $filename is set nowhere else', (bool) preg_match( '/\$dest\s*=\s*\$logo_dir\s*\.\s*\'\/\'\s*\.\s*\$filename\s*;/', $body ) && 1 === preg_match_all( '/\$filename\s*=[^=]/', $body ) );
ok( "(f) ajax_upload_logo never reads a 'name' key, in either quote style", ! preg_match( '/\[\s*[\'"]name[\'"]\s*\]/', $body ) );

array_map( 'unlink', glob( $dir . '/*' ) ?: array() );
@rmdir( $dir );

echo "\nPASS=$pass FAIL=$fail\n";
exit( $fail ? 1 : 0 );
