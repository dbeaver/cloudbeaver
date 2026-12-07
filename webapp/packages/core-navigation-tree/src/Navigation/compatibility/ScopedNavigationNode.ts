/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { Cause, Effect, Exit, Option, Scope } from 'effect';
import { AsyncResult } from 'effect/reactivity';

import type { DBObject, NavNode } from '../../NodesManager/EntityTypes.js';
import type { NavigationQueryError, NavigationQueryLease, NavigationReadView } from '../state/createNavigationState.js';
import { NavigationStateError } from '../state/errors/NavigationStateError.js';
import type { NavigationBindings } from '../state/navigationBindings.js';
import { toLegacyDatabaseObject } from './toLegacyNavigationNodeInfo.js';
import { toLegacyNavigationEntity } from './toLegacyNavigationEntity.js';

type Result = AsyncResult.AsyncResult<NavigationReadView, NavigationQueryError>;

export class ScopedNavigationNode {
  private constructor(
    private readonly session: EffectSession,
    private readonly scope: Scope.Closeable,
    private readonly lease: NavigationQueryLease,
  ) {}

  static async open(
    session: EffectSession,
    navigation: Pick<NavigationBindings, 'state' | 'root' | 'providerRootFor'>,
    nodePath: string,
    query: 'Ancestry' | 'ObjectProperties',
    signal: AbortSignal,
  ): Promise<ScopedNavigationNode> {
    if (!session.active || signal.aborted) {
      throw new NavigationStateError({ reason: 'Superseded', nodePath });
    }

    const { state } = navigation;
    const root = navigation.root?.uri === nodePath ? navigation.root : navigation.providerRootFor(nodePath);
    let scope: Scope.Closeable | undefined;

    try {
      const consumer = await Effect.runPromise(
        session.activate(
          Effect.gen(function* forkConsumer() {
            const parent = yield* Effect.scope;
            scope = yield* Scope.fork(parent, 'sequential');

            return scope;
          }).pipe(Effect.uninterruptible),
        ),
        { signal },
      );
      const selection = { withDetails: false, withFilters: false };
      const ref = root?.uri === nodePath ? root : state.findCurrentEntity(nodePath)?.ref;
      const lease = await Effect.runPromise(
        session.run(
          Effect.flatMap(ref ? Effect.succeed(ref) : state.resolveUri(nodePath, selection), node =>
            state.acquire(
              query === 'Ancestry' ? { _tag: 'Ancestors', node, selection } : { _tag: 'Node', node, selection, withObjectProperties: true },
            ),
          ).pipe(Scope.provide(consumer)),
        ),
        { signal },
      );

      if (!session.active || signal.aborted) {
        throw new NavigationStateError({ reason: 'Superseded', nodePath });
      }

      return new ScopedNavigationNode(session, consumer, lease);
    } catch (error) {
      if (scope) {
        await Effect.runPromise(Scope.close(scope, Exit.void));
      }

      throw error;
    }
  }

  private get active(): boolean {
    return this.session.active && this.scope.state._tag !== 'Closed';
  }

  readonly getSnapshot = (): Result | undefined => (this.active ? this.session.registry.get(this.lease.atom) : undefined);

  readonly subscribe = (listener: () => void): (() => void) => (this.active ? this.session.registry.subscribe(this.lease.atom, listener) : () => {});

  readonly retry = (): Promise<void> => (this.active ? Effect.runPromise(this.session.run(this.lease.retry)) : Promise.resolve());

  close(): Promise<void> {
    return Effect.runPromise(Scope.close(this.scope, Exit.void));
  }

  static present(result: Result | undefined): {
    readonly node?: NavNode;
    readonly object?: DBObject;
    readonly exception: Error | null;
    readonly waiting: boolean;
  } {
    const view = result && Option.getOrUndefined(AsyncResult.value(result));
    const record = view?.record;
    const row = record && 'objectRow' in record ? record.objectRow : undefined;
    const cause = result?._tag === 'Failure' ? Cause.squash(result.cause) : null;
    const exception = cause instanceof Error ? cause : null;

    return {
      node: toLegacyNavigationEntity(view?.entities[0]),
      object: row ? toLegacyDatabaseObject(row) : undefined,
      exception: cause !== null && exception === null ? new Error(String(cause)) : exception,
      waiting: !result || result._tag === 'Initial' || result.waiting,
    };
  }
}
