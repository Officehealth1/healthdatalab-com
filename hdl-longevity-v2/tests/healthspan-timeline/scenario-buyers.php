<?php
/**
 * Plan 38 (B1) — every buyer's Timeline, from the code a real buyer takes: the REAL
 * HDLV2_Healthspan_Timeline::page_data() (and dashboard_url()) on the timeline-upgrade fake database,
 * upgrade switch on. One block per row of the plan's scenario matrix that no other suite covers in
 * full; each asserts mode, lock, paid, the offer or waiting line and the person's numbers
 * (you.bio, rate0, born, sex, life_source). Rows S1, S8, S8b, S9, S10, S12, S13, S14, S16 and S17
 * are asserted elsewhere (the map is in the plan 38 build report).
 *
 * Rows marked "record" pin today's behaviour so a change is seen; what they record is a question
 * for Matthew or a finding in the report, not a rule this file makes.
 *
 * Run:  php scenario-buyers.php   (self-asserting, exit 0/1)
 */
require __DIR__ . '/../timeline-upgrade/stubs-tl.php';
tl_load();
require_once __DIR__ . '/../../includes/security/class-hdlv2-access.php';
if ( ! function_exists( 'wp_create_nonce' ) ) {
    function wp_create_nonce( $a = -1 ) { return 'nonce-' . $a; }
}

/** The dashboard's query (newest live row of a user), on top of the timeline-upgrade database. */
class BuyersWpdb extends TlWpdb {
    public function get_row( $sql ) {
        if ( false !== strpos( $sql, 'hdlv2_form_progress' ) && preg_match( '/client_user_id = (\d+)/', $sql, $m ) ) {
            $this->queries[] = $sql;
            $hit = null;
            foreach ( $this->progress_rows as $r ) {
                if ( (int) $r->client_user_id === (int) $m[1] && empty( $r->deleted_at ) && ( ! $hit || $r->id > $hit->id ) ) $hit = $r;
            }
            return $hit;
        }
        return parent::get_row( $sql );
    }
}
function fresh() {
    global $wpdb;
    $base = tl_fresh();
    $w = new BuyersWpdb();
    foreach ( get_object_vars( $base ) as $k => $v ) $w->$k = $v;
    return $wpdb = $w;
}

/** A client record: Stage 1 (age 52, female, pace 1.1); $s3 = Stage 3 server_result or null; $sent = form sent. */
function row( $w, $id, $email, $s3 = null, $sent = null, $s1 = array() ) {
    $p = tl_progress( $id, $email, $sent );
    $p->stage1_data = json_encode( array_merge( array( 'q1_age' => 52, 'q1_sex' => 'female', 'server_result' => array( 'rate' => 1.1 ) ), $s1 ) );
    $p->stage3_data = $s3 ? json_encode( array( 'server_result' => $s3 ) ) : null;
    $w->progress_rows[] = $p;
    return $p;
}
function report( $w, $p, $type, $content, $id = 7 ) {
    $w->report_rows[ $p->id ][] = (object) array( 'id' => $id, 'report_type' => $type, 'report_content' => json_encode( $content ) );
}
function ticket( $w, $email, $stamp ) { $w->seed_ticket( array( 'client_email' => $email, 'timeline_paid_ref' => $stamp ) ); }
function page( $p ) { return HDLV2_Healthspan_Timeline::page_data( $p->token ); }
/** The person's numbers as one comparable string. */
function you( $d ) {
    $y = $d['you'] ?? array();
    return json_encode( array( $y['bio'] ?? null, $y['rate0'] ?? null, $y['born'] ?? null, $y['sex'] ?? null, $y['life_source'] ?? null ) );
}
function nums( $bio, $rate, $born, $sex, $src ) { return json_encode( array( $bio, $rate, $born, $sex, $src ) ); }
function recent() { return ( new DateTimeImmutable( 'now', wp_timezone() ) )->modify( '-2 days' )->format( 'Y-m-d H:i:s' ); }
function ends_label( $sent ) { return ( new DateTimeImmutable( $sent, wp_timezone() ) )->modify( '+7 days' )->format( 'j F Y' ); }

