/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import {
  Button,
  CommonDialogBody,
  CommonDialogFooter,
  CommonDialogHeader,
  CommonDialogWrapper,
  Group,
  Loader,
  s,
  useS,
  useTranslate,
} from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import type { DialogComponentProps } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import type { NavigationFilterEditor, NavNode } from '@cloudbeaver/core-navigation-tree';

import { FiltersTable } from './FiltersTable.js';
import styles from './NavigationTreeFiltersDialog.module.css';
import { useFilterSubmission } from './useFilterSubmission.js';
import { useFilters } from './useFilters.js';

interface Payload {
  node: NavNode;
  editor: NavigationFilterEditor;
}

export function NavigationTreeFiltersDialog({ rejectDialog, resolveDialog, payload }: DialogComponentProps<Payload>): React.ReactElement {
  const translate = useTranslate();
  const style = useS(styles);
  const notificationService = useService(NotificationService);
  const { filters, loader, edit } = useFilters(payload.editor);
  const submission = useFilterSubmission(payload.editor, resolveDialog, cause =>
    notificationService.logException(cause, 'plugin_navigation_tree_filters_submit_fail'),
  );

  const canApply = !!filters && (submission.state === 'Editing' || submission.state === 'RetryRefresh');
  const disabled = submission.state !== 'Editing';

  return (
    <CommonDialogWrapper size="large">
      <CommonDialogHeader
        title={translate('plugin_navigation_tree_filters_configuration', undefined, { name: payload.node.name })}
        icon="filter"
        onReject={rejectDialog}
      />
      <CommonDialogBody noOverflow noBodyPadding>
        <Loader state={loader}>
          {filters && (
            <Group box>
              <div className={s(style, { tablesContainer: true })}>
                <div className={s(style, { tableContainer: true })}>
                  <FiltersTable
                    title={translate('plugin_navigation_tree_filters_include')}
                    filters={filters.include}
                    disabled={disabled}
                    onAdd={filter => edit('include', filter, false)}
                    onDelete={filter => edit('include', filter, true)}
                  />
                </div>
                <div className={s(style, { tableContainer: true })}>
                  <FiltersTable
                    title={translate('plugin_navigation_tree_filters_exclude')}
                    filters={filters.exclude}
                    disabled={disabled}
                    onAdd={filter => edit('exclude', filter, false)}
                    onDelete={filter => edit('exclude', filter, true)}
                  />
                </div>
              </div>
            </Group>
          )}
        </Loader>
      </CommonDialogBody>
      <CommonDialogFooter>
        <div className={s(style, { footerContainer: true })}>
          <Button variant="secondary" onClick={() => rejectDialog()}>
            {translate('ui_close')}
          </Button>
          <Button disabled={!canApply} onClick={() => filters && submission.apply(filters)}>
            {translate(submission.state === 'RetryRefresh' || submission.state === 'Synchronizing' ? 'ui_processing_retry' : 'ui_apply')}
          </Button>
        </div>
      </CommonDialogFooter>
    </CommonDialogWrapper>
  );
}
