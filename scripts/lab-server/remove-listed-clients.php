<?php
/**
 * Take listed test clients and test leads off one practitioner's lists through the app's own
 * remove (HDLV2_Client_Status::rest_delete_client) and reject (HDLV2_Widget_Config::rest_reject_lead),
 * saving every row each one changes first, so the same list can be put back. Plan 34, 2026-12-03.
 *
 * Run on the server by root, never from a browser. WP-CLI refuses --flags on eval-file, so the
 * arguments are plain words:
 *   wp eval-file remove-listed-clients.php practitioner=<id> list=<file> sha256=<hash> protect=<ids> [go | putback=<stamp>]
 *
 *   (no go, no putback)  dry run: checks every row, prints what would change, writes nothing.
 *   go                   saves each row's before-state, then removes or rejects it; prints the stamp.
 *   putback=<stamp>      returns the listed rows to the state saved under that stamp.
 *
 * List: one row a line, "client<TAB><user id>" or "lead<TAB><lead id>", then "<TAB>named" when the
 * owner has said yes to a row with a live Stripe reference. The file must sit under /root/ and match
 * sha256= exactly. protect= names user ids (1,2,5-9) that are refused whatever the list says.
 * Output carries ids and counts only. Nothing here sends mail, calls Make or Brevo, or deletes an account.
 * The save folders hold the rows as they were, personal data included: root-only, and deleted on the date
 * the plan names once a put-back is no longer wanted.
 */

class HDLV2_Remove_Listed {

    /** One run stays inside what the app lets one practitioner write in an hour (the write tier). */
    const MAX_ROWS = 60;

    /** Tables a save may name, and so the only tables a put-back writes. */
    const TABLES = array(
        'hdlv2_form_progress', 'health_tracker_practitioner_clients', 'hdlv2_checkins', 'hdlv2_timeline',
        'hdlv2_flight_plans', 'hdlv2_monthly_summaries', 'hdlv2_flight_plan_ticks', 'hdlv2_flight_cycles',
        'hdlv2_timeline_packs', 'hdlv2_timeline_links', 'hdlv2_widget_invites', 'hdlv2_widget_leads',
    );

    private $save_root;
    private $list_root;
    private $lines = array();

    public function __construct( $save_root = '/root/live-backups', $list_root = '/root/' ) {
        $this->save_root = rtrim( $save_root, '/' );
        $this->list_root = rtrim( $list_root, '/' ) . '/';
    }

