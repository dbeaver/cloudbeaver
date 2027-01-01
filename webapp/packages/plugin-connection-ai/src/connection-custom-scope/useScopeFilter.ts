/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { computed, observable } from 'mobx';

import { useObjectRef, useObservableRef } from '@cloudbeaver/core-blocks';
import type { NavNode } from '@cloudbeaver/core-navigation-tree';
import { getPathParents } from '@cloudbeaver/core-utils';

import { isScopeLeaf } from './isScopeLeaf.js';
import { getScopeFilterResult } from './getScopeFilterResult.js';
import type { IScopeFilterResult } from './IScopeFilterResult.js';

interface ScopeFilter {
  query: string;
  containers: boolean;
  objects: boolean;
  readonly result: IScopeFilterResult | null;
}

export function useScopeFilter(rootId: string, getChildren: (id: string) => Iterable<NavNode>): ScopeFilter {
  const options = useObjectRef({ rootId, getChildren });

  return useObservableRef<ScopeFilter>(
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
        const pending = [options.rootId];

        while (pending.length) {
          for (const node of options.getChildren(pending.pop()!)) {
            loadedIds.push(node.uri);
            const leaf = isScopeLeaf(node);

            if (!leaf) {
              pending.push(node.uri);
            }

            if (leaf ? this.objects : this.containers) {
              items.push({ uri: node.uri, name: node.name || node.uri });
            }
          }
        }

        return getScopeFilterResult(this.query.trim(), items, loadedIds, getPathParents);
      },
    }),
    { query: observable.ref, containers: observable.ref, objects: observable.ref, result: computed },
    false,
  );
}
