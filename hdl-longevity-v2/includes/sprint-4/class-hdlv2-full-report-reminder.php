<?php
/**
 * Full Report form reminder — map box M4 (plan 23, v0.49.20).
 *
 * One e-mail, once, to a buyer whose Full Report ticket is 7 to 30 days old and whose form is not
 * finished, with their own way back in. Daily cron `hdlv2_full_report_reminder`.
 *
 * Switch `hdlv2_ff_full_report_reminder` (absent = off) AND the environment gate. Not
 * client_campaign_gate(): its flag also starts three other campaigns.
 *
 * The buyer is matched to their form the way complete_signup() pairs them (e-mail + practitioner),
 * so a client who already had a record when they bought is found too. Only buyers with an account
 * are picked: the once-only mark is user meta. A buyer who paid and never opened their link has no
 * account yet and is not reminded (Quim, 2026-12-01).
 *
 *     wp option update hdlv2_ff_full_report_reminder 1     # on
 *     wp option delete hdlv2_ff_full_report_reminder       # off
 *
 * @package HDL_Longevity_V2
 * @since 0.49.20
 */

if ( ! defined( 'ABSPATH' ) ) exit;

class HDLV2_Full_Report_Reminder {

    const HOOK      = 'hdlv2_full_report_reminder';
    const FLAG      = 'hdlv2_ff_full_report_reminder';
    const SENT_META = 'hdlv2_full_report_reminder_sent';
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
        // created_at is the database's own clock (NOW()); token_expires_at is stored UTC. The
        // NOT EXISTS keeps buyers already reminded out of the 50, so they never crowd out the rest.
        // A form link past its end date is skipped: its button would only show "link expired".
        $buyers = $wpdb->get_results( $wpdb->prepare(
            "SELECT fp.client_user_id, fp.client_email, fp.client_name, fp.practitioner_user_id, fp.token,
                    MIN(t.created_at) AS bought_at
             FROM {$wpdb->prefix}hdlv2_widget_invites t
             INNER JOIN {$wpdb->prefix}hdlv2_form_progress fp
                     ON fp.client_email = t.client_email AND fp.practitioner_user_id = t.practitioner_id
             INNER JOIN {$wpdb->users} u ON u.ID = fp.client_user_id
             WHERE t.source = 'full_report' AND t.status <> 'revoked'
               AND t.created_at <= NOW() - INTERVAL 7 DAY
               AND t.created_at >= NOW() - INTERVAL 30 DAY
               AND fp.deleted_at IS NULL AND fp.stage3_completed_at IS NULL
               AND fp.token_expires_at > UTC_TIMESTAMP()
               AND NOT EXISTS ( SELECT 1 FROM {$wpdb->usermeta} m
                                WHERE m.user_id = fp.client_user_id AND m.meta_key = %s )
             GROUP BY fp.id
             ORDER BY bought_at
             LIMIT %d",
            self::SENT_META,
            self::PER_RUN
        ) );

        foreach ( $buyers as $b ) {
            $uid = (int) $b->client_user_id;
            // A person with two records (two practitioners) is reminded once.
            if ( get_user_meta( $uid, self::SENT_META, true ) ) continue;
            // Logs its own skip on a non-live box; nothing is marked, so the first real run still sends.
            if ( ! HDLV2_Env::gate( 'full_report_reminder client:' . $uid ) ) continue;

            $sent = HDLV2_Email_Templates::full_report_reminder( array(
                'client_name'     => $b->client_name,
                'client_email'    => $b->client_email,
                'form_url'        => site_url( '/assessment/?token=' . $b->token ),
                'bought_at'       => $b->bought_at,
                'practitioner_id' => (int) $b->practitioner_user_id,
            ) );
            if ( $sent ) {
                update_user_meta( $uid, self::SENT_META, gmdate( 'Y-m-d H:i:s' ) );
            } else {
                error_log( '[HDLV2 full-report-reminder] send failed client:' . $uid . ' — not marked, the next run tries again.' );
            }
        }
    }
}
