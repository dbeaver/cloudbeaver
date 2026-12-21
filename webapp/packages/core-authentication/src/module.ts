/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, type Scope } from 'effect';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { createProductStorage, bindProductStorage } from '@cloudbeaver/core-storage/module';

import {
  type IServiceCollection,
  value,
  Bootstrap,
  ModuleRegistry,
  proxy,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { ServerConfigResource } from '@cloudbeaver/core-root';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { SyncExecutor } from '@cloudbeaver/core-executor';
import { ActiveUserQuery } from './Effect/state/ActiveUserQuery.js';
import { activeUserMetadataRevision } from './Effect/state/activeUserState.js';
import { UserInfoResource } from './UserInfoResource.js';
import { ActiveUserCompatibilityBootstrap } from './Effect/compatibility/ActiveUserCompatibilityBootstrap.js';
import { UserMetaParametersResource } from './UserMetaParametersResource.js';
import { UserDataService } from './UserDataService.js';
import { UserConfigurationService } from './UserConfiguration/UserConfigurationService.js';
import { LocalUserDataStorage } from './LocalUserDataStorage.js';
import { UserConfigurationStorage } from './UserConfiguration/UserConfigurationStorage.js';
import { UserConfigurationBootstrap } from './UserConfigurationBootstrap.js';
import { registerLocale } from './LocaleService.js';
import { AuthRolesResource } from './AuthRolesResource.js';
import { AuthSettingsService } from './AuthSettingsService.js';
import { PublicAuthProviderAccess } from './Effect/compatibility/PublicAuthProviderAccess.js';
import { AuthProviderService } from './AuthProviderService.js';
import { AuthInfoService } from './AuthInfoService.js';
import { AppAuthService } from './AppAuthService.js';

function composeActiveUser(
  provider: AuthProviderService,
  effects: EffectCompatibilityBootstrap,
  localization: LocalizationService,
  product?: { readonly application: ProductSession['Service']['application']; readonly scope: Scope.Scope },
) {
  const events = {
    onUserChange: new SyncExecutor<string>(),
    onException: new SyncExecutor<Error>(),
    onDataUpdate: new SyncExecutor(),
    onDataOutdated: new SyncExecutor(),
  };

  const query = new ActiveUserQuery(
    () => product?.application ?? effects.application,
    () => localization.currentLanguage,
    {
      changed: id => events.onUserChange.execute(id),
      updated: () => events.onDataUpdate.execute(),
      failed: error => events.onException.execute(error),
      invalidated: session => {
        session.registry.update(activeUserMetadataRevision, value => value + 1);
        events.onDataOutdated.execute();
      },
    },
    product?.scope,
  );

  return { query, userResource: new UserInfoResource(provider, effects, query, events) };
}

export class ProductAuthentication extends Context.Service<ProductAuthentication>()('cloudbeaver/ProductAuthentication', {
  make: Effect.gen(function* acquireProductAuthentication() {
    const { effects, config, localization, application } = yield* ProductSession;
    const storage = yield* Effect.acquireRelease(Effect.sync(createProductStorage), owner => Effect.promise(() => owner.browser.save.close()));
    const providers = yield* Effect.acquireRelease(
      Effect.sync(() => new PublicAuthProviderAccess(effects, config)),
      service => Effect.sync(() => service[Symbol.dispose]()),
    );

    const provider = new AuthProviderService(providers, effects);
    const { query, userResource } = composeActiveUser(provider, effects, localization, { application, scope: yield* Effect.scope });
    const localStorage = new LocalUserDataStorage(storage.storage);
    const auth = yield* Effect.acquireRelease(
      Effect.sync(() => new AppAuthService(config, userResource)),
      service => Effect.sync(() => service[Symbol.dispose]()),
    );

    auth.register();

    const userData = new UserDataService(userResource, localStorage);
    const configurationStorage = new UserConfigurationStorage(userResource, userData, localStorage);
    const configuration = new UserConfigurationService(effects, userData, configurationStorage);
    let stopActiveUser: (() => void) | undefined;
    const activeUser = {
      register() {},
      load() {
        const stopQuery = query.observe();
        stopActiveUser = stopQuery;
        const stopProjection = userResource.observeProjection();
        stopActiveUser = () => {
          stopProjection();
          stopQuery();
        };
      },
    };

    const userConfiguration = {
      register: () => configuration.register(),
      async load() {
        await Effect.runPromise(query.read(application.current ?? undefined));
      },
    };

    yield* Effect.addFinalizer(() => Effect.sync(() => stopActiveUser?.()));
    yield* Effect.addFinalizer(() => Effect.sync(() => configuration.dispose()));

    return {
      storage,
      roles: new AuthRolesResource(effects),
      providers,
      provider,
      userResource,
      auth,
      localStorage,
      userData,
      configurationStorage,
      configuration,
      activeUser,
      userConfiguration,
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function bindProductAuthentication(services: IServiceCollection, source: ProductAuthentication['Service']): void {
  bindProductStorage(services, source.storage);
  services
    .addTransient(AuthRolesResource, value(source.roles))
    .addTransient(UserConfigurationService, value(source.configuration))
    .addTransient(UserConfigurationStorage, value(source.configurationStorage))
    .addTransient(UserInfoResource, value(source.userResource))
    .addTransient(AppAuthService, value(source.auth))
    .addTransient(UserDataService, value(source.userData))
    .addTransient(LocalUserDataStorage, value(source.localStorage))
    .addTransient(PublicAuthProviderAccess, value(source.providers))
    .addTransient(AuthProviderService, value(source.provider));
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-authentication',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: Context.Context<never>,
  ) => {
    const authentication = services && Context.getOrUndefined(services, ProductAuthentication);

    if (registerBootstrapSlot && authentication) {
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => authentication.activeUser);
      registerBootstrapSlot(() => authentication.userConfiguration);
      registerBootstrapSlot(() => authentication.providers);
    } else {
      serviceCollection
        .addSingleton(Bootstrap, registerLocale)
        .addSingleton(Bootstrap, ActiveUserCompatibilityBootstrap)
        .addSingleton(Bootstrap, UserConfigurationBootstrap)
        .addTransient(Bootstrap, proxy(PublicAuthProviderAccess));
    }

    if (!serviceCollection.getDescriptors(AuthRolesResource).length) {
      serviceCollection.addSingleton(AuthRolesResource);
    }

    serviceCollection.addSingleton(UserMetaParametersResource).addSingleton(AuthSettingsService).addSingleton(AuthInfoService);

    if (!serviceCollection.getDescriptors(UserInfoResource).length) {
      serviceCollection
        .addSingleton(AppAuthService, provider => {
          const service = new AppAuthService(provider.getService(ServerConfigResource), provider.getService(UserInfoResource));
          service.register();

          return service;
        })
        .addSingleton(UserConfigurationService)
        .addSingleton(UserConfigurationStorage)
        .addSingleton(
          UserInfoResource,
          provider =>
            composeActiveUser(
              provider.getService(AuthProviderService),
              provider.getService(EffectCompatibilityBootstrap),
              provider.getService(LocalizationService),
            ).userResource,
        )
        .addSingleton(UserDataService)
        .addSingleton(LocalUserDataStorage)
        .addSingleton(PublicAuthProviderAccess)
        .addSingleton(AuthProviderService);
    }
  },
});
