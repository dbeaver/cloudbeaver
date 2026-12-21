/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { createElement, useState } from 'react';

import {
  useSessionNotifications,
  useSessionDialogs,
  Button,
  Checkbox,
  type CheckboxBaseProps,
  type ICheckboxControlledProps,
  CommonDialogBody,
  CommonDialogFooter,
  CommonDialogHeader,
  CommonDialogWrapper,
  ConfirmationDialog,
  Loader,
  useClipboard,
  useTranslate,
} from '@cloudbeaver/core-blocks';
import { useConnectionsForNodes, createConnectionParam, useConnectionDialect } from '@cloudbeaver/core-connections';
import { useService } from '@cloudbeaver/core-di';
import { DialogueStateResult, type DialogComponentProps } from '@cloudbeaver/core-dialogs';
import { NavNodeManagerService } from '@cloudbeaver/core-navigation-tree';
import { download, withTimestamp } from '@dbeaver/js-helpers';
import { useCodemirrorExtensions } from '@cloudbeaver/plugin-codemirror6';
import { SqlEditorNavigatorService } from '@cloudbeaver/plugin-sql-editor-navigation-tab';
import { SQLCodeEditor, useSqlDialectExtension } from '@cloudbeaver/plugin-sql-editor-codemirror';

import type { SqlQueryGeneratorOptions } from '@cloudbeaver/core-sdk';

import { SqlGenerationRequests } from './SqlGenerationRequests.js';

import { useGeneratedSql, type IGeneratedSqlSource } from './useGeneratedSql.js';
import { getGeneratedSqlContext } from './generatedSqlContext.js';

interface IGeneratedSqlPayload {
  nodeName?: string;
  generatorId: string;
  generatorName?: string;
  options?: SqlQueryGeneratorOptions;
}

export interface IGeneratedSqlSelectionPayload extends IGeneratedSqlPayload {
  nodeIds: readonly [string, ...string[]];
}

export interface IGeneratedSqlQueryPayload extends IGeneratedSqlPayload {
  nodeId: string;
  query: string;
  regenerateQuery(options: SqlQueryGeneratorOptions): Promise<string>;
}

export type GeneratedSqlPayload = IGeneratedSqlSelectionPayload | IGeneratedSqlQueryPayload;

interface IGeneratedSqlDialogSource extends IGeneratedSqlSource {
  nodeIds: readonly [string, ...string[]];
}

export function isGeneratedSqlQueryPayload(payload: GeneratedSqlPayload): payload is IGeneratedSqlQueryPayload {
  return 'regenerateQuery' in payload;
}

export function getGeneratedSqlSource(
  payload: GeneratedSqlPayload,
  requests: Pick<SqlGenerationRequests, 'generateEntityQuery'>,
): IGeneratedSqlDialogSource {
  if (isGeneratedSqlQueryPayload(payload)) {
    return {
      nodeIds: [payload.nodeId],
      query: payload.query,
      options: payload.options,
      generate: payload.regenerateQuery,
    };
  }

  return {
    nodeIds: payload.nodeIds,
    options: payload.options,
    generate: options => requests.generateEntityQuery(payload.generatorId, [...payload.nodeIds], options),
  };
}

