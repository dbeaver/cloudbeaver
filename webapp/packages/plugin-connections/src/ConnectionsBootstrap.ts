/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { ServerConfigurationFeatureGroupsService } from '@cloudbeaver/core-administration';
import { ConnectionTypeResource, FEATURE_GROUP_CONNECTIONS_ID } from '@cloudbeaver/core-connections';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';

import { FEATURE_RESET_CREDENTIALS_ON_TARGET_CHANGE_ID } from './FEATURE_RESET_CREDENTIALS_ON_TARGET_CHANGE_ID.js';
import { ConnectionDriverPropertiesTabService } from './ConnectionForm/DriverProperties/ConnectionDriverPropertiesTabService.js';
import { ConnectionFoldersService } from './NavNodes/ConnectionFoldersService.js';
import { ConnectionMenuService } from './ContextMenu/ConnectionMenuService.js';
import { ConnectionOptionsTabService } from './ConnectionForm/Options/ConnectionOptionsTabService.js';
import { ConnectionDetailsTabService } from './ConnectionForm/ConnectionDetails/ConnectionDetailsTabService.js';
import { AdvancedSettingsTabService } from './ConnectionForm/AdvancedSettings/AdvancedSettingsTabService.js';
import { InitializationSettingsTabService } from './ConnectionForm/InitializationSettings/InitializationSettingsTabService.js';
import { ConnectionOriginInfoTabService } from './ConnectionForm/OriginInfo/ConnectionOriginInfoTabService.js';
import { ConnectionsExplorerService } from './NavNodes/ConnectionsExplorerService.js';

@injectable(() => [
  ConnectionDriverPropertiesTabService,
  ConnectionFoldersService,
  ConnectionMenuService,
  ConnectionOptionsTabService,
  ConnectionDetailsTabService,
  AdvancedSettingsTabService,
  InitializationSettingsTabService,
  ConnectionOriginInfoTabService,
  ConnectionsExplorerService,
  ServerConfigurationFeatureGroupsService,
  ConnectionTypeResource,
])
export class ConnectionsBootstrap extends Bootstrap {
  constructor(
    private readonly connectionDriverPropertiesTabService: ConnectionDriverPropertiesTabService,
    private readonly connectionFoldersService: ConnectionFoldersService,
    private readonly connectionMenuService: ConnectionMenuService,
    private readonly connectionOptionsTabService: ConnectionOptionsTabService,
    private readonly connectionDetailsTabService: ConnectionDetailsTabService,
    private readonly advancedSettingsTabService: AdvancedSettingsTabService,
    private readonly initializationSettingsTabService: InitializationSettingsTabService,
    private readonly connectionOriginInfoTabService: ConnectionOriginInfoTabService,
    private readonly connectionsExplorerService: ConnectionsExplorerService,
    private readonly serverConfigurationFeatureGroupsService: ServerConfigurationFeatureGroupsService,
  ) {
    super();
  }

  override register(): void {
    this.connectionDriverPropertiesTabService.register();
    this.connectionFoldersService.register();
    this.connectionMenuService.register();
    this.connectionOptionsTabService.register();
    this.connectionDetailsTabService.register();
    this.advancedSettingsTabService.register();
    this.initializationSettingsTabService.register();
    this.connectionOriginInfoTabService.register();
    this.connectionsExplorerService.register();

    this.serverConfigurationFeatureGroupsService.assignFeaturesToGroup(FEATURE_GROUP_CONNECTIONS_ID, [FEATURE_RESET_CREDENTIALS_ON_TARGET_CHANGE_ID]);
  }

  override async load(): Promise<void> {}
}
