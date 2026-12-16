<?php
/**
 * Plan 81: red flags managed. Standalone: no WordPress, no database, no network.
 *
 * Drives the REAL HDLV2_Flags_Store, HDLV2_Safety_Screen, HDLV2_Job_Queue, HDLV2_Redflag_Jobs,
 * HDLV2_Attention_Cron, HDLV2_Client_Status, HDLV2_Compatibility, HDLV2_Checkin (the weekly sweep)
 * and HDLV2_Stage1_Drain against an in-memory store. Two stand-ins: the letters (HDLV2_Email_Templates,
 * each one wp_mail, which a test can make fail; like the real class it has no attention_digest) and
 * the environment gate (HDLV2_Env, LIVE or not per test).
 *
 * The in-memory queue does not read available_at (the queue's clock is time(), which a test
 * cannot move): each tick() is "the next timed run", and a job claimed once in a tick is not
 * claimed again in the same tick, as its backoff would stop it. Attempts, max_attempts and the
 * retry rule are the real queue's.
 *
 *   php tests/red-flags-managed/test-red-flags-managed.php     (self-asserting, exit 0/1; runs the panel test too)
 */
error_reporting( E_ALL & ~E_DEPRECATED );
define( 'ABSPATH', __DIR__ . '/' );
define( 'DAY_IN_SECONDS', 86400 );
define( 'HOUR_IN_SECONDS', 3600 );
define( 'MINUTE_IN_SECONDS', 60 );
define( 'WEEK_IN_SECONDS', 604800 );
define( 'ARRAY_A', 'ARRAY_A' );
define( 'OBJECT', 'OBJECT' );

// ── WordPress, as far as these classes use it ──────────────────────────
$GLOBALS['options']    = array();
$GLOBALS['transients'] = array();
$GLOBALS['mails']      = array();
$GLOBALS['posts']      = array();
$GLOBALS['routes']     = array();
$GLOBALS['user_meta']  = array();
$GLOBALS['users']      = array();
$GLOBALS['live']       = false;
$GLOBALS['mail_fails'] = null; // callable( $to, $subject ): true makes that send fail
$GLOBALS['current_user_id'] = 0;

function get_option( $k, $d = false ) { return array_key_exists( $k, $GLOBALS['options'] ) ? $GLOBALS['options'][ $k ] : $d; }
function update_option( $k, $v, $a = null ) { $GLOBALS['options'][ $k ] = $v; return true; }
function delete_option( $k ) { unset( $GLOBALS['options'][ $k ] ); return true; }
function get_transient( $k ) { return $GLOBALS['transients'][ $k ] ?? false; }
function set_transient( $k, $v, $t = 0 ) { $GLOBALS['transients'][ $k ] = $v; return true; }
function delete_transient( $k ) { unset( $GLOBALS['transients'][ $k ] ); return true; }
function apply_filters( $tag, $v ) { return $v; }
function add_action() {}
function add_filter() {}
function do_action() {}
function register_rest_route( $ns, $route, $args ) { $GLOBALS['routes'][ $route ] = $args; }
function current_time( $type, $gmt = 0 ) { return 'mysql' === $type ? gmdate( 'Y-m-d H:i:s' ) : ( 'c' === $type ? gmdate( 'c' ) : time() ); }
function wp_json_encode( $x ) { return json_encode( $x ); }
function absint( $x ) { return abs( (int) $x ); }
function esc_html( $x ) { return htmlspecialchars( (string) $x, ENT_QUOTES ); }
function esc_attr( $x ) { return htmlspecialchars( (string) $x, ENT_QUOTES ); }
function esc_url( $x ) { return (string) $x; }
function wp_strip_all_tags( $s, $rb = false ) { return trim( strip_tags( preg_replace( '@<(script|style)[^>]*?>.*?</\\1>@si', '', (string) $s ) ) ); }
function wp_check_invalid_utf8( $s, $strip = false ) { return mb_check_encoding( (string) $s, 'UTF-8' ) ? (string) $s : ''; }
function get_userdata( $id ) { return $GLOBALS['users'][ (int) $id ] ?? false; }
function get_users( $args ) {
    $out = array();
    foreach ( $GLOBALS['users'] as $id => $u ) {
        if ( array_intersect( $u->roles, $args['role__in'] ?? array() ) ) $out[] = $id;
    }
    return $out;
}
function user_can( $uid, $cap ) { $u = get_userdata( $uid ); return $u && in_array( 'administrator', $u->roles, true ); }
function get_current_user_id() { return $GLOBALS['current_user_id']; }
function get_user_meta( $uid, $k = '', $single = false ) { return $GLOBALS['user_meta'][ $uid . ':' . $k ] ?? ''; }
function update_user_meta( $uid, $k, $v ) { $GLOBALS['user_meta'][ $uid . ':' . $k ] = $v; return true; }
function wp_mail( $to, $subject, $body = '', $headers = array() ) {
    $fail = $GLOBALS['mail_fails'] && call_user_func( $GLOBALS['mail_fails'], $to, $subject );
    $GLOBALS['mails'][] = array( 'to' => $to, 'subject' => $subject, 'body' => $body, 'ok' => ! $fail );
    return ! $fail;
}
function home_url( $p = '' ) { return 'https://stby.example.test' . $p; }
function rest_url( $p = '' ) { return 'https://stby.example.test/wp-json/' . ltrim( $p, '/' ); }
function admin_url( $p = '' ) { return 'https://stby.example.test/wp-admin/' . $p; }
function wp_salt( $s = '' ) { return 'test-salt'; }
function wp_remote_post( $url, $a = array() ) {
    $GLOBALS['posts'][] = array( 'url' => $url, 'args' => $a );
    $code = false !== strpos( $url, 'worker-tick' ) ? 200 : ( $GLOBALS['webhook_codes'] ? array_shift( $GLOBALS['webhook_codes'] ) : 200 );
    return array( 'response' => array( 'code' => $code ) );
}
$GLOBALS['webhook_codes'] = array();
function wp_remote_retrieve_response_code( $r ) { return is_array( $r ) ? (int) $r['response']['code'] : 0; }
function is_wp_error( $x ) { return $x instanceof WP_Error; }
function rest_ensure_response( $x ) { return $x instanceof WP_REST_Response ? $x : new WP_REST_Response( $x ); }

