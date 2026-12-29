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
import { CachedMapResource, type ResourceKey, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import { GraphQLService } from '@cloudbeaver/core-sdk';

import { getNavFilterMasks, type NavFilterMasks } from './NavNodeFilters.js';

@injectable(() => [GraphQLService, NavNodeInfoResource, NavTreeResource, UserInfoResource, ConnectionInfoResource])
export class NavSharedFiltersResource extends CachedMapResource<string, NavFilterMasks> {
  constructor(
    private readonly graphQLService: GraphQLService,
    navNodeInfoResource: NavNodeInfoResource,
    private readonly navTreeResource: NavTreeResource,
    userInfoResource: UserInfoResource,
    private readonly connectionInfoResource: ConnectionInfoResource,
  ) {
    super();

    navNodeInfoResource.outdateResource(this);
    navNodeInfoResource.deleteInResource(this);
    userInfoResource.onUserChange.addHandler(() => this.clear());
  }

  canEdit(nodePath: string): boolean {
    return !!this.connectionInfoResource.getConnectionForNode(nodePath)?.canEdit;
  }

  async applyFilters(nodePath: string, { include, exclude }: NavFilterMasks): Promise<void> {
    if (!this.canEdit(nodePath)) {
      throw new Error('Connection edit access is required to change navigator filters for all users');
    }

    await this.performUpdate(nodePath, undefined, async () => {
      await this.graphQLService.sdk.setNavSharedFolderFilter({ nodePath, include, exclude });
      await this.navTreeResource.refreshNode(nodePath);
    });
  }

  protected async loader(key: ResourceKey<string>): Promise<Map<string, NavFilterMasks>> {
    await ResourceKeyUtils.forEachAsync(this.aliases.transformToKey(key), async nodePath => {
      if (!this.canEdit(nodePath)) {
        this.set(nodePath, getNavFilterMasks());
        return;
      }

      const { navNodeInfo } = await this.graphQLService.sdk.getNavNodeSharedFilter({ nodePath });
      this.set(nodePath, getNavFilterMasks(navNodeInfo.filter));
    });

    return this.data;
  }

  protected validateKey(key: string): boolean {
    return typeof key === 'string';
  }
}
