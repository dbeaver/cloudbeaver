/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from 'effect';

import { App, factory, ModuleRegistry, type IModule } from '@cloudbeaver/core-di';

import { EnvironmentService, ServerEndpoints } from './EnvironmentService.js';
import { GraphQLService } from './GraphQLService.js';
import { GraphQLTransport } from './GraphQLTransport.js';

const sdkModule: IModule = {
  name: '@cloudbeaver/core-sdk',
  effectLayer: Layer.merge(GraphQLTransport.layer, ServerEndpoints.layer),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(
        EnvironmentService,
        factory(app => app.getEffectService(ServerEndpoints), App),
      )
      .addSingleton(
        GraphQLService,
        factory(app => app.getEffectService(GraphQLTransport), App),
      );
  },
};

export default ModuleRegistry.add(sdkModule);
