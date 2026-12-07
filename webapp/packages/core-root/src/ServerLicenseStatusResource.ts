/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { SyncExecutor } from '@cloudbeaver/core-executor';
import { CachedResourceParamKey, type CachedResource, type ResourceKey } from '@cloudbeaver/core-resource';
import type { ServerLicenseStatusFragment } from '@cloudbeaver/core-sdk';
import type { ILoadableState } from '@cloudbeaver/core-utils';
import { Cause } from 'effect';
import { createAtom } from 'mobx';

import { ServerLicenseBootstrap } from './Effect/compatibility/ServerLicenseBootstrap.js';
import { toLegacyServerLicense } from './Effect/compatibility/toLegacyServerLicense.js';

export type ServerLicenseStatus = ServerLicenseStatusFragment;
type Snapshot = NonNullable<ServerLicenseBootstrap['snapshot']>;

/** Compatibility view of the session-owned license. No resource data or scheduler is retained. */
@injectable(() => [ServerLicenseBootstrap])
export class ServerLicenseStatusResource {
  readonly onDataUpdate = new SyncExecutor<ResourceKey<void>>();
  readonly onDataOutdated = new SyncExecutor<ResourceKey<void>>();
  readonly onSessionChange = new SyncExecutor();
  private readonly observation = createAtom('Server license status');
  private readonly display = new WeakMap<NonNullable<Snapshot['value']>, ServerLicenseStatus>();

  constructor(private readonly license: ServerLicenseBootstrap) {}

  get data(): ServerLicenseStatus | null {
    const value = this.snapshot?.value;

    return value ? this.toDisplay(value) : null;
  }

  get licenseRequired(): boolean {
    return this.snapshot?.value?.licenseRequired ?? false;
  }

  get licenseValid(): boolean {
    return this.snapshot?.value?.licenseValid ?? false;
  }

  load(_key?: void): Promise<ServerLicenseStatus | null> {
    return this.read(false);
  }

  refresh(_key?: void): Promise<ServerLicenseStatus | null> {
    return this.read(true);
  }

  clear(): void {
    this.license.clear();
  }

  markOutdated(): void {
    this.license.invalidate();
  }

  captureInvalidation(): { isCurrent(): boolean; superseded(): Error; invalidate(): boolean } {
    const { isCurrent, superseded, invalidate } = this.license.capture();

    return { isCurrent, superseded, invalidate };
  }

  preload<TKey>(resource: CachedResource<any, any, TKey, any, any>): this {
    resource.before(async () => {
      await this.load();
    });

    return this;
  }

  outdateResource<TKey>(resource: CachedResource<any, any, TKey, any, any>, map?: (key: ResourceKey<void>) => ResourceKey<TKey>): this {
    this.onDataOutdated.addHandler(key => resource.markOutdated(map ? map(key) : undefined));

    return this;
  }

  loader(): ILoadableState {
    const snapshot = () => this.snapshot;

    return {
      get exception() {
        const current = snapshot();

        if (!current || current.needsRefresh || current.result._tag !== 'Failure' || current.result.waiting) {
          return null;
        }

        const cause = Cause.squash(current.result.cause);

        return cause instanceof Error ? cause : new Error(String(cause));
      },
      isError() {
        return this.exception !== null;
      },
      isLoaded: () => snapshot()?.value != null,
      isLoading: () => snapshot()?.result.waiting === true,
      isOutdated: () => snapshot()?.outdated ?? true,
      load: async () => {
        await this.load();
      },
      reload: async () => {
        await this.refresh();
      },
    };
  }

  acceptSnapshot(snapshot: Snapshot, previous: Snapshot | undefined): void {
    this.observation.reportChanged();

    if (previous && previous.epoch !== snapshot.epoch) {
      this.onSessionChange.execute();
    }

    if (snapshot.needsRefresh && previous?.revision !== snapshot.revision) {
      this.onDataOutdated.execute(CachedResourceParamKey);
    }

    if (snapshot.result._tag === 'Success' && !snapshot.result.waiting && !snapshot.needsRefresh && previous?.result !== snapshot.result) {
      this.onDataUpdate.execute(CachedResourceParamKey);
    }
  }

  acceptSessionChange(): void {
    this.observation.reportChanged();
    this.onSessionChange.execute();
    this.onDataOutdated.execute(CachedResourceParamKey);
  }

  private get snapshot(): Snapshot | null {
    this.observation.reportObserved();

    return this.license.snapshot;
  }

  private async read(refresh: boolean): Promise<ServerLicenseStatus | null> {
    const read = this.license.capture(refresh);
    const value = await read.run();

    if (!read.isAccepted()) {
      throw read.superseded();
    }

    return this.toDisplay(value);
  }

  private toDisplay(value: NonNullable<Snapshot['value']>): ServerLicenseStatus {
    let display = this.display.get(value);

    if (!display) {
      display = toLegacyServerLicense(value);
      this.display.set(value, display);
    }

    return display;
  }
}
