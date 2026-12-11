<?php
/**
 * Adds the GoPayLocal banner script to the site's pages.
 *
 * @package GoPayLocal
 */

defined( 'ABSPATH' ) || exit;

/**
 * Enqueues the banner script with the saved public key and product.
 */
class GoPayLocal_Banner {

	const HANDLE = 'gopaylocal-banner';

	/**
	 * Registers the hooks.
	 */
	public static function init() {
		add_action( 'wp_enqueue_scripts', array( __CLASS__, 'enqueue' ) );
		add_filter( 'script_loader_tag', array( __CLASS__, 'add_attributes' ), 10, 2 );
	}

	/**
	 * The product to show, after the `gopaylocal_product_id` filter. '' means the
	 * workspace's default product.
	 *
	 * @return string
	 */
	public static function product_id() {
		$settings = GoPayLocal_Options::get();
		/**
		 * Filters the GoPayLocal product the banner shows on this page.
		 *
		 * @param string $product_id The product id from the settings page, or ''.
		 */
		$product_id = (string) apply_filters( 'gopaylocal_product_id', $settings['product_id'] );
		return 1 === preg_match( GoPayLocal_Options::PRODUCT_ID_PATTERN, $product_id ) ? $product_id : '';
	}

	/**
	 * Enqueues the banner on front-end pages once a public key is saved.
	 */
	public static function enqueue() {
		$settings = GoPayLocal_Options::get();
		if ( 1 !== preg_match( GoPayLocal_Options::PUBLIC_KEY_PATTERN, $settings['public_key'] ) ) {
			return;
		}
		/**
		 * Filters whether the banner loads on the current page.
		 *
		 * @param bool $show True to load the banner.
		 */
		if ( ! apply_filters( 'gopaylocal_show_banner', true ) ) {
			return;
		}

		$src = $settings['api_base'] . '/v1/banner/script.js?key=' . rawurlencode( $settings['public_key'] );
		// The script's address carries no version: the API serves the current banner.
		wp_enqueue_script(
			self::HANDLE,
			$src,
			array(),
			null, // phpcs:ignore WordPress.WP.EnqueuedResourceParameters.MissingVersion -- the service serves its current script; a version would only split the cache.
			array(
				'in_footer' => true,
				'strategy'  => 'async',
			)
		);

		GoPayLocal_WooCommerce::enqueue_auto_apply( $settings );
	}

	/**
	 * Adds data-product and data-no-storage to the banner's script tag.
	 *
	 * @param string $tag    The script tag WordPress prints.
	 * @param string $handle The script's handle.
	 * @return string
	 */
	public static function add_attributes( $tag, $handle ) {
		if ( self::HANDLE !== $handle ) {
			return $tag;
		}
		$attributes = '';
		$product_id = self::product_id();
		if ( '' !== $product_id ) {
			$attributes .= ' data-product="' . esc_attr( $product_id ) . '"';
		}
		$settings = GoPayLocal_Options::get();
		if ( $settings['no_storage'] ) {
			$attributes .= ' data-no-storage';
		}
		if ( '' === $attributes ) {
			return $tag;
		}
		return preg_replace( '/<script\b/', '<script' . $attributes, $tag, 1 );
	}
}
