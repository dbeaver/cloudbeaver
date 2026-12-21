/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { md5 } from '@cloudbeaver/core-utils';
import type { AuthProvider } from './AuthProvider.js';
import type { IAuthCredentials } from './IAuthCredentials.js';

export function prepareProviderCredentials(provider: AuthProvider | undefined, input: IAuthCredentials): IAuthCredentials {
  if (!provider) {
    return input;
  }

  const credentials = { ...input.credentials };
  const profile = provider.credentialProfiles[Number(input.profile)];

  for (const parameter of profile?.credentialParameters ?? []) {
    const value = credentials[parameter.id];

    if (parameter.encryption === 'hash' && typeof value === 'string') {
      credentials[parameter.id] = md5(value).toUpperCase();
    }
  }

  return { profile: input.profile, credentials };
}
