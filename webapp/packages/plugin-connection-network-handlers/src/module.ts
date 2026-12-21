/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { connectionPresentation } from '@cloudbeaver/plugin-connections/module';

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
import { registerLocale } from './LocaleService.js';
import { ConnectionSSHTabService } from './SSH/ConnectionSSHTabService.js';
import { ConnectionSSLTabService } from './SSL/ConnectionSSLTabService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-connection-network-handlers',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const source = connectionPresentation(services);

    if (registerBootstrapSlot && source) {
      const { forms, admin, session, network, connections } = source;
      const ssh = new ConnectionSSHTabService(connections.catalog, forms.form, admin.groups);
      const ssl = new ConnectionSSLTabService(connections.catalog, network, forms.form);
      serviceCollection.addTransient(ConnectionSSHTabService, value(ssh)).addTransient(ConnectionSSLTabService, value(ssl));
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => {
        const panel = importLazyComponent(() =>
          import('./SSH/bindSSHPanel.js').then(m => m.bindSSHPanel(session.application, session.expiry, session.localization)),
        );

        return { register: () => ssh.registerWithPanel(panel), load: () => ssh.load() };
      });

      registerBootstrapSlot(() => {
        const panel = importLazyComponent(() => import('./SSL/bindSSLPanel.js').then(m => m.bindSSLPanel(session.application)));

        return { register: () => ssl.registerWithPanel(panel), load: () => ssl.load() };
      });

      return;
    } else {
      serviceCollection
        .addSingleton(Bootstrap, registerLocale)
        .addSingleton(Bootstrap, proxy(ConnectionSSHTabService))
        .addSingleton(Bootstrap, proxy(ConnectionSSLTabService));
    }

    serviceCollection.addSingleton(ConnectionSSHTabService).addSingleton(ConnectionSSLTabService);
  },
});
