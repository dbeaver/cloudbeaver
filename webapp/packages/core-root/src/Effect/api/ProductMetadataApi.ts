/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { getProductInfo } from '@cloudbeaver/core-sdk/effect/root';
import { Context, Layer } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';

export class ProductMetadataApi extends Context.Service<ProductMetadataApi>()('cloudbeaver/ProductMetadataApi', {
  make: GraphQLClient.make(GraphQLGroup.make(getProductInfo)),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
