<?php
/**
 * Lead Magnet Widget — Configuration, Invites & Lead Capture.
 *
 * Manages per-practitioner widget settings, invite tokens for direct
 * client links, and lead capture from both public embeds and invites.
 *
 * @package HDL_Longevity_V2
 * @since 0.1.0
 */

if ( ! defined( 'ABSPATH' ) ) {
    exit;
}

class HDLV2_Widget_Config {

    /**
     * Register all hooks for widget config + invites.
     */
    public function register_hooks() {
        add_action( 'rest_api_init', array( $this, 'register_rest_routes' ) );
        add_filter( 'rest_pre_serve_request', array( $this, 'add_lead_cors_headers' ), 15, 4 );

        // AJAX — config
        add_action( 'wp_ajax_hdlv2_save_widget_config', array( $this, 'ajax_save_config' ) );
        add_action( 'wp_ajax_hdlv2_get_widget_config', array( $this, 'ajax_get_config' ) );

        // AJAX — invites
        add_action( 'wp_ajax_hdlv2_create_invite', array( $this, 'ajax_create_invite' ) );
        add_action( 'wp_ajax_hdlv2_send_stage1_link', array( $this, 'ajax_send_stage1_link' ) );
        add_action( 'wp_ajax_hdlv2_get_invites', array( $this, 'ajax_get_invites' ) );
        // v0.46.20 — let a practitioner clean dead invite rows from the Sent
        // Invites tab. Hard-delete, scoped to own + expired/revoked only.
        add_action( 'wp_ajax_hdlv2_delete_invite', array( $this, 'ajax_delete_invite' ) );
        // v0.29.0 — debounced lookup so the Send-Invites form can show a
        // "found prior submission" hint before the practitioner clicks
        // Generate Link, surfacing the email-match contract that drives the
        // pre-fill flow. Practitioner-auth, nonce-gated.
        add_action( 'wp_ajax_hdlv2_widget_lead_lookup', array( $this, 'ajax_lead_lookup' ) );

        // AJAX — logo upload
        add_action( 'wp_ajax_hdlv2_upload_logo', array( $this, 'ajax_upload_logo' ) );

        // AJAX — V2 client list + WHY gate release
        add_action( 'wp_ajax_hdlv2_get_v2_clients', array( $this, 'ajax_get_v2_clients' ) );
        add_action( 'wp_ajax_hdlv2_release_why', array( $this, 'ajax_release_why' ) );

        // Cron — daily cleanup of stale pending leads + 24h reminder
        add_action( 'hdlv2_pending_leads_cleanup', array( $this, 'cron_cleanup_pending' ) );

        // Auto-seed widget_config when a user is promoted to um_practitioner.
        // Backfill for existing practitioners runs once via the activator's
        // Phase E migration (DB v2.2).
        add_action( 'set_user_role', array( __CLASS__, 'on_set_user_role' ), 10, 3 );

        add_action( 'wp_enqueue_scripts', array( $this, 'maybe_enqueue_dashboard_js' ) );
        add_shortcode( 'hdlv2_widget', array( $this, 'render_shortcode' ) );
    }

    /**
     * Ensure a widget_config row exists for the given user. Idempotent.
     *
     * Called from two places: the activator's Phase E backfill (existing
     * practitioners on plugin upgrade) and the set_user_role hook (new
     * practitioners). Returns true on actual insert, false on no-op.
     */
    public static function ensure_widget_config_for_user( $user_id ) {
        $user_id = absint( $user_id );
        if ( ! $user_id ) {
            return false;
        }

        $user = get_userdata( $user_id );
        if ( ! $user ) {
            return false;
        }

        global $wpdb;
        $table = $wpdb->prefix . 'hdlv2_widget_config';

        $exists = (int) $wpdb->get_var( $wpdb->prepare(
            "SELECT id FROM $table WHERE practitioner_user_id = %d LIMIT 1",
            $user_id
        ) );
        if ( $exists ) {
            return false;
        }

        $name = $user->display_name ?: $user->user_login;
        $wpdb->insert( $table, array(
            'practitioner_user_id' => $user_id,
            'practitioner_name'    => $name,
            'notification_email'   => $user->user_email,
        ) );

        return (bool) $wpdb->insert_id;
    }

    /**
     * Hook: when a user's role becomes um_practitioner, seed their widget_config row.
     */
    public static function on_set_user_role( $user_id, $role, $old_roles ) {
        if ( $role !== 'um_practitioner' ) {
            return;
        }
        self::ensure_widget_config_for_user( $user_id );
    }

    // ──────────────────────────────────────────────────────────────
    //  CORS
    // ──────────────────────────────────────────────────────────────

    public function add_lead_cors_headers( $served, $result, $request, $server ) {
        $route = $request->get_route();
        // Cross-origin endpoints called from practitioner-hosted widgets.
        $cors_routes = array(
            '/hdl-v2/v1/widget/lead',
            '/hdl-v2/v1/widget/verify-invite',
            '/hdl-v2/v1/widget/resend',
            // v0.35.0 (Phase O) — public widget pulls fresh display config
            // from this endpoint on every mount. Without CORS the cross-
            // origin fetch from the practitioner's host site is blocked,
            // the 1.5s safety timer kicks in, and the widget falls back to
            // the embed's data-* attributes — defeating the set-and-forget
            // promise. Read-only safe-subset response; CORS '*' is fine.
            '/hdl-v2/v1/widget/public-config',
        );
        if ( in_array( $route, $cors_routes, true ) ) {
            header( 'Access-Control-Allow-Origin: *' );
            header( 'Access-Control-Allow-Methods: GET, POST, OPTIONS' );
            header( 'Access-Control-Allow-Headers: Content-Type' );
            header( 'Access-Control-Max-Age: 86400' );
            header_remove( 'Access-Control-Allow-Credentials' );
        }
        return $served;
    }

    // ──────────────────────────────────────────────────────────────
    //  SHORTCODE
    // ──────────────────────────────────────────────────────────────

    public function render_shortcode( $atts ) {
        $atts = shortcode_atts( array(
            'practitioner_id' => get_current_user_id(),
        ), $atts, 'hdlv2_widget' );

        $user_id = absint( $atts['practitioner_id'] );
        $config  = $this->get_config( $user_id );

        $practitioner_name = $config ? $config->practitioner_name : '';
        $logo_url          = $config ? $config->logo_url : '';
        $logo_shape        = $config && ! empty( $config->logo_shape ) ? $config->logo_shape : 'square';
        $cta_text          = $config ? $config->cta_text : 'Book a session';
        $cta_link          = $config ? $config->cta_link : '';
        $theme_color       = $config ? $config->theme_color : '#3d8da0';

        wp_enqueue_script(
            'hdlv2-widget-shortcode',
            HDLV2_PLUGIN_URL . 'widget/hdl-lead-magnet.js',
            array(),
            HDLV2_VERSION . '.' . filemtime( HDLV2_PLUGIN_DIR . 'widget/hdl-lead-magnet.js' ),
            true
        );

        $api_url = rest_url( 'hdl-v2/v1/widget/lead' );

        return sprintf(
            '<div class="hdl-rate-widget" '
            . 'data-practitioner-id="%d" '
            . 'data-practitioner-name="%s" '
            . 'data-logo="%s" '
            . 'data-logo-shape="%s" '
            . 'data-cta-text="%s" '
            . 'data-cta-link="%s" '
            . 'data-api="%s" '
            . 'data-verify-api="%s" '
            . 'data-color="%s">'
            . '</div>',
            $user_id,
            esc_attr( $practitioner_name ),
            esc_url( $logo_url ),
            esc_attr( $logo_shape ),
            esc_attr( $cta_text ),
            esc_url( $cta_link ),
            esc_url( $api_url ),
            esc_url( rest_url( 'hdl-v2/v1/widget/verify-invite' ) ),
            esc_attr( $theme_color )
        );
    }

    // ──────────────────────────────────────────────────────────────
    //  DASHBOARD JS
    // ──────────────────────────────────────────────────────────────

    public function maybe_enqueue_dashboard_js() {
        $user_id = get_current_user_id();
        if ( ! $user_id || ! HDLV2_Compatibility::is_practitioner( $user_id ) ) {
            return;
        }

        // Plan 87 — "Client Tools" asks and answers in the page's own dialog and message (hdlv2-ui-modal.js), never
        // the browser's box. Registered here too because this script loads on every page for a practitioner;
        // where the Clients page registered it first, this registration is a no-op.
        wp_register_script(
            'hdlv2-ui-modal',
            HDLV2_PLUGIN_URL . 'assets/js/hdlv2-ui-modal.js',
            array(),
            HDLV2_VERSION,
            true
        );
        wp_enqueue_script(
            'hdlv2-dashboard',
            HDLV2_PLUGIN_URL . 'assets/js/hdlv2-dashboard.js',
            array( 'hdlv2-loading', 'hdlv2-ui-modal' ),
            HDLV2_VERSION,
            true
        );
        wp_enqueue_style( 'hdlv2-loading-css' );

        wp_enqueue_script(
            'hdlv2-widget',
            HDLV2_PLUGIN_URL . 'widget/hdl-lead-magnet.js',
            array(),
            HDLV2_VERSION,
            true
        );

        $config = $this->get_config( $user_id );
        $config_arr = $config ? array(
            'practitioner_name'             => $config->practitioner_name,
            'clinic_name'                   => ! empty( $config->clinic_name ) ? $config->clinic_name : '',
            'logo_url'                      => $config->logo_url,
            'logo_shape'                    => ! empty( $config->logo_shape ) ? $config->logo_shape : 'square',
            'cta_text'                      => $config->cta_text,
            'cta_link'                      => $config->cta_link,
            'webhook_url'                   => $config->webhook_url,
            'notification_email'            => $config->notification_email,
            'theme_color'                   => $config->theme_color,
            'show_book_button_after_widget' => ! empty( $config->show_book_button_after_widget ),
        ) : array();

        wp_localize_script( 'hdlv2-dashboard', 'hdlv2_dashboard', array(
            'ajax_url'        => admin_url( 'admin-ajax.php' ),
            'rest_base'       => rest_url(),
            'nonce'           => wp_create_nonce( 'hdlv2_widget_config' ),
            // v0.35.0 (Phase O) — proper REST nonce for X-WP-Nonce header.
            // The pre-existing AJAX nonce above was being mis-passed as a
            // REST nonce on /dashboard/clients (the .catch() swallowed the
            // 403); the new Pending Leads inbox needs auth to succeed
            // reliably for Confirm/Reject, so we expose the right one.
            'rest_nonce'      => wp_create_nonce( 'wp_rest' ),
            'v1_nonce'        => wp_create_nonce( 'health_tracker_nonce' ),
            'practitioner_id' => $user_id,
            // Plan 100 — Pending Leads says the client page's word ("Upgrade") in the new layout.
            'dashboard_layout' => class_exists( 'HDLV2_Practitioner_Dashboard' ) && HDLV2_Practitioner_Dashboard::dashboard_layout_on(),
            'widget_js_url'   => HDLV2_PLUGIN_URL . 'widget/hdl-lead-magnet.js',
            'widget_page_url' => site_url( '/rate-of-ageing-widget/' ),
            // v0.36.6 — clients_url drives the booking-link banner CTA's
            // fallback redirect when the practitioner clicks "Open Widget
            // Settings →" from a page that doesn't host the V1 invite-client
            // popup (e.g. the homepage on LIVE post-deploy 2026-05-10).
            // Without this, the CTA's click handler had no popup/button to
            // attach to and silently no-op'd → dead button reported by
            // Quim. Filterable so any rename of the V1 clients page slug
            // doesn't break the deeplink.
            'clients_url'     => apply_filters( 'hdlv2_clients_dashboard_url', site_url( '/clients/' ) ),
            'config'          => $config_arr,
            'embed_code'      => $config ? HDLV2_Widget_Renderer::generate_embed_code( $user_id, $config_arr ) : '',
            // v0.47.90 — shows the "Send Stage 1 link" card (paid mode + ticket page set).
            'stage1_link_ready' => '' !== self::stage1_link_page( $config ),
        ) );
    }

    // ──────────────────────────────────────────────────────────────
    //  REST ROUTES
    // ──────────────────────────────────────────────────────────────

    public function register_rest_routes() {
        // Config CRUD (practitioner auth)
        register_rest_route( 'hdl-v2/v1', '/widget/config', array(
            array(
                'methods'             => 'GET',
                'callback'            => array( $this, 'rest_get_config' ),
                'permission_callback' => array( $this, 'check_practitioner_permission' ),
            ),
            array(
                'methods'             => 'POST',
                'callback'            => array( $this, 'rest_save_config' ),
                'permission_callback' => array( $this, 'check_practitioner_permission' ),
            ),
        ) );

        // Lead capture (public)
        register_rest_route( 'hdl-v2/v1', '/widget/lead', array(
            'methods'             => 'POST',
            'callback'            => array( $this, 'rest_capture_lead' ),
            'permission_callback' => '__return_true',
        ) );

        // Create invite (practitioner auth)
        register_rest_route( 'hdl-v2/v1', '/widget/invite', array(
            'methods'             => 'POST',
            'callback'            => array( $this, 'rest_create_invite' ),
            'permission_callback' => array( $this, 'check_practitioner_permission' ),
        ) );

        // Verify invite (public — called by widget JS)
        register_rest_route( 'hdl-v2/v1', '/widget/verify-invite', array(
            'methods'             => 'GET',
            'callback'            => array( $this, 'rest_verify_invite' ),
            'permission_callback' => '__return_true',
        ) );

        // List invites (practitioner auth)
        register_rest_route( 'hdl-v2/v1', '/widget/invites', array(
            'methods'             => 'GET',
            'callback'            => array( $this, 'rest_list_invites' ),
            'permission_callback' => array( $this, 'check_practitioner_permission' ),
        ) );

        // Resend the verification email for an existing pending lead.
        // Public + rate-limited via TIER_PUBLIC in rate-limit-policy.
        register_rest_route( 'hdl-v2/v1', '/widget/resend', array(
            'methods'             => 'POST',
            'callback'            => array( $this, 'rest_resend_verification' ),
            'permission_callback' => '__return_true',
        ) );

        // ── v0.35.0 (Phase O) Practitioner-Confirm Widget Flow ───────
        // Pending Leads inbox feed (practitioner auth)
        register_rest_route( 'hdl-v2/v1', '/widget/leads/pending', array(
            'methods'             => 'GET',
            'callback'            => array( $this, 'rest_list_pending_leads' ),
            'permission_callback' => array( $this, 'check_practitioner_permission' ),
        ) );

        // Confirm a pending lead → magic link to client (practitioner auth)
        register_rest_route( 'hdl-v2/v1', '/widget/leads/confirm', array(
            'methods'             => 'POST',
            'callback'            => array( $this, 'rest_confirm_lead' ),
            'permission_callback' => array( $this, 'check_practitioner_permission' ),
        ) );

        // v0.48.15 — confirm up to 20 pending leads in one call (H7).
        register_rest_route( 'hdl-v2/v1', '/widget/leads/confirm-bulk', array(
            'methods'             => 'POST',
            'callback'            => array( $this, 'rest_confirm_leads_bulk' ),
            'permission_callback' => array( $this, 'check_practitioner_permission' ),
        ) );

        // v0.48.16 — reject up to 20 pending leads in one call (H7, Quim 2026-10-14).
        register_rest_route( 'hdl-v2/v1', '/widget/leads/reject-bulk', array(
            'methods'             => 'POST',
            'callback'            => array( $this, 'rest_reject_leads_bulk' ),
            'permission_callback' => array( $this, 'check_practitioner_permission' ),
        ) );

        // Reject a pending lead → silent shadow-ban (practitioner auth)
        register_rest_route( 'hdl-v2/v1', '/widget/leads/reject', array(
            'methods'             => 'POST',
            'callback'            => array( $this, 'rest_reject_lead' ),
            'permission_callback' => array( $this, 'check_practitioner_permission' ),
        ) );

        // Public widget config — read-only safe subset for embedded widgets.
        // Replaces baked-in data-cta-link / data-theme-color so the embed
        // code becomes set-and-forget. Practitioner updates Widget Settings,
        // every embed picks up the new value on next page load.
        register_rest_route( 'hdl-v2/v1', '/widget/public-config', array(
            'methods'             => 'GET',
            'callback'            => array( $this, 'rest_get_public_config' ),
            'permission_callback' => '__return_true',
        ) );
    }

    public function check_practitioner_permission() {
        return HDLV2_Compatibility::is_practitioner( get_current_user_id() );
    }

    // ──────────────────────────────────────────────────────────────
    //  REST: CONFIG
    // ──────────────────────────────────────────────────────────────

    public function rest_get_config( $request ) {
        $config = $this->get_config( get_current_user_id() );
        return rest_ensure_response( $config ?: array() );
    }

    public function rest_save_config( $request ) {
        $user_id = get_current_user_id();
        $data    = $this->sanitize_config( $request->get_json_params() );

        // v0.29.0 — parity with ajax_save_config(): the public widget result
        // page now demotes Continue-to-Stage-2 to the invite path only, so
        // Book-a-Session is the only post-result CTA on the public page —
        // a missing booking link would leave the result page with no CTA at
        // all. Same enforcement on REST as the AJAX admin form.
        if ( empty( $data['cta_link'] ) ) {
            return new WP_Error( 'cta_link_required', 'Booking Link is required.', array( 'status' => 400 ) );
        }
        // v0.29.1 — the practitioner needs to know about incoming leads.
        if ( empty( $data['notification_email'] ) || ! is_email( $data['notification_email'] ) ) {
            return new WP_Error( 'notification_email_required', 'A valid lead notification email is required.', array( 'status' => 400 ) );
        }

        $result  = $this->save_config( $user_id, $data );

        if ( is_wp_error( $result ) ) {
            return $result;
        }

        return rest_ensure_response( array(
            'success'    => true,
            'embed_code' => HDLV2_Widget_Renderer::generate_embed_code( $user_id, $data ),
        ) );
    }

    // ──────────────────────────────────────────────────────────────
    //  REST: LEAD CAPTURE (with invite completion + email dedup)
    // ──────────────────────────────────────────────────────────────

