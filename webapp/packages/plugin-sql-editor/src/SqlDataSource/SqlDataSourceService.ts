/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, makeObservable, runInAction } from 'mobx';

import {
  ConnectionExecutionContexts,
  ConnectionExecutionContextService,
  ConnectionInfoResource,
  createConnectionParam,
  getRealExecutionContextId,
  type IConnectionExecutionContext,
  type IConnectionExecutionContextInfo,
} from '@cloudbeaver/core-connections';
import { injectable } from '@cloudbeaver/core-di';
import { type ISyncExecutor, SyncExecutor } from '@cloudbeaver/core-executor';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { PromiseExecutor } from '@cloudbeaver/core-utils';

import type { ISqlEditorTabState } from '../ISqlEditorTabState.js';
import type { ISqlDataSource } from './ISqlDataSource.js';
import { MemorySqlDataSource } from './MemorySqlDataSource.js';
import type { QueryDataSource } from '../QueryDataSource.js';

export interface ISqlDataSourceOptions {
  name?: string;
  script?: string;
  executionContext?: IConnectionExecutionContextInfo;
  dataSourceState?: Record<string, any>;
}

type ISqlDataSourceFactory<TDataSource extends QueryDataSource> = (editorId: string, options?: ISqlDataSourceOptions) => ISqlDataSource<TDataSource>;

interface ISqlDataSourceFabric<TDataSource extends QueryDataSource> {
  key: string;
  getDataSource: ISqlDataSourceFactory<TDataSource>;
  onDestroy?: (dataSource: ISqlDataSource<TDataSource>, editorId: string) => Promise<void> | void;
  onUnload?: (dataSource: ISqlDataSource<TDataSource>, editorId: string) => Promise<void> | void;
  canDestroy?: (dataSource: ISqlDataSource<TDataSource>, editorId: string) => Promise<boolean> | boolean;
}

interface ISqlDataSourceProvider {
  provider: ISqlDataSourceFabric<any>;
  dataSource: ISqlDataSource;
  isActionActive: boolean;
  releaseExecutionContext: () => void;
  teardown?: Promise<void>;
}

type BeforeTeardown = (dataSource: ISqlDataSource | undefined) => Promise<void>;
type TeardownKind = 'Unload' | 'Destroy' | 'SilentDestroy' | 'Retire';

export interface ISQLDatasourceUpdateData {
  editorId: string;
  datasource: ISqlDataSource;
}

type ExecutionContextKey = Pick<IConnectionExecutionContextInfo, 'id' | 'projectId' | 'connectionId'>;
type ExecutionContextSource = Pick<ISqlDataSource, 'executionContext'>;

interface IExecutionContextEntry {
  binding?: ISqlDataSourceExecutionContext;
}

export interface ISqlDataSourceExecutionContext extends ExecutionContextKey {
  readonly session: EffectSession | undefined;
  readonly handle: IConnectionExecutionContext | undefined;
}

@injectable(() => [ConnectionExecutionContexts, ConnectionExecutionContextService, ConnectionInfoResource])
export class SqlDataSourceService {
  get dataSources(): [string, ISqlDataSource][] {
    return Array.from(this.providers, ([editorId, provider]) => [editorId, provider.dataSource]);
  }

  readonly onCreate: ISyncExecutor<[string, string]>;
  readonly onUpdate: ISyncExecutor<ISQLDatasourceUpdateData>;
  readonly dataSourceObservation = {
    getSnapshot: (): number => this.dataSourceRevision,
    subscribe: (listener: () => void): (() => void) => {
      const handleChange = () => listener();
      this.onDataSourceChange.addHandler(handleChange);

      return () => this.onDataSourceChange.removeHandler(handleChange);
    },
  };

  private dataSourceRevision = 0;
  private readonly onDataSourceChange = new SyncExecutor<string>();
  private readonly dataSourceProviders: Map<string, ISqlDataSourceFabric<any>>;
  private readonly providers: Map<string, ISqlDataSourceProvider>;
  private readonly pendingTeardowns = new Set<Promise<void>>();
  private retirement?: Promise<void>;
  private readonly executionContexts = new WeakMap<ExecutionContextSource, IExecutionContextEntry>();
  private readonly executionContextListeners = new WeakMap<ExecutionContextSource, Set<() => void>>();

