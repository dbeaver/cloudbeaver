/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { autorun, type IReactionDisposer, makeObservable, observable } from 'mobx';

import type { IConnectionExecutionContext, IConnectionExecutionContextInfo } from '@cloudbeaver/core-connections';
import type { IServiceProvider } from '@cloudbeaver/core-di';
import type { ITask } from '@cloudbeaver/core-executor';
import { AsyncTaskInfoService } from '@cloudbeaver/core-root';
import type { GraphQLService, SqlRowIdentifier, SqlRowIdentifierState } from '@cloudbeaver/core-sdk';

import { DatabaseDataSource } from '../DatabaseDataModel/DatabaseDataSource.js';
import type { CreateDatabaseDataActions } from '../DatabaseDataModel/IDatabaseDataActions.js';
import { type IDatabaseDataOptions } from '../DatabaseDataModel/IDatabaseDataOptions.js';
import type { IDatabaseResultSet } from '../DatabaseDataModel/IDatabaseResultSet.js';
import {
  applyPersistedDataFilterConstraints,
  DatabaseDataConstraintAction,
  persistDataFilterConstraints,
} from '../DatabaseDataModel/Actions/DatabaseDataConstraintAction.js';
import { DocumentDataAction } from '../DatabaseDataModel/Actions/Document/DocumentDataAction.js';
import { DocumentEditAction } from '../DatabaseDataModel/Actions/Document/DocumentEditAction.js';
import { IDatabaseDataCacheAction } from '../DatabaseDataModel/Actions/IDatabaseDataCacheAction.js';
import { IDatabaseDataConstraintAction } from '../DatabaseDataModel/Actions/IDatabaseDataConstraintAction.js';
import { IDatabaseDataEditAction } from '../DatabaseDataModel/Actions/IDatabaseDataEditAction.js';
import { IDatabaseDataFormatAction } from '../DatabaseDataModel/Actions/IDatabaseDataFormatAction.js';
import { IDatabaseDataResultAction } from '../DatabaseDataModel/Actions/IDatabaseDataResultAction.js';
import { IDatabaseDataViewAction } from '../DatabaseDataModel/Actions/IDatabaseDataViewAction.js';
import { ResultSetCacheAction } from '../DatabaseDataModel/Actions/ResultSet/ResultSetCacheAction.js';
import { ResultSetDataAction } from '../DatabaseDataModel/Actions/ResultSet/ResultSetDataAction.js';
import { ResultSetEditAction } from '../DatabaseDataModel/Actions/ResultSet/ResultSetEditAction.js';
import { ResultSetFormatAction } from '../DatabaseDataModel/Actions/ResultSet/ResultSetFormatAction.js';
import { ResultSetSelectAction } from '../DatabaseDataModel/Actions/ResultSet/ResultSetSelectAction.js';
import { ResultSetViewAction } from '../DatabaseDataModel/Actions/ResultSet/ResultSetViewAction.js';
import { IDatabaseDataSelectAction } from '../DatabaseDataModel/Actions/IDatabaseDataSelectAction.js';
import { DatabaseDataFeature } from '../DatabaseDataModel/IDatabaseDataSource.js';
import { IDatabaseReferencesAction } from '../DatabaseDataModel/Actions/IDatabaseReferencesAction.js';
import { ResultSetReferencesAction } from '../DatabaseDataModel/Actions/ResultSet/ResultSetReferencesAction.js';
import { captureRowCountTransport } from './captureRowCountTransport.js';

export interface IRowIdentifierInfo {
  state: SqlRowIdentifierState | null;
  identifier: SqlRowIdentifier | null;
}

const resultOwner = Symbol('resultOwner');
const resultHandleClaims = new WeakMap<IConnectionExecutionContext, Map<string, WeakRef<IResultOwner>>>();
const resultProductions = new WeakMap<IConnectionExecutionContext, { started: number; received: number; active: number }>();

interface IResultOwner {
  readonly executionContext: IConnectionExecutionContext;
  readonly resultId: string;
  readonly projectId: string;
  readonly connectionId: string;
  readonly contextId: string;
  closing: boolean;
  uncertainReuse: boolean;
}

interface ICountTaskSlot {
  task: ITask<number> | null;
  releaseCancellation?: () => void;
  readonly listeners: Set<() => void>;
}

function getResultOwner(result: IDatabaseResultSet): IResultOwner | undefined {
  return (result as IDatabaseResultSet & { readonly [resultOwner]?: IResultOwner })[resultOwner];
}

