<?php
/**
 * V2 Rate-Limit Middleware.
 *
 * Hooks rest_pre_dispatch (BEFORE the route runs) to consume slots and
 * short-circuit with 429 if exceeded; hooks rest_post_dispatch to attach
 * standard X-RateLimit-* headers to every V2 response.
 *
 * Identity precedence per request:
 *   - magic-link token   → token key
 *   - logged-in WP user  → user_id key (for per-practitioner cap on AI-burn)
 *   - else               → IP only (backstop)
 *
 * @package HDL_Longevity_V2
 */

if ( ! defined( 'ABSPATH' ) ) {
    exit;
}

class HDLV2_Rate_Limit_Middleware {

    private static $last_consumed = null;
    private static $last_tier     = null;

    public static function init() {
        add_filter( 'rest_pre_dispatch',  array( __CLASS__, 'check_request' ), 10, 3 );
        add_filter( 'rest_post_dispatch', array( __CLASS__, 'add_headers' ),  20, 3 );
    }

    /**
     * Get the client IP, respecting the proxy chain Vultr/CF expose.
     */
    public static function get_ip() {
        $candidates = array( 'HTTP_CF_CONNECTING_IP', 'HTTP_X_REAL_IP', 'HTTP_X_FORWARDED_FOR', 'REMOTE_ADDR' );
        foreach ( $candidates as $h ) {
            if ( ! empty( $_SERVER[ $h ] ) ) {
                $ip = trim( explode( ',', $_SERVER[ $h ] )[0] );
                if ( filter_var( $ip, FILTER_VALIDATE_IP ) ) return $ip;
            }
        }
        return '0.0.0.0';
    }

    /**
     * Resolve the magic-link token from the request, if any.
     */
    public static function get_token( $request ) {
        // The header is identity only where its one reader is (the timeline's links); elsewhere the value the handlers read.
        $tok = 0 === strpos( self::route_of( $request ), '/hdl-v2/v1/timeline/links' ) ? $request->get_header( 'x_hdlv2_token' ) : null;
        if ( ! $tok ) $tok = $request->get_param( 'token' );
        if ( ! $tok && ! empty( $_GET['token'] ) ) $tok = $_GET['token'];
        if ( ! $tok ) return null;
        $tok = (string) $tok;
        return preg_match( '/^[a-f0-9]{64}$/', $tok ) ? $tok : null;
    }

    /**
     * The request's route in lowercase: the one value every limiter check reads.
     *
     * 2026-12-13 (plan 104) — WordPress matches REST routes without regard to
     * case, so a request whose address was in capitals reached its handler
     * while every lowercase comparison here missed it and nothing was counted.
     * Reads only; the request itself is never changed.
     */
    private static function route_of( $request ) {
        return strtolower( (string) $request->get_route() );
    }

    /**
     * The request's method as the limiter counts it.
     *
     * 2026-12-13 (plan 104, fix row H1) — WordPress runs a route's GET handler
     * for a HEAD request when no HEAD handler is registered (none in V2), but
     * no tier lists HEAD, so those calls were not counted per caller.
     */
    private static function method_of( $request ) {
        $method = strtoupper( (string) $request->get_method() );
        return 'HEAD' === $method ? 'GET' : $method;
    }