  constructor(
    private readonly contexts: ConnectionExecutionContexts,
    private readonly connectionExecutionContextService: ConnectionExecutionContextService,
    private readonly connectionInfoResource?: ConnectionInfoResource,
  ) {
    this.dataSourceProviders = new Map();
    this.providers = new Map();
    this.onCreate = new SyncExecutor();
    this.onUpdate = new SyncExecutor();
    this.onCreate.next<ISQLDatasourceUpdateData>(this.onUpdate, ([editorId]) => ({
      editorId,
      datasource: this.get(editorId)!,
    }));

    this.register({
      key: MemorySqlDataSource.key,
      getDataSource: (editorId, options) => new MemorySqlDataSource(options?.name, options?.script, options?.executionContext),
    });

    makeObservable(this, {
      create: action,
      bindExecutionContext: action,
    });
  }

  get<TDataSource extends QueryDataSource>(editorId: string): ISqlDataSource<TDataSource> | undefined {
    return this.getDataSourceSnapshot<TDataSource>(editorId);
  }

  getDataSourceSnapshot<TDataSource extends QueryDataSource>(editorId: string): ISqlDataSource<TDataSource> | undefined {
    return this.providers.get(editorId)?.dataSource as ISqlDataSource<TDataSource> | undefined;
  }

  subscribeDataSource(editorId: string, listener: () => void): () => void {
    const handleChange = (id: string) => {
      if (id === editorId) {
        listener();
      }
    };

    this.onDataSourceChange.addHandler(handleChange);

    return () => this.onDataSourceChange.removeHandler(handleChange);
  }

  getExecutionContext(dataSource?: ExecutionContextSource): ISqlDataSourceExecutionContext | undefined {
    if (!dataSource) {
      return undefined;
    }

    const binding = this.executionContexts.get(dataSource)?.binding;
    const current = dataSource.executionContext;

    return binding && isSameContext(current, binding) ? binding : undefined;
  }

  subscribeExecutionContext(dataSource: ExecutionContextSource, listener: () => void): () => void {
    let listeners = this.executionContextListeners.get(dataSource);

    if (!listeners) {
      listeners = new Set();
      this.executionContextListeners.set(dataSource, listeners);
    }

    const subscription = () => listener();
    listeners.add(subscription);

    return () => listeners.delete(subscription);
  }

  bindExecutionContext(dataSource: ISqlDataSource, session: EffectSession, handle: IConnectionExecutionContext): boolean {
    const info = handle.context;
    const entry = this.executionContexts.get(dataSource);

    if (this.retirement || !entry || !info || this.contexts.current !== session || !isSameContext(dataSource.executionContext, info)) {
      return false;
    }

    const current = entry.binding;

    if (current?.handle !== handle || current?.session !== session) {
      entry.binding = { ...contextKey(info), session, handle };
      this.publishExecutionContextChange(dataSource);
    }

    return true;
  }

  findExecutionContext(info: IConnectionExecutionContextInfo): IConnectionExecutionContext | undefined {
    let match: IConnectionExecutionContext | undefined;

    for (const { dataSource } of this.providers.values()) {
      if (dataSource.executionContext !== info) {
        continue;
      }

      const handle = this.getExecutionContext(dataSource)?.handle;

      if (match && match !== handle) {
        return undefined;
      }

      match = handle;
    }

    return match;
  }

  create<TDataSource extends QueryDataSource>(state: ISqlEditorTabState, key: string, options?: ISqlDataSourceOptions): ISqlDataSource<TDataSource> {
    this.assertActive();

    const editorId = state.editorId;
    const provider = this.dataSourceProviders.get(key);

    if (!provider) {
      throw new Error(`SQL Data Source Provider with key (${key}) not found`);
    }

    let activeProvider = this.providers.get(editorId);

    if (activeProvider?.provider.key !== key || activeProvider.teardown) {
      if (activeProvider) {
        this.teardownProvider(editorId, 'Destroy', activeProvider).catch(console.error);
      }

      const dataSource = provider.getDataSource(editorId, options);
      activeProvider = {
        provider,
        dataSource,
        isActionActive: false,
        releaseExecutionContext: this.trackExecutionContext(dataSource),
      };

      dataSource.onUpdate.next<ISQLDatasourceUpdateData>(
        this.onUpdate,
        () => ({ editorId, datasource: dataSource }),
        () => this.get(editorId) === dataSource,
      );

      this.providers.set(editorId, activeProvider);

      try {
        state.datasourceKey = key;
        this.onCreate.execute([editorId, key]);
      } finally {
        if (this.providers.get(editorId) === activeProvider) {
          this.publishDataSourceChange(editorId);
        }
      }
    }

    return activeProvider.dataSource as unknown as ISqlDataSource<TDataSource>;
  }

