/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { ActionService, MenuRadioItem, MenuService } from '@cloudbeaver/core-view';
import { DATA_CONTEXT_DV_DDM, DATA_CONTEXT_DV_DDM_RESULT_INDEX, DATA_CONTEXT_DV_RESULT_KEY } from '@cloudbeaver/plugin-data-viewer';

import { getResultSetSorting } from '../Sorting/ResultSetSortAction.js';
import { ACTION_DATA_GRID_SORTING_CLEAR } from '../Actions/Sorting/ACTION_DATA_GRID_SORTING_CLEAR.js';
import { MENU_DATA_GRID_SORTING } from './MENU_DATA_GRID_SORTING.js';

@injectable(() => [ActionService, MenuService])
export class DataGridContextMenuSortService {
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

        return !model.isDisabled(resultIndex) && !!getResultSetSorting(model, resultIndex);
      },
      getItems: (context, items) => [...items, MENU_DATA_GRID_SORTING],
    });

    this.menuService.addCreator({
      menus: [MENU_DATA_GRID_SORTING],
      getItems: (context, items) => {
        const model = context.get(DATA_CONTEXT_DV_DDM)!;
        const resultIndex = context.get(DATA_CONTEXT_DV_DDM_RESULT_INDEX)!;
        const key = context.get(DATA_CONTEXT_DV_RESULT_KEY)!;

        const sorting = getResultSetSorting(model, resultIndex);

        if (!sorting) {
          return items;
        }

        const result = [...items];

        for (const direction of ['asc', 'desc', null] as const) {
          result.push(
            new MenuRadioItem(
              {
                id: `data-grid-ordering-${direction ?? 'disable'}`,
                label: direction ? direction.toUpperCase() : 'data_grid_table_disable_order',
              },
              { onSelect: () => sorting.setDirection(key.column, direction, true) },
              { isChecked: () => sorting.getDirection(key.column) === direction, isDisabled: () => model.isLoading() },
            ),
          );
        }

        return [...result, ACTION_DATA_GRID_SORTING_CLEAR];
      },
    });

    this.actionService.addHandler({
      id: 'data-grid-ordering-handler',
      actions: [ACTION_DATA_GRID_SORTING_CLEAR],
      contexts: [DATA_CONTEXT_DV_DDM, DATA_CONTEXT_DV_DDM_RESULT_INDEX, DATA_CONTEXT_DV_RESULT_KEY],
      isHidden(context) {
        const model = context.get(DATA_CONTEXT_DV_DDM)!;
        const resultIndex = context.get(DATA_CONTEXT_DV_DDM_RESULT_INDEX)!;

        return !getResultSetSorting(model, resultIndex)?.active;
      },
      isDisabled: context => {
        const model = context.get(DATA_CONTEXT_DV_DDM)!;
        return model.isLoading();
      },
      handler: context => {
        const model = context.get(DATA_CONTEXT_DV_DDM)!;
        const resultIndex = context.get(DATA_CONTEXT_DV_DDM_RESULT_INDEX)!;
        getResultSetSorting(model, resultIndex)?.clear();
      },
    });
  }
}
