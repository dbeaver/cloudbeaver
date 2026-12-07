/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { getRmResourceKey, resourceManagerNavigationUri } from '@cloudbeaver/core-resource-manager';

export function getResourceNodeId(key: string): string {
  const { projectId, path } = getRmResourceKey(key);

  return resourceManagerNavigationUri(projectId, path);
}