  async executeAction<T>(editorId: string, action: (dataSource: ISqlDataSource) => Promise<T> | T, notFound: () => void): Promise<T | undefined> {
    if (this.retirement) {
      return;
    }

    const provider = this.providers.get(editorId);

    if (!provider) {
      notFound();
      return undefined;
    }

    if (provider.isActionActive) {
      return;
    }

    try {
      provider.isActionActive = true;
      return await action(provider.dataSource);
    } finally {
      provider.isActionActive = false;
    }
  }

  async canDestroy(editorId: string): Promise<boolean> {
    if (this.retirement) {
      return false;
    }

    const activeProvider = this.providers.get(editorId);

    return (await activeProvider?.provider.canDestroy?.(activeProvider.dataSource, editorId)) ?? true;
  }

  destroySilent(editorId: string, beforeTeardown?: BeforeTeardown): Promise<void> {
    return this.teardownProvider(editorId, 'SilentDestroy', this.providers.get(editorId), beforeTeardown);
  }

  destroy(editorId: string, beforeTeardown?: BeforeTeardown): Promise<void> {
    return this.teardownProvider(editorId, 'Destroy', this.providers.get(editorId), beforeTeardown);
  }

  unload(editorId: string, beforeTeardown?: BeforeTeardown): Promise<void> {
    return this.teardownProvider(editorId, 'Unload', this.providers.get(editorId), beforeTeardown);
  }

  register<TDataSource extends QueryDataSource>(dataSourceOptions: ISqlDataSourceFabric<TDataSource>): void {
    this.assertActive();

    if (this.dataSourceProviders.has(dataSourceOptions.key)) {
      throw new Error(`SQL Data Source with key (${dataSourceOptions.key}) already registered`);
    }

    this.dataSourceProviders.set(dataSourceOptions.key, dataSourceOptions);
  }

  retire(): Promise<void> {
    return (this.retirement ??= Promise.resolve().then(() => this.releaseOwnedDataSources()));
  }

  private assertActive(): void {
    if (this.retirement) {
      throw new Error('SQL datasource service has retired');
    }
  }

  private async releaseOwnedDataSources(): Promise<void> {
    const entered = await Promise.allSettled(this.pendingTeardowns);
    const remaining = await Promise.allSettled(Array.from(this.providers, ([editorId, entry]) => this.teardownProvider(editorId, 'Retire', entry)));

    this.onCreate.removeNext(this.onUpdate);
    this.dataSourceProviders.clear();

    const failures = [...entered, ...remaining].flatMap(result => (result.status === 'rejected' ? [result.reason] : []));

    if (failures.length > 0) {
      throw new AggregateError(failures, 'SQL datasource retirement failed');
    }
  }

  private teardownProvider(
    editorId: string,
    kind: TeardownKind,
    entry: ISqlDataSourceProvider | undefined,
    beforeTeardown?: BeforeTeardown,
  ): Promise<void> {
    if (this.retirement && kind !== 'Retire') {
      return entry?.teardown ?? Promise.resolve();
    }

    if (!entry) {
      return beforeTeardown?.(undefined) ?? Promise.resolve();
    }

    if (entry.teardown) {
      return entry.teardown;
    }

    const { promise, resolve, reject } = new PromiseExecutor<void>();
    entry.teardown = promise;
    this.pendingTeardowns.add(promise);
    void this.finishTeardown(editorId, kind, entry, beforeTeardown).then(
      () => {
        this.pendingTeardowns.delete(promise);
        resolve();
      },
      error => {
        this.pendingTeardowns.delete(promise);
        reject(error);
      },
    );

    return promise;
  }

