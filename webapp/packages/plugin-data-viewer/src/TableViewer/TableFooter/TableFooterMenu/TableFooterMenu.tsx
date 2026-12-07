/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { type HTMLAttributes, useMemo } from 'react';

import { CRegistry, s, useS } from '@cloudbeaver/core-blocks';
import { useDataContextLink } from '@cloudbeaver/core-data-context';
import { MenuBar, MenuBarGroupStyles, MenuBarItemStyles, MenuBarStyles } from '@cloudbeaver/core-ui';
import { useCaptureViewContext, useMenu } from '@cloudbeaver/core-view';

import { DatabaseRefreshAction } from '../../../DatabaseDataModel/Actions/General/DatabaseRefreshAction.js';
import { DATA_CONTEXT_DV_DDM } from '../../../DatabaseDataModel/DataContext/DATA_CONTEXT_DV_DDM.js';
import { DATA_CONTEXT_DV_DDM_RESULT_INDEX } from '../../../DatabaseDataModel/DataContext/DATA_CONTEXT_DV_DDM_RESULT_INDEX.js';
import { DATA_CONTEXT_DV_KEYBOARD_LOADING, DATA_CONTEXT_DV_LOADING_STATUS } from '../../../DatabaseDataModel/DataContext/databaseMenuLoading.js';
import type { IDatabaseDataModel } from '../../../DatabaseDataModel/IDatabaseDataModel.js';
import { ResultPresentationState } from '../../../DatabaseDataModel/ResultPresentationState.js';
import { isResultSetDataModel } from '../../../ResultSet/isResultSetDataModel.js';
import type { ResultSetDataSource } from '../../../ResultSet/ResultSetDataSource.js';
import { DATA_CONTEXT_DV_SIMPLE } from '../../DATA_CONTEXT_DV_SIMPLE.js';
import { useDatabaseMenuLoading } from '../../useDatabaseLoading.js';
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
  const resultSet = isResultSetDataModel(model) ? model.source : undefined;
  const counting = resultSet?.tryGetAction(resultIndex, ResultPresentationState)?.countingObservation;
  const countTask = useCountTaskObservation(resultSet, resultIndex);
  const refresh = model.source.tryGetAction(resultIndex, DatabaseRefreshAction)?.intervalObservation;
  const loading = useDatabaseMenuLoading(model);
  const observation = useMemo(
    () => [counting, countTask, refresh, loading?.observation].filter(item => item !== undefined),
    [counting, countTask, refresh, loading],
  );

  const menu = useMenu({ menu: DATA_VIEWER_DATA_MODEL_ACTIONS_MENU, observation });
  const keyboardLoading = loading?.observation.getSnapshot();
  const keyboardCapture = useMemo(
    () => (loading && keyboardLoading !== undefined ? { status: loading.status, loading: keyboardLoading } : undefined),
    [loading, keyboardLoading],
  );

  useCaptureViewContext((context, id) => {
    context.set(DATA_CONTEXT_DV_DDM, model, id);
    context.set(DATA_CONTEXT_DV_KEYBOARD_LOADING, keyboardCapture, id);
    context.set(DATA_CONTEXT_DV_DDM_RESULT_INDEX, resultIndex, id);
    context.set(DATA_CONTEXT_DV_SIMPLE, simple, id);
  });

  useDataContextLink(menu.context, (context, id) => {
    context.set(DATA_CONTEXT_DV_DDM, model, id);
    context.set(DATA_CONTEXT_DV_LOADING_STATUS, loading?.status, id);
    context.set(DATA_CONTEXT_DV_DDM_RESULT_INDEX, resultIndex, id);
    context.set(DATA_CONTEXT_DV_SIMPLE, simple, id);
  });

  return (
    <CRegistry registry={REFRESH_MENU_ITEM_REGISTRY}>
      <MenuBar menu={menu} className={s(styles, { floating: true, withLabel: true }, className)} role={role} compact={false} />
    </CRegistry>
  );
});

function useCountTaskObservation(source: ResultSetDataSource | undefined, resultIndex: number) {
  const result = source?.getResult(resultIndex);

  return useMemo(() => {
    if (!source || !result) {
      return;
    }

    let snapshot = { task: source.getTotalCountTask(result), cancelled: source.isTotalCountTaskCancelled(result) };

    return {
      getSnapshot: () => {
        const task = source.getTotalCountTask(result);
        const cancelled = source.isTotalCountTaskCancelled(result);

        if (snapshot.task !== task || snapshot.cancelled !== cancelled) {
          snapshot = { task, cancelled };
        }

        return snapshot;
      },
      subscribe: (listener: () => void) => source.subscribeTotalCountTask(result, listener),
    };
  }, [source, result]);
}
