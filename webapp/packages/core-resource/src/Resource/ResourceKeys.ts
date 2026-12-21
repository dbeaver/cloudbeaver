/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ResourceKey } from './ResourceKey.js';
import { resourceKeyAlias } from './ResourceKeyAlias.js';
import { resourceKeyListAlias, resourceKeyListAliasFactory } from './ResourceKeyListAlias.js';

export interface IDataError<TKey> {
  param: ResourceKey<TKey>;
  exception: Error;
}

export const CachedResourceParamKey = resourceKeyAlias('@cached-resource/param-default');
export const CachedResourceListEmptyKey = resourceKeyListAlias('@cached-resource/empty');

export const CachedMapAllKey = resourceKeyListAlias('@cached-map-resource/all');
export const CachedTreeRootValueKey = resourceKeyAlias('@cached-tree-resource/root-value');
export const CachedTreeRootChildrenKey = resourceKeyListAlias('@cached-tree-resource/root-children');
export const CachedTreeChildrenKey = resourceKeyListAliasFactory('@cached-tree-resource/children', (path: string) => ({ path }));
export const CachedTreeParentsKey = resourceKeyListAliasFactory('@cached-tree-resource/parents', (path: string) => ({ path }));
