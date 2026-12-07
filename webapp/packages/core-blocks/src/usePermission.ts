/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useSessionPermission } from '@cloudbeaver/core-root';

export { useSessionPermissionPreload, useSessionPermissionPreloadWith } from './useSessionPermissionPreload.js';

export function usePermission(key: string): boolean {
  return useSessionPermission(key);
}
