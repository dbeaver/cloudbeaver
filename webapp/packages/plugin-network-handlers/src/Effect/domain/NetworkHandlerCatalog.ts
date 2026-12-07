/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { GetNetworkHandlersGraphQLGroup } from '@cloudbeaver/core-sdk/effect/connections';
import { Context, Effect, Layer } from 'effect';
import { GraphQLClient } from 'effect/graphql';

export class NetworkHandlerCatalog extends Context.Service<NetworkHandlerCatalog>()('cloudbeaver/NetworkHandlerCatalog', {
  make: Effect.map(GraphQLClient.make(GetNetworkHandlersGraphQLGroup), client => ({
    list: () => Effect.map(client.getNetworkHandlers(), result => result.handlers),
  })),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
