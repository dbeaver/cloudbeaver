/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { getPathParents } from '@cloudbeaver/core-utils';

import type { AiScopeNode } from './AiScopeResource.js';
import type { IScopeFilterResult } from './IScopeFilterResult.js';

export function getScopeFilterResult(query: string, items: AiScopeNode[], nodes: AiScopeNode[]): IScopeFilterResult {
  const matches = new Set<string>();
  const expanded = new Set<string>();
  const search = query.toLowerCase();

  for (const item of items) {
    if (!(item.name || item.id).toLowerCase().includes(search)) {
      continue;
    }

    matches.add(item.id);

    for (const parent of getPathParents(item.id)) {
      expanded.add(parent);
    }
  }

  const visible = new Set([...matches, ...expanded]);

  for (const { id } of nodes) {
    if (getPathParents(id).some(parent => matches.has(parent))) {
      visible.add(id);
    }
  }

  return { visible, expanded };
}
