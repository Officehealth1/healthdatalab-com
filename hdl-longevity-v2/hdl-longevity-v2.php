<?php
/**
 * Plugin Name: HDL Longevity V2 — Staged Workflow
 * Plugin URI: https://healthdatalab.net
 * Description: V2 longevity workflow: staged intake, WHY profiling, practitioner consultations, weekly flight plans, and AI coaching. Runs alongside the existing Health Data Lab plugin.
 * Version: 0.49.39
 * Author: Health Data Lab
 * Author URI: https://healthdatalab.net
 * License: Proprietary
 * Text Domain: hdl-longevity-v2
 * Requires at least: 6.0
 * Requires PHP: 7.4
 *
 * @package HDL_Longevity_V2
 */

if ( ! defined( 'ABSPATH' ) ) {
    exit;
}

// Core constants — defined at file scope (not inside plugins_loaded) so
// register_activation_hook callbacks, which fire synchronously during
// `wp plugin activate`, can reference them. The activator needs
// HDLV2_DB_VERSION / HDLV2_VERSION at call time to update version options.
define( 'HDLV2_VERSION', '0.49.39' );
define( 'HDLV2_DB_VERSION', '3.37' );

// Client funnel token (hdlv2_form_progress.token) lifetime. FIXED window
// from issuance: set when the token is created and refreshed ONLY when the
// practitioner deliberately re-issues the link (New Client for an existing
// email). Deliberately NOT extended on use — a fetch of the link (human or
// an email link-scanner refetching it) must never keep a leaked link alive.
// 90 days covers the Stage 1→3 assessment; long-running check-in clients
// need a practitioner re-issue roughly quarterly. Used by the init login,
// both INSERT sites, and the Phase AF (v3.25) backfill migration.
define( 'HDLV2_CLIENT_TOKEN_TTL_DAYS', 90 );
define( 'HDLV2_PLUGIN_DIR', plugin_dir_path( __FILE__ ) );
define( 'HDLV2_PLUGIN_URL', plugin_dir_url( __FILE__ ) );
define( 'HDLV2_PLUGIN_FILE', __FILE__ );

/**
 * Boot at plugins_loaded priority 20 — V1 loads at default priority (10),
 * so HDL_VERSION is guaranteed to exist by the time we check.
 *
 * This MUST NOT check HDL_VERSION at file include time because WordPress
 * may load V2 before V1 depending on active_plugins array order.
 */
/**
 * Magic link auto-login for V2 Assessment Links.
 *
 * Runs at 'init' — BEFORE the main WP query — because UM's content restriction
 * fires from the_posts filter during the main query, which exits with wp_redirect()
 * before template_redirect ever fires.
 *
 * By logging the user in at init, they're authenticated before UM checks access.
 */
