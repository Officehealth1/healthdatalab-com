<?php
/**
 * Plan 40 (addendum item 2), matrix row P8: the lock words are shared by both looks (LIVE's look prints them), so they
 * do not change. The lock arrays of offer(), upgrade_lock() and the waiting line each gain one key, `kind`, which only
 * the new design's pop-up reads: 'none', 'full', 'upgrade' or 'wait'. Through the REAL page_data(), design switch off,
 * in every lock state the server makes (each array of the five kinds):
 *   - `kind` names the state;
 *   - every other key of HDLV2_HT.offer equals 4c8a73e's (fixtures/lock-4c8a73e.json), in the same order;
 *   - the old look's lock HTML, lockHtml() of the REAL assets/js/hdlv2-healthspan-timeline.js run in node, equals
 *     4c8a73e's byte for byte;
 *   - with the design switch on the offer is the same: the switch does not gate the lock words.
 * P4, the server side: a practitioner's own client (a report, no Stripe ticket) owns the Timeline: full, no lock.
 * Made-up amounts and addresses only (plan 40 rule 6). A date the offer prints is written {ends} in the fixture.
 *
 *   php tests/healthspan-timeline-v2/test-lock-kind.php            run
 *   php tests/healthspan-timeline-v2/test-lock-kind.php --record   write the fixture (run in a checkout of 4c8a73e only)
 */
require __DIR__ . '/../timeline-upgrade/stubs-tl.php';
tl_load();

$RECORD  = in_array( '--record', $argv, true );
$FIXTURE = __DIR__ . '/fixtures/lock-4c8a73e.json';
$SHOP    = array(
    'url'                    => 'https://shop.example.test/full-report',
    'full_today_price'       => '123',
    'timeline_upgrade_price' => '45',
    'timeline_alone_price'   => '67',
    'timeline_upgrade_url'   => 'https://buy.stripe.example.test/upgrade',
    'timeline_alone_url'     => 'https://buy.stripe.example.test/alone',
);

/** A fresh site: the Timeline on, the upgrade switch and the design switch as asked, the made-up shop over $over. */
function site( $upgrade, $v2, $over = array() ) {
    global $SHOP;
    $w = tl_fresh( $upgrade );
    $GLOBALS['options']['hdlv2_stage1_offer'] = array_merge( $SHOP, $over );
    if ( $v2 ) {
        $GLOBALS['options']['hdlv2_ff_ht_design_v2'] = '1';
    }
    return $w;
}
/** One client of practitioner $prac: the form sent at $sent (or null), a Full Report ticket or none, a report row or none. */
function client( $w, $sent, $ticket, $report, $prac = 122 ) {
    $p = tl_progress( 41, 'fr1@example.test', $sent, $prac );
    $w->progress_rows[] = $p;
    if ( $ticket ) {
        $w->seed_ticket( array( 'client_email' => 'fr1@example.test', 'timeline_paid_ref' => null ) );
    }
    if ( $report ) {
        $w->report_rows[41] = array( (object) array( 'id' => 7, 'report_type' => 'draft', 'report_content' => '{}' ) );
    }
    return HDLV2_Healthspan_Timeline::page_data( $p->token );
}
function days_ago( $n ) { return ( new DateTimeImmutable( 'now', wp_timezone() ) )->modify( "-$n days" )->format( 'Y-m-d H:i:s' ); }
// the date the upgrade line prints (HDLV2_Timeline_Upgrade::ends_at, as scenario-surfaces.php reads it), written {ends}
function no_date( $s, $sent ) { return null === $sent ? $s : str_replace( ( new DateTimeImmutable( $sent, wp_timezone() ) )->modify( '+7 days' )->format( 'j F Y' ), '{ends}', $s ); }

$recent = days_ago( 2 );
$old    = days_ago( 9 );
// name => [ kind, the form's date (for {ends}), the page data with the design switch on or off ]
$CASES = array(
    'none: no offer link'                         => array( 'none', null, function ( $v2 ) { site( false, $v2, array( 'url' => '' ) ); return HDLV2_Healthspan_Timeline::page_data( '' ); } ),
    "none: another practitioner's client"         => array( 'none', null, function ( $v2 ) { return client( site( false, $v2, array( 'practitioner_id' => 77 ) ), null, false, false ); } ),
    'full: the open page, the report alone'       => array( 'full', null, function ( $v2 ) { site( false, $v2 ); return HDLV2_Healthspan_Timeline::page_data( '' ); } ),
    'full: the report and the upgrade together'   => array( 'full', null, function ( $v2 ) { site( true, $v2 ); return HDLV2_Healthspan_Timeline::page_data( '' ); } ),
    'full: a client with no report, upgrade on'   => array( 'full', null, function ( $v2 ) { return client( site( true, $v2 ), null, false, false ); } ),
    'upgrade: inside the days'                    => array( 'upgrade', $recent, function ( $v2 ) use ( $recent ) { return client( site( true, $v2 ), $recent, true, true ); } ),
    'upgrade: form not sent yet'                  => array( 'upgrade', null, function ( $v2 ) { return client( site( true, $v2 ), null, true, false ); } ),
    'upgrade: after the days, the Timeline alone' => array( 'upgrade', null, function ( $v2 ) use ( $old ) { return client( site( true, $v2 ), $old, true, true ); } ),
    'upgrade: after the days, no alone link'      => array( 'upgrade', null, function ( $v2 ) use ( $old ) { return client( site( true, $v2, array( 'timeline_alone_url' => '' ) ), $old, true, true ); } ),
    'wait: bought, form not sent'                 => array( 'wait', null, function ( $v2 ) { return client( site( false, $v2 ), null, true, false ); } ),
    'wait: written, no report yet'                => array( 'wait', null, function ( $v2 ) use ( $recent ) { return client( site( false, $v2 ), $recent, false, false ); } ),
);

