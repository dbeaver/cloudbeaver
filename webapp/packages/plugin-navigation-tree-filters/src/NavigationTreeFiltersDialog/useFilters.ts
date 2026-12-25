/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, computed, observable } from 'mobx';

import { useObservableRef } from '@cloudbeaver/core-blocks';
import type { IFormState } from '@cloudbeaver/core-ui';
import { isObjectsEqual } from '@cloudbeaver/core-utils';

import { getNavFiltersFormPart } from '../getNavFiltersFormPart.js';
import type { INavFiltersFormState } from '../NavFiltersFormService.js';
import type { NavFiltersFormPart } from '../NavFiltersFormPart.js';
import { getNavFilterDraft, getValidMask, type INavFilterEdit, type NavFilterMasks, updateNavFilterMask } from '../NavNodeFilters.js';

type MaskList = keyof NavFilterMasks;

export interface IFilters {
  readonly form: IFormState<INavFiltersFormState>;
  readonly part: NavFiltersFormPart;
  readonly pending: Record<MaskList, string>;
  readonly editing: INavFilterEdit | null;
  readonly editValid: boolean;
  readonly changed: boolean;
  readonly dirty: boolean;
  changeEdit(value: string): void;
  canAdd(list: MaskList): boolean;
  add(list: MaskList): void;
  remove(list: MaskList, mask: string): void;
  clear(list: MaskList): void;
  startEdit(list: MaskList, mask: string): void;
  cancelEdit(): void;
  finishEdit(): boolean;
}

export function useFilters(form: IFormState<INavFiltersFormState>): IFilters {
  const part = getNavFiltersFormPart(form);

  return useObservableRef(
    () => ({
      pending: { include: '', exclude: '' },
      editing: null as INavFilterEdit | null,

      get draft(): NavFilterMasks | null {
        return getNavFilterDraft(this.part.state, this.editing);
      },

      get editValid(): boolean {
        return this.draft !== null;
      },

      get changed(): boolean {
        return this.editing ? !isObjectsEqual(this.part.initialState, this.draft) : this.form.isChanged;
      },

      get dirty(): boolean {
        return this.changed || Object.values(this.pending).some(value => value.trim().length > 0);
      },

      changeEdit(value: string) {
        if (this.editing) {
          this.editing.value = value;
        }
      },

      canAdd(list: MaskList) {
        return getValidMask(this.part.state[list], this.pending[list]) !== null;
      },

      add(list: MaskList) {
        const masks = updateNavFilterMask(this.part.state[list], this.pending[list]);

        if (masks) {
          this.part.state[list] = masks;
          this.pending[list] = '';
        }
      },

      remove(list: MaskList, mask: string) {
        this.part.state[list] = this.part.state[list].filter(value => value !== mask);
      },

      clear(list: MaskList) {
        if (this.editing?.list === list) {
          this.cancelEdit();
        }

        this.part.state[list] = [];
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
          const { list } = this.editing;
          this.part.state[list] = this.draft[list];
          this.cancelEdit();
        }

        return true;
      },
    }),
    {
      part: observable.ref,
      form: observable.ref,
      pending: observable.deep,
      editing: observable.deep,
      draft: computed,
      changed: computed,
      dirty: computed,
      changeEdit: action.bound,
      add: action.bound,
      remove: action.bound,
      clear: action.bound,
      startEdit: action.bound,
      cancelEdit: action.bound,
      finishEdit: action.bound,
    },
    { part, form },
  );
}
