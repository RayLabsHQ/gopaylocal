<?php
/**
 * The Settings > GoPayLocal page.
 *
 * @package GoPayLocal
 */

defined( 'ABSPATH' ) || exit;

/**
 * Settings page, built on the Settings API.
 */
class GoPayLocal_Admin {

	const PAGE = 'gopaylocal';

	/**
	 * Registers the hooks.
	 */
	public static function init() {
		add_action( 'admin_menu', array( __CLASS__, 'add_page' ) );
		add_action( 'admin_init', array( __CLASS__, 'register' ) );
		add_filter( 'plugin_action_links_' . plugin_basename( GOPAYLOCAL_FILE ), array( __CLASS__, 'action_links' ) );
	}

	/**
	 * Adds the page under Settings.
	 */
	public static function add_page() {
		add_options_page(
			__( 'GoPayLocal', 'gopaylocal' ),
			__( 'GoPayLocal', 'gopaylocal' ),
			'manage_options',
			self::PAGE,
			array( __CLASS__, 'render_page' )
		);
	}

	/**
	 * Adds a Settings link on the Plugins screen.
	 *
	 * @param string[] $links The plugin's action links.
	 * @return string[]
	 */
	public static function action_links( $links ) {
		$url = admin_url( 'options-general.php?page=' . self::PAGE );
		array_unshift( $links, '<a href="' . esc_url( $url ) . '">' . esc_html__( 'Settings', 'gopaylocal' ) . '</a>' );
		return $links;
	}

	/**
	 * Registers the option, the sections and the fields.
	 */
	public static function register() {
		register_setting(
			self::PAGE,
			GoPayLocal_Options::OPTION,
			array(
				'type'              => 'array',
				'sanitize_callback' => array( __CLASS__, 'sanitize' ),
				'default'           => array(),
			)
		);

		add_settings_section( 'gopaylocal_banner', __( 'Banner', 'gopaylocal' ), array( __CLASS__, 'render_banner_intro' ), self::PAGE );
		add_settings_field( 'public_key', __( 'Public key', 'gopaylocal' ), array( __CLASS__, 'render_public_key' ), self::PAGE, 'gopaylocal_banner', array( 'label_for' => 'gopaylocal-public-key' ) );
		add_settings_field( 'product_id', __( 'Product id', 'gopaylocal' ), array( __CLASS__, 'render_product_id' ), self::PAGE, 'gopaylocal_banner', array( 'label_for' => 'gopaylocal-product-id' ) );
		add_settings_field( 'no_storage', __( 'Browser storage', 'gopaylocal' ), array( __CLASS__, 'render_no_storage' ), self::PAGE, 'gopaylocal_banner' );

		if ( class_exists( 'WooCommerce' ) ) {
			add_settings_section( 'gopaylocal_woocommerce', __( 'WooCommerce', 'gopaylocal' ), array( __CLASS__, 'render_woocommerce_intro' ), self::PAGE );
			add_settings_field( 'auto_apply', __( 'Apply the code', 'gopaylocal' ), array( __CLASS__, 'render_auto_apply' ), self::PAGE, 'gopaylocal_woocommerce' );
		}

		add_settings_section( 'gopaylocal_advanced', __( 'Self-hosted GoPayLocal', 'gopaylocal' ), '__return_false', self::PAGE );
		add_settings_field( 'api_base', __( 'API address', 'gopaylocal' ), array( __CLASS__, 'render_api_base' ), self::PAGE, 'gopaylocal_advanced', array( 'label_for' => 'gopaylocal-api-base' ) );
	}

