/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ExecutionContext, Executor, ExecutorInterrupter, SyncExecutor } from '@cloudbeaver/core-executor';
import {
  type CachedResourceIncludeArgs,
  type CachedResourceValueIncludes,
  CachedResourceParamKey,
  CachedResourceListEmptyKey,
  CachedTreeChildrenKey,
  CachedTreeParentsKey,
  CachedTreeRootChildrenKey,
  CachedTreeRootValueKey,
  type ICachedTreeMoveData,
  isResourceAlias,
  isResourceKeyList,
  ResourceAliases,
  type ResourceKey,
  type ResourceKeyAlias,
  type ResourceKeyFlat,
  type ResourceKeyList,
  type ResourceKeyListAlias,
  ResourceKeyUtils,
  ResourceLogger,
  resourceKeyList,
} from '@cloudbeaver/core-resource';
import { type DataSynchronizationService, ServerEventId } from '@cloudbeaver/core-root';
import { DetailsError } from '@cloudbeaver/core-sdk';
import { getPathParent, getPathParents } from '@cloudbeaver/core-utils';
import { Effect } from 'effect';
import { observable, runInAction } from 'mobx';

import type {
  CapturedResourceManager,
  CapturedResourceManagerEvent,
  ResourceManagerEventIngress,
  ResourceManagerEventKind,
} from './Effect/compatibility/ResourceManagerEventIngress.js';
import { ResourceManagerUseTracker } from './Effect/compatibility/ResourceManagerUseTracker.js';
import type { ResourceManagerCommand } from './Effect/domain/ResourceManager.js';
import type {
  ResourceInfoIncludes,
  ResourceManagerInventory,
  ResourceManagerRead,
  ResourceManagerRoot,
  RmResourceInfo,
} from './Effect/domain/ResourceManagerInventory.js';
import { getRmResourceKey, getRmResourcePath } from './Effect/domain/resourceManagerPaths.js';
import { ResourceManagerOperation, ResourceManagerOperationFailed, resourceManagerTask } from './Effect/operation/ResourceManagerOperation.js';
import type { ResourceManagerEventHandler } from './ResourceManagerEventHandler.js';

export type { ResourceInfoIncludes, RmResourceInfo } from './Effect/domain/ResourceManagerInventory.js';
export { getRmResourceKey, getRmResourcePath } from './Effect/domain/resourceManagerPaths.js';

type Includes = CachedResourceIncludeArgs<RmResourceInfo, ResourceInfoIncludes>;
type Value = RmResourceInfo | undefined;
type ResourceManagerEventKey = { readonly projectId: string; readonly resourcePath: string };

function wantsProperties(includes: readonly string[]): boolean {
  return includes.includes('includeProperties');
}

export class ResourceManagerResource {
  private readonly owner = observable.box<ResourceManagerInventory | null>(null, { deep: false });
  private readonly revision = observable.box(0);
  private unsubscribeInventory?: () => void;
  private unsubscribeListeners?: Array<() => void>;
  private readonly pendingEventConsents = new Set<() => void>();
  private disposed = false;
  private readonly logger = new ResourceLogger('ResourceManagerResource');
  readonly aliases = new ResourceAliases<string>(this.logger, key => typeof key === 'string');
  readonly beforeLoad = new Executor<ResourceKey<string>>(null);
  readonly onItemUpdate = new SyncExecutor<string | ResourceKeyList<string>>(null);
  readonly onItemDelete = new SyncExecutor<string | ResourceKeyList<string>>(null);
  readonly onMove = new SyncExecutor<ICachedTreeMoveData>();
  readonly onDataOutdated = new SyncExecutor<ResourceKey<string>>(null);
  readonly onDataUpdate = new SyncExecutor<ResourceKey<string>>(null);
  readonly onClear = new SyncExecutor();
  readonly useTracker = new ResourceManagerUseTracker(this.aliases, () => this.inventory());

  constructor(
    private readonly resourceManagerEventHandler: ResourceManagerEventHandler,
    private readonly dataSynchronizationService: DataSynchronizationService,
    private readonly eventIngress: ResourceManagerEventIngress,
  ) {
    this.aliases.add(CachedTreeRootChildrenKey, () => resourceKeyList(this.inventory()?.root() ?? []));
    this.aliases.add(CachedTreeChildrenKey, key => resourceKeyList([...(this.inventory()?.children(key.options.path) ?? [])]));
    this.aliases.add(CachedTreeRootValueKey, () => '');
    this.aliases.add(CachedTreeParentsKey, key => resourceKeyList(getPathParents(key.options.path)));
    this.aliases.add(CachedResourceParamKey, () => CachedTreeRootChildrenKey);
    this.aliases.add(CachedResourceListEmptyKey, () => resourceKeyList([]));
  }

