<?php
/**
 * Plan 26 (map box "Follow-up consultation") — one e-mail, once, to a client whose final report is
 * six weeks old, inviting them to book a follow-up consultation through their own practitioner's
 * Booking Link. Switch hdlv2_ff_followup_consultation (absent = off) and the environment gate
 * (HDLV2_Env::gate), never client_campaign_gate().
 *
 * Drives the REAL HDLV2_Followup_Consultation, HDLV2_Env, HDLV2_Email_Templates and the activator's
 * schedule helper. The database is SQLite in memory: the job's own SELECT runs against real rows,
 * so the 42-to-70-day window, the report type and status, the deleted client, the later addendum
 * and the once-only mark are tested as SQL, not as canned answers. Fixture addresses are
 * example.com only.
 *
 * Run:  php tests/followup-consultation/test-followup-consultation.php   (self-asserting, exit 0/1)
 */

error_reporting( E_ALL & ~E_DEPRECATED & ~E_WARNING & ~E_NOTICE );

define( 'ABSPATH', __DIR__ . '/' );
define( 'DAY_IN_SECONDS', 86400 );
define( 'HOUR_IN_SECONDS', 3600 );
define( 'MINUTE_IN_SECONDS', 60 );

// ── Environment: live identity by default; a case switches to the test site ──
$GLOBALS['env_type'] = 'production';
$GLOBALS['home']     = 'https://healthdatalab.net';
function wp_get_environment_type() { return $GLOBALS['env_type']; }
function home_url( $p = '' ) { return $GLOBALS['home'] . $p; }
function site_url( $p = '' ) { return $GLOBALS['home'] . $p; }
function admin_url( $p = '' ) { return $GLOBALS['home'] . '/wp-admin/' . $p; }
function apply_filters( $tag, $value ) { return $value; }

// ── WP stubs ──
$GLOBALS['options']   = array();
$GLOBALS['mail']      = array();
$GLOBALS['mail_ok']   = true;
$GLOBALS['scheduled'] = array();
function get_option( $k, $d = false ) { return array_key_exists( $k, $GLOBALS['options'] ) ? $GLOBALS['options'][ $k ] : $d; }
function update_option( $k, $v, $a = null ) { $GLOBALS['options'][ $k ] = $v; return true; }
function wp_mail( $to, $subject, $body, $headers = array() ) {
    $GLOBALS['mail'][] = array( 'to' => $to, 'subject' => $subject, 'body' => $body );
    return $GLOBALS['mail_ok'];
}
function get_userdata( $id ) { return (object) array( 'ID' => $id, 'user_email' => 'prac' . $id . '@example.com', 'display_name' => 'Prac ' . $id, 'first_name' => '' ); }
function current_time( $fmt, $gmt = 0 ) { return gmdate( 'mysql' === $fmt ? 'Y-m-d H:i:s' : $fmt ); }
function esc_html( $x ) { return htmlspecialchars( (string) $x, ENT_QUOTES ); }
function esc_attr( $x ) { return htmlspecialchars( (string) $x, ENT_QUOTES ); }
function esc_url( $x ) { return str_replace( array( '&', '"', "'" ), array( '&amp;', '&quot;', '&#039;' ), (string) $x ); }
function add_action( $tag = '', $cb = null, $p = 10 ) { $GLOBALS['hooks'][ $tag ][] = $cb; }
function add_filter() {}
function wp_next_scheduled( $hook ) { return $GLOBALS['scheduled'][ $hook ]['at'] ?? false; }
function wp_schedule_event( $at, $recurrence, $hook ) { $GLOBALS['scheduled'][ $hook ] = array( 'at' => $at, 'recurrence' => $recurrence ); return true; }
function wp_clear_scheduled_hook( $hook ) { unset( $GLOBALS['scheduled'][ $hook ] ); return 1; }

