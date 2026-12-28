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
import type { NavigatorNodeFilter } from '@cloudbeaver/core-sdk';

import type { NavFilterMasks } from './NavNodeFilters.js';
import { NavNodeFiltersResource } from './NavNodeFiltersResource.js';

@injectable(() => [NavNodeInfoResource, NavTreeResource, UserInfoResource])
export class NavUserFiltersResource extends NavNodeFiltersResource {
  protected loadFilter(nodePath: string): Promise<NavigatorNodeFilter | undefined> {
    return this.navNodeInfoResource.loadUserFilter(nodePath);
  }

  protected saveFilter(nodePath: string, { include, exclude }: NavFilterMasks): Promise<void> {
    return this.navTreeResource.setUserFilter(nodePath, include, exclude);
  }
}
