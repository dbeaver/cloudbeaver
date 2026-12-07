/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { IResource, ResourceKey } from '@cloudbeaver/core-resource';
import { useObjectRef } from '../useObjectRef.js';
import { reaction, toJS } from 'mobx';
import { useEffect } from 'react';

export function useResourceTracker<TKey>(
  resource: Pick<IResource<any, TKey, any, any>, 'isEqual' | 'useTracker'>,
  key: ResourceKey<TKey> | null,
): void {
  const state = useObjectRef(
    () => ({
      key: null as ResourceKey<TKey> | null,
      id: null as string | null,
      sub: null as (() => void) | null,
      use(key: ResourceKey<TKey> | null, resub = false): void {
        key = toJS(key);

        if (!resub && key !== null && this.key !== null && this.resource.isEqual(key, this.key)) {
          return;
        }

        this.free();
        const id = key === null ? null : this.resource.useTracker.use(key);
        this.id = id;
        this.key = key;

        if (id) {
          this.sub = reaction(
            () => this.resource.useTracker.hasUseId(id),
            value => {
              if (!value) {
                this.use(key, true);
              }
            },
          );
        }
      },
      free() {
        this.sub?.();

        if (this.key !== null && this.id !== null && this.resource.useTracker.hasUseId(this.id)) {
          this.resource.useTracker.free(this.key, this.id);
          this.key = null;
          this.id = null;
        }
      },
    }),
    {
      resource,
    },
    ['use'],
  );

  useEffect(() => {
    state.use(key);
    return () => {
      state.free();
    };
  }, [resource, key]);
}
