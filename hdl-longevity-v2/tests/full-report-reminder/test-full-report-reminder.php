<?php
/**
 * Plan 23 (map box M4) — the one reminder to a buyer who paid for the Full Report and has not
 * finished its form after a week. Switch hdlv2_ff_full_report_reminder (absent = off) and the
 * environment gate (HDLV2_Env::gate), never client_campaign_gate().
 *
 * Drives the REAL HDLV2_Full_Report_Reminder, HDLV2_Env, HDLV2_Email_Templates and the activator's
 * schedule helper. The database is SQLite in memory: the job's own SELECT runs against real rows,
 * so the 7-to-30-day window, the finished form, the source, the deleted record and the once-only
 * mark are tested as SQL, not as canned answers. Fixture addresses are example.com only.
 *
 * Run:  php tests/full-report-reminder/test-full-report-reminder.php   (self-asserting, exit 0/1)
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
            'wp_users'                 => 'ID INTEGER PRIMARY KEY, user_email TEXT',
            'wp_usermeta'              => 'umeta_id INTEGER PRIMARY KEY, user_id INT, meta_key TEXT, meta_value TEXT',
            'wp_hdlv2_widget_invites'  => 'id INTEGER PRIMARY KEY, practitioner_id INT, token TEXT, client_name TEXT, client_email TEXT, status TEXT, expires_at TEXT, source TEXT, external_ref TEXT, created_at TEXT',
            'wp_hdlv2_form_progress'   => 'id INTEGER PRIMARY KEY, client_user_id INT, practitioner_user_id INT, client_name TEXT, client_email TEXT, widget_invite_id INT, token TEXT, token_expires_at TEXT, stage3_completed_at TEXT, deleted_at TEXT',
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
function ahead( $days ) { return gmdate( 'Y-m-d H:i:s', time() + (int) round( $days * DAY_IN_SECONDS ) ); }

/**
 * One buyer: an account, a ticket and (unless 'no_form') a form row, all on practitioner 122.
 * Overrides: ticket_age, source, status, finished, deleted, no_form, no_user, token_expires.
 */
function buyer( $uid, $o = array() ) {
    $db    = $GLOBALS['wpdb'];
    $email = 'buyer' . $uid . '@example.com';
    if ( empty( $o['no_user'] ) ) {
        $db->insert( 'wp_users', array( 'ID' => $uid, 'user_email' => $email ) );
    }
    $ticket = $db->insert( 'wp_hdlv2_widget_invites', array(
        'practitioner_id' => 122,
        'token'           => str_pad( dechex( $uid ), 64, 'f', STR_PAD_LEFT ),
        'client_name'     => 'Buyer ' . $uid,
        'client_email'    => $email,
        'status'          => $o['status'] ?? 'completed',
        'expires_at'      => ahead( 60 ),
        'source'          => $o['source'] ?? 'full_report',
        'external_ref'    => 'cs_test_' . $uid,
        'created_at'      => ago( $o['ticket_age'] ?? 8 ),
    ) );
    if ( empty( $o['no_form'] ) ) {
        $db->insert( 'wp_hdlv2_form_progress', array(
            'client_user_id'       => $uid,
            'practitioner_user_id' => 122,
            'client_name'          => 'Buyer' . $uid . ' Test',
            'client_email'         => $email,
            'widget_invite_id'     => $ticket,
            'token'                => str_pad( dechex( $uid ), 64, 'a', STR_PAD_LEFT ),
            'token_expires_at'     => $o['token_expires'] ?? ahead( 82 ),
            'stage3_completed_at'  => ! empty( $o['finished'] ) ? ago( 1 ) : null,
            'deleted_at'           => ! empty( $o['deleted'] ) ? ago( 1 ) : null,
        ) );
    }
    return $email;
}
function form_token( $uid ) { return str_pad( dechex( $uid ), 64, 'a', STR_PAD_LEFT ); }
function fresh() {
    $GLOBALS['wpdb']      = new SqliteWpdb();
    $GLOBALS['mail']      = array();
    $GLOBALS['mail_ok']   = true;
    $GLOBALS['options']   = array( 'hdlv2_ff_full_report_reminder' => 1 );
    $GLOBALS['env_type']  = 'production';
    $GLOBALS['home']      = 'https://healthdatalab.net';
    file_put_contents( $GLOBALS['log'], '' );
}
function mails_to( $addr ) { return array_values( array_filter( $GLOBALS['mail'], function ( $m ) use ( $addr ) { return $m['to'] === $addr; } ) ); }
function mark( $uid ) { return get_user_meta( $uid, 'hdlv2_full_report_reminder_sent', true ); }
function logged() { return (string) file_get_contents( $GLOBALS['log'] ); }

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
$CLASS_FILE = $ROOT . 'sprint-4/class-hdlv2-full-report-reminder.php';
check( 'C0 the job class file exists', file_exists( $CLASS_FILE ) );
if ( ! file_exists( $CLASS_FILE ) ) { done(); }
require_once $CLASS_FILE;
check( 'C0 template HDLV2_Email_Templates::full_report_reminder exists', method_exists( 'HDLV2_Email_Templates', 'full_report_reminder' ) );

