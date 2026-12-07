/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAtomValue } from '@effect/atom-react';

import { navigationWritePending } from '@cloudbeaver/core-navigation-tree';

export function useNavigationWritePending(): boolean {
  return useAtomValue(navigationWritePending);
}
