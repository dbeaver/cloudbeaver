/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { useS, useTranslate } from '@cloudbeaver/core-blocks';

import { FiltersTable } from './FiltersTable.js';
import styles from './NavigationTreeFiltersDialog.module.css';
import type { IFilterEditor } from './useFilterEditor.js';

interface Props {
  editor: IFilterEditor;
}

export const NavFiltersPanel = observer<Props>(function NavFiltersPanel({ editor }) {
  const translate = useTranslate();
  const style = useS(styles);

  return (
    <div className={style['tablesContainer']}>
      <FiltersTable title={translate('plugin_navigation_tree_filters_include')} editor={editor} filterList={editor.include} />
      <FiltersTable title={translate('plugin_navigation_tree_filters_exclude')} editor={editor} filterList={editor.exclude} />
    </div>
  );
});