    /** @return array { ok: bool, lines: string[], stamp: string|null } */
    public function run( array $argv ) {
        $this->lines = array();
        $stamp       = null;
        $current     = null;
        try {
            $a    = $this->parse_args( $argv );
            $rows = $this->read_list( $a['list'], $a['sha256'] );
            $p    = $this->act_as_practitioner( $a['practitioner'] );
            $this->say( sprintf( 'practitioner %d, list %d rows, sha256 matches', $p, count( $rows ) ) );

            if ( null !== $a['putback'] ) {
                $this->putback( $p, $a['putback'], $rows );
                return array( 'ok' => true, 'lines' => $this->lines, 'stamp' => $a['putback'] );
            }

            // Every row is checked before anything is written: a bad row stops the whole list.
            $todo = array();
            foreach ( $rows as $row ) {
                if ( 'todo' === $this->check_row( $p, $row, $a['protect'] ) ) {
                    $todo[] = $row;
                    if ( ! $a['go'] ) {
                        $this->say( sprintf( '%s %d: would %s (%s)', $row['kind'], $row['id'], 'client' === $row['kind'] ? 'remove' : 'reject', $this->counts( $this->rows_changed( $p, $row ) ) ) );
                    }
                } else {
                    $this->say( sprintf( '%s %d: already off the list, skipped', $row['kind'], $row['id'] ) );
                }
            }
            $skipped = count( $rows ) - count( $todo );
            if ( ! $a['go'] ) {
                $this->say( sprintf( 'dry run: %d to take off, %d already off; nothing written', count( $todo ), $skipped ) );
                return array( 'ok' => true, 'lines' => $this->lines, 'stamp' => null );
            }
            if ( ! $todo ) {
                $this->say( sprintf( 'nothing to take off, %d already off; nothing written', $skipped ) );
                return array( 'ok' => true, 'lines' => $this->lines, 'stamp' => null );
            }

            $dir = $this->save_root . '/plan34-' . gmdate( 'Ymd-His' );
            if ( file_exists( $dir ) || ! @mkdir( $dir, 0700, true ) ) {
                throw new RuntimeException( 'refused: the save folder could not be made (or exists); nothing written' );
            }
            chmod( $dir, 0700 );
            $stamp = substr( $dir, -15 );
            foreach ( $todo as $row ) {
                $current = $row;
                $this->save( $dir, $p, $row, $this->rows_changed( $p, $row ) );
                $this->take_off( $p, $row );
                $this->say( sprintf( '%s %d: saved, %s', $row['kind'], $row['id'], 'client' === $row['kind'] ? 'removed' : 'rejected' ) );
            }
            $current = null;
            $this->say( sprintf( 'done: %d taken off, %d already off; before-state in %s', count( $todo ), $skipped, $dir ) );
            $this->say( 'put back with: putback=' . $stamp );
            return array( 'ok' => true, 'lines' => $this->lines, 'stamp' => $stamp );
        } catch ( Throwable $e ) {
            // A PHP error's message can quote a query: name its kind and line only (the PHP log has the rest).
            $this->say( $e instanceof RuntimeException ? $e->getMessage() : sprintf(
                'stopped at %s: unexpected %s at line %d; rows after it were not touched',
                $current ? $current['kind'] . ' ' . $current['id'] : 'the start',
                get_class( $e ),
                $e->getLine()
            ) );
            if ( $stamp ) {
                $this->say( 'rows already taken off are put back with: putback=' . $stamp );
            }
            return array( 'ok' => false, 'lines' => $this->lines, 'stamp' => $stamp );
        }
    }

    // ── arguments, list, practitioner ─────────────────────────────

    private function parse_args( array $argv ) {
        $a = array( 'practitioner' => 0, 'list' => '', 'sha256' => '', 'protect' => null, 'go' => false, 'putback' => null );
        foreach ( $argv as $arg ) {
            if ( 'go' === $arg ) {
                $a['go'] = true;
            } elseif ( preg_match( '/^practitioner=([1-9]\d*)$/', $arg, $m ) ) {
                $a['practitioner'] = (int) $m[1];
            } elseif ( preg_match( '/^list=(.+)$/', $arg, $m ) ) {
                $a['list'] = $m[1];
            } elseif ( preg_match( '/^sha256=([a-f0-9]{64})$/i', $arg, $m ) ) {
                $a['sha256'] = strtolower( $m[1] );
            } elseif ( preg_match( '/^protect=(\d+(?:-\d+)?(?:,\d+(?:-\d+)?)*)$/', $arg, $m ) ) {
                $a['protect'] = array();
                foreach ( explode( ',', $m[1] ) as $part ) {
                    $ends = array_map( 'intval', explode( '-', $part ) );
                    $a['protect'] = array_merge( $a['protect'], range( $ends[0], $ends[1] ?? $ends[0] ) );
                }
            } elseif ( preg_match( '/^putback=(\d{8}-\d{6})$/', $arg, $m ) ) {
                $a['putback'] = $m[1];
            } else {
                throw new RuntimeException( 'refused: unknown or malformed argument; nothing written' );
            }
        }
        if ( ! $a['practitioner'] || '' === $a['list'] || '' === $a['sha256'] ) {
            throw new RuntimeException( 'refused: practitioner=, list= and sha256= are all needed; nothing written' );
        }
        if ( $a['go'] && null !== $a['putback'] ) {
            throw new RuntimeException( 'refused: go and putback= cannot run together; nothing written' );
        }
        if ( null === $a['putback'] && null === $a['protect'] ) {
            throw new RuntimeException( 'refused: protect= is needed for a dry run or go; nothing written' );
        }
        return $a;
    }

