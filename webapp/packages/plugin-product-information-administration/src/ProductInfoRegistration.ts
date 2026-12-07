/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Fiber, Layer } from 'effect';

import { AdministrationItemType } from '@cloudbeaver/core-administration';

export const PRODUCT_INFO_ITEM = 'product-info';

export class ProductInfoRegistration extends Context.Service<ProductInfoRegistration>()('cloudbeaver/ProductInfoRegistration', {
  make: Effect.gen(function* makeProductInfoRegistration() {
    const scope = yield* Effect.scope;
    let active = true;

    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        active = false;
      }),
    );

    return {
      item: { name: PRODUCT_INFO_ITEM, type: AdministrationItemType.Administration, order: 13 },
      activate: <E>(loadLicense: Effect.Effect<void, E>) =>
        Effect.suspend(() => (active ? loadLicense.pipe(Effect.forkIn(scope, { startImmediately: true }), Effect.flatMap(Fiber.join)) : Effect.void)),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