add_action( 'init', function () {
    if ( is_admin() ) return;
    if ( is_user_logged_in() && ! hdlv2_own_full_report_link_or_card() ) return;

    // v0.41.3 — Skip REST API requests. The handlers below call
    // hdlv2_render_link_card() which sets status_header(410) and echoes an
    // HTML page on stale/invalid magic-link tokens. That's correct for page
    // loads (replaces silent failures with a friendly card), but disastrous
    // for REST callers: client JS does `.then(r => r.json())` and the HTML
    // body makes JSON.parse() throw → `.catch()` fires → user sees the
    // generic "Connection error" string on every button.
    //
    // REST handlers self-authenticate from the ?token= query param — they
    // don't need the init auto-login. All client-facing routes use
    // `permission_callback => '__return_true'` and validate the token in
    // their own handler (see staged-form / checkin / draft-report / flight-plan).
    //
    // Note: WP only defines the REST_REQUEST constant on `parse_request`,
    // which fires AFTER `init`. At our priority-1 init, the constant is
    // not yet set, so we also sniff the request URI for `/wp-json/`. The
    // defined() check stays for forward-compat with any plugin that sets
    // it earlier.
    if ( ( defined( 'REST_REQUEST' ) && REST_REQUEST )
         || ( isset( $_SERVER['REQUEST_URI'] ) && false !== strpos( $_SERVER['REQUEST_URI'], '/wp-json/' ) ) ) {
        return;
    }

    // ── ?invite=TOKEN → auto-login for Assessment Links ──
    // Priority 1 (see add_action below) so we run before any plugin that might
    // short-circuit via wp_redirect/exit on anonymous access (e.g. UM's
    // content restriction).
    if ( ! empty( $_GET['invite'] ) ) {
        $token = sanitize_text_field( $_GET['invite'] );
        if ( ! preg_match( '/^[a-f0-9]{64}$/', $token ) ) return;

        // v0.48.71 — a used Full Report ticket keeps signing its owner in until
        // expires_at, as the buyer's e-mail says ("Your link works until …");
        // the expiry check below still applies. Its status is not written back.
        global $wpdb;
        $invite = $wpdb->get_row( $wpdb->prepare(
            "SELECT * FROM {$wpdb->prefix}hdlv2_widget_invites
             WHERE token = %s AND ( status IN ('pending','opened') OR ( status = 'completed' AND source = 'full_report' ) ) LIMIT 1",
            $token
        ) );

        if ( ! $invite ) {
            // v0.47.85 — a used or revoked paid Stage 1 ticket (v0.48.34: or
            // timeline link) is not an invitation: let the page render so the
            // widget can say so.
            if ( $wpdb->get_var( $wpdb->prepare(
                "SELECT 1 FROM {$wpdb->prefix}hdlv2_widget_invites WHERE token = %s AND source IN ('paid_stage1','timeline_link') LIMIT 1",
                $token
            ) ) ) {
                return;
            }
            // v0.40.15 — surfaced from silent return. Invite row missing
            // (deleted, never existed, or token forged). Friendly card with
            // clear next step instead of letting the page render anonymously.
            hdlv2_render_link_card(
                'This invitation is no longer valid',
                'The invitation link you clicked could not be found. It may have already been used or your practitioner may have replaced it. Please ask your practitioner to send you a new invitation.',
                '',
                ''
            );
        }
        // v0.47.85 — a paid Stage 1 ticket opens the widget's questions and
        // nothing else: no account, no login. The widget on the page checks
        // the ticket itself. v0.48.34 — so does a Healthspan Timeline link.
        if ( isset( $invite->source ) && in_array( $invite->source, array( 'paid_stage1', 'timeline_link' ), true ) ) {
            return;
        }
        // v0.47.53 (B4) — fail CLOSED: an invite with no expiry (legacy row;
        // schema is NOT NULL so only zero-dates/garbage) is treated as
        // expired, not as valid forever. ' UTC' suffix because expires_at is
        // stored via gmdate() — parsing it as server-local time rejected
        // still-valid invites an hour early on BST (same class of bug as
        // the v0.26.2 #5 fix elsewhere in widget-config).
        if ( empty( $invite->expires_at )
             || false === strtotime( $invite->expires_at . ' UTC' )
             || strtotime( $invite->expires_at . ' UTC' ) < time() ) {
            // v0.40.15 — surfaced from silent return. Invites expire after
            // 72 hours by default; tell the user clearly and point them at
            // their practitioner.
            hdlv2_render_link_card(
                'This invitation has expired',
                'For your security, invitation links expire after a short time. Please ask your practitioner to send you a fresh invitation.',
                '',
                ''
            );
        }

        $email = sanitize_email( $invite->client_email );
        $name  = sanitize_text_field( $invite->client_name );
        if ( ! $email ) return;

        // Create or get existing user
        $user_id       = email_exists( $email );
        $existing_user = (bool) $user_id;
        // v0.48.15 — a Full Report ticket carries the email the buyer typed at
        // checkout, never verified. v0.48.20 — the same holds for every invite
        // (the practitioner typed the email): any source may sign in a client,
        // never an account that manages clients or the site.
        if ( $user_id && hdlv2_is_staff_account( $user_id ) ) {
            hdlv2_render_staff_sign_in_card();
        }
        if ( ! $user_id ) {
            $username = sanitize_user( strtolower( preg_replace( '/[^a-zA-Z0-9]/', '', $name ) ) . '_' . wp_rand( 1000, 9999 ), true );
            if ( username_exists( $username ) ) {
                $username .= wp_rand( 100, 999 );
            }

            $user_id = wp_insert_user( array(
                'user_login'   => $username,
                'user_email'   => $email,
                'user_pass'    => wp_generate_password( 24, true, true ),
                'first_name'   => $name,
                'display_name' => $name,
                'role'         => 'um_practitioner-invite',
            ) );

            if ( is_wp_error( $user_id ) ) return;

            // UM auto-approve — bypass admin approval
            update_user_meta( $user_id, 'account_status', 'approved' );
            update_user_meta( $user_id, 'um_user_status', 'approved' );
            update_user_meta( $user_id, 'um_member_directory_data', 'a:1:{s:14:"account_status";s:8:"approved";}' );
            update_user_meta( $user_id, 'hdl_source', 'assessment_link' );
            update_user_meta( $user_id, 'hdl_consumer_user', true );
            update_user_meta( $user_id, 'hdl_invited_by_practitioner', $invite->practitioner_id );

            // NUA ("New User Approve") auto-approve — magic-link clients are
            // pre-vetted (the token came from a practitioner invite) so they
            // must not be blocked by NUA's wp_authenticate_user filter on
            // subsequent logins. Without this, the first auto-login worked
            // (it bypasses wp_authenticate via wp_set_auth_cookie) but the
            // user could never log back in after logout — pw_user_status
            // stayed 'pending' and NUA returned "Invalid username or password".
            // Mirrors V1's pattern at class-health-tracker-practitioner.php:2971.
            // Added 2026-04-27 (v0.22.26).
            if ( class_exists( 'pw_new_user_approve' ) || function_exists( 'pw_new_user_approve' ) ) {
                update_user_meta( $user_id, 'pw_user_status', 'approved' );
                update_user_meta( $user_id, 'pw_user_status_time', gmdate( 'Y-m-d H:i:s' ) );
                delete_user_meta( $user_id, 'pending' );
            }
        }

        // Mark invite as opened. v0.48.85 (plan 2k, review F3): only from 'pending', so this opening and a
        // straight-in claim (HDL_Stage1_Ticket::open_browser) cannot both move the ticket.
        if ( $invite->status === 'pending' ) {
            $wpdb->update(
                $wpdb->prefix . 'hdlv2_widget_invites',
                array( 'status' => 'opened', 'opened_at' => current_time( 'mysql' ) ),
                array( 'id' => (int) $invite->id, 'status' => 'pending' )
            );
        }

        // Auto-login BEFORE the main query runs
        wp_set_current_user( $user_id );
        wp_set_auth_cookie( $user_id, false );

        // Link client to practitioner in V1 table for dashboard visibility.
        // v0.48.23 — a challenge link carries an email the buyer typed at
        // checkout: it never moves an existing account under the seller's
        // practitioner (that would show them another practitioner's client).
        $is_challenge = isset( $invite->source ) && 'challenge' === $invite->source;
        if ( class_exists( 'HDLV2_Compatibility' ) && ! ( $is_challenge && $existing_user ) ) {
            HDLV2_Compatibility::create_practitioner_client_link( $invite->practitioner_id, $user_id );
        }

        // Look up existing form_progress so we know whether Stage 1 is done.
        //
        // v0.41.17 — `AND deleted_at IS NULL`. Without it, a soft-deleted
        // client whose old invite/magic-link is still in their inbox could
        // click it, get auto-logged-in, and resume on the archived
        // form_progress row (Stage 2/3, draft report, etc.) — defeating
        // the soft-delete. Now: archived rows are invisible; if there's no
        // active row, we fall through to render the widget page (Stage 1
        // path), which is harmless because the practitioner won't see the
        // result until they create a new invite.
        $progress = $wpdb->get_row( $wpdb->prepare(
            "SELECT id, token, stage1_completed_at FROM {$wpdb->prefix}hdlv2_form_progress
             WHERE client_user_id = %d AND deleted_at IS NULL
             ORDER BY id DESC LIMIT 1",
            $user_id
        ) );

        // v0.48.23 — a 30-day challenge link signs the buyer in for its 90
        // days and opens the challenge on their dashboard once Stage 1 is on
        // file (HDLV2_Challenge::open_link). Before that the widget page
        // renders: Stage 1 first, through the public path (the challenge buys
        // the videos, not the Full Report; see rest_capture_lead). Nothing
        // marks the link completed, so it keeps working as the buyer's way
        // back; a browser already signed in is handled by
        // HDLV2_Challenge::signed_in_link().
        if ( $is_challenge ) {
            $landing = class_exists( 'HDLV2_Challenge' ) ? HDLV2_Challenge::open_link( $user_id, $invite ) : null;
            if ( $landing ) {
                wp_safe_redirect( $landing );
                exit;
            }
            return;
        }

        // Stage 1 already complete → redirect to /assessment/ so the client
        // resumes at Stage 2/3. This is the "returning user" path.
        if ( $progress && ! empty( $progress->stage1_completed_at ) ) {
            $assessment_slug = apply_filters( 'hdlv2_assessment_slug', 'assessment' );
            wp_safe_redirect( home_url( '/' . trim( $assessment_slug, '/' ) . '/?token=' . $progress->token ) );
            exit;
        }

        // v0.19.2 — Stage 1 NOT done → no redirect. The autologin already
        // authenticated the invite user so UM's access gate is satisfied;
        // the widget page will now render naturally. Stage 1 submission
        // hits rest_capture_lead which:
        //   - runs complete_invite()       → widget_invites.status = completed
        //   - inserts widget_leads row     → analytics stays accurate
        //   - fires Make.com PDF webhook   → Stage 1 PDF generated
        //   - notifies the practitioner    → they learn Stage 1 finished
        //
        // Previously we unconditionally redirected to /assessment/, skipping
        // the widget entirely → invite stuck at 'opened' + no side-effects.
        //
        // If form_progress doesn't exist yet, leave that for complete_signup()
        // to create with widget_invite_id properly linked. Don't pre-insert
        // here; it produced orphan rows with widget_invite_id = NULL.
        return;
    }

    // ── ?prac_login=TOKEN → one-shot practitioner magic-link auto-login ──
    //
    // v0.40.7 — Mirrors the ?invite= flow above but for the practitioner
    // side. The Stage 2 "Release Stage 3" email button (Make.com Module 81)
    // lands here with a 64-hex token; we wp_set_auth_cookie the practitioner
    // then redirect to a clean /clients/?release_progress_id=N URL so the
    // dashboard's deep-link JS (hdlv2-client-list-enhance.js:846
    // applyReleaseDeepLink) scrolls and pulse-highlights the right client row.
    //
    // Token shape    : 64-hex (same regex as client tokens; safe URL char set)
    // Storage        : 30-minute transient `hdlv2_prac_login_<token>`
    // Payload        : { practitioner_id, progress_id, created_at }
    // One-shot       : transient deleted on first read; replay-safe
    // Threat model   : email bearer credential. 30-min TTL keeps the leak
    //                  window small. Validates the practitioner role at use
    //                  time so a deleted/demoted practitioner can't auth.
    //
    // No DB writes other than the transient delete; the slug filter still
    // applies so a future override can move the dashboard without forking
    // this handler.
    if ( ! empty( $_GET['prac_login'] ) ) {
        $prac_token = sanitize_text_field( $_GET['prac_login'] );
        if ( ! preg_match( '/^[a-f0-9]{64}$/', $prac_token ) ) return;

        $transient_key = 'hdlv2_prac_login_' . $prac_token;
        $payload       = get_transient( $transient_key );
        if ( ! is_array( $payload ) ) {
            // v0.40.15 — surfaced from silent return. Practitioner one-shot
            // tokens are 30-min transients consumed on first use. Second
            // click (forwarded email, browser back) used to land anonymously
            // with no signal. Now show a clear "use normal sign-in" message.
            hdlv2_render_link_card(
                'Sign-in link already used',
                'This one-time sign-in link has already been used or has expired. Please sign in to your practitioner account normally.',
                'Sign in',
                wp_login_url( home_url( '/' . trim( apply_filters( 'hdlv2_practitioner_dashboard_slug', 'clients' ), '/' ) . '/' ) )
            );
        }

        $prac_id     = (int) ( $payload['practitioner_id'] ?? 0 );
        $progress_id = (int) ( $payload['progress_id'] ?? 0 );
        $dest        = isset( $payload['dest'] ) ? (string) $payload['dest'] : 'release';

        if ( $prac_id <= 0 || ! class_exists( 'HDLV2_Compatibility' ) ) return;
        if ( ! HDLV2_Compatibility::is_practitioner( $prac_id ) ) return;

        // Delete BEFORE setting cookie — failed redirect must not leave a
        // replayable token behind. The cookie write below is synchronous so
        // the user is fully authenticated regardless of the transient state.
        delete_transient( $transient_key );

        wp_set_current_user( $prac_id );
        wp_set_auth_cookie( $prac_id, false );

        // Strip the prac_login param from the URL — leaks the consumed token
        // into browser history otherwise. Destination per the token payload:
        //   dest=pending_leads → Pending Leads inbox (#hdlv2-pending-leads),
        //     used for an unconfirmed public red-flag lead (no record yet);
        //   otherwise → release_progress_id so the dashboard scrolls+pulses the
        //     client's row (Stage 2 release + confirmed/AI red-flag records).
        $slug     = apply_filters( 'hdlv2_practitioner_dashboard_slug', 'clients' );
        $base     = home_url( '/' . trim( $slug, '/' ) . '/' );
        if ( 'pending_leads' === $dest ) {
            $redirect = $base . '#hdlv2-pending-leads';
        } elseif ( $progress_id > 0 ) {
            $redirect = add_query_arg( 'release_progress_id', $progress_id, $base );
        } else {
            $redirect = $base;
        }
        wp_safe_redirect( $redirect );
        exit;
    }

    // ── ?token=TOKEN → auto-login for assessment/checkin pages ──
    if ( ! empty( $_GET['token'] ) ) {
        $token = sanitize_text_field( $_GET['token'] );
        if ( ! preg_match( '/^[a-f0-9]{64}$/', $token ) ) return;

        global $wpdb;
        // v0.40.20 — also fetch token_expires_at so we can show a specific
        // "link expired" card (different copy than "not found").
        //
        // v0.41.17 — `AND deleted_at IS NULL`. Soft-deleted form_progress
        // rows must not resolve, otherwise the client could click an old
        // emailed link and auto-log into an archived assessment.
        $progress = $wpdb->get_row( $wpdb->prepare(
            "SELECT client_user_id, token_expires_at FROM {$wpdb->prefix}hdlv2_form_progress
             WHERE token = %s AND deleted_at IS NULL
             LIMIT 1",
            $token
        ) );

        // v0.48.87 (plan 2k, G4) — no row has this token: a browser key opens its one form here with no
        // sign-in (no wp_set_current_user, no cookie); the form's own calls carry the key.
        if ( ! $progress && class_exists( 'HDL_Stage1_Ticket' ) && HDL_Stage1_Ticket::is_browser_token( $token ) ) {
            if ( HDL_Stage1_Ticket::browser_row( $token ) ) {
                HDL_Stage1_Ticket::open_form_page_for_key();
                return;
            }
            // A key we made whose day is over, or whose owner has signed in (G4 step 7).
            hdlv2_render_link_card( HDL_Stage1_Ticket::ENDED_TITLE, HDL_Stage1_Ticket::ENDED_TEXT, '', '' );
        }

        // v0.47.53 (B4) — fail CLOSED. Pre-fix, NULL expiry meant "valid
        // forever" and nothing ever wrote token_expires_at, so every client
        // token was a permanent reusable login credential. Now: NULL/garbage
        // = expired (the Phase AF v3.25 migration backfills real expiries
        // before this can bite a live client), and the stored-UTC value is
        // parsed with ' UTC' so non-UTC servers don't drift the window.
        if ( $progress && ( empty( $progress->token_expires_at )
             || false === strtotime( $progress->token_expires_at . ' UTC' )
             || strtotime( $progress->token_expires_at . ' UTC' ) < time() ) ) {
            // v0.40.20 — explicit "expired" card. Distinct from the
            // "not found" branch below so the practitioner / support
            // can tell the user the right next step (ask for a fresh
            // link rather than re-checking their inbox). The
            // hdlv2_render_link_card helper sets 410 Gone + nocache
            // + noindex headers and exits the request.
            hdlv2_render_link_card(
                'This assessment link has expired',
                'For your security, assessment links expire after a period of time. Please ask your practitioner to send you a fresh link, or contact them if you need help continuing your assessment.',
                '',
                ''
            );
        }

        // v0.48.20 — client_user_id was matched by email in complete_signup().
        if ( $progress && $progress->client_user_id && hdlv2_is_staff_account( $progress->client_user_id ) ) {
            hdlv2_render_staff_sign_in_card();
        }
        if ( $progress && $progress->client_user_id ) {
            // v0.48.28 — the page renders in this same request, so the REST
            // nonces it prints (dashboard tick, inbox) are made now. WP builds
            // a nonce from the session token in the logged-in cookie, which
            // the browser only sends from the next request on: without this
            // the first call answered rest_cookie_invalid_nonce. Hand this
            // request the cookie WP is about to send. No redirect: the URL
            // keeps ?token=, which the assessment and check-in pages read.
            add_action( 'set_logged_in_cookie', function ( $logged_in_cookie ) {
                $_COOKIE[ LOGGED_IN_COOKIE ] = $logged_in_cookie;
            } );
            wp_set_current_user( $progress->client_user_id );
            wp_set_auth_cookie( $progress->client_user_id, false );
            // v0.47.54 (B4) — deliberately NO expiry refresh here. The window
            // is FIXED from issuance: extending it on use would let any
            // automated re-fetch (email link-scanners, prefetchers — WP
            // auto-login runs on GET) keep a leaked link alive indefinitely.
            // The only refresh is the practitioner's deliberate re-issue in
            // HDLV2_Staged_Form::rest_create_client().
        } else {
            // v0.40.15 — surfaced from silent fall-through. Token regex was
            // valid (64-hex) but no form_progress row matched, meaning the
            // assessment record was deleted or the token is wrong. Previously
            // we let the page render anonymously and the JS would call
            // /form/load with an invalid token, producing a 404 the user
            // never saw clearly. Render a friendly card instead.
            //
            // Note: we already passed the `is_user_logged_in()` guard at the
            // top of this init callback, so we know the user is anonymous here.
            hdlv2_render_link_card(
                'Link not found',
                'We could not find this assessment. The link may have expired or been replaced. Please use the link in your most recent email from your practitioner.',
                '',
                ''
            );
        }
    }

    // ── ?hdlv2_verify=TOKEN → confirm widget signup → create user → continue to Stage 2 ──
    // Promotes a wp_hdlv2_pending_leads row into a real account + form_progress + widget_leads
    // entry, links to practitioner, notifies the practitioner (only verified leads), and
    // redirects to the assessment page already authenticated.
    if ( ! empty( $_GET['hdlv2_verify'] ) ) {
        $vtoken = sanitize_text_field( $_GET['hdlv2_verify'] );
        if ( preg_match( '/^[a-f0-9]{64}$/', $vtoken )
             && class_exists( 'HDLV2_Widget_Config' )
             && method_exists( 'HDLV2_Widget_Config', 'handle_verification_click' ) ) {
            HDLV2_Widget_Config::handle_verification_click( $vtoken );
            // handle_verification_click() either redirects-and-exits or returns
            // (when token is invalid/expired/already-used), in which case we
            // fall through to the normal page render.
        }
    }

    // ── ?hdlv2_reject=TOKEN → "this wasn't me" link in the verification email ──
    // Marks the pending row as rejected (no account, no further emails for this token).
    if ( ! empty( $_GET['hdlv2_reject'] ) ) {
        $rtoken = sanitize_text_field( $_GET['hdlv2_reject'] );
        if ( preg_match( '/^[a-f0-9]{64}$/', $rtoken )
             && class_exists( 'HDLV2_Widget_Config' )
             && method_exists( 'HDLV2_Widget_Config', 'handle_rejection_click' ) ) {
            HDLV2_Widget_Config::handle_rejection_click( $rtoken );
        }
    }

}, 1 );

