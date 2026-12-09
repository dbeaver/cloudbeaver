/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { Executor, ExecutorInterrupter, type IExecutor } from '@cloudbeaver/core-executor';
import { type CachedDataResourceKey, CachedResource, getCachedDataResourceLoaderState } from '@cloudbeaver/core-resource';
import { type ServerConfigResource, ServerConfiguration } from '@cloudbeaver/core-root';
import type { ILoadableState } from '@cloudbeaver/core-utils';

import { ActiveUser, type UserInfoResource } from './UserInfoResource.js';

export class AppAuthService {
  static readonly acquire = Effect.gen(function* acquireAppAuthentication() {
    const config = yield* ServerConfiguration;
    const user = yield* ActiveUser;

    return yield* Effect.acquireRelease(
      Effect.sync(() => new AppAuthService(config, user)),
      service => Effect.sync(() => user.onDataUpdate.removeHandler(service.onUserUpdated)),
    );
  });

  get authenticated(): boolean {
    return this.serverConfigResource.configurationMode || this.userInfoResource.hasAccess();
  }

  get loaders(): ILoadableState[] {
    return [
      getCachedDataResourceLoaderState(this.userInfoResource, () => undefined),
      getCachedDataResourceLoaderState(this.serverConfigResource, () => undefined),
    ];
  }

  readonly auth: IExecutor<boolean>;
  private readonly onUserUpdated = () => this.authUser();

  constructor(
    private readonly serverConfigResource: ServerConfigResource,
    private readonly userInfoResource: UserInfoResource,
  ) {
    this.auth = new Executor();
    this.userInfoResource.onDataUpdate.addHandler(this.onUserUpdated);
  }

  requireAuthentication<T = CachedDataResourceKey<UserInfoResource>>(
    resource: CachedResource<any, any, T, any, any>,
    map?: (param: T | undefined) => T,
  ): this {
    this.subscribeAuthentication(resource, map);
    return this;
  }

  subscribeAuthentication<T>(resource: CachedResource<any, any, T, any, any>, map?: (param: T | undefined) => T): () => void {
    const stopPreload = resource.subscribePreload(this.userInfoResource, () => undefined);
    const stopGuard = resource.subscribeBeforeLoad(ExecutorInterrupter.interrupter(() => !this.authenticated));
    const stopOutdate = this.userInfoResource.subscribeOutdate(resource, map as any);
    return () => {
      stopOutdate();
      stopGuard();
      stopPreload();
    };
  }

  async isAuthNeeded(): Promise<boolean> {
    const config = await this.serverConfigResource.load();

    if (!config) {
      throw new Error("Can't configure Authentication");
    }

    await this.userInfoResource.load();

    return !this.serverConfigResource.configurationMode && !this.userInfoResource.hasAccess();
  }

  async authUser(): Promise<boolean> {
    const userInfo = await this.userInfoResource.load();

    const state = userInfo !== null;
    await this.auth.execute(state);

    return state;
  }
}

export class AppAuthentication extends Context.Service<AppAuthentication, AppAuthService>()('@cloudbeaver/core-authentication/AppAuthentication') {
  static readonly layer = Layer.effect(AppAuthentication, AppAuthService.acquire);
}
