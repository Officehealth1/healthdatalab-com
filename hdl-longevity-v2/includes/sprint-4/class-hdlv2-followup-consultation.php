<?php
/**
 * Follow-up consultation invitation — map box "Follow-up consultation" (plan 26, v0.49.19).
 *
 * One e-mail, once, to a client whose final report is 42 to 70 days old, inviting them to book a
 * follow-up consultation through their own practitioner's Booking Link (widget_config.cta_link,
 * the link the Stage 1 widget's "Book a session" button opens). Daily cron
 * `hdlv2_followup_consultation`.
 *
 * Switch `hdlv2_ff_followup_consultation` (absent = off) AND the environment gate. Not
 * client_campaign_gate(): its flag also starts three other campaigns.
 *
 * The start date is the final report's created_at: a regenerate updates the same row, so it stays
 * the first day (updated_at moves on any write). The 70-day ceiling keeps the switch-on day from
 * mailing every older client at once. A practitioner addendum newer than the report means a
 * follow-up already happened. The once-only mark is user meta, so only clients with an account are
 * picked.
 *
 *     wp option update hdlv2_ff_followup_consultation 1     # on
 *     wp option delete hdlv2_ff_followup_consultation       # off
 *
 * @package HDL_Longevity_V2
 * @since 0.49.19
 */

if ( ! defined( 'ABSPATH' ) ) exit;

class HDLV2_Followup_Consultation {

    const HOOK      = 'hdlv2_followup_consultation';
    const FLAG      = 'hdlv2_ff_followup_consultation';
    const SENT_META = 'hdlv2_followup_consultation_sent';
    const PER_RUN   = 50;

    private static $instance = null;
    public static function get_instance() {
        if ( null === self::$instance ) self::$instance = new self();
        return self::$instance;
    }
    private function __construct() {}

    public function register_hooks() {
        add_action( self::HOOK, array( $this, 'run' ) );
    }

    public function run() {
        if ( ! get_option( self::FLAG, false ) ) {
            return;
        }
        global $wpdb;
        // created_at is the database's own clock (CURRENT_TIMESTAMP), so the window uses NOW(). The
        // NOT EXISTS on usermeta keeps clients already invited out of the 50.
        $clients = $wpdb->get_results( $wpdb->prepare(
            "SELECT fp.client_user_id, fp.client_email, fp.client_name, fp.practitioner_user_id
             FROM {$wpdb->prefix}hdlv2_reports r
             INNER JOIN {$wpdb->prefix}hdlv2_form_progress fp ON fp.id = r.form_progress_id
             INNER JOIN {$wpdb->users} u ON u.ID = fp.client_user_id
             WHERE r.report_type = 'final' AND r.status = 'ready'
               AND r.created_at <= NOW() - INTERVAL 42 DAY
               AND r.created_at >= NOW() - INTERVAL 70 DAY
               AND fp.deleted_at IS NULL
               AND NOT EXISTS ( SELECT 1 FROM {$wpdb->usermeta} m
                                WHERE m.user_id = fp.client_user_id AND m.meta_key = %s )
               AND NOT EXISTS ( SELECT 1 FROM {$wpdb->prefix}hdlv2_consultation_addenda a
                                WHERE a.form_progress_id = r.form_progress_id AND a.submitter = 'practitioner'
                                  AND a.created_at > r.created_at )
             ORDER BY r.created_at
             LIMIT %d",
            self::SENT_META,
            self::PER_RUN
        ) );

        foreach ( $clients as $c ) {
            $uid  = (int) $c->client_user_id;
            $prac = (int) $c->practitioner_user_id;
            // A person with two records (two practitioners) is invited once.
            if ( get_user_meta( $uid, self::SENT_META, true ) ) continue;

            // shortcut: a client of a practitioner with no usable link stays in the pick and is logged daily until
            // day 70; fine while the settings screen requires a Booking Link, filter it in SQL if that changes.
            $link = $wpdb->get_var( $wpdb->prepare(
                "SELECT cta_link FROM {$wpdb->prefix}hdlv2_widget_config WHERE practitioner_user_id = %d LIMIT 1",
                $prac
            ) );
            if ( ! in_array( strtolower( (string) parse_url( (string) $link, PHP_URL_SCHEME ) ), array( 'http', 'https' ), true ) ) {
                error_log( '[HDLV2 followup-consultation] no usable Booking Link practitioner:' . $prac . ' client:' . $uid . ' — not sent, not marked.' );
                continue;
            }
            // Logs its own skip on a non-live box; nothing is marked, so the first real run still sends.
            if ( ! HDLV2_Env::gate( 'followup_consultation client:' . $uid ) ) continue;

            $sent = HDLV2_Email_Templates::followup_consultation( array(
                'client_name'     => $c->client_name,
                'client_email'    => $c->client_email,
                'booking_url'     => (string) $link,
                'practitioner_id' => $prac,
            ) );
            if ( $sent ) {
                update_user_meta( $uid, self::SENT_META, gmdate( 'Y-m-d H:i:s' ) );
            } else {
                error_log( '[HDLV2 followup-consultation] send failed client:' . $uid . ' — not marked, the next run tries again.' );
            }
        }
    }
}
