/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { acquireViewerPresentations, acquireResultActions } from '@cloudbeaver/plugin-data-viewer/module';
import { applicationTheme } from '@cloudbeaver/core-theming/module';

import { Bootstrap, ModuleRegistry, type ApplicationServices, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { ThemeService } from '@cloudbeaver/core-theming';
import { IDatabaseDataFormatAction, IDatabaseDataViewAction, ResultActionFactory, resultActionFactory } from '@cloudbeaver/plugin-data-viewer';
import { registerLocale } from './LocaleService.js';
import { DVConditionalFormattingPluginBootstrap } from './DVConditionalFormattingPluginBootstrap.js';
import { GridConditionalFormattingAction } from './GridConditionalFormattingAction.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-data-viewer-conditional-formatting',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const actions = acquireResultActions(services);
    const viewer = acquireViewerPresentations(services);

    if (registerBootstrapSlot && viewer && actions) {
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => new DVConditionalFormattingPluginBootstrap(viewer.presentations));
    } else {
      serviceCollection.addSingleton(Bootstrap, registerLocale).addSingleton(Bootstrap, DVConditionalFormattingPluginBootstrap);
    }

    if (services && actions) {
      const theme = applicationTheme(services);
      actions.contribute(
        resultActionFactory(
          GridConditionalFormattingAction,
          [IDatabaseDataViewAction, IDatabaseDataFormatAction],
          ({ source, result, action }) =>
            new GridConditionalFormattingAction(source, result, action(IDatabaseDataViewAction), action(IDatabaseDataFormatAction), theme),
        ),
      );
    } else {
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
    }
  },
});
