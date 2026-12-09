/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { ExecutorInterrupter } from '@cloudbeaver/core-executor';
import { CachedDataResource, type CachedResource } from '@cloudbeaver/core-resource';
import { type GraphQLService, GraphQLTransport } from '@cloudbeaver/core-sdk';

import { DataSynchronization, type DataSynchronizationService } from './DataSynchronization/DataSynchronizationService.js';
import { SessionData, type SessionDataResource } from './SessionDataResource.js';
import { SessionEvents } from './SessionEventSource.js';
import { SessionPermissionEventHandler } from './SessionPermissionEventHandler.js';
import { type SessionResource, SessionStateResource } from './SessionResource.js';

const PERMISSIONS_SYNC_LABEL = 'permissions';
const PERMISSIONS_SYNC_MESSAGE = 'app_root_event_permissions_changed_message';

export class SessionPermissionsResource extends CachedDataResource<Set<string>> {
  readonly releaseListeners: () => void;
  constructor(
    private readonly graphQLService: GraphQLService,
    ...dependencies:
      | [sessionData: SessionDataResource]
      | [
          synchronization: DataSynchronizationService,
          sessionData: SessionDataResource,
          session: SessionResource,
          events: SessionPermissionEventHandler,
        ]
  ) {
    super(() => new Set());

    const sessionData = dependencies.length === 1 ? dependencies[0] : dependencies[1];

    const stopSync = this.sync(
      sessionData,
      () => {},
      () => {},
    );

    let unsubscribe: (() => void) | undefined;
    if (dependencies.length === 4) {
      // Compatibility for direct construction; the application uses the scoped layer below.
      const [synchronization, , session, events] = dependencies;

      unsubscribe = events.onPermissionsUpdated(session, () => {
        synchronization.requestSynchronization(PERMISSIONS_SYNC_LABEL, PERMISSIONS_SYNC_MESSAGE).then(accepted => {
          if (accepted) {
            session.markOutdated();
          }
        });
      });
    }
    this.releaseListeners = () => {
      unsubscribe?.();
      stopSync();
    };
  }

  require(resource: CachedResource<any, any, any, any, any>, ...permissions: string[]): this {
    this.subscribeRequirement(resource, ...permissions);
    return this;
  }

  subscribeRequirement(resource: CachedResource<any, any, any, any, any>, ...permissions: string[]): () => void {
    const stopPreload = resource.subscribePreload(this, () => undefined);
    const stopGuard = resource.subscribeBeforeLoad(ExecutorInterrupter.interrupter(() => !this.has(...permissions)));

    return () => {
      stopGuard();
      stopPreload();
    };
  }

  has(...permissions: string[]): boolean {
    return !permissions.some(permission => !this.data.has(permission));
  }

  async hasAsync(id: string): Promise<boolean> {
    await this.load();
    return this.has(id);
  }

  protected async loader(): Promise<Set<string>> {
    const { permissions } = await this.graphQLService.sdk.sessionPermissions();

    this.data.clear();

    for (const permission of permissions) {
      this.data.add(permission);
    }

    return this.data;
  }
}

export class SessionPermissions extends Context.Service<SessionPermissions, SessionPermissionsResource>()(
  '@cloudbeaver/core-root/SessionPermissions',
) {
  static readonly layer = Layer.effect(
    SessionPermissions,
    Effect.gen(function* makeSessionPermissions() {
      const graphQL = yield* GraphQLTransport;
      const session = yield* SessionStateResource;
      const sessionData = yield* SessionData;
      const source = yield* SessionEvents;
      const synchronization = yield* DataSynchronization;
      const scope = yield* Effect.scope;
      const resource = yield* Effect.acquireRelease(
        Effect.sync(() => new SessionPermissionsResource(graphQL, sessionData)),
        resource => Effect.sync(resource.releaseListeners),
      );
      const handler = yield* Effect.acquireRelease(
        Effect.sync(() => new SessionPermissionEventHandler(source)),
        handler => Effect.sync(() => source.onInit.removeNext(handler.onInit)),
      );

      const synchronizePermissions = Effect.gen(function* synchronizePermissions() {
        const message = yield* synchronization.request(PERMISSIONS_SYNC_LABEL, PERMISSIONS_SYNC_MESSAGE);
        const accepted = yield* Effect.promise(() => message.resolver);

        if (accepted) {
          yield* Effect.sync(() => session.markOutdated());
        }
      });

      const synchronizeInScope = Effect.forkIn(synchronizePermissions, scope, { startImmediately: true });

      yield* Effect.acquireRelease(
        Effect.sync(() => handler.onPermissionsUpdated(session, () => Effect.runSync(synchronizeInScope))),
        unsubscribe => Effect.sync(unsubscribe),
      );

      return resource;
    }),
  );
}
