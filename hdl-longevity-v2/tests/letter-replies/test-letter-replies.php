<?php
/**
 * Plan 95 (v2 + Planner's addition 1): a client's Reply reaches the practitioner who looks after them, or the
 * letter never invites one. The REAL HDLV2_Email_Templates, HDLV2_Widget_Config (headers only) and
 * HDLV2_Final_Report are loaded on the health-analysis stubs; wp_mail and the Make hook are recorded, never sent.
 *
 *   (a) every client letter the plugin sends: one Reply-To, the practitioner's; the name quoted, an apostrophe
 *       intact; a line break or a second address cannot ride in; the sender lines unchanged
 *   (b) no practitioner: no Reply-To, and the Final Report letter prints no "reply to this email"
 *   (c) letters to practitioners and the team: headers and send lines as on d098609
 *   (d) the automation path's payload (Make module 17) carries reply_to_name / reply_to_email; its
 *       practitioner_* fields stay empty; no other payload gains the two fields
 *
 * Run: php tests/letter-replies/test-letter-replies.php   Exit: 0 all pass, 1 any fail
 */
require __DIR__ . '/../health-analysis/stubs.php';

define( 'HDLV2_MAKE_FINAL_REPORT', 'https://hook.example.test/final' );
$GLOBALS['mails'] = array();
$GLOBALS['fired'] = array();
function wp_mail( $to, $subject, $html, $headers = array() ) { $GLOBALS['mails'][] = array( 'to' => $to, 'subject' => $subject, 'html' => $html, 'headers' => (array) $headers ); return true; }
if ( ! function_exists( 'is_email' ) ) { function is_email( $x ) { return is_string( $x ) && false !== filter_var( $x, FILTER_VALIDATE_EMAIL ) ? $x : false; } }
if ( ! function_exists( 'esc_attr' ) ) { function esc_attr( $x ) { return htmlspecialchars( (string) $x, ENT_QUOTES, 'UTF-8' ); } }
if ( ! function_exists( 'esc_url' ) ) { function esc_url( $x ) { return (string) $x; } }
if ( ! function_exists( 'site_url' ) ) { function site_url( $p = '' ) { return 'https://example.test' . $p; } }
function wp_upload_dir() { return array(); } // no gauge file in a test: prerender_gauge_png() returns null, as on a disk error
if ( ! function_exists( 'wp_date' ) ) { function wp_date( $f, $t = null ) { return gmdate( $f, $t ?? 1795511645 ); } }
class HDLV2_Webhook_Monitor { public static function fire( $url, $args, $kind ) { $GLOBALS['fired'][] = array( 'kind' => $kind, 'payload' => json_decode( $args['body'], true ) ); return true; } }
class HDLV2_Staged_Form { public static function format_milestones( $m ) { return ''; } public static function build_gauge_url( ...$a ) { return 'gauge'; } }
class HDLV2_Practitioner { public static function get_logo_url() { return ''; } }
ha_load( array(
    'class-hdlv2-report-names.php', 'sprint-2/class-hdlv2-rate-calculator.php', 'sprint-2/class-hdlv2-ai-service.php',
    'sprint-2/class-hdlv2-email-templates.php', 'sprint-2c/class-hdlv2-health-analysis.php', 'sprint-2c/class-hdlv2-final-report.php',
    'sprint-1/class-hdlv2-widget-config.php',
) );

const CT = 'Content-Type: text/html; charset=UTF-8';
$w = ha_world();
$w->t['widget_config'] = array( array( 'id' => 1, 'practitioner_user_id' => 3, 'practitioner_name' => "Ada D'lark", 'logo_url' => '', 'logo_shape' => '' ) );

function reply_lines( $headers ) { return array_values( array_filter( $headers, function ( $h ) { return 0 === stripos( $h, 'Reply-To:' ); } ) ); }
function others( $headers ) { return array_values( array_filter( $headers, function ( $h ) { return 0 !== stripos( $h, 'Reply-To:' ); } ) ); }
function one_address( $line ) { return 1 === preg_match( '/^Reply-To: "(?:[^"\\\\\r\n]|\\\\.)*" <[^<>\s,;]+>$/', $line ); }
function last_mail() { return end( $GLOBALS['mails'] ); }
$has = method_exists( 'HDLV2_Email_Templates', 'reply_to' ) && method_exists( 'HDLV2_Email_Templates', 'client_headers' );
check( 'the helper HDLV2_Email_Templates::reply_to() and ::client_headers() exist', $has );

