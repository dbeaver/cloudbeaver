/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { LocaleService } from './LocaleService.js';
import { ProjectInfoFormOptionsTabBootstrap } from './ProjectInfoForm/Options/ProjectInfoFormOptionsTabBootstrap.js';
import { ProjectInfoFormService } from './ProjectInfoForm/ProjectInfoFormService.js';
import { ProjectInfoOptionsPanelService } from './ProjectInfoForm/ProjectInfoOptionsPanelService.js';
import { ProjectInfoBootstrap } from './ProjectInfoBootstrap.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-project-info',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(ProjectInfoBootstrap).addSingleton(LocaleService).addSingleton(ProjectInfoFormOptionsTabBootstrap);
      registerBootstrapSlot(provider => provider.getService(ProjectInfoBootstrap));
      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerBootstrapSlot(provider => provider.getService(ProjectInfoFormOptionsTabBootstrap));
    } else {
      serviceCollection
        .addSingleton(Bootstrap, ProjectInfoBootstrap)
        .addSingleton(Bootstrap, LocaleService)
        .addSingleton(Bootstrap, ProjectInfoFormOptionsTabBootstrap);
    }

    serviceCollection.addSingleton(ProjectInfoOptionsPanelService).addSingleton(ProjectInfoFormService);
  },
});
