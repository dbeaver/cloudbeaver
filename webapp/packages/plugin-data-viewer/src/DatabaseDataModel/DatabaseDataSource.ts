/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, makeObservable, observable, runInAction, toJS } from 'mobx';

import { withExternal, type IServiceProvider, type SingleServiceType } from '@cloudbeaver/core-di';
import { Executor, ExecutorInterrupter, type IExecutor, type ISyncExecutor, type ITask, SyncExecutor, Task } from '@cloudbeaver/core-executor';
import { ResultDataFormat } from '@cloudbeaver/core-sdk';

import { DatabasePersistedStateStore } from './DatabasePersistedStateStore.js';
import { DatabaseTaskStatus } from './DatabaseTaskStatus.js';
import { type CreateDatabaseDataActions, IDatabaseDataActions, type IResultActionLifetimes } from './IDatabaseDataActions.js';
import type { IDatabaseDataResult } from './IDatabaseDataResult.js';
import {
  DatabaseDataAccessMode,
  DatabaseDataFeature,
  DatabaseDataSourceOperation,
  IDatabaseDataSource,
  type IDatabaseDataSourceOperationEvent,
  type IDatabaseTaskStatusObservation,
  type IRequestInfo,
} from './IDatabaseDataSource.js';

export abstract class DatabaseDataSource<TOptions, TResult extends IDatabaseDataResult> implements IDatabaseDataSource<TOptions, TResult> {
  access: DatabaseDataAccessMode;
  dataFormat: ResultDataFormat;
  supportedDataFormats: ResultDataFormat[];
  constraintsAvailable: boolean;
  actions: IDatabaseDataActions<TOptions, TResult>;
  readonly resultActionLifetimes?: IResultActionLifetimes;
  results: TResult[];
  offset: number;
  count: number;
  prevOptions: Readonly<TOptions> | null;
  protected _options: TOptions | null;
  readonly persistedState: DatabasePersistedStateStore;
  requestInfo: IRequestInfo;
  error: Error | null;
  private readonly features: Set<DatabaseDataFeature | string>;

  get canCancel(): boolean {
    return this.taskForStatus?.cancellable ?? false;
  }

  get cancelled(): boolean {
    return this.taskForStatus?.cancelled ?? false;
  }

  protected get taskForStatus(): ITask<unknown> | null {
    const operation = this.activeOperation;

    return operation instanceof Task ? operation : null;
  }

  get options(): TOptions | null {
    return this._options;
  }

  readonly serviceProvider: IServiceProvider | undefined;
  readonly taskStatusObservation?: IDatabaseTaskStatusObservation;
  private readonly taskStatus?: DatabaseTaskStatus;
  protected disabled: boolean;
  private lastAction: () => Promise<void>;
  private outdated: boolean;
  private resultsGeneration = 0;
  private selectionGeneration = 0;
  private disposed = false;
  private saving = false;
  private readonly unconfirmedSaves = new WeakSet<object>();

  readonly onOperation: IExecutor<IDatabaseDataSourceOperationEvent>;
  readonly onResultsUpdate: ISyncExecutor<TResult[]>;
  private get activeOperation(): Promise<void> | null {
    return this.activeOperationStack[this.activeOperationStack.length - 1] ?? null;
  }
  private readonly activeOperationStack: Array<Promise<any>>;
  private readonly releaseActions: () => void | Promise<void>;
  private readonly resultActionListeners = new Set<() => void>();
  private resultActionNotificationQueued = false;

