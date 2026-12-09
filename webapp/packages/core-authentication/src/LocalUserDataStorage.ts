/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { AppStorage, type StorageService } from '@cloudbeaver/core-storage';

import type { IUserDataStorage } from './IUserDataStorage.js';
import { UserDataStore } from './UserDataStore.js';

export class LocalUserDataStorage implements IUserDataStorage {
  constructor(private readonly storageService: StorageService) {}

  isAvailable(): boolean {
    return true;
  }

  createStore(getUserId: () => string): UserDataStore {
    const store = new UserDataStore(getUserId);
    this.storageService.registerSettings('user_data', store.data, () => new Map());

    return store;
  }
}

export class LocalUserStorage extends Context.Service<LocalUserStorage, { readonly service: Effect.Effect<LocalUserDataStorage> }>()(
  '@cloudbeaver/core-authentication/LocalUserStorage',
) {
  static readonly layer = Layer.effect(
    LocalUserStorage,
    Effect.gen(function* makeLocalUserStorage() {
      const storage = yield* AppStorage;
      const service = yield* Effect.cached(Effect.map(storage.service, service => new LocalUserDataStorage(service)));

      return LocalUserStorage.of({ service });
    }),
  );
}
