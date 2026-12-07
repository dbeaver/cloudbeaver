/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { getRmResourcePath, RESOURCES_NODE_PATH } from '@cloudbeaver/core-resource-manager';

export function getResourceKeyFromNodeId(nodeId: string): string | undefined {
  if (!nodeId.startsWith(`${RESOURCES_NODE_PATH}/`)) {
    return;
  }

  const [projectId, ...path] = nodeId.slice(RESOURCES_NODE_PATH.length + 1).split('/');

  if (!projectId) {
    return;
  }

  return getRmResourcePath(projectId.replaceAll('%25', '%'), path.map(segment => segment.replaceAll('%25', '%')).join('/'));
}
