/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { ServerEndpoints } from './EnvironmentService.js';
import { GraphQLService } from './GraphQLService.js';

export class GraphQLTransport extends Context.Service<GraphQLTransport, GraphQLService>()('@cloudbeaver/core-sdk/GraphQLTransport') {
  static readonly layer = Layer.effect(
    GraphQLTransport,
    Effect.map(ServerEndpoints, endpoints => new GraphQLService(endpoints)),
  ).pipe(Layer.provide(ServerEndpoints.layer));
}