// User meta lives in the SQLite usermeta table, so the job's SELECT sees the marks it writes.
function get_user_meta( $uid, $key, $single = false ) {
    return (string) $GLOBALS['wpdb']->get_var( $GLOBALS['wpdb']->prepare( "SELECT meta_value FROM wp_usermeta WHERE user_id = %d AND meta_key = %s", $uid, $key ) );
}
function update_user_meta( $uid, $key, $v ) {
    $GLOBALS['wpdb']->query( $GLOBALS['wpdb']->prepare( "DELETE FROM wp_usermeta WHERE user_id = %d AND meta_key = %s", $uid, $key ) );
    $GLOBALS['wpdb']->query( $GLOBALS['wpdb']->prepare( "INSERT INTO wp_usermeta (user_id, meta_key, meta_value) VALUES (%d, %s, %s)", $uid, $key, $v ) );
    return true;
}

/** wpdb on SQLite. MySQL's NOW() / UTC_TIMESTAMP() and "- INTERVAL n DAY" are translated; nothing else is. */
class SqliteWpdb {
    public $prefix = 'wp_';
    public $users = 'wp_users';
    public $usermeta = 'wp_usermeta';
    public $last_error = '';
    public $selects = array();
    public $pdo;
    public function __construct() {
        $this->pdo = new PDO( 'sqlite::memory:' );
        $this->pdo->setAttribute( PDO::ATTR_ERRMODE, PDO::ERRMODE_SILENT );
        foreach ( array(
            'wp_users'                          => 'ID INTEGER PRIMARY KEY, user_email TEXT',
            'wp_usermeta'                       => 'umeta_id INTEGER PRIMARY KEY, user_id INT, meta_key TEXT, meta_value TEXT',
            'wp_hdlv2_form_progress'            => 'id INTEGER PRIMARY KEY, client_user_id INT, practitioner_user_id INT, client_name TEXT, client_email TEXT, token TEXT, stage3_completed_at TEXT, deleted_at TEXT',
            'wp_hdlv2_reports'                  => 'id INTEGER PRIMARY KEY, client_user_id INT, practitioner_user_id INT, form_progress_id INT, report_type TEXT, status TEXT, created_at TEXT, updated_at TEXT',
            'wp_hdlv2_widget_config'            => 'id INTEGER PRIMARY KEY, practitioner_user_id INT, practitioner_name TEXT, logo_url TEXT, logo_shape TEXT, cta_text TEXT, cta_link TEXT',
            'wp_hdlv2_consultation_addenda'     => 'id INTEGER PRIMARY KEY, consultation_id INT, practitioner_user_id INT, client_user_id INT, form_progress_id INT, note_text TEXT, occurred_at TEXT, submitter TEXT, created_at TEXT',
        ) as $t => $cols ) {
            $this->pdo->exec( "CREATE TABLE $t ($cols)" );
        }
    }
    public function prepare( $sql, ...$args ) {
        if ( 1 === count( $args ) && is_array( $args[0] ) ) $args = $args[0];
        $i = 0;
        return preg_replace_callback( '/%[dsf]/', function ( $m ) use ( &$i, $args ) {
            $a = $args[ $i++ ] ?? null;
            if ( '%d' === $m[0] ) return (string) (int) $a;
            if ( '%f' === $m[0] ) return (string) (float) $a;
            return $this->pdo->quote( (string) $a );
        }, $sql );
    }
    private function translate( $sql ) {
        $sql = preg_replace( '/(NOW\(\)|UTC_TIMESTAMP\(\))\s*-\s*INTERVAL\s+(\d+)\s+DAY/i', "datetime('now', '-$2 days')", $sql );
        return str_ireplace( array( 'UTC_TIMESTAMP()', 'NOW()' ), "datetime('now')", $sql );
    }
    public function query( $sql ) {
        $n = $this->pdo->exec( $this->translate( $sql ) );
        if ( false === $n ) { $this->last_error = implode( ' ', $this->pdo->errorInfo() ); return false; }
        return $n;
    }
    private function select( $sql ) {
        $this->selects[] = $sql;
        $st = $this->pdo->query( $this->translate( $sql ) );
        if ( ! $st ) { $this->last_error = implode( ' ', $this->pdo->errorInfo() ); return array(); }
        return $st->fetchAll( PDO::FETCH_OBJ );
    }
    public function get_results( $sql ) { return $this->select( $sql ); }
    public function get_row( $sql ) { $r = $this->select( $sql ); return $r ? $r[0] : null; }
    public function get_col( $sql ) { return array_map( function ( $o ) { return array_values( (array) $o )[0]; }, $this->select( $sql ) ); }
    public function get_var( $sql ) { $c = $this->get_col( $sql ); return $c ? $c[0] : null; }
    public function insert( $table, $data ) {
        $cols = array_keys( $data );
        $st   = $this->pdo->prepare( "INSERT INTO $table (" . implode( ',', $cols ) . ') VALUES (' . implode( ',', array_fill( 0, count( $cols ), '?' ) ) . ')' );
        $st->execute( array_values( $data ) );
        return (int) $this->pdo->lastInsertId();
    }
}