$S3    = array( 'rate' => 0.94, 'bio_age' => 48.9 );
$SNAP  = array( 'calc_snapshot' => array( 'rate' => 1.05, 'bio_age' => 55.0 ) ); // a Full Report: age 52 + shift 3, not 1.05 × 52 = 54.6
$STAGE1 = nums( 57.2, 1.1, 1974, 'F', 'stage1' ); // born = 2026 (the row's year) − 52; bio = round(1.1 × 52, 1)
$WAIT_BOUGHT  = HDLV2_Healthspan_Timeline::WAIT_LINES['bought'];
$WAIT_WRITTEN = HDLV2_Healthspan_Timeline::WAIT_LINES['written'];

echo "── S2. Stage 1 only, own token, nothing bought ──\n";
$w = fresh();
$d = page( row( $w, 41, 's2@example.test' ) );
check( 'S2.1 preview, locked, not paid', 'preview' === $d['mode'] && true === $d['lock'] && false === $d['paid'] );
check( 'S2.2 own lane from Stage 1: bio = pace × age, born from the Stage 1 age', $STAGE1 === you( $d ) );
check( 'S2.3 the Full Report and the upgrade together, with the button', false !== strpos( $d['offer']['line'] ?? '', 'and the Timeline upgrade ($37 together)' ) && ! empty( $d['offer']['button'] ) );

echo "── S3. Full Report bought, form not sent, Timeline not bought ──\n";
$w = fresh();
$p = row( $w, 41, 's3@example.test' );
ticket( $w, 's3@example.test', null );
$d = page( $p );
check( 'S3.1 preview, locked, paid', 'preview' === $d['mode'] && true === $d['lock'] && true === $d['paid'] );
check( 'S3.2 Stage 1 numbers', $STAGE1 === you( $d ) );
check( 'S3.3 the upgrade at $10 with no date, its button, no waiting line', 'Your loved ones unlock with the Timeline upgrade ($10).' === ( $d['offer']['line'] ?? '' ) && 'Upgrade for $10' === ( $d['offer']['button'] ?? '' ) && ! isset( $d['wait_line'] ) );

echo "── S4. Full Report bought with the Timeline ticked, form not sent ──\n";
$w = fresh();
$p = row( $w, 41, 's4@example.test' );
ticket( $w, 's4@example.test', 'cs_test_s4' );
$d = page( $p );
check( 'S4.1 preview (no report yet), paid', 'preview' === $d['mode'] && true === $d['paid'] );
check( 'S4.2 Stage 1 numbers', $STAGE1 === you( $d ) );
check( 'S4.3 the waiting line, no offer button', $WAIT_BOUGHT === ( $d['wait_line'] ?? '' ) && true === ( $d['offer']['wait'] ?? null ) && empty( $d['offer']['button'] ) );

echo "── S5. Form sent, report not written yet ──\n";
$w = fresh();
$p = row( $w, 41, 's5@example.test', $S3, recent() );
ticket( $w, 's5@example.test', 'cs_test_s5' );
$d = page( $p );
check( 'S5.1 owner: preview, the waiting line', 'preview' === $d['mode'] && $WAIT_WRITTEN === ( $d['wait_line'] ?? '' ) );
check( 'S5.2 Stage 3 numbers (server_result), source report', nums( 48.9, 0.94, 1974, 'F', 'report' ) === you( $d ) );
$w = fresh();
$sent = recent();
$p = row( $w, 41, 's5@example.test', $S3, $sent );
ticket( $w, 's5@example.test', null );
$d = page( $p );
check( 'S5.3 not owner: $10 until the date, no waiting line', 'Your loved ones unlock with the Timeline upgrade: $10 until ' . ends_label( $sent ) . '.' === ( $d['offer']['line'] ?? '' ) && ! isset( $d['wait_line'] ) );
check( 'S5.4 not owner: the same Stage 3 numbers', nums( 48.9, 0.94, 1974, 'F', 'report' ) === you( $d ) );

