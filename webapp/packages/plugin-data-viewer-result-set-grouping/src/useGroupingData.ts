/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useMemo } from 'react';

import type { IResultSetGroupingData } from './DataContext/DATA_CONTEXT_DV_DDM_RS_GROUPING.js';
import type { IDVResultSetGroupingPresentationState } from './IDVResultSetGroupingPresentationState.js';

export function useGroupingData(state: IDVResultSetGroupingPresentationState): IResultSetGroupingData {
  return useMemo<IResultSetGroupingData>(
    () => ({
      getColumns() {
        return state.getQuerySnapshot().columns;
      },
      setColumns(columns) {
        state.updateQuery({ columns });
      },
      removeColumn(...columns) {
        state.updateQuery({ columns: state.getQuerySnapshot().columns.filter(column => !columns.includes(column)) });
      },
      addColumn(column) {
        state.updateQuery({ columns: [...state.getQuerySnapshot().columns, column] });
      },
      clear: state.clearQuery,
      getFunctions() {
        return state.getQuerySnapshot().functions;
      },
      setFunctions(functions) {
        state.updateQuery({ functions });
      },
      getShowDuplicatesOnly() {
        return state.getQuerySnapshot().showDuplicatesOnly;
      },
      setShowDuplicatesOnly(showDuplicatesOnly) {
        state.updateQuery({ showDuplicatesOnly });
      },
    }),
    [state],
  );
}
