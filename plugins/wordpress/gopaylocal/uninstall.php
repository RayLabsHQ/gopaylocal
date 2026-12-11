<?php
/**
 * Removes the plugin's settings when it is deleted.
 *
 * @package GoPayLocal
 */

defined( 'WP_UNINSTALL_PLUGIN' ) || exit;

delete_option( 'gopaylocal_settings' );