  register(): void {
    if (this.disposed || this.unsubscribeListeners) {
      return;
    }

    const unsubscribe: Array<() => void> = [];
    this.unsubscribeListeners = unsubscribe;

    try {
      for (const [event, kind] of [
        [ServerEventId.CbRmResourceCreated, 'Created'],
        [ServerEventId.CbRmResourceUpdated, 'Updated'],
        [ServerEventId.CbRmResourceDeleted, 'Deleted'],
      ] as const) {
        unsubscribe.push(
          this.resourceManagerEventHandler.onEvent<ResourceManagerEventKey>(
            event,
            data => this.receiveEvent(data, kind),
            data => ({ projectId: data.projectId, resourcePath: data.resourcePath }),
          ),
        );
      }
    } catch (error) {
      this[Symbol.dispose]();
      throw error;
    }
  }

  [Symbol.dispose](): void {
    if (this.disposed) {
      return;
    }

    this.disposed = true;

    const unsubscribe = this.unsubscribeListeners;
    this.unsubscribeListeners = undefined;

    try {
      for (const stop of unsubscribe?.reverse() ?? []) {
        stop();
      }
    } finally {
      this.unsubscribeInventory?.();
      this.unsubscribeInventory = undefined;
      runInAction(() => this.owner.set(null));

      for (const cancel of this.pendingEventConsents) {
        cancel();
      }
    }
  }

  get data(): Value[] {
    return this.get(CachedTreeRootChildrenKey);
  }

  getName(): string {
    return 'ResourceManagerResource';
  }

  readResourceValue(key: ResourceKey<string> | null): Value | Value[] {
    return this.get(key ?? CachedTreeRootChildrenKey);
  }

  get(key: string | ResourceKeyAlias<string, any>): Value;
  get(key: ResourceKeyList<string> | ResourceKeyListAlias<string, any>): Value[];
  get(key: ResourceKey<string>): Value | Value[];
  get(key: ResourceKey<string>): Value | Value[] {
    const owner = this.inventory();

    return ResourceKeyUtils.map(this.aliases.transformToKey(key), path => owner?.get(path));
  }

  has(key: ResourceKey<string>): boolean {
    return ResourceKeyUtils.every(this.aliases.transformToKey(key), path => this.inventory()?.get(path) !== undefined);
  }

  isEqual(key: ResourceKey<string>, other: ResourceKey<string>): boolean {
    if (isResourceAlias(key) || isResourceAlias(other)) {
      return isResourceAlias(key) && isResourceAlias(other) && this.aliases.transformToAlias(key).isEqual(this.aliases.transformToAlias(other));
    }

    return ResourceKeyUtils.isEqual(key, other);
  }

  isIntersect(key: ResourceKey<string>, other: ResourceKey<string>): boolean {
    return this.isEqual(key, other) || ResourceKeyUtils.isIntersect(this.aliases.transformToKey(key), this.aliases.transformToKey(other));
  }

  getException(key: ResourceKeyFlat<string>): Error | null;
  getException(key: ResourceKeyList<string>): Error[] | null;
  getException(key: ResourceKey<string>): Error[] | Error | null;
  getException(key: ResourceKey<string>): Error[] | Error | null {
    const owner = this.inventory();
    const errors = this.readsFor(key).flatMap(read => owner?.error(read) ?? []);

    return isResourceKeyList(key) ? errors : (errors[0] ?? null);
  }

  isLoadable(key: ResourceKey<string> = CachedTreeRootChildrenKey, includes: Includes = []): boolean {
    const owner = this.inventory();

    return owner !== null && this.isOutdated(key, includes) && this.readsFor(key).every(read => !owner.error(read, wantsProperties(includes)));
  }

  isLoaded(key: ResourceKey<string> = CachedTreeRootChildrenKey, includes: Includes = []): boolean {
    const owner = this.inventory();

    return this.readsFor(key).every(read => owner?.isLoaded(read, wantsProperties(includes)) === true);
  }

  isOutdated(key: ResourceKey<string> = CachedTreeRootChildrenKey, includes: Includes = []): boolean {
    const owner = this.inventory();

    return this.readsFor(key).some(read => owner?.isFresh(read, wantsProperties(includes)) !== true);
  }