echo "── S6. Draft report, Timeline owned ──\n";
$w = fresh();
$p = row( $w, 41, 's6@example.test', $S3, recent() );
report( $w, $p, 'draft', array( 'rate' => 0.99, 'bio_age' => 50.0 ) );
ticket( $w, 's6@example.test', 'cs_test_s6' );
$d = page( $p );
check( 'S6.1 full, open', 'full' === $d['mode'] && false === $d['lock'] && true === $d['paid'] );
check( 'S6.2 Stage 3 result wins over the draft\'s own numbers', nums( 48.9, 0.94, 1974, 'F', 'report' ) === you( $d ) );
$w = fresh();
$p = row( $w, 41, 's6@example.test', null, recent() );
report( $w, $p, 'draft', array( 'rate' => 0.99, 'bio_age' => 50.0 ) );
ticket( $w, 's6@example.test', 'cs_test_s6' );
check( 'S6.3 no Stage 3 result → the draft\'s own numbers', nums( 50.0, 0.99, 1974, 'F', 'report' ) === you( page( $p ) ) );

echo "── S7. Final report, Timeline owned ──\n";
$w = fresh();
$p = row( $w, 41, 's7@example.test', $S3, recent() );
report( $w, $p, 'draft', array( 'rate' => 0.99, 'bio_age' => 50.0 ), 7 );
report( $w, $p, 'final', $SNAP, 8 );
ticket( $w, 's7@example.test', 'cs_test_s7' );
$d = page( $p );
check( 'S7.1 full, open, no offer line of the upgrade', 'full' === $d['mode'] && false === $d['lock'] && ! isset( $d['lock_note'] ) && ! isset( $d['wait_line'] ) );
check( 'S7.2 the final\'s frozen calc_snapshot (age + shift: 55.0, not pace × age 54.6), over Stage 3 and the draft', nums( 55.0, 1.05, 1974, 'F', 'report' ) === you( $d ) );
$GLOBALS['options']['hdlv2_ff_timeline_links'] = '1';
check( 'S7.3 with the links switch on, the linked-people routes are offered (full mode)', ! empty( page( $p )['links']['url'] ) );

echo "── S11. Stripe buyer, not owned, practitioner gave access ──\n";
$w = fresh();
$p = row( $w, 41, 's11@example.test', $S3, recent() );
$p->timeline_granted_at = '2026-11-30 10:00:00';
$p->timeline_grant_revoked_at = null;
report( $w, $p, 'final', $SNAP );
ticket( $w, 's11@example.test', null );
$d = page( $p );
check( 'S11.1 access gate absent: the grant counts for nothing → preview, the upgrade offered', 'preview' === $d['mode'] && false !== strpos( $d['offer']['line'] ?? '', 'Timeline upgrade' ) );
check( 'S11.2 own lane from the final report', nums( 55.0, 1.05, 1974, 'F', 'report' ) === you( $d ) );
$GLOBALS['options']['hdlv2_ff_access_gate'] = '1';
check( 'S11.3 the same buyer with the access gate on → full (the grant opens it)', 'full' === page( $p )['mode'] );

echo "── S15. Final report a year old (record: F7, a question for Matthew) ──\n";
$w = fresh();
$p = row( $w, 41, 's15@example.test', $S3, '2025-11-20 10:00:00' );
$p->created_at = '2025-11-01 09:00:00';
report( $w, $p, 'final', $SNAP );
$d = page( $p );
check( 'S15.1 full (the practitioner\'s own client, no ticket)', 'full' === $d['mode'] );
check( 'S15.2 record: born = Stage 1 year 2025 − 52 = 1973, so the page ages him to 53; biological age stays report day\'s 55.0', nums( 55.0, 1.05, 1973, 'F', 'report' ) === you( $d ) );

echo "── S18. Sex missing or not \"male\" (record: F8) ──\n";
foreach ( array( 'missing' => null, 'other' => 'other', 'Female' => 'Female', 'MALE' => 'MALE', 'male' => 'male' ) as $label => $sex ) {
    $w = fresh();
    $p = row( $w, 41, 's18@example.test', null, null, array( 'q1_sex' => $sex ) );
    $want = null !== $sex && 'male' === strtolower( $sex ) ? 'M' : 'F';
    check( "S18 q1_sex $label → drawn as $want", $want === ( page( $p )['you']['sex'] ?? '' ) );
}

