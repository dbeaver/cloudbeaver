/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { computed, observable, runInAction } from 'mobx';

import { useObservableRef, useResource } from '@cloudbeaver/core-blocks';
import type { IServiceConstructor } from '@cloudbeaver/core-di';
import { type ILoadableState, isObjectsEqual } from '@cloudbeaver/core-utils';

import type { NavFilterScope } from '../NavNodeFilters.js';
import { NavPrivateFiltersResource } from '../NavPrivateFiltersResource.js';
import { NavSharedFiltersResource } from '../NavSharedFiltersResource.js';
import { type IFilterEditor, useFilterEditor } from './useFilterEditor.js';

export interface IFilters {
  readonly editor: IFilterEditor;
  readonly loadState: ILoadableState;
  readonly isSaved: boolean;
  readonly canApply: boolean;
  apply(): Promise<boolean>;
}

export function useFilters(nodePath: string | null, scope: NavFilterScope): IFilters {
  const resource: IServiceConstructor<NavPrivateFiltersResource | NavSharedFiltersResource> =
    scope === 'private' ? NavPrivateFiltersResource : NavSharedFiltersResource;

  const loadState = useResource(useFilters, resource, nodePath, { silent: true });
  const editor = useFilterEditor(loadState.tryGetData);

  return useObservableRef(
    () => ({
      get masksChanged(): boolean {
        const savedMasks = this.loadState.tryGetData;
        return !!savedMasks && !isObjectsEqual(savedMasks, this.editor.draft);
      },

      get isSaved(): boolean {
        return !this.masksChanged && !this.editor.include.newMask.trim() && !this.editor.exclude.newMask.trim();
      },

      get canApply(): boolean {
        const { loadState } = this;
        return this.masksChanged && this.editor.draft !== null && !loadState.isLoading() && !loadState.isOutdated() && !loadState.isError();
      },

      async apply(): Promise<boolean> {
        const { nodePath, editor, loadState } = this;

        if (!nodePath || !this.canApply || !editor.draft) {
          return false;
        }

        await loadState.resource.applyFilters(nodePath, editor.draft);
        runInAction(() => {
          editor.include.draftMasks = null;
          editor.exclude.draftMasks = null;
          editor.activeEdit = null;
        });

        return true;
      },
    }),
    {
      nodePath: observable.ref,
      loadState: observable.ref,
      masksChanged: computed,
      isSaved: computed,
      canApply: computed,
    },
    { nodePath, loadState, editor },
    ['apply'],
  );
}