  isLoading(key: ResourceKey<string> = CachedTreeRootChildrenKey): boolean {
    const owner = this.inventory();

    return this.readsFor(key).some(read => owner?.isLoading(read) === true);
  }

  markOutdated(key: ResourceKey<string> = CachedTreeRootChildrenKey): void {
    this.owner.get()?.invalidate(this.readsFor(key));
    this.onDataOutdated.execute(key);
  }

  clear(): void {
    this.owner.get()?.clear();
    this.onClear.execute();
    this.onDataUpdate.execute(CachedTreeRootChildrenKey);
  }

  acceptSessionChange(owner: ResourceManagerInventory | null, current: () => boolean): void {
    if (!this.disposed && current() && owner !== this.owner.get()) {
      this.unsubscribeInventory?.();

      const unsubscribe = owner?.subscribe(() => {
        if (!this.disposed && this.unsubscribeInventory === stop && this.owner.get() === owner) {
          runInAction(() => this.revision.set(this.revision.get() + 1));
        }
      });

      const stopRoots = owner?.subscribeProjectRoots(paths => {
        if (!this.disposed && owner === this.owner.get()) {
          for (const path of paths) {
            this.onItemUpdate.execute(resourceKeyList([getPathParent(path), path]));
          }

          this.onDataUpdate.execute(resourceKeyList([...paths]));
        }
      });

      const stopInvalidations = owner?.subscribeProjectInvalidations(paths => {
        if (!this.disposed && this.unsubscribeInventory === stop && this.owner.get() === owner && current()) {
          this.onDataOutdated.execute(resourceKeyList([...paths]));
        }
      });

      let unbind: (() => void) | undefined;
      this.unsubscribeInventory = stop;

      function stop() {
        unsubscribe?.();
        stopRoots?.();
        stopInvalidations?.();
        unbind?.();
      }

      runInAction(() => {
        this.owner.set(owner);

        if (owner) {
          unbind = owner.bindEvents(() => this.resourceManagerEventHandler.acquireDemand());

          if (this.unsubscribeInventory !== stop || this.disposed) {
            unbind();
            return;
          }

          this.useTracker.acceptPending(owner);
        }
      });

      if (!this.disposed && current() && this.unsubscribeInventory === stop && owner === this.owner.get()) {
        this.onDataUpdate.execute(CachedTreeRootChildrenKey);
      }
    }
  }

  private inventory(): ResourceManagerInventory | null {
    this.revision.get();

    return this.owner.get();
  }

  load<T extends Includes = []>(key: string | ResourceKeyAlias<string, any>, includes?: T): Promise<CachedResourceValueIncludes<RmResourceInfo, T>>;
  load<T extends Includes = []>(
    key?: ResourceKeyList<string> | ResourceKeyListAlias<string, any> | void,
    includes?: T,
  ): Promise<Array<CachedResourceValueIncludes<RmResourceInfo, T>>>;
  load<T extends Includes = []>(
    key: ResourceKey<string>,
    includes?: T,
  ): Promise<Array<CachedResourceValueIncludes<RmResourceInfo, T>> | CachedResourceValueIncludes<RmResourceInfo, T>>;
  load(key: ResourceKey<string> | void = CachedTreeRootChildrenKey, includes: Includes = []): Promise<Value | Value[]> {
    return this.readPublic(key ?? CachedTreeRootChildrenKey, false, includes);
  }

  refresh<T extends Includes = []>(
    key: string | ResourceKeyAlias<string, any>,
    includes?: T,
  ): Promise<CachedResourceValueIncludes<RmResourceInfo, T>>;
  refresh<T extends Includes = []>(
    key?: ResourceKeyList<string> | ResourceKeyListAlias<string, any> | void,
    includes?: T,
  ): Promise<Array<CachedResourceValueIncludes<RmResourceInfo, T>>>;
  refresh<T extends Includes = []>(
    key: ResourceKey<string>,
    includes?: T,
  ): Promise<Array<CachedResourceValueIncludes<RmResourceInfo, T>> | CachedResourceValueIncludes<RmResourceInfo, T>>;
  refresh(key: ResourceKey<string> | void = CachedTreeRootChildrenKey, includes: Includes = []): Promise<Value | Value[]> {
    return this.readPublic(key ?? CachedTreeRootChildrenKey, true, includes);
  }

