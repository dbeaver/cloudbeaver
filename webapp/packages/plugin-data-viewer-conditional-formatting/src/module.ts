/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2025 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { ThemeService } from '@cloudbeaver/core-theming';
import { IDatabaseDataFormatAction, IDatabaseDataViewAction, ResultActionFactory, resultActionFactory } from '@cloudbeaver/plugin-data-viewer';
import { LocaleService } from './LocaleService.js';
import { DVConditionalFormattingPluginBootstrap } from './DVConditionalFormattingPluginBootstrap.js';
import { GridConditionalFormattingAction } from './GridConditionalFormattingAction.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-data-viewer-conditional-formatting',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(LocaleService).addSingleton(DVConditionalFormattingPluginBootstrap);
      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerBootstrapSlot(provider => provider.getService(DVConditionalFormattingPluginBootstrap));
    } else {
      serviceCollection.addSingleton(Bootstrap, LocaleService).addSingleton(Bootstrap, DVConditionalFormattingPluginBootstrap);
    }

    serviceCollection
      .addScoped(GridConditionalFormattingAction)
      .addSingleton(ResultActionFactory, provider =>
        resultActionFactory(
          GridConditionalFormattingAction,
          [IDatabaseDataViewAction, IDatabaseDataFormatAction],
          ({ source, result, action }) =>
            new GridConditionalFormattingAction(
              source,
              result,
              action(IDatabaseDataViewAction),
              action(IDatabaseDataFormatAction),
              provider.getService(ThemeService),
            ),
        ),
      );
  },
});