add_action( 'plugins_loaded', function () {

    // V1 plugin must be active
    if ( ! defined( 'HDL_VERSION' ) ) {
        add_action( 'admin_notices', function () {
            echo '<div class="notice notice-error"><p><strong>HDL Longevity V2</strong> requires the Health Data Lab plugin to be active.</p></div>';
        } );
        return;
    }

    // DB upgrade check — creates new tables without requiring deactivate/reactivate
    if ( get_option( 'hdlv2_db_version' ) !== HDLV2_DB_VERSION ) {
        require_once plugin_dir_path( __FILE__ ) . 'includes/class-hdlv2-activator.php';
        HDLV2_Activator::activate();
    }

    // Load classes and boot
    HDL_Longevity_V2::get_instance();

    // Cache-Control headers for V2 REST API — prevents LSCache and Cloudflare caching
    add_filter( 'rest_post_dispatch', function ( $response, $server, $request ) {
        $route = $request->get_route();
        // v0.48.16 — the public widget config is the same for every visitor
        // and sets its own five-minute Cache-Control.
        if ( '/hdl-v2/v1/widget/public-config' === $route ) {
            return $response;
        }
        if ( strpos( $route, '/hdl-v2/v1/' ) === 0 ) {
            $response->header( 'Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0' );
            $response->header( 'X-LiteSpeed-Cache-Control', 'no-cache' );
            $response->header( 'Pragma', 'no-cache' );
        }
        return $response;
    }, 10, 3 );

    // ──────────────────────────────────────────────────────────────
    //  v0.31.2 — Token auth bypasses WP cookie/nonce check
    // ──────────────────────────────────────────────────────────────
    //
    // Why this exists: V2 client routes (check-in, draft report, flight plan,
    // audio upload from those pages) all authenticate via a 64-hex token
    // that the route handler validates against `wp_hdlv2_form_progress.token`.
    // They do NOT depend on the WP login cookie.
    //
    // BUT — when a client visits one of those pages, our auto-login at
    // `init` priority 1 calls wp_set_auth_cookie(). The browser then has
    // a WP cookie. WordPress's default rest_cookie_check_errors filter
    // (priority 100 on rest_authentication_errors) sees the cookie, marks
    // the request as "authenticated", and demands a valid X-WP-Nonce. If
    // the page was served from LiteSpeed cache (stale nonce), or the user
    // has a session for a DIFFERENT user than the one wp_create_nonce() saw
    // when the page rendered, the nonce mismatches and every V2 REST call
    // returns 403 "Cookie check failed".
    //
    // Concrete reproduction (kim / progress 50, 2026-05-05):
    //   - Client visits /weekly-check-in/?token=…
    //   - LiteSpeed serves a cached HTML with nonce-for-user-A
    //   - Auto-login fires (or didn't, depending on cache state) → cookie-for-B
    //   - JS fetch /checkin/load → cookie B + nonce A → 403
    //   - V1's credit-balance jQuery call also fails (same wp_rest nonce)
    //
    // Fix: when the request is to an hdl-v2/v1 route AND a 64-hex token is
    // present in the query, body, or multipart payload, return `true` from
    // rest_authentication_errors. That short-circuits subsequent auth filters
    // (the cookie check at priority 100 sees a non-empty $result and bails).
    //
    // Plan 105 (2026-12-13): hdlv2_token_shortcut() reads the route WordPress
    // serves, acts only on the V2 routes that take a client token, and
    // without a valid nonce lets the request go on signed out: only the
    // token can authorise it.
    //
    // Security:
    //   - The token itself is opaque (64 hex chars from random_bytes) and
    //     scoped to exactly one client+practitioner via form_progress.
    //   - Each route handler still validates the token against the DB.
    //   - Every other route, V2 or not, gets WordPress's own cookie check.
    //   - Token regex matches exactly /^[a-f0-9]{64}$/ — no globs, no looser
    //     fallback, no Authorization header trickery.
    //   - Rate limiting (per-token / per-IP) still applies via the V2
    //     middleware on rest_pre_dispatch.
    add_filter( 'rest_authentication_errors', 'hdlv2_token_shortcut', 5 ); // priority 5 — runs BEFORE WP's default cookie check (priority 100)

    // v0.31.2 — prevent LiteSpeed / WP supercache / Cloudflare from caching
    // any client-facing page accessed with a `?token=…` magic-link query
    // string. The page embeds a fresh wp_rest nonce (tied to the
    // auto-logged-in user); a cached version served to a different visitor
    // would carry the wrong nonce and 403 every REST call after page load
    // (the original "Cookie check failed" symptom).
    //
    // Cheap — just emits HTTP headers + a LiteSpeed-specific X-header.
    // Only fires on frontend page loads carrying a 64-hex token, so admin
    // and non-token traffic is untouched.
    add_action( 'template_redirect', function () {
        if ( is_admin() ) return;
        $token = isset( $_GET['token'] )  ? $_GET['token']  : ( isset( $_GET['invite'] ) ? $_GET['invite'] : '' );
        if ( ! $token || ! is_string( $token ) ) return;
        if ( ! preg_match( '/^[a-f0-9]{64}$/', $token ) ) return;
        nocache_headers();
        // LiteSpeed-specific opt-out (header replaces an earlier 'public,...'
        // if a default cache plugin tried to mark the page cacheable).
        if ( ! headers_sent() ) {
            header( 'X-LiteSpeed-Cache-Control: no-cache, esi=on' );
            header( 'Cache-Control: no-store, no-cache, must-revalidate, max-age=0' );
        }
    }, 1 );

    // Frontend rate-limit awareness module (loaded globally; tiny, cached)
    add_action( 'wp_enqueue_scripts', function () {
        wp_enqueue_script(
            'hdlv2-rate-limit',
            HDLV2_PLUGIN_URL . 'assets/js/hdlv2-rate-limit.js',
            array(),
            HDLV2_VERSION,
            true
        );
        // 2026-07-14 RL fix — REST nonce for loadStatus(). Without it the
        // status probe ran anonymous: it consumed (and reported) a per-IP
        // bucket instead of the logged-in user's real one.
        wp_localize_script( 'hdlv2-rate-limit', 'hdlv2RateLimitCfg', array(
            'nonce' => wp_create_nonce( 'wp_rest' ),
        ) );
    }, 5 );

    // ── Shared loading primitives (skeletons + progress illusion + optimistic save) ──
    // Registered (not enqueued) at priority 5 so consumers can add
    // 'hdlv2-loading' / 'hdlv2-loading-css' to their dep arrays and WP
    // auto-enqueues them alongside. Tiny — ~140 lines JS + ~120 lines CSS.
    // Loading-system-wide consumers: draft-report, flight-plan, consultation,
    // staged-form, checkin, practitioner-dashboard.
    add_action( 'wp_enqueue_scripts', 'hdlv2_register_loading_helpers', 5 );
    add_action( 'admin_enqueue_scripts', 'hdlv2_register_loading_helpers', 5 );

    // E4 (v0.46.47) — the in-browser Whisper transcriber tier was removed:
    // every audio surface routes to server-side Deepgram via
    // /audio/transcribe-async. The hdlv2-transcriber registration, its
    // ES-module loader filter, and the vendor blobs (transformers.min.js +
    // ort wasm, ~22.5MB) are gone.

}, 20 );