  async readText(key: string): Promise<string> {
    const target = this.capture([key], true);

    try {
      const result = await target.run(
        resourceManagerTask(async signal => {
          await this.readRequired(key, false, false, target, signal);

          return target.inventory.readText(key, target.service, target.origin, signal);
        }),
      );

      target.origin.assertCurrent();

      return result;
    } finally {
      target.origin.release();
    }
  }

  async move(from: string, to: string): Promise<void> {
    const source = getRmResourceKey(from);
    const destination = getRmResourceKey(to);

    if (source.projectId !== destination.projectId) {
      throw new Error('Resource manager moves require the same project');
    }

    const target = this.capture([from, to], [1]);
    await this.executeWrite(
      { _tag: 'Move', input: { projectId: source.projectId, oldPath: source.path, newPath: destination.path } },
      [from, to],
      target,
      signal => this.refreshWritten(to, target, signal),
    );
  }

  async create(key: string, folder: boolean): Promise<void> {
    const { projectId, path } = getRmResourceKey(key);
    const target = this.capture([key], [0]);
    await this.executeWrite({ _tag: 'Create', input: { projectId, resourcePath: path, isFolder: folder } }, [key], target, signal =>
      this.refreshWritten(key, target, signal),
    );
  }

  async writeText(key: string, data: string, forceOverwrite: boolean): Promise<void> {
    const { projectId, path } = getRmResourceKey(key);
    const target = this.capture([key], [0]);
    await this.executeWrite({ _tag: 'WriteText', input: { projectId, resourcePath: path, data, forceOverwrite } }, [key], target, signal =>
      this.refreshWritten(key, target, signal),
    );
  }

  async deleteResource(key: string): Promise<void> {
    const { projectId, path } = getRmResourceKey(key);
    const target = this.capture([key]);
    await this.executeWrite({ _tag: 'Delete', input: { projectId, resourcePath: path, recursive: false } }, [key], target, () => {
      this.publishDeleted(key, target);
      target.origin.publish(() => this.onDataOutdated.execute(key));

      return Promise.resolve();
    });
  }

  async setProperties(key: string, diff: Record<string, any>): Promise<Record<string, any> | null> {
    const { projectId, path } = getRmResourceKey(key);
    const input = Object.entries(structuredClone(diff)).map(([name, value]) => ({ projectId, resourcePath: path, name, value }));
    const target = this.capture([key], [0]);
    let properties: Record<string, any> | null = null;

    await this.executeWrite({ _tag: 'Properties', input }, [key], target, async signal => {
      await this.refreshWritten(key, target, signal, true);
      properties = this.getPropertyValues(target.inventory, key);
      target.origin.publish(() => this.onDataOutdated.execute(key));
    });

    return properties;
  }

  private capture(paths: readonly string[], creatable: boolean | readonly number[] = []): CapturedResourceManager {
    const target = this.eventIngress.captureResources(
      paths.map(getRmResourceKey),
      creatable === true ? paths.map((_, index) => index) : creatable || [],
    );

    this.acceptSessionChange(target.inventory, target.origin.isOwnerCurrent);
    target.origin.assertCurrent();

    return target;
  }

  private readsFor(key: ResourceKey<string>): ResourceManagerRead[] {
    if (key === CachedResourceParamKey || this.aliases.isAlias(key, CachedTreeRootChildrenKey)) {
      return [{ kind: 'root' }];
    }

    const children = this.aliases.isAlias(key, CachedTreeChildrenKey);

    return children
      ? [{ kind: 'children', path: children.options.path }]
      : ResourceKeyUtils.mapArray(this.aliases.transformToKey(key), path => ({ kind: 'item', path }));
  }

  private async readPublic(key: ResourceKey<string>, refresh: boolean, includes: Includes): Promise<Value | Value[]> {
    if (isResourceKeyList(key)) {
      key = resourceKeyList([...key]);
    }

    const reads = this.readsFor(key);
    let root: ResourceManagerRoot | null = null;

    if (reads.some(read => read.kind === 'root')) {
      const receiving = this.capture([]);

      try {
        const membership = await receiving.run(receiving.readRoot);
        receiving.origin.assertCurrent();
        root = { ...membership, current: () => membership.current() && receiving.origin.isOwnerCurrent() };
      } finally {
        receiving.origin.release();
      }
    }

    const target = this.capture(
      reads.flatMap(read => (read.kind === 'root' ? (root?.projects ?? []) : [read.path])),
      true,
    );

    try {
      if (root) {
        target.origin.bindPublication(root.current);
      }

      const result = await target.run(
        resourceManagerTask(async signal => {
          const admitted = await this.readOwned(key, reads, root, refresh, wantsProperties(includes), target, signal);
          target.origin.assertCurrent();

          if (!admitted && target.origin.requiresObservation) {
            throw new DetailsError('Resource identity read admission interrupted');
          }

          return this.get(key);
        }),
      );

      target.origin.assertCurrent();

      return result;
    } finally {
      target.origin.release();
    }
  }

