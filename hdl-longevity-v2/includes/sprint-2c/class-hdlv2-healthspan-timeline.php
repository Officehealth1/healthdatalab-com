<?php
/**
 * HDL V2 — Healthspan Timeline page (v0.48.29).
 *
 * [hdlv2_healthspan_timeline] on /healthspan-timeline/, two modes (DA1, DA2):
 *   ?t=<64-hex> of a client with a report row (draft or final) → 'full', their report numbers;
 *   any other live client token, or none → 'preview': their own lane (or, with no token, the
 *   numbers the page reads from the URL fragment), loved ones blurred behind the Full Report offer.
 * The data is printed into the page as window.HDLV2_HT; there is no REST route.
 *
 * Flag hdlv2_ff_healthspan_timeline, absent = off: the shortcode prints nothing and no
 * surface links here. Options, each one line to change:
 *   hdlv2_ht_title          the page title (DA7), default "Healthspan Timeline"
 *   hdlv2_ht_card           JSON {title, text, button, url}: one card under "Years you depend on
 *                           others" (DA8), url https only; empty = no card
 *   hdlv2_ht_show_science   1 = the future-science slider and its panel (DA5)
 *   hdlv2_ht_gate           'full_report' (default); 'addon' is reserved for a later checkout
 *                           and behaves as full_report
 *   hdlv2_ht_model          '2' = years by age and sex from the ONS tables (v0.48.61); '3' = model 2's
 *                           tables with plan 37's number rules (waiting, later stages, science), on the
 *                           test site until Matthew agrees; anything else = the 0.48.60 model
 *   hdlv2_ff_ht_invest      1 = the invest section (plan 37, new design only); absent = off
 *   hdlv2_ht_films          JSON {section: {id, image, w, h}}: a short film per section of the new design
 *                           (plan 40); sections intro, probable, potential, loved, invest, panel; id = an
 *                           11-character YouTube id, else that section has no film; image optional, a
 *                           plugin file (assets/…) or an https address off the video host, else a plain
 *                           play card. The video host is asked for nothing until a visitor presses play
 *   hdlv2_ff_ht_bars_v2     1 = the bar-maths proposal, rules R1-R3 in the model file (plan 40, new design
 *                           only); absent = today's maths. Test site until Matthew signs the numbers
 *   hdlv2_ff_ht_traj_two_lines 1 = "Your trajectory" keeps both dashed lines, each one arc that follows the
 *                           sliders (plan 43, new design only); absent = plan 42's chart. Test site until
 *                           Matthew signs the shape
 *   hdlv2_ff_ht_caps        '1' (exactly) = the guard proposal, G1 and G2 in the model file: no path runs past age
 *                           100 (110 with future science at "wild"), science adds green years only (plan 47, new
 *                           design and model 3 only); anything else = today's numbers. Test site until Matthew
 *                           says yes in writing
 *   hdlv2_ff_ht_paths_v2    1 = yellow and orange follow the pace, the years-needing-help bar shrinks, the better-pace line
 *                           has the report chart's small rise (plan 54, new design, model 3 and bars_v2 only); absent =
 *                           today's. Test site until Matthew says yes in writing
 *   hdlv2_ff_ht_science_v2  1 = future science as Matthew's Claude page works it out, with its words (plan 54, new design,
 *                           model 3 and the science slider only); absent = today's. Test site until Matthew says yes in
 *                           writing
 *
 * v0.48.60 — the user flow: a buyer in the window between paying and the report (a Full Report
 * ticket for their email, or Stage 3 submitted) keeps the lock (DA2) but reads a waiting line
 * instead of the offer; the title, subtitle and a skeleton are in the HTML before the script runs;
 * a token page names the client's practitioner (widget settings); the footer is the partner line.
 *
 * @package HDL_Longevity_V2
 * @since   0.48.29
 */

if ( ! defined( 'ABSPATH' ) ) {
    exit;
}

class HDLV2_Healthspan_Timeline {

