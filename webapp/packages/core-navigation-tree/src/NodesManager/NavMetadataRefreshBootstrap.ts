/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { Bootstrap } from '@cloudbeaver/core-di';
import { ServerEventId, type SessionResource, SessionStateResource, type Unsubscribe } from '@cloudbeaver/core-root';

import { type NavMetadataEventHandler, NavMetadataEvents } from './NavMetadataEventHandler.js';
import { type NavNodeManagerService, NavNodeManagement } from './NavNodeManagerService.js';

export class NavMetadataRefreshBootstrap extends Bootstrap {
  private readonly unsubscribe: Unsubscribe;

  constructor(
    navMetadataEventHandler: NavMetadataEventHandler,
    private readonly navNodeManagerService: NavNodeManagerService,
    sessionResource: SessionResource,
  ) {
    super();

    this.unsubscribe = navMetadataEventHandler.onEvent(
      ServerEventId.CbNavigatorMetadataChanged,
      event => this.refresh(event.nodePaths),
      undefined,
      sessionResource,
    );
  }

  protected override dispose(): void {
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

export class NavMetadataRefresh extends Context.Service<NavMetadataRefresh, Effect.Effect<NavMetadataRefreshBootstrap>>()(
  '@cloudbeaver/core-navigation-tree/NavMetadataRefresh',
) {
  static readonly layer = Layer.effect(
    NavMetadataRefresh,
    Effect.gen(function* makeNavMetadataRefresh() {
      const events = yield* NavMetadataEvents;
      const nodes = yield* NavNodeManagement;
      const session = yield* SessionStateResource;
      const scope = yield* Effect.scope;

      return yield* Effect.cached(
        Effect.acquireRelease(
          Effect.map(nodes, manager => new NavMetadataRefreshBootstrap(events, manager, session)),
          bootstrap => Effect.promise(() => bootstrap[Symbol.asyncDispose]()),
        ).pipe(Scope.provide(scope)),
      );
    }),
  );
}
