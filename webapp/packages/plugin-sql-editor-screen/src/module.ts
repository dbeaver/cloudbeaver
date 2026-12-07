/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { ScreenService } from '@cloudbeaver/core-routing';
import { SqlDataSourceService, SqlEditorModelService, SqlEditorService, SqlQueryService } from '@cloudbeaver/plugin-sql-editor';
import { PluginBootstrap } from './PluginBootstrap.js';
import { SettingsProviderService, SettingsResolverService } from '@cloudbeaver/core-settings';
import { SqlEditorScreenSettingsService } from './SqlEditorScreenSettingsService.js';
import { SqlEditorScreenBootstrap } from './Screen/SqlEditorScreenBootstrap.js';
import { SqlEditorScreenService } from './Screen/SqlEditorScreenService.js';
import { LocaleService } from './LocaleService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-sql-editor-screen',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(LocaleService).addSingleton(PluginBootstrap).addSingleton(SqlEditorScreenBootstrap);
      serviceCollection.addSingleton(SqlEditorScreenService, provider => {
        const screens = provider.getService(ScreenService);
        const settings = provider.getService(SqlEditorScreenSettingsService);
        const models = provider.getService(SqlEditorModelService);
        const dataSources = provider.getService(SqlDataSourceService);
        const editorService = provider.getService(SqlEditorService);
        const queryService = provider.getService(SqlQueryService);

        return new SqlEditorScreenService(screens, settings, models, dataSources, editorService, queryService);
      });

      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerBootstrapSlot(provider => provider.getService(PluginBootstrap));
      registerBootstrapSlot(provider => provider.getService(SqlEditorScreenBootstrap));
    } else {
      serviceCollection
        .addSingleton(SqlEditorScreenService)
        .addSingleton(Bootstrap, LocaleService)
        .addSingleton(Bootstrap, PluginBootstrap)
        .addSingleton(Bootstrap, SqlEditorScreenBootstrap);
    }

    serviceCollection.addSingleton(SqlEditorScreenSettingsService, provider => {
      const service = new SqlEditorScreenSettingsService(provider.getService(SettingsProviderService), provider.getService(SettingsResolverService));

      try {
        service.register();
      } catch (error) {
        service[Symbol.dispose]();
        throw error;
      }

      return service;
    });
  },
});
