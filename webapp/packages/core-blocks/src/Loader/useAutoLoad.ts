/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useService } from '@cloudbeaver/core-di';
import { SessionExpireService } from '@cloudbeaver/core-root';
import type { ILoadableState } from '@cloudbeaver/core-utils';

import { useAutoLoadWith } from './useAutoLoadWith.js';

export { useAutoLoadWith } from './useAutoLoadWith.js';

export function useAutoLoad(
  component: { name: string },
  state: ILoadableState | ReadonlyArray<ILoadableState>,
  enabled = true,
  lazy = false,
  throwExceptions = false,
): void {
  useAutoLoadWith(useService(SessionExpireService), component, state, enabled, lazy, throwExceptions);
}
