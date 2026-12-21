/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import {
  acquireAdministrationDrawerItems,
  acquireAdministrationItemContent,
  acquireAdministrationItemLookup,
  acquireServerConfigurationFeatureGroupSource,
} from '@cloudbeaver/core-administration';
import { acquireAdministrationScreen } from '@cloudbeaver/core-administration/module';
import { ProductAuthentication } from '@cloudbeaver/core-authentication/module';
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import {
  Bootstrap,
  ModuleRegistry,
  proxy,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { ProductSession, ProductServer } from '@cloudbeaver/core-root/module';
import { ProductRouting } from '@cloudbeaver/core-routing/module';
import { acquireSupportInstructionSlot } from '@cloudbeaver/core-support';
import { ProductUI, productUI } from '@cloudbeaver/core-ui/module';
import { Context, Effect, Layer } from 'effect';
import { PluginBootstrap } from './PluginBootstrap.js';
import { registerLocale } from './LocaleService.js';
import { ServerConfigurationAdministrationNavService } from './ConfigurationWizard/ServerConfigurationAdministrationNavService.js';
import { acquireConfigurationWizardCompletionBinding } from './ConfigurationWizard/ServerConfiguration/ConfigurationWizardCompletionBinding.js';
import { ServerConfigurationService } from './ConfigurationWizard/ServerConfiguration/ServerConfigurationService.js';
import { ServerConfigurationFormService } from './ConfigurationWizard/ServerConfiguration/ServerConfigurationFormService.js';
import { ServerConfigurationFormStateManager } from './ConfigurationWizard/ServerConfiguration/ServerConfigurationFormStateManager.js';
import { ServerConfigurationConfigurationService } from './ConfigurationWizard/ServerConfiguration/ServerConfigurationConfigurationService.js';
import { AdministrationTopAppBarService } from './AdministrationScreen/AdministrationTopAppBar/AdministrationTopAppBarService.js';
import { ConfigurationWizardPagesBootstrapService } from './ConfigurationWizard/ConfigurationWizardPagesBootstrapService.js';
import { WizardTopAppBarService } from './AdministrationScreen/ConfigurationWizard/WizardTopAppBar/WizardTopAppBarService.js';
import { AdministrationScreenServiceBootstrap } from './AdministrationScreen/AdministrationScreenServiceBootstrap.js';
import { AdministrationViewService } from './Administration/AdministrationViewService.js';

class AdministrationScreen extends Context.Service<AdministrationScreen, NonNullable<ReturnType<typeof acquireAdministrationScreen>>>()(
  'cloudbeaver/AdministrationScreenInputs',
) {}

class AdministrationConfiguration extends Context.Service<AdministrationConfiguration>()('cloudbeaver/AdministrationConfiguration', {
  make: Effect.gen(function* acquireConfiguration() {
    const admin = yield* AdministrationScreen;
    const { registration, screen, wizard, groups, service } = admin;
    const { screens } = yield* ProductRouting;
    const { application, config, effects, configuration, expiry } = yield* ProductSession;
    const { permissions, baseFeatures, metadata, navigator, serverSettings } = yield* ProductServer;
    const { providers } = yield* ProductAuthentication;
    const { localization, notifications, dialogs, view, optionsPanel } = yield* ProductUI;
    const form = new ServerConfigurationFormService(
      localization,
      notifications,
      screen,
      config,
      metadata,
      navigator,
      providers,
      serverSettings,
      configuration,
    );

    const completion = acquireConfigurationWizardCompletionBinding(registration, form.onValidate);
    const server = new ServerConfigurationService(form, completion);
    const features = new ServerConfigurationConfigurationService(form, baseFeatures, groups, expiry, localization);
    const manager = yield* Effect.acquireRelease(
      Effect.sync(() => new ServerConfigurationFormStateManager(form, effects)),
      owner => Effect.promise(() => owner[Symbol.asyncDispose]()),
    );

    const header = new AdministrationTopAppBarService();
    const wizardHeader = new WizardTopAppBarService();
    const pageView = new AdministrationViewService(screen);
    const navigation = new ServerConfigurationAdministrationNavService(screen);
    const pages = new ConfigurationWizardPagesBootstrapService(service, wizard, manager, dialogs, server, metadata, form, notifications, expiry);

    const shell = new AdministrationScreenServiceBootstrap(screens, screen, config);
    const plugin = new PluginBootstrap(permissions, screens, screen, header, view.menus, form, features, server, dialogs);

    return {
      admin,
      application,
      form,
      manager,
      completion,
      server,
      features,
      header,
      wizardHeader,
      pageView,
      navigation,
      pages,
      shell,
      plugin,
      expiry,
      optionsPanel,
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function acquireAdministrationConfiguration(services?: ApplicationServices): AdministrationConfiguration['Service'] | undefined {
  const ui = productUI(services);
  const admin = acquireAdministrationScreen(services);

  if (!services || !ui || !admin) {
    return undefined;
  }

  const inputs = Context.make(AdministrationScreen, admin).pipe(
    Context.add(ProductUI, ui),
    Context.add(ProductRouting, Context.getUnsafe(services, ProductRouting)),
    Context.add(ProductSession, Context.getUnsafe(services, ProductSession)),
    Context.add(ProductServer, Context.getUnsafe(services, ProductServer)),
    Context.add(ProductAuthentication, Context.getUnsafe(services, ProductAuthentication)),
  );

  return Context.get(ui.registration.acquire(AdministrationConfiguration.layer, inputs), AdministrationConfiguration);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-administration',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const owned = acquireAdministrationConfiguration(services);

    if (registerBootstrapSlot && owned) {
      const { registration, screen, wizard } = owned.admin;
      const { shell, pages, plugin, expiry } = owned;
      serviceCollection
        .addTransient(ServerConfigurationService, value(owned.server))
        .addTransient(AdministrationViewService, value(owned.pageView))
        .addTransient(PluginBootstrap, value(plugin))
        .addTransient(ServerConfigurationAdministrationNavService, value(owned.navigation))
        .addTransient(ServerConfigurationFormService, value(owned.form))
        .addTransient(ServerConfigurationFormStateManager, value(owned.manager))
        .addTransient(ServerConfigurationConfigurationService, value(owned.features))
        .addTransient(AdministrationTopAppBarService, value(owned.header))
        .addTransient(ConfigurationWizardPagesBootstrapService, value(pages))
        .addTransient(WizardTopAppBarService, value(owned.wizardHeader))
        .addTransient(AdministrationScreenServiceBootstrap, value(shell));

      registerBootstrapSlot(() => ({
        register: () => {
          const support = acquireSupportInstructionSlot(registration);
          const binding = {
            administrationItems: acquireAdministrationDrawerItems(registration),
            tabStateSource: screen,
            wizardStepAvailability: wizard,
            wizardTopAppBarPlaceholder: owned.wizardHeader.placeholder,
            optionsPanel: owned.optionsPanel,
            readView: () => owned.pageView,
            readSupportInstruction: () => support.supportInstruction?.(),
            administrationNavBarPlaceholder: owned.header.navBarPlaceholder,
            sessionExpiry: {
              get expired() {
                return expiry.getExpiredSnapshot();
              },
            },
            itemContent: acquireAdministrationItemContent(registration),
          };

          const administration = importLazyComponent(() =>
            import('./AdministrationScreen/bindAdministrationScreen.js').then(m => m.bindAdministrationScreen(owned.application, binding)),
          );

          const wizardItems = acquireAdministrationItemLookup(registration);
          const setup = importLazyComponent(() =>
            import('./AdministrationScreen/ConfigurationWizard/bindConfigurationWizardScreen.js').then(m =>
              m.bindConfigurationWizardScreen(owned.application, binding, wizardItems),
            ),
          );

          shell.registerWithScreens(administration, setup);
        },
        load: () => shell.load(),
      }));

      registerBootstrapSlot(() => ({
        register: () => pages.registerWithCompletion(owned.application, owned.completion),
        load: () => pages.load(),
      }));

      registerBootstrapSlot(() => owned.manager);
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => ({
        register: () => plugin.registerWithHeader(owned.application, acquireServerConfigurationFeatureGroupSource(registration)),
        load: () => plugin.load(),
      }));

      return;
    }

    serviceCollection
      .addSingleton(Bootstrap, proxy(AdministrationScreenServiceBootstrap))
      .addSingleton(Bootstrap, proxy(ConfigurationWizardPagesBootstrapService))
      .addSingleton(Bootstrap, proxy(ServerConfigurationFormStateManager))
      .addSingleton(Bootstrap, registerLocale)
      .addSingleton(Bootstrap, proxy(PluginBootstrap))
      .addSingleton(ServerConfigurationService)
      .addSingleton(AdministrationViewService)
      .addSingleton(PluginBootstrap)
      .addSingleton(ServerConfigurationAdministrationNavService)
      .addSingleton(ServerConfigurationFormService)
      .addSingleton(ServerConfigurationFormStateManager)
      .addSingleton(ServerConfigurationConfigurationService)
      .addSingleton(AdministrationTopAppBarService)
      .addSingleton(ConfigurationWizardPagesBootstrapService)
      .addSingleton(WizardTopAppBarService)
      .addSingleton(AdministrationScreenServiceBootstrap);
  },
});

export { AdministrationCreationPanel } from './AdministrationCreationPanel.js';
