/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useCallback, useContext } from 'react';

import { useCombinedRef } from '@cloudbeaver/core-blocks';
import { useDataContext, useDataContextLink } from '@cloudbeaver/core-data-context';
import { type IDNDBoxSnapshot, type IDNDDataSnapshot, useDNDDataSnapshot } from '@cloudbeaver/core-ui';
import {
  DATA_CONTEXT_DV_DDM,
  DATA_CONTEXT_DV_DDM_RESULT_INDEX,
  DATA_CONTEXT_DV_DDM_RS_COLUMN_KEY,
  type IDatabaseDataModel,
  type IGridColumnKey,
} from '@cloudbeaver/plugin-data-viewer';

import { ColumnDnDContext } from '../ColumnDnDContext.js';
import { useDataEditorDnDBox } from '../useDataEditorDnDBox.js';

interface TableColumnDnD {
  setRef: React.RefCallback<HTMLDivElement>;
  data: IDNDDataSnapshot;
  box: IDNDBoxSnapshot<null>;
}

export function getColumnHeaderDropTarget(element: Element | null): Element | null {
  return element?.closest('[role="columnheader"]') ?? element;
}

export function useTableColumnDnD(model: IDatabaseDataModel, resultIndex: number, columnKey: IGridColumnKey | null): TableColumnDnD {
  const context = useDataContext();
  const columnDnDContext = useContext(ColumnDnDContext);

  useDataContextLink(context, (context, id) => {
    context.set(DATA_CONTEXT_DV_DDM, model, id);
    context.set(DATA_CONTEXT_DV_DDM_RESULT_INDEX, resultIndex, id);
    context.set(DATA_CONTEXT_DV_DDM_RS_COLUMN_KEY, columnKey, id);
  });

  const dndData = useDNDDataSnapshot(context, {
    canDrag: () => !model.isDisabled(resultIndex),
    onDragStart() {
      columnDnDContext?.setDragging(true);
    },
    onDragEnd() {
      columnDnDContext?.setDragging(false);
      columnDnDContext?.setDropTarget(null);
    },
  });

  const dndBox = useDataEditorDnDBox(model, resultIndex, columnKey);
  const { setRef: attachDropTarget } = dndBox;

  const setDropTargetRef = useCallback((element: HTMLDivElement | null) => attachDropTarget(getColumnHeaderDropTarget(element)), [attachDropTarget]);
  const setRef = useCombinedRef(dndData.setTargetRef, setDropTargetRef);

  return { setRef, data: dndData, box: dndBox };
}