    /**
     * Lead capture — Phase 1 of the verification flow.
     *
     * Visitor fills the widget on practitioner site → this endpoint:
     *   1. Validates submission (format, MX, honeypot, per-recipient cooldown)
     *   2. Stores a row in wp_hdlv2_pending_leads — NO real account created
     *   3. Sends a verification email with a unique 64-hex token link
     *   4. Returns the (server-calculated) rate so the widget can show it instantly
     *
     * Account creation, practitioner notification, Make.com Stage 1 PDF webhook,
     * and the widget_leads tracking row only fire once the visitor clicks the
     * verification link — see ::handle_verification_click().
     *
     * Backwards-compatible response shape: { success, rate, pending: true }.
     * The widget JS (post-verification update) reads `pending` to switch
     * the on-screen "Continue" button into a "check your email" card.
     */
    public function rest_capture_lead( $request ) {
        $params = $request->get_json_params();

        // ── Honeypot — bots fill every field; silently accept and discard. ──
        // Tier-1 bot defense; real users never see/touch the 'website' field.
        if ( ! empty( $params['website'] ) ) {
            return rest_ensure_response( array( 'success' => true, 'pending' => true ) );
        }

        // Plan 83 addendum 1 — with hdlv2_ff_safety_acknowledge on, the "I understand"
        // tick is checked before the busy gate: an unticked answer is refused here with
        // a 400 the widget never holds, instead of a 503 that puts it on the holding
        // list only to be dropped at play-back. Switch off: the order is as before.
        $acknowledged = null;
        if ( class_exists( 'HDLV2_Safety_Content' ) && HDLV2_Safety_Content::acknowledge_enabled() ) {
            $acknowledged = HDLV2_Safety_Content::acknowledge_record( $params['safety_ack'] ?? null );
            if ( ! $acknowledged ) {
                return new WP_Error( 'acknowledge_required', 'These answers could not be accepted.', array( 'status' => 400 ) );
            }
        }

        // v0.48.16 — busy gate. Under a spike the widget takes a 503 and
        // keeps the answers on the Brevo holding list instead (invite and
        // ticket holders see "not saved yet" and send again).
        if ( HDLV2_Stage1_Drain::is_busy() ) {
            HDLV2_Stage1_Drain::note_busy();
            $busy = new WP_REST_Response( array(
                'code'    => 'server_busy',
                'message' => 'We are busy right now. Please try again in a minute.',
                'data'    => array( 'status' => 503 ),
            ), 503 );
            $busy->header( 'Retry-After', '60' );
            return $busy;
        }

        $practitioner_id = isset( $params['practitioner_id'] ) ? absint( $params['practitioner_id'] ) : 0;
        if ( ! $practitioner_id ) {
            return new WP_Error( 'missing_practitioner', 'Practitioner ID is required.', array( 'status' => 400 ) );
        }

        // Validate practitioner_id exists in widget_config — generic 400 so we
        // don't leak which IDs are real (token-enumeration defense).
        $config = $this->get_config( $practitioner_id );
        if ( ! $config ) {
            return new WP_Error( 'invalid_practitioner', 'Submission could not be processed.', array( 'status' => 400 ) );
        }

        // Optional invite-token completion — preserves the practitioner-issued
        // direct-link flow. Invite tokens are pre-trusted (the practitioner
        // explicitly created them for a known client) so they SKIP the
        // verification step and fall through to the legacy immediate flow.
        $invite_id    = null;
        $invite_token = isset( $params['invite_token'] ) ? sanitize_text_field( $params['invite_token'] ) : '';
        $invite       = $invite_token ? self::get_valid_invite( $invite_token ) : null;
        // v0.48.23 — a 30-day challenge link buys the videos, not the Full
        // Report: its Stage 1 takes the public path below (pending lead,
        // Stage 1 PDF with the offer page), as a visitor with no link does.
        // Its own practitioner's paid widget still takes it (Stage 1 comes
        // with the challenge), for the buyer's own email only (see below).
        $challenge_invite = null;
        if ( $invite && isset( $invite->source ) && 'challenge' === $invite->source ) {
            $challenge_invite = (int) $invite->practitioner_id === $practitioner_id ? $invite : null;
            $invite           = null;
        }

        // v0.47.85 — paid mode (widget_config.access_mode). A paid widget
        // takes answers only with a valid invite of THIS practitioner. A paid
        // Stage 1 ticket (source 'paid_stage1') is one such invite, but it
        // buys the PUBLIC path: pending lead, PDF, practitioner Confirm. It
        // never takes the fast path below, and it is claimed only once the
        // submission has passed validation (see "claim the ticket").
        $paid_mode   = isset( $config->access_mode ) && 'paid' === $config->access_mode;
        // v0.48.34 — a Healthspan Timeline link takes the same path (the full nine
        // questions, the claim, the lead tied to the ticket); its reply also carries
        // the consent key (see the end of the public path).
        $is_ticket   = $invite && isset( $invite->source ) && in_array( $invite->source, array( 'paid_stage1', 'timeline_link' ), true );
        $ticket_id   = null;
        // v0.48.15 — a Full Report ticket only ever opens its own practitioner's form.
        $is_full     = $invite && isset( $invite->source ) && 'full_report' === $invite->source;
        if ( $invite && ( $paid_mode || $is_ticket || $is_full ) && (int) $invite->practitioner_id !== $practitioner_id ) {
            $invite = null;
        }
        if ( $paid_mode && ! $invite && ! $challenge_invite ) {
            // v0.47.89 — a repeat post of a ticket whose lead is on file gets
            // the first answer back, however long after the first post.
            $saved = self::saved_ticket_reply( $invite_token, $practitioner_id );
            if ( $saved ) {
                return rest_ensure_response( $saved );
            }
            return new WP_Error(
                'ticket_required',
                'This report needs a personal link, and this one is missing, already used or out of date. Your answers were not saved.',
                array( 'status' => 403 )
            );
        }
        if ( $invite && $is_ticket ) {
            $ticket_id = (int) $invite->id;
        } elseif ( $invite ) {
            // v0.48.15 — marked used only once the client record exists (fast path below).
            $invite_id = (int) $invite->id;
        }

        // Extract lead fields (V2: 9-question format)
        $visitor_name  = sanitize_text_field( $params['name'] ?? '' );
        $visitor_email = sanitize_email( $params['email'] ?? '' );
        $visitor_phone = sanitize_text_field( $params['phone'] ?? '' );
        $visitor_age   = isset( $params['q1_age'] ) ? absint( $params['q1_age'] ) : null;
        $rate          = isset( $params['rate_of_ageing_result'] ) ? floatval( $params['rate_of_ageing_result'] ) : null;

        // v0.47.83 — optional coarse location (country + state) resolved by
        // the widget via the healthdatalab.com geo edge function. Invalid or
        // absent → empty strings; NEVER an error (informational only, and a
        // partner-site ad-blocker killing the geo fetch must not cost a lead).
        $visitor_loc = self::sanitize_visitor_location(
            $params['visitor_country'] ?? '',
            $params['visitor_region'] ?? ''
        );

        // ── Email validation — format + MX record (catches typos + dead domains). ──
        // v0.48.24 — before the link-email checks below, so an empty or
        // malformed email gets this answer, not "another email address".
        if ( ! $visitor_email || ! is_email( $visitor_email ) ) {
            return new WP_Error( 'invalid_email', 'Please enter a valid email address.', array( 'status' => 400 ) );
        }
        $email_check = self::validate_email_deliverable( $visitor_email );
        if ( is_wp_error( $email_check ) ) {
            return $email_check;
        }

        // v0.48.15 — a Full Report ticket was bought for one email. The answers
        // land on that email's client record, never on one the visitor types:
        // the record is found by email, so a typed address would open someone
        // else's assessment.
        if ( $is_full && $invite_id && 0 !== strcasecmp( $visitor_email, (string) $invite->client_email ) ) {
            return new WP_Error( 'email_mismatch', 'This personal link belongs to another email address. Please use the email you bought the report with.', array( 'status' => 403 ) );
        }
        // v0.48.23 — the challenge link is reusable, so past a paid gate it
        // opens Stage 1 for the buyer's own email only.
        if ( $paid_mode && $challenge_invite && 0 !== strcasecmp( $visitor_email, (string) $challenge_invite->client_email ) ) {
            return new WP_Error( 'email_mismatch', 'This personal link belongs to another email address. Please use the email you bought the challenge with.', array( 'status' => 403 ) );
        }

        // Build Stage 1 answers from widget payload
        $stage1_data = array();
        foreach ( array( 'q1_age', 'q1_sex', 'q2a', 'q2b', 'q3', 'q4', 'q5', 'q6', 'q7', 'q8', 'q9' ) as $field ) {
            if ( isset( $params[ $field ] ) ) {
                $stage1_data[ $field ] = sanitize_text_field( $params[ $field ] );
            }
        }
        if ( isset( $stage1_data['q1_age'] ) ) {
            $stage1_data['q1_age'] = absint( $stage1_data['q1_age'] );
        }
        if ( isset( $stage1_data['q2a'] ) ) {
            $stage1_data['q2a'] = absint( $stage1_data['q2a'] );
        }

        // Server-side calculation (validate widget result)
        $server_result = null;
        if ( ! empty( $stage1_data['q1_age'] ) && ! empty( $stage1_data['q9'] ) ) {
            $server_result = HDLV2_Rate_Calculator::calculate_quick( $stage1_data );
            $stage1_data['server_result'] = $server_result;
            $rate = $server_result['rate'];
        }

        // ── Front-door safety screen (v0.43.0) - flag-gated. Carry the ticked
        // safety answers inside stage1_data so they ride through BOTH Stage-1
        // paths: invite-fast-path -> complete_signup() now; public path ->
        // widget_leads -> rest_confirm_lead -> complete_signup() later. Flags
        // are computed deterministically in complete_signup(). Inert when the
        // flag is off or nothing valid was ticked.
        // Plan 83 (hdlv2_ff_safety_acknowledge) — Matthew's decision of 2026-12-11: the
        // free check collects no red-flag ticks. A lead comes only with the "I understand"
        // tick from step 01 (refused at the top, before anything is written or claimed),
        // and safety answers are never read, so no flag, flag letter or "needs attention"
        // follows. The tick is kept under _safety_ack, which every outbound copy and AI
        // prompt already leaves out.
        if ( $acknowledged ) {
            $stage1_data['_safety_ack'] = $acknowledged;
        } elseif ( get_option( 'hdlv2_ff_safety_screen', false )
             && isset( $params['safety'] )
             && class_exists( 'HDLV2_Safety_Screen' ) ) {
            $clean_safety = HDLV2_Safety_Screen::sanitize_input( $params['safety'] );
            if ( ! empty( $clean_safety ) ) {
                $stage1_data['_safety'] = $clean_safety;
                // v0.48.66 — the "I have read this" press (notice, version, country; the
                // server stamps the time). Junk, or a press for a notice these ticks never
                // show (v0.48.67), is dropped; the lead is never refused for it.
                $ack = class_exists( 'HDLV2_Safety_Content' ) && HDLV2_Safety_Content::enabled() ? HDLV2_Safety_Content::sanitize_ack( $params['safety_ack'] ?? null, $clean_safety ) : null;
                if ( $ack ) {
                    $stage1_data['_safety_ack'] = $ack;
                }
            }
        }

        // v0.29.1 — Submit dedupe. A double-click on "See My Results" or a
        // flaky network → retry would otherwise fire the practitioner-notify
        // email and Make.com Stage 1 PDF webhook twice. record_widget_lead()
        // already upserts the row, but the dispatch helper isn't idempotent.
        // 60s window keyed on (practitioner, email[, invite]); cached payload
        // returned verbatim on repeat. Belt-and-braces: the widget JS also
        // disables the submit button on click.
        // v0.48.34 — a Healthspan Timeline link has its own slot: the same email through a second
        // link within the minute must claim that link, not get the first one's reply.
        // plan 58 (W-b) — and this post's answers and age: only the same post again gets the first reply,
        // never another person's (or a corrected) result for the same address.
        $dedupe_scope = $invite_id ?: ( $ticket_id && 'timeline_link' === $invite->source ? 'tl' . $ticket_id : 'public' );
        $dedupe_key   = 'hdlv2_lead_dedup_' . md5( $practitioner_id . '|' . $visitor_email . '|' . $dedupe_scope . '|' . wp_json_encode( self::stage1_answers( $stage1_data ) ) );
        $cached     = get_transient( $dedupe_key );
        if ( is_array( $cached ) ) {
            return rest_ensure_response( $cached );
        }

        // ── INVITE-TOKEN FAST PATH ──
        // Practitioner-issued invite tokens are pre-trusted (the practitioner
        // explicitly created them for a known client). They bypass the
        // verification cycle and create the user/form_progress immediately.
        if ( $invite_id ) {
            $form_token = self::complete_signup( array(
                'practitioner_id' => $practitioner_id,
                'visitor_name'    => $visitor_name,
                'visitor_email'   => $visitor_email,
                'visitor_phone'   => $visitor_phone,
                'visitor_age'     => $visitor_age,
                'rate'            => $rate,
                'stage1_data'     => $stage1_data,
                'invite_id'       => $invite_id,
                'config'          => $config,
                'visitor_country' => $visitor_loc['country'],
                'visitor_region'  => $visitor_loc['region'],
                // v0.41.24 — "New Lead from Your Widget" email suppressed.
                // Make.com Module 40 fires its own "New Lead" email with the
                // Stage 1 PDF, which is the canonical practitioner copy. The
                // wp_mail version was a duplicate. send_make_pdf remains true
                // so the Make.com fan-out still fires.
                'send_practitioner_notify' => false,
                'send_make_pdf'   => true,
                // v0.48.15 — an invite opens the Full Report straight away, so
                // its Stage 1 PDF has no sales page (offer_show "0").
                'offer_show'      => false,
            ) );

            if ( ! $form_token ) {
                // No client record: leave the invite unused so the link still works.
                return new WP_Error( 'signup_failed', 'We could not save your answers. Please try again in a moment; your personal link still works.', array( 'status' => 500 ) );
            }
            $this->complete_invite( $invite_id );

            $invite_response = array(
                'success'    => true,
                'form_token' => $form_token,
                'rate'       => $rate,
            );
            set_transient( $dedupe_key, $invite_response, 60 );
            return rest_ensure_response( $invite_response );
        }

        // ── PUBLIC PATH (no invite token) — v0.35.0 (Phase O, revised) ──
        // Lead capture lands in the practitioner's Pending Leads inbox.
        // status='pending', stage1_data persisted (no TTL).
        //
        // Both the Make.com Stage 1 PDF webhook AND the practitioner notify
        // email fire NOW. Per Quim 2026-05-07: the client should still
        // receive their PDF + gauge summary at submission, AND the
        // practitioner should still receive their copy. The "spam-resistant"
        // gate is content-only: the Make.com Stage 1 client email no longer
        // includes the "Continue to the full assessment" button. The
        // visitor reads "your practitioner is reviewing your snapshot" and
        // waits for the magic-link email that fires only when the
        // practitioner explicitly clicks Confirm.
        //
        // The form_token passed to Make.com here is a synthetic cache key
        // (deterministic hash of practitioner_id|email) so the PDFMonkey
        // gauge image filename is stable across re-submissions and
        // legitimate workflows. It's never used as an auth token because
        // there's no form_progress row keyed on it — the post-Confirm magic
        // link uses a real token instead.
        // v0.47.85 — claim the ticket. One UPDATE that only a pending/opened
        // row can satisfy, so two posts racing on the same ticket cannot both
        // record a lead. Given back below if the lead could not be saved.
        // v0.47.89 — the claim and the lead write share one transaction, so
        // a worker that dies between them leaves the ticket unused.
        if ( $ticket_id ) {
            global $wpdb;
            $wpdb->query( 'START TRANSACTION' );
            if ( ! $this->claim_ticket( $ticket_id ) ) {
                $wpdb->query( 'ROLLBACK' );
                // Lost to a twin of this same post: answer as the twin did.
                $saved = self::saved_ticket_reply( $invite_token, $practitioner_id );
                if ( $saved ) {
                    return rest_ensure_response( $saved );
                }
                return new WP_Error( 'ticket_required', 'This personal link has already been used. Your answers were not saved.', array( 'status' => 403 ) );
            }
        }

        $lead_id = self::record_widget_lead( array(
            'practitioner_id' => $practitioner_id,
            'visitor_name'    => $visitor_name,
            'visitor_email'   => $visitor_email,
            'visitor_phone'   => $visitor_phone,
            'visitor_age'     => $visitor_age,
            'rate'            => $rate,
            'stage1_data'     => $stage1_data,
            'visitor_country' => $visitor_loc['country'],
            'visitor_region'  => $visitor_loc['region'],
            'invite_id'       => $ticket_id,
            // v0.48.25 — the buyer's own answers through their challenge link.
            'requeue_rejected' => $challenge_invite && 0 === strcasecmp( $visitor_email, (string) $challenge_invite->client_email ),
        ) );

        if ( $ticket_id && ! $lead_id ) {
            $wpdb->query( 'ROLLBACK' );
            // Kept for a table engine without transactions.
            $wpdb->update(
                $wpdb->prefix . 'hdlv2_widget_invites',
                array( 'status' => 'opened', 'completed_at' => null ),
                array( 'id' => $ticket_id )
            );
            error_log( '[HDLV2 paid-stage1] lead not saved for ticket ' . $ticket_id . ' — ticket released.' );
            return new WP_Error( 'lead_not_saved', 'We could not save your answers. Please try again in a moment; your personal link still works.', array( 'status' => 500 ) );
        }
        // Plan 53 — the row as this post wrote it, read once: the consent key and the buy pass below
        // are both signed over it, so a later post that replaces the row (one row per address) ends
        // both. With a ticket it is read before the COMMIT, inside the claim's transaction, so another
        // post for the same address cannot land between the write and the read.
        $link_ticket = $ticket_id && $lead_id && 'timeline_link' === $invite->source && class_exists( 'HDLV2_Timeline_Links' );
        $pass_on     = HDLV2_Offer::browser_pass_on( $practitioner_id );
        $stored      = null;
        if ( $lead_id && ( $link_ticket || $pass_on ) ) {
            global $wpdb;
            $stored = $wpdb->get_row( $wpdb->prepare(
                "SELECT * FROM {$wpdb->prefix}hdlv2_widget_leads WHERE id = %d",
                (int) $lead_id
            ) );
        }
        if ( $ticket_id ) {
            $wpdb->query( 'COMMIT' );
        }
        // v0.48.16 — the row IS the lead now (the drain sends the PDF from
        // it), so a failed write is a failure: the widget keeps the answers.
        if ( ! $lead_id ) {
            return new WP_Error( 'lead_not_saved', 'We could not save your answers. Please try again in a moment.', array( 'status' => 500 ) );
        }

        // ── Front-door safety screen (v0.45.0) — fire flag emails at PUBLIC
        // submit. The public path defers complete_signup() (and the safety
        // notify inside it) to practitioner Confirm, which is too slow for a
        // self-harm / HARD-symptom disclosure. Fire the same client +
        // practitioner emails NOW via the shared notify() path, then carry the
        // messaged-stamped flags on the lead so Confirm dedups (no re-send).
        // Wrapped so a flag/email failure can NEVER break lead capture — the
        // visitor already has their on-screen result.
        if ( $lead_id
             && get_option( 'hdlv2_ff_safety_screen', false )
             && ! empty( $stage1_data['_safety'] )
             && class_exists( 'HDLV2_Safety_Screen' ) ) {
            try {
                $stamped = HDLV2_Safety_Screen::process_lead( array(
                    'client_email'         => $visitor_email,
                    'client_name'          => $visitor_name,
                    'practitioner_user_id' => $practitioner_id,
                    'notice'               => class_exists( 'HDLV2_Safety_Content' ) ? HDLV2_Safety_Content::email_context( $stage1_data, $visitor_loc['country'] ) : null, // v0.48.66
                ), $stage1_data['_safety'] );

                if ( ! empty( $stamped ) ) {
                    // Carry the stamped flags on the lead. complete_signup()
                    // seeds form_progress.flags from this at Confirm so the
                    // process() call there sees them already-messaged.
                    global $wpdb;
                    $stage1_data['_safety_flags'] = $stamped;
                    $wpdb->update(
                        $wpdb->prefix . 'hdlv2_widget_leads',
                        array( 'stage1_data' => wp_json_encode( $stage1_data ) ),
                        array( 'id' => (int) $lead_id )
                    );
                }
            } catch ( \Throwable $e ) {
                error_log( '[HDLV2 safety-screen] process_lead failed for lead=' . $lead_id . ': ' . $e->getMessage() );
            }
        }

        // Synthetic 64-hex cache key for prerender_gauge_png() filename only.
        // Stable across repeat submissions for the same (practitioner, email)
        // so the gauge PNG cache hits on resubmission. Never used as an auth
        // token, never exposed in URLs, never stored.
        $cache_token = bin2hex( hash( 'sha256', $practitioner_id . '|' . $visitor_email, true ) );

        // v0.47.x (Option B) — stamp the synthetic cache token on the lead so
        // the Stage-1 PDF callback (POST /form/stage1-callback) can resolve
        // this public submission. The public path has no form_progress row yet
        // (created later on Confirm), so the callback would otherwise 404.
        // store_stage1_pdf() lands the file on the lead; complete_signup()
        // migrates the stored path onto form_progress at Confirm.
        if ( $lead_id ) {
            global $wpdb;
            $wpdb->update(
                $wpdb->prefix . 'hdlv2_widget_leads',
                array( 'stage1_cache_token' => $cache_token ),
                array( 'id' => (int) $lead_id ),
                array( '%s' ),
                array( '%d' )
            );
        }

        // v0.48.16 — nothing leaves the server in this request: the Stage 1
        // PDF (gauge PNG + Make.com) is sent by HDLV2_Stage1_Drain within a
        // minute, from the row just written (stage1_fired_at NULL).

        $public_response = array(
            'success' => true,
            'rate'    => $rate,
        );
        // v0.49.37 (plan 118) — the free check's result goes by e-mail only: the answer to the browser carries no
        // result, so a made-up address shows nothing (Matthew, 2026-12-15). The widget never read `rate` here. Keyed on the
        // invite found, not the token sent: a made-up token takes this same public path (review 2026-12-15). Page-level
        // only: the nine answers are scored in the browser too, so this hides the number from the page, not from a tool.
        if ( ! $invite && HDLV2_Offer::email_only( $practitioner_id ) ) {
            unset( $public_response['rate'] );
        }
        set_transient( $dedupe_key, $public_response, 60 );
        // v0.48.34 — the key the consent card needs, only in this reply to the browser that
        // sent the answers: never cached, so a repeat post with the same email gets none.
        if ( $link_ticket ) {
            if ( $stored ) {
                $public_response['link_key'] = HDLV2_Timeline_Links::consent_key( $ticket_id, $stored );
            }
            HDLV2_Timeline_Links::ticket_used( $ticket_id, $lead_id, $visitor_age );
        }
        // v0.48.85 (plan 2k) — the pass for the result page's Buy button, the same way: only in this
        // reply, signed over the row as stored now (HDLV2_Offer::browser_pass). For every row, so every
        // successful reply has one shape (review F4): a pass for a row already confirmed or rejected opens
        // nothing, as the open route needs the lead confirmed by the purchase's own ticket.
        if ( $pass_on && $stored ) {
            $public_response['buy_pass'] = HDLV2_Offer::browser_pass( $visitor_email, $practitioner_id, (int) $lead_id, self::lead_digest( $stored ) );
        }
        return rest_ensure_response( $public_response );
    }

    /**
     * Upsert a widget_leads row keyed on (practitioner_user_id, visitor_email).
     *
     * Public-path widget submissions write here every time (since v0.29.0).
     * Used as the prefill source when a practitioner subsequently issues a
     * Send-Invites link for the same email — see lookup_widget_lead().
     *
     * v0.35.0 (Phase O) status semantics:
     *   - New row INSERT: explicit status='pending' so the row appears in the
     *     practitioner's Pending Leads inbox.
     *   - Existing row UPDATE: status is INTENTIONALLY OMITTED from the
     *     update set so a re-submission for an already-confirmed or
     *     already-rejected email does NOT re-queue the row in the inbox.
     *     The latest 9 answers and updated created_at are still persisted
     *     so the prefill source stays fresh, but the practitioner's
     *     decision sticks.
     *
     * @param array $args { practitioner_id, visitor_name, visitor_email,
     *                     visitor_age, rate, stage1_data }
     * @return int Inserted or updated row id (0 on hard failure).
     */
    private static function record_widget_lead( $args ) {
        global $wpdb;
        $table = $wpdb->prefix . 'hdlv2_widget_leads';

        $practitioner_id = (int) $args['practitioner_id'];
        $visitor_email   = (string) $args['visitor_email'];

        // Common columns — written by both INSERT and UPDATE.
        $common = array(
            'visitor_name'         => (string) ( $args['visitor_name'] ?? '' ),
            'visitor_age'          => isset( $args['visitor_age'] ) ? (int) $args['visitor_age'] : null,
            'rate_of_ageing'       => isset( $args['rate'] ) ? (float) $args['rate'] : null,
            'stage1_data'          => wp_json_encode( $args['stage1_data'] ?? array() ),
        );

        // v0.47.83 — location written ONLY when the submission carried one,
        // so a later geo-blocked resubmission can never blank a previously
        // captured location (same keep-the-last-known rule on both branches).
        if ( ! empty( $args['visitor_country'] ) ) {
            $common['visitor_country'] = (string) $args['visitor_country'];
            $common['visitor_region']  = (string) ( $args['visitor_region'] ?? '' );
        }
        // v0.47.85 — the paid Stage 1 ticket this submission used, if any.
        if ( ! empty( $args['invite_id'] ) ) {
            $common['invite_id'] = (int) $args['invite_id'];
        }
        // v0.48.16 — the phone travels with the row: the drain sends the
        // Stage 1 PDF later and reads everything from here.
        if ( '' !== (string) ( $args['visitor_phone'] ?? '' ) ) {
            $common['visitor_phone'] = substr( (string) $args['visitor_phone'], 0, 40 );
        }

        $existing_id = (int) $wpdb->get_var( $wpdb->prepare(
            "SELECT id FROM $table WHERE practitioner_user_id = %d AND visitor_email = %s ORDER BY id DESC LIMIT 1",
            $practitioner_id, $visitor_email
        ) );

        if ( $existing_id ) {
            // UPDATE — bump created_at so the inbox sort surfaces the latest
            // re-submission, but DO NOT touch status. A confirmed or rejected
            // row stays in its terminal state on resubmission.
            $update_row = $common;
            $update_row['created_at'] = current_time( 'mysql' );
            // v0.48.16 — new answers send a new Stage 1 PDF (the drain picks
            // the row up again); the same answers posted twice do not.
            $old_answers = json_decode( (string) $wpdb->get_var( $wpdb->prepare( "SELECT stage1_data FROM $table WHERE id = %d", $existing_id ) ), true );
            if ( self::stage1_answers( $old_answers ) !== self::stage1_answers( $args['stage1_data'] ?? array() ) ) {
                $update_row['stage1_fired_at'] = null;
            }
            $ok = $wpdb->update( $table, $update_row, array( 'id' => $existing_id ) );
            // v0.47.83 — optional columns may not exist yet (deploy window
            // before the Phase AG / AK migration, or a failed migration). The
            // lead data must never be lost over an optional field: retry
            // the write without them.
            if ( false === $ok && self::drop_optional_columns( $update_row ) ) {
                $wpdb->update( $table, $update_row, array( 'id' => $existing_id ) );
            }
            // v0.47.85 — a paid submission must reach the practitioner's
            // Pending Leads even if an earlier free one from this email was
            // rejected. A confirmed row stays confirmed (already a client).
            // v0.48.25 — a challenge buyer's own submission too.
            if ( ! empty( $args['invite_id'] ) || ! empty( $args['requeue_rejected'] ) ) {
                $wpdb->query( $wpdb->prepare(
                    "UPDATE $table SET status = 'pending', rejected_at = NULL WHERE id = %d AND status = 'rejected'",
                    $existing_id
                ) );
            }
            return $existing_id;
        }

        // INSERT — new lead. Explicit status='pending' (also the schema
        // default, but spelled out so the intent is locally readable).
        // created_at on the site clock, as the UPDATE branch writes it, so the
        // hourly volume alert reads one clock (v0.48.16).
        $insert_row = $common + array(
            'practitioner_user_id' => $practitioner_id,
            'visitor_email'        => $visitor_email,
            'status'               => 'pending',
            'created_at'           => current_time( 'mysql' ),
        );
        $ok = $wpdb->insert( $table, $insert_row );
        // v0.47.83 — same missing-column belt as the UPDATE branch above.
        if ( false === $ok && self::drop_optional_columns( $insert_row ) ) {
            $ok = $wpdb->insert( $table, $insert_row );
        }
        return false === $ok ? 0 : (int) $wpdb->insert_id;
    }

    /**
     * v0.48.16 — send the Stage 1 PDF for one public lead row, exactly as the
     * request did before the drain (HDLV2_Stage1_Drain) took it over.
     *
     * @param object $row widget_leads row.
     * @return bool false when the practitioner has no widget config (logged).
     */
    public static function fire_stage1_for_lead( $row ) {
        $practitioner_id = (int) $row->practitioner_user_id;
        $config          = ( new self() )->get_config( $practitioner_id );
        if ( ! $config ) {
            error_log( '[HDLV2 stage1-drain] no config for practitioner ' . $practitioner_id . ' — lead=' . (int) $row->id . ' not sent.' );
            return false;
        }
        $email  = (string) $row->visitor_email;
        $stage1 = json_decode( (string) $row->stage1_data, true );
        // v0.49.41 (plan 127) — a lead this person's own Full Report purchase confirmed is not sold the report again.
        global $wpdb;
        $paid_first = ! empty( $row->invite_id ) && 'full_report' === $wpdb->get_var( $wpdb->prepare(
            "SELECT source FROM {$wpdb->prefix}hdlv2_widget_invites WHERE id = %d",
            (int) $row->invite_id
        ) );
        self::dispatch_post_signup_artifacts( array(
            'practitioner_id'          => $practitioner_id,
            'visitor_name'             => (string) $row->visitor_name,
            'visitor_email'            => $email,
            'visitor_phone'            => (string) ( $row->visitor_phone ?? '' ),
            'visitor_age'              => null !== $row->visitor_age ? (int) $row->visitor_age : null,
            'rate'                     => null !== $row->rate_of_ageing ? (float) $row->rate_of_ageing : null,
            'stage1_data'              => is_array( $stage1 ) ? $stage1 : array(),
            // The synthetic cache key the request stored; the same hash when it did not.
            'form_token'               => ! empty( $row->stage1_cache_token ) ? (string) $row->stage1_cache_token : bin2hex( hash( 'sha256', $practitioner_id . '|' . $email, true ) ),
            'config'                   => $config,
            'invite_id'                => null,
            // v0.41.24 — Make.com Module 40 sends the practitioner's "New Lead" email.
            'send_practitioner_notify' => false,
            'send_make_pdf'            => true,
            // v0.49.37 (plan 118) — only the public free check's letter can be the e-mail-only one; a ticket's
            // lead (paid Stage 1, a Timeline link) saw its result on the page and keeps today's letter.
            'email_only_road'          => empty( $row->invite_id ),
            'offer_show'               => ! $paid_first,
        ) );
        return true;
    }

    /**
     * v0.48.85 (plan 2k) — the digest a browser pass is signed over: the nine answers, the name and the
     * phone as the lead row holds them. A later submission under the same e-mail overwrites the row, so
     * the digest changes and the pass stops working. The keys the server adds (safety) are left out.
     */
    public static function lead_digest( $row ) {
        $data = json_decode( (string) ( $row->stage1_data ?? '' ), true );
        return hash( 'sha256', wp_json_encode( array( self::stage1_answers( $data ), (string) ( $row->visitor_name ?? '' ), (string) ( $row->visitor_phone ?? '' ) ) ) );
    }

    /** The nine answers only (no server_result / _safety*), for "did the answers change?". */
    private static function stage1_answers( $data ) {
        $data = is_array( $data ) ? $data : array();
        $out  = array();
        foreach ( array( 'q1_age', 'q1_sex', 'q2a', 'q2b', 'q3', 'q4', 'q5', 'q6', 'q7', 'q8', 'q9' ) as $k ) {
            $out[ $k ] = isset( $data[ $k ] ) ? (string) $data[ $k ] : '';
        }
        return $out;
    }

    /**
     * Strip the columns a server may not have yet (Phase AG location, Phase AK
     * phone + fired stamp). True when anything was removed, so a retry is worth it.
     */
    private static function drop_optional_columns( array &$row ) {
        $before = count( $row );
        unset( $row['visitor_country'], $row['visitor_region'], $row['visitor_phone'], $row['stage1_fired_at'] );
        return count( $row ) < $before;
    }

    /**
     * Look up the latest widget_leads row for (practitioner_id, email).
     * Returns the row object (with stage1_data still as a JSON string) or null.
     *
     * Used by:
     *   - rest_create_invite() / ajax_create_invite() — to snapshot stage1_data
     *     into widget_invites.prefill_stage1 at invite-creation time.
     *   - ajax_lead_lookup() — to surface a "match found" indicator in the
     *     practitioner's Send-Invites form before they generate the link.
     */
    private static function lookup_widget_lead( $practitioner_id, $email ) {
        global $wpdb;
        $row = $wpdb->get_row( $wpdb->prepare(
            "SELECT id, visitor_name, visitor_email, visitor_age, rate_of_ageing, stage1_data, created_at
             FROM {$wpdb->prefix}hdlv2_widget_leads
             WHERE practitioner_user_id = %d AND visitor_email = %s
             ORDER BY id DESC LIMIT 1",
            (int) $practitioner_id, (string) $email
        ) );
        return $row ?: null;
    }

