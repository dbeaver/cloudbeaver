/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { computed, observable } from 'mobx';

import { useObjectRef, useObservableRef } from '@cloudbeaver/core-blocks';
import { AiScopeObjectType } from '@cloudbeaver/core-sdk';

import type { AiScopeNode } from './AiScopeResource.js';
import { isScopeLeaf } from './isScopeLeaf.js';
import { getScopeFilterResult } from './getScopeFilterResult.js';
import type { IScopeFilterResult } from './IScopeFilterResult.js';

interface ScopeFilter {
  query: string;
  containers: boolean;
  objects: boolean;
  readonly result: IScopeFilterResult | null;
}

export function useScopeFilter(getNodes: () => AiScopeNode[]): ScopeFilter {
  const options = useObjectRef({ getNodes });

  return useObservableRef<ScopeFilter>(
    () => ({
      query: '',
      containers: true,
      objects: true,
      get result(): ScopeFilter['result'] {
        const query = this.query.trim();

        if (!query) {
          return null;
        }

        const nodes = options.getNodes();
        const items = nodes.filter(node => node.type !== AiScopeObjectType.Folder && (isScopeLeaf(node) ? this.objects : this.containers));

        return getScopeFilterResult(query, items, nodes);
      },
    }),
    { query: observable.ref, containers: observable.ref, objects: observable.ref, result: computed },
    false,
  );
}
