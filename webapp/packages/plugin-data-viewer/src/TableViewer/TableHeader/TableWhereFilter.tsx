/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';

import { type PlaceholderComponent } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';

import { DataViewerService } from '../../DataViewerService.js';
import { isResultSetDataSource } from '../../ResultSet/ResultSetDataSource.js';
import type { ITableHeaderPlaceholderProps } from './TableHeaderService.js';
import { TableWhereFilterEditor } from './TableWhereFilterEditor.js';

export const TableWhereFilter: PlaceholderComponent<ITableHeaderPlaceholderProps> = observer(function TableWhereFilter({ model, resultIndex }) {
  const dataViewerService = useService(DataViewerService);

  if (
    !isResultSetDataSource(model.source) ||
    !model.source.options?.connectionKey ||
    !dataViewerService.isSqlFilterEnabled(model.source.options.connectionKey)
  ) {
    return null;
  }

  return <TableWhereFilterEditor model={model} resultIndex={resultIndex} />;
});