    /**
     * The eleven stored answers a widget may be handed back, cleaned; null when there are none.
     * Whitelisted to the 11 known keys so arbitrary stored JSON is never echoed to a public endpoint.
     */
    private static function clean_prefill( $json ) {
        $decoded = ! empty( $json ) ? json_decode( $json, true ) : null;
        if ( ! is_array( $decoded ) ) {
            return null;
        }
        $allowed = array( 'q1_age', 'q1_sex', 'q2a', 'q2b', 'q3', 'q4', 'q5', 'q6', 'q7', 'q8', 'q9' );
        $prefill = array();
        foreach ( $allowed as $key ) {
            if ( ! array_key_exists( $key, $decoded ) ) {
                continue;
            }
            $val = $decoded[ $key ];
            if ( $key === 'q1_age' || $key === 'q2a' ) {
                $prefill[ $key ] = (int) $val;
            } elseif ( $key === 'q1_sex' ) {
                $sex = strtolower( (string) $val );
                if ( $sex === 'male' || $sex === 'female' ) {
                    $prefill[ $key ] = $sex;
                }
            } else {
                // q2b ('apple'|'pear'|'even') or q3-q9 letter answers.
                $prefill[ $key ] = sanitize_text_field( (string) $val );
            }
        }
        return $prefill ? $prefill : null;
    }

    /**
     * Plan 135 (K2) — a paid Full Report ticket holds no snapshot, but the buyer's nine answers wait in widget_leads
     * (status pending) when they closed the tab before the form opened. Read-only: the newest lead of the same
     * practitioner and address, saved after the ticket was made, still waiting. Returns its stage1_data JSON or null.
     * Ages, not dates: invites.created_at is the database clock, leads.created_at the site clock, so the cut-off is
     * the ticket's age in seconds taken from the site's own now.
     */
    private static function paid_lead_answers( $invite ) {
        if ( 'full_report' !== ( $invite->source ?? '' ) || empty( $invite->practitioner_id ) || empty( $invite->client_email ) ) {
            return null;
        }
        global $wpdb;
        $age = $wpdb->get_var( $wpdb->prepare(
            "SELECT TIMESTAMPDIFF(SECOND, created_at, NOW()) FROM {$wpdb->prefix}hdlv2_widget_invites WHERE id = %d",
            (int) $invite->id
        ) );
        if ( null === $age || false === $age ) {
            return null;
        }
        $since = gmdate( 'Y-m-d H:i:s', strtotime( current_time( 'mysql' ) . ' UTC' ) - max( 0, (int) $age ) );
        $lead  = $wpdb->get_row( $wpdb->prepare(
            "SELECT status, stage1_data FROM {$wpdb->prefix}hdlv2_widget_leads
             WHERE practitioner_user_id = %d AND visitor_email = %s AND created_at >= %s
             ORDER BY id DESC LIMIT 1",
            (int) $invite->practitioner_id, (string) $invite->client_email, $since
        ) );
        return $lead && 'pending' === $lead->status && ! empty( $lead->stage1_data ) ? $lead->stage1_data : null;
    }

    // ──────────────────────────────────────────────────────────────
    //  HELPERS — verification flow (private static so handle_verification_click
    //  in the init hook can call them without instantiating the class)
    // ──────────────────────────────────────────────────────────────

    /**
     * Format + DNS deliverability check. Returns null on pass, WP_Error on fail.
     * MX lookup uses checkdnsrr; falls back to A record (RFC 5321 implicit MX).
     * Skipped entirely when HDLV2_SKIP_MX_CHECK is defined (useful for local dev
     * with .test domains).
     */
    /**
     * v0.47.83 — Stage-1 lead location. Validate the OPTIONAL widget-supplied
     * visitor location (resolved client-side by the healthdatalab.com geo
     * edge function). Fail-open by design: invalid input is DISCARDED, never
     * an error — location is informational and must never block lead capture.
     * Country gates region: a region without a plausible ISO-3166 alpha-2
     * country code is meaningless on its own, so both drop together.
     *
     * @return array { country: 'US'|'' , region: 'Texas'|'' }
     */
    /** v0.48.42 — the Stage 1 question pictures (hdlv2_ff_question_motion; absent = off). */
    public static function question_motion_enabled() {
        return (bool) get_option( 'hdlv2_ff_question_motion', false );
    }

    /** v0.43.0; plan 83 — the tick screen shows only while the acknowledgement, which replaces it, is off. */
    private static function safety_screen_shown() {
        return (bool) get_option( 'hdlv2_ff_safety_screen', false )
            && ! ( class_exists( 'HDLV2_Safety_Content' ) && HDLV2_Safety_Content::acknowledge_enabled() );
    }

    public static function sanitize_visitor_location( $country_raw, $region_raw ) {
        $none = array( 'country' => '', 'region' => '' );
        if ( ! is_scalar( $country_raw ) ) {
            return $none;
        }
        $country = strtoupper( sanitize_text_field( (string) $country_raw ) );
        if ( ! preg_match( '/^[A-Z]{2}$/', $country ) ) {
            return $none;
        }
        $region = is_scalar( $region_raw ) ? sanitize_text_field( (string) $region_raw ) : '';
        $region = function_exists( 'mb_substr' ) ? mb_substr( $region, 0, 64 ) : substr( $region, 0, 64 );
        return array( 'country' => $country, 'region' => $region );
    }

    /**
     * "US"+"Texas" → "Texas, US" · "US"+"" → "US" · empty → "".
     * Single display source for the pending-lead row/panel AND the
     * confirmed-client Stage-1 tab (mirrors the 0.47.50 rule: display
     * strings are built server-side once, never re-derived in JS).
     */
    public static function format_visitor_location( $country, $region ) {
        $country = is_scalar( $country ) ? trim( (string) $country ) : '';
        $region  = is_scalar( $region ) ? trim( (string) $region ) : '';
        if ( '' === $country ) {
            return '';
        }
        return '' !== $region ? $region . ', ' . $country : $country;
    }

    private static function validate_email_deliverable( $email ) {
        if ( defined( 'HDLV2_SKIP_MX_CHECK' ) && HDLV2_SKIP_MX_CHECK ) {
            return null;
        }
        $at = strrpos( $email, '@' );
        if ( $at === false ) {
            return new WP_Error( 'invalid_email', 'Please enter a valid email address.', array( 'status' => 400 ) );
        }
        $domain = substr( $email, $at + 1 );
        if ( ! $domain || ! function_exists( 'checkdnsrr' ) ) {
            return null; // can't check — fail-open
        }
        if ( checkdnsrr( $domain, 'MX' ) || checkdnsrr( $domain, 'A' ) ) {
            return null;
        }
        return new WP_Error( 'undeliverable_email', 'That email domain doesn\'t accept mail. Please double-check the address.', array( 'status' => 400 ) );
    }

    /**
     * "kim@gmail.com" → "k***@gmail.com" — for the on-screen "we sent it to..." card.
     */
    public static function mask_email( $email ) {
        $at = strrpos( $email, '@' );
        if ( $at === false || $at === 0 ) return $email;
        $local  = substr( $email, 0, $at );
        $domain = substr( $email, $at );
        if ( strlen( $local ) <= 1 ) return $local . '***' . $domain;
        return $local[0] . str_repeat( '*', max( 3, strlen( $local ) - 1 ) ) . $domain;
    }

    /**
     * The Stage 1 report's gauge: the dial only. The PDF prints the rate and the interpretation pill
     * in its own type beside it (v0.30.0), so the image carries neither. v0.48.41 — public: the
     * client dashboard's Stage 1 card and Today's preview show this same picture.
     * v0.48.75 — flag hdlv2_ff_gauge_scale: the scale 0.8 · 0.9 · 1.1 · 1.4 printed on the curve (gauge_scale()).
     */
    public static function stage1_report_gauge_url( $rate ) {
        if ( ! $rate ) return '';
        $clamped = max( 0.8, min( 1.4, round( (float) $rate, 2 ) ) );
        $cfg = array(
            'type' => 'gauge',
            'data' => array( 'labels' => array('Slower','Average','Faster'), 'datasets' => array( array(
                'data' => array(0.9,1.1,1.4), 'value' => $clamped, 'minValue' => 0.8, 'maxValue' => 1.4,
                'backgroundColor' => self::GAUGE_PARTS,
                'borderWidth' => 1, 'borderColor' => 'rgba(255,255,255,0.8)', 'borderRadius' => 5,
            ) ) ),
            'options' => array(
                'layout' => array( 'padding' => array('top'=>30,'bottom'=>15,'left'=>15,'right'=>15) ),
                'plugins' => array( 'datalabels' => array('display'=>false) ),
                'needle' => array('radiusPercentage'=>2.5,'widthPercentage'=>4,'lengthPercentage'=>68,'color'=>'#004F59','shadowColor'=>'rgba(0,79,89,0.4)','shadowBlur'=>8,'shadowOffsetY'=>4,'borderWidth'=>2,'borderColor'=>'rgba(255,255,255,1)'),
                // v0.30.0 — disabled; premium template renders value typographically.
                'valueLabel' => array('display'=>false),
                'centerArea' => array('displayText'=>false,'backgroundColor'=>'transparent'),
                'arc' => array('borderWidth'=>0,'padding'=>2,'margin'=>3,'roundedCorners'=>true),
                // v0.30.0 — disabled; premium template renders interpretation as a pill.
                'subtitle' => array('display'=>false),
            ),
        );
        $scale = self::gauge_scale();
        if ( $scale ) {
            $cfg['data']['datasets'][0]              = array_merge( $cfg['data']['datasets'][0], $scale );
            $cfg['options']['plugins']['datalabels'] = array( 'display' => true );
        }
        return 'https://quickchart.io/chart?c=' . rawurlencode( wp_json_encode( $cfg ) ) . '&w=380&h=340&bkg=white';
    }

    /** The three coloured parts of a Stage 1 gauge: slower, average, faster. */
    const GAUGE_PARTS = array( 'rgba(67,191,85,0.95)', 'rgba(65,165,238,0.95)', 'rgba(255,111,75,0.95)' );

    /**
     * The scale on a Stage 1 gauge's curve, 0.8 · 0.9 · 1.1 · 1.4, as settings for the gauge's parts;
     * array() with hdlv2_ff_gauge_scale absent. The one place that knows where the four marks sit: the
     * PDF's gauge takes them from here, and so does the result page's gauge, which the widget draws
     * (v0.49.09, plan 18: they ride as gauge_scale in the widget's two settings answers).
     *
     * @return array
     */
    public static function gauge_scale() {
        if ( ! get_option( 'hdlv2_ff_gauge_scale', false ) ) return array();
        // A part of no width at each scale value: datalabels prints the part's value exactly
        // where the colour changes. The coloured parts, their borders and the needle draw as
        // before (pixel-equal with the labels off, 2026-11-17).
        $clear = 'rgba(0,0,0,0)';
        list( $green, $blue, $red ) = self::GAUGE_PARTS;
        return array(
            'data'            => array( 0.8, 0.9, 0.9, 1.1, 1.1, 1.4, 1.4 ),
            'backgroundColor' => array( $clear, $green, $clear, $blue, $clear, $red, $clear ),
            'borderWidth'     => array( 0, 1, 0, 1, 0, 1, 0 ),
            'datalabels'      => array(
                'display' => array( true, false, true, false, true, false, true ),
                // 0.8 and 1.4 under the two ends; 0.9 and 1.1 just outside the curve.
                'anchor'  => array( 'center', 'end', 'end', 'end', 'end', 'end', 'center' ),
                'align'   => array( 'bottom', 'end', 'end', 'end', 'end', 'end', 'bottom' ),
                'offset'  => 2,
                'color'   => '#2c3e50',
                'font'    => array( 'size' => 22, 'weight' => 'bold' ), // a family list makes QuickChart drop the bold
            ),
        );
    }

    /**
     * v0.49.15 (plan 21) — the Stage 1 result page in one column at every width: result_stack for the
     * widget's two settings answers with hdlv2_ff_stage1_result_stack on. Absent, neither gains a key.
     *
     * @return array
     */
    public static function result_stack_fields() {
        return get_option( 'hdlv2_ff_stage1_result_stack', false ) ? array( 'result_stack' => true ) : array();
    }

    /**
     * v0.49.16 (plan 22) — Matthew's own words from his drawing of 26 Nov on the Stage 1 result page:
     * result_words for the widget's two settings answers with hdlv2_ff_stage1_result_words on.
     *
     * @return array
     */
    public static function result_words_fields() {
        return get_option( 'hdlv2_ff_stage1_result_words', false ) ? array( 'result_words' => true ) : array();
    }

    /**
     * Build the QuickChart gauge URL for a rate. Centralised so all 3 callers
     * (verification email, practitioner notify, Make.com PDF payload) match.
     */
    private static function build_gauge_url( $rate ) {
        if ( ! $rate ) return '';
        $clamped = max( 0.8, min( 1.4, round( (float) $rate, 2 ) ) );
        if ( $clamped <= 0.9 )      { $sub_text = 'Slower';  $sub_color = 'rgba(67, 191, 85, 1)'; }
        elseif ( $clamped <= 1.1 )  { $sub_text = 'Average'; $sub_color = 'rgba(65, 165, 238, 1)'; }
        else                         { $sub_text = 'Faster';  $sub_color = 'rgba(255, 111, 75, 1)'; }

        $cfg = array(
            'type' => 'gauge',
            'data' => array(
                'labels'   => array( 'Slower', 'Average', 'Faster' ),
                'datasets' => array( array(
                    'data' => array( 0.9, 1.1, 1.4 ), 'value' => $clamped,
                    'minValue' => 0.8, 'maxValue' => 1.4,
                    'backgroundColor' => array( 'rgba(67,191,85,0.95)', 'rgba(65,165,238,0.95)', 'rgba(255,111,75,0.95)' ),
                    'borderWidth' => 1, 'borderColor' => 'rgba(255,255,255,0.8)', 'borderRadius' => 5,
                ) ),
            ),
            'options' => array(
                'layout'  => array( 'padding' => array( 'top'=>30, 'bottom'=>15, 'left'=>15, 'right'=>15 ) ),
                'plugins' => array( 'datalabels' => array( 'display' => false ) ),
                'needle'  => array( 'radiusPercentage'=>2.5, 'widthPercentage'=>4.0, 'lengthPercentage'=>68, 'color'=>'#004F59', 'shadowColor'=>'rgba(0,79,89,0.4)', 'shadowBlur'=>8, 'shadowOffsetY'=>4, 'borderWidth'=>2, 'borderColor'=>'rgba(255,255,255,1.0)' ),
                'valueLabel' => array( 'display'=>true, 'fontSize'=>36, 'fontFamily'=>"'Inter',sans-serif", 'fontWeight'=>'bold', 'color'=>'#004F59', 'backgroundColor'=>'transparent', 'bottomMarginPercentage'=>-10, 'padding'=>8 ),
                'centerArea' => array( 'displayText'=>false, 'backgroundColor'=>'transparent' ),
                'arc'        => array( 'borderWidth'=>0, 'padding'=>2, 'margin'=>3, 'roundedCorners'=>true ),
                'subtitle'   => array( 'display'=>true, 'text'=>$sub_text, 'color'=>$sub_color, 'font'=>array('size'=>20,'weight'=>'bold','family'=>"'Inter',sans-serif"), 'padding'=>array('top'=>8) ),
            ),
        );
        return 'https://quickchart.io/chart?c=' . rawurlencode( wp_json_encode( $cfg ) ) . '&w=380&h=340&bkg=white';
    }

    /**
     * Plain-language interpretation for a rate value.
     */
    public static function interpret_rate( $rate ) {
        if ( ! $rate )              return array( 'label' => '', 'message' => '' );
        $rate_disp = number_format( (float) $rate, 2 ); // v0.47.15 2-dp parity
        if ( $rate <= 0.95 )        return array( 'label' => 'Slower than average', 'message' => 'Your pace of ageing is ' . $rate_disp . '× — you\'re ageing slower than average. Your lifestyle factors are working in your favour.' );
        if ( $rate <= 1.05 )        return array( 'label' => 'Average',             'message' => 'Your pace of ageing is ' . $rate_disp . '× — roughly at the population average. Small changes could shift this significantly.' );
        return array( 'label' => 'Faster than average', 'message' => 'Your pace of ageing is ' . $rate_disp . '× — you\'re ageing faster than average. Targeted changes can bring this down.' );
    }

    /**
     * Render + dispatch the verification email. Returns true on send.
     * The actual HTML lives in HDLV2_Email_Templates::widget_verification.
     */
    private static function send_widget_verification_email( $data, $config ) {
        if ( ! class_exists( 'HDLV2_Email_Templates' ) ) {
            error_log( '[HDLV2 widget] HDLV2_Email_Templates missing — cannot send verification email.' );
            return false;
        }

        $rate_disp = $data['rate'] ? number_format( (float) $data['rate'], 2 ) : '';
        $interp    = self::interpret_rate( $data['rate'] );

        $html = HDLV2_Email_Templates::widget_verification( array(
            'client_name'        => $data['visitor_name'],
            'client_email'       => $data['visitor_email'],
            'rate'               => $rate_disp,
            'gauge_url'          => self::build_gauge_url( $data['rate'] ),
            'rate_message'       => $interp['message'],
            'practitioner_name'  => $data['practitioner_name'] ?: ( $config && $config->practitioner_name ? $config->practitioner_name : 'your practitioner' ),
            'practitioner_id'    => $data['practitioner_user_id'] ?? ( $config->practitioner_user_id ?? null ),
            'verify_url'         => $data['verify_url'],
            'reject_url'         => $data['reject_url'],
            'is_returning_user'  => ! empty( $data['is_returning_user'] ),
        ) );

        $subject = ! empty( $data['is_returning_user'] )
            ? 'Add ' . ( $data['practitioner_name'] ?: 'practitioner' ) . ' to your HDL account'
            : 'Confirm your ageing score — HealthDataLab';

        return wp_mail(
            $data['visitor_email'],
            $subject,
            $html,
            array( 'Content-Type: text/html; charset=UTF-8' )
        );
    }

    // ──────────────────────────────────────────────────────────────
    //  END HELPERS — back to legacy code (left in place but only
    //  reached via the invite-token fast path or explicit calls from
    //  complete_signup() inside ::handle_verification_click)
    // ──────────────────────────────────────────────────────────────

