/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { configureServer, serverConfig, updateProductConfiguration } from '@cloudbeaver/core-sdk/effect';
import { Context, Layer } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';

export class ServerConfigurationApi extends Context.Service<ServerConfigurationApi>()('cloudbeaver/ServerConfigurationApi', {
  make: GraphQLClient.make(GraphQLGroup.make(serverConfig, configureServer, updateProductConfiguration)),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
