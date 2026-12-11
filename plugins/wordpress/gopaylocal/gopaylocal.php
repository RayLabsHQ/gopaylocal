<?php
/**
 * Plugin Name:       GoPayLocal
 * Plugin URI:        https://docs.gopaylocal.com/platforms/wordpress/
 * Description:       Shows each visitor the discount for their country (purchasing power parity pricing) and applies the code in the WooCommerce cart.
 * Version:           1.0.0
 * Requires at least: 6.3
 * Requires PHP:      7.4
 * Author:            RayLabs
 * Author URI:        https://gopaylocal.com
 * License:           MIT
 * License URI:       https://opensource.org/license/mit
 * Text Domain:       gopaylocal
 *
 * @package GoPayLocal
 */

defined( 'ABSPATH' ) || exit;

define( 'GOPAYLOCAL_VERSION', '1.0.0' );
define( 'GOPAYLOCAL_FILE', __FILE__ );

require_once __DIR__ . '/includes/class-gopaylocal-options.php';
require_once __DIR__ . '/includes/class-gopaylocal-banner.php';
require_once __DIR__ . '/includes/class-gopaylocal-woocommerce.php';

GoPayLocal_Banner::init();
GoPayLocal_WooCommerce::init();

if ( is_admin() ) {
	require_once __DIR__ . '/includes/class-gopaylocal-admin.php';
	GoPayLocal_Admin::init();
}