function matchesContext(owner: IResultOwner, context: IConnectionExecutionContextInfo | undefined): boolean {
  return context?.id === owner.contextId && context.connectionId === owner.connectionId && context.projectId === owner.projectId;
}

export abstract class ResultSetDataSource<TOptions extends IDatabaseDataOptions = IDatabaseDataOptions> extends DatabaseDataSource<
  TOptions,
  IDatabaseResultSet
> {
  executionContext: IConnectionExecutionContext | null;
  totalCountRequestTask: ITask<number> | null;
  private readonly countTasks = new WeakMap<IDatabaseResultSet, ICountTaskSlot>();
  private readonly pendingCountTasks = new Set<ITask<number>>();
  private keepExecutionContextOnDispose: boolean;
  private readonly persistConstraintsDisposer: IReactionDisposer;

  constructor(
    override readonly serviceProvider: IServiceProvider,
    protected graphQLService: GraphQLService,
    protected asyncTaskInfoService: AsyncTaskInfoService,
    createActions?: CreateDatabaseDataActions<TOptions, IDatabaseResultSet>,
  ) {
    super(serviceProvider, createActions);
    this.totalCountRequestTask = null;
    this.executionContext = null;
    this.keepExecutionContextOnDispose = false;
    this.setFeature(DatabaseDataFeature.ResultSet);

    this.actions
      .registerAction(IDatabaseDataResultAction, DocumentDataAction)
      .registerAction(IDatabaseDataEditAction, DocumentEditAction)

      .registerAction(IDatabaseDataResultAction, ResultSetDataAction)
      .registerAction(IDatabaseDataEditAction, ResultSetEditAction)
      .registerAction(IDatabaseDataViewAction, ResultSetViewAction)
      .registerAction(IDatabaseDataSelectAction, ResultSetSelectAction)
      .registerAction(IDatabaseDataFormatAction, ResultSetFormatAction)
      .registerAction(IDatabaseDataCacheAction, ResultSetCacheAction)
      .registerAction(IDatabaseDataConstraintAction, DatabaseDataConstraintAction)
      .registerAction(IDatabaseReferencesAction, ResultSetReferencesAction);

    makeObservable(this, {
      executionContext: observable.ref,
    });

    this.persistConstraintsDisposer = autorun(() => persistDataFilterConstraints(this));
  }

  protected override onPersistedStateLoaded(): void {
    applyPersistedDataFilterConstraints(this);
  }

  override isReadonly(resultIndex: number): boolean {
    return super.isReadonly(resultIndex) || !this.executionContext?.context || !!this.getResult(resultIndex)?.data?.readOnly;
  }

  override async cancel(): Promise<void> {
    const tasks = [...this.pendingCountTasks];
    await super.cancel();
    await Promise.all(tasks.map(task => task.cancel()));
  }

  protected override onSavePublished(): void {
    // TODO: Remove this when we have virtual keys. We need to refresh the data in tables without a primary key to avoid UI glitch #5140.
    if (!this.hasElementIdentifier(0)) {
      this.setOutdated();
    }
  }

  async cancelLoadTotalCount(): Promise<ITask<number> | null> {
    const task = this.totalCountRequestTask;
    await task?.cancel();

    return task;
  }

  getTotalCountTask(result: IDatabaseResultSet): ITask<number> | null {
    return this.countTasks.get(result)?.task ?? null;
  }

  isTotalCountTaskCancelled(result: IDatabaseResultSet): boolean {
    const task = this.getTotalCountTask(result);

    return task?.cancellationObservation?.getSnapshot() ?? task?.cancelled ?? false;
  }

  subscribeTotalCountTask(result: IDatabaseResultSet, listener: () => void): () => void {
    const slot = this.countTaskSlot(result);
    const subscription = () => listener();
    slot.listeners.add(subscription);

    return () => slot.listeners.delete(subscription);
  }

  private countTaskSlot(result: IDatabaseResultSet): ICountTaskSlot {
    let slot = this.countTasks.get(result);

    if (!slot) {
      slot = { task: null, listeners: new Set() };
      this.countTasks.set(result, slot);
    }

    return slot;
  }

  private notifyCountTaskChange(slot: ICountTaskSlot): void {
    for (const listener of [...slot.listeners]) {
      if (slot.listeners.has(listener)) {
        try {
          listener();
        } catch (error) {
          console.error(error);
        }
      }
    }
  }

  private setCountTask(slot: ICountTaskSlot, task: ITask<number> | null): void {
    slot.releaseCancellation?.();
    slot.task = task;
    slot.releaseCancellation = task?.cancellationObservation?.subscribe(() => {
      if (slot.task === task) {
        this.notifyCountTaskChange(slot);
      }
    });

    this.notifyCountTaskChange(slot);
  }

  async loadTotalCount(resultIndex: number): Promise<ITask<number>> {
    const executionContext = this.executionContext;
    const executionContextInfo = executionContext?.context;

    if (!executionContext || !executionContextInfo) {
      throw new Error('Context must be provided');
    }

    const result = this.getResult(resultIndex);

    const receipt = result && this.captureResultRead(result);

    if (!result || !receipt) {
      throw new Error('Result id must be provided');
    }

    const resultCurrent = () => receipt.isCurrent() && this.getResult(resultIndex) === result;
    let transport: ReturnType<typeof captureRowCountTransport> | undefined;
    const asyncTask = this.asyncTaskInfoService.createWithSession(session => {
      if (!resultCurrent()) {
        throw new Error('The result is no longer current');
      }

      transport = captureRowCountTransport(session);

      return transport.start(receipt.variables, resultCurrent);
    });

    const task = executionContext.run(
      async () => {
        const info = await this.asyncTaskInfoService.run(asyncTask);

        if (!executionContext.context || !transport) {
          throw new Error('The execution context is no longer admitted');
        }

        return transport.read(info.id, () => executionContext.context !== undefined);
      },
      () => this.asyncTaskInfoService.cancel(asyncTask.id),
      () => this.asyncTaskInfoService.remove(asyncTask.id),
    );

    this.totalCountRequestTask = task;
    const slot = this.countTaskSlot(result);
    this.pendingCountTasks.add(task);
    this.setCountTask(slot, task);

    try {
      const count = await task;

      if (slot.task === task && transport?.isCurrent() && resultCurrent()) {
        result.totalCount = count;
      }

      return task;
    } finally {
      this.pendingCountTasks.delete(task);

      if (this.totalCountRequestTask === task) {
        this.totalCountRequestTask = null;
      }

      if (slot.task === task) {
        this.setCountTask(slot, null);
      }
    }
  }

  override setResults(results: IDatabaseResultSet[]): this {
    const previous = this.results;
    const owners = results.map(getResultOwner);

    if (!this.publishResults(results)) {
      return this;
    }

    void this.closeResults(
      previous.filter(result => {
        const owner = getResultOwner(result);
        return owner && !owners.some(next => next?.executionContext === owner.executionContext && next.resultId === owner.resultId);
      }),
    );

    return this;
  }

  override async dispose(): Promise<void> {
    const executionContext = this.executionContext;
    const keepExecutionContext = this.keepExecutionContextOnDispose;
    this.persistConstraintsDisposer();
    await super.dispose();

    if (keepExecutionContext) {
      await this.closeResults(this.results, true);
    } else {
      await this.closeResults(
        this.results.filter(result => getResultOwner(result)?.executionContext !== executionContext),
        true,
      );

      await executionContext?.destroy();
    }
  }

  setKeepExecutionContextOnDispose(keep: boolean): this {
    this.keepExecutionContextOnDispose = keep;
    return this;
  }

  setExecutionContext(context: IConnectionExecutionContext | null): this {
    this.executionContext = context;
    this.setOutdated();

    return this;
  }

  hasElementIdentifier(resultIndex: number): boolean {
    return this.getResult(resultIndex)?.data?.hasRowIdentifier === true;
  }

  getRowIdentifierInfo(resultIndex: number): IRowIdentifierInfo {
    const data = this.getResult(resultIndex)?.data;
    return {
      state: (data?.rowIdentifierState as SqlRowIdentifierState | undefined) ?? null,
      identifier: (data?.rowIdentifier as SqlRowIdentifier | undefined) ?? null,
    };
  }

  captureResultRead(result: IDatabaseResultSet):
    | {
        readonly variables: { readonly projectId: string; readonly connectionId: string; readonly contextId: string; readonly resultsId: string };
        readonly isCurrent: () => boolean;
      }
    | undefined {
    const executionContext = this.executionContext;
    const owner = getResultOwner(result);
    const resultsId = this.getResultId(result, executionContext);

    if (!resultsId || !owner) {
      return undefined;
    }

    const { projectId, connectionId, contextId } = owner;
    const modelCurrent = this.captureModelGeneration();
    const isCurrent = () =>
      modelCurrent() &&
      this.executionContext === executionContext &&
      this.results.includes(result) &&
      result.projectId === projectId &&
      result.connectionId === connectionId &&
      result.contextId === contextId &&
      this.getResultId(result, executionContext) === resultsId;

    return isCurrent() ? { variables: { projectId, connectionId, contextId, resultsId }, isCurrent } : undefined;
  }

  protected retireReusedResultHandles(executionContext: IConnectionExecutionContext, resultIds: Iterable<string | null | undefined>): void {
    const claims = resultHandleClaims.get(executionContext);

    for (const id of resultIds) {
      if (id) {
        claims?.delete(id);
      }
    }
  }

  protected async readProducedResults<A>(
    executionContext: IConnectionExecutionContext,
    reusedId: string | undefined,
    read: (accept: () => boolean) => Promise<A>,
  ): Promise<A> {
    let production = resultProductions.get(executionContext);

    if (!production) {
      production = { started: 0, received: 0, active: 0 };
      resultProductions.set(executionContext, production);
    }

    const owner = reusedId === undefined ? undefined : resultHandleClaims.get(executionContext)?.get(reusedId)?.deref();
    const revision = ++production.started;
    production.active++;

    try {
      return await read(() => {
        if (production.received >= revision) {
          return false;
        }

        production.received = revision;

        return true;
      });
    } catch (error) {
      if (owner) {
        owner.uncertainReuse = true;
      }

      throw error;
    } finally {
      production.active--;
    }
  }

  protected ownResult(result: IDatabaseResultSet, executionContext: IConnectionExecutionContext): IDatabaseResultSet {
    const resultId = result.data?.id;

    if (!resultId) {
      return result;
    }

    const { projectId, connectionId, contextId } = result;
    const owner: IResultOwner = {
      executionContext,
      resultId,
      projectId,
      connectionId,
      contextId,
      closing: false,
      uncertainReuse: false,
    };

    let claims = resultHandleClaims.get(executionContext);

    if (!claims) {
      claims = new Map();
      resultHandleClaims.set(executionContext, claims);
    }

    for (const [id, claim] of claims) {
      if (!claim.deref()) {
        claims.delete(id);
      }
    }

    claims.set(resultId, new WeakRef(owner));

    return Object.defineProperty(observable.object(result), resultOwner, { value: owner });
  }

  protected getResultId(result: IDatabaseResultSet, executionContext: IConnectionExecutionContext | null): string | undefined {
    const owner = getResultOwner(result);

    if (
      executionContext &&
      owner?.executionContext === executionContext &&
      !owner.closing &&
      resultHandleClaims.get(executionContext)?.get(owner.resultId)?.deref() === owner &&
      owner.resultId === result.id &&
      matchesContext(owner, executionContext.context)
    ) {
      return owner.resultId;
    }

    return undefined;
  }

  protected getPreviousResultId(
    prevResults: IDatabaseResultSet[],
    context: IConnectionExecutionContextInfo,
    executionContext: IConnectionExecutionContext | null = null,
  ): string | undefined {
    const result = prevResults[0];
    const owner = result && getResultOwner(result);

    return prevResults.length === 1 && result && owner && matchesContext(owner, context) ? this.getResultId(result, executionContext) : undefined;
  }

  private async closeResults(results: IDatabaseResultSet[], disposed = false): Promise<void> {
    for (const result of results) {
      await this.closeResult(result, disposed);
    }
  }

  private async closeResult(result: IDatabaseResultSet, disposed: boolean): Promise<void> {
    const owner = getResultOwner(result);

    if (!owner || owner.closing) {
      return;
    }

    const { executionContext, resultId } = owner;
    const claims = resultHandleClaims.get(executionContext);
    const isOwned = () => claims?.get(resultId)?.deref() === owner && matchesContext(owner, executionContext.context);
    const isRetired = () => disposed || !this.results.some(row => getResultOwner(row) === owner);
    const isCurrent = () => isOwned() && isRetired() && !resultProductions.get(executionContext)?.active && !owner.uncertainReuse;

    if (!executionContext.closeResult || !isOwned() || !isRetired()) {
      return;
    }

    owner.closing = true;

    try {
      await executionContext.closeResult(resultId, isCurrent);
    } catch (exception: unknown) {
      console.warn(`Error closing result (${resultId}):`, exception);
    } finally {
      if (claims?.get(resultId)?.deref() === owner) {
        claims.delete(resultId);
      }
    }
  }
}

export function isResultSetDataSource<T extends IDatabaseDataOptions = IDatabaseDataOptions>(
  dataSource: unknown,
): dataSource is ResultSetDataSource<T> {
  return dataSource instanceof ResultSetDataSource;
}