    const FLAG = 'hdlv2_ff_healthspan_timeline';
    const SLUG = 'healthspan-timeline';
    /** Plan 36: the page in Matthew's design (absent = today's page). Its two files carry their own ?ver=. */
    const FLAG_DESIGN_V2 = 'hdlv2_ff_ht_design_v2';
    const CSS_V2 = 'assets/css/hdlv2-healthspan-timeline-v2.css';
    const JS_V2  = 'assets/js/hdlv2-healthspan-timeline-v2-view.js';
    const JS_MODEL = 'assets/js/hdlv2-healthspan-timeline.js'; // plan 37: carries its own version in both designs
    /** Plan 37: the invest section, new design only. Off, its data, markup and styles are not in the page. */
    const FLAG_INVEST = 'hdlv2_ff_ht_invest';
    const JS_INVEST   = 'assets/js/hdlv2-healthspan-timeline-invest.js';
    const CSS_INVEST  = 'assets/css/hdlv2-healthspan-timeline-invest.css';
    /**
     * Plan 39: the closing section with the Comprehensive Longevity Report card, and the method notes under
     * "How this is calculated" (new design only; absent = off). The card also needs its page's https address and
     * its price in an amount's shape ("$297"); the struck "was" price is optional, in the same shape. The notes have
     * their own switch, so either can be turned on without the other.
     * Plan 40: the words after the price come from hdlv2_ht_close_offer_note ("founding price"), one line of plain
     * text up to 40 characters, so a founding price ends without a code change; absent, empty or longer, the card
     * reads today's "your investment".
     */
    const FLAG_CLOSE  = 'hdlv2_ff_ht_close_offer';
    const FLAG_NOTES  = 'hdlv2_ff_ht_method_notes';
    /** Plan 40 A9: the bar-maths proposal (rules R1-R3 in the model file), new design only. */
    const FLAG_BARS_V2 = 'hdlv2_ff_ht_bars_v2';
    /** Plan 43: the trajectory's two lines stay and follow, one arc each (the traj file's arc()), new design only. */
    const FLAG_TRAJ_TWO_LINES = 'hdlv2_ff_ht_traj_two_lines';
    /** Plan 47: the guard on the numbers (G1, G2 in the model file), new design and model 3 only, at '1' only. */
    const FLAG_CAPS = 'hdlv2_ff_ht_caps';
    /** Plan 54: the line, the bars and the dependent-years bar (paths_v2); future science as Matthew's page (science_v2). */
    const FLAG_PATHS_V2   = 'hdlv2_ff_ht_paths_v2';
    const FLAG_SCIENCE_V2 = 'hdlv2_ff_ht_science_v2';
    const CLOSE_PRICE = '/^\$\d{1,5}(\.\d{2})?$/'; // Altituding's own label shape (stage1-ticket.js LABEL)
    const CLOSE_NOTE  = '/^.{1,40}$/u'; // characters, not bytes; text that is not UTF-8 never matches
    /** The top picture the stylesheet draws: a wide file and a 3:2 cut for phones (-phone.jpg). */
    const HERO_V2 = 'assets/images/healthspan-fork-2026-12';

    /** The 12 lifestyle keys of HDLV2_Final_Report::derive_lifestyle_band_label(). */
    const LIFESTYLE_KEYS = array(
        'physicalActivity', 'sleepDuration', 'sleepQuality', 'stressLevels',
        'socialConnections', 'dietQuality', 'alcoholConsumption', 'smokingStatus',
        'cognitiveActivity', 'sunlightExposure', 'supplementIntake', 'dailyHydration',
    );

    /** The report page's own words for a dead link (client-draft-view). */
    const EXPIRED = 'This link has expired. Please ask your practitioner for a fresh link.';

    /** v0.48.60 — printed with the title before the script runs; the same words as shellHtml() in the page script. */
    const SUBTITLE = "In relation to the people you love. Take stock of where you are, see where today's path leads, then change the path and watch what moves.";

    /** v0.48.60 — the lock line of a buyer whose report is not written yet, by where they are (planner's gate, 2026-11-09). */
    const WAIT_LINES = array(
        'written' => 'Your Full Report is being written. Your loved ones unlock the moment it lands.',
        'bought'  => 'Your Full Report is bought. Finish its questions, and your loved ones unlock when the report lands.',
    );

    /** v0.48.96 (plan 12) — a waiting line with the report named (hdlv2_ff_report_names); off, the line above. */
    private static function wait_line( $paid ) {
        return str_replace( 'Full Report', HDLV2_Report_Names::say( 'paid', 'Full Report' ), self::WAIT_LINES[ $paid ] );
    }

    public static function init() {
        add_shortcode( 'hdlv2_healthspan_timeline', array( __CLASS__, 'render_shortcode' ) );
        add_action( 'template_redirect', array( __CLASS__, 'no_cache_page' ) );
        add_filter( 'um_get_option_filter__access_exclude_uris', array( __CLASS__, 'um_public' ) );
        add_filter( 'body_class', array( __CLASS__, 'wide_body_class' ) );
    }

    public static function enabled() {
        return (bool) get_option( self::FLAG, false );
    }

    /** A file's own version: the start of its md5, so a change busts the cache without moving HDLV2_VERSION. */
    private static function asset_ver( $rel ) {
        $file = dirname( __DIR__, 2 ) . '/' . $rel;
        return is_readable( $file ) ? substr( md5_file( $file ), 0, 12 ) : HDLV2_VERSION;
    }

    /** The page prints a client's numbers into its HTML: never cache it. */
    public static function no_cache_page() {
        if ( ! self::enabled() || ! is_page( self::SLUG ) ) {
            return;
        }
        nocache_headers();
        if ( ! headers_sent() ) {
            header( 'X-LiteSpeed-Cache-Control: no-cache' );
            header( 'Cache-Control: no-store, no-cache, must-revalidate, max-age=0' );
        }
    }

