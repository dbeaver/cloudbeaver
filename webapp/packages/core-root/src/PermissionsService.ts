/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { ExecutorInterrupter } from '@cloudbeaver/core-executor';
import type { CachedResource } from '@cloudbeaver/core-resource';

import { type ServerConfigResource, ServerConfiguration } from './ServerConfigResource.js';
import { ServerLicense, type ServerLicenseStatusResource } from './ServerLicenseStatusResource.js';
import { SessionPermissions, type SessionPermissionsResource } from './SessionPermissionsResource.js';

export enum EPermission {}

export class PermissionsService {
  get publicDisabled(): boolean {
    return (
      this.serverConfigResource.configurationMode ||
      (this.serverLicenseStatusResource?.licenseRequired && !this.serverLicenseStatusResource.licenseValid)
    );
  }

  constructor(
    private readonly sessionPermissionsResource: SessionPermissionsResource,
    private readonly serverConfigResource: ServerConfigResource,
    private readonly serverLicenseStatusResource: ServerLicenseStatusResource,
  ) {}

  requirePublic<T>(resource: CachedResource<any, any, T, any, any>, map?: (param: void) => T): this {
    this.subscribePublicRequirement(resource, map);
    return this;
  }

  subscribePublicRequirement<T>(resource: CachedResource<any, any, T, any, any>, map?: (param: void) => T): () => void {
    const stopPreload = resource.subscribePreload(this.serverLicenseStatusResource, () => undefined);
    const stopGuard = resource.subscribeBeforeLoad(ExecutorInterrupter.interrupter(() => this.publicDisabled));
    const stopOutdate = this.serverLicenseStatusResource.subscribeOutdate(resource, map as any);
    return () => {
      stopOutdate();
      stopGuard();
      stopPreload();
    };
  }

  has(id: string): boolean {
    return this.sessionPermissionsResource.has(id);
  }

  async hasAsync(id: string): Promise<boolean> {
    return this.sessionPermissionsResource.hasAsync(id);
  }

  async update(): Promise<void> {
    await this.sessionPermissionsResource.refresh();
  }
}

export class ApplicationPermissions extends Context.Service<
  ApplicationPermissions,
  {
    readonly legacy: PermissionsService;
    readonly publicDisabled: Effect.Effect<boolean>;
    readonly has: (permission: string) => Effect.Effect<boolean>;
    readonly loadAndCheck: (permission: string) => Effect.Effect<boolean, unknown>;
  }
>()('@cloudbeaver/core-root/ApplicationPermissions') {
  static readonly layer = Layer.effect(
    ApplicationPermissions,
    Effect.gen(function* makeApplicationPermissions() {
      const sessionPermissions = yield* SessionPermissions;
      const config = yield* ServerConfiguration;
      const license = yield* ServerLicense;
      const legacy = new PermissionsService(sessionPermissions, config, license);

      return ApplicationPermissions.of({
        legacy,
        publicDisabled: Effect.sync(() => legacy.publicDisabled),
        has: permission => Effect.sync(() => legacy.has(permission)),
        loadAndCheck: permission => Effect.tryPromise(() => legacy.hasAsync(permission)),
      });
    }),
  );
}
