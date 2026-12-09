/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';

import { UserDataRegistry, type UserDataService } from '../UserDataService.js';
import { ActiveUser, type UserInfoResource } from '../UserInfoResource.js';
import { UserConfigurationPersistence, type UserConfigurationStorage } from './UserConfigurationStorage.js';
import type { UserConfigurationStore } from './UserConfigurationStore.js';

export class UserConfigurationService {
  static readonly acquire = Effect.gen(function* acquireUserConfigurationLifecycle() {
    const user = yield* ActiveUser;
    const registry = yield* UserDataRegistry;
    const persistence = yield* UserConfigurationPersistence;
    const scope = yield* Effect.scope;

    return yield* Effect.cached(
      Effect.acquireRelease(
        Effect.gen(function* makeUserConfigurationService() {
          const userData = yield* registry.service;
          const storage = yield* persistence.storage;

          return new UserConfigurationService(user, userData, storage);
        }),
        configuration => Effect.sync(() => configuration.release()),
      ).pipe(Scope.provide(scope)),
    );
  });

  private readonly lifetime = new AbortController();
  private readonly onUserChanged = () => this.loadConfiguration().catch(console.error);
  private store: UserConfigurationStore | undefined;

  constructor(
    private readonly userInfoResource: UserInfoResource,
    private readonly userDataService: UserDataService,
    private readonly userConfigurationStorage: UserConfigurationStorage,
  ) {}

  register(): void {
    if (this.lifetime.signal.aborted) {
      return;
    }

    this.store = this.userDataService.registerStorage(this.userConfigurationStorage);
    this.userInfoResource.onUserChange.addPostHandler(this.onUserChanged);
  }

  private release(): void {
    this.lifetime.abort();
    this.userInfoResource.onUserChange.removePostHandler(this.onUserChanged);
    this.store?.stop();
    this.store = undefined;
  }

  private async loadConfiguration(): Promise<void> {
    this.store?.stop();

    if (this.userConfigurationStorage.isAvailable()) {
      await this.store?.load(this.lifetime.signal);
    }
  }
}

export class UserConfigurationLifecycle extends Context.Service<UserConfigurationLifecycle, Effect.Effect<UserConfigurationService>>()(
  '@cloudbeaver/core-authentication/UserConfigurationLifecycle',
) {
  static readonly layer = Layer.effect(UserConfigurationLifecycle, UserConfigurationService.acquire);
}
