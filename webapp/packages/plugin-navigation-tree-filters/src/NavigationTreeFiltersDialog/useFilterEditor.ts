/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, computed, observable } from 'mobx';

import { useObservableRef } from '@cloudbeaver/core-blocks';

import { getNavFilterDraft, type IMaskEdit, type NavFilterMasks } from '../NavNodeFilters.js';
import { type IFilterList, useFilterList } from './useFilterList.js';

export interface IFilterEditor {
  readonly include: IFilterList;
  readonly exclude: IFilterList;
  readonly draft: NavFilterMasks | null;
  activeEdit: IMaskEdit | null;
  finishMaskEdit(): boolean;
}

export function useFilterEditor(savedMasks?: NavFilterMasks): IFilterEditor {
  const include = useFilterList('include', savedMasks?.include);
  const exclude = useFilterList('exclude', savedMasks?.exclude);

  return useObservableRef(
    () => ({
      activeEdit: null as IMaskEdit | null,

      get draft(): NavFilterMasks | null {
        return getNavFilterDraft({ include: this.include.masks, exclude: this.exclude.masks }, this.activeEdit);
      },

      finishMaskEdit(): boolean {
        const draft = this.draft;

        if (!draft) {
          return false;
        }

        if (this.activeEdit?.listType === 'include') {
          this.include.draftMasks = draft.include;
        } else if (this.activeEdit?.listType === 'exclude') {
          this.exclude.draftMasks = draft.exclude;
        }

        this.activeEdit = null;

        return true;
      },
    }),
    {
      activeEdit: observable.deep,
      draft: computed,
      finishMaskEdit: action.bound,
    },
    { include, exclude },
  );
}
