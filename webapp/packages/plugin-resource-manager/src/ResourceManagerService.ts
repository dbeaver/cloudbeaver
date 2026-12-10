/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { inject } from '@cloudbeaver/core-di';
import { computed, makeObservable } from 'mobx';

import { UserInfoResource } from '@cloudbeaver/core-authentication';
import type { ProjectInfo } from '@cloudbeaver/core-projects';
import { ServerConfigResource } from '@cloudbeaver/core-root';

export class ResourceManagerService {
  private readonly userInfoResource = inject(UserInfoResource);
  private readonly serverConfigResource = inject(ServerConfigResource);

  get enabled() {
    return !!this.serverConfigResource.data?.resourceManagerEnabled && this.userInfoResource.isAuthenticated();
  }

  constructor() {
    makeObservable(this, {
      enabled: computed,
    });
  }

  getRootFolder(project: ProjectInfo, resourceTypeId: string): string | undefined {
    const scriptType = project.resourceTypes.find(type => type.id === resourceTypeId);

    return this.serverConfigResource.distributed ? scriptType?.rootFolder : undefined;
  }
}
