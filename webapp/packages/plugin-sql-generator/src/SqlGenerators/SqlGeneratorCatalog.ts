/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { NavTreeResource } from '@cloudbeaver/core-navigation-tree';
import { isResourceAlias, type ResourceKey, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import type { SqlQueryGenerator } from '@cloudbeaver/core-sdk';
import { sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { type ILoadableState, LoadingError } from '@cloudbeaver/core-utils';
import { Cause, Effect, Layer, Option } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';
import { createAtom } from 'mobx';

import { SqlGeneratorRead } from './SqlGeneratorRead.js';

type Catalog = readonly SqlQueryGenerator[];
const empty: Catalog = Object.freeze([]);

interface SqlGeneratorQuery {
  readonly result: Atom.Atom<AsyncResult.AsyncResult<Catalog, unknown>>;
  readonly load: () => Promise<Catalog>;
  readonly refresh: () => void;
  readonly menuObservation: ReturnType<typeof createAtom>;
}

@injectable(() => [NavTreeResource, EffectCompatibilityBootstrap])
export class SqlGeneratorCatalog {
  private readonly sessions = new WeakMap<EffectSession, (key: string) => SqlGeneratorQuery>();

  constructor(
    private readonly navTreeResource: NavTreeResource,
    private readonly effects: EffectCompatibilityBootstrap,
  ) {}

  get(nodeIds: readonly string[]): Catalog {
    const session = this.effects.application.current;

    if (!session?.active || nodeIds.length === 0) {
      return empty;
    }

    const query = this.query(session, nodeIds);
    query.menuObservation.reportObserved();

    return Option.getOrElse(AsyncResult.value(session.registry.get(query.result)), () => empty);
  }

  async load(nodeIds: readonly string[]): Promise<Catalog> {
    const session = this.effects.application.current;

    return session?.active && nodeIds.length > 0 ? await this.query(session, nodeIds).load() : empty;
  }

  menuLoader(nodeIds: readonly string[]): ILoadableState {
    const session = this.effects.application.current;
    const query = session?.active && nodeIds.length > 0 ? this.query(session, nodeIds) : undefined;
    const read = () => {
      if (query && session?.active) {
        query.menuObservation.reportObserved();

        return session.registry.get(query.result);
      }

      return AsyncResult.success(empty);
    };
    const load = async () => {
      await query?.load();
    };
    const reload = async () => {
      query?.refresh();
      await load();
    };

    return {
      get exception() {
        const result = read();

        return result._tag === 'Failure'
          ? new LoadingError(() => void reload().catch(() => {}), undefined, { cause: Cause.squash(result.cause) })
          : null;
      },
      isLoading: () => read().waiting,
      isLoaded: () => read()._tag === 'Success',
      isError: () => read()._tag === 'Failure',
      isLoadable: () => !read().waiting,
      load,
      reload,
    };
  }

  query(session: EffectSession, nodeIds: readonly string[]): SqlGeneratorQuery {
    let bySelection = this.sessions.get(session);

    if (!bySelection) {
      bySelection = Atom.family((key: string) => this.createQuery(session, JSON.parse(key) as string[]));
      this.sessions.set(session, bySelection);
    }

    return bySelection(JSON.stringify(nodeIds));
  }

  private createQuery(session: EffectSession, nodeIds: readonly string[]): SqlGeneratorQuery {
    const requested = Atom.make(false);
    const deleted = Atom.make(false);
    const paths = new Set(nodeIds);
    const read = Effect.gen(function* readGenerators() {
      const transport = yield* Atom.get(sessionGraphQLTransport);

      if (!transport) {
        return yield* Effect.fail(new Error('The SQL generator session has no GraphQL transport'));
      }

      const generators = yield* Effect.flatMap(SqlGeneratorRead, service => service.list(nodeIds)).pipe(
        Effect.provide(SqlGeneratorRead.layer.pipe(Layer.provide(transport.protocolLayer))),
      );

      return generators.map(generator => ({ ...generator, description: generator.description ?? undefined }));
    });
    const request = Atom.make(session.run(read));
    const result = Atom.make(get => {
      if (!session.active || get.registry !== session.registry || !nodeIds.length) {
        return AsyncResult.success(empty);
      }

      const invalidate = (key: ResourceKey<string>) => {
        if (session.active && (isResourceAlias(key) || ResourceKeyUtils.some(key, path => paths.has(path)))) {
          entry.refresh();
        }
      };
      const remove = (key: ResourceKey<string>) => {
        if (session.active && !isResourceAlias(key) && ResourceKeyUtils.some(key, path => paths.has(path))) {
          get.set(deleted, true);
        }
      };

      get.addFinalizer(() => {
        this.navTreeResource.onDataOutdated.removeHandler(invalidate);
        this.navTreeResource.onNodesDeleted.removeHandler(remove);
      });
      this.navTreeResource.onDataOutdated.addHandler(invalidate);
      this.navTreeResource.onNodesDeleted.addHandler(remove);

      if (get(deleted)) {
        return AsyncResult.success(empty);
      }

      return get(requested) ? get(request) : AsyncResult.initial<Catalog>();
    });
    const refresh = () => {
      if (session.active && session.registry.get(requested) && !session.registry.get(deleted)) {
        session.registry.refresh(request);
      }
    };
    const load = () =>
      Effect.runPromise(session.run(Atom.set(requested, true).pipe(Effect.andThen(Atom.getResult(result, { suspendOnWaiting: true })))));
    let unsubscribe: (() => void) | undefined;
    const menuObservation = createAtom(
      'SqlGeneratorCatalog',
      () => {
        if (session.active) {
          unsubscribe = session.registry.subscribe(result, () => menuObservation.reportChanged());
        }
      },
      () => {
        unsubscribe?.();
        unsubscribe = undefined;
      },
    );

    const entry = { result, load, refresh, menuObservation };

    return entry;
  }
}