    /** The list, whole or not at all. */
    private function read_list( $path, $sha ) {
        $real = realpath( $path );
        $root = realpath( $this->list_root );
        if ( ! $real || ! $root || ! is_file( $real ) || 0 !== strpos( $real, rtrim( $root, '/' ) . '/' ) ) {
            throw new RuntimeException( 'refused: the list must be a file under ' . $this->list_root . '; nothing written' );
        }
        if ( ! hash_equals( $sha, hash_file( 'sha256', $real ) ) ) {
            throw new RuntimeException( 'refused: the list does not match sha256=; nothing written' );
        }
        $rows = array();
        foreach ( preg_split( '/\r?\n/', trim( file_get_contents( $real ) ) ) as $n => $line ) {
            if ( ! preg_match( "/^(client|lead)\t([1-9]\d*)(\tnamed)?$/", $line, $m ) ) {
                throw new RuntimeException( sprintf( 'refused: list line %d is not "client|lead<TAB>id[<TAB>named]"; nothing written', $n + 1 ) );
            }
            $key = $m[1] . ' ' . $m[2];
            if ( isset( $rows[ $key ] ) ) {
                throw new RuntimeException( sprintf( 'refused: list line %d repeats %s; nothing written', $n + 1, $key ) );
            }
            $rows[ $key ] = array( 'kind' => $m[1], 'id' => (int) $m[2], 'named' => ! empty( $m[3] ) );
        }
        if ( count( $rows ) > self::MAX_ROWS ) {
            throw new RuntimeException( sprintf( 'refused: %d rows; one run takes at most %d (split the list); nothing written', count( $rows ), self::MAX_ROWS ) );
        }
        return array_values( $rows );
    }

    /** The app's remove stamps rows for get_current_user_id(): it must be the practitioner, never an admin. */
    private function act_as_practitioner( $p ) {
        $user = get_userdata( $p );
        if ( ! $user || ! in_array( 'um_practitioner', (array) $user->roles, true ) || user_can( $p, 'manage_options' ) ) {
            throw new RuntimeException( sprintf( 'refused: user %d is not a practitioner (or is an administrator); nothing written', $p ) );
        }
        if ( ! class_exists( 'HDLV2_Client_Status' ) || ! class_exists( 'HDLV2_Widget_Config' ) ) {
            throw new RuntimeException( 'refused: the V2 plugin is not loaded; nothing written' );
        }
        wp_set_current_user( $p );
        if ( get_current_user_id() !== $p ) {
            throw new RuntimeException( sprintf( 'refused: could not act as user %d; nothing written', $p ) );
        }
        return $p;
    }

    // ── checks ────────────────────────────────────────────────────

    /** @return string 'todo' or 'already'; throws for a row that must not be touched. */
    private function check_row( $p, $row, array $protect ) {
        global $wpdb;
        $t    = $wpdb->prefix;
        $stop = function ( $why ) use ( $row ) {
            throw new RuntimeException( sprintf( 'stopped at %s %d: %s; nothing written', $row['kind'], $row['id'], $why ) );
        };
        if ( 'client' === $row['kind'] ) {
            if ( in_array( $row['id'], $protect, true ) ) {
                $stop( 'a protected id' );
            }
            $f = $wpdb->get_row( $wpdb->prepare(
                "SELECT COUNT(*) AS total, SUM( CASE WHEN deleted_at IS NULL THEN 1 ELSE 0 END ) AS live
                 FROM {$t}hdlv2_form_progress WHERE practitioner_user_id = %d AND client_user_id = %d",
                $p, $row['id']
            ) );
            if ( $wpdb->last_error || ! $f ) {
                $stop( 'the record could not be read' );
            }
            if ( ! (int) $f->total ) {
                $stop( 'not a client of this practitioner' );
            }
            if ( ! (int) $f->live ) {
                return 'already';
            }
            $user  = get_userdata( $row['id'] );
            $email = $user ? strtolower( trim( $user->user_email ) ) : '';
            $paid  = 0 === strpos( (string) get_user_meta( $row['id'], 'hdl_stripe_session_id', true ), 'cs_live_' );
        } else {
            $lead = $wpdb->get_row( $wpdb->prepare(
                "SELECT status, visitor_email FROM {$t}hdlv2_widget_leads WHERE id = %d AND practitioner_user_id = %d",
                $row['id'], $p
            ) );
            if ( $wpdb->last_error ) {
                $stop( 'the lead could not be read' );
            }
            if ( ! $lead ) {
                $stop( 'not a lead of this practitioner' );
            }
            if ( 'rejected' === $lead->status ) {
                return 'already';
            }
            if ( 'pending' !== $lead->status ) {
                $stop( 'the lead is ' . preg_replace( '/[^a-z_]/', '', (string) $lead->status ) . ', not pending (list the client instead)' );
            }
            $email = strtolower( trim( (string) $lead->visitor_email ) );
            $paid  = false;
        }
        if ( ! $paid && '' !== $email ) {
            $paid = (int) $wpdb->get_var( $wpdb->prepare(
                "SELECT COUNT(*) FROM {$t}hdlv2_widget_invites
                 WHERE practitioner_id = %d AND LOWER(client_email) = %s
                   AND ( SUBSTR(external_ref, 1, 8) = 'cs_live_' OR SUBSTR(timeline_paid_ref, 1, 8) = 'cs_live_' )",
                $p, $email
            ) ) > 0;
            if ( $wpdb->last_error ) {
                $stop( 'the payment references could not be read' );
            }
        }
        if ( $paid && ! $row['named'] ) {
            $stop( 'a live Stripe reference; the line needs "named" (the owner\'s yes)' );
        }
        return 'todo';
    }

