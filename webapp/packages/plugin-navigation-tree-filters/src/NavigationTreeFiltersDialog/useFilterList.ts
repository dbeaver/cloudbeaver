/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, computed, observable } from 'mobx';

import { useObservableRef } from '@cloudbeaver/core-blocks';

import { type NavFilterMasks, updateNavFilterMask } from '../NavNodeFilters.js';

export interface IFilterList {
  readonly name: keyof NavFilterMasks;
  readonly list: string[];
  pending: string;
  changes: string[] | null;
  add(): void;
}

export function useFilterList(name: keyof NavFilterMasks, saved?: string[]): IFilterList {
  return useObservableRef(
    () => ({
      pending: '',
      changes: null as string[] | null,

      get list(): string[] {
        return this.changes ?? this.saved ?? [];
      },

      add() {
        const masks = updateNavFilterMask(this.list, this.pending);

        if (masks) {
          this.changes = masks;
          this.pending = '';
        }
      },
    }),
    {
      pending: observable.ref,
      changes: observable.ref,
      saved: observable.ref,
      list: computed,
      add: action.bound,
    },
    { name, saved },
  );
}
