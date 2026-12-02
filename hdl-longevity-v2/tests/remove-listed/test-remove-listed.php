<?php
/**
 * Plan 34: the ops script that takes listed test clients and test leads off one
 * practitioner's lists through the app's own remove and reject, saving each row
 * first so it can be put back.
 *
 * Standalone, no WP, no MySQL, no network. Loads the REAL HDLV2_Client_Status,
 * HDLV2_Widget_Config and HDLV2_Timeline_Links and the REAL script, and runs them
 * against an in-memory SQLite database behind a small $wpdb, so every WHERE the
 * app writes is evaluated as SQL, not matched as text.
 *   php hdl-longevity-v2/tests/remove-listed/test-remove-listed.php
 */

error_reporting( E_ALL & ~E_DEPRECATED );
define( 'ABSPATH', __DIR__ . '/' );
define( 'ARRAY_A', 'ARRAY_A' );

// ── WordPress stand-ins ──────────────────────────────────────────────
$GLOBALS['cu']    = 0;
$GLOBALS['spies'] = array();
$GLOBALS['users'] = array(
    1  => array( 'roles' => array( 'administrator' ), 'email' => 'admin@site.test' ),
    3  => array( 'roles' => array( 'um_practitioner' ), 'email' => 'prac@site.test' ),
    9  => array( 'roles' => array( 'um_practitioner' ), 'email' => 'other@site.test' ),
    7  => array( 'roles' => array( 'um_client' ), 'email' => 'Seven@Site.test ' ),
    8  => array( 'roles' => array( 'um_client' ), 'email' => 'eight@site.test' ),
    10 => array( 'roles' => array( 'um_client' ), 'email' => 'ten@site.test' ),
    11 => array( 'roles' => array( 'um_client' ), 'email' => 'eleven@site.test' ),
    12 => array( 'roles' => array( 'um_client' ), 'email' => 'twelve@site.test' ),
);
$GLOBALS['meta'] = array( 8 => array( 'hdl_stripe_session_id' => 'cs_live_abc' ) );

function absint( $n ) { return abs( (int) $n ); }
function get_current_user_id() { return $GLOBALS['cu']; }
function wp_set_current_user( $id ) { $GLOBALS['cu'] = (int) $id; return get_userdata( $id ); }
function current_time( $t = 'mysql', $gmt = 0 ) { return '2026-12-03 10:00:00'; }
function get_userdata( $id ) {
    $u = $GLOBALS['users'][ (int) $id ] ?? null;
    return $u ? (object) array( 'ID' => (int) $id, 'user_email' => $u['email'], 'roles' => $u['roles'] ) : false;
}
function user_can( $id, $cap ) { $u = $GLOBALS['users'][ (int) $id ] ?? null; return $u && in_array( 'administrator', $u['roles'], true ); }
function get_user_meta( $id, $key, $single = false ) { return $GLOBALS['meta'][ (int) $id ][ $key ] ?? ''; }
function get_option( $k, $d = false ) { return 'hdlv2_db_version' === $k ? '3.37' : $d; }
function esc_sql( $s ) { return str_replace( "'", "''", $s ); }
function rest_ensure_response( $d ) { return $d instanceof WP_Error || $d instanceof WP_REST_Response ? $d : new WP_REST_Response( $d ); }
class WP_REST_Response { // as WordPress: the app's handlers return this object, not an array
    private $data;
    public function __construct( $d = null ) { $this->data = $d; }
    public function get_data() { return $this->data; }
}
function is_wp_error( $x ) { return $x instanceof WP_Error; }
function wp_json_encode( $d, $o = 0 ) { return json_encode( $d, $o ); }
function add_action( ...$a ) {}
function apply_filters( $tag, $v ) { return $v; }
function do_action( $tag, ...$a ) { $GLOBALS['spies'][] = "do_action:$tag"; }
function wp_mail( ...$a ) { $GLOBALS['spies'][] = 'wp_mail'; return true; }
function wp_remote_post( ...$a ) { $GLOBALS['spies'][] = 'wp_remote_post'; return true; }
function wp_remote_get( ...$a ) { $GLOBALS['spies'][] = 'wp_remote_get'; return true; }
function wp_remote_request( ...$a ) { $GLOBALS['spies'][] = 'wp_remote_request'; return true; }
function wp_safe_remote_post( ...$a ) { $GLOBALS['spies'][] = 'wp_safe_remote_post'; return true; }
class WP_Error {
    public $code;
    public function __construct( $code = '', $msg = '', $data = null ) { $this->code = $code; }
    public function get_error_code() { return $this->code; }
}
class WP_REST_Request implements ArrayAccess {
    private $url = array(); private $body = '';
    public function __construct( $method = '', $route = '' ) {}
    public function set_url_params( $p ) { $this->url = $p; }
    public function set_header( $k, $v ) {}
    public function set_body( $b ) { $this->body = $b; }
    public function get_json_params() { return json_decode( $this->body, true ); }
    public function offsetExists( $k ): bool { return isset( $this->url[ $k ] ); }
    public function offsetGet( $k ): mixed { return $this->url[ $k ] ?? null; }
    public function offsetSet( $k, $v ): void { $this->url[ $k ] = $v; }
    public function offsetUnset( $k ): void { unset( $this->url[ $k ] ); }
}