/**
 * The token shortcut (v0.31.2, narrowed in plan 105): on a V2 route that
 * takes a client token, a request carrying a 64-hex `token` passes the REST
 * cookie check. With a valid wp_rest nonce WordPress's own check stands;
 * without one the request goes on signed out, so a stale nonce on a token
 * page still works and a forged request never borrows the signed-in user.
 *
 * @param WP_Error|mixed $result Earlier rest_authentication_errors answer.
 * @return WP_Error|mixed|true
 */
function hdlv2_token_shortcut( $result ) {
    // Don't override an existing error from another auth provider.
    if ( is_wp_error( $result ) ) return $result;
    if ( $result === true )       return $result; // already authenticated upstream

    // The route WordPress will serve (rest_api_loaded() reads this query var,
    // which a ?rest_route= overrides), matched as it matches: '@^…$@i'.
    $route = isset( $GLOBALS['wp']->query_vars['rest_route'] ) && is_string( $GLOBALS['wp']->query_vars['rest_route'] )
        ? untrailingslashit( $GLOBALS['wp']->query_vars['rest_route'] )
        : '';
    // The V2 routes that take a client `token`. Keep in step with their
    // register_rest_route(): a token route left off fails closed (a stale
    // nonce then gets WordPress's 403), never open.
    $token_routes = array(
        '/hdl-v2/v1/form/(load|save|complete-stage|generate-report|stage1-commentary|stage2-insight|stage3-commentary)',
        '/hdl-v2/v1/reports/draft',
        '/hdl-v2/v1/checkin/(load|submit|confirm|history)',
        '/hdl-v2/v1/widget/verify-invite',
        '/hdl-v2/v1/jobs/\d+/status',
        '/hdl-v2/v1/audio/(transcribe-async|extract)',
        '/hdl-v2/v1/timeline/\d+/(client|export)',
        '/hdl-v2/v1/flight-plan/(\d+/current|\d+/history|tick|tick-all)',
    );
    $is_token_route = false;
    foreach ( $token_routes as $pattern ) {
        if ( preg_match( '@^' . $pattern . '$@i', $route ) ) {
            $is_token_route = true;
            break;
        }
    }
    if ( ! $is_token_route ) {
        return $result;
    }

    // Look for a token in query / body / multipart.
    $token = '';
    if ( isset( $_GET['token'] ) && is_string( $_GET['token'] ) ) {
        $token = $_GET['token'];
    } elseif ( isset( $_POST['token'] ) && is_string( $_POST['token'] ) ) {
        $token = $_POST['token'];
    } elseif ( isset( $_REQUEST['token'] ) && is_string( $_REQUEST['token'] ) ) {
        $token = $_REQUEST['token'];
    } else {
        // JSON body — read raw input. wp_get_request_data is not
        // available this early, so parse the body ourselves. Cap at
        // 64KB to avoid pathological reads on large multipart uploads
        // that don't carry a token (those will fall through and fail
        // route-level auth, which is correct).
        $ctype = isset( $_SERVER['CONTENT_TYPE'] ) ? (string) $_SERVER['CONTENT_TYPE'] : '';
        if ( stripos( $ctype, 'application/json' ) !== false ) {
            $raw = file_get_contents( 'php://input', false, null, 0, 65536 );
            if ( $raw ) {
                $decoded = json_decode( $raw, true );
                if ( is_array( $decoded ) && isset( $decoded['token'] ) && is_string( $decoded['token'] ) ) {
                    $token = $decoded['token'];
                }
            }
        }
    }

    if ( ! $token || ! preg_match( '/^[a-f0-9]{64}$/', $token ) ) {
        return $result;
    }

    // A valid nonce proves the call came from our own page: WordPress's check
    // (priority 100) then keeps the signed-in user. Read as it reads it.
    $nonce = isset( $_REQUEST['_wpnonce'] ) ? $_REQUEST['_wpnonce'] : ( isset( $_SERVER['HTTP_X_WP_NONCE'] ) ? $_SERVER['HTTP_X_WP_NONCE'] : null );
    if ( is_string( $nonce ) && wp_verify_nonce( $nonce, 'wp_rest' ) ) {
        return $result;
    }

    // No valid nonce: signed out. Each route handler checks the token against
    // its own table and refuses one it does not know.
    wp_set_current_user( 0 );
    return true;
}