  private receiveEvent({ projectId, resourcePath }: ResourceManagerEventKey, kind: ResourceManagerEventKind): void {
    if (this.disposed) {
      return;
    }

    const path = resourcePath === '/' ? '' : resourcePath;
    const key = getRmResourcePath(projectId, path);
    let delivery: CapturedResourceManagerEvent | undefined;

    try {
      delivery = this.eventIngress.capture(projectId, path, kind);
      this.acceptSessionChange(delivery.inventory, delivery.isOwnerCurrent);
    } catch (error) {
      delivery?.release();

      if (!this.disposed) {
        this.logger.error(String(error));
      }

      return;
    }

    const target = delivery;

    if (this.disposed || !target.isOwnerCurrent() || this.owner.get() !== target.inventory) {
      target.release();
      return;
    }

    const captured = { ...target, origin: target };
    const inventorySubscription = this.unsubscribeInventory;
    const event = target.inventory.captureEvent(key);
    const current = () => !this.disposed && this.unsubscribeInventory === inventorySubscription && event.current();

    void target
      .run(
        Effect.gen({ self: this }, function* consumeResourceEvent() {
          target.bindPublication(current);

          if (target.inventory.isInUse(key)) {
            const approved = yield* Effect.callback<boolean>(resume => {
              if (!target.isCurrent()) {
                resume(Effect.succeed(false));
                return;
              }

              const request = this.dataSynchronizationService.requestSynchronization('resource', key, approved => {
                this.pendingEventConsents.delete(cancel);
                resume(Effect.succeed(approved));
              });

              const cancel = () => {
                if (this.pendingEventConsents.delete(cancel)) {
                  this.dataSynchronizationService.resolve(request.id, false);
                }
              };

              this.pendingEventConsents.add(cancel);

              if (!target.isCurrent()) {
                cancel();
              }

              return Effect.sync(cancel);
            });

            if (!approved || !target.isCurrent()) {
              return;
            }
          }

          const parent = getPathParent(key);

          if (kind === 'Deleted') {
            this.publishDeleted(key, captured);
          } else if (
            kind === 'Created' &&
            path &&
            (target.inventory.isFresh({ kind: 'children', path: parent }, false) || target.inventory.isFresh({ kind: 'item', path: parent }, false))
          ) {
            yield* resourceManagerTask(signal => this.refreshWritten(key, captured, signal));
            return;
          } else {
            target.publish(() => target.inventory.invalidate([{ kind: 'item', path: key }]));
            target.publish(() => this.onItemUpdate.execute(parent || key));
          }

          target.publish(() => this.onDataUpdate.execute(key));

          if (kind === 'Updated') {
            target.publish(() => this.onDataOutdated.execute(key));
          }
        }),
      )
      .catch(error => {
        if (current() && target.isCurrent()) {
          this.logger.error(String(error));
        }
      })
      .finally(() => {
        event.release();
        target.release();
      });
  }

  private async admit(key: ResourceKey<string>, target: CapturedResourceManager, signal: AbortSignal): Promise<boolean> {
    target.origin.assertCurrent();
    signal.throwIfAborted();
    const context = new ExecutionContext(key);
    await this.beforeLoad.execute(key, context);
    target.origin.assertCurrent();
    signal.throwIfAborted();

    return !ExecutorInterrupter.isInterrupted(context);
  }

  private async readOwned(
    key: ResourceKey<string>,
    reads: readonly ResourceManagerRead[],
    root: ResourceManagerRoot | null,
    refresh: boolean,
    includeProperties: boolean,
    target: CapturedResourceManager,
    signal: AbortSignal,
  ): Promise<boolean> {
    const changed = await target.inventory.read(reads, root, refresh, includeProperties, target.service, target.origin, signal, () =>
      this.admit(key, target, signal),
    );

    if (changed === null) {
      return false;
    }

    for (const path of changed) {
      target.origin.publish(() => this.onItemUpdate.execute(resourceKeyList([getPathParent(path), path])));
    }

    if (changed.length || refresh) {
      target.origin.publish(() => this.onDataUpdate.execute(key));
    }

    return true;
  }

