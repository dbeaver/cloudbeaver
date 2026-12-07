/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { SqlGeneratorsBootstrap } from './SqlGenerators/SqlGeneratorsBootstrap.js';
import { SqlGeneratorCatalog } from './SqlGenerators/SqlGeneratorCatalog.js';
import { SqlGenerationRequests } from './SqlGenerators/SqlGenerationRequests.js';
import { SqlGenerationService } from './SqlGenerators/SqlGenerationService.js';
import { ScriptPreviewService } from './ScriptPreview/ScriptPreviewService.js';
import { LocaleService } from './LocaleService.js';
import { GeneratorMenuBootstrap } from './GeneratorMenuBootstrap.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-sql-generator',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(GeneratorMenuBootstrap).addSingleton(SqlGeneratorsBootstrap).addSingleton(LocaleService);
      registerBootstrapSlot(provider => provider.getService(GeneratorMenuBootstrap));
      registerBootstrapSlot(provider => provider.getService(SqlGeneratorsBootstrap));
      registerBootstrapSlot(provider => provider.getService(LocaleService));
    } else {
      serviceCollection
        .addSingleton(Bootstrap, GeneratorMenuBootstrap)
        .addSingleton(Bootstrap, SqlGeneratorsBootstrap)
        .addSingleton(Bootstrap, LocaleService);
    }

    serviceCollection
      .addSingleton(SqlGeneratorCatalog)
      .addSingleton(SqlGenerationRequests)
      .addSingleton(SqlGenerationService)
      .addSingleton(ScriptPreviewService);
  },
});
