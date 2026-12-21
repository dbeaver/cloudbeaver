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
  proxy,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { ProductAuthentication } from '@cloudbeaver/core-authentication/module';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { productUI, ProductUI } from '@cloudbeaver/core-ui/module';
import { acquireTopNavigation } from '@cloudbeaver/plugin-top-app-bar/module';
import { Context, Effect, Layer } from 'effect';
import { UserProfileTabsService } from './UserProfileTabsService.js';
import { UserProfileOptionsPanelService } from './UserProfileOptionsPanelService.js';
import { UserProfileFormInfoPartBootstrap } from './UserProfileForm/UserInfoPart/UserProfileFormInfoPartBootstrap.js';
import { UserProfileFormAuthenticationPartBootstrap } from './UserProfileForm/UserAuthenticationPart/UserProfileFormAuthenticationPartBootstrap.js';
import { UserProfileFormAuthenticationService } from './UserProfileForm/UserAuthenticationPart/UserProfileFormAuthenticationService.js';
import { PluginBootstrap } from './PluginBootstrap.js';
import { registerLocale } from './LocaleService.js';

class Profile extends Context.Service<Profile>()('cloudbeaver/UserProfile', {
  make: Effect.gen(function* acquireProfile() {
    const ui = yield* ProductUI;
    const { userResource } = yield* ProductAuthentication;
    const { application } = yield* ProductSession;
    const panel = yield* Effect.acquireRelease(
      Effect.sync(() => new UserProfileOptionsPanelService(ui.optionsPanel, userResource)),
      service => Effect.sync(() => service.dispose()),
    );

    const tabs = yield* Effect.acquireRelease(
      Effect.sync(() => new UserProfileTabsService(panel)),
      service => Effect.sync(() => service.dispose()),
    );

    const password = new UserProfileFormAuthenticationService();
    const authentication = new UserProfileFormAuthenticationPartBootstrap(tabs, userResource, panel, password, ui.dialogs);
    const info = new UserProfileFormInfoPartBootstrap(tabs, userResource);
    yield* Effect.addFinalizer(() => Effect.sync(() => authentication[Symbol.dispose]()));
    yield* Effect.acquireRelease(
      Effect.sync(() =>
        application.registry.subscribe(application.session, () => {
          tabs.reset();
          password.reset();
          panel.resetSession();
        }),
      ),
      release => Effect.sync(release),
    );

    return { ui, panel, tabs, password, authentication, info };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function acquireUserProfile(services?: ApplicationServices): Profile['Service'] | undefined {
  const ui = productUI(services);

  if (!services || !ui) {
    return undefined;
  }

  const inputs = Context.make(ProductUI, ui).pipe(
    Context.add(ProductAuthentication, Context.getUnsafe(services, ProductAuthentication)),
    Context.add(ProductSession, Context.getUnsafe(services, ProductSession)),
  );

  return Context.get(ui.registration.acquire(Profile.layer, inputs), Profile);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-user-profile',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const profile = acquireUserProfile(services);
    const top = acquireTopNavigation(services);

    if (registerBootstrapSlot && profile && top) {
      serviceCollection
        .addTransient(UserProfileTabsService, value(profile.tabs))
        .addTransient(UserProfileOptionsPanelService, value(profile.panel))
        .addTransient(UserProfileFormAuthenticationService, value(profile.password))
        .addTransient(UserProfileFormInfoPartBootstrap, value(profile.info))
        .addTransient(UserProfileFormAuthenticationPartBootstrap, value(profile.authentication));

      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => new PluginBootstrap(top));
      registerBootstrapSlot(() => profile.authentication);
      registerBootstrapSlot(() => profile.info);

      return;
    } else {
      serviceCollection
        .addSingleton(Bootstrap, registerLocale)
        .addSingleton(Bootstrap, PluginBootstrap)
        .addSingleton(Bootstrap, proxy(UserProfileFormAuthenticationPartBootstrap))
        .addSingleton(Bootstrap, proxy(UserProfileFormInfoPartBootstrap));
    }

    serviceCollection
      .addSingleton(UserProfileTabsService)
      .addSingleton(UserProfileOptionsPanelService)
      .addSingleton(UserProfileFormInfoPartBootstrap)
      .addSingleton(UserProfileFormAuthenticationPartBootstrap)
      .addSingleton(UserProfileFormAuthenticationService, () => new UserProfileFormAuthenticationService());
  },
});
