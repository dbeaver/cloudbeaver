/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { useS, useTranslate } from '@cloudbeaver/core-blocks';
import { Tab, type TabContainerTabComponent, TabTitle } from '@cloudbeaver/core-ui';

import type { INavFiltersFormProps } from '../NavFiltersFormService.js';
import styles from './NavigationTreeFiltersDialog.module.css';

export const NavFiltersTab: TabContainerTabComponent<INavFiltersFormProps> = observer(function NavFiltersTab({
  formState,
  filtersByScope,
  ...props
}) {
  const style = useS(styles);
  const translate = useTranslate();
  const name = formState.service.parts.getTabInfo(props.tabId)?.name;

  return (
    <Tab {...props}>
      <TabTitle className={style['tabTitle']}>{translate(name)}</TabTitle>
      {filtersByScope[props.tabId]?.dirty && (
        <span className={style['marker']}>
          <span className="tw:sr-only">{translate('ui_save_reminder')}</span>
        </span>
      )}
    </Tab>
  );
});
