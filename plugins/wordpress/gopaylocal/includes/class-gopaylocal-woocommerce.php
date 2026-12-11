<?php
/**
 * Applies the visitor's GoPayLocal code in the WooCommerce cart.
 *
 * The banner tells the page the visitor's code (the `gopaylocal:config`
 * event). A few lines of inline script keep it in a session cookie, and once the cart has
 * something in it, the code is applied, so the visitor doesn't have to copy it.
 * Only coupons GoPayLocal created in this store (meta `gopaylocal` = `true`)
 * are ever applied, and never over a coupon the customer chose or removed.
 *
 * @package GoPayLocal
 */

defined( 'ABSPATH' ) || exit;

/**
 * WooCommerce auto-apply.
 */
class GoPayLocal_WooCommerce {

	const COOKIE = 'gopaylocal_code';

	const HANDLE = 'gopaylocal-auto-apply';

	/** Session key: codes the customer removed from the cart. */
	const REMOVED = 'gopaylocal_removed';

	/** A code as GoPayLocal creates them. */
	const CODE_PATTERN = '/^[A-Za-z0-9_-]{1,64}$/';

	/**
	 * Registers the hooks once WooCommerce has loaded.
	 */
	public static function init() {
		add_action( 'woocommerce_init', array( __CLASS__, 'register_cart_hooks' ) );
	}

	/**
	 * True when WooCommerce is active and the setting is on. Auto-apply needs a
	 * cookie, so the "no browser storage" setting turns it off.
	 *
	 * @param array $settings The plugin settings.
	 * @return bool
	 */
	public static function enabled( $settings ) {
		return class_exists( 'WooCommerce' ) && $settings['auto_apply'] && ! $settings['no_storage'];
	}

	/**
	 * Hooks the cart once WooCommerce is ready.
	 */
	public static function register_cart_hooks() {
		if ( ! self::enabled( GoPayLocal_Options::get() ) ) {
			return;
		}
		add_action( 'woocommerce_add_to_cart', array( __CLASS__, 'maybe_apply' ), 20, 0 );
		add_action( 'template_redirect', array( __CLASS__, 'maybe_apply_on_cart_pages' ) );
		add_action( 'woocommerce_removed_coupon', array( __CLASS__, 'remember_removed' ) );
	}

	/**
	 * Adds the script that keeps the code from the banner. It is printed inline in
	 * the head, so its listener is there before the banner (async) can answer, and
	 * it costs no extra request.
	 *
	 * @param array $settings The plugin settings.
	 */
	public static function enqueue_auto_apply( $settings ) {
		if ( ! self::enabled( $settings ) ) {
			return;
		}
		wp_register_script( self::HANDLE, false, array(), GOPAYLOCAL_VERSION, array( 'in_footer' => false ) );
		wp_enqueue_script( self::HANDLE );
		wp_add_inline_script( self::HANDLE, self::inline_script() );
	}

	/**
	 * The listener: keeps the visitor's code in a session cookie while a discount
	 * is offered (the banner's `gopaylocal:config` event), and clears it otherwise.
	 *
	 * @return string
	 */
	public static function inline_script() {
		$cookie = wp_json_encode( self::COOKIE );
		$path   = wp_json_encode( COOKIEPATH ? COOKIEPATH : '/' );
		return '(function () {'
			. 'var name = ' . $cookie . ', path = ' . $path . ';'
			. "var secure = window.location.protocol === 'https:' ? '; Secure' : '';"
			. "document.addEventListener('gopaylocal:config', function (event) {"
			. 'var detail = (event && event.detail) || {};'
			. "var code = detail.show && typeof detail.code === 'string' ? detail.code : '';"
			. 'if (code && /^[A-Za-z0-9_-]{1,64}$/.test(code)) {'
			. "document.cookie = name + '=' + encodeURIComponent(code) + '; path=' + path + '; SameSite=Lax' + secure;"
			. '} else {'
			. "document.cookie = name + '=; path=' + path + '; max-age=0; SameSite=Lax' + secure;"
			. '}'
			. '});'
			. '})();';
	}

	/**
	 * Applies the code on the cart and checkout pages.
	 */
	public static function maybe_apply_on_cart_pages() {
		if ( function_exists( 'is_cart' ) && ( is_cart() || is_checkout() ) ) {
			self::maybe_apply();
		}
	}

	/**
	 * Applies the visitor's code if the cart has items, no coupon is applied yet,
	 * the customer didn't remove this code, and the code is one GoPayLocal created.
	 */
	public static function maybe_apply() {
		if ( ! function_exists( 'WC' ) || ! WC()->cart || WC()->cart->is_empty() ) {
			return;
		}
		$code = self::code_from_cookie();
		if ( '' === $code ) {
			return;
		}
		if ( array() !== WC()->cart->get_applied_coupons() ) {
			return;
		}
		if ( in_array( $code, self::removed_codes(), true ) ) {
			return;
		}
		if ( ! self::is_gopaylocal_coupon( $code ) ) {
			return;
		}
		WC()->cart->apply_coupon( $code );
	}

	/**
	 * Remembers a code the customer removed, so it isn't applied again.
	 *
	 * @param string $code The coupon code removed from the cart.
	 */
	public static function remember_removed( $code ) {
		if ( ! function_exists( 'WC' ) || ! WC()->session ) {
			return;
		}
		$code    = wc_format_coupon_code( (string) $code );
		$removed = self::removed_codes();
		if ( ! in_array( $code, $removed, true ) ) {
			$removed[] = $code;
			WC()->session->set( self::REMOVED, array_slice( $removed, -20 ) );
		}
	}

	/**
	 * The code from the cookie, in WooCommerce's format, or ''.
	 *
	 * @return string
	 */
	private static function code_from_cookie() {
		if ( ! isset( $_COOKIE[ self::COOKIE ] ) ) {
			return '';
		}
		$code = sanitize_text_field( wp_unslash( $_COOKIE[ self::COOKIE ] ) );
		if ( 1 !== preg_match( self::CODE_PATTERN, $code ) ) {
			return '';
		}
		return wc_format_coupon_code( $code );
	}

	/**
	 * Codes the customer removed during this session.
	 *
	 * @return string[]
	 */
	private static function removed_codes() {
		if ( ! WC()->session ) {
			return array();
		}
		$removed = WC()->session->get( self::REMOVED, array() );
		return is_array( $removed ) ? array_map( 'strval', $removed ) : array();
	}

	/**
	 * True when the code is a coupon in this store that GoPayLocal created.
	 *
	 * @param string $code A coupon code.
	 * @return bool
	 */
	private static function is_gopaylocal_coupon( $code ) {
		$coupon = new WC_Coupon( $code );
		return $coupon->get_id() > 0 && 'true' === (string) $coupon->get_meta( 'gopaylocal' );
	}
}
