/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useConnectionDialect } from '@cloudbeaver/core-connections';
import { navigationEntityByUri } from '@cloudbeaver/core-navigation-tree';
import { useAtomValue } from '@effect/atom-react';

export function useDdlConnectionDialect(nodeId: string): ReturnType<typeof useConnectionDialect> {
  const partition = useAtomValue(navigationEntityByUri(nodeId))?.ref.partition;
  const key = partition?.projectId && partition.connectionId ? { projectId: partition.projectId, connectionId: partition.connectionId } : null;

  return useConnectionDialect(key);
}
