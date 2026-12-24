/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { action, computed, observable, type ObservableSet } from 'mobx';
import { useState } from 'react';

import { useObjectRef, useObservableRef } from '@cloudbeaver/core-blocks';
import { AiScopeObjectType } from '@cloudbeaver/core-sdk';
import { getPathParents, MetadataMap } from '@cloudbeaver/core-utils';
import type { INodeSelection, ITreeCheckboxSelection } from '@cloudbeaver/plugin-navigation-tree';

import type { AiScopeNode } from './AiScopeResource.js';
import { getScopeSelectionRoots } from './getScopeSelectionRoots.js';
import { PREVIEW_LIMIT, type IAiScopeDialogResult } from './IAiScopeDialogPayload.js';
import { isScopeLeaf } from './isScopeLeaf.js';

interface Options {
  selectedIds: string[];
  allowedIds?: string[] | null;
  getObject(id: string): AiScopeNode | undefined;
}

export interface IAiScopeSelection extends ITreeCheckboxSelection {
  readonly selectedIds: ObservableSet<string>;
  readonly parents: ReadonlySet<string>;
  isVisible(id: string): boolean;
  canSelect(id: string): boolean;
  getResult(): IAiScopeDialogResult;
  isInherited(id: string): boolean;
}

/** Selecting a container includes unloaded descendants without traversing the database. */
export function useAiScopeSelection(options: Options): Readonly<IAiScopeSelection> {
  const optionsRef = useObjectRef(options);

  function isAllowed(id: string): boolean {
    return optionsRef.allowedIds == null || optionsRef.allowedIds.some(parent => id === parent || id.startsWith(parent + '/'));
  }

  const [selectionState] = useState<MetadataMap<string, INodeSelection>>(
    () =>
      new MetadataMap<string, INodeSelection>(id => ({
        get selected(): boolean {
          return selection.isSelected(id);
        },
        get indeterminate(): boolean {
          return !selection.isSelected(id) && selection.parents.has(id);
        },
      })),
  );

  const selection: IAiScopeSelection = useObservableRef<IAiScopeSelection>(
    () => ({
      type: 'checkbox',
      selectionState,
      selectedIds: observable.set(optionsRef.selectedIds.filter(isAllowed)),
      get parents(): ReadonlySet<string> {
        return new Set([...this.selectedIds].flatMap(getPathParents));
      },
      isVisible(id: string): boolean {
        return isAllowed(id) || !!optionsRef.allowedIds?.some(child => child.startsWith(id + '/'));
      },
      canSelect(id: string): boolean {
        const node = optionsRef.getObject(id);
        return !!node && node.type !== AiScopeObjectType.Folder && isAllowed(id);
      },
      isInherited(id: string): boolean {
        return getPathParents(id).some(parent => this.selectedIds.has(parent));
      },
      isSelected(id: string): boolean {
        return this.selectedIds.has(id) || this.isInherited(id);
      },
      getSelection(id: string): INodeSelection {
        return selectionState.get(id);
      },
      select(id: string, selected?: boolean): void {
        if (this.canSelect(id) && !this.isInherited(id)) {
          if (selected ?? !this.isSelected(id)) {
            this.selectedIds.add(id);
          } else {
            this.selectedIds.delete(id);
          }
        }
      },
      getResult(): IAiScopeDialogResult {
        const selectedIds = getScopeSelectionRoots([...this.selectedIds].filter(isAllowed)).sort();
        const preview = new Map<string, string>();

        for (const id of selectedIds.slice(0, PREVIEW_LIMIT)) {
          const node = optionsRef.getObject(id);

          if (node) {
            const schema =
              isScopeLeaf(node) &&
              getPathParents(id)
                .map(optionsRef.getObject)
                .find(parent => parent?.type === AiScopeObjectType.Schema);

            preview.set(id, schema ? `${schema.name}.${node.name}` : node.name);
          }
        }

        return { selectedIds, preview };
      },
      clear(): void {
        this.selectedIds.clear();
      },
      selectAll(): void {
        for (const id of selectionState.keys()) {
          this.select(id, true);
        }
      },
    }),
    { parents: computed, select: action.bound, clear: action.bound, selectAll: action.bound },
    false,
    ['getSelection', 'isSelected', 'isInherited', 'isVisible'],
  );

  return selection;
}
