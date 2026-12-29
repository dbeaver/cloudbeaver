/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, computed, observable } from 'mobx';

import { useObservableRef } from '@cloudbeaver/core-blocks';

import { getNavFilterDraft, type INavFilterEdit, type NavFilterMasks } from '../NavNodeFilters.js';
import { type IFilterList, useFilterList } from './useFilterList.js';

export interface IFilterEditor {
  readonly include: IFilterList;
  readonly exclude: IFilterList;
  readonly draft: NavFilterMasks | null;
  editing: INavFilterEdit | null;
  finishEdit(): boolean;
}

export function useFilterEditor(saved?: NavFilterMasks): IFilterEditor {
  const include = useFilterList('include', saved?.include);
  const exclude = useFilterList('exclude', saved?.exclude);

  return useObservableRef(
    () => ({
      editing: null as INavFilterEdit | null,

      get draft(): NavFilterMasks | null {
        return getNavFilterDraft({ include: this.include.list, exclude: this.exclude.list }, this.editing);
      },

      finishEdit(): boolean {
        const draft = this.draft;

        if (!draft) {
          return false;
        }

        if (this.editing?.list === 'include') {
          this.include.changes = draft.include;
        } else if (this.editing?.list === 'exclude') {
          this.exclude.changes = draft.exclude;
        }

        this.editing = null;

        return true;
      },
    }),
    {
      editing: observable.deep,
      draft: computed,
      finishEdit: action.bound,
    },
    { include, exclude },
  );
}
