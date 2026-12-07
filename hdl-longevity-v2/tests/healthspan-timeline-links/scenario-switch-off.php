<?php
/**
 * Plan 59 (S6) — with hdlv2_ff_timeline_inbox_proof absent or "0", every answer, every mail and every row of the
 * links path is the one the class at 6aa1237 gives, byte for byte (tokens and times masked). pinned-sequence.php
 * runs the same steps against both copies of the class, each in its own process.
 *
 * Run:  php scenario-switch-off.php   (self-asserting, exit 0/1; needs git, to read the class at 6aa1237)
 */
require __DIR__ . '/stubs.php';

const BASE = '6aa1237';
$repo = trim( (string) shell_exec( 'git -C ' . escapeshellarg( __DIR__ ) . ' rev-parse --show-toplevel 2>/dev/null' ) );
$old  = $repo ? shell_exec( 'git -C ' . escapeshellarg( $repo ) . ' show ' . BASE . ':hdl-longevity-v2/includes/sprint-2c/class-hdlv2-timeline-links.php 2>/dev/null' ) : '';
check( 'P0 the class at ' . BASE . ' could be read from git', is_string( $old ) && false !== strpos( $old, 'class HDLV2_Timeline_Links' ) );
if ( ! is_string( $old ) || '' === $old ) { done(); }
$tmp = tempnam( sys_get_temp_dir(), 'hdlv2-links-' . BASE . '-' ) . '.php';
file_put_contents( $tmp, $old );

$run = function ( $src, $flag ) {
    $env = $src ? 'HDLV2_LINKS_SRC=' . escapeshellarg( $src ) . ' ' : '';
    return (string) shell_exec( $env . escapeshellarg( PHP_BINARY ) . ' ' . escapeshellarg( __DIR__ . '/pinned-sequence.php' ) . ' ' . escapeshellarg( $flag ) . ' 2>&1' );
};
$before = $run( $tmp, 'absent' );
check( 'P1 (setup) the sequence ran on the old class: answers, mails, rows', false !== strpos( $before, '"answers"' ) && false !== strpos( $before, 'shared their pace of ageing with you' ) && false === strpos( $before, 'Fatal' ) );
foreach ( array( 'absent', '0' ) as $flag ) {
    $now = $run( '', $flag );
    check( "P2 switch $flag: identical to " . BASE . ' (' . strlen( $before ) . ' bytes)', $now === $before );
    if ( $now !== $before ) {
        $a = explode( "\n", $before ); $b = explode( "\n", $now );
        foreach ( $a as $i => $line ) { if ( ( $b[ $i ] ?? null ) !== $line ) { echo "    first difference at line " . ( $i + 1 ) . ":\n    - $line\n    + " . ( $b[ $i ] ?? '(none)' ) . "\n"; break; } }
    }
}
$on = $run( '', '1' );
check( 'P3 and the sequence does differ with the switch on (the pin can fail)', $on !== $before );
unlink( $tmp );

done();
