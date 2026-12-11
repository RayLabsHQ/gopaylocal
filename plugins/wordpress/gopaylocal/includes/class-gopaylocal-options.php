<?php
/**
 * The plugin's one option, and the rules for each value in it.
 *
 * @package GoPayLocal
 */

defined( 'ABSPATH' ) || exit;

/**
 * Reads and checks the settings saved under the `gopaylocal_settings` option.
 */
class GoPayLocal_Options {

	const OPTION = 'gopaylocal_settings';

	const DEFAULT_API_BASE = 'https://api.gopaylocal.com';

	/** A public key: gpl_pk_ and 64 hex characters, as the dashboard creates them. */
	const PUBLIC_KEY_PATTERN = '/^gpl_pk_[a-f0-9]{64}$/';

	/** A product id as the dashboard shows it. */
	const PRODUCT_ID_PATTERN = '/^[A-Za-z0-9_-]{1,64}$/';

	/**
	 * The saved settings, with defaults for anything not saved.
	 *
	 * @return array{public_key: string, product_id: string, no_storage: bool, auto_apply: bool, api_base: string}
	 */
	public static function get() {
		$saved = get_option( self::OPTION, array() );
		if ( ! is_array( $saved ) ) {
			$saved = array();
		}
		return array(
			'public_key' => isset( $saved['public_key'] ) ? (string) $saved['public_key'] : '',
			'product_id' => isset( $saved['product_id'] ) ? (string) $saved['product_id'] : '',
			'no_storage' => ! empty( $saved['no_storage'] ),
			'auto_apply' => isset( $saved['auto_apply'] ) ? (bool) $saved['auto_apply'] : true,
			'api_base'   => ! empty( $saved['api_base'] ) ? (string) $saved['api_base'] : self::DEFAULT_API_BASE,
		);
	}

	/**
	 * True when a value looks like a secret key (gpl_sk_), which must never be in a page.
	 *
	 * @param string $value What was entered.
	 * @return bool
	 */
	public static function is_secret_key( $value ) {
		return 1 === preg_match( '/^\s*gpl_sk_/i', $value );
	}

	/**
	 * An API address for a self-hosted GoPayLocal: https, a host, no path beyond
	 * the install folder, no query. Returns '' when the value isn't one.
	 *
	 * @param string $value What was entered.
	 * @return string The address without a trailing slash, or ''.
	 */
	public static function normalize_api_base( $value ) {
		$value = trim( $value );
		if ( '' === $value ) {
			return self::DEFAULT_API_BASE;
		}
		$parts = wp_parse_url( $value );
		if ( ! is_array( $parts ) || empty( $parts['scheme'] ) || 'https' !== strtolower( $parts['scheme'] ) || empty( $parts['host'] ) ) {
			return '';
		}
		if ( isset( $parts['query'] ) || isset( $parts['fragment'] ) || isset( $parts['user'] ) || isset( $parts['pass'] ) ) {
			return '';
		}
		$url = 'https://' . strtolower( $parts['host'] );
		if ( isset( $parts['port'] ) ) {
			$url .= ':' . (int) $parts['port'];
		}
		if ( isset( $parts['path'] ) ) {
			$url .= rtrim( $parts['path'], '/' );
		}
		return esc_url_raw( $url, array( 'https' ) );
	}
}