  constructor(serviceProvider: IServiceProvider | undefined, createActions?: CreateDatabaseDataActions<TOptions, TResult>) {
    this.serviceProvider = serviceProvider;

    if (createActions) {
      const owner = createActions(this);
      this.actions = owner.actions;
      this.releaseActions = owner.release;

      const getSnapshot = owner.getLifetime;

      if (getSnapshot) {
        this.resultActionLifetimes = {
          getSnapshot,
          subscribe: (resultId, listener) => this.subscribeResultActions(() => getSnapshot(resultId), listener),
        };
      }
    } else {
      if (!serviceProvider) {
        throw new Error('Missing database action composition');
      }

      const scope = serviceProvider.createScope();
      this.actions = scope.serviceProvider.getService(
        withExternal(IDatabaseDataActions).set(IDatabaseDataSource, this as unknown),
      ) as unknown as IDatabaseDataActions<TOptions, TResult>;

      this.releaseActions = () => scope[Symbol.dispose]?.();
    }

    this.access = DatabaseDataAccessMode.Default;
    this.results = [];
    this.activeOperationStack = [];

    if (this.resultActionLifetimes) {
      this.taskStatus = new DatabaseTaskStatus(
        () => this.taskForStatus,
        () => (this.isLoading === DatabaseDataSource.prototype.isLoading ? this.isLoading() : undefined),
      );

      this.taskStatusObservation = this.taskStatus;
    }

    this.offset = 0;
    this.count = 0;
    this.prevOptions = null;
    this._options = null;
    this.persistedState = new DatabasePersistedStateStore();
    this.disabled = false;
    this.outdated = true;
    this.constraintsAvailable = true;
    this.onResultsUpdate = new SyncExecutor();
    this.onOperation = new Executor();
    this.dataFormat = ResultDataFormat.Resultset;
    this.supportedDataFormats = [];
    this.features = new Set<DatabaseDataFeature>([DatabaseDataFeature.Database]);
    this.requestInfo = {
      originalQuery: '',
      fullQuery: '',
      requestDuration: 0,
      requestMessage: '',
      requestFilter: '',
      source: null,
    };

    this.error = null;
    this.lastAction = this.requestData.bind(this);

    const observableOperationStack =
      !this.taskStatus || this.isLoading !== DatabaseDataSource.prototype.isLoading || this.isLoadable !== DatabaseDataSource.prototype.isLoadable;

    makeObservable<DatabaseDataSource<TOptions, TResult>, 'disabled' | 'features' | 'activeOperationStack' | 'outdated' | '_options'>(this, {
      access: observable,
      dataFormat: observable,
      features: observable,
      supportedDataFormats: observable,
      results: observable,
      offset: observable,
      count: observable,
      prevOptions: observable,
      _options: observable,
      requestInfo: observable,
      error: observable.ref,
      disabled: observable,
      constraintsAvailable: observable.ref,
      outdated: observable.ref,
      activeOperationStack: observableOperationStack ? observable.shallow : false,
      setResults: action,
      setFeature: action,
      setSupportedDataFormats: action,
      resetData: action,
    });
  }

  tryGetAction<T>(resultIndex: number, action: SingleServiceType<T, any[]>): T | undefined;
  tryGetAction<T>(result: TResult, action: SingleServiceType<T, any[]>): T | undefined;
  tryGetAction<T>(resultIndex: number, action: SingleServiceType<unknown, unknown[]>, implementation: SingleServiceType<T, any[]>): T;
  tryGetAction<T>(result: TResult, action: SingleServiceType<unknown, unknown[]>, implementation: SingleServiceType<T, any[]>): T;
  tryGetAction<T>(resultIndex: number | TResult, action: SingleServiceType<T, any[]>, implementation?: SingleServiceType<unknown>): T | undefined {
    if (typeof resultIndex === 'number') {
      if (!this.hasResult(resultIndex)) {
        return undefined;
      }

      return this.actions.tryGet(this.results[resultIndex]!, action, implementation!) as T;
    }

    return this.actions.tryGet(resultIndex, action, implementation!) as T;
  }

