/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { computed, observable } from 'mobx';

import { useObservableRef } from '@cloudbeaver/core-blocks';
import { getPathParents } from '@cloudbeaver/core-utils';

import type { AiScopeNode } from './AiScopeResource.js';
import { isScopeLeaf } from './isScopeLeaf.js';
import { isScopeObject } from './isScopeObject.js';
import { getScopeFilterResult } from './getScopeFilterResult.js';
import type { IScopeFilterResult } from './IScopeFilterResult.js';

interface ScopeFilter {
  query: string;
  containers: boolean;
  objects: boolean;
  readonly result: IScopeFilterResult | null;
}

export function useScopeFilter(rootId: string, getChildren: (id: string) => AiScopeNode[]): ScopeFilter {
  return useObservableRef(
    () => ({
      query: '',
      containers: true,
      objects: true,
      get result(): ScopeFilter['result'] {
        if (!this.query.trim()) {
          return null;
        }

        const items: { uri: string; name: string }[] = [];
        const loadedIds: string[] = [];
        const pending = [this.rootId];

        while (pending.length) {
          for (const node of this.getChildren(pending.pop()!)) {
            loadedIds.push(node.id);
            const leaf = isScopeLeaf(node);

            if (!leaf) {
              pending.push(node.id);
            }

            if (isScopeObject(node) && (leaf ? this.objects : this.containers)) {
              items.push({ uri: node.id, name: node.name || node.id });
            }
          }
        }

        return getScopeFilterResult(this.query.trim(), items, loadedIds, getPathParents);
      },
    }),
    {
      query: observable.ref,
      containers: observable.ref,
      objects: observable.ref,
      result: computed,
      rootId: observable.ref,
      getChildren: observable.ref,
    },
    { rootId, getChildren },
  );
}
