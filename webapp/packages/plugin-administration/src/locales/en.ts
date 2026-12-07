export default [
  ['administration_configuration_loading', 'Loading server configuration…'],
  ['administration_configuration_refreshing', 'Refreshing server configuration…'],
  ['administration_configuration_saving', 'Saving server configuration…'],
  ['administration_configuration_write_uncertain', 'The result of the previous write is unknown. It will not be repeated automatically.'],
  [
    'administration_configuration_partial_refresh_failed',
    'Some changes were saved, but synchronization failed. Retry to continue without repeating saved changes.',
  ],
  ['administration_configuration_load_failed', 'Could not load server configuration. Any previously loaded values are still displayed.'],
  ['administration_configuration_saved_refresh_failed', 'Configuration was saved, but refreshing it failed. Retry refreshing, not saving.'],
  ['administration_server_configuration_settings_connections', 'Connections'],
  ['administration_server_configuration_settings_ai', 'AI'],
  ['administration_server_configuration_settings_cloud', 'Cloud'],
  ['administration_server_configuration_settings_workspace', 'Workspace'],
  ['administration_server_configuration_tab_drivers', 'Drivers'],
  ['administration_server_configuration_save_confirmation_title', 'Server settings update'],
  ['administration_server_configuration_save_confirmation_message', 'You are about to change critical settings. Are you sure?'],

  ['administration_configuration_wizard_welcome', 'Welcome'],
  ['administration_configuration_wizard_welcome_step_description', 'Welcome to {alias:product_full_name}'],
  ['administration_configuration_wizard_welcome_title', 'Welcome to {alias:product_full_name}, cloud database management system'],
  [
    'administration_configuration_wizard_welcome_message',
    'The easy configuration wizard will guide you through several simple steps to set up the server. You will need to set server information and administrator credentials. You can set up additional server parameters once the easy configuration is completed.',
  ],
  [
    'administration_configuration_wizard_welcome_note',
    'Note: you will be able to change these configuration parameters later on the administration panel.',
  ],

  ['administration_configuration_wizard_configuration', 'Server Configuration'],
  ['administration_configuration_wizard_configuration_step_description', 'Main server configuration'],
  [
    'administration_configuration_wizard_configuration_description',
    'Configure the main server parameters. You can add more services after the setup is complete.',
  ],
  ['administration_configuration_wizard_configuration_password_warning', "Remember the administrator password. It can't be recovered automatically."],
  ['administration_configuration_wizard_configuration_save_error', 'Failed to save server configuration'],

  ['administration_configuration_tools_save_tooltip', 'Save configuration'],
  ['administration_configuration_tools_cancel_tooltip', 'Reset changes'],

  ['administration_configuration_wizard_configuration_secure_cookies', 'Force HTTPS mode'],
  [
    'administration_configuration_wizard_configuration_secure_cookies_description',
    'Enable force HTTPS to secure server-client communication. Recommended for production. Ensure your HTTPS proxy is properly configured for correct app functionality',
  ],
  [
    'administration_configuration_wizard_configuration_secure_cookies_warning',
    "The data won't be encrypted if forced HTTPS mode is disabled. This makes it vulnerable",
  ],
  ['administration_configuration_wizard_configuration_secure_cookies_docs', 'Server proxy configuration documentation'],
  ['administration_configuration_wizard_configuration_supported_hosts', 'Allowed Server URLs'],
  [
    'administration_configuration_wizard_configuration_supported_hosts_description',
    'You can specify multiple server URLs separated by a new line. An empty value means that all URLs are allowed. Access from the IP-addresses is always allowed.',
  ],
  [
    'administration_configuration_wizard_configuration_supported_hosts_warning',
    'You cannot remove your current domain ({arg:host}). Open the server configuration from another allowed domain or IP-address to remove this domain.',
  ],

  ['administration_configuration_wizard_configuration_server_info', 'Server Information'],
  ['administration_configuration_wizard_configuration_server_name', 'Server Name'],
  ['administration_configuration_wizard_configuration_server_url', 'Server URL'],
  ['administration_configuration_wizard_configuration_server_url_description', 'Global access server url'],
  ['administration_configuration_wizard_configuration_server_info_unsaved_title', 'Unsaved settings'],
  ['administration_configuration_wizard_configuration_server_info_unsaved_message', 'Settings can be saved on Server configuration page'],
  ['administration_configuration_wizard_configuration_server_info_unsaved_navigate', 'Open'],
  ['administration_configuration_wizard_configuration_server_session_lifetime', 'Session lifetime, min'],
  [
    'administration_configuration_wizard_configuration_server_session_lifetime_description',
    'Here you may specify the number of minutes that you wish the session to be allowed to remain idle before it expires',
  ],

  ['administration_configuration_wizard_configuration_plugins', 'Features'],
  ['administration_configuration_wizard_configuration_custom_connections', 'Enable private connections'],
  ['administration_configuration_wizard_configuration_custom_connections_description', 'Allows users to create private connections'],
  ['administration_configuration_wizard_configuration_navigation_tree_view', 'Navigator simple view'],
  [
    'administration_configuration_wizard_configuration_navigation_tree_view_description',
    "By default, all user's new connections will contain only basic information in navigation tree",
  ],

  ['administration_configuration_wizard_configuration_security', 'Security'],
  ['administration_configuration_wizard_configuration_security_admin_credentials', 'Save credentials'],
  [
    'administration_configuration_wizard_configuration_security_admin_credentials_description',
    'Allows to save credentials for pre-configured databases',
  ],
  ['administration_configuration_wizard_configuration_security_public_credentials', 'Save users credentials'],
  ['administration_configuration_wizard_configuration_security_public_credentials_description', 'Allows to save credentials for non-admin users'],
  ['administration_configuration_wizard_configuration_security_db_user_password_change', 'Allow database user password change'],
  [
    'administration_configuration_wizard_configuration_security_db_user_password_change_description',
    'Enables users to change the password of the user associated with a database connection',
  ],
  ['administration_configuration_wizard_configuration_navigator', 'Navigator'],
  ['administration_configuration_wizard_configuration_navigator_hide_folders', 'Hide Folders'],
  ['administration_configuration_wizard_configuration_navigator_hide_schemas', 'Hide Schemas'],
  ['administration_configuration_wizard_configuration_navigator_hide_virtual_model', 'Hide Virtual Model'],
  ['administration_configuration_wizard_configuration_navigator_merge_entities', 'Merge Entities'],
  ['administration_configuration_wizard_configuration_navigator_show_only_entities', 'Only Entities'],
  ['administration_configuration_wizard_configuration_navigator_show_system_objects', 'System Objects'],
  ['administration_configuration_wizard_configuration_navigator_show_utility_objects', 'Utility Objects'],

  ['administration_configuration_wizard_step_validation_message', 'Failed to proceed to the next step'],

  ['administration_configuration_wizard_finish', 'Confirmation'],
  ['administration_configuration_wizard_finish_step_description', 'Confirmation'],
  ['administration_configuration_wizard_finish_title', 'That is almost it.'],
  [
    'administration_configuration_wizard_finish_message',
    'Press the Finish button to complete the server configuration. You can return to the previous pages if you want to change or add something.\nWhen the configuration is completed all entered settings will be applied for your server. You will be redirected to the main page to start working.\nYou can always login to the system as administrator to change the server settings.',
  ],

  ['administration_disabled_drivers_title', 'Disabled drivers'],
  ['administration_disabled_drivers_search_placeholder', 'Search for the driver...'],
  [
    'administration_disabled_drivers_enable_unsafe_driver_message',
    'Enabling this database driver may allow access to files on the server where this application is running. This could potentially expose sensitive system files or other protected data.\n\nOnly proceed if you fully understand the implications and trust the database configuration. Unauthorized or improper use of this driver may lead to security risks.\n\nDo you want to enable the "{arg:driverName}" driver?',
  ],
];
