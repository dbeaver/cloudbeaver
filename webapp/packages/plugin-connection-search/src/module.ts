/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { connectionPresentation } from '@cloudbeaver/plugin-connections/module';

import { acquireConnectionCreationProjects, ConnectionsManagerService } from '@cloudbeaver/core-connections';
import {
  Bootstrap,
  ModuleRegistry,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { ProjectsService } from '@cloudbeaver/core-projects';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { SettingsManagerService, SettingsProviderService } from '@cloudbeaver/core-settings';
import { OptionsPanelService } from '@cloudbeaver/core-ui';
import { ConnectionFormService } from '@cloudbeaver/plugin-connections';

import { ConnectionSearchService } from './Search/ConnectionSearchService.js';
import { SearchConnectionPluginBootstrap } from './SearchConnectionPluginBootstrap.js';
import { registerLocale } from './LocaleService.js';
import { ConnectionSearchSettingsService } from './ConnectionSearchSettingsService.js';

class Search extends Context.Service<Search, ConnectionSearchService>()('cloudbeaver/ConnectionSearch') {}

class SearchSettings extends Context.Service<SearchSettings, ConnectionSearchSettingsService>()('cloudbeaver/ConnectionSearchSettings') {}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-connection-search',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const source = connectionPresentation(services);

    if (registerBootstrapSlot && source) {
      const { session, server, ui, projects, forms } = source;
      const settingsLayer = Layer.effect(
        SearchSettings,
        Effect.acquireRelease(
          Effect.sync(() => new ConnectionSearchSettingsService(session.settings.provider, session.settings.manager)),
          service => Effect.sync(() => service[Symbol.dispose]()),
        ),
      );

      const settings = Context.get(ui.registration.acquire(settingsLayer, Context.empty()), SearchSettings);
      settings.register();
      const read = acquireConnectionCreationProjects(ui.registration, projects.projects);
      const layer = Layer.effect(
        Search,
        Effect.acquireRelease(
          Effect.sync(() => new ConnectionSearchService(ui.notifications, ui.optionsPanel, forms.form, ui.dialogs, read)),
          search => Effect.promise(() => search.dispose()),
        ),
      );

      const search = Context.get(ui.registration.acquire(layer, Context.empty()), Search);
      serviceCollection.addTransient(ConnectionSearchSettingsService, value(settings)).addTransient(ConnectionSearchService, value(search));
      registerBootstrapSlot(
        () => new SearchConnectionPluginBootstrap(server.permissions, projects.info, search, ui.view.menus, ui.view.actions, settings),
      );

      registerBootstrapSlot(registerLocale);

      return;
    }

    serviceCollection
      .addSingleton(ConnectionSearchSettingsService, provider => {
        const service = new ConnectionSearchSettingsService(
          provider.getService(SettingsProviderService),
          provider.getService(SettingsManagerService),
        );

        try {
          service.register();
        } catch (error) {
          service[Symbol.dispose]();
          throw error;
        }

        return service;
      })
      .addSingleton(ConnectionSearchService, provider => {
        const dependencies = [
          provider.getService(NotificationService),
          provider.getService(OptionsPanelService),
          provider.getService(ConnectionFormService),
          provider.getService(CommonDialogService),
        ] as const;

        const [registration] = provider.getServices(ApplicationRegistration);
        const readCreationProjects = registration
          ? acquireConnectionCreationProjects(registration, provider.getService(ProjectsService))
          : standaloneProjectReader(provider.getService(ConnectionsManagerService));

        return new ConnectionSearchService(...dependencies, readCreationProjects);
      });

    serviceCollection.addSingleton(Bootstrap, SearchConnectionPluginBootstrap).addSingleton(Bootstrap, registerLocale);
  },
});

function standaloneProjectReader(manager: ConnectionsManagerService) {
  return () => manager.createConnectionProjects;
}
