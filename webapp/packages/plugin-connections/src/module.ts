/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from '@cloudbeaver/core-di';
import { PluginConnectionsSettingsService } from './PluginConnectionsSettingsService.js';
import { PublicConnectionFormService } from './PublicConnectionForm/PublicConnectionFormService.js';
import { ConnectionsExplorerBootstrap } from './NavNodes/ConnectionsExplorerBootstrap.js';
import { PluginBootstrap } from './PluginBootstrap.js';
import { ConnectionNavNodeService } from './NavNodes/ConnectionNavNodeService.js';
import { ConnectionFoldersBootstrap } from './NavNodes/ConnectionFoldersBootstrap.js';
import { LocaleService } from './LocaleService.js';
import { ConnectionMenuBootstrap } from './ContextMenu/ConnectionMenuBootstrap.js';
import { ConnectionOriginInfoTabService } from './ConnectionForm/OriginInfo/ConnectionOriginInfoTabService.js';
import { ConnectionOptionsTabService } from './ConnectionForm/Options/ConnectionOptionsTabService.js';
import { ConnectionDriverPropertiesTabService } from './ConnectionForm/DriverProperties/ConnectionDriverPropertiesTabService.js';
import { ConnectionFormService } from './ConnectionForm/ConnectionFormService.js';
import { ConnectionAuthService } from './ConnectionAuthService.js';
import { AdvancedSettingsTabService } from './ConnectionForm/AdvancedSettings/AdvancedSettingsTabService.js';
import { ConnectionDetailsTabService } from './ConnectionForm/ConnectionDetails/ConnectionDetailsTabService.js';
import { InitializationSettingsTabService } from './ConnectionForm/InitializationSettings/InitializationSettingsTabService.js';

export default Layer.module(
  ConnectionDriverPropertiesTabService,
  ConnectionFoldersBootstrap,
  ConnectionMenuBootstrap,
  ConnectionOptionsTabService,
  ConnectionDetailsTabService,
  AdvancedSettingsTabService,
  InitializationSettingsTabService,
  ConnectionOriginInfoTabService,
  ConnectionsExplorerBootstrap,
  LocaleService,
  PluginBootstrap,
  ConnectionAuthService,
  PluginConnectionsSettingsService,
  ConnectionNavNodeService,
  PublicConnectionFormService,
  ConnectionFormService,
);
