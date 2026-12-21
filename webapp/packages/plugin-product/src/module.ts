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
import { ProductAuthentication } from '@cloudbeaver/core-authentication/module';
import { ProductSession, ProductServer } from '@cloudbeaver/core-root/module';
import { ProductView } from '@cloudbeaver/core-view/module';
import { ApplicationDialogs } from '@cloudbeaver/core-dialogs/module';
import { ProductBootstrap } from './ProductBootstrap.js';
import { registerLocale } from './LocaleService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-product',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const session = services && Context.getOrUndefined(services, ProductSession);

    if (registerBootstrapSlot && services && session) {
      const { userResource } = Context.getUnsafe(services, ProductAuthentication);
      const { metadata } = Context.getUnsafe(services, ProductServer);
      const { menus } = Context.getUnsafe(services, ProductView);
      const dialogs = Context.getUnsafe(services, ApplicationDialogs);
      const bootstrap = new ProductBootstrap(metadata, userResource, dialogs, menus);
      serviceCollection.addTransient(ProductBootstrap, value(bootstrap));
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => {
        const dialog = importLazyComponent(() => import('./bindProductInfoDialog.js').then(m => m.bindProductInfoDialog(session.application)));

        return { register: () => bootstrap.registerWithDialog(dialog), load: () => bootstrap.load() };
      });
    } else {
      serviceCollection.addSingleton(Bootstrap, registerLocale).addSingleton(Bootstrap, ProductBootstrap);
    }
  },
});
