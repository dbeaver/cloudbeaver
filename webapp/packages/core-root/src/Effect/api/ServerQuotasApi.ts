/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { getServerResourceQuotas } from '@cloudbeaver/core-sdk/effect/root';
import { Context, Layer } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';

export class ServerQuotasApi extends Context.Service<ServerQuotasApi>()('cloudbeaver/ServerQuotasApi', {
  make: GraphQLClient.make(GraphQLGroup.make(getServerResourceQuotas)),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