	/**
	 * Checks what was entered. An invalid value keeps the one saved before and
	 * says why.
	 *
	 * @param mixed $input The submitted values.
	 * @return array
	 */
	public static function sanitize( $input ) {
		$input    = is_array( $input ) ? $input : array();
		$previous = GoPayLocal_Options::get();
		$clean    = $previous;

		$key = isset( $input['public_key'] ) ? trim( sanitize_text_field( $input['public_key'] ) ) : '';
		if ( GoPayLocal_Options::is_secret_key( $key ) ) {
			add_settings_error( GoPayLocal_Options::OPTION, 'secret_key', __( 'That is a secret key (gpl_sk_). Never put it in a website: revoke it in the GoPayLocal dashboard, then enter your public key (gpl_pk_) here.', 'gopaylocal' ) );
		} elseif ( '' === $key || 1 === preg_match( GoPayLocal_Options::PUBLIC_KEY_PATTERN, $key ) ) {
			$clean['public_key'] = $key;
		} else {
			add_settings_error( GoPayLocal_Options::OPTION, 'public_key', __( 'That isn’t a public key. Copy it from API keys in the GoPayLocal dashboard: it starts with gpl_pk_.', 'gopaylocal' ) );
		}

		$product = isset( $input['product_id'] ) ? trim( sanitize_text_field( $input['product_id'] ) ) : '';
		if ( '' === $product || 1 === preg_match( GoPayLocal_Options::PRODUCT_ID_PATTERN, $product ) ) {
			$clean['product_id'] = $product;
		} else {
			add_settings_error( GoPayLocal_Options::OPTION, 'product_id', __( 'That isn’t a product id. Use letters, digits, _ and - only, as the campaign page shows it.', 'gopaylocal' ) );
		}

		$clean['no_storage'] = ! empty( $input['no_storage'] );
		if ( class_exists( 'WooCommerce' ) ) {
			$clean['auto_apply'] = ! empty( $input['auto_apply'] );
		}

		$api_base = isset( $input['api_base'] ) ? GoPayLocal_Options::normalize_api_base( sanitize_text_field( $input['api_base'] ) ) : GoPayLocal_Options::DEFAULT_API_BASE;
		if ( '' === $api_base ) {
			add_settings_error( GoPayLocal_Options::OPTION, 'api_base', __( 'The API address must be an https:// address with no ? or # part.', 'gopaylocal' ) );
		} else {
			$clean['api_base'] = $api_base;
		}

		return $clean;
	}

	/**
	 * The page.
	 */
	public static function render_page() {
		if ( ! current_user_can( 'manage_options' ) ) {
			return;
		}
		?>
		<div class="wrap">
			<h1><?php echo esc_html( get_admin_page_title() ); ?></h1>
			<?php self::render_status(); ?>
			<form action="options.php" method="post">
				<?php
				settings_fields( self::PAGE );
				do_settings_sections( self::PAGE );
				submit_button();
				?>
			</form>
		</div>
		<?php
	}

	/**
	 * One line saying whether the banner is on.
	 */
	private static function render_status() {
		$settings = GoPayLocal_Options::get();
		if ( 1 === preg_match( GoPayLocal_Options::PUBLIC_KEY_PATTERN, $settings['public_key'] ) ) {
			echo '<p>' . esc_html__( 'The banner loads on every page of your site. Visitors see it when their country has a discount in an active campaign.', 'gopaylocal' ) . '</p>';
			return;
		}
		echo '<p>' . esc_html__( 'Enter your public key to turn the banner on.', 'gopaylocal' ) . '</p>';
	}

	/**
	 * Intro to the banner section.
	 */
	public static function render_banner_intro() {
		echo '<p>';
		printf(
			/* translators: %s: link to the GoPayLocal dashboard. */
			esc_html__( 'Your public key and product id are in the %s: the campaign page shows a snippet with both filled in.', 'gopaylocal' ),
			'<a href="https://app.gopaylocal.com" target="_blank" rel="noopener noreferrer">' . esc_html__( 'GoPayLocal dashboard', 'gopaylocal' ) . '</a>'
		);
		echo '</p>';
	}

	/**
	 * Public key field.
	 */
	public static function render_public_key() {
		$settings = GoPayLocal_Options::get();
		printf(
			'<input type="text" id="gopaylocal-public-key" name="%1$s[public_key]" value="%2$s" class="regular-text code" autocomplete="off" spellcheck="false" placeholder="gpl_pk_…" />',
			esc_attr( GoPayLocal_Options::OPTION ),
			esc_attr( $settings['public_key'] )
		);
		echo '<p class="description">' . esc_html__( 'Starts with gpl_pk_. It is safe in a page. Never use a secret key (gpl_sk_) here.', 'gopaylocal' ) . '</p>';
	}

	/**
	 * Product id field.
	 */
	public static function render_product_id() {
		$settings = GoPayLocal_Options::get();
		printf(
			'<input type="text" id="gopaylocal-product-id" name="%1$s[product_id]" value="%2$s" class="regular-text code" autocomplete="off" spellcheck="false" />',
			esc_attr( GoPayLocal_Options::OPTION ),
			esc_attr( $settings['product_id'] )
		);
		echo '<p class="description">' . esc_html__( 'The product this site sells. Leave it empty if you have one product: the banner then shows the campaign of your newest active product.', 'gopaylocal' ) . '</p>';
	}

