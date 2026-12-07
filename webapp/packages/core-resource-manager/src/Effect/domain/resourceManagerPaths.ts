/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createPath, getPathParts } from '@cloudbeaver/core-utils';

export function getRmResourcePath(projectId: string, path?: string): string {
  return createPath(projectId, path);
}

export function getRmResourceKey(path: string): { projectId: string; path: string; parent: string; name?: string } {
  const parts = getPathParts(path);

  return {
    projectId: parts[0]!,
    path: createPath(...parts.slice(1)),
    parent: createPath(...parts.slice(1, -1)),
    name: parts.length > 1 ? parts[parts.length - 1] : undefined,
  };
}

export function containsResourcePath(parent: string, path: string): boolean {
  return parent === '' || path === parent || path.startsWith(`${parent}/`);
}
