/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Exit, Layer, Option, Scope } from 'effect';

import { IServiceProvider, LegacyServices } from '@cloudbeaver/core-di';

import { ResultActionFactories } from './ResultActionFactory.js';

interface ResultAction {
  dispose(): void;
}

export class ResultActionScope {
  private readonly actions = new Map<unknown, ResultAction>();
  private closed = false;

  private constructor(private readonly scope: Scope.Closeable) {}

  static open(parent: Scope.Scope): Effect.Effect<ResultActionScope> {
    return Effect.gen(function* openResultScope() {
      const scope = yield* Scope.fork(parent);
      const result = new ResultActionScope(scope);
      yield* Scope.addFinalizer(
        scope,
        Effect.sync(() => {
          result.closed = true;
          result.actions.clear();
        }),
      );

      return result;
    });
  }

  getOrCreate<T extends ResultAction>(key: unknown, create: () => T): Effect.Effect<T> {
    return Effect.suspend(() => {
      if (this.closed) {
        return Effect.die(new Error('Result action scope is closed'));
      }

      const previous = this.actions.get(key);

      if (previous) {
        return Effect.succeed(previous as T);
      }

      return Effect.acquireRelease(Effect.sync(create), action => Effect.sync(() => action.dispose())).pipe(
        Scope.provide(this.scope),
        Effect.tap(action => Effect.sync(() => this.actions.set(key, action))),
      );
    });
  }

  close(): Effect.Effect<void> {
    return Scope.close(this.scope, Exit.void);
  }
}

export class ResultActionScopes extends Context.Service<ResultActionScopes, { readonly openSource: Effect.Effect<Scope.Closeable> }>()(
  '@cloudbeaver/plugin-data-viewer/ResultActionScopes',
) {
  static readonly layer = Layer.effect(
    ResultActionScopes,
    Effect.scope.pipe(Effect.map(scope => ResultActionScopes.of({ openSource: Scope.fork(scope) }))),
  );
}

export class ResultSourceActions extends Context.Service<
  ResultSourceActions,
  {
    readonly factories: ResultActionFactories['Service'];
    readonly openSource: Effect.Effect<Scope.Closeable>;
    /** Compatibility for the deprecated source.serviceProvider property, not for action construction. */
    readonly getLegacyProvider: () => IServiceProvider;
  }
>()('@cloudbeaver/plugin-data-viewer/ResultSourceActions') {
  static readonly layer = Layer.effect(
    ResultSourceActions,
    Effect.gen(function* makeResultSourceActions() {
      const factories = yield* ResultActionFactories;
      const { openSource } = yield* ResultActionScopes;
      const legacy = yield* Effect.serviceOption(LegacyServices);

      return ResultSourceActions.of({
        factories,
        openSource,
        getLegacyProvider: () =>
          Option.getOrThrowWith(legacy, () => new Error('Legacy services are not available for this data source')).getService(IServiceProvider),
      });
    }),
  );
}
