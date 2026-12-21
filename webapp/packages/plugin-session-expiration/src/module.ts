/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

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
import { ProductAuthentication } from '@cloudbeaver/core-authentication/module';
import { ApplicationDialogs } from '@cloudbeaver/core-dialogs/module';
import { ProductEvents } from '@cloudbeaver/core-events/module';
import { ProductRouting } from '@cloudbeaver/core-routing/module';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { SessionExpireWarningDialogBootstrap } from './SessionExpireWarningDialog/SessionExpireWarningDialogBootstrap.js';
import { PluginBootstrap } from './PluginBootstrap.js';
import { SessionExpiredDialogBootstrap } from './SessionExpireDialog/SessionExpiredDialogBootstrap.js';
import { registerLocale } from './LocaleService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-session-expiration',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const registration = services && Context.getOrUndefined(services, ApplicationRegistration.context);

    if (registerBootstrapSlot && services && registration) {
      const { application, expiry, config, session } = Context.getUnsafe(services, ProductSession);
      const { userResource } = Context.getUnsafe(services, ProductAuthentication);
      const dialogs = Context.getUnsafe(services, ApplicationDialogs);
      const { notifications } = Context.getUnsafe(services, ProductEvents);
      const { router } = Context.getUnsafe(services, ProductRouting);
      const warning = new SessionExpireWarningDialogBootstrap(dialogs, expiry, config, session, userResource);
      const expired = new SessionExpiredDialogBootstrap(router, notifications, dialogs, expiry);
      const plugin = new PluginBootstrap();
      serviceCollection.addTransient(SessionExpireWarningDialogBootstrap, value(warning)).addTransient(PluginBootstrap, value(plugin));

      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => ({ register: () => warning.registerWithApplicationRegistration(registration), load: () => warning.load() }));
      registerBootstrapSlot(() => plugin);
      registerBootstrapSlot(() => ({
        register: () => expired.registerWithApplicationRegistration(registration, application, () => !application.isDisposed),
        load: () => expired.load(),
      }));
    } else {
      serviceCollection
        .addSingleton(Bootstrap, registerLocale)
        .addSingleton(Bootstrap, SessionExpireWarningDialogBootstrap)
        .addSingleton(Bootstrap, PluginBootstrap)
        .addSingleton(Bootstrap, SessionExpiredDialogBootstrap);
    }
  },
});