/** lockHtml() of the plugin's REAL model script, in node, for each offer; null when node cannot run it. */
function lock_html( array $offers ) {
    $model = dirname( __DIR__, 2 ) . '/assets/js/hdlv2-healthspan-timeline.js';
    $js    = tempnam( sys_get_temp_dir(), 'lockjs' );
    $data  = tempnam( sys_get_temp_dir(), 'lockjson' );
    file_put_contents( $data, json_encode( array_values( $offers ) ) );
    file_put_contents( $js, <<<'JS'
const fs = require('fs'), vm = require('vm');
const ctx = { document: { getElementById: () => null, querySelector: () => null, readyState: 'complete', addEventListener() {} }, console, location: { hash: '', search: '' } };
ctx.window = ctx;
vm.runInNewContext(fs.readFileSync(process.argv[2], 'utf8'), ctx); // no root element: the model loads, it does not boot
process.stdout.write(JSON.stringify(JSON.parse(fs.readFileSync(process.argv[3], 'utf8')).map(o => ctx.HDLV2HealthspanTimeline.lockHtml(o))));
JS
    );
    exec( 'node ' . escapeshellarg( $js ) . ' ' . escapeshellarg( $model ) . ' ' . escapeshellarg( $data ) . ' 2>&1', $out, $rc );
    unlink( $js );
    unlink( $data );
    $html = 0 === $rc ? json_decode( implode( "\n", $out ), true ) : null;
    return is_array( $html ) && count( $html ) === count( $offers ) ? array_combine( array_keys( $offers ), $html ) : null;
}

$off = array();
foreach ( $CASES as $name => list( $kind, $sent, $page ) ) {
    $off[ $name ] = $page( false );
}

if ( $RECORD ) {
    $offers = array_map( function ( $d ) { return $d['offer']; }, $off );
    $html   = lock_html( $offers );
    if ( null === $html ) {
        fwrite( STDERR, "node could not run lockHtml()\n" );
        exit( 1 );
    }
    $out = array();
    foreach ( $CASES as $name => list( $kind, $sent ) ) {
        $out[ $name ] = array( 'offer' => json_decode( no_date( json_encode( $offers[ $name ] ), $sent ), true ), 'html' => no_date( $html[ $name ], $sent ) );
    }
    file_put_contents( $FIXTURE, json_encode( array( 'base' => '4c8a73e', 'cases' => $out ), JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE ) . "\n" );
    echo "recorded $FIXTURE\n";
    exit( 0 );
}

echo "── P8. the lock words, design switch off: 4c8a73e's, plus `kind` ──\n";
$want = json_decode( (string) @file_get_contents( $FIXTURE ), true );
check( 'P8 the fixture taken at 4c8a73e holds every case', is_array( $want ) && '4c8a73e' === ( $want['base'] ?? '' ) && array_keys( $CASES ) === array_keys( $want['cases'] ?? array() ) );
$html = lock_html( array_map( function ( $d ) { return $d['offer'] ?? array(); }, $off ) );
check( 'P8 node runs the old look\'s lockHtml() on every offer', null !== $html );
foreach ( $CASES as $name => list( $kind, $sent ) ) {
    $d    = $off[ $name ];
    $o    = $d['offer'] ?? array();
    $base = $want['cases'][ $name ] ?? null;
    check( "P8 $name: a lock (preview, locked)", 'preview' === ( $d['mode'] ?? '' ) && true === ( $d['lock'] ?? null ) );
    check( "P8 $name: kind is '$kind'", $kind === ( $o['kind'] ?? null ) );
    $rest = $o;
    unset( $rest['kind'] );
    check( "P8 $name: every other key equals 4c8a73e's, in its order (" . implode( ', ', array_keys( $rest ) ) . ')', null !== $base && $base['offer'] === json_decode( no_date( json_encode( $rest ), $sent ), true ) );
    check( "P8 $name: the old look's lock HTML equals 4c8a73e's byte for byte", null !== $base && null !== $html && $base['html'] === no_date( $html[ $name ], $sent ) );
}

echo "── P8. the design switch on: the same lock words ──\n";
foreach ( $CASES as $name => list( $kind, $sent, $page ) ) {
    $on = $page( true );
    check( "P8 $name: the offer with the design on equals the offer with it off", isset( $on['offer'] ) && $on['offer'] === $off[ $name ]['offer'] );
}

echo "── P4. a practitioner's own client (a report, no Stripe ticket) ──\n";
foreach ( array( 'off' => false, 'on' => true ) as $tag => $upgrade ) {
    $d = client( site( $upgrade, true ), $recent, false, true );
    check( "P4 upgrade switch $tag: full, no lock, so the new design draws no veil and no pop-up", 'full' === ( $d['mode'] ?? '' ) && false === ( $d['lock'] ?? null ) && ! isset( $d['wait_line'] ) && ! isset( $d['lock_note'] ) );
}
done();
