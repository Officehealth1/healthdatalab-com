<?php
/**
 * Plan 76, Part B — the data address answers only its own site.
 *
 * WordPress's own rest_send_cors_headers() (rest_pre_serve_request, priority 10) sends any caller's
 * Origin back with Access-Control-Allow-Credentials: true, so another website can read a REST answer
 * from a signed-in practitioner's browser. With the option hdlv2_ff_cors_strict on, this filter
 * (priority 20, after WordPress's 10 and the widget's 15) removes the Access-Control-* headers from an
 * answer to any other origin, except on WIDGET_ROUTES: the routes the widget calls from practitioners'
 * own sites, which keep the widget's '*' answer without credentials (HDLV2_Widget_Config reads the
 * same list). Option absent = today's behaviour. Vary is left as WordPress wrote it.
 *
 * @package HDL_Longevity_V2
 */

if ( ! defined( 'ABSPATH' ) ) {
    exit;
}

class HDLV2_Cors {

    const OPTION = 'hdlv2_ff_cors_strict';

    /** Called from other sites by the widget (hdl-lead-magnet.js), without cookies. */
    const WIDGET_ROUTES = array(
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
        // Plan 76 — the invitee's yes / no and the withdraw link open on the practitioner's own page
        // and post a token in the body, no cookie (hdl-lead-magnet.js, /timeline/consent and /withdraw).
        '/hdl-v2/v1/timeline/consent',
        '/hdl-v2/v1/timeline/withdraw',
    );

    const STRIPPED = array(
        'Access-Control-Allow-Origin',
        'Access-Control-Allow-Credentials',
        'Access-Control-Allow-Methods',
        'Access-Control-Allow-Headers',
        'Access-Control-Expose-Headers',
    );

    public static function register_hooks() {
        add_filter( 'rest_pre_serve_request', array( __CLASS__, 'filter_headers' ), 20, 4 );
    }

    public static function filter_headers( $served, $result, $request, $server ) {
        $verdict = self::decide( get_http_origin(), $request->get_route(), home_url(), (bool) get_option( self::OPTION, false ) );
        if ( 'strip' === $verdict ) {
            foreach ( self::STRIPPED as $name ) {
                header_remove( $name );
            }
        }
        return $served;
    }

    /**
     * 'keep' or 'strip' for one answer. Pure: no WordPress call.
     *
     * @param string|null $origin      the request's Origin header ('' or null when absent)
     * @param string      $route       the REST route, e.g. /hdl-v2/v1/health
     * @param string      $home_origin home_url(); only its scheme, host and port count
     * @param bool        $strict      the option's value
     */
    public static function decide( $origin, $route, $home_origin, $strict ) {
        if ( ! $strict || null === $origin || '' === $origin ) {
            return 'keep';
        }
        if ( in_array( $route, self::WIDGET_ROUTES, true ) ) {
            return 'keep';
        }
        $caller = self::origin_parts( $origin, true );
        $home   = self::origin_parts( $home_origin, false );
        return ( $caller && $home && $caller === $home ) ? 'keep' : 'strip';
    }

    /**
     * [scheme, host, port] with host lower-cased and the default port filled in, or null.
     * An Origin header is exactly scheme://host[:port]; home_url() may carry a path.
     */
    private static function origin_parts( $url, $exact ) {
        $pattern = $exact ? '#^(https?)://([a-z0-9.-]+)(?::([0-9]{1,5}))?$#i' : '#^(https?)://([a-z0-9.-]+)(?::([0-9]{1,5}))?(?:/.*)?$#i';
        if ( ! is_string( $url ) || ! preg_match( $pattern, $url, $m ) ) {
            return null;
        }
        $scheme = strtolower( $m[1] );
        $port   = isset( $m[3] ) && '' !== $m[3] ? (int) $m[3] : ( 'https' === $scheme ? 443 : 80 );
        return array( $scheme, strtolower( $m[2] ), $port );
    }
}