  private async finishTeardown(editorId: string, kind: TeardownKind, entry: ISqlDataSourceProvider, beforeTeardown?: BeforeTeardown): Promise<void> {
    const { dataSource, provider } = entry;
    let completed = false;

    try {
      if (beforeTeardown) {
        await beforeTeardown(dataSource);
      }

      const current = this.providers.get(editorId);

      const callback = kind === 'Unload' ? 'onUnload' : 'onDestroy';

      if (kind !== 'Retire' && (kind === 'Unload' || current === entry || current?.provider !== provider)) {
        await provider[callback]?.(dataSource, editorId);
      }

      completed = true;
    } finally {
      if (completed || kind === 'SilentDestroy' || this.providers.get(editorId) !== entry) {
        try {
          try {
            dataSource.onUpdate.removeNext(this.onUpdate);
          } finally {
            try {
              entry.releaseExecutionContext();
            } finally {
              await dataSource.dispose();
            }
          }
        } finally {
          runInAction(() => {
            if (this.providers.get(editorId) === entry) {
              this.providers.delete(editorId);
              this.publishDataSourceChange(editorId);
            }
          });
        }
      } else {
        entry.teardown = undefined;
      }
    }
  }

  private publishDataSourceChange(editorId: string): void {
    this.dataSourceRevision++;
    this.onDataSourceChange.execute(editorId);
  }

  private trackExecutionContext(dataSource: ISqlDataSource): () => void {
    const entry: IExecutionContextEntry = {};
    this.executionContexts.set(dataSource, entry);

    let selection: ExecutionContextKey | undefined;
    let releaseAppearance: (() => void) | undefined;
    const isTracking = () => this.executionContexts.get(dataSource) === entry;
    const capture = action((key: ExecutionContextKey, session: EffectSession | undefined) => {
      if (this.retirement || !isTracking() || selection !== key || this.contexts.current !== session) {
        return;
      }

      releaseAppearance?.();
      releaseAppearance = undefined;

      if (isSameContext(entry.binding, key)) {
        return;
      }

      const handle = session && getRealExecutionContextId(key.id) ? this.connectionExecutionContextService.get(key.id, session) : undefined;
      entry.binding = { ...key, session, handle: isSameContext(handle?.context, key) ? handle : undefined };
      this.publishExecutionContextChange(dataSource);
    });

    const observeSelection = action(() => {
      if (this.retirement || !isTracking()) {
        return;
      }

      const current = dataSource.executionContext;
      const selected = dataSource.executionContextSelection ?? current;

      if (selected ? isSameContext(selection, selected) : !selection) {
        return;
      }

      releaseAppearance?.();
      releaseAppearance = undefined;

      const key = selected && contextKey(selected);
      selection = key;

      if (!key || isSameContext(entry.binding, key)) {
        return;
      }

      const session = this.contexts.current;

      if (isSameContext(current, key)) {
        capture(key, session);
      } else if (session) {
        releaseAppearance = this.connectionInfoResource?.subscribeConnectionAppearance(
          session,
          createConnectionParam(key.projectId, key.connectionId),
          () => {
            if (isSameContext(dataSource.executionContextSelection, key)) {
              capture(key, session);
            }
          },
        );
      }
    });

    observeSelection();

    const stopTracking = dataSource.subscribeExecutionContext
      ? dataSource.subscribeExecutionContext(observeSelection)
      : this.subscribeLegacyExecutionContext(dataSource, observeSelection);

    return () => {
      stopTracking();
      releaseAppearance?.();

      if (isTracking()) {
        this.executionContexts.delete(dataSource);
        this.publishExecutionContextChange(dataSource);
      }
    };
  }

  private subscribeLegacyExecutionContext(dataSource: ISqlDataSource, listener: () => void): () => void {
    dataSource.onUpdate.addHandler(listener);

    return () => dataSource.onUpdate.removeHandler(listener);
  }

  private publishExecutionContextChange(dataSource: ExecutionContextSource): void {
    const listeners = this.executionContextListeners.get(dataSource);

    if (!listeners) {
      return;
    }

    for (const listener of [...listeners]) {
      if (listeners.has(listener)) {
        try {
          listener();
        } catch (error) {
          console.error(error);
        }
      }
    }
  }
}

function contextKey({ id, projectId, connectionId }: ExecutionContextKey): ExecutionContextKey {
  return { id, projectId, connectionId };
}

function isSameContext(info: ExecutionContextKey | undefined, { id, projectId, connectionId }: ExecutionContextKey): boolean {
  return !!info && info.id === id && info.projectId === projectId && info.connectionId === connectionId;
}
