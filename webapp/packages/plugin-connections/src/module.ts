/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { UserInfoResource } from '@cloudbeaver/core-authentication';
import { ConnectionAuthProperties, ConnectionInfoResource, ConnectionsManagerService, DriverCatalogBootstrap } from '@cloudbeaver/core-connections';
import {
  Bootstrap,
  factory,
  IServiceProvider,
  ModuleRegistry,
  proxy,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { ProjectInfoResource } from '@cloudbeaver/core-projects';
import { SessionExpireService } from '@cloudbeaver/core-root';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { OptionsPanelService } from '@cloudbeaver/core-ui';
import { AuthenticationService } from '@cloudbeaver/plugin-authentication';

import { PluginConnectionsSettingsService } from './PluginConnectionsSettingsService.js';
import { PublicConnectionFormService } from './PublicConnectionForm/PublicConnectionFormService.js';
import {
  DATA_CONTEXT_PUBLIC_CONNECTION_FORM_RENDER_BINDING,
  type ProjectSharingReader,
} from './PublicConnectionForm/DATA_CONTEXT_PUBLIC_CONNECTION_FORM_RENDER_BINDING.js';
import { ConnectionsExplorerBootstrap } from './NavNodes/ConnectionsExplorerBootstrap.js';
import { PluginBootstrap } from './PluginBootstrap.js';
import { ConnectionNavNodeService } from './NavNodes/ConnectionNavNodeService.js';
import { ConnectionFoldersBootstrap } from './NavNodes/ConnectionFoldersBootstrap.js';
import { LocaleService } from './LocaleService.js';
import { ConnectionMenuBootstrap } from './ContextMenu/ConnectionMenuBootstrap.js';
import {
  DATA_CONTEXT_RESOLVE_CONNECTION_FORM_ORIGIN_INFO_DEPENDENCIES,
  type IConnectionFormOriginInfoDependencies,
} from './ConnectionForm/OriginInfo/connectionFormOriginInfoDependencies.js';
import { ConnectionOriginInfoTabService } from './ConnectionForm/OriginInfo/ConnectionOriginInfoTabService.js';
import { ConnectionOptionsTabService } from './ConnectionForm/Options/ConnectionOptionsTabService.js';
import {
  createConnectionFormOptionsPart,
  DATA_CONTEXT_CREATE_CONNECTION_FORM_OPTIONS_PART,
  type IConnectionFormOptionsDependencies,
} from './ConnectionForm/Options/connectionFormOptionsPartFactory.js';
import { ConnectionDriverPropertiesTabService } from './ConnectionForm/DriverProperties/ConnectionDriverPropertiesTabService.js';
import { DATA_CONTEXT_RESOLVE_DRIVER_PROPERTIES_CONNECTION_INFO } from './ConnectionForm/DriverProperties/DATA_CONTEXT_RESOLVE_DRIVER_PROPERTIES_CONNECTION_INFO.js';
import { ConnectionFormService } from './ConnectionForm/ConnectionFormService.js';
import { ConnectionFormState } from './ConnectionForm/ConnectionFormState.js';
import { ConnectionAuthService } from './ConnectionAuthService.js';
import { AdvancedSettingsTabService } from './ConnectionForm/AdvancedSettings/AdvancedSettingsTabService.js';
import { ConnectionDetailsTabService } from './ConnectionForm/ConnectionDetails/ConnectionDetailsTabService.js';
import { InitializationSettingsTabService } from './ConnectionForm/InitializationSettings/InitializationSettingsTabService.js';

function resolveConnectionFormOptionsDependencies(provider: IServiceProvider): IConnectionFormOptionsDependencies {
  return {
    driverCatalogBootstrap: provider.getService(DriverCatalogBootstrap),
    projectInfoResource: provider.getService(ProjectInfoResource),
    effects: provider.getService(EffectCompatibilityBootstrap),
    connectionInfoResource: provider.getService(ConnectionInfoResource),
    localizationService: provider.getService(LocalizationService),
    commonDialogService: provider.getService(CommonDialogService),
    notificationService: provider.getService(NotificationService),
    connectionAuthProperties: provider.getService(ConnectionAuthProperties),
  };
}

function resolveConnectionFormOriginInfoDependencies(provider: IServiceProvider): IConnectionFormOriginInfoDependencies {
  return {
    userInfoResource: provider.getService(UserInfoResource),
    effects: provider.getService(EffectCompatibilityBootstrap),
    connectionAuthProperties: provider.getService(ConnectionAuthProperties),
    driverCatalogBootstrap: provider.getService(DriverCatalogBootstrap),
    localizationService: provider.getService(LocalizationService),
  };
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-connections',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(LocaleService).addSingleton(PluginBootstrap);
      registerBootstrapSlot(provider => provider.getService(ConnectionDriverPropertiesTabService));
      registerBootstrapSlot(provider => provider.getService(ConnectionFoldersBootstrap));
      registerBootstrapSlot(provider => provider.getService(ConnectionMenuBootstrap));
      registerBootstrapSlot(provider => provider.getService(ConnectionOptionsTabService));
      registerBootstrapSlot(provider => provider.getService(ConnectionDetailsTabService));
      registerBootstrapSlot(provider => provider.getService(AdvancedSettingsTabService));
      registerBootstrapSlot(provider => provider.getService(InitializationSettingsTabService));
      registerBootstrapSlot(provider => provider.getService(ConnectionOriginInfoTabService));
      registerBootstrapSlot(provider => provider.getService(ConnectionsExplorerBootstrap));
      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerBootstrapSlot(provider => provider.getService(PluginBootstrap));
      registerBootstrapSlot(provider => provider.getService(ConnectionAuthService));
      registerBootstrapSlot(provider => provider.getService(PluginConnectionsSettingsService));
      registerBootstrapSlot(provider => provider.getService(ConnectionNavNodeService));
    } else {
      serviceCollection
        .addSingleton(Bootstrap, proxy(ConnectionDriverPropertiesTabService))
        .addSingleton(Bootstrap, proxy(ConnectionFoldersBootstrap))
        .addSingleton(Bootstrap, proxy(ConnectionMenuBootstrap))
        .addSingleton(Bootstrap, proxy(ConnectionOptionsTabService))
        .addSingleton(Bootstrap, proxy(ConnectionDetailsTabService))
        .addSingleton(Bootstrap, proxy(AdvancedSettingsTabService))
        .addSingleton(Bootstrap, proxy(InitializationSettingsTabService))
        .addSingleton(Bootstrap, proxy(ConnectionOriginInfoTabService))
        .addSingleton(Bootstrap, proxy(ConnectionsExplorerBootstrap))
        .addSingleton(Bootstrap, LocaleService)
        .addSingleton(Bootstrap, PluginBootstrap)
        .addSingleton(Bootstrap, proxy(ConnectionAuthService))
        .addSingleton(Bootstrap, proxy(PluginConnectionsSettingsService))
        .addSingleton(Bootstrap, proxy(ConnectionNavNodeService));
    }

    serviceCollection
      .addSingleton(ConnectionAuthService)
      .addSingleton(PluginConnectionsSettingsService)
      .addSingleton(
        PublicConnectionFormService,
        factory(
          (dialogs, notifications, panel, provider, formService, connectionInfoResource, ...services) =>
            new PublicConnectionFormService(
              dialogs,
              notifications,
              panel,
              config => {
                const formState = new ConnectionFormState(provider, formService, config);
                let projectSharingReader: ProjectSharingReader | undefined;

                formState.dataContext.set(
                  DATA_CONTEXT_CREATE_CONNECTION_FORM_OPTIONS_PART,
                  state => {
                    const dependencies = resolveConnectionFormOptionsDependencies(provider);
                    const part = createConnectionFormOptionsPart(state, dependencies);

                    if (registerBootstrapSlot && state === formState) {
                      projectSharingReader = dependencies.projectInfoResource;
                    }

                    return part;
                  },
                  formState.id,
                );

                formState.dataContext.set(
                  DATA_CONTEXT_RESOLVE_CONNECTION_FORM_ORIGIN_INFO_DEPENDENCIES,
                  () => resolveConnectionFormOriginInfoDependencies(provider),
                  formState.id,
                );

                formState.dataContext.set(
                  DATA_CONTEXT_RESOLVE_DRIVER_PROPERTIES_CONNECTION_INFO,
                  () => provider.getService(ConnectionInfoResource),
                  formState.id,
                );

                if (registerBootstrapSlot) {
                  const [registration] = provider.getServices(ApplicationRegistration);
                  const expiry = registration ? provider.getService(SessionExpireService) : undefined;

                  formState.dataContext.set(
                    DATA_CONTEXT_PUBLIC_CONNECTION_FORM_RENDER_BINDING,
                    {
                      provider,
                      services: { form: formService, notifications },
                      providerPropertiesContainer: formService.providerPropertiesContainer,
                      connectionContainer: formService.connectionContainer,
                      selectLabelTranslation: registration ? provider.getService(LocalizationService) : undefined,
                      optionsPresentationContainer: formService.optionsPresentationContainer,
                      optionsAutoLoadExpiry: expiry && {
                        get expired() {
                          return expiry.getExpiredSnapshot();
                        },
                      },
                      mainPropertiesContainer: formService.mainPropertiesContainer,
                      get projectSharingReader() {
                        return projectSharingReader;
                      },
                      connectionMetadataReader: connectionInfoResource,
                      driverPropertiesReader: connectionInfoResource,
                    },
                    formState.id,
                  );
                }

                return formState;
              },
              connectionInfoResource,
              ...services,
            ),
          CommonDialogService,
          NotificationService,
          OptionsPanelService,
          IServiceProvider,
          ConnectionFormService,
          ConnectionInfoResource,
          ConnectionsManagerService,
          UserInfoResource,
          AuthenticationService,
        ),
      )
      .addSingleton(ConnectionsExplorerBootstrap)
      .addSingleton(ConnectionNavNodeService)
      .addSingleton(ConnectionFoldersBootstrap)
      .addSingleton(ConnectionMenuBootstrap)
      .addSingleton(ConnectionOriginInfoTabService)
      .addSingleton(ConnectionOptionsTabService)
      .addSingleton(
        ConnectionDetailsTabService,
        factory(form => new ConnectionDetailsTabService(form), ConnectionFormService),
      )
      .addSingleton(
        AdvancedSettingsTabService,
        factory((form, drivers) => new AdvancedSettingsTabService(form, drivers), ConnectionFormService, DriverCatalogBootstrap),
      )
      .addSingleton(
        InitializationSettingsTabService,
        factory(form => new InitializationSettingsTabService(form), ConnectionFormService),
      )
      .addSingleton(ConnectionDriverPropertiesTabService)
      .addSingleton(ConnectionFormService);
  },
});
