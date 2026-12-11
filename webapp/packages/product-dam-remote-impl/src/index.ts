/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import coreAdministration from '@cloudbeaver/core-administration/module';
import coreApp from '@cloudbeaver/core-app/module';
import coreAuthentication from '@cloudbeaver/core-authentication/module';
import coreBlocks from '@cloudbeaver/core-blocks/module';
import { bootstrap } from '@cloudbeaver/core-bootstrap';
import coreBrowser from '@cloudbeaver/core-browser/module';
import coreClientActivity from '@cloudbeaver/core-client-activity/module';
import coreConnections from '@cloudbeaver/core-connections/module';
import coreDialogs from '@cloudbeaver/core-dialogs/module';
import coreEvents from '@cloudbeaver/core-events/module';
import coreLocalization from '@cloudbeaver/core-localization/module';
import coreNavigationTree from '@cloudbeaver/core-navigation-tree/module';
import coreProduct from '@cloudbeaver/core-product/module';
import coreProjects from '@cloudbeaver/core-projects/module';
import coreRoot from '@cloudbeaver/core-root/module';
import coreRouting from '@cloudbeaver/core-routing/module';
import coreSdk from '@cloudbeaver/core-sdk/module';
import coreSessionActions from '@cloudbeaver/core-session-actions/module';
import coreSettings from '@cloudbeaver/core-settings/module';
import coreStorage from '@cloudbeaver/core-storage/module';
import coreTheming from '@cloudbeaver/core-theming/module';
import coreUi from '@cloudbeaver/core-ui/module';
import coreVersion from '@cloudbeaver/core-version/module';
import coreView from '@cloudbeaver/core-view/module';
import pluginAuthentication from '@cloudbeaver/plugin-authentication/module';
import pluginCodemirror6 from '@cloudbeaver/plugin-codemirror6/module';
import pluginConnections from '@cloudbeaver/plugin-connections/module';
import pluginDataGrid from '@cloudbeaver/plugin-data-grid/module';
import pluginDataSpreadsheet from '@cloudbeaver/plugin-data-spreadsheet-new/module';
import pluginDataViewer from '@cloudbeaver/plugin-data-viewer/module';
import pluginNavigationTabs from '@cloudbeaver/plugin-navigation-tabs/module';
import pluginNavigationTree from '@cloudbeaver/plugin-navigation-tree/module';
import pluginNetworkHandlers from '@cloudbeaver/plugin-network-handlers/module';
import pluginObjectViewer from '@cloudbeaver/plugin-object-viewer/module';
import pluginProjects from '@cloudbeaver/plugin-projects/module';
import pluginRoot from '@cloudbeaver/plugin-root/module';
import pluginSettingsMenu from '@cloudbeaver/plugin-settings-menu/module';
import pluginTheme from '@cloudbeaver/plugin-theme/module';
import pluginTopAppBar from '@cloudbeaver/plugin-top-app-bar/module';

bootstrap([
  coreRouting, // Load routing after all modules have registered their routes.
  coreBrowser,
  coreTheming,
  coreLocalization,
  coreBlocks,
  coreSettings,
  coreStorage,
  coreEvents,
  coreSdk,
  coreRoot,
  coreProduct,
  coreProjects,
  coreAuthentication,
  coreUi,
  coreView,
  coreVersion,
  coreConnections,
  coreAdministration, // Shared authentication and connection services, not the administration UI.
  coreDialogs,
  coreApp,
  coreClientActivity,
  coreNavigationTree,
  coreSessionActions,
  pluginAuthentication,
  pluginTheme,
  pluginProjects,
  pluginConnections,
  pluginNetworkHandlers,
  pluginNavigationTree,
  pluginNavigationTabs,
  pluginObjectViewer,
  pluginDataGrid,
  pluginDataViewer,
  pluginDataSpreadsheet,
  pluginCodemirror6,
  pluginTopAppBar,
  pluginSettingsMenu,
  pluginRoot,
]);