class WP_Error {
    public $code; public $message; public $data;
    public function __construct( $code = '', $message = '', $data = null ) { $this->code = $code; $this->message = $message; $this->data = $data; }
    public function get_error_code() { return $this->code; }
    public function get_error_message() { return $this->message; }
    public function get_error_data() { return $this->data; }
}
class WP_REST_Response {
    public $data; public $status;
    public function __construct( $data = null, $status = 200 ) { $this->data = $data; $this->status = $status; }
    public function get_data() { return $this->data; }
    public function get_status() { return $this->status; }
    public function header( $k, $v ) {}
    public function set_status( $s ) { $this->status = $s; }
}
class FakeRequest implements ArrayAccess {
    private $p;
    public function __construct( $p ) { $this->p = $p; }
    public function get_param( $k ) { return $this->p[ $k ] ?? null; }
    public function get_json_params() { return $this->p; }
    public function offsetExists( $k ): bool { return isset( $this->p[ $k ] ); }
    public function offsetGet( $k ): mixed { return $this->p[ $k ] ?? null; }
    public function offsetSet( $k, $v ): void { $this->p[ $k ] = $v; }
    public function offsetUnset( $k ): void { unset( $this->p[ $k ] ); }
}

// ── Stand-ins ──────────────────────────────────────────────────────────
class HDLV2_Env {
    public static function side_effects_allowed() { return ! empty( $GLOBALS['live'] ); }
    public static function gate( $context ) {
        if ( self::side_effects_allowed() ) return true;
        error_log( '[HDLV2-ENV] side-effect GATED (non-live): ' . $context );
        return false;
    }
}
class HDLV2_Email_Templates { // like the real class: no attention_digest
    public static function client_safety_alert( $d ) { return wp_mail( $d['client_email'], 'Your safety letter', 'safety' ); }
    public static function practitioner_redflag_alert( $d ) { return wp_mail( $d['practitioner_email'], 'Needs attention: ' . $d['client_name'] . ' — HealthDataLab', (string) $d['flags_html'] ); }
    public static function client_needs_attention( $d ) { return wp_mail( $d['practitioner_email'], 'Attention Required: ' . $d['client_name'] . ' — HealthDataLab', implode( ', ', $d['reasons'] ) ); }
    public static function resolve_logo( $id ) { return ''; }
    public static function resolve_logo_shape( $id ) { return ''; }
}

// ── In-memory store: form_progress, why_profiles, jobs ─────────────────
class FakeDb {
    public $prefix = 'wp_';
    public $users = 'wp_users';
    public $insert_id = 0;
    public $last_error = '';
    public $fp = array();   // form_progress rows by id
    public $why = array();  // form_progress_id => row
    public $jobs = array(); // hdlv2_jobs rows by id
    public $race = null;    // callable: another writer, run once just before the next form_progress write
    public $claimed = array(); // job ids claimed in this tick