function ago( $days ) { return gmdate( 'Y-m-d H:i:s', time() - (int) round( $days * DAY_IN_SECONDS ) ); }

const BOOKING = 'https://book.example.com/prac-122?ref=email&src=hdl';

/** Practitioners: 122 has a Booking Link; 123 has none; 124 has one that is not http(s); 125 has no settings row. */
function practitioners() {
    $db = $GLOBALS['wpdb'];
    foreach ( array( 122 => BOOKING, 123 => '', 124 => 'javascript:alert(1)' ) as $pid => $link ) {
        $db->insert( 'wp_hdlv2_widget_config', array(
            'practitioner_user_id' => $pid,
            'practitioner_name'    => 'Dr Example ' . $pid,
            'logo_url'             => '',
            'logo_shape'           => 'square',
            'cta_text'             => 'Book a session',
            'cta_link'             => $link,
        ) );
    }
}

/**
 * One client: an account, a finished form and a report on practitioner 122 (unless 'prac').
 * Overrides: report_age, type, status, deleted, no_user, prac, addendum_age, addendum_by.
 */
function client( $uid, $o = array() ) {
    $db    = $GLOBALS['wpdb'];
    $email = 'client' . $uid . '@example.com';
    $prac  = $o['prac'] ?? 122;
    if ( empty( $o['no_user'] ) ) {
        $db->insert( 'wp_users', array( 'ID' => $uid, 'user_email' => $email ) );
    }
    $fp = $db->insert( 'wp_hdlv2_form_progress', array(
        'client_user_id'       => $uid,
        'practitioner_user_id' => $prac,
        'client_name'          => 'Client' . $uid . ' Test',
        'client_email'         => $email,
        'token'                => str_pad( dechex( $uid ), 64, 'a', STR_PAD_LEFT ),
        'stage3_completed_at'  => ago( ( $o['report_age'] ?? 43 ) + 7 ),
        'deleted_at'           => ! empty( $o['deleted'] ) ? ago( 1 ) : null,
    ) );
    $db->insert( 'wp_hdlv2_reports', array(
        'client_user_id'       => $uid,
        'practitioner_user_id' => $prac,
        'form_progress_id'     => $fp,
        'report_type'          => $o['type'] ?? 'final',
        'status'               => $o['status'] ?? 'ready',
        'created_at'           => ago( $o['report_age'] ?? 43 ),
        'updated_at'           => ago( 1 ), // a regenerate moves updated_at; the job must not read it
    ) );
    if ( isset( $o['addendum_age'] ) ) {
        $db->insert( 'wp_hdlv2_consultation_addenda', array(
            'consultation_id'      => 1,
            'practitioner_user_id' => $prac,
            'client_user_id'       => $uid,
            'form_progress_id'     => $fp,
            'note_text'            => 'Follow-up note',
            'occurred_at'          => ago( $o['addendum_age'] ),
            'submitter'            => $o['addendum_by'] ?? 'practitioner',
            'created_at'           => ago( $o['addendum_age'] ),
        ) );
    }
    return $email;
}
function fresh() {
    $GLOBALS['wpdb']      = new SqliteWpdb();
    $GLOBALS['mail']      = array();
    $GLOBALS['mail_ok']   = true;
    $GLOBALS['options']   = array( 'hdlv2_ff_followup_consultation' => 1 );
    $GLOBALS['env_type']  = 'production';
    $GLOBALS['home']      = 'https://healthdatalab.net';
    file_put_contents( $GLOBALS['log'], '' );
    practitioners();
}
function mails_to( $addr ) { return array_values( array_filter( $GLOBALS['mail'], function ( $m ) use ( $addr ) { return $m['to'] === $addr; } ) ); }
function mark( $uid ) { return get_user_meta( $uid, 'hdlv2_followup_consultation_sent', true ); }
function logged() { return (string) file_get_contents( $GLOBALS['log'] ); }
/** The part of the e-mail this template writes: the card body between the shared header and the shared footer. */
function own_part( $body ) {
    $start = strpos( $body, "<tr><td style='padding:32px;'>" );
    $end   = strrpos( $body, '<tr><td style="background:' );
    return ( false === $start || false === $end ) ? $body : substr( $body, $start, $end - $start );
}

