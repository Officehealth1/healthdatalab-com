<?php
/**
 * Plan 83 (hdlv2_ff_safety_acknowledge): the free check asks for an "I understand" tick and
 * collects no red flags. Drives the REAL HDLV2_Widget_Config::rest_capture_lead(),
 * rest_get_public_config(), complete_signup() (invite fast path) and HDLV2_Safety_Content.
 *
 *   A  switch off: today's behaviour (config, ticks kept, flag letters)
 *   B  switch on: the config the widget reads (words, version, the two urgency groups, no tick screen)
 *   C  S2 public way in: refused without the tick, nothing written; kept with it (time + version only)
 *   D  S3 public way in: ticks sent anyway are dropped; no flag, no letter, nothing outbound
 *   E  S2 + S3 invitation way in (fast path): the same
 *
 * Run:  php scenario-safety-acknowledge.php   (self-asserting, exit 0/1)
 */

require __DIR__ . '/../full-report/stubs.php';
if ( ! function_exists( 'sanitize_key' ) ) {
    function sanitize_key( $k ) { return preg_replace( '/[^a-z0-9_\-]/', '', strtolower( (string) $k ) ); }
}

$ROOT = __DIR__ . '/../../';
load_sources();
foreach ( array( 'includes/sprint-1/class-hdlv2-safety-screen.php', 'includes/sprint-1/class-hdlv2-safety-content.php', 'includes/class-hdlv2-flags-store.php' ) as $f ) {
    require_once $ROOT . $f;
}
$C = 'HDLV2_Safety_Content';

check( 'A0 HDLV2_Safety_Content has the acknowledgement (switch, payload, record)', method_exists( $C, 'acknowledge_enabled' ) && method_exists( $C, 'acknowledge_payload' ) && method_exists( $C, 'acknowledge_record' ) );
if ( ! method_exists( $C, 'acknowledge_payload' ) ) { done(); }

const TICKS = array( 'symptoms' => array( 'stroke_speech', 'new_lump' ), 'mh' => array( 'self_harm' ) );

function switches( $ack ) {
    $GLOBALS['options'] = array( 'hdlv2_ff_safety_screen' => 1 ); // LIVE today: the tick screen on
    if ( $ack ) $GLOBALS['options']['hdlv2_ff_safety_acknowledge'] = 1;
}
function the_tick() { return array( 'notice' => 'not_assessment', 'version' => HDLV2_Safety_Content::ACK_VERSION ); }
function public_cfg() {
    $r = widget_instance()->rest_get_public_config( new FakeRequest( array(), array(), 'GET', '', array( 'practitioner_id' => 206 ) ) );
    $d = $r instanceof WP_REST_Response ? $r->get_data() : $r;
    return is_array( $d['config'] ?? null ) ? $d['config'] : array();
}
function lead_s1( $wpdb ) {
    $ins = $wpdb->inserts_into( 'hdlv2_widget_leads' );
    return $ins ? json_decode( (string) ( end( $ins )['data']['stage1_data'] ?? '' ), true ) : null;
}
function fp_s1( $wpdb ) {
    $ins = $wpdb->inserts_into( 'hdlv2_form_progress' );
    return $ins ? json_decode( (string) ( end( $ins )['data']['stage1_data'] ?? '' ), true ) : null;
}
/** Any safety letter (client notice, crisis lines, practitioner alert) in the captured mail. */
function safety_mail() {
    foreach ( $GLOBALS['mails'] as $m ) {
        if ( preg_match( '/Needs attention|A note about your|Support is available/i', (string) ( $m[1] ?? '' ) ) ) return true;
    }
    return false;
}
function redflag_posts() {
    return array_filter( $GLOBALS['captured_posts'], function ( $cp ) { return false !== stripos( $cp['url'], 'redflag' ); } );
}
function has_flags_written( $wpdb ) {
    foreach ( $wpdb->updates as $u ) { if ( ! empty( $u['data']['has_flags'] ) || ! empty( $u['data']['flags'] ) ) return true; }
    foreach ( $wpdb->inserts as $i ) { if ( ! empty( $i['data']['has_flags'] ) ) return true; }
    return false;
}
function invite_setup() {
    $w = fresh_wpdb();
    $w->invite = invite_row( array( 'id' => 88, 'source' => null, 'client_email' => 'inv@example.test', 'client_name' => 'E2E Invite' ) );
    return $w;
}