/**
 * Register (do not enqueue) the shared loading-system CSS + JS so consumers
 * (draft-report, flight-plan, consultation, staged-form, checkin, practitioner-
 * dashboard) can depend on 'hdlv2-loading' / 'hdlv2-loading-css' and WP
 * auto-enqueues them. Keeps the loading helpers out of pages that don't
 * need them.
 *
 * @since 0.37.0
 */
function hdlv2_register_loading_helpers() {
    if ( ! wp_style_is( 'hdlv2-loading-css', 'registered' ) ) {
        wp_register_style(
            'hdlv2-loading-css',
            HDLV2_PLUGIN_URL . 'assets/css/hdlv2-loading.css',
            array(),
            HDLV2_VERSION
        );
    }
    if ( ! wp_script_is( 'hdlv2-loading', 'registered' ) ) {
        wp_register_script(
            'hdlv2-loading',
            HDLV2_PLUGIN_URL . 'assets/js/hdlv2-loading.js',
            array(),
            HDLV2_VERSION,
            true
        );
    }
}

/**
 * v0.48.20 — an account emailed links must never sign in (staff: manages
 * clients or the site). Falls back to the capability alone if the V1↔V2 glue
 * is not loaded.
 */
function hdlv2_is_staff_account( $user_id ) {
    return class_exists( 'HDLV2_Compatibility' )
        ? HDLV2_Compatibility::is_staff( $user_id )
        : user_can( $user_id, 'edit_posts' );
}

/**
 * v0.48.71 — a Full Report link opened in a browser that is already signed in
 * (Matthew 2026-11-16: "this is not going to be linked to the right one"). The
 * ?invite= login returns at once for a signed-in browser, so without this the
 * buyer stayed in whatever account the browser held.
 *
 * - The ticket's own account is signed in: true, the login runs and opens the form.
 * - Any other account, client or practitioner: a card whose one button is
 *   WordPress's own sign-out (it carries the log-out nonce) back to this link on
 *   our host. Opening a link never ends a session (login CSRF: a link someone
 *   else sends must not move this browser into their account). Exits.
 * - No Full Report ticket in date for this token, a REST call or a bad token:
 *   false, the signed-in browser is left alone.
 *
 * @return bool true when the ?invite= login should run for this request.
 */
function hdlv2_own_full_report_link_or_card() {
    if ( empty( $_GET['invite'] )
         || ( isset( $_SERVER['REQUEST_URI'] ) && false !== strpos( $_SERVER['REQUEST_URI'], '/wp-json/' ) ) ) {
        return false;
    }
    $token = sanitize_text_field( wp_unslash( $_GET['invite'] ) );
    if ( ! preg_match( '/^[a-f0-9]{64}$/', $token ) ) {
        return false;
    }
    global $wpdb;
    $email = $wpdb->get_var( $wpdb->prepare(
        "SELECT client_email FROM {$wpdb->prefix}hdlv2_widget_invites
         WHERE token = %s AND source = 'full_report' AND status IN ('pending','opened','completed') AND expires_at > UTC_TIMESTAMP() LIMIT 1",
        $token
    ) );
    if ( null === $email ) {
        return false;
    }
    if ( 0 === strcasecmp( (string) wp_get_current_user()->user_email, (string) $email ) ) {
        return true;
    }
    // Rebuilt from the path and the checked token only, on our own host.
    $path = (string) wp_parse_url( isset( $_SERVER['REQUEST_URI'] ) ? wp_unslash( $_SERVER['REQUEST_URI'] ) : '', PHP_URL_PATH );
    $link = home_url( '/' . ltrim( $path, '/' ) ) . '?invite=' . $token;
    // DRAFT COPY for the owner (plan 2026-11-17 gate fixes, G2): the three strings below.
    hdlv2_render_link_card(
        'You are signed in to another account',
        'This link belongs to a different account. Sign out to open it.',
        'Sign out and open the link',
        wp_logout_url( $link )
    );
}

