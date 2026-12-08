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
  AdministrationScreenService,
  ConfigurationWizardService,
} from '@cloudbeaver/core-administration';
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap, ModuleRegistry, proxy, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { SessionExpireService } from '@cloudbeaver/core-root';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { acquireSupportInstructionSlot } from '@cloudbeaver/core-support';
import { OptionsPanelService } from '@cloudbeaver/core-ui';
import { PluginBootstrap } from './PluginBootstrap.js';
import { LocaleService } from './LocaleService.js';
import { ServerConfigurationAdministrationNavService } from './ConfigurationWizard/ServerConfigurationAdministrationNavService.js';
import { ServerConfigurationService } from './ConfigurationWizard/ServerConfiguration/ServerConfigurationService.js';
import { ServerConfigurationFormService } from './ConfigurationWizard/ServerConfiguration/ServerConfigurationFormService.js';
import { ServerConfigurationFormStateManager } from './ConfigurationWizard/ServerConfiguration/ServerConfigurationFormStateManager.js';
import { ServerConfigurationConfigurationService } from './ConfigurationWizard/ServerConfiguration/ServerConfigurationConfigurationService.js';
import { AdministrationTopAppBarService } from './AdministrationScreen/AdministrationTopAppBar/AdministrationTopAppBarService.js';
import { ConfigurationWizardPagesBootstrapService } from './ConfigurationWizard/ConfigurationWizardPagesBootstrapService.js';
import { WizardTopAppBarService } from './AdministrationScreen/ConfigurationWizard/WizardTopAppBar/WizardTopAppBarService.js';
import { AdministrationScreenServiceBootstrap } from './AdministrationScreen/AdministrationScreenServiceBootstrap.js';
import { AdministrationViewService } from './Administration/AdministrationViewService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-administration',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(LocaleService);
      registerBootstrapSlot(provider => {
        const bootstrap = provider.getService(AdministrationScreenServiceBootstrap);
        const [registration] = provider.getServices(ApplicationRegistration);

        if (!registration) {
          return bootstrap;
        }

        return {
          register: () => {
            const support = acquireSupportInstructionSlot(registration);
            const expiry = provider.getService(SessionExpireService);
            const binding = {
              administrationItems: acquireAdministrationDrawerItems(registration),
              tabStateSource: provider.getService(AdministrationScreenService),
              wizardStepAvailability: provider.getService(ConfigurationWizardService),
              wizardTopAppBarPlaceholder: provider.getService(WizardTopAppBarService).placeholder,
              optionsPanel: provider.getService(OptionsPanelService),
              readView: () => provider.getService(AdministrationViewService),
              readSupportInstruction: () => support.supportInstruction?.(),
              administrationNavBarPlaceholder: provider.getService(AdministrationTopAppBarService).navBarPlaceholder,
              sessionExpiry: {
                get expired() {
                  return expiry.getExpiredSnapshot();
                },
              },
              itemContent: acquireAdministrationItemContent(registration),
            };

            const administration = importLazyComponent(() =>
              import('./AdministrationScreen/bindAdministrationScreen.js').then(m => m.bindAdministrationScreen(provider, binding)),
            );

            const wizardItems = acquireAdministrationItemLookup(registration);
            const setup = importLazyComponent(() =>
              import('./AdministrationScreen/ConfigurationWizard/bindConfigurationWizardScreen.js').then(m =>
                m.bindConfigurationWizardScreen(provider, binding, wizardItems),
              ),
            );

            bootstrap.registerWithScreens(administration, setup);
          },
          load: () => bootstrap.load(),
        };
      });

      registerBootstrapSlot(provider => {
        const bootstrap = provider.getService(ConfigurationWizardPagesBootstrapService);

        return { register: () => bootstrap.registerWithFinishPageProvider(provider), load: () => bootstrap.load() };
      });

      registerBootstrapSlot(provider => provider.getService(ServerConfigurationFormStateManager));
      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerBootstrapSlot(provider => {
        const bootstrap = provider.getService(PluginBootstrap);

        return { register: () => bootstrap.registerWithHeaderProvider(provider), load: () => bootstrap.load() };
      });
    } else {
      serviceCollection
        .addSingleton(Bootstrap, proxy(AdministrationScreenServiceBootstrap))
        .addSingleton(Bootstrap, proxy(ConfigurationWizardPagesBootstrapService))
        .addSingleton(Bootstrap, proxy(ServerConfigurationFormStateManager))
        .addSingleton(Bootstrap, LocaleService)
        .addSingleton(Bootstrap, proxy(PluginBootstrap));
    }

    serviceCollection
      .addSingleton(AdministrationViewService)
      .addSingleton(PluginBootstrap)
      .addSingleton(ServerConfigurationAdministrationNavService)
      .addSingleton(ServerConfigurationService)
      .addSingleton(ServerConfigurationFormService)
      .addSingleton(ServerConfigurationFormStateManager)
      .addSingleton(ServerConfigurationConfigurationService)
      .addSingleton(AdministrationTopAppBarService)
      .addSingleton(ConfigurationWizardPagesBootstrapService)
      .addSingleton(WizardTopAppBarService)
      .addSingleton(AdministrationScreenServiceBootstrap);
  },
});