echo "── A. switch off: today's behaviour ──\n";
fresh_wpdb(); switches( false );
$cfg = public_cfg();
check( 'A1 public config: tick screen on, no safety_acknowledge key', true === ( $cfg['safety_screen_enabled'] ?? null ) && ! array_key_exists( 'safety_acknowledge', $cfg ) );
check( 'A2 acknowledge_enabled() is false while the option is absent', false === $C::acknowledge_enabled() );
$wpdb = fresh_wpdb(); switches( false );
$p = lead_params( 'off@example.test' );
$p['safety'] = TICKS;
$r = post_lead( $p );
$s1 = lead_s1( $wpdb );
check( 'A3 lead with ticks and no acknowledgement: accepted, _safety kept (as today)', is_array( $r ) && ! empty( $r['success'] ) && ! empty( $s1['_safety'] ) && ! array_key_exists( '_safety_ack', (array) $s1 ) );
check( 'A4 the flag letters still go (as today)', safety_mail() );
$wpdb = invite_setup(); switches( false );
$p = lead_params( 'inv@example.test', TOKEN );
$p['safety'] = TICKS;
$r = post_lead( $p );
check( 'A5 invitation, switch off: fast path, and the ticks reach the client record (so the flag write runs, as today)', is_array( $r ) && ! empty( $r['form_token'] ) && ! empty( fp_s1( $wpdb )['_safety'] ) );

echo "── B. switch on: what the widget is given ──\n";
fresh_wpdb(); switches( true );
$cfg = public_cfg();
$ack = $cfg['safety_acknowledge'] ?? null;
check( 'B1 public config carries safety_acknowledge', is_array( $ack ) && isset( $ack['version'], $ack['words'], $ack['groups'] ) );
check( 'B2 public config: the tick screen is off (the acknowledgement replaces it)', false === ( $cfg['safety_screen_enabled'] ?? null ) );
$today = array(); $week = array();
foreach ( HDLV2_Safety_Screen::SYMPTOM_FLAGS as $k => $def ) {
    if ( 'TODAY' === $def['urgency'] ) $today[] = $k;
    if ( 'THIS_WEEK' === $def['urgency'] ) $week[] = $k;
}
check( 'B3 groups are today\'s two urgency groups, from the rules themselves (4 today, 10 this week)', $today === ( $ack['groups']['today'] ?? null ) && $week === ( $ack['groups']['week'] ?? null ) && 4 === count( $today ) && 10 === count( $week ) );
check( 'B4 the version marks unsigned draft words ("d")', is_string( $ack['version'] ?? null ) && 1 === preg_match( '/^\d{4}-\d{2}-\d{2}\.d\d{1,3}$/', $ack['version'] ) );
$W = (array) ( $ack['words'] ?? array() );
$want = array(
    'line'   => 'Important: this report is not a health assessment and does not replace one.',
    'label'  => 'I understand that this longevity report is not a replacement for a health assessment with a health professional. If I have any health concerns, I am dealing with them with a professional.',
    'more'   => 'Your answers give an estimate of how you are ageing. Nobody checks them for signs of illness, and we do not ask about symptoms. If something worries you, speak to your doctor. In an emergency, call your local emergency number.',
    'needed' => 'Please tick the box to continue.',
    'info_title'  => 'Before your result',
    'info_line'   => 'If you have any of these, please make sure you contact, or are already working with, a health professional.',
    'info_small'  => 'This is information only. We do not ask you to tick anything here and we do not record it.',
    'info_button' => 'Show my result',
);
$same = true;
foreach ( $want as $k => $v ) { $same = $same && ( $W[ $k ] ?? null ) === $v; }
check( 'B5 the draft words are the plan\'s, letter for letter', $same );
$email = file_get_contents( $ROOT . 'includes/sprint-2/class-hdlv2-email-templates.php' );
check( 'B6 the two group headings are the safety email\'s own urgency chips, letter for letter', "'Worth checking today'" === var_export( $W['info_today'] ?? '', true ) && "'Worth a GP visit this week'" === var_export( $W['info_week'] ?? '', true )
    && false !== strpos( $email, "\$chip = 'Worth checking today';" ) && false !== strpos( $email, "\$chip = 'Worth a GP visit this week';" ) );
$src = file_get_contents( $ROOT . 'includes/sprint-1/class-hdlv2-widget-config.php' );
check( 'B7 the invitation payload carries the same key and the same tick-screen rule (two of each)', 2 === substr_count( $src, "array( 'safety_acknowledge' => HDLV2_Safety_Content::acknowledge_payload() )" ) && 2 === substr_count( $src, "=> self::safety_screen_shown()," ) );
$GLOBALS['options'] = array( 'hdlv2_ff_safety_acknowledge' => 1 );
check( 'B8 the switch stands alone (the tick screen\'s own switch is not needed)', true === $C::acknowledge_enabled() );

