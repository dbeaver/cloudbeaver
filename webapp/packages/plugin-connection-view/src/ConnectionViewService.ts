/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { ConnectionInfoResource, ConnectionNavigatorSettings, type IConnectionInfoParams } from '@cloudbeaver/core-connections';
import { injectable } from '@cloudbeaver/core-di';
import { NavNodeManagerService } from '@cloudbeaver/core-navigation-tree';
import { type NavigatorViewSettings } from '@cloudbeaver/core-root';

@injectable(() => [ConnectionInfoResource, NavNodeManagerService, ConnectionNavigatorSettings])
export class ConnectionViewService {
  constructor(
    private readonly connectionInfoResource: ConnectionInfoResource,
    private readonly navNodeManagerService: NavNodeManagerService,
    private readonly connectionNavigatorSettings: ConnectionNavigatorSettings,
  ) {}

  async changeConnectionView(connectionKey: IConnectionInfoParams, settings: NavigatorViewSettings): Promise<void> {
    const { view, isCurrent } = await this.connectionNavigatorSettings.update(connectionKey, { ...settings });

    if (settings.userSettings === false && view.navigatorSettings.userSettings) {
      return;
    }

    await this.syncNode(connectionKey, isCurrent);
  }

  async clearConnectionView(connectionKey: IConnectionInfoParams): Promise<void> {
    const { isCurrent } = await this.connectionNavigatorSettings.update(connectionKey, null);
    await this.syncNode(connectionKey, isCurrent);
  }

  async toggleSystemObjects(connectionKey: IConnectionInfoParams): Promise<void> {
    const { isCurrent } = await this.connectionNavigatorSettings.update(connectionKey, ({ navigatorSettings }) => ({
      ...navigatorSettings,
      userSettings: true,
      showSystemObjects: !navigatorSettings.showSystemObjects,
    }));

    await this.syncNode(connectionKey, isCurrent);
  }

  private async syncNode(connectionKey: IConnectionInfoParams, isCurrent: () => boolean) {
    const connection = isCurrent() ? this.connectionInfoResource.get(connectionKey) : undefined;

    if (connection?.nodePath && connection.connected) {
      await this.navNodeManagerService.refreshNode(connection.nodePath);
    }
  }
}
