/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { acquireAdministrationScreen } from '@cloudbeaver/core-administration/module';
import { ProductAuthentication } from '@cloudbeaver/core-authentication/module';
import { ProductProjects } from '@cloudbeaver/core-projects/module';
import { ProductNavigation } from '@cloudbeaver/core-navigation-tree/module';
import { acquireLogin } from '@cloudbeaver/plugin-authentication/module';
import { acquireNavigationTree, NavigationTree } from '@cloudbeaver/plugin-navigation-tree/module';
import { NetworkHandlerCatalogAccess } from '@cloudbeaver/plugin-network-handlers';
import { acquireNetworkCatalog } from '@cloudbeaver/plugin-network-handlers/module';
import { Context, Effect, Layer } from 'effect';
import { ProductUI, productUI } from '@cloudbeaver/core-ui/module';
import { ProductConnections, ConnectionOperations, acquireConnectionOperations } from '@cloudbeaver/core-connections/module';
import { ProductServer, ProductSession } from '@cloudbeaver/core-root/module';

import { UserInfoResource } from '@cloudbeaver/core-authentication';
import {
  acquireConnectionCreationProjects,
  acquireConnectionLifecycleActions,
  acquireConnectionRequirement,
  acquireHasConnectedProjectConnections,
  ConnectionAuthProperties,
  ConnectionFolderOperations,
  ConnectionInfoResource,
  ConnectionsManagerService,
  ConnectionsSettingsService,
  DriverCatalogBootstrap,
} from '@cloudbeaver/core-connections';
import {
  Bootstrap,
  factory,
  type IServiceProvider,
  ModuleRegistry,
  proxy,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { NavNodeManagerService, NavTreeResource, ProjectsNavNodeService } from '@cloudbeaver/core-navigation-tree';
import { ProjectInfoResource, ProjectsService } from '@cloudbeaver/core-projects';
import { ServerConfigResource, SessionExpireService } from '@cloudbeaver/core-root';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { OptionsPanelService } from '@cloudbeaver/core-ui';
import { ActionService, MenuService, registerActionHandler } from '@cloudbeaver/core-view';
import { AuthenticationService } from '@cloudbeaver/plugin-authentication';
import {
  acquireNodeDeletionSelectionActions,
  type INodeDeletionSelectionActions,
  NavigationTreeService,
  NodeDeletionService,
  TreeSelectionService,
} from '@cloudbeaver/plugin-navigation-tree';

import { PluginConnectionsSettingsService } from './PluginConnectionsSettingsService.js';
import { PublicConnectionFormService } from './PublicConnectionForm/PublicConnectionFormService.js';
import { ConnectionsExplorerBootstrap } from './NavNodes/ConnectionsExplorerBootstrap.js';
import { PluginBootstrap } from './PluginBootstrap.js';
import { ConnectionNavNodeService } from './NavNodes/ConnectionNavNodeService.js';
import { ConnectionFoldersBootstrap } from './NavNodes/ConnectionFoldersBootstrap.js';
import { registerLocale } from './LocaleService.js';
import { ConnectionMenuBootstrap } from './ContextMenu/ConnectionMenuBootstrap.js';
import { ConnectionOriginInfoTabService } from './ConnectionForm/OriginInfo/ConnectionOriginInfoTabService.js';
import { ConnectionOptionsTabService } from './ConnectionForm/Options/ConnectionOptionsTabService.js';
import { ConnectionDriverPropertiesTabService } from './ConnectionForm/DriverProperties/ConnectionDriverPropertiesTabService.js';
import { ConnectionFormService } from './ConnectionForm/ConnectionFormService.js';
import { ConnectionFormState } from './ConnectionForm/ConnectionFormState.js';
import { ConnectionAuthService } from './ConnectionAuthService.js';
import { AdvancedSettingsTabService } from './ConnectionForm/AdvancedSettings/AdvancedSettingsTabService.js';
import { ConnectionDetailsTabService } from './ConnectionForm/ConnectionDetails/ConnectionDetailsTabService.js';
import { InitializationSettingsTabService } from './ConnectionForm/InitializationSettings/InitializationSettingsTabService.js';

function resolveConnectionDeletion(provider: IServiceProvider): INodeDeletionSelectionActions {
  const [registration] = provider.getServices(ApplicationRegistration);

  if (registration) {
    return acquireNodeDeletionSelectionActions(registration, {
      dialogs: provider.getService(CommonDialogService),
      notifications: provider.getService(NotificationService),
      localization: provider.getService(LocalizationService),
      navigation: provider.getService(NavTreeResource),
      projects: provider.getService(ProjectInfoResource),
    });
  }

  const deletion = provider.getService(NodeDeletionService);

  return {
    readIsDeleting: () => deletion.isDeleting,
    deleteSelection: deletion.bindDeleteSelection(),
    registerPreparation: prepare => deletion.registerPreparation(undefined, prepare),
  };
}

class ConnectionForms extends Context.Service<ConnectionForms>()('cloudbeaver/ConnectionForms', {
  make: Effect.gen(function* createConnectionForms() {
    const ui = yield* ProductUI;
    const connections = yield* ProductConnections;
    const session = yield* ProductSession;
    const { info } = yield* ProductProjects;
    const network = yield* ConnectionNetwork;
    const form = new ConnectionFormService({
      expiry: session.expiry,
      driverCatalogBootstrap: connections.catalog,
      projectInfoResource: info,
      effects: session.effects,
      localizationService: ui.localization,
      notificationService: ui.notifications,
      commonDialogService: ui.dialogs,
      network,
    });

    const settings = yield* Effect.acquireRelease(
      Effect.sync(() => new PluginConnectionsSettingsService(session.settings.provider, session.settings.manager)),
      owner => Effect.sync(() => owner[Symbol.dispose]()),
    );

    return {
      form,
      settings,
      config: session.config,
      driverProperties: new ConnectionDriverPropertiesTabService(form),
      options: new ConnectionOptionsTabService(form),
      details: new ConnectionDetailsTabService(form),
      advanced: new AdvancedSettingsTabService(form, connections.catalog),
      initialization: new InitializationSettingsTabService(form),
      origin: new ConnectionOriginInfoTabService(form, connections.origins),
      explorer: new ConnectionsExplorerBootstrap(ui.view.menus),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function acquireConnectionForms(services?: ApplicationServices): ConnectionForms['Service'] | undefined {
  const ui = productUI(services);
  const network = acquireNetworkCatalog(services);

  if (!services || !ui || !network) {
    return undefined;
  }

  const inputs = Context.make(ProductUI, ui).pipe(
    Context.add(ConnectionNetwork, network),
    Context.add(ProductProjects, Context.getUnsafe(services, ProductProjects)),
    Context.add(ProductAuthentication, Context.getUnsafe(services, ProductAuthentication)),
    Context.add(ProductConnections, Context.getUnsafe(services, ProductConnections)),
    Context.add(ProductSession, Context.getUnsafe(services, ProductSession)),
  );

  return Context.get(ui.registration.acquire(ConnectionForms.layer, inputs), ConnectionForms);
}

class ConnectionLogin extends Context.Service<ConnectionLogin, AuthenticationService>()('cloudbeaver/ConnectionLogin') {}

class ConnectionNetwork extends Context.Service<ConnectionNetwork, NonNullable<ReturnType<typeof acquireNetworkCatalog>>>()(
  'cloudbeaver/ConnectionNetwork',
) {}

class ConnectionPlugin extends Context.Service<ConnectionPlugin>()('cloudbeaver/ConnectionPlugin', {
  make: Effect.gen(function* acquirePlugin() {
    const ui = yield* ProductUI;
    const { registration, localization, dialogs, notifications, view } = ui;
    const { config, effects } = yield* ProductSession;
    const { connectionResource: connectionInfoResource, catalog } = yield* ProductConnections;
    const { userResource, provider: authProvider } = yield* ProductAuthentication;
    const { info, projects } = yield* ProductProjects;
    const { navTreeResource } = yield* ProductNavigation;
    const { properties, manager, external, nodes, folders, preferences } = yield* ConnectionOperations;
    const { tree, selection, deletionInputs } = yield* NavigationTree;
    const { form: formService } = yield* ConnectionForms;

    const login = yield* ConnectionLogin;
    const network = yield* ConnectionNetwork;
    const publicForm = new PublicConnectionFormService(
      dialogs,
      notifications,
      ui.optionsPanel,
      config => new ConnectionFormState(formService, config),
      effects,
      manager,
      login,
    );

    yield* Effect.addFinalizer(() => Effect.promise(() => publicForm.dispose()));
    const deletion = acquireNodeDeletionSelectionActions(registration, deletionInputs);
    const folderHook = new ConnectionFoldersBootstrap(
      localization,
      userResource,
      navTreeResource,
      view.actions,
      view.menus,
      connectionInfoResource,
      nodes.manager,
      folders,
      dialogs,
      notifications,
      info,
      nodes.projects,
      tree,
      selection,
      deletion,
      projects,
    );

    const menu = new ConnectionMenuBootstrap(
      notifications,
      connectionInfoResource,
      catalog,
      properties,
      manager,
      view.actions,
      view.menus,
      publicForm,
      preferences,
      config,
      localization,
      dialogs,
      deletion,
      navTreeResource,
    );

    const authentication = new ConnectionAuthService(effects, external, dialogs, authProvider, manager, login, network);

    for (const hook of [folderHook, menu, authentication]) {
      yield* Effect.addFinalizer(() => Effect.sync(() => hook[Symbol.dispose]()));
    }

    const creation = acquireConnectionCreationProjects(registration, projects);
    const connected = acquireHasConnectedProjectConnections(registration, connectionInfoResource);
    const requireConnection = acquireConnectionRequirement(registration, effects);
    const lifecycle = acquireConnectionLifecycleActions(registration, connectionInfoResource, notifications, effects);

    return {
      publicForm,
      folderHook,
      menu,
      authentication,
      folderStartup: { register: () => folderHook.register(handler => registerActionHandler(registration, handler)), load: () => folderHook.load() },
      menuStartup: {
        register: () =>
          menu.registerWithConnectionActions(
            () => creation().length > 0,
            connected,
            requireConnection,
            lifecycle,
            handler => registerActionHandler(registration, handler),
          ),
        load: () => menu.load(),
      },
      authStartup: { register: () => authentication.registerWithApplicationRegistration(registration), load: () => authentication.load() },
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

class ConnectionNodes extends Context.Service<ConnectionNodes, ConnectionNavNodeService>()('cloudbeaver/ConnectionNodes') {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* acquireConnectionNodes() {
      const { connectionResource, connectionFolderEvents } = yield* ProductConnections;
      const { navTreeResource } = yield* ProductNavigation;
      const { nodes, manager } = yield* ConnectionOperations;
      const { tree } = yield* NavigationTree;

      return yield* Effect.acquireRelease(
        Effect.sync(() => new ConnectionNavNodeService(connectionResource, navTreeResource, nodes.manager, tree, manager, connectionFolderEvents)),
        service => Effect.sync(() => service[Symbol.dispose]()),
      );
    }),
  );
}

function createConnectionPresentation(services?: ApplicationServices) {
  const ui = productUI(services);
  const forms = acquireConnectionForms(services);
  const operations = acquireConnectionOperations(services);
  const tree = acquireNavigationTree(services);
  const login = acquireLogin(services);
  const network = acquireNetworkCatalog(services);
  const admin = acquireAdministrationScreen(services);

  if (!services || !ui || !forms || !operations || !tree || !login || !network || !admin) {
    return undefined;
  }

  const session = Context.getUnsafe(services, ProductSession);
  const server = Context.getUnsafe(services, ProductServer);
  const connections = Context.getUnsafe(services, ProductConnections);
  const projects = Context.getUnsafe(services, ProductProjects);
  const navigation = Context.getUnsafe(services, ProductNavigation);
  const inputs = Context.make(ProductUI, ui).pipe(
    Context.add(ProductSession, session),
    Context.add(ProductAuthentication, Context.getUnsafe(services, ProductAuthentication)),
    Context.add(ProductConnections, connections),
    Context.add(ProductProjects, projects),
    Context.add(ProductNavigation, navigation),
    Context.add(ConnectionOperations, operations),
    Context.add(NavigationTree, tree),
    Context.add(ConnectionForms, forms),
    Context.add(ConnectionNetwork, network),
    Context.add(ConnectionLogin, login.authentication),
  );

  const acquire = () => Context.get(ui.registration.acquire(ConnectionPlugin.layer, inputs), ConnectionPlugin);

  const connectionNodes = Context.get(ui.registration.acquire(ConnectionNodes.layer, inputs), ConnectionNodes);

  return { acquire, connectionNodes, forms, server, session, ui, admin, connections, operations, projects, navigation, tree, network };
}

export function connectionPresentation(services?: ApplicationServices): ReturnType<typeof createConnectionPresentation> {
  return createConnectionPresentation(services);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-connections',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const presentation = connectionPresentation(services);

    if (registerBootstrapSlot && presentation) {
      const { forms, acquire, admin, connectionNodes } = presentation;
      serviceCollection
        .addTransient(ConnectionFormService, value(forms.form))
        .addTransient(PluginConnectionsSettingsService, value(forms.settings))
        .addTransient(ConnectionFoldersBootstrap, () => acquire().folderHook)
        .addTransient(ConnectionMenuBootstrap, () => acquire().menu)
        .addTransient(ConnectionAuthService, () => acquire().authentication)
        .addTransient(ConnectionNavNodeService, value(connectionNodes))
        .addTransient(PublicConnectionFormService, () => acquire().publicForm);

      registerBootstrapSlot(() => forms.driverProperties);
      registerBootstrapSlot(() => acquire().folderStartup);
      registerBootstrapSlot(() => acquire().menuStartup);
      registerBootstrapSlot(() => forms.options);
      registerBootstrapSlot(() => forms.details);
      registerBootstrapSlot(() => forms.advanced);
      registerBootstrapSlot(() => forms.initialization);
      registerBootstrapSlot(() => forms.origin);
      registerBootstrapSlot(() => forms.explorer);
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => new PluginBootstrap(admin.groups));
      registerBootstrapSlot(() => acquire().authStartup);
      registerBootstrapSlot(() => forms.settings);
      registerBootstrapSlot(() => connectionNodes);

      return;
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
        .addSingleton(Bootstrap, registerLocale)
        .addSingleton(Bootstrap, PluginBootstrap)
        .addSingleton(Bootstrap, proxy(ConnectionAuthService))
        .addSingleton(Bootstrap, proxy(PluginConnectionsSettingsService))
        .addSingleton(Bootstrap, proxy(ConnectionNavNodeService));
    }

    serviceCollection
      .addSingleton(ConnectionAuthService)

      .addSingleton(
        PublicConnectionFormService,
        factory(
          (dialogs, notifications, panel, formService, ...services) =>
            new PublicConnectionFormService(dialogs, notifications, panel, config => new ConnectionFormState(formService, config), ...services),
          CommonDialogService,
          NotificationService,
          OptionsPanelService,
          ConnectionFormService,
          EffectCompatibilityBootstrap,
          ConnectionsManagerService,
          AuthenticationService,
        ),
      )

      .addSingleton(ConnectionNavNodeService)
      .addSingleton(
        ConnectionFoldersBootstrap,
        provider =>
          new ConnectionFoldersBootstrap(
            provider.getService(LocalizationService),
            provider.getService(UserInfoResource),
            provider.getService(NavTreeResource),
            provider.getService(ActionService),
            provider.getService(MenuService),
            provider.getService(ConnectionInfoResource),
            provider.getService(NavNodeManagerService),
            provider.getService(ConnectionFolderOperations),
            provider.getService(CommonDialogService),
            provider.getService(NotificationService),
            provider.getService(ProjectInfoResource),
            provider.getService(ProjectsNavNodeService),
            provider.getService(NavigationTreeService),
            provider.getService(TreeSelectionService),
            resolveConnectionDeletion(provider),
            provider.getService(ProjectsService),
          ),
      )
      .addSingleton(
        ConnectionMenuBootstrap,
        provider =>
          new ConnectionMenuBootstrap(
            provider.getService(NotificationService),
            provider.getService(ConnectionInfoResource),
            provider.getService(DriverCatalogBootstrap),
            provider.getService(ConnectionAuthProperties),
            provider.getService(ConnectionsManagerService),
            provider.getService(ActionService),
            provider.getService(MenuService),
            provider.getService(PublicConnectionFormService),
            provider.getService(ConnectionsSettingsService),
            provider.getService(ServerConfigResource),
            provider.getService(LocalizationService),
            provider.getService(CommonDialogService),
            resolveConnectionDeletion(provider),
            provider.getService(NavTreeResource),
          ),
      );

    serviceCollection
      .addSingleton(ConnectionsExplorerBootstrap)
      .addSingleton(PluginConnectionsSettingsService)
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
      .addSingleton(
        ConnectionFormService,
        factory(
          (localizationService, notificationService, driverCatalogBootstrap, projectInfoResource, effects, commonDialogService, network, expiry) =>
            new ConnectionFormService({
              localizationService,
              notificationService,
              driverCatalogBootstrap,
              projectInfoResource,
              effects,
              commonDialogService,
              network,
              expiry,
            }),
          LocalizationService,
          NotificationService,
          DriverCatalogBootstrap,
          ProjectInfoResource,
          EffectCompatibilityBootstrap,
          CommonDialogService,
          NetworkHandlerCatalogAccess,
          SessionExpireService,
        ),
      );
  },
});
