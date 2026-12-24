/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { Icon, TextPlaceholder, useS, useTranslate } from '@cloudbeaver/core-blocks';
import { useDataContextLink } from '@cloudbeaver/core-data-context';
import { DATA_CONTEXT_NAV_NODE, type NavNode } from '@cloudbeaver/core-navigation-tree';
import { MenuBar } from '@cloudbeaver/core-ui';
import { useMenu } from '@cloudbeaver/core-view';
import { MENU_NAV_TREE_FILTERS_RESET } from '@cloudbeaver/plugin-navigation-tree';

import styles from './Table.module.css';

interface Props {
  folder: NavNode;
}

export const FilteredTablePlaceholder = observer<Props>(function FilteredTablePlaceholder({ folder }) {
  const style = useS(styles);
  const translate = useTranslate();
  const menu = useMenu({ menu: MENU_NAV_TREE_FILTERS_RESET });

  useDataContextLink(menu.context, (context, id) => context.set(DATA_CONTEXT_NAV_NODE, folder, id));

  return (
    <TextPlaceholder className={style['filtered']}>
      <Icon name="filter" viewBox="0 0 32 32" width={28} height={28} />
      <span>{translate('plugin_object_viewer_table_no_matches')}</span>
      <MenuBar menu={menu} compact={false} aria-label={translate('ui_reset')} />
    </TextPlaceholder>
  );
});
