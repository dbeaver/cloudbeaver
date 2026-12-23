/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, computed, observable } from 'mobx';

import { useObservableRef } from '@cloudbeaver/core-blocks';

import { getNavFilterDraft, getValidMask, type INavFilterEdit, type NavFilterMasks, updateNavFilterMask } from '../NavNodeFilters.js';

type MaskList = keyof NavFilterMasks;

export interface IFilterEditor {
  readonly filters: NavFilterMasks;
  readonly pending: Record<MaskList, string>;
  readonly editing: INavFilterEdit | null;
  readonly draft: NavFilterMasks | null;
  readonly editValid: boolean;
  readonly hasPending: boolean;
  reset(): void;
  canAdd(list: MaskList): boolean;
  add(list: MaskList): void;
  remove(list: MaskList, mask: string): void;
  clear(list: MaskList): void;
  startEdit(list: MaskList, mask: string): void;
  cancelEdit(): void;
  finishEdit(): boolean;
}

export function useFilterEditor(filters: NavFilterMasks): IFilterEditor {
  return useObservableRef(
    () => ({
      pending: { include: '', exclude: '' },
      editing: null as INavFilterEdit | null,

      get draft(): NavFilterMasks | null {
        return getNavFilterDraft(this.filters, this.editing);
      },

      get editValid(): boolean {
        return this.draft !== null;
      },

      get hasPending(): boolean {
        return Object.values(this.pending).some(value => value.trim().length > 0);
      },

      reset() {
        this.pending = { include: '', exclude: '' };
        this.cancelEdit();
      },

      canAdd(list: MaskList) {
        return getValidMask(this.filters[list], this.pending[list]) !== null;
      },

      add(list: MaskList) {
        const masks = updateNavFilterMask(this.filters[list], this.pending[list]);

        if (masks) {
          this.filters[list] = masks;
          this.pending[list] = '';
        }
      },

      remove(list: MaskList, mask: string) {
        this.filters[list] = this.filters[list].filter(value => value !== mask);
      },

      clear(list: MaskList) {
        if (this.editing?.list === list) {
          this.cancelEdit();
        }

        this.filters[list] = [];
      },

      startEdit(list: MaskList, mask: string) {
        if (this.finishEdit()) {
          this.editing = { list, mask, value: mask };
        }
      },

      cancelEdit() {
        this.editing = null;
      },

      finishEdit(): boolean {
        if (!this.draft) {
          return false;
        }

        if (this.editing) {
          this.filters[this.editing.list] = this.draft[this.editing.list];
          this.cancelEdit();
        }

        return true;
      },
    }),
    {
      filters: observable.ref,
      pending: observable.deep,
      editing: observable.deep,
      draft: computed,
      reset: action.bound,
      add: action.bound,
      remove: action.bound,
      clear: action.bound,
      startEdit: action.bound,
      cancelEdit: action.bound,
      finishEdit: action.bound,
    },
    { filters },
  );
}
