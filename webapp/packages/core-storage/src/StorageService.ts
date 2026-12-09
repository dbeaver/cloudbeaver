/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { BrowserStorage, type LocalStorageSaveService, type LocalStorageType } from '@cloudbeaver/core-browser';
import type { ISyncExecutor } from '@cloudbeaver/core-executor';

export class StorageService {
  readonly onStorageChange: ISyncExecutor<LocalStorageType>;
  constructor(private readonly localStorageSaveService: LocalStorageSaveService) {
    this.onStorageChange = this.localStorageSaveService.onStorageChange;
  }

  /**
   * if autosaved value exits the settings object will be populated with this value
   * @param key
   * @param settings - observable object expected
   */
  registerSettings<T extends Record<any, any> | Map<any, any>>(
    storeId: string,
    store: T,
    defaultValue: () => T extends any ? T : never,
    remap?: (savedStore: T) => T,
    onUpdate?: () => void,
    storageType?: LocalStorageType,
  ): void {
    this.localStorageSaveService.withAutoSave(storeId, store, defaultValue, remap, onUpdate, storageType);
  }
}

export class AppStorage extends Context.Service<AppStorage, { readonly service: Effect.Effect<StorageService> }>()('@cloudbeaver/core-storage/AppStorage') {
  static readonly layer = Layer.effect(
    AppStorage,
    Effect.gen(function* makeAppStorage() {
      const browser = yield* BrowserStorage;
      const service = yield* Effect.cached(Effect.map(browser.service, storage => new StorageService(storage)));

      return AppStorage.of({ service });
    }),
  );
}
