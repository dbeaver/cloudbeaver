/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { driverList, getDriverLibraries } from '@cloudbeaver/core-sdk/effect/connections';
import { Context, Layer } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';

export class DriverCatalogApi extends Context.Service<DriverCatalogApi>()('cloudbeaver/DriverCatalogApi', {
  make: GraphQLClient.make(GraphQLGroup.make(driverList, getDriverLibraries)),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