echo "\n(a) the helper and the plugin's own client letters\n";
if ( $has ) {
    check( 'reply_to(3) gives the widget name and the account address', array( 'name' => "Ada D'lark", 'email' => 'ada@example.test' ) === HDLV2_Email_Templates::reply_to( 3 ) );
    check( 'reply_to(4) without a widget row falls back to the display name', array( 'name' => 'Nora Quill', 'email' => 'nora@example.test' ) === HDLV2_Email_Templates::reply_to( 4 ) );
    check( 'reply_to(0), reply_to(null), an unknown id: null', null === HDLV2_Email_Templates::reply_to( 0 ) && null === HDLV2_Email_Templates::reply_to( null ) && null === HDLV2_Email_Templates::reply_to( 77 ) );
    $h = HDLV2_Email_Templates::client_headers( 3 );
    check( 'client_headers(3): Content-Type, then one Reply-To with the name quoted and the apostrophe intact', array( CT, 'Reply-To: "Ada D\'lark" <ada@example.test>' ) === $h );
    check( 'client_headers(0): exactly the base headers, no Reply-To', array( CT ) === HDLV2_Email_Templates::client_headers( 0 ) );

    $GLOBALS['users'][5] = array( "bad@example.test\r\nBcc: spy@evil.test", 'Bad Address', array( 'um_practitioner' ) );
    $GLOBALS['users'][6] = array( 'one@example.test, two@evil.test', 'Two Addresses', array( 'um_practitioner' ) );
    $GLOBALS['users'][7] = array( 'q@example.test', "Q \"Quote\" \\ Name\r\nBcc: spy@evil.test", array( 'um_practitioner' ) );
    check( 'an address with a line break: no reply address at all', null === HDLV2_Email_Templates::reply_to( 5 ) && array( CT ) === HDLV2_Email_Templates::client_headers( 5 ) );
    check( 'an address with a second address: no reply address at all', null === HDLV2_Email_Templates::reply_to( 6 ) && array( CT ) === HDLV2_Email_Templates::client_headers( 6 ) );
    $r7 = reply_lines( HDLV2_Email_Templates::client_headers( 7 ) );
    check( 'a name with a quote, a backslash and a line break: one header line, one address, nothing added', 1 === count( $r7 ) && one_address( $r7[0] ) && false === strpbrk( $r7[0], "\r\n" ) && 1 === substr_count( $r7[0], '<' ) );
    check( 'that name keeps its words, quote and backslash escaped', 'Reply-To: "Q \\"Quote\\" \\\\ Name Bcc: spy@evil.test" <q@example.test>' === ( $r7[0] ?? '' ) );
    // wp_mail splits a Reply-To line on every comma, inside quotes too (pluggable.php, WordPress 6.9.4), so a
    // comma in the name would make a second Reply-To out of "x@evil.test" and cut the name.
    $GLOBALS['users'][8] = array( 'c@example.test', 'Smith, Jones, x@evil.test, Co', array( 'um_practitioner' ) );
    $r8 = reply_lines( HDLV2_Email_Templates::client_headers( 8 ) );
    check( 'a name with commas: wp_mail reads one piece, one address, the practitioner\'s', 1 === count( explode( ',', $r8[0] ?? ',' ) ) && 'Reply-To: "Smith Jones x@evil.test Co" <c@example.test>' === ( $r8[0] ?? '' ) );

    $letters = array(
        'why_gate_released'       => array( 'client_name' => 'Ivy Moss', 'client_email' => 'ivy@example.test', 'practitioner_id' => 3, 'stage3_url' => 'https://example.test/a' ),
        'checkin_reminder'        => array( 'client_name' => 'Ivy Moss', 'client_email' => 'ivy@example.test', 'practitioner_id' => 3, 'checkin_url' => 'https://example.test/c' ),
        'flight_plan_ready'       => array( 'client_name' => 'Ivy Moss', 'client_email' => 'ivy@example.test', 'practitioner_id' => 3, 'week_number' => 2, 'plan_url' => 'https://example.test/p' ),
        'quarterly_review_client' => array( 'client_name' => 'Ivy Moss', 'client_email' => 'ivy@example.test', 'practitioner_id' => 3 ),
        'client_safety_alert'     => array( 'client_name' => 'Ivy Moss', 'client_email' => 'ivy@example.test', 'practitioner_id' => 3, 'crisis' => true, 'findings' => array() ),
    );
    foreach ( $letters as $fn => $data ) {
        $GLOBALS['mails'] = array();
        @HDLV2_Email_Templates::$fn( $data );
        $m = last_mail();
        check( "$fn: sent to the client with one Reply-To, the practitioner's, and the base headers beside it", $m && 'ivy@example.test' === $m['to'] && array( 'Reply-To: "Ada D\'lark" <ada@example.test>' ) === reply_lines( $m['headers'] ) && array( CT ) === others( $m['headers'] ) );
        $GLOBALS['mails'] = array();
        $data['practitioner_id'] = 0;
        @HDLV2_Email_Templates::$fn( $data );
        $m = last_mail();
        check( "$fn: no practitioner, no Reply-To (headers as on d098609)", $m && array( CT ) === $m['headers'] );
    }

    // The invitation letters keep their three lines byte for byte (they were the one place with a Reply-To).
    $inv = new ReflectionMethod( 'HDLV2_Widget_Config', 'invite_headers' );
    $inv->setAccessible( true );
    check( "invite_headers(\"Matthew D'haemer\", address): byte for byte as on d098609", array( CT, 'From: "HealthDataLab" <noreply@healthdatalab.net>', 'Reply-To: "Matthew D\'haemer" <m@example.test>' ) === $inv->invoke( null, "Matthew D'haemer", 'm@example.test' ) );
    $bad = $inv->invoke( null, "Evil\r\nBcc: spy@evil.test", "m@example.test\r\nBcc: spy@evil.test" );
    check( 'invite_headers with a line break in the address: no Reply-To line, the sender line unchanged', array( CT, 'From: "HealthDataLab" <noreply@healthdatalab.net>' ) === $bad );
}