    public function prepare( $sql, ...$args ) {
        if ( 1 === count( $args ) && is_array( $args[0] ) ) $args = $args[0];
        foreach ( $args as $a ) {
            $sql = preg_replace( '/%[dsf]/', is_int( $a ) || is_float( $a ) ? (string) $a : "'" . str_replace( "'", "\\'", (string) $a ) . "'", $sql, 1 );
        }
        return $sql;
    }
    private function n( $sql ) { return preg_replace( '/\s+/', ' ', $sql ); }
    private function num( $sql, $col ) { return preg_match( '/(?<![a-z_])' . preg_quote( $col, '/' ) . " = '?(\d+)'?/", $sql, $m ) ? (int) $m[1] : 0; }
    private function live_fp() { return array_filter( $this->fp, function ( $r ) { return empty( $r->deleted_at ); } ); }
    private function latest_for_client( $cid ) {
        $rows = array_filter( $this->live_fp(), function ( $r ) use ( $cid ) { return (int) $r->client_user_id === $cid; } );
        krsort( $rows );
        return $rows ? reset( $rows ) : null;
    }
    public function get_row( $sql, $out = OBJECT ) {
        $s = $this->n( $sql );
        if ( false !== strpos( $s, 'hdlv2_jobs' ) ) {
            if ( false !== strpos( $s, 'idem_key' ) ) {
                preg_match( "/job_type = '([^']*)' AND idem_key = '([^']*)'/", $s, $m );
                $hit = null;
                foreach ( $this->jobs as $j ) { if ( $j->job_type === $m[1] && $j->idem_key === $m[2] ) $hit = $j; }
                return $hit ? clone $hit : null;
            }
            if ( false !== strpos( $s, 'FOR UPDATE' ) ) {
                foreach ( $this->jobs as $j ) {
                    if ( 'pending' === $j->status && empty( $this->claimed[ $j->id ] ) ) { $this->claimed[ $j->id ] = true; return (object) array( 'id' => $j->id ); }
                }
                return null;
            }
            $id = $this->num( $s, 'id' );
            return isset( $this->jobs[ $id ] ) ? clone $this->jobs[ $id ] : null;
        }
        if ( false !== strpos( $s, 'hdlv2_why_profiles' ) ) {
            return $this->why[ $this->num( $s, 'form_progress_id' ) ] ?? null;
        }
        if ( false !== strpos( $s, 'hdlv2_form_progress' ) ) {
            if ( false !== strpos( $s, 'client_user_id = ' ) ) {
                $r = $this->latest_for_client( $this->num( $s, 'client_user_id' ) );
            } else {
                $id = $this->num( $s, 'id' );
                $r  = isset( $this->fp[ $id ] ) && empty( $this->fp[ $id ]->deleted_at ) ? $this->fp[ $id ] : null;
            }
            return $r ? clone $r : null;
        }
        return null;
    }
    public function get_var( $sql ) {
        $s = $this->n( $sql );
        if ( 0 === strpos( $s, 'SHOW TABLES LIKE' ) ) { preg_match( "/'([^']*)'/", $s, $m ); return $m[1]; }
        if ( false !== strpos( $s, 'hdlv2_jobs' ) && false !== strpos( $s, 'COUNT(*)' ) ) {
            return count( array_filter( $this->jobs, function ( $j ) { return 'running' === $j->status; } ) );
        }
        if ( false !== strpos( $s, 'hdlv2_form_progress' ) ) {
            $r = $this->get_row( $sql );
            if ( ! $r ) return null;
            if ( false !== strpos( $s, 'SELECT practitioner_user_id' ) ) return $r->practitioner_user_id;
            if ( false !== strpos( $s, 'SELECT flags' ) ) return $r->flags;
        }
        return null; // consultation_notes (no report), MAX(week_start) (no check-in)
    }
    public function get_col( $sql ) {
        $s   = $this->n( $sql );
        $pid = $this->num( $s, 'practitioner_user_id' );
        $ids = array();
        foreach ( $this->live_fp() as $r ) { if ( (int) $r->practitioner_user_id === $pid ) $ids[ (int) $r->client_user_id ] = true; }
        return array_keys( $ids );
    }
    public function get_results( $sql, $out = OBJECT ) {
        $s = $this->n( $sql );
        if ( false !== strpos( $s, 'hdlv2_form_progress' ) && false !== strpos( $s, 'INNER JOIN' ) ) { // consultation list
            $pid = $this->num( $s, 'practitioner_user_id' );
            $out = array();
            foreach ( $this->live_fp() as $r ) {
                if ( (int) $r->practitioner_user_id !== $pid ) continue;
                $u = get_userdata( $r->client_user_id );
                $out[ (int) $r->client_user_id ] = (object) array( 'consultation_id' => $r->id, 'client_user_id' => $r->client_user_id,
                    'client_name' => $r->client_name, 'client_email' => $r->client_email, 'current_stage' => 3,
                    'display_name' => $u ? $u->display_name : '', 'user_email' => $u ? $u->user_email : '' );
            }
            return array_values( $out );
        }
        if ( false !== strpos( $s, 'hdlv2_form_progress' ) && false !== strpos( $s, 'stage3_completed_at IS NOT NULL' ) ) { // weekly sweep
            $out = array();
            foreach ( $this->live_fp() as $r ) {
                if ( empty( $r->stage3_completed_at ) ) continue;
                $out[ (int) $r->client_user_id ] = (object) array( 'client_user_id' => $r->client_user_id, 'client_name' => $r->client_name,
                    'client_email' => $r->client_email, 'practitioner_user_id' => $r->practitioner_user_id, 'token' => 'tok' );
            }
            return array_values( $out );
        }
        return array(); // check-ins: none
    }
    public function insert( $table, $data, $format = null ) {
        if ( 'wp_hdlv2_jobs' !== $table ) return false;
        $this->insert_id = count( $this->jobs ) + 1;
        $this->jobs[ $this->insert_id ] = (object) ( array( 'id' => $this->insert_id, 'result' => null, 'error' => null, 'started_at' => null, 'completed_at' => null ) + $data );
        return 1;
    }
    public function update( $table, $data, $where, $format = null, $wf = null ) {
        if ( 'wp_hdlv2_jobs' === $table ) {
            foreach ( $data as $k => $v ) { $this->jobs[ (int) $where['id'] ]->$k = $v; }
            return 1;
        }
        if ( 'wp_hdlv2_form_progress' === $table ) {
            if ( $this->race ) { $r = $this->race; $this->race = null; $r( $this ); }
            $row = $this->fp[ (int) $where['id'] ] ?? null;
            if ( ! $row ) return 0;
            foreach ( $where as $k => $v ) { if ( (string) $row->$k !== (string) $v ) return 0; }
            foreach ( $data as $k => $v ) { $row->$k = $v; }
            return 1;
        }
        return false;
    }
    public function query( $sql ) {
        $s = $this->n( $sql );
        if ( preg_match( '/SET attempts = attempts \+ 1 WHERE id = (\d+)/', $s, $m ) ) { $this->jobs[ (int) $m[1] ]->attempts++; return 1; }
        return 1; // START TRANSACTION, COMMIT, the stale-run guard (nothing runs for 10 minutes here)
    }
}

