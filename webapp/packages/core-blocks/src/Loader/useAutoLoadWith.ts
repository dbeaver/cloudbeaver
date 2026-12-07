/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useEffect, useState } from 'react';

import { type ILoadableState, isContainsException } from '@cloudbeaver/core-utils';

import { getComputed } from '../getComputed.js';
import { useObjectRef } from '../useObjectRef.js';

export function useAutoLoadWith(
  sessionExpiry: { readonly expired: boolean },
  component: { name: string },
  state: ILoadableState | ReadonlyArray<ILoadableState>,
  enabled = true,
  lazy = false,
  throwExceptions = false,
): void {
  const unmountedRef = useObjectRef({ unmounted: false });
  const [loadFunctionName] = useState(`${component.name}.useAutoLoad(...)` as const);

  const loaders = (Array.isArray(state) ? state : [state]) as ReadonlyArray<ILoadableState>;

  for (const loader of loaders) {
    getComputed(
      // activate mobx subscriptions
      () => (!loader.isLoaded() || loader.isOutdated?.() === true) && !loader.isError() && loader.isLoadable?.() !== false,
    );
  }

  const obj = {
    [loadFunctionName]: async () => {
      if (!enabled || unmountedRef.unmounted || sessionExpiry.expired) {
        return;
      }

      for (const loader of loaders) {
        if (loader.isError() || (loader.lazy === true && !lazy) || loader.isLoadable?.() === false) {
          continue;
        }

        if (!loader.isLoaded() || loader.isOutdated?.() === true) {
          try {
            await loader.load();
          } catch {}
        }
      }
    },
  };

  const promises = loaders.map(loader => loader.promise).filter(Boolean) as Promise<any>[];

  if (promises.length > 0) {
    throw Promise.all(promises);
  }

  if (throwExceptions) {
    const exceptions = loaders
      .map(loader => loader.exception)
      .filter(isContainsException)
      .flat();

    if (exceptions.length > 0) {
      throw exceptions[0];
    }
  }

  useEffect(() => {
    obj[loadFunctionName]!();
  });

  useEffect(
    () => () => {
      unmountedRef.unmounted = true;
    },
    [unmountedRef],
  );
}
