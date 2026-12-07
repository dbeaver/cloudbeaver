/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { TestNetworkHandlerGraphQLGroup, type testNetworkHandler } from '@cloudbeaver/core-sdk/effect/connections';
import { Context, Effect, Layer } from 'effect';
import { GraphQLClient } from 'effect/graphql';

export class NetworkHandlerCommands extends Context.Service<NetworkHandlerCommands>()('cloudbeaver/NetworkHandlerCommands', {
  make: Effect.map(GraphQLClient.make(TestNetworkHandlerGraphQLGroup), client => ({
    test: (input: testNetworkHandler.Variables) => Effect.map(client.testNetworkHandler(input), result => result.info),
  })),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
