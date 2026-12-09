/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import type { IUserDataStorage } from './IUserDataStorage.js';
import { type LocalUserDataStorage, LocalUserStorage } from './LocalUserDataStorage.js';
import type { UserDataStore } from './UserDataStore.js';
import { ActiveUser, type UserInfoResource } from './UserInfoResource.js';

export class UserDataService {
  private readonly stores: Map<IUserDataStorage, UserDataStore>;

  constructor(
    private readonly userInfoResource: UserInfoResource,
    private readonly localUserDataStorage: LocalUserDataStorage,
  ) {
    this.stores = new Map();
    this.registerStorage(this.localUserDataStorage);
  }

  getUserData<T extends Record<any, any>>(key: string, defaultValue: () => T, validate?: (data: T) => boolean): T {
    return this.withStorage(this.localUserDataStorage).getUserData(key, defaultValue, validate);
  }

  withStorage(requested: IUserDataStorage): UserDataStore {
    const storage = requested.isAvailable() ? requested : this.localUserDataStorage;

    return this.registerStorage(storage);
  }

  registerStorage<TStore extends UserDataStore>(storage: IUserDataStorage<TStore>): TStore {
    const existing = this.stores.get(storage);

    if (existing) {
      return existing as TStore;
    }

    const store = storage.createStore(() => this.userInfoResource.getId());
    this.stores.set(storage, store);

    return store;
  }
}

export class UserDataRegistry extends Context.Service<UserDataRegistry, { readonly service: Effect.Effect<UserDataService> }>()(
  '@cloudbeaver/core-authentication/UserDataRegistry',
) {
  static readonly layer = Layer.effect(
    UserDataRegistry,
    Effect.gen(function* makeUserData() {
      const user = yield* ActiveUser;
      const local = yield* LocalUserStorage;
      // The constructor registers the local store. Keep that registration at first use.
      const service = yield* Effect.cached(Effect.map(local.service, storage => new UserDataService(user, storage)));

      return UserDataRegistry.of({ service });
    }),
  );
}
