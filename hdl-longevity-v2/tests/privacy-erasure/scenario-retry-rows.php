<?php
/**
 * Plan 106 R2b — a failed red-flag letter's retry job carries the client's address in its copy. A public lead's job has
 * no record id, so it is found by that address (exact, letter case ignored) and erased; another person's is untouched.
 *   php tests/privacy-erasure/scenario-retry-rows.php
 */
require __DIR__ . '/stubs.php';
require dirname( __DIR__, 2 ) . '/includes/privacy/class-hdlv2-privacy-eraser.php';

$db = new SqliteWpdb();
$GLOBALS['wpdb'] = $db;
hdl_erase_schema( $db );

$letter = function ( $email ) {
    return json_encode( array( 'progress' => array( 'id' => 0, 'client_email' => $email, 'client_name' => 'Lee', 'practitioner_user_id' => 5 ), 'flags' => array( array( 'signature' => 'abcdef0123456789' ) ), 'left' => array( 'client' ) ) );
};
// Lee is a public lead: a widget lead row, no account, no record.
$db->insert( 'wp_hdlv2_widget_leads', array( 'practitioner_user_id' => 5, 'visitor_name' => 'Lee', 'visitor_email' => 'lee@example.test', 'stage1_data' => '{}' ) );
$lee   = $db->insert( 'wp_hdlv2_jobs', array( 'job_type' => 'flag_notify_retry', 'reference_id' => null, 'payload' => $letter( 'Lee@Example.TEST' ) ) );
$kim   = $db->insert( 'wp_hdlv2_jobs', array( 'job_type' => 'flag_notify_retry', 'reference_id' => null, 'payload' => $letter( 'kim@example.test' ) ) );
$near  = $db->insert( 'wp_hdlv2_jobs', array( 'job_type' => 'flag_notify_retry', 'reference_id' => null, 'payload' => $letter( 'lee@example.test.evil' ) ) );
$other = $db->insert( 'wp_hdlv2_jobs', array( 'job_type' => 'redflag_scan', 'reference_id' => null, 'payload' => $letter( 'lee@example.test' ) ) );
// A waiting retry tied to a record of another live account that carries the same address: the eraser leaves such records
// alone (find() counts them as foreign), so their letter may not be deleted by the address either.
$foreign = $db->insert( 'wp_hdlv2_jobs', array( 'job_type' => 'flag_notify_retry', 'reference_id' => 77, 'payload' => $letter( 'lee@example.test' ) ) );

$has = function ( $id ) use ( $db ) { return (bool) $db->get_var( 'SELECT COUNT(*) FROM wp_hdlv2_jobs WHERE id = ' . (int) $id ); };

HDLV2_Privacy_Eraser::erase( 'lee@example.test', 1 );

ok( 'R2b.1 the lead\'s retry job (no record id, address in another letter case) is erased', ! $has( $lee ) );
ok( 'R2b.2 another person\'s retry job is untouched', $has( $kim ) );
ok( 'R2b.3 an address that only starts like hers is untouched', $has( $near ) );
ok( 'R2b.4 a job of another type is not matched by the copy\'s address', $has( $other ) );
ok( 'R2b.5 a retry tied to another record (found by its record id, not the address) is untouched', $has( $foreign ) );

done_report();
