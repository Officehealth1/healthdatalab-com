<?php
/**
 * Plan 83 (hdlv2_ff_safety_acknowledge) and plan 111 (hdlv2_ff_safety_one_list): the free check asks for an "I understand" tick and
 * collects no red flags. Drives the REAL HDLV2_Widget_Config::rest_capture_lead(),
 * rest_get_public_config(), complete_signup() (invite fast path) and HDLV2_Safety_Content.
 *
 *   A  switch off: today's behaviour (config, ticks kept, flag letters)
 *   B  switch on: the config the widget reads (words, version, the two urgency groups, no tick screen)
 *   C  S2 public way in: refused without the tick, nothing written; kept with it (time + version only)
 *   D  S3 public way in: ticks sent anyway are dropped; no flag, no letter, nothing outbound
 *   E  S2 + S3 invitation way in (fast path): the same
 *   F  addendum 1 row 1: the tick is checked before the busy gate (switch on); switch off keeps today's order
 *   G  addendum 1 row 2: a refusal never uses up a paid ticket or a Timeline link
 *   H  addendum 1 row 3: the record keeps the server's own wording version beside the one sent
 *   I  plan 111: one list, one block of numbers (UK, US, check your own), behind hdlv2_ff_safety_one_list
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
$want = array( // addendum 2 (words 2026-12-11.d2): one sentence in three parts, the middle one shown in red
    'label_start' => 'I understand this longevity report is',
    'label_key'   => 'not a replacement for a health assessment',
    'label_end'   => 'with a health professional.',
    'more'   => 'If you have any health concerns, make sure you are dealing with them with a health professional. Your answers give an estimate of how you are ageing. Nobody checks them for signs of illness, and we do not ask about symptoms. In an emergency, call your local emergency number.',
    'needed' => 'Please tick the box to continue.',
    'info_title'  => 'Before your result',
    'info_line'   => 'If you have any of these, please make sure you contact, or are already working with, a health professional.',
    'info_small'  => 'This is information only. We do not ask you to tick anything here and we do not record it.',
    'info_button' => 'Show my result',
);
$same = true;
foreach ( $want as $k => $v ) { $same = $same && ( $W[ $k ] ?? null ) === $v; }
check( 'B5 the draft words are the plan\'s, letter for letter', $same );
$plain = true;
foreach ( $W as $v ) { $plain = $plain && is_string( $v ) && false === strpbrk( $v, '<>&' ); }
check( 'B5b addendum 2: version d3 (plan 111); the words carry no separate line, the sentence travels as three plain parts (no HTML)', '2026-12-14.d3' === ( $ack['version'] ?? '' )
    && array( 'label_start', 'label_key', 'label_end', 'required', 'more_button', 'more', 'needed', 'info_title', 'info_line', 'info_today', 'info_week', 'info_small', 'info_button' ) === array_keys( $W ) && $plain );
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
check( 'C4 kept with the Stage 1 data: what was acknowledged, the version sent, the server\'s version, the server\'s time, nothing else', array( 'notice', 'version', 'server_version', 'at' ) === array_keys( (array) ( $s1['_safety_ack'] ?? array() ) )
    && 'not_assessment' === $s1['_safety_ack']['notice'] && HDLV2_Safety_Content::ACK_VERSION === $s1['_safety_ack']['version'] && HDLV2_Safety_Content::ACK_VERSION === $s1['_safety_ack']['server_version'] && 1 === preg_match( '/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/', (string) $s1['_safety_ack']['at'] ) );
$p['safety_ack'] = array( 'notice' => 'not_assessment', 'version' => '2026-12-11.1' );
$wpdb = fresh_wpdb(); switches( true );
$r = post_lead( $p );
check( 'C5 a later (signed) version is kept as sent, so answers held before a change are not lost', is_array( $r ) && ! empty( $r['success'] ) && '2026-12-11.1' === ( lead_s1( $wpdb )['_safety_ack']['version'] ?? '' ) );
$wpdb = fresh_wpdb(); switches( true );
$p = lead_params( 'c2@example.test' );
$p['safety_ack'] = the_tick() + array( 'country' => 'GB', 'note' => 'extra' );
post_lead( $p );
check( 'C6 extra keys in the tick are not stored', array( 'notice', 'version', 'server_version', 'at' ) === array_keys( (array) ( lead_s1( $wpdb )['_safety_ack'] ?? array() ) ) );
$wpdb = fresh_wpdb(); switches( true );
$p = lead_params( 'c3@example.test' );
$p['safety_ack'] = array( 'notice' => 'not_assessment', 'version' => '2026-12-11.d1' );
$r = post_lead( $p );
$s1 = lead_s1( $wpdb );
check( 'C7 addendum 2: an answer ticked under the d1 words (held from before) is still taken, kept as sent beside the server\'s d3', is_array( $r ) && ! empty( $r['success'] )
    && '2026-12-11.d1' === ( $s1['_safety_ack']['version'] ?? '' ) && '2026-12-14.d3' === ( $s1['_safety_ack']['server_version'] ?? '' ) );
$wpdb = fresh_wpdb(); switches( true );
$p = lead_params( 'c4@example.test' );
$p['safety_ack'] = array( 'notice' => 'not_assessment', 'version' => '2026-12-11.d2' );
$r = post_lead( $p );
check( 'C8 plan 111: an answer ticked under the d2 words (today\'s live form) is still taken, kept as sent', is_array( $r ) && ! empty( $r['success'] ) && '2026-12-11.d2' === ( lead_s1( $wpdb )['_safety_ack']['version'] ?? '' ) );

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

echo "── F. addendum 1 row 1: the tick before the busy gate ──\n";
function busy( $on ) { HDLV2_Stage1_Drain::$load_source = function () use ( $on ) { return array( $on ? 99 : 0, 0, 0 ); }; }
function busy_counted() { return (int) get_transient( 'hdlv2_stage1_busy_' . gmdate( 'YmdH' ) ) > 0; }
$wpdb = fresh_wpdb(); switches( true ); busy( true );
$r = post_lead( lead_params( 'f@example.test' ) );
check( 'F1 switch on, busy, no tick → 400 acknowledge_required, not 503 (so the widget never holds it); nothing written, not counted as busy', 400 === status_of( $r ) && 'acknowledge_required' === code_of( $r ) && nothing_recorded( $wpdb ) && ! busy_counted() );
$wpdb = fresh_wpdb(); switches( true ); busy( true );
$p = lead_params( 'f@example.test' );
$p['safety_ack'] = the_tick();
$r = post_lead( $p );
check( 'F2 switch on, busy, with the tick → 503 server_busy as today, nothing written', 503 === status_of( $r ) && 'server_busy' === ( $r instanceof WP_REST_Response ? ( $r->get_data()['code'] ?? '' ) : '' ) && nothing_recorded( $wpdb ) && busy_counted() );
$wpdb = fresh_wpdb(); switches( false ); busy( true );
$r = post_lead( lead_params( 'f@example.test' ) );
check( 'F3 switch off, busy, no tick → 503 as today (the order of the checks is unchanged)', 503 === status_of( $r ) && nothing_recorded( $wpdb ) );
$wpdb = fresh_wpdb(); switches( true ); busy( true );
$p = lead_params( 'f@example.test' );
$p['website'] = 'bot';
$r = post_lead( $p );
check( 'F4 switch on: the honeypot still answers first (a bot is quietly accepted, nothing written)', is_array( $r ) && ! empty( $r['success'] ) && nothing_recorded( $wpdb ) );
busy( false );

echo "── G. addendum 1 row 2: a refusal never uses up a ticket ──\n";
if ( ! function_exists( 'wp_salt' ) ) { function wp_salt( $s = '' ) { return 'test-salt-' . $s; } }
$_SERVER['REMOTE_ADDR'] = '203.0.113.9';
$tickets = array(
    'a paid Stage 1 ticket' => array( 'paid', array( 'source' => 'paid_stage1' ), 'buyer@example.test' ),
    'a Timeline link'       => array( 'open', array( 'source' => 'timeline_link', 'client_email' => '', 'client_name' => 'Spouse' ), 'sam@example.test' ),
);
foreach ( $tickets as $name => $t ) {
    $wpdb = fresh_wpdb( $t[0] ); switches( true );
    $wpdb->invite = invite_row( $t[1] );
    $r = post_lead( lead_params( $t[2], TOKEN ) );
    check( "G1 $name without the tick → 400 acknowledge_required, the ticket still unused, nothing written", 400 === status_of( $r ) && 'acknowledge_required' === code_of( $r ) && 'pending' === $wpdb->invite->status && nothing_recorded( $wpdb ) );
    $p = lead_params( $t[2], TOKEN );
    $p['safety_ack'] = the_tick();
    $r = post_lead( $p );
    check( "G2 $name: the same ticket is then taken with the tick (claimed once, one lead)", is_array( $r ) && ! empty( $r['success'] ) && 'completed' === $wpdb->invite->status && 1 === count( $wpdb->inserts_into( 'hdlv2_widget_leads' ) ) );
}

echo "── H. addendum 1 row 3: the server's own wording version ──\n";
$GLOBALS['options'] = array( 'hdlv2_ff_safety_acknowledge' => 1 );
$rec = $C::acknowledge_record( array( 'notice' => 'not_assessment', 'version' => '2031-01-01.7' ) );
check( 'H1 the record carries the version sent and the server\'s own version', is_array( $rec ) && '2031-01-01.7' === $rec['version'] && $C::ACK_VERSION === ( $rec['server_version'] ?? null ) );
$rec = $C::acknowledge_record( array( 'notice' => 'not_assessment', 'version' => '2026-12-11.d1', 'server_version' => '2099-01-01.1' ) );
check( 'H2 a hand-made server_version in the post does not change the server\'s one', is_array( $rec ) && $C::ACK_VERSION === $rec['server_version'] );
check( 'H3 a refused tick still gives no record (row 3 adds no way in)', null === $C::acknowledge_record( array( 'notice' => 'not_assessment', 'version' => '<b>' ) ) );


echo "── I. plan 111: the one list and the country block (hdlv2_ff_safety_one_list) ──\n";
$today_words = array( 'label_start', 'label_key', 'label_end', 'required', 'more_button', 'more', 'needed', 'info_title', 'info_line', 'info_today', 'info_week', 'info_small', 'info_button' );
fresh_wpdb(); switches( true );
$off = $C::acknowledge_payload();
check( 'P1 switch absent: the payload is today\'s, key for key, plus nothing (version, words, groups; the 13 word keys)', array( 'version', 'words', 'groups' ) === array_keys( $off ) && $today_words === array_keys( $off['words'] ) && array( 'today', 'week' ) === array_keys( $off['groups'] ) );
check( 'P1b switch absent: the public config carries no block', ! array_key_exists( 'contacts', (array) ( public_cfg()['safety_acknowledge'] ?? array() ) ) );
$GLOBALS['options']['hdlv2_ff_safety_one_list'] = 1;
$on = $C::acknowledge_payload();
$B  = $on['contacts'] ?? null;
check( 'P2 switch on: the payload gains the block, and every key today\'s live form reads is still there, unchanged', is_array( $B )
    && array( 'version', 'words', 'groups', 'contacts' ) === array_keys( $on ) && $off['words'] === $on['words'] && $off['groups'] === $on['groups'] && $off['version'] === $on['version'] );
check( 'P2b the public config (both ways in read the same payload) carries the block', is_array( public_cfg()['safety_acknowledge']['contacts'] ?? null ) );
check( 'P2c the two sentences, word for word', 'Emergency and health numbers are different in every country. Please look up the ones for your country.' === ( $B['intro'] ?? '' )
    && 'Anywhere else, please check the numbers for your own country.' === ( $B['other'] ?? '' ) );
$gb = $C::resolve( 'GB' ); $us = $C::resolve( 'US' );
$want_block = array(
    array( 'title' => 'In the UK', 'lines' => array(
        array( 'label' => 'Emergency', 'value' => $gb['emergency'] ),
        array( 'label' => 'Urgent advice', 'value' => $gb['doctor'] ),
        array( 'label' => 'To talk to someone', 'value' => $gb['crisis'] ),
        array( 'label' => 'By text', 'value' => $gb['text'] ?? null ),
    ) ),
    array( 'title' => 'In the US', 'lines' => array(
        array( 'label' => 'Emergency', 'value' => $us['emergency'] ),
        array( 'label' => 'To talk to someone', 'value' => $us['crisis'] ),
    ) ),
);
check( 'P2d the UK and the US, in that order, each value resolve()\'s own, letter for letter; the US has no "Urgent advice" (its row carries no doctor)', $want_block === ( $B['countries'] ?? null ) );
check( 'P2e the values are the words\' draft: 999, NHS 111 or your GP, Samaritans 116 123, Shout 85258, 911, 988', '999' === $gb['emergency'] && 'NHS 111 or your GP' === $gb['doctor']
    && 'Samaritans, call 116 123, free, any time' === $gb['crisis'] && 'Shout, text 85258' === ( $gb['text'] ?? '' ) && '911' === $us['emergency'] && 'call or text 988, free, any time' === $us['crisis'] );
$plain = is_array( $B );
$Bw    = $plain ? $B : array();
array_walk_recursive( $Bw, function ( $v ) use ( &$plain ) { $plain = $plain && is_string( $v ) && '' !== $v && false === strpbrk( $v, '<>&' ); } );
check( 'P2f every string in the block is plain text and not empty (the form escapes it)', $plain );
$GLOBALS['options']['hdlv2_ff_safety_one_list'] = 0;
check( 'P2g a switch set to 0 counts as off', ! array_key_exists( 'contacts', $C::acknowledge_payload() ) );
$rows_ok = true;
foreach ( array( 'GB', 'US' ) as $cc ) {
    $row = $C::COUNTRIES[ $cc ];
    $rows_ok = $rows_ok && ! empty( $row['sources'] ) && is_array( $row['sources'] ) && 1 === preg_match( '/^\d{4}-\d{2}-\d{2}$/', (string) ( $row['checked'] ?? '' ) )
        && array_filter( $row['sources'], function ( $u ) { return 0 === strpos( $u, 'https://' ); } ) === $row['sources'];
}
check( 'P3 each row the block uses (GB, US) has its official pages and a checked date', $rows_ok );
check( 'P3b the rows were re-opened for this block (checked 2026-12-14)', '2026-12-14' === $C::COUNTRIES['GB']['checked'] && '2026-12-14' === $C::COUNTRIES['US']['checked'] );
check( 'P3c the new UK text field has its source (giveusashout.org) beside the row\'s date', isset( $C::COUNTRIES['GB']['text'] ) && (bool) preg_grep( '#^https://giveusashout\.org/#', $C::COUNTRIES['GB']['sources'] ) );
check( 'P3d every number the block shows has an official page in its row (nhs.uk 999 and 111, Samaritans, Shout; 911, 988)', (bool) preg_grep( '#nhs\.uk/.*999#', $C::COUNTRIES['GB']['sources'] ) && (bool) preg_grep( '#nhs\.uk/.*111#', $C::COUNTRIES['GB']['sources'] )
    && (bool) preg_grep( '#samaritans\.org#', $C::COUNTRIES['GB']['sources'] ) && (bool) preg_grep( '#(fcc\.gov|911\.gov)#', $C::COUNTRIES['US']['sources'] ) && (bool) preg_grep( '#988lifeline\.org#', $C::COUNTRIES['US']['sources'] ) );
$GLOBALS['options'] = array( 'hdlv2_ff_safety_one_list' => 1 );
check( 'P4 the block needs the acknowledgement too: with only the one-list switch, the public config carries no safety_acknowledge', ! array_key_exists( 'safety_acknowledge', public_cfg() ) );

done();
