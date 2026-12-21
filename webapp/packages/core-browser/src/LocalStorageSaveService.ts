/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { comparer, entries, type IReactionDisposer, keys, observable, ObservableMap, reaction, remove, runInAction, set, toJS } from 'mobx';

import { injectable } from '@cloudbeaver/core-di';
import { type ISyncExecutor, SyncExecutor } from '@cloudbeaver/core-executor';

import { IndexedDB, type IndexedDBTable } from './IndexedDB/IndexedDB.js';
import { IndexedDBService } from './IndexedDB/IndexedDBService.js';

interface ILocalStorageElement<T extends Record<any, any> | Map<any, any>> {
  storeId: string;
  store: T;
  defaultValue: () => T;
  remap?: (savedStore: T) => T;
  onUpdate?: () => void;
  setStorage(storage: Storage | LocalStorageIndexedDB): void;
  retire(): Promise<void>;
}

export type LocalStorageType = 'local' | 'session' | 'indexed';

export type StorageChangeSubscription = (listener: () => void) => () => void;

export interface IObservedStorageState<T> {
  snapshot: () => T;
  onApplied?: () => void;
}

const autoSaveDelay = 500;

interface IMessage {
  type: 'init' | 'respond';
}

@injectable(() => [IndexedDBService])
export class LocalStorageSaveService {
  get storage(): LocalStorageType {
    return this.storageType;
  }

  readonly onStorageChange: ISyncExecutor<LocalStorageType>;
  readonly onSettingsHydrated: ISyncExecutor<string>;

  private readonly broadcastChannel: BroadcastChannel;
  private readonly storages: Map<string, ILocalStorageElement<any>>;
  private storageType: LocalStorageType;
  private readonly indexedDBStore: LocalStorageIndexedDB;

  constructor(private readonly indexedDBService: IndexedDBService) {
    this.storageType = 'local';
    this.broadcastChannel = new BroadcastChannel('local-storage');
    this.storages = new Map();
    this.onStorageChange = new SyncExecutor();
    this.onSettingsHydrated = new SyncExecutor();
    this.indexedDBStore = new LocalStorageIndexedDB();
    this.indexedDBService.register(this.indexedDBStore);

    // this.broadcastChannel.addEventListener('message', event => {
    //   const message: IMessage = event.data;

    //   switch (message.type) {
    //     case 'init':
    //       if (this.storageType === 'local') {
    //         this.sendMessage({ type: 'respond' });
    //       }
    //       break;
    //     case 'respond':
    //       this.updateStorage('session');
    //       break;
    //   }
    // });
    // this.sendMessage({ type: 'init' });

    // window.addEventListener('storage', action(event => {
    //   if (this.storageType === 'session') {
    //     return;
    //   }

    //   if (event.key === null) {
    //     for (const storage of this.storages.values()) {
    //       storage.readState(true);
    //       storage.saveState();
    //     }
    //   } else {
    //     const storage = this.storages.get(event.key);

    //     if (storage) {
    //       storage.readState(false);
    //     }
    //   }
    //   this.onStorageChange.execute(this.storageType);
    // }));
  }

  async close(): Promise<void> {
    const bindings = [...this.storages.values()];
    this.storages.clear();
    this.broadcastChannel.close();

    try {
      const results = await Promise.allSettled(bindings.map(binding => binding.retire()));
      const failures = results.filter(result => result.status === 'rejected');

      if (failures.length) {
        throw new AggregateError(
          failures.map(result => result.reason),
          'Failed to close local storage',
        );
      }
    } finally {
      this.indexedDBStore.close();
    }
  }

  withAutoSave<T extends Record<any, any> | Map<any, any>>(
    storeId: string,
    store: T,
    defaultValue: () => T extends any ? T : never,
    remap?: (savedStore: T) => T,
    onUpdate?: () => void,
    storageType?: LocalStorageType,
  ): () => Promise<void> {
    return this.retainBinding(storeId, store, defaultValue, remap, onUpdate, storageType);
  }

  withObservedAutoSave<T extends Record<any, any> | Map<any, any>>(
    storeId: string,
    store: T,
    subscribe: StorageChangeSubscription,
    defaultValue: () => T,
    remap?: (savedStore: T) => T,
    state?: IObservedStorageState<T>,
  ): () => Promise<void> {
    return this.retainBinding(storeId, store, defaultValue, remap, undefined, undefined, subscribe, state);
  }