	/**
	 * Browser storage checkbox.
	 */
	public static function render_no_storage() {
		$settings = GoPayLocal_Options::get();
		printf(
			'<label><input type="checkbox" name="%1$s[no_storage]" value="1" %2$s /> %3$s</label>',
			esc_attr( GoPayLocal_Options::OPTION ),
			checked( $settings['no_storage'], true, false ),
			esc_html__( 'Store nothing in visitors’ browsers', 'gopaylocal' )
		);
		$description = __( 'No cached answer, no remembered dismissal and no A/B visitor id. The banner then asks the API on every page view.', 'gopaylocal' );
		if ( class_exists( 'WooCommerce' ) ) {
			$description .= ' ' . __( 'It also turns off applying the code in the cart, which keeps the code in a cookie.', 'gopaylocal' );
		}
		echo '<p class="description">' . esc_html( $description ) . '</p>';
	}

	/**
	 * Intro to the WooCommerce section: what connecting the store does, and
	 * the two store settings GoPayLocal needs.
	 */
	public static function render_woocommerce_intro() {
		$create_key = admin_url( 'admin.php?page=wc-settings&tab=advanced&section=keys&create-key=1' );
		echo '<p>';
		printf(
			/* translators: 1: the store's address, 2: link to create a WooCommerce REST API key, 3: link to the WooCommerce integration docs. */
			esc_html__( 'For the banner to show a code, GoPayLocal creates the coupons in this store. Connect it in the GoPayLocal dashboard under Integrations > WooCommerce, with the store address %1$s and a %2$s (Read/Write, for an administrator). %3$s', 'gopaylocal' ),
			'<code>' . esc_html( untrailingslashit( home_url() ) ) . '</code>',
			'<a href="' . esc_url( $create_key ) . '">' . esc_html__( 'new REST API key', 'gopaylocal' ) . '</a>',
			'<a href="https://docs.gopaylocal.com/integrations/woocommerce/" target="_blank" rel="noopener noreferrer">' . esc_html__( 'How it works', 'gopaylocal' ) . '</a>'
		);
		echo '</p>';

		$problems = array();
		if ( 'https' !== wp_parse_url( home_url(), PHP_URL_SCHEME ) ) {
			$problems[] = __( 'The store address isn’t https://. WooCommerce accepts the key only over HTTPS.', 'gopaylocal' );
		}
		if ( '' === (string) get_option( 'permalink_structure' ) ) {
			$problems[] = __( 'Permalinks are set to Plain. WooCommerce’s REST API needs any other choice in Settings > Permalinks.', 'gopaylocal' );
		}
		foreach ( $problems as $problem ) {
			echo '<div class="notice notice-warning inline"><p>' . esc_html( $problem ) . '</p></div>';
		}
	}

	/**
	 * Auto-apply checkbox.
	 */
	public static function render_auto_apply() {
		$settings = GoPayLocal_Options::get();
		printf(
			'<label><input type="checkbox" name="%1$s[auto_apply]" value="1" %2$s /> %3$s</label>',
			esc_attr( GoPayLocal_Options::OPTION ),
			checked( $settings['auto_apply'], true, false ),
			esc_html__( 'Apply the visitor’s code in the cart', 'gopaylocal' )
		);
		echo '<p class="description">' . esc_html__( 'When a visitor is offered a discount and puts something in the cart, their code is applied for them. Only coupons GoPayLocal created in this store are applied, never over a coupon the customer entered, and not again after the customer removes it.', 'gopaylocal' ) . '</p>';
	}

	/**
	 * API address field.
	 */
	public static function render_api_base() {
		$settings = GoPayLocal_Options::get();
		$value    = GoPayLocal_Options::DEFAULT_API_BASE === $settings['api_base'] ? '' : $settings['api_base'];
		printf(
			'<input type="url" id="gopaylocal-api-base" name="%1$s[api_base]" value="%2$s" class="regular-text code" placeholder="%3$s" />',
			esc_attr( GoPayLocal_Options::OPTION ),
			esc_attr( $value ),
			esc_attr( GoPayLocal_Options::DEFAULT_API_BASE )
		);
		echo '<p class="description">' . esc_html__( 'Only if you run GoPayLocal yourself. Leave it empty to use the hosted service.', 'gopaylocal' ) . '</p>';
	}
}
