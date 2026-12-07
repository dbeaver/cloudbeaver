/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { AppAuthService } from '@cloudbeaver/core-authentication';
import { injectable } from '@cloudbeaver/core-di';
import { type ISyncExecutor, SyncExecutor } from '@cloudbeaver/core-executor';
import { isResourceAlias, type ResourceKey, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { type ILoadableState, LoadingError } from '@cloudbeaver/core-utils';
import { Cause, Effect, Semaphore } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';
import { createAtom } from 'mobx';

import type { IConnectionInfoParams } from '../CONNECTION_INFO_PARAM_SCHEMA.js';
import {
  ConnectionInfoActiveProjectKey,
  ConnectionInfoProjectKey,
  ConnectionInfoResource,
  isConnectionInfoParamEqual,
} from '../ConnectionInfoResource.js';
import { type IConnectionExecutionContextInfo, NOT_INITIALIZED_CONTEXT_ID } from './ExecutionContextInfo.js';
import { runExecutionContextRequest, toCompatibleExecutionContext } from './executionContextTransport.js';

type Info = IConnectionExecutionContextInfo;
type Scope = { readonly projectId?: string; readonly connectionId?: string; readonly contextId?: string };
type Status = AsyncResult.AsyncResult<void, unknown>;

interface IEntry {
  readonly identity: object;
  readonly info: Info;
}

interface IQuery {
  readonly status: Atom.Writable<Status>;
  flight?: Promise<void>;
}

function inScope(info: Pick<Info, 'projectId' | 'connectionId' | 'id'>, { projectId, connectionId, contextId }: Scope): boolean {
  return (
    (projectId === undefined || info.projectId === projectId) &&
    (connectionId === undefined || info.connectionId === connectionId) &&
    (contextId === undefined || info.id === contextId)
  );
}

@injectable(() => [EffectCompatibilityBootstrap, ConnectionInfoResource, AppAuthService])
export class ConnectionExecutionContexts {
  readonly onUpdated: ISyncExecutor<readonly string[]> = new SyncExecutor();
  readonly onRemoved: ISyncExecutor<readonly string[]> = new SyncExecutor();
  private readonly sessions = new WeakMap<EffectSession, ReturnType<ConnectionExecutionContexts['createSession']>>();
  private readonly observers = new WeakMap<object, ReturnType<typeof createAtom>>();

  constructor(
    private readonly effects: EffectCompatibilityBootstrap,
    private readonly connectionInfoResource: ConnectionInfoResource,
    private readonly appAuthService: AppAuthService,
  ) {}

  get current(): EffectSession | undefined {
    const session = this.effects.applicationIfInitialized?.current;
    return session?.active ? session : undefined;
  }

  get values(): readonly Info[] {
    const session = this.current;
    return session ? [...this.read(session, this.state(session).entries).values()].map(entry => entry.info) : [];
  }

  get(id: string, session = this.current): Info | undefined {
    return this.entry(id, session)?.info;
  }

  identity(id: string, session: EffectSession): object | undefined {
    return this.entry(id, session)?.identity;
  }

  subscribeInventory(session: EffectSession, listener: () => void): () => void {
    if (this.current !== session) {
      return () => {};
    }

    return session.registry.subscribe(this.sessionState(session).entries, () => {
      if (this.current === session) {
        try {
          listener();
        } catch (error) {
          console.error(error);
        }
      }
    });
  }

  subscribeContext(id: string, session: EffectSession, identity: object, listener: () => void): () => void {
    if (!session.active) {
      return () => {};
    }

    const { registry } = session;
    const { entries } = this.state(session);
    const select = (snapshot: ReadonlyMap<string, IEntry>) => {
      const entry = snapshot.get(id);

      return entry?.identity === identity ? entry : undefined;
    };

    let previous = select(registry.get(entries));

    return registry.subscribe(entries, snapshot => {
      if (!session.active) {
        return;
      }

      const next = select(snapshot);

      if (next !== previous) {
        previous = next;

        try {
          listener();
        } catch (error) {
          console.error(error);
        }
      }
    });
  }

  load(scope: Scope = {}): Promise<void> {
    const session = this.requireSession();
    const state = this.state(session);
    const query = state.query(scope);

    return this.loadQuery(session, scope, query, session.registry.get(query.status)._tag === 'Failure');
  }

  refresh(): Promise<void> {
    const session = this.requireSession();
    return this.loadQuery(session, {}, this.state(session).query({}), true);
  }

  loader(getScope: () => Scope | null): ILoadableState {
    const session = this.current;
    const bound = () => {
      const scope = getScope();
      return session?.active && scope ? { scope, query: this.state(session).query(scope) } : undefined;
    };

    const status = () => {
      const query = bound()?.query;
      return session?.active && query ? this.read(session, query.status) : undefined;
    };

    const load = async (force: boolean) => {
      const binding = bound();

      if (session && binding) {
        await this.loadQuery(session, binding.scope, binding.query, force);
      }
    };

    return {
      isLoaded: () => (status()?._tag ?? 'Success') === 'Success',
      isLoading: () => status()?.waiting === true,
      isOutdated: () => status()?._tag === 'Initial',
      isError: () => status()?._tag === 'Failure',
      get exception() {
        const result = status();
        return result?._tag === 'Failure'
          ? new LoadingError(() => void load(true).catch(() => {}), undefined, { cause: Cause.squash(result.cause) })
          : null;
      },
      load: () => load(false),
      reload: () => load(true),
    };
  }

  async create(
    { projectId, connectionId }: IConnectionInfoParams,
    defaultCatalog?: string,
    defaultSchema?: string,
    session = this.requireSession(),
  ): Promise<Info> {
    const key = { projectId, connectionId };
    const state = this.state(session);
    const current = state.command(key);

    return await state.run(async () => {
      const { context } = await runExecutionContextRequest(
        session,
        current.enter,
        api => api.executionContextCreate({ ...key, defaultCatalog, defaultSchema }),
        'write',
      );

      const info = toCompatibleExecutionContext(context);

      if (!isConnectionInfoParamEqual(key, info) || info.id === NOT_INITIALIZED_CONTEXT_ID) {
        throw new Error('Execution context creation acknowledgement did not match the requested connection');
      }

      if (current.active()) {
        state.publishWrite(info);
      }

      return structuredClone(info);
    });
  }

  async update(
    id: string,
    defaultCatalog: string | undefined,
    defaultSchema: string | undefined,
    session: EffectSession,
    identity: object,
  ): Promise<Info> {
    const state = this.state(session);
    const info = this.get(id, session);

    if (!info) {
      throw new Error('Execution context not found');
    }

    const { projectId, connectionId } = info;
    const current = state.command(info, { id, identity });

    return await state.run(async () => {
      const { context: updated } = await runExecutionContextRequest(
        session,
        current.enter,
        api => api.executionContextUpdate({ projectId, connectionId, contextId: id, defaultCatalog, defaultSchema }),
        'write',
      );

      if (!updated) {
        throw new Error(`Execution context update was not acknowledged (${id})`);
      }

      const result = { ...(current.active() ? (this.get(id, session) ?? info) : info), defaultCatalog, defaultSchema };

      if (current.active()) {
        state.publishWrite(result);
      }

      return structuredClone(result);
    });
  }

  async destroy(id: string, session: EffectSession, identity: object): Promise<void> {
    const info = this.get(id, session);

    if (!info || this.identity(id, session) !== identity) {
      return;
    }

    const { projectId, connectionId } = info;
    const state = this.state(session);
    const current = state.command(info, { id, identity });
    await state.run(async () => {
      const { sqlContextDestroy } = await runExecutionContextRequest(
        session,
        current.enter,
        api => api.executionContextDestroy({ projectId, connectionId, contextId: id }),
        'write',
      );

      if (!sqlContextDestroy) {
        throw new Error(`Execution context deletion was not acknowledged (${id})`);
      }

      if (current.active()) {
        state.remove(id);
      }
    });
  }

  private loadQuery(session: EffectSession, scope: Scope, query: IQuery, force: boolean): Promise<void> {
    if (!session.active) {
      return Promise.reject(new Error('The execution context session is no longer active'));
    }

    const { registry } = session;

    if (query.flight) {
      return query.flight;
    }

    const previous = registry.get(query.status);

    if (!force && previous._tag === 'Success') {
      return Promise.resolve();
    }

    if (!force && previous._tag === 'Failure') {
      return Promise.reject(Cause.squash(previous.cause));
    }

    const state = this.state(session);
    const lifetime = state.captureClear();
    let valid = lifetime;
    query.flight = state
      .run(async () => {
        if (!lifetime() || (await this.appAuthService.isAuthNeeded())) {
          throw new Error('Execution context reads require an active authenticated session');
        }

        if (!lifetime()) {
          throw new Error('The execution context read was superseded');
        }

        const prerequisite = scope.projectId ? ConnectionInfoProjectKey(scope.projectId) : ConnectionInfoActiveProjectKey;

        if (this.connectionInfoResource.getException(prerequisite)) {
          await this.connectionInfoResource.refresh(prerequisite);
        } else {
          await this.connectionInfoResource.load(prerequisite);
        }

        valid = state.captureRead(lifetime);
        const enter = () => {
          if (!valid() || !this.appAuthService.authenticated) {
            throw new Error('The execution context read was superseded');
          }
        };

        const known = scope.contextId ? this.get(scope.contextId, session) : undefined;
        const expected = known && inScope(known, scope) ? known : undefined;
        const variables = { ...scope, projectId: scope.projectId ?? expected?.projectId, connectionId: scope.connectionId ?? expected?.connectionId };
        const { contexts } = await runExecutionContextRequest(session, enter, api => api.executionContextList(variables), 'read');
        enter();
        const values = contexts.flatMap(row =>
          row && row.id !== NOT_INITIALIZED_CONTEXT_ID && inScope(row, variables) ? [toCompatibleExecutionContext(row)] : [],
        );

        state.publishRead(variables, values);

        if (valid()) {
          registry.set(query.status, AsyncResult.success(undefined));
        }
      })
      .catch((error: unknown) => {
        if (valid()) {
          registry.set(query.status, AsyncResult.failure(Cause.fail(error)));
        }

        throw error;
      })
      .finally(() => {
        query.flight = undefined;

        if (session.active && registry.get(query.status).waiting) {
          registry.set(query.status, AsyncResult.initial());
        }
      });

    registry.set(query.status, AsyncResult.initial(true));

    return query.flight;
  }

  private createSession(session: EffectSession) {
    const { registry } = session;
    const entries = Atom.make<ReadonlyMap<string, IEntry>>(new Map()).pipe(Atom.keepAlive);
    const queries = new Map<string, IQuery>();
    const lane = Semaphore.makeUnsafe(1);
    const epochs = new Map<string, number>();
    let revision = 0;
    let clear = 0;

    const invalidate = () => {
      revision++;

      for (const query of queries.values()) {
        registry.set(query.status, AsyncResult.initial(!!query.flight));
      }
    };

    const reconcile = (scope: Scope | null, values: readonly Info[]) => {
      const previous = registry.get(entries);
      const next = new Map(previous);
      const received = new Set(values.map(value => value.id));
      const removed: string[] = [];

      if (scope) {
        for (const [id, entry] of previous) {
          if (inScope(entry.info, scope) && !received.has(id)) {
            next.delete(id);
            removed.push(id);
          }
        }
      }

      for (const value of values) {
        const existing = previous.get(value.id);
        const same = existing && isConnectionInfoParamEqual(existing.info, value);

        if (existing && !same) {
          removed.push(value.id);
        }

        next.set(value.id, { info: value, identity: same ? existing.identity : {} });
      }

      registry.set(entries, next);

      if (removed.length) {
        this.onRemoved.execute(removed);
      }

      if (session.active && values.length) {
        this.onUpdated.execute(values.map(value => value.id));
      }
    };

    const connectionId = ({ projectId, connectionId }: IConnectionInfoParams) => JSON.stringify([projectId, connectionId]);
    const removeConnections = (keys: ResourceKey<IConnectionInfoParams>) => {
      if (!session.active) {
        return;
      }

      Atom.batch(() => {
        invalidate();

        if (isResourceAlias(keys)) {
          clear++;
          reconcile({}, []);
        } else {
          ResourceKeyUtils.forEach(keys, key => {
            const id = connectionId(key);
            epochs.set(id, (epochs.get(id) ?? 0) + 1);
          });

          const removed = [...registry.get(entries).values()].filter(({ info }) =>
            ResourceKeyUtils.some(keys, key => isConnectionInfoParamEqual(key, info)),
          );

          if (removed.length) {
            const next = new Map(registry.get(entries));

            for (const { info } of removed) {
              next.delete(info.id);
            }

            registry.set(entries, next);
            this.onRemoved.execute(removed.map(({ info }) => info.id));
          }
        }
      });
    };

    const watch = Atom.make(get => {
      const reset = () => {
        if (session.active) {
          Atom.batch(() => {
            clear++;
            invalidate();
            reconcile({}, []);
          });
        }
      };

      const outdated = () => {
        if (session.active) {
          Atom.batch(invalidate);
        }
      };

      this.connectionInfoResource.onConnectionClose.addHandler(removeConnections);
      this.connectionInfoResource.onItemDelete.addHandler(removeConnections);
      this.connectionInfoResource.onClear.addHandler(reset);
      this.connectionInfoResource.onDataOutdated.addHandler(outdated);
      get.addFinalizer(() => {
        this.connectionInfoResource.onConnectionClose.removeHandler(removeConnections);
        this.connectionInfoResource.onItemDelete.removeHandler(removeConnections);
        this.connectionInfoResource.onClear.removeHandler(reset);
        this.connectionInfoResource.onDataOutdated.removeHandler(outdated);
      });
    }).pipe(Atom.keepAlive);

    return {
      entries,
      watch: () => registry.get(watch),
      query: ({ projectId, connectionId, contextId }: Scope): IQuery => {
        const key = JSON.stringify([projectId, connectionId, contextId]);
        let query = queries.get(key);

        if (!query) {
          query = { status: Atom.make<Status>(AsyncResult.initial()).pipe(Atom.keepAlive) };
          queries.set(key, query);
        }

        return query;
      },
      run: <A>(request: () => Promise<A>) => Effect.runPromise(lane.withPermit(Effect.tryPromise({ try: request, catch: error => error }))),
      captureClear: () => {
        const captured = clear;
        return () => session.active && clear === captured;
      },
      captureRead: (lifetime: () => boolean) => {
        const captured = revision;
        return () => lifetime() && revision === captured;
      },
      command: (key: IConnectionInfoParams, context?: { id: string; identity: object }) => {
        const captured = clear;
        const id = connectionId(key);
        const epoch = epochs.get(id);
        const active = () =>
          session.active &&
          clear === captured &&
          epochs.get(id) === epoch &&
          this.appAuthService.authenticated &&
          this.connectionInfoResource.isConnected(key) &&
          (!context || registry.get(entries).get(context.id)?.identity === context.identity);

        return {
          active,
          enter: () => {
            if (!active()) {
              throw new Error('The execution context write is no longer admitted');
            }
          },
        };
      },
      publishRead: (scope: Scope, values: readonly Info[]) => reconcile(scope, values),
      publishWrite: (info: Info) =>
        Atom.batch(() => {
          invalidate();
          reconcile(null, [info]);
        }),
      remove: (id: string) =>
        Atom.batch(() => {
          invalidate();
          reconcile({ contextId: id }, []);
        }),
    };
  }

  private entry(id: string, session?: EffectSession): IEntry | undefined {
    return session?.active ? this.read(session, this.state(session).entries).get(id) : undefined;
  }

  private requireSession(): EffectSession {
    const session = this.current;

    if (!session) {
      throw new Error('The execution context session is no longer active');
    }

    return session;
  }

  private state(session: EffectSession) {
    const state = this.sessionState(session);
    state.watch();

    return state;
  }

  private sessionState(session: EffectSession) {
    let state = this.sessions.get(session);

    if (!state) {
      state = this.createSession(session);
      this.sessions.set(session, state);
    }

    return state;
  }

  private read<A>(session: EffectSession, source: Atom.Atom<A>): A {
    let observation = this.observers.get(source);

    if (!observation) {
      let release: (() => void) | undefined;
      const observer = createAtom(
        'ConnectionExecutionContexts',
        () => {
          if (session.active) {
            release = session.registry.subscribe(source, () => observer.reportChanged());
          }
        },
        () => {
          release?.();
          release = undefined;
        },
      );

      observation = observer;
      this.observers.set(source, observation);
    }

    observation.reportObserved();

    return session.registry.get(source);
  }
}