    /**
     * Legacy practitioner notification + Make.com PDF webhook block.
     * Only invoked once a verification has succeeded (or via invite fast path).
     * Preserved verbatim from the pre-verification flow so practitioner emails
     * and Make.com payloads are byte-identical to what they receive today.
     */
    private static function dispatch_post_signup_artifacts( $args ) {
        $practitioner_id = (int) $args['practitioner_id'];
        $visitor_name    = $args['visitor_name'];
        $visitor_email   = $args['visitor_email'];
        $visitor_phone   = $args['visitor_phone'] ?? '';
        $visitor_age     = $args['visitor_age'] ?? null;
        $rate            = $args['rate'];
        $stage1_data     = $args['stage1_data'];
        $form_token      = $args['form_token'];
        $config          = $args['config'];
        $send_notify     = ! empty( $args['send_practitioner_notify'] );
        $send_make_pdf   = ! empty( $args['send_make_pdf'] );

        // v0.46.21 (QA F4) — never ship internal / sensitive keys to external
        // automation. $stage1_data carries `_safety` (raw self-harm / serious-
        // symptom ticks — the most sensitive special-category data the funnel
        // collects), `_safety_flags` (full flag objects incl. practitioner_note
        // / client_facing_wording / is_crisis), and `server_result` (internal
        // rate-calc dump). Safety flags already have their own controlled
        // storage (form_progress.flags) + notify() path, so they do NOT belong
        // in the Stage-1 PDF payload or in a practitioner-pasted config webhook.
        // Build a sanitized copy for the two outbound sinks; the working
        // $stage1_data is left intact for the internal server_result read below.
        $stage1_data_outbound = $stage1_data;
        unset( $stage1_data_outbound['_safety'], $stage1_data_outbound['_safety_flags'], $stage1_data_outbound['_safety_ack'], $stage1_data_outbound['server_result'] );

        // Optional config webhook
        if ( $config && ! empty( $config->webhook_url )
             && ! HDLV2_Report_PDF::url_targets_reserved_ip( $config->webhook_url ) ) {
            // B.4 (§8.7 #5) — wp_safe_remote_post re-runs wp_http_validate_url at
            // FIRE time (rejects private/reserved/loopback IPs), closing the
            // TOCTOU / DNS-rebind window left by the save-time-only validation in
            // sanitize_config(); the url_targets_reserved_ip() pre-check also blocks
            // link-local/metadata that the safe wrapper misses. A practitioner's
            // real public webhook is unaffected.
            wp_safe_remote_post( $config->webhook_url, array(
                'body'    => wp_json_encode( $stage1_data_outbound + array(
                    'name'  => $visitor_name,
                    'email' => $visitor_email,
                    'phone' => $visitor_phone,
                    'rate_of_ageing_result' => $rate,
                ) ),
                'headers' => array( 'Content-Type' => 'application/json' ),
                'timeout' => 5,
            ) );
        }

        // Interpretation text — shared by both client and practitioner emails
        $interp       = 'Faster than average';
        $interp_color = '#FF6F4B';
        if ( $rate && $rate <= 0.95 ) {
            $interp = 'Slower than average'; $interp_color = '#43BF55';
        } elseif ( $rate && $rate <= 1.05 ) {
            $interp = 'Average'; $interp_color = '#41A5EE';
        }
        $gauge_url = self::build_gauge_url( $rate );

        if ( $send_notify && $config && ! empty( $config->notification_email ) ) {
            $subject = sprintf( 'New Lead: %s', $visitor_name ?: 'Unknown' );

            $n  = esc_html( $visitor_name ?: 'Not provided' );
            $e  = esc_html( $visitor_email ?: 'Not provided' );
            $er = esc_attr( $visitor_email );

            // Build QuickChart gauge URL (matches widget JS gaugeUrl())
            $gauge_url = '';
            if ( $rate ) {
                $clamped = max( 0.8, min( 1.4, round( $rate, 2 ) ) );
                $gauge_cfg = array(
                    'type' => 'gauge',
                    'data' => array(
                        'labels'   => array( 'Slower', 'Average', 'Faster' ),
                        'datasets' => array( array(
                            'data'            => array( 0.9, 1.1, 1.4 ),
                            'value'           => $clamped,
                            'minValue'        => 0.8,
                            'maxValue'        => 1.4,
                            'backgroundColor' => array( 'rgba(67,191,85,0.95)', 'rgba(65,165,238,0.95)', 'rgba(255,111,75,0.95)' ),
                            'borderWidth'     => 1,
                            'borderColor'     => 'rgba(255,255,255,0.8)',
                            'borderRadius'    => 5,
                        ) ),
                    ),
                    'options' => array(
                        'layout'  => array( 'padding' => array( 'top' => 30, 'bottom' => 15, 'left' => 15, 'right' => 15 ) ),
                        'plugins' => array( 'datalabels' => array( 'display' => false ) ),
                        'needle'  => array(
                            'radiusPercentage' => 2.5, 'widthPercentage' => 4.0, 'lengthPercentage' => 68,
                            'color' => '#004F59', 'shadowColor' => 'rgba(0,79,89,0.4)', 'shadowBlur' => 8, 'shadowOffsetY' => 4,
                            'borderWidth' => 2, 'borderColor' => 'rgba(255,255,255,1.0)',
                        ),
                        'valueLabel' => array(
                            'display' => true, 'fontSize' => 36, 'fontFamily' => "'Inter',sans-serif", 'fontWeight' => 'bold',
                            'color' => '#004F59', 'backgroundColor' => 'transparent', 'bottomMarginPercentage' => -10, 'padding' => 8,
                        ),
                        'centerArea' => array( 'displayText' => false, 'backgroundColor' => 'transparent' ),
                        'arc'        => array( 'borderWidth' => 0, 'padding' => 2, 'margin' => 3, 'roundedCorners' => true ),
                        'subtitle'   => array(
                            'display' => true, 'text' => $sub_text, 'color' => $sub_color,
                            'font' => array( 'size' => 20, 'weight' => 'bold', 'family' => "'Inter',sans-serif" ),
                            'padding' => array( 'top' => 8 ),
                        ),
                    ),
                );
                $gauge_url = 'https://quickchart.io/chart?c=' . rawurlencode( wp_json_encode( $gauge_cfg ) ) . '&w=380&h=340&bkg=white';
            }

            $body = '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="margin:0;padding:0;background:#f4f5f7;font-family:\'Inter\',-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,sans-serif;">'
                . '<div style="max-width:520px;margin:0 auto;padding:24px 16px;">'
                // Header
                . '<div style="text-align:center;padding:20px 0 16px;">'
                . '<span style="font-size:18px;font-weight:700;color:#004F59;letter-spacing:-0.3px;">HealthDataLab</span>'
                . '</div>'
                // Card
                . '<div style="background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,0.08);">'
                // Title bar
                . '<div style="background:#004F59;padding:16px 24px;">'
                . '<h2 style="margin:0;color:#fff;font-size:16px;font-weight:600;font-family:\'Poppins\',\'Inter\',-apple-system,BlinkMacSystemFont,\'Segoe UI\',sans-serif;">New Lead from Your Widget</h2>'
                . '</div>'
                . '<div style="padding:24px;">'
                // Contact
                . '<div style="margin-bottom:20px;">'
                . '<div style="font-size:11px;text-transform:uppercase;letter-spacing:0.5px;color:#888;margin-bottom:8px;font-weight:600;">Contact</div>'
                . '<div style="font-size:15px;font-weight:600;color:#111;">' . $n . '</div>'
                . '<div style="font-size:13px;color:#555;">' . $e . '</div>'
                . '</div>'
                // Gauge chart
                . ( $gauge_url ? '<div style="text-align:center;margin-bottom:16px;">'
                . '<img src="' . esc_url( $gauge_url ) . '" alt="Rate of Ageing Gauge" style="width:100%;max-width:320px;display:block;margin:0 auto;">'
                . '</div>' : '' )
                // Rate of ageing highlight
                . '<div style="background:#f8f9fb;border-radius:10px;padding:16px;margin-bottom:20px;text-align:center;">'
                . '<div style="font-size:11px;text-transform:uppercase;letter-spacing:0.5px;color:#888;margin-bottom:6px;font-weight:600;">Rate of Ageing</div>'
                . '<div style="font-size:32px;font-weight:700;color:#004F59;">' . ( $rate ? number_format( $rate, 2 ) : '—' ) . '</div>'
                . '<div style="font-size:13px;font-weight:500;color:' . $interp_color . ';">' . $interp . '</div>'
                . '</div>'
                // Age summary (only data available from Stage 1)
                . ( $visitor_age ? '<table cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-bottom:20px;"><tr>'
                . '<td width="50%" style="padding:0 4px 0 0;"><div style="background:#f8f9fb;border:1px solid #eef0f3;border-radius:10px;padding:14px 8px;text-align:center;">'
                . '<div style="font-size:10px;text-transform:uppercase;letter-spacing:0.5px;color:#888;margin-bottom:4px;font-weight:600;">Chrono Age</div>'
                . '<div style="font-size:24px;font-weight:700;color:#004F59;line-height:1.2;">' . $visitor_age . '</div>'
                . '</div></td>'
                . '<td width="50%" style="padding:0 0 0 4px;"><div style="background:#f8f9fb;border:1px solid #eef0f3;border-radius:10px;padding:14px 8px;text-align:center;">'
                . '<div style="font-size:10px;text-transform:uppercase;letter-spacing:0.5px;color:#888;margin-bottom:4px;font-weight:600;">Questions</div>'
                . '<div style="font-size:24px;font-weight:700;color:#004F59;line-height:1.2;">9 of 9</div>'
                . '</div></td>'
                . '</tr></table>' : '' )
                // v0.35.0 (Phase O) — primary CTA: review the lead in the
                // practitioner's dashboard. Hash deeplink #hdlv2-pending-leads
                // is intercepted by hdlv2-dashboard.js to auto-open the
                // Client Tools modal on the Pending Leads tab. The mailto
                // below stays as a secondary action for cases where the
                // practitioner wants to email the lead directly without
                // confirming first.
                . '<div style="text-align:center;margin-bottom:14px;">'
                . '<a href="' . esc_url( site_url( '/clients/#hdlv2-pending-leads' ) ) . '" style="display:inline-block;padding:12px 32px;background:#3d8da0;color:#fff;border-radius:8px;text-decoration:none;font-size:14px;font-weight:600;">Review in your dashboard &rarr;</a>'
                . '<p style="margin:10px 0 0;font-size:11px;color:#888;line-height:1.5;">Confirm to send the client their next-step magic link, or reject if it looks like spam.</p>'
                . '</div>'
                // Secondary CTA — direct reply (legacy, kept for direct-contact use cases)
                . ( $visitor_email ? '<div style="text-align:center;">'
                . '<a href="mailto:' . $er . '?subject=Your%20Rate%20of%20Ageing%20Results" style="display:inline-block;padding:8px 20px;background:#fff;color:#3d8da0;border:1px solid #3d8da0;border-radius:8px;text-decoration:none;font-size:13px;font-weight:600;">Reply to ' . $n . ' directly</a>'
                . '</div>' : '' )
                . '</div></div>'
                // Footer
                . '<div style="text-align:center;padding:16px;font-size:11px;color:#aaa;">'
                . 'This lead came from your HealthDataLab embedded widget.'
                . '</div>'
                . '</div></body></html>';

            $headers = array( 'Content-Type: text/html; charset=UTF-8' );
            wp_mail( $config->notification_email, $subject, $body, $headers );
        }

        // (Legacy "client results email + Continue to Stage 2 magic link" block
        //  removed — clients now receive the verification email INSTEAD, with the
        //  results gauge + verify_url that auto-logs them in. Single email path,
        //  no duplicate magic-link surface.)

        if ( $send_make_pdf && $rate ) {
            $practitioner_data = get_userdata( $practitioner_id );
            // The Stage 1 report's dial (v0.48.41: one helper, the client dashboard shows it too).
            $s1_gauge_url = self::stage1_report_gauge_url( $rate );

            // Practitioner logo — canonical helper with HDL fallback because
            // this surface (Stage 1 result page email + PDFMonkey Stage 1
            // template) renders the URL directly into <img src>. An empty
            // string would show a broken-image placeholder. The Final Report
            // cover surface deliberately does NOT use the fallback because
            // its template has a Liquid avatar branch for empty values. (v0.29.4)
            $prac_logo       = HDLV2_Practitioner::get_logo_url( (int) $practitioner_id, true );
            // v0.36.0 (Phase P) — paired shape detection. PDFMonkey Stage 1
            // template can render the logo in the right white pill (square→
            // circle, wordmark→letterbox, tall→portrait) so wordmarks no
            // longer get circle-cropped at the 13mm footer slot.
            $prac_logo_shape = HDLV2_Practitioner::get_logo_shape( (int) $practitioner_id, true );

            // Pre-render the gauge to a short on-domain URL. The full QuickChart
            // URL is ~1,800 chars which breaks Gmail's image proxy (URL-length
            // limit) and PDFMonkey's image fetcher. We download once and serve a
            // tiny ~80-char URL from /wp-content/uploads/hdlv2-gauges/. (v0.22.3)
            $gauge_for_payload = self::prerender_gauge_png( $s1_gauge_url, $form_token, 'stage1' );
            if ( ! $gauge_for_payload ) {
                $gauge_for_payload = $s1_gauge_url;
            }

            // v0.30.0 — Stage 1 PDF premium-template fields.
            // Deterministic copy: rate-banded headline + strongest factor +
            // priority focus, picked by HDLV2_Stage1_Commentary over the
            // user's 9 answers. Same builder the web result page uses.
            // Static libraries, zero AI calls, zero external HTTP.
            $commentary = HDLV2_Stage1_Commentary::build_structured(
                $stage1_data,
                isset( $stage1_data['server_result'] ) && is_array( $stage1_data['server_result'] )
                    ? $stage1_data['server_result']
                    : array( 'rate' => (float) $rate ),
                (string) $visitor_name
            );

            $offer_show  = ( $args['offer_show'] ?? true ) && HDLV2_Offer::applies_to( $practitioner_id );
            $band        = HDLV2_Stage1_Commentary::band_key( $rate );
            $band_video  = HDLV2_Stage1_Commentary::band_videos( $practitioner_id )[ $band ] ?? '';
            $pdf_payload = array(
                // v0.22.8 — Make.com Final Report scenario now gates each route
                // by report_type (Route 1 = final, Route 2 = stage1, Route 3 =
                // draft, Route 4 = stage2_why). All four V2 webhook constants
                // point to the same scenario URL, so this field is required
                // here or the Stage 1 webhook hits no matching route and
                // silently drops (no PDF, no email).
                'report_type'            => 'stage1',
                'client_name'            => $visitor_name,
                'client_email'           => $visitor_email,
                'client_phone'           => $visitor_phone,
                'practitioner_id'        => $practitioner_id,
                'practitioner_name'      => $practitioner_data ? $practitioner_data->display_name : '',
                'practitioner_email'     => $practitioner_data ? $practitioner_data->user_email : '',
                'practitioner_logo_url'   => $prac_logo,
                'practitioner_logo_shape' => $prac_logo_shape,
                // Cast to clean string — Make.com webhook structure caches type
                // on first received payload; sending a guaranteed string avoids
                // empty renders downstream when float vs null is ambiguous.
                'rate_of_ageing'         => number_format( (float) $rate, 2, '.', '' ),
                'gauge_url'              => $gauge_for_payload,
                'report_date'            => current_time( 'Y-m-d' ),
                'stage1_data'            => $stage1_data_outbound, // v0.46.21 (QA F4) — sanitized: no _safety/_safety_flags/server_result
                'form_token'             => $form_token,
                'callback_url'           => rest_url( 'hdl-v2/v1/form/stage1-callback' ),
                // v0.47.11 — Make's Stage-1 route POSTs the rendered PDF back to
                // /form/stage1-callback (Bearer this secret, hash_equals'd by
                // valid_secret()). Same constant draft/final/flight already send,
                // so the Make module uses {{1.callback_secret}} identically — no
                // secret baked into the blueprint. Without this the callback 403s.
                'callback_secret'        => defined( 'HDLV2_MAKE_CALLBACK_SECRET' ) ? HDLV2_MAKE_CALLBACK_SECRET : '',
                'timestamp'              => current_time( 'c' ),
                // v0.30.0 — premium template fields. Plain text from
                // HDLV2_Stage1_Commentary::build_structured(). Make.com
                // forwards these unchanged into the PDFMonkey payload.
                'headline_text'          => $commentary['headline_text'],
                // F1 (0.47.43) — force a stable 1-dp STRING (e.g. "45.9", "46.0"),
                // mirroring rate_of_ageing above and the Final-Report payload
                // (final-report.php number_format(...,1)). A raw float drops the
                // decimal on whole numbers (46.0 → JSON 46), so the Make email /
                // PDFMonkey Stage-1 PDF could render an integer while the client
                // page + practitioner tile (both 1 dp) do not. Same source value
                // (HDLV2_Stage1_Commentary::biological_age); format only.
                'biological_age'         => number_format( (float) $commentary['biological_age'], 1, '.', '' ),
                // F2 (0.47.44) — top-level chronological age for the Make Stage-1
                // email, which renders {{1.chronological_age}}. Previously absent
                // at top level (only inside stage1_data.q1_age, which the PDF reads)
                // so the email rendered blank. Same value the PDF shows (q1_age).
                // Guaranteed non-null STRING per this payload's type-cache
                // convention (see the rate_of_ageing note above).
                'chronological_age'      => (string) (int) ( $stage1_data['q1_age'] ?? 0 ),
                'strongest_topic'        => $commentary['strongest_topic'],
                'strongest_text'         => $commentary['strongest_text'],
                'priority_topic'         => $commentary['priority_topic'],
                'priority_text'          => $commentary['priority_text'],
                // v0.48.50 — the band and its video for the Stage 1 email (W10);
                // one edge with the result page's words (HDLV2_Stage1_Commentary::band_key).
                'band'                   => $band,
                'band_video_url'         => $band_video,
                // v0.49.08 (plan 16) — the film's picture for the e-mail to show as the link to the
                // film; '' when the band has no film. A string either way, like its neighbours.
                'band_video_thumb_url'   => '' !== $band_video ? HDLV2_Stage1_Commentary::film_cover_url() : '',
            )
            // v0.48.15 — the Full Report offer for page 2 (string keys, one
            // setting: HDLV2_Offer). offer_show "0" hides page 2 for a buyer who
            // already paid for the Full Report. v0.48.50: + offer_code_ends.
            + HDLV2_Offer::payload_keys( $offer_show );
            // Where the offer shows, the link carries the lead's address (v0.48.73: no code)
            // and opens the buying page for the lead's band (v0.48.77); v0.48.81 (plan 2h): + the
            // inbox pass, behind hdlv2_ff_straight_to_form.
            if ( $offer_show ) {
                $pdf_payload = array_merge( $pdf_payload, HDLV2_Offer::personal( $visitor_email, $band, $practitioner_id ) );
            }
            // v0.49.37 (plan 118) — the e-mail-only letter: Make sends no client PDF and the new letter, whose
            // buttons open Stripe. Off (or another road): no new key, so the payload is byte for byte today's.
            if ( $offer_show && ! empty( $args['email_only_road'] ) && HDLV2_Offer::email_only( $practitioner_id ) ) {
                $pdf_payload = array_merge( $pdf_payload, HDLV2_Offer::email_only_keys( $visitor_email, $practitioner_id ) );
            }

            $stage1_webhook = defined( 'HDLV2_MAKE_STAGE1_PDF' ) ? HDLV2_MAKE_STAGE1_PDF : '';
            if ( ! $stage1_webhook ) {
                error_log( '[HDLV2] Stage 1 PDF webhook not configured — define HDLV2_MAKE_STAGE1_PDF in wp-config.php' );
            }

            wp_remote_post( $stage1_webhook, array(
                'body'      => wp_json_encode( $pdf_payload ),
                'headers'   => array( 'Content-Type' => 'application/json' ),
                'timeout'   => 5,
                'blocking'  => false,
            ) );
        }

        // dispatch helper returns nothing — caller already returned a REST response
    }

    /**
     * v0.22.3 — Pre-render the Stage 1 QuickChart gauge as a local PNG.
     *
     * Long QuickChart URLs (~1,800 chars) break Gmail's image proxy and
     * PDFMonkey's image fetcher, leaving the gauge as a broken image in
     * the result email and PDF. Downloading once and serving from
     * /wp-content/uploads/hdlv2-gauges/<token>.png keeps the URL short
     * (~80 chars), on-domain, and free of third-party fetch dependencies
     * at email-render time.
     *
     * Token is sanitised to hex-only so the filename is always safe for
     * the filesystem and the public URL.
     *
     * @param string $remote_url The QuickChart URL.
     * @param string $token      The form token (used as the filename).
     * @return string|null Public URL of the saved PNG, or null on failure
     *                     (caller falls back to the remote URL).
     */
    /**
     * v0.22.8 — was prerender_stage1_gauge(); now public + suffix-keyed so the
     * Final Report webhook (HDLV2_Final_Report::fire_webhook) can reuse the
     * same logic. Different webhooks may compute different rates for the
     * same client, so we key the cached file by `<token>-<suffix>.png`
     * (e.g. <token>-stage1.png vs <token>-final.png) to avoid stale-rate
     * collisions across stages.
     */
    public static function prerender_gauge_png( $remote_url, $token, $suffix ) {
        $token  = preg_replace( '/[^a-f0-9]/', '', (string) $token );
        $suffix = preg_replace( '/[^a-z0-9_-]/', '', strtolower( (string) $suffix ) );
        if ( strlen( $token ) < 32 || $suffix === '' ) {
            return null;
        }

        $uploads = wp_upload_dir();
        if ( empty( $uploads['basedir'] ) || empty( $uploads['baseurl'] ) ) {
            return null;
        }

        $dir  = trailingslashit( $uploads['basedir'] ) . 'hdlv2-gauges';
        if ( ! file_exists( $dir ) && ! wp_mkdir_p( $dir ) ) {
            return null;
        }

        // v0.28.11 — cache key now includes a config version. Any change
        // to `build_gauge_url()` settings (valueLabel.display, subtitle,
        // colours, etc.) should bump GAUGE_CACHE_VERSION so old PNGs are
        // ignored and fresh ones generated. Without this, my v0.28.10
        // valueLabel.display:false fix had no effect on already-cached
        // PNGs (every existing client kept seeing the duplicate value
        // text baked into the pixels). See class-hdlv2-staged-form.php
        // build_gauge_url for the current settings.
        $cache_version = 'v5';   // bump only if the picture can change while its address stays the same: the address fingerprint below already gives any changed gauge setting its own file (v0.48.76: v0.48.75's v6 taken back, so a merge re-makes no saved picture; v0.47.4: rate-sensitive key — was keyed only on practitioner|email, served stale needle on rate change; v0.32.0 HDL status palette)
        // Fingerprint the actual gauge URL (encodes rate + colours) so a changed rate
        // for the same practitioner|email re-renders instead of serving a stale needle.
        $url_fp   = substr( hash( 'sha256', (string) $remote_url ), 0, 12 );
        $filename = $token . '-' . $suffix . '-' . $cache_version . '-' . $url_fp . '.png';
        $path = $dir . '/' . $filename;
        $url  = trailingslashit( $uploads['baseurl'] ) . 'hdlv2-gauges/' . $filename;

        // Cache hit — already pre-rendered.
        if ( file_exists( $path ) && filesize( $path ) > 1000 ) {
            return $url;
        }

        $res = wp_remote_get( $remote_url, array( 'timeout' => 15 ) );
        if ( is_wp_error( $res ) ) {
            error_log( '[HDLV2] Gauge prerender (' . $suffix . ') failed: ' . $res->get_error_message() );
            return null;
        }
        if ( wp_remote_retrieve_response_code( $res ) !== 200 ) {
            error_log( '[HDLV2] Gauge prerender (' . $suffix . ') HTTP ' . wp_remote_retrieve_response_code( $res ) );
            return null;
        }

        $body = wp_remote_retrieve_body( $res );
        if ( ! $body || strlen( $body ) < 1000 ) {
            return null;
        }

        if ( false === file_put_contents( $path, $body ) ) {
            error_log( '[HDLV2] Gauge prerender (' . $suffix . '): file_put_contents failed for ' . $path );
            return null;
        }

        return $url;
    }

    /**
     * Promote a verified visitor (or invite-fast-path visitor) into a real
     * account + form_progress + V1 link + widget_leads tracking row.
     * Returns the form_progress token (used to build the magic link).
     *
     * Called from:
     *   - rest_capture_lead() invite-token fast path (pre-trusted)
     *   - handle_verification_click() (post-verification)
     */
    private static function complete_signup( $args ) {
        global $wpdb;

        $practitioner_id = (int) $args['practitioner_id'];
        $visitor_name    = $args['visitor_name'];
        $visitor_email   = $args['visitor_email'];
        $visitor_phone   = $args['visitor_phone'] ?? '';
        $visitor_age     = $args['visitor_age'] ?? null;
        $rate            = $args['rate'];
        $stage1_data     = $args['stage1_data'];
        $invite_id       = $args['invite_id'] ?? null;
        $config          = $args['config'] ?? null;
        // v0.47.83 — coarse lead location (already sanitized by the callers:
        // rest_capture_lead validates fresh input, rest_confirm_lead reads the
        // stored columns). Empty = unknown; written only when present.
        $visitor_country = (string) ( $args['visitor_country'] ?? '' );
        $visitor_region  = (string) ( $args['visitor_region'] ?? '' );

        // v0.45.0 — the public path fired the safety emails at SUBMIT and
        // carried the messaged-stamped flags on the lead
        // (stage1_data._safety_flags). Lift them out: (a) seed
        // form_progress.flags below so the process() call at the end DEDUPS
        // instead of re-sending, and (b) keep the carrier out of the persisted
        // stage1_data. Empty on the invite / verification path (no submit-time
        // send) → those notify normally via process() as before.
        $seed_flags = array();
        if ( is_array( $stage1_data ) && ! empty( $stage1_data['_safety_flags'] ) && is_array( $stage1_data['_safety_flags'] ) ) {
            $seed_flags = $stage1_data['_safety_flags'];
            unset( $stage1_data['_safety_flags'] );
        }

        if ( ! $config ) {
            $config = $wpdb->get_row( $wpdb->prepare(
                "SELECT * FROM {$wpdb->prefix}hdlv2_widget_config WHERE practitioner_user_id = %d LIMIT 1",
                $practitioner_id
            ) );
        }

        // Reuse existing form_progress if (email, practitioner) already paired,
        // else create the WP user (or match an existing one by email) and a
        // fresh form_progress row.
        //
        // v0.41.16 — explicit `AND deleted_at IS NULL` filter. A widget re-
        // submission for a soft-deleted client must create a fresh assessment
        // row, NOT silently resurrect the archived one. Restoration of
        // archived data is an admin-only flow (Tools → V2 Restore, $89 fee)
        // mirroring V1's class-admin-restore policy.
        $existing = $wpdb->get_row( $wpdb->prepare(
            "SELECT id, token FROM {$wpdb->prefix}hdlv2_form_progress
             WHERE client_email = %s AND practitioner_user_id = %d
               AND deleted_at IS NULL
             LIMIT 1",
            $visitor_email, $practitioner_id
        ) );

        if ( $existing ) {
            $form_token = $existing->token;
            $fp_id      = (int) $existing->id;
            // Resolve client_user_id for the V1 link (may be null on legacy rows)
            $client_user_id = (int) $wpdb->get_var( $wpdb->prepare(
                "SELECT client_user_id FROM {$wpdb->prefix}hdlv2_form_progress WHERE id = %d",
                $existing->id
            ) );
            // v0.48.87 (plan 2k, G4; review 2 finding 2b, review 3 finding 2) — the owner's own Stage 1 is
            // about to reach this row: a result-page buyer's browser key on it ends first, as at any sign-in.
            if ( $client_user_id && class_exists( 'HDL_Stage1_Ticket' ) ) {
                HDL_Stage1_Ticket::end_browser_key( $client_user_id );
            }
            $fp_update  = array(
                'stage1_data'         => wp_json_encode( $stage1_data ),
                'stage1_completed_at' => current_time( 'mysql' ),
                'client_name'         => $visitor_name,
            );
            // v0.47.83 — refresh location only when this pass knows one
            // (keep-the-last-known rule, mirrors record_widget_lead).
            if ( '' !== $visitor_country ) {
                $fp_update['visitor_country'] = $visitor_country;
                $fp_update['visitor_region']  = $visitor_region;
            }
            $wpdb->update(
                $wpdb->prefix . 'hdlv2_form_progress',
                $fp_update,
                array( 'id' => $existing->id )
            );

            // v0.46.21 (QA F5) — seed the already-messaged submit-time safety
            // flags into the REUSED row too. The INSERT branch below does this;
            // the existing-row UPDATE above did not, so the row's flags lacked
            // these signatures and the HDLV2_Safety_Screen::process() call at the
            // end of complete_signup() treated them as new and RE-SENT the
            // client's crisis / GP-nudge email and the practitioner alert —
            // duplicate, distressing messaging on the most sensitive content
            // (e.g. public submit fires the emails → invite link creates this
            // row → practitioner clicks Confirm on the still-pending lead). Merge
            // by signature so existing flags are never dropped or duplicated and
            // their messaged_at stamps are preserved.
            if ( $seed_flags ) {
                $cur = json_decode( (string) $wpdb->get_var( $wpdb->prepare(
                    "SELECT flags FROM {$wpdb->prefix}hdlv2_form_progress WHERE id = %d",
                    $fp_id
                ) ), true );
                if ( ! is_array( $cur ) ) { $cur = array(); }
                $have = array();
                foreach ( $cur as $cf ) {
                    if ( ! empty( $cf['signature'] ) ) { $have[ $cf['signature'] ] = true; }
                }
                $added = false;
                foreach ( $seed_flags as $sf ) {
                    $sig = $sf['signature'] ?? '';
                    if ( $sig && empty( $have[ $sig ] ) ) {
                        $cur[]        = $sf; // carries its submit-time messaged_at
                        $have[ $sig ] = true;
                        $added        = true;
                    }
                }
                if ( $added ) {
                    $wpdb->update(
                        $wpdb->prefix . 'hdlv2_form_progress',
                        array(
                            'flags'             => wp_json_encode( $cur ),
                            'has_flags'         => 1,
                            'flags_scanned_at'  => current_time( 'mysql', true ),
                            'flags_scan_status' => 'ok',
                        ),
                        array( 'id' => $fp_id )
                    );
                }
            }
        } else {
            $client_user_id = email_exists( $visitor_email );
            if ( ! $client_user_id ) {
                $username = sanitize_user(
                    strtolower( str_replace( ' ', '', $visitor_name ) ) . '_' . wp_rand( 1000, 9999 ),
                    true
                );
                $client_user_id = wp_insert_user( array(
                    'user_login' => $username,
                    'user_email' => $visitor_email,
                    'user_pass'  => wp_generate_password( 24, true, true ),
                    'first_name' => $visitor_name,
                    'role'       => 'um_client',
                ) );
                if ( is_wp_error( $client_user_id ) ) {
                    $client_user_id = null;
                } else {
                    update_user_meta( $client_user_id, 'hdl_source',         'widget' );
                    update_user_meta( $client_user_id, 'hdl_consumer_user',  true );
                    // NUA auto-approve — same fix as the magic-link path. Without
                    // this, the widget-verified user can't log back in after the
                    // first auto-login session expires. NUA's wp_authenticate_user
                    // filter rejects pw_user_status='pending'.
                    if ( class_exists( 'pw_new_user_approve' ) || function_exists( 'pw_new_user_approve' ) ) {
                        update_user_meta( $client_user_id, 'pw_user_status', 'approved' );
                        update_user_meta( $client_user_id, 'pw_user_status_time', gmdate( 'Y-m-d H:i:s' ) );
                        delete_user_meta( $client_user_id, 'pending' );
                    }
                }
            }

            $form_token = bin2hex( random_bytes( 32 ) );
            $fp_insert  = array(
                'client_user_id'       => $client_user_id,
                'practitioner_user_id' => $practitioner_id,
                'client_name'          => $visitor_name,
                'client_email'         => $visitor_email,
                'widget_invite_id'     => $invite_id,
                'token'                => $form_token,
                // v0.47.53 (B4) — tokens are born with a FIXED expiry (UTC);
                // never extended on use, only on practitioner re-issue.
                'token_expires_at'     => gmdate( 'Y-m-d H:i:s', time() + HDLV2_CLIENT_TOKEN_TTL_DAYS * DAY_IN_SECONDS ),
                'current_stage'        => 2,
                'stage1_data'          => wp_json_encode( $stage1_data ),
                'stage1_completed_at'  => current_time( 'mysql' ),
            );
            // v0.47.83 — coarse lead location, only when known.
            if ( '' !== $visitor_country ) {
                $fp_insert['visitor_country'] = $visitor_country;
                $fp_insert['visitor_region']  = $visitor_region;
            }
            if ( $seed_flags ) {
                // Already messaged at submit — seed so the process() call below
                // sees them present (dedup) and does NOT re-send.
                $fp_insert['flags']             = wp_json_encode( $seed_flags );
                $fp_insert['has_flags']         = 1;
                $fp_insert['flags_scanned_at']  = current_time( 'mysql', true );
                $fp_insert['flags_scan_status'] = 'ok';
            }
            $ok = $wpdb->insert( $wpdb->prefix . 'hdlv2_form_progress', $fp_insert );
            // v0.47.83 — missing-column belt (pre-Phase-AG window / failed
            // migration): the client record must never be lost over an
            // optional field — retry the INSERT without the location keys.
            if ( false === $ok && isset( $fp_insert['visitor_country'] ) ) {
                unset( $fp_insert['visitor_country'], $fp_insert['visitor_region'] );
                $ok = $wpdb->insert( $wpdb->prefix . 'hdlv2_form_progress', $fp_insert );
            }
            // v0.48.15 — no client record, no token: callers (Confirm, bulk
            // Confirm, a purchase) roll back instead of marking the lead
            // confirmed behind a token that opens nothing.
            if ( false === $ok ) {
                error_log( '[HDLV2] complete_signup: form_progress INSERT failed for practitioner ' . $practitioner_id . ' — ' . $wpdb->last_error );
                return '';
            }
            $fp_id = (int) $wpdb->insert_id;

            if ( $client_user_id && class_exists( 'HDLV2_Compatibility' ) ) {
                HDLV2_Compatibility::create_practitioner_client_link( $practitioner_id, $client_user_id );
            }
        }

        // Always log to widget_leads (upsert). v0.29.0 — also writes stage1_data
        // so a future Send-Invites for the same email reuses the latest answers.
        // Pre-v0.29 this only logged on verified submissions.
        //
        // v0.35.0 (Phase O) — switched from a raw INSERT to an upsert keyed on
        // (practitioner_user_id, visitor_email). Without this, calling
        // complete_signup() on a confirm action (rest_confirm_lead) would
        // INSERT a brand-new widget_leads row which the schema defaults to
        // status='pending' — re-queuing the just-confirmed lead in the inbox
        // immediately. The upsert leaves status untouched on existing rows,
        // matching record_widget_lead()'s contract.
        $existing_lead_id = (int) $wpdb->get_var( $wpdb->prepare(
            "SELECT id FROM {$wpdb->prefix}hdlv2_widget_leads
             WHERE practitioner_user_id = %d AND visitor_email = %s
             ORDER BY id DESC LIMIT 1",
            $practitioner_id, $visitor_email
        ) );
        $lead_payload = array(
            'visitor_name'   => $visitor_name,
            'visitor_age'    => $visitor_age,
            'rate_of_ageing' => $rate,
            'stage1_data'    => wp_json_encode( $stage1_data ),
        );
        // v0.47.83 — location, only when this pass knows one (never blanks).
        if ( '' !== $visitor_country ) {
            $lead_payload['visitor_country'] = $visitor_country;
            $lead_payload['visitor_region']  = $visitor_region;
        }
        // Only write invite_id when we actually have one (invite-fast path).
        // record_widget_lead never writes it, so an UPDATE here without the
        // guard would clobber the legacy invite_id capture.
        if ( $invite_id ) {
            $lead_payload['invite_id'] = $invite_id;
        }
        if ( $existing_lead_id ) {
            // Refresh prefill source + bump created_at for inbox sort, but
            // intentionally do NOT touch status — terminal state (confirmed
            // or rejected) sticks across re-submissions.
            $lead_payload['created_at'] = current_time( 'mysql' );
            // v0.48.16 — the PDF fires below, so the drain must not fire it again.
            if ( ! empty( $args['send_make_pdf'] ) ) {
                $lead_payload['stage1_fired_at'] = current_time( 'mysql' );
            }
            if ( false === $wpdb->update( $wpdb->prefix . 'hdlv2_widget_leads', $lead_payload, array( 'id' => $existing_lead_id ) )
                 && self::drop_optional_columns( $lead_payload ) ) {
                $wpdb->update( $wpdb->prefix . 'hdlv2_widget_leads', $lead_payload, array( 'id' => $existing_lead_id ) );
            }
        } else {
            // First time we've seen this (practitioner, email). Insert with
            // explicit status='confirmed' since complete_signup() is only
            // ever called when the practitioner has already approved this
            // client (invite-fast path or rest_confirm_lead). The row
            // exists for prefill + lookup, not for the inbox.
            $lead_payload['practitioner_user_id'] = $practitioner_id;
            $lead_payload['visitor_email']        = $visitor_email;
            $lead_payload['status']               = 'confirmed';
            $lead_payload['confirmed_at']         = current_time( 'mysql' );
            // v0.48.16 — never a row for the drain: this path fires its own
            // PDF (invite) or none at all (Confirm).
            $lead_payload['stage1_fired_at']      = current_time( 'mysql' );
            if ( false === $wpdb->insert( $wpdb->prefix . 'hdlv2_widget_leads', $lead_payload )
                 && self::drop_optional_columns( $lead_payload ) ) {
                $wpdb->insert( $wpdb->prefix . 'hdlv2_widget_leads', $lead_payload );
            }
        }

        // Notify practitioner + Make.com PDF (uses kept legacy code in the
        // dispatch helper). Both default-on for the verified path.
        self::dispatch_post_signup_artifacts( array(
            'practitioner_id'  => $practitioner_id,
            'visitor_name'     => $visitor_name,
            'visitor_email'    => $visitor_email,
            'visitor_phone'    => $visitor_phone,
            'visitor_age'      => $visitor_age,
            'rate'             => $rate,
            'stage1_data'      => $stage1_data,
            'form_token'       => $form_token,
            'config'           => $config,
            'invite_id'        => $invite_id,
            'send_practitioner_notify' => ! empty( $args['send_practitioner_notify'] ),
            'send_make_pdf'    => ! empty( $args['send_make_pdf'] ),
            'offer_show'       => $args['offer_show'] ?? true,
        ) );

        // ── Front-door safety screen (v0.43.0) - deterministic red-flag write.
        // Reached by BOTH Stage-1 paths (both converge on complete_signup).
        // Flag-gated; wrapped so a failure can NEVER break signup - the client
        // already has their account + result. Reuses the red-flag storage,
        // client emails (GP nudge / crisis), and dashboard "Needs attention".
        if ( ! empty( $fp_id )
             && get_option( 'hdlv2_ff_safety_screen', false )
             && class_exists( 'HDLV2_Safety_Screen' )
             && ! empty( $stage1_data['_safety'] ) ) {
            try {
                HDLV2_Safety_Screen::process( $fp_id, $stage1_data['_safety'], class_exists( 'HDLV2_Safety_Content' ) ? HDLV2_Safety_Content::email_context( $stage1_data, $visitor_country ) : null ); // v0.48.66
            } catch ( \Throwable $e ) {
                error_log( '[HDLV2 safety-screen] process failed for fp=' . $fp_id . ': ' . $e->getMessage() );
            }
        }

        // v0.47.x (Option B) — migrate the public-path Stage-1 PDF onto
        // form_progress. The public widget fires the Stage-1 PDF at SUBMIT
        // against a synthetic cache token and the callback stores the file on
        // the widget_lead (no form_progress row exists yet). At Confirm/invite
        // we now have a form_progress row ($fp_id), so copy the SAME stored
        // file across (store/download once — never re-fetch) and point the
        // serve URL at this row. Serve stays form_progress-only.
        if ( ! empty( $fp_id ) ) {
            $lead_pdf = $wpdb->get_row( $wpdb->prepare(
                "SELECT stage1_pdf_stored_path, stage1_pdf_generated_at
                   FROM {$wpdb->prefix}hdlv2_widget_leads
                  WHERE practitioner_user_id = %d
                    AND visitor_email = %s
                    AND stage1_pdf_stored_path IS NOT NULL
                    AND stage1_pdf_stored_path <> ''
                  ORDER BY id DESC LIMIT 1",
                $practitioner_id, $visitor_email
            ) );
            if ( $lead_pdf && ! empty( $lead_pdf->stage1_pdf_stored_path ) ) {
                $existing_fp_pdf = (string) $wpdb->get_var( $wpdb->prepare(
                    "SELECT stage1_pdf_stored_path FROM {$wpdb->prefix}hdlv2_form_progress WHERE id = %d",
                    absint( $fp_id )
                ) );
                if ( $existing_fp_pdf === '' ) {
                    $wpdb->update(
                        $wpdb->prefix . 'hdlv2_form_progress',
                        array(
                            'stage1_pdf_stored_path'  => $lead_pdf->stage1_pdf_stored_path,
                            'stage1_pdf_url'          => home_url( '/?hdlv2_stage1_pdf=' . absint( $fp_id ) ),
                            'stage1_pdf_generated_at' => $lead_pdf->stage1_pdf_generated_at,
                        ),
                        array( 'id' => absint( $fp_id ) ),
                        array( '%s', '%s', '%s' ),
                        array( '%d' )
                    );
                }
            }
        }

        return $form_token;
    }