$PASS = 0; $FAIL = 0;
function check( $label, $ok ) {
    global $PASS, $FAIL;
    echo ( $ok ? 'PASS' : 'FAIL' ) . "  $label\n";
    $ok ? $PASS++ : $FAIL++;
}
function done() {
    global $PASS, $FAIL;
    echo "\n$PASS passed, $FAIL failed\n";
    exit( $FAIL > 0 ? 1 : 0 );
}

// ── Load the real sources ──
$ROOT = dirname( __DIR__, 2 ) . '/includes/';
require_once $ROOT . 'class-hdlv2-report-names.php';
require_once $ROOT . 'class-hdlv2-env.php';
require_once $ROOT . 'sprint-2/class-hdlv2-email-templates.php';
require_once $ROOT . 'class-hdlv2-activator.php';
require_once $ROOT . 'class-hdlv2-deactivator.php';
$CLASS_FILE = $ROOT . 'sprint-4/class-hdlv2-followup-consultation.php';
check( 'C0 the job class file exists', file_exists( $CLASS_FILE ) );
if ( ! file_exists( $CLASS_FILE ) ) { done(); }
require_once $CLASS_FILE;
check( 'C0 template HDLV2_Email_Templates::followup_consultation exists', method_exists( 'HDLV2_Email_Templates', 'followup_consultation' ) );

$GLOBALS['log'] = tempnam( sys_get_temp_dir(), 'hdlv2-fuc-log' );
ini_set( 'error_log', $GLOBALS['log'] );
$job = HDLV2_Followup_Consultation::get_instance();

// ════ Cases 1, 3, 4, 5, 8, 9, 11: one run, live, switch on ════
fresh();
$a  = client( 901 );                                            // 1: final report 43 days old
$b  = client( 902, array( 'report_age' => 41 ) );               // 3
$c  = client( 903, array( 'report_age' => 71 ) );               // 4
$d  = client( 904, array( 'type' => 'draft' ) );                // 5: a draft only
$d2 = client( 914, array( 'status' => 'generating' ) );         // 5: a final not yet written
$e  = client( 905, array( 'deleted' => true ) );                // 8: deleted client
$f  = client( 906, array( 'no_user' => true ) );                // 8: erased client (account gone)
$g  = client( 907, array( 'prac' => 123 ) );                    // 9: no Booking Link
$h  = client( 908, array( 'prac' => 124 ) );                    // 9: a link that is not http(s)
$i  = client( 909, array( 'prac' => 125 ) );                    // 9: practitioner has no settings row
$k  = client( 910, array( 'addendum_age' => 10 ) );             // 11: an addendum after the final report
$l  = client( 911, array( 'addendum_age' => 50 ) );             // 11: an addendum before it does not count
$m  = client( 912, array( 'addendum_age' => 10, 'addendum_by' => 'client_automation' ) ); // 11: the client's own automation note is not a consultation
$job->run();

