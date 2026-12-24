/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';

import {
  Button,
  CommonDialogBody,
  CommonDialogFooter,
  CommonDialogHeader,
  CommonDialogWrapper,
  Filter,
  Translate,
  useTranslate,
} from '@cloudbeaver/core-blocks';
import type { DialogComponent } from '@cloudbeaver/core-dialogs';
import { Tree, type INodeRenderer } from '@cloudbeaver/plugin-navigation-tree';

import { AiScopeNode } from './AiScopeNode.js';
import { AiScopeMoreNode } from './AiScopeMoreNode.js';
import { MORE_PREFIX } from './MORE_PREFIX.js';
import { useAiScopeTree } from './useAiScopeTree.js';
import { AiScopeFilterMenu } from './AiScopeFilterMenu.js';
import { PREVIEW_LIMIT, type IAiScopeDialogPayload, type IAiScopeDialogResult } from './IAiScopeDialogPayload.js';

const renderers: INodeRenderer[] = [id => (id.startsWith(MORE_PREFIX) ? AiScopeMoreNode : AiScopeNode)];

export const AiScopeDialog: DialogComponent<IAiScopeDialogPayload, IAiScopeDialogResult> = observer(function AiScopeDialog({
  payload,
  resolveDialog,
  rejectDialog,
}) {
  const translate = useTranslate();
  const { data, selection, filter, getObjectName } = useAiScopeTree(payload);

  function handleApply() {
    const selectedIds = selection.selectedRoots;
    const preview = new Map<string, string>();

    for (const id of selectedIds.slice(0, PREVIEW_LIMIT)) {
      const name = getObjectName(id) ?? payload.preview?.get(id);

      if (name !== undefined) {
        preview.set(id, name);
      }
    }

    resolveDialog({ selectedIds, preview });
  }

  return (
    <CommonDialogWrapper size="large">
      <CommonDialogHeader title={payload.title} onReject={rejectDialog} />
      <CommonDialogBody noOverflow noBodyPadding>
        <div className="tw:flex tw:flex-col tw:min-h-0 tw:h-full">
          <div className="tw:flex tw:flex-col tw:gap-2 tw:px-4 tw:py-3">
            <div className="tw:flex tw:items-center tw:gap-2">
              <Filter
                className="tw:flex-1 tw:min-w-0"
                placeholder={translate('plugin_ai_scope_search')}
                aria-label={translate('plugin_ai_scope_search')}
                value={filter.query}
                onChange={value => {
                  filter.query = value;
                }}
              />
              <AiScopeFilterMenu filter={filter} />
            </div>
          </div>
          <Tree
            className="tw:min-h-64 tw:max-h-full tw:grow"
            data={data}
            selection={selection}
            nodeRenderers={renderers}
            getNodeHeight={() => 30}
            emptyPlaceholder={() => (
              <div className="tw:p-4">
                <Translate token="ui_no_items_placeholder" />
              </div>
            )}
          />
        </div>
      </CommonDialogBody>
      <CommonDialogFooter className="tw:flex tw:justify-between">
        <Button type="button" variant="secondary" onClick={() => rejectDialog()}>
          {translate('ui_processing_cancel')}
        </Button>
        <Button type="button" onClick={handleApply}>
          {translate('ui_apply')}
        </Button>
      </CommonDialogFooter>
    </CommonDialogWrapper>
  );
});