  getAction<T>(resultIndex: number, action: SingleServiceType<T, any[]>): T;
  getAction<T>(result: TResult, action: SingleServiceType<T, any[]>): T;
  getAction<T>(resultIndex: number, action: SingleServiceType<unknown, unknown[]>, implementation: SingleServiceType<T, any[]>): T;
  getAction<T>(result: TResult, action: SingleServiceType<unknown, unknown[]>, implementation: SingleServiceType<T, any[]>): T;
  getAction<T>(resultIndex: number | TResult, action: SingleServiceType<T, any[]>, implementation?: SingleServiceType<unknown>): T {
    if (typeof resultIndex === 'number') {
      if (!this.hasResult(resultIndex)) {
        throw new Error('Result index out of range');
      }

      return this.actions.get(this.results[resultIndex]!, action, implementation!) as T;
    }

    return this.actions.get(resultIndex, action, implementation!) as T;
  }

  async cancel(): Promise<void> {
    if (this.activeOperation instanceof Task) {
      await this.activeOperation.cancel();
    }
  }

  hasResult(resultIndex: number): boolean {
    return resultIndex < this.results.length;
  }

  getResult(index: number): TResult | null {
    if (this.results.length > index) {
      return this.results[index]!;
    }

    return null;
  }

  getResults(): TResult[] {
    return this.results;
  }

  setOutdated(): this {
    this.outdated = true;
    return this;
  }

  setResults(results: TResult[]): this {
    this.publishResults(results);

    return this;
  }

  protected publishResults(results: TResult[]): boolean {
    const generation = ++this.resultsGeneration;
    results = observable(results);

    try {
      this.actions.updateResults(results);

      if (this.resultsGeneration !== generation) {
        return false;
      }

      this.onResultsUpdate.execute(results);

      if (this.resultsGeneration !== generation) {
        return false;
      }

      this.results = results;

      return true;
    } finally {
      this.queueResultActionNotification();
    }
  }

  isError(): boolean {
    return this.error !== null;
  }

  isOutdated(): boolean {
    return this.outdated;
  }

  isDataAvailable(offset: number, count: number): boolean {
    return this.offset <= offset && this.count >= count;
  }

  isLoadable(): boolean {
    return this.canAutoLoad() && !this.isLoading() && !this.disabled;
  }

  getLoadabilityForLoading(loading: boolean): boolean | undefined {
    return this.isLoadable === DatabaseDataSource.prototype.isLoadable ? this.canAutoLoad() && !loading && !this.disabled : undefined;
  }

  protected canAutoLoad(): boolean {
    return true;
  }

  isReadonly(resultIndex: number): boolean {
    return this.access === DatabaseDataAccessMode.Readonly || this.results.length > 1 || this.disabled;
  }

  isLoading(): boolean {
    return !!this.activeOperation;
  }

  isDisabled(resultIndex?: number): boolean {
    if (resultIndex === undefined) {
      return !this.results.length && this.error === null;
    }

    return this.hasResult(resultIndex) && !this.getResult(resultIndex)?.data && this.error === null;
  }

  setAccess(access: DatabaseDataAccessMode): this {
    this.access = access;
    return this;
  }

  setSlice(offset: number, count: number): this {
    this.offset = offset;
    this.count = count;

    return this;
  }

  setOptions(options: TOptions): this {
    this.invalidateSelection();
    this._options = options;

    return this;
  }

  loadPersistedState(state: Record<string, unknown>, mutate?: (write: () => void) => void): this {
    this.persistedState.setStore(state, mutate);
    this.onPersistedStateLoaded();

    return this;
  }

  protected onPersistedStateLoaded(): void {}

  setDataFormat(dataFormat: ResultDataFormat): this {
    this.dataFormat = dataFormat;
    return this;
  }

  setSupportedDataFormats(dataFormats: ResultDataFormat[]): this {
    this.supportedDataFormats = dataFormats;

    if (!this.supportedDataFormats.includes(this.dataFormat)) {
      this.dataFormat = dataFormats[0]!; // set's default format based on supported list, but maybe should be moved to separate method
    }

    return this;
  }

