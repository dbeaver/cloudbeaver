/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { ActionService, MenuRadioItem, MenuService } from '@cloudbeaver/core-view';
import { DATA_CONTEXT_DV_DDM, DATA_CONTEXT_DV_DDM_RESULT_INDEX, DATA_CONTEXT_DV_RESULT_KEY, EOrder } from '@cloudbeaver/plugin-data-viewer';

import { ACTION_DATA_GRID_ORDERING_DISABLE_ALL } from '../Actions/Ordering/ACTION_DATA_GRID_ORDERING_DISABLE_ALL.js';
import { getResultSetOrder } from '../Ordering/ResultSetOrderAction.js';
import { MENU_DATA_GRID_ORDERING } from './MENU_DATA_GRID_ORDERING.js';

@injectable(() => [ActionService, MenuService])
export class DataGridContextMenuOrderService {
  constructor(
    private readonly actionService: ActionService,
    private readonly menuService: MenuService,
  ) {}

  register(): void {
    this.menuService.addCreator({
      root: true,
      contexts: [DATA_CONTEXT_DV_DDM, DATA_CONTEXT_DV_DDM_RESULT_INDEX, DATA_CONTEXT_DV_RESULT_KEY],
      isApplicable: context => {
        const model = context.get(DATA_CONTEXT_DV_DDM)!;
        const resultIndex = context.get(DATA_CONTEXT_DV_DDM_RESULT_INDEX)!;

        return !model.isDisabled(resultIndex) && !!getResultSetOrder(model, resultIndex);
      },
      getItems: (context, items) => [...items, MENU_DATA_GRID_ORDERING],
    });

    this.menuService.addCreator({
      menus: [MENU_DATA_GRID_ORDERING],
      getItems: (context, items) => {
        const model = context.get(DATA_CONTEXT_DV_DDM)!;
        const resultIndex = context.get(DATA_CONTEXT_DV_DDM_RESULT_INDEX)!;
        const key = context.get(DATA_CONTEXT_DV_RESULT_KEY)!;

        const sorting = getResultSetOrder(model, resultIndex);

        if (!sorting) {
          return items;
        }

        const result = [...items];

        for (const order of [EOrder.asc, EOrder.desc, null]) {
          result.push(
            new MenuRadioItem(
              {
                id: `data-grid-ordering-${order ? order : 'disable'}`,
                label: order ? order.toUpperCase() : 'data_grid_table_disable_order',
              },
              { onSelect: () => sorting.setOrder(key.column, order, true) },
              { isChecked: () => sorting.getOrder(key.column) === order, isDisabled: () => model.isLoading() },
            ),
          );
        }

        return [...result, ACTION_DATA_GRID_ORDERING_DISABLE_ALL];
      },
    });

    this.actionService.addHandler({
      id: 'data-grid-ordering-handler',
      actions: [ACTION_DATA_GRID_ORDERING_DISABLE_ALL],
      contexts: [DATA_CONTEXT_DV_DDM, DATA_CONTEXT_DV_DDM_RESULT_INDEX, DATA_CONTEXT_DV_RESULT_KEY],
      isHidden(context) {
        const model = context.get(DATA_CONTEXT_DV_DDM)!;
        const resultIndex = context.get(DATA_CONTEXT_DV_DDM_RESULT_INDEX)!;

        return !getResultSetOrder(model, resultIndex)?.active;
      },
      isDisabled: context => {
        const model = context.get(DATA_CONTEXT_DV_DDM)!;
        return model.isLoading();
      },
      handler: context => {
        const model = context.get(DATA_CONTEXT_DV_DDM)!;
        const resultIndex = context.get(DATA_CONTEXT_DV_DDM_RESULT_INDEX)!;
        getResultSetOrder(model, resultIndex)?.clear();
      },
    });
  }
}