$to_a = mails_to( $a );
check( 'C1 final report 43 days old: exactly one e-mail to the client', 1 === count( $to_a ) );
check( 'C1 its button opens the practitioner\'s Booking Link', $to_a && false !== strpos( $to_a[0]['body'], "href='" . esc_url( BOOKING ) . "'" ) );
check( 'C1 subject is the draft words', $to_a && 'Six weeks in: time to look at your plan together' === $to_a[0]['subject'] );
check( 'C1 greets by first name', $to_a && false !== strpos( $to_a[0]['body'], 'Hi Client901,' ) );
check( 'C1 names the practitioner in the body', $to_a && false !== strpos( own_part( $to_a[0]['body'] ), 'It is six weeks since your consultation with Dr Example 122.' ) );
check( 'C1 button words "Book my follow-up consultation"', $to_a && false !== strpos( $to_a[0]['body'], 'Book my follow-up consultation' ) );
check( 'C1 says why they get it, once', $to_a && false !== strpos( $to_a[0]['body'], 'You are getting this once because you are six weeks into your plan with Dr Example 122.' ) );
check( 'C1 marked as sent (UTC time)', (bool) preg_match( '/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/', mark( 901 ) ) );
check( 'C3 final report 41 days old: none', 0 === count( mails_to( $b ) ) && '' === mark( 902 ) );
check( 'C4 final report 71 days old: none', 0 === count( mails_to( $c ) ) && '' === mark( 903 ) );
check( 'C5 a draft report only: none', 0 === count( mails_to( $d ) ) && '' === mark( 904 ) );
check( 'C5 a final report not yet ready: none', 0 === count( mails_to( $d2 ) ) && '' === mark( 914 ) );
check( 'C8 deleted client: none', 0 === count( mails_to( $e ) ) && '' === mark( 905 ) );
check( 'C8 erased client: none', 0 === count( mails_to( $f ) ) );
check( 'C9 no Booking Link: none, not marked', 0 === count( mails_to( $g ) ) && '' === mark( 907 ) );
check( 'C9 a link that is not http(s): none, not marked', 0 === count( mails_to( $h ) ) && '' === mark( 908 ) );
check( 'C9 practitioner with no settings row: none, not marked', 0 === count( mails_to( $i ) ) && '' === mark( 909 ) );
check( 'C9 logged with the practitioner\'s id, no address',
    false !== strpos( logged(), '[HDLV2 followup-consultation]' )
    && false !== strpos( logged(), 'practitioner:123' ) && false !== strpos( logged(), 'practitioner:124' ) && false !== strpos( logged(), 'practitioner:125' )
    && false === strpos( logged(), '@example.com' ) );
check( 'C11 a practitioner addendum after the final report: none', 0 === count( mails_to( $k ) ) && '' === mark( 910 ) );
check( 'C11 an addendum before the final report does not stop it', 1 === count( mails_to( $l ) ) );
check( 'C11 the client\'s own automation note does not stop it', 1 === count( mails_to( $m ) ) );
check( 'C1 nobody else mailed in that run', 3 === count( $GLOBALS['mail'] ) );

// ════ Case 12: no price and no health words in the part this template writes ════
$own = $to_a ? own_part( $to_a[0]['body'] ) . ' ' . $to_a[0]['subject'] : '';
check( 'C12 the template\'s own part was found', '' !== $own && false === strpos( $own, 'NOT MEDICAL ADVICE' ) && false !== strpos( $own, 'Hi Client901,' ) );
check( 'C12 no "$", "£" or "€"', '' !== $own && ! preg_match( '/[$£€]/u', $own ) );
check( 'C12 none of "price", "cost", "free"', '' !== $own && ! preg_match( '/price|cost|free/i', $own ) );
check( 'C12 none of "risk", "diagnos", "treat", "cure"', '' !== $own && ! preg_match( '/risk|diagnos|treat|cure/i', $own ) );
if ( $to_a && getenv( 'HDLV2_FUC_DUMP' ) ) { file_put_contents( getenv( 'HDLV2_FUC_DUMP' ), $to_a[0]['body'] ); }

// ════ Case 2: the job runs again the next day ════
$GLOBALS['mail'] = array();
$job->run();
check( 'C2 next run: no second e-mail', 0 === count( $GLOBALS['mail'] ) );

// ════ Case 6: switch absent, then off ════
fresh();
unset( $GLOBALS['options']['hdlv2_ff_followup_consultation'] );
$a = client( 901 );
$job->run();
check( 'C6 switch absent: none', 0 === count( $GLOBALS['mail'] ) );
check( 'C6 switch absent: nothing marked as sent', '' === mark( 901 ) );
$GLOBALS['options']['hdlv2_ff_followup_consultation'] = 0;
$job->run();
check( 'C6 switch off: none, nothing marked', 0 === count( $GLOBALS['mail'] ) && '' === mark( 901 ) );
$GLOBALS['options']['hdlv2_ff_client_campaigns'] = 1; // the campaigns flag must not stand in for this switch
$job->run();
check( 'C6 hdlv2_ff_client_campaigns on does not switch it on', 0 === count( $GLOBALS['mail'] ) );