$GLOBALS['log'] = tempnam( sys_get_temp_dir(), 'hdlv2-frr-log' );
ini_set( 'error_log', $GLOBALS['log'] );
$job = HDLV2_Full_Report_Reminder::get_instance();

// ════ Cases 1, 3, 4, 5, 8, 9 and an out-of-date link: one run, live, switch on ════
fresh();
$a  = buyer( 901 );                                   // 1: paid 8 days ago, not finished
$b  = buyer( 902, array( 'ticket_age' => 6 ) );       // 3
$c  = buyer( 903, array( 'ticket_age' => 31 ) );      // 4
$d  = buyer( 904, array( 'finished' => true ) );      // 5
$e  = buyer( 905, array( 'source' => 'practitioner' ) ); // 8: a free Stage 1 person
$f  = buyer( 906, array( 'deleted' => true ) );       // 9: deleted client
$g  = buyer( 907, array( 'no_form' => true, 'no_user' => true ) ); // 9: erased client (record and account gone)
$h  = buyer( 908, array( 'status' => 'revoked' ) );   // 9: ticket revoked when the client was deleted
$k  = buyer( 909, array( 'token_expires' => ago( 1 ) ) ); // form link out of date
$job->run();

$to_a = mails_to( $a );
check( 'C1 paid 8 days ago, not finished: exactly one e-mail to the buyer', 1 === count( $to_a ) );
check( 'C1 its button opens their own form (/assessment/?token=<their form token>)', $to_a && false !== strpos( $to_a[0]['body'], 'https://healthdatalab.net/assessment/?token=' . form_token( 901 ) ) );
check( 'C1 subject is the draft words', $to_a && 'Your Full Report is waiting for your answers' === $to_a[0]['subject'] );
check( 'C1 greets by first name', $to_a && false !== strpos( $to_a[0]['body'], 'Hi Buyer901,' ) );
check( 'C1 says when they bought it', $to_a && false !== strpos( $to_a[0]['body'], gmdate( 'j F Y', strtotime( ago( 8 ) ) ) ) );
check( 'C1 button words "Carry on with my Full Report"', $to_a && false !== strpos( $to_a[0]['body'], 'Carry on with my Full Report' ) );
check( 'C1 says why they get it, once', $to_a && false !== strpos( $to_a[0]['body'], 'You are getting this once because you bought the Full Report.' ) );
check( 'C1 marked as sent (UTC time)', (bool) preg_match( '/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/', mark( 901 ) ) );
check( 'C3 paid 6 days ago: none', 0 === count( mails_to( $b ) ) && '' === mark( 902 ) );
check( 'C4 paid 31 days ago: none', 0 === count( mails_to( $c ) ) && '' === mark( 903 ) );
check( 'C5 form finished: none', 0 === count( mails_to( $d ) ) && '' === mark( 904 ) );
check( 'C8 free Stage 1 person (source not full_report): none', 0 === count( mails_to( $e ) ) && '' === mark( 905 ) );
check( 'C9 deleted client: none', 0 === count( mails_to( $f ) ) && '' === mark( 906 ) );
check( 'C9 erased client: none', 0 === count( mails_to( $g ) ) );
check( 'C9 revoked ticket: none', 0 === count( mails_to( $h ) ) && '' === mark( 908 ) );
check( 'C1b form link out of date: none (its button would show "link expired")', 0 === count( mails_to( $k ) ) && '' === mark( 909 ) );
check( 'C1 nobody else mailed in that run', 1 === count( $GLOBALS['mail'] ) );

