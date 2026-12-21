/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import {
  getUserConnections,
  searchDatabases,
  initConnection,
  closeConnection,
  deleteConnection,
  createConnectionFromNode,
  changeConnectionUserPassword,
} from '@cloudbeaver/core-sdk/effect/connections';
import { Context, Layer } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';

export class ConnectionApi extends Context.Service<ConnectionApi>()('cloudbeaver/ConnectionApi', {
  make: GraphQLClient.make(
    GraphQLGroup.make(
      getUserConnections,
      searchDatabases,
      initConnection,
      closeConnection,
      deleteConnection,
      createConnectionFromNode,
      changeConnectionUserPassword,
    ),
  ),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
