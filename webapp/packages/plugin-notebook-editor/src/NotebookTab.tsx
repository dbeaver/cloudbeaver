/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { useService } from '@cloudbeaver/core-di';
import { ProjectInfoResource } from '@cloudbeaver/core-projects';
import { Tab, TabIcon, TabTitle } from '@cloudbeaver/core-ui';
import { getPathName } from '@cloudbeaver/core-utils';
import type { TabHandlerTabComponent } from '@cloudbeaver/plugin-navigation-tabs';

import { NOTEBOOK_TYPE_ID } from './NotebookEditorService.js';
import type { INotebookTabState } from './NotebookTabService.js';

export const NotebookTab: TabHandlerTabComponent<INotebookTabState> = observer(function NotebookTab({ tab, onSelect, onClose }) {
  const projectInfoResource = useService(ProjectInfoResource);

  const key = tab.handlerState.resourceKey;

  const project = tab.projectId && projectInfoResource.get(tab.projectId);
  const icon = project && projectInfoResource.getResourceType(project, NOTEBOOK_TYPE_ID)?.icon;

  return (
    <Tab tabId={tab.id} title={key} onOpen={() => onSelect(tab.id)} onClose={onClose ? () => onClose(tab.id) : undefined}>
      {icon && <TabIcon icon={icon} />}
      <TabTitle>{getPathName(key)}</TabTitle>
    </Tab>
  );
});
