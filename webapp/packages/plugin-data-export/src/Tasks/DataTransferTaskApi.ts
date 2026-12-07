/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { exportDataFromContainer, exportDataFromResults } from '@cloudbeaver/core-sdk/effect/data-transfer';
import { Context, Layer } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';

export class DataTransferTaskApi extends Context.Service<DataTransferTaskApi>()('cloudbeaver/DataTransferTaskApi', {
  make: GraphQLClient.make(GraphQLGroup.make(exportDataFromContainer, exportDataFromResults)),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
