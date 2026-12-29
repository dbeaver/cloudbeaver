/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { UserInfoResource } from '@cloudbeaver/core-authentication';
import { injectable } from '@cloudbeaver/core-di';
import { NavNodeInfoResource, NavTreeResource } from '@cloudbeaver/core-navigation-tree';
import { CachedMapResource, type ResourceKey, ResourceKeyUtils } from '@cloudbeaver/core-resource';

import { getNavFilterMasks, type NavFilterMasks } from './NavNodeFilters.js';

@injectable(() => [NavNodeInfoResource, NavTreeResource, UserInfoResource])
export class NavPrivateFiltersResource extends CachedMapResource<string, NavFilterMasks> {
  constructor(
    private readonly navNodeInfoResource: NavNodeInfoResource,
    private readonly navTreeResource: NavTreeResource,
    userInfoResource: UserInfoResource,
  ) {
    super();

    navNodeInfoResource.outdateResource(this);
    navNodeInfoResource.deleteInResource(this);
    userInfoResource.onUserChange.addHandler(() => this.clear());
  }

  async applyFilters(nodePath: string, { include, exclude }: NavFilterMasks): Promise<void> {
    await this.performUpdate(nodePath, undefined, () => this.navTreeResource.setUserFilter(nodePath, include, exclude));
  }

  protected async loader(key: ResourceKey<string>): Promise<Map<string, NavFilterMasks>> {
    await ResourceKeyUtils.forEachAsync(this.aliases.transformToKey(key), async nodePath => {
      const filter = await this.navNodeInfoResource.loadUserFilter(nodePath);
      this.set(nodePath, getNavFilterMasks(filter));
    });

    return this.data;
  }

  protected validateKey(key: string): boolean {
    return typeof key === 'string';
  }
}