echo "── S19. Practitioner-made client with a report but no Stage 1 age (record: a finding) ──\n";
$w = fresh();
$p = row( $w, 41, 's19@example.test', null, recent(), array( 'q1_age' => null ) );
report( $w, $p, 'final', $SNAP );
$d = page( $p );
check( 'S19.1 full, the report\'s numbers', 'full' === $d['mode'] && 55.0 === ( $d['you']['bio'] ?? null ) && 1.05 === ( $d['you']['rate0'] ?? null ) );
check( 'S19.2 record: born = the row\'s year (2026), a calendar age of 0 beside a biological age of 55', 2026 === ( $d['you']['born'] ?? null ) );
$w = fresh();
$p = row( $w, 41, 's19b@example.test', null, null, array( 'q1_age' => null ) );
$d = page( $p );
check( 'S19.3 no report and no Stage 1 age → preview with no person (the page\'s defaults)', 'preview' === $d['mode'] && array() === $d['you'] );

echo "── S20. Owner starts a new assessment (record) ──\n";
$w = fresh();
$old = row( $w, 41, 's20@example.test', $S3, '2026-10-20 10:00:00' );
report( $w, $old, 'final', $SNAP );
ticket( $w, 's20@example.test', 'cs_test_s20' );
check( 'S20.1 before: the dashboard opens the reported row, full', HDLV2_Healthspan_Timeline::report_url( $old->token ) === HDLV2_Healthspan_Timeline::dashboard_url( $old->client_user_id ) && 'full' === page( $old )['mode'] );
$new = row( $w, 42, 's20@example.test' );
$new->client_user_id = $old->client_user_id;
check( 'S20.2 record: after a new Stage 1 row, the dashboard opens the NEW row', HDLV2_Healthspan_Timeline::report_url( $new->token ) === HDLV2_Healthspan_Timeline::dashboard_url( $old->client_user_id ) );
$d = page( $new );
check( 'S20.3 record: the owner sees a preview with the waiting line and the new Stage 1 numbers until the new report', 'preview' === $d['mode'] && $WAIT_BOUGHT === ( $d['wait_line'] ?? '' ) && $STAGE1 === you( $d ) );
check( 'S20.4 the old token still opens the full view', 'full' === page( $old )['mode'] );
$w = fresh();
$old = row( $w, 41, 's20b@example.test', $S3, '2026-10-20 10:00:00' );
report( $w, $old, 'final', $SNAP );
$new = row( $w, 42, 's20b@example.test' );
$new->client_user_id = $old->client_user_id;
check( 'S20.5 record: Matthew\'s own client (no ticket) gets the open page with the new Stage 1 numbers in the fragment', 0 === strpos( HDLV2_Healthspan_Timeline::dashboard_url( $old->client_user_id ), HDLV2_Healthspan_Timeline::page_url() . '#a=' ) );

echo "── S21. Paid with a different e-mail from the form's (record: a finding) ──\n";
$w = fresh();
$p = row( $w, 41, 'form@example.test' );
ticket( $w, 'pay@example.test', null );
$d = page( $p );
check( 'S21.1 record: form not sent, no ticket for the form\'s e-mail → not paid, offered the Full Report and the upgrade again', 'preview' === $d['mode'] && false === $d['paid'] && false !== strpos( $d['offer']['line'] ?? '', '$37 together' ) );
$p->stage3_completed_at = recent();
$p->stage3_data = json_encode( array( 'server_result' => $S3 ) );
check( 'S21.1b form sent: the waiting line (a sent form counts as paid)', $WAIT_WRITTEN === ( page( $p )['wait_line'] ?? '' ) );
report( $w, $p, 'final', $SNAP );
check( 'S21.2 record: with the report, no Full Report ticket for the form\'s e-mail reads as the practitioner\'s own client → full, Timeline not bought', 'full' === page( $p )['mode'] && true === HDLV2_Timeline_Upgrade::owned( $p ) );
done();
