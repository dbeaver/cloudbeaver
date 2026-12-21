/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { GraphQLTransport } from './effect/transport/GraphQLTransport.js';

export class ProductEnvironment extends Context.Service<ProductEnvironment, EnvironmentService>()('cloudbeaver/ProductEnvironment') {}

import { type IServiceCollection, value, ModuleRegistry } from '@cloudbeaver/core-di';
import { GraphQLService } from './GraphQLService.js';
import { EnvironmentService } from './EnvironmentService.js';

export class ProductTransport extends Context.Service<ProductTransport>()('cloudbeaver/ProductTransport', {
  make: Effect.gen(function* acquireProductTransport() {
    const transport = yield* GraphQLTransport;
    const environment = yield* ProductEnvironment;

    return { environment, graphql: new GraphQLService(environment, transport) };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function bindProductTransport(services: IServiceCollection, source: ProductTransport['Service']): void {
  services.addTransient(EnvironmentService, value(source.environment)).addTransient(GraphQLService, value(source.graphql));
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-sdk',

  configure: serviceCollection => {
    if (!serviceCollection.getDescriptors(EnvironmentService).length) {
      serviceCollection.addSingleton(EnvironmentService).addSingleton(GraphQLService);
    }
  },
});
