<?php
/**
 * Plan 82 helper for scenario-cards.php: prints, as JSON, the client's and the practitioner's copy of the
 * five cards for a fixed set of clients, drawn by the products class file given (today's or d92ddb8's).
 *   php tests/record-journey/cards-dump.php <class-hdlv2-products.php> <record_journey 0|1>
 */
$file = $argv[1];
$on   = '1' === ( $argv[2] ?? '0' );
// The products stubs, loading the class file asked for in place of the worktree's own.
$stubs = file_get_contents( dirname( __DIR__ ) . '/dashboard-products/stubs.php' );
$stubs = str_replace( "\$P . 'sprint-4/class-hdlv2-products.php'", var_export( $file, true ), $stubs );
$stubs = str_replace( '__DIR__', var_export( dirname( __DIR__ ) . '/dashboard-products', true ), $stubs );
$tmp   = tempnam( sys_get_temp_dir(), 'p82' );
file_put_contents( $tmp, $stubs );
require $tmp;
unlink( $tmp );
$P = dirname( __DIR__, 2 ) . '/includes/';
require_once $P . 'sprint-4/class-hdlv2-practitioner-dashboard.php';

/** Each fixture sets up one client; the key names the journey state. */
$fixtures = array(
    'brand-new'      => function () { client( 501 ); },
    'stage1'         => function () { client( 502, 122, 1, array( 'stage1_pdf_url' => 'https://stby.test/?hdlv2_stage1_pdf=802', 'stage1_pdf_stored_path' => 'stage1/802.pdf' ) ); },
    'other-prac'     => function () { client( 504, 130, 1 ); },
    'ticket'         => function () { global $wpdb; client( 505, 122, 1 ); $wpdb->tickets['c505@stby.test'] = (object) array( 'practitioner_id' => 122 ); },
    'stage2'         => function () { client( 506, 122, 2 ); },
    'stage3'         => function () { client( 507, 122, 3 ); },
    'draft'          => function () { global $wpdb; client( 508, 122, 3 ); $wpdb->reports[808] = (object) array( 'id' => 70, 'report_type' => 'draft' ); },
    'final-no-plan'  => function () { global $wpdb; client( 509, 122, 3 ); $wpdb->reports[809] = (object) array( 'id' => 71, 'report_type' => 'final' ); },
    'final-one-row'  => function () { global $wpdb; client( 511, 122, 3 ); $wpdb->reports[811] = (object) array( 'id' => 72, 'report_type' => 'final' ); $GLOBALS['options']['hdlv2_ff_dashboard_one_row'] = 1; },
    'final-plan'     => function () { global $wpdb; client( 512, 122, 3 ); $wpdb->reports[812] = (object) array( 'id' => 73, 'report_type' => 'final' ); $wpdb->plans[512] = (object) array( 'id' => 41, 'week_number' => 3, 'week_start' => '2026-10-26' ); },
    'challenge'      => function () { client( 510, 122, 1 ); $GLOBALS['usermeta'][510]['hdlv2_challenge'] = json_encode( array( 'started_at' => '2026-10-28 08:00:00', 'source' => 'free', 'external_ref' => '', 'invite_id' => 0, 'practitioner_id' => 122 ) ); },
    'names-on'       => function () { client( 513, 130, 2 ); $GLOBALS['options']['hdlv2_ff_report_names'] = 1; },
);
$out = array();
foreach ( $fixtures as $key => $setup ) {
    fresh();
    $GLOBALS['options']['hdlv2_ff_record_journey'] = $on ? 1 : 0;
    $setup();
    $id = max( array_keys( $GLOBALS['users'] ) );
    $out[ $key ] = array(
        'client'       => HDLV2_Products::render_strip( HDLV2_Products::for_client( $id ), false ),
        'practitioner' => HDLV2_Products::render_strip( HDLV2_Products::for_client( $id, true ), true ),
    );
}
echo json_encode( $out );
