/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { useService } from '@cloudbeaver/core-di';
import { Tab, TabTitle } from '@cloudbeaver/core-ui';
import type { TabHandlerTabComponent } from '@cloudbeaver/plugin-navigation-tabs';

import type { NotebookSource } from './NotebookEditorService.js';
import { NotebookTabService } from './NotebookTabService.js';

export const NotebookTab: TabHandlerTabComponent<NotebookSource> = observer(function NotebookTab({ tab, onSelect, onClose }) {
  const notebookTabService = useService(NotebookTabService);

  const document = notebookTabService.documents.get(tab.id);
  const title = notebookTabService.getTitle(tab.handlerState);
  const tooltip = 'resourceKey' in tab.handlerState ? tab.handlerState.resourceKey : title;

  return (
    <Tab tabId={tab.id} title={tooltip} onOpen={() => onSelect(tab.id)} onClose={onClose ? () => onClose(tab.id) : undefined}>
      <TabTitle>
        {title}
        {document?.dirty ? ' *' : ''}
      </TabTitle>
    </Tab>
  );
});