    // ── save, take off, put back ──────────────────────────────────

    /**
     * Every row the app's remove or reject will change, as it is now, keyed by table. Each WHERE is
     * the WHERE of the matching statement in rest_delete_client() / reject_lead_row(); the put-back
     * test fails if one drifts.
     */
    private function rows_changed( $p, $row ) {
        global $wpdb;
        $t   = $wpdb->prefix;
        $c   = $row['id'];
        $sel = array();
        if ( 'lead' === $row['kind'] ) {
            $sel['hdlv2_widget_leads'] = $wpdb->prepare( "SELECT id, status, rejected_at FROM {$t}hdlv2_widget_leads WHERE id = %d AND practitioner_user_id = %d AND status = 'pending'", $c, $p );
        } else {
            $user  = get_userdata( $c );
            $email = $user ? strtolower( trim( $user->user_email ) ) : '';
            $own   = $wpdb->prepare( "SELECT id FROM {$t}hdlv2_form_progress WHERE practitioner_user_id = %d AND client_user_id = %d", $p, $c );
            $sel['hdlv2_form_progress'] = $wpdb->prepare( "SELECT id, deleted_at, deleted_by FROM {$t}hdlv2_form_progress WHERE practitioner_user_id = %d AND client_user_id = %d AND deleted_at IS NULL", $p, $c );
            if ( '' !== $email ) {
                $sel['health_tracker_practitioner_clients'] = $wpdb->prepare( "SELECT id, deleted_at, deleted_by FROM {$t}health_tracker_practitioner_clients WHERE practitioner_user_id = %d AND client_email_hash = %s AND deleted_at IS NULL", $p, hash( 'sha256', $email ) );
            }
            foreach ( array( 'hdlv2_checkins', 'hdlv2_timeline', 'hdlv2_flight_plans', 'hdlv2_monthly_summaries' ) as $bare ) {
                $sel[ $bare ] = $wpdb->prepare( "SELECT id, deleted_at, deleted_by FROM {$t}{$bare} WHERE practitioner_id = %d AND client_id = %d AND deleted_at IS NULL", $p, $c );
            }
            $sel['hdlv2_flight_plan_ticks'] = $wpdb->prepare(
                "SELECT k.id, k.deleted_at, k.deleted_by FROM {$t}hdlv2_flight_plan_ticks k INNER JOIN {$t}hdlv2_flight_plans f ON f.id = k.flight_plan_id
                 WHERE f.practitioner_id = %d AND k.client_id = %d AND k.deleted_at IS NULL", $p, $c );
            $sel['hdlv2_flight_cycles']  = $wpdb->prepare( "SELECT id, status, closed_at FROM {$t}hdlv2_flight_cycles WHERE practitioner_id = %d AND client_id = %d AND closed_at IS NULL", $p, $c );
            $sel['hdlv2_timeline_packs'] = "SELECT id, status, ended_at, updated_at FROM {$t}hdlv2_timeline_packs WHERE status = 'active' AND owner_progress_id IN ( $own )";
            $sel['hdlv2_timeline_links'] = "SELECT * FROM {$t}hdlv2_timeline_links WHERE owner_progress_id IN ( $own )"
                . $wpdb->prepare( " OR lead_id IN ( SELECT id FROM {$t}hdlv2_widget_leads WHERE practitioner_user_id = %d AND LOWER(visitor_email) = %s )", $p, $email );
            if ( '' !== $email ) {
                $sel['hdlv2_widget_invites'] = $wpdb->prepare(
                    "SELECT id, status FROM {$t}hdlv2_widget_invites
                     WHERE practitioner_id = %d AND LOWER(client_email) = %s
                       AND ( status IN ('pending','opened') OR ( status = 'completed' AND source = 'full_report' ) )
                       AND source NOT IN ('paid_stage1','challenge')", $p, $email );
            }
        }
        $out = array();
        foreach ( $sel as $table => $q ) {
            $rows = $wpdb->get_results( $q, ARRAY_A );
            if ( $wpdb->last_error || ! is_array( $rows ) ) {
                throw new RuntimeException( sprintf( 'stopped at %s %d: %s could not be read', $row['kind'], $row['id'], $table ) );
            }
            if ( $rows ) {
                $out[ $table ] = $rows;
            }
        }
        return $out;
    }

    private function save( $dir, $p, $row, array $tables ) {
        $file = sprintf( '%s/%s-%d.json', $dir, $row['kind'], $row['id'] );
        $data = array( 'practitioner' => $p, 'kind' => $row['kind'], 'id' => $row['id'], 'saved_at' => gmdate( 'Y-m-d H:i:s' ), 'tables' => $tables );
        $json = json_encode( $data, JSON_PRETTY_PRINT );
        $old  = umask( 077 );
        $done = false !== $json && strlen( $json ) === file_put_contents( $file, $json, LOCK_EX );
        umask( $old );
        if ( ! $done || json_decode( file_get_contents( $file ), true ) !== json_decode( $json, true ) ) {
            throw new RuntimeException( sprintf( 'stopped at %s %d: its before-state could not be saved; it was not touched', $row['kind'], $row['id'] ) );
        }
        chmod( $file, 0600 );
    }

    /** The app's own remove or reject, called as the practitioner, then read back. */
    private function take_off( $p, $row ) {
        if ( 'client' === $row['kind'] ) {
            $req = new WP_REST_Request( 'POST', '/hdl-v2/v1/dashboard/client/' . $row['id'] . '/delete' );
            $req->set_url_params( array( 'client_id' => $row['id'] ) );
            $res = HDLV2_Client_Status::get_instance()->rest_delete_client( $req );
        } else {
            $req = new WP_REST_Request( 'POST', '/hdl-v2/v1/widget/leads/reject' );
            $req->set_header( 'content-type', 'application/json' );
            $req->set_body( wp_json_encode( array( 'lead_id' => $row['id'] ) ) );
            $res = ( new HDLV2_Widget_Config() )->rest_reject_lead( $req );
        }
        // The remove ignores its own statements' errors: every row it should have changed must now read as changed.
        $left = is_wp_error( $res ) || empty( $res->get_data()['success'] ) ? array( 'the app\'s answer' => array( 1 ) ) : $this->rows_changed( $p, $row );
        if ( $left ) {
            throw new RuntimeException( sprintf( 'stopped at %s %d: the app\'s %s did not finish (left: %s); rows after it were not touched', $row['kind'], $row['id'], 'client' === $row['kind'] ? 'remove' : 'reject', $this->counts( $left ) ) );
        }
    }

    /** Each listed row back to its saved values, one transaction a row. */
    private function putback( $p, $stamp, array $rows ) {
        global $wpdb;
        $dir = $this->save_root . '/plan34-' . $stamp;
        if ( ! is_dir( $dir ) ) {
            throw new RuntimeException( 'refused: no save under that stamp; nothing written' );
        }
        $back = 0;
        foreach ( $rows as $row ) {
            $file = sprintf( '%s/%s-%d.json', $dir, $row['kind'], $row['id'] );
            if ( ! is_file( $file ) ) {
                $this->say( sprintf( '%s %d: nothing saved under this stamp, skipped', $row['kind'], $row['id'] ) );
                continue;
            }
            $s    = json_decode( file_get_contents( $file ), true );
            $stop = function ( $why ) use ( $row, $wpdb ) {
                $wpdb->query( 'ROLLBACK' );
                throw new RuntimeException( sprintf( 'stopped at %s %d: %s; this row was left as it was', $row['kind'], $row['id'], $why ) );
            };
            if ( ! is_array( $s ) || (int) ( $s['practitioner'] ?? 0 ) !== $p || ( $s['kind'] ?? '' ) !== $row['kind'] || (int) ( $s['id'] ?? 0 ) !== $row['id'] || ! is_array( $s['tables'] ?? null ) ) {
                $stop( 'the save does not belong to this row and practitioner' );
            }
            // Changed since the removal (put back already, invited again, a paid ticket re-opened the lead): leave it.
            if ( 'client' === $row['kind'] && (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) FROM {$wpdb->prefix}hdlv2_form_progress WHERE practitioner_user_id = %d AND client_user_id = %d AND deleted_at IS NULL", $p, $row['id'] ) ) ) {
                $this->say( sprintf( 'client %d: a live record exists now (put back already, or invited again); skipped', $row['id'] ) );
                continue;
            }
            if ( 'lead' === $row['kind'] && 'rejected' !== $wpdb->get_var( $wpdb->prepare( "SELECT status FROM {$wpdb->prefix}hdlv2_widget_leads WHERE id = %d AND practitioner_user_id = %d", $row['id'], $p ) ) ) {
                $this->say( sprintf( 'lead %d: no longer rejected (put back already, or changed since); skipped', $row['id'] ) );
                continue;
            }
            $wpdb->query( 'START TRANSACTION' );
            foreach ( $s['tables'] as $table => $saved ) {
                if ( ! in_array( $table, self::TABLES, true ) || ! is_array( $saved ) ) {
                    $stop( 'the save names a table it may not' );
                }
                $full = $wpdb->prefix . $table;
                foreach ( $saved as $r ) {
                    $id = (int) ( $r['id'] ?? 0 );
                    if ( ! $id || array_filter( array_keys( $r ), function ( $k ) { return ! preg_match( '/^[a-z0-9_]+$/', $k ); } ) ) {
                        $stop( 'the save holds a malformed row' );
                    }
                    if ( 'hdlv2_timeline_links' === $table ) {
                        // The app deleted it; it goes back with its own id, unless it is already there.
                        $there = $wpdb->get_var( $wpdb->prepare( "SELECT id FROM $full WHERE id = %d", $id ) );
                        $ok    = $there || false !== $wpdb->insert( $full, $r );
                    } else {
                        $data = $r;
                        unset( $data['id'] );
                        $ok = false !== $wpdb->update( $full, $data, array( 'id' => $id ) );
                    }
                    if ( ! $ok || $wpdb->last_error ) {
                        $stop( $table . ' row ' . $id . ' could not be written' );
                    }
                }
            }
            $wpdb->query( 'COMMIT' );
            $back++;
            $this->say( sprintf( '%s %d: put back', $row['kind'], $row['id'] ) );
        }
        $this->say( sprintf( 'put back %d of %d listed rows from %s', $back, count( $rows ), $dir ) );
    }

    // ── output ────────────────────────────────────────────────────

    private function counts( array $tables ) {
        $parts = array();
        foreach ( $tables as $table => $rows ) {
            $parts[] = preg_replace( '/^hdlv2_/', '', $table ) . ' ' . count( $rows );
        }
        return $parts ? implode( ', ', $parts ) : 'no rows';
    }

    private function say( $line ) {
        $this->lines[] = $line;
    }
}

// wp eval-file passes its words in $args.
if ( defined( 'WP_CLI' ) && WP_CLI && isset( $args ) && is_array( $args ) ) {
    $hdlv2_remove_listed = ( new HDLV2_Remove_Listed() )->run( $args );
    foreach ( $hdlv2_remove_listed['lines'] as $hdlv2_line ) {
        WP_CLI::line( $hdlv2_line );
    }
    if ( ! $hdlv2_remove_listed['ok'] ) {
        WP_CLI::halt( 1 );
    }
}
