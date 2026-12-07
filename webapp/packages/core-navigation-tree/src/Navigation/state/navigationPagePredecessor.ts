/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { nodeId, type NavigationQueryKey } from './NavigationKey.js';

export function navigationPagePredecessor(
  queries: readonly NavigationQueryKey[],
  key: NavigationQueryKey,
): Extract<NavigationQueryKey, { readonly _tag: 'Children' }> | null {
  if (key._tag !== 'Children') {
    return null;
  }

  let previous: Extract<NavigationQueryKey, { readonly _tag: 'Children' }> | null = null;

  for (const query of queries) {
    if (
      query._tag === 'Children' &&
      nodeId(query.node) === nodeId(key.node) &&
      query.limit === key.limit &&
      query.selection.withDetails === key.selection.withDetails &&
      query.selection.withFilters === key.selection.withFilters &&
      Boolean(query.withObjectProperties) === Boolean(key.withObjectProperties) &&
      query.offset < key.offset &&
      (previous === null || previous.offset < query.offset)
    ) {
      previous = query;
    }
  }

  return previous;
}
