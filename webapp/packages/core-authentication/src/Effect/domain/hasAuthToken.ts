/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { UserInfo } from '@cloudbeaver/core-sdk';

import { AUTH_PROVIDER_LOCAL_ID } from '../../AUTH_PROVIDER_LOCAL_ID.js';

export function hasAuthToken(user: Pick<UserInfo, 'authTokens'> | null, providerId: string, configurationId?: string): boolean {
  if (providerId === AUTH_PROVIDER_LOCAL_ID) {
    return true;
  }

  // TODO: will be changed due wrong origin in authTokens
  return (
    user?.authTokens.some(
      token => token.authProvider === providerId && (configurationId === undefined || token.authConfiguration === configurationId),
    ) ?? false
  );
}
