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
  source: ILoadableState;
  isSaved: boolean;
  canApply: boolean;
  apply(): Promise<void>;
}

export function useFilters(nodePath: string | null, scope: NavFilterScope): IFilters {
  const resource: IServiceConstructor<NavPrivateFiltersResource | NavSharedFiltersResource> =
    scope === 'private' ? NavPrivateFiltersResource : NavSharedFiltersResource;

  const source = useResource(useFilters, resource, nodePath, { silent: true });
  const saved = source.tryGetData;
  const editor = useFilterEditor(saved);
  const changed = !!saved && !isObjectsEqual(saved, editor.draft);
  const canApply = changed && !!editor.draft && !source.isLoading() && !source.isOutdated() && !source.isError();

  async function apply() {
    if (!nodePath || !canApply || !editor.draft) {
      return;
    }

    await source.resource.applyFilters(nodePath, editor.draft);
    runInAction(() => {
      editor.include.changes = null;
      editor.exclude.changes = null;
      editor.editing = null;
    });
  }

  const isSaved = !changed && !editor.include.pending.trim() && !editor.exclude.pending.trim();

  return { editor, source, isSaved, canApply, apply };
}
