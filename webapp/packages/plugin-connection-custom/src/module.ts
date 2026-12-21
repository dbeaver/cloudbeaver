/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { acquireNavigationTabs } from '@cloudbeaver/plugin-navigation-tabs/module';
import { connectionPresentation } from '@cloudbeaver/plugin-connections/module';

import { acquireConnectionCreationProjects, ConnectionsManagerService } from '@cloudbeaver/core-connections';
import {
  Bootstrap,
  ModuleRegistry,
  proxy,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { NavTreeResource } from '@cloudbeaver/core-navigation-tree';
import { ProjectInfoResource, ProjectsService } from '@cloudbeaver/core-projects';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { SettingsManagerService, SettingsProviderService } from '@cloudbeaver/core-settings';
import { ActionService, MenuService } from '@cloudbeaver/core-view';
import { PublicConnectionFormService } from '@cloudbeaver/plugin-connections';
import { NavigationTabsService } from '@cloudbeaver/plugin-navigation-tabs';
import { TreeSelectionService } from '@cloudbeaver/plugin-navigation-tree';
import { registerLocale } from './LocaleService.js';
import { CustomConnectionSettingsService } from './CustomConnectionSettingsService.js';
import { CustomConnectionPluginBootstrap } from './CustomConnectionPluginBootstrap.js';

class CustomSettings extends Context.Service<CustomSettings, CustomConnectionSettingsService>()('cloudbeaver/CustomConnectionSettings') {}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-connection-custom',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const source = connectionPresentation(services);
    const tabs = acquireNavigationTabs(services);

    if (registerBootstrapSlot && source && tabs) {
      const { session, ui, projects, tree, navigation, acquire } = source;
      const settingsLayer = Layer.effect(
        CustomSettings,
        Effect.acquireRelease(
          Effect.sync(() => new CustomConnectionSettingsService(session.settings.provider, session.settings.manager)),
          service => Effect.sync(() => service[Symbol.dispose]()),
        ),
      );

      const settings = Context.get(ui.registration.acquire(settingsLayer, Context.empty()), CustomSettings);
      settings.register();
      serviceCollection.addTransient(CustomConnectionSettingsService, value(settings));
      const read = acquireConnectionCreationProjects(ui.registration, projects.projects);
      registerBootstrapSlot(
        () =>
          new CustomConnectionPluginBootstrap(
            ui.dialogs,
            projects.info,
            ui.view.menus,
            ui.view.actions,
            read,
            settings,
            tree.selection,
            tabs,
            navigation.navTreeResource,
            () => ({ notificationService: ui.notifications, publicConnectionFormService: acquire().publicForm }),
          ),
      );

      registerBootstrapSlot(registerLocale);

      return;
    } else {
      serviceCollection.addSingleton(Bootstrap, proxy(CustomConnectionPluginBootstrap)).addSingleton(Bootstrap, registerLocale);
    }

    serviceCollection
      .addSingleton(CustomConnectionPluginBootstrap, provider => {
        const services = [
          provider.getService(CommonDialogService),
          provider.getService(ProjectInfoResource),
          provider.getService(MenuService),
          provider.getService(ActionService),
        ] as const;

        const [registration] = registerBootstrapSlot ? provider.getServices(ApplicationRegistration) : [];
        const readCreationProjects = registration
          ? acquireConnectionCreationProjects(registration, provider.getService(ProjectsService))
          : standaloneProjectReader(provider.getService(ConnectionsManagerService));

        return new CustomConnectionPluginBootstrap(
          ...services,
          readCreationProjects,
          provider.getService(CustomConnectionSettingsService),
          provider.getService(TreeSelectionService),
          provider.getService(NavigationTabsService),
          provider.getService(NavTreeResource),
          () => ({
            notificationService: provider.getService(NotificationService),
            publicConnectionFormService: provider.getService(PublicConnectionFormService),
          }),
        );
      })
      .addSingleton(CustomConnectionSettingsService, provider => {
        const service = new CustomConnectionSettingsService(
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
      });
  },
});

function standaloneProjectReader(manager: ConnectionsManagerService) {
  return () => manager.createConnectionProjects;
}
