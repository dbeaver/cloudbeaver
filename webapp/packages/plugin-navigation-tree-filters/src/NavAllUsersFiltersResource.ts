/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { UserInfoResource } from '@cloudbeaver/core-authentication';
import { ConnectionInfoResource } from '@cloudbeaver/core-connections';
import { injectable } from '@cloudbeaver/core-di';
import { NavNodeInfoResource, NavTreeResource } from '@cloudbeaver/core-navigation-tree';
import { EAdminPermission, SessionPermissionsResource } from '@cloudbeaver/core-root';
import type { NavigatorNodeFilter } from '@cloudbeaver/core-sdk';

import type { NavFilterMasks } from './NavNodeFilters.js';
import { NavNodeFiltersResource } from './NavUserFiltersResource.js';

@injectable(() => [NavNodeInfoResource, NavTreeResource, UserInfoResource, ConnectionInfoResource, SessionPermissionsResource])
export class NavAllUsersFiltersResource extends NavNodeFiltersResource {
  constructor(
    navNodeInfoResource: NavNodeInfoResource,
    navTreeResource: NavTreeResource,
    userInfoResource: UserInfoResource,
    private readonly connectionInfoResource: ConnectionInfoResource,
    private readonly sessionPermissionsResource: SessionPermissionsResource,
  ) {
    super(navNodeInfoResource, navTreeResource, userInfoResource);

    this.preloadResource(sessionPermissionsResource, () => undefined);
    sessionPermissionsResource.onDataOutdated.addHandler(() => this.clear());
  }

  canEdit(nodePath: string): boolean {
    return this.sessionPermissionsResource.has(EAdminPermission.admin) && !!this.connectionInfoResource.getConnectionForNode(nodePath)?.canEdit;
  }

  protected loadFilter(nodePath: string): Promise<NavigatorNodeFilter | undefined> {
    return this.canEdit(nodePath) ? this.navNodeInfoResource.loadAllUsersFilter(nodePath) : Promise.resolve(undefined);
  }

  protected saveFilter(nodePath: string, { include, exclude }: NavFilterMasks): Promise<void> {
    if (!this.canEdit(nodePath)) {
      throw new Error('Connection edit access is required to change navigator filters for all users');
    }

    return this.navTreeResource.setAllUsersFilter(nodePath, include, exclude);
  }
}
