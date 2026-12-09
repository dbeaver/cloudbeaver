/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import type { IUserDataStorage } from '../IUserDataStorage.js';
import { type LocalUserDataStorage, LocalUserStorage } from '../LocalUserDataStorage.js';
import { UserDataRegistry, type UserDataService } from '../UserDataService.js';
import { ActiveUser, type UserInfoResource } from '../UserInfoResource.js';
import { UserConfigurationData, type UserConfigurationResource } from './UserConfigurationResource.js';
import { UserConfigurationStore } from './UserConfigurationStore.js';

export class UserConfigurationStorage implements IUserDataStorage<UserConfigurationStore> {
  constructor(
    private readonly userConfigurationResource: UserConfigurationResource,
    private readonly userInfoResource: UserInfoResource,
    private readonly userDataService: UserDataService,
    private readonly localUserDataStorage: LocalUserDataStorage,
  ) {}

  isAvailable(): boolean {
    return this.userInfoResource.isAuthenticated();
  }

  isLoaded(): boolean {
    return this.userConfigurationResource.isLoaded();
  }

  createStore(getUserId: () => string): UserConfigurationStore {
    return new UserConfigurationStore(
      getUserId,
      {
        load: () => this.userConfigurationResource.load(),
        save: data => this.userConfigurationResource.saveConfiguration(data),
      },
      this.userDataService.registerStorage(this.localUserDataStorage),
    );
  }
}

export class UserConfigurationPersistence extends Context.Service<
  UserConfigurationPersistence,
  { readonly storage: Effect.Effect<UserConfigurationStorage> }
>()('@cloudbeaver/core-authentication/UserConfigurationPersistence') {
  static readonly layer = Layer.effect(
    UserConfigurationPersistence,
    Effect.gen(function* makeUserConfigurationPersistence() {
      const configuration = yield* UserConfigurationData;
      const user = yield* ActiveUser;
      const registry = yield* UserDataRegistry;
      const local = yield* LocalUserStorage;
      const storage = yield* Effect.cached(
        Effect.gen(function* makeUserConfigurationStorage() {
          const resource = yield* configuration.resource;
          const userData = yield* registry.service;
          const localStorage = yield* local.service;

          return new UserConfigurationStorage(resource, user, userData, localStorage);
        }),
      );

      return UserConfigurationPersistence.of({ storage });
    }),
  );
}