/** v0.48.20 — the card shown instead of signing a staff account in. Exits. */
function hdlv2_render_staff_sign_in_card() {
    hdlv2_render_link_card(
        'Please sign in',
        'This link cannot open an account that manages clients. Please sign in with your password instead.',
        'Sign in',
        wp_login_url()
    );
}

/**
 * Render a self-contained "link expired / invalid" card and exit (v0.40.15).
 *
 * Called from the init-priority-1 magic-link handler when a token has expired
 * or been consumed, replacing the previous bare `return` which left the user
 * looking at a blank or anonymous page with no context. Output is intentionally
 * theme-independent (init runs before theme hooks) — inline-styled card on a
 * neutral background, no nav/footer.
 *
 * Always exits. Always 410 Gone + nocache headers + noindex.
 *
 * @param string $title      Card headline (escaped)
 * @param string $body       Card body text (escaped)
 * @param string $cta_label  Optional CTA button label (escaped)
 * @param string $cta_url    Optional CTA button URL (escaped)
 * @return void              Exits
 */
function hdlv2_render_link_card( $title, $body, $cta_label = '', $cta_url = '' ) {
    if ( ! headers_sent() ) {
        nocache_headers();
        status_header( 410 );
    }
    $cta_html = '';
    if ( $cta_label && $cta_url ) {
        $cta_html = '<a href="' . esc_url( $cta_url ) . '" style="display:inline-block;background:#3d8da0;color:#fff;padding:11px 24px;border-radius:48px;font-size:14px;font-weight:600;text-decoration:none;font-family:Poppins,Inter,sans-serif;">' . esc_html( $cta_label ) . ' &rarr;</a>';
    }
    $html  = '<!DOCTYPE html><html lang="en"><head>';
    $html .= '<meta charset="utf-8">';
    $html .= '<meta name="viewport" content="width=device-width, initial-scale=1">';
    $html .= '<meta name="robots" content="noindex">';
    $html .= '<title>' . esc_html( $title ) . '</title>';
    $html .= '</head><body style="margin:0;background:#fafbfc;font-family:Inter,-apple-system,BlinkMacSystemFont,sans-serif;min-height:100vh;">';
    $html .= '<div style="max-width:560px;margin:80px auto;padding:40px 32px;background:#fff;border:1px solid #e4e6ea;border-radius:14px;box-shadow:0 4px 24px rgba(0,0,0,0.04);text-align:center;">';
    $html .= '<h2 style="font-family:Poppins,Inter,sans-serif;font-size:22px;font-weight:600;color:#111;margin:0 0 10px;">' . esc_html( $title ) . '</h2>';
    $html .= '<p style="font-size:14px;color:#666;margin:0 0 24px;line-height:1.5;">' . esc_html( $body ) . '</p>';
    $html .= $cta_html;
    $html .= '</div></body></html>';
    echo $html; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped — variables escaped above
    exit;
}

// Activator / Deactivator — registered outside plugins_loaded so activation hook fires
// even if V1 isn't loaded yet (tables are safe to create regardless).
require_once plugin_dir_path( __FILE__ ) . 'includes/class-hdlv2-activator.php';
require_once plugin_dir_path( __FILE__ ) . 'includes/class-hdlv2-deactivator.php';

register_activation_hook( __FILE__, array( 'HDLV2_Activator', 'activate' ) );
register_deactivation_hook( __FILE__, array( 'HDLV2_Deactivator', 'deactivate' ) );

// Custom cron schedule for the background job worker. Registered at file
// scope (not inside plugins_loaded) so it's available on activation AND on
// every subsequent request — wp_schedule_event validates the recurrence
// name against active cron_schedules at registration time.
add_filter( 'cron_schedules', function ( $schedules ) {
    if ( ! isset( $schedules['hdlv2_five_minutes'] ) ) {
        $schedules['hdlv2_five_minutes'] = array(
            'interval' => 300,
            'display'  => 'HDLV2 — every 5 minutes (audio cleanup, etc.)',
        );
    }
    // v0.30.0 — faster recurrence for the job-queue worker so a queued
    // transcription job doesn't sit pending for up to 5 minutes when the
    // loopback kick (trigger_worker_async) silently fails on slow VPS SSL
    // handshakes. Worst-case latency from enqueue to run drops 5 min → 1 min.
    if ( ! isset( $schedules['hdlv2_one_minute'] ) ) {
        $schedules['hdlv2_one_minute'] = array(
            'interval' => 60,
            'display'  => 'HDLV2 — every 1 minute (job queue worker)',
        );
    }
    return $schedules;
} );

/**
 * Main V2 plugin class — Singleton
 */
final class HDL_Longevity_V2 {

    private static $instance = null;

    public static function get_instance() {
        if ( null === self::$instance ) {
            self::$instance = new self();
        }
        return self::$instance;
    }

    private function __construct() {
        $this->load_dependencies();
        $this->maybe_upgrade_db();
        $this->init();
    }

    /**
     * Idempotent runtime upgrade check.
     *
     * Activator::activate() only runs on plugin activation. On a file-only
     * deploy (scp the new PHP onto LIVE/STBY without clicking Deactivate/
     * Reactivate), any new tables or migrations wouldn't land — which is
     * exactly how we deploy (per the ops runbook).
     *
     * This hook compares the stored hdlv2_db_version option to the
     * compiled HDLV2_DB_VERSION constant on every boot. If they differ,
     * it runs create_tables() + run_migrations() to close the gap, then
     * writes the new version. Cheap when in sync (one option read);
     * only expensive after a real upgrade.
     */
    private function maybe_upgrade_db() {
        $installed = get_option( 'hdlv2_db_version', '0' );
        if ( version_compare( $installed, HDLV2_DB_VERSION, '<' ) ) {
            HDLV2_Activator::upgrade();
        }
        // v0.30.0 — independent of DB-version upgrade. Reconciles the
        // job-queue worker recurrence so existing installs (currently on
        // hdlv2_five_minutes) migrate to hdlv2_one_minute on next boot
        // without requiring a DB schema bump. Cheap (1 option read +
        // 1 cron lookup); idempotent.
        HDLV2_Activator::ensure_worker_schedule_current();
        // v0.40.17 — register the stuck-release nudge cron on every boot
        // so existing installs pick it up without a DB-version bump.
        HDLV2_Activator::ensure_stuck_release_reminder_scheduled();
        // v0.40.19 — register Stage 2 extraction retry cron on every boot.
        HDLV2_Activator::ensure_stage2_extraction_retry_scheduled();
        // v0.41.0 — register the weekly flight-plan cron on every boot. The
        // LIVE plugin pre-dates this cron's existence; without this it would
        // never auto-generate Saturday plans for existing clients.
        HDLV2_Activator::ensure_weekly_flight_plan_scheduled();
        // v0.41.8 (Bug-3) — register attention-digest cron on every boot.
        HDLV2_Activator::ensure_attention_email_cron_scheduled();
    }

