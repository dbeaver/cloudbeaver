/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import {
  asyncTaskCancel,
  authChangeLocalPassword,
  authLogin,
  authLogout,
  authSetUserConfiguration,
  deleteAuthProviderConfiguration,
  federatedLogin,
  getActiveUser,
  getActiveUserMetaParameters,
  getAsyncTaskInfo,
  getAuthProviderConfigurationParameters,
  getAuthProviderConfigurations,
  getAuthProviders,
  getAuthStatus,
  getUserConfiguration,
  saveAuthProviderConfiguration,
  setUserConfigurationParameter,
  updateUserPreferences,
} from '@cloudbeaver/core-sdk/effect/authentication';
import { Context, Layer } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';

export class AuthenticationApi extends Context.Service<AuthenticationApi>()('cloudbeaver/AuthenticationApi', {
  make: GraphQLClient.make(
    GraphQLGroup.make(
      asyncTaskCancel,
      authChangeLocalPassword,
      authLogin,
      authLogout,
      authSetUserConfiguration,
      deleteAuthProviderConfiguration,
      federatedLogin,
      getActiveUser,
      getActiveUserMetaParameters,
      getAsyncTaskInfo,
      getAuthProviderConfigurationParameters,
      getAuthProviderConfigurations,
      getAuthProviders,
      getAuthStatus,
      getUserConfiguration,
      saveAuthProviderConfiguration,
      setUserConfigurationParameter,
      updateUserPreferences,
    ),
  ),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
