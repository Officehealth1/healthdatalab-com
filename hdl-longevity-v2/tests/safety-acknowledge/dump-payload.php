<?php
/**
 * Prints HDLV2_Safety_Content::acknowledge_payload() as JSON, for test-widget-acknowledge.mjs.
 * Plan 111: `php dump-payload.php one_list` prints it with hdlv2_ff_safety_one_list on.
 */
define( 'ABSPATH', __DIR__ . '/' );
function get_option( $key, $default = false ) {
    global $argv;
    return 'hdlv2_ff_safety_one_list' === $key && in_array( 'one_list', (array) $argv, true ) ? 1 : $default;
}
require __DIR__ . '/../../includes/sprint-1/class-hdlv2-safety-screen.php';
require __DIR__ . '/../../includes/sprint-1/class-hdlv2-safety-content.php';
echo json_encode( HDLV2_Safety_Content::acknowledge_payload() );