    private function load_dependencies() {
        // Server-identity discriminator + production-side-effect gate. Loads
        // FIRST: every recurring cron handler asks HDLV2_Env::gate() before
        // its outbound leg (email / Make.com / Anthropic), so staging boxes
        // never auto-fire production side-effects (2026-07-14 incident).
        require_once HDLV2_PLUGIN_DIR . 'includes/class-hdlv2-env.php';

        // v0.48.96 — the report names in one place (hdlv2_ff_report_names; absent = off).
        require_once HDLV2_PLUGIN_DIR . 'includes/class-hdlv2-report-names.php';

        // v0.48.98 — the health analysis (hdlv2_ff_health_analysis; absent = off): Matthew's two prompts,
        // the practitioner's analysis on the consultation screen, the approved client note in the report.
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-2c/class-hdlv2-health-analysis.php';

        // v0.49.03 — questions to ask now (hdlv2_ff_live_questions; absent = off): plan 14 part B, no speech code.
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-2c/class-hdlv2-live-questions.php';

        // v0.49.04 — "Listen" (hdlv2_ff_live_listen with hdlv2_ff_live_questions; absent = off): plan 15, pieces of
        // speech to Deepgram, questions asked by themselves.
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-2c/class-hdlv2-live-listen.php';

        // Compatibility bridge (read-only V1 access)
        require_once HDLV2_PLUGIN_DIR . 'includes/class-hdlv2-compatibility.php';

        // Flags notifier — single notification path for the safety screen + AI scan
        // (Make.com if HDLV2_MAKE_REDFLAG is set, else wp_mail fallback).
        require_once HDLV2_PLUGIN_DIR . 'includes/class-hdlv2-flags-store.php';

        // Practitioner-level reads (canonical logo URL resolver — used by
        // every consumer that surfaces the practitioner's logo)
        require_once HDLV2_PLUGIN_DIR . 'includes/class-hdlv2-practitioner.php';

        // Iridology add-on (IrisMapper) — backend-to-backend HTTP client + 3
        // REST routes (/iris/checkout|status|login). Dark behind the
        // hdlv2_ff_iris_addon feature flag (Rule-0). v1 = purchase + launch.
        require_once HDLV2_PLUGIN_DIR . 'includes/class-hdlv2-iris-addon.php';

        // Iridology Phase 2 (embedded consult) — pure contract helpers + the
        // WP-coupled consult flow (upload/analyse/poll/callback/edit). Layered
        // behind a SECOND flag hdlv2_ff_iris_consult (default OFF) ON TOP of
        // hdlv2_ff_iris_addon, so Phase 1 stays byte-identical when off (Rule-0).
        require_once HDLV2_PLUGIN_DIR . 'includes/class-hdlv2-iris-support.php';
        require_once HDLV2_PLUGIN_DIR . 'includes/class-hdlv2-iris-consult.php';

        // Security: rate limiter + idempotency (loaded BEFORE feature classes
        // so the middleware can wrap every REST route registered downstream).
        require_once HDLV2_PLUGIN_DIR . 'includes/security/class-hdlv2-rate-limiter.php';
        require_once HDLV2_PLUGIN_DIR . 'includes/security/class-hdlv2-rate-limit-policy.php';
        require_once HDLV2_PLUGIN_DIR . 'includes/security/class-hdlv2-rate-limit-middleware.php';
        require_once HDLV2_PLUGIN_DIR . 'includes/security/class-hdlv2-rate-limit-status.php';
        require_once HDLV2_PLUGIN_DIR . 'includes/security/class-hdlv2-idempotency.php';
        // v0.49.00 (plan 14 A) — one door check for the paid sections (hdlv2_ff_access_gate; absent = off).
        require_once HDLV2_PLUGIN_DIR . 'includes/security/class-hdlv2-access.php';
        require_once HDLV2_PLUGIN_DIR . 'includes/security/class-hdlv2-webhook-monitor.php';
        // B.5 — class-hdlv2-webhook-retry.php removed (dead code; see init() note).
        // v0.41.26 (W4) — Altituding Stripe → HDL automation tier endpoint.
        // V1-style class name (HDL_*) because it registers under V1's
        // hdl/v1 REST namespace; file lives here because the downstream
        // pipeline (token, widget invite pre-fill, magic link) is V2-owned.
        // Dark behind hdlv2_automation_tier_enabled feature flag.
        require_once HDLV2_PLUGIN_DIR . 'includes/security/class-hdl-paid-report-provisioner.php';
        // v0.47.85 — keyed route that mints paid Stage 1 widget tickets.
        // Dark (503) until HDL_STAGE1_TICKET_KEY is defined in wp-config.
        require_once HDLV2_PLUGIN_DIR . 'includes/security/class-hdl-stage1-ticket.php';
        // v0.48.15 — the Full Report offer in one setting (Stage 1 PDF page 2,
        // the widget's locked panel, the partnership line).
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-1/class-hdlv2-offer.php';

        // Sprint 1: Lead Magnet Widget
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-1/class-hdlv2-widget-config.php';
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-1/class-hdlv2-widget-renderer.php';
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-1/class-hdlv2-safety-screen.php';
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-1/class-hdlv2-safety-content.php'; // v0.48.66 — the notice's words and numbers
        // v0.48.16 — Stage 1 under load: PDF drain + busy gate + alert, Brevo holding list replay.
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-1/class-hdlv2-stage1-drain.php';
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-1/class-hdlv2-stage1-waiting.php';

        // Sprint 2: Staged Form + Rate Calculator + AI + Email
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-2/class-hdlv2-rate-calculator.php';
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-2/class-hdlv2-ai-service.php';
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-2/class-hdlv2-stage1-commentary.php';
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-2/class-hdlv2-stage2-insight.php';
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-2/class-hdlv2-email-templates.php';
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-2/class-hdlv2-staged-form.php';
        // v0.46.x — async client draft-report generation (queue-backed).
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-2/class-hdlv2-draft-report-jobs.php';

        // Sprint 2C: Consultation Interface + Final Report
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-2c/class-hdlv2-consultation.php';
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-2c/class-hdlv2-final-report.php';
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-2c/class-hdlv2-report-pdf.php'; // D-2: report-PDF callback + authenticated serve
        // v0.46.0 — async Final Report job handlers (queue-backed generation).
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-2c/class-hdlv2-report-jobs.php';

        // W8 (v0.41.30) — Automation-tier self-reported consultation shortcode
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-2c/class-hdlv2-auto-consultation.php';

        // Phase 5 (v0.18.0) — Client DRAFT Report interactive view
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-2c/class-hdlv2-client-draft-view.php';

        // v0.21.3 — /my-report/ resolver: redirects logged-in clients to
        // their /longevity-draft-report/?t=<token>. Powers the "My Report"
        // menu item for Consumer / Invited Client roles.
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-2c/class-hdlv2-my-report.php';

        // v0.48.29 — Healthspan Timeline page (flag hdlv2_ff_healthspan_timeline, off by default)
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-2c/class-hdlv2-healthspan-timeline.php';
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-2c/class-hdlv2-timeline-upgrade.php'; // v0.48.82 (plan 3)
        // v0.48.34 — linked people on the timeline (flag hdlv2_ff_timeline_links, off by default)
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-2c/class-hdlv2-timeline-links.php';

        // v0.20.17 — V1 trajectory chart ported to PHP/SVG for PDF embedding
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-2c/class-hdlv2-trajectory-svg.php';
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-2c/class-hdlv2-flight-notes.php';
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-2c/class-hdlv2-flight-notes-service.php';
        // v0.46.58 — direct WP→PDFMonkey renderers (no Make): weekly Flight
        // Plan PDF + Final Report re-render on milestone edits.
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-5/class-hdlv2-flight-plan-pdf-service.php';
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-2c/class-hdlv2-final-report-pdf-service.php';
        // v0.46.x — async Flight Notes render job handler (queue-backed, like reports).
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-2c/class-hdlv2-flight-notes-jobs.php';

        // v0.17.0 — Background job queue (foundation for async work).
        // Loaded before sprint-3 so the audio service's transcribe-async
        // endpoint can reference HDLV2_Job_Queue at route registration.
        require_once HDLV2_PLUGIN_DIR . 'includes/class-hdlv2-job-queue.php';

        // Sprint 3: Shared Audio Component
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-3/class-hdlv2-audio-service.php';
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-3/class-hdlv2-deepgram-service.php';
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-3/class-hdlv2-transcription-jobs.php';
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-2/class-hdlv2-redflag-jobs.php';

        // Sprint 4: Check-in + Timeline + Client Status + Practitioner Dashboard
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-4/class-hdlv2-checkin.php';
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-4/class-hdlv2-timeline.php';
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-4/class-hdlv2-client-status.php';
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-4/class-hdlv2-practitioner-dashboard.php';
        // v0.32.7 — client-side dashboard (/my-dashboard/) + login_redirect + role guards
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-4/class-hdlv2-client-dashboard.php';
        // v0.48.23 — the 30-day challenge section + POST /challenge/tick.
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-4/class-hdlv2-challenge.php';
        // v0.48.36 — the five product tiles on both dashboards + GET /dashboard/client/{id}/products.
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-4/class-hdlv2-products.php';
        // v0.47.67 (Slice C) — token-mode message thread view (?msg=m1...),
        // rendered pre-UM at init priority 2; flag-gated HDLV2_MSG_LINK_ENABLED.
        // Required BEFORE nothing in particular (static calls resolve at render
        // time) but kept beside the dashboard it partners with.
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-4/class-hdlv2-message-thread-view.php';
        // v0.41.8 (Bug-3) — daily digest cron for needs_attention clients
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-4/class-hdlv2-attention-cron.php';
        // v0.41.16 — Tools → V2 Restore admin page for soft-deleted form_progress rows
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-4/class-hdlv2-admin-restore.php';
        // v0.48.63 — one person's data erased through WordPress's own Tools → Erase Personal Data
        // (flag hdlv2_ff_data_erasure, off by default).
        require_once HDLV2_PLUGIN_DIR . 'includes/privacy/class-hdlv2-privacy-eraser.php';
        require_once HDLV2_PLUGIN_DIR . 'includes/privacy/class-hdlv2-privacy-requests.php';

        // W13 (v0.41.34) — Automation Tier admin page (top-level menu)
        require_once HDLV2_PLUGIN_DIR . 'includes/class-hdlv2-admin-automation-tier.php';

        // Sprint 5: Flight Plan
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-5/class-hdlv2-flight-plan.php';
        // v0.49.01 (plan 14 C) — the six-week Flight Plan (hdlv2_ff_flight_cycle; absent = off).
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-5/class-hdlv2-flight-cycle.php';
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-5/class-hdlv2-flight-plan-renderer.php';
        // v0.46.x — async manual Flight Plan generation (queue-backed, like reports).
        require_once HDLV2_PLUGIN_DIR . 'includes/sprint-5/class-hdlv2-flight-plan-jobs.php';

        // Context Builder + Monthly Summaries
        require_once HDLV2_PLUGIN_DIR . 'includes/class-hdlv2-context-builder.php';
    }

