/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { CachedDataResource } from '@cloudbeaver/core-resource';
import { type GraphQLService, GraphQLTransport, type ProductInfoFragment } from '@cloudbeaver/core-sdk';

import { SessionData, type SessionDataResource } from './SessionDataResource.js';

export type ProductInfo = ProductInfoFragment['productInfo'];

export class ProductInfoResource extends CachedDataResource<ProductInfo | null> {
  readonly releaseListeners: () => void;

  constructor(
    private readonly graphQLService: GraphQLService,
    sessionDataResource: SessionDataResource,
  ) {
    super(() => null, undefined, []);
    this.releaseListeners = this.sync(sessionDataResource);
  }

  protected async loader(): Promise<ProductInfo> {
    const { productInfo } = await this.graphQLService.sdk.getProductInfo();

    return productInfo.productInfo;
  }
}

export class ServerProductInfo extends Context.Service<ServerProductInfo, ProductInfoResource>()('@cloudbeaver/core-root/ServerProductInfo') {
  static readonly layer = Layer.effect(
    ServerProductInfo,
    Effect.gen(function* makeServerProductInfo() {
      const graphQL = yield* GraphQLTransport;
      const data = yield* SessionData;

      return yield* Effect.acquireRelease(
        Effect.sync(() => new ProductInfoResource(graphQL, data)),
        resource => Effect.sync(resource.releaseListeners),
      );
    }),
  );
}
