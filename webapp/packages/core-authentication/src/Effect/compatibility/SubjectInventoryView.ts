/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { SyncExecutor, TaskScheduler } from '@cloudbeaver/core-executor';
import {
  CachedMapAllKey,
  CachedResourceListEmptyKey,
  CachedResourceOffsetPageKey,
  CachedResourceOffsetPageListKey,
  CachedResourceOffsetPageTargetKey,
  CachedResourceParamKey,
  type ICachedResourceMetadata,
  type ICachedResourceOffsetPageOptions,
  isOffsetPageInRange,
  isOffsetPageOutdated,
  isResourceAlias,
  isResourceKeyList,
  type ResourceAlias,
  ResourceAliases,
  ResourceError,
  type ResourceKey,
  type ResourceKeyAlias,
  type ResourceKeyFlat,
  type ResourceKeyList,
  type ResourceKeyListAlias,
  type ResourceKeySimple,
  ResourceKeyUtils,
  ResourceLogger,
  ResourceMetadata,
  ResourceOffsetPagination,
  ResourceUseTracker,
  resourceKeyList,
} from '@cloudbeaver/core-resource';
import type { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { getFirstException, isContainsException } from '@cloudbeaver/core-utils';
import { Atom } from 'effect/reactivity';
import { observable, runInAction } from 'mobx';

import { type InventoryEntry, readInventoryRows, subjectInventoryRows } from '../state/subjectInventoryState.js';
import { captureSubjectInventory, type SubjectInventoryOperation, SubjectInventorySuperseded } from './captureSubjectInventory.js';

type Key = ResourceKey<string>;
type ListKey = ResourceKeyList<string> | ResourceKeyListAlias<string, any>;
type ExactKey = string | ResourceKeyAlias<string, any>;
type PageKey = ResourceAlias<string, Readonly<ICachedResourceOffsetPageOptions>>;
type Includes = readonly string[];

type CompatibilityState = {
  metadata: ResourceMetadata<string, ICachedResourceMetadata>;
  pages: ResourceOffsetPagination<string, ICachedResourceMetadata>;
  scheduler: TaskScheduler<Key>;
  deferredOutdates: Key[];
  epoch: number;
  mutationRevision: number;
};

interface SubjectInventoryOptions<Row extends object> {
  id(row: Row): string;
  admitUpdate?(): Promise<boolean>;
  admitRead?(target: SubjectInventoryTarget): Promise<(() => void) | null>;
  read(key: Key, operation: SubjectInventoryTarget, includes?: Includes): Promise<void>;
}

export type SubjectInventoryTarget = SubjectInventoryOperation & {
  readonly session: EffectSession;
};

export class SubjectInventoryView<Row extends object> {
  readonly onItemUpdate = new SyncExecutor<ResourceKeySimple<string>>(null);
  readonly onItemDelete = new SyncExecutor<ResourceKeySimple<string>>(null);
  readonly onDataOutdated = new SyncExecutor<Key>(null);
  readonly onDataUpdate = new SyncExecutor<Key>(null);
  readonly onDataError = new SyncExecutor<{ param: Key; exception: Error }>(null);
  readonly aliases: ResourceAliases<string>;
  readonly useTracker: ResourceUseTracker<string, ICachedResourceMetadata>;
  readonly offsetPagination: Pick<CompatibilityState['pages'], 'getPageInfo' | 'hasNextPage'> = {
    getPageInfo: key => this.state?.pages.getPageInfo(key),
    hasNextPage: key => this.state?.pages.hasNextPage(key) ?? false,
  };

  private readonly changed = observable.box(0);
  private readonly rows = subjectInventoryRows<Row>();
  private readonly projections = new WeakMap<object, Row>();
  private readonly demand: ResourceMetadata<string, ICachedResourceMetadata>;
  private readonly compatibility = Atom.make((): CompatibilityState => {
    const metadata = this.makeMetadata();

    return {
      metadata,
      pages: new ResourceOffsetPagination(metadata, key => key),
      scheduler: new TaskScheduler(this.isIntersect),
      deferredOutdates: [],
      epoch: 0,
      mutationRevision: 0,
    };
  }).pipe(Atom.keepAlive);

  constructor(
    private readonly name: string,
    private readonly effects: EffectCompatibilityBootstrap,
    private readonly isExpired: () => boolean,
    private readonly options: SubjectInventoryOptions<Row>,
  ) {
    const logger = new ResourceLogger(name);
    this.aliases = new ResourceAliases(logger, key => typeof key === 'string');
    this.demand = this.makeMetadata();
    this.useTracker = new ResourceUseTracker(logger, this.aliases, this.demand);
    this.aliases.add(CachedResourceParamKey, () => CachedMapAllKey);
    this.aliases.add(CachedMapAllKey, () => resourceKeyList(this.keys));
    this.aliases.add(CachedResourceListEmptyKey, () => resourceKeyList([]));
    this.aliases.add(CachedResourceOffsetPageTargetKey, key => key.options.target);
    this.aliases.add(CachedResourceOffsetPageKey, key => key.parent as Key, this.pageRows);
    this.aliases.add(CachedResourceOffsetPageListKey, key => key.parent as Key, this.pageRows);
  }

  private get entries(): ReadonlyMap<string, InventoryEntry<Row>> {
    return readInventoryRows(this.session?.registry, this.rows);
  }

  get keys(): string[] {
    return Array.from(this.entries.keys());
  }

  get values(): Row[] {
    return Array.from(this.entries.values(), entry => this.project(entry));
  }

  get data(): Map<string, Row> {
    return new Map(Array.from(this.entries, ([id, entry]) => [id, this.project(entry)]));
  }

  private project(entry: InventoryEntry<Row>): Row {
    let projection = this.projections.get(entry.identity);

    if (!projection) {
      projection = observable({ ...entry.value });
      this.projections.set(entry.identity, projection);
    }

    return projection;
  }

  private get session(): EffectSession | undefined {
    this.changed.get();
    const session = this.effects.applicationIfInitialized?.current;

    return session?.active && !this.isExpired() ? session : undefined;
  }

  private get state(): CompatibilityState | undefined {
    return this.session?.registry.get(this.compatibility);
  }

  observe(): () => void {
    let stopRows: (() => void) | undefined;
    const changed = () => runInAction(() => this.changed.set(this.changed.get() + 1));
    const application = this.effects.application;
    let previous: EffectSession | undefined;

    const stopSession = application.registry.subscribe(
      application.session,
      result => {
        const session = result._tag === 'Success' && result.value.active ? result.value : undefined;

        if (session === previous) {
          return;
        }

        const retired = previous;
        previous = session;
        stopRows?.();
        stopRows = session?.active ? session.registry.subscribe(this.rows, changed) : undefined;
        runInAction(() => {
          changed();

          if (retired) {
            this.onDataUpdate.execute(this.aliases.transformToAlias(CachedResourceParamKey));
          }
        });
      },
      { immediate: true },
    );

    return () => {
      stopSession();
      stopRows?.();
    };
  }

  capture(): SubjectInventoryTarget {
    const session = this.session;

    if (!session) {
      throw new SubjectInventorySuperseded('The subject inventory session is unavailable');
    }

    const state = session.registry.get(this.compatibility);
    const epoch = state.epoch;

    return { session, ...captureSubjectInventory(session, () => this.session === session && state.epoch === epoch) };
  }

  readonly getName = (): string => this.name;

  readonly isEqual = (key: Key, other: Key): boolean => {
    if (key === other) {
      return true;
    }

    if (isResourceAlias(key) && isResourceAlias(other)) {
      return this.aliases.transformToAlias(key).isEqual(this.aliases.transformToAlias(other));
    }

    if (isResourceAlias(key) || isResourceAlias(other)) {
      return false;
    }

    return ResourceKeyUtils.isEqual(key, other, (a, b) => a === b);
  };

  readonly isIntersect = (key: Key, other: Key): boolean => {
    if (key === other) {
      return true;
    }

    if (isResourceAlias(key) && isResourceAlias(other)) {
      return this.isEqual(key, other);
    }

    return ResourceKeyUtils.isIntersect(
      isResourceAlias(key) ? this.aliases.transformToKey(key) : key,
      isResourceAlias(other) ? this.aliases.transformToKey(other) : other,
      (a, b) => a === b,
    );
  };

  get(key: ExactKey): Row | undefined;
  get(key: ListKey): (Row | undefined)[];
  get(key: Key): Row | (Row | undefined)[] | undefined;
  get(key: Key): Row | (Row | undefined)[] | undefined {
    const rows = this.entries;

    return ResourceKeyUtils.map(this.aliases.transformToKey(key), id => {
      const entry = rows.get(id);

      return entry && this.project(entry);
    });
  }

  readonly readResourceValue = (key: Key | null): Row | (Row | undefined)[] | undefined => (key === null ? undefined : this.get(key));
  readonly has = (key: string): boolean => this.entries.has(key);

  getException(key: ResourceKeyFlat<string>): Error | null;
  getException(key: ResourceKeyList<string>): Error[] | null;
  getException(key: Key): Error | Error[] | null;
  getException(key: Key): Error | Error[] | null {
    const state = this.state;

    if (!state) {
      return null;
    }

    if (isResourceKeyList(key)) {
      return state.metadata.map(key, value => value?.exception).filter((error): error is Error => !!error);
    }

    return state.metadata.map(key, value => value?.exception ?? null);
  }

  readonly isLoaded = (key: Key = CachedResourceParamKey, includes?: Includes): boolean => {
    const state = this.state;

    if (!state?.metadata.has(key)) {
      return false;
    }

    const page = this.pageKey(key);
    const info = page && state.pages.getPageInfo(page);

    return (
      (!page || (!!info && isOffsetPageInRange(info, page.options))) &&
      state.metadata.every(key, value => value.loaded && (!includes || includes.every(include => value.includes.includes(include))))
    );
  };

  readonly isOutdated = (key: Key = CachedResourceParamKey, includes?: Includes): boolean => {
    const state = this.state;

    if (!state?.metadata.has(key)) {
      return true;
    }

    const page = this.pageKey(key);

    if (page) {
      const info = state.pages.getPageInfo(page);

      if (!info || !isOffsetPageInRange(info, page.options) || isOffsetPageOutdated(info.pages, page.options)) {
        return true;
      }
    }

    return state.metadata.some(
      key,
      value =>
        !value.loaded || value.outdated || !!includes?.some(include => !value.includes.includes(include) || value.outdatedIncludes.includes(include)),
    );
  };

  readonly isLoading = (key: Key = CachedResourceParamKey): boolean => this.state?.metadata.some(key, value => value.loading) ?? false;

  readonly isLoadable = (key: Key = CachedResourceParamKey, includes?: Includes): boolean =>
    !isContainsException(this.getException(key)) && (!this.isLoaded(key, includes) || this.isOutdated(key, includes));

  readonly cleanError = (key: Key): void => {
    runInAction(() =>
      this.state?.metadata.update(key, value => {
        value.exception = null;
      }),
    );
  };

  readonly markOutdated = (key: Key = CachedResourceParamKey): void => {
    const state = this.state;

    if (!state) {
      this.onDataOutdated.execute(this.aliases.transformToKey(key));
      return;
    }

    const busy = key === CachedResourceParamKey ? state.scheduler.executing : state.scheduler.isExecuting(key);

    if (busy && !state.deferredOutdates.some(pending => this.isIntersect(key, pending))) {
      state.deferredOutdates.push(key);
      return;
    }

    this.publishOutdated(state, key);
  };

  readonly clear = (): void => {
    const session = this.session;

    if (!session) {
      return;
    }

    const state = session.registry.get(this.compatibility);
    runInAction(() => {
      state.epoch++;
      state.metadata.clear();
      state.deferredOutdates = [];
      state.scheduler = new TaskScheduler(this.isIntersect);
      session.registry.set(this.rows, new Map());
      this.demand.clear();
      this.useTracker.clear();
      this.onDataUpdate.execute(this.aliases.transformToAlias(CachedResourceParamKey));
    });
  };

  load(key: ExactKey, includes?: Includes): Promise<Row>;
  load(key?: ListKey, includes?: Includes): Promise<Row[]>;
  load(key: Key, includes?: Includes): Promise<Row | Row[]>;
  load(key: Key = CachedMapAllKey, includes?: Includes): Promise<Row | Row[]> {
    return this.read(key, false, includes);
  }

  refresh(key: ExactKey, includes?: Includes): Promise<Row>;
  refresh(key?: ListKey, includes?: Includes): Promise<Row[]>;
  refresh(key: Key, includes?: Includes): Promise<Row | Row[]>;
  refresh(key: Key = CachedMapAllKey, includes?: Includes): Promise<Row | Row[]> {
    return this.read(key, true, includes);
  }

  async update(target: SubjectInventoryTarget, key: string, write: () => Promise<void>): Promise<void> {
    const state = target.session.registry.get(this.compatibility);

    const admitted = this.options.admitUpdate ? await this.options.admitUpdate() : true;
    target.assertCurrent();

    if (!admitted) {
      return;
    }

    await state.scheduler.waitRelease(key);
    target.assertCurrent();
    await state.scheduler.schedule(
      key,
      async () => {
        target.assertCurrent();
        this.markLoading(state, key, true);

        try {
          await write();
          target.assertCurrent();
          this.markUpdated(state, key);
        } finally {
          if (this.isCurrent(target)) {
            this.markLoading(state, key, false);
          }
        }
      },
      {
        success: () => {
          target.assertCurrent();
          this.dataUpdated(state, key);
        },
        after: () => this.flushOutdates(target, state),
      },
    );
  }

  async readTarget(target: SubjectInventoryTarget, key: string): Promise<void> {
    await this.read(key, true, undefined, target);
  }

  acknowledgeMutation(target: SubjectInventoryTarget): void {
    target.assertCurrent();
    target.session.registry.get(this.compatibility).mutationRevision++;
  }

  private async readAfterMutations(state: CompatibilityState, key: Key, target: SubjectInventoryTarget, includes?: Includes): Promise<void> {
    for (;;) {
      target.assertCurrent();
      const revision = state.mutationRevision;
      const assertCurrent = () => {
        target.assertCurrent();

        if (state.mutationRevision !== revision) {
          throw new SubjectInventorySuperseded('A subject inventory mutation superseded the read');
        }
      };

      try {
        await this.options.read(
          key,
          {
            ...target,
            assertCurrent,
            run: (request, assertDispatch, assertPublication) =>
              target.run(
                request,
                () => {
                  assertCurrent();
                  assertDispatch?.();
                },
                () => {
                  assertCurrent();
                  assertPublication?.();
                },
              ),
          },
          includes,
        );
        assertCurrent();
        return;
      } catch (error) {
        target.assertCurrent();

        if (state.mutationRevision === revision) {
          throw error;
        }
      }
    }
  }

  set(target: SubjectInventoryTarget, rows: readonly Row[], single = false): void {
    target.assertCurrent();

    if (!rows.length) {
      return;
    }

    const { registry } = target.session;
    const state = registry.get(this.compatibility);
    const ids = rows.map(this.options.id);
    const key = single ? ids[0]! : resourceKeyList(ids);

    runInAction(() => {
      const next = new Map(registry.get(this.rows));
      rows.forEach((row, index) => {
        const id = ids[index]!;
        next.set(id, { value: { ...next.get(id)?.value, ...row }, identity: {} });
      });

      registry.set(this.rows, next);
      this.markUpdated(state, key);
      this.markLoaded(state, key);
      this.clearError(state, key);
      this.onItemUpdate.execute(key);
    });
  }

  patch(target: SubjectInventoryTarget, id: string, fields: Partial<Row>): void {
    target.assertCurrent();
    this.patchRows(target.session, rowId => (rowId === id ? fields : undefined));
  }

  patchAll(fields: (row: Row) => Partial<Row> | undefined): void {
    const session = this.session;

    if (session) {
      this.patchRows(session, (_id, row) => fields(row));
    }
  }

  private patchRows(session: EffectSession, patch: (id: string, row: Row) => Partial<Row> | undefined): void {
    const { registry } = session;
    const previous = registry.get(this.rows);
    let next: Map<string, InventoryEntry<Row>> | undefined;

    runInAction(() => {
      for (const [id, entry] of previous) {
        const fields = patch(id, entry.value);

        if (!fields) {
          continue;
        }

        next ??= new Map(previous);
        next.set(id, { ...entry, value: { ...entry.value, ...fields } });
        const projection = this.projections.get(entry.identity);

        if (projection) {
          Object.assign(projection, fields);
        }
      }

      if (next) {
        registry.set(this.rows, next);
      }
    });
  }

  delete(target: SubjectInventoryTarget, key: ResourceKeySimple<string>): void {
    target.assertCurrent();

    if (isResourceKeyList(key) && key.length === 0) {
      return;
    }

    const { registry } = target.session;
    const state = registry.get(this.compatibility);

    runInAction(() => {
      ResourceKeyUtils.forEach(key, id => state.metadata.delete(CachedResourceOffsetPageTargetKey(id)));
      this.onItemDelete.execute(key);
      target.assertCurrent();
      const next = new Map(registry.get(this.rows));
      ResourceKeyUtils.forEach(key, id => next.delete(id));
      registry.set(this.rows, next);
      state.metadata.delete(key);
      this.markUpdated(state, key);
    });
  }

  setPage(target: SubjectInventoryTarget, key: PageKey, ids: string[], hasNextPage: boolean): void {
    target.assertCurrent();
    const { pages } = target.session.registry.get(this.compatibility);
    runInAction(() => pages.setPage(key, ids, hasNextPage));
  }

  private async read(key: Key, refresh: boolean, includes?: Includes, target = this.capture()): Promise<Row | Row[]> {
    const state = target.session.registry.get(this.compatibility);

    if (isResourceAlias(key)) {
      key = this.aliases.transformToAlias(key);
    }

    if (!refresh) {
      const error = this.getException(key);

      if (isContainsException(error)) {
        throw getFirstException(error);
      }

      if (!this.isLoadable(key, includes)) {
        return this.get(key) as Row | Row[];
      }

      await state.scheduler.waitRelease(key);
      target.assertCurrent();

      if (!this.isLoadable(key, includes)) {
        return this.get(key) as Row | Row[];
      }
    }

    const assertAdmission = this.options.admitRead ? await this.options.admitRead(target) : undefined;
    target.assertCurrent();

    if (assertAdmission === null) {
      return this.get(key) as Row | Row[];
    }

    const assertReadCurrent = () => {
      target.assertCurrent();
      assertAdmission?.();
    };

    const readTarget: SubjectInventoryTarget = { ...target, assertCurrent: assertReadCurrent };

    let accepted = false;
    await state.scheduler.schedule(
      key,
      async () => {
        assertReadCurrent();

        if (!refresh && !this.isLoadable(key, includes)) {
          return;
        }

        this.markLoading(state, key, true);

        try {
          await this.readAfterMutations(state, key, readTarget, includes);
          assertReadCurrent();
          this.markUpdated(state, key);
          this.markLoaded(state, key, includes);
          accepted = true;
        } finally {
          if (this.isCurrent(target)) {
            this.markLoading(state, key, false);
          }
        }
      },
      {
        before: () => {
          if (refresh && this.isCurrent(target)) {
            this.publishOutdated(state, key);
          }
        },
        success: () => {
          if (accepted) {
            assertReadCurrent();
            this.dataUpdated(state, key);
          }
        },
        error: (cause: unknown) => {
          if (this.isCurrent(readTarget) && !(cause instanceof SubjectInventorySuperseded)) {
            this.markError(state, target, key, cause);
          }
        },
        after: () => this.flushOutdates(target, state),
      },
    );

    assertReadCurrent();

    return this.get(key) as Row | Row[];
  }

  private readonly pageRows = <T extends ResourceKeySimple<string>>(page: PageKey, key: T): T => {
    if (!isResourceKeyList(key)) {
      return key;
    }

    const ids = new Set<string>();
    const { offset, limit } = page.options;

    for (const range of this.offsetPagination.getPageInfo(page)?.pages ?? []) {
      if (range.isHasCommonSegment(offset, offset + limit)) {
        for (const id of range.get(offset, offset + limit)) {
          ids.add(id);
        }
      }
    }

    return resourceKeyList(key.filter(id => ids.has(id))) as T;
  };

  private makeMetadata() {
    return new ResourceMetadata<string, ICachedResourceMetadata>(
      this.aliases,
      () => ({
        loaded: false,
        loading: false,
        outdated: true,
        exception: null,
        includes: observable([]),
        outdatedIncludes: observable([]),
        dependencies: observable([]),
      }),
      (a, b) => a === b,
      key => key,
    );
  }

  private pageKey(key: Key): PageKey | undefined {
    return this.aliases.isAlias(key, CachedResourceOffsetPageKey) || this.aliases.isAlias(key, CachedResourceOffsetPageListKey);
  }

  private publishOutdated(state: CompatibilityState, key: Key): void {
    const page = this.pageKey(key);

    runInAction(() => {
      state.metadata.update(key, value => {
        value.outdated = true;
        value.outdatedIncludes = observable([...value.includes]);
        value.offsetPage?.pages.forEach(range => {
          if (!page || range.isHasCommonSegment(page.options.offset, page.options.offset + page.options.limit)) {
            range.setOutdated(true);
          }
        });
      });

      if (isResourceAlias(key)) {
        key = this.aliases.transformToKey(key);
        state.metadata.update(key, value => {
          value.outdated = true;
          value.outdatedIncludes = observable([...value.includes]);
          value.offsetPage?.pages.forEach(range => range.setOutdated(true));
        });
      }

      this.onDataOutdated.execute(key);
    });
  }

  private markUpdated(state: CompatibilityState, key: Key): void {
    const page = this.pageKey(key);
    runInAction(() => {
      state.metadata.update(key, value => {
        value.outdated = false;

        if (page) {
          value.offsetPage?.pages.forEach(range => {
            if (range.isInRange(page.options.offset, page.options.offset + page.options.limit)) {
              range.setOutdated(false);
            }
          });
        }
      });

      if (isResourceAlias(key)) {
        state.metadata.update(this.aliases.transformToKey(key), value => {
          value.outdated = false;
        });
      }
    });
  }

  private markLoaded(state: CompatibilityState, key: Key, includes?: Includes): void {
    const commit = (value: ICachedResourceMetadata) => {
      value.loaded = true;

      if (includes) {
        value.includes.push(...includes.filter(include => !value.includes.includes(include)));
        value.outdatedIncludes = observable(value.outdatedIncludes.filter(include => !includes.includes(include)));
      }
    };

    runInAction(() => {
      state.metadata.update(key, commit);

      if (isResourceAlias(key)) {
        state.metadata.update(this.aliases.transformToKey(key), commit);
      }
    });
  }

  private markLoading(state: CompatibilityState, key: Key, loading: boolean): void {
    runInAction(() =>
      state.metadata.update(key, value => {
        value.loading = loading;
      }),
    );
  }

  private clearError(state: CompatibilityState, key: Key): void {
    state.metadata.update(key, value => {
      value.exception = null;
    });
  }

  private dataUpdated(state: CompatibilityState, key: Key): void {
    runInAction(() => {
      this.clearError(state, key);
      this.onDataUpdate.execute(isResourceAlias(key) ? this.aliases.transformToAlias(key) : key);
    });
  }

  private markError(state: CompatibilityState, target: SubjectInventoryTarget, key: Key, cause: unknown): void {
    const page = this.pageKey(key);
    const exception = new ResourceError(
      {
        cleanError: () => {
          if (this.isCurrent(target)) {
            this.cleanError(key);
          }
        },
        markOutdated: () => {
          if (this.isCurrent(target)) {
            this.markOutdated(key);
          }
        },
      },
      key,
      cause instanceof Error ? cause.message : String(cause),
      { cause },
    );

    runInAction(() => {
      state.metadata.update(key, value => {
        value.exception = exception;
        value.outdated = false;
        value.offsetPage?.pages.forEach(range => {
          if (!page || range.isInRange(page.options.offset, page.options.offset + page.options.limit)) {
            range.setOutdated(false);
          }
        });
      });

      this.onDataError.execute({ param: isResourceAlias(key) ? this.aliases.transformToAlias(key) : key, exception });
    });
  }

  private flushOutdates(target: SubjectInventoryTarget, state: CompatibilityState): void {
    if (!this.isCurrent(target)) {
      return;
    }

    const pending = state.deferredOutdates;
    state.deferredOutdates = [];

    for (const key of pending) {
      this.publishOutdated(state, key);
    }
  }

  private isCurrent(target: SubjectInventoryTarget): boolean {
    try {
      target.assertCurrent();
      return true;
    } catch {
      return false;
    }
  }
}
