/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { getPathParents } from '@cloudbeaver/core-utils';

import type { NavigationEntity } from '../state/NavigationSnapshot.js';

export function navigationParentPaths(uri: string, lookup: (path: string) => NavigationEntity | null | undefined): string[] {
  let entity = lookup(uri);

  // Preserve the existing UI path fallback for an unloaded node. This is not identity evidence for actions.
  if (!entity?.base) {
    return getPathParents(uri);
  }

  const parents: string[] = [];
  const seen = new Set([uri]);

  while (entity) {
    const parent: string | undefined = entity.parent?.value?.uri;

    if (!parent || seen.has(parent)) {
      break;
    }

    parents.push(parent);
    seen.add(parent);
    entity = lookup(parent);
  }

  return parents.reverse();
}
