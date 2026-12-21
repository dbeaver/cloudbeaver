/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { Context } from 'effect';
import {
  Bootstrap,
  ModuleRegistry,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { ProductConnections } from '@cloudbeaver/core-connections/module';
import { acquireNavigationNodes, ProductNavigation } from '@cloudbeaver/core-navigation-tree/module';
import { acquireNavigationTree } from '@cloudbeaver/plugin-navigation-tree/module';
import { acquireSqlGenerators } from '@cloudbeaver/plugin-sql-generator/module';
import { acquireEditorNavigation } from '@cloudbeaver/plugin-sql-editor-navigation-tab/module';
import { ExtendedDDLQueries } from './ExtendedDDLViewer/ExtendedDDLQueries.js';
import { DdlViewerBootstrap } from './DdlViewerBootstrap.js';
import { DDLViewerFooterService } from './DdlViewer/DDLViewerFooterService.js';
import { registerLocale } from './LocaleService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-ddl-viewer',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const tree = acquireNavigationTree(services);
    const nodes = acquireNavigationNodes(services);
    const generators = acquireSqlGenerators(services);

    if (registerBootstrapSlot && services && tree && nodes && generators) {
      const { application, expiry } = Context.getUnsafe(services, ProductSession);
      const { connectionResource } = Context.getUnsafe(services, ProductConnections);
      const { navTreeResource } = Context.getUnsafe(services, ProductNavigation);
      const { navigator } = acquireEditorNavigation(services);
      const footer = new DDLViewerFooterService(nodes.manager, tree.actions, tree.menus, navigator, connectionResource, generators.catalog);
      const bootstrap = new DdlViewerBootstrap(tree.nodeView, footer);
      serviceCollection
        .addTransient(DdlViewerBootstrap, value(bootstrap))
        .addTransient(DDLViewerFooterService, value(footer))
        .addTransient(ExtendedDDLQueries, value(new ExtendedDDLQueries(navTreeResource)));

      registerBootstrapSlot(() => {
        const panel = importLazyComponent(() =>
          import('./DdlViewer/bindDDLViewerTabPanel.js').then(m => m.bindDDLViewerTabPanel(application, expiry, generators)),
        );

        return { register: () => bootstrap.registerWithPanel(panel), load: () => bootstrap.load() };
      });

      registerBootstrapSlot(registerLocale);

      return;
    } else {
      serviceCollection.addSingleton(Bootstrap, DdlViewerBootstrap).addSingleton(Bootstrap, registerLocale);
    }

    serviceCollection.addSingleton(DDLViewerFooterService).addSingleton(ExtendedDDLQueries);
  },
});