    /**
     * Filter callback for rest_pre_dispatch.
     */
    public static function check_request( $result, $server, $request ) {
        if ( $result !== null ) return $result;

        $route = self::route_of( $request );
        if ( strpos( $route, '/hdl-v2/v1/' ) !== 0 ) return null;

        // Reset per-request state. PHP statics persist across LSAPI/FastCGI
        // requests on the same worker, and v0.20.0 has paths that legitimately
        // skip the consume step (authenticated request + disabled tier), so
        // without this reset add_headers() could emit stale X-RateLimit-* from
        // the prior request on this worker.
        self::$last_consumed = null;
        self::$last_tier     = null;

        try {
            $method = self::method_of( $request );
            $tier   = HDLV2_Rate_Limit_Policy::tier_for_request( $method, $route );
            $ip     = self::get_ip();
            $token  = self::get_token( $request );

            // 1. IP backstop — anonymous traffic only.
            //    v0.20.0 design-bug fix. Previously the backstop ran unconditionally,
            //    so authenticated practitioners paid the "anonymous IP tax" on every
            //    call and blew the 500/hr bucket (dashboard polls ~480 req/hr per
            //    tab). The docstring at the top of this file already describes the
            //    intended precedence; the code now matches it.
            //    Also skippable per-tier via the 'hdlv2_rate_limit_disabled_tiers'
            //    option so STBY can peel back limits one at a time.
            $has_identity = ( $token || is_user_logged_in() );
            if ( ! $has_identity && ! self::tier_is_disabled( 'ip-backstop' ) ) {
                $bs    = HDLV2_Rate_Limit_Policy::ip_backstop_config();
                $bk_ip = HDLV2_Rate_Limiter::bucket_key( array( 'ip-backstop', $ip ) );
                $r_ip  = HDLV2_Rate_Limiter::consume( $bk_ip, $bs['per_ip_limit'], $bs['window'] );
                if ( ! $r_ip['allowed'] ) {
                    self::log_block( 'ip-backstop', $ip, $route );
                    return self::make_429( $r_ip, 'ip-backstop' );
                }
                self::$last_consumed = $r_ip;
                self::$last_tier     = 'ip-backstop';
            }

            // 2. Bypass tier and unmapped routes get only the backstop
            if ( $tier === HDLV2_Rate_Limit_Policy::TIER_BYPASS || $tier === null ) {
                return null;
            }

            // 2a. Staged disable (STBY rollback knob). Returning null here keeps
            //     the request flowing with no tier accounting and no 429.
            if ( self::tier_is_disabled( $tier ) ) {
                return null;
            }

            $cfg = HDLV2_Rate_Limit_Policy::tier_config( $tier );

            // 3. Public tier — per-IP, except a paid Stage 1 ticket.
            //    v0.47.87 — the answers post with a ticket the database
            //    confirms (real, unused, unexpired, this practitioner's) is
            //    counted per ticket, same limit, so buyers behind one shared
            //    address do not use up each other's five. Anything else,
            //    a made-up or used token included, stays per-IP.
            //    v0.47.89 — read from the JSON body only, as the handler
            //    does: a ticket in the query string is never used up, so it
            //    must not earn the per-ticket count.
            if ( $tier === HDLV2_Rate_Limit_Policy::TIER_PUBLIC ) {
                $body   = ( 'POST' === $method && '/hdl-v2/v1/widget/lead' === $route ) ? $request->get_json_params() : null;
                $ticket = is_array( $body )
                    ? HDLV2_Widget_Config::ticket_for_limiter( $body['invite_token'] ?? '', absint( $body['practitioner_id'] ?? 0 ) )
                    : null;
                $who = $ticket ? array( 'ticket', (int) $ticket->id ) : array( 'ip', $ip );
                $bk  = HDLV2_Rate_Limiter::bucket_key( array_merge( array( $tier ), $who ) );
                $r   = HDLV2_Rate_Limiter::consume( $bk, $cfg['per_ip_limit'], $cfg['window'] );
                if ( ! $r['allowed'] ) {
                    self::log_block( $tier, $ticket ? 'ticket:' . (int) $ticket->id : $ip, $route );
                    return self::make_429( $r, $tier );
                }
                self::$last_consumed = $r;
                self::$last_tier     = $tier;
                return null;
            }

            // 4. Token-based tiers (ai-burn / write / read)
            // v0.26.2 — fix #6 (/ultrareview): identity precedence is now
            // token > user_id > IP. Previously authenticated practitioners
            // making AI-burn calls without a magic-link token (every
            // /consultation/* endpoint) fell back to IP-keyed buckets, so
            // two practitioners sharing an office IP shared a single 8/hour
            // cap. The per-practitioner cap below caught this on AI-burn
            // tier only, but READ + WRITE tiers stayed broken. Now the
            // user_id keys the bucket directly.
            // 2026-07-14 — practitioner-scale read budget (idle-dashboard
            // 429 fix). The consumer READ cap (200/hr) is keyed per user and
            // shared by every open tab + device, and the dashboard's own
            // keep-fresh reads consumed it — idle practitioners self-429'd
            // (LIVE 2026-07-13: 114 blocks, all tier=read, all on the two
            // roster routes). An AUTHENTICATED practitioner (no magic-link
            // token — token precedence stands) reading their own roster now
            // consumes a dedicated higher bucket. Anonymous and token
            // traffic on the same routes keeps the consumer limits.
            if ( HDLV2_Rate_Limit_Policy::TIER_READ === $tier
                && ! $token
                && is_user_logged_in()
                && HDLV2_Rate_Limit_Policy::is_prac_read_route( $method, $route )
                && self::user_is_practitioner( get_current_user_id() )
                && ! self::tier_is_disabled( HDLV2_Rate_Limit_Policy::TIER_PRAC_READ ) ) {
                $pcfg = HDLV2_Rate_Limit_Policy::prac_read_config();
                $bk_p = HDLV2_Rate_Limiter::bucket_key( array( HDLV2_Rate_Limit_Policy::TIER_PRAC_READ, 'user', (int) get_current_user_id() ) );
                $r_p  = HDLV2_Rate_Limiter::consume( $bk_p, $pcfg['per_user_limit'], $pcfg['window'] );
                if ( ! $r_p['allowed'] ) {
                    self::log_block( HDLV2_Rate_Limit_Policy::TIER_PRAC_READ, self::block_identity( null ), $route );
                    return self::make_429( $r_p, HDLV2_Rate_Limit_Policy::TIER_PRAC_READ );
                }
                self::$last_consumed = $r_p;
                self::$last_tier     = HDLV2_Rate_Limit_Policy::TIER_PRAC_READ;
                return null;
            }

            // v0.49.04 (plan 15) — the "Listen" group is practitioner-only: one bucket per signed-in user.
            // Anyone signed out already paid the IP backstop above and is refused by the route itself.
            if ( HDLV2_Rate_Limit_Policy::TIER_LISTEN === $tier ) {
                if ( ! is_user_logged_in() ) {
                    return null;
                }
                $bk_l = HDLV2_Rate_Limiter::bucket_key( array( $tier, 'prac', (int) get_current_user_id() ) );
                $r_l  = HDLV2_Rate_Limiter::consume( $bk_l, $cfg['per_practitioner_limit'], $cfg['window'] );
                if ( ! $r_l['allowed'] ) {
                    self::log_block( $tier, self::block_identity( null ), $route );
                    return self::make_429( $r_l, $tier );
                }
                self::$last_consumed = $r_l;
                self::$last_tier     = $tier;
                return null;
            }

            if ( $token ) {
                $identity = array( 'token', $token );
            } elseif ( is_user_logged_in() ) {
                $identity = array( 'user', (int) get_current_user_id() );
            } else {
                $identity = array( 'ip-anon', $ip );
            }
            $bk       = HDLV2_Rate_Limiter::bucket_key( array_merge( array( $tier ), $identity ) );
            $r        = HDLV2_Rate_Limiter::consume( $bk, $cfg['per_token_limit'], $cfg['window'] );
            if ( ! $r['allowed'] ) {
                self::log_block( $tier, self::block_identity( $token ), $route );
                return self::make_429( $r, $tier );
            }
            self::$last_consumed = $r;
            self::$last_tier     = $tier;

            // 5. AI-burn additionally checks per-practitioner cap
            if ( $tier === HDLV2_Rate_Limit_Policy::TIER_AI_BURN && is_user_logged_in() ) {
                $uid = get_current_user_id();
                if ( $uid && self::user_is_practitioner( $uid ) ) {
                    $bk_p = HDLV2_Rate_Limiter::bucket_key( array( $tier, 'prac', $uid ) );
                    $r_p  = HDLV2_Rate_Limiter::consume( $bk_p, $cfg['per_practitioner_limit'], $cfg['window'] );
                    if ( ! $r_p['allowed'] ) {
                        self::log_block( $tier . '-prac', "user:$uid", $route );
                        return self::make_429( $r_p, $tier . '-practitioner' );
                    }
                    if ( $r_p['remaining'] < $r['remaining'] ) {
                        self::$last_consumed = $r_p;
                    }
                }
            }

            return null;

        } catch ( \Throwable $e ) {
            error_log( '[HDL-RL FAIL-OPEN middleware] ' . $e->getMessage() );
            return null;
        }
    }