  setConstraintsAvailable(value: boolean): this {
    this.constraintsAvailable = value;
    return this;
  }

  setError(error: Error): this {
    this.error = error;
    return this;
  }

  setFeature(feature: DatabaseDataFeature | string): this {
    this.features.add(feature);
    return this;
  }

  hasFeature(feature: DatabaseDataFeature | string): boolean {
    return this.features.has(feature);
  }

  async retry(): Promise<void> {
    await this.lastAction();
  }

  runOperation<T>(task: () => Promise<T>): Promise<T | null> {
    return this.tryExecuteOperation(DatabaseDataSourceOperation.Task, task);
  }

  async requestData(mutation?: () => void): Promise<void> {
    const isSelected = this.captureSelection();
    await this.tryExecuteOperation<TResult[] | void>(DatabaseDataSourceOperation.Request, () => {
      if (!isSelected()) {
        return Promise.resolve();
      }

      this.lastAction = this.requestData.bind(this);

      mutation?.();

      return this.requestDataAction();
    });
  }

  async requestDataPortion(offset: number, count: number): Promise<void> {
    const isSelected = this.captureSelection();
    await this.tryExecuteOperation<TResult[] | void>(DatabaseDataSourceOperation.Request, () => {
      if (isSelected() && !this.isDataAvailable(offset, count)) {
        this.lastAction = this.requestDataPortion.bind(this, offset, count);

        this.setSlice(offset, count);

        return this.requestDataAction();
      }

      return Promise.resolve();
    });
  }

  async refreshData(): Promise<void> {
    const isSelected = this.captureSelection();
    await this.tryExecuteOperation<TResult[] | void>(DatabaseDataSourceOperation.Request, () => {
      if (!isSelected()) {
        return Promise.resolve();
      }

      this.lastAction = this.refreshData.bind(this);

      if (this.prevOptions) {
        this._options = toJS(this.prevOptions);
      }

      return this.requestDataAction();
    });
  }

  async saveData(): Promise<void> {
    if (this.saving || this.disposed) {
      return;
    }

    this.saving = true;
    const results = this.results;
    const isCurrent = this.captureModelGeneration();

    try {
      await this.tryExecuteOperation(DatabaseDataSourceOperation.Save, async () => {
        if (!isCurrent()) {
          throw new Error('The result is no longer current');
        }

        this.lastAction = () => Promise.resolve();
        let canPublish = isCurrent;
        const data = await this.save(results, check => {
          canPublish = () => isCurrent() && check();
        });

        if (canPublish()) {
          this.setResults(data);
          this.onSavePublished();
        }
      });
    } finally {
      this.saving = false;
    }
  }

  async canSafelyDispose(): Promise<boolean> {
    try {
      const result = await this.tryExecuteOperation(DatabaseDataSourceOperation.Request, () => Promise.resolve(true));
      return result || false;
    } catch {
      return false;
    }
  }

  clearError(): this {
    this.error = null;
    return this;
  }

  resetData(): this {
    this.invalidateSelection();
    this.clearError();
    this.setResults([]);
    this.setOutdated();

    return this;
  }

  async dispose(): Promise<void> {
    this.disposed = true;

    try {
      await this.cancel();
    } finally {
      this.taskStatus?.retire();
    }

    if (!this.resultActionLifetimes) {
      return this.releaseActions();
    }

    try {
      const release = this.releaseActions();

      if (release) {
        await release;
      }
    } finally {
      this.queueResultActionNotification();
    }
  }

  abstract request(prevResults: TResult[], admitPublication?: (isCurrent: () => boolean, apply?: () => void) => void): Promise<TResult[]>;
  abstract save(prevResults: TResult[], admitPublication?: (isCurrent: () => boolean) => void): Promise<TResult[]>;

  protected invalidateSelection(): void {
    this.selectionGeneration++;
  }

  protected onSavePublished(): void {}

