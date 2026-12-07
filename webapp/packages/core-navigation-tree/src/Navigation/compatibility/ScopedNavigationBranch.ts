/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { Cause, Effect, Exit, Scope } from 'effect';

import type { NavigationNodeRef } from '../domain/NavigationIdentity.js';
import type { NavigationState } from '../state/createNavigationState.js';
import { NavigationStateError } from '../state/errors/NavigationStateError.js';
import { navigationBindings, type NavigationBindings } from '../state/navigationBindings.js';
import { findNavigationWindowChild, type NavigationWindow, type NavigationWindowView } from '../state/NavigationWindow.js';
import type { NavigationEntity } from '../state/NavigationSnapshot.js';

export class ScopedNavigationBranch {
  private constructor(
    readonly ref: NavigationNodeRef,
    readonly limit: number,
    readonly withDetails: boolean,
    private readonly session: EffectSession,
    private readonly state: NavigationState,
    private readonly scope: Scope.Closeable,
    private readonly window: NavigationWindow,
  ) {}

  static async open(
    session: EffectSession,
    state: NavigationState,
    target: NavigationNodeRef | string,
    limit: number,
    withDetails: boolean,
    isCurrent: () => boolean,
    signal: AbortSignal,
    withObjectProperties = false,
  ): Promise<ScopedNavigationBranch> {
    const nodePath = typeof target === 'string' ? target : target.uri;
    const superseded = () => new NavigationStateError({ reason: 'Superseded', nodePath });
    const current = () => session.active && !signal.aborted && isCurrent();

    if (!current()) {
      throw superseded();
    }

    const selection = { withDetails, withFilters: false };
    const scope = Scope.makeUnsafe();

    try {
      const branch = await Effect.runPromise(
        session.run(
          Effect.gen(function* openWindow() {
            const ref = typeof target === 'string' ? yield* state.resolveUri(target, { withDetails: false, withFilters: false }) : target;

            if (!current() || !state.canOperate(ref)) {
              return yield* superseded();
            }

            const window = yield* state
              .openWindow({ _tag: 'Children', node: ref, limit, selection, withObjectProperties })
              .pipe(Scope.provide(scope));

            return new ScopedNavigationBranch(ref, limit, withDetails, session, state, scope, window);
          }),
        ),
        { signal },
      );

      if (!branch.active || !current()) {
        throw superseded();
      }

      return branch;
    } catch (error) {
      await Effect.runPromise(Scope.close(scope, Exit.void));
      throw error;
    }
  }

  get active(): boolean {
    return this.session.active && this.scope.state._tag !== 'Closed' && this.state.canOperate(this.ref);
  }

  get view(): NavigationWindowView | undefined {
    return this.active ? this.session.registry.get(this.window.view) : undefined;
  }

  get error(): Error | null {
    const cause = this.view?.failure?.cause;

    if (!cause) {
      return null;
    }

    const error = Cause.squash(cause);
    return error instanceof Error ? error : new Error(String(error));
  }

  nodes(view: NavigationWindowView): NavigationEntity[] {
    return [this.ref, ...view.display.map(item => item.node)].flatMap(ref => {
      const entity = this.session.registry.get(this.state.entity(ref));
      return entity ? [entity] : [];
    });
  }

  subscribe(update: (view: NavigationWindowView) => void): () => void {
    if (!this.session.active || this.scope.state._tag === 'Closed') {
      return () => {};
    }

    const subscription = this.session.registry.subscribe(this.window.view, update);
    let subscribed = true;
    const unsubscribe = () => {
      if (subscribed) {
        subscribed = false;
        subscription();
      }
    };

    Effect.runSync(Scope.addFinalizer(this.scope, Effect.sync(unsubscribe)));

    return unsubscribe;
  }

  ready(signal?: AbortSignal): Promise<NavigationWindowView> {
    return Effect.runPromise(this.window.awaitReady, { signal });
  }

  findChild(uri: string, isCurrent: () => boolean): Promise<boolean> {
    return Effect.runPromise(findNavigationWindowChild(this.window, uri, () => isCurrent() && this.active));
  }

  async loadMore(): Promise<NavigationWindowView> {
    const failure = this.view?.failure;

    if (failure) {
      await Effect.runPromise(this.window.retry(failure.offset));
    } else {
      await Effect.runPromise(this.window.loadMore);
    }

    return await this.ready();
  }

  async refresh(): Promise<NavigationWindowView> {
    this.invalidate();
    return await this.ready();
  }

  async retry(): Promise<NavigationWindowView> {
    const failure = this.view?.failure;

    if (failure) {
      await Effect.runPromise(this.window.retry(failure.offset));
    }

    return await this.ready();
  }

  invalidate(): void {
    if (this.active) {
      Effect.runSync(this.state.invalidate({ _tag: 'Parent', parent: this.ref }));
    }
  }

  close(): Promise<void> {
    return Effect.runPromise(Scope.close(this.scope, Exit.void));
  }
}

export function openNavigationObjectWindow(
  session: EffectSession,
  navigation: NavigationBindings,
  nodePath: string,
  limit: number,
  signal: AbortSignal,
): Promise<ScopedNavigationBranch> {
  const current = () => session.active && !signal.aborted && session.registry.get(navigationBindings) === navigation;

  if (!current()) {
    return Promise.reject(new NavigationStateError({ reason: 'Superseded', nodePath }));
  }

  return ScopedNavigationBranch.open(session, navigation.state, nodePath, limit, false, current, signal, true);
}
