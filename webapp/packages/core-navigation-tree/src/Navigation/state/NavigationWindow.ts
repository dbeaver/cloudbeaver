/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type Cause, Deferred, Effect, Scope, Semaphore } from 'effect';
import { AsyncResult, Atom, AtomRegistry } from 'effect/reactivity';

import type { NavigationObjectRow } from '../domain/NavigationRead.js';

import type { NavigationQueryError, NavigationQueryLease, NavigationState } from './createNavigationState.js';
import { queryId, type NavigationQueryKey } from './NavigationKey.js';
import { mergeNavigationPages, type NavigationChildrenWindow } from './navigationChildrenWindow.js';

type ChildrenQuery = Extract<NavigationQueryKey, { readonly _tag: 'Children' }>;

type PageDemand = {
  readonly offset: number;
  readonly lease: NavigationQueryLease;
};

export type NavigationWindowView = NavigationChildrenWindow & {
  readonly objectRows: readonly NavigationObjectRow[];
  readonly waiting: boolean;
  readonly failure: { readonly offset: number; readonly cause: Cause.Cause<NavigationQueryError> } | null;
};

export type NavigationWindow = {
  readonly view: Atom.Atom<NavigationWindowView>;
  readonly awaitReady: Effect.Effect<NavigationWindowView, NavigationQueryError>;
  readonly loadMore: Effect.Effect<void>;
  readonly retry: (offset: number) => Effect.Effect<void>;
};

export function findNavigationWindowChild(
  window: NavigationWindow,
  uri: string,
  isCurrent: () => boolean,
): Effect.Effect<boolean, NavigationQueryError> {
  return Effect.gen(function* findChild() {
    if (!isCurrent()) {
      return false;
    }

    let view = yield* window.awaitReady;

    while (isCurrent()) {
      if (view.display.some(item => item.node.uri === uri)) {
        return true;
      }

      if (view.complete) {
        break;
      }

      yield* window.loadMore;
      const next = yield* window.awaitReady;

      if (next.generation === view.generation && next.contiguousOffset <= view.contiguousOffset) {
        return isCurrent() && next.display.some(item => item.node.uri === uri);
      }

      view = next;
    }

    return false;
  });
}

export function acquireNavigationWindow(
  key: ChildrenQuery,
  state: Pick<NavigationState, 'acquire' | 'snapshot'>,
  registry: AtomRegistry.AtomRegistry,
  sessionScope: Scope.Scope,
): Effect.Effect<NavigationWindow, never, Scope.Scope> {
  return Effect.uninterruptible(
    Effect.gen(function* acquireWindow() {
      const consumerScope = yield* Scope.Scope;
      const scope = yield* Scope.fork(sessionScope, 'sequential');
      const registration = yield* Scope.fork(consumerScope, 'sequential');
      yield* Scope.addFinalizerExit(scope, exit => Scope.close(registration, exit));
      yield* Scope.addFinalizerExit(registration, exit => Scope.close(scope, exit));

      const open = () => scope.state._tag !== 'Closed' && sessionScope.state._tag !== 'Closed' && consumerScope.state._tag !== 'Closed';

      if (!open()) {
        return yield* Effect.interrupt;
      }

      const pages = Atom.make<readonly PageDemand[]>([]);
      const closed = Deferred.makeUnsafe<void>();
      yield* Atom.mount(pages).pipe(Scope.provide(scope), Effect.provideService(AtomRegistry.AtomRegistry, registry));
      yield* Scope.addFinalizer(
        scope,
        Effect.sync(() => {
          Deferred.doneUnsafe(closed, Effect.void);
          registry.set(pages, []);
        }),
      );

      const acquire = (offset: number) => state.acquire({ ...key, offset }).pipe(Scope.provide(scope));
      const first = yield* acquire(0);

      if (!open()) {
        return yield* Effect.interrupt;
      }

      registry.set(pages, [{ offset: 0, lease: first }]);

      const view = Atom.make(get => {
        const demands = get(pages);
        const { reads } = get(state.snapshot);
        const records = demands.flatMap(({ lease }) => {
          const record = reads[queryId(lease.key)];

          return record && 'slots' in record ? [record] : [];
        });
        const window = mergeNavigationPages(records);
        const rows = new Map<number, NavigationObjectRow>();

        for (const record of records) {
          if (record.generation === window.generation) {
            record.objectRows?.forEach((row, index) => rows.set(record.key.offset + index, row));
          }
        }

        const objectRows = window.display.flatMap(({ offset, node }) => {
          const row = rows.get(offset);

          return row?.uri === node.uri ? [row] : [];
        });

        let waiting = false;
        let failure: NavigationWindowView['failure'] = null;

        for (const { offset, lease } of demands) {
          if (!window.stale && offset !== 0 && window.complete && window.endOffset !== null && offset >= window.endOffset) {
            break;
          }

          const result = get(lease.atom);
          waiting ||= result.waiting || result._tag === 'Initial';

          if (failure === null && result._tag === 'Failure') {
            failure = { offset, cause: result.cause };
          }
        }

        return { ...window, objectRows, waiting, failure } satisfies NavigationWindowView;
      });

      const lane = Semaphore.makeUnsafe(1);
      const ready = Atom.make<AsyncResult.AsyncResult<NavigationWindowView, NavigationQueryError>>(get => {
        const current = get(view);

        if (current.waiting || (current.failure === null && (current.stale || current.generation === null))) {
          return AsyncResult.initial<NavigationWindowView, NavigationQueryError>(true);
        }

        return current.failure ? AsyncResult.failure(current.failure.cause) : AsyncResult.success(current);
      });

      const awaitReady = Effect.suspend(() =>
        open()
          ? Effect.raceFirst(
              AtomRegistry.getResult(registry, ready, { suspendOnWaiting: true }).pipe(
                Effect.flatMap(result => (open() ? Effect.succeed(result) : Effect.interrupt)),
              ),
              Effect.andThen(Deferred.await(closed), Effect.interrupt),
            )
          : Effect.interrupt,
      );

      const loadMore = lane.withPermit(
        Effect.uninterruptible(
          Effect.gen(function* extendWindow() {
            if (!open()) {
              return;
            }

            const current = registry.get(view);
            const demands = registry.get(pages);
            const offset = current.contiguousOffset;

            if (
              current.waiting ||
              current.failure ||
              current.stale ||
              current.complete ||
              offset <= (demands.at(-1)?.offset ?? 0) ||
              offset > 2 ** 31 - 1
            ) {
              return;
            }

            const lease = yield* acquire(offset);

            if (open()) {
              registry.set(pages, [...demands, { offset, lease }]);
            }
          }),
        ),
      );

      return {
        view,
        awaitReady,
        loadMore,
        retry: offset =>
          Effect.suspend(() => (open() ? (registry.get(pages).find(page => page.offset === offset)?.lease.retry ?? Effect.void) : Effect.void)),
      };
    }),
  );
}
