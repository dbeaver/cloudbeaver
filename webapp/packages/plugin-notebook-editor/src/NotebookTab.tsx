/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { Tab, TabTitle } from '@cloudbeaver/core-ui';
import { getPathName } from '@cloudbeaver/core-utils';
import type { TabHandlerTabComponent } from '@cloudbeaver/plugin-navigation-tabs';

import type { INotebookTabState } from './NotebookTabService.js';

export const NotebookTab: TabHandlerTabComponent<INotebookTabState> = observer(function NotebookTab({ tab, onSelect, onClose }) {
  const key = tab.handlerState.resourceKey;

  return (
    <Tab tabId={tab.id} title={key} onOpen={() => onSelect(tab.id)} onClose={onClose ? () => onClose(tab.id) : undefined}>
      <TabTitle>{getPathName(key)}</TabTitle>
    </Tab>
  );
});
