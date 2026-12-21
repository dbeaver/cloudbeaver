/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import {
  Bootstrap,
  ModuleRegistry,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { registerKeyBindingHandler } from '@cloudbeaver/core-view';
import { productView } from '@cloudbeaver/core-view/module';
import { acquireConnectionSchemas } from '@cloudbeaver/plugin-datasource-context-switch/module';
import { acquireNavigationTree } from '@cloudbeaver/plugin-navigation-tree/module';
import { ObjectViewerNavTreeLinkMenuService } from './ObjectViewerNavTreeLinkMenuService.js';
import { registerLocale } from './LocaleService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-object-viewer-nav-tree-link',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const view = productView(services);
    const tree = acquireNavigationTree(services);
    const schemas = acquireConnectionSchemas(services);

    if (registerBootstrapSlot && view && tree && schemas) {
      const service = new ObjectViewerNavTreeLinkMenuService(view.actions, view.bindings, tree.tree, schemas, view.menus);
      serviceCollection.addTransient(ObjectViewerNavTreeLinkMenuService, value(service));
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => ({
        register: () => service.register(binding => registerKeyBindingHandler(tree.registration, binding)),
        load: () => service.load(),
      }));
    } else {
      serviceCollection.addSingleton(Bootstrap, registerLocale).addSingleton(Bootstrap, ObjectViewerNavTreeLinkMenuService);
    }
  },
});