  private async readRequired(
    key: string,
    refresh: boolean,
    includeProperties: boolean,
    target: CapturedResourceManager,
    signal: AbortSignal,
  ): Promise<void> {
    if (!(await this.readOwned(key, [{ kind: 'item', path: key }], null, refresh, includeProperties, target, signal))) {
      throw new Error('Resource manager read admission interrupted');
    }
  }

  private refreshWritten(key: string, target: CapturedResourceManager, signal: AbortSignal, includeProperties = false): Promise<void> {
    return this.readRequired(key, true, includeProperties, target, signal);
  }

  private publishDeleted(key: string, target: CapturedResourceManager): void {
    target.origin.publish(() => target.inventory.remove(key));
    this.notifyDeleted(key, target.origin.publish);
  }

  private notifyDeleted(key: string, publish: (notify: () => void) => void): void {
    publish(() => this.onItemUpdate.execute(getPathParent(key)));
    publish(() => this.onItemDelete.execute(key));
  }

  private getPropertyValues(inventory: ResourceManagerInventory, key: string): Record<string, any> | null {
    const properties = inventory.get(key)?.properties;

    if (properties === null || (typeof properties === 'object' && !Array.isArray(properties))) {
      return properties;
    }

    throw new DetailsError(`Resource "${key}" properties are unavailable`);
  }

  private async executeWrite(
    command: ResourceManagerCommand,
    paths: readonly string[],
    target: CapturedResourceManager,
    refresh: (signal: AbortSignal) => Promise<void>,
  ): Promise<void> {
    const { origin, inventory } = target;
    const key = paths[0]!;
    const written = resourceKeyList([...paths]);
    const invalidate = () => origin.reconcile(() => inventory.invalidate(paths.map(path => ({ kind: 'item', path }))));
    const operation: ResourceManagerOperation = new ResourceManagerOperation(
      command,
      target.service,
      origin,
      async (execution, signal) => {
        if (command._tag === 'Properties') {
          await this.readRequired(key, false, true, target, signal);
          execution.selectProperties(this.getPropertyValues(inventory, key));
        }

        if (!(await this.admit(key, target, signal))) {
          throw new Error('Resource manager write admission interrupted');
        }

        await inventory.write(paths, origin, async () => {
          origin.assertCurrent();
          signal.throwIfAborted();

          try {
            await Effect.runPromise(execution.dispatch, { signal });
          } catch (error) {
            if (origin.isRelevant() && operation.receipt.entered.length > 0) {
              try {
                invalidate();
                origin.reconcile(() => this.onItemUpdate.execute(written));
              } catch (reconciliationError) {
                throw new AggregateError([error, reconciliationError], 'Resource manager write and reconciliation failed');
              }
            }

            throw error;
          }
        });

        origin.assertCurrent();
        signal.throwIfAborted();
        await refresh(signal);
        origin.publish(() => this.onDataUpdate.execute(key));
      },
      async signal => {
        origin.restartRead();

        if (operation.receipt.remaining.length === 0 || command._tag === 'Properties') {
          await refresh(signal);
        } else {
          invalidate();
          origin.reconcile(() => this.onItemUpdate.execute(written));
        }

        return operation.receipt.remaining.length === 0 ? 'Synchronized' : 'Reconciled';
      },
      target.work,
      () => {
        origin.reconcile(() => {
          inventory.acknowledge(paths);

          if (command._tag === 'Move') {
            inventory.retireDisplay(paths[1]!);
          } else if (command._tag === 'Create' || command._tag === 'WriteText') {
            inventory.retireDisplay(key);
          }

          if (command._tag === 'Move' || command._tag === 'Delete') {
            inventory.remove(key);
          }
        });

        if (command._tag === 'Move') {
          origin.reconcile(() => this.onMove.execute({ from: key, to: paths[1]! }));
          this.notifyDeleted(key, origin.reconcile);
          origin.reconcile(() => this.onDataOutdated.execute(key));
        }
      },
    );

    try {
      await Effect.runPromise(operation.execute);
      origin.assertCurrent();
      origin.release();
    } catch (error) {
      throw new ResourceManagerOperationFailed({ operation, cause: error });
    }
  }
}
