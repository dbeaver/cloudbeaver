/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { CachedDataResource } from '@cloudbeaver/core-resource';
import { EAdminPermission, type SessionPermissionsResource } from '@cloudbeaver/core-root';
import type { GraphQLService, IObjectPropertyInfo } from '@cloudbeaver/core-sdk';

export class SystemInformationResource extends CachedDataResource<IObjectPropertyInfo[]> {
  readonly releaseListeners: () => void;
  constructor(
    private readonly graphQLService: GraphQLService,
    sessionPermissionsResource: SessionPermissionsResource,
  ) {
    super(() => []);
    const stopRequirement = sessionPermissionsResource.subscribeRequirement(this, EAdminPermission.admin);
    const stopOutdate = sessionPermissionsResource.subscribeOutdate(this);
    this.releaseListeners = () => {
      stopOutdate();
      stopRequirement();
    };
  }

  protected async loader(): Promise<IObjectPropertyInfo[]> {
    const { info } = await this.graphQLService.sdk.getSystemInfo();
    return info;
  }
}
