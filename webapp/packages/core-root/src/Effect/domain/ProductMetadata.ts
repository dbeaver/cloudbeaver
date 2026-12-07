/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { ProductMetadataApi } from '../api/ProductMetadataApi.js';

export class ProductMetadata extends Context.Service<ProductMetadata>()('cloudbeaver/ProductMetadata', {
  make: Effect.gen(function* makeProductMetadata() {
    const api = yield* ProductMetadataApi;

    return {
      readFresh: () => Effect.map(api.getProductInfo(), result => result.productInfo.productInfo),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
