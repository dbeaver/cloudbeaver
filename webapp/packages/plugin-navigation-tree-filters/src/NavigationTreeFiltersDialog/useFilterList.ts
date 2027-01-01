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
  readonly listType: keyof NavFilterMasks;
  readonly masks: string[];
  newMask: string;
  draftMasks: string[] | null;
  addMask(): void;
}

export function useFilterList(listType: keyof NavFilterMasks, savedMasks?: string[]): IFilterList {
  return useObservableRef(
    () => ({
      newMask: '',
      draftMasks: null as string[] | null,

      get masks(): string[] {
        return this.draftMasks ?? this.savedMasks ?? [];
      },

      addMask() {
        const masks = updateNavFilterMask(this.masks, this.newMask);

        if (masks) {
          this.draftMasks = masks;
          this.newMask = '';
        }
      },
    }),
    {
      newMask: observable.ref,
      draftMasks: observable.ref,
      savedMasks: observable.ref,
      masks: computed,
      addMask: action.bound,
    },
    { listType, savedMasks },
  );
}
