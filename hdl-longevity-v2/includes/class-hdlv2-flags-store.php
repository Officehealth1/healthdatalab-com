<?php
/**
 * HDL V2 — Flags notifier (action C: single notification path).
 *
 * Used by BOTH the deterministic front-door safety screen (HDLV2_Safety_Screen)
 * and the AI red-flag scan (HDLV2_Redflag_Jobs) so a flag notifies identically
 * however it was raised. Picks the transport:
 *
 *   - HDLV2_MAKE_REDFLAG defined + non-empty  → fire the Make.com scenario
 *     (report_type=redflag), which fans out the client + practitioner emails.
 *   - otherwise                                → wp_mail() fallback. Keeps STBY
 *     (which has no Make.com) working and is the resilience path on LIVE if the
 *     webhook is unset/down.
 *   - v0.48.67: a safety notice context (hdlv2_ff_safety_notice_v2 on) always
 *     goes by wp_mail, the only path that carries the notice the visitor saw.
 *
 * Either way it stamps messaged_at on the merged flags so a later re-scan never
 * re-messages the same flag.
 *
 * v0.49.21 (plan 81): a letter that does not go is tried again by the job queue
 * (JOB_RETRY, two more tries); after the last failure the alert addresses get one
 * letter with ids and the level only. A practitioner can mark a client's flags
 * handled with a note (hdlv2_ff_flag_handled); has_open_flag() is the one place
 * that decides whether a flag still makes a client "needs attention".
 *
 * No PDF is generated on this path — the Stage-1 PDF is a separate webhook
 * (report_type=stage1) fired from widget-config and is unaffected by flags.
 *
 * @package HDL_Longevity_V2
 * @since 0.44.0
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class HDLV2_Flags_Store {

	/** Queue job that sends a failed flag letter again (v0.49.21, plan 81). */
	const JOB_RETRY = 'flag_notify_retry';

	/** Tries after the first send: three in all, then the alert. */
	const RETRY_TRIES = 2;

	/** Switch for "Mark as handled"; absent = off. */
	const HANDLED_SWITCH = 'hdlv2_ff_flag_handled';

	/** Longest handled note, in characters. */
	const NOTE_MAX = 500;

	/**
	 * Send the right notification(s) for new flags, then stamp messaged_at.
	 *
	 * @param object $progress   form_progress row — needs client_email, client_name,
	 *                           client_user_id, practitioner_user_id.
	 * @param array  $to_message newly-added, non-CONTEXT flag objects to message.
	 * @param array  $merged     full merged flag list (by ref) — messaged_at stamped here.
	 * @param array  $opts       dest (practitioner CTA target); notice (v0.48.66,
	 *                           HDLV2_Safety_Content::email_context(), wp_mail path only).
	 */
	public static function notify( $progress, $to_message, &$merged, $opts = array() ) {
		if ( empty( $to_message ) || empty( $progress->client_email ) ) {
			return;
		}

		$left = self::deliver( $progress, $to_message, $opts, array( 'client', 'practitioner' ) );

		// v0.46.21 (QA F3) — only stamp messaged_at when the send actually
		// succeeded. A failed crisis / GP-nudge send must stay UN-messaged so a
		// later red-flag rescan re-attempts it. Previously messaged_at was
		// stamped unconditionally, so one transient SMTP error or one dropped
		// (non-blocking) Make POST permanently dropped a self-harm client's
		// 999/Samaritans email — no retry, no surfaced error.
		// v0.49.21 (plan 81) — the rescan never re-attempted it (known flags are
		// skipped), so the letters that did not go are queued here.
		if ( $left ) {
			error_log( sprintf(
				'[HDLV2 SAFETY] flag notification send FAILED — messaged_at left unset for retry (client_user_id=%d, flags=%d)',
				(int) ( $progress->client_user_id ?? 0 ), count( $to_message )
			) );
			self::queue_retry( $progress, $to_message, $opts, $left );
			return;
		}

		// Stamp messaged_at so a later scan never re-messages these flags.
		self::stamp( $merged, $to_message );
	}

	/**
	 * Send the letters named in $parts for these flags.
	 *
	 * @param object   $progress   as notify().
	 * @param array    $to_message as notify().
	 * @param array    $opts       as notify().
	 * @param string[] $parts      'client' and/or 'practitioner'.
	 * @return string[] the letters that did not go ([] = all sent).
	 */
	private static function deliver( $progress, $to_message, $opts, $parts ) {
		// Split crisis (self-harm) from standard (GP-nudge) flags.
		$crisis        = array(); // crisis flag objects
		$findings      = array(); // client-facing wording strings (Make payload)
		$finding_flags = array(); // full non-crisis flag objects (premium cards)
		foreach ( $to_message as $f ) {
			if ( ! empty( $f['is_crisis'] ) ) {
				$crisis[] = $f;
			} elseif ( ! empty( $f['client_facing_wording'] ) ) {
				$findings[]      = $f['client_facing_wording'];
				$finding_flags[] = $f;
			}
		}

		// Linked practitioner's WP login email (same field the Stage-1 results
		// email uses) + a deep-link straight to this client's record.
		$prac_email = '';
		if ( ! empty( $progress->practitioner_user_id ) ) {
			$prac = get_userdata( (int) $progress->practitioner_user_id );
			$prac_email = $prac ? $prac->user_email : '';
		}
		// Practitioner CTA = one-shot auto-login link (Part 2, v0.45.3). The
		// button signs the practitioner in and lands them in the right place:
		// the Pending Leads inbox for an unconfirmed public lead (no record yet,
		// dest=pending_leads), or this client's record for a confirmed client /
		// AI re-scan (release deep-link). Falls back to a plain dashboard URL if
		// the minter is unavailable so the link still works (minus auto-login).
		$cta_prac_id = (int) ( $progress->practitioner_user_id ?? 0 );
		$cta_dest    = isset( $opts['dest'] ) ? (string) $opts['dest'] : '';
		if ( $cta_prac_id > 0 && class_exists( 'HDLV2_Staged_Form' ) && method_exists( 'HDLV2_Staged_Form', 'mint_prac_login_url' ) ) {
			if ( 'pending_leads' === $cta_dest ) {
				$dashboard_url = HDLV2_Staged_Form::mint_prac_login_url( $cta_prac_id, 0, 'pending_leads' );
			} else {
				$dashboard_url = HDLV2_Staged_Form::mint_prac_login_url( $cta_prac_id, (int) ( $progress->id ?? 0 ), 'release' );
			}
		} else {
			$slug          = trim( apply_filters( 'hdlv2_practitioner_dashboard_slug', 'clients' ), '/' );
			$dashboard_url = home_url( '/' . $slug . '/' );
		}

		// Build the practitioner flag rows once — reused by Make payload + wp_mail.
		$prac_flags_html = self::practitioner_flags_html( $to_message );

		// v0.48.67 — with the new notice on, the email must say what the screen said, and only
		// the wp_mail path carries it. Switch off (no notice): the transport is chosen as before.
		$notice  = $opts['notice'] ?? null;
		$webhook = ! $notice && defined( 'HDLV2_MAKE_REDFLAG' ) ? HDLV2_MAKE_REDFLAG : '';
		if ( $webhook ) {
			// One POST carries every letter, so they go or fail together.
			return self::fire_make( $webhook, $progress, $prac_email, $dashboard_url, $crisis, $findings, $prac_flags_html, $to_message ) ? array() : $parts;
		}
		return self::fire_wp_mail( $progress, $prac_email, $dashboard_url, $crisis, $finding_flags, $prac_flags_html, $notice, $parts );
	}

	/**
	 * Set messaged_at on every flag in $list whose signature is among $sent_flags.
	 *
	 * @return bool true if any flag was stamped.
	 */
	private static function stamp( &$list, $sent_flags ) {
		$now  = current_time( 'mysql', true );
		$sent = array();
		foreach ( $sent_flags as $f ) {
			if ( ! empty( $f['signature'] ) ) {
				$sent[ $f['signature'] ] = true;
			}
		}
		$hit = false;
		foreach ( $list as &$m ) {
			if ( ! empty( $m['signature'] ) && isset( $sent[ $m['signature'] ] ) ) {
				$m['messaged_at'] = $now;
				$hit = true;
			}
		}
		unset( $m );
		return $hit;
	}

	/**
	 * v0.49.21 (plan 81, S2) — queue the letters that did not go, keyed by person and flag set so a
	 * repeat call cannot double them. The job carries the letter itself (address, name, flags) and
	 * the handler wipes it when the job ends, at most a few minutes later.
	 * shortcut: a public lead has no record id yet, so its retry cannot stamp the flags the lead
	 * carries (widget-config, parked); messaged_at there stays empty. Nothing reads it to re-send.
	 */
	private static function queue_retry( $progress, $to_message, $opts, $left ) {
		if ( ! class_exists( 'HDLV2_Job_Queue' ) ) {
			return;
		}
		$record = (int) ( $progress->id ?? 0 );
		$prac   = (int) ( $progress->practitioner_user_id ?? 0 );
		$sigs   = array_map( function ( $f ) { return (string) ( $f['signature'] ?? '' ); }, $to_message );
		sort( $sigs );
		$who = $record ? 'fp' . $record : strtolower( (string) $progress->client_email ) . '|' . $prac;
		$job = HDLV2_Job_Queue::enqueue( self::JOB_RETRY, array(
			'progress' => array(
				'id'                   => $record,
				'client_user_id'       => (int) ( $progress->client_user_id ?? 0 ),
				'client_email'         => (string) $progress->client_email,
				'client_name'          => (string) ( $progress->client_name ?? '' ),
				'practitioner_user_id' => $prac,
			),
			'flags' => array_values( $to_message ),
			'opts'  => array_intersect_key( (array) $opts, array( 'dest' => 1, 'notice' => 1 ) ),
			'left'  => array_values( $left ),
		), array(
			'idem_key'      => sha1( self::JOB_RETRY . '|' . $who . '|' . implode( ',', $sigs ) ),
			'reference_id'  => $record ?: null,
			'max_attempts'  => self::RETRY_TRIES,
			'delay_seconds' => MINUTE_IN_SECONDS, // after the next timed run, not straight back into the same mail fault
		) );
		if ( is_wp_error( $job ) ) {
			error_log( '[HDLV2 SAFETY] flag letter retry could not be queued: ' . $job->get_error_message() );
		}
	}

	/**
	 * Queue handler for JOB_RETRY (registered by HDLV2_Redflag_Jobs::register). The queue counts
	 * the tries; the last that fails sends the alert. A WP_Error asks the queue to try again.
	 *
	 * @param array  $payload as queue_retry() wrote it.
	 * @param object $job     the claimed hdlv2_jobs row (attempts already counted).
	 * @return array|WP_Error
	 */
	public static function handle_retry( $payload, $job ) {
		$p     = isset( $payload['progress'] ) && is_array( $payload['progress'] ) ? (object) $payload['progress'] : null;
		$flags = isset( $payload['flags'] ) && is_array( $payload['flags'] ) ? $payload['flags'] : array();
		$left  = array_values( array_intersect( (array) ( $payload['left'] ?? array() ), array( 'client', 'practitioner' ) ) );
		if ( ! $p || empty( $p->client_email ) || ! $flags || ! $left ) {
			self::job_payload( $job, (object) array() );
			return array( 'skipped' => 'nothing to send' );
		}
		$opts = isset( $payload['opts'] ) && is_array( $payload['opts'] ) ? $payload['opts'] : array();
		try {
			$left = self::deliver( $p, $flags, $opts, $left );
		} catch ( \Throwable $e ) {
			// Plan 106 R2a: a throw is a failed try, so the last one still alerts and empties the copy (no message logged: it may hold the address).
			error_log( '[HDLV2 SAFETY] flag letter retry threw ' . get_class( $e ) . ' (job ' . (int) $job->id . ')' );
		}
		if ( ! $left ) {
			if ( ! empty( $p->id ) ) {
				self::update_flags( (int) $p->id, function ( $list ) use ( $flags ) {
					return self::stamp( $list, $flags ) ? $list : null;
				} );
			}
			self::job_payload( $job, (object) array() );
			return array( 'sent' => true );
		}
		if ( (int) $job->attempts >= (int) $job->max_attempts ) {
			self::job_payload( $job, (object) array() ); // wiped first: a mail system that throws must not keep the copy
			try {
				self::alert( $p, $flags, $left );
			} catch ( \Throwable $e ) {
				error_log( '[HDLV2 SAFETY] flag letter alert threw ' . get_class( $e ) . ' (job ' . (int) $job->id . ')' );
			}
		} else {
			$payload['left'] = $left; // the next try sends only what is still owed
			self::job_payload( $job, $payload );
		}
		return new WP_Error( 'flag_letter_failed', 'Flag letter not sent: ' . implode( ', ', $left ) );
	}

	/** The job's copy of the letter: kept for the next try, wiped when the job ends. */
	private static function job_payload( $job, $payload ) {
		global $wpdb;
		$wpdb->update( $wpdb->prefix . HDLV2_Job_Queue::TABLE, array( 'payload' => wp_json_encode( $payload ) ), array( 'id' => (int) $job->id ) );
	}

	/**
	 * After the last try, one letter to the alert addresses (hdlv2_stage1_alert_to). Ids and the
	 * level only: no name, no address, no symptom.
	 */
	private static function alert( $p, $flags, $left ) {
		$who = array();
		if ( ! empty( $p->client_user_id ) ) {
			$who[] = 'Client id: ' . (int) $p->client_user_id;
		}
		if ( ! empty( $p->id ) ) {
			$who[] = 'Record id: ' . (int) $p->id;
		}
		if ( ! $who ) {
			$who[] = 'A public lead, not confirmed yet, of practitioner id ' . (int) $p->practitioner_user_id . ' (Pending Leads)';
		}
		$top   = self::top_flag( $flags );
		$level = ! empty( $top['is_crisis'] ) ? 'crisis' : self::level_label( $top );
		$not   = array_map( function ( $l ) { return 'client' === $l ? "the client's letter" : "the practitioner's letter"; }, $left );
		$body  = "A red-flag letter could not be sent after three tries.\n\n"
			. implode( "\n", $who ) . "\nLevel: " . $level . "\nNot sent: " . implode( ' and ', $not ) . "\n\n"
			. "Open the record on the practitioner dashboard. The server log lines start with [HDLV2 SAFETY].\n";
		$to = class_exists( 'HDLV2_Stage1_Drain' ) ? HDLV2_Stage1_Drain::recipients() : array( (string) get_option( 'admin_email' ) );
		wp_mail( $to, 'Red-flag letter not sent after three tries', $body );
	}

	/** The most urgent flag: a crisis first, then TODAY, THIS_WEEK, WITHIN_WEEKS. */
	private static function top_flag( $flags ) {
		$rank = array( 'TODAY' => 3, 'THIS_WEEK' => 2, 'WITHIN_WEEKS' => 1 );
		$top  = array();
		$best = 0;
		foreach ( $flags as $f ) {
			$n = ! empty( $f['is_crisis'] ) ? 4 : ( $rank[ strtoupper( (string) ( $f['urgency'] ?? '' ) ) ] ?? 0 );
			if ( $n > $best ) {
				$best = $n;
				$top  = $f;
			}
		}
		return $top;
	}

	/** "HARD · THIS WEEK": the chip the practitioner's letter shows. */
	private static function level_label( $f ) {
		$cat = strtoupper( (string) ( $f['category'] ?? '' ) );
		$urg = strtoupper( str_replace( '_', ' ', (string) ( $f['urgency'] ?? '' ) ) );
		return trim( $cat . ( $urg ? ' · ' . $urg : '' ) );
	}

	/**
	 * Read a record's flags, change them, and write them back only if nobody wrote them in
	 * between (the old value is part of the WHERE). $change returns the new list, or null when
	 * nothing changes. Three tries.
	 *
	 * @return bool true when written or nothing to change; false on no flags or a lost race.
	 */
	private static function update_flags( $record, $change ) {
		global $wpdb;
		$t = $wpdb->prefix . 'hdlv2_form_progress';
		for ( $try = 0; $try < 3; $try++ ) {
			$old = $wpdb->get_var( $wpdb->prepare( "SELECT flags FROM $t WHERE id = %d AND deleted_at IS NULL", (int) $record ) );
			if ( null === $old ) {
				return false;
			}
			$list = json_decode( (string) $old, true );
			$new  = $change( is_array( $list ) ? $list : array() );
			if ( null === $new ) {
				return true;
			}
			if ( $wpdb->update( $t, array( 'flags' => wp_json_encode( $new ) ), array( 'id' => (int) $record, 'flags' => $old ) ) ) {
				return true;
			}
		}
		return false;
	}

	/** True when "Mark as handled" is switched on. */
	public static function handled_enabled() {
		return (bool) get_option( self::HANDLED_SWITCH, false );
	}

	/**
	 * The one place that decides whether a record's flags still need attention. Switch off: any
	 * flag, as before. Switch on: a flag not yet marked handled. has_flags stays the history mark.
	 *
	 * @param object $progress form_progress row with has_flags and flags.
	 */
	public static function has_open_flag( $progress ) {
		if ( empty( $progress->has_flags ) ) {
			return false;
		}
		if ( ! self::handled_enabled() ) {
			return true;
		}
		$flags = json_decode( (string) ( $progress->flags ?? '' ), true );
		if ( ! is_array( $flags ) || ! $flags ) {
			return true; // nothing to mark, so it cannot be handled
		}
		foreach ( $flags as $f ) {
			if ( empty( $f['handled_at'] ) ) {
				return true;
			}
		}
		return false;
	}

	/**
	 * v0.49.21 (plan 81, S3) — mark the open flags the practitioner saw (by signature) as handled,
	 * with who, when and their note. Ownership is checked by the route before this runs. A flag
	 * that arrives while they save stays open.
	 *
	 * @param int      $record     form_progress id.
	 * @param int      $user_id    the practitioner acting.
	 * @param string   $note       what they did; stored as plain text, escaped where shown.
	 * @param string[] $signatures the signatures on their screen.
	 * @return array|WP_Error { flags } on success.
	 */
	public static function mark_handled( $record, $user_id, $note, $signatures ) {
		if ( ! self::handled_enabled() ) {
			return new WP_Error( 'disabled', 'Not available.', array( 'status' => 404 ) );
		}
		$note = trim( wp_strip_all_tags( wp_check_invalid_utf8( is_string( $note ) ? $note : '' ) ) );
		if ( '' === $note ) {
			return new WP_Error( 'note_required', 'A note is needed.', array( 'status' => 400 ) );
		}
		if ( mb_strlen( $note ) > self::NOTE_MAX ) {
			return new WP_Error( 'note_too_long', 'The note is longer than 500 characters.', array( 'status' => 400 ) );
		}
		$sigs  = is_array( $signatures ) ? array_values( $signatures ) : array();
		$valid = array_filter( $sigs, function ( $s ) { return is_string( $s ) && preg_match( '/^[a-f0-9]{16}$/', $s ); } );
		if ( ! $sigs || count( $sigs ) > 50 || count( $valid ) !== count( $sigs ) ) {
			return new WP_Error( 'bad_signatures', 'Reload the record and try again.', array( 'status' => 400 ) );
		}
		$user = get_userdata( (int) $user_id );
		$mark = array(
			'handled_at'      => current_time( 'mysql', true ),
			'handled_by'      => (int) $user_id,
			'handled_by_name' => $user ? (string) $user->display_name : '',
			'handled_note'    => $note,
		);
		$flags = array();
		$ok    = self::update_flags( $record, function ( $list ) use ( $sigs, $mark, &$flags ) {
			$hit = false;
			foreach ( $list as &$f ) {
				if ( empty( $f['handled_at'] ) && in_array( (string) ( $f['signature'] ?? '' ), $sigs, true ) ) {
					$f   = array_merge( $f, $mark );
					$hit = true;
				}
			}
			unset( $f );
			$flags = $list;
			return $hit ? $list : null;
		} );
		if ( ! $ok ) {
			return new WP_Error( 'not_saved', 'Could not save. Try again.', array( 'status' => 409 ) );
		}
		return array( 'flags' => $flags );
	}

	/** Fire the Make.com scenario (report_type=redflag) — fans out all three emails. */
	private static function fire_make( $webhook, $progress, $prac_email, $dashboard_url, $crisis, $findings, $prac_flags_html, $to_message ) {
		$prac_id = $progress->practitioner_user_id ?? null;
		$logo    = class_exists( 'HDLV2_Email_Templates' ) ? HDLV2_Email_Templates::resolve_logo( $prac_id ) : '';
		$shape   = class_exists( 'HDLV2_Email_Templates' ) ? HDLV2_Email_Templates::resolve_logo_shape( $prac_id ) : '';
		$prac    = $prac_id ? get_userdata( (int) $prac_id ) : null;

		$findings_html = '';
		foreach ( $findings as $f ) {
			$findings_html .= '<li style="margin-bottom:8px;">' . esc_html( $f ) . '</li>';
		}

		// Most-urgent label for the subject/summary.
		$top = strtoupper( (string) ( self::top_flag( $to_message )['urgency'] ?? '' ) );

		$payload = array(
			'report_type'             => 'redflag',
			'client_name'             => (string) $progress->client_name,
			'client_email'            => (string) $progress->client_email,
			'practitioner_name'       => $prac ? $prac->display_name : '',
			'practitioner_email'      => (string) $prac_email,
			'practitioner_logo_url'   => (string) $logo,
			'practitioner_logo_shape' => (string) $shape,
			'is_crisis'               => empty( $crisis ) ? 'no' : 'yes',
			'has_findings'            => empty( $findings ) ? 'no' : 'yes',
			'flag_count'              => (string) count( $to_message ),
			'top_urgency'             => $top,
			'client_findings_html'    => $findings_html,
			'practitioner_flags_html' => $prac_flags_html,
			'dashboard_url'           => $dashboard_url,
			'submitted_at'            => current_time( 'c' ),
		);

		// v0.46.21 (QA F3) — blocking + return success. Safety/crisis sends must
		// confirm delivery; a non-blocking fire-and-forget can't tell a 500 /
		// dropped POST from a success, which previously let notify() stamp
		// messaged_at on a send that never reached the client.
		$res = wp_remote_post( $webhook, array(
			'body'     => wp_json_encode( $payload ),
			'headers'  => array( 'Content-Type' => 'application/json' ),
			'timeout'  => 5,
			'blocking' => true,
		) );
		if ( is_wp_error( $res ) ) {
			return false;
		}
		$code = (int) wp_remote_retrieve_response_code( $res );
		return ( $code >= 200 && $code < 300 );
	}

	/**
	 * wp_mail fallback — used when HDLV2_MAKE_REDFLAG is unset (e.g. STBY).
	 *
	 * @param array    $finding_flags Full non-crisis flag objects (label, concern,
	 *                                urgency, client_facing_wording) for the cards.
	 * @param string[] $parts         v0.49.21 — the letters to send: 'client', 'practitioner'.
	 * @return string[] the letters that did not go.
	 */
	private static function fire_wp_mail( $progress, $prac_email, $dashboard_url, $crisis, $finding_flags, $prac_flags_html, $notice, $parts ) {
		if ( ! class_exists( 'HDLV2_Email_Templates' ) ) {
			return $parts; // v0.46.21 (QA F3) — could not send → not a success
		}
		$prac_id = $progress->practitioner_user_id ?? null;
		$failed  = array(); // v0.46.21 (QA F3) — track delivery; notify() stamps only on success. v0.49.21: per letter, so a retry resends only what failed.

		// ONE combined client safety email — crisis support on top (when a
		// self-harm flag is present) + a card per symptom/mood finding. Replaces
		// the previous two separate sends (crisis + GP-nudge) so a flagged client
		// never receives more than one safety email.
		if ( in_array( 'client', $parts, true ) && ( ! empty( $crisis ) || ! empty( $finding_flags ) ) ) {
			$sent = HDLV2_Email_Templates::client_safety_alert( array(
				'client_email'    => $progress->client_email,
				'client_name'     => $progress->client_name,
				'practitioner_id' => $prac_id,
				'crisis'          => ! empty( $crisis ),
				'findings'        => $finding_flags,
				'notice'          => $notice,
			) );
			if ( false === $sent ) { $failed[] = 'client'; }
		}

		if ( in_array( 'practitioner', $parts, true ) && $prac_email ) {
			$sent = HDLV2_Email_Templates::practitioner_redflag_alert( array(
				'practitioner_email' => $prac_email,
				'practitioner_id'    => $prac_id,
				'client_name'        => $progress->client_name,
				'dashboard_url'      => $dashboard_url,
				'flags_html'         => $prac_flags_html,
				'notice'             => $notice,
			) );
			if ( false === $sent ) { $failed[] = 'practitioner'; }
		}

		return $failed;
	}

	/**
	 * Build the practitioner-facing flag rows (status-palette chip + note).
	 * Shared by the Make payload and the wp_mail practitioner alert.
	 */
	public static function practitioner_flags_html( $flags ) {
		$rows = '';
		foreach ( $flags as $f ) {
			$cat = strtoupper( (string) ( $f['category'] ?? '' ) );
			if ( 'HARD' === $cat ) {
				$bg = '#fef2f2'; $fg = '#dc2626'; $bd = '#fecaca';
			} elseif ( 'AMBER' === $cat ) {
				$bg = '#fffbeb'; $fg = '#d97706'; $bd = '#fde68a';
			} else {
				$bg = '#eff6ff'; $fg = '#3b82f6'; $bd = '#bfdbfe';
			}
			$label = self::level_label( $f );
			$note  = esc_html( (string) ( $f['practitioner_note'] ?? ( $f['concern'] ?? '' ) ) );
			$rows .= '<tr><td style="padding:10px 0;border-bottom:1px solid #f0f1f3;">'
				. '<span style="background:' . $bg . ';color:' . $fg . ';border:1px solid ' . $bd . ';border-radius:4px;padding:2px 8px;font-size:11px;font-weight:600;">' . esc_html( $label ) . '</span>'
				. '<div style="margin-top:6px;font-size:13px;color:#2c3e50;line-height:1.55;">' . $note . '</div>'
				. '</td></tr>';
		}
		return $rows;
	}
}