  private retainBinding<T extends Record<any, any> | Map<any, any>>(
    storeId: string,
    store: T,
    defaultValue: () => T,
    remap?: (savedStore: T) => T,
    onUpdate?: () => void,
    storageType?: LocalStorageType,
    subscribe?: StorageChangeSubscription,
    state?: IObservedStorageState<T>,
  ): () => Promise<void> {
    if (this.storages.has(storeId)) {
      return () => Promise.resolve();
    }

    const binding = new DataStorage(
      this.getStorage(storageType),
      storeId,
      store,
      defaultValue,
      remap,
      onUpdate,
      subscribe,
      () => this.onSettingsHydrated.execute(storeId),
      state,
    );

    this.storages.set(storeId, binding);
    binding.start();

    let closed: Promise<void> | undefined;

    return () => {
      if (closed) {
        return closed;
      }

      const { promise, resolve, reject } = Promise.withResolvers<void>();
      closed = promise;

      const release = () => {
        if (this.storages.get(storeId) === binding) {
          this.storages.delete(storeId);
        }
      };

      void binding.retire().finally(release).then(resolve, reject);

      return promise;
    };
  }

  updateStorage(storageType: LocalStorageType): void {
    if (this.storageType === storageType) {
      return;
    }

    this.storageType = storageType;

    if (this.storageType === 'local') {
      this.sendMessage({ type: 'respond' });
    }

    runInAction(() => {
      for (const storage of this.storages.values()) {
        storage.setStorage(this.getStorage());
      }
    });

    this.onStorageChange.execute(this.storageType);
  }

  private getStorage(storageType?: LocalStorageType): Storage | LocalStorageIndexedDB {
    const type = storageType ?? this.storageType;

    switch (type) {
      case 'local':
        return localStorage;
      case 'indexed':
        return this.indexedDBStore;
      default:
        return sessionStorage;
    }
  }

  private sendMessage(message: IMessage) {
    this.broadcastChannel.postMessage(message);
  }
}

interface ILocalStorageIndexedRecord {
  key: string;
  data: Map<any, any> | Record<any, any> | string;
}

class LocalStorageIndexedDB extends IndexedDB {
  values!: IndexedDBTable<ILocalStorageIndexedRecord>;

  constructor() {
    super('local-storage');
    this.version(1).stores({
      values: 'key',
    });
  }

  count(): Promise<number> {
    return this.values.count();
  }

  async clear(): Promise<void> {
    await this.values.clear();
  }

  async getItem(key: string): Promise<unknown | null> {
    const record = await this.values.get(key);

    return record?.data ?? null;
  }

  async removeItem(key: string): Promise<void> {
    await this.values.delete(key);
  }

  async setItem(key: string, data: any): Promise<void> {
    await this.values.put({ key, data });
  }
}

class DataStorage<T extends Record<any, any> | Map<any, any>> implements ILocalStorageElement<T> {
  private subscription: (() => void) | undefined;
  private revision = 0;
  private retired = false;
  private lastSnapshot: T | undefined;
  private readonly writes = new Set<Promise<void>>();

  constructor(
    private storage: Storage | LocalStorageIndexedDB,
    readonly storeId: string,
    readonly store: T,
    readonly defaultValue: () => T,
    readonly remap?: (savedStore: T) => T,
    readonly onUpdate?: () => void,
    private readonly observeChanges?: StorageChangeSubscription,
    private readonly onHydrated?: () => void,
    private readonly observedState?: IObservedStorageState<T>,
  ) {}

  start(): void {
    this.setStorage(this.storage);
  }

  setStorage(storage: Storage | LocalStorageIndexedDB): void {
    if (this.retired) {
      return;
    }

    this.storage = storage;
    this.lastSnapshot = undefined;
    this.unsubscribe();
    const revision = ++this.revision;

    void this.readState(storage, revision);
  }

  async retire(): Promise<void> {
    this.retired = true;

    try {
      this.unsubscribe();

      if (this.lastSnapshot !== undefined) {
        const current = this.snapshot();

        if (!comparer.structural(current, this.lastSnapshot)) {
          this.writeState(current, this.storage, () => true);
        }
      }
    } finally {
      await Promise.all(this.writes);
    }
  }

