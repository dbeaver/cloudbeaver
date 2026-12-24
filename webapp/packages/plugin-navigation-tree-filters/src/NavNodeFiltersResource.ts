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
import { EAdminPermission, SessionPermissionsResource } from '@cloudbeaver/core-root';
import { GraphQLService } from '@cloudbeaver/core-sdk';

import { getFilterResetScopes, getNavFilterMasks, type INavFilterMasksByScope, type NavFilterMasks, type NavFilterScope } from './NavNodeFilters.js';

@injectable(() => [GraphQLService, NavNodeInfoResource, NavTreeResource, ConnectionInfoResource, SessionPermissionsResource, UserInfoResource])
export class NavNodeFiltersResource extends CachedMapResource<string, INavFilterMasksByScope> {
  constructor(
    private readonly graphQLService: GraphQLService,
    navNodeInfoResource: NavNodeInfoResource,
    private readonly navTreeResource: NavTreeResource,
    private readonly connectionInfoResource: ConnectionInfoResource,
    private readonly sessionPermissionsResource: SessionPermissionsResource,
    userInfoResource: UserInfoResource,
  ) {
    super();

    navNodeInfoResource.outdateResource(this);
    navNodeInfoResource.deleteInResource(this);
    this.preloadResource(sessionPermissionsResource, () => undefined);
    sessionPermissionsResource.onDataOutdated.addHandler(() => this.clear());
    userInfoResource.onUserChange.addHandler(() => this.clear());
  }

  canEditShared(nodePath: string): boolean {
    return this.sessionPermissionsResource.has(EAdminPermission.admin) && !!this.connectionInfoResource.getConnectionForNode(nodePath)?.canEdit;
  }

  getResetScopes(nodePath: string): NavFilterScope[] {
    const saved = this.isOutdated(nodePath) ? undefined : this.get(nodePath);
    return saved ? getFilterResetScopes(saved) : [];
  }

  async applyFilters(nodePath: string, scope: NavFilterScope, { include, exclude }: NavFilterMasks): Promise<void> {
    await this.performUpdate(nodePath, undefined, async () => {
      if (scope === 'user') {
        await this.navTreeResource.setFilter(nodePath, include, exclude);
        return;
      }

      if (!this.canEditShared(nodePath)) {
        throw new Error('Connection edit access is required to change shared navigator filters');
      }

      await this.graphQLService.sdk.navSetFolderFilter({ nodePath, include, exclude });
      await this.navTreeResource.refreshNode(nodePath);
    });
  }

  protected async loader(key: ResourceKey<string>): Promise<Map<string, INavFilterMasksByScope>> {
    await ResourceKeyUtils.forEachAsync(this.aliases.transformToKey(key), async nodePath => {
      const withShared = this.canEditShared(nodePath);
      const { navNodeInfo } = await this.graphQLService.sdk.getNavNodeFilters({ nodePath, withShared });
      this.set(nodePath, getNavFilterMasks(navNodeInfo, withShared));
    });

    return this.data;
  }

  protected validateKey(key: string): boolean {
    return typeof key === 'string';
  }
}