// ── The real classes ───────────────────────────────────────────────────
$ROOT = __DIR__ . '/../../';
foreach ( array(
    'includes/class-hdlv2-report-names.php',
    'includes/class-hdlv2-job-queue.php',
    'includes/class-hdlv2-flags-store.php',
    'includes/class-hdlv2-compatibility.php',
    'includes/sprint-1/class-hdlv2-safety-screen.php',
    'includes/sprint-1/class-hdlv2-stage1-drain.php',
    'includes/sprint-2/class-hdlv2-redflag-jobs.php',
    'includes/sprint-4/class-hdlv2-client-status.php',
    'includes/sprint-4/class-hdlv2-checkin.php',
    'includes/sprint-4/class-hdlv2-attention-cron.php',
) as $f ) {
    require_once $ROOT . $f;
}

$PASS = 0; $FAIL = 0;
function check( $label, $cond ) {
    global $PASS, $FAIL;
    if ( $cond ) { $PASS++; echo "  PASS  $label\n"; } else { $FAIL++; echo "  FAIL  $label\n"; }
}
/** Run a section; a PHP error inside it is a FAIL line, not the end of the file. */
function section( $title, $fn ) {
    echo "── $title ──\n";
    try { $fn(); } catch ( \Throwable $e ) { check( $title . ' ran without a PHP error (' . get_class( $e ) . ': ' . $e->getMessage() . ')', false ); }
}
function user( $id, $name, $email, $roles ) { return (object) array( 'ID' => $id, 'display_name' => $name, 'user_email' => $email, 'roles' => $roles ); }

$LOG = tempnam( sys_get_temp_dir(), 'hdlv2-plan81-log' );
ini_set( 'error_log', $LOG );
function log_text() { global $LOG; return (string) file_get_contents( $LOG ); }
function log_reset() { global $LOG; file_put_contents( $LOG, '' ); }

const CLIENT = 901;
const OWNER  = 122;
const OTHER  = 130;
const ADMIN  = 1;
const STRANGER = 5;
const FP = 700;

function fresh( $options = array() ) {
    global $wpdb;
    $wpdb = new FakeDb();
    $GLOBALS['options']    = $options + array( 'hdlv2_stage1_alert_to' => 'ops-a@example.test, ops-b@example.test' );
    $GLOBALS['transients'] = array();
    $GLOBALS['mails']      = array();
    $GLOBALS['posts']      = array();
    $GLOBALS['user_meta']  = array();
    $GLOBALS['mail_fails'] = null;
    $GLOBALS['webhook_codes'] = array();
    $GLOBALS['live']       = false;
    $GLOBALS['users'] = array(
        OWNER    => user( OWNER, 'Prac Owner', 'owner@example.test', array( 'um_practitioner' ) ),
        OTHER    => user( OTHER, 'Prac Other', 'other@example.test', array( 'um_practitioner' ) ),
        ADMIN    => user( ADMIN, 'Site Admin', 'admin@example.test', array( 'administrator' ) ),
        STRANGER => user( STRANGER, 'Someone', 'someone@example.test', array( 'subscriber' ) ),
        CLIENT   => user( CLIENT, 'E2E 1211 F1', 'client901@example.test', array( 'um_client' ) ),
    );
    log_reset();
    return $wpdb;
}
/** A client at the consultation step (Stage 3 done, WHY released, no report), no flags yet. */
function seed_client( $flags = array() ) {
    global $wpdb;
    $wpdb->fp[ FP ] = (object) array(
        'id' => FP, 'client_user_id' => CLIENT, 'practitioner_user_id' => OWNER, 'client_email' => 'client901@example.test',
        'client_name' => 'E2E 1211 F1', 'stage1_completed_at' => '2026-12-01 10:00:00', 'stage3_completed_at' => '2026-12-02 10:00:00',
        'has_flags' => $flags ? 1 : 0, 'flags' => $flags ? json_encode( $flags ) : null, 'deleted_at' => null,
    );
    $wpdb->why[ FP ] = (object) array( 'id' => 31, 'released' => 1 );
}
function stored_flags() { global $wpdb; return json_decode( (string) $wpdb->fp[ FP ]->flags, true ) ?: array(); }
function mails_to( $addr ) { return array_values( array_filter( $GLOBALS['mails'], function ( $m ) use ( $addr ) { return $m['to'] === $addr || ( is_array( $m['to'] ) && in_array( $addr, $m['to'], true ) ); } ) ); }
function tick() { $GLOBALS['wpdb']->claimed = array(); HDLV2_Job_Queue::get_instance()->run_worker_tick(); }
function unstamped( $f ) { return is_array( $f ) && array_key_exists( 'messaged_at', $f ) && null === $f['messaged_at']; }
function retry_jobs() { global $wpdb; return array_values( array_filter( $wpdb->jobs, function ( $j ) { return 'flag_notify_retry' === $j->job_type; } ) ); }
function status_of_client() { $s = HDLV2_Client_Status::calculate_status( CLIENT ); return $s['status']; }
function in_consult_list() {
    foreach ( HDLV2_Compatibility::get_client_rows_for_practitioner( OWNER ) as $r ) { if ( CLIENT === (int) $r['clientId'] ) return true; }
    return false;
}
function route( $suffix ) {
    $GLOBALS['routes'] = array();
    $cs = ( new ReflectionClass( 'HDLV2_Client_Status' ) )->newInstanceWithoutConstructor();
    $cs->register_rest_routes();
    foreach ( $GLOBALS['routes'] as $path => $args ) { if ( substr( $path, -strlen( $suffix ) ) === $suffix ) return $args; }
    return null;
}
function http_status( $r ) {
    if ( $r instanceof WP_Error ) return (int) ( $r->data['status'] ?? 500 );
    return $r instanceof WP_REST_Response ? (int) $r->status : 200;
}
function payload_of( $r ) { return $r instanceof WP_REST_Response ? $r->data : $r; }
function ticks( $keys ) { return HDLV2_Safety_Screen::map_flags( $keys ); }
function sigs( $flags ) { return array_values( array_map( function ( $f ) { return $f['signature']; }, $flags ) ); }
$GLOBALS['TODAY'] = array( 'symptoms' => array( 'stroke_speech' ) ); // HARD · TODAY

