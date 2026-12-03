/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { ServerEventId, SessionEventSource, SessionEventTopic, type ISessionEvent } from '@cloudbeaver/core-root';
import type { WsNavigatorMetadataChangedEvent } from '@cloudbeaver/core-sdk';

import { NavNodeManagerService } from './NavNodeManagerService.js';

@injectable(() => [SessionEventSource, NavNodeManagerService])
export class NavMetadataRefreshBootstrap extends Bootstrap {
  private unsubscribe?: () => void;

  constructor(
    private readonly sessionEventSource: SessionEventSource,
    private readonly navNodeManagerService: NavNodeManagerService,
  ) {
    super();
  }

  override register(): void {
    const subscription = this.sessionEventSource
      .multiplex<ISessionEvent & WsNavigatorMetadataChangedEvent>(SessionEventTopic.CbNavigatorMetadata)
      .subscribe(event => {
        if (event.id === ServerEventId.CbNavigatorMetadataChanged) {
          void this.refresh(event.nodePaths);
        }
      });

    this.unsubscribe = () => subscription.unsubscribe();
  }

  override dispose(): void {
    this.unsubscribe?.();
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
