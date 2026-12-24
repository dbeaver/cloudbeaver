/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { getPathParents } from '@cloudbeaver/core-utils';

export function getScopeSelectionRoots(selectedIds: Iterable<string>): string[] {
  const selected = new Set(selectedIds);
  return [...selected].filter(id => !getPathParents(id).some(parent => selected.has(parent)));
}