// The client letters sent from other classes: each passes the practitioner it already knows to the helper.
$src = function ( $f ) { return file_get_contents( ha_root() . '/includes/' . $f ); };
$sites = array(
    array( 'sprint-2/class-hdlv2-staged-form.php', "/wp_mail\( \\\$client_email, 'Your Quick Health Insight — HealthDataLab', \\\$html, HDLV2_Email_Templates::client_headers\( \\\$progress->practitioner_user_id \?\? null \) \);/" ),
    array( 'sprint-2/class-hdlv2-staged-form.php', "/is Ready', \\\$html,\s*HDLV2_Email_Templates::client_headers\( \\\$progress->practitioner_user_id \?\? null \) \);/" ),
    array( 'sprint-1/class-hdlv2-widget-config.php', "/\\\$data\['visitor_email'\],\s*\\\$subject,\s*\\\$html,\s*HDLV2_Email_Templates::client_headers\( \\\$data\['practitioner_user_id'\] \?\? \( \\\$config->practitioner_user_id \?\? null \) \)\s*\);/" ),
    array( 'sprint-2c/class-hdlv2-timeline-links.php', "/\\\$headers = HDLV2_Email_Templates::client_headers\( \(int\) \\\$owner->practitioner_user_id \);/" ),
    array( 'sprint-4/class-hdlv2-client-status.php', "/wp_mail\( \\\$recipient, \\\$subject, \\\$html, HDLV2_Email_Templates::client_headers\( \\\$prac_id \) \);/" ),
    array( 'sprint-2c/class-hdlv2-final-report.php', "/\\\$html,\s*HDLV2_Email_Templates::client_headers\( \\\$practitioner_id \)\s*\);/" ),
);
foreach ( $sites as $s ) {
    check( 'client letter in ' . basename( $s[0] ) . ' passes its practitioner to client_headers()', 1 === preg_match( $s[1], $src( $s[0] ) ) );
}
// The Timeline letters read $owner->practitioner_user_id: the owner row must select it (the suite's stub returns whole rows).
check( 'timeline-links: the owner row read before the consent letters selects practitioner_user_id', 1 === preg_match( '/SELECT id, client_name, client_email, token, practitioner_user_id FROM \{\$wpdb->prefix\}hdlv2_form_progress WHERE id = %d AND deleted_at IS NULL/', $src( 'sprint-2c/class-hdlv2-timeline-links.php' ) ) );

echo "\n(b) no practitioner: the Final Report letter invites no reply\n";
$with    = HDLV2_Email_Templates::final_report_ready_client( array( 'client_name' => 'Ivy Moss', 'client_email' => 'ivy@example.test', 'practitioner_id' => 3, 'report_url' => 'https://example.test/r' ) );
$without = HDLV2_Email_Templates::final_report_ready_client( array( 'client_name' => 'Ivy Moss', 'client_email' => 'ivy@example.test', 'practitioner_id' => 0, 'report_url' => 'https://example.test/r' ) );
$sentence = 'Questions? Just reply to this email — your practitioner will see it.';
check( 'with a practitioner: the sentence, word for word', false !== strpos( $with, $sentence ) );
check( 'without a practitioner: no "reply to this email"', false === stripos( $without, 'reply to this email' ) );

