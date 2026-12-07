/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { AuthProviderConfigurationInfoFragment, AuthProviderInfoFragment } from '@cloudbeaver/core-sdk';

import { AUTH_PROVIDER_LOCAL_ID } from './AUTH_PROVIDER_LOCAL_ID.js';

export type AuthProvider = NonNullable<AuthProviderInfoFragment>;
export type AuthProviderConfiguration = NonNullable<AuthProviderConfigurationInfoFragment>;

export function comparePublicAuthConfigurations(a: AuthProviderConfiguration, b: AuthProviderConfiguration): number {
  return a.displayName.localeCompare(b.displayName);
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