    /**
     * Verification-click handler — fired from the init hook in hdl-longevity-v2.php
     * when a visitor clicks the link in their verification email.
     *
     * Promotes a 'pending' row → real account → auto-login → redirect to assessment.
     * On invalid/expired/already-used, returns silently (init hook falls through
     * and the user sees a normal page render with the ?hdlv2_verify= still in URL,
     * which we render below as a friendly status page).
     */
    public static function handle_verification_click( $verify_token ) {
        global $wpdb;

        $row = $wpdb->get_row( $wpdb->prepare(
            "SELECT * FROM {$wpdb->prefix}hdlv2_pending_leads WHERE verify_token = %s LIMIT 1",
            $verify_token
        ) );
        if ( ! $row ) {
            return self::render_verify_status_page( 'invalid' );
        }
        if ( $row->status === 'verified' ) {
            // Already verified — just redirect to assessment using the existing
            // form_progress token (idempotent click; user double-clicked email).
            $form_token = $wpdb->get_var( $wpdb->prepare(
                "SELECT token FROM {$wpdb->prefix}hdlv2_form_progress
                 WHERE client_email = %s AND practitioner_user_id = %d LIMIT 1",
                $row->visitor_email, $row->practitioner_id
            ) );
            if ( $form_token ) {
                self::auto_login_by_email( $row->visitor_email );
                wp_safe_redirect( site_url( '/assessment/?token=' . $form_token ) );
                exit;
            }
            return self::render_verify_status_page( 'already_verified' );
        }
        if ( $row->status === 'rejected' ) {
            return self::render_verify_status_page( 'rejected' );
        }
        // v0.26.2 — fix #5 (/ultrareview): expires_at is stored via gmdate()
        // (UTC) but strtotime() interprets a timezone-less string as server
        // local time. On non-UTC servers (London BST in summer = UTC+1) this
        // is off by hours; for 30-minute invites the 1-hour offset means the
        // invite is born expired. Force UTC interpretation everywhere we read.
        if ( strtotime( $row->expires_at . ' UTC' ) < time() ) {
            $wpdb->update(
                $wpdb->prefix . 'hdlv2_pending_leads',
                array( 'status' => 'expired' ),
                array( 'id' => $row->id )
            );
            return self::render_verify_status_page( 'expired' );
        }

        $stage1 = json_decode( $row->stage1_data, true ) ?: array();
        $config = $wpdb->get_row( $wpdb->prepare(
            "SELECT * FROM {$wpdb->prefix}hdlv2_widget_config WHERE practitioner_user_id = %d LIMIT 1",
            $row->practitioner_id
        ) );

        $form_token = self::complete_signup( array(
            'practitioner_id' => (int) $row->practitioner_id,
            'visitor_name'    => $row->visitor_name,
            'visitor_email'   => $row->visitor_email,
            'visitor_phone'   => $row->visitor_phone,
            'visitor_age'     => isset( $stage1['q1_age'] ) ? absint( $stage1['q1_age'] ) : null,
            'rate'            => $row->rate_of_ageing,
            'stage1_data'     => $stage1,
            'config'          => $config,
            // v0.41.24 — "New Lead from Your Widget" wp_mail suppressed on
            // verification-click path too. Make.com Module 40 owns the
            // practitioner "New Lead" email (canonical, with Stage 1 PDF).
            'send_practitioner_notify' => false,
            'send_make_pdf'   => true,
        ) );

        if ( ! $form_token ) {
            return self::render_verify_status_page( 'invalid' ); // v0.48.15 — no client record, no dead link
        }

        // Mark verified
        $wpdb->update(
            $wpdb->prefix . 'hdlv2_pending_leads',
            array( 'status' => 'verified', 'verified_at' => current_time( 'mysql' ) ),
            array( 'id' => $row->id )
        );

        self::auto_login_by_email( $row->visitor_email );
        wp_safe_redirect( site_url( '/assessment/?token=' . $form_token ) );
        exit;
    }

    /**
     * "This wasn't me" click handler — wires off ?hdlv2_reject= to mark a
     * pending row as rejected (no account created, no further emails for
     * this token). Renders a friendly confirmation page and exits.
     */
    public static function handle_rejection_click( $verify_token ) {
        global $wpdb;
        $wpdb->update(
            $wpdb->prefix . 'hdlv2_pending_leads',
            array( 'status' => 'rejected', 'rejected_at' => current_time( 'mysql' ) ),
            array( 'verify_token' => $verify_token, 'status' => 'pending' )
        );
        return self::render_verify_status_page( 'rejected' );
    }

    /**
     * Auto-login a user by email (used after verification click).
     * No-op if the user doesn't exist (the visitor will land on the assessment
     * page and the existing ?token= magic-link handler will pick them up).
     */
    private static function auto_login_by_email( $email ) {
        $user = get_user_by( 'email', $email );
        if ( ! $user ) return;
        // v0.48.20 — the visitor typed this email; never sign in a staff account.
        if ( HDLV2_Compatibility::is_staff( $user->ID ) ) {
            error_log( '[HDLV2 auto-login] refused: privileged account' );
            return;
        }
        wp_set_current_user( $user->ID );
        wp_set_auth_cookie( $user->ID, false );
    }

    /**
     * Renders a small standalone HTML page for verification status outcomes.
     * Exits when the status warrants a hard stop (invalid/expired/rejected),
     * otherwise returns so the init hook continues normal page render.
     */
    private static function render_verify_status_page( $status ) {
        $title  = 'HealthDataLab';
        $msg    = '';
        $action = '';

        switch ( $status ) {
            case 'invalid':
                $msg    = 'This verification link is invalid or has been used already.';
                break;
            case 'expired':
                $msg    = 'This verification link has expired (links are valid for 48 hours). Please complete the assessment on your practitioner\'s site again to receive a fresh link.';
                break;
            case 'rejected':
                $msg    = 'Thanks for letting us know. We\'ve removed your details &mdash; you won\'t receive any further emails about this submission.';
                break;
            case 'already_verified':
                $msg    = 'This email has already been verified. Please check your inbox for the link to continue your assessment.';
                break;
            default:
                $msg    = 'Verification status: ' . esc_html( $status );
        }

        // Single-shot HTML output; bypass theme to keep the page light and
        // dependency-free (works even if Divi/UM are misconfigured).
        status_header( 200 );
        nocache_headers();
        header( 'Content-Type: text/html; charset=UTF-8' );

        // v0.26.0 — restyled to match the email + my-report aesthetic.
        // Poppins for the wordmark, Inter for body. Soft fill background,
        // bordered card, HDL teal accent. Self-contained (no theme dep) so it
        // still renders if Divi/UM/object-cache misbehaves.
        $hdl_logo = 'https://healthdatalab.net/wp-content/uploads/2023/09/HDL-Logo-2309-4-d-sss.png';

        echo '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>' . esc_html( $title ) . '</title>';
        echo '<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Poppins:wght@600;700&display=swap" rel="stylesheet">';
        echo '<style>'
            . 'body{font-family:\'Inter\',-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#fafbfc;margin:0;padding:48px 16px;color:#2c3e50;line-height:1.6;}'
            . '.wrap{max-width:560px;margin:0 auto;}'
            . '.brand{text-align:center;margin:0 0 18px;}'
            . '.brand img{height:32px;width:auto;display:inline-block;}'
            . '.card{background:#fff;border:1px solid #e4e6ea;border-radius:14px;padding:40px 36px;box-shadow:0 4px 24px rgba(0,0,0,0.04);text-align:center;}'
            . '.card h1{font-family:\'Poppins\',\'Inter\',sans-serif;font-size:22px;font-weight:600;margin:0 0 12px;color:#004F59;letter-spacing:-0.01em;}'
            . '.card p{font-size:15px;color:#444;margin:0 0 18px;}'
            . '.card a.cta{display:inline-block;margin-top:12px;background:#3d8da0;color:#fff;padding:11px 26px;border-radius:48px;font-size:14px;font-weight:600;text-decoration:none;font-family:\'Poppins\',\'Inter\',sans-serif;}'
            . '.card a.cta:hover{background:#004F59;}'
            . '.footer{text-align:center;font-size:12px;color:#888;margin-top:18px;}'
            . '</style></head><body>';
        echo '<div class="wrap">';
        echo '<div class="brand"><img src="' . esc_url( $hdl_logo ) . '" alt="HealthDataLab"></div>';
        echo '<div class="card"><h1>' . esc_html( $title ) . '</h1><p>' . esc_html( $msg ) . '</p>';
        echo '<a class="cta" href="' . esc_url( home_url( '/' ) ) . '">Back to HealthDataLab &rarr;</a>';
        echo '</div>';
        echo '<div class="footer">Powered by <strong style="color:#3d8da0;">HealthDataLab</strong></div>';
        echo '</div></body></html>';
        exit;
    }

    // ──────────────────────────────────────────────────────────────
    //  REST: Phase O (v0.35.0) — Practitioner-Confirm Widget Flow
    //
    //  Closes the Stage-1-widget dead-end. Public widget submissions land
    //  as status='pending' on widget_leads (Phase O migration in
    //  class-hdlv2-activator.php). Practitioner reviews them in the new
    //  "Pending Leads" tab of the Client Tools modal and either:
    //    Confirm → complete_signup() creates form_progress (current_stage=2)
    //              with the original 9 widget answers, sends the client a
    //              magic-link email to /assessment/?token=…, marks the
    //              lead status='confirmed'
    //    Reject  → marks the lead status='rejected'; silent (no email,
    //              no Make.com call, no form_progress row)
    //
    //  Plus rest_get_public_config — read-only safe-subset endpoint so the
    //  embed pulls fresh CTA + theme on mount (set-and-forget embed).
    // ──────────────────────────────────────────────────────────────

    /**
     * GET /widget/leads/pending — Practitioner inbox feed.
     * Returns up to 50 pending widget leads, newest-first.
     */
    public function rest_list_pending_leads( $request ) {
        global $wpdb;
        $user_id = get_current_user_id();
        // v0.49.00 (plan 14 A4) — with the access gate on, an admin sees every practitioner's pending leads
        // (null scope); everyone else, as before, their own.
        $scope = class_exists( 'HDLV2_Access' ) ? HDLV2_Access::lead_scope( $user_id ) : $user_id;
        $owner = null === $scope ? '' : $wpdb->prepare( 'practitioner_user_id = %d AND ', $scope );

        $rows = $wpdb->get_results(
            "SELECT id, practitioner_user_id, visitor_name, visitor_email, visitor_age, rate_of_ageing,
                    stage1_data, created_at, visitor_country, visitor_region
             FROM {$wpdb->prefix}hdlv2_widget_leads
             WHERE {$owner}status = 'pending'
             ORDER BY created_at DESC
             LIMIT 50"
        );

        // F3 (0.47.45) — whitelist of Stage-1 answer fields surfaced in the
        // main-list "Pending confirmation" dropdown. Only the 9 questionnaire
        // answers — never the server_result/_safety internals stored alongside.
        $s1_fields = array( 'q1_age', 'q1_sex', 'q2a', 'q2b', 'q3', 'q4', 'q5', 'q6', 'q7', 'q8', 'q9' );
        $out = array();
        foreach ( (array) $rows as $r ) {
            // F3 — decode + whitelist the captured Stage-1 answers so the
            // practitioner can review a lead's details in the main-list dropdown
            // BEFORE confirming (Matthew's ask). The query is already scoped to
            // the caller's own leads (WHERE practitioner_user_id = %d), so no new
            // exposure. null when a lead has no captured answers (older leads).
            $s1_out = null;
            if ( ! empty( $r->stage1_data ) ) {
                $s1_raw = json_decode( $r->stage1_data, true );
                if ( is_array( $s1_raw ) ) {
                    $s1_out = array();
                    foreach ( $s1_fields as $f ) {
                        if ( isset( $s1_raw[ $f ] ) && $s1_raw[ $f ] !== '' ) {
                            $s1_out[ $f ] = $s1_raw[ $f ];
                        }
                    }
                    if ( empty( $s1_out ) ) {
                        $s1_out = null;
                    }
                }
            }
            $out[] = array(
                'id'             => (int) $r->id,
                'visitor_name'   => (string) $r->visitor_name,
                'visitor_email'  => (string) $r->visitor_email,
                'visitor_age'    => $r->visitor_age !== null ? (int) $r->visitor_age : null,
                'rate_of_ageing' => $r->rate_of_ageing !== null ? (float) $r->rate_of_ageing : null,
                'created_at'     => (string) $r->created_at,
                'stage1_data'    => $s1_out,
                // 0.47.50 — display-ready { label, value } pairs for the
                // strip's View-details panel, built server-side from the SAME
                // wording tables the confirmed-client Stage-1 tab uses
                // (single wording source). The old JS-side map mislabelled
                // 6 of 9 answers and showed raw a–e letters for real leads.
                // null mirrors stage1_data's no-detail case.
                'stage1_display' => ( $s1_out && class_exists( 'HDLV2_Client_Status' ) )
                    ? HDLV2_Client_Status::s1_pending_display_pairs( $s1_out )
                    : null,
                // v0.47.83 — server-built display string ("Texas, US"), '' when
                // unknown (legacy rows / geo-blocked submissions render nothing).
                'location'       => self::format_visitor_location(
                    $r->visitor_country ?? '',
                    $r->visitor_region ?? ''
                ),
            );
            // v0.49.02 (plan 14 fix A2) — an admin's list (null scope) says whose lead each one is: `own`, and
            // for another practitioner's lead that practitioner's name, drawn as "for {name}". No tick box
            // for it: bulk actions stay on the caller's own leads.
            if ( null === $scope ) {
                $own = (int) $r->practitioner_user_id === (int) $user_id;
                $out[ count( $out ) - 1 ]['own'] = $own;
                if ( ! $own ) {
                    $prac = get_userdata( (int) $r->practitioner_user_id );
                    $out[ count( $out ) - 1 ]['owner_name'] = $prac ? (string) $prac->display_name : '';
                }
            }
        }
        return rest_ensure_response( array( 'leads' => $out, 'bulk_min' => self::BULK_MIN_PENDING ) );
    }

    /**
     * POST /widget/leads/confirm — Practitioner confirms a pending lead.
     *
     * Body: { lead_id }
     *
     * Flow:
     *   1. Load the widget_leads row (IDOR-protected — must belong to caller)
     *   2. Idempotency: if already confirmed, return existing form_token without
     *      re-sending email or re-firing Make.com. If rejected → 409 conflict.
     *   3. Call complete_signup() — creates user (if new), creates form_progress
     *      with current_stage=2 + stage1_data + stage1_completed_at, links to
     *      practitioner via Compatibility::create_practitioner_client_link, and
     *      fires Make.com Stage 1 PDF webhook. Practitioner notify is
     *      suppressed (they already received the original "New Lead" email).
     *   4. Mark widget_leads row status='confirmed' BEFORE the email send so
     *      a wp_mail timeout doesn't put us in a "send twice on retry" state.
     *   5. Email the client a /assessment/?token=… magic link (reuses the
     *      existing send_invite_email template — same shell, URL goes
     *      straight to Stage 2 instead of back to the widget).
     *
     * Idempotent: re-confirming returns {already: true, form_token}; no
     * second email, no duplicate form_progress row.
     */
    public function rest_confirm_lead( $request ) {
        global $wpdb;
        $user_id = get_current_user_id();

        $params  = $request->get_json_params();
        $lead_id = isset( $params['lead_id'] ) ? absint( $params['lead_id'] ) : 0;
        if ( ! $lead_id ) {
            return new WP_Error( 'missing_lead_id', 'lead_id is required.', array( 'status' => 400 ) );
        }

        // IDOR check baked into the WHERE clause: a different practitioner's
        // lead_id returns null → 404, no information leaked.
        // v0.49.00 (plan 14 A4) — with the access gate on an admin may Confirm any practitioner's lead; the
        // client is still made for the lead's own practitioner ($user_id below becomes that owner).
        $scope = class_exists( 'HDLV2_Access' ) ? HDLV2_Access::lead_scope( $user_id ) : $user_id;
        $lead  = null === $scope
            ? $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$wpdb->prefix}hdlv2_widget_leads WHERE id = %d LIMIT 1", $lead_id ) )
            : $wpdb->get_row( $wpdb->prepare(
                "SELECT * FROM {$wpdb->prefix}hdlv2_widget_leads
                 WHERE id = %d AND practitioner_user_id = %d LIMIT 1",
                $lead_id, $scope
            ) );
        if ( ! $lead ) {
            return new WP_Error( 'lead_not_found', 'Lead not found.', array( 'status' => 404 ) );
        }
        $user_id = (int) $lead->practitioner_user_id;

        // Idempotency — already confirmed: return existing token, no side
        // effects. Looking up form_progress by (email, practitioner) avoids
        // depending on a foreign key we don't have.
        if ( $lead->status === 'confirmed' ) {
            $existing_token = $wpdb->get_var( $wpdb->prepare(
                "SELECT token FROM {$wpdb->prefix}hdlv2_form_progress
                 WHERE client_email = %s AND practitioner_user_id = %d
                 ORDER BY id DESC LIMIT 1",
                $lead->visitor_email, $user_id
            ) );
            return rest_ensure_response( array(
                'success'    => true,
                'already'    => true,
                'form_token' => (string) $existing_token,
            ) );
        }
        if ( $lead->status === 'rejected' ) {
            return new WP_Error( 'lead_rejected', 'This lead was previously rejected. To re-action, the visitor must resubmit the widget.', array( 'status' => 409 ) );
        }