// Registration as at boot: the existing red-flag scan handler and the new retry handler.
HDLV2_Redflag_Jobs::register();

// ════════════════════════════════════════════════════════════════════
section( 'S1 the daily needs-attention job runs without an error', function () {
    $src_cron = file_get_contents( $GLOBALS['ROOT'] . 'includes/sprint-4/class-hdlv2-attention-cron.php' );
    $src_tpl  = file_get_contents( $GLOBALS['ROOT'] . 'includes/sprint-2/class-hdlv2-email-templates.php' );
    preg_match_all( '/HDLV2_Email_Templates::(\w+)\s*\(/', $src_cron, $m );
    $missing = array_filter( array_unique( $m[1] ), function ( $fn ) use ( $src_tpl ) { return ! preg_match( '/function\s+' . $fn . '\s*\(/', $src_tpl ); } );
    check( 'S1.1 the job calls no letter that HDLV2_Email_Templates lacks (missing: ' . implode( ',', $missing ) . ')', ! $missing );

    fresh();
    seed_client( ticks( $GLOBALS['TODAY'] ) );
    $GLOBALS['live'] = true; // the LIVE gate: the path that crashes there
    $err = null;
    try { HDLV2_Attention_Cron::get_instance()->run(); } catch ( \Throwable $e ) { $err = get_class( $e ) . ': ' . $e->getMessage(); }
    check( 'S1.2 run() with a flagged client finishes (' . ( $err ?: 'no error' ) . ')', null === $err );
    check( 'S1.3 it sends nothing', 0 === count( $GLOBALS['mails'] ) );
    check( 'S1.4 one line says the digest was not sent', 1 === substr_count( log_text(), 'digest not sent' ) );
    check( 'S1.5 the 24-hour stamp is not written', '' === get_user_meta( OWNER, 'hdlv2_attention_last_sent' ) );
    check( 'S1.6 process_practitioner returns false', false === HDLV2_Attention_Cron::get_instance()->process_practitioner( OWNER ) );
} );

