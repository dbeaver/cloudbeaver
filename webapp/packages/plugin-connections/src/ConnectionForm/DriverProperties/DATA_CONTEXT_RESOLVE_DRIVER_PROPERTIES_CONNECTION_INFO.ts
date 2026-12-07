/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ConnectionInfoResource } from '@cloudbeaver/core-connections';
import { createDataContext } from '@cloudbeaver/core-data-context';

export const DATA_CONTEXT_RESOLVE_DRIVER_PROPERTIES_CONNECTION_INFO = createDataContext<() => ConnectionInfoResource>(
  'Resolve Driver Properties Connection Info',
);
