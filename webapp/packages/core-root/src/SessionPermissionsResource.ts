/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { ExecutorInterrupter, SyncExecutor } from '@cloudbeaver/core-executor';
import { CachedResourceParamKey, type CachedResource, type ResourceKey } from '@cloudbeaver/core-resource';

import { DataSynchronizationService } from './DataSynchronization/DataSynchronizationService.js';
import { ServerSessionBootstrap } from './Effect/compatibility/ServerSessionBootstrap.js';
import { SessionPermissionAccess } from './Effect/compatibility/SessionPermissionAccess.js';
import { SessionProjectionSuperseded } from './Effect/compatibility/errors/SessionProjectionSuperseded.js';
import { SessionDataResource } from './SessionDataResource.js';
import { ServerEventId } from './SessionEventSource.js';
import { SessionPermissionEventHandler } from './SessionPermissionEventHandler.js';

/** Compatibility gates and notifications for consumers still on the legacy executor. */
@injectable(() => [SessionPermissionAccess, ServerSessionBootstrap, DataSynchronizationService, SessionDataResource, SessionPermissionEventHandler])
export class SessionPermissionsResource {
  readonly onDataUpdate = new SyncExecutor<ResourceKey<void>>();
  readonly onDataOutdated = new SyncExecutor<ResourceKey<void>>();
  readonly onSessionChange = new SyncExecutor();

  constructor(
    private readonly access: SessionPermissionAccess,
    private readonly session: ServerSessionBootstrap,
    private readonly dataSynchronizationService: DataSynchronizationService,
    private readonly sessionDataResource: SessionDataResource,
    private readonly permissionEvents: SessionPermissionEventHandler,
  ) {}

  get data(): Set<string> {
    return new Set(this.access.snapshot?.grants);
  }

  has(...permissions: string[]): boolean {
    const snapshot = this.access.snapshot;

    return permissions.every(permission => snapshot?.grants.includes(permission));
  }

  hasSettled(...permissions: string[]): boolean {
    const snapshot = this.access.snapshot;

    return snapshot?.outdated === false && permissions.every(permission => snapshot.grants.includes(permission));
  }

  async hasAsync(permission: string): Promise<boolean> {
    const read = this.access.capture();
    await read.read();
    this.assertCurrent(read);

    return this.has(permission);
  }

  async load(_key?: void): Promise<Set<string>> {
    const read = this.access.capture();
    await read.read();
    this.assertCurrent(read);

    return this.data;
  }

  async refresh(_key?: void): Promise<Set<string>> {
    const read = this.access.capture(true);
    await read.read();
    this.assertCurrent(read);

    return this.data;
  }

  clear(): void {
    this.session.clearPermissions();
  }

  markOutdated(): void {
    this.session.invalidatePermissions();
  }

  require<TKey>(resource: CachedResource<any, any, TKey, any, any>, ...permissions: string[]): this {
    resource.before(async (_key, contexts) => {
      const read = this.access.capture();
      await read.read();
      this.assertCurrent(read);

      if (!this.has(...permissions)) {
        ExecutorInterrupter.interrupt(contexts);
      }
    });

    return this;
  }

  outdateResource<TKey>(resource: CachedResource<any, any, TKey, any, any>, map?: (key: ResourceKey<void>) => ResourceKey<TKey>): this {
    this.onDataOutdated.addHandler(key => resource.markOutdated(map ? map(key) : undefined));

    return this;
  }

  attachRefreshInvalidation(isCurrent: () => boolean): () => void {
    const invalidate = () => {
      if (isCurrent()) {
        this.markOutdated();
      }
    };
    this.sessionDataResource.onRefresh.addHandler(invalidate);

    return () => this.sessionDataResource.onRefresh.removeHandler(invalidate);
  }

  attachConsent(isCurrent: () => boolean): () => void {
    let attached = true;
    const active = () => attached && isCurrent();

    const stop = this.permissionEvents.onEvent(ServerEventId.CbSubjectPermissionsUpdated, () => {
      if (!active()) {
        return;
      }

      const synchronization = this.session.requestPermissionsSynchronization();
      this.dataSynchronizationService.requestSynchronization('permissions', 'app_root_event_permissions_changed_message').then(accepted => {
        if (!active()) {
          return;
        }

        if (accepted) {
          synchronization.approve();
        } else {
          synchronization.decline();
        }
      });
    });

    return () => {
      attached = false;
      stop();
    };
  }

  acceptSnapshot(): void {
    this.onDataUpdate.execute(CachedResourceParamKey);
  }

  acceptInvalidation(): void {
    this.onDataOutdated.execute(CachedResourceParamKey);
  }

  acceptSessionChange(): void {
    this.onSessionChange.execute();
    this.acceptInvalidation();
  }

  private assertCurrent(read: { isCurrent(): boolean }): void {
    if (!read.isCurrent()) {
      throw new SessionProjectionSuperseded({ incarnation: null });
    }
  }
}
