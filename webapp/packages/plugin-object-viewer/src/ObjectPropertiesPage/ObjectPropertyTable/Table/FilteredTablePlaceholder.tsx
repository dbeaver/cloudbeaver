/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { Button, Icon, TextPlaceholder, useAutoLoad, useS, useTranslate } from '@cloudbeaver/core-blocks';
import { useDataContext, useDataContextLink } from '@cloudbeaver/core-data-context';
import { useService } from '@cloudbeaver/core-di';
import { DATA_CONTEXT_NAV_NODE, type NavNode } from '@cloudbeaver/core-navigation-tree';
import { ActionService } from '@cloudbeaver/core-view';
import { ACTION_RESET_FILTERS } from '@cloudbeaver/plugin-navigation-tree';

import styles from './Table.module.css';

interface Props {
  folder: NavNode;
}

export const FilteredTablePlaceholder = observer<Props>(function FilteredTablePlaceholder({ folder }) {
  const style = useS(styles);
  const translate = useTranslate();
  const actionService = useService(ActionService);
  const context = useDataContext();

  useDataContextLink(context, (context, id) => context.set(DATA_CONTEXT_NAV_NODE, folder, id));

  const reset = actionService.getAction(context, ACTION_RESET_FILTERS);
  useAutoLoad(FilteredTablePlaceholder, reset?.handler.getLoader?.(context, ACTION_RESET_FILTERS) ?? []);

  return (
    <TextPlaceholder className={style['filtered']}>
      <Icon name="filter" viewBox="0 0 32 32" width={28} height={28} />
      <span>{translate('plugin_object_viewer_table_no_matches')}</span>
      {reset && !reset.isHidden() && (
        <Button variant="secondary" disabled={reset.isLoading() || reset.isDisabled()} onClick={() => reset.activate()}>
          {translate(reset.actionInfo.label)}
        </Button>
      )}
    </TextPlaceholder>
  );
});