    private function init() {
        // Security middleware — must run first so it wraps every V2 REST route
        HDLV2_Rate_Limit_Middleware::init();
        ( new HDLV2_Rate_Limit_Status() )->register_hooks();
        HDLV2_Webhook_Monitor::register_hooks();

        // B.5 (§5b / §9.3) — the webhook-retry subsystem was DEAD CODE and is
        // removed: HDLV2_Webhook_Retry::maybe_retry() had zero callers and the
        // three refire_* handlers it registered were never defined, so nothing
        // was ever re-sent. Failed Make fires are surfaced by Webhook_Monitor's
        // 24h failure ledger + wp-admin notice and its stuck-PDF watchdog.
        // Re-firing was also unsafe: Make has no idempotency on these report/PDF
        // webhooks (a retry double-sends the client email + re-charges PDFMonkey)
        // and returns HTTP 200 even when its scenario silently errors, so a
        // transport-level retry would miss the dominant failure while risking a
        // double-send. A real auto-recovery needs Make-side dedupe (Q5).

        // v0.41.26 (W4) — Paid-flow REST endpoint (Altituding Stripe →
        // automation tier). Dark behind hdlv2_automation_tier_enabled
        // flag; with flag false every request returns 503.
        HDL_Paid_Report_Provisioner::get_instance()->register_hooks();
        HDL_Stage1_Ticket::register_hooks();

        // Sprint 1: Widget config dashboard + REST API + shortcode
        $widget_config = new HDLV2_Widget_Config();
        $widget_config->register_hooks();

        // Sprint 2: Staged assessment form
        $staged_form = new HDLV2_Staged_Form();
        $staged_form->register_hooks();

        // Sprint 2C: Practitioner consultation interface
        $consultation = new HDLV2_Consultation();
        $consultation->register_hooks();

        // W8 (v0.41.30) — Automation-tier self-reported consultation
        $auto_consultation = new HDLV2_Auto_Consultation();
        $auto_consultation->register_hooks();

        // v0.21.3 — /my-report/ resolver shortcode + template_redirect
        $my_report = new HDLV2_My_Report();
        $my_report->register_hooks();

        // v0.17.0 — Job queue (worker cron + /jobs/{id}/status REST)
        HDLV2_Job_Queue::get_instance()->register_hooks();
        // v0.48.16 — Stage 1 drain + alert (WP-Cron hooks).
        HDLV2_Stage1_Drain::register_hooks();
        HDLV2_Stage1_Waiting::register_hooks();
        // Handlers must register AFTER the queue class is loaded so
        // HDLV2_Job_Queue::register_handler() is available.
        HDLV2_Transcription_Jobs::register();
        HDLV2_Redflag_Jobs::register();
        // v0.46.0 — Final Report generation now runs on the job queue.
        HDLV2_Report_Jobs::register();
        // v0.46.x — Flight Notes PDF render now runs on the job queue too.
        HDLV2_Flight_Notes_Jobs::register();
        // v0.46.x — manual Flight Plan regeneration now runs on the job queue.
        HDLV2_Flight_Plan_Jobs::register();
        // v0.46.66 — auto / check-in / finalise generation now runs on the queue
        // too (robust under DISABLE_WP_CRON on STBY + LIVE; retry + alert).
        HDLV2_Flight_Plan_Auto_Jobs::register();
        HDLV2_Flight_Plan_PDF_Service::register();   // v0.46.58 — render_flight_plan_pdf
        HDLV2_Final_Report_PDF_Service::register();  // v0.46.58 — render_final_report_pdf
        // v0.46.x — client draft-report generation now runs on the job queue.
        HDLV2_Draft_Report_Jobs::register();

        // Sprint 3: Audio service
        HDLV2_Audio_Service::get_instance()->register_hooks();

        // Sprint 4: Check-in, Timeline, Client Status, Practitioner Dashboard
        HDLV2_Checkin::get_instance()->register_hooks();
        HDLV2_Timeline::get_instance()->register_hooks();
        HDLV2_Client_Status::get_instance()->register_hooks();
        HDLV2_Practitioner_Dashboard::get_instance()->register_hooks();
        HDLV2_Client_Dashboard::get_instance()->register_hooks();
        HDLV2_Challenge::register_hooks();
        // Slice C — pre-UM ?msg= interceptor (inert while HDLV2_MSG_LINK_ENABLED is off/undefined).
        HDLV2_Message_Thread_View::get_instance()->register_hooks();
        // Iridology add-on (IrisMapper) — REST routes for checkout/status/login.
        // Dark behind hdlv2_ff_iris_addon (require_practitioner() returns false
        // when the flag is off, so the routes 401 — Rule-0).
        HDLV2_Iris_Addon::get_instance()->register_hooks();
        // Iridology Phase 2 (CAPTURE-ONLY consult) — REST routes (analysis-status,
        // areas-edit, analyse/callback, clients) + the ?hdlv2_iris_img serve route.
        // HDL never triggers an analysis. Dark behind hdlv2_ff_iris_consult
        // (register_routes() returns early when off, so every /iris/* route 404s
        // — Rule-0, no REST-index trace, no serve route).
        HDLV2_Iris_Consult::get_instance()->register_hooks();
        // v0.41.8 (Bug-3) — daily attention digest cron handler.
        HDLV2_Attention_Cron::get_instance()->register_hooks();
        // v0.41.16 — admin restore page (Tools → V2 Restore).
        HDLV2_Admin_Restore::get_instance()->register_hooks();

        // W13 (v0.41.34) — Automation Tier admin page (top-level menu).
        HDLV2_Admin_Automation_Tier::get_instance()->register_hooks();

        // Sprint 5: Flight Plan
        HDLV2_Flight_Plan::get_instance()->register_hooks();
        HDLV2_Flight_Notes_Service::get_instance()->register_hooks();

        // Context Builder (monthly summary cron)
        HDLV2_Context_Builder::get_instance()->register_hooks();
    }
}
