/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import {
  Bootstrap,
  Dependency,
  ModuleRegistry,
  value,
  type ApplicationServices,
  type IServiceProvider,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { ProductSession, ProductServer } from '@cloudbeaver/core-root/module';
import { ProductConnections } from '@cloudbeaver/core-connections/module';
import { ProductProjects } from '@cloudbeaver/core-projects/module';
import { acquireResourceNodes } from '@cloudbeaver/plugin-navigation-tree-rm/module';
import { acquireScriptFiles } from '@cloudbeaver/plugin-resource-manager-scripts/module';
import { acquireEditorNavigation } from '@cloudbeaver/plugin-sql-editor-navigation-tab/module';
import { ApplicationSettingsRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationSettingsRegistration.js';
import { SettingsManagerService, SettingsProviderService } from '@cloudbeaver/core-settings';
import { registerKeyBindingHandler } from '@cloudbeaver/core-view';
import { Context, Effect, Layer } from 'effect';

import { ResourceSqlDataSourceBootstrap } from './ResourceSqlDataSourceBootstrap.js';
import { SqlEditorTabResourceService } from './SqlEditorTabResourceService.js';
import { PluginBootstrap } from './PluginBootstrap.js';
import { registerLocale } from './LocaleService.js';
import { ResourceEditorSettingsRegistrationInputs, resourceEditorSettingsRegistrationLayer } from './ResourceEditorSettingsRegistration.js';
import { ResourceEditorSettingsService } from './ResourceEditorSettingsService.js';

function activateResourceEditorSettings(provider: IServiceProvider) {
  const settingsProviderService = provider.getService(SettingsProviderService);
  const settingsManagerService = provider.getService(SettingsManagerService);
  const [registration] = provider.getServices(ApplicationSettingsRegistration);

  if (registration) {
    registration.acquire(
      resourceEditorSettingsRegistrationLayer,
      Context.make(ResourceEditorSettingsRegistrationInputs, { settingsProviderService, settingsManagerService }),
    );

    return registration;
  }

  return ResourceEditorSettingsService.activate(settingsProviderService, settingsManagerService);
}

class ResourceEditorInputs extends Context.Service<
  ResourceEditorInputs,
  {
    readonly files: NonNullable<ReturnType<typeof acquireScriptFiles>>;
    readonly editor: ReturnType<typeof acquireEditorNavigation>;
    readonly nodes: NonNullable<ReturnType<typeof acquireResourceNodes>>;
  }
>()('cloudbeaver/ResourceEditorInputs') {}

class ResourceEditor extends Context.Service<ResourceEditor>()('cloudbeaver/ResourceEditor', {
  make: Effect.gen(function* acquireResourceEditor() {
    const { files, editor, nodes } = yield* ResourceEditorInputs;
    const { connectionResource } = yield* ProductConnections;
    const { info, projects } = yield* ProductProjects;
    const { network } = yield* ProductServer;
    const { ui, manager, directory, scripts, storage } = files;
    const { workspace, tab, tabs, navigator, operations } = editor;
    const { notifications, dialogs, view } = ui;
    const resources = new SqlEditorTabResourceService(tab, workspace.sources);
    const sources = yield* Effect.acquireRelease(
      Effect.sync(
        () =>
          new ResourceSqlDataSourceBootstrap(
            connectionResource,
            network,
            workspace.sources,
            dialogs,
            nodes,
            notifications,
            manager,
            tab,
            tabs,
            directory,
            scripts,
            info,
            resources,
            workspace.editor,
            projects,
            storage,
          ),
      ),
      owner => Effect.promise(() => owner[Symbol.asyncDispose]()),
    );

    const bootstrap = new PluginBootstrap(
      operations.nodes.manager,
      tabs,
      notifications,
      navigator,
      manager,
      projects,
      info,
      resources,
      dialogs,
      view.actions,
      view.menus,
      workspace.sources,
      workspace.preferences,
      directory,
      scripts,
      view.bindings,
      workspace.editorView,
      tab,
    );

    yield* Effect.addFinalizer(() => Effect.sync(() => bootstrap[Symbol.dispose]()));

    return {
      resources,
      sources,
      bootstrap,
      startup: { register: () => bootstrap.register(binding => registerKeyBindingHandler(ui.registration, binding)), load: () => bootstrap.load() },
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-sql-editor-navigation-tab-script',

  configure: (
    serviceCollection,
    registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const files = acquireScriptFiles(services);
    const nodes = acquireResourceNodes(services);

    if (registerAfterBootstrap && registerBootstrapSlot && services && files && nodes) {
      const { registration } = files.ui;
      const { settings } = Context.getUnsafe(services, ProductSession);
      const inputs = Context.make(ResourceEditorInputs, { files, nodes, editor: acquireEditorNavigation(services) }).pipe(
        Context.add(ProductConnections, Context.getUnsafe(services, ProductConnections)),
        Context.add(ProductProjects, Context.getUnsafe(services, ProductProjects)),
        Context.add(ProductServer, Context.getUnsafe(services, ProductServer)),
      );

      const owned = Context.get(registration.acquire(ResourceEditor.layer, inputs), ResourceEditor);
      serviceCollection
        .addTransient(ResourceSqlDataSourceBootstrap, value(owned.sources))
        .addTransient(PluginBootstrap, value(owned.bootstrap))
        .addTransient(SqlEditorTabResourceService, value(owned.resources));

      registerAfterBootstrap(() => {
        registration.acquire(
          resourceEditorSettingsRegistrationLayer,
          Context.make(ResourceEditorSettingsRegistrationInputs, {
            settingsProviderService: settings.provider,
            settingsManagerService: settings.manager,
          }),
        );
      });

      registerBootstrapSlot(() => owned.sources);
      registerBootstrapSlot(() => owned.startup);
      registerBootstrapSlot(registerLocale);

      return;
    } else {
      serviceCollection
        .addSingleton(Dependency, activateResourceEditorSettings)
        .addSingleton(Bootstrap, ResourceSqlDataSourceBootstrap)
        .addSingleton(Bootstrap, PluginBootstrap)
        .addSingleton(Bootstrap, registerLocale);
    }

    serviceCollection.addSingleton(SqlEditorTabResourceService);
  },
});
