/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { useSyncExternalStore } from 'react';

import { s, useS, useTranslate } from '@cloudbeaver/core-blocks';
import { CaptureViewScope } from '@cloudbeaver/core-view';
import { type IDataPresentationProps, isResultSetDataModel, TableViewerLoader } from '@cloudbeaver/plugin-data-viewer';

import styles from './DVResultSetGroupingPresentation.module.css';
import { DVResultSetGroupingPresentationContext } from './DVResultSetGroupingPresentationContext.js';
import { ResultSetGroupingPresentationAction } from './ResultSetGroupingPresentationAction.js';
import { type IGroupingModelDependencies, useGroupingDataModel } from './useGroupingDataModel.js';
import { useGroupingDnDColumns } from './useGroupingDnDColumns.js';

interface IGroupingPresentationProps extends IDataPresentationProps {
  modelDependencies: IGroupingModelDependencies;
}

export const DVResultSetGroupingPresentation = observer<IGroupingPresentationProps>(function DVResultSetGroupingPresentation({
  model: originalModel,
  resultIndex,
  modelDependencies,
}) {
  if (!isResultSetDataModel(originalModel)) {
    throw new Error('DVResultSetGroupingPresentation can only be used with ResultSetDataSource');
  }

  const state = originalModel.source.getAction(resultIndex, ResultSetGroupingPresentationAction).getState(originalModel.id);
  const { query, presentationId, valuePresentationId } = useSyncExternalStore(state.subscribe, state.getSnapshot, state.getSnapshot);

  const style = useS(styles);

  const translate = useTranslate();
  const model = useGroupingDataModel(originalModel, resultIndex, state, modelDependencies);
  const dnd = useGroupingDnDColumns(state, originalModel, model);

  return (
    <CaptureViewScope>
      <DVResultSetGroupingPresentationContext state={state} />
      <div
        ref={dnd.dndThrowBox.setRef}
        className={s(style, {
          throwBox: true,
          showDropOutside: dnd.dndThrowBox.state.canDrop,
          active: dnd.dndThrowBox.state.canDrop,
          over: dnd.dndThrowBox.state.isOver, // todo: this style doesn't exist
        })}
      />
      <div
        ref={dnd.dndBox.setRef}
        className={s(style, {
          dropArea: true,
          active: dnd.dndBox.state.canDrop,
          negative: dnd.dndThrowBox.state.isOver,
        })}
      >
        {query.columns.length === 0 ? (
          <div className={s(style, { placeholder: true })}>
            <div className={s(style, { message: true })}>{translate('plugin_data_viewer_result_set_grouping_placeholder')}</div>
          </div>
        ) : (
          <TableViewerLoader
            tableId={model.model.id}
            resultIndex={resultIndex}
            presentationId={presentationId}
            valuePresentationId={valuePresentationId}
            simple
            onPresentationChange={state.setPresentationId}
            onValuePresentationChange={state.setValuePresentationId}
          />
        )}
      </div>
    </CaptureViewScope>
  );
});
