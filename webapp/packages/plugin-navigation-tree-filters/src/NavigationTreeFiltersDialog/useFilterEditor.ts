/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, computed, observable } from 'mobx';

import { useObservableRef } from '@cloudbeaver/core-blocks';
import { isObjectsEqual } from '@cloudbeaver/core-utils';

import { getNavFilterDraft, getValidMask, type INavFilterEdit, type NavFilterMasks, updateNavFilterMask } from '../NavNodeFilters.js';

type MaskList = keyof NavFilterMasks;

export interface IFilterEditor {
  readonly filters: NavFilterMasks;
  readonly pending: Record<MaskList, string>;
  readonly editing: INavFilterEdit | null;
  readonly draft: NavFilterMasks | null;
  readonly editValid: boolean;
  readonly changed: boolean;
  readonly dirty: boolean;
  markApplied(): void;
  canAdd(list: MaskList): boolean;
  add(list: MaskList): void;
  remove(list: MaskList, mask: string): void;
  clear(list: MaskList): void;
  startEdit(list: MaskList, mask: string): void;
  cancelEdit(): void;
  finishEdit(): boolean;
}

export function useFilterEditor(saved?: NavFilterMasks): IFilterEditor {
  return useObservableRef(
    () => ({
      edits: null as NavFilterMasks | null,
      pending: { include: '', exclude: '' },
      editing: null as INavFilterEdit | null,

      get filters(): NavFilterMasks {
        return this.edits ?? this.saved ?? { include: [], exclude: [] };
      },

      get draft(): NavFilterMasks | null {
        return getNavFilterDraft(this.filters, this.editing);
      },

      get editValid(): boolean {
        return this.draft !== null;
      },

      get changed(): boolean {
        return !!this.saved && !isObjectsEqual(this.saved, this.draft);
      },

      get dirty(): boolean {
        return this.changed || Object.values(this.pending).some(value => value.trim().length > 0);
      },

      markApplied() {
        this.edits = null;
      },

      canAdd(list: MaskList) {
        return getValidMask(this.filters[list], this.pending[list]) !== null;
      },

      add(list: MaskList) {
        const masks = updateNavFilterMask(this.filters[list], this.pending[list]);

        if (masks) {
          this.edits = { ...this.filters, [list]: masks };
          this.pending[list] = '';
        }
      },

      remove(list: MaskList, mask: string) {
        this.edits = { ...this.filters, [list]: this.filters[list].filter(value => value !== mask) };
      },

      clear(list: MaskList) {
        if (this.editing?.list === list) {
          this.cancelEdit();
        }

        this.edits = { ...this.filters, [list]: [] };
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
          this.edits = this.draft;
          this.cancelEdit();
        }

        return true;
      },
    }),
    {
      saved: observable.ref,
      edits: observable.ref,
      filters: computed,
      pending: observable.deep,
      editing: observable.deep,
      draft: computed,
      changed: computed,
      dirty: computed,
      markApplied: action.bound,
      add: action.bound,
      remove: action.bound,
      clear: action.bound,
      startEdit: action.bound,
      cancelEdit: action.bound,
      finishEdit: action.bound,
    },
    { saved },
  );
}
