/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useS, useTranslate } from '@cloudbeaver/core-blocks';
import type { TabContainerPanelComponent } from '@cloudbeaver/core-ui';

import type { INavFiltersFormProps } from '../NavFiltersFormService.js';
import { FiltersTable } from './FiltersTable.js';
import styles from './NavigationTreeFiltersDialog.module.css';

export const NavFiltersPanel: TabContainerPanelComponent<INavFiltersFormProps> = function NavFiltersPanel({ editors, tabId }) {
  const translate = useTranslate();
  const style = useS(styles);
  const editor = editors[tabId];

  if (!editor) {
    return null;
  }

  return (
    <div className={style['tablesContainer']}>
      <FiltersTable title={translate('plugin_navigation_tree_filters_include')} editor={editor} list="include" />
      <FiltersTable title={translate('plugin_navigation_tree_filters_exclude')} editor={editor} list="exclude" />
    </div>
  );
};