echo "\n(c) letters to practitioners and the team: as on d098609\n";
$GLOBALS['mails'] = array();
@HDLV2_Email_Templates::quarterly_review_due( array( 'client_name' => 'Ivy Moss', 'practitioner_email' => 'ada@example.test', 'practitioner_id' => 3 ) );
@HDLV2_Email_Templates::client_needs_attention( array( 'client_name' => 'Ivy Moss', 'practitioner_email' => 'ada@example.test', 'practitioner_id' => 3 ) );
@HDLV2_Email_Templates::practitioner_redflag_alert( array( 'client_name' => 'Ivy Moss', 'practitioner_email' => 'ada@example.test', 'practitioner_id' => 3, 'dashboard_url' => 'https://example.test/d' ) );
check( 'three practitioner letters sent, each with exactly the base headers', 3 === count( $GLOBALS['mails'] ) && array( array( CT ), array( CT ), array( CT ) ) === array_column( $GLOBALS['mails'], 'headers' ) );
$unchanged = array(
    'sprint-2/class-hdlv2-staged-form.php'          => array( 'wp_mail( $prac_email, $subject, $body );', "wp_mail( \$prac_email, \$subject, \$html, array( 'Content-Type: text/html; charset=UTF-8' ) );" ),
    'sprint-1/class-hdlv2-widget-config.php'        => array( 'wp_mail( $config->notification_email, $subject, $body, $headers );' ),
    'sprint-1/class-hdlv2-stage1-drain.php'         => array( "wp_mail( self::recipients(), sprintf( 'Stage 1 volume: %d leads in the last hour', \$leads ), \$body );", "wp_mail( self::recipients(), sprintf( 'Stage 1, last month: %d leads', \$leads ), \$body );" ),
    'privacy/class-hdlv2-privacy-requests.php'      => array( "wp_mail( \$u->user_email, \"A client's data has been deleted\"", 'wp_mail( implode( \',\', self::alert_to() )' ),
    'security/class-hdl-paid-report-provisioner.php' => array( 'return wp_mail( $email, $subject, $body, $headers );' ),
);
foreach ( $unchanged as $f => $lines ) {
    foreach ( $lines as $l ) check( basename( $f ) . ': send line unchanged: ' . substr( $l, 0, 60 ), false !== strpos( $src( $f ), $l ) );
}
check( 'attention cron digest: no Reply-To added', false === stripos( $src( 'sprint-4/class-hdlv2-attention-cron.php' ), 'client_headers' ) );

echo "\n(d) the automation path's payload (Make module 17)\n";
$GLOBALS['fired'] = array();
@HDLV2_Final_Report::fire_for_automation_tier( 10, 'Marker summary.', 'Brief.', array(), array() );
$p = $GLOBALS['fired'][0]['payload'] ?? array();
check( 'fired once, kind final_report', 1 === count( $GLOBALS['fired'] ) && 'final_report' === ( $GLOBALS['fired'][0]['kind'] ?? '' ) );
check( 'reply_to_name and reply_to_email are the record\'s practitioner', "Ada D'lark" === ( $p['reply_to_name'] ?? null ) && 'ada@example.test' === ( $p['reply_to_email'] ?? null ) );
check( 'practitioner_name, practitioner_email, practitioner_initials stay empty (the PDF prints no block)', '' === ( $p['practitioner_name'] ?? 'x' ) && '' === ( $p['practitioner_email'] ?? 'x' ) && '' === ( $p['practitioner_initials'] ?? 'x' ) );
$w->t['form_progress'][0]['practitioner_user_id'] = 0;
$GLOBALS['fired'] = array();
@HDLV2_Final_Report::fire_for_automation_tier( 10, 'Marker summary.', 'Brief.', array(), array() );
$p0 = $GLOBALS['fired'][0]['payload'] ?? array();
check( 'a record with no practitioner: both reply fields present and empty', array_key_exists( 'reply_to_email', $p0 ) && '' === $p0['reply_to_email'] && '' === $p0['reply_to_name'] );
$w->t['form_progress'][0]['practitioner_user_id'] = 3;
$direct = HDLV2_Final_Report::build_pdf_payload( ha_progress( $w ), array( 'rate' => 1.12, 'bio_age' => 55.1, 'scores' => array() ), array( 'q1_age' => 52 ), array(), array(), array(), array(), array(), 'Typed notes.', 3 );
check( 'the practitioner\'s own Final Report payload gains no reply field', ! array_key_exists( 'reply_to_email', $direct ) && ! array_key_exists( 'reply_to_name', $direct ) );
$uses = array();
foreach ( new RecursiveIteratorIterator( new RecursiveDirectoryIterator( ha_root() . '/includes', FilesystemIterator::SKIP_DOTS ) ) as $f ) {
    if ( 'php' === $f->getExtension() && false !== strpos( file_get_contents( $f ), 'reply_to_email' ) ) $uses[] = basename( $f );
}
sort( $uses );
check( 'only the final report class names reply_to_email (no other payload gains it)', array( 'class-hdlv2-final-report.php' ) === $uses );

done();
