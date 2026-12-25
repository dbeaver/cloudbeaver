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
import type { NavigatorNodeFilter } from '@cloudbeaver/core-sdk';

import { getNavFilterMasks, hasNavFilters, type NavFilterMasks } from './NavNodeFilters.js';

export abstract class NavNodeFiltersResource extends CachedMapResource<string, NavFilterMasks> {
  constructor(
    protected readonly navNodeInfoResource: NavNodeInfoResource,
    protected readonly navTreeResource: NavTreeResource,
    userInfoResource: UserInfoResource,
  ) {
    super();

    navNodeInfoResource.outdateResource(this);
    navNodeInfoResource.deleteInResource(this);
    userInfoResource.onUserChange.addHandler(() => this.clear());
  }

  hasFilters(nodePath: string): boolean {
    return !this.isOutdated(nodePath) && hasNavFilters(this.get(nodePath));
  }

  async applyFilters(nodePath: string, masks: NavFilterMasks): Promise<void> {
    await this.performUpdate(nodePath, undefined, () => this.saveFilter(nodePath, masks));
  }

  protected async loader(key: ResourceKey<string>): Promise<Map<string, NavFilterMasks>> {
    await ResourceKeyUtils.forEachAsync(this.aliases.transformToKey(key), async nodePath => {
      this.set(nodePath, getNavFilterMasks(await this.loadFilter(nodePath)));
    });

    return this.data;
  }

  protected validateKey(key: string): boolean {
    return typeof key === 'string';
  }

  protected abstract loadFilter(nodePath: string): Promise<NavigatorNodeFilter | undefined>;
  protected abstract saveFilter(nodePath: string, masks: NavFilterMasks): Promise<void>;
}

@injectable(() => [NavNodeInfoResource, NavTreeResource, UserInfoResource])
export class NavUserFiltersResource extends NavNodeFiltersResource {
  protected loadFilter(nodePath: string): Promise<NavigatorNodeFilter | undefined> {
    return this.navNodeInfoResource.loadUserFilter(nodePath);
  }

  protected saveFilter(nodePath: string, { include, exclude }: NavFilterMasks): Promise<void> {
    return this.navTreeResource.setUserFilter(nodePath, include, exclude);
  }
}
