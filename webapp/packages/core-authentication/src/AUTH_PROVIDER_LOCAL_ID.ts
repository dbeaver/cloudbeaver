/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

export const AUTH_PROVIDER_LOCAL_ID = 'local';
export const AUTH_PROVIDER_LOCAL_V2_ID = 'local-v2';

export function isLocalAuthProvider(providerId: string): boolean {
  return providerId === AUTH_PROVIDER_LOCAL_ID || providerId === AUTH_PROVIDER_LOCAL_V2_ID;
}
