/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { useActiveUser } from '@cloudbeaver/core-blocks';

import { useActiveProjectConnections } from '../Effect/react/useProjectConnections.js';
import { usePreloadConnectionTypes } from './useConnectionTypes.js';

/**
 * Preloads connection types once at a higher level — avoids per-node or per-connection useResource
 * subscriptions, which cause performance issues with 500+ entities. Used alongside useConnectionTypeColor.
 */
export function useConnectionTypeLoader(): void {
  const { user } = useActiveUser();

  useActiveProjectConnections(user !== null);

  usePreloadConnectionTypes();
}