// ── $wpdb over SQLite ────────────────────────────────────────────────
class SqliteWpdb {
    public $prefix = 'wp_';
    public $last_error = '';
    public $insert_id = 0;
    public $log = array();
    public $errors = array(); // every SQL error, simulated or real
    public $fail_on = null;   // a regex: a matching statement fails, as a MySQL error would
    public $before_write = null;
    public $throw_on = null;  // a regex: a matching statement throws, as an unexpected PHP error would
    private $pdo;
    public function __construct() {
        $this->pdo = new PDO( 'sqlite::memory:' );
        $this->pdo->setAttribute( PDO::ATTR_ERRMODE, PDO::ERRMODE_SILENT );
        $this->pdo->sqliteCreateFunction( 'LOWER', 'strtolower', 1 );
    }
    public function prepare( $q, ...$args ) {
        if ( 1 === count( $args ) && is_array( $args[0] ) ) { $args = $args[0]; }
        $pdo = $this->pdo;
        return preg_replace_callback( '/%[sdf]/', function ( $m ) use ( &$args, $pdo ) {
            $a = array_shift( $args );
            return '%s' === $m[0] ? $pdo->quote( (string) $a ) : (string) ( '%d' === $m[0] ? (int) $a : (float) $a );
        }, $q );
    }
    private function sql( $q ) {
        $q = trim( preg_replace( '/\s+/', ' ', $q ) );
        if ( preg_match( "/^SHOW TABLES LIKE '([^']+)'$/i", $q, $m ) ) {
            return "SELECT name FROM sqlite_master WHERE type = 'table' AND name = " . $this->pdo->quote( $m[1] );
        }
        if ( 'START TRANSACTION' === strtoupper( $q ) ) { return 'BEGIN'; }
        // MySQL's UPDATE ... INNER JOIN (the plan-ticks cascade) in SQLite's words.
        if ( preg_match( '/^UPDATE (\w+) t INNER JOIN (\w+) p ON p\.id = t\.flight_plan_id SET (.+) WHERE p\.practitioner_id = (\d+) AND (.+)$/', $q, $m ) ) {
            return "UPDATE {$m[1]} SET " . str_replace( 't.', '', $m[3] ) . ' WHERE ' . str_replace( 't.', '', $m[5] )
                . " AND flight_plan_id IN ( SELECT id FROM {$m[2]} WHERE practitioner_id = {$m[4]} )";
        }
        return $q;
    }
    private function run( $q ) {
        $this->last_error = '';
        $q = $this->sql( $q );
        $this->log[] = $q;
        $write = (bool) preg_match( '/^(UPDATE|DELETE|INSERT)/i', $q );
        if ( $write && $this->before_write ) { call_user_func( $this->before_write, $q ); }
        if ( $this->throw_on && preg_match( $this->throw_on, $q ) ) { throw new Error( 'simulated crash' ); }
        if ( $this->fail_on && preg_match( $this->fail_on, $q ) ) { $this->last_error = 'simulated failure'; $this->errors[] = $q; return false; }
        $st = $this->pdo->query( $q );
        if ( ! $st ) { $this->last_error = $this->pdo->errorInfo()[2]; $this->errors[] = $this->last_error . ' | ' . $q; return false; }
        return $st;
    }
    public function query( $q ) {
        $st = $this->run( $q );
        if ( ! $st ) { return false; }
        $this->insert_id = (int) $this->pdo->lastInsertId();
        return preg_match( '/^(UPDATE|DELETE|INSERT)/i', ltrim( $q ) ) ? $st->rowCount() : true;
    }
    public function get_results( $q, $out = 'OBJECT' ) {
        $st = $this->run( $q );
        if ( ! $st ) { return null; }
        $rows = $st->fetchAll( PDO::FETCH_ASSOC );
        return 'ARRAY_A' === $out ? $rows : array_map( function ( $r ) { return (object) $r; }, $rows );
    }
    public function get_row( $q, $out = 'OBJECT' ) { $r = $this->get_results( $q, $out ); return $r ? $r[0] : null; }
    public function get_var( $q ) { $r = $this->get_results( $q, 'ARRAY_A' ); return $r ? reset( $r[0] ) : null; }
    private function where( $w ) {
        $parts = array();
        foreach ( $w as $k => $v ) { $parts[] = null === $v ? "$k IS NULL" : "$k = " . $this->pdo->quote( (string) $v ); }
        return implode( ' AND ', $parts );
    }
    private function sets( $d ) {
        $parts = array();
        foreach ( $d as $k => $v ) { $parts[] = "$k = " . ( null === $v ? 'NULL' : $this->pdo->quote( (string) $v ) ); }
        return implode( ', ', $parts );
    }
    public function update( $t, $data, $where, $f = null, $wf = null ) { return $this->query( "UPDATE $t SET " . $this->sets( $data ) . ' WHERE ' . $this->where( $where ) ); }
    public function insert( $t, $data, $f = null ) {
        $vals = array_map( function ( $v ) { return null === $v ? 'NULL' : $this->pdo->quote( (string) $v ); }, array_values( $data ) );
        return $this->query( "INSERT INTO $t (" . implode( ', ', array_keys( $data ) ) . ') VALUES (' . implode( ', ', $vals ) . ')' );
    }
    public function exec( $sql ) { $this->pdo->exec( $sql ); }
    /** Every row of every table, for before/after comparisons. */
    public function dump() {
        $out = array();
        foreach ( $this->pdo->query( "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name" )->fetchAll( PDO::FETCH_COLUMN ) as $t ) {
            foreach ( $this->pdo->query( "SELECT * FROM $t ORDER BY id" )->fetchAll( PDO::FETCH_ASSOC ) as $row ) {
                $out[ $t ][ $row['id'] ] = $row;
            }
        }
        return $out;
    }
}