    /**
     * Ultimate Member runs the site "logged-in only" and matches its exclusions against the full
     * URL without the query. This page is public by design: the token and the fragment are the
     * access. Never in wp-admin, so the UM settings screen does not save the entry.
     */
    public static function um_public( $uris ) {
        if ( is_admin() || ! self::enabled() ) {
            return $uris;
        }
        $uris   = is_array( $uris ) ? $uris : array();
        $uris[] = self::page_url();
        return $uris;
    }

    /**
     * Divi puts the page in its 80 % row (300 px on a 375 px phone). The consultation page's body
     * class lets this page's own CSS widen the row; only on this page, with the shortcode, flag on.
     */
    public static function wide_body_class( $classes ) {
        if ( is_admin() || ! self::enabled() || ! is_page( self::SLUG ) ) {
            return $classes;
        }
        $post = get_post();
        if ( $post && has_shortcode( $post->post_content, 'hdlv2_healthspan_timeline' ) ) {
            $classes[] = 'hdlv2-wide-page';
        }
        return $classes;
    }

    public static function page_url() {
        return home_url( '/' . self::SLUG . '/' );
    }

    public static function report_url( $token ) {
        return add_query_arg( 't', $token, self::page_url() );
    }

    /**
     * What the page prints. '' token → preview with no numbers; an unknown, deleted or
     * expired token (without the client's or the owning practitioner's cookie) → array().
     */
    public static function page_data( $token ) {
        $token = (string) $token;
        if ( '' === $token ) {
            return self::frame( 'preview', array(), 0, null );
        }
        if ( ! preg_match( '/^[a-f0-9]{64}$/', $token ) ) {
            return array();
        }
        global $wpdb;
        $row = $wpdb->get_row( $wpdb->prepare(
            "SELECT id, client_user_id, practitioner_user_id, client_name, client_email, stage1_data, stage2_data, stage3_data, stage3_completed_at, created_at, token_expires_at
             FROM {$wpdb->prefix}hdlv2_form_progress
             WHERE token = %s AND deleted_at IS NULL
             LIMIT 1",
            $token
        ) );
        if ( ! $row || ( self::expired( $row ) && ! self::may_view_expired( $row ) ) ) {
            return array();
        }
        if ( 'addon' === get_option( 'hdlv2_ht_gate', 'full_report' ) ) {
            self::log_gate_once();
        }
        $report = self::report_row( (int) $row->id );
        // v0.48.82 (plan 3) — with hdlv2_ff_timeline_upgrade on, a Stripe buyer who did not take the
        // upgrade keeps their own lane and the lock (HDLV2_Timeline_Upgrade::owned(); off = true).
        $full   = $report && ( ! class_exists( 'HDLV2_Timeline_Upgrade' ) || HDLV2_Timeline_Upgrade::owned( $row ) );
        $data   = self::frame( $full ? 'full' : 'preview', self::you( $row, $report ), (int) $row->id, (int) $row->practitioner_user_id, self::paid( $row ), $row );
        $prac   = self::practitioner( (int) $row->practitioner_user_id );
        if ( $prac ) {
            $data['prac'] = $prac;
        }
        // v0.48.34 — linked people (HDLV2_Timeline_Links): the routes' address and a REST nonce, full mode only.
        $links = $full && class_exists( 'HDLV2_Timeline_Links' ) ? HDLV2_Timeline_Links::page_config( $row ) : array();
        if ( $links ) {
            $data['links'] = $links;
        }
        // v0.48.50 (W29) — the people the client named on the Full Report form seed the Loved ones (full mode).
        if ( $full && class_exists( 'HDLV2_Why_Picks' ) ) {
            $people = HDLV2_Why_Picks::people_for_timeline( $row->stage2_data );
            if ( $people ) {
                $data['key_people'] = $people;
            }
        }
        return $data;
    }