export const GeneratedSqlDialog = observer<DialogComponentProps<GeneratedSqlPayload & { onClose(): void }>>(function GeneratedSqlDialog({ payload }) {
  const translate = useTranslate();
  const copy = useClipboard();
  const notificationService = useSessionNotifications();
  const commonDialogService = useSessionDialogs();
  const [closing, setClosing] = useState(false);
  const sqlGenerationRequests = useService(SqlGenerationRequests);
  const source = getGeneratedSqlSource(payload, sqlGenerationRequests);
  const state = useGeneratedSql(source);

  const { loading } = state;

  const sqlEditorNavigatorService = useService(SqlEditorNavigatorService);
  const navNodeManagerService = useService(NavNodeManagerService);
  const { nodeIds } = source;
  const nodes = nodeIds.map(id => navNodeManagerService.getNode(id));
  const connections = useConnectionsForNodes(nodes);
  const { connection, catalogId, schemaId, hasFullDdl } = getGeneratedSqlContext(
    payload.generatorId,
    nodeIds.map((id, index) => {
      const node = nodes[index];
      return {
        connection: connections[index],
        container: navNodeManagerService.getNodeContainerInfo(id),
        objectFeatures: node?.objectFeatures ?? [],
      };
    }),
  );

  const connectionKey = connection ? createConnectionParam(connection) : null;
  const dialect = useConnectionDialect(connectionKey);
  const sqlDialect = useSqlDialectExtension(dialect);

  const extensions = useCodemirrorExtensions();

  if (sqlDialect) {
    extensions.set(...sqlDialect);
  }

  const title = `${translate('app_shared_sql_generators_dialog_title')}${connection ? ` (${connection.name})` : ''}`;

  async function handleClose() {
    if (closing) {
      return;
    }

    setClosing(true);

    try {
      if (loading) {
        const { status } = await commonDialogService.open(ConfirmationDialog, {
          title: 'app_shared_sql_generators_cancel_title',
          message: 'app_shared_sql_generators_cancel_message',
          confirmActionText: 'ui_yes',
          cancelActionText: 'ui_no',
        });

        if (status !== DialogueStateResult.Resolved) {
          return;
        }
      }

      payload.onClose();
      await state.cancel();
    } catch (error: any) {
      notificationService.logException(error, 'app_shared_sql_generators_error_title');
    } finally {
      setClosing(false);
    }
  }

  async function handleOpenInEditor() {
    try {
      await sqlEditorNavigatorService.openNewEditor({
        connectionKey: connectionKey ?? undefined,
        catalogId,
        schemaId,
        query: state.query,
      });

      payload.onClose();
    } catch (error: any) {
      notificationService.logException(error, 'app_shared_sql_generators_error_open_editor');
    }
  }

  function handleSaveToFile() {
    const blob = new Blob([state.query], { type: 'application/sql' });
    const name = [nodeIds.length === 1 ? payload.nodeName : connection?.name, payload.generatorName].filter(Boolean).join('-') || 'Generated';

    download(blob, `${withTimestamp(name)}.sql`);
  }

  return createElement(
    CommonDialogWrapper,
    { size: 'large', 'aria-label': title },
    createElement(CommonDialogHeader, { title, icon: 'sql-script', onReject: handleClose }),
    createElement(
      CommonDialogBody,
      { noOverflow: true, noBodyPadding: true },
      loading &&
        createElement(
          'div',
          { role: 'status', className: 'tw:flex tw:flex-1 tw:items-center tw:justify-center tw:w-full' },
          createElement(Loader, { message: 'app_shared_sql_generators_generating' }),
        ),
      !loading &&
        state.error &&
        !state.query &&
        createElement(
          'div',
          { role: 'alert', className: 'tw:p-4' },
          translate('app_shared_sql_generators_error_title'),
          createElement(Button, { onClick: () => state.generate() }, translate('app_shared_sql_generators_retry')),
        ),
      !loading &&
        (!state.error || !!state.query) &&
        createElement(
          'div',
          { className: 'tw:flex tw:items-center tw:h-full tw:w-full tw:overflow-auto' },
          createElement(SQLCodeEditor, { className: 'tw:h-full tw:w-full', value: state.query, extensions, readonly: true }),
        ),
    ),
    createElement(
      CommonDialogFooter,
      null,
      createElement(
        'div',
        { className: 'tw:flex tw:flex-col tw:w-full tw:gap-6' },
        createElement(
          'div',
          { className: 'tw:flex tw:flex-col tw:gap-1 tw:w-full' },
          createElement(
            'div',
            { className: 'tw:flex tw:flex-row tw:gap-3 tw:w-full' },
            createElement<CheckboxBaseProps & ICheckboxControlledProps>(Checkbox, {
              id: 'use-fully-qualified-names',
              disabled: loading,
              checked: state.options.useFullyQualifiedNames ?? true,
              label: translate('app_shared_sql_generators_use_fully_qualified_names'),
              onChange: value => state.generate({ ...state.options, useFullyQualifiedNames: value }),
            }),
            createElement<CheckboxBaseProps & ICheckboxControlledProps>(Checkbox, {
              id: 'compact-sql',
              disabled: loading,
              checked: state.options.compactSql ?? false,
              label: translate('app_shared_sql_generators_compact_sql'),
              onChange: value => state.generate({ ...state.options, compactSql: value }),
            }),
            hasFullDdl &&
              createElement<CheckboxBaseProps & ICheckboxControlledProps>(Checkbox, {
                id: 'show-full-ddl',
                disabled: loading,
                checked: state.options.showFullDdl ?? false,
                label: translate('app_shared_sql_generators_full_ddl'),
                onChange: value => state.generate({ ...state.options, showFullDdl: value }),
              }),
          ),
        ),
        createElement(
          'div',
          { className: 'tw:flex tw:items-center tw:justify-between tw:w-full tw:gap-6' },
          createElement(
            'div',
            { className: 'tw:flex tw:items-center tw:gap-2' },
            createElement(Button, {
              variant: 'secondary',
              icon: '/icons/export.svg',
              title: translate('ui_download'),
              disabled: !state.query || loading,
              className: 'tw:aspect-square tw:!min-w-0 tw:!px-0',
              onClick: handleSaveToFile,
            }),
            createElement(Button, {
              variant: 'secondary',
              icon: 'copy',
              title: translate('ui_copy_to_clipboard'),
              disabled: !state.query || loading,
              className: 'tw:aspect-square tw:!min-w-0 tw:!px-0',
              onClick: () => copy(state.query, true),
            }),
          ),
          createElement(
            'div',
            { className: 'tw:flex tw:items-center tw:gap-6' },
            createElement(
              Button,
              { variant: 'secondary', disabled: !state.query || loading, onClick: handleOpenInEditor },
              translate('app_shared_sql_generators_open_in_editor'),
            ),
            createElement(Button, { disabled: closing, onClick: handleClose }, translate('ui_close')),
          ),
        ),
      ),
    ),
  );
});