// ════════════════════════════════════════════════════════════════════
section( 'S2 a failed flag letter is sent again; after the third failure the alert addresses are told', function () {
    check( 'S2.0 the retry job has a handler at boot', HDLV2_Job_Queue::has_handler( 'flag_notify_retry' ) );

    // A — every send fails, three times.
    fresh( array( 'hdlv2_ff_safety_screen' => 1 ) );
    seed_client();
    $GLOBALS['mail_fails'] = function ( $to ) { return 'client901@example.test' === $to || 'owner@example.test' === $to; };
    HDLV2_Safety_Screen::process( FP, $GLOBALS['TODAY'] );
    $jobs = retry_jobs();
    check( 'S2.1 the first failure queues one retry', 1 === count( $jobs ) );
    $j = $jobs[0] ?? null;
    check( 'S2.2 the job is tied to the record and allows two more tries (three in all)', $j && FP === (int) $j->reference_id && 2 === (int) $j->max_attempts );
    check( 'S2.3 the job starts after the next timed run, not at once', $j && strtotime( $j->available_at . ' UTC' ) >= time() + 50 );
    check( 'S2.4 the stamp stays unset', unstamped( stored_flags()[0] ?? null ) );
    tick();
    check( 'S2.5 try two fails: no alert yet', 0 === count( mails_to( 'ops-a@example.test' ) ) && 'pending' === ( retry_jobs()[0]->status ?? '' ) );
    tick();
    check( 'S2.6 try three fails: the job ends', 'failed' === ( retry_jobs()[0]->status ?? '' ) );
    tick();
    check( 'S2.7 the client letter was tried three times in all', 3 === count( mails_to( 'client901@example.test' ) ) );
    check( 'S2.8 the practitioner letter was tried three times in all', 3 === count( mails_to( 'owner@example.test' ) ) );
    $alerts = mails_to( 'ops-a@example.test' );
    check( 'S2.9 exactly one alert, to both alert addresses', 1 === count( $alerts ) && 1 === count( mails_to( 'ops-b@example.test' ) ) );
    $a    = $alerts[0] ?? array( 'subject' => '', 'body' => '' );
    $text = $a['subject'] . "\n" . $a['body'];
    $def  = HDLV2_Safety_Screen::SYMPTOM_FLAGS['stroke_speech'];
    check( 'S2.10 the alert names the client id and the level', false !== strpos( $text, (string) CLIENT ) && false !== strpos( $text, 'HARD · TODAY' ) );
    check( 'S2.11 the alert carries no name, no address and no symptom',
        false === strpos( $text, 'E2E 1211' ) && false === strpos( $text, 'client901@' ) && false === stripos( $text, $def['label'] )
        && false === stripos( $text, $def['concern'] ) && false === stripos( $text, $def['prac'] ) );
    check( 'S2.12 the stamp is still unset after three failures', unstamped( stored_flags()[0] ?? null ) );
    check( 'S2.13 the job keeps no personal data once it has ended', '{}' === ( retry_jobs()[0]->payload ?? '' ) );

    // B — success on try two.
    fresh( array( 'hdlv2_ff_safety_screen' => 1 ) );
    seed_client();
    $calls = 0;
    $GLOBALS['mail_fails'] = function () use ( &$calls ) { return ++$calls <= 2; }; // the first two sends (client, practitioner) fail
    HDLV2_Safety_Screen::process( FP, $GLOBALS['TODAY'] );
    tick();
    check( 'S2.14 a success on try two stamps the flag', null !== ( stored_flags()[0]['messaged_at'] ?? null ) );
    check( 'S2.15 and alerts nobody', 0 === count( mails_to( 'ops-a@example.test' ) ) );
    check( 'S2.16 the job is completed and keeps no personal data', 'completed' === ( retry_jobs()[0]->status ?? '' ) && '{}' === ( retry_jobs()[0]->payload ?? '' ) );
    check( 'S2.17 has_flags is untouched by the retry', 1 === (int) $GLOBALS['wpdb']->fp[ FP ]->has_flags );

    // B2 (plan 106 R2a) — the send throws inside the retry (a mail plugin that raises): each try still counts as a failed
    // one; the copy is kept for the next try, and the last try sends the alert and keeps no personal data.
    fresh( array( 'hdlv2_ff_safety_screen' => 1 ) );
    seed_client();
    $sends = 0;
    $GLOBALS['mail_fails'] = function ( $to ) use ( &$sends ) {
        if ( ! in_array( $to, array( 'client901@example.test', 'owner@example.test' ), true ) ) return false;
        if ( ++$sends <= 2 ) return true; // the first send fails plainly, so one retry is queued
        throw new RuntimeException( 'mail transport down' );
    };
    HDLV2_Safety_Screen::process( FP, $GLOBALS['TODAY'] );
    tick();
    $j = retry_jobs()[0] ?? null;
    check( 'S2.17a a throw on try two: the job waits for try three, keeping its copy', $j && 'pending' === $j->status && '{}' !== $j->payload && false !== strpos( (string) $j->payload, 'client901@' ) );
    check( 'S2.17b and no alert yet', 0 === count( mails_to( 'ops-a@example.test' ) ) );
    tick();
    $j = retry_jobs()[0] ?? null;
    check( 'S2.17c a throw on the last try: the job ends', $j && 'failed' === $j->status );
    check( 'S2.17d the last try sends exactly one alert', 1 === count( mails_to( 'ops-a@example.test' ) ) );
    check( 'S2.17e the job keeps no personal data once it has ended', $j && '{}' === $j->payload );

    // B3 (plan 106 R2a, second review) — the whole mail system throws on the retries, the alert's letter too: the job
    // still ends with no personal data.
    fresh( array( 'hdlv2_ff_safety_screen' => 1 ) );
    seed_client();
    $sends = 0;
    $GLOBALS['mail_fails'] = function () use ( &$sends ) {
        if ( ++$sends <= 2 ) return true;
        throw new RuntimeException( 'mail transport down' );
    };
    HDLV2_Safety_Screen::process( FP, $GLOBALS['TODAY'] );
    tick();
    tick();
    $j = retry_jobs()[0] ?? null;
    check( 'S2.17f every send throws, the alert too: the job ends', $j && 'failed' === $j->status );
    check( 'S2.17g and keeps no personal data', $j && '{}' === $j->payload );
    $GLOBALS['mail_fails'] = null;

    // C — the two letters are retried independently.
    fresh( array( 'hdlv2_ff_safety_screen' => 1 ) );
    seed_client();
    $prac_calls = 0;
    $GLOBALS['mail_fails'] = function ( $to ) use ( &$prac_calls ) { return 'owner@example.test' === $to && ++$prac_calls <= 1; };
    HDLV2_Safety_Screen::process( FP, $GLOBALS['TODAY'] );
    tick();
    check( 'S2.18 the client letter that went through is not sent again', 1 === count( mails_to( 'client901@example.test' ) ) );
    check( 'S2.19 the practitioner letter that failed is sent again', 2 === count( mails_to( 'owner@example.test' ) ) );

    // D — the same failure reported twice queues one job.
    fresh();
    seed_client();
    $GLOBALS['mail_fails'] = function () { return true; };
    $row  = $GLOBALS['wpdb']->get_row( 'SELECT * FROM wp_hdlv2_form_progress WHERE id = ' . FP );
    $flag = ticks( $GLOBALS['TODAY'] );
    $m1 = $flag; HDLV2_Flags_Store::notify( $row, $flag, $m1 );
    $m2 = $flag; HDLV2_Flags_Store::notify( $row, $flag, $m2 );
    check( 'S2.20 one job per client and flag set (no double)', 1 === count( retry_jobs() ) );

    // E — the public widget path (no record yet): retried, nothing to stamp, no error.
    fresh( array( 'hdlv2_ff_safety_screen' => 1 ) );
    $calls = 0;
    $GLOBALS['mail_fails'] = function () use ( &$calls ) { return ++$calls <= 2; };
    $stamped = HDLV2_Safety_Screen::process_lead( array( 'client_email' => 'lead@example.test', 'client_name' => 'E2E 1211 F2', 'practitioner_user_id' => OWNER ), $GLOBALS['TODAY'] );
    $j = retry_jobs()[0] ?? null;
    check( 'S2.21 a failed public-lead letter queues a retry with no record id', $j && empty( $j->reference_id ) );
    check( 'S2.22 the carrier the lead keeps is unstamped', unstamped( $stamped[0] ?? null ) );
    tick();
    check( 'S2.23 the retry sends the lead letter and the practitioner letter', 2 === count( mails_to( 'lead@example.test' ) ) && 2 === count( mails_to( 'owner@example.test' ) ) && 'completed' === ( retry_jobs()[0]->status ?? '' ) );

    // F — a crisis tick: the alert says crisis, never the words.
    fresh( array( 'hdlv2_ff_safety_screen' => 1 ) );
    seed_client();
    $GLOBALS['mail_fails'] = function ( $to ) { return 'client901@example.test' === $to; };
    HDLV2_Safety_Screen::process( FP, array( 'mh' => array( 'self_harm' ) ) );
    tick(); tick();
    $a = mails_to( 'ops-a@example.test' )[0] ?? array( 'subject' => '', 'body' => '' );
    $def = HDLV2_Safety_Screen::MH_FLAGS['self_harm'];
    check( 'S2.24 a crisis letter that never goes: one alert, level "crisis", no words of the tick',
        1 === count( mails_to( 'ops-a@example.test' ) ) && false !== stripos( $a['body'], 'crisis' ) && false === stripos( $a['body'], $def['label'] ) );
    check( 'S2.25 the alert lists only the letter that failed (the client\'s)', false !== strpos( $a['body'], "client's letter" ) && false === strpos( $a['body'], "practitioner's letter" ) );
    $src = file_get_contents( $GLOBALS['ROOT'] . 'includes/privacy/class-hdlv2-privacy-eraser.php' );
    check( 'S2.26 the eraser finds a retry job by its record', 1 === preg_match( "/'flag_notify_retry'\\s*=>\\s*'progress'/", $src ) );
} );