/**
 * The world: practitioner 3 with clients 7 (full record), 8 (a live Stripe reference),
 * 11 (already removed) and 12; practitioner 9 with client 10. Leads: 50, 51 pending
 * (3), 52 pending (9), 53 confirmed (3), 54 rejected (3), 55 pending (3) with a paid ticket.
 */
function world() {
    $db = new SqliteWpdb();
    $h  = function ( $e ) { return hash( 'sha256', strtolower( trim( $e ) ) ); };
    $db->exec( "
        CREATE TABLE wp_hdlv2_form_progress ( id INTEGER PRIMARY KEY, practitioner_user_id INT, client_user_id INT, deleted_at TEXT, deleted_by INT );
        CREATE TABLE wp_health_tracker_practitioner_clients ( id INTEGER PRIMARY KEY, practitioner_user_id INT, client_email_hash TEXT, deleted_at TEXT, deleted_by INT );
        CREATE TABLE wp_hdlv2_checkins ( id INTEGER PRIMARY KEY, practitioner_id INT, client_id INT, deleted_at TEXT, deleted_by INT );
        CREATE TABLE wp_hdlv2_timeline ( id INTEGER PRIMARY KEY, practitioner_id INT, client_id INT, deleted_at TEXT, deleted_by INT );
        CREATE TABLE wp_hdlv2_flight_plans ( id INTEGER PRIMARY KEY, practitioner_id INT, client_id INT, deleted_at TEXT, deleted_by INT );
        CREATE TABLE wp_hdlv2_monthly_summaries ( id INTEGER PRIMARY KEY, practitioner_id INT, client_id INT, deleted_at TEXT, deleted_by INT );
        CREATE TABLE wp_hdlv2_flight_plan_ticks ( id INTEGER PRIMARY KEY, flight_plan_id INT, client_id INT, deleted_at TEXT, deleted_by INT );
        CREATE TABLE wp_hdlv2_flight_cycles ( id INTEGER PRIMARY KEY, practitioner_id INT, client_id INT, status TEXT, closed_at TEXT );
        CREATE TABLE wp_hdlv2_timeline_packs ( id INTEGER PRIMARY KEY, owner_progress_id INT, status TEXT, ended_at TEXT, updated_at TEXT );
        CREATE TABLE wp_hdlv2_timeline_links ( id INTEGER PRIMARY KEY, owner_progress_id INT, lead_id INT, label TEXT, relationship TEXT, status TEXT );
        CREATE TABLE wp_hdlv2_widget_invites ( id INTEGER PRIMARY KEY, practitioner_id INT, client_email TEXT, status TEXT, source TEXT, external_ref TEXT, timeline_paid_ref TEXT );
        CREATE TABLE wp_hdlv2_widget_leads ( id INTEGER PRIMARY KEY, practitioner_user_id INT, visitor_email TEXT, status TEXT, rejected_at TEXT );
    " );
    $db->exec( "
        INSERT INTO wp_hdlv2_form_progress VALUES (106,3,7,'2026-09-01 00:00:00',3),(100,3,7,NULL,NULL),(101,3,8,NULL,NULL),(102,9,10,NULL,NULL),(103,3,11,'2026-11-01 00:00:00',3),(104,3,12,NULL,NULL),(105,9,7,NULL,NULL);
        INSERT INTO wp_health_tracker_practitioner_clients VALUES (200,3,'" . $h( 'seven@site.test' ) . "',NULL,NULL),(201,9,'" . $h( 'seven@site.test' ) . "',NULL,NULL),(202,3,'" . $h( 'eight@site.test' ) . "',NULL,NULL),(203,3,'" . $h( 'seven@site.test' ) . "','2026-09-01 00:00:00',3);
        INSERT INTO wp_hdlv2_checkins VALUES (300,3,7,NULL,NULL),(301,9,7,NULL,NULL),(302,3,7,'2026-09-01 00:00:00',3);
        INSERT INTO wp_hdlv2_timeline VALUES (310,3,7,NULL,NULL),(311,3,7,'2026-10-01 00:00:00',3),(312,3,8,NULL,NULL);
        INSERT INTO wp_hdlv2_flight_plans VALUES (320,3,7,NULL,NULL),(321,9,7,NULL,NULL),(322,3,7,'2026-09-01 00:00:00',3);
        INSERT INTO wp_hdlv2_monthly_summaries VALUES (330,3,7,NULL,NULL),(331,3,7,'2026-09-01 00:00:00',3);
        INSERT INTO wp_hdlv2_flight_plan_ticks VALUES (340,320,7,NULL,NULL),(341,321,7,NULL,NULL),(342,320,7,'2026-09-01 00:00:00',3);
        INSERT INTO wp_hdlv2_flight_cycles VALUES (350,3,7,'active',NULL),(351,9,7,'active',NULL),(352,3,7,'closed','2026-09-01 00:00:00');
        INSERT INTO wp_hdlv2_timeline_packs VALUES (360,100,'active',NULL,'2026-11-20 00:00:00'),(361,102,'active',NULL,'2026-11-20 00:00:00'),(362,100,'ended','2026-09-01 00:00:00','2026-09-01 00:00:00');
        INSERT INTO wp_hdlv2_timeline_links VALUES (370,100,NULL,'Mum','parent','accepted'),(371,102,NULL,'Son','child','invited');
        INSERT INTO wp_hdlv2_widget_invites VALUES
            (380,3,'seven@site.test','pending','widget',NULL,NULL),
            (381,3,'seven@site.test','completed','full_report','manual:1',NULL),
            (382,3,'seven@site.test','completed','paid_stage1','manual:2',NULL),
            (383,9,'seven@site.test','pending','widget',NULL,NULL),
            (384,3,'eight@site.test','opened','full_report','cs_live_x',NULL),
            (385,3,'fiftyfive@site.test','pending','full_report','cs_live_y',NULL),
            (386,3,'seven@site.test','pending','challenge',NULL,NULL),
            (387,3,'seven@site.test','pending','paid_stage1','manual:3',NULL),
            (388,3,'seven@site.test','revoked','widget',NULL,NULL),
            (389,3,'seven@site.test','completed','widget',NULL,NULL);
        INSERT INTO wp_hdlv2_widget_leads VALUES
            (50,3,'fifty@site.test','pending',NULL),(51,3,'fiftyone@site.test','pending',NULL),(52,9,'fiftytwo@site.test','pending',NULL),
            (53,3,'fiftythree@site.test','confirmed',NULL),(54,3,'fiftyfour@site.test','rejected','2026-11-02 00:00:00'),(55,3,'fiftyfive@site.test','pending',NULL);
    " );
    $GLOBALS['wpdb'] = $db;
    $GLOBALS['cu']   = 0;
    return $db;
}

require dirname( __DIR__, 2 ) . '/includes/sprint-2c/class-hdlv2-timeline-links.php';
require dirname( __DIR__, 2 ) . '/includes/sprint-4/class-hdlv2-client-status.php';
require dirname( __DIR__, 2 ) . '/includes/sprint-1/class-hdlv2-widget-config.php';
$script = dirname( __DIR__, 3 ) . '/scripts/lab-server/remove-listed-clients.php';
if ( is_file( $script ) ) { require $script; }

$pass = 0;
$fail = 0;
function ok( $name, $cond ) {
    global $pass, $fail;
    echo ( $cond ? 'PASS' : 'FAIL' ) . " | $name\n";
    $cond ? $pass++ : $fail++;
}

$tmp = sys_get_temp_dir() . '/plan34-test-' . getmypid();
@mkdir( $tmp . '/lists', 0700, true );
@mkdir( $tmp . '/saves', 0700, true );
function a_list( $name, $body ) {
    global $tmp;
    $f = "$tmp/lists/$name";
    file_put_contents( $f, $body );
    return $f;
}
/** Run the script as root would through wp eval-file; returns ['ok', 'lines', 'stamp']. */
function go( array $args ) {
    global $tmp;
    if ( ! class_exists( 'HDLV2_Remove_Listed' ) ) { return array( 'ok' => null, 'lines' => array( 'script missing' ), 'stamp' => null ); }
    if ( in_array( 'go', $args, true ) ) { // a stamp is one second wide: two runs in one second share it, and the script refuses the second
        $s = time();
        while ( time() === $s ) { usleep( 50000 ); }
    }
    return ( new HDLV2_Remove_Listed( "$tmp/saves", "$tmp/lists/" ) )->run( $args );
}
function args( $list, $extra = array(), $sha = null ) {
    return array_merge( array( 'practitioner=3', "list=$list", 'sha256=' . ( $sha ?? hash_file( 'sha256', $list ) ), 'protect=90-95,8' ), $extra );
}
function said( $r, $s ) { return false !== strpos( implode( "\n", $r['lines'] ), $s ); }
function status_of( $db, $t, $id, $col = 'status' ) { return $db->get_var( "SELECT $col FROM $t WHERE id = $id" ); }
function saves() { global $tmp; return glob( "$tmp/saves/*" ); }

$both = a_list( 'both.tsv', "client\t7\nlead\t50\n" );

// ── 1. A dry run writes nothing ──
$db = world(); $before = $db->dump();
$r  = go( args( $both ) );
ok( '1 dry run: ends well and says what it would do', true === $r['ok'] && said( $r, 'client 7: would remove' ) && said( $r, 'lead 50: would reject' ) );
ok( '1 dry run: no row of any table changed', $before === $db->dump() );
ok( '1 dry run: no save folder made', ! saves() );

// ── 2. A real run changes only the listed rows ──
$db = world(); $before = $db->dump(); $db->log = array();
$seen_saved = array();
$db->before_write = function ( $q ) use ( &$seen_saved ) {
    global $tmp;
    $seen_saved[] = (bool) glob( "$tmp/saves/plan34-*/client-7.json" ) || (bool) glob( "$tmp/saves/plan34-*/lead-50.json" );
};
$r     = go( args( $both, array( 'go' ) ) );
$after = $db->dump();
$db->before_write = null;
ok( '2 go: ends well, prints the put-back stamp', true === $r['ok'] && $r['stamp'] && said( $r, 'putback=' . $r['stamp'] ) );
ok( '2 go: client 7\'s own form row is stamped by the practitioner', '2026-12-03 10:00:00' === status_of( $db, 'wp_hdlv2_form_progress', 100, 'deleted_at' ) && 3 === (int) status_of( $db, 'wp_hdlv2_form_progress', 100, 'deleted_by' ) );
ok( '2 go: lead 50 rejected', 'rejected' === status_of( $db, 'wp_hdlv2_widget_leads', 50 ) );
$changed = array();
foreach ( $before as $t => $rows ) {
    foreach ( $rows as $id => $row ) {
        if ( ( $after[ $t ][ $id ] ?? null ) !== $row ) { $changed[] = substr( $t, 3 ) . ':' . $id; }
    }
}
sort( $changed );
$expect = array( 'hdlv2_checkins:300', 'hdlv2_flight_cycles:350', 'hdlv2_flight_plan_ticks:340', 'hdlv2_flight_plans:320', 'hdlv2_form_progress:100',
    'hdlv2_monthly_summaries:330', 'hdlv2_timeline:310', 'hdlv2_timeline_links:370', 'hdlv2_timeline_packs:360', 'hdlv2_widget_invites:380',
    'hdlv2_widget_invites:381', 'hdlv2_widget_leads:50', 'health_tracker_practitioner_clients:200' );
sort( $expect );
ok( '2 go: exactly client 7\'s rows under practitioner 3 and lead 50 changed, nothing else', $expect === $changed );
ok( '2 go: no SQL error anywhere in the run (a write to a table the app gained would show here)', array() === $db->errors );
$unsaved = array();
foreach ( $db->log as $q ) {
    if ( preg_match( '/^(?:UPDATE|DELETE FROM|INSERT INTO)\s+wp_(\w+)/', $q, $m ) && ! in_array( $m[1], HDLV2_Remove_Listed::TABLES, true ) ) { $unsaved[] = $m[1]; }
}
ok( '2 go: every table the app wrote is one the script saves', array() === $unsaved );
ok( '2 go: practitioner 9\'s rows of the same person untouched', 'pending' === status_of( $db, 'wp_hdlv2_widget_invites', 383 ) && null === status_of( $db, 'wp_hdlv2_form_progress', 105, 'deleted_at' ) );

// ── 5. Every row's before-state is saved before its write ──
ok( '5 every write came after its row was saved', $seen_saved && ! in_array( false, $seen_saved, true ) );
$dir   = $r['stamp'] ? "$tmp/saves/plan34-{$r['stamp']}" : '';
$saved = $dir && is_file( "$dir/client-7.json" ) ? json_decode( file_get_contents( "$dir/client-7.json" ), true ) : array();
ok( '5 the client save holds the stamps, the tickets and the timeline link as they were',
    array( array( 'id' => 100, 'deleted_at' => null, 'deleted_by' => null ) ) == ( $saved['tables']['hdlv2_form_progress'] ?? null )
    && 2 === count( $saved['tables']['hdlv2_widget_invites'] ?? array() )
    && 'Mum' === ( $saved['tables']['hdlv2_timeline_links'][0]['label'] ?? null ) );
$lead = $dir && is_file( "$dir/lead-50.json" ) ? json_decode( file_get_contents( "$dir/lead-50.json" ), true ) : array();
ok( '5 the lead save holds its status', 'pending' === ( $lead['tables']['hdlv2_widget_leads'][0]['status'] ?? null ) );
ok( '5 the save folder and files are private to their owner', $dir && 0700 === ( fileperms( $dir ) & 0777 ) && 0600 === ( fileperms( "$dir/client-7.json" ) & 0777 ) );

// ── 6. The put-back returns every saved row ──
$p = go( args( $both, array( 'putback=' . $r['stamp'] ) ) );
ok( '6 put-back ends well', true === $p['ok'] && said( $p, 'client 7: put back' ) && said( $p, 'lead 50: put back' ) );
ok( '6 put-back: every table equals its state before the run (stamps, lead, tickets, blocks, pack, timeline link re-inserted)', $before === $db->dump() );

// ── 6b. Put-back leaves alone a row that changed since the removal ──
$q = go( args( $both, array( 'putback=' . $r['stamp'] ) ) );
ok( '6b re-running the put-back writes nothing (both rows skipped)',
    true === $q['ok'] && said( $q, 'client 7: a live record exists now' ) && said( $q, 'lead 50: no longer rejected' ) && $before === $db->dump() );
$db = world();
$r2 = go( args( $both, array( 'go' ) ) );
$db->query( 'INSERT INTO wp_hdlv2_form_progress VALUES (107,3,7,NULL,NULL)' ); // invited again since
$q = go( args( $both, array( 'putback=' . $r2['stamp'] ) ) );
ok( '6b client invited again since: its old record is not restored beside the new one, the lead still comes back',
    true === $q['ok'] && said( $q, 'client 7: a live record exists now' ) && null !== status_of( $db, 'wp_hdlv2_form_progress', 100, 'deleted_at' )
    && 'pending' === status_of( $db, 'wp_hdlv2_widget_leads', 50 ) );

// ── 2b. A cascade write that fails is not reported as removed ──
$db = world();
$db->fail_on = "/^UPDATE wp_hdlv2_widget_invites SET status = 'revoked'/";
$r3 = go( args( $both, array( 'go' ) ) );
$db->fail_on = null;
ok( '2b the ticket revoke fails: the run stops at client 7, names the table left, prints the stamp, the lead untouched',
    false === $r3['ok'] && said( $r3, 'stopped at client 7:' ) && said( $r3, 'widget_invites' ) && said( $r3, 'putback=' . $r3['stamp'] )
    && 'pending' === status_of( $db, 'wp_hdlv2_widget_leads', 50 ) );

// ── 3. An id not owned by the practitioner is refused ──
$db = world(); $before = $db->dump();
$r  = go( args( a_list( 'foreign.tsv', "client\t7\nclient\t10\n" ), array( 'go' ) ) );
ok( '3 another practitioner\'s client refused, the whole list stops before any write', false === $r['ok'] && said( $r, 'stopped at client 10' ) && $before === $db->dump() );
$r = go( args( a_list( 'foreign-lead.tsv', "lead\t52\n" ), array( 'go' ) ) );
ok( '3 another practitioner\'s lead refused', false === $r['ok'] && said( $r, 'stopped at lead 52' ) && $before === $db->dump() );
$r = go( args( a_list( 'confirmed.tsv', "lead\t53\n" ), array( 'go' ) ) );
ok( '3 a confirmed lead is not rejected', false === $r['ok'] && said( $r, 'stopped at lead 53' ) && $before === $db->dump() );
$r = go( args( a_list( 'protected.tsv', "client\t8\tnamed\n" ), array( 'go' ) ) );
ok( '3 a protected id refused whatever the list says', false === $r['ok'] && said( $r, 'stopped at client 8' ) && $before === $db->dump() );

// ── Live Stripe reference: only with the owner's word on the line ──
$noprot = function ( $list, $extra ) { $a = args( $list, $extra ); $a[3] = 'protect=90-95'; return $a; };
$r = go( $noprot( a_list( 'paid.tsv', "client\t8\n" ), array( 'go' ) ) );
ok( 'S a client with a live Stripe reference refused without "named"', false === $r['ok'] && said( $r, 'stopped at client 8' ) && $before === $db->dump() );
$r = go( $noprot( a_list( 'paid-lead.tsv', "lead\t55\n" ), array( 'go' ) ) );
ok( 'S a lead with a live Stripe ticket refused without "named"', false === $r['ok'] && said( $r, 'stopped at lead 55' ) && $before === $db->dump() );
$r = go( $noprot( a_list( 'paid-named.tsv', "client\t8\tnamed\nlead\t55\tnamed\n" ), array( 'go' ) ) );
ok( 'S with "named" both go', true === $r['ok'] && null !== status_of( $db, 'wp_hdlv2_form_progress', 101, 'deleted_at' ) && 'rejected' === status_of( $db, 'wp_hdlv2_widget_leads', 55 ) );

// ── Rows already off the list are skipped, not written ──
$db = world(); $before = $db->dump();
$r  = go( args( a_list( 'already.tsv', "client\t11\nlead\t54\n" ), array( 'go' ) ) );
ok( 'A already removed client and already rejected lead: skipped, nothing written', true === $r['ok'] && said( $r, 'client 11: already off' ) && said( $r, 'lead 54: already off' ) && $before === $db->dump() );

// ── 4. A list whose hash differs is refused whole ──
$db = world(); $before = $db->dump();
$r  = go( args( $both, array( 'go' ), str_repeat( 'a', 64 ) ) );
ok( '4 wrong sha256: refused, nothing written, no save folder', false === $r['ok'] && said( $r, 'sha256' ) && $before === $db->dump() );
$r = go( args( a_list( 'bad.tsv', "client\t7\nclient 8\n" ), array( 'go' ) ) );
ok( '4 a malformed line refuses the whole list', false === $r['ok'] && $before === $db->dump() );
$r = go( args( a_list( 'dupe.tsv', "client\t7\nclient\t7\n" ), array( 'go' ) ) );
ok( '4 a repeated row refuses the whole list', false === $r['ok'] && $before === $db->dump() );
$r = go( args( a_list( 'long.tsv', implode( '', array_map( function ( $i ) { return "lead\t$i\n"; }, range( 1000, 1060 ) ) ) ), array( 'go' ) ) );
ok( '4 more than 60 rows (the hourly write allowance) refused', false === $r['ok'] && said( $r, '60' ) && $before === $db->dump() );
$outside = sys_get_temp_dir() . '/plan34-outside-' . getmypid() . '.tsv';
file_put_contents( $outside, "client\t7\n" );
$r = go( args( $outside, array( 'go' ) ) );
@unlink( $outside );
ok( '4 a list outside the allowed folder refused', false === $r['ok'] && $before === $db->dump() );
$r = go( array( 'practitioner=3', "list=$both", 'sha256=' . hash_file( 'sha256', $both ), 'go' ) );
ok( '4 no protect= argument: refused', false === $r['ok'] && $before === $db->dump() );
$r = go( array_merge( args( $both ), array( '--go' ) ) );
ok( '4 an unknown argument refused (no silent dry run on a typo)', false === $r['ok'] && $before === $db->dump() );

// ── 7. The run stops at the first error and names the row ──
$db = world();
$db->fail_on = '/^UPDATE wp_hdlv2_form_progress SET deleted_at = .* client_user_id = 12 /';
$r = go( args( a_list( 'stop.tsv', "client\t7\nclient\t12\nlead\t51\n" ), array( 'go' ) ) );
$db->fail_on = null;
ok( '7 stops at client 12 and says so', false === $r['ok'] && said( $r, 'stopped at client 12:' ) );
ok( '7 the row before it was removed, the row after it untouched', null !== status_of( $db, 'wp_hdlv2_form_progress', 100, 'deleted_at' ) && 'pending' === status_of( $db, 'wp_hdlv2_widget_leads', 51 ) );
ok( '7 the stamp to put back what was done is printed', $r['stamp'] && said( $r, 'putback=' . $r['stamp'] ) );

$db = world();
$db->throw_on = '/^UPDATE wp_hdlv2_form_progress SET deleted_at = .* client_user_id = 12 /';
$r = go( args( a_list( 'crash.tsv', "client\t7\nclient\t12\nlead\t51\n" ), array( 'go' ) ) );
$db->throw_on = null;
ok( '7 an unexpected PHP error mid-run: caught, the row named, the stamp printed, the next row untouched',
    false === $r['ok'] && said( $r, 'stopped at client 12:' ) && $r['stamp'] && said( $r, 'putback=' . $r['stamp'] ) && 'pending' === status_of( $db, 'wp_hdlv2_widget_leads', 51 ) );

// ── 8. The acting user is the practitioner, never an administrator ──
$db = world(); $before = $db->dump();
$a  = args( $both, array( 'go' ) ); $a[0] = 'practitioner=1';
$r  = go( $a );
ok( '8 an administrator as the practitioner: refused, nothing written', false === $r['ok'] && $before === $db->dump() );
$a[0] = 'practitioner=7';
ok( '8 a client as the practitioner: refused', false === go( $a )['ok'] && $before === $db->dump() );
$r = go( args( $both, array( 'go' ) ) );
ok( '8 the run acts as the practitioner (deleted_by and the lead write are user 3)', 3 === get_current_user_id() && 3 === (int) status_of( $db, 'wp_hdlv2_form_progress', 100, 'deleted_by' ) );

// ── 9. No mail, webhook or Brevo call is reached ──
ok( '9 no mail, HTTP call or action fired across every run above', array() === $GLOBALS['spies'] );

// ── Output carries ids and counts only ──
ok( 'O no address in any output line', ! preg_match( '/@/', implode( "\n", $r['lines'] ) . implode( "\n", $p['lines'] ?? array() ) ) );

array_map( 'unlink', glob( "$tmp/saves/*/*" ) ?: array() );
array_map( 'rmdir', glob( "$tmp/saves/*" ) ?: array() );
array_map( 'unlink', glob( "$tmp/lists/*" ) ?: array() );
@rmdir( "$tmp/saves" ); @rmdir( "$tmp/lists" ); @rmdir( $tmp );

echo "\n$pass passed, $fail failed\n";
exit( $fail ? 1 : 0 );