  private async readState(storage: Storage | LocalStorageIndexedDB, revision: number) {
    const current = () => !this.retired && this.revision === revision;

    try {
      const state = await storage.getItem(this.storeId);

      if (!current()) {
        return;
      }

      const nextState = state ? this.deserializeData(this.store, state, this.remap) : toJS(this.defaultValue());
      const nativeMap = this.observedState && this.store instanceof Map ? this.store : undefined;
      const parsed = nativeMap ? nextState : observable(nextState, undefined, { deep: true });

      if (!current()) {
        return;
      }

      if (nativeMap) {
        const incoming = parsed instanceof Map ? parsed : new Map(Object.entries(parsed));

        runInAction(() => {
          for (const key of nativeMap.keys()) {
            if (!incoming.has(key)) {
              nativeMap.delete(key);
            }
          }

          for (const [key, value] of incoming) {
            nativeMap.set(key, value);
          }

          this.observedState?.onApplied?.();
        });
      } else {
        const oldKeys = keys(this.store);
        const newKeys = keys(parsed);

        runInAction(() => {
          for (const oldKey of oldKeys) {
            if (!newKeys.includes(oldKey)) {
              remove(this.store, oldKey as any);
            }
          }

          for (const [key, value] of entries(parsed)) {
            set<T>(this.store, key, value);
          }

          this.observedState?.onApplied?.();
        });
      }

      if (current()) {
        this.subscribe(storage, current, true);

        if (current()) {
          this.onUpdate?.();
        }

        if (current()) {
          this.onHydrated?.();
        }
      }
    } catch (e: any) {
      if (current()) {
        if (!this.subscription) {
          this.subscribe(storage, current, false);
        }

        console.error('Error when parsing local storage value', e);
      }
    }
  }

  private writeState(snapshot: T, storage: Storage | LocalStorageIndexedDB, current: () => boolean): void {
    try {
      if (storage instanceof LocalStorageIndexedDB) {
        this.lastSnapshot = snapshot;
        const writing = storage.setItem(this.storeId, snapshot).catch(error => console.error('Error when saving local storage value', error));
        this.writes.add(writing);
        void writing.then(() => this.writes.delete(writing));
      } else {
        const data = this.serializeData(snapshot);

        if (current()) {
          this.lastSnapshot = snapshot;
          storage.setItem(this.storeId, data);
        }
      }
    } catch (e: any) {
      console.error('Error when saving local storage value', e);
    }
  }

  private subscribe(storage: Storage | LocalStorageIndexedDB, current: () => boolean, fireImmediately: boolean) {
    const unsubscribe = this.observeChanges
      ? this.subscribeToChanges(this.observeChanges, storage, current, fireImmediately)
      : this.subscribeToObservable(storage, current, fireImmediately);

    if (current()) {
      this.subscription = unsubscribe;
    } else {
      unsubscribe();
    }
  }

  private subscribeToChanges(
    observeChanges: StorageChangeSubscription,
    storage: Storage | LocalStorageIndexedDB,
    current: () => boolean,
    fireImmediately: boolean,
  ): () => void {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let queued = false;
    const save = () => {
      if (current()) {
        this.writeState(this.snapshot(), storage, current);
      }
    };

    const release = observeChanges(() => {
      if (queued || timer !== undefined || !current()) {
        return;
      }

      queued = true;
      queueMicrotask(() => {
        queued = false;

        if (current()) {
          timer = setTimeout(() => {
            timer = undefined;
            save();
          }, autoSaveDelay);
        }
      });
    });

    if (fireImmediately) {
      save();
    }

    return () => {
      release();
      clearTimeout(timer);
    };
  }

  private subscribeToObservable(storage: Storage | LocalStorageIndexedDB, current: () => boolean, fireImmediately: boolean): IReactionDisposer {
    return reaction(
      () => [toJS(this.store)] as const,
      ([store]) => {
        if (current()) {
          this.writeState(store, storage, current);
        }
      },
      {
        fireImmediately,
        delay: autoSaveDelay,
      },
    );
  }

  private unsubscribe() {
    this.subscription?.();
    this.subscription = undefined;
  }

  private snapshot(): T {
    return this.observedState ? this.observedState.snapshot() : toJS(this.store);
  }

  private deserializeData(store: any, data: any, remap?: (savedStore: any) => any): any {
    const isMap = store instanceof ObservableMap || (this.observedState && store instanceof Map);

    if (isMap) {
      data = this.parseMap(data);
    } else if (typeof data === 'string') {
      data = JSON.parse(data);
    }

    if (remap) {
      data = remap(data);
    }

    if (isMap) {
      data = Array.from((data as Map<any, any>).entries()).reduce<{
        [key: string]: any;
      }>((obj, [key, value]) => {
        obj[key] = value;
        return obj;
      }, {});
    }

    return data;
  }

  private serializeData(store: any): string {
    if (store instanceof Map) {
      return this.stringifyMap(store);
    }

    return JSON.stringify(store);
  }

  private stringifyMap(map: Map<any, any>): string {
    return JSON.stringify(Array.from(map.entries()));
  }

  private parseMap(data: string | Map<any, any>): Map<any, any> {
    if (typeof data === 'string') {
      return new Map(JSON.parse(data));
    }

    return data;
  }
}
