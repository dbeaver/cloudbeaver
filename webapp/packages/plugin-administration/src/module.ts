/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { AdministrationItems, AdministrationScreen, ConfigurationWizard } from '@cloudbeaver/core-administration';
import { administrationScreenLayer, configurationWizardLayer } from '@cloudbeaver/core-administration/module';
import { App, Bootstrap, factory, IServiceProvider, LegacyServices, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { CommonDialogs } from '@cloudbeaver/core-dialogs';
import { Notifications } from '@cloudbeaver/core-events';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { ApplicationPermissions, ServerConfiguration, SessionData } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { ApplicationScreens } from '@cloudbeaver/core-routing';
import { screenServicesLayer } from '@cloudbeaver/core-routing/module';
import { Menus } from '@cloudbeaver/core-view';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';

import { PluginBootstrap } from './PluginBootstrap.js';
import { LocaleService } from './LocaleService.js';
import { ServerConfigurationAdministrationNavService } from './ConfigurationWizard/ServerConfigurationAdministrationNavService.js';
import { ServerConfigurationService } from './ConfigurationWizard/ServerConfiguration/ServerConfigurationService.js';
import { ServerConfigurationFormService } from './ConfigurationWizard/ServerConfiguration/ServerConfigurationFormService.js';
import { ServerConfigurationFormState } from './ConfigurationWizard/ServerConfiguration/ServerConfigurationFormState.js';
import { ServerConfigurationFormStateManager } from './ConfigurationWizard/ServerConfiguration/ServerConfigurationFormStateManager.js';
import { ServerConfigurationConfigurationService } from './ConfigurationWizard/ServerConfiguration/ServerConfigurationConfigurationService.js';
import { AdministrationTopAppBar, AdministrationTopAppBarService } from './AdministrationScreen/AdministrationTopAppBar/AdministrationTopAppBarService.js';
import { ConfigurationWizardPagesBootstrapService } from './ConfigurationWizard/ConfigurationWizardPagesBootstrapService.js';
import { WizardTopAppBar, WizardTopAppBarService } from './AdministrationScreen/ConfigurationWizard/WizardTopAppBar/WizardTopAppBarService.js';
import { AdministrationScreenServiceBootstrap } from './AdministrationScreen/AdministrationScreenServiceBootstrap.js';
import { AdministrationViewService } from './Administration/AdministrationViewService.js';

export class ServerConfigurationForms extends Context.Service<ServerConfigurationForms, Effect.Effect<ServerConfigurationFormService>>()(
  '@cloudbeaver/plugin-administration/ServerConfigurationForms',
) {
  static readonly layer = Layer.effect(
    ServerConfigurationForms,
    Effect.gen(function* makeServerConfigurationForms() {
      const localization = yield* Localization;
      const notifications = yield* Notifications;

      return yield* Effect.cached(Effect.map(notifications.service, service => new ServerConfigurationFormService(localization, service)));
    }),
  );
}

export const serverConfigurationFormsLayer = ServerConfigurationForms.layer.pipe(Layer.provide(Layer.merge(Localization.layer, notificationsLayer)));

export class ServerConfigurationPanels extends Context.Service<ServerConfigurationPanels, {
  readonly server: Effect.Effect<ServerConfigurationService>;
  readonly configuration: Effect.Effect<ServerConfigurationConfigurationService>;
}>()('@cloudbeaver/plugin-administration/ServerConfigurationPanels') {
  static readonly layer = Layer.effect(
    ServerConfigurationPanels,
    Effect.gen(function* makeServerConfigurationPanels() {
      const forms = yield* ServerConfigurationForms;
      const scope = yield* Effect.scope;

      return ServerConfigurationPanels.of({
        server: yield* Effect.cached(
          Effect.acquireRelease(
            Effect.map(forms, form => new ServerConfigurationService(form)),
            server => Effect.sync(() => server.releaseListeners()),
          ).pipe(Scope.provide(scope)),
        ),
        configuration: yield* Effect.cached(Effect.map(forms, form => new ServerConfigurationConfigurationService(form))),
      });
    }),
  );
}

export const serverConfigurationPanelsLayer = ServerConfigurationPanels.layer.pipe(Layer.provide(serverConfigurationFormsLayer));

class ServerConfigurationFormStates extends Context.Service<ServerConfigurationFormStates, Effect.Effect<ServerConfigurationFormStateManager>>()(
  '@cloudbeaver/plugin-administration/ServerConfigurationFormStates',
) {
  static readonly layer = Layer.effect(
    ServerConfigurationFormStates,
    Effect.gen(function* makeServerConfigurationFormStates() {
      const forms = yield* ServerConfigurationForms;
      const legacy = yield* LegacyServices;

      // Form parts still receive the compatibility provider through their data context.
      return yield* Effect.cached(
        Effect.map(forms, form => new ServerConfigurationFormStateManager(() => new ServerConfigurationFormState(legacy.getService(IServiceProvider), form))),
      );
    }),
  );
}

export class AdministrationViews extends Context.Service<AdministrationViews, {
  readonly view: Effect.Effect<AdministrationViewService>;
  readonly navigation: Effect.Effect<ServerConfigurationAdministrationNavService>;
}>()('@cloudbeaver/plugin-administration/AdministrationViews') {
  static readonly layer = Layer.effect(
    AdministrationViews,
    Effect.gen(function* makeAdministrationViews() {
      const administration = yield* AdministrationScreen;

      return AdministrationViews.of({
        view: yield* Effect.cached(Effect.map(administration, screen => new AdministrationViewService(screen))),
        navigation: yield* Effect.cached(Effect.map(administration, screen => new ServerConfigurationAdministrationNavService(screen))),
      });
    }),
  );
}

class AdministrationStartup extends Context.Service<AdministrationStartup, {
  readonly screen: Effect.Effect<AdministrationScreenServiceBootstrap>;
  readonly wizard: Effect.Effect<ConfigurationWizardPagesBootstrapService>;
  readonly locale: LocaleService;
  readonly plugin: Effect.Effect<PluginBootstrap>;
}>()('@cloudbeaver/plugin-administration/AdministrationStartup') {
  static readonly layer = Layer.effect(
    AdministrationStartup,
    Effect.gen(function* makeAdministrationStartup() {
      const screens = yield* ApplicationScreens;
      const administration = yield* AdministrationScreen;
      const configuration = yield* ServerConfiguration;
      const items = yield* AdministrationItems;
      const wizard = yield* ConfigurationWizard;
      const states = yield* ServerConfigurationFormStates;
      const dialogs = yield* CommonDialogs;
      const panels = yield* ServerConfigurationPanels;
      const session = yield* SessionData;
      const localization = yield* Localization;
      const permissions = yield* ApplicationPermissions;
      const topBar = yield* AdministrationTopAppBar;
      const menus = yield* Menus;
      const forms = yield* ServerConfigurationForms;

      return AdministrationStartup.of({
        screen: yield* Effect.cached(Effect.gen(function* makeAdministrationScreenBootstrap() {
          const screen = yield* screens.service;
          const admin = yield* administration;

          return new AdministrationScreenServiceBootstrap(screen, admin, configuration);
        })),
        wizard: yield* Effect.cached(Effect.gen(function* makeWizardPages() {
          const configurationWizard = yield* wizard;
          const formStateManager = yield* states;
          const server = yield* panels.server;

          return new ConfigurationWizardPagesBootstrapService(items, configurationWizard, formStateManager, dialogs, server, session);
        })),
        locale: new LocaleService(localization),
        plugin: yield* Effect.cached(Effect.gen(function* makeAdministrationBootstrap() {
          const screen = yield* screens.service;
          const admin = yield* administration;
          const form = yield* forms;
          const configurationPanel = yield* panels.configuration;

          return new PluginBootstrap(permissions.legacy, screen, admin, topBar, menus, form, configurationPanel);
        })),
      });
    }),
  );
}

export const administrationViewsLayer = AdministrationViews.layer.pipe(Layer.provide(administrationScreenLayer));

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-administration',
  effectLayer: Layer.merge(AdministrationStartup.layer, administrationViewsLayer).pipe(
    Layer.provideMerge(ServerConfigurationFormStates.layer),
    Layer.provideMerge(Layer.mergeAll(serverConfigurationFormsLayer, serverConfigurationPanelsLayer, AdministrationTopAppBar.layer, WizardTopAppBar.layer)),
    Layer.provide(Layer.mergeAll(configurationWizardLayer, screenServicesLayer, coreRootLayer, CommonDialogs.layer, actionsAndMenusLayer, Localization.layer)),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, proxy(AdministrationScreenServiceBootstrap))
      .addSingleton(Bootstrap, proxy(ConfigurationWizardPagesBootstrapService))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(AdministrationStartup).locale, App))
      .addSingleton(Bootstrap, proxy(PluginBootstrap))
      .addSingleton(AdministrationViewService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AdministrationViews).view), App))
      .addSingleton(PluginBootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AdministrationStartup).plugin), App))
      .addSingleton(ServerConfigurationAdministrationNavService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AdministrationViews).navigation), App))
      .addSingleton(ServerConfigurationService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ServerConfigurationPanels).server), App))
      .addSingleton(ServerConfigurationFormService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ServerConfigurationForms)), App))
      .addSingleton(ServerConfigurationFormStateManager, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ServerConfigurationFormStates)), App))
      .addSingleton(ServerConfigurationConfigurationService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ServerConfigurationPanels).configuration), App))
      .addSingleton(AdministrationTopAppBarService, factory(app => app.getEffectService(AdministrationTopAppBar), App))
      .addSingleton(ConfigurationWizardPagesBootstrapService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AdministrationStartup).wizard), App))
      .addSingleton(WizardTopAppBarService, factory(app => app.getEffectService(WizardTopAppBar), App))
      .addSingleton(AdministrationScreenServiceBootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AdministrationStartup).screen), App));
  },
});
