/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { Flex, useTranslate } from '@cloudbeaver/core-blocks';
import type { TabContainerPanelComponent } from '@cloudbeaver/core-ui';

import { ResourceManagerTree } from '../Tree/ResourceManagerTree.js';

export const ResourceManagerPanel: TabContainerPanelComponent = observer(function ResourceManagerPanel() {
  const translate = useTranslate();

  return (
    <Flex direction="column" overflow>
      <ResourceManagerTree>{translate('plugin_navigation_tree_rm_no_files')}</ResourceManagerTree>
    </Flex>
  );
});
