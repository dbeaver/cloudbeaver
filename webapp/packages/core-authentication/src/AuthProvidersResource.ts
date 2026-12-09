/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { computed, makeObservable, runInAction } from 'mobx';

import {
  CachedMapAllKey,
  CachedMapResource,
  type ResourceKey,
  resourceKeyList,
  type ResourceKeySimple,
  ResourceKeyUtils,
} from '@cloudbeaver/core-resource';
import { type ServerConfigResource, ServerConfiguration } from '@cloudbeaver/core-root';
import { type AuthProviderConfigurationInfoFragment, type AuthProviderInfoFragment, type GraphQLService, GraphQLTransport } from '@cloudbeaver/core-sdk';
import { isNotNullDefined } from '@dbeaver/js-helpers';

import { AUTH_PROVIDER_LOCAL_ID } from './AUTH_PROVIDER_LOCAL_ID.js';
import { AuthConfigurationCatalog, type AuthConfigurationsResource } from './AuthConfigurationsResource.js';

export type AuthProvider = NonNullable<AuthProviderInfoFragment>;
export type AuthProviderConfiguration = NonNullable<AuthProviderConfigurationInfoFragment>;

export class AuthProvidersResource extends CachedMapResource<string, AuthProvider> {
  static readonly acquire = Effect.gen(function* acquireAuthProviderCatalog() {
    const graphQL = yield* GraphQLTransport;
    const config = yield* ServerConfiguration;
    const configurations = yield* AuthConfigurationCatalog;

    return yield* Effect.acquireRelease(
      Effect.sync(() => new AuthProvidersResource(graphQL, config, configurations)),
      providers => Effect.sync(providers.releaseListeners),
    );
  });

  private readonly onConfigurationUpdated = (key: ResourceKeySimple<string>) => this.updateConfigurations(key);
  private readonly onConfigurationDeleted = (key: ResourceKeySimple<string>) => this.deleteConfigurations(key);
  private readonly releaseListeners: () => void;

  get configurable(): AuthProvider[] {
    return this.values.filter(provider => provider.configurable);
  }

  get enabledConfigurableAuthProviders(): AuthProvider[] {
    const enabledProviders = new Set(this.serverConfigResource.data?.enabledAuthProviders);

    return this.configurable.filter(provider => enabledProviders.has(provider.id));
  }

  constructor(
    private readonly graphQLService: GraphQLService,
    private readonly serverConfigResource: ServerConfigResource,
    private readonly authConfigurationsResource: AuthConfigurationsResource,
  ) {
    super();

    const stopSync = this.sync(
      serverConfigResource,
      () => {},
      () => CachedMapAllKey,
    );

    this.authConfigurationsResource.onItemUpdate.addHandler(this.onConfigurationUpdated);
    this.authConfigurationsResource.onItemDelete.addHandler(this.onConfigurationDeleted);
    this.releaseListeners = () => {
      this.authConfigurationsResource.onItemDelete.removeHandler(this.onConfigurationDeleted);
      this.authConfigurationsResource.onItemUpdate.removeHandler(this.onConfigurationUpdated);
      stopSync();
    };

    makeObservable(this, {
      configurable: computed,
    });
  }

  getConfiguration(providerId: string, configurationId: string): AuthProviderConfiguration | undefined {
    const provider = this.get(providerId);

    if (provider) {
      return provider.configurations?.find(configuration => configuration.id === configurationId);
    }

    return undefined;
  }

  getEnabledProviders(): AuthProvider[] {
    return this.get(resourceKeyList(this.serverConfigResource.enabledAuthProviders)).filter(isNotNullDefined);
  }

  isEnabled(id: string): boolean {
    return this.isAuthEnabled(id);
  }

  isAuthEnabled(id: string): boolean {
    return this.serverConfigResource.enabledAuthProviders.includes(id);
  }

  async refreshAll(): Promise<AuthProvider[]> {
    this.resetIncludes();
    await this.refresh(CachedMapAllKey);

    return this.values;
  }

  refreshAllLazy(): void {
    this.resetIncludes();
    this.markOutdated(CachedMapAllKey);
  }

  protected async loader(originalKey: ResourceKey<string>): Promise<Map<string, AuthProvider>> {
    const all = this.aliases.isAlias(originalKey, CachedMapAllKey);

    const { providers } = await this.graphQLService.sdk.getAuthProviders();

    const key = resourceKeyList(providers.map(provider => provider.id));

    if (all) {
      this.replace(key, providers);
    } else {
      this.set(key, providers);
    }

    return this.data;
  }

  private updateConfigurations(key: ResourceKeySimple<string>) {
    const configurations = this.authConfigurationsResource.get(ResourceKeyUtils.toList(key));

    const providerIds = resourceKeyList(configurations.filter(Boolean).map(configuration => configuration!.providerId));

    this.markOutdated(providerIds);
  }

  private deleteConfigurations(key: ResourceKeySimple<string>) {
    runInAction(() => {
      for (const provider of this.values) {
        if (provider.configurable && provider.configurations?.length) {
          ResourceKeyUtils.forEach(key, id => {
            const index = provider.configurations!.findIndex(configuration => configuration.id === id);

            if (index >= 0) {
              provider.configurations!.splice(index, 1);
            }
          });
        }
      }
    });
  }

  protected validateKey(key: string): boolean {
    return typeof key === 'string';
  }
}

export class AuthProviderCatalog extends Context.Service<AuthProviderCatalog, AuthProvidersResource>()('@cloudbeaver/core-authentication/AuthProviderCatalog') {
  static readonly layer = Layer.effect(AuthProviderCatalog, AuthProvidersResource.acquire);
}

export function sortProvider(a: AuthProvider, b: AuthProvider): number {
  if (a.id === AUTH_PROVIDER_LOCAL_ID) {
    return 1;
  }

  if (b.id === AUTH_PROVIDER_LOCAL_ID) {
    return -1;
  }

  return a.label.localeCompare(b.label);
}
