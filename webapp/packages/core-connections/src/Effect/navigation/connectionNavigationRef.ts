/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { NavigationNodeRef, NavigationPartitionKey } from '@cloudbeaver/core-navigation-tree';

import type { ConnectionRef, DatasourceNodeRef } from '../identity/ConnectionRef.js';

export function connectionNavigationPartition(connection: ConnectionRef): NavigationPartitionKey {
  return Object.freeze({
    ...connection.project,
    connectionId: connection.connectionId,
    connectionIncarnation: connection.connectionIncarnation,
  });
}

export function connectionNavigationRef(node: DatasourceNodeRef): NavigationNodeRef {
  return Object.freeze({ partition: connectionNavigationPartition(node.connection), uri: node.uri });
}
