/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { CachedResourceContext, CachedResourceKey, IResource, ResourceKey } from '@cloudbeaver/core-resource';
import { isArraysEqual } from '@cloudbeaver/core-utils';
import { useState } from 'react';

export interface ResourceKeyWithIncludes<TKey, TIncludes> {
  readonly key: TKey | null;
  readonly includes: TIncludes;
}

interface IResourceStableKey<
  TResource extends IResource<any, any, any, any>,
  TKeyArg extends ResourceKey<CachedResourceKey<TResource>>,
  TIncludes extends CachedResourceContext<TResource>,
> {
  key: TKeyArg | null;
  includes: TIncludes;
  isChanged: boolean;
}

export function useResourceStableKey<
  TResource extends IResource<any, any, any, any>,
  TKeyArg extends ResourceKey<CachedResourceKey<TResource>>,
  TIncludes extends CachedResourceContext<TResource>,
>(resource: TResource, keyObj: TKeyArg | null | ResourceKeyWithIncludes<TKeyArg, TIncludes>): IResourceStableKey<TResource, TKeyArg, TIncludes> {
  const withIncludes = isKeyWithIncludes<TKeyArg, TIncludes>(keyObj);
  const key = withIncludes ? keyObj.key : keyObj;
  const includes = withIncludes ? keyObj.includes : ([] as unknown as TIncludes);
  const [stable, setStable] = useState(() => ({ key, includes }));
  const keyChanged = key !== stable.key && (key === null || stable.key === null || !resource.isEqual(key, stable.key));
  const includesChanged = !isArraysEqual(includes, stable.includes);

  if (keyChanged || includesChanged) {
    const next = { key: keyChanged ? key : stable.key, includes: includesChanged ? includes : stable.includes };
    setStable(next);

    return { ...next, isChanged: true };
  }

  return { ...stable, isChanged: false };
}

function isKeyWithIncludes<TKey, TIncludes>(obj: any): obj is ResourceKeyWithIncludes<TKey, TIncludes> {
  return obj && typeof obj === 'object' && 'includes' in obj && 'key' in obj;
}
