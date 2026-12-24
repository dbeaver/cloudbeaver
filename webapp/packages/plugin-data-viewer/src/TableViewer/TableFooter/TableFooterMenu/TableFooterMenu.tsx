/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { type HTMLAttributes } from 'react';

import { CRegistry, s, useS } from '@cloudbeaver/core-blocks';
import { useDataContextLink } from '@cloudbeaver/core-data-context';
import { useService } from '@cloudbeaver/core-di';
import { DATA_CONTEXT_NAV_FILTER_NODE, NavNodeManagerService } from '@cloudbeaver/core-navigation-tree';
import { MenuBar, MenuBarGroupStyles, MenuBarItemStyles, MenuBarStyles } from '@cloudbeaver/core-ui';
import { useCaptureViewContext, useMenu } from '@cloudbeaver/core-view';

import { ContainerDataSource } from '../../../ContainerDataSource.js';
import { DATA_CONTEXT_DV_DDM } from '../../../DatabaseDataModel/DataContext/DATA_CONTEXT_DV_DDM.js';
import { DATA_CONTEXT_DV_DDM_RESULT_INDEX } from '../../../DatabaseDataModel/DataContext/DATA_CONTEXT_DV_DDM_RESULT_INDEX.js';
import type { IDatabaseDataModel } from '../../../DatabaseDataModel/IDatabaseDataModel.js';
import { DatabaseDataFeature } from '../../../DatabaseDataModel/IDatabaseDataSource.js';
import { DATA_CONTEXT_DV_SIMPLE } from '../../DATA_CONTEXT_DV_SIMPLE.js';
import { DATA_VIEWER_DATA_MODEL_ACTIONS_MENU } from './DATA_VIEWER_DATA_MODEL_ACTIONS_MENU.js';
import { REFRESH_MENU_ITEM_REGISTRY } from './RefreshAction/RefreshMenuAction.js';

interface Props {
  resultIndex: number;
  model: IDatabaseDataModel;
  simple: boolean;
  className?: string;
  role?: HTMLAttributes<HTMLDivElement>['role'];
}

export const TableFooterMenu = observer<Props>(function TableFooterMenu({ resultIndex, model, simple, role, className }) {
  const styles = useS(MenuBarStyles, MenuBarItemStyles, MenuBarGroupStyles);
  const navNodeManagerService = useService(NavNodeManagerService);
  const menu = useMenu({ menu: DATA_VIEWER_DATA_MODEL_ACTIONS_MENU });

  useCaptureViewContext((context, id) => {
    context.set(DATA_CONTEXT_DV_DDM, model, id);
    context.set(DATA_CONTEXT_DV_DDM_RESULT_INDEX, resultIndex, id);
    context.set(DATA_CONTEXT_DV_SIMPLE, simple, id);
  });

  useDataContextLink(menu.context, (context, id) => {
    const { source } = model;
    const path =
      !simple && source instanceof ContainerDataSource && !source.hasFeature(DatabaseDataFeature.References)
        ? source.options?.containerNodePath
        : undefined;

    const node = path ? navNodeManagerService.getNode(path) : undefined;

    context.set(DATA_CONTEXT_NAV_FILTER_NODE, node && navNodeManagerService.getParent(node), id);
    context.set(DATA_CONTEXT_DV_DDM, model, id);
    context.set(DATA_CONTEXT_DV_DDM_RESULT_INDEX, resultIndex, id);
    context.set(DATA_CONTEXT_DV_SIMPLE, simple, id);
  });

  return (
    <CRegistry registry={REFRESH_MENU_ITEM_REGISTRY}>
      <MenuBar menu={menu} className={s(styles, { floating: true, withLabel: true }, className)} role={role} compact={false} />
    </CRegistry>
  );
});