        $done = self::confirm_lead_row( $lead, $user_id, true );
        if ( ! $done ) {
            return new WP_Error( 'confirm_failed', 'Could not create assessment session for this lead.', array( 'status' => 500 ) );
        }
        if ( $done['already'] ) {
            return rest_ensure_response( array( 'success' => true, 'already' => true, 'form_token' => '' ) );
        }

        return rest_ensure_response( array(
            'success'    => true,
            'form_token' => $done['form_token'],
            'email_sent' => $done['email_sent'],
        ) );
    }

    /**
     * Confirm one PENDING lead row: client record, lead marked confirmed,
     * then (optionally) the magic-link email. Shared by the single Confirm,
     * the bulk Confirm and a Full Report purchase (v0.48.15). Callers check
     * ownership and status first.
     *
     * complete_signup() and the lead UPDATE share one transaction, so a
     * worker that dies between them cannot leave a client record behind a
     * lead that still reads pending. The email goes only after COMMIT.
     *
     * @param object   $lead            widget_leads row.
     * @param int      $practitioner_id The lead's practitioner.
     * @param bool     $send_email      Send the "has opened your Full Report" email.
     * @param int|null $invite_id       A Full Report ticket that paid for it.
     * @return array|false { form_token, email_sent, already } or false;
     *                     already = a twin confirmed it first (nothing done).

     */
    public static function confirm_lead_row( $lead, $practitioner_id, $send_email, $invite_id = null ) {
        global $wpdb;
        $practitioner_id = (int) $practitioner_id;

        // Decode stage1 answers — schema stores JSON, we need an array for
        // complete_signup().
        $stage1 = array();
        if ( ! empty( $lead->stage1_data ) ) {
            $decoded = json_decode( $lead->stage1_data, true );
            if ( is_array( $decoded ) ) {
                $stage1 = $decoded;
            }
        }

        $wpdb->query( 'START TRANSACTION' );
        // Lock the lead: a twin Confirm (another tab, the bulk call, a
        // purchase) waits here, then finds it no longer pending.
        $status = $wpdb->get_var( $wpdb->prepare(
            "SELECT status FROM {$wpdb->prefix}hdlv2_widget_leads WHERE id = %d FOR UPDATE",
            (int) $lead->id
        ) );
        if ( 'pending' !== $status ) {
            $wpdb->query( 'ROLLBACK' );
            return array( 'form_token' => '', 'email_sent' => false, 'already' => true );
        }
        $form_token = self::complete_signup( array(
            'practitioner_id' => $practitioner_id,
            'visitor_name'    => (string) $lead->visitor_name,
            'visitor_email'   => (string) $lead->visitor_email,
            'visitor_phone'   => '', // not captured on widget_leads pre-v0.35.0
            'visitor_age'     => $lead->visitor_age !== null ? (int) $lead->visitor_age : null,
            'rate'            => $lead->rate_of_ageing !== null ? (float) $lead->rate_of_ageing : null,
            'stage1_data'     => $stage1,
            'config'          => null, // complete_signup() reads the practitioner's config row
            'invite_id'       => $invite_id,
            // v0.47.83 — carry the submit-time location onto the client
            // record. Null-coalesced: a pre-migration lead row has no
            // location columns and must confirm exactly as before.
            'visitor_country' => (string) ( $lead->visitor_country ?? '' ),
            'visitor_region'  => (string) ( $lead->visitor_region ?? '' ),
            // Both Make.com fan-out emails (client + practitioner) and the
            // practitioner notify email already fired at widget submission.
            // Don't refire on Confirm — that'd duplicate the PDF email
            // (client) and the New Lead email (practitioner). Confirm's only
            // outbound surface is the magic-link email below.
            'send_practitioner_notify' => false,
            'send_make_pdf'            => false,
        ) );

        if ( ! $form_token ) {
            $wpdb->query( 'ROLLBACK' );
            return false;
        }

        $lead_update = array(
            'status'       => 'confirmed',
            'confirmed_at' => current_time( 'mysql' ),
        );
        if ( $invite_id ) {
            $lead_update['invite_id'] = (int) $invite_id;
        }
        $wpdb->update(
            $wpdb->prefix . 'hdlv2_widget_leads',
            $lead_update,
            array( 'id' => (int) $lead->id ),
            $invite_id ? array( '%s', '%s', '%d' ) : array( '%s', '%s' ),
            array( '%d' )
        );
        $wpdb->query( 'COMMIT' );

        $email_sent = false;
        if ( $send_email ) {
            // v0.35.0 (Phase O, revised) — the post-Confirm magic-link email.
            // The Make.com Stage 1 client email already arrived at submit
            // time but intentionally has no Continue button (the spam gate:
            // visitors wait for the practitioner to look at their data). The
            // URL points at /assessment/ so the visitor lands on the Full
            // Report with their 9 answers kept as Stage 1 data.
            $assessment_url = site_url( '/assessment/?token=' . $form_token );
            $expires_at     = gmdate( 'Y-m-d H:i:s', time() + 30 * DAY_IN_SECONDS );
            $email_sent     = (bool) self::send_invite_email( $practitioner_id, (string) $lead->visitor_name, (string) $lead->visitor_email, $assessment_url, $expires_at );
            if ( ! $email_sent ) {
                error_log( sprintf(
                    '[HDL V2] Confirm-lead magic-link email failed — practitioner %d, lead %d. Lead is confirmed; client must be re-sent the link manually (Sent Invites tab → Resend).',
                    $practitioner_id,
                    (int) $lead->id
                ) );
            }
        }

        return array( 'form_token' => (string) $form_token, 'email_sent' => $email_sent, 'already' => false );
    }

    /** Most leads one bulk call actions; the dashboard sends bigger selections in chunks. */
    const BULK_MAX = 20;
    /** The dashboard shows the bulk tick boxes from this many pending leads (0 = always). */
    const BULK_MIN_PENDING = 10;

    /**
     * POST /widget/leads/confirm-bulk — v0.48.15 (Matthew, 2026-10-13: "select
     * all and confirm everybody in one go"). Body { lead_ids: int[] }, 1–20.
     * Each pending lead exactly as the single Confirm: its own transaction,
     * its own email after COMMIT (an email that has gone cannot be rolled
     * back with the rows after it). Rejected → failed lead_rejected.
     *
     * @return array { confirmed: int[], already: int[], failed: {id, code}[] }
     */
    public function rest_confirm_leads_bulk( $request ) {
        return $this->bulk_leads( $request, 'confirm' );
    }

    /**
     * POST /widget/leads/reject-bulk — v0.48.16. Body { lead_ids: int[] }, 1–20.
     * Each pending lead exactly as the single Reject (no email); confirmed or
     * already-rejected leads come back under already.
     *
     * @return array { rejected: int[], already: int[], failed: {id, code}[] }
     */
    public function rest_reject_leads_bulk( $request ) {
        return $this->bulk_leads( $request, 'reject' );
    }

    /**
     * The two bulk routes: one loop, a different per-lead action. Every id
     * must belong to the caller before anything is written (403 otherwise).
     */
    private function bulk_leads( $request, $action ) {
        global $wpdb;
        $user_id = get_current_user_id();
        $params  = $request->get_json_params();
        $raw     = $params['lead_ids'] ?? null;
        if ( ! is_array( $raw ) || ! $raw ) {
            return new WP_Error( 'missing_lead_ids', 'lead_ids must be a list of lead ids.', array( 'status' => 400 ) );
        }
        if ( count( $raw ) > self::BULK_MAX ) {
            return new WP_Error( 'too_many', 'At most ' . self::BULK_MAX . ' leads per call.', array( 'status' => 400 ) );
        }
        $ids = array();
        foreach ( $raw as $id ) {
            if ( ! ( is_int( $id ) || ( is_string( $id ) && ctype_digit( $id ) ) ) || (int) $id < 1 ) {
                return new WP_Error( 'invalid_lead_ids', 'Every lead id must be a whole number.', array( 'status' => 400 ) );
            }
            $ids[ (int) $id ] = true;
        }
        $ids = array_keys( $ids );

        // Ownership first, for the whole list. The ids are integers.
        // v0.49.02 (plan 14 fix A2) — the caller's own leads only, an admin included: an admin acts on
        // another practitioner's lead one at a time (rest_confirm_lead / rest_reject_lead).
        $rows = $wpdb->get_results( $wpdb->prepare(
            "SELECT * FROM {$wpdb->prefix}hdlv2_widget_leads
             WHERE practitioner_user_id = %d AND id IN (" . implode( ',', $ids ) . ')',
            $user_id
        ) );
        $by_id = array();
        foreach ( (array) $rows as $row ) {
            $by_id[ (int) $row->id ] = $row;
        }
        if ( count( $by_id ) !== count( $ids ) ) {
            return new WP_Error( 'lead_not_yours', 'One or more leads were not found.', array( 'status' => 403 ) );
        }

        $done_key = 'confirm' === $action ? 'confirmed' : 'rejected';
        $out      = array( $done_key => array(), 'already' => array(), 'failed' => array() );
        foreach ( $ids as $id ) {
            $lead = $by_id[ $id ];
            if ( 'reject' === $action ) {
                if ( 'pending' !== $lead->status || ! self::reject_lead_row( $id, $user_id ) ) {
                    $out['already'][] = $id; // confirmed, rejected, or actioned since the read
                } else {
                    $out['rejected'][] = $id;
                }
            } elseif ( 'confirmed' === $lead->status ) {
                $out['already'][] = $id;
            } elseif ( 'pending' !== $lead->status ) {
                $out['failed'][] = array( 'id' => $id, 'code' => 'lead_rejected' );
            } else {
                $done = self::confirm_lead_row( $lead, $user_id, true );
                if ( ! $done ) {
                    $out['failed'][] = array( 'id' => $id, 'code' => 'confirm_failed' );
                } elseif ( $done['already'] ) {
                    $out['already'][] = $id;
                } else {
                    $out['confirmed'][] = $id;
                }
            }
        }
        return rest_ensure_response( $out );
    }

    /** Newest lead of this practitioner for this email, or null. v0.48.85: public, HDL_Stage1_Ticket checks a browser pass against it. */
    public static function newest_lead( $practitioner_id, $email ) {
        global $wpdb;
        return $wpdb->get_row( $wpdb->prepare(
            "SELECT * FROM {$wpdb->prefix}hdlv2_widget_leads
             WHERE practitioner_user_id = %d AND visitor_email = %s
             ORDER BY id DESC LIMIT 1",
            (int) $practitioner_id, (string) $email
        ) );
    }

    /**
     * v0.48.15 — a Full Report purchase confirms the buyer's pending Stage 1
     * lead with no email (the seller sends the link). A confirmed lead needs
     * nothing; a rejected one counts as not found and is never revived.
     *
     * Safe to repeat: a retried purchase (same external_ref) confirms a lead
     * the first call could not, and otherwise only reports.
     *
     * @return array { found: bool, confirmed: bool } — confirmed = by this ticket.
     */
    public static function confirm_lead_for_purchase( $practitioner_id, $email, $ticket_id ) {
        $lead = self::newest_lead( $practitioner_id, $email );
        if ( ! $lead || 'rejected' === $lead->status ) {
            return array( 'found' => false, 'confirmed' => false );
        }
        if ( 'pending' === $lead->status ) {
            $done = self::confirm_lead_row( $lead, $practitioner_id, false, $ticket_id );
            if ( $done && ! $done['already'] ) {
                return array( 'found' => true, 'confirmed' => true );
            }
        }
        return self::purchase_lead_state( $practitioner_id, $email, $ticket_id );
    }

    /** The same answer as confirm_lead_for_purchase(), read only (a repeat mint, or the switch off). */
    public static function purchase_lead_state( $practitioner_id, $email, $ticket_id ) {
        $lead = self::newest_lead( $practitioner_id, $email );
        if ( ! $lead || 'rejected' === $lead->status ) {
            return array( 'found' => false, 'confirmed' => false );
        }
        return array(
            'found'     => true,
            'confirmed' => 'confirmed' === $lead->status && (int) ( $lead->invite_id ?? 0 ) === (int) $ticket_id,
        );
    }

    /**
     * POST /widget/leads/reject — Practitioner rejects a pending lead.
     *
     * Body: { lead_id }
     *
     * Silent: no email, no Make.com webhook, no form_progress row created.
     * Subsequent re-submissions for the same email keep the row in the
     * 'rejected' state (record_widget_lead's UPDATE branch does not touch
     * status) — effective shadow-ban for spam.
     *
     * Idempotent on already-rejected: the WHERE pins status='pending', so
     * re-rejecting matches 0 rows and returns 404 (caller can interpret as
     * "already in terminal state"). Confirm and Reject collide here: the UI
     * disables the row's buttons after either action so the second click
     * never fires; this is just defense-in-depth.
     */
    public function rest_reject_lead( $request ) {
        global $wpdb;
        $user_id = get_current_user_id();

        $params  = $request->get_json_params();
        $lead_id = isset( $params['lead_id'] ) ? absint( $params['lead_id'] ) : 0;
        if ( ! $lead_id ) {
            return new WP_Error( 'missing_lead_id', 'lead_id is required.', array( 'status' => 400 ) );
        }

        // v0.49.00 (plan 14 A4) — with the access gate on an admin may reject any practitioner's lead, for
        // that practitioner (the update still matches the lead's own owner).
        if ( null === ( class_exists( 'HDLV2_Access' ) ? HDLV2_Access::lead_scope( $user_id ) : $user_id ) ) {
            $user_id = (int) $wpdb->get_var( $wpdb->prepare( "SELECT practitioner_user_id FROM {$wpdb->prefix}hdlv2_widget_leads WHERE id = %d", $lead_id ) );
        }
        if ( ! self::reject_lead_row( $lead_id, $user_id ) ) {
            return new WP_Error( 'lead_not_found', 'Lead not found or already actioned.', array( 'status' => 404 ) );
        }

        return rest_ensure_response( array( 'success' => true ) );
    }

    /** Reject one of the caller's PENDING leads. True when a row changed. */
    private static function reject_lead_row( $lead_id, $user_id ) {
        global $wpdb;
        return 1 === (int) $wpdb->update(
            $wpdb->prefix . 'hdlv2_widget_leads',
            array(
                'status'      => 'rejected',
                'rejected_at' => current_time( 'mysql' ),
            ),
            array(
                'id'                   => (int) $lead_id,
                'practitioner_user_id' => (int) $user_id,
                'status'               => 'pending',
            ),
            array( '%s', '%s' ),
            array( '%d', '%d', '%s' )
        );
    }

    /**
     * GET /widget/public-config?practitioner_id=X — Public widget config.
     *
     * Read-only safe-subset for embedded widgets. Embeds carry only
     * data-practitioner-id; this endpoint serves fresh cta_link, cta_text,
     * theme_color, practitioner_name, logo_url, and the
     * show_book_button_after_widget flag so the widget reflects Widget
     * Settings changes without the practitioner re-pasting embed code on
     * every host site.
     *
     * Token-enumeration defense: invalid practitioner_ids return a 200 with
     * config:null so an attacker can't probe which IDs exist via 404 vs 200
     * differentials. Real configs leak no PII beyond the practitioner's
     * display name + logo (already shown publicly on their /clients/ page
     * and on the widget itself).
     */
    public function rest_get_public_config( $request ) {
        // v0.48.16 — the same answer for every visitor: cacheable for five
        // minutes (the loader's no-store filter skips this route).
        $reply = function ( $data ) {
            $r = new WP_REST_Response( $data, 200 );
            $r->header( 'Cache-Control', 'public, max-age=300, s-maxage=300' );
            return $r;
        };
        $practitioner_id = absint( $request->get_param( 'practitioner_id' ) );
        if ( ! $practitioner_id ) {
            return $reply( array( 'config' => null ) );
        }
        global $wpdb;
        $row = $wpdb->get_row( $wpdb->prepare(
            // SELECT * so a server whose Phase AH (v3.27) migration has not
            // run yet still answers; only the fields named below go out.
            "SELECT * FROM {$wpdb->prefix}hdlv2_widget_config
             WHERE practitioner_user_id = %d LIMIT 1",
            $practitioner_id
        ) );
        if ( ! $row ) {
            return $reply( array( 'config' => null ) );
        }
        return $reply( array( 'config' => array(
            'practitioner_name'             => (string) $row->practitioner_name,
            'logo_url'                      => (string) $row->logo_url,
            'logo_shape'                    => (string) ( $row->logo_shape ?: 'square' ),
            'cta_link'                      => (string) $row->cta_link,
            'cta_text'                      => (string) $row->cta_text,
            'theme_color'                   => (string) $row->theme_color,
            'show_book_button_after_widget' => ! empty( $row->show_book_button_after_widget ),
            // v0.43.0 - front-door safety screen (global dark flag). When true,
            // the embedded widget shows the 2-question safety screen before the
            // result. Default off = widget behaves exactly as before.
            'safety_screen_enabled'         => self::safety_screen_shown(),
            // v0.48.42 — the question pictures, and the plugin version for their ?ver= cache key.
            'question_motion_enabled'       => self::question_motion_enabled(),
            'asset_ver'                     => HDLV2_VERSION,
            // v0.48.80 — continue where you stopped: the widget keeps the nine answers in the visitor's own
            // browser. Public answer only; an invited person's answers are never kept there.
            'resume_enabled'                => (bool) get_option( 'hdlv2_ff_stage1_resume', false ),
            // v0.48.50 — Matthew's video per band, under the gauge on the result ({} when none).
            'band_videos'                   => (object) HDLV2_Stage1_Commentary::band_videos( (int) $row->practitioner_user_id ), // v0.48.51 the offer's practitioner only
            // v0.47.85 — paid mode: the widget shows its locked panel to a
            // visitor without a personal link. Covers embeds pasted before
            // the snippet carried data-access.
            'access_mode'                   => isset( $row->access_mode ) && 'paid' === $row->access_mode ? 'paid' : 'open',
            'buy_url'                       => isset( $row->buy_url ) ? (string) $row->buy_url : '',
        ) + ( class_exists( 'HDLV2_Safety_Content' ) && HDLV2_Safety_Content::enabled() ? array( 'safety_notice' => HDLV2_Safety_Content::public_payload() ) : array() ) // v0.48.66 — the notice's words and numbers
          + ( class_exists( 'HDLV2_Safety_Content' ) && HDLV2_Safety_Content::acknowledge_enabled() ? array( 'safety_acknowledge' => HDLV2_Safety_Content::acknowledge_payload() ) : array() ) // plan 83 — the tick's and the information step's words
          + ( HDLV2_Offer::applies_to( (int) $row->practitioner_user_id ) ? HDLV2_Offer::public_config_fields() : array() ) // v0.48.15 — the locked panel's price line
          + HDLV2_Offer::result_offer_fields( (int) $row->practitioner_user_id ) // v0.48.77 — the result page's offer (switch on only)
          + HDLV2_Stage1_Commentary::film_cover_fields() // v0.49.08 — the film's cover (hdlv2_ff_stage1_film_cover on only)
          + array_filter( array( 'gauge_scale' => self::gauge_scale() ) ) // v0.49.09 — the scale on the result page's gauge (hdlv2_ff_gauge_scale on only)
          + self::result_stack_fields() // v0.49.15 — the result page in one column (hdlv2_ff_stage1_result_stack on only)
          + self::result_words_fields() // v0.49.16 — Matthew's words on the result page (hdlv2_ff_stage1_result_words on only)
          + ( get_option( 'hdlv2_ff_input_checks', false ) ? array( 'age_typed' => true ) : array() ) ) ); // v0.48.97 (plan 11) — the age box starts empty
    }

    /**
     * Resend the verification email for an existing pending lead.
     * Public + rate-limited via TIER_PUBLIC.
     * Body: { practitioner_id, email }
     */
    public function rest_resend_verification( $request ) {
        $params          = $request->get_json_params();
        $practitioner_id = isset( $params['practitioner_id'] ) ? absint( $params['practitioner_id'] ) : 0;
        $email           = sanitize_email( $params['email'] ?? '' );

        if ( ! $practitioner_id || ! $email ) {
            return new WP_Error( 'missing_params', 'Practitioner ID and email are required.', array( 'status' => 400 ) );
        }

        // Every post-validation response looks identical — an attacker probing
        // this endpoint must not be able to distinguish "unknown email",
        // "in-cooldown", or "just re-sent" from one another.
        $generic = rest_ensure_response( array(
            'success' => true,
            'message' => 'If a pending submission exists for this email, the verification link has been re-sent. Please check your inbox.',
        ) );

        // Per-recipient cooldown (same key as initial send so attacker can't bypass via /resend)
        $cool_key = 'hdlv2_pendverif_' . md5( $email . '|' . $practitioner_id );
        if ( get_transient( $cool_key ) ) {
            return $generic;
        }

        global $wpdb;
        $row = $wpdb->get_row( $wpdb->prepare(
            "SELECT * FROM {$wpdb->prefix}hdlv2_pending_leads
             WHERE practitioner_id = %d AND visitor_email = %s AND status = 'pending'
             ORDER BY id DESC LIMIT 1",
            $practitioner_id, $email
        ) );

        if ( ! $row || strtotime( $row->expires_at . ' UTC' ) < time() ) {
            return $generic;
        }

        $config = $wpdb->get_row( $wpdb->prepare(
            "SELECT * FROM {$wpdb->prefix}hdlv2_widget_config WHERE practitioner_user_id = %d LIMIT 1",
            $practitioner_id
        ) );

        $verify_url = add_query_arg( 'hdlv2_verify', $row->verify_token, home_url( '/' ) );
        $reject_url = add_query_arg( 'hdlv2_reject', $row->verify_token, home_url( '/' ) );
        $is_returning = (bool) email_exists( $email );

        $sent = self::send_widget_verification_email( array(
            'visitor_email'     => $row->visitor_email,
            'visitor_name'      => $row->visitor_name,
            'practitioner_name' => $config ? $config->practitioner_name : '',
            'rate'              => $row->rate_of_ageing,
            'verify_url'        => $verify_url,
            'reject_url'        => $reject_url,
            'is_returning_user' => $is_returning,
        ), $config );

        if ( $sent ) {
            set_transient( $cool_key, 1, 5 * MINUTE_IN_SECONDS );
        }

        return $generic;
    }

    /**
     * Daily cron: cleanup expired pending leads + send 24h reminder for
     * unverified leads still in the cooling-off window.
     *
     *   - Pending older than 7 days → delete (forensics window over)
     *   - Pending older than expires_at → mark 'expired' (kept until 7d cleanup)
     *   - Pending 24-26h old, no reminder_sent_at → send reminder, mark sent
     */
    public function cron_cleanup_pending() {
        global $wpdb;
        $table = $wpdb->prefix . 'hdlv2_pending_leads';

        // 1. Hard delete anything older than 7 days regardless of status
        $deleted = $wpdb->query( $wpdb->prepare(
            "DELETE FROM $table WHERE created_at < %s",
            gmdate( 'Y-m-d H:i:s', time() - 7 * DAY_IN_SECONDS )
        ) );

        // 2. Mark expired pendings (older than expires_at, still 'pending')
        $expired = $wpdb->query( $wpdb->prepare(
            "UPDATE $table SET status = 'expired' WHERE status = 'pending' AND expires_at < %s",
            gmdate( 'Y-m-d H:i:s' )
        ) );

        // 3. Send one-shot 24h reminder
        $candidates = $wpdb->get_results( $wpdb->prepare(
            "SELECT * FROM $table
             WHERE status = 'pending'
               AND reminder_sent_at IS NULL
               AND created_at < %s
               AND created_at > %s
             LIMIT 100",
            gmdate( 'Y-m-d H:i:s', time() - 24 * HOUR_IN_SECONDS ),
            gmdate( 'Y-m-d H:i:s', time() - 26 * HOUR_IN_SECONDS )
        ) );

        $reminded = 0;
        foreach ( $candidates as $row ) {
            $config = $wpdb->get_row( $wpdb->prepare(
                "SELECT * FROM {$wpdb->prefix}hdlv2_widget_config WHERE practitioner_user_id = %d LIMIT 1",
                $row->practitioner_id
            ) );
            $verify_url = add_query_arg( 'hdlv2_verify', $row->verify_token, home_url( '/' ) );
            $reject_url = add_query_arg( 'hdlv2_reject', $row->verify_token, home_url( '/' ) );

            $sent = self::send_widget_verification_email( array(
                'visitor_email'     => $row->visitor_email,
                'visitor_name'      => $row->visitor_name,
                'practitioner_name' => $config ? $config->practitioner_name : '',
                'rate'              => $row->rate_of_ageing,
                'verify_url'        => $verify_url,
                'reject_url'        => $reject_url,
                'is_returning_user' => (bool) email_exists( $row->visitor_email ),
            ), $config );

            if ( $sent ) {
                $wpdb->update(
                    $table,
                    array( 'reminder_sent_at' => current_time( 'mysql' ) ),
                    array( 'id' => $row->id )
                );
                $reminded++;
            }
        }

        if ( $deleted || $expired || $reminded ) {
            error_log( sprintf(
                '[HDLV2 widget] Pending cleanup — deleted=%d expired=%d reminded=%d',
                (int) $deleted, (int) $expired, $reminded
            ) );
        }
    }

    // ──────────────────────────────────────────────────────────────
    //  REST: INVITES
    // ──────────────────────────────────────────────────────────────

    /**
     * Create a new invite token for a specific client.
     */
    public function rest_create_invite( $request ) {
        $user_id = get_current_user_id();

        // Rate limit: 10 invites per hour per practitioner
        $transient = 'hdlv2_invite_' . $user_id;
        $count     = (int) get_transient( $transient );
        if ( $count >= 10 ) {
            return new WP_Error( 'rate_limited', 'Too many invites. Please try again later.', array( 'status' => 429 ) );
        }

        $params       = $request->get_json_params();
        $client_name  = sanitize_text_field( $params['client_name'] ?? '' );
        $client_email = sanitize_email( $params['client_email'] ?? '' );

        if ( ! $client_email || ! is_email( $client_email ) ) {
            return new WP_Error( 'invalid_email', 'A valid client email is required.', array( 'status' => 400 ) );
        }

        // Phase 18D — accept expires_minutes (preferred) with expires_days fallback for back-compat.
        // Whitelist: 30 minutes / 2 hours / 24 hours / 7 days / 30 days. Default 24h.
        $expires_minutes = absint( $params['expires_minutes'] ?? 0 );
        if ( $expires_minutes <= 0 ) {
            $expires_days_in = absint( $params['expires_days'] ?? 0 );
            if ( in_array( $expires_days_in, array( 7, 14, 30 ), true ) ) {
                $expires_minutes = $expires_days_in * 1440;
            }
        }
        if ( ! in_array( $expires_minutes, array( 30, 120, 1440, 10080, 43200 ), true ) ) {
            $expires_minutes = 1440; // 24h default
        }

        $token      = bin2hex( random_bytes( 32 ) );
        $expires_at = gmdate( 'Y-m-d H:i:s', time() + ( $expires_minutes * MINUTE_IN_SECONDS ) );

        // v0.29.0 — snapshot prior public-widget answers into the invite if
        // the same email already submitted the public widget for this
        // practitioner. The invite is stable from this point: when the
        // recipient opens the link, they land on the widget with the 9
        // answers pre-selected (still editable), then continue to Stage 2.
        $prefill_lead   = self::lookup_widget_lead( $user_id, $client_email );
        $prefill_json   = $prefill_lead && ! empty( $prefill_lead->stage1_data ) ? $prefill_lead->stage1_data : null;
        $prefill_found  = ! empty( $prefill_json );

        global $wpdb;
        $insert_data = array(
            'practitioner_id' => $user_id,
            'token'           => $token,
            'client_name'     => $client_name,
            'client_email'    => $client_email,
            'status'          => 'pending',
            'expires_at'      => $expires_at,
        );
        $insert_format = array( '%d', '%s', '%s', '%s', '%s', '%s' );
        if ( $prefill_json ) {
            $insert_data['prefill_stage1'] = $prefill_json;
            $insert_format[]               = '%s';
        }
        $wpdb->insert( $wpdb->prefix . 'hdlv2_widget_invites', $insert_data, $insert_format );

        set_transient( $transient, $count + 1, HOUR_IN_SECONDS );

        $url = site_url( '/rate-of-ageing-widget/?invite=' . $token );

        // v0.22.24 — Send invite email server-side. Previously this endpoint
        // only generated a URL and the practitioner had to copy/paste it
        // manually. The new tutorial-section invite modal advertises an emailed
        // link, so we now send via wp_mail. Failure is logged but does not
        // fail the request — the URL is still returned for manual fallback.
        if ( $client_email && is_email( $client_email ) ) {
            $email_sent = self::send_invite_email( $user_id, $client_name, $client_email, $url, $expires_at );
            if ( ! $email_sent ) {
                error_log( sprintf(
                    '[HDL V2] Invite email failed — practitioner %d, client %s',
                    $user_id,
                    $client_email
                ) );
            }
        }

        return rest_ensure_response( array(
            'success'              => true,
            'token'                => $token,
            'url'                  => $url,
            'expires_at'           => $expires_at,
            'prefill_found'        => $prefill_found,
            'prefill_submitted_at' => $prefill_found ? $prefill_lead->created_at : null,
            'prefill_rate'         => $prefill_found ? (float) $prefill_lead->rate_of_ageing : null,
        ) );
    }

    /**
     * Send the personal-invite email. Static helper — single source of truth
     * for both REST (rest_create_invite) and AJAX (ajax_create_invite) paths.
     * Returns true if wp_mail accepted the message.
     *
     * Layout matches Matthew's "HDL Testing 27/04/2026_02" mock-up:
     *   - Teal header with HDL logo (left) + practitioner logo + name (right)
     *   - "You're Invited!" headline + subhead naming the practitioner
     *   - Body: Dear {first_name} + body sentence + CTA button
     *   - Optional video card (renders only if HDLV2_INVITE_VIDEO_URL is set)
     *   - Expiry copy + practitioner contact line + Powered-by footer
     *
     * Practitioner logo gracefully omits when widget_config.logo_url is empty —
     * no broken <img>, no error tile (Quim 2026-04-28).
     *
     * @since 0.22.24 — rewritten 0.22.35 for V2 layout + email-path unification.
     */
    public static function send_invite_email( $practitioner_id, $client_name, $client_email, $invite_url, $expires_at ) {
        $sender = self::invite_sender( $practitioner_id );
        if ( ! $sender ) {
            return false;
        }
        list( $practitioner_name, $practitioner_email ) = $sender;

        // v0.36.23 — single derive-first-name helper avoids the previous
        // "Dear matthewdhaemer+test080526@…" bleed-through when an early
        // signup form had empty name and copied the email into client_name.
        $first_name = HDLV2_Email_Templates::derive_first_name( $client_name, $client_email );

        // Phase 18D email formatter — sub-24h windows include time-of-day,
        // longer windows render date-only. wp_date renders in the WP site
        // timezone, not UTC.
        $expires_disp = '';
        if ( $expires_at ) {
            $exp_ts     = strtotime( $expires_at . ' UTC' );
            $hours_left = max( 0, ( $exp_ts - time() ) / HOUR_IN_SECONDS );
            $expires_disp = $hours_left < 24
                ? wp_date( 'F j, Y \a\t g:i a', $exp_ts )
                : wp_date( 'F j, Y', $exp_ts );
        }

        // Optional invite-email video card — opt-in via wp-config constant.
        $video_url   = defined( 'HDLV2_INVITE_VIDEO_URL' ) ? HDLV2_INVITE_VIDEO_URL : '';
        $video_title = defined( 'HDLV2_INVITE_VIDEO_TITLE' ) && HDLV2_INVITE_VIDEO_TITLE
            ? HDLV2_INVITE_VIDEO_TITLE
            : 'Watch: Why getting clarity on how you\'re ageing matters';

        // v0.48.15 — Matthew 2026-10-13: the client reads "the Full Report",
        // never "Stage 2/3". The practitioner's name leads so the client
        // knows who opened it.
        $subject = sprintf( '%s has opened your ' . HDLV2_Report_Names::say( 'paid', 'Full Report' ) . ' — HealthDataLab', $practitioner_name );

        // ── Body ───────────────────────────────────────────────────────────
        $body  = '<p style="margin:0 0 16px;font-size:16px;color:#1a1a1a;font-family:Inter,-apple-system,BlinkMacSystemFont,\'Segoe UI\',sans-serif;">Dear ' . esc_html( $first_name ) . ',</p>';
        $body .= '<p style="margin:0 0 16px;font-size:15px;color:#333333;line-height:1.7;font-family:Inter,-apple-system,sans-serif;">Your practitioner, <strong style="color:#1a1a1a;">' . esc_html( $practitioner_name ) . '</strong>, has opened the ' . HDLV2_Report_Names::say( 'paid', 'Full Report' ) . ' of your Longevity assessment.</p>';
        $body .= '<p style="margin:0 0 16px;font-size:15px;color:#333333;line-height:1.7;font-family:Inter,-apple-system,sans-serif;">This is the <em style="color:#004F59;font-style:italic;">Why</em>. In your own words, what matters to you and why is this work worth doing? Your answers will feed into your reports and weekly flight plans, and on days when motivation dips, your reflections will help you find your footing again.</p>';
        $body .= '<p style="margin:0 0 22px;font-size:15px;color:#333333;line-height:1.7;font-family:Inter,-apple-system,sans-serif;">Set aside 5&ndash;20 minutes in a quiet place and complete it in one sitting.</p>';

        // CTA button — editorial deep-teal pattern.
        $body .= '<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:8px auto 24px;"><tr>';
        $body .= '<td align="center" bgcolor="#004F59" style="border-radius:2px;">';
        $body .= '<a href="' . esc_url( $invite_url ) . '" target="_blank" style="display:inline-block;padding:14px 30px;font-size:13.5px;font-weight:600;letter-spacing:0.04em;color:#ffffff;text-decoration:none;font-family:Inter,-apple-system,BlinkMacSystemFont,\'Segoe UI\',sans-serif;">Begin Assessment &rarr;</a>';
        $body .= '</td></tr></table>';

        // Optional video card.
        if ( $video_url ) {
            $body .= '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:8px 0 24px;"><tr><td>';
            $body .= '<a href="' . esc_url( $video_url ) . '" target="_blank" style="text-decoration:none;color:inherit;display:block;">';
            $body .= '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#eef7f9;border:1px solid #d0e8ed;border-radius:10px;"><tr>';
            $body .= '<td style="padding:22px 24px;text-align:center;">';
            $body .= '<div style="display:inline-block;width:44px;height:44px;background:#3d8da0;border-radius:50%;text-align:center;line-height:44px;color:#ffffff;font-size:16px;">&#9654;</div>';
            $body .= '<p style="margin:10px 0 0;font-size:14px;color:#1a1a1a;font-weight:500;line-height:1.4;font-family:Inter,-apple-system,sans-serif;">' . esc_html( $video_title ) . '</p>';
            $body .= '</td></tr></table></a></td></tr></table>';
        }

        // Expiry + contact lines grouped inside a single soft-fill card.
        $body .= '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:6px 0 0;"><tr><td style="background:#f5f6f8;border:1px solid #e4e6ea;border-radius:10px;padding:18px 22px;font-family:Inter,-apple-system,BlinkMacSystemFont,\'Segoe UI\',sans-serif;">';
        if ( $expires_disp ) {
            $body .= '<p style="margin:0 0 12px;font-size:13px;color:#666666;text-align:center;line-height:1.5;">This link is valid until <strong style="color:#1a1a1a;">' . esc_html( $expires_disp ) . '</strong>. If you need more time, just ask <strong style="color:#1a1a1a;">' . esc_html( $practitioner_name ) . '</strong> for a fresh one.</p>';
            $body .= '<p style="margin:0;font-size:13px;color:#666666;text-align:center;line-height:1.5;border-top:1px solid #e4e6ea;padding-top:12px;">Any questions? Please contact <a href="mailto:' . esc_attr( $practitioner_email ) . '" style="color:#3d8da0;text-decoration:underline;font-weight:500;">' . esc_html( $practitioner_name ) . '</a>.</p>';
        } else {
            $body .= '<p style="margin:0;font-size:13px;color:#666666;text-align:center;line-height:1.5;">Any questions? Please contact <a href="mailto:' . esc_attr( $practitioner_email ) . '" style="color:#3d8da0;text-decoration:underline;font-weight:500;">' . esc_html( $practitioner_name ) . '</a>.</p>';
        }
        $body .= '</td></tr></table>';

        // v0.36.23 — outer shell + header + footer now come from the
        // shared HDLV2_Email_Templates::base_layout() so every email
        // reads as one design system. Banner title and practitioner
        // logo/name are resolved inside the shared header renderer.
        $message = HDLV2_Email_Templates::base_layout( $body, (int) $practitioner_id, 'Your ' . HDLV2_Report_Names::say( 'paid', 'Full Report' ) );

        return wp_mail( $client_email, $subject, $message, self::invite_headers( $practitioner_name, $practitioner_email ) );
    }

    /**
     * Practitioner's display name (widget_config.practitioner_name, the brand
     * they chose for the widget, else WP display_name) and email, or null.
     */
    private static function invite_sender( $practitioner_id ) {
        $practitioner_user = get_userdata( $practitioner_id );
        if ( ! $practitioner_user ) {
            return null;
        }
        global $wpdb;
        $config = $wpdb->get_row( $wpdb->prepare(
            "SELECT practitioner_name FROM {$wpdb->prefix}hdlv2_widget_config WHERE practitioner_user_id = %d LIMIT 1",
            $practitioner_id
        ) );
        $name = $config && ! empty( $config->practitioner_name ) ? $config->practitioner_name : $practitioner_user->display_name;
        return array( $name, $practitioner_user->user_email );
    }

    /**
     * Sent by HealthDataLab, replies go to the practitioner.
     * v0.36.23 — Reply-To display-name quoted so apostrophes ("Matthew
     * D'haemer") survive RFC 5322 parsing in Gmail / Outlook MUAs.
     */
    private static function invite_headers( $practitioner_name, $practitioner_email ) {
        return array(
            'Content-Type: text/html; charset=UTF-8',
            'From: "HealthDataLab" <noreply@healthdatalab.net>',
            'Reply-To: "' . addcslashes( $practitioner_name, '\\"' ) . '" <' . $practitioner_email . '>',
        );
    }

    /**
     * v0.47.90 — email for "Send Stage 1 link": the one-time paid Stage 1
     * ticket, for someone who paid the practitioner directly. Same shell as
     * the Stage 2 invite. Copy is a draft for Matthew. Never shows a price.
     */
    public static function send_stage1_link_email( $practitioner_id, $client_name, $client_email, $link_url, $expires_at ) {
        $sender = self::invite_sender( $practitioner_id );
        if ( ! $sender ) {
            return false;
        }
        list( $practitioner_name, $practitioner_email ) = $sender;
        $first_name = HDLV2_Email_Templates::derive_first_name( $client_name, $client_email );
        $until      = wp_date( 'F j, Y', strtotime( $expires_at . ' UTC' ) );
        $p          = '<p style="margin:0 0 16px;font-size:15px;color:#333333;line-height:1.7;font-family:Inter,-apple-system,sans-serif;">';

        $body  = '<p style="margin:0 0 16px;font-size:16px;color:#1a1a1a;font-family:Inter,-apple-system,BlinkMacSystemFont,\'Segoe UI\',sans-serif;">Dear ' . esc_html( $first_name ) . ',</p>';
        $body .= $p . '<strong style="color:#1a1a1a;">' . esc_html( $practitioner_name ) . '</strong> has set up your Stage 1 Longevity assessment.</p>';
        $body .= $p . 'It is nine short questions and takes about two minutes. When you finish, your Stage 1 report is emailed to you.</p>';
        $body .= '<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:8px auto 24px;"><tr>';
        $body .= '<td align="center" bgcolor="#004F59" style="border-radius:2px;">';
        $body .= '<a href="' . esc_url( $link_url ) . '" target="_blank" style="display:inline-block;padding:14px 30px;font-size:13.5px;font-weight:600;letter-spacing:0.04em;color:#ffffff;text-decoration:none;font-family:Inter,-apple-system,BlinkMacSystemFont,\'Segoe UI\',sans-serif;">Start Stage 1 &rarr;</a>';
        $body .= '</td></tr></table>';
        $body .= '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:6px 0 0;"><tr><td style="background:#f5f6f8;border:1px solid #e4e6ea;border-radius:10px;padding:18px 22px;font-family:Inter,-apple-system,BlinkMacSystemFont,\'Segoe UI\',sans-serif;">';
        $body .= '<p style="margin:0 0 12px;font-size:13px;color:#666666;text-align:center;line-height:1.5;">This link works once and is valid until <strong style="color:#1a1a1a;">' . esc_html( $until ) . '</strong>.</p>';
        $body .= '<p style="margin:0;font-size:13px;color:#666666;text-align:center;line-height:1.5;border-top:1px solid #e4e6ea;padding-top:12px;">Any questions? Please contact <a href="mailto:' . esc_attr( $practitioner_email ) . '" style="color:#3d8da0;text-decoration:underline;font-weight:500;">' . esc_html( $practitioner_name ) . '</a>.</p>';
        $body .= '</td></tr></table>';

        $subject = sprintf( '%s has sent you your Stage 1 Longevity assessment', $practitioner_name );
        $message = HDLV2_Email_Templates::base_layout( $body, (int) $practitioner_id, 'Stage 1 Longevity assessment' );
        return wp_mail( $client_email, $subject, $message, self::invite_headers( $practitioner_name, $practitioner_email ) );
    }

    /**
     * Verify an invite token (public endpoint, called by widget JS).
     *
     * Rate limited to prevent token enumeration. Failed attempts are logged.
     */
    /** Plan 58 — a dead Healthspan Timeline link says so, so the widget tells the relative to ask the sender, never to buy. */
    private static function link_flag( $invite ) {
        return 'timeline_link' === ( $invite->source ?? '' ) ? array( 'link' => true ) : array();
    }

    public function rest_verify_invite( $request ) {
        $token = sanitize_text_field( $request->get_param( 'token' ) ?? '' );

        // Validate token format: exactly 64 hex chars
        if ( ! preg_match( '/^[a-f0-9]{64}$/', $token ) ) {
            return rest_ensure_response( array( 'valid' => false, 'reason' => 'invalid' ) );
        }

        // Rate limit: 30 verifications per hour per IP
        $ip        = sanitize_text_field( $_SERVER['REMOTE_ADDR'] ?? 'unknown' );
        $transient = 'hdlv2_verify_' . md5( $ip );
        $count     = (int) get_transient( $transient );
        if ( $count >= 30 ) {
            error_log( sprintf(
                '[HDL V2 SECURITY] Invite verify rate limit hit — IP: %s, attempts: %d',
                $ip,
                $count
            ) );
            return new WP_Error( 'rate_limited', 'Too many requests.', array( 'status' => 429 ) );
        }
        set_transient( $transient, $count + 1, HOUR_IN_SECONDS );

        global $wpdb;
        $invite = $wpdb->get_row( $wpdb->prepare(
            "SELECT * FROM {$wpdb->prefix}hdlv2_widget_invites WHERE token = %s LIMIT 1",
            $token
        ) );

        if ( ! $invite ) {
            error_log( sprintf(
                '[HDL V2 SECURITY] Invalid invite token attempted — IP: %s, token prefix: %s...',
                $ip,
                substr( $token, 0, 8 )
            ) );
            return rest_ensure_response( array( 'valid' => false, 'reason' => 'invalid' ) );
        }

        if ( $invite->status === 'revoked' ) {
            return rest_ensure_response( array( 'valid' => false, 'reason' => 'invalid' ) + self::link_flag( $invite ) );
        }

        if ( $invite->status === 'completed' ) {
            // v0.48.62 — a used Healthspan Timeline link, still in date: the inviter's first name, so the
            // browser that sent the answers (and kept the consent key) can still give its yes or no.
            $from = 'timeline_link' === ( $invite->source ?? '' ) && strtotime( $invite->expires_at . ' UTC' ) >= time() && class_exists( 'HDLV2_Timeline_Links' )
                ? array( 'link_from' => HDLV2_Timeline_Links::link_from( (int) $invite->id ) )
                : array();
            return rest_ensure_response( array( 'valid' => false, 'reason' => 'completed' ) + $from + self::link_flag( $invite ) );
        }

        if ( strtotime( $invite->expires_at . ' UTC' ) < time() ) {
            // Mark as expired if still pending/opened
            if ( in_array( $invite->status, array( 'pending', 'opened' ), true ) ) {
                $wpdb->update(
                    $wpdb->prefix . 'hdlv2_widget_invites',
                    array( 'status' => 'expired' ),
                    array( 'id' => $invite->id ),
                    array( '%s' ),
                    array( '%d' )
                );
            }
            return rest_ensure_response( array( 'valid' => false, 'reason' => 'expired' ) + self::link_flag( $invite ) );
        }

        // Mark as opened on first verification
        if ( $invite->status === 'pending' ) {
            $wpdb->update(
                $wpdb->prefix . 'hdlv2_widget_invites',
                array(
                    'status'    => 'opened',
                    'opened_at' => current_time( 'mysql' ),
                ),
                array( 'id' => $invite->id ),
                array( '%s', '%s' ),
                array( '%d' )
            );
        }

        // Load practitioner widget config
        $config = $this->get_config( $invite->practitioner_id );

        // v0.29.0 — return prior-submission answers so the widget JS can
        // pre-select Q1-Q9 on the invite path. Whitelisted to the 11 known
        // keys to avoid echoing arbitrary stored JSON to a public endpoint
        // (defence in depth — even though the data only got into invites
        // via our own rest_create_invite snapshot path).
        $prefill = self::clean_prefill( ! empty( $invite->prefill_stage1 ) ? $invite->prefill_stage1 : self::paid_lead_answers( $invite ) );

        // v0.48.34 — a Healthspan Timeline link: its client_name is the inviter's label for the
        // person, not their name, so it is not handed over; link_from = the inviter's first name.
        $source = isset( $invite->source ) ? (string) $invite->source : 'practitioner';
        $link   = 'timeline_link' === $source && class_exists( 'HDLV2_Timeline_Links' )
            ? array( 'link_from' => HDLV2_Timeline_Links::link_from( (int) $invite->id ) )
            : array();

        return rest_ensure_response( array(
            'valid'             => true,
            'practitioner_id'                => (int) $invite->practitioner_id,
            'client_name'                    => 'timeline_link' === $source ? '' : $invite->client_name,
            'client_email'                   => $invite->client_email,
            'practitioner_name'              => $config ? $config->practitioner_name : '',
            'logo_url'                       => $config ? $config->logo_url : '',
            'logo_shape'                     => $config && ! empty( $config->logo_shape ) ? (string) $config->logo_shape : 'square',
            'cta_text'                       => $config ? $config->cta_text : 'Book a session',
            'cta_link'                       => $config ? $config->cta_link : '',
            'theme_color'                    => $config ? $config->theme_color : '#3d8da0',
            'show_book_button_after_widget'  => $config ? ! empty( $config->show_book_button_after_widget ) : false,
            'safety_screen_enabled'          => self::safety_screen_shown(),
            'question_motion_enabled'        => self::question_motion_enabled(), // v0.48.42
            'asset_ver'                      => HDLV2_VERSION,
            'band_videos'                    => (object) HDLV2_Stage1_Commentary::band_videos( (int) $invite->practitioner_id ), // v0.48.50; v0.48.51 the offer's practitioner only
            'api_url'                        => rest_url( 'hdl-v2/v1/widget/lead' ),
            'prefill_stage1'                 => $prefill,
            // v0.47.85 — 'paid_stage1' tells the widget this link buys the
            // public path (no "Continue to Stage 2").
            'source'                         => $source,
        ) + ( class_exists( 'HDLV2_Safety_Content' ) && HDLV2_Safety_Content::enabled() ? array( 'safety_notice' => HDLV2_Safety_Content::public_payload() ) : array() ) + $link // v0.48.66
          + ( class_exists( 'HDLV2_Safety_Content' ) && HDLV2_Safety_Content::acknowledge_enabled() ? array( 'safety_acknowledge' => HDLV2_Safety_Content::acknowledge_payload() ) : array() ) // plan 83
          + HDLV2_Offer::result_offer_fields( (int) $invite->practitioner_id ) // v0.48.77 — the result page's offer (switch on only)
          + HDLV2_Stage1_Commentary::film_cover_fields() // v0.49.08 — the film's cover (hdlv2_ff_stage1_film_cover on only)
          + array_filter( array( 'gauge_scale' => self::gauge_scale() ) ) // v0.49.09 — the scale on the result page's gauge (hdlv2_ff_gauge_scale on only)
          + self::result_stack_fields() // v0.49.15 — the result page in one column (hdlv2_ff_stage1_result_stack on only)
          + self::result_words_fields() ); // v0.49.16 — Matthew's words on the result page (hdlv2_ff_stage1_result_words on only)
    }

    /**
     * List all invites for the current practitioner.
     */
    public function rest_list_invites( $request ) {
        global $wpdb;
        $user_id = get_current_user_id();

        // First, expire any overdue invites
        $wpdb->query( $wpdb->prepare(
            "UPDATE {$wpdb->prefix}hdlv2_widget_invites
             SET status = 'expired'
             WHERE practitioner_id = %d
               AND status IN ('pending', 'opened')
               AND expires_at < %s",
            $user_id,
            current_time( 'mysql' )
        ) );

        $invites = $wpdb->get_results( $wpdb->prepare(
            "SELECT id, client_name, client_email, status, token, expires_at, created_at, opened_at, completed_at
             FROM {$wpdb->prefix}hdlv2_widget_invites
             WHERE practitioner_id = %d AND source NOT IN ('paid_stage1','challenge','full_report') AND source <> 'timeline_link'
             ORDER BY created_at DESC
             LIMIT 100",
            $user_id
        ) );

        $widget_page = site_url( '/rate-of-ageing-widget/' );
        foreach ( $invites as &$inv ) {
            $inv->url = $widget_page . '?invite=' . $inv->token;
            unset( $inv->token ); // Don't expose raw tokens in list responses
        }

        return rest_ensure_response( $invites );
    }

    // ──────────────────────────────────────────────────────────────
    //  AJAX HANDLERS
    // ──────────────────────────────────────────────────────────────

    public function ajax_save_config() {
        check_ajax_referer( 'hdlv2_widget_config', 'nonce' );

        $user_id = get_current_user_id();
        if ( ! HDLV2_Compatibility::is_practitioner( $user_id ) ) {
            wp_send_json_error( 'Not authorized' );
        }

        $data = $this->sanitize_config( $_POST );

        // v0.29.1 — both fields required server-side. Pre-flight UI in
        // saveConfig() catches the common case; this is the safety-net.
        if ( empty( $data['cta_link'] ) ) {
            wp_send_json_error( 'Booking Link is required' );
        }
        if ( empty( $data['notification_email'] ) || ! is_email( $data['notification_email'] ) ) {
            wp_send_json_error( 'A valid lead notification email is required' );
        }

        $result = $this->save_config( $user_id, $data );

        if ( is_wp_error( $result ) ) {
            wp_send_json_error( $result->get_error_message() );
        }

        wp_send_json_success( array(
            'embed_code' => HDLV2_Widget_Renderer::generate_embed_code( $user_id, $data ),
        ) );
    }

    public function ajax_get_config() {
        check_ajax_referer( 'hdlv2_widget_config', 'nonce' );

        $user_id = get_current_user_id();
        if ( ! HDLV2_Compatibility::is_practitioner( $user_id ) ) {
            wp_send_json_error( 'Not authorized' );
        }

        $config = $this->get_config( $user_id );
        wp_send_json_success( $config ?: array() );
    }

    /**
     * v0.49.38 (plan 123) — the stored logo's name is ours alone: the time, a random part and
     * the ending of the picture type read from the file's content. The visitor's file name is
     * never used. False when the content is not one of the four pictures.
     *
     * v0.29.1 — SVG removed: SVG can carry inline <script> and would execute on the
     * practitioner's host site when rendered as an <img>. Practitioner logos render inside a
     * 36-42px pill on every surface; raster handles that perfectly.
     */
    public static function logo_file_name( $tmp_path ) {
        $endings = array( 'image/jpeg' => 'jpg', 'image/png' => 'png', 'image/gif' => 'gif', 'image/webp' => 'webp' );
        $finfo   = finfo_open( FILEINFO_MIME_TYPE );
        $mime    = finfo_file( $finfo, $tmp_path );
        finfo_close( $finfo );

        if ( ! isset( $endings[ $mime ] ) ) {
            return false;
        }
        return time() . '-' . bin2hex( random_bytes( 8 ) ) . '.' . $endings[ $mime ];
    }

    public function ajax_upload_logo() {
        check_ajax_referer( 'hdlv2_widget_config', 'nonce' );

        $user_id = get_current_user_id();
        if ( ! HDLV2_Compatibility::is_practitioner( $user_id ) ) {
            wp_send_json_error( 'Not authorised' );
        }

        if ( empty( $_FILES['logo'] ) || $_FILES['logo']['error'] !== UPLOAD_ERR_OK ) {
            wp_send_json_error( 'No file uploaded or upload error' );
        }

        $file = $_FILES['logo'];

        // Validate type by content; the name we store under comes from that type.
        $filename = self::logo_file_name( $file['tmp_name'] );
        if ( false === $filename ) {
            wp_send_json_error( 'Only image files are allowed (JPG, PNG, GIF, WebP)' );
        }

        // Validate size (5MB max — v0.29.1 raised from 2MB per practitioner feedback)
        if ( $file['size'] > 5 * 1024 * 1024 ) {
            wp_send_json_error( 'Logo must be under 5MB' );
        }

        // Upload to isolated directory (NOT wp media library)
        $upload_dir = wp_upload_dir();
        $logo_dir   = $upload_dir['basedir'] . '/hdlv2-logos/' . $user_id;
        wp_mkdir_p( $logo_dir );

        $dest = $logo_dir . '/' . $filename;

        if ( ! move_uploaded_file( $file['tmp_name'], $dest ) ) {
            wp_send_json_error( 'Failed to save file' );
        }

        // File rotation (v0.29.4) — now that the new logo is safely on disk,
        // delete prior logos in this practitioner's directory so we don't
        // accumulate disk waste over repeated re-uploads. Run AFTER the new
        // file is in place, so a failed move_uploaded_file above can't leave
        // the practitioner with no logo at all. Only deletes regular files;
        // any sub-directories (none expected, but defensive) are left alone.
        $existing = glob( $logo_dir . '/*' );
        if ( is_array( $existing ) ) {
            foreach ( $existing as $old ) {
                if ( $old !== $dest && is_file( $old ) ) {
                    @unlink( $old );
                }
            }
        }

        $url = $upload_dir['baseurl'] . '/hdlv2-logos/' . $user_id . '/' . $filename;

        // v0.36.0 (Phase P) — Server-detect logo aspect ratio at upload
        // and stamp it on widget_config so every render path (widget JS,
        // invite email, result page, PDF) renders the same logo with the
        // same shape-aware container. No client-side shape detection.
        //
        // Reads the just-saved file directly from disk (cheap — file is
        // already verified as a raster image type above; finfo + size
        // checks already passed). Falls back to 'square' on any failure
        // so the widget never renders without a shape attribute.
        $shape = 'square';
        $size  = @getimagesize( $dest );
        if ( is_array( $size ) && ! empty( $size[0] ) && ! empty( $size[1] ) ) {
            $shape = HDLV2_Activator::classify_logo_shape( (int) $size[0], (int) $size[1] );
        }

        // Persist URL + shape together. Done here (not deferred to the
        // separate save_config call) so the shape is server-of-record:
        // the practitioner can never edit it client-side, can never
        // mismatch what the upload actually contained.
        global $wpdb;
        $wpdb->update(
            $wpdb->prefix . 'hdlv2_widget_config',
            array(
                'logo_url'   => $url,
                'logo_shape' => $shape,
            ),
            array( 'practitioner_user_id' => $user_id ),
            array( '%s', '%s' ),
            array( '%d' )
        );

        wp_send_json_success( array(
            'url'   => $url,
            'shape' => $shape,
        ) );
    }

    public function ajax_create_invite() {
        check_ajax_referer( 'hdlv2_widget_config', 'nonce' );

        $user_id = get_current_user_id();
        if ( ! HDLV2_Compatibility::is_practitioner( $user_id ) ) {
            wp_send_json_error( 'Not authorized' );
        }

        // Rate limit: 10 invites per hour per practitioner
        $transient = 'hdlv2_invite_' . $user_id;
        $count     = (int) get_transient( $transient );
        if ( $count >= 10 ) {
            wp_send_json_error( 'Too many invites this hour. Please try again later.' );
        }

        $client_name  = sanitize_text_field( $_POST['client_name'] ?? '' );
        $client_email = sanitize_email( $_POST['client_email'] ?? '' );

        if ( ! $client_email || ! is_email( $client_email ) ) {
            wp_send_json_error( 'A valid client email is required.' );
        }

        // Phase 18D — accept expires_minutes (preferred) with expires_days fallback for back-compat.
        // Whitelist: 30 minutes / 2 hours / 24 hours / 7 days / 30 days. Default 24h.
        $expires_minutes = absint( $_POST['expires_minutes'] ?? 0 );
        if ( $expires_minutes <= 0 ) {
            $expires_days_in = absint( $_POST['expires_days'] ?? 0 );
            if ( in_array( $expires_days_in, array( 7, 14, 30 ), true ) ) {
                $expires_minutes = $expires_days_in * 1440;
            }
        }
        if ( ! in_array( $expires_minutes, array( 30, 120, 1440, 10080, 43200 ), true ) ) {
            $expires_minutes = 1440; // 24h default
        }

        $token      = bin2hex( random_bytes( 32 ) );
        $expires_at = gmdate( 'Y-m-d H:i:s', time() + ( $expires_minutes * MINUTE_IN_SECONDS ) );

        // v0.29.0 — snapshot prior public-widget answers into the invite (see
        // rest_create_invite for the long-form rationale).
        $prefill_lead  = self::lookup_widget_lead( $user_id, $client_email );
        $prefill_json  = $prefill_lead && ! empty( $prefill_lead->stage1_data ) ? $prefill_lead->stage1_data : null;
        $prefill_found = ! empty( $prefill_json );

        global $wpdb;
        $insert_data = array(
            'practitioner_id' => $user_id,
            'token'           => $token,
            'client_name'     => $client_name,
            'client_email'    => $client_email,
            'status'          => 'pending',
            'expires_at'      => $expires_at,
        );
        $insert_format = array( '%d', '%s', '%s', '%s', '%s', '%s' );
        if ( $prefill_json ) {
            $insert_data['prefill_stage1'] = $prefill_json;
            $insert_format[]               = '%s';
        }
        $wpdb->insert( $wpdb->prefix . 'hdlv2_widget_invites', $insert_data, $insert_format );

        set_transient( $transient, $count + 1, HOUR_IN_SECONDS );

        $url = site_url( '/rate-of-ageing-widget/?invite=' . $token );

        // v0.22.35 — single source of truth: both REST and AJAX paths now use
        // the static send_invite_email so practitioners always get the same
        // V2-branded email regardless of which call site fired.
        $email_sent = self::send_invite_email( $user_id, $client_name, $client_email, $url, $expires_at );

        wp_send_json_success( array(
            'url'                  => $url,
            'expires_at'           => $expires_at,
            'email_sent'           => $email_sent,
            'prefill_found'        => $prefill_found,
            'prefill_submitted_at' => $prefill_found ? $prefill_lead->created_at : null,
            'prefill_rate'         => $prefill_found ? (float) $prefill_lead->rate_of_ageing : null,
        ) );
    }

    /** Paid mode + an https ticket page → that page; otherwise ''. */
    public static function stage1_link_page( $config ) {
        if ( ! $config || 'paid' !== ( $config->access_mode ?? '' ) ) {
            return '';
        }
        $url = (string) ( $config->ticket_page_url ?? '' );
        return 'https' === wp_parse_url( $url, PHP_URL_SCHEME ) && wp_parse_url( $url, PHP_URL_HOST ) ? $url : '';
    }

    /**
     * v0.47.90 — "Send Stage 1 link". A paid-mode practitioner emails someone
     * who paid them directly the same one-time ticket a buyer gets (public
     * path, pending lead). The practitioner is always the logged-in user.
     * request_id comes from the browser, one per filled form, so a retry gets
     * the same ticket and no second email.
     */
    public function ajax_send_stage1_link() {
        check_ajax_referer( 'hdlv2_widget_config', 'nonce' );

        $user_id = get_current_user_id();
        if ( ! HDLV2_Compatibility::is_practitioner( $user_id ) ) {
            wp_send_json_error( 'Not authorized' );
        }

        $page = self::stage1_link_page( $this->get_config( $user_id ) );
        if ( '' === $page ) {
            wp_send_json_error( 'Stage 1 links can only be sent when your widget is in paid mode with a ticket page set.' );
        }

        $name       = substr( sanitize_text_field( wp_unslash( $_POST['client_name'] ?? '' ) ), 0, 200 );
        $email      = sanitize_email( wp_unslash( $_POST['client_email'] ?? '' ) );
        $request_id = (string) ( $_POST['request_id'] ?? '' );
        if ( '' === $name ) {
            wp_send_json_error( 'Please enter their name.' );
        }
        if ( ! is_email( $email ) ) {
            wp_send_json_error( 'A valid email is required.' );
        }
        if ( ! preg_match( '/^[A-Za-z0-9_-]{16,64}$/', $request_id ) ) {
            wp_send_json_error( 'Please reload the page and try again.' );
        }

        $rl = HDLV2_Rate_Limiter::consume( HDLV2_Rate_Limiter::bucket_key( array( 'stage1-link', $user_id ) ), 20, HOUR_IN_SECONDS );
        if ( ! $rl['allowed'] ) {
            wp_send_json_error( 'Too many links this hour. Please try again later.' );
        }

        $ticket = HDL_Stage1_Ticket::mint( $user_id, $email, $name, 'manual:' . $request_id, HDL_Stage1_Ticket::DEFAULT_DAYS );
        if ( is_wp_error( $ticket ) ) {
            wp_send_json_error( 'The link could not be made. Please try again.' );
        }

        $url  = $page . ( false === strpos( $page, '?' ) ? '?' : '&' ) . 'invite=' . $ticket['token'];
        $sent = $ticket['idempotent'] ? false : self::send_stage1_link_email( $user_id, $ticket['name'], $ticket['email'], $url, $ticket['expires_at'] );
        if ( ! $ticket['idempotent'] && ! $sent ) {
            error_log( sprintf( '[HDL V2] Stage 1 link email failed — practitioner %d', $user_id ) );
        }

        wp_send_json_success( array(
            'url'        => $url,
            'expires_at' => $ticket['expires_at'],
            'email'      => $ticket['email'],
            'email_sent' => $sent,
            'repeat'     => $ticket['idempotent'],
        ) );
    }

    /**
     * v0.29.0 — Live lookup for the Send-Invites form. Practitioner types an
     * email; we report whether a prior public-widget submission for the same
     * (practitioner, email) pair exists so they know whether the upcoming
     * invite link will arrive pre-filled. Returns submitted_at + rate so the
     * UI can render a meaningful tooltip.
     */
    public function ajax_lead_lookup() {
        check_ajax_referer( 'hdlv2_widget_config', 'nonce' );

        $user_id = get_current_user_id();
        if ( ! HDLV2_Compatibility::is_practitioner( $user_id ) ) {
            wp_send_json_error( 'Not authorized' );
        }

        $email = sanitize_email( $_POST['email'] ?? '' );
        if ( ! $email || ! is_email( $email ) ) {
            wp_send_json_success( array( 'found' => false ) );
        }

        $row = self::lookup_widget_lead( $user_id, $email );
        if ( ! $row || empty( $row->stage1_data ) ) {
            wp_send_json_success( array( 'found' => false ) );
        }

        wp_send_json_success( array(
            'found'         => true,
            'submitted_at'  => $row->created_at,
            'rate'          => isset( $row->rate_of_ageing ) ? (float) $row->rate_of_ageing : null,
            'visitor_name'  => $row->visitor_name ?: '',
        ) );
    }

    public function ajax_get_invites() {
        check_ajax_referer( 'hdlv2_widget_config', 'nonce' );

        $user_id = get_current_user_id();
        if ( ! HDLV2_Compatibility::is_practitioner( $user_id ) ) {
            wp_send_json_error( 'Not authorized' );
        }

        global $wpdb;

        // Expire overdue invites
        $wpdb->query( $wpdb->prepare(
            "UPDATE {$wpdb->prefix}hdlv2_widget_invites
             SET status = 'expired'
             WHERE practitioner_id = %d
               AND status IN ('pending', 'opened')
               AND expires_at < %s",
            $user_id,
            current_time( 'mysql' )
        ) );

        $invites = $wpdb->get_results( $wpdb->prepare(
            "SELECT id, client_name, client_email, status, token, expires_at, created_at, opened_at, completed_at
             FROM {$wpdb->prefix}hdlv2_widget_invites
             WHERE practitioner_id = %d AND source NOT IN ('paid_stage1','challenge','full_report') AND source <> 'timeline_link'
             ORDER BY created_at DESC
             LIMIT 100",
            $user_id
        ) );

        $widget_page = site_url( '/rate-of-ageing-widget/' );
        foreach ( $invites as &$inv ) {
            $inv->url = $widget_page . '?invite=' . $inv->token;
            unset( $inv->token );
        }

        wp_send_json_success( $invites );
    }

    /**
     * v0.46.20 — Remove a single invite from the Sent Invites tab.
     * v0.46.22 — allowlist widened to include 'completed' (practitioner list cleanup).
     *
     * Hard delete (no schema change). The WHERE clause IS the security model:
     *   • practitioner_id = %d                  → ownership / IDOR guard (own only)
     *   • status IN (expired,revoked,completed) → only NON-ACTIVE invites are
     *                                             deletable; a forged invite_id at a
     *                                             pending/opened (still-usable) invite
     *                                             deletes 0 rows.
     * Side-effect-free: the token is already dead for these statuses
     * (get_valid_invite rejects expired/completed/revoked), and nothing references
     * the invite row — the client's account, assessments and reports live in
     * users + form_progress, so removing a completed invite drops only the
     * "sent invite" tracking record, not the client.
     */
    public function ajax_delete_invite() {
        check_ajax_referer( 'hdlv2_widget_config', 'nonce' );

        $user_id = get_current_user_id();
        if ( ! HDLV2_Compatibility::is_practitioner( $user_id ) ) {
            wp_send_json_error( 'Not authorized' );
        }

        $invite_id = absint( $_POST['invite_id'] ?? 0 );
        if ( ! $invite_id ) {
            wp_send_json_error( 'Missing invite id.' );
        }

        global $wpdb;
        // v0.48.24 — a challenge link is a sale, not a practitioner invite:
        // never listed (see the Sent Invites queries), so never deleted here. Nor a Full Report
        // ticket (gate row F2): a deleted row would free its payment reference for a new link.
        $deleted = $wpdb->query( $wpdb->prepare(
            "DELETE FROM {$wpdb->prefix}hdlv2_widget_invites
             WHERE id = %d AND practitioner_id = %d AND status IN ('expired','revoked','completed')
               AND source NOT IN ('paid_stage1','challenge','full_report') AND source <> 'timeline_link'",
            $invite_id,
            $user_id
        ) );

        if ( ! $deleted ) {
            wp_send_json_error( 'Invite not found, not yours, or still active.' );
        }

        wp_send_json_success();
    }

    // ──────────────────────────────────────────────────────────────
    //  INVITE EMAIL
    // ──────────────────────────────────────────────────────────────

    // ──────────────────────────────────────────────────────────────
    //  INVITE HELPERS
    // ──────────────────────────────────────────────────────────────

    /**
     * Look up an invite by token and verify it's still usable.
     *
     * @param string $token The 64-char hex token.
     * @return object|null The invite row if valid, null otherwise.
     */
    private static function get_valid_invite( $token ) {
        if ( ! is_string( $token ) || ! preg_match( '/^[a-f0-9]{64}$/', $token ) ) {
            return null;
        }

        // The rate limiter already read this row for this request.
        if ( self::$limiter_invite && self::$limiter_invite[0] === $token ) {
            $invite               = self::$limiter_invite[1];
            self::$limiter_invite = null;
            return $invite;
        }

        global $wpdb;
        $invite = $wpdb->get_row( $wpdb->prepare(
            "SELECT * FROM {$wpdb->prefix}hdlv2_widget_invites WHERE token = %s LIMIT 1",
            $token
        ) );

        if ( ! $invite ) {
            return null;
        }

        if ( $invite->status === 'completed' || $invite->status === 'revoked' ) {
            return null;
        }

        if ( strtotime( $invite->expires_at . ' UTC' ) < time() ) {
            return null;
        }

        return $invite;
    }

    /** array( token, row|null ) read by ticket_for_limiter(), handed once to get_valid_invite(). */
    private static $limiter_invite = null;

    /** True for a usable paid Stage 1 ticket that belongs to this practitioner. */
    private static function is_paid_ticket_of( $invite, $practitioner_id ) {
        return $invite
            && isset( $invite->source ) && 'paid_stage1' === $invite->source
            && (int) $invite->practitioner_id === (int) $practitioner_id;
    }

    /**
     * For the rate-limit middleware: the paid ticket this answers post
     * carries, or null when the database does not confirm one (made up,
     * used, revoked, expired, another practitioner's, or not a paid ticket).
     * The row is kept for the handler so the request reads it once.
     */
    public static function ticket_for_limiter( $token, $practitioner_id ) {
        self::$limiter_invite = null;
        $invite               = self::get_valid_invite( $token );
        if ( is_string( $token ) && '' !== $token ) {
            self::$limiter_invite = array( $token, $invite );
        }
        return self::is_paid_ticket_of( $invite, $practitioner_id ) ? $invite : null;
    }

    /**
     * The answer for a repeat post of a used paid Stage 1 ticket: the success
     * body when the lead that ticket bought is on file, else null. Read from
     * the database, so it holds while the first post is still sending its
     * PDF and for as long as the lead exists.
     */
    private static function saved_ticket_reply( $token, $practitioner_id ) {
        if ( ! is_string( $token ) || ! preg_match( '/^[a-f0-9]{64}$/', $token ) ) {
            return null;
        }
        global $wpdb;
        $lead = $wpdb->get_row( $wpdb->prepare(
            "SELECT l.rate_of_ageing
             FROM {$wpdb->prefix}hdlv2_widget_invites i
             JOIN {$wpdb->prefix}hdlv2_widget_leads l
               ON l.invite_id = i.id AND l.practitioner_user_id = i.practitioner_id
             WHERE i.token = %s AND i.practitioner_id = %d
               AND i.source = 'paid_stage1' AND i.status = 'completed'
             LIMIT 1",
            $token, (int) $practitioner_id
        ) );
        if ( ! $lead ) {
            return null;
        }
        return array(
            'success' => true,
            'rate'    => null === $lead->rate_of_ageing ? null : (float) $lead->rate_of_ageing,
        );
    }

    /**
     * Mark an invite as completed.
     */
    private function complete_invite( $invite_id ) {
        global $wpdb;
        $wpdb->update(
            $wpdb->prefix . 'hdlv2_widget_invites',
            array(
                'status'       => 'completed',
                'completed_at' => current_time( 'mysql' ),
            ),
            array( 'id' => $invite_id ),
            array( '%s', '%s' ),
            array( '%d' )
        );
    }

    /**
     * Take a paid Stage 1 ticket. True only for the one caller whose UPDATE
     * found the row still pending/opened.
     */
    private function claim_ticket( $invite_id ) {
        global $wpdb;
        return 1 === (int) $wpdb->query( $wpdb->prepare(
            "UPDATE {$wpdb->prefix}hdlv2_widget_invites
             SET status = 'completed', completed_at = %s
             WHERE id = %d AND status IN ('pending','opened')",
            current_time( 'mysql' ),
            $invite_id
        ) );
    }

    // ──────────────────────────────────────────────────────────────
    //  CONFIG DB HELPERS
    // ──────────────────────────────────────────────────────────────

    public function get_config( $user_id ) {
        global $wpdb;
        return $wpdb->get_row( $wpdb->prepare(
            "SELECT * FROM {$wpdb->prefix}hdlv2_widget_config WHERE practitioner_user_id = %d",
            $user_id
        ) );
    }

    private function save_config( $user_id, $data ) {
        global $wpdb;
        $table    = $wpdb->prefix . 'hdlv2_widget_config';
        $existing = $this->get_config( $user_id );

        $row = array(
            'practitioner_user_id'          => $user_id,
            'practitioner_name'             => $data['practitioner_name'] ?? '',
            'clinic_name'                   => $data['clinic_name'] ?? '',
            'logo_url'                      => $data['logo_url'] ?? '',
            'cta_text'                      => $data['cta_text'] ?? 'Book a session',
            'cta_link'                      => $data['cta_link'] ?? '',
            'webhook_url'                   => $data['webhook_url'] ?? '',
            'notification_email'            => $data['notification_email'] ?? '',
            'theme_color'                   => $data['theme_color'] ?? '#3d8da0',
            // v0.35.0 (Phase O) — per-practitioner toggle for showing the
            // Book-a-Session secondary button on the public widget result
            // page. OFF by default per Matthew's "no button on public-path
            // result page" rule. Invite path always honours cta_link.
            'show_book_button_after_widget' => ! empty( $data['show_book_button_after_widget'] ) ? 1 : 0,
        );

        if ( $existing ) {
            $wpdb->update( $table, $row, array( 'practitioner_user_id' => $user_id ) );
        } else {
            $wpdb->insert( $table, $row );
        }

        return true;
    }

    private function sanitize_config( $data ) {
        // v0.40.8 — Reject cta_link / webhook_url values that don't carry an
        // http(s) scheme. `esc_url_raw()` strips bad chars but silently
        // accepts schemeless strings like "calendly.com/me" → rendered as
        // a relative URL on the widget result page → 404 on Book CTA click.
        // `wp_http_validate_url()` enforces a real absolute URL.
        $cta_in     = trim( (string) ( $data['cta_link']    ?? '' ) );
        $webhook_in = trim( (string) ( $data['webhook_url'] ?? '' ) );
        $cta_clean     = ( $cta_in     !== '' && ! wp_http_validate_url( $cta_in ) )     ? '' : esc_url_raw( $cta_in );
        $webhook_clean = ( $webhook_in !== '' && ! wp_http_validate_url( $webhook_in ) ) ? '' : esc_url_raw( $webhook_in );

        return array(
            'practitioner_name'             => sanitize_text_field( $data['practitioner_name'] ?? '' ),
            'clinic_name'                   => sanitize_text_field( $data['clinic_name'] ?? '' ),
            'logo_url'                      => esc_url_raw( $data['logo_url'] ?? '' ),
            'cta_text'                      => sanitize_text_field( $data['cta_text'] ?? 'Book a session' ),
            'cta_link'                      => $cta_clean,
            'webhook_url'                   => $webhook_clean,
            'notification_email'            => sanitize_email( $data['notification_email'] ?? '' ),
            'theme_color'                   => sanitize_hex_color( $data['theme_color'] ?? '#3d8da0' ) ?: '#3d8da0',
            'show_book_button_after_widget' => ! empty( $data['show_book_button_after_widget'] ) ? 1 : 0,
        );
    }

    // ──────────────────────────────────────────────────────────────
    //  V2 CLIENT LIST + WHY GATE RELEASE
    // ──────────────────────────────────────────────────────────────

    public function ajax_get_v2_clients() {
        check_ajax_referer( 'hdlv2_widget_config', 'nonce' );

        $user_id = get_current_user_id();
        if ( ! HDLV2_Compatibility::is_practitioner( $user_id ) ) {
            wp_send_json_error( 'Not authorized' );
        }

        global $wpdb;
        $clients = $wpdb->get_results( $wpdb->prepare(
            "SELECT fp.id, fp.client_name, fp.client_email, fp.current_stage,
                    fp.stage1_completed_at, fp.stage2_completed_at, fp.stage3_completed_at,
                    fp.stage2_webhook_fired_at,
                    wp.id AS why_id, wp.released, wp.released_at, LEFT(wp.distilled_why, 120) AS why_preview
             FROM {$wpdb->prefix}hdlv2_form_progress fp
             LEFT JOIN {$wpdb->prefix}hdlv2_why_profiles wp ON wp.form_progress_id = fp.id
             WHERE fp.practitioner_user_id = %d
             ORDER BY fp.id DESC
             LIMIT 50",
            $user_id
        ) );

        wp_send_json_success( $clients );
    }

    public function ajax_release_why() {
        check_ajax_referer( 'hdlv2_widget_config', 'nonce' );

        $user_id = get_current_user_id();
        if ( ! HDLV2_Compatibility::is_practitioner( $user_id ) ) {
            wp_send_json_error( 'Not authorized' );
        }

        $progress_id = absint( $_POST['progress_id'] ?? 0 );
        if ( ! $progress_id ) {
            wp_send_json_error( 'Missing progress ID' );
        }
        // v0.25.0 — delegate to shared helper (B7 dedup).
        $result = HDLV2_Compatibility::advance_to_stage_3( $progress_id, $user_id );
        if ( ! $result['ok'] ) {
            wp_send_json_error( $result['message'] );
        }
        if ( ! empty( $result['already_released'] ) ) {
            wp_send_json_success( array( 'already_released' => true ) );
            return;
        }
        wp_send_json_success( array( 'released' => true ) );
    }
}