// ════════════════════════════════════════════════════════════════════
section( 'S3 "Mark as handled", behind hdlv2_ff_flag_handled', function () {
    $r = route( '/flags-handled' );
    check( 'S3.0 the route is registered (POST, owner-checked)', $r && 'POST' === $r['methods'] && is_callable( $r['permission_callback'] ) );
    if ( ! $r ) return;
    $flags = ticks( $GLOBALS['TODAY'] );
    $call  = function ( $uid, $params ) use ( $r ) {
        $GLOBALS['current_user_id'] = $uid;
        $req = new FakeRequest( $params + array( 'progress_id' => FP ) );
        if ( ! call_user_func( $r['permission_callback'], $req ) ) return new WP_Error( 'rest_forbidden', 'no', array( 'status' => 403 ) );
        return call_user_func( $r['callback'], $req );
    };

    // Switch off: as today.
    fresh();
    seed_client( $flags );
    $res = $call( OWNER, array( 'note' => 'Called her', 'signatures' => sigs( $flags ) ) );
    check( 'S3.1 switch off: the route refuses and writes nothing', 404 === http_status( $res ) && empty( stored_flags()[0]['handled_at'] ) );
    check( 'S3.2 switch off: the flagged client needs attention (as today)', 'needs_attention' === status_of_client() );
    check( 'S3.3 switch off: not in the consultation list (as today)', ! in_consult_list() );

    // Switch on.
    fresh( array( 'hdlv2_ff_flag_handled' => 1 ) );
    seed_client( $flags );
    check( 'S3.4 switch on, open flag: needs attention', 'needs_attention' === status_of_client() );
    check( 'S3.5 a signed-in stranger is refused', 403 === http_status( $call( STRANGER, array( 'note' => 'x', 'signatures' => sigs( $flags ) ) ) ) );
    check( 'S3.6 another practitioner is refused', 403 === http_status( $call( OTHER, array( 'note' => 'x', 'signatures' => sigs( $flags ) ) ) ) );
    check( 'S3.7 nobody signed in is refused', 403 === http_status( $call( 0, array( 'note' => 'x', 'signatures' => sigs( $flags ) ) ) ) );
    check( 'S3.8 an empty note is refused', 400 === http_status( $call( OWNER, array( 'note' => "  \n ", 'signatures' => sigs( $flags ) ) ) ) );
    check( 'S3.9 a 501-character note is refused', 400 === http_status( $call( OWNER, array( 'note' => str_repeat( 'a', 501 ), 'signatures' => sigs( $flags ) ) ) ) );
    check( 'S3.10 no signature list is refused', 400 === http_status( $call( OWNER, array( 'note' => 'x' ) ) ) );
    check( 'S3.11 a malformed signature is refused', 400 === http_status( $call( OWNER, array( 'note' => 'x', 'signatures' => array( "' OR 1=1" ) ) ) ) );
    check( 'S3.12 nothing was written by the refusals', empty( stored_flags()[0]['handled_at'] ) );

    $GLOBALS['wpdb']->race = function ( $db ) { $db->fp[ FP ]->updated_at = 'touched'; }; // a write elsewhere that leaves the flags alone
    $note = '  <b>Phoned</b> her & said "see your GP" — BP < 140  ';
    $res  = $call( OWNER, array( 'note' => $note . str_repeat( ' ', 3 ), 'signatures' => sigs( $flags ) ) );
    $f    = stored_flags()[0] ?? array();
    check( 'S3.13 the owner marks it: 200', 200 === http_status( $res ) );
    check( 'S3.14 who, when and the note are stored (tags out, text kept, trimmed)',
        OWNER === (int) ( $f['handled_by'] ?? 0 ) && 'Prac Owner' === ( $f['handled_by_name'] ?? '' ) && ! empty( $f['handled_at'] )
        && 'Phoned her & said "see your GP" — BP < 140' === ( $f['handled_note'] ?? '' ) );
    check( 'S3.15 a 500-character note is accepted', 200 === http_status( ( function () use ( $call ) {
        global $wpdb; $fl = ticks( array( 'symptoms' => array( 'new_lump' ) ) ); $wpdb->fp[ FP ]->flags = json_encode( array_merge( stored_flags(), $fl ) );
        return $call( OWNER, array( 'note' => str_repeat( 'b', 500 ), 'signatures' => sigs( $fl ) ) );
    } )() ) );
    check( 'S3.16 the response carries the flags for the panel', is_array( payload_of( $res )['flags'] ?? null ) );
    check( 'S3.17 has_flags stays 1 (the history mark)', 1 === (int) $GLOBALS['wpdb']->fp[ FP ]->has_flags );
    check( 'S3.18 every flag handled: the status goes back to the work state', 'awaiting_consult' === status_of_client() );
    check( 'S3.19 the client is in the consultation list again', in_consult_list() );

    $GLOBALS['live'] = true;
    $GLOBALS['mails'] = array();
    HDLV2_Checkin::get_instance()->run_inactivity_sweep();
    check( 'S3.20 the weekly "Attention Required" letter stops', 0 === count( mails_to( 'owner@example.test' ) ) );

    // A new flag (new signature) is open again, and the old mark stays.
    global $wpdb;
    $new = ticks( array( 'symptoms' => array( 'chest_pain' ) ) );
    $wpdb->fp[ FP ]->flags = json_encode( array_merge( stored_flags(), $new ) );
    check( 'S3.21 a new signature reopens: needs attention', 'needs_attention' === status_of_client() );
    check( 'S3.22 the earlier marks are kept', ! empty( stored_flags()[0]['handled_at'] ) );
    HDLV2_Checkin::get_instance()->run_inactivity_sweep();
    check( 'S3.23 and the weekly letter comes back for it', 1 === count( mails_to( 'owner@example.test' ) ) );

    // Marks only what the practitioner saw; a flag that lands while saving stays open.
    $seen = sigs( $new );
    $late = ticks( array( 'symptoms' => array( 'bleeding' ) ) );
    $wpdb->race = function ( $db ) use ( $late ) {
        $cur = json_decode( $db->fp[ FP ]->flags, true );
        $db->fp[ FP ]->flags = json_encode( array_merge( $cur, $late ) );
    };
    $res = $call( OWNER, array( 'note' => 'Booked a call', 'signatures' => $seen ) );
    $by  = array();
    foreach ( stored_flags() as $fl ) { $by[ $fl['signature'] ] = $fl; }
    check( 'S3.24 a flag written during the save is kept (no lost write)', isset( $by[ $late[0]['signature'] ] ) );
    check( 'S3.25 and it stays open: only the flags on screen are marked', 200 === http_status( $res ) && ! empty( $by[ $new[0]['signature'] ]['handled_at'] ) && empty( $by[ $late[0]['signature'] ]['handled_at'] ) );
    check( 'S3.26 so the client still needs attention', 'needs_attention' === status_of_client() );

    // An administrator may act, as on the record itself.
    check( 'S3.27 an administrator may mark it (same rule as reading the record)', 200 === http_status( $call( ADMIN, array( 'note' => 'Seen', 'signatures' => sigs( $late ) ) ) ) );
    check( 'S3.28 a second press on handled flags changes nothing and is not an error', 200 === http_status( $call( OWNER, array( 'note' => 'Again', 'signatures' => sigs( $late ) ) ) )
        && 'Seen' === ( array_values( array_filter( stored_flags(), function ( $x ) use ( $late ) { return $x['signature'] === $late[0]['signature']; } ) )[0]['handled_note'] ?? '' ) );

    // Switch back off: as today, marks kept for later.
    unset( $GLOBALS['options']['hdlv2_ff_flag_handled'] );
    check( 'S3.29 switch off again: needs attention, as today', 'needs_attention' === status_of_client() );
    check( 'S3.30 the marks stay in the data', ! empty( stored_flags()[0]['handled_at'] ) );
} );

// ════════════════════════════════════════════════════════════════════
echo "── the panel (node) ──\n";
exec( 'node ' . escapeshellarg( __DIR__ . '/test-panel.mjs' ) . ' 2>&1', $out, $rc );
echo implode( "\n", $out ) . "\n";
check( 'P the panel test passes', 0 === $rc );

echo "\nPASS=$PASS FAIL=$FAIL\n";
echo ( 0 === $FAIL ? "SUITE: PASS\n" : "SUITE: FAIL\n" );
exit( 0 === $FAIL ? 0 : 1 );
