/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, proxy, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { ProjectsService } from './ProjectsService.js';
import { ProjectInfoResource } from './ProjectInfoResource.js';
import { ProjectInfoEventHandler } from './ProjectInfoEventHandler.js';
import { LocaleService } from './LocaleService.js';
import { ProjectDirectoryBootstrap } from './Effect/compatibility/ProjectDirectoryBootstrap.js';
import { ProjectResourceCompatibilityBootstrap } from './Effect/compatibility/ProjectResourceCompatibilityBootstrap.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-projects',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(LocaleService).addSingleton(ProjectResourceCompatibilityBootstrap);
      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerBootstrapSlot(provider => provider.getService(ProjectDirectoryBootstrap));
      registerBootstrapSlot(provider => provider.getService(ProjectResourceCompatibilityBootstrap));
    } else {
      serviceCollection
        .addSingleton(Bootstrap, LocaleService)
        .addSingleton(Bootstrap, proxy(ProjectDirectoryBootstrap))
        .addSingleton(Bootstrap, ProjectResourceCompatibilityBootstrap);
    }

    serviceCollection
      .addSingleton(ProjectDirectoryBootstrap)
      .addSingleton(ProjectsService)
      .addSingleton(ProjectInfoResource)
      .addSingleton(ProjectInfoEventHandler);
  },
});