    /**
     * Human-readable block identity for log lines.
     *
     * 2026-07-14 — was `$token ? $token : $ip`, which (a) wrote the FULL
     * 64-hex magic-link credential into the error log and (b) hid the user
     * behind an IP for logged-in traffic (the 2026-07-13 RCA had to
     * md5-decode bucket hashes to find out WHO was blocked). Now: truncated
     * token prefix, or user:<id>, or the bare IP for anonymous callers.
     */
    private static function block_identity( $token ) {
        if ( $token ) {
            return 'token:' . substr( (string) $token, 0, 8 );
        }
        if ( is_user_logged_in() ) {
            return 'user:' . (int) get_current_user_id();
        }
        return self::get_ip();
    }

    /**
     * Returns true if the user has a practitioner role.
     */
    private static function user_is_practitioner( $user_id ) {
        $u = get_userdata( $user_id );
        if ( ! $u ) return false;
        $roles = (array) $u->roles;
        foreach ( $roles as $r ) {
            if ( strpos( $r, 'practitioner' ) !== false ) return true;
        }
        return user_can( $user_id, 'edit_posts' );
    }

    /**
     * Check if a rate-limit tier is currently disabled via wp_option.
     *
     * STBY uses this to peel back rate limits one tier at a time for integration
     * testing. LIVE should leave the option unset (or empty) so all tiers enforce.
     *
     * Option: 'hdlv2_rate_limit_disabled_tiers'
     *   - Empty string / unset → all tiers enforced (production default)
     *   - 'all' → every tier bypassed
     *   - CSV of tier names, e.g. 'ip-backstop,read,write'
     *
     * Tier names: 'ip-backstop', 'read', 'write', 'ai-burn', 'public'.
     *
     * The option is autoloaded, so this costs a memory read, not a DB hit.
     *
     * @since 0.20.0
     */
    private static function tier_is_disabled( $tier ) {
        $raw = get_option( 'hdlv2_rate_limit_disabled_tiers', '' );
        if ( $raw === '' || $raw === false ) return false;
        if ( $raw === 'all' ) return true;
        $list = array_map( 'trim', explode( ',', (string) $raw ) );
        return in_array( (string) $tier, $list, true );
    }