// ════ Case 2: the job runs again the next day ════
$GLOBALS['mail'] = array();
$job->run();
check( 'C2 next run: no second e-mail', 0 === count( $GLOBALS['mail'] ) );

// ════ Case 6: switch absent, then off ════
fresh();
unset( $GLOBALS['options']['hdlv2_ff_full_report_reminder'] );
$a = buyer( 901 );
$job->run();
check( 'C6 switch absent: none', 0 === count( $GLOBALS['mail'] ) );
check( 'C6 switch absent: nothing marked as sent', '' === mark( 901 ) );
$GLOBALS['options']['hdlv2_ff_full_report_reminder'] = 0;
$job->run();
check( 'C6 switch off: none, nothing marked', 0 === count( $GLOBALS['mail'] ) && '' === mark( 901 ) );
$GLOBALS['options']['hdlv2_ff_client_campaigns'] = 1; // the campaigns flag must not stand in for this switch
$job->run();
check( 'C6 hdlv2_ff_client_campaigns on does not switch it on', 0 === count( $GLOBALS['mail'] ) );

// ════ Case 7: test-site environment (gate shut) ════
fresh();
$GLOBALS['env_type'] = 'staging';
$GLOBALS['home']     = 'https://stby.example.com';
$a = buyer( 901 );
$job->run();
check( 'C7 test site: none', 0 === count( $GLOBALS['mail'] ) );
check( 'C7 test site: logged as suppressed', false !== strpos( logged(), '[HDLV2-ENV] side-effect GATED (non-live): full_report_reminder client:901' ) );
check( 'C7 test site: not marked as sent', '' === mark( 901 ) );

// ════ Case 10: the send fails, then the next run tries again ════
fresh();
$a = buyer( 901 );
$GLOBALS['mail_ok'] = false;
$job->run();
check( 'C10 send fails: not marked as sent', '' === mark( 901 ) );
check( 'C10 send fails: logged with [HDLV2 full-report-reminder]', false !== strpos( logged(), '[HDLV2 full-report-reminder]' ) && false === strpos( logged(), $a ) );
$GLOBALS['mail']    = array();
$GLOBALS['mail_ok'] = true;
$job->run();
check( 'C10 next run tries again: one e-mail, now marked', 1 === count( mails_to( $a ) ) && '' !== mark( 901 ) );

// ════ At most 50 a run; marked buyers never crowd out the rest ════
fresh();
for ( $u = 1001; $u <= 1060; $u++ ) { buyer( $u ); }
$job->run();
check( 'C11 at most 50 a run', 50 === count( $GLOBALS['mail'] ) );
$GLOBALS['mail'] = array();
$job->run();
check( 'C11 next run sends the other 10, not the 50 already marked', 10 === count( $GLOBALS['mail'] ) );

// ════ Scheduling: daily, on every boot (file-only deploys never run schedule_crons()), cleared on deactivate ════
$GLOBALS['scheduled'] = array();
if ( method_exists( 'HDLV2_Activator', 'ensure_full_report_reminder_scheduled' ) ) {
    HDLV2_Activator::ensure_full_report_reminder_scheduled();
}
check( 'C12 hdlv2_full_report_reminder scheduled daily', 'daily' === ( $GLOBALS['scheduled']['hdlv2_full_report_reminder']['recurrence'] ?? '' ) );
HDLV2_Deactivator::deactivate();
check( 'C12 deactivate clears it', ! isset( $GLOBALS['scheduled']['hdlv2_full_report_reminder'] ) );
$job->register_hooks();
check( 'C12 the job is hooked to hdlv2_full_report_reminder', ! empty( $GLOBALS['hooks']['hdlv2_full_report_reminder'] ) );
$loader = (string) file_get_contents( dirname( __DIR__, 2 ) . '/hdl-longevity-v2.php' );
check( 'C12 the loader requires the class and calls the schedule helper on boot',
    false !== strpos( $loader, "includes/sprint-4/class-hdlv2-full-report-reminder.php'" )
    && false !== strpos( $loader, 'HDLV2_Activator::ensure_full_report_reminder_scheduled();' )
    && false !== strpos( $loader, 'HDLV2_Full_Report_Reminder::get_instance()->register_hooks();' ) );

@unlink( $GLOBALS['log'] );
done();
