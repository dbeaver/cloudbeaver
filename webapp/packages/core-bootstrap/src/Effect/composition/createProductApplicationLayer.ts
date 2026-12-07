/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { EffectRuntimeService } from '@cloudbeaver/core-root/Effect/lifecycle/EffectRuntimeService.js';
import type { IPreloadService } from '@cloudbeaver/core-di';
import type { BrowserRouterOwner } from '@cloudbeaver/core-routing';
import { bindSessionGraphQLTransport, GraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { Context, Effect, Layer } from 'effect';

import type { ProductSessionInitializerFactory } from './ProductSessionInitializerFactory.js';

export type ProductPreloadFactory = () => { readonly phases: readonly (IPreloadService & { preloadId: string })[]; close(): void };

export class ProductPreload extends Context.Service<ProductPreload, ReturnType<ProductPreloadFactory> | undefined>()('cloudbeaver/ProductPreload') {}

export class ProductBrowserRouter extends Context.Service<ProductBrowserRouter, BrowserRouterOwner | undefined>()(
  'cloudbeaver/ProductBrowserRouter',
) {}

export function createProductApplicationLayer(
  endpoint: string,
  initializeSession: ProductSessionInitializerFactory,
  createPreload?: ProductPreloadFactory,
  createRouter?: () => BrowserRouterOwner,
) {
  const application = Layer.effect(
    EffectRuntimeService,
    Effect.gen(function* acquireProductApplication() {
      const transport = yield* GraphQLTransport;
      const initialize = initializeSession(transport);

      return yield* EffectRuntimeService.make((...args) => Effect.andThen(bindSessionGraphQLTransport(transport), initialize(...args)));
    }),
  ).pipe(Layer.provideMerge(GraphQLTransport.layer(endpoint)));

  const preload = Layer.effect(
    ProductPreload,
    createPreload ? Effect.acquireRelease(Effect.sync(createPreload), owner => Effect.sync(() => owner.close())) : Effect.succeed(undefined),
  );

  const router = Layer.effect(
    ProductBrowserRouter,
    createRouter ? Effect.acquireRelease(Effect.sync(createRouter), owner => Effect.sync(() => owner.retire())) : Effect.succeed(undefined),
  );

  return Layer.mergeAll(application, preload, router);
}
