/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { useAutoLoad, useS, useTranslate } from '@cloudbeaver/core-blocks';
import { type TabContainerPanelComponent, useTab } from '@cloudbeaver/core-ui';

import type { INavFiltersFormProps } from '../NavFiltersFormService.js';
import { FiltersTable } from './FiltersTable.js';
import styles from './NavigationTreeFiltersDialog.module.css';

export const NavFiltersPanel: TabContainerPanelComponent<INavFiltersFormProps> = observer(function NavFiltersPanel({ filtersByScope, tabId }) {
  const translate = useTranslate();
  const style = useS(styles);
  const tab = useTab(tabId);
  const model = filtersByScope[tabId];

  useAutoLoad(NavFiltersPanel, model?.part ?? [], tab.selected);

  if (!model) {
    return null;
  }

  return (
    <div className={style['tablesContainer']}>
      <FiltersTable title={translate('plugin_navigation_tree_filters_include')} model={model} list="include" />
      <FiltersTable title={translate('plugin_navigation_tree_filters_exclude')} model={model} list="exclude" />
    </div>
  );
});
