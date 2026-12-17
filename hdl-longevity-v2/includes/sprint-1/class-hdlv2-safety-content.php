<?php
/**
 * HDL V2 — the safety notice's words and numbers, one source (v0.48.66).
 *
 * The notices a visitor sees after ticking something on the Stage 1 safety
 * check, the country table their numbers come from, and the rule that picks
 * the notice. Read by the widget (public config), the client email and the
 * practitioner alert, so the screen and the email never disagree.
 *
 * Signposting only: the notice is chosen from each row's existing urgency /
 * is_crisis mark in HDLV2_Safety_Screen. No extra question, no ranking, no AI.
 *
 * DRAFT copy: every visitor sentence comes verbatim from the owner's sheet
 * (2026-11-13) and stays behind hdlv2_ff_safety_notice_v2 until he signs it.
 * Change VERSION whenever a sentence or a number changes. Every number is
 * opened on its official page before it goes in, with the link and the date.
 *
 * Plan 83 adds the acknowledgement that replaces the check when
 * hdlv2_ff_safety_acknowledge is on (see ACKNOWLEDGE below). Plan 111 adds its
 * one-list box, whose numbers come from this table (ACK_CONTACTS below).
 *
 * @package HDL_Longevity_V2
 * @since 0.48.66
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class HDLV2_Safety_Content {

	const VERSION = '2026-11-13.2';

	/** The notices, keyed by language. English only until the owner names others. */
	const NOTICES = array(
		'en' => array(
			'check'    => 'This check is automatic. No one reads your answers straight away. If you feel very unwell right now, call {EMERGENCY}.',
			'a'        => array(
				'title'  => 'Please read this before your result',
				'body'   => array(
					'If this is happening now, or happened in the last 24 hours, call {EMERGENCY} now. Do not drive yourself.',
					"If it happened longer ago and has passed, ask for an urgent doctor's appointment today. Contact {DOCTOR}.",
					'Tell them what you felt, when it happened and how long it lasted.',
					"Signs like these can pass quickly and still need checking. You are not wasting anyone's time.",
					'This check is automatic. It is not a diagnosis. Please do not wait to hear from us.',
				),
				'button' => 'I have read this. Show my result',
				'repeat' => "if this is happening now, or happened in the last 24 hours, call {EMERGENCY} now. If it has passed, ask for an urgent doctor's appointment today.",
			),
			'b'        => array(
				'title'  => 'One thing before your result',
				'body'   => array(
					"Please book a doctor's appointment this week. Contact {DOCTOR}.",
					'Tell them what you noticed and how long you have had it.',
					"Most of the time the cause is something less serious. It is still worth checking, and you are not wasting anyone's time.",
					'If it gets suddenly worse, call {EMERGENCY}.',
					'This check is automatic. It is not a diagnosis. Please do not wait to hear from us.',
				),
				'button' => 'I have read this. Show my result',
			),
			'c'        => array(
				'title' => 'You do not have to face this alone',
				'body'  => array(
					'Thank you for telling us.',
					'If you are in danger right now, call {EMERGENCY}.',
					'You can talk to someone now. It is free and private: {CRISIS}.',
					'These feelings can pass, and support helps.',
					'This check is automatic. Please do not wait to hear from us.',
				),
			),
			'also'      => 'You also ticked something worth showing a doctor this week.',
			'reminder'  => 'Reminder:',
			'country'   => 'Country',
			'email_end' => array(
				'This email was sent automatically. Please do not reply to it: replies are not read.',
				'If you are a client, your practitioner will see these answers before your first session.',
			),
		),
	);

	/**
	 * Country rows, alphabetical by name. emergency = digits only; the rest
	 * fall back to GENERIC. Each number was opened on the linked page on the
	 * checked date. No Australian nurse line (it changed on 2026-01-01); no
	 * helpline directory (its terms forbid commercial use).
	 */
	const COUNTRIES = array(
		'AU' => array(
			'name'          => 'Australia',
			'emergency'     => '000',
			'crisis'        => 'Lifeline, call 13 11 14, any time',
			'crisis_number' => '13 11 14',
			'sources'       => array( 'https://www.lifeline.org.au/' ),
			'checked'       => '2026-11-13',
		),
		'CA' => array(
			'name'          => 'Canada',
			'emergency'     => '911',
			'crisis'        => 'call or text 988, any time',
			'crisis_number' => '988',
			'sources'       => array( 'https://988.ca/', 'https://transition.fcc.gov/pshs/services/911-services/consumer.html' ),
			'checked'       => '2026-11-13',
		),
		'IE' => array(
			'name'          => 'Ireland',
			'emergency'     => '112',
			'crisis'        => 'Samaritans, call 116 123, free, any time',
			'crisis_number' => '116 123',
			'sources'       => array( 'https://digital-strategy.ec.europa.eu/en/policies/112', 'https://www.samaritans.org/how-we-can-help/contact-samaritan/' ),
			'checked'       => '2026-11-13',
		),
		'NZ' => array(
			'name'          => 'New Zealand',
			'emergency'     => '111',
			'crisis'        => 'call or text 1737, free, any time',
			'crisis_number' => '1737',
			'sources'       => array( 'https://www.police.govt.nz/call-111', 'https://www.healthnz.govt.nz/health-topics/tests-and-treatments/emergencies-and-first-aid/emergency-medical-help', 'https://1737.org.nz/' ),
			'checked'       => '2026-11-13',
		),
		'PH' => array(
			'name'      => 'Philippines',
			'emergency' => '911',
			'doctor'    => 'a doctor or clinic',
			'sources'   => array( 'https://calabarzon.dilg.gov.ph/one-number-for-all-emergencies-unified-911-to-launch-nationwide/' ),
			'checked'   => '2026-11-13',
		),
		'SE' => array(
			'name'      => 'Sweden',
			'emergency' => '112',
			'sources'   => array( 'https://digital-strategy.ec.europa.eu/en/policies/112' ),
			'checked'   => '2026-11-13',
		),
		'GB' => array(
			'name'          => 'United Kingdom',
			'emergency'     => '999',
			'doctor'        => 'NHS 111 or your GP',
			'gp'            => 'GP',
			'advice'        => 'NHS 111',
			'appointment'   => 'a GP appointment',
			'crisis'        => 'Samaritans, call 116 123, free, any time',
			'crisis_number' => '116 123',
			'text'          => 'Shout, text 85258', // plan 111: the one-list box only
			'sources'       => array(
				'https://www.nhs.uk/conditions/stroke/symptoms/',
				'https://www.nhs.uk/nhs-services/urgent-and-emergency-care-services/when-to-call-999/',
				'https://www.nhs.uk/nhs-services/urgent-and-emergency-care-services/when-to-use-111/',
				'https://www.samaritans.org/how-we-can-help/contact-samaritan/',
				'https://giveusashout.org/',
			),
			'checked'       => '2026-12-14',
		),
		'US' => array(
			'name'          => 'United States',
			'emergency'     => '911',
			'crisis'        => 'call or text 988, free, any time',
			'crisis_number' => '988',
			'sources'       => array( 'https://transition.fcc.gov/pshs/services/911-services/consumer.html', 'https://988lifeline.org/' ),
			'checked'       => '2026-12-14',
		),
	);

	/**
	 * Plan 83 — Matthew's decision of 2026-12-11: the free check collects no
	 * red-flag ticks. A required "I understand" tick on the first question, and
	 * where the ticks were, an information box that records nothing.
	 *
	 * DRAFT, NOT SIGNED: every new sentence here waits for his written sign-off
	 * before any release. info_today and info_week are the safety email's own
	 * urgency chips, letter for letter; the warning signs and the support lines
	 * are not here, the widget reuses its own. Change ACK_VERSION whenever a
	 * sentence changes; a "d" in it marks unsigned draft words.
	 *
	 * d2 (addendum 2): the box says it once. The tick's sentence travels as three
	 * plain parts so the widget can show the middle one in red without any HTML
	 * in the words; answers ticked under d1 are still taken (acknowledge_record).
	 *
	 * d3 (plan 111): the one-list box's words (ACK_CONTACTS). The keys below are
	 * kept as they are: the form LIVE served before 0.49.35 reads every one of them.
	 */
	const ACK_VERSION = '2026-12-14.d3';
	const ACKNOWLEDGE = array(
		'label_start' => 'I understand this longevity report is',
		'label_key'   => 'not a replacement for a health assessment',
		'label_end'   => 'with a health professional.',
		'required'    => '(required)',
		'more_button' => 'More',
		'more'        => 'If you have any health concerns, make sure you are dealing with them with a health professional. Your answers give an estimate of how you are ageing. Nobody checks them for signs of illness, and we do not ask about symptoms. In an emergency, call your local emergency number.',
		'needed'      => 'Please tick the box to continue.',
		'info_title'  => 'Before your result',
		'info_line'   => 'If you have any of these, please make sure you contact, or are already working with, a health professional.',
		'info_today'  => 'Worth checking today',
		'info_week'   => 'Worth a GP visit this week',
		'info_small'  => 'This is information only. We do not ask you to tick anything here and we do not record it.',
		'info_button' => 'Show my result',
	);

	/**
	 * Plan 111 (hdlv2_ff_safety_one_list) — Matthew's call of 2026-12-12: on the
	 * information step the signs are one list, then ONE box says the numbers
	 * differ by country, gives the UK's and the US's, and asks everyone else to
	 * check their own. DRAFT, NOT SIGNED (ACK_VERSION's "d"). Labels only: each
	 * value is the country row's own, and a line shows only where the row
	 * carries that field (the US row has no doctor).
	 */
	const ACK_CONTACTS = array(
		'intro'     => 'Emergency and health numbers are different in every country. Please look up the ones for your country.',
		'countries' => array( 'GB' => 'In the UK', 'US' => 'In the US' ),
		'fields'    => array( 'emergency' => 'Emergency', 'doctor' => 'Urgent advice', 'crisis' => 'To talk to someone', 'text' => 'By text' ),
		'other'     => 'Anywhere else, please check the numbers for your own country.',
	);

	/** The country is unknown or not in the table. */
	const GENERIC = array(
		'code'           => '',
		'name'           => 'Country not known',
		'emergency'      => '',
		'emergency_text' => 'your local emergency number',
		'doctor'         => 'a doctor',
		'gp'             => 'doctor',
		'advice'         => 'a doctor',
		'appointment'    => "a doctor's appointment",
		'crisis'         => 'a crisis line in your country',
		'crisis_number'  => '',
	);

	/** Both switches: the screen itself, and these notices on it. */
	public static function enabled() {
		return (bool) get_option( 'hdlv2_ff_safety_screen', false ) && (bool) get_option( 'hdlv2_ff_safety_notice_v2', false );
	}

	/** Plan 83 — the acknowledgement replaces the check; its switch stands alone. */
	public static function acknowledge_enabled() {
		return (bool) get_option( 'hdlv2_ff_safety_acknowledge', false );
	}

	/**
	 * The widget's share of the acknowledgement: the words, their version, and the warning signs' keys by urgency;
	 * plan 111 adds 'contacts' (the one box) only when hdlv2_ff_safety_one_list is on, so the form draws one list.
	 */
	public static function acknowledge_payload() {
		$groups = array( 'today' => array(), 'week' => array() );
		foreach ( HDLV2_Safety_Screen::SYMPTOM_FLAGS as $k => $def ) {
			if ( 'TODAY' === $def['urgency'] ) {
				$groups['today'][] = $k;
			} elseif ( 'THIS_WEEK' === $def['urgency'] ) {
				$groups['week'][] = $k;
			}
		}
		$out = array( 'version' => self::ACK_VERSION, 'words' => self::ACKNOWLEDGE, 'groups' => $groups );
		if ( (bool) get_option( 'hdlv2_ff_safety_one_list', false ) ) {
			$out['contacts'] = self::contacts_block();
		}
		return $out;
	}

	/** Plan 111 — the one box: for each country in ACK_CONTACTS, the fields its own row carries, valued by resolve(). */
	private static function contacts_block() {
		$countries = array();
		foreach ( self::ACK_CONTACTS['countries'] as $cc => $title ) {
			$row   = self::resolve( $cc );
			$lines = array();
			foreach ( self::ACK_CONTACTS['fields'] as $field => $label ) {
				if ( isset( self::COUNTRIES[ $cc ][ $field ] ) ) {
					$lines[] = array( 'label' => $label, 'value' => $row[ $field ] );
				}
			}
			$countries[] = array( 'title' => $title, 'lines' => $lines );
		}
		return array( 'intro' => self::ACK_CONTACTS['intro'], 'countries' => $countries, 'other' => self::ACK_CONTACTS['other'] );
	}

	/**
	 * The tick as the widget sends it, { notice: 'not_assessment', version }, to
	 * the one record kept with the Stage 1 data: what was acknowledged, the words'
	 * version and the server's time. A version is kept as sent (answers held
	 * before a wording change are not refused); server_version is the wording the
	 * server had when it took the answer (plan 83 addendum 1), so a hand-made
	 * version can never stand alone. Null for anything else, a notice press included.
	 */
	public static function acknowledge_record( $raw ) {
		if ( ! is_array( $raw )
			|| 'not_assessment' !== ( $raw['notice'] ?? '' )
			|| ! is_string( $raw['version'] ?? null )
			|| ! preg_match( '/^\d{4}-\d{2}-\d{2}\.d?\d{1,3}\z/', $raw['version'] ) ) {
			return null;
		}
		return array( 'notice' => 'not_assessment', 'version' => $raw['version'], 'server_version' => self::ACK_VERSION, 'at' => current_time( 'mysql', true ) );
	}

	/** The notices for a language; English when that language is absent. */
	public static function notices( $lang ) {
		return self::NOTICES[ is_string( $lang ) && isset( self::NOTICES[ $lang ] ) ? $lang : 'en' ];
	}

	/** The row for an ISO country code; the generic row for anything else. */
	public static function resolve( $country ) {
		$cc = is_string( $country ) ? strtoupper( trim( $country ) ) : '';
		if ( '' === $cc || ! isset( self::COUNTRIES[ $cc ] ) ) {
			return self::GENERIC;
		}
		return array( 'code' => $cc ) + self::COUNTRIES[ $cc ] + self::GENERIC;
	}

	/** Plain-text token swap. {ADVICE} and {APPOINTMENT} serve the existing email sentences. */
	public static function tokens( $text, $row ) {
		return strtr( (string) $text, array(
			'{EMERGENCY}'   => '' !== $row['emergency'] ? $row['emergency'] : $row['emergency_text'],
			'{DOCTOR}'      => $row['doctor'],
			'{CRISIS}'      => $row['crisis'],
			'{ADVICE}'      => $row['advice'],
			'{APPOINTMENT}' => $row['appointment'],
		) );
	}

	/** HTML token swap for the emails: text escaped, numbers bold and tel: linked. */
	public static function tokens_html( $text, $row ) {
		$tel    = function ( $n ) {
			return '<a href="tel:' . preg_replace( '/\D/', '', $n ) . '" style="color:inherit;"><strong>' . esc_html( $n ) . '</strong></a>';
		};
		$crisis = esc_html( $row['crisis'] );
		if ( '' !== $row['crisis_number'] ) {
			$crisis = str_replace( esc_html( $row['crisis_number'] ), $tel( $row['crisis_number'] ), $crisis );
		}
		return strtr( esc_html( (string) $text ), array(
			'{EMERGENCY}' => '' !== $row['emergency'] ? $tel( $row['emergency'] ) : '<strong>' . esc_html( $row['emergency_text'] ) . '</strong>',
			'{DOCTOR}'    => esc_html( $row['doctor'] ),
			'{CRISIS}'    => '<strong>' . $crisis . '</strong>',
		) );
	}

	/** a = act now, b = this week, c = support, none = no notice; from the row's own marks only. */
	public static function tier_for( $group, $key ) {
		$list = 'mh' === $group ? HDLV2_Safety_Screen::MH_FLAGS : HDLV2_Safety_Screen::SYMPTOM_FLAGS;
		if ( ! is_string( $key ) || ! isset( $list[ $key ] ) ) {
			return 'none';
		}
		$def = $list[ $key ];
		if ( ! empty( $def['is_crisis'] ) ) {
			return 'c';
		}
		return 'TODAY' === $def['urgency'] ? 'a' : ( 'THIS_WEEK' === $def['urgency'] ? 'b' : 'none' );
	}

	/**
	 * What the screen shows for a set of (sanitised) ticks: C first when a
	 * crisis row is ticked, then A or B; A carries the "also" line when B rows
	 * were ticked too.
	 */
	public static function notice_for( $safety ) {
		$seen = array();
		if ( is_array( $safety ) ) {
			foreach ( array( 'symptoms', 'mh' ) as $g ) {
				foreach ( ( isset( $safety[ $g ] ) && is_array( $safety[ $g ] ) ) ? $safety[ $g ] : array() as $k ) {
					$seen[ self::tier_for( $g, $k ) ] = true;
				}
			}
		}
		$a = isset( $seen['a'] );
		$b = isset( $seen['b'] );
		return array( 'crisis' => isset( $seen['c'] ), 'notice' => $a ? 'a' : ( $b ? 'b' : '' ), 'also' => $a && $b );
	}

	/** The notice whose button ends the run (C shows first, then A or B): what a press can be for. '' = none. */
	public static function last_notice( $shown ) {
		return '' !== $shown['notice'] ? $shown['notice'] : ( $shown['crisis'] ? 'c' : '' );
	}

	/**
	 * The "I have read this" press from the widget: { notice, version, country },
	 * stamped with the server's time. Kept only when its notice is the one the
	 * same lead's (sanitised) ticks put last on screen. Anything else returns
	 * null (the lead is still accepted, the press is just not kept).
	 */
	public static function sanitize_ack( $raw, $safety ) {
		$last = self::last_notice( self::notice_for( $safety ) );
		if ( ! is_array( $raw )
			|| '' === $last
			|| ( $raw['notice'] ?? '' ) !== $last
			|| ! is_string( $raw['version'] ?? null )
			|| ! preg_match( '/^\d{4}-\d{2}-\d{2}\.\d{1,3}\z/', $raw['version'] ) ) {
			return null;
		}
		return array(
			'notice'  => $raw['notice'],
			'version' => $raw['version'],
			'country' => self::resolve( $raw['country'] ?? '' )['code'],
			'at'      => current_time( 'mysql', true ),
		);
	}

	/**
	 * What the emails need, or null while the switch is off. The country the
	 * visitor last saw on the notice wins over the looked-up one.
	 */
	public static function email_context( $stage1_data, $visitor_country ) {
		if ( ! self::enabled() ) {
			return null;
		}
		$s1  = is_array( $stage1_data ) ? $stage1_data : array();
		$ack = isset( $s1['_safety_ack'] ) && is_array( $s1['_safety_ack'] ) ? $s1['_safety_ack'] : null;
		return array(
			'row'   => self::resolve( $ack ? $ack['country'] : $visitor_country ),
			'shown' => self::notice_for( $s1['_safety'] ?? array() ),
			'ack'   => $ack,
		);
	}

	/** The widget's share: words, the eighteen rows with their notice, the countries. */
	public static function public_payload() {
		$rows = array();
		foreach ( array( 'symptoms' => HDLV2_Safety_Screen::SYMPTOM_FLAGS, 'mh' => HDLV2_Safety_Screen::MH_FLAGS ) as $g => $list ) {
			$rows[ $g ] = array();
			foreach ( $list as $k => $def ) {
				$rows[ $g ][] = array( 'k' => $k, 't' => $def['label'], 'tier' => self::tier_for( $g, $k ) );
			}
		}
		$countries = array();
		foreach ( array_keys( self::COUNTRIES ) as $cc ) {
			$r           = self::resolve( $cc );
			$countries[] = array_intersect_key( $r, array_flip( array( 'code', 'name', 'emergency', 'doctor', 'crisis', 'crisis_number' ) ) );
		}
		return array(
			'version'   => self::VERSION,
			'notices'   => self::NOTICES,
			'rows'      => $rows,
			'countries' => $countries,
			'generic'   => array_intersect_key( self::GENERIC, array_flip( array( 'code', 'name', 'emergency', 'emergency_text', 'doctor', 'crisis', 'crisis_number' ) ) ),
		);
	}
}
