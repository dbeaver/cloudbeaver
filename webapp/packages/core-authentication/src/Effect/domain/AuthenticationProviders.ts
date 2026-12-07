/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type {
  deleteAuthProviderConfiguration,
  getAuthProviderConfigurationParameters,
  getAuthProviderConfigurations,
  saveAuthProviderConfiguration,
} from '@cloudbeaver/core-sdk/effect/authentication';
import { Context, Effect, Layer } from 'effect';

import { AuthenticationApi } from '../api/AuthenticationApi.js';

export class AuthenticationProviders extends Context.Service<AuthenticationProviders>()('cloudbeaver/AuthenticationProviders', {
  make: Effect.gen(function* makeAuthenticationProviders() {
    const api = yield* AuthenticationApi;

    return {
      readFresh: () => Effect.map(api.getAuthProviders(), result => result.providers),
      readConfigurationsFresh: (input: getAuthProviderConfigurations.Variables = {}) =>
        Effect.map(api.getAuthProviderConfigurations(input), result => result.configurations),
      readConfigurationParametersFresh: (input: getAuthProviderConfigurationParameters.Variables) =>
        Effect.map(api.getAuthProviderConfigurationParameters(input), result => result.parameters),
      saveConfiguration: (input: saveAuthProviderConfiguration.Variables) =>
        Effect.map(api.saveAuthProviderConfiguration(input), result => result.configuration),
      deleteConfiguration: (input: deleteAuthProviderConfiguration.Variables) =>
        Effect.map(api.deleteAuthProviderConfiguration(input), result => result.deleteAuthProviderConfiguration),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
