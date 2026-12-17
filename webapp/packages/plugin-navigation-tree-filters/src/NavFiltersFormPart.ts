/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, computed, makeObservable, runInAction } from 'mobx';

import type { IExecutionContextProvider } from '@cloudbeaver/core-executor';
import { FormPart, formValidationContext, type IFormState } from '@cloudbeaver/core-ui';
import { isObjectsEqual } from '@cloudbeaver/core-utils';

import type { INavFiltersFormState } from './NavFiltersFormService.js';
import type { NavFiltersResource } from './NavFiltersResource.js';
import {
  getNavFilterMasks,
  getValidMask,
  type INavFilterMasksByScope,
  type NavFilterMasks,
  type NavFilterScope,
  updateNavFilterMask,
} from './NavNodeFilters.js';

type MaskList = keyof NavFilterMasks;

interface PartState extends INavFilterMasksByScope {
  pending: Record<MaskList, string>;
  editing: { list: MaskList; mask: string; value: string } | null;
}

function getDefaultState(): PartState {
  return { user: { include: [], exclude: [] }, pending: { include: '', exclude: '' }, editing: null };
}

export class NavFiltersFormPart extends FormPart<PartState, INavFiltersFormState> {
  constructor(
    formState: IFormState<INavFiltersFormState>,
    private readonly navFiltersResource: NavFiltersResource,
  ) {
    super(formState, getDefaultState());

    makeObservable<this, 'draft'>(this, {
      draft: computed,
      select: action.bound,
      add: action.bound,
      remove: action.bound,
      clear: action.bound,
      startEdit: action.bound,
      cancelEdit: action.bound,
      finishEdit: action.bound,
    });
  }

  private get nodePath(): string {
    return this.formState.state.nodePath;
  }

  get scope(): NavFilterScope {
    return this.state.shared ? this.formState.state.scope : 'user';
  }

  get current(): NavFilterMasks {
    return this.state[this.scope]!;
  }

  private get draft(): NavFilterMasks | null {
    if (!this.state.editing) {
      return this.current;
    }

    const { list, mask, value } = this.state.editing;
    const masks = updateNavFilterMask(this.current[list], value, mask);

    return masks && { ...this.current, [list]: masks };
  }

  get editValid(): boolean {
    return this.draft !== null;
  }

  get isCurrentScopeChanged(): boolean {
    return this.loaded && !isObjectsEqual(this.initialState[this.scope], this.draft);
  }

  override get isChanged(): boolean {
    return this.isCurrentScopeChanged || Object.values(this.state.pending).some(value => value.trim().length > 0);
  }

  override isOutdated(): boolean {
    return super.isOutdated() || this.navFiltersResource.isOutdated(this.nodePath);
  }

  override isLoaded(): boolean {
    return super.isLoaded() && this.navFiltersResource.isLoaded(this.nodePath);
  }

  protected override async loader(): Promise<void> {
    const saved = await this.navFiltersResource.load(this.nodePath);
    const masks = getNavFilterMasks(saved, this.navFiltersResource.canEditShared(this.nodePath));

    runInAction(() => {
      const scope = this.scope;
      this.setInitialState({ ...getDefaultState(), ...masks });

      if (scope === 'shared' && !masks.shared) {
        this.select('user');
      }
    });
  }

  protected override prepare(): void {
    this.finishEdit();
  }

  protected override validate(_: IFormState<INavFiltersFormState>, contexts: IExecutionContextProvider<IFormState<INavFiltersFormState>>): void {
    if (!this.editValid) {
      contexts.getContext(formValidationContext).error('plugin_navigation_tree_filters_invalid');
    }
  }

  protected override async saveChanges(): Promise<void> {
    await this.navFiltersResource.save(this.nodePath, this.scope, this.current);
  }

  select(scope: NavFilterScope): void {
    if (this.initialState[scope]) {
      this.reset();
      this.formState.state.scope = scope;
    }
  }

  canAdd(list: MaskList): boolean {
    return getValidMask(this.current[list], this.state.pending[list]) !== null;
  }

  add(list: MaskList): void {
    const masks = updateNavFilterMask(this.current[list], this.state.pending[list]);

    if (masks) {
      this.current[list] = masks;
      this.state.pending[list] = '';
    }
  }

  remove(list: MaskList, mask: string): void {
    this.current[list] = this.current[list].filter(value => value !== mask);
  }

  clear(list: MaskList): void {
    if (this.state.editing?.list === list) {
      this.cancelEdit();
    }

    this.current[list] = [];
  }

  startEdit(list: MaskList, mask: string): void {
    if (this.finishEdit()) {
      this.state.editing = { list, mask, value: mask };
    }
  }

  cancelEdit(): void {
    this.state.editing = null;
  }

  finishEdit(): boolean {
    if (!this.draft) {
      return false;
    }

    if (this.state.editing) {
      this.current[this.state.editing.list] = this.draft[this.state.editing.list];
      this.cancelEdit();
    }

    return true;
  }
}