    public static function render_shortcode( $atts = array() ) {
        if ( ! self::enabled() ) {
            return '';
        }
        $token = isset( $_GET['t'] ) ? sanitize_text_field( wp_unslash( $_GET['t'] ) ) : '';
        $data  = self::page_data( $token );

        // Plan 36: Matthew's design behind its own switch; an expired link keeps today's message either way.
        $v2 = $data && get_option( self::FLAG_DESIGN_V2, false );
        if ( ! $v2 ) {
            wp_enqueue_style( 'hdlv2-healthspan-timeline', HDLV2_PLUGIN_URL . 'assets/css/hdlv2-healthspan-timeline.css', array(), HDLV2_VERSION );
        }
        if ( ! $data ) {
            return '<div class="hdlv2-ht-msg" role="status"><p>' . esc_html( self::EXPIRED ) . '</p></div>';
        }
        if ( $v2 ) {
            // The model file is today's, unchanged; its own boot finds no #hdlv2-ht-root and draws nothing.
            // Plan 40: "Your trajectory" is the report's chart engine, enqueued as the report page enqueues it (the file is
            // shared and never edited), plus the new path's line from its own file; both load before the view.
            wp_enqueue_style( 'hdlv2-ht-fonts-v2', 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@300;400;500;600&family=Inter:wght@400;500;600;700&display=swap', array(), null );
            wp_enqueue_style( 'hdlv2-healthspan-timeline-v2', HDLV2_PLUGIN_URL . self::CSS_V2, array(), self::asset_ver( self::CSS_V2 ) );
            wp_enqueue_script( 'hdlv2-healthspan-timeline', HDLV2_PLUGIN_URL . self::JS_MODEL, array(), self::asset_ver( self::JS_MODEL ), true );
            $traj_js = 'assets/js/hdlv2-healthspan-timeline-traj.js';
            wp_enqueue_script( 'hdl-trajectory-chart', HDLV2_PLUGIN_URL . 'assets/js/hdl-trajectory-chart-hero.js', array(), HDLV2_VERSION, true );
            wp_enqueue_script( 'hdlv2-ht-traj', HDLV2_PLUGIN_URL . $traj_js, array( 'hdl-trajectory-chart' ), self::asset_ver( $traj_js ), true );
            $view_deps = array( 'hdlv2-healthspan-timeline', 'hdl-trajectory-chart', 'hdlv2-ht-traj' );
            if ( get_option( self::FLAG_INVEST, false ) ) {
                wp_enqueue_style( 'hdlv2-ht-invest', HDLV2_PLUGIN_URL . self::CSS_INVEST, array( 'hdlv2-healthspan-timeline-v2' ), self::asset_ver( self::CSS_INVEST ) );
                wp_enqueue_script( 'hdlv2-ht-invest', HDLV2_PLUGIN_URL . self::JS_INVEST, array(), self::asset_ver( self::JS_INVEST ), true );
                $view_deps[] = 'hdlv2-ht-invest';
            }
            wp_enqueue_script( 'hdlv2-healthspan-timeline-v2', HDLV2_PLUGIN_URL . self::JS_V2, $view_deps, self::asset_ver( self::JS_V2 ), true );
        } else {
            // Same handles as the report page, so a page carrying both loads each file once.
            wp_enqueue_style( 'hdlv2-draft-fonts', 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Poppins:wght@600;700&display=swap', array(), null );
            wp_enqueue_script( 'hdl-trajectory-chart', HDLV2_PLUGIN_URL . 'assets/js/hdl-trajectory-chart-hero.js', array(), HDLV2_VERSION, true );
            wp_enqueue_script( 'hdlv2-healthspan-timeline', HDLV2_PLUGIN_URL . self::JS_MODEL, array( 'hdl-trajectory-chart' ), self::asset_ver( self::JS_MODEL ), true );
        }
        $data = HDLV2_Report_Names::config( $data );
        wp_add_inline_script( 'hdlv2-healthspan-timeline', 'window.HDLV2_HT = ' . wp_json_encode( $data, JSON_HEX_TAG | JSON_HEX_AMP ) . ';', 'before' );
        // v0.48.60 — the first paint: the title, the subtitle and the first two panels as blocks; boot() replaces it all.
        // v2: the picture starts loading here, while the page is read, not after the view has drawn the page.
        $root = '<div id="hdlv2-ht-root" class="hdlv2-ht">';
        if ( $v2 ) {
            $hero = HDLV2_PLUGIN_URL . self::HERO_V2;
            $root = '<link rel="preload" as="image" href="' . esc_url( $hero . '-phone.jpg' ) . '" media="(max-width: 940px)">'
                . '<link rel="preload" as="image" href="' . esc_url( $hero . '.jpg' ) . '" media="(min-width: 941px)">'
                . '<div id="hdlv2-ht-root-v2" class="hdlv2-ht hdlv2-ht--v2">';
        }
        return $root . '<header class="ht-top"><h1 id="ht-title">' . esc_html( $data['title'] ) . '</h1>'
            . '<p class="ht-sub">' . esc_html( self::SUBTITLE ) . '</p></header>'
            . '<div class="ht-skeleton" role="status" aria-busy="true" aria-label="Loading your timeline"><div></div><div></div></div></div>';
    }

    /**
     * The client dashboard's link: a client with a report, or with Stage 3 done, opens the
     * page with their latest token; a Stage-1-only client opens the preview with their own
     * numbers in the fragment. '' when the flag is off or nothing is on file.
     */
    public static function dashboard_url( $user_id ) {
        if ( ! self::enabled() ) {
            return '';
        }
        global $wpdb;
        $row = $wpdb->get_row( $wpdb->prepare(
            "SELECT id, client_user_id, practitioner_user_id, client_name, client_email, token, stage1_data, stage3_data, stage3_completed_at, created_at, token_expires_at
             FROM {$wpdb->prefix}hdlv2_form_progress
             WHERE client_user_id = %d AND deleted_at IS NULL
             ORDER BY id DESC LIMIT 1",
            (int) $user_id
        ) );
        if ( ! $row ) {
            return '';
        }
        $s3 = json_decode( (string) $row->stage3_data, true );
        // v0.48.60: a buyer in the window too, so the page can say their report is on its way.
        if ( self::report_row( (int) $row->id ) || isset( $s3['server_result']['rate'] ) || '' !== self::paid( $row ) ) {
            return empty( $row->token ) ? '' : self::report_url( $row->token );
        }
        $you = self::you( $row, null );
        if ( ! $you ) {
            return '';
        }
        return self::page_url() . '#a=' . ( (int) gmdate( 'Y' ) - $you['born'] ) . '&s=' . $you['sex']
            . '&r=' . number_format( $you['rate0'], 2, '.', '' ) . '&n=' . rawurlencode( $you['name'] );
    }

    // ── internals ──────────────────────────────────────────────────

    /** As the report page: missing, garbage or past expiry is expired (fail closed). */
    private static function expired( $row ) {
        $ts = empty( $row->token_expires_at ) ? false : strtotime( $row->token_expires_at . ' UTC' );
        return false === $ts || $ts < time();
    }

    /** The report page's bypass: the client themself, or their owning practitioner, by cookie. */
    private static function may_view_expired( $row ) {
        $uid = get_current_user_id();
        return $uid && ( (int) $uid === (int) $row->client_user_id
            || ( class_exists( 'HDLV2_Compatibility' ) && HDLV2_Compatibility::practitioner_owns_client( $uid, (int) $row->client_user_id ) ) );
    }

    /**
     * v0.48.60 — a Full Report paid for: 'written' once Stage 3 is submitted, 'bought' when a ticket
     * matches the row's email (the products strip's query, HDLV2_Products::for_client), '' otherwise.
     * The row's own email: the address the ticket's auto-confirm matched.
     */
    private static function paid( $row ) {
        if ( ! empty( $row->stage3_completed_at ) ) {
            return 'written';
        }
        $email = strtolower( trim( (string) ( $row->client_email ?? '' ) ) );
        if ( '' === $email ) {
            return '';
        }
        global $wpdb;
        return $wpdb->get_var( $wpdb->prepare(
            "SELECT 1 FROM {$wpdb->prefix}hdlv2_widget_invites
             WHERE LOWER(client_email) = %s AND source = 'full_report' AND external_ref IS NOT NULL AND status <> 'revoked'
             LIMIT 1",
            $email
        ) ) ? 'bought' : '';
    }

    /** v0.48.60 — the name and logo the client's result page showed (widget settings); null when neither is set. */
    private static function practitioner( $practitioner_id ) {
        global $wpdb;
        $c = $wpdb->get_row( $wpdb->prepare(
            "SELECT practitioner_name, logo_url FROM {$wpdb->prefix}hdlv2_widget_config WHERE practitioner_user_id = %d LIMIT 1",
            $practitioner_id
        ) );
        if ( ! $c ) {
            return null;
        }
        $name = sanitize_text_field( (string) $c->practitioner_name );
        $logo = esc_url_raw( (string) $c->logo_url );
        $logo = preg_match( '#^https://#i', $logo ) ? $logo : '';
        return '' !== $name || '' !== $logo ? array( 'name' => $name, 'logo' => $logo ) : null;
    }

    /** The Full Report gate: the latest final, else draft, report row of a progress row. Public for the links routes (v0.48.34). */
    public static function report_row( $progress_id ) {
        global $wpdb;
        return $wpdb->get_row( $wpdb->prepare(
            "SELECT id, report_type, report_content
             FROM {$wpdb->prefix}hdlv2_reports
             WHERE form_progress_id = %d AND report_type IN ('final','draft')
             ORDER BY report_type = 'final' DESC, id DESC LIMIT 1",
            $progress_id
        ) );
    }

    /**
     * The client's lane. Numbers, in order: the final's frozen calc_snapshot; the draft's calc
     * as the report page reads it (Stage 3 server_result, else the draft's own content); Stage 3
     * alone; Stage 1 (bio = pace × age). No date of birth exists: born = Stage 1 year − age.
     */
    private static function you( $row, $report ) {
        $s1      = json_decode( (string) $row->stage1_data, true ) ?: array();
        $s3      = json_decode( (string) $row->stage3_data, true ) ?: array();
        $content = $report ? ( json_decode( (string) $report->report_content, true ) ?: array() ) : array();
        $age     = (int) ( $s1['q1_age'] ?? $s1['age'] ?? 0 );

        if ( isset( $content['calc_snapshot']['rate'] ) ) {
            $calc = $content['calc_snapshot'];
        } elseif ( isset( $s3['server_result']['rate'] ) ) {
            $calc = $s3['server_result'];
        } elseif ( isset( $content['rate'] ) ) {
            $calc = $content;
        } else {
            $calc = array();
        }

        if ( $calc ) {
            $rate   = (float) $calc['rate'];
            $bio    = isset( $calc['bio_age'] ) ? (float) $calc['bio_age'] : null;
            $scores = is_array( $calc['scores'] ?? null ) ? $calc['scores'] : array();
            $life   = array();
            foreach ( self::LIFESTYLE_KEYS as $k ) {
                if ( isset( $scores[ $k ] ) && is_numeric( $scores[ $k ] ) ) {
                    $life[] = 0 + $scores[ $k ];
                }
            }
            $source = 'report';
        } else {
            $rate = $s1['server_result']['rate'] ?? $s1['rate'] ?? $s1['rate_of_aging'] ?? null;
            if ( ! is_numeric( $rate ) || $age < 1 ) {
                return array();
            }
            $rate   = (float) $rate;
            $bio    = HDLV2_Stage1_Commentary::biological_age( $rate, $age );
            $raw    = is_array( $s1['server_result']['raw'] ?? null ) ? $s1['server_result']['raw'] : array();
            $life   = array_values( array_map( function ( $v ) { return 0 + $v; }, array_filter( $raw, 'is_numeric' ) ) );
            $source = 'stage1';
        }

        $year = (int) substr( (string) $row->created_at, 0, 4 );
        $name = sanitize_text_field( strtok( trim( (string) $row->client_name ), ' ' ) ?: '' );
        return array(
            'name'        => '' !== $name ? substr( $name, 0, 40 ) : 'You',
            'born'        => ( $year > 1900 ? $year : (int) gmdate( 'Y' ) ) - $age,
            'sex'         => 'male' === strtolower( (string) ( $s1['q1_sex'] ?? $s1['sex'] ?? '' ) ) ? 'M' : 'F',
            'bio'         => $bio,
            'rate0'       => $rate,
            'life_scores' => $life,
            'life_source' => $source,
        );
    }

    /**
     * @param string      $paid self::paid(): '' (not bought), 'bought' or 'written'.
     * @param object|null $row  v0.48.82 — the client record, for the Timeline upgrade's lines.
     */
    private static function frame( $mode, $you, $progress_id, $practitioner_id, $paid = '', $row = null ) {
        $title = sanitize_text_field( (string) get_option( 'hdlv2_ht_title', '' ) );
        $data  = array(
            'mode'         => $mode,
            'lock'         => 'preview' === $mode,
            'paid'         => '' !== $paid,
            'you'          => $you,
            'store'        => 'full' === $mode ? 'hs-state-' . $progress_id : 'hs-state-preview',
            'title'        => '' !== $title ? $title : 'Healthspan Timeline',
            'show_science' => (bool) get_option( 'hdlv2_ht_show_science', false ),
            'offer'        => self::offer( $practitioner_id ),
            'rest'         => esc_url_raw( rest_url( 'hdl-v2/v1/' ) ),
            'partner_line' => HDLV2_Offer::PARTNER_LINE,
            // v0.48.61 — which timeline model draws the lanes; 2 only on Matthew's written yes (plan 2026-11-10); 3 = plan 37.
            'model'        => array( '2' => 2, '3' => 3 )[ (string) get_option( 'hdlv2_ht_model' ) ] ?? 1,
        );
        $upgrade = 'preview' === $mode ? self::upgrade_lock( $row, $practitioner_id, $paid ) : null;
        if ( $upgrade ) {
            $data['offer'] = $upgrade['offer'];
            if ( isset( $upgrade['lock_note'] ) ) {
                $data['lock_note'] = $upgrade['lock_note'];
            }
        } elseif ( '' !== $paid && 'preview' === $mode ) {
            // DA2 stands (the report is the gate): a buyer is not sold the report again while it is written.
            $data['offer']     = array( 'line' => self::wait_line( $paid ), 'wait' => true, 'kind' => 'wait' );
            $data['wait_line'] = self::wait_line( $paid );
        }
        $card = self::card();
        if ( $card ) {
            $data['card'] = $card;
        }
        if ( get_option( self::FLAG_DESIGN_V2, false ) ) {
            if ( get_option( self::FLAG_NOTES, false ) ) {
                $data['notes'] = true;
            }
            if ( get_option( self::FLAG_BARS_V2, false ) ) {
                $data['bars_v2'] = true;
            }
            if ( get_option( self::FLAG_TRAJ_TWO_LINES, false ) ) {
                $data['traj_two_lines'] = true;
            }
            if ( 3 === $data['model'] && '1' === (string) get_option( self::FLAG_CAPS, '' ) ) {
                $data['caps'] = true;
            }
            if ( 3 === $data['model'] && ! empty( $data['bars_v2'] ) && get_option( self::FLAG_PATHS_V2, false ) ) {
                $data['paths_v2'] = true;
            }
            if ( 3 === $data['model'] && $data['show_science'] && get_option( self::FLAG_SCIENCE_V2, false ) ) {
                $data['science_v2'] = true;
            }
            $close = get_option( self::FLAG_CLOSE, false ) ? self::close_offer( $row, $practitioner_id ) : null;
            if ( $close ) {
                $data['close'] = $close;
            }
            $films = self::films();
            if ( $films ) {
                $data['films'] = $films;
            }
        }
        return $data;
    }

    /**
     * Plan 40 (A5) — the section films from hdlv2_ht_films. Only the six sections and an id in YouTube's 11-character
     * shape; a picture only as a plugin file that exists or an https address off the video host, because a visitor's
     * browser must ask the video host for nothing before they press play. No good id = no film for that section.
     * Plan 45: w and h, the film's own size in pixels, so the pop-up's frame takes its shape (no black bars); both whole
     * numbers from 100 to 8000 and w / h from 0.5 to 2.4, or neither is passed and the frame is 16:9.
     */
    private static function films() {
        $raw = get_option( 'hdlv2_ht_films', '' );
        if ( is_string( $raw ) ) {
            $raw = json_decode( $raw, true );
        }
        $films = array();
        foreach ( array( 'intro', 'probable', 'potential', 'loved', 'invest', 'panel' ) as $key ) {
            $f  = is_array( $raw ) && isset( $raw[ $key ] ) && is_array( $raw[ $key ] ) ? $raw[ $key ] : array();
            $id = isset( $f['id'] ) && is_string( $f['id'] ) ? $f['id'] : '';
            if ( ! preg_match( '/^[A-Za-z0-9_-]{11}$/D', $id ) ) {
                continue;
            }
            $films[ $key ] = array( 'id' => $id );
            $img  = isset( $f['image'] ) && is_string( $f['image'] ) ? trim( $f['image'] ) : '';
            $host = strtolower( (string) parse_url( $img, PHP_URL_HOST ) ); // as the browser reads it, past any user name
            if ( preg_match( '#^assets/[A-Za-z0-9_/-]+\.(jpe?g|png|webp)$#D', $img ) && is_readable( dirname( __DIR__, 2 ) . '/' . $img ) ) {
                $films[ $key ]['image'] = HDLV2_PLUGIN_URL . $img;
            } elseif ( preg_match( '/^[a-z0-9.-]+$/D', $host ) && preg_match( '#^https://[^\s"\'<>\\\\]+$#iD', $img ) // a plain host only: the browser decodes %79 and full-width letters
                && ! preg_match( '/(^|\.)(youtube\.com|youtube-nocookie\.com|youtu\.be|ytimg\.com|ggpht\.com|googlevideo\.com)\.?$/D', $host ) ) {
                $films[ $key ]['image'] = esc_url_raw( $img );
            }
            $size = array( 'min_range' => 100, 'max_range' => 8000 );
            $w    = isset( $f['w'] ) && ( is_int( $f['w'] ) || is_string( $f['w'] ) ) ? filter_var( $f['w'], FILTER_VALIDATE_INT, array( 'options' => $size ) ) : false;
            $h    = isset( $f['h'] ) && ( is_int( $f['h'] ) || is_string( $f['h'] ) ) ? filter_var( $f['h'], FILTER_VALIDATE_INT, array( 'options' => $size ) ) : false;
            if ( false !== $w && false !== $h && $w >= 0.5 * $h && $w <= 2.4 * $h ) {
                $films[ $key ]['w'] = $w;
                $films[ $key ]['h'] = $h;
            }
        }
        return $films;
    }

    /**
     * Plan 39 — the closing card's address and prices, or null. Shown on the open page and to an Altituding buyer
     * (a live Full Report ticket) of the offer's practitioner; never to a practitioner's own client (no ticket), so
     * no button appears that the settings do not back. `note` (plan 40) is present only when its setting holds
     * plain text in CLOSE_NOTE's shape, so without it the card's data is byte for byte plan 39's.
     *
     * @param object|null $row             null = the open page (no token).
     * @param int|null    $practitioner_id null = no token.
     */
    private static function close_offer( $row, $practitioner_id ) {
        $url   = (string) get_option( 'hdlv2_ht_close_offer_url', '' );
        $price = trim( (string) get_option( 'hdlv2_ht_close_offer_price', '' ) );
        $was   = trim( (string) get_option( 'hdlv2_ht_close_offer_was', '' ) );
        $note  = sanitize_text_field( (string) get_option( 'hdlv2_ht_close_offer_note', '' ) );
        if ( ! preg_match( '#^https://#i', $url ) || ! preg_match( self::CLOSE_PRICE, $price ) ) {
            return null;
        }
        if ( null !== $practitioner_id && ! HDLV2_Offer::applies_to( $practitioner_id ) ) {
            return null;
        }
        if ( $row && ! ( class_exists( 'HDLV2_Timeline_Upgrade' ) && HDLV2_Timeline_Upgrade::tickets( $row->client_email ?? '' ) ) ) {
            return null;
        }
        $close = array(
            'url'   => esc_url_raw( $url ),
            'price' => $price,
            'was'   => preg_match( self::CLOSE_PRICE, $was ) ? $was : '',
        );
        if ( preg_match( self::CLOSE_NOTE, $note ) ) {
            $close['note'] = $note;
        }
        return $close;
    }

    /**
     * The lock line and its button, from the one offer setting. The code word goes into the
     * link only for a known client (as the dashboard's offer card), never on the open page.
     * Plan 40 (A8): every lock array names its state in `kind` ('none', 'full', 'upgrade', 'wait'),
     * which only the new design's pop-up reads; today's look prints the same words as before.
     *
     * @param int|null $practitioner_id null = no token (an anonymous visitor).
     */
    private static function offer( $practitioner_id ) {
        $o = HDLV2_Offer::get();
        if ( '' === $o['url'] || ( null !== $practitioner_id && ! HDLV2_Offer::applies_to( $practitioner_id ) ) ) {
            return array( 'line' => 'Your loved ones unlock with the ' . HDLV2_Report_Names::say( 'paid', 'full report' ) . '.', 'kind' => 'none' );
        }
        // v0.48.73 — one price for everyone (no code), so the open page and a known client see the same line.
        return array(
            'line'   => 'Your loved ones unlock with the ' . HDLV2_Report_Names::say( 'paid', 'full report' ) . ' (today ' . HDLV2_Offer::money( $o['full_today_price'], $o ) . ').',
            'button' => 'Get the ' . HDLV2_Report_Names::say( 'paid', 'full report' ),
            'url'    => $o['url'],
            'kind'   => 'full',
        );
    }

    /**
     * v0.48.82 (plan 3) — the lock line with hdlv2_ff_timeline_upgrade on (null = today's line).
     * A Stripe buyer without the Timeline: the upgrade at $10 (until their date once the form is
     * sent), then the Timeline at $27, in place of the waiting line. Someone with no Full Report at
     * the offer's practitioner, or the open page: the Full Report and the upgrade together.
     */
    private static function upgrade_lock( $row, $practitioner_id, $paid ) {
        if ( ! class_exists( 'HDLV2_Timeline_Upgrade' ) || ! HDLV2_Timeline_Upgrade::enabled() ) {
            return null;
        }
        if ( $row && '' !== $paid && ! HDLV2_Timeline_Upgrade::owned( $row ) ) {
            $o    = HDLV2_Timeline_Upgrade::offer_for( $row, time() );
            $lock = array( 'line' => 'Your loved ones unlock with the Healthspan Timeline.', 'kind' => 'upgrade' );
            if ( $o && '' !== $o['ends'] ) {
                $lock = array( 'line' => 'Your loved ones unlock with the Timeline upgrade: ' . $o['price'] . ' until ' . $o['ends'] . '.', 'button' => 'Upgrade for ' . $o['price'], 'url' => $o['url'], 'kind' => 'upgrade' );
            } elseif ( $o && '' !== $o['worth'] ) {
                $lock = array( 'line' => 'Your loved ones unlock with the Timeline upgrade (' . $o['price'] . ').', 'button' => 'Upgrade for ' . $o['price'], 'url' => $o['url'], 'kind' => 'upgrade' );
            } elseif ( $o ) {
                $lock = array( 'line' => 'Your loved ones unlock with the Healthspan Timeline (' . $o['price'] . ').', 'button' => 'Get the Timeline', 'url' => $o['url'], 'kind' => 'upgrade' );
            }
            return array( 'offer' => $lock, 'lock_note' => 'Sample people. Your own unlock with the Timeline upgrade.' );
        }
        $offer = HDLV2_Offer::get();
        if ( '' !== $paid || '' === $offer['url'] || ( null !== $practitioner_id && ! HDLV2_Offer::applies_to( $practitioner_id ) ) ) {
            return null;
        }
        $sum = (float) $offer['full_today_price'] + (float) $offer['timeline_upgrade_price'];
        return array( 'offer' => array(
            'line'   => 'Your loved ones unlock with the ' . HDLV2_Report_Names::say( 'paid', 'Full Report' ) . ' and the Timeline upgrade (' . HDLV2_Offer::money( floor( $sum ) == $sum ? (string) (int) $sum : number_format( $sum, 2, '.', '' ), $offer ) . ' together).',
            'button' => 'Get the ' . HDLV2_Report_Names::say( 'paid', 'full report' ),
            'url'    => $offer['url'],
            'kind'   => 'full',
        ) );
    }

    /** DA8 — Matthew's words and link; no card unless title, button and an https url are set. */
    private static function card() {
        $c = get_option( 'hdlv2_ht_card', '' );
        if ( is_string( $c ) ) {
            $c = json_decode( $c, true );
        }
        if ( ! is_array( $c ) ) {
            return null;
        }
        $card = array(
            'title'  => sanitize_text_field( (string) ( $c['title'] ?? '' ) ),
            'text'   => sanitize_text_field( (string) ( $c['text'] ?? '' ) ),
            'button' => sanitize_text_field( (string) ( $c['button'] ?? '' ) ),
            'url'    => esc_url_raw( (string) ( $c['url'] ?? '' ) ),
        );
        return '' !== $card['title'] && '' !== $card['button'] && preg_match( '#^https://#i', $card['url'] ) ? $card : null;
    }

    private static function log_gate_once() {
        static $done = false;
        if ( ! $done ) {
            $done = true;
            error_log( '[HDLV2 timeline] hdlv2_ht_gate=addon is reserved for a later checkout; the page behaves as full_report' );
        }
    }
}

HDLV2_Healthspan_Timeline::init();