echo "── C. S2, public way in ──\n";
$cases = array(
    'no acknowledgement'        => null,
    'a string'                  => 'yes',
    'a notice press (a/b/c)'    => array( 'notice' => 'a', 'version' => HDLV2_Safety_Content::VERSION, 'country' => 'GB' ),
    'no version'                => array( 'notice' => 'not_assessment' ),
    'a version that is not one' => array( 'notice' => 'not_assessment', 'version' => '<script>' ),
);
foreach ( $cases as $name => $raw ) {
    $wpdb = fresh_wpdb(); switches( true );
    $p = lead_params( 'c@example.test' );
    if ( null !== $raw ) $p['safety_ack'] = $raw;
    $r = post_lead( $p );
    check( "C1 $name → refused 400 acknowledge_required, nothing written, nothing sent", 400 === status_of( $r ) && 'acknowledge_required' === code_of( $r ) && nothing_recorded( $wpdb ) );
}
check( 'C2 the refusal\'s words are the form\'s own ("These answers could not be accepted.")', $r instanceof WP_Error && 'These answers could not be accepted.' === $r->message );
$wpdb = fresh_wpdb(); switches( true );
$p = lead_params( 'c@example.test' );
$p['safety_ack'] = the_tick();
$r = post_lead( $p );
$s1 = lead_s1( $wpdb );
check( 'C3 with the tick: accepted', is_array( $r ) && ! empty( $r['success'] ) );
check( 'C4 kept with the Stage 1 data: what was acknowledged, the version, the server\'s time, nothing else', array( 'notice', 'version', 'at' ) === array_keys( (array) ( $s1['_safety_ack'] ?? array() ) )
    && 'not_assessment' === $s1['_safety_ack']['notice'] && HDLV2_Safety_Content::ACK_VERSION === $s1['_safety_ack']['version'] && 1 === preg_match( '/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/', (string) $s1['_safety_ack']['at'] ) );
$p['safety_ack'] = array( 'notice' => 'not_assessment', 'version' => '2026-12-11.1' );
$wpdb = fresh_wpdb(); switches( true );
$r = post_lead( $p );
check( 'C5 a later (signed) version is kept as sent, so answers held before a change are not lost', is_array( $r ) && ! empty( $r['success'] ) && '2026-12-11.1' === ( lead_s1( $wpdb )['_safety_ack']['version'] ?? '' ) );
$wpdb = fresh_wpdb(); switches( true );
$p = lead_params( 'c2@example.test' );
$p['safety_ack'] = the_tick() + array( 'country' => 'GB', 'note' => 'extra' );
post_lead( $p );
check( 'C6 extra keys in the tick are not stored', array( 'notice', 'version', 'at' ) === array_keys( (array) ( lead_s1( $wpdb )['_safety_ack'] ?? array() ) ) );

echo "── D. S3, public way in: nothing about symptoms ──\n";
$wpdb = fresh_wpdb(); switches( true );
$GLOBALS['options']['hdlv2_ff_safety_notice_v2'] = 1;
$p = lead_params( 'd@example.test' );
$p['safety_ack'] = the_tick();
$p['safety'] = TICKS;
$r = post_lead( $p );
$s1 = lead_s1( $wpdb );
check( 'D1 ticks sent anyway: lead accepted, no _safety and no _safety_flags stored', is_array( $r ) && ! empty( $r['success'] ) && ! array_key_exists( '_safety', (array) $s1 ) && ! array_key_exists( '_safety_flags', (array) $s1 ) );
check( 'D2 no flag letter to the person or the practitioner, no red-flag hook, no flag written', ! safety_mail() && ! redflag_posts() && ! has_flags_written( $wpdb ) );
$GLOBALS['captured_posts'] = array();
drain_last_lead( $wpdb );
$make = null;
foreach ( $GLOBALS['captured_posts'] as $cp ) {
    if ( false !== strpos( $cp['url'], 'hook.example.test/stage1' ) ) $make = json_decode( $cp['args']['body'], true );
}
check( 'D3 the Stage 1 PDF payload leaves the acknowledgement and every safety key out', is_array( $make['stage1_data'] ?? null ) && ! array_intersect( array( '_safety_ack', '_safety', '_safety_flags' ), array_keys( $make['stage1_data'] ) ) );
check( 'D4 still no flag letter after the PDF step', ! safety_mail() );

echo "── E. S2 + S3, invitation way in (fast path) ──\n";
$wpdb = invite_setup(); switches( true );
$p = lead_params( 'inv@example.test', TOKEN );
$r = post_lead( $p );
check( 'E1 invitation without the tick → 400 acknowledge_required, no client record, the link still unused', 400 === status_of( $r ) && 'acknowledge_required' === code_of( $r ) && ! $wpdb->inserts_into( 'hdlv2_form_progress' ) && 'pending' === $wpdb->invite->status && ! $GLOBALS['captured_posts'] && ! $GLOBALS['mails'] );
$wpdb = invite_setup(); switches( true );
$p = lead_params( 'inv@example.test', TOKEN );
$p['safety_ack'] = the_tick();
$p['safety'] = TICKS;
$r = post_lead( $p );
$fs = fp_s1( $wpdb );
check( 'E2 with the tick: fast path (form_token)', is_array( $r ) && ! empty( $r['form_token'] ) );
check( 'E3 the client record keeps the acknowledgement, and no ticks, so no flag write can run', is_array( $fs ) && 'not_assessment' === ( $fs['_safety_ack']['notice'] ?? '' ) && ! array_key_exists( '_safety', $fs ) );
check( 'E4 no flag letter, no red-flag hook, no flag written', ! safety_mail() && ! redflag_posts() && ! has_flags_written( $wpdb ) );

done();
