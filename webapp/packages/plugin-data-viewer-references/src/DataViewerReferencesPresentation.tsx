/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { runInAction } from 'mobx';
import { observer } from 'mobx-react-lite';
import { useEffect } from 'react';

import { Button, clsx } from '@dbeaver/ui-kit';
import { CaptureViewScope } from '@cloudbeaver/core-view';
import { IconOrImage, Select, TextPlaceholder, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { NavNodeManagerService } from '@cloudbeaver/core-navigation-tree';
import { NotificationService } from '@cloudbeaver/core-events';
import {
  type DataPresentationComponent,
  IDatabaseReferencesAction,
  type ISqlResultAssociation,
  isResultSetDataModel,
  ResultSetReferencesAction,
  TableViewerLoader,
} from '@cloudbeaver/plugin-data-viewer';

import { ReferencesPresentationAction } from './ReferencesPresentationAction.js';
import { useReferencesDataModel } from './useReferencesDataModel.js';

export const DataViewerReferencesPresentation: DataPresentationComponent = observer(function DataViewerReferencesPresentation({
  model,
  resultIndex,
}) {
  const translate = useTranslate();
  const navNodeManagerService = useService(NavNodeManagerService);
  const notificationService = useService(NotificationService);

  if (!isResultSetDataModel(model)) {
    throw new Error('DataViewerReferencesPresentation can only be used with ResultSetDataSource');
  }

  const action = model.source.hasResult(resultIndex) ? model.source.getAction(resultIndex, ReferencesPresentationAction) : undefined;

  useEffect(() => {
    action?.open(model);
  }, [action, model]);

  const state = action?.getState(model.id);
  const references = state ? model.source.getAction(resultIndex, IDatabaseReferencesAction, ResultSetReferencesAction) : undefined;
  const associations = references?.associations;
  const currentAssociation = associations?.find(association => association.id === state?.associationId) ?? associations?.[0];
  const associationId = currentAssociation?.id ?? '';

  useEffect(() => {
    if (state) {
      runInAction(() => {
        state.associationId = associationId;
      });
    }
  }, [state, associationId]);

  useReferencesDataModel(model, resultIndex, references, state);

  if (!state || !associations) {
    return null;
  }

  if (!associations.length) {
    return <TextPlaceholder>{translate('plugin_data_viewer_references_no_references')}</TextPlaceholder>;
  }

  if (!currentAssociation) {
    return <TextPlaceholder>{translate('plugin_data_viewer_references_no_reference')}</TextPlaceholder>;
  }

  function openAssociation() {
    if (!currentAssociation || !references?.isAssociationCurrent(currentAssociation)) {
      return;
    }

    if (!currentAssociation?.targetNodePath) {
      notificationService.logError({ title: 'plugin_data_viewer_references_no_target_node' });
      return;
    }

    navNodeManagerService.navToNode(currentAssociation.targetNodePath);
  }

  return (
    <CaptureViewScope>
      <div className="tw:flex tw:flex-col tw:h-full tw:gap-2 tw:bg-(--theme-secondary)">
        <div className="tw:flex tw:gap-2 tw:items-center">
          <Select
            className="tw:flex-1 tw:min-w-18"
            state={state}
            name="associationId"
            items={associations}
            keySelector={association => association.id}
            titleSelector={getValueSelector}
            valueSelector={getValueSelector}
            overflowPadding={0}
            iconSelector={association => (
              <IconOrImage
                className={clsx(association.reference && 'tw:rotate-180')}
                icon="/icons/plugin_data_viewer_references_panel_arrow_sm.svg"
              />
            )}
          />
          {currentAssociation.targetNodePath && (
            <Button size="small" variant="secondary" onClick={openAssociation}>
              {translate('ui_open')}
            </Button>
          )}
        </div>
        {state.model.source.hasCurrentReference() ? (
          <TableViewerLoader
            tableId={state.model.id}
            resultIndex={0}
            presentationId={state.presentationId}
            valuePresentationId={state.valuePresentationId}
            simple
            onPresentationChange={presentationId => {
              state.presentationId = presentationId;
            }}
            onValuePresentationChange={presentationId => {
              state.valuePresentationId = presentationId;
            }}
          />
        ) : (
          <TextPlaceholder>{translate('data_viewer_nodata_message')}</TextPlaceholder>
        )}
      </div>
    </CaptureViewScope>
  );
});

function getValueSelector(association: ISqlResultAssociation): string {
  return `${association.targetEntityName ? `${association.targetEntityName} ` : ''}(${association.associationName})`;
}