// ════ Case 7: test-site environment (gate shut) ════
fresh();
$GLOBALS['env_type'] = 'staging';
$GLOBALS['home']     = 'https://stby.example.com';
$a = client( 901 );
$job->run();
check( 'C7 test site: none', 0 === count( $GLOBALS['mail'] ) );
check( 'C7 test site: logged as suppressed', false !== strpos( logged(), '[HDLV2-ENV] side-effect GATED (non-live): followup_consultation client:901' ) );
check( 'C7 test site: not marked as sent', '' === mark( 901 ) );

// ════ Case 10: the send fails, then the next run tries again ════
fresh();
$a = client( 901 );
$GLOBALS['mail_ok'] = false;
$job->run();
check( 'C10 send fails: not marked as sent', '' === mark( 901 ) );
check( 'C10 send fails: logged with [HDLV2 followup-consultation], no address', false !== strpos( logged(), '[HDLV2 followup-consultation]' ) && false === strpos( logged(), $a ) );
$GLOBALS['mail']    = array();
$GLOBALS['mail_ok'] = true;
$job->run();
check( 'C10 next run tries again: one e-mail, now marked', 1 === count( mails_to( $a ) ) && '' !== mark( 901 ) );

// ════ At most 50 a run; marked clients never crowd out the rest; one person with two records hears once ════
fresh();
for ( $u = 1001; $u <= 1060; $u++ ) { client( $u ); }
$job->run();
check( 'L at most 50 a run', 50 === count( $GLOBALS['mail'] ) );
$GLOBALS['mail'] = array();
$job->run();
check( 'L next run sends the other 10, not the 50 already marked', 10 === count( $GLOBALS['mail'] ) );
fresh();
$a = client( 901 );
$GLOBALS['wpdb']->insert( 'wp_hdlv2_form_progress', array( 'client_user_id' => 901, 'practitioner_user_id' => 122, 'client_name' => 'Client901 Test', 'client_email' => $a, 'token' => str_repeat( 'b', 64 ) ) );
$GLOBALS['wpdb']->insert( 'wp_hdlv2_reports', array( 'client_user_id' => 901, 'practitioner_user_id' => 122, 'form_progress_id' => 2, 'report_type' => 'final', 'status' => 'ready', 'created_at' => ago( 45 ), 'updated_at' => ago( 45 ) ) );
$job->run();
check( 'L one person with two final reports: one e-mail', 1 === count( mails_to( $a ) ) );

// ════ Scheduling: daily, on every boot (file-only deploys never run schedule_crons()), cleared on deactivate ════
$GLOBALS['scheduled'] = array();
if ( method_exists( 'HDLV2_Activator', 'ensure_followup_consultation_scheduled' ) ) {
    HDLV2_Activator::ensure_followup_consultation_scheduled();
}
check( 'S hdlv2_followup_consultation scheduled daily', 'daily' === ( $GLOBALS['scheduled']['hdlv2_followup_consultation']['recurrence'] ?? '' ) );
HDLV2_Deactivator::deactivate();
check( 'S deactivate clears it', ! isset( $GLOBALS['scheduled']['hdlv2_followup_consultation'] ) );
$job->register_hooks();
check( 'S the job is hooked to hdlv2_followup_consultation', ! empty( $GLOBALS['hooks']['hdlv2_followup_consultation'] ) );
$activator = (string) file_get_contents( $ROOT . 'class-hdlv2-activator.php' );
check( 'S schedule_crons() lists it daily beside the check-in reminder', (bool) preg_match( "/'hdlv2_followup_consultation'\s*=>\s*'daily'/", $activator ) );
$loader = (string) file_get_contents( dirname( __DIR__, 2 ) . '/hdl-longevity-v2.php' );
check( 'S the loader requires the class and calls the schedule helper on boot',
    false !== strpos( $loader, "includes/sprint-4/class-hdlv2-followup-consultation.php'" )
    && false !== strpos( $loader, 'HDLV2_Activator::ensure_followup_consultation_scheduled();' )
    && false !== strpos( $loader, 'HDLV2_Followup_Consultation::get_instance()->register_hooks();' ) );

@unlink( $GLOBALS['log'] );
done();
