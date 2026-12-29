/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { runInAction } from 'mobx';

import { useResource } from '@cloudbeaver/core-blocks';
import type { IServiceConstructor } from '@cloudbeaver/core-di';
import { type ILoadableState, isObjectsEqual } from '@cloudbeaver/core-utils';

import type { NavFilterScope } from '../NavNodeFilters.js';
import { NavPrivateFiltersResource } from '../NavPrivateFiltersResource.js';
import { NavSharedFiltersResource } from '../NavSharedFiltersResource.js';
import { type IFilterEditor, useFilterEditor } from './useFilterEditor.js';

export interface IFilters {
  editor: IFilterEditor;
  loadState: ILoadableState;
  isSaved: boolean;
  canApply: boolean;
  apply(): Promise<void>;
}

export function useFilters(nodePath: string | null, scope: NavFilterScope): IFilters {
  const resource: IServiceConstructor<NavPrivateFiltersResource | NavSharedFiltersResource> =
    scope === 'private' ? NavPrivateFiltersResource : NavSharedFiltersResource;

  const loadState = useResource(useFilters, resource, nodePath, { silent: true });
  const savedMasks = loadState.tryGetData;
  const editor = useFilterEditor(savedMasks);
  const masksChanged = !!savedMasks && !isObjectsEqual(savedMasks, editor.draft);
  const hasPendingInput = !!editor.include.newMask.trim() || !!editor.exclude.newMask.trim();
  const isSaved = !masksChanged && !hasPendingInput;
  const canApply = masksChanged && editor.draft !== null && !loadState.isLoading() && !loadState.isOutdated() && !loadState.isError();

  async function apply() {
    if (!nodePath || !canApply || !editor.draft) {
      return;
    }

    await loadState.resource.applyFilters(nodePath, editor.draft);
    runInAction(() => {
      editor.include.draftMasks = null;
      editor.exclude.draftMasks = null;
      editor.activeEdit = null;
    });
  }

  return { editor, loadState, isSaved, canApply, apply };
}
