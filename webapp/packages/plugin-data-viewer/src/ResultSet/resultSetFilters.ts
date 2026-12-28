/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ResultDataFormat } from '@cloudbeaver/core-sdk';

import { IDatabaseDataConstraintAction } from '../DatabaseDataModel/Actions/IDatabaseDataConstraintAction.js';
import { ResultSetOrderAction } from '../DatabaseDataModel/Actions/ResultSet/ResultSetOrderAction.js';
import type { IDatabaseDataModel } from '../DatabaseDataModel/IDatabaseDataModel.js';
import { isResultSetDataSource } from './ResultSetDataSource.js';

export function getResultSetOrder({ source }: IDatabaseDataModel, resultIndex: number): ResultSetOrderAction | undefined {
  if (isResultSetDataSource(source) && source.getResult(resultIndex)?.dataFormat === ResultDataFormat.Resultset) {
    return source.getAction(resultIndex, ResultSetOrderAction);
  }

  return undefined;
}

function hasFilters({ source }: IDatabaseDataModel): boolean {
  return isResultSetDataSource(source) && Boolean(source.options?.whereFilter || source.options?.constraints.length);
}

export function hasFiltersOrOrder(model: IDatabaseDataModel, resultIndex: number): boolean {
  return hasFilters(model) || !!getResultSetOrder(model, resultIndex)?.active;
}

export async function resetFiltersAndOrder(model: IDatabaseDataModel, resultIndex: number): Promise<void> {
  const order = getResultSetOrder(model, resultIndex);

  if (!hasFilters(model)) {
    order?.clear();
    return;
  }

  await model.request(() => {
    order?.clear();
    const constraints = model.source.tryGetAction(resultIndex, IDatabaseDataConstraintAction);

    if (constraints) {
      constraints.deleteData();
    } else if (isResultSetDataSource(model.source) && model.source.options) {
      model.source.options.whereFilter = '';
    }
  });
}
