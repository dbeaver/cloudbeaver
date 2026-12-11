/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, inject } from '@cloudbeaver/core-di';
import { ServerEventId, SessionResource, type Unsubscribe } from '@cloudbeaver/core-root';

import { NavMetadataEventHandler } from './NavMetadataEventHandler.js';
import { NavNodeManagerService } from './NavNodeManagerService.js';

export class NavMetadataRefreshBootstrap extends Bootstrap {
  private readonly navNodeManagerService = inject(NavNodeManagerService);

  private readonly unsubscribe: Unsubscribe;

  constructor() {
    super();
    const navMetadataEventHandler = inject(NavMetadataEventHandler);
    const sessionResource = inject(SessionResource);

    this.unsubscribe = navMetadataEventHandler.onEvent(
      ServerEventId.CbNavigatorMetadataChanged,
      event => this.refresh(event.nodePaths),
      undefined,
      sessionResource,
    );
  }

  override dispose(): void {
    this.unsubscribe();
    super.dispose();
  }

  private async refresh(paths: string[]): Promise<void> {
    for (const path of new Set(paths)) {
      try {
        await this.navNodeManagerService.refreshTree(path);
      } catch (error) {
        console.error('Failed to refresh navigator metadata', error);
      }
    }
  }
}
