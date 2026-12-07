/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { type PlaceholderComponent, useS } from '@cloudbeaver/core-blocks';
import { useDataContextLink } from '@cloudbeaver/core-data-context';
import { MenuBar, MenuBarGroupStyles, MenuBarItemStyles, MenuBarStyles } from '@cloudbeaver/core-ui';
import { type IMenuBinding, type IMenuData, useBoundMenu, useMenu } from '@cloudbeaver/core-view';

import { DATA_CONTEXT_DV_DDM } from '../../DatabaseDataModel/DataContext/DATA_CONTEXT_DV_DDM.js';
import { DATA_CONTEXT_DV_DDM_RESULT_INDEX } from '../../DatabaseDataModel/DataContext/DATA_CONTEXT_DV_DDM_RESULT_INDEX.js';
import { DATA_CONTEXT_DV_LOADING_STATUS } from '../../DatabaseDataModel/DataContext/databaseMenuLoading.js';
import { DATA_CONTEXT_DV_SIMPLE } from '../DATA_CONTEXT_DV_SIMPLE.js';
import { useDatabaseMenuLoading } from '../useDatabaseLoading.js';
import { DATA_VIEWER_DATA_MODEL_TOOLS_MENU } from './DATA_VIEWER_DATA_MODEL_TOOLS_MENU.js';
import type { ITableHeaderPlaceholderProps } from './TableHeaderService.js';

type BoundProps = ITableHeaderPlaceholderProps & { binding: IMenuBinding };

function createTableHeaderMenu<T extends ITableHeaderPlaceholderProps>(
  useMenuData: (props: T, options: Parameters<typeof useMenu>[0]) => IMenuData,
): PlaceholderComponent<T> {
  return observer<T>(function TableHeaderMenu(props) {
    const { model, simple, resultIndex } = props;
    const loading = useDatabaseMenuLoading(model);
    const menu = useMenuData(props, { menu: DATA_VIEWER_DATA_MODEL_TOOLS_MENU, observation: loading?.observation });
    const menuBarStyles = useS(MenuBarStyles, MenuBarItemStyles, MenuBarGroupStyles);

    useDataContextLink(menu.context, (context, id) => {
      context.set(DATA_CONTEXT_DV_DDM, model, id);
      context.set(DATA_CONTEXT_DV_LOADING_STATUS, loading?.status, id);
      context.set(DATA_CONTEXT_DV_DDM_RESULT_INDEX, resultIndex, id);
      context.set(DATA_CONTEXT_DV_SIMPLE, simple, id);
    });

    return <MenuBar className={menuBarStyles['floating']} menu={menu} />;
  });
}

export const TableHeaderMenu = createTableHeaderMenu<ITableHeaderPlaceholderProps>((_, options) => useMenu(options));

export const BoundTableHeaderMenu = createTableHeaderMenu<BoundProps>(({ binding }, options) => useBoundMenu(binding, options));
