/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { EffectRuntimeService } from '@cloudbeaver/core-root/Effect/lifecycle/EffectRuntimeService.js';
import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import type { Bootstrap, IPreloadService } from '@cloudbeaver/core-di';
import type { BrowserRouterOwner } from '@cloudbeaver/core-routing';
import { bindSessionGraphQLTransport, GraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { EnvironmentService } from '@cloudbeaver/core-sdk';
import { ProductEnvironment } from '@cloudbeaver/core-sdk/module';
import { Context, Effect, Exit, Layer, Scope } from 'effect';

import type { ProductSessionInitializerFactory } from './ProductSessionInitializerFactory.js';

export type ProductPreloadFactory = () => { readonly phases: readonly (IPreloadService & { preloadId: string })[]; close(): void };

export class ProductPreload extends Context.Service<ProductPreload, ReturnType<ProductPreloadFactory> | undefined>()('cloudbeaver/ProductPreload') {}

export class ProductBrowserRouter extends Context.Service<ProductBrowserRouter, BrowserRouterOwner | undefined>()(
  'cloudbeaver/ProductBrowserRouter',
) {}

type Plugin = Pick<Bootstrap, 'register' | 'load'>;

export class ProductLifecycle extends Context.Service<ProductLifecycle>()('cloudbeaver/ProductLifecycle', {
  make: (memo: Layer.MemoMap, signal?: AbortSignal) =>
    Effect.gen(function* acquireLifecycle() {
      const application = yield* EffectRuntimeService;
      const transport = yield* GraphQLTransport;
      const router = yield* ProductBrowserRouter;
      const preload = yield* ProductPreload;
      const registrations = yield* Scope.fork(yield* Effect.scope, 'sequential');
      let retired = false;
      let detachExpiry: (() => void) | undefined;
      let retireIdentity: (() => void) | undefined;

      const assertActive = () => {
        signal?.throwIfAborted();

        if (retired) {
          throw new Error('Application registrations have retired');
        }
      };

      const registration: ApplicationRegistration = {
        acquire(layer, inputs) {
          assertActive();
          return Effect.runSync(Layer.buildWithMemoMap(layer, memo, registrations).pipe(Effect.provideContext(inputs)));
        },
      };

      const retire = Effect.uninterruptible(
        Effect.suspend(() => {
          if (retired) {
            return Effect.void;
          }

          retired = true;

          return Effect.sync(() => application.retire()).pipe(
            Effect.ensuring(Effect.sync(() => router?.retire())),
            Effect.ensuring(Effect.sync(() => detachExpiry?.())),
            Effect.ensuring(Effect.sync(() => retireIdentity?.())),
            Effect.ensuring(application.drainRegistrations),
            Effect.ensuring(Scope.close(registrations, Exit.void)),
          );
        }),
      );

      yield* Effect.addFinalizer(() => retire);

      function runPlugins(plugins: readonly Plugin[], phase: 'register' | 'load', startup?: AbortSignal) {
        return Effect.forEach(
          plugins,
          plugin =>
            Effect.tryPromise({
              try: async () => {
                assertActive();
                startup?.throwIfAborted();
                await plugin[phase]();
                startup?.throwIfAborted();
              },
              catch: cause => cause,
            }),
          { concurrency: 1, discard: true },
        );
      }

      return {
        application,
        transport,
        preload,
        router,
        registration,
        retire,
        runPlugins,
        bindExpiry(detach: () => void) {
          assertActive();
          detachExpiry = detach;
        },
        bindIdentity(stop: () => void) {
          assertActive();
          retireIdentity = stop;
        },
      };
    }),
}) {}

export function createProductApplicationLayer(
  endpoint: string | undefined,
  initializeSession: ProductSessionInitializerFactory,
  createPreload?: ProductPreloadFactory,
  createRouter?: () => BrowserRouterOwner,
  signal?: AbortSignal,
): Layer.Layer<ProductLifecycle | ProductPreload | ProductBrowserRouter | ProductEnvironment | GraphQLTransport | EffectRuntimeService, unknown> {
  const transport = Layer.effect(
    GraphQLTransport,
    Effect.flatMap(ProductEnvironment, environment => GraphQLTransport.make(endpoint ?? environment.gqlEndpoint)),
  ).pipe(Layer.provideMerge(Layer.sync(ProductEnvironment, () => new EnvironmentService())));

  const application = Layer.effect(
    EffectRuntimeService,
    Effect.gen(function* acquireProductApplication() {
      const transport = yield* GraphQLTransport;
      const initialize = initializeSession(transport);

      return yield* EffectRuntimeService.make((...args) => Effect.andThen(bindSessionGraphQLTransport(transport), initialize(...args)));
    }),
  ).pipe(Layer.provideMerge(transport));

  const preload = Layer.effect(
    ProductPreload,
    createPreload ? Effect.acquireRelease(Effect.sync(createPreload), owner => Effect.sync(() => owner.close())) : Effect.succeed(undefined),
  );

  const router = Layer.effect(
    ProductBrowserRouter,
    createRouter ? Effect.acquireRelease(Effect.sync(createRouter), owner => Effect.sync(() => owner.retire())) : Effect.succeed(undefined),
  );

  const lifecycle = Layer.fromBuildMemo((memo, scope) =>
    ProductLifecycle.make(memo, signal).pipe(
      Scope.provide(scope),
      Effect.map(owner => Context.make(ProductLifecycle, owner)),
    ),
  );

  return lifecycle.pipe(Layer.provideMerge(Layer.mergeAll(application, preload, router)));
}