  protected taskStatusChanged(): void {
    this.taskStatus?.taskChanged();
  }

  protected captureModelGeneration(): () => boolean {
    const isSelected = this.captureSelection();
    const generation = this.resultsGeneration;

    return () => isSelected() && this.resultsGeneration === generation;
  }

  protected assertSaveNotEntered(editor: object): void {
    if (this.unconfirmedSaves.has(editor)) {
      throw new Error('The previous save could not be confirmed; reopen the result before saving again');
    }
  }

  protected markSaveEntered(editor: object): void {
    this.assertSaveNotEntered(editor);
    this.unconfirmedSaves.add(editor);
  }

  protected markSaveApplied(editor: object): void {
    this.unconfirmedSaves.delete(editor);
  }

  private captureSelection(): () => boolean {
    const generation = this.selectionGeneration;

    return () => !this.disposed && this.selectionGeneration === generation;
  }

  private subscribeResultActions(getSnapshot: () => object | undefined, listener: () => void): () => void {
    let snapshot = getSnapshot();

    const subscription = () => {
      const current = getSnapshot();

      if (current !== snapshot) {
        snapshot = current;
        listener();
      }
    };

    this.resultActionListeners.add(subscription);

    return () => this.resultActionListeners.delete(subscription);
  }

  private queueResultActionNotification(): void {
    if (this.resultActionNotificationQueued || this.resultActionListeners.size === 0) {
      return;
    }

    this.resultActionNotificationQueued = true;
    queueMicrotask(() => {
      this.resultActionNotificationQueued = false;

      for (const listener of [...this.resultActionListeners]) {
        if (this.resultActionListeners.has(listener)) {
          try {
            listener();
          } catch (error) {
            console.error(error);
          }
        }
      }
    });
  }

  private async requestDataAction(): Promise<TResult[]> {
    const isCurrent = this.captureModelGeneration();
    let canPublish = isCurrent;
    let apply: (() => void) | undefined;
    this.prevOptions = toJS(this.options);

    try {
      const data = await this.request(this.results, (check, update) => {
        canPublish = () => isCurrent() && check();
        apply = update;
      });

      runInAction(() => {
        if (canPublish()) {
          this.outdated = false;

          if (data !== null) {
            apply?.();
            this.setResults(data);
          }
        }
      });

      return data;
    } catch (exception) {
      if (canPublish()) {
        this.outdated = false;
      }

      throw exception;
    }
  }

  private async tryExecuteOperation<T>(type: DatabaseDataSourceOperation, operation: () => Promise<T>): Promise<T | null> {
    while (this.activeOperation && type === DatabaseDataSourceOperation.Request) {
      await this.activeOperation;
    }

    if (this.disposed) {
      return null;
    }

    const operationTask = this.executeOperation(type, operation);

    try {
      this.activeOperationStack.push(operationTask);
      this.taskStatusChanged();

      return await operationTask;
    } finally {
      const index = this.activeOperationStack.indexOf(operationTask);

      if (index !== -1) {
        this.activeOperationStack.splice(index, 1);
        this.taskStatusChanged();
      }
    }
  }

  private executeOperation<T>(type: DatabaseDataSourceOperation, operation: () => Promise<T> | T): ITask<T | null> {
    return new Task(async () => await this.onOperation.execute({ stage: 'request', operation: type })).run().then(contexts => {
      // TODO: maybe it's better to throw an exception instead, so we will not have unexpected undefined results
      if (ExecutorInterrupter.isInterrupted(contexts)) {
        return null;
      }

      return new Task(async () => await this.onOperation.execute({ stage: 'before', operation: type }))
        .run()
        .then(contexts => {
          if (this.disposed || ExecutorInterrupter.isInterrupted(contexts)) {
            return null;
          }

          return operation();
        })
        .then(async result => {
          await this.onOperation.execute({ stage: 'after', operation: type });
          return result;
        });
    });
  }
}