    /**
     * Build a standards-compliant 429 response.
     */
    private static function make_429( $state, $tier_label ) {
        $message = sprintf(
            'Too many requests — try again in %d %s.',
            max( 1, (int) ceil( $state['retry_after'] / 60 ) ),
            ( $state['retry_after'] >= 60 ) ? 'minutes' : 'seconds'
        );
        $resp = new WP_REST_Response(
            array(
                'code'        => 'rate_limit_exceeded',
                'message'     => $message,
                'tier'        => $tier_label,
                'retry_after' => (int) $state['retry_after'],
            ),
            429
        );
        $resp->header( 'Retry-After',           (string) (int) $state['retry_after'] );
        $resp->header( 'X-RateLimit-Limit',     (string) (int) $state['limit'] );
        $resp->header( 'X-RateLimit-Remaining', '0' );
        $resp->header( 'X-RateLimit-Reset',     (string) (int) $state['reset'] );
        $resp->header( 'X-RateLimit-Tier',      $tier_label );
        return $resp;
    }

    /**
     * rest_post_dispatch — attach X-RateLimit-* headers to every V2 response.
     */
    public static function add_headers( $response, $server, $request ) {
        $route = self::route_of( $request );
        if ( strpos( $route, '/hdl-v2/v1/' ) !== 0 ) return $response;
        if ( ! ( $response instanceof WP_REST_Response ) ) return $response;
        if ( self::$last_consumed === null ) return $response;

        $r = self::$last_consumed;
        $response->header( 'X-RateLimit-Limit',     (string) (int) $r['limit'] );
        $response->header( 'X-RateLimit-Remaining', (string) (int) $r['remaining'] );
        $response->header( 'X-RateLimit-Reset',     (string) (int) $r['reset'] );
        if ( self::$last_tier ) {
            $response->header( 'X-RateLimit-Tier', (string) self::$last_tier );
        }
        return $response;
    }

    /**
     * Light-touch logging — error_log only, no DB.
     */
    private static function log_block( $tier, $identity, $route ) {
        error_log( sprintf( '[HDL-RL BLOCK tier=%s id=%s route=%s]', $tier, $identity, $route ) );
        $today = date( 'Ymd' );
        $key   = 'hdlv2_rl_blocks_' . $today;
        $n     = (int) get_transient( $key );
        set_transient( $key, $n + 1, DAY_IN_SECONDS );
    }
}
