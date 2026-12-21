/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { ConnectionNavigatorSettings, type IConnectionInfoParams } from '@cloudbeaver/core-connections';
import { injectable } from '@cloudbeaver/core-di';
import { NavNodeManagerService } from '@cloudbeaver/core-navigation-tree';
import { type NavigatorViewSettings } from '@cloudbeaver/core-root';

@injectable(() => [NavNodeManagerService, ConnectionNavigatorSettings])
export class ConnectionViewService {
  constructor(
    private readonly navNodeManagerService: NavNodeManagerService,
    private readonly connectionNavigatorSettings: ConnectionNavigatorSettings,
  ) {}

  async changeConnectionView(connectionKey: IConnectionInfoParams, settings: NavigatorViewSettings, draftCurrent?: () => boolean): Promise<void> {
    const { view, isCurrent, nodePath } = await this.connectionNavigatorSettings.update(connectionKey, { ...settings }, draftCurrent);

    if (settings.userSettings === false && view.navigatorSettings.userSettings) {
      return;
    }

    await this.syncNode(nodePath, isCurrent);
  }

  async clearConnectionView(connectionKey: IConnectionInfoParams): Promise<void> {
    const { isCurrent, nodePath } = await this.connectionNavigatorSettings.update(connectionKey, null);
    await this.syncNode(nodePath, isCurrent);
  }

  async toggleSystemObjects(connectionKey: IConnectionInfoParams): Promise<void> {
    const { isCurrent, nodePath } = await this.connectionNavigatorSettings.update(connectionKey, ({ navigatorSettings }) => ({
      ...navigatorSettings,
      userSettings: true,
      showSystemObjects: !navigatorSettings.showSystemObjects,
    }));

    await this.syncNode(nodePath, isCurrent);
  }

  private async syncNode(nodePath: string | undefined, isCurrent: () => boolean): Promise<void> {
    if (nodePath && isCurrent()) {
      await this.navNodeManagerService.refreshNode(nodePath);
    }
  }
}
